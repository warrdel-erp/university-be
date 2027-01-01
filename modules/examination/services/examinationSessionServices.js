import { Op } from "sequelize";
import sequelize from "../../../database/sequelizeConfig.js";
import * as examinationSessionRepository from "../repository/examinationSessionRepository.js";
import * as studentHallTicketRepository from "../repository/studentHallTicketRepository.js";
import * as examinationSessionEligibilityServices from "./examinationSessionEligibilityServices.js";
import * as examinationSessionEligibilityRepo from "../repository/examinationSessionEligibilityRepository.js";
import * as examinationSessionStudentSubjectRepository from "../repository/examinationSessionStudentSubjectRepository.js";
import {
  lookupStudentCount,
  buildStudentGroupFromSchedule,
} from "../../../utility/studentCount.js";
import {
  getStudentCountMapByGroups,
  findStudentsForExamGroup,
} from "../../../modules/student/services/studentCountServices.js";
import {
  capacityMapFromRows,
  deriveScheduleRoomFlags,
} from "../../../utility/roomCapacity.js";
import {
  EXAMINATION_SESSION_STATUS,
  EXAM_SCHEDULE_FILTER_STATUS,
  EXAM_SCHEDULE_STATUS,
  EXAM_SCHEDULE_ACTIVE_STATUSES,
  EXAM_SCHEDULE_INACTIVE_STATUSES,
  QUESTION_STATUS,
  ELIGIBILITY_STATUS,
  ELIGIBILITY_STATUS_LABEL,
  HALL_TICKET_STUDENT_QUERY_PURPOSE,
} from "../../../constant.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import * as examSessionAnswerSheetRepository from "../repository/examSessionAnswerSheetRepository.js";
import * as s3Helper from "../../../utility/s3Helper.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import * as model from "../../../models/index.js";
import { decimalAdd, decimalDivide, decimalMultiply, toIntegerNumber, decimalCompare, decimalGreaterThan } from "../../../utility/decimalMoney.js";
import {
  findCurriculumSubjectsForActiveYear,
  findActiveYearBatchTermsByCourseIds,
  resolveActiveAcademicYearContext,
} from "../../../utility/curriculumSubjectsByActiveYear.js";
import {
  resolveClassSectionTermIdsFromBatchTerm,
  resolveClassSectionsFromBatchTerm,
} from "../../../modules/academics/services/curriculumBatchTermServices.js";
import * as curriculumBatchTermRepository from "../../../modules/academics/repository/curriculumBatchTermRepository.js";
import * as acedmicYearRepository from "../../../modules/academics/repository/acedmicYearRepository.js";
import { resolveSelectionCombinations } from "../../../utility/examScheduleSelection.js";

function createBadRequestError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

/**
 * Block unmapping when active/cancelled exam schedules (or teacher/QP links) exist for the term on this session.
 */
async function assertTermsCanBeUnmapped(
  examinationSessionId,
  termsBeingRemoved,
  options = {},
) {
  if (!termsBeingRemoved.length) return;

  const checkedKeys = new Set();
  for (const sessionTerm of termsBeingRemoved) {
    const term = Number(sessionTerm.term);
    const batchId = sessionTerm.batchId != null ? Number(sessionTerm.batchId) : null;
    const key = `${term}_${batchId ?? "all"}`;
    if (checkedKeys.has(key)) continue;
    checkedKeys.add(key);

    const hasSchedules =
      await examinationSessionRepository.hasExamSchedulesForTerm(
        examinationSessionId,
        term,
        { ...options, batchId },
      );

    if (hasSchedules) {
      throw createBadRequestError(
        `Cannot unmap term ${term}: exam schedule(s) already exist for subjects in this term.`,
      );
    }
  }
}

function buildSessionTermMatchContext(
  sessionTermRows,
  filterCourseIds = [],
  filterSessionIds = [],
) {
  const sessionTermCourseIds = [];
  const sessionTermNumbers = [];
  const sessionTermSessionIds = [];
  const sessionTermBatchIds = [];
  const sessionTermMatchKeys = new Set();
  const sessionTermByCourseTerm = new Map();

  for (const row of sessionTermRows || []) {
    const courseId = row.courseId != null ? Number(row.courseId) : null;
    const term = Number(row.term);
    const sessionId = row.sessionId != null ? Number(row.sessionId) : null;
    const batchId = row.batchId != null ? Number(row.batchId) : null;
    if (courseId == null || !decimalGreaterThan(term, 0)) continue;

    if (filterCourseIds.length > 0 && !filterCourseIds.includes(courseId)) {
      continue;
    }
    if (
      filterSessionIds.length > 0 &&
      sessionId != null &&
      !filterSessionIds.includes(sessionId)
    ) {
      continue;
    }

    sessionTermCourseIds.push(courseId);
    sessionTermNumbers.push(term);
    if (sessionId != null) {
      sessionTermSessionIds.push(sessionId);
    }
    if (batchId != null) {
      sessionTermBatchIds.push(batchId);
    }
    if (batchId != null) {
      sessionTermMatchKeys.add(`${courseId}_${sessionId || 0}_${term}_${batchId}`);
      sessionTermMatchKeys.add(`${courseId}_${term}_${batchId}`);
    } else {
      sessionTermMatchKeys.add(`${courseId}_${sessionId || 0}_${term}`);
      sessionTermMatchKeys.add(`${courseId}_${term}`);
    }
    sessionTermByCourseTerm.set(`${courseId}_${term}`, {
      sessionId: sessionId || null,
      batchId: batchId || null,
    });
  }

  return {
    sessionTermCourseIds,
    sessionTermNumbers,
    sessionTermSessionIds,
    sessionTermBatchIds,
    sessionTermMatchKeys,
    sessionTermByCourseTerm,
  };
}

function extractMatchedMappingDetails(mapping, sessionTermMatchKeys) {
  const plain = mapping.get ? mapping.get({ plain: true }) : mapping;
  const cstm = plain.curriculumSubjectTermMapping;
  const subject = cstm?.subject;
  const courseId =
    plain.batch?.session?.courseId ||
    cstm?.curriculum?.courseId ||
    plain.assessmentPlan?.courseId;
  const sessionId =
    plain.batch?.sessionId || plain.batch?.session?.sessionId || null;
  const term = cstm?.term != null ? Number(cstm.term) : null;
  const batchId =
    plain.batchId != null
      ? Number(plain.batchId)
      : plain.batch?.batchId != null
        ? Number(plain.batch.batchId)
        : null;
  const batchYear =
    plain.batch?.batch != null ? Number(plain.batch.batch) : null;
  const subjectId =
    cstm?.subjectId || subject?.subjectId || plain.subjectId || null;
  const cstmId =
    plain.curriculumSubjectTermMappingId != null
      ? Number(plain.curriculumSubjectTermMappingId)
      : cstm?.curriculumSubjectTermMappingId != null
        ? Number(cstm.curriculumSubjectTermMappingId)
        : null;

  if (!courseId || !term || !subjectId) return null;

  const matchesSessionTerm =
    sessionTermMatchKeys.has(`${courseId}_${sessionId || 0}_${term}_${batchId || 0}`) ||
    sessionTermMatchKeys.has(`${courseId}_${term}_${batchId || 0}`) ||
    sessionTermMatchKeys.has(`${courseId}_${sessionId || 0}_${term}`) ||
    sessionTermMatchKeys.has(`${courseId}_${term}`);
  if (!matchesSessionTerm) return null;

  return {
    plain,
    cstm,
    subject,
    courseId: Number(courseId),
    sessionId: sessionId != null ? Number(sessionId) : null,
    term,
    batchId,
    batchYear,
    subjectId: Number(subjectId),
    cstmId,
    assessmentPlanId:
      plain.assessmentPlanId != null ? Number(plain.assessmentPlanId) : null,
    assessmentPlanSubjectMappingId:
      plain.assessmentPlanSubjectMappingId != null
        ? Number(plain.assessmentPlanSubjectMappingId)
        : null,
    subjectComponentMappingId:
      plain.subjectComponentMappingId != null
        ? Number(plain.subjectComponentMappingId)
        : null,
  };
}


function uniqueValues(values) {
  return [
    ...new Set(
      values.filter(
        (value) => value !== undefined && value !== null && value !== "",
      ),
    ),
  ];
}

function toPlain(record) {
  return record?.get ? record.get({ plain: true }) : record;
}

async function resolveTermItemsWithBatch(terms = [], transaction) {
  if (!terms || !terms.length) return [];
  const batchIds = terms.map((t) => t.batchId).filter(Boolean);
  const batchMap = new Map();
  if (batchIds.length > 0) {
    const batches = await model.batchModel.findAll({
      where: { batchId: batchIds },
      attributes: ["batchId", "sessionId", "batch"],
      include: [
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "courseId"],
        },
      ],
      transaction,
    });
    for (const b of batches) {
      batchMap.set(b.batchId, b);
    }
  }

  const sessionBatchCache = new Map();

  const resolved = [];
  for (const t of terms) {
    let courseId = t.courseId != null ? Number(t.courseId) : null;
    let sessionId = t.sessionId != null ? Number(t.sessionId) : null;
    let batchId = t.batchId != null ? Number(t.batchId) : null;

    if (batchId && batchMap.has(Number(batchId))) {
      const b = batchMap.get(Number(batchId));
      sessionId = sessionId || b.sessionId;
      if (b.session) {
        courseId = courseId || b.session.courseId;
      }
    } else if (!batchId && sessionId && t.term != null) {
      let sessionBatches = sessionBatchCache.get(sessionId);
      if (!sessionBatches) {
        sessionBatches = await model.batchModel.findAll({
          where: { sessionId },
          attributes: ["batchId", "batch"],
          order: [["batch", "DESC"]],
          transaction,
        });
        sessionBatchCache.set(sessionId, sessionBatches);
      }
      if (sessionBatches.length > 0) {
        let termsPerYear = 2;
        if (courseId) {
          const c = await model.courseModel.findByPk(courseId, {
            attributes: ["termType"],
            transaction,
          });
          if (c) {
            const tt = String(c.termType || "").toLowerCase();
            if (tt.startsWith("year")) termsPerYear = 1;
            else if (tt.startsWith("tri")) termsPerYear = 3;
            else if (tt.startsWith("quar")) termsPerYear = 4;
            else termsPerYear = 2;
          }
        }
        const yearNum = Math.max(1, Math.ceil(Number(t.term) / termsPerYear));
        const idx = yearNum - 1;
        batchId =
          idx >= 0 && idx < sessionBatches.length
            ? sessionBatches[idx].batchId
            : sessionBatches[sessionBatches.length - 1].batchId;
      }
    }

    resolved.push({
      ...t,
      courseId,
      sessionId,
      batchId,
    });
  }

  return resolved;
}

function extractTermNumbers(terms = []) {
  const result = [];
  for (const item of terms) {
    result.push(Number(item.term));
  }
  return uniqueValues(result);
}

/** Build term rows to insert; skips duplicates and terms already on the session. */
function buildMissingTermRows(terms, examinationSessionId, existingTermSet = new Set()) {
  const rows = [];
  const seen = new Set();
  for (const item of terms || []) {
    const term = Number(item.term);
    const courseId = item.courseId != null ? Number(item.courseId) : null;
    const sessionId = item.sessionId != null ? Number(item.sessionId) : null;
    const batchId = item.batchId != null ? Number(item.batchId) : null;
    const key = `${courseId}_${sessionId}_${term}_${batchId}`;
    if (seen.has(key) || existingTermSet.has(key)) {
      continue;
    }
    seen.add(key);
    rows.push({
      term,
      courseId,
      sessionId,
      batchId,
      examinationSessionId: Number(examinationSessionId),
      includeElectives: item.includeElectives,
      remarks: item.remarks,
    });
  }
  return rows;
}

async function assertNoTermOverlap(
  assessmentTypeId,
  terms,
  options = {},
  excludeSessionId,
) {
  if (!terms.length) return;

  const overlap = excludeSessionId
    ? await examinationSessionRepository.findOverlapTermForAssessmentTypeExcludingSession(
      assessmentTypeId,
      excludeSessionId,
      terms,
      options,
    )
    : await examinationSessionRepository.findOverlapTermForAssessmentType(
      assessmentTypeId,
      terms,
      options,
    );

  if (overlap) {
    throw createBadRequestError(
      "An examination session for this assessment type already exists with overlapping terms.",
    );
  }
}

/**
 * Before creating examination_session_term for (courseId + sessionId + term):
 * at least one curriculum subject for that course+term (batch-term) must have
 * assessment_plan_subject_mapping matching the session's assessmentTypeId (when provided).
 */
async function assertCurriculumSubjectsHaveAssessmentPlanMapping(
  {
    courseId,
    sessionId,
    term,
    batchId,
    academicYearId,
    assessmentTypeId,
    subjectIds: requestedSubjectIds,
    excludeSubjectIds: requestedExcludeSubjectIds,
  },
  options = {},
) {
  if ((!courseId && !batchId) || !term) {
    throw createBadRequestError(
      "courseId (or batchId) and term are required to validate assessment plan subject mappings.",
    );
  }

  const subjectById = new Map();

  if (batchId != null) {
    const batchMappings = await model.curriculumBatchMappingModel.findAll({
      where: { batchId: Number(batchId) },
      attributes: ["curriculumId", "batchId"],
      include: [
        {
          model: model.curriculumModel,
          as: "curriculum",
          attributes: ["curriculumId", "courseId"],
          required: true,
          where: {
            ...buildScope(model.curriculumModel),
            ...(courseId != null && { courseId: Number(courseId) }),
          },
          include: [
            {
              model: model.curriculumSubjectTermMappingModel,
              as: "subjectTermMappings",
              attributes: ["curriculumSubjectTermMappingId", "subjectId", "term"],
              where: { term: Number(term) },
              required: true,
              include: [
                {
                  model: model.subjectModel,
                  as: "subject",
                  attributes: ["subjectId", "subjectName", "subjectCode"],
                  where: {
                    ...buildScope(model.subjectModel),
                    isActive: true,
                  },
                  required: true,
                },
              ],
            },
          ],
        },
      ],
      transaction: options.transaction,
    });

    for (const bm of batchMappings) {
      const plainBm = toPlain(bm);
      const mappings = plainBm.curriculum?.subjectTermMappings || [];
      for (const m of mappings) {
        const sId = Number(m.subjectId);
        if (!sId || subjectById.has(sId) || !m.subject) continue;
        subjectById.set(sId, {
          subjectId: sId,
          subjectName: m.subject.subjectName,
          subjectCode: m.subject.subjectCode,
          term: Number(m.term),
        });
      }
    }
  }

  if (subjectById.size === 0 && courseId != null) {
    const cstmRows =
      await examinationSessionRepository.findCurriculumSubjectsByCourseAndTerm(
        courseId,
        term,
        options,
      );
    for (const row of cstmRows) {
      const plain = toPlain(row);
      const sId = Number(plain.subjectId);
      if (!sId || subjectById.has(sId) || !plain.subject) continue;
      subjectById.set(sId, {
        subjectId: sId,
        subjectName: plain.subject.subjectName,
        subjectCode: plain.subject.subjectCode,
        term: Number(plain.term),
      });
    }
  }

  if (subjectById.size === 0 && courseId != null) {
    const curriculumFilters = {
      courseId: Number(courseId),
      terms: [Number(term)],
    };
    if (academicYearId != null) {
      curriculumFilters.academicYearId = Number(academicYearId);
    }

    const { rows: activeYearRows } = await findCurriculumSubjectsForActiveYear(
      curriculumFilters,
      options,
    );

    for (const row of activeYearRows) {
      const subjectId = Number(row.subjectId);
      if (subjectById.has(subjectId)) continue;
      const subject = row.subject;
      subjectById.set(subjectId, {
        subjectId,
        subjectName: subject.subjectName,
        subjectCode: subject.subjectCode,
        term: Number(row.term),
      });
    }
  }

  if (subjectById.size === 0) {
    throw createBadRequestError(
      `No curriculum subjects found for courseId ${courseId}, term ${term}.`,
    );
  }

  const noMappedSubjectsMessage = `No subjects are mapped to an assessment plan for term ${term}${batchId != null ? ` (batchId: ${batchId})` : ""}${assessmentTypeId != null ? ` and assessment type ${assessmentTypeId}` : ""}.`;

  let assessmentPlanIds;
  if (
    assessmentTypeId != null &&
    typeof examinationSessionRepository.findAssessmentPlanComponentsBySetupTypeId ===
      "function"
  ) {
    assessmentPlanIds = await getAssessmentPlanIds(
      Number(assessmentTypeId),
      options,
    );
    if (assessmentPlanIds.length === 0) {
      throw createBadRequestError(noMappedSubjectsMessage);
    }
  }

  const subjectIds = [...subjectById.keys()];
  const mappedIds =
    await examinationSessionRepository.findMappedSubjectIdsForCourseSessionTerm(
      {
        courseId,
        sessionId,
        batchId,
        subjectIds,
        ...(assessmentPlanIds !== undefined ? { assessmentPlanIds } : {}),
      },
      options,
    );
  const mappedSet = new Set((mappedIds || []).map(Number));

  const hasExplicitSubjectIds = Array.isArray(requestedSubjectIds);
  const hasExplicitExcludeSubjectIds =
    Array.isArray(requestedExcludeSubjectIds) &&
    requestedExcludeSubjectIds.length > 0;

  if (hasExplicitSubjectIds && requestedSubjectIds.length === 0) {
    throw createBadRequestError(
      `At least one mapped subject must be selected for term ${term}.`,
    );
  }

  const hasAtLeastOneMappedSubject = subjectIds.some((subjectId) =>
    mappedSet.has(Number(subjectId)),
  );

  if (!hasAtLeastOneMappedSubject) {
    throw createBadRequestError(noMappedSubjectsMessage);
  }

  if (hasExplicitSubjectIds) {
    const excludeSet = new Set(
      (requestedExcludeSubjectIds || []).map(Number),
    );
    const unmappedRequested = [];
    const effectiveSelected = [];
    for (const rawId of requestedSubjectIds) {
      const sid = Number(rawId);
      if (!mappedSet.has(sid) || !subjectById.has(sid)) {
        unmappedRequested.push(sid);
      } else if (!excludeSet.has(sid)) {
        effectiveSelected.push(sid);
      }
    }
    if (unmappedRequested.length > 0) {
      throw createBadRequestError(
        `Subject ID(s) [${unmappedRequested.join(", ")}] are not mapped to an assessment plan for term ${term}.`,
      );
    }
    if (effectiveSelected.length === 0) {
      throw createBadRequestError(
        `At least one mapped subject must be selected for term ${term}.`,
      );
    }
    return;
  }

  if (hasExplicitExcludeSubjectIds) {
    const excludeSet = new Set(requestedExcludeSubjectIds.map(Number));
    const remainingMapped = subjectIds.some(
      (subjectId) =>
        mappedSet.has(Number(subjectId)) && !excludeSet.has(Number(subjectId)),
    );
    if (!remainingMapped) {
      throw createBadRequestError(
        `At least one mapped subject must be selected for term ${term}.`,
      );
    }
  }
}

async function assertTermRowsHaveAssessmentPlanMappings(termRows, options = {}) {
  for (const row of termRows) {
    await assertCurriculumSubjectsHaveAssessmentPlanMapping(
      {
        courseId: row.courseId,
        sessionId: row.sessionId,
        batchId: row.batchId,
        term: row.term,
        subjectIds: row.subjectIds,
        excludeSubjectIds: row.excludeSubjectIds,
        assessmentTypeId:
          row.assessmentTypeId != null
            ? row.assessmentTypeId
            : options.assessmentTypeId,
        academicYearId:
          row.academicYearId != null
            ? row.academicYearId
            : options.academicYearId,
      },
      options,
    );
  }
}

async function countMappedCoursesForSessionTerms(
  termsList,
  assessmentTypeId,
  sessionAcademicYearId,
  options = {},
) {
  if (!termsList || !termsList.length || !assessmentTypeId) return 0;

  const assessmentPlanIds = await getAssessmentPlanIds(
    Number(assessmentTypeId),
    options,
  );
  if (!assessmentPlanIds.length) return 0;

  const matchCtx = buildSessionTermMatchContext(termsList);
  if (!matchCtx.sessionTermCourseIds.length) return 0;

  const mappingWhere = {
    assessmentPlanId: { [Op.in]: assessmentPlanIds },
  };
  if (matchCtx.sessionTermBatchIds.length > 0) {
    mappingWhere.batchId = { [Op.in]: uniqueValues(matchCtx.sessionTermBatchIds) };
  }
  if (matchCtx.sessionTermCourseIds.length > 0) {
    mappingWhere.courseId = { [Op.in]: uniqueValues(matchCtx.sessionTermCourseIds) };
  }
  if (matchCtx.sessionTermSessionIds.length > 0) {
    mappingWhere.sessionId = { [Op.in]: uniqueValues(matchCtx.sessionTermSessionIds) };
  }

  const subjectMappings =
    await examinationSessionRepository.findAssessmentPlanSubjectMappings(
      mappingWhere,
      options,
    );
  if (!subjectMappings.length) return 0;

  const matchedSubjectIds = new Set();
  for (const mapping of subjectMappings) {
    const info = extractMatchedMappingDetails(
      mapping,
      matchCtx.sessionTermMatchKeys,
    );
    if (!info) continue;
    matchedSubjectIds.add(info.subjectId);
  }

  return matchedSubjectIds.size;
}

async function resolveSessionWorkflowProgress(examinationSessionId, status, options = {}) {
  const sessionId = Number(examinationSessionId);
  if (!sessionId) {
    return {
      currentStep: status === "Draft" ? 0 : 2,
      progress: status === "Draft" ? 15 : 50,
      lifecycleStage: "scheduling",
    };
  }

  try {
    const resultsCount = await scoped(model.studentResultModel).count({
      where: { examinationSessionId: sessionId },
      transaction: options.transaction,
    });

    if (resultsCount > 0) {
      return {
        currentStep: 5,
        progress: 100,
        lifecycleStage: "results",
      };
    }

    const schedules = await scoped(model.examScheduleModel).findAll({
      where: {
        examinationSessionId: sessionId,
        examDate: { [Op.ne]: null },
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      },
      attributes: ["examScheduleId", "examDate"],
      raw: true,
      transaction: options.transaction,
    });

    if (!schedules.length) {
      return {
        currentStep: 0,
        progress: status === "Draft" ? 15 : 25,
        lifecycleStage: "scheduling",
      };
    }

    const scheduleIds = schedules.map((s) => Number(s.examScheduleId)).filter(Boolean);

    const [evaluatedCount, scannedCount, hallTicketsCount] = await Promise.all([
      scheduleIds.length
        ? scoped(model.answerSheetQrModel).count({
            where: {
              examScheduleId: { [Op.in]: scheduleIds },
              markingStatus: "submit",
            },
            transaction: options.transaction,
          })
        : 0,
      scheduleIds.length
        ? scoped(model.answerSheetQrModel).count({
            where: {
              examScheduleId: { [Op.in]: scheduleIds },
              fileUploadId: { [Op.ne]: null },
            },
            transaction: options.transaction,
          })
        : 0,
      scoped(model.studentHallTicketModel).count({
        where: { examinationSessionId: sessionId },
        transaction: options.transaction,
      }),
    ]);

    if (evaluatedCount > 0) {
      return {
        currentStep: 4,
        progress: 85,
        lifecycleStage: "evaluation",
      };
    }

    if (scannedCount > 0) {
      return {
        currentStep: 3,
        progress: 70,
        lifecycleStage: "evaluation",
      };
    }

    const today = localDateOnlyString();
    const hasConductedOrToday = schedules.some(
      (s) => s.examDate && s.examDate <= today
    );

    if (hasConductedOrToday) {
      return {
        currentStep: 2,
        progress: 50,
        lifecycleStage: "running",
      };
    }

    if (hallTicketsCount > 0) {
      return {
        currentStep: 1,
        progress: 35,
        lifecycleStage: "scheduling",
      };
    }

    return {
      currentStep: 0,
      progress: 25,
      lifecycleStage: "scheduling",
    };
  } catch (err) {
    console.error("Error resolving session workflow progress:", err);
    return {
      currentStep: status === "Draft" ? 0 : 2,
      progress: status === "Draft" ? 15 : 50,
      lifecycleStage: "scheduling",
    };
  }
}

async function buildSessionSummary(sessionRecord, options = {}) {
  if (!sessionRecord) {
    return null;
  }

  const sessionPlain = toPlain(sessionRecord);
  let totalStudents = 0;
  const termsList = sessionPlain.examinationSessionTerms || [];
  const assessmentTypeId = Number(sessionPlain.assessmentTypeId);
  const examinationSessionId = Number(sessionPlain.examinationSessionId);

  let courseCount = 0;
  let mappedSubjects = [];
  if (examinationSessionId) {
    mappedSubjects = await getMappedSubjectsBySessionAndTerm(
      { examinationSessionId },
      { skipTeacherAndPaperEnrichment: true, ...options },
    );
    courseCount = mappedSubjects.length;
  } else {
    courseCount = await countMappedCoursesForSessionTerms(
      termsList,
      assessmentTypeId,
      null,
      options,
    );
  }

  const subjectCohortMetaMap = new Map();
  for (const sub of mappedSubjects) {
    const bId = sub.batchId != null ? Number(sub.batchId) : null;
    const t = sub.term != null ? Number(sub.term) : null;
    const cId = sub.courseId != null ? Number(sub.courseId) : null;
    const sId = sub.sessionId != null ? Number(sub.sessionId) : null;
    const cstmId =
      sub.curriculumSubjectTermMappingId != null
        ? Number(sub.curriculumSubjectTermMappingId)
        : null;

    if (bId && t) {
      const btKey = `batch_${bId}_term_${t}`;
      if (!subjectCohortMetaMap.has(btKey)) {
        subjectCohortMetaMap.set(btKey, {
          batchId: bId,
          term: t,
          courseId: cId,
          sessionId: sId,
          curriculumSubjectTermMappingId: cstmId,
          studentCount: Number(sub.studentCount) || 0,
        });
      }
    }
    if (cId && t) {
      const cstKey = `course_${cId}_session_${sId || 0}_term_${t}`;
      if (!subjectCohortMetaMap.has(cstKey)) {
        subjectCohortMetaMap.set(cstKey, {
          batchId: bId,
          term: t,
          courseId: cId,
          sessionId: sId,
          curriculumSubjectTermMappingId: cstmId,
          studentCount: Number(sub.studentCount) || 0,
        });
      }
      const ctKey = `course_${cId}_term_${t}`;
      if (!subjectCohortMetaMap.has(ctKey)) {
        subjectCohortMetaMap.set(ctKey, {
          batchId: bId,
          term: t,
          courseId: cId,
          sessionId: sId,
          curriculumSubjectTermMappingId: cstmId,
          studentCount: Number(sub.studentCount) || 0,
        });
      }
    }
  }

  let studentCountSummary = options.studentCountSummary ?? null;
  if (
    !options.hasStudentCountsLookup &&
    studentCountSummary == null &&
    examinationSessionId &&
    typeof examinationSessionRepository.findStudentCountsBySessionIds ===
      "function"
  ) {
    const countsMap =
      await examinationSessionRepository.findStudentCountsBySessionIds(
        [examinationSessionId],
        options,
      );
    studentCountSummary = countsMap.get(examinationSessionId) || null;
  }

  if (studentCountSummary && studentCountSummary.totalRows > 0) {
    totalStudents = studentCountSummary.activeTotal;
    for (const row of termsList) {
      const estId =
        row.examinationSessionTermId != null
          ? Number(row.examinationSessionTermId)
          : null;
      row.studentCount = estId
        ? studentCountSummary.activeByTermId.get(estId) || 0
        : 0;
    }
  } else if (termsList.length) {
    const studentGroups = [];
    const groupByTermIndex = new Map();

    for (let i = 0; i < termsList.length; i++) {
      const row = termsList[i];
      if (row.term == null) continue;

      const term = Number(row.term);
      const courseId = row.courseId != null ? Number(row.courseId) : null;
      const sessionId = row.sessionId != null ? Number(row.sessionId) : null;
      let batchId = row.batchId != null ? Number(row.batchId) : null;

      const matchedMeta =
        (batchId && subjectCohortMetaMap.get(`batch_${batchId}_term_${term}`)) ||
        (courseId &&
          subjectCohortMetaMap.get(
            `course_${courseId}_session_${sessionId || 0}_term_${term}`,
          )) ||
        (courseId && subjectCohortMetaMap.get(`course_${courseId}_term_${term}`)) ||
        null;

      if (!batchId && matchedMeta?.batchId) {
        batchId = matchedMeta.batchId;
        row.batchId = batchId;
      }

      const group = {
        sessionId: sessionId ?? matchedMeta?.sessionId ?? null,
        courseId: courseId ?? matchedMeta?.courseId ?? null,
        term,
        batchId,
        curriculumSubjectTermMappingId:
          matchedMeta?.curriculumSubjectTermMappingId ?? null,
      };

      if (
        group.batchId == null &&
        (group.courseId == null || group.sessionId == null)
      ) {
        continue;
      }

      groupByTermIndex.set(i, group);
      studentGroups.push(group);
    }

    const countMap = studentGroups.length
      ? await getStudentCountMapByGroups(studentGroups, options)
      : new Map();

    const countedCohortKeys = new Set();
    for (let i = 0; i < termsList.length; i++) {
      const row = termsList[i];
      const group = groupByTermIndex.get(i);
      if (!group) {
        row.studentCount = 0;
        continue;
      }
      const count = lookupStudentCount(countMap, group);
      row.studentCount = count;

      const cohortKey = group.batchId
        ? `batch_${group.batchId}_term_${group.term}`
        : `${group.sessionId || 0}_${group.courseId || 0}_${group.term}`;
      if (!countedCohortKeys.has(cohortKey)) {
        countedCohortKeys.add(cohortKey);
        totalStudents += count;
      }
    }
  } else if (mappedSubjects.length) {
    const countedCohortKeys = new Set();
    for (const sub of mappedSubjects) {
      const cohortKey = sub.batchId
        ? `batch_${sub.batchId}_term_${sub.term}`
        : `${sub.sessionId || 0}_${sub.courseId || 0}_${sub.term}`;
      if (!countedCohortKeys.has(cohortKey)) {
        countedCohortKeys.add(cohortKey);
        totalStudents += Number(sub.studentCount) || 0;
      }
    }
  }

  const workflow = await resolveSessionWorkflowProgress(
    examinationSessionId,
    sessionPlain.status,
    options,
  );

  const isDraftScheduling =
    sessionPlain.status === EXAMINATION_SESSION_STATUS.DRAFT &&
    workflow.currentStep === 0 &&
    workflow.lifecycleStage === "scheduling";

  let deletionBlocker = options.deletionBlocker ?? null;
  if (
    isDraftScheduling &&
    !options.hasDeletionBlockerLookup &&
    deletionBlocker == null &&
    examinationSessionId &&
    typeof examinationSessionRepository.findSessionDeletionBlocker === "function"
  ) {
    deletionBlocker =
      await examinationSessionRepository.findSessionDeletionBlocker(
        examinationSessionId,
        options,
      );
  }

  if (examinationSessionId && termsList.length > 0) {
    let scheduleSubjectsMap = options.scheduleSubjectsBySession ?? null;
    if (
      !options.hasScheduleSubjectLookup &&
      scheduleSubjectsMap == null &&
      typeof examinationSessionRepository.findActiveScheduleSubjectIdsBySessionIds ===
        "function"
    ) {
      const bySession =
        await examinationSessionRepository.findActiveScheduleSubjectIdsBySessionIds(
          [examinationSessionId],
          options,
        );
      scheduleSubjectsMap = bySession.get(examinationSessionId) || null;
    }

    if (scheduleSubjectsMap) {
      for (const row of termsList) {
        const bId = row.batchId != null ? Number(row.batchId) : 0;
        const tNum = row.term != null ? Number(row.term) : null;
        if (tNum == null) continue;
        const subjectSet =
          scheduleSubjectsMap.get(`${bId}_${tNum}`) ||
          scheduleSubjectsMap.get(`term_${tNum}`) ||
          null;
        if (subjectSet && subjectSet.size > 0) {
          row.subjectIds = Array.from(subjectSet);
        }
      }
    }
  }

  return {
    ...sessionPlain,
    courseCount,
    subjectCount: courseCount,
    totalStudents,
    studentCount: totalStudents,
    currentStep: workflow.currentStep,
    progress: workflow.progress,
    lifecycleStage: workflow.lifecycleStage,
    canDelete: isDraftScheduling && !deletionBlocker,
    overview: {
      exams: courseCount,
      students: totalStudents,
    },
  };
}

async function getSetupTypeId(examSetupTypeId, options = {}) {
  let setupTypeId = Number(examSetupTypeId);
  if (!setupTypeId && options.examinationSessionId) {
    const sessionRecord =
      await examinationSessionRepository.findExaminationSessionAssessmentTypeById(
        options.examinationSessionId,
        options,
      );
    if (sessionRecord?.assessmentTypeId) {
      setupTypeId = Number(sessionRecord.assessmentTypeId);
    }
  }
  return setupTypeId;
}

async function getAssessmentPlanIds(examSetupTypeId, options = {}) {
  const components =
    await examinationSessionRepository.findAssessmentPlanComponentsBySetupTypeId(
      examSetupTypeId,
      options,
    );
  return uniqueValues(
    components.map((component) => component.assessmentPlanId),
  );
}

async function resolveSessionAcademicYearId(
  session,
  defaultAcademicYearId,
  transaction,
) {
  let academicYearId = Number(
    defaultAcademicYearId != null
      ? defaultAcademicYearId
      : session?.academicYearId,
  );
  if (!academicYearId) {
    const activeYear = await scoped(model.acedmicYearModel).findOne({
      where: { isActive: true },
      attributes: ["academicYearId"],
      transaction,
    });
    academicYearId = activeYear ? Number(activeYear.academicYearId) : 1;
  }
  return academicYearId;
}

function resolveStudentSessionTerm(raw, sessionTerms = []) {
  if (!sessionTerms.length) return null;

  const student = raw?.student || {};
  const studentTerm = Number(
    raw?.examinationSessionTerm?.term ?? raw?.classSectionTerm?.term,
  );
  const studyBatchId =
    student.studyBatchId != null ? Number(student.studyBatchId) : null;
  const studentBatchId =
    student.batchId != null ? Number(student.batchId) : null;
  const studentCourseId =
    student.courseId != null ? Number(student.courseId) : null;
  const studentSessionId =
    raw?.mapperSessionId != null
      ? Number(raw.mapperSessionId)
      : student.sessionId != null
        ? Number(student.sessionId)
        : null;
  const rawEstId =
    raw?.examinationSessionTerm?.examinationSessionTermId != null
      ? Number(raw.examinationSessionTerm.examinationSessionTermId)
      : null;

  if (Number.isFinite(studentTerm)) {
    if (studyBatchId != null) {
      const byStudyBatch = sessionTerms.find(
        (est) =>
          est.batchId != null &&
          Number(est.batchId) === studyBatchId &&
          Number(est.term) === studentTerm,
      );
      if (byStudyBatch) return byStudyBatch;
    }

    if (studentBatchId != null) {
      const byBatch = sessionTerms.find(
        (est) =>
          est.batchId != null &&
          Number(est.batchId) === studentBatchId &&
          Number(est.term) === studentTerm,
      );
      if (byBatch) return byBatch;
    }

    if (studentCourseId != null && studentSessionId != null) {
      const byCourseSession = sessionTerms.find(
        (est) =>
          est.courseId != null &&
          est.sessionId != null &&
          Number(est.courseId) === studentCourseId &&
          Number(est.sessionId) === studentSessionId &&
          Number(est.term) === studentTerm,
      );
      if (byCourseSession) return byCourseSession;
    }

    if (studentCourseId != null) {
      const byCourse = sessionTerms.find(
        (est) =>
          est.courseId != null &&
          Number(est.courseId) === studentCourseId &&
          Number(est.term) === studentTerm,
      );
      if (byCourse) return byCourse;
    }

    const byTermOnly = sessionTerms.find(
      (est) => Number(est.term) === studentTerm,
    );
    if (byTermOnly) return byTermOnly;
  }

  if (rawEstId != null) {
    const byRawEstId = sessionTerms.find(
      (est) => Number(est.examinationSessionTermId) === rawEstId,
    );
    if (byRawEstId) return byRawEstId;
  }

  return null;
}

function matchTermSelectionForEst(est, termSelections = []) {
  if (!est || !Array.isArray(termSelections) || termSelections.length === 0) {
    return null;
  }
  const estId = Number(est.examinationSessionTermId);
  const estTerm = Number(est.term);
  const estBatchId = est.batchId != null ? Number(est.batchId) : null;
  const estCourseId = est.courseId != null ? Number(est.courseId) : null;
  const estSessionId = est.sessionId != null ? Number(est.sessionId) : null;

  for (const item of termSelections) {
    if (
      item?.examinationSessionTermId != null &&
      Number(item.examinationSessionTermId) === estId
    ) {
      return item;
    }
  }
  for (const item of termSelections) {
    if (
      item?.batchId != null &&
      estBatchId != null &&
      Number(item.batchId) === estBatchId &&
      Number(item.term) === estTerm
    ) {
      return item;
    }
  }
  for (const item of termSelections) {
    if (
      item?.courseId != null &&
      item?.sessionId != null &&
      estCourseId != null &&
      estSessionId != null &&
      Number(item.courseId) === estCourseId &&
      Number(item.sessionId) === estSessionId &&
      Number(item.term) === estTerm
    ) {
      return item;
    }
  }
  return null;
}

function computeStudentEligibilityStatusAndReason(raw) {
  let initialStatus = ELIGIBILITY_STATUS.REVIEW;
  let reviewReason = null;
  try {
    const calculated =
      examinationSessionEligibilityServices.calculateStudentEligibility(raw);
    if (calculated.eligibilityStatus === ELIGIBILITY_STATUS_LABEL.READY) {
      initialStatus = ELIGIBILITY_STATUS.READY;
    } else if (calculated.eligibilityStatus === ELIGIBILITY_STATUS_LABEL.BLOCKED) {
      initialStatus = ELIGIBILITY_STATUS.BLOCKED;
      reviewReason = calculated.reasonText;
    } else {
      initialStatus = ELIGIBILITY_STATUS.REVIEW;
      reviewReason = calculated.reasonText;
    }
    if (
      !reviewReason &&
      calculated.reviewReasons &&
      calculated.reviewReasons.length > 0
    ) {
      reviewReason = calculated.reviewReasons[0].message;
    }
  } catch (_error) {
    initialStatus = ELIGIBILITY_STATUS.REVIEW;
    reviewReason = null;
  }
  return { initialStatus, reviewReason };
}

function buildCohortStudentLookup(rawStudentsList = [], sessionTerms = []) {
  const cohortByStudentId = new Map();
  const cohortStudentIdsByEstId = new Map();

  for (const raw of rawStudentsList || []) {
    const student = raw?.student;
    if (!student || !student.studentId) continue;
    const studentId = Number(student.studentId);
    if (!studentId || cohortByStudentId.has(studentId)) continue;

    const matchedEst = resolveStudentSessionTerm(raw, sessionTerms);
    const matchedEstId =
      matchedEst?.examinationSessionTermId != null
        ? Number(matchedEst.examinationSessionTermId)
        : null;
    const rawCstId =
      raw?.classSectionTerm?.classSectionTermId ??
      student.classSectionTermId ??
      null;
    const matchedCstId = rawCstId != null ? Number(rawCstId) : null;

    cohortByStudentId.set(studentId, { raw, matchedEstId, matchedCstId });

    if (!cohortStudentIdsByEstId.has(matchedEstId)) {
      cohortStudentIdsByEstId.set(matchedEstId, new Set());
    }
    cohortStudentIdsByEstId.get(matchedEstId).add(studentId);
  }

  return { cohortByStudentId, cohortStudentIdsByEstId };
}

async function initializeEligibilityRecords(
  examinationSessionId,
  defaultAcademicYearId,
  transactionOrOptions,
) {
  const isRawTransaction = Boolean(transactionOrOptions?.commit);
  const transaction = isRawTransaction
    ? transactionOrOptions
    : transactionOrOptions?.transaction || null;
  const optionsObj = isRawTransaction ? {} : transactionOrOptions || {};
  const termSelections = Array.isArray(optionsObj.termSelections)
    ? optionsObj.termSelections
    : [];
  const actorUserId =
    optionsObj.userId != null ? Number(optionsObj.userId) : null;

  const session =
    await examinationSessionRepository.getExaminationSessionById(
      examinationSessionId,
      { transaction },
    );
  if (!session) return;

  const academicYearId = await resolveSessionAcademicYearId(
    session,
    defaultAcademicYearId,
    transaction,
  );

  const [sessionTerms, rawStudentsList, existingMap] = await Promise.all([
    examinationSessionRepository.findExaminationSessionTerms(
      examinationSessionId,
      { transaction },
    ),
    studentHallTicketRepository.getStudentsByExaminationSessionId(
      examinationSessionId,
      { purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.ELIGIBILITY_SYNC, academicYearId },
      transaction,
    ),
    examinationSessionEligibilityRepo.getExistingEligibilityMapForSync(
      examinationSessionId,
      { transaction },
    ),
  ]);

  const { cohortByStudentId, cohortStudentIdsByEstId } =
    buildCohortStudentLookup(rawStudentsList, sessionTerms);

  const enrolledEstIds = new Set();
  for (const existingRow of existingMap.values()) {
    if (existingRow?.isAddedAdditionally === true) continue;
    if (existingRow?.examinationSessionTermId != null) {
      enrolledEstIds.add(Number(existingRow.examinationSessionTermId));
    }
  }

  const explicitSelectionByEstId = new Map();
  for (const est of sessionTerms || []) {
    const matchedSelection = matchTermSelectionForEst(est, termSelections);
    if (!matchedSelection) continue;

    const hasStudentIdsArray = Array.isArray(matchedSelection.studentIds);
    const hasNonEmptyStudentIds =
      hasStudentIdsArray && matchedSelection.studentIds.length > 0;
    const hasNonEmptyExcludeIds =
      Array.isArray(matchedSelection.excludeStudentIds) &&
      matchedSelection.excludeStudentIds.length > 0;

    if (!hasNonEmptyStudentIds && !hasNonEmptyExcludeIds) {
      // Empty studentIds: [] (with no exclusions) means select all cohort students
      if (hasStudentIdsArray) {
        explicitSelectionByEstId.set(Number(est.examinationSessionTermId), {
          mode: "all",
          includeSet: new Set(),
          excludeSet: new Set(),
        });
      }
      continue;
    }

    const estId = Number(est.examinationSessionTermId);
    const cohortSet = cohortStudentIdsByEstId.get(estId) || new Set();

    const validateCohortList = (rawList) => {
      const cleanedSet = new Set();
      const badIds = [];
      for (const rawId of rawList || []) {
        const numericId = Number(rawId);
        if (
          !Number.isInteger(numericId) ||
          numericId <= 0 ||
          !cohortSet.has(numericId)
        ) {
          badIds.push(rawId);
          continue;
        }
        cleanedSet.add(numericId);
      }
      return { cleanedSet, badIds };
    };

    const includeSet = new Set();
    const excludeSet = new Set();
    const invalidIds = [];

    if (hasNonEmptyStudentIds) {
      const res = validateCohortList(matchedSelection.studentIds);
      for (const id of res.cleanedSet) includeSet.add(id);
      for (const id of res.badIds) invalidIds.push(id);
    }

    if (hasNonEmptyExcludeIds) {
      const res = validateCohortList(matchedSelection.excludeStudentIds);
      for (const id of res.cleanedSet) excludeSet.add(id);
      for (const id of res.badIds) invalidIds.push(id);
    }

    if (invalidIds.length > 0) {
      throw createBadRequestError(
        `Invalid student ID(s) [${invalidIds.join(", ")}] for term ${est.term}: student(s) do not belong to the term cohort.`,
      );
    }

    if (hasNonEmptyStudentIds && hasNonEmptyExcludeIds) {
      const overlapIds = [];
      for (const id of includeSet) {
        if (excludeSet.has(id)) overlapIds.push(id);
      }
      if (overlapIds.length > 0) {
        throw createBadRequestError(
          `Term ${est.term}: student ID(s) [${overlapIds.join(", ")}] cannot appear in both studentIds and excludeStudentIds.`,
        );
      }
    }

    let mode = "include";
    if (hasNonEmptyStudentIds && hasNonEmptyExcludeIds) {
      mode = "both";
    } else if (hasNonEmptyExcludeIds) {
      mode = "exclude";
    }

    explicitSelectionByEstId.set(estId, {
      mode,
      includeSet,
      excludeSet,
    });
  }

  // Handle students previously in eligibility who are no longer in any session cohort
  // Never delete rows that were added additionally (copied / backlog / ex-students).
  const removedStudentIds = [];
  for (const [existingStudentId, existingRow] of existingMap.entries()) {
    if (existingRow?.isAddedAdditionally === true) continue;
    if (!cohortByStudentId.has(Number(existingStudentId))) {
      removedStudentIds.push(Number(existingStudentId));
    }
  }

  if (removedStudentIds.length > 0) {
    const protectedRemovedIds =
      await examinationSessionEligibilityRepo.findStudentsWithHallTicketOrSeatInSession(
        examinationSessionId,
        removedStudentIds,
        { transaction },
      );
    const protectedRemovedSet = new Set(protectedRemovedIds.map(Number));
    const hardDeleteIds = [];
    for (const sid of removedStudentIds) {
      if (protectedRemovedSet.has(sid)) {
        const existing = existingMap.get(sid);
        if (existing && existing.isActive) {
          const patch = { isActive: false };
          if (actorUserId != null) patch.updatedBy = actorUserId;
          await examinationSessionEligibilityRepo.updateEligibilityFieldsById(
            existing.examinationSessionStudentId,
            patch,
            { transaction },
          );
        }
      } else {
        hardDeleteIds.push(sid);
      }
    }

    if (hardDeleteIds.length > 0) {
      await examinationSessionEligibilityRepo.deleteEligibilityRecordsBySessionAndStudents(
        examinationSessionId,
        hardDeleteIds,
        { transaction },
      );
    }
  }

  const existingDeactivatingIds = [];
  const updatesToApply = [];
  const eligibilityRecords = [];

  for (const [studentId, entry] of cohortByStudentId.entries()) {
    const { raw, matchedEstId, matchedCstId } = entry;
    const student = raw.student;
    const selection =
      matchedEstId != null ? explicitSelectionByEstId.get(matchedEstId) : null;
    const existing = existingMap.get(studentId);

    let desiredIsActive = true;
    let shouldEnrollIfMissing = true;
    if (selection) {
      if (selection.mode === "all") {
        desiredIsActive = true;
        shouldEnrollIfMissing = true;
      } else if (selection.mode === "both") {
        if (selection.includeSet.has(studentId)) {
          desiredIsActive = true;
          shouldEnrollIfMissing = true;
        } else if (selection.excludeSet.has(studentId)) {
          desiredIsActive = false;
          shouldEnrollIfMissing = false;
        } else if (existing) {
          desiredIsActive = Boolean(existing.isActive);
        } else {
          desiredIsActive = false;
          shouldEnrollIfMissing = false;
        }
      } else if (selection.mode === "include") {
        desiredIsActive = selection.includeSet.has(studentId);
        shouldEnrollIfMissing = desiredIsActive;
      } else {
        desiredIsActive = !selection.excludeSet.has(studentId);
        shouldEnrollIfMissing = desiredIsActive;
      }
    } else if (existing) {
      desiredIsActive = Boolean(existing.isActive);
    } else if (matchedEstId != null && enrolledEstIds.has(matchedEstId)) {
      // Term already has enrolled students and selection was omitted on PATCH -> do not auto-add unselected students
      shouldEnrollIfMissing = false;
    }

    if (existing) {
      const estChanged = existing.examinationSessionTermId !== matchedEstId;
      const cstChanged =
        !existing.isAddedAdditionally &&
        existing.classSectionTermId !== undefined &&
        existing.classSectionTermId !== matchedCstId;
      const activeChanged = Boolean(existing.isActive) !== desiredIsActive;
      if (estChanged || cstChanged || activeChanged) {
        if (existing.isActive && !desiredIsActive && selection) {
          existingDeactivatingIds.push(studentId);
        }
        const patch = {};
        if (estChanged) patch.examinationSessionTermId = matchedEstId;
        if (cstChanged) patch.classSectionTermId = matchedCstId;
        if (activeChanged) patch.isActive = desiredIsActive;
        if (actorUserId != null) patch.updatedBy = actorUserId;
        updatesToApply.push({
          examinationSessionStudentId:
            existing.examinationSessionStudentId,
          patch,
        });
      }
      continue;
    }

    if (!shouldEnrollIfMissing) {
      continue;
    }

    const { initialStatus, reviewReason } =
      computeStudentEligibilityStatusAndReason(raw);
    const newRecord = {
      universityId: student.universityId || session.universityId,
      instituteId: student.instituteId || session.instituteId,
      academicYearId,
      studentId,
      examinationSessionId: Number(examinationSessionId),
      classSectionTermId: matchedCstId,
      examinationSessionTermId: matchedEstId,
      status: initialStatus,
      reviewReason,
      isActive: desiredIsActive,
      isAddedAdditionally: false,
    };
    if (actorUserId != null) {
      newRecord.createdBy = actorUserId;
      newRecord.updatedBy = actorUserId;
    }
    eligibilityRecords.push(newRecord);
  }

  if (existingDeactivatingIds.length > 0) {
    const blockedDeactivationIds =
      await examinationSessionEligibilityRepo.findStudentsWithHallTicketOrSeatInSession(
        examinationSessionId,
        existingDeactivatingIds,
        { transaction },
      );
    if (blockedDeactivationIds.length > 0) {
      throw createBadRequestError(
        `Cannot exclude student(s) [${blockedDeactivationIds.join(", ")}] because hall ticket or exam seat already exists in this examination session.`,
      );
    }
  }

  for (const item of updatesToApply) {
    await examinationSessionEligibilityRepo.updateEligibilityFieldsById(
      item.examinationSessionStudentId,
      item.patch,
      { transaction },
    );
  }

  if (eligibilityRecords.length > 0) {
    await examinationSessionEligibilityRepo.bulkCreateRecords(
      eligibilityRecords,
      { transaction },
    );
  }
}

function buildTermSubjectSelectionLookup(termSelections = []) {
  const selectionByKey = new Map();
  const entries = [];

  for (const sel of termSelections || []) {
    const termNum = Number(sel?.term);
    if (!termNum) continue;
    const hasSubjectIds = Array.isArray(sel?.subjectIds);
    const hasExcludeIds =
      Array.isArray(sel?.excludeSubjectIds) && sel.excludeSubjectIds.length > 0;
    if (!hasSubjectIds && !hasExcludeIds) continue;

    if (hasSubjectIds && sel.subjectIds.length === 0) {
      throw createBadRequestError(
        `At least one mapped subject must be selected for term ${termNum}.`,
      );
    }

    const entry = {
      term: termNum,
      batchId: sel.batchId != null ? Number(sel.batchId) : null,
      courseId: sel.courseId != null ? Number(sel.courseId) : null,
      sessionId: sel.sessionId != null ? Number(sel.sessionId) : null,
      subjectIdSet: hasSubjectIds ? new Set(sel.subjectIds.map(Number)) : null,
      excludeSubjectIdSet: hasExcludeIds
        ? new Set(sel.excludeSubjectIds.map(Number))
        : new Set(),
      matchedCount: 0,
    };
    entries.push(entry);

    const cId = entry.courseId;
    const sId = entry.sessionId;
    const bId = entry.batchId;
    if (cId != null && bId != null) {
      selectionByKey.set(`${cId}_${sId || 0}_${termNum}_${bId}`, entry);
      selectionByKey.set(`${cId}_${termNum}_${bId}`, entry);
    }
    if (bId != null) {
      selectionByKey.set(`batch_${bId}_term_${termNum}`, entry);
    }
    if (cId != null) {
      selectionByKey.set(`${cId}_${sId || 0}_${termNum}`, entry);
      selectionByKey.set(`${cId}_${termNum}`, entry);
    }
  }

  return { selectionByKey, entries };
}

function resolveSubjectSelectionEntry(selectionByKey, { courseId, sessionId, term, batchId }) {
  if (!selectionByKey || selectionByKey.size === 0 || term == null) return null;
  const cId = courseId != null ? Number(courseId) : null;
  const sId = sessionId != null ? Number(sessionId) : 0;
  const bId = batchId != null ? Number(batchId) : null;
  const tNum = Number(term);

  if (cId != null && bId != null) {
    const exact =
      selectionByKey.get(`${cId}_${sId}_${tNum}_${bId}`) ||
      selectionByKey.get(`${cId}_${tNum}_${bId}`);
    if (exact) return exact;
  }
  if (bId != null) {
    const byBatch = selectionByKey.get(`batch_${bId}_term_${tNum}`);
    if (byBatch) return byBatch;
  }
  if (cId != null) {
    return (
      selectionByKey.get(`${cId}_${sId}_${tNum}`) ||
      selectionByKey.get(`${cId}_${tNum}`) ||
      null
    );
  }
  return null;
}

function isSubjectAllowedBySelection(subjectId, selectionEntry) {
  if (!selectionEntry) return true;
  const sid = Number(subjectId);
  if (selectionEntry.subjectIdSet && !selectionEntry.subjectIdSet.has(sid)) {
    return false;
  }
  if (selectionEntry.excludeSubjectIdSet?.has(sid)) {
    return false;
  }
  return true;
}

async function syncExamSchedulesForSession(examinationSessionId, options = {}) {
  if (
    typeof examinationSessionRepository.findAssessmentPlanSubjectMappings !==
    "function"
  ) {
    return;
  }

  const session = await examinationSessionRepository.getExaminationSessionById(
    examinationSessionId,
    options,
  );
  if (!session || !session.assessmentTypeId) return;

  const sessionTerms =
    session.examinationSessionTerms?.length > 0
      ? session.examinationSessionTerms
      : await examinationSessionRepository.findExaminationSessionTerms(
          examinationSessionId,
          options,
        );
  if (!sessionTerms?.length) return;

  const { selectionByKey, entries: subjectFilterEntries } =
    buildTermSubjectSelectionLookup(options.termSelections);

  const matchCtx = buildSessionTermMatchContext(sessionTerms);
  if (!matchCtx.sessionTermCourseIds.length) return;

  const assessmentPlanIds = await getAssessmentPlanIds(
    Number(session.assessmentTypeId),
    options,
  );
  if (!assessmentPlanIds.length) return;

  const mappingWhere = {
    assessmentPlanId: { [Op.in]: assessmentPlanIds },
  };
  if (matchCtx.sessionTermBatchIds.length > 0) {
    mappingWhere.batchId = {
      [Op.in]: uniqueValues(matchCtx.sessionTermBatchIds),
    };
  }
  if (matchCtx.sessionTermCourseIds.length > 0) {
    mappingWhere.courseId = {
      [Op.in]: uniqueValues(matchCtx.sessionTermCourseIds),
    };
  }
  if (matchCtx.sessionTermSessionIds.length > 0) {
    mappingWhere.sessionId = {
      [Op.in]: uniqueValues(matchCtx.sessionTermSessionIds),
    };
  }

  const subjectMappings =
    await examinationSessionRepository.findAssessmentPlanSubjectMappings(
      mappingWhere,
      options,
    );
  if (!subjectMappings?.length) return;

  const candidates = [];
  const seenDedup = new Set();
  const planIdsForComp = [];
  for (const mapping of subjectMappings) {
    const info = extractMatchedMappingDetails(
      mapping,
      matchCtx.sessionTermMatchKeys,
    );
    if (!info) continue;

    const filterEntry = resolveSubjectSelectionEntry(selectionByKey, {
      courseId: info.courseId,
      sessionId: info.sessionId,
      term: info.term,
      batchId: info.batchId,
    });
    if (!isSubjectAllowedBySelection(info.subjectId, filterEntry)) {
      continue;
    }
    if (filterEntry) {
      filterEntry.matchedCount += 1;
    }

    const dedupeKey = `${info.cstmId || info.term}_${info.subjectId}_${info.batchId || 0}_${info.sessionId || 0}`;
    if (seenDedup.has(dedupeKey)) continue;
    seenDedup.add(dedupeKey);
    candidates.push(info);
    if (info.assessmentPlanId) planIdsForComp.push(info.assessmentPlanId);
  }

  for (const entry of subjectFilterEntries) {
    if (entry.matchedCount === 0) {
      throw createBadRequestError(
        `At least one mapped subject must be selected for term ${entry.term}.`,
      );
    }
  }

  if (!candidates.length) return;

  const components =
    typeof examinationSessionRepository.findAssessmentPlanComponentsByPlanIdsAndSetupType ===
    "function"
      ? await examinationSessionRepository.findAssessmentPlanComponentsByPlanIdsAndSetupType(
          uniqueValues(planIdsForComp),
          Number(session.assessmentTypeId),
          options,
        )
      : [];
  const componentByPlanId = new Map();
  for (const comp of components || []) {
    if (!componentByPlanId.has(Number(comp.assessmentPlanId))) {
      componentByPlanId.set(Number(comp.assessmentPlanId), comp);
    }
  }

  const existingRows =
    typeof examinationSessionRepository.findExamSchedulesForSessionSync ===
    "function"
      ? await examinationSessionRepository.findExamSchedulesForSessionSync(
          examinationSessionId,
          options,
        )
      : [];

  // Handle deselected subjects when explicit subject filters are provided (e.g. Draft edit)
  const deselectedIds = [];
  if (subjectFilterEntries.length > 0 && existingRows.length > 0) {
    const termInfoByBatchTerm = new Map();
    for (const st of sessionTerms) {
      if (st.batchId != null && st.term != null) {
        termInfoByBatchTerm.set(`${Number(st.batchId)}_${Number(st.term)}`, st);
      }
    }

    for (const row of existingRows) {
      if (row.scheduledStatus === EXAM_SCHEDULE_STATUS.CANCEL) continue;
      const stMeta =
        row.batchId != null && row.term != null
          ? termInfoByBatchTerm.get(`${Number(row.batchId)}_${Number(row.term)}`)
          : null;
      const filterEntry = resolveSubjectSelectionEntry(selectionByKey, {
        courseId: stMeta?.courseId ?? null,
        sessionId: stMeta?.sessionId ?? null,
        term: row.term,
        batchId: row.batchId,
      });
      if (!filterEntry) continue;

      if (!isSubjectAllowedBySelection(row.subjectId, filterEntry)) {
        if (
          row.scheduledStatus !== EXAM_SCHEDULE_STATUS.UNSCHEDULED ||
          row.examDate != null
        ) {
          throw createBadRequestError(
            "Cannot unselect subject because its exam schedule has already been scheduled.",
          );
        }
        deselectedIds.push(Number(row.examScheduleId));
      }
    }

    if (deselectedIds.length > 0) {
      const protectedIds =
        typeof examinationSessionRepository.findProtectedExamScheduleIds ===
        "function"
          ? await examinationSessionRepository.findProtectedExamScheduleIds(
              deselectedIds,
              options,
            )
          : new Set();
      if (protectedIds.size > 0) {
        throw createBadRequestError(
          "Cannot unselect subject because question papers, teachers, rooms, or answer sheets already exist for it.",
        );
      }
      if (
        typeof examinationSessionRepository.deleteExamSchedulesAndMappingsByIds ===
        "function"
      ) {
        await examinationSessionRepository.deleteExamSchedulesAndMappingsByIds(
          deselectedIds,
          options,
        );
      }
    }
  }
  const deselectedIdSet = new Set(deselectedIds);

  const byApsmId = new Map();
  const bySubjectBatchCstm = new Map();
  const bySubjectCstm = new Map();
  const bySubjectBatchTerm = new Map();
  for (const row of existingRows || []) {
    if (deselectedIdSet.has(Number(row.examScheduleId))) continue;
    if (row.assessmentPlanSubjectMappingId != null) {
      byApsmId.set(Number(row.assessmentPlanSubjectMappingId), row);
    }
    if (row.curriculumSubjectTermMappingId != null) {
      bySubjectBatchCstm.set(
        `${Number(row.subjectId)}_${Number(row.batchId || 0)}_${Number(row.curriculumSubjectTermMappingId)}`,
        row,
      );
      if (!bySubjectCstm.has(`${Number(row.subjectId)}_${Number(row.curriculumSubjectTermMappingId)}`)) {
        bySubjectCstm.set(
          `${Number(row.subjectId)}_${Number(row.curriculumSubjectTermMappingId)}`,
          row,
        );
      }
    }
    if (row.term != null) {
      bySubjectBatchTerm.set(
        `${Number(row.subjectId)}_${Number(row.batchId || 0)}_${Number(row.term)}`,
        row,
      );
    }
  }

  const actorUserId =
    options.userId ?? session.updatedBy ?? session.createdBy ?? null;
  const rowsToCreate = [];

  for (const item of candidates) {
    const comp = item.assessmentPlanId
      ? componentByPlanId.get(item.assessmentPlanId)
      : null;
    const resolvedDuration =
      comp?.duration != null ? String(comp.duration) : null;
    const resolvedMaxMarks =
      comp?.weightagePercentage != null
        ? Number(comp.weightagePercentage)
        : null;
    const resolvedType = item.subject?.subjectCategory || "Theory";

    const existing =
      (item.assessmentPlanSubjectMappingId != null &&
        byApsmId.get(item.assessmentPlanSubjectMappingId)) ||
      (item.cstmId != null &&
        bySubjectBatchCstm.get(
          `${item.subjectId}_${item.batchId || 0}_${item.cstmId}`,
        )) ||
      (item.cstmId != null &&
        bySubjectCstm.get(`${item.subjectId}_${item.cstmId}`)) ||
      bySubjectBatchTerm.get(
        `${item.subjectId}_${item.batchId || 0}_${item.term}`,
      ) ||
      null;

    if (existing) {
      const patch = {};
      if (
        existing.assessmentPlanSubjectMappingId == null &&
        item.assessmentPlanSubjectMappingId != null
      ) {
        patch.assessmentPlanSubjectMappingId =
          item.assessmentPlanSubjectMappingId;
      }
      if (existing.batchId == null && item.batchId != null) {
        patch.batchId = item.batchId;
      }
      if (
        existing.curriculumSubjectTermMappingId == null &&
        item.cstmId != null
      ) {
        patch.curriculumSubjectTermMappingId = item.cstmId;
      }
      if (existing.term == null && item.term != null) {
        patch.term = item.term;
      }
      if (
        existing.scheduledStatus === EXAM_SCHEDULE_STATUS.UNSCHEDULED &&
        existing.duration == null &&
        resolvedDuration != null
      ) {
        patch.duration = resolvedDuration;
      }
      if (
        existing.scheduledStatus === EXAM_SCHEDULE_STATUS.UNSCHEDULED &&
        existing.maximumMarks == null &&
        resolvedMaxMarks != null
      ) {
        patch.maximumMarks = resolvedMaxMarks;
      }
      if (Object.keys(patch).length > 0 && actorUserId != null) {
        patch.updatedBy = actorUserId;
      }
      if (
        Object.keys(patch).length > 0 &&
        typeof examinationSessionRepository.updateExamScheduleFieldsById ===
          "function"
      ) {
        await examinationSessionRepository.updateExamScheduleFieldsById(
          existing.examScheduleId,
          patch,
          options,
        );
      }
      continue;
    }

    if (actorUserId == null) continue;

    rowsToCreate.push({
      universityId: session.universityId,
      instituteId: session.instituteId,
      examinationSessionId: Number(examinationSessionId),
      assessmentPlanSubjectMappingId: item.assessmentPlanSubjectMappingId,
      subjectId: item.subjectId,
      batchId: item.batchId,
      curriculumSubjectTermMappingId: item.cstmId,
      term: item.term,
      subjectComponentMappingId: item.subjectComponentMappingId,
      type: resolvedType,
      duration: resolvedDuration,
      maximumMarks: resolvedMaxMarks,
      examDate: null,
      examTime: null,
      examinationSessionSlotId: null,
      published: false,
      scheduledStatus: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
      createdBy: actorUserId,
      updatedBy: actorUserId,
    });
  }

  if (
    rowsToCreate.length > 0 &&
    typeof examinationSessionRepository.bulkCreateExamSchedules === "function"
  ) {
    await examinationSessionRepository.bulkCreateExamSchedules(
      rowsToCreate,
      options,
    );
  }
}

/**
 * Resolve mapped active student counts by `examScheduleId` when the session uses
 * `examination_session_student_subject`, returning `{ useMappedCounts, countByScheduleId }`.
 */
async function resolveSessionMappedScheduleCounts(
  examinationSessionId,
  examScheduleIds = [],
  options = {},
) {
  if (
    typeof examinationSessionStudentSubjectRepository.getMappedSessionIds !==
      "function" ||
    typeof examinationSessionStudentSubjectRepository.countActiveMappedStudentsByExamScheduleIds !==
      "function"
  ) {
    return { useMappedCounts: false, countByScheduleId: new Map() };
  }

  const sessId = Number(examinationSessionId);
  const mappedSessionSet =
    await examinationSessionStudentSubjectRepository.getMappedSessionIds(
      [sessId],
      options,
    );
  if (!mappedSessionSet.has(sessId)) {
    return { useMappedCounts: false, countByScheduleId: new Map() };
  }

  const countByScheduleId =
    await examinationSessionStudentSubjectRepository.countActiveMappedStudentsByExamScheduleIds(
      examScheduleIds,
      options,
    );
  return { useMappedCounts: true, countByScheduleId };
}

/**
 * Idempotently sync default subject mappings in `examination_session_student_subject`
 * for active regular (`isAddedAdditionally = false`) session students.
 * Preserves existing mappings (including `is_active = false` opt-outs) and never
 * auto-maps additional/backlog students across full-term cohorts.
 */
export async function syncStudentSubjectsForSession(
  examinationSessionId,
  options = {},
) {
  if (
    typeof examinationSessionStudentSubjectRepository.syncStudentSubjectsForSession !==
    "function"
  ) {
    return { createdCount: 0 };
  }
  return examinationSessionStudentSubjectRepository.syncStudentSubjectsForSession(
    examinationSessionId,
    options,
  );
}

export async function createExaminationSession(sessionData, options = {}) {
  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_CREATE, async ({ transaction }) => {
    const { terms, academicYearId, ...restData } = sessionData;
    const mainData = {
      ...restData,
      status: EXAMINATION_SESSION_STATUS.DRAFT,
      publishedAt: null,
    };
    const tx = { ...options, transaction };
    const resolvedTerms = await resolveTermItemsWithBatch(terms, transaction);
    const termsToCreate = buildMissingTermRows(resolvedTerms, 0);

    if (termsToCreate.length) {
      await assertTermRowsHaveAssessmentPlanMappings(termsToCreate, {
        ...tx,
        assessmentTypeId: mainData.assessmentTypeId,
      });
    }

    if (mainData.assessmentTypeId) {
      if (termsToCreate.length) {
        await assertNoTermOverlap(
          mainData.assessmentTypeId,
          termsToCreate,
          tx,
        );
      } else {
        const existing =
          await examinationSessionRepository.findExaminationSessionByAssessmentTypeId(
            mainData.assessmentTypeId,
            tx,
          );
        if (existing) {
          throw createBadRequestError(
            "An examination session for this assessment type already exists.",
          );
        }
      }
    }

    const record = await examinationSessionRepository.createExaminationSession(
      mainData,
      tx,
    );

    if (termsToCreate.length) {
      for (const row of termsToCreate) {
        row.examinationSessionId = record.examinationSessionId;
      }
      await examinationSessionRepository.createExaminationSessionTerms(
        termsToCreate,
        tx,
      );
      const actorUserId =
        mainData.updatedBy ?? mainData.createdBy ?? options.userId ?? null;
      await initializeEligibilityRecords(
        record.examinationSessionId,
        academicYearId ?? mainData.academicYearId,
        {
          ...tx,
          termSelections: resolvedTerms,
          userId: actorUserId,
        },
      );
      await syncExamSchedulesForSession(record.examinationSessionId, {
        ...tx,
        termSelections: resolvedTerms,
        userId: actorUserId,
      });
      await syncStudentSubjectsForSession(record.examinationSessionId, {
        ...tx,
        userId: actorUserId,
      });
    }

    return getExaminationSessionById(record.examinationSessionId, tx);
  });
}

export async function getExaminationSessions(filters = {}, options = {}) {
  const {
    search,
    status = "all",
    assessmentTypeId,
    executionType,
    executionProfile,
    universityId,
    instituteId,
    page = 1,
    limit = 10,
  } = filters;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 10);
  const offset = (pageNum - 1) * limitNum;
  const where = {};

  if (assessmentTypeId) where.assessmentTypeId = Number(assessmentTypeId);
  if (universityId) where.universityId = Number(universityId);
  if (instituteId) where.instituteId = Number(instituteId);
  if (executionType) where.executionType = executionType;
  if (executionProfile) where.executionProfile = executionProfile;
  if (search) {
    where[Op.or] = [
      { sessionName: { [Op.like]: `%${search}%` } },
      { executionType: { [Op.like]: `%${search}%` } },
      { executionProfile: { [Op.like]: `%${search}%` } },
    ];
  }

  const lifecycleStatus = status === "all" ? undefined : status;

  const { count, rows } =
    await examinationSessionRepository.findAndCountExaminationSessions(
      { where, limit: limitNum, offset, lifecycleStatus },
      options,
    );

  const sessionIds = rows
    .map((row) => Number(row.examinationSessionId))
    .filter((sid) => Number.isInteger(sid) && sid > 0);
  const draftSessionIds = rows
    .filter((row) => row.status === EXAMINATION_SESSION_STATUS.DRAFT)
    .map((row) => Number(row.examinationSessionId))
    .filter((sid) => Number.isInteger(sid) && sid > 0);

  const hasDeletionBlockerLookup =
    typeof examinationSessionRepository.findDeletionBlockersBySessionIds ===
    "function";
  const hasStudentCountsLookup =
    typeof examinationSessionRepository.findStudentCountsBySessionIds ===
    "function";
  const hasScheduleSubjectLookup =
    typeof examinationSessionRepository.findActiveScheduleSubjectIdsBySessionIds ===
    "function";
  const [
    deletionBlockersBySessionId,
    studentCountsBySessionId,
    scheduleSubjectsBySessionId,
  ] = await Promise.all([
    hasDeletionBlockerLookup && draftSessionIds.length
      ? examinationSessionRepository.findDeletionBlockersBySessionIds(
          draftSessionIds,
          options,
        )
      : new Map(),
    hasStudentCountsLookup && sessionIds.length
      ? examinationSessionRepository.findStudentCountsBySessionIds(
          sessionIds,
          options,
        )
      : new Map(),
    hasScheduleSubjectLookup && sessionIds.length
      ? examinationSessionRepository.findActiveScheduleSubjectIdsBySessionIds(
          sessionIds,
          options,
        )
      : new Map(),
  ]);

  return {
    totalRecords: count,
    totalPages: Math.ceil(count / limitNum),
    currentPage: pageNum,
    pageSize: limitNum,
    data: await Promise.all(
      rows.map((row) =>
        buildSessionSummary(row, {
          ...options,
          hasDeletionBlockerLookup,
          deletionBlocker:
            deletionBlockersBySessionId.get(Number(row.examinationSessionId)) ||
            null,
          hasStudentCountsLookup,
          studentCountSummary:
            studentCountsBySessionId.get(Number(row.examinationSessionId)) ||
            null,
          hasScheduleSubjectLookup,
          scheduleSubjectsBySession:
            scheduleSubjectsBySessionId.get(Number(row.examinationSessionId)) ||
            null,
        }),
      ),
    ),
  };
}

export async function getExaminationSessionById(id, options = {}) {
  const parsedId = Number(id);
  if (Number.isNaN(parsedId)) {
    return null;
  }
  const sessionRecord =
    await examinationSessionRepository.getExaminationSessionById(
      parsedId,
      options,
    );
  return buildSessionSummary(sessionRecord, options);
}

export async function updateExaminationSession(
  id,
  updateData = {},
  options = {},
) {
  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_UPDATE, async ({ transaction }) => {
    const sessionId = Number(id);
    const { terms, academicYearId, ...mainUpdateData } = updateData;
    const tx = { ...options, transaction };

    const currentSession =
      await examinationSessionRepository.getExaminationSessionById(
        sessionId,
        tx,
      );
    if (!currentSession) return null;

    if (
      currentSession.status !== EXAMINATION_SESSION_STATUS.DRAFT &&
      mainUpdateData.status === EXAMINATION_SESSION_STATUS.DRAFT
    ) {
      throw createBadRequestError(
        `Cannot revert examination session from '${currentSession.status}' back to 'Draft'.`,
      );
    }

    if (Object.keys(mainUpdateData).length) {
      await examinationSessionRepository.updateExaminationSession(
        sessionId,
        mainUpdateData,
        tx,
      );
    }

    let resolvedTermsForSync = null;

    if (Array.isArray(terms) && terms.length) {
      const existingTerms =
        await examinationSessionRepository.findExaminationSessionTerms(
          sessionId,
          tx,
        );
      const existingTermSet = new Set();
      const existingByCourseSessionTerm = new Map();
      for (const row of existingTerms) {
        const courseId = row.courseId != null ? Number(row.courseId) : null;
        const sessionIdValue =
          row.sessionId != null ? Number(row.sessionId) : null;
        const batchId = row.batchId != null ? Number(row.batchId) : null;
        const termNum = Number(row.term);
        existingTermSet.add(
          `${courseId}_${sessionIdValue}_${termNum}_${batchId}`,
        );
        existingTermSet.add(`${courseId}_${sessionIdValue}_${termNum}_null`);
        existingByCourseSessionTerm.set(
          `${courseId}_${sessionIdValue}_${termNum}`,
          row,
        );
      }

      const resolvedTerms = await resolveTermItemsWithBatch(terms, transaction);
      resolvedTermsForSync = resolvedTerms;

      // Update batchId / remarks / includeElectives on existing term rows if needed
      for (const item of resolvedTerms) {
        const cId = item.courseId != null ? Number(item.courseId) : null;
        const sId = item.sessionId != null ? Number(item.sessionId) : null;
        const bId = item.batchId != null ? Number(item.batchId) : null;
        const tNum = Number(item.term);
        const existingRow = existingByCourseSessionTerm.get(
          `${cId}_${sId}_${tNum}`,
        );
        if (existingRow) {
          item.examinationSessionTermId = existingRow.examinationSessionTermId;
          existingTermSet.add(`${cId}_${sId}_${tNum}_${bId}`);
          const updates = {};
          if (bId != null && Number(existingRow.batchId) !== bId) {
            updates.batchId = bId;
          }
          if (
            item.includeElectives !== undefined &&
            existingRow.includeElectives !== item.includeElectives
          ) {
            updates.includeElectives = item.includeElectives;
          }
          if (
            item.remarks !== undefined &&
            existingRow.remarks !== item.remarks
          ) {
            updates.remarks = item.remarks;
          }
          if (Object.keys(updates).length > 0) {
            await model.examinationSessionTermModel.update(updates, {
              where: {
                examinationSessionTermId: existingRow.examinationSessionTermId,
              },
              transaction,
            });
          }
        }
      }

      const termsToCreate = buildMissingTermRows(
        resolvedTerms,
        sessionId,
        existingTermSet,
      );

      if (termsToCreate.length) {
        const assessmentTypeId = Number(
          mainUpdateData.assessmentTypeId != null
            ? mainUpdateData.assessmentTypeId
            : currentSession.assessmentTypeId,
        );
        await assertNoTermOverlap(
          assessmentTypeId,
          termsToCreate,
          tx,
          sessionId,
        );
        await assertTermRowsHaveAssessmentPlanMappings(termsToCreate, {
          ...tx,
          assessmentTypeId,
          academicYearId:
            mainUpdateData.academicYearId != null
              ? mainUpdateData.academicYearId
              : currentSession.academicYearId,
        });
        await examinationSessionRepository.createExaminationSessionTerms(
          termsToCreate,
          tx,
        );
      }
    }

    const actorUserId = mainUpdateData.updatedBy ?? options.userId ?? null;
    await initializeEligibilityRecords(
      sessionId,
      academicYearId ?? mainUpdateData.academicYearId,
      {
        ...tx,
        termSelections: resolvedTermsForSync || undefined,
        userId: actorUserId,
      },
    );
    await syncExamSchedulesForSession(sessionId, {
      ...tx,
      termSelections: resolvedTermsForSync || undefined,
      userId: actorUserId,
    });
    await syncStudentSubjectsForSession(sessionId, {
      ...tx,
      userId: actorUserId,
    });

    return getExaminationSessionById(sessionId, tx);
  });
}

export async function deleteExaminationSession(id, options = {}) {
  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_DELETE, async ({ transaction }) => {
    const sessionId = Number(id);
    const tx = { ...options, transaction };
    const existing =
      await examinationSessionRepository.getExaminationSessionById(
        sessionId,
        tx,
      );
    if (!existing) {
      return null;
    }

    if (existing.status !== EXAMINATION_SESSION_STATUS.DRAFT) {
      throw createBadRequestError(
        `Cannot delete examination session with status '${existing.status}'. Active or completed examination sessions cannot be deleted.`,
      );
    }

    if (
      typeof examinationSessionRepository.findSessionDeletionBlocker ===
      "function"
    ) {
      const blocker =
        await examinationSessionRepository.findSessionDeletionBlocker(
          sessionId,
          tx,
        );
      if (blocker) {
        throw createBadRequestError(
          `Cannot delete examination session because ${blocker} already exist for this session.`,
        );
      }
    }

    if (
      typeof examinationSessionRepository.deleteDraftSessionSetupRecords ===
      "function"
    ) {
      await examinationSessionRepository.deleteDraftSessionSetupRecords(
        sessionId,
        tx,
      );
    }

    await examinationSessionRepository.deleteExaminationSession(sessionId, tx);
    return { message: "Examination session deleted successfully" };
  });
}

export async function createExaminationSessionTerm(termData, options = {}) {
  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_TERM_CREATE, async ({ transaction }) => {
    if (
      Array.isArray(termData.studentIds) &&
      Array.isArray(termData.excludeStudentIds)
    ) {
      const excludeSet = new Set(termData.excludeStudentIds.map(Number));
      const overlapIds = [];
      for (const rawId of termData.studentIds) {
        const numericId = Number(rawId);
        if (excludeSet.has(numericId)) overlapIds.push(numericId);
      }
      if (overlapIds.length > 0) {
        throw createBadRequestError(
          `Student ID(s) [${overlapIds.join(", ")}] cannot appear in both studentIds and excludeStudentIds.`,
        );
      }
    }

    const examinationSessionId = Number(termData.examinationSessionId);
    const termNumber = Number(termData.term);
    let courseId =
      termData.courseId != null ? Number(termData.courseId) : null;
    let sessionId =
      termData.sessionId != null ? Number(termData.sessionId) : null;
    const actorUserId =
      options.userId ??
      options.user?.userId ??
      options.user?.id ??
      termData.updatedBy ??
      termData.createdBy ??
      null;

    if (termData.batchId != null) {
      const batch = await model.batchModel.findByPk(termData.batchId, {
        attributes: ["batchId", "sessionId"],
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "courseId"],
          },
        ],
        transaction,
      });
      if (batch) {
        sessionId = batch.sessionId;
        if (batch.session) {
          courseId = batch.session.courseId;
        }
      }
    }

    const tx = { ...options, transaction };

    const existingTerms =
      await examinationSessionRepository.findExaminationSessionTerms(
        examinationSessionId,
        tx,
      );
    for (const existing of existingTerms) {
      const existingCourseId =
        existing.courseId != null ? Number(existing.courseId) : null;
      const existingSessionId =
        existing.sessionId != null ? Number(existing.sessionId) : null;
      if (
        Number(existing.term) === termNumber &&
        existingCourseId === courseId &&
        existingSessionId === sessionId
      ) {
        if (
          termData.studentIds !== undefined ||
          termData.excludeStudentIds !== undefined
        ) {
          await initializeEligibilityRecords(
            examinationSessionId,
            undefined,
            {
              ...tx,
              userId: actorUserId,
              termSelections: [
                {
                  examinationSessionTermId: existing.examinationSessionTermId,
                  term: termNumber,
                  courseId,
                  sessionId,
                  batchId: existing.batchId ?? termData.batchId ?? null,
                  studentIds: termData.studentIds,
                  excludeStudentIds: termData.excludeStudentIds,
                },
              ],
            },
          );
          await syncStudentSubjectsForSession(examinationSessionId, {
            ...tx,
            userId: actorUserId,
          });
        }
        return existing;
      }
    }

    const session =
      await examinationSessionRepository.getExaminationSessionById(
        examinationSessionId,
        tx,
      );
    if (!session) {
      throw createBadRequestError("Examination session not found.");
    }

    let batchId = termData.batchId != null ? Number(termData.batchId) : null;
    if (!batchId && sessionId) {
      const sessionBatches = await model.batchModel.findAll({
        where: { sessionId },
        attributes: ["batchId", "batch"],
        order: [["batch", "DESC"]],
        transaction,
      });
      if (sessionBatches.length > 0) {
        let termsPerYear = 2;
        if (courseId) {
          const c = await model.courseModel.findByPk(courseId, {
            attributes: ["termType"],
            transaction,
          });
          if (c) {
            const tt = String(c.termType || "").toLowerCase();
            if (tt.startsWith("year")) termsPerYear = 1;
            else if (tt.startsWith("tri")) termsPerYear = 3;
            else if (tt.startsWith("quar")) termsPerYear = 4;
            else termsPerYear = 2;
          }
        }
        const yearNum = Math.max(1, Math.ceil(termNumber / termsPerYear));
        const idx = yearNum - 1;
        batchId =
          idx >= 0 && idx < sessionBatches.length
            ? sessionBatches[idx].batchId
            : sessionBatches[sessionBatches.length - 1].batchId;
      }
    }

    await assertNoTermOverlap(
      session.assessmentTypeId,
      [{
        term: termNumber,
        courseId,
        sessionId,
        batchId,
      }],
      tx,
      examinationSessionId,
    );

    await assertCurriculumSubjectsHaveAssessmentPlanMapping(
      {
        courseId,
        sessionId,
        batchId,
        term: termNumber,
        assessmentTypeId: session.assessmentTypeId,
        academicYearId: session.academicYearId,
      },
      tx,
    );

    const record =
      await examinationSessionRepository.createExaminationSessionTerm(
        {
          examinationSessionId,
          term: termNumber,
          courseId,
          sessionId,
          batchId,
          includeElectives: termData.includeElectives,
          remarks: termData.remarks,
        },
        tx,
      );

    await initializeEligibilityRecords(
      examinationSessionId,
      undefined,
      {
        ...tx,
        userId: actorUserId,
        termSelections: [
          {
            examinationSessionTermId: record.examinationSessionTermId,
            term: termNumber,
            courseId,
            sessionId,
            batchId,
            studentIds: termData.studentIds,
            excludeStudentIds: termData.excludeStudentIds,
          },
        ],
      },
    );
    await syncExamSchedulesForSession(examinationSessionId, {
      ...tx,
      userId: actorUserId,
    });
    await syncStudentSubjectsForSession(examinationSessionId, {
      ...tx,
      userId: actorUserId,
    });

    return record;
  });
}

export async function deleteExaminationSessionTerm(
  param,
  options = {},
) {
  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_TERM_DELETE, async ({ transaction }) => {
    let existing = null;
    if (typeof param === "object" && param !== null) {
      if (param.examinationSessionTermId) {
        existing = await examinationSessionRepository.findExaminationSessionTermById(
          param.examinationSessionTermId,
          { ...options, transaction },
        );
      } else if (param.examinationSessionId && param.term) {
        let courseId = param.courseId ? Number(param.courseId) : null;
        let sessionId = param.sessionId ? Number(param.sessionId) : null;
        if (param.batchId) {
          const batch = await model.batchModel.findByPk(param.batchId, {
            attributes: ["batchId", "sessionId"],
            include: [{ model: model.sessionModel, as: "session", attributes: ["sessionId", "courseId"] }],
            transaction,
          });
          if (batch) {
            sessionId = batch.sessionId;
            if (batch.session) courseId = batch.session.courseId;
          }
        }
        const terms = await examinationSessionRepository.findExaminationSessionTerms(
          Number(param.examinationSessionId),
          { ...options, transaction },
        );
        existing = terms.find((t) => {
          const tTerm = Number(t.term);
          const tCourseId = t.courseId ? Number(t.courseId) : null;
          const tSessionId = t.sessionId ? Number(t.sessionId) : null;
          return (
            tTerm === Number(param.term) &&
            (!courseId || tCourseId === courseId) &&
            (!sessionId || tSessionId === sessionId)
          );
        });
      }
    } else {
      existing = await examinationSessionRepository.findExaminationSessionTermById(
        param,
        { ...options, transaction },
      );
    }

    if (!existing) {
      return null;
    }

    await assertTermsCanBeUnmapped(
      existing.examinationSessionId,
      [existing],
      { ...options, transaction },
    );

    const linkedStudentIds =
      await examinationSessionEligibilityRepo.getEligibilityIdsBySessionAndTerm(
        existing.examinationSessionId,
        existing.examinationSessionTermId,
        { ...options, transaction },
      );
    if (linkedStudentIds.length > 0) {
      const protectedStudentIds =
        await examinationSessionEligibilityRepo.findStudentsWithHallTicketOrSeatInSession(
          existing.examinationSessionId,
          linkedStudentIds,
          { ...options, transaction },
        );
      if (protectedStudentIds.length > 0) {
        throw createBadRequestError(
          `Cannot unmap term ${existing.term}: hall ticket or exam seat already exists for student(s) [${protectedStudentIds.join(", ")}].`,
        );
      }
      await examinationSessionEligibilityRepo.deleteEligibilityRecordsBySessionAndTerm(
        existing.examinationSessionId,
        existing.examinationSessionTermId,
        { ...options, transaction },
      );
    }

    if (
      typeof examinationSessionRepository.deleteUnscheduledExamSchedulesForTerm ===
      "function"
    ) {
      await examinationSessionRepository.deleteUnscheduledExamSchedulesForTerm(
        existing.examinationSessionId,
        existing.term,
        { ...options, transaction, batchId: existing.batchId ?? null },
      );
    }

    await examinationSessionRepository.deleteExaminationSessionTerm(
      existing.examinationSessionTermId,
      { ...options, transaction },
    );
    return { message: "Examination session term mapping deleted successfully" };
  });
}

/**
 * Activate (re-add/reactivate) or deactivate (exclude) students inside an examination session
 * without creating duplicate (student_id, examination_session_id) rows.
 */
export async function updateExaminationSessionStudentsStatus(
  data = {},
  options = {},
) {
  return withAuditEvent(
    AUDIT_EVENTS.EXAMINATION_SESSION_STUDENTS_STATUS_UPDATE,
    async ({ transaction }) => {
      const examinationSessionId = Number(data.examinationSessionId);
      const requestedEstId =
        data.examinationSessionTermId != null
          ? Number(data.examinationSessionTermId)
          : null;
      const actorUserId =
        options.userId ??
        options.user?.userId ??
        options.user?.id ??
        data.userId ??
        null;

      const hasSingleMode =
        data.studentIds !== undefined || data.isActive !== undefined;
      const hasSplitMode =
        data.activeStudentIds !== undefined ||
        data.inactiveStudentIds !== undefined;

      if (hasSingleMode && hasSplitMode) {
        throw createBadRequestError(
          "Provide either (studentIds with isActive) or activeStudentIds/inactiveStudentIds, not mixed.",
        );
      }

      const collectUniqueIds = (rawList, fieldName) => {
        const list = [];
        const localSeen = new Set();
        for (const rawId of rawList || []) {
          const numericId = Number(rawId);
          if (!Number.isInteger(numericId) || numericId <= 0) {
            throw createBadRequestError(
              `${fieldName} must contain positive integers.`,
            );
          }
          if (!localSeen.has(numericId)) {
            localSeen.add(numericId);
            list.push(numericId);
          }
        }
        return list;
      };

      const desiredStatusByStudentId = new Map();
      const targetStudentIds = [];
      const activeIdsToActivate = [];
      const inactiveIdsToDeactivate = [];

      if (hasSplitMode) {
        const activeList = collectUniqueIds(
          data.activeStudentIds,
          "activeStudentIds",
        );
        const inactiveList = collectUniqueIds(
          data.inactiveStudentIds,
          "inactiveStudentIds",
        );
        const activeSet = new Set(activeList);
        const overlapIds = [];
        for (const sid of inactiveList) {
          if (activeSet.has(sid)) overlapIds.push(sid);
        }
        if (overlapIds.length > 0) {
          throw createBadRequestError(
            `Student ID(s) [${overlapIds.join(", ")}] cannot appear in both activeStudentIds and inactiveStudentIds.`,
          );
        }
        for (const sid of activeList) {
          desiredStatusByStudentId.set(sid, true);
          targetStudentIds.push(sid);
          activeIdsToActivate.push(sid);
        }
        for (const sid of inactiveList) {
          desiredStatusByStudentId.set(sid, false);
          targetStudentIds.push(sid);
          inactiveIdsToDeactivate.push(sid);
        }
        if (!targetStudentIds.length) {
          throw createBadRequestError(
            "Provide at least one studentId in activeStudentIds or inactiveStudentIds.",
          );
        }
      } else {
        if (typeof data.isActive !== "boolean") {
          throw createBadRequestError("isActive boolean is required.");
        }
        const singleIsActive = data.isActive;
        const list = collectUniqueIds(data.studentIds, "studentIds");
        if (!list.length) {
          throw createBadRequestError(
            "studentIds must contain at least one studentId.",
          );
        }
        for (const sid of list) {
          desiredStatusByStudentId.set(sid, singleIsActive);
          targetStudentIds.push(sid);
          if (singleIsActive) {
            activeIdsToActivate.push(sid);
          } else {
            inactiveIdsToDeactivate.push(sid);
          }
        }
      }

      const tx = { ...options, transaction };
      const session =
        await examinationSessionRepository.getExaminationSessionById(
          examinationSessionId,
          tx,
        );
      if (!session) {
        throw createBadRequestError("Examination session not found.");
      }

      const sessionTerms =
        await examinationSessionRepository.findExaminationSessionTerms(
          examinationSessionId,
          tx,
        );
      if (requestedEstId != null) {
        const matchingEst = (sessionTerms || []).find(
          (t) => Number(t.examinationSessionTermId) === requestedEstId,
        );
        if (!matchingEst) {
          throw createBadRequestError(
            "examinationSessionTermId does not belong to this examination session.",
          );
        }
      }

      const existingInstances =
        await examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
          examinationSessionId,
          targetStudentIds,
          tx,
        );
      const existingByStudentId = new Map();
      for (const row of existingInstances || []) {
        existingByStudentId.set(Number(row.studentId), row);
      }

      const academicYearId = await resolveSessionAcademicYearId(
        session,
        data.academicYearId ?? session.academicYearId,
        transaction,
      );

      let needsCohortLookup = requestedEstId != null;
      for (const sid of targetStudentIds) {
        const existing = existingByStudentId.get(sid);
        const targetIsActive = desiredStatusByStudentId.get(sid);
        if (
          !existing ||
          (targetIsActive && existing.examinationSessionTermId == null)
        ) {
          needsCohortLookup = true;
          break;
        }
      }

      let cohortByStudentId = new Map();
      if (needsCohortLookup) {
        const rawStudentsList =
          await studentHallTicketRepository.getStudentsByExaminationSessionId(
            examinationSessionId,
            {
              purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.ELIGIBILITY_SYNC,
              academicYearId,
            },
            transaction,
          );
        const lookup = buildCohortStudentLookup(rawStudentsList, sessionTerms);
        cohortByStudentId = lookup.cohortByStudentId;
      }

      const notInCohortIds = [];
      const mismatchedEstIds = [];
      for (const sid of targetStudentIds) {
        const existing = existingByStudentId.get(sid);
        const cohortEntry = cohortByStudentId.get(sid);

        if (!existing && !cohortEntry) {
          notInCohortIds.push(sid);
          continue;
        }

        if (requestedEstId != null) {
          const resolvedEstId =
            cohortEntry?.matchedEstId ??
            (existing?.examinationSessionTermId != null
              ? Number(existing.examinationSessionTermId)
              : null);
          if (resolvedEstId != null && resolvedEstId !== requestedEstId) {
            mismatchedEstIds.push(sid);
          }
        }
      }

      if (notInCohortIds.length > 0) {
        throw createBadRequestError(
          `Student(s) [${notInCohortIds.join(", ")}] do not belong to any mapped term cohort for this examination session.`,
        );
      }

      if (mismatchedEstIds.length > 0) {
        throw createBadRequestError(
          `Student(s) [${mismatchedEstIds.join(", ")}] do not belong to examinationSessionTermId ${requestedEstId}.`,
        );
      }

      if (inactiveIdsToDeactivate.length > 0) {
        const protectedIds =
          await examinationSessionEligibilityRepo.findStudentsWithHallTicketOrSeatInSession(
            examinationSessionId,
            inactiveIdsToDeactivate,
            tx,
          );
        if (protectedIds.length > 0) {
          throw createBadRequestError(
            `Cannot deactivate student(s) [${protectedIds.join(", ")}] because hall ticket or exam seat already exists in this examination session.`,
          );
        }
      }

      let updatedCount = 0;
      const recordsToCreate = [];

      for (const sid of targetStudentIds) {
        const existing = existingByStudentId.get(sid);
        const cohortEntry = cohortByStudentId.get(sid);
        const targetIsActive = desiredStatusByStudentId.get(sid);

        if (existing) {
          const existingEstId =
            existing.examinationSessionTermId != null
              ? Number(existing.examinationSessionTermId)
              : null;
          const targetEstId =
            requestedEstId ?? cohortEntry?.matchedEstId ?? existingEstId;
          const currentIsActive = existing.isActive !== false;

          const patch = {};
          if (currentIsActive !== targetIsActive) {
            patch.isActive = targetIsActive;
          }
          if (targetEstId != null && existingEstId !== targetEstId) {
            patch.examinationSessionTermId = targetEstId;
          }
          if (
            !existing.isAddedAdditionally &&
            existing.classSectionTermId !== undefined &&
            cohortEntry?.matchedCstId != null &&
            (existing.classSectionTermId == null ||
              Number(existing.classSectionTermId) !== cohortEntry.matchedCstId)
          ) {
            patch.classSectionTermId = cohortEntry.matchedCstId;
          }
          if (Object.keys(patch).length > 0) {
            if (actorUserId != null) patch.updatedBy = Number(actorUserId);
            await examinationSessionEligibilityRepo.updateEligibilityFieldsById(
              existing.examinationSessionStudentId,
              patch,
              tx,
            );
            updatedCount += 1;
          }
          continue;
        }

        const student = cohortEntry.raw.student;
        const { initialStatus, reviewReason } =
          computeStudentEligibilityStatusAndReason(cohortEntry.raw);
        const record = {
          universityId: student.universityId || session.universityId,
          instituteId: student.instituteId || session.instituteId,
          academicYearId,
          studentId: sid,
          examinationSessionId,
          classSectionTermId: cohortEntry.matchedCstId ?? null,
          examinationSessionTermId: requestedEstId ?? cohortEntry.matchedEstId,
          status: initialStatus,
          reviewReason,
          isActive: targetIsActive,
          isAddedAdditionally: false,
        };
        if (actorUserId != null) {
          record.createdBy = Number(actorUserId);
          record.updatedBy = Number(actorUserId);
        }
        recordsToCreate.push(record);
      }

      if (recordsToCreate.length > 0) {
        await examinationSessionEligibilityRepo.bulkCreateRecords(
          recordsToCreate,
          tx,
        );
      }

      if (activeIdsToActivate.length > 0) {
        await syncStudentSubjectsForSession(examinationSessionId, {
          ...tx,
          studentIds: activeIdsToActivate,
          userId: actorUserId,
        });
      }

      if (hasSplitMode) {
        return {
          examinationSessionId,
          updatedCount,
          createdCount: recordsToCreate.length,
          activeStudentIds: activeIdsToActivate,
          inactiveStudentIds: inactiveIdsToDeactivate,
          studentIds: targetStudentIds,
        };
      }

      return {
        examinationSessionId,
        isActive: Boolean(data.isActive),
        updatedCount,
        createdCount: recordsToCreate.length,
        studentIds: targetStudentIds,
      };
    },
  );
}

function matchesEvaluationPattern(targetPattern, filter) {
  if (!filter) return true;
  const normalizedFilter = String(filter).toUpperCase().trim();
  const normalizedTarget = targetPattern ? String(targetPattern).toUpperCase().trim() : null;

  if (!normalizedTarget) return false;

  if (normalizedFilter === "INTERNAL") {
    return (
      normalizedTarget === "INTERNAL_ONLY" ||
      normalizedTarget === "INTERNAL_EXTERNAL"
    );
  }

  if (normalizedFilter === "EXTERNAL") {
    return (
      normalizedTarget === "EXTERNAL_ONLY" ||
      normalizedTarget === "INTERNAL_EXTERNAL"
    );
  }

  return normalizedTarget === normalizedFilter;
}

/**
 * Courses / terms for an exam setup type.
 * Terms = curriculum (batch from curriculum_batch_mapping); counts from assessment plan mapping.
 * Response terms omit the subjects array.
 */
export async function getClassSectionTermsBySetupType(
  examSetupTypeId,
  options = {},
) {
  const setupTypeId = await getSetupTypeId(examSetupTypeId, options);
  if (!setupTypeId) return [];

  const planIds = await getAssessmentPlanIds(setupTypeId, options);
  if (!planIds.length) return [];

  const [plans, mappings] = await Promise.all([
    examinationSessionRepository.findAssessmentPlansByIds(planIds, options),
    examinationSessionRepository.findAssessmentPlanSubjectMappings(
      { assessmentPlanId: { [Op.in]: planIds } },
      options,
    ),
  ]);

  const courseIdList = [];
  for (const plan of plans) {
    if (plan.courseId) courseIdList.push(plan.courseId);
  }
  for (const m of mappings) {
    const plain = m.get ? m.get({ plain: true }) : m;
    const courseId =
      plain.courseId ||
      plain.assessmentPlan?.courseId ||
      plain.batch?.session?.courseId ||
      plain.curriculumSubjectTermMapping?.curriculum?.courseId;
    if (courseId) courseIdList.push(courseId);
  }
  const courseIds = uniqueValues(courseIdList);
  if (!courseIds.length) return [];

  // examSetupTypeId → plans/mappings → all course terms, grouped by courseId + sessionId.
  const activeYearOptions = {
    ...options,
    academicYearId: options.academicYearId || undefined,
  };
  const [
    { academicYearId, rows: batchTermRows },
    { rows: subjectRows },
  ] = await Promise.all([
    findActiveYearBatchTermsByCourseIds(courseIds, activeYearOptions),
    findCurriculumSubjectsForActiveYear(
      { courseIds, academicYearId: options.academicYearId },
      activeYearOptions,
    ),
  ]);

  const groupKeys = new Map();
  // groupKey → `${batch}_${term}` → Set(subjectId) — same cohort
  const mappedByGroupBatchTerm = new Map();

  function groupKeyOf(courseId, sessionId) {
    return `${Number(courseId)}_${sessionId != null ? Number(sessionId) : 0}`;
  }

  function ensureGroup(courseId, sessionId, academicYearIdValue) {
    const key = groupKeyOf(courseId, sessionId);
    if (!groupKeys.has(key)) {
      groupKeys.set(key, {
        courseId: Number(courseId),
        sessionId: sessionId != null ? Number(sessionId) : null,
        academicYearId:
          academicYearIdValue != null
            ? Number(academicYearIdValue)
            : academicYearId,
      });
    }
    return key;
  }

  function addToNestedSet(rootMap, groupKey, nestedKey, subjectId) {
    if (!rootMap.has(groupKey)) rootMap.set(groupKey, new Map());
    const nested = rootMap.get(groupKey);
    if (!nested.has(nestedKey)) nested.set(nestedKey, new Set());
    nested.get(nestedKey).add(Number(subjectId));
  }

  for (const m of mappings) {
    const plain = m.get ? m.get({ plain: true }) : m;
    const courseId =
      plain.courseId ||
      plain.assessmentPlan?.courseId ||
      plain.batch?.session?.courseId ||
      plain.curriculumSubjectTermMapping?.curriculum?.courseId;
    const sessionId =
      plain.sessionId ||
      plain.batch?.sessionId ||
      plain.batch?.session?.sessionId ||
      null;

    if (!courseId) continue;
    const key = ensureGroup(courseId, sessionId, plain.academicYearId);

    const batchYear = plain.batch?.batch != null ? Number(plain.batch.batch) : null;
    const term =
      plain.curriculumSubjectTermMapping?.term != null
        ? Number(plain.curriculumSubjectTermMapping.term)
        : null;

    if (batchYear != null && term != null) {
      addToNestedSet(
        mappedByGroupBatchTerm,
        key,
        `${batchYear}_${term}`,
        plain.subjectId,
      );
    }
  }

  for (const courseId of courseIds) {
    let hasGroup = false;
    for (const group of groupKeys.values()) {
      if (group.courseId === Number(courseId)) {
        hasGroup = true;
        break;
      }
    }
    if (!hasGroup) {
      ensureGroup(courseId, null, academicYearId);
    }
  }

  // groupKey → curriculumBatchTermMappingId → term bucket
  const termsByGroup = new Map();

  function upsertBucketSubject(bucket, subjectId, meta = {}) {
    const sid = Number(subjectId);
    if (!bucket || !sid) return;
    const prev = bucket.subjectsById.get(sid) || { subjectId: sid };
    bucket.subjectsById.set(sid, {
      subjectId: sid,
      subjectName: meta.subjectName ?? prev.subjectName ?? null,
      subjectCode: meta.subjectCode ?? prev.subjectCode ?? null,
      subjectType: meta.subjectType ?? prev.subjectType ?? null,
      subjectCategory: meta.subjectCategory ?? prev.subjectCategory ?? null,
      shortName: meta.shortName ?? prev.shortName ?? null,
      credit: meta.credit ?? prev.credit ?? null,
      curriculumSubjectTermMappingId:
        meta.curriculumSubjectTermMappingId ?? prev.curriculumSubjectTermMappingId ?? null,
      assessmentPlanSubjectMappingId:
        meta.assessmentPlanSubjectMappingId ?? prev.assessmentPlanSubjectMappingId ?? null,
      assessmentPlanId: meta.assessmentPlanId ?? prev.assessmentPlanId ?? null,
      planName: meta.planName ?? prev.planName ?? null,
    });
  }

  function ensureTermBucket(
    courseId,
    sessionId,
    term,
    batch,
    yearNumber,
    curriculumBatchTermMappingId,
    batchId,
  ) {
    const cid = Number(courseId);
    const sid = sessionId != null ? Number(sessionId) : null;
    const gKey = groupKeyOf(cid, sid);
    const cbtmId = Number(curriculumBatchTermMappingId);
    const t = toIntegerNumber(term);
    const b = toIntegerNumber(batch);
    if (!cbtmId || !decimalGreaterThan(b, 0) || !decimalGreaterThan(t, 0)) {
      return null;
    }

    if (!termsByGroup.has(gKey)) termsByGroup.set(gKey, new Map());
    const termMap = termsByGroup.get(gKey);
    if (!termMap.has(cbtmId)) {
      termMap.set(cbtmId, {
        term: t,
        batch: b,
        batchId: batchId != null ? Number(batchId) : null,
        yearNumber: yearNumber != null ? Number(yearNumber) : null,
        curriculumBatchTermMappingId: cbtmId,
        subjectIds: new Set(),
        subjectsById: new Map(),
      });
    } else if (batchId != null && termMap.get(cbtmId).batchId == null) {
      termMap.get(cbtmId).batchId = Number(batchId);
    }
    return termMap.get(cbtmId);
  }

  for (const row of batchTermRows) {
    ensureTermBucket(
      row.courseId,
      row.sessionId,
      row.term,
      row.batch,
      row.yearNumber,
      row.curriculumBatchTermMappingId,
      row.batchId,
    );
  }

  for (const row of subjectRows) {
    const bucket = ensureTermBucket(
      row.courseId,
      row.sessionId,
      row.term,
      row.batch,
      row.yearNumber,
      row.curriculumBatchTermMappingId,
      row.batchId,
    );
    if (!bucket) continue;
    bucket.subjectIds.add(Number(row.subjectId));
    upsertBucketSubject(bucket, row.subjectId, {
      ...(row.subject || {}),
      credit: row.credit,
      curriculumSubjectTermMappingId: row.curriculumSubjectTermMappingId,
    });
  }

  // Only link mapped subject IDs to active-year term buckets.
  for (const m of mappings) {
    const plain = m.get ? m.get({ plain: true }) : m;
    const courseId =
      plain.courseId ||
      plain.assessmentPlan?.courseId ||
      plain.batch?.session?.courseId ||
      plain.curriculumSubjectTermMapping?.curriculum?.courseId;
    const sessionId =
      plain.sessionId ||
      plain.batch?.sessionId ||
      plain.batch?.session?.sessionId ||
      null;
    const batchYear = plain.batch?.batch != null ? Number(plain.batch.batch) : null;
    const term =
      plain.curriculumSubjectTermMapping?.term != null
        ? Number(plain.curriculumSubjectTermMapping.term)
        : null;

    if (!courseId || batchYear == null || term == null) continue;
    const gKey = groupKeyOf(courseId, sessionId);
    const termMap = termsByGroup.get(gKey);
    if (termMap) {
      for (const bucket of termMap.values()) {
        if (bucket.batch === batchYear && bucket.term === term) {
          bucket.subjectIds.add(Number(plain.subjectId));
          upsertBucketSubject(bucket, plain.subjectId, {
            ...(plain.curriculumSubjectTermMapping?.subject || {}),
            credit: plain.curriculumSubjectTermMapping?.credit,
            curriculumSubjectTermMappingId:
              plain.curriculumSubjectTermMappingId ??
              plain.curriculumSubjectTermMapping?.curriculumSubjectTermMappingId,
            assessmentPlanSubjectMappingId: plain.assessmentPlanSubjectMappingId,
            assessmentPlanId: plain.assessmentPlanId,
            planName: plain.assessmentPlan?.planName,
          });
          if (!bucket.batchId && plain.batchId) {
            bucket.batchId = Number(plain.batchId);
          }
        }
      }
    }
  }

  const groups = [...groupKeys.values()];
  const courseIdsOut = [];
  const sessionIdsOut = [];
  for (const group of groups) {
    courseIdsOut.push(group.courseId);
    if (group.sessionId != null) sessionIdsOut.push(group.sessionId);
  }

  const [courses, sessions, courseSessionMappings, batchRecords] = await Promise.all([
    examinationSessionRepository.findCoursesByIds(
      uniqueValues(courseIdsOut),
      options,
    ),
    examinationSessionRepository.findSessionsByIds(
      uniqueValues(sessionIdsOut),
      options,
    ),
    examinationSessionRepository.findSessionCourseMappingsByCoursesAndSessions(
      uniqueValues(courseIdsOut),
      uniqueValues(sessionIdsOut),
      options,
    ),
    uniqueValues(sessionIdsOut).length > 0
      ? model.batchModel.findAll({
        where: { sessionId: { [Op.in]: uniqueValues(sessionIdsOut) } },
        attributes: ["batchId", "sessionId", "batch"],
        transaction: options.transaction,
      })
      : Promise.resolve([]),
  ]);

  const courseMap = new Map();
  for (const course of courses) courseMap.set(course.courseId, course);
  const sessionMap = new Map();
  for (const session of sessions) sessionMap.set(session.sessionId, session);
  const csmMap = new Map();
  for (const row of courseSessionMappings) {
    const plain = row.get ? row.get({ plain: true }) : row;
    csmMap.set(
      `${plain.courseId}_${plain.sessionId}`,
      plain.sessionCourseMappingId,
    );
  }
  const sessionBatchMap = new Map();
  for (const b of batchRecords) {
    sessionBatchMap.set(`${b.sessionId}_${b.batch}`, b.batchId);
  }

  // Pre-fetch Academic Regulation for all candidate batches across groups
  const candidateBatchIds = [];
  for (const b of batchRecords) {
    if (b.batchId) candidateBatchIds.push(b.batchId);
  }
  for (const group of groups) {
    const groupKey = groupKeyOf(group.courseId, group.sessionId);
    const termMap = termsByGroup.get(groupKey);
    if (termMap) {
      for (const bucket of termMap.values()) {
        const resolvedBatchId =
          bucket.batchId ||
          (group.sessionId
            ? sessionBatchMap.get(`${group.sessionId}_${bucket.batch}`) || null
            : null);
        if (resolvedBatchId) candidateBatchIds.push(resolvedBatchId);
      }
    }
  }

  const allBatchIds = uniqueValues(candidateBatchIds).filter(Boolean);
  const batchRegulationMap = new Map();

  if (allBatchIds.length > 0) {
    const regMappings = await model.academicRegulationCourseMappingModel.findAll({
      where: { batchId: { [Op.in]: allBatchIds } },
      include: [
        {
          model: model.academicRegulationModel,
          as: "academicRegulation",
          attributes: [
            "academicRegulationId",
            "regulationCode",
            "regulationName",
            "evaluationPattern",
          ],
          include: [
            {
              model: model.academicRegulationAssesmentSchemeModel,
              as: "assessmentSchemes",
              attributes: ["id", "name", "evaluationPattern"],
              required: false,
            },
          ],
          required: false,
        },
      ],
      transaction: options.transaction,
    });

    for (const rm of regMappings) {
      const plain = rm.get ? rm.get({ plain: true }) : rm;
      if (plain.academicRegulation) {
        batchRegulationMap.set(Number(plain.batchId), plain.academicRegulation);
      }
    }
  }

  const result = [];
  for (const group of groups) {
    const course = courseMap.get(group.courseId);
    if (!course) continue;

    const groupKey = groupKeyOf(group.courseId, group.sessionId);
    const termMap = termsByGroup.get(groupKey);
    const terms = termMap ? [...termMap.values()] : [];
    if (!terms.length) continue;

    terms.sort((a, b) => {
      const byBatch = decimalCompare(a.batch, b.batch);
      return byBatch !== 0 ? byBatch : decimalCompare(a.term, b.term);
    });

    const mappedBatchTermForGroup = mappedByGroupBatchTerm.get(groupKey);

    const termDetails = [];
    for (const bucket of terms) {
      const resolvedBatchId =
        bucket.batchId ||
        (group.sessionId
          ? sessionBatchMap.get(`${group.sessionId}_${bucket.batch}`) || null
          : null);

      const reg = resolvedBatchId
        ? batchRegulationMap.get(Number(resolvedBatchId)) || null
        : null;
      const schemes = reg?.assessmentSchemes || [];
      const hasMatchingScheme =
        schemes.length > 0
          ? schemes.some((s) => matchesEvaluationPattern(s.evaluationPattern, options.evaluationPattern))
          : matchesEvaluationPattern(reg?.evaluationPattern, options.evaluationPattern);

      if (options.evaluationPattern && !hasMatchingScheme) {
        continue;
      }
      const evalPattern = schemes[0]?.evaluationPattern || reg?.evaluationPattern || null;

      const mappedSubjects = new Set();
      const byBatchTerm = mappedBatchTermForGroup
        ? mappedBatchTermForGroup.get(`${bucket.batch}_${bucket.term}`)
        : null;
      if (byBatchTerm) {
        for (const subjectId of byBatchTerm) mappedSubjects.add(subjectId);
      }

      let mappedSubjectCount = 0;
      for (const subjectId of mappedSubjects) {
        if (!bucket.subjectIds.has(subjectId)) continue;
        mappedSubjectCount = toIntegerNumber(
          decimalAdd(mappedSubjectCount, 1),
        );
      }

      const subjects = [];
      for (const subjectId of bucket.subjectIds) {
        const sid = Number(subjectId);
        const meta = bucket.subjectsById.get(sid) || {};
        const isMapped = mappedSubjects.has(sid);
        subjects.push({
          subjectId: sid,
          subjectName: meta.subjectName ?? null,
          subjectCode: meta.subjectCode ?? null,
          subjectType: meta.subjectType ?? null,
          subjectCategory: meta.subjectCategory ?? null,
          shortName: meta.shortName ?? null,
          credit: meta.credit ?? null,
          curriculumSubjectTermMappingId:
            meta.curriculumSubjectTermMappingId ?? null,
          assessmentPlanSubjectMappingId: isMapped
            ? (meta.assessmentPlanSubjectMappingId ?? null)
            : null,
          assessmentPlanId: isMapped ? (meta.assessmentPlanId ?? null) : null,
          planName: isMapped ? (meta.planName ?? null) : null,
          isMapped,
        });
      }
      subjects.sort((a, b) => {
        if (a.isMapped !== b.isMapped) return a.isMapped ? -1 : 1;
        return String(a.subjectName || a.subjectCode || "").localeCompare(
          String(b.subjectName || b.subjectCode || ""),
          undefined,
          { numeric: true, sensitivity: "base" },
        );
      });

      const cohortContext = {
        courseId: group.courseId,
        term: bucket.term,
        yearNumber: bucket.yearNumber,
        batch: bucket.batch,
        batchId: resolvedBatchId,
      };
      const classSections = await resolveClassSectionsFromBatchTerm(
        cohortContext,
        {
          sessionId: group.sessionId,
          batchId: resolvedBatchId,
          academicYearId: group.academicYearId || options.academicYearId,
        },
        options,
      );
      const classSectionTermIds = classSections.map(
        (cs) => cs.classSectionTermId,
      );

      const studentsRaw = await findStudentsForExamGroup(
        group.sessionId,
        group.courseId,
        bucket.term,
        group.academicYearId,
        {
          batchId: resolvedBatchId,
          batchYear: bucket.batch,
          yearNumber: bucket.yearNumber,
          transaction: options.transaction,
        },
      );
      const students = (studentsRaw || []).map((s) =>
        s?.get ? s.get({ plain: true }) : s,
      );
      const studentCount = students.length;

      termDetails.push({
        term: bucket.term,
        batch: bucket.batch,
        batchId: resolvedBatchId,
        yearNumber: bucket.yearNumber,
        curriculumBatchTermMappingId: bucket.curriculumBatchTermMappingId,
        classSectionTermIds,
        classSections,
        mappedSubjectCount,
        totalSubjects: toIntegerNumber(bucket.subjectIds.size),
        subjects,
        studentCount,
        students,
        evaluationPattern: evalPattern,
        academicRegulation: reg
          ? {
            academicRegulationId: reg.academicRegulationId,
            regulationCode: reg.regulationCode,
            regulationName: reg.regulationName,
            evaluationPattern: reg.evaluationPattern,
          }
          : null,
      });
    }

    if (!termDetails.length) continue;

    const yearsMap = new Map();
    for (const td of termDetails) {
      const yr = td.yearNumber || 1;
      if (!yearsMap.has(yr)) {
        yearsMap.set(yr, {
          yearNumber: yr,
          batch: td.batch,
          batchId: td.batchId,
          terms: [],
          classSections: [],
        });
      }
      const yObj = yearsMap.get(yr);
      yObj.terms.push(td);
      for (const cs of td.classSections || []) {
        if (
          !yObj.classSections.some(
            (x) => x.classSectionTermId === cs.classSectionTermId,
          )
        ) {
          yObj.classSections.push(cs);
        }
      }
    }

    const firstTermBatchId =
      termDetails.length > 0 ? termDetails[0].batchId : null;

    result.push({
      course,
      termType: course.termType || null,
      session: group.sessionId ? sessionMap.get(group.sessionId) || null : null,
      courseSessionMappingId:
        group.sessionId != null
          ? csmMap.get(`${group.courseId}_${group.sessionId}`) || null
          : null,
      batchId: firstTermBatchId,
      academicYearId: group.academicYearId,
      terms: termDetails,
      years: [...yearsMap.values()],
    });
  }

  return result;
}

export async function getExaminationStructure(
  {
    examinationSessionId,
    examSetupTypeId,
    assessmentTypeId,
    courseId,
    sessionId,
    batchId,
  } = {},
  options = {},
) {
  let setupTypeId = examSetupTypeId
    ? Number(examSetupTypeId)
    : assessmentTypeId
      ? Number(assessmentTypeId)
      : null;
  let sessionRecord = null;

  if (examinationSessionId) {
    sessionRecord =
      await examinationSessionRepository.getExaminationSessionById(
        examinationSessionId,
        options,
      );
    if (!sessionRecord) return [];
    if (!setupTypeId && sessionRecord.assessmentTypeId) {
      setupTypeId = Number(sessionRecord.assessmentTypeId);
    }
  }

  const plainSession = toPlain(sessionRecord);

  // When examinationSessionId is given, return structure from examination_session_term
  if (examinationSessionId && plainSession) {
    const sessionTerms = plainSession.examinationSessionTerms || [];
    if (sessionTerms.length === 0) return [];

    let filteredTerms = sessionTerms;
    if (courseId) {
      filteredTerms = filteredTerms.filter(
        (st) => Number(st.courseId) === Number(courseId),
      );
    }
    if (sessionId) {
      filteredTerms = filteredTerms.filter(
        (st) => Number(st.sessionId) === Number(sessionId),
      );
    }
    if (filteredTerms.length === 0) return [];

    // Group by (courseId, sessionId)
    const groupMap = new Map();
    for (const st of filteredTerms) {
      const cId = Number(st.courseId);
      const sId = st.sessionId != null ? Number(st.sessionId) : null;
      const gKey = `${cId}_${sId ?? 0}`;
      if (!groupMap.has(gKey)) {
        groupMap.set(gKey, {
          courseId: cId,
          sessionId: sId,
          terms: [],
        });
      }
      groupMap.get(gKey).terms.push({
        examinationSessionTermId: Number(st.examinationSessionTermId),
        term: Number(st.term),
        termTitle: `Term ${st.term}`,
        includeElectives: st.includeElectives,
        remarks: st.remarks ?? null,
      });
    }

    const allCourseIds = uniqueValues(
      [...groupMap.values()].map((g) => g.courseId),
    );
    const allSessionIds = uniqueValues(
      [...groupMap.values()].map((g) => g.sessionId).filter((id) => id != null),
    );

    const [courses, sessions, batchTermMappings, allBatches, mappedSubjects] = await Promise.all([
      examinationSessionRepository.findCoursesByIds(allCourseIds, options),
      examinationSessionRepository.findSessionsByIds(allSessionIds, options),
      model.curriculumBatchTermMappingModel.findAll({
        include: [
          {
            model: model.curriculumBatchMappingModel,
            as: "batchMapping",
            attributes: ["curriculumBatchMappingId", "curriculumId", "batchId"],
            required: true,
            include: [
              {
                model: model.curriculumModel,
                as: "curriculum",
                attributes: ["curriculumId", "courseId"],
                where: {
                  ...buildScope(model.curriculumModel),
                  courseId: { [Op.in]: allCourseIds },
                },
                required: true,
              },
              {
                model: model.batchModel,
                as: "batch",
                attributes: ["batchId", "sessionId", "batch"],
                required: true,
              },
            ],
          },
        ],
        transaction: options.transaction,
      }),
      allSessionIds.length > 0
        ? model.batchModel.findAll({
          where: { sessionId: { [Op.in]: allSessionIds } },
          attributes: ["batchId", "sessionId", "batch"],
          order: [["batch", "DESC"]],
          transaction: options.transaction,
        })
        : Promise.resolve([]),
      getMappedSubjectsBySessionAndTerm(
        { examinationSessionId },
        { skipTeacherAndPaperEnrichment: true, ...options },
      ).catch(() => []),
    ]);

    const batchMapByCourseSessionTerm = new Map();
    for (const btm of batchTermMappings) {
      const plain = btm.get ? btm.get({ plain: true }) : btm;
      const bm = plain.batchMapping;
      if (!bm) continue;
      const cId = Number(bm.curriculum?.courseId);
      const sId = bm.batch?.sessionId != null ? Number(bm.batch.sessionId) : null;
      const t = Number(plain.term);
      const bId = Number(bm.batchId);
      if (cId && t && bId) {
        if (sId != null) {
          batchMapByCourseSessionTerm.set(`${cId}_${sId}_${t}`, bId);
        }
        batchMapByCourseSessionTerm.set(`${cId}_${t}`, bId);
      }
    }

    const sessionBatchesMap = new Map();
    for (const b of allBatches) {
      if (!sessionBatchesMap.has(b.sessionId)) {
        sessionBatchesMap.set(b.sessionId, b.batchId);
      }
    }

    const courseMap = new Map(courses.map((c) => [c.courseId, c]));
    const sessionMap = new Map(sessions.map((s) => [s.sessionId, s]));

    return [...groupMap.values()].map((group) => {
      const course = courseMap.get(group.courseId);
      const session = group.sessionId
        ? sessionMap.get(group.sessionId) || null
        : null;
      group.terms.sort((a, b) => a.term - b.term);

      let totalSubjects = 0;
      for (const t of group.terms) {
        const resolvedBatchId =
          batchMapByCourseSessionTerm.get(`${group.courseId}_${group.sessionId}_${t.term}`) ||
          batchMapByCourseSessionTerm.get(`${group.courseId}_${t.term}`) ||
          (group.sessionId != null ? sessionBatchesMap.get(group.sessionId) : null) ||
          null;
        t.batchId = resolvedBatchId;
        t.termTitle = `${course?.termType === "Year" ? "Year" : "Semester"} ${t.term}`;

        const seenSub = new Set();
        const termSubjects = [];
        for (const sub of mappedSubjects || []) {
          if (Number(sub.courseId) !== Number(group.courseId)) continue;
          if (Number(sub.term) !== Number(t.term)) continue;
          if (
            group.sessionId != null &&
            sub.sessionId != null &&
            Number(sub.sessionId) !== Number(group.sessionId)
          ) {
            continue;
          }
          if (seenSub.has(Number(sub.subjectId))) continue;
          seenSub.add(Number(sub.subjectId));

          termSubjects.push({
            subjectId: Number(sub.subjectId),
            subjectName: sub.subjectName || null,
            subjectCode: sub.subjectCode || null,
            subjectType: sub.subjectType || null,
            subjectCategory: sub.subjectCategory || null,
            term: Number(t.term),
            courseId: group.courseId,
            sessionId: group.sessionId,
            batchId: t.batchId || (sub.batchId != null ? Number(sub.batchId) : null),
            curriculumSubjectTermMappingId:
              sub.curriculumSubjectTermMappingId != null
                ? Number(sub.curriculumSubjectTermMappingId)
                : null,
          });
        }

        t.subjectCount = termSubjects.length;
        t.subjects = termSubjects;
        totalSubjects += termSubjects.length;
      }

      return {
        examinationSessionId: Number(examinationSessionId),
        courseId: group.courseId,
        courseName: course?.courseName || null,
        courseCode: course?.courseCode || null,
        termType: course?.termType || null,
        totalTerms: course?.totalTerms || null,
        sessionId: group.sessionId,
        sessionName: session?.sessionName || null,
        batchId: group.terms.length > 0 ? group.terms[0].batchId : null,
        totalSubjects,
        terms: group.terms,
      };
    });
  }

  // ----------------------------------------------------------------
  // Filter-based exploration path (with setupTypeId, courseId, sessionId, batchId)
  // ----------------------------------------------------------------
  let subjectMappings = [];
  if (setupTypeId) {
    const planIds = await getAssessmentPlanIds(setupTypeId, options);
    if (!planIds.length) return [];

    const mappingWhere = { assessmentPlanId: { [Op.in]: planIds } };
    if (batchId) mappingWhere.batchId = Number(batchId);
    if (courseId) mappingWhere.courseId = Number(courseId);
    if (sessionId) mappingWhere.sessionId = Number(sessionId);

    subjectMappings =
      await examinationSessionRepository.findAssessmentPlanSubjectMappings(
        mappingWhere,
        options,
      );
  }

  if (subjectMappings.length > 0) {
    // Group by (courseId, sessionId)
    const courseSessionGroups = new Map();

    for (const mapping of subjectMappings) {
      const plain = mapping.get ? mapping.get({ plain: true }) : mapping;
      const cId =
        plain.batch?.session?.courseId ||
        plain.curriculumSubjectTermMapping?.curriculum?.courseId ||
        plain.assessmentPlan?.courseId ||
        (courseId ? Number(courseId) : null);
      const sId =
        plain.batch?.sessionId ||
        plain.batch?.session?.sessionId ||
        (sessionId ? Number(sessionId) : null);

      if (!cId) continue;
      if (courseId && Number(cId) !== Number(courseId)) continue;
      if (sessionId && Number(sId) !== Number(sessionId)) continue;

      const groupKey = `${cId}_${sId ?? 0}`;
      if (!courseSessionGroups.has(groupKey)) {
        courseSessionGroups.set(groupKey, {
          courseId: Number(cId),
          sessionId: sId != null ? Number(sId) : null,
          termsMap: new Map(),
          seenSubjects: new Set(),
        });
      }

      const group = courseSessionGroups.get(groupKey);
      const cstm = plain.curriculumSubjectTermMapping;
      const term = cstm?.term != null ? Number(cstm.term) : null;
      const subject = cstm?.subject;
      const subId = cstm?.subjectId || subject?.subjectId || plain.subjectId;

      if (term != null && subId != null) {
        const dedupeKey = `${term}_${subId}`;
        if (!group.seenSubjects.has(dedupeKey)) {
          group.seenSubjects.add(dedupeKey);
          if (!group.termsMap.has(term)) {
            group.termsMap.set(term, []);
          }
          group.termsMap.get(term).push({
            subjectId: Number(subId),
            subjectName: subject?.subjectName || null,
            subjectCode: subject?.subjectCode || null,
            subjectType: subject?.subjectType || null,
            term,
            courseId: Number(cId),
            sessionId: sId != null ? Number(sId) : null,
            curriculumSubjectTermMappingId: cstm?.curriculumSubjectTermMappingId
              ? Number(cstm.curriculumSubjectTermMappingId)
              : null,
          });
        }
      }
    }

    if (courseSessionGroups.size === 0) return [];

    const allCourseIds = uniqueValues(
      [...courseSessionGroups.values()].map((g) => g.courseId),
    );
    const allSessionIds = uniqueValues(
      [...courseSessionGroups.values()]
        .map((g) => g.sessionId)
        .filter((id) => id != null),
    );

    const [courses, sessions] = await Promise.all([
      examinationSessionRepository.findCoursesByIds(allCourseIds, options),
      examinationSessionRepository.findSessionsByIds(allSessionIds, options),
    ]);

    const courseMap = new Map(courses.map((c) => [c.courseId, c]));
    const sessionMap = new Map(sessions.map((s) => [s.sessionId, s]));

    return [...courseSessionGroups.values()]
      .map((group) => {
        const course = courseMap.get(group.courseId);
        const session = group.sessionId
          ? sessionMap.get(group.sessionId) || null
          : null;
        let totalSubjects = 0;

        const terms = [...group.termsMap.keys()]
          .sort((a, b) => a - b)
          .map((term) => {
            const termSubjects = group.termsMap.get(term) || [];
            totalSubjects += termSubjects.length;
            return {
              term,
              termTitle: `${course?.termType === "Year" ? "Year" : "Semester"} ${term}`,
              subjectCount: termSubjects.length,
              subjects: termSubjects,
            };
          });

        return {
          examinationSessionId: null,
          courseId: group.courseId,
          courseName: course?.courseName || null,
          courseCode: course?.courseCode || null,
          termType: course?.termType || null,
          totalTerms: course?.totalTerms || null,
          sessionId: group.sessionId,
          sessionName: session?.sessionName || null,
          totalSubjects,
          terms,
        };
      })
      .filter((group) => group.terms.length > 0);
  }

  // Pure course/session/curriculum exploration (fallback when no assessment setup type specified)
  const sessionWhere = {};
  if (sessionId) sessionWhere.sessionId = Number(sessionId);
  if (courseId) sessionWhere.courseId = Number(courseId);

  const sessions = await scoped(model.sessionModel).findAll({
    where: sessionWhere,
    attributes: ["sessionId", "sessionName", "courseId"],
    raw: true,
    transaction: options.transaction,
  });

  if (!sessions.length) return [];

  const courseIds = uniqueValues(
    sessions.map((s) => s.courseId).filter(Boolean),
  );
  if (!courseIds.length) return [];

  const [courses, cstmList] = await Promise.all([
    examinationSessionRepository.findCoursesByIds(courseIds, options),
    scoped(model.curriculumSubjectTermMappingModel).findAll({
      attributes: [
        "curriculumSubjectTermMappingId",
        "curriculumId",
        "subjectId",
        "term",
      ],
      include: [
        {
          model: model.curriculumModel,
          as: "curriculum",
          attributes: ["curriculumId", "name", "courseId"],
          where: { courseId: { [Op.in]: courseIds } },
          required: true,
        },
        {
          model: model.subjectModel,
          as: "subject",
          attributes: [
            "subjectId",
            "subjectName",
            "subjectCode",
            "subjectType",
          ],
          required: false,
        },
      ],
      transaction: options.transaction,
    }),
  ]);

  const courseMap = new Map(courses.map((c) => [c.courseId, c]));
  const cstmByCourse = new Map();
  for (const cstm of cstmList) {
    const plain = cstm.get ? cstm.get({ plain: true }) : cstm;
    const cid = plain.curriculum?.courseId;
    if (!cid) continue;
    if (!cstmByCourse.has(cid)) cstmByCourse.set(cid, []);
    cstmByCourse.get(cid).push(plain);
  }

  const result = [];
  for (const session of sessions) {
    const course = courseMap.get(session.courseId);
    if (!course) continue;

    const courseCstmList = cstmByCourse.get(session.courseId) || [];
    const termsMap = new Map();
    const seenSubjects = new Set();
    let totalSubjects = 0;

    for (const cstm of courseCstmList) {
      const term = Number(cstm.term);
      const subId = cstm.subjectId;
      const dedupeKey = `${term}_${subId}`;
      if (!seenSubjects.has(dedupeKey)) {
        seenSubjects.add(dedupeKey);
        if (!termsMap.has(term)) termsMap.set(term, []);
        termsMap.get(term).push({
          subjectId: Number(subId),
          subjectName: cstm.subject?.subjectName || null,
          subjectCode: cstm.subject?.subjectCode || null,
          subjectType: cstm.subject?.subjectType || null,
          term,
          courseId: session.courseId,
          sessionId: session.sessionId,
          curriculumSubjectTermMappingId: Number(
            cstm.curriculumSubjectTermMappingId,
          ),
        });
      }
    }

    const terms = [...termsMap.keys()]
      .sort((a, b) => a - b)
      .map((term) => {
        const subjects = termsMap.get(term) || [];
        totalSubjects += subjects.length;
        return {
          term,
          termTitle: `${course.termType === "Year" ? "Year" : "Semester"} ${term}`,
          subjectCount: subjects.length,
          subjects,
        };
      });

    result.push({
      examinationSessionId: null,
      courseId: session.courseId,
      courseName: course.courseName || null,
      courseCode: course.courseCode || null,
      termType: course.termType || null,
      totalTerms: course.totalTerms || null,
      sessionId: session.sessionId,
      sessionName: session.sessionName || null,
      totalSubjects,
      terms,
    });
  }

  return result;
}

export async function getMappedSubjectsBySessionAndTermNeed(params, options = {}) {
  return getMappedSubjectsBySessionAndTerm(
    { ...params },
    { ...options, allowUnpublishedSession: true },
  );
}

export async function getMappedSubjectsBySessionAndTerm(
  {
    examinationSessionId,
    selections,
    isExamScheduled,
    teacherAssignmentStatus,
    isModerationActive,
    filterStatus,
    date,
  },
  options = {},
) {
  const parsedExaminationSessionId = Number(examinationSessionId);
  const skipTeacherAndPaper = options.skipTeacherAndPaperEnrichment === true;
  const needsSchedulingOnly =
    filterStatus === EXAM_SCHEDULE_FILTER_STATUS.NEEDS_SCHEDULING;

  let filterCombinations = [];
  let filterCourseIds = [];
  let filterSessionIds = [];

  if (selections && selections.length > 0) {
    filterCombinations = await resolveSelectionCombinations(
      selections,
      options,
    );
    for (const comb of filterCombinations) {
      if (comb.courseId != null) filterCourseIds.push(comb.courseId);
      if (comb.sessionId != null) filterSessionIds.push(comb.sessionId);
    }
  }

  const examinationSession =
    await examinationSessionRepository.findExaminationSessionAssessmentTypeById(
      parsedExaminationSessionId,
      options,
    );
  if (!examinationSession) {
    const error = new Error("Examination session not found");
    error.statusCode = 404;
    throw error;
  }

  const hasPublishedOnlyFilter =
    isExamScheduled !== undefined ||
    teacherAssignmentStatus !== undefined ||
    isModerationActive !== undefined;

  if (
    !options.allowUnpublishedSession &&
    hasPublishedOnlyFilter &&
    examinationSession.status !== EXAMINATION_SESSION_STATUS.PUBLISHED
  ) {
    throw createBadRequestError(
      "Exam planning filters are available only for a published examination session.",
    );
  }

  if (!examinationSession.assessmentTypeId && isExamScheduled !== true)
    return [];

  const sessionTermRows =
    await examinationSessionRepository.findExaminationSessionTerms(
      parsedExaminationSessionId,
      options,
    );

  let mappedSubjects = [];
  const subjectSessionMap = new Map();
  let activeAcademicYearId = null;

  // Question-paper / scheduled path: subjects come from exam_schedule (not curriculum ∩ plan).
  if (isExamScheduled === true) {
    const scheduleRows =
      await examinationSessionRepository.findSchedulesForSkuStats(
        parsedExaminationSessionId,
        options,
      );
    if (!scheduleRows.length) return [];

    const seenSubject = new Set();
    for (const schedule of scheduleRows) {
      const plain = toPlain(schedule);
      if (date && plain.examDate !== date) continue;

      const subject = plain.subjectSchedule;
      const courseId = subject ? Number(subject.courseId) : null;
      if (filterCourseIds.length > 0 && courseId != null) {
        if (!filterCourseIds.includes(courseId)) continue;
      }
      if (filterSessionIds.length > 0) {
        if (!filterSessionIds.includes(Number(plain.sessionId))) continue;
      }
      if (filterCombinations.length > 0) {
        let allowed = false;
        for (const comb of filterCombinations) {
          if (
            courseId != null &&
            comb.courseId != null &&
            Number(comb.courseId) !== courseId
          ) {
            continue;
          }
          if (
            comb.sessionId != null &&
            Number(comb.sessionId) !== Number(plain.sessionId)
          ) {
            continue;
          }
          if (comb.terms && comb.terms.length > 0) {
            if (!comb.terms.includes(Number(plain.term))) continue;
          }
          allowed = true;
          break;
        }
        if (!allowed) continue;
      }

      if (seenSubject.has(plain.subjectId)) continue;
      seenSubject.add(plain.subjectId);

      subjectSessionMap.set(plain.subjectId, plain.sessionId);
      const cstmId =
        plain.curriculumSubjectTermMappingId ||
        plain.curriculumBatchTermMappingId ||
        null;
      const batchId =
        plain.batchId ||
        plain.batch?.batchId ||
        null;

      mappedSubjects.push({
        subjectId: plain.subjectId,
        batchId,
        curriculumSubjectTermMappingId: cstmId,
        curriculumBatchTermMappingId: cstmId,
        subjectName: subject ? subject.subjectName : null,
        subjectCode: subject ? subject.subjectCode : null,
        subjectType: null,
        subjectCategory: null,
        courseId,
        term: plain.term,
        academicYearId: plain.academicYearId,
        course: null,
      });
    }

    if (!mappedSubjects.length) return [];

    // Enrich subject details + course termType
    const subjectIds = [];
    for (const sub of mappedSubjects) subjectIds.push(sub.subjectId);
    const subjectRows = await examinationSessionRepository.findSubjects(
      { subjectId: { [Op.in]: subjectIds }, isActive: true },
      options,
    );
    const subjectDetailMap = new Map();
    for (const row of subjectRows) {
      subjectDetailMap.set(row.subjectId, row);
    }
    for (const sub of mappedSubjects) {
      const detail = subjectDetailMap.get(sub.subjectId);
      if (!detail) continue;
      sub.subjectName = detail.subjectName;
      sub.subjectCode = detail.subjectCode;
      sub.subjectType = detail.subjectType;
      sub.subjectCategory = detail.subjectCategory;
      sub.courseId = detail.courseId;
      sub.course = detail.course
        ? { termType: detail.course.termType }
        : null;
    }
  } else {
    if (!sessionTermRows.length) return [];

    const matchCtx = buildSessionTermMatchContext(
      sessionTermRows,
      filterCourseIds,
      filterSessionIds,
    );
    const {
      sessionTermCourseIds,
      sessionTermNumbers,
      sessionTermSessionIds,
      sessionTermBatchIds,
      sessionTermMatchKeys,
    } = matchCtx;

    if (!sessionTermCourseIds.length || !sessionTermNumbers.length) return [];

    const assessmentPlanIds = await getAssessmentPlanIds(
      Number(examinationSession.assessmentTypeId),
      options,
    );
    if (!assessmentPlanIds.length) return [];

    const mappingWhere = {
      assessmentPlanId: { [Op.in]: assessmentPlanIds },
    };
    if (sessionTermBatchIds.length > 0) {
      mappingWhere.batchId = { [Op.in]: uniqueValues(sessionTermBatchIds) };
    }
    if (sessionTermCourseIds.length > 0) {
      mappingWhere.courseId = { [Op.in]: uniqueValues(sessionTermCourseIds) };
    }
    if (sessionTermSessionIds.length > 0) {
      mappingWhere.sessionId = { [Op.in]: uniqueValues(sessionTermSessionIds) };
    }
    if (filterCourseIds.length > 0) {
      mappingWhere.courseId = { [Op.in]: filterCourseIds };
    }
    if (filterSessionIds.length > 0) {
      mappingWhere.sessionId = { [Op.in]: filterSessionIds };
    }

    const subjectMappings =
      await examinationSessionRepository.findAssessmentPlanSubjectMappings(
        mappingWhere,
        options,
      );
    if (!subjectMappings.length) return [];

    const seenMapped = new Set();
    for (const mapping of subjectMappings) {
      const info = extractMatchedMappingDetails(mapping, sessionTermMatchKeys);
      if (!info) continue;

      const {
        subject,
        courseId,
        sessionId,
        term,
        batchId,
        batchYear,
        subjectId,
        cstmId,
        assessmentPlanSubjectMappingId,
        subjectComponentMappingId,
      } = info;

      if (filterCombinations.length > 0) {
        let allowed = false;
        for (const comb of filterCombinations) {
          if (comb.batchId != null && comb.batchId !== batchId) continue;
          if (
            comb.courseId != null &&
            Number(comb.courseId) !== Number(courseId)
          ) {
            continue;
          }
          if (
            comb.sessionId != null &&
            sessionId != null &&
            Number(comb.sessionId) !== Number(sessionId)
          ) {
            continue;
          }
          if (
            comb.terms &&
            comb.terms.length > 0 &&
            !comb.terms.includes(term)
          ) {
            continue;
          }
          allowed = true;
          break;
        }
        if (!allowed) continue;
      }

      const dedupeKey = `${cstmId || term}_${subjectId}_${batchId || 0}_${sessionId || 0}`;
      if (seenMapped.has(dedupeKey)) continue;
      seenMapped.add(dedupeKey);

      if (sessionId != null) {
        subjectSessionMap.set(Number(subjectId), Number(sessionId));
      }

      mappedSubjects.push({
        subjectId: Number(subjectId),
        assessmentPlanSubjectMappingId,
        subjectComponentMappingId,
        curriculumSubjectTermMappingId: cstmId,
        curriculumBatchTermMappingId: cstmId,
        batchId,
        subjectName: subject?.subjectName || null,
        subjectCode: subject?.subjectCode || null,
        subjectType: subject?.subjectType || null,
        subjectCategory: subject?.subjectCategory || null,
        courseId: Number(courseId),
        sessionId: sessionId != null ? Number(sessionId) : null,
        term,
        batch: batchYear,
        yearNumber: null,
        academicYearId: null,
        course: null,
      });
    }

    if (!mappedSubjects.length) return [];

    const courseIdsForTermType = uniqueValues(
      mappedSubjects.map((sub) => sub.courseId),
    );
    const coursesForTermType =
      await examinationSessionRepository.findCoursesByIds(
        courseIdsForTermType,
        options,
      );
    const courseTermTypeMap = new Map();
    for (const course of coursesForTermType) {
      courseTermTypeMap.set(course.courseId, course.termType);
    }
    for (const sub of mappedSubjects) {
      sub.course = { termType: courseTermTypeMap.get(sub.courseId) || null };
    }
  }

  const subjectIds = [];
  const courseSessionMapIds = [];
  const courseSessionMapSessionIds = [];
  for (const sub of mappedSubjects) {
    subjectIds.push(sub.subjectId);
    courseSessionMapIds.push(sub.courseId);
    const sid = subjectSessionMap.get(sub.subjectId);
    if (sid != null) courseSessionMapSessionIds.push(sid);
  }

  const courseIdsForNames = uniqueValues(courseSessionMapIds);
  const sessionIdsForNames = uniqueValues(courseSessionMapSessionIds);

  const [allSchedules, dbMappings, coursesList, sessionsList] =
    await Promise.all([
      examinationSessionRepository.findExamSchedulesBySubjects(
        parsedExaminationSessionId,
        subjectIds,
        { ...options, date },
      ),
      examinationSessionRepository.findSessionCourseMappingsByCoursesAndSessions(
        courseIdsForNames,
        sessionIdsForNames,
        options,
      ),
      examinationSessionRepository.findCoursesByIds(courseIdsForNames, options),
      examinationSessionRepository.findSessionsByIds(sessionIdsForNames, options),
    ]);

  const courseNamesMap = new Map(
    coursesList.map((c) => [c.courseId, c.courseName]),
  );
  const sessionNamesMap = new Map(
    sessionsList.map((s) => [s.sessionId, s.sessionName]),
  );

  const courseSessionMappingMap = new Map();
  for (const m of dbMappings) {
    const plain = m.get ? m.get({ plain: true }) : m;
    courseSessionMappingMap.set(`${plain.courseId}_${plain.sessionId}`, {
      sessionCourseMappingId: plain.sessionCourseMappingId,
      courseName: plain.courses ? plain.courses.courseName : null,
      sessionName: plain.session ? plain.session.sessionName : null,
    });
  }

  for (const cId of courseIdsForNames) {
    for (const sId of sessionIdsForNames) {
      const key = `${cId}_${sId}`;
      if (!courseSessionMappingMap.has(key)) {
        courseSessionMappingMap.set(key, {
          sessionCourseMappingId: null,
          courseName: courseNamesMap.get(cId) || null,
          sessionName: sessionNamesMap.get(sId) || null,
        });
      }
    }
  }

  const scheduleByApsmId = new Map();
  const scheduleBySubjectCbtm = new Map();
  const examScheduleIds = [];
  const studentGroups = [];

  function extractMappingId(obj) {
    if (!obj) return 0;
    return (
      obj.curriculumSubjectTermMappingId ||
      obj.curriculumBatchTermMappingId ||
      0
    );
  }

  function subjectCbtmKey(subjectId, mappingId) {
    return `${Number(subjectId)}_${mappingId != null
        ? Number(mappingId)
        : 0
      }`;
  }

  function findMatchedSchedule(subject) {
    if (subject?.assessmentPlanSubjectMappingId != null) {
      const byApsm = scheduleByApsmId.get(
        Number(subject.assessmentPlanSubjectMappingId),
      );
      if (byApsm) return byApsm;
    }
    const mId = extractMappingId(subject);
    const key = subjectCbtmKey(subject.subjectId, mId);
    return (
      scheduleBySubjectCbtm.get(key) ||
      scheduleBySubjectCbtm.get(`${Number(subject.subjectId)}_0`) ||
      null
    );
  }

  function resolveScheduleFlags(plainSched) {
    const status =
      plainSched?.scheduledStatus ||
      (plainSched?.examDate && plainSched?.examTime
        ? EXAM_SCHEDULE_STATUS.SCHEDULED
        : EXAM_SCHEDULE_STATUS.UNSCHEDULED);
    const isCancelled = status === EXAM_SCHEDULE_STATUS.CANCEL;
    const isDateTimeScheduled = Boolean(
      plainSched &&
        !isCancelled &&
        status !== EXAM_SCHEDULE_STATUS.UNSCHEDULED &&
        plainSched.examDate &&
        plainSched.examTime,
    );
    return { status, isCancelled, isDateTimeScheduled };
  }

  for (const sched of allSchedules) {
    const plain = toPlain(sched);
    if (plain.assessmentPlanSubjectMappingId != null) {
      const apsmId = Number(plain.assessmentPlanSubjectMappingId);
      if (!scheduleByApsmId.has(apsmId)) {
        scheduleByApsmId.set(apsmId, plain);
      }
    }
    const mId = extractMappingId(plain);
    const key = subjectCbtmKey(
      plain.subjectId,
      mId,
    );
    if (!scheduleBySubjectCbtm.has(key)) {
      scheduleBySubjectCbtm.set(key, plain);
    }
    if (!scheduleBySubjectCbtm.has(`${Number(plain.subjectId)}_0`)) {
      scheduleBySubjectCbtm.set(`${Number(plain.subjectId)}_0`, plain);
    }
    examScheduleIds.push(plain.examScheduleId);
  }

  for (const subject of mappedSubjects) {
    const plainSched = findMatchedSchedule(subject);
    if (plainSched) {
      const group = buildStudentGroupFromSchedule(plainSched, subject);
      if (group) studentGroups.push(group);
      continue;
    }

    const subjectSessionId =
      subject.sessionId ?? subjectSessionMap.get(subject.subjectId) ?? null;
    if (
      subject.term == null &&
      subject.curriculumSubjectTermMappingId == null
    ) {
      continue;
    }
    if (
      subject.batchId == null &&
      (subjectSessionId == null || subject.courseId == null)
    ) {
      continue;
    }

    studentGroups.push({
      sessionId: subjectSessionId != null ? Number(subjectSessionId) : null,
      courseId: subject.courseId != null ? Number(subject.courseId) : null,
      term: subject.term != null ? Number(subject.term) : null,
      batchId: subject.batchId != null ? Number(subject.batchId) : null,
      batchYear: subject.batch != null ? Number(subject.batch) : null,
      yearNumber:
        subject.yearNumber != null ? Number(subject.yearNumber) : null,
      curriculumBatchTermMappingId:
        subject.curriculumBatchTermMappingId != null
          ? Number(subject.curriculumBatchTermMappingId)
          : null,
      curriculumSubjectTermMappingId:
        subject.curriculumSubjectTermMappingId != null
          ? Number(subject.curriculumSubjectTermMappingId)
          : null,
    });
  }

  if (needsSchedulingOnly) {
    const needScheduleIds = [];
    for (const subject of mappedSubjects) {
      const matched = findMatchedSchedule(subject);
      if (matched?.examScheduleId != null) {
        needScheduleIds.push(Number(matched.examScheduleId));
      }
    }
    const [countMap, mappedCounts] = await Promise.all([
      studentGroups.length
        ? getStudentCountMapByGroups(studentGroups, options)
        : Promise.resolve(new Map()),
      resolveSessionMappedScheduleCounts(
        parsedExaminationSessionId,
        needScheduleIds,
        options,
      ),
    ]);
    const result = [];
    for (const subject of mappedSubjects) {
      const plainSched = findMatchedSchedule(subject);
      const { status: schedStatus, isCancelled, isDateTimeScheduled } =
        resolveScheduleFlags(plainSched);
      if (plainSched && (isDateTimeScheduled || isCancelled)) {
        continue;
      }

      const subjectSessionId = subjectSessionMap.get(subject.subjectId) || null;
      const mappingInfo = subjectSessionId
        ? courseSessionMappingMap.get(`${subject.courseId}_${subjectSessionId}`)
        : null;

      const studentCount =
        mappedCounts.useMappedCounts && plainSched?.examScheduleId != null
          ? mappedCounts.countByScheduleId.get(Number(plainSched.examScheduleId)) ??
            0
          : lookupStudentCount(countMap, {
              sessionId: subjectSessionId,
              courseId: subject.courseId,
              term: subject.term,
              batchId: subject.batchId,
              batchYear: subject.batch,
              yearNumber: subject.yearNumber,
              curriculumBatchTermMappingId:
                subject.curriculumBatchTermMappingId,
              curriculumSubjectTermMappingId:
                subject.curriculumSubjectTermMappingId,
            });

      const resolvedApsmId =
        plainSched?.assessmentPlanSubjectMappingId ??
        subject.assessmentPlanSubjectMappingId ??
        null;

      result.push({
        subjectId: subject.subjectId,
        batchId: plainSched?.batchId || subject.batchId || null,
        assessmentPlanSubjectMappingId: resolvedApsmId,
        curriculumSubjectTermMappingId:
          plainSched?.curriculumSubjectTermMappingId ||
          subject.curriculumSubjectTermMappingId ||
          subject.curriculumBatchTermMappingId ||
          null,
        curriculumBatchTermMappingId:
          plainSched?.curriculumSubjectTermMappingId ||
          subject.curriculumSubjectTermMappingId ||
          subject.curriculumBatchTermMappingId ||
          null,
        curriculumSubjectTermMapping:
          plainSched?.curriculumSubjectTermMappingId ||
          subject.curriculumSubjectTermMappingId ||
            subject.curriculumBatchTermMappingId
            ? {
              curriculumSubjectTermMappingId:
                plainSched?.curriculumSubjectTermMappingId ||
                subject.curriculumSubjectTermMappingId ||
                subject.curriculumBatchTermMappingId,
              term: subject.term,
              subjectId: subject.subjectId,
            }
            : null,
        subjectName: subject.subjectName,
        subjectCode: subject.subjectCode,
        term: subject.term,
        termType: subject.course ? subject.course.termType : null,
        courseId: subject.courseId,
        academicYearId: subject.academicYearId || null,
        courseName: mappingInfo ? mappingInfo.courseName : null,
        sessionId: subjectSessionId,
        sessionName: mappingInfo ? mappingInfo.sessionName : null,
        courseSessionMappingId: mappingInfo
          ? mappingInfo.sessionCourseMappingId
          : null,
        studentCount,
        isExamScheduled: false,
        examScheduleId: plainSched ? plainSched.examScheduleId : null,
        scheduledStatus: schedStatus,
        needsScheduling: true,
        roomPending: false,
        needsRoom: false,
        ready: false,
        published: false,
        deadline: null,
        examDetails: null,
        teacherAssignment: [],
      });
    }
    return result;
  }

  const roomCapacityByScheduleId = new Map();
  const teacherAssignmentByScheduleId = new Map();
  const questionPapersByScheduleId = new Map();
  let studentCountMap = new Map();

  const enrichmentPromises = [
    studentGroups.length
      ? getStudentCountMapByGroups(studentGroups, options)
      : Promise.resolve(new Map()),
    resolveSessionMappedScheduleCounts(
      parsedExaminationSessionId,
      examScheduleIds,
      options,
    ),
  ];

  if (examScheduleIds.length > 0) {
    enrichmentPromises.push(
      examinationSessionRepository.findRoomCapacitiesByExamSchedules(
        examScheduleIds,
        options,
      ),
    );

    if (!skipTeacherAndPaper) {
      enrichmentPromises.push(
        examinationSessionRepository.findTeacherAssignmentsByExamSchedules(
          examScheduleIds,
          options,
        ),
        examinationSessionRepository.findQuestionPapersByExamSchedules(
          examScheduleIds,
          options,
        ),
      );
    }
  }

  const enrichmentResults = await Promise.all(enrichmentPromises);
  studentCountMap = enrichmentResults[0];
  const mappedScheduleCounts = enrichmentResults[1] || {
    useMappedCounts: false,
    countByScheduleId: new Map(),
  };

  if (examScheduleIds.length > 0) {
    const roomCapacities = enrichmentResults[2];
    const teacherAssignments = skipTeacherAndPaper
      ? []
      : enrichmentResults[3] || [];
    const questionPapers = skipTeacherAndPaper
      ? []
      : enrichmentResults[4] || [];

    const capacityMap = capacityMapFromRows(roomCapacities);
    for (const [scheduleId, capacity] of capacityMap) {
      roomCapacityByScheduleId.set(scheduleId, capacity);
    }

    for (const qp of questionPapers) {
      const plainQp = toPlain(qp);
      const schedId = Number(plainQp.examScheduleId || plainQp.exam_schedule_id);
      if (!schedId) continue;
      const list = questionPapersByScheduleId.get(schedId) || [];
      list.push(plainQp);
      questionPapersByScheduleId.set(schedId, list);
    }

    for (const ta of teacherAssignments) {
      const plainTa = toPlain(ta);
      const schedId = Number(plainTa.examScheduleId || plainTa.exam_schedule_id);
      const list = teacherAssignmentByScheduleId.get(schedId) || [];
      list.push({
        teacherExamAssignmentId: plainTa.teacherExamAssignmentId,
        userId:
          plainTa.userId ||
          (plainTa.teacherEmployee ? plainTa.teacherEmployee.userId : null),
        assignedAt: plainTa.createdAt,
        deadline: plainTa.deadline,
        user:
          plainTa.teacherEmployee && plainTa.teacherEmployee.user
            ? {
              userId: plainTa.teacherEmployee.user.userId,
              userName: plainTa.teacherEmployee.user.userName,
              email: plainTa.teacherEmployee.user.email,
              phone: plainTa.teacherEmployee.user.phone,
              employeeCode: plainTa.teacherEmployee.employeeCode,
            }
            : null,
      });
      teacherAssignmentByScheduleId.set(schedId, list);
    }
  }

  const finalResponse = [];

  for (const subject of mappedSubjects) {
    const plainSched = findMatchedSchedule(subject);
    const hasSchedule = !!plainSched;
    const { status: schedStatus, isCancelled, isDateTimeScheduled } =
      resolveScheduleFlags(plainSched);

    if (isExamScheduled === true && !isDateTimeScheduled) continue;
    if (isExamScheduled === false && isDateTimeScheduled) continue;

    let schedInfo = null;
    const subjectSessionId = subjectSessionMap.get(subject.subjectId) || null;
    const subjectGroup = {
      sessionId: subjectSessionId,
      courseId: subject.courseId,
      term: subject.term,
      batchId: subject.batchId,
      batchYear: subject.batch,
      yearNumber: subject.yearNumber,
      curriculumBatchTermMappingId: subject.curriculumBatchTermMappingId,
      curriculumSubjectTermMappingId: subject.curriculumSubjectTermMappingId,
    };

    if (hasSchedule) {
      let teacherAssignment =
        teacherAssignmentByScheduleId.get(Number(plainSched.examScheduleId)) || [];

      const roomCapacity =
        roomCapacityByScheduleId.get(Number(plainSched.examScheduleId)) || 0;
      const studentCount = mappedScheduleCounts.useMappedCounts
        ? mappedScheduleCounts.countByScheduleId.get(
            Number(plainSched.examScheduleId),
          ) ?? 0
        : lookupStudentCount(
            studentCountMap,
            buildStudentGroupFromSchedule(plainSched, subject),
          );
      const roomFlags = deriveScheduleRoomFlags({
        roomCapacity,
        studentCount,
        published: plainSched.published || false,
        hasSchedule: true,
      });

      let moderationActive = false;
      let isApproved = false;
      const questionPapers =
        questionPapersByScheduleId.get(Number(plainSched.examScheduleId)) || [];

      if (!skipTeacherAndPaper && teacherAssignment.length > 0) {
        const enrichedTeachers = [];
        for (const ta of teacherAssignment) {
          let matchingQP = null;
          const taUserId = Number(ta.userId || ta.user?.userId);
          for (const qp of questionPapers) {
            const qpCreatedBy = Number(qp.createdBy || qp.created_by);
            if (qpCreatedBy === taUserId) {
              matchingQP = qp;
              break;
            }
          }
          if (matchingQP) {
            moderationActive = true;
            if (
              matchingQP.status === QUESTION_STATUS.APPROVED ||
              matchingQP.status === "Approved" ||
              matchingQP.finalApproval === QUESTION_STATUS.APPROVED ||
              matchingQP.finalApproval === "Approved"
            ) {
              isApproved = true;
            }
            const qpPayload = {
              id: matchingQP.id,
              name: matchingQP.name,
              status: matchingQP.status,
              finalApproval: matchingQP.finalApproval,
              createdBy: matchingQP.createdBy,
              createdAt: matchingQP.createdAt,
              updatedAt: matchingQP.updatedAt,
            };
            if (matchingQP.status === "Approved") {
              qpPayload.updatedBy = matchingQP.updatedBy ?? null;
              qpPayload.updatedByName = matchingQP.updater
                ? matchingQP.updater.userName
                : matchingQP["updater.userName"] ?? null;
            }
            enrichedTeachers.push({ ...ta, questionPaper: qpPayload });
          } else {
            enrichedTeachers.push({ ...ta, questionPaper: null });
          }
        }
        teacherAssignment = enrichedTeachers;
      }

      schedInfo = {
        examScheduleId: plainSched.examScheduleId,
        batchId: plainSched.batchId || null,
        curriculumSubjectTermMappingId:
          plainSched.curriculumSubjectTermMappingId || null,
        curriculumBatchTermMappingId:
          plainSched.curriculumBatchTermMappingId ||
          plainSched.curriculumSubjectTermMappingId ||
          null,
        assessmentPlanSubjectMappingId:
          plainSched.assessmentPlanSubjectMappingId || null,
        examDate: plainSched.examDate,
        examTime: plainSched.examTime,
        duration: plainSched.duration,
        maximumMarks: plainSched.maximumMarks || null,
        type: plainSched.type,
        examinationSessionSlotId: plainSched.examinationSessionSlotId,
        examinationSessionSlot: plainSched.examinationSessionSlot || null,
        roomCapacity: roomFlags.roomCapacity,
        studentCount,
        needsRoom: roomFlags.roomCapacity < studentCount,
        confirmed: roomFlags.confirmed,
        published: plainSched.published || false,
        scheduledStatus: schedStatus,
        teacherAssignment,
        isModerationActive: moderationActive,
        isApproved,
      };
    }

    const roomCapacity = hasSchedule && schedInfo ? schedInfo.roomCapacity : 0;
    const studentCount = hasSchedule && schedInfo
      ? schedInfo.studentCount
      : lookupStudentCount(studentCountMap, subjectGroup);
    const published = schedInfo && !isCancelled ? schedInfo.published : false;
    const flags = deriveScheduleRoomFlags({
      roomCapacity,
      studentCount,
      published,
      hasSchedule: isDateTimeScheduled,
    });

    const needsScheduling = !isDateTimeScheduled && !isCancelled;
    const roomPending = flags.roomPending;
    const needsRoom = flags.needsRoom;
    // ready = scheduled + enough room capacity + not yet published (publishable only)
    const ready = flags.ready;

    const mappingInfo = subjectSessionId
      ? courseSessionMappingMap.get(`${subject.courseId}_${subjectSessionId}`)
      : null;

    let isNotAssigned = false;
    let isAssigned = false;
    let isModerationActiveStatus = false;
    let isFullyApproved = false;
    let deadline = null;

    if (hasSchedule) {
      const qpList =
        questionPapersByScheduleId.get(schedInfo.examScheduleId) || [];
      const teacherList = schedInfo.teacherAssignment || [];

      let nearestDeadline = null;
      for (const t of teacherList) {
        if (t.deadline == null) continue;
        const d = new Date(t.deadline);
        if (nearestDeadline == null || d < nearestDeadline) {
          nearestDeadline = d;
        }
      }
      deadline = nearestDeadline;

      // Paper workflow:
      // - approved: status = Approved or finalApproval = Approved
      // - moderationActive: paper exists but not approved
      // - assigned: teachers assigned, no paper yet
      // - notAssigned: no teachers
      let hasFullyApprovedPaper = false;
      let hasModerationActivePaper = false;
      for (const qp of qpList) {
        if (
          qp.status === QUESTION_STATUS.APPROVED ||
          qp.status === "Approved" ||
          qp.finalApproval === QUESTION_STATUS.APPROVED ||
          qp.finalApproval === "Approved"
        ) {
          hasFullyApprovedPaper = true;
        } else {
          hasModerationActivePaper = true;
        }
      }

      if (hasFullyApprovedPaper) {
        isFullyApproved = true;
      } else if (teacherList.length === 0) {
        isNotAssigned = true;
      } else if (hasModerationActivePaper) {
        isModerationActiveStatus = true;
      } else {
        isAssigned = true;
      }
    } else {
      isNotAssigned = true;
    }

    // Room filters use boolean flags; paper filters use assignment/paper state.
    // They are independent so a room-ready subject stays ready even if teachers are assigned.
    if (filterStatus && filterStatus !== EXAM_SCHEDULE_FILTER_STATUS.ALL) {
      let matchesFilter = false;
      if (filterStatus === EXAM_SCHEDULE_FILTER_STATUS.NEEDS_SCHEDULING) {
        matchesFilter = needsScheduling;
      } else if (filterStatus === EXAM_SCHEDULE_FILTER_STATUS.ROOM_PENDING) {
        matchesFilter = roomPending;
      } else if (filterStatus === EXAM_SCHEDULE_FILTER_STATUS.READY) {
        matchesFilter = ready;
      } else if (filterStatus === EXAM_SCHEDULE_FILTER_STATUS.PUBLISHED) {
        matchesFilter = published;
      } else if (filterStatus === "approved") {
        matchesFilter = isFullyApproved;
      } else if (filterStatus === "notAssigned") {
        matchesFilter = isNotAssigned;
      } else if (filterStatus === "moderationActive") {
        matchesFilter = isModerationActiveStatus;
      } else if (filterStatus === "assigned") {
        matchesFilter = isAssigned;
      }
      if (!matchesFilter) continue;
    }

    const resolvedBatchId = hasSchedule
      ? schedInfo?.batchId || subject.batchId || null
      : subject.batchId || null;

    const resolvedCstmId = hasSchedule
      ? schedInfo?.curriculumSubjectTermMappingId ||
      schedInfo?.curriculumBatchTermMappingId ||
      subject.curriculumSubjectTermMappingId ||
      subject.curriculumBatchTermMappingId ||
      null
      : subject.curriculumSubjectTermMappingId ||
      subject.curriculumBatchTermMappingId ||
      null;

    const resolvedApsmId = hasSchedule
      ? schedInfo?.assessmentPlanSubjectMappingId ||
        subject.assessmentPlanSubjectMappingId ||
        null
      : subject.assessmentPlanSubjectMappingId || null;

    finalResponse.push({
      subjectId: subject.subjectId,
      batchId: resolvedBatchId,
      assessmentPlanSubjectMappingId: resolvedApsmId,
      curriculumSubjectTermMappingId: resolvedCstmId,
      curriculumBatchTermMappingId: resolvedCstmId,
      curriculumSubjectTermMapping: resolvedCstmId
        ? {
          curriculumSubjectTermMappingId: resolvedCstmId,
          term: subject.term,
          subjectId: subject.subjectId,
        }
        : null,
      subjectName: subject.subjectName,
      subjectCode: subject.subjectCode,
      term: subject.term,
      termType: subject.course ? subject.course.termType : null,
      courseId: subject.courseId,
      courseName: mappingInfo ? mappingInfo.courseName : null,
      sessionId: subjectSessionId,
      sessionName: mappingInfo ? mappingInfo.sessionName : null,
      courseSessionMappingId: mappingInfo
        ? mappingInfo.sessionCourseMappingId
        : null,
      studentCount,
      isExamScheduled: isDateTimeScheduled,
      examScheduleId: schedInfo ? schedInfo.examScheduleId : null,
      scheduledStatus: schedStatus,
      needsScheduling,
      roomPending,
      needsRoom,
      ready,
      published,
      deadline: deadline ? deadline.toISOString() : null,
      examDetails: hasSchedule
        ? {
          batchId: resolvedBatchId,
          assessmentPlanSubjectMappingId: resolvedApsmId,
          curriculumSubjectTermMappingId: resolvedCstmId,
          curriculumBatchTermMappingId:
            schedInfo.curriculumBatchTermMappingId || resolvedCstmId || null,
          curriculumSubjectTermMapping: resolvedCstmId
            ? {
              curriculumSubjectTermMappingId: resolvedCstmId,
              term: subject.term,
              subjectId: subject.subjectId,
            }
            : null,
          examDate: schedInfo.examDate,
          examTime: schedInfo.examTime,
          duration: schedInfo.duration,
          maximumMarks: schedInfo.maximumMarks,
          type: schedInfo.type,
          scheduledStatus: schedStatus,
          examinationSessionSlot: schedInfo.examinationSessionSlot,
          questionPapers:
            questionPapersByScheduleId.get(schedInfo.examScheduleId) || [],
        }
        : null,
      teacherAssignment: hasSchedule ? schedInfo.teacherAssignment : [],
    });
  }

  return finalResponse;
}


export async function getQuestionPaperSummary(
  examinationSessionId,
  options = {},
) {
  const parsedSessionId = Number(examinationSessionId);
  if (Number.isNaN(parsedSessionId)) {
    throw new Error("Invalid examinationSessionId");
  }

  const examinationSession =
    await examinationSessionRepository.findExaminationSessionAssessmentTypeById(
      parsedSessionId,
      options,
    );
  if (!examinationSession) {
    const error = new Error("Examination session not found");
    error.statusCode = 404;
    throw error;
  }

  const mappedSubjects = await getMappedSubjectsBySessionAndTerm(
    { examinationSessionId: parsedSessionId },
    { ...options, skipTeacherAndPaperEnrichment: true },
  );
  const totalCourses = mappedSubjects.length;

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: { examinationSessionId: parsedSessionId },
    attributes: ["examScheduleId", "subjectId", "examDate", "examTime", "scheduledStatus"],
    transaction: options.transaction,
  });
  const activeSchedules = schedules.filter(
    (s) =>
      s.examDate != null &&
      !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(s.scheduledStatus),
  );
  const totalExamSchedule = activeSchedules.length;
  const unscheduledCount = Math.max(0, totalCourses - schedules.length);

  if (schedules.length === 0) {
    return {
      totalCourses,
      totalExamSchedule: 0,
      notAssigned: unscheduledCount,
      awaitingSubmission: 0,
      withModerator: 0,
      changesRequested: 0,
      approved: 0,
      readyForEncryption: 0,
      readyToPrint: 0,
      totalPapers: 0,
    };
  }

  const activeRowsForPapers = schedules.filter(
    (s) => s.scheduledStatus !== EXAM_SCHEDULE_STATUS.CANCEL,
  );
  const examScheduleIds = activeRowsForPapers.map((s) => s.examScheduleId);

  const [teacherAssignments, questionPapers] = await Promise.all([
    scoped(model.teacherExamAssignmentModel).findAll({
      where: { examScheduleId: { [Op.in]: examScheduleIds } },
      attributes: ["examScheduleId", "employeeId"],
      transaction: options.transaction,
    }),
    scoped(model.questionPaperModel).findAll({
      where: {
        examScheduleId: { [Op.in]: examScheduleIds },
        status: { [Op.ne]: QUESTION_STATUS.DRAFT },
      },
      attributes: ["examScheduleId", "status", "finalApproval"],
      transaction: options.transaction,
    }),
  ]);

  const assignedScheduleIds = new Set(
    teacherAssignments.map((ta) => ta.examScheduleId),
  );
  const questionPapersByScheduleId = new Map();
  for (const qp of questionPapers) {
    if (!questionPapersByScheduleId.has(qp.examScheduleId)) {
      questionPapersByScheduleId.set(qp.examScheduleId, []);
    }
    questionPapersByScheduleId.get(qp.examScheduleId).push(qp);
  }

  let notAssigned = unscheduledCount;
  let awaitingSubmission = 0;
  let withModerator = 0;
  let changesRequested = 0;
  let approved = 0;
  let readyForEncryption = 0;
  let readyToPrint = 0;

  for (const schedule of activeRowsForPapers) {
    const sId = schedule.examScheduleId;
    const hasTeacher = assignedScheduleIds.has(sId);
    const papers = questionPapersByScheduleId.get(sId) || [];

    if (!hasTeacher) {
      notAssigned++;
      continue;
    }

    if (papers.length === 0) {
      awaitingSubmission++;
      continue;
    }

    const isFinalApproved = papers.some(
      (p) =>
        p.status === QUESTION_STATUS.APPROVED ||
        p.status === "Approved" ||
        p.finalApproval === QUESTION_STATUS.APPROVED ||
        p.finalApproval === "Approved",
    );
    const isRejected =
      !isFinalApproved &&
      papers.some(
        (p) =>
          p.finalApproval === QUESTION_STATUS.REJECTED ||
          p.finalApproval === "Rejected" ||
          p.status === QUESTION_STATUS.REJECTED ||
          p.status === "Rejected",
      );
    const isWithModerator =
      !isFinalApproved &&
      !isRejected &&
      papers.some(
        (p) =>
          p.status !== QUESTION_STATUS.APPROVED &&
          p.status !== "Approved" &&
          p.finalApproval !== QUESTION_STATUS.APPROVED &&
          p.finalApproval !== "Approved",
      );

    if (isFinalApproved) {
      approved++;
      readyForEncryption++;
      readyToPrint++;
    } else if (isRejected) {
      changesRequested++;
    } else if (isWithModerator) {
      withModerator++;
    }
  }

  return {
    totalCourses,
    totalExamSchedule,
    notAssigned,
    awaitingSubmission,
    withModerator,
    changesRequested,
    approved,
    readyForEncryption,
    readyToPrint,
    totalPapers: questionPapers.length,
  };
}

export async function publishExaminationSession(examinationSessionId, userId, options = {}) {
  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_PUBLISH, async ({ transaction }) => {
    const session = await examinationSessionRepository.getExaminationSessionById(examinationSessionId, { ...options, transaction });
    if (!session) {
      throw new Error("Examination session not found");
    }

    // Only subjects with ready=true (scheduled + room capacity OK + not yet published) are publishable.
    const mappedSubjects = await getMappedSubjectsBySessionAndTerm(
      { examinationSessionId, filterStatus: EXAM_SCHEDULE_FILTER_STATUS.READY },
      { ...options, transaction, skipTeacherAndPaperEnrichment: true },
    );

    const readyExamScheduleIds = [];
    for (const sub of mappedSubjects) {
      if (sub.examScheduleId !== null) {
        readyExamScheduleIds.push(sub.examScheduleId);
      }
    }

    if (readyExamScheduleIds.length === 0) {
      const error = new Error(
        "No ready subjects to publish. Subjects need a schedule and enough room capacity before they can be published.",
      );
      error.statusCode = 400;
      throw error;
    }

    await examinationSessionRepository.updateExaminationSession(
      examinationSessionId,
      { status: "Published", updatedBy: userId },
      { ...options, transaction, individualHooks: true },
    );

    await examinationSessionRepository.publishExamSchedulesByIds(
      readyExamScheduleIds,
      userId,
      { ...options, transaction },
    );

    return {
      message: "Examination session published successfully",
      publishedSchedulesCount: readyExamScheduleIds.length,
    };
  });
}

function extractScheduleSessionIds(schedules) {
  const sessionIds = [];
  const seen = new Set();
  for (const schedule of schedules || []) {
    const sessionId = Number(schedule.sessionId || schedule.batch?.sessionId);
    if (!sessionId || seen.has(sessionId)) {
      continue;
    }
    seen.add(sessionId);
    sessionIds.push(sessionId);
  }
  return sessionIds;
}

export async function getSessionSkuStats(examinationSessionId, options = {}) {
  const parsedSessionId = Number(examinationSessionId);
  if (Number.isNaN(parsedSessionId)) {
    throw createBadRequestError("Invalid examinationSessionId");
  }

  const [allSchedules, mappedSubjects] = await Promise.all([
    examinationSessionRepository.findSchedulesForSkuStats(
      parsedSessionId,
      { ...options, includeUnscheduled: true },
    ),
    getMappedSubjectsBySessionAndTerm(
      { examinationSessionId: parsedSessionId },
      { ...options, skipTeacherAndPaperEnrichment: true },
    ),
  ]);

  const schedules = allSchedules.filter(
    (schedule) =>
      schedule.examDate != null &&
      !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(schedule.scheduledStatus),
  );

  let scheduledSubjectsCount = 0;
  let needsSchedulingSubjectsCount = 0;
  let roomPendingSubjectsCount = 0;
  let readySubjectsCount = 0;
  let publishedSubjectsCount = 0;
  let plannedSubjectsCount = 0;
  for (const subject of mappedSubjects) {
    if (subject.needsScheduling || subject.examScheduleId == null) {
      needsSchedulingSubjectsCount = toIntegerNumber(
        decimalAdd(needsSchedulingSubjectsCount, 1),
      );
    } else {
      scheduledSubjectsCount = toIntegerNumber(
        decimalAdd(scheduledSubjectsCount, 1),
      );
      if (subject.roomPending) {
        roomPendingSubjectsCount = toIntegerNumber(
          decimalAdd(roomPendingSubjectsCount, 1),
        );
      } else {
        plannedSubjectsCount = toIntegerNumber(
          decimalAdd(plannedSubjectsCount, 1),
        );
        if (subject.published) {
          publishedSubjectsCount = toIntegerNumber(
            decimalAdd(publishedSubjectsCount, 1),
          );
        } else if (subject.ready) {
          readySubjectsCount = toIntegerNumber(
            decimalAdd(readySubjectsCount, 1),
          );
        }
      }
    }
  }
  const totalSubjectsCount = toIntegerNumber(mappedSubjects.length);
  const totalExamSchedule = toIntegerNumber(schedules.length);

  const examScheduleIds = [];
  for (const schedule of allSchedules) {
    examScheduleIds.push(schedule.examScheduleId);
  }

  let totalQuestionPapers = 0;
  let approvedQuestionPapers = 0;
  if (examScheduleIds.length > 0) {
    const qpCounts =
      await examinationSessionRepository.findQuestionPapersCountForSchedules(
        examScheduleIds,
        options,
      );
    totalQuestionPapers = qpCounts.total;
    approvedQuestionPapers = qpCounts.approved;
  }

  const scheduleSessionIds = extractScheduleSessionIds(schedules);

  const [hallTicketStats, answerSheetScan] = await Promise.all([
    examinationSessionRepository.countStudentsAndHallTicketsForScheduleSessionIds(
      parsedSessionId,
      scheduleSessionIds,
      options,
    ),
    examinationSessionRepository.countAnswerSheetScanStatsBySession(
      parsedSessionId,
      options,
    ),
  ]);

  let totalBundles = 0;
  let receivedBundles = 0;

  if (schedules.length > 0) {
    const uniqueDates = [];
    const uniqueSlotIds = [];
    const dateSeen = new Set();
    const slotSeen = new Set();
    for (const schedule of schedules) {
      if (schedule.examDate && !dateSeen.has(schedule.examDate)) {
        dateSeen.add(schedule.examDate);
        uniqueDates.push(schedule.examDate);
      }
      if (
        schedule.examinationSessionSlotId &&
        !slotSeen.has(schedule.examinationSessionSlotId)
      ) {
        slotSeen.add(schedule.examinationSessionSlotId);
        uniqueSlotIds.push(schedule.examinationSessionSlotId);
      }
    }

    if (uniqueDates.length > 0 && uniqueSlotIds.length > 0) {
      const bundleCounts =
        await examinationSessionRepository.countBundlesByDatesAndSlots(
          uniqueDates,
          uniqueSlotIds,
          options,
        );
      totalBundles = bundleCounts.total;
      receivedBundles = bundleCounts.received;
    }
  }

  return {
    subjects: {
      total: totalSubjectsCount,
      scheduled: scheduledSubjectsCount,
      planned: plannedSubjectsCount,
      needsScheduling: needsSchedulingSubjectsCount,
      roomPending: roomPendingSubjectsCount,
      ready: readySubjectsCount,
      published: publishedSubjectsCount,
    },
    questionPapers: {
      total: totalQuestionPapers,
      approved: approvedQuestionPapers,
    },
    hallTickets: {
      total: hallTicketStats.students,
      totalExamSchedules: totalExamSchedule,
      totalHallTicketGenerated: hallTicketStats.hallTicketsPublished,
    },
    bundles: {
      total: totalBundles,
      received: receivedBundles,
    },
    scanned: {
      total: answerSheetScan.total,
      scanned: answerSheetScan.scanned,
    },
    submit: {
      total: answerSheetScan.total,
      submit: answerSheetScan.submit,
    },
  };
}


export async function getExaminationSessionAnswerSheets(examinationSessionId) {
  if (!examinationSessionId) {
    throw createBadRequestError("examinationSessionId is required");
  }
  const session = await examinationSessionRepository.getExaminationSessionById(examinationSessionId);
  if (!session) {
    const error = new Error(`Examination session with ID ${examinationSessionId} not found`);
    error.statusCode = 404;
    throw error;
  }
  const records = await examSessionAnswerSheetRepository.findByExaminationSession(examinationSessionId);

  const result = await Promise.all(
    records.map(async (record) => {
      const plain = toPlain(record);
      let downloadUrl = null;
      if (plain.s3File?.s3Key) {
        try {
          downloadUrl = await s3Helper.getDownloadSignedUrl(plain.s3File.s3Key);
        } catch (err) {
          console.error("Error generating signed download URL for file:", err);
        }
      }
      return {
        ...plain,
        s3File: plain.s3File
          ? {
            ...plain.s3File,
            downloadUrl,
          }
          : null,
      };
    })
  );

  return result;
}

function percentOf(part, total) {
  if (!total) {
    return 0;
  }
  return decimalMultiply(decimalDivide(part, total), 100);
}

function stageStatus(percentage) {
  if (percentage >= 100) {
    return "Completed";
  }
  if (percentage <= 0) {
    return "Not Started";
  }
  return "In Progress";
}

function averagePercentages(percentages) {
  if (!percentages.length) {
    return 0;
  }
  let sum = 0;
  for (const value of percentages) {
    sum = decimalAdd(sum, value);
  }
  return percentOf(sum, percentages.length * 100);
}

export async function getExaminationTimeline(examinationSessionId) {
  const parsedSessionId = Number(examinationSessionId);
  if (Number.isNaN(parsedSessionId)) {
    throw createBadRequestError("Invalid examinationSessionId");
  }

  const session =
    await examinationSessionRepository.getExaminationSessionById(
      parsedSessionId,
    );
  if (!session) {
    const error = new Error(
      `Examination session with ID ${parsedSessionId} not found`,
    );
    error.statusCode = 404;
    throw error;
  }

  const schedules =
    await examinationSessionRepository.findExamSchedulesForTimeline(
      parsedSessionId,
    );

  const examScheduleIds = [];
  for (const schedule of schedules) {
    examScheduleIds.push(schedule.examScheduleId);
  }

  const seatCountBySchedule =
    await examinationSessionRepository.countSeatsByExamScheduleIds(
      examScheduleIds,
    );

  const data = [];
  for (const schedule of schedules) {
    const plain = toPlain(schedule);
    const rooms = plain.roomCapacities || [];
    const roomNumbers = [];
    for (const room of rooms) {
      if (room.classRoom && room.classRoom.roomNumber) {
        roomNumbers.push(room.classRoom.roomNumber);
      }
    }

    const studentCount =
      seatCountBySchedule.get(Number(plain.examScheduleId)) || 0;

    data.push({
      examScheduleId: plain.examScheduleId,
      examDate: plain.examDate,
      examTime: plain.examTime,
      duration: plain.duration,
      type: plain.type,
      maximumMarks: plain.maximumMarks,
      term: plain.term,
      sessionId: plain.sessionId,
      subjectId: plain.subjectId,
      academicYearId: plain.academicYearId,
      examinationSessionSlotId: plain.examinationSessionSlotId,
      published: plain.published,
      scheduledStatus: plain.scheduledStatus,
      subject: plain.subjectSchedule || null,
      slot: plain.examinationSessionSlot || null,
      rooms: roomNumbers,
      capacity: studentCount,
    });
  }

  return {
    examinationSessionId: parsedSessionId,
    total: data.length,
    data,
  };
}

export async function getPlanningOverview(examinationSessionId) {
  const parsedSessionId = Number(examinationSessionId);
  if (Number.isNaN(parsedSessionId)) {
    throw createBadRequestError("Invalid examinationSessionId");
  }

  const session =
    await examinationSessionRepository.getExaminationSessionById(
      parsedSessionId,
    );
  if (!session) {
    const error = new Error(
      `Examination session with ID ${parsedSessionId} not found`,
    );
    error.statusCode = 404;
    throw error;
  }

  const [schedules, mappedSubjects] = await Promise.all([
    examinationSessionRepository.findSchedulesForSkuStats(parsedSessionId),
    getMappedSubjectsBySessionAndTerm(
      { examinationSessionId: parsedSessionId },
      { skipTeacherAndPaperEnrichment: true },
    ),
  ]);

  const totalSubjects = toIntegerNumber(mappedSubjects.length);
  const examScheduleIds = [];
  for (const schedule of schedules) {
    examScheduleIds.push(toPlain(schedule).examScheduleId);
  }

  const [roomOpsMap, hallTicketMap, answerSheetMap] = await Promise.all([
    examinationSessionRepository.countRoomBundleReadyByExamScheduleIds(
      examScheduleIds,
    ),
    examinationSessionRepository.countHallTicketCoverageByExamScheduleIds(
      parsedSessionId,
      examScheduleIds,
    ),
    examinationSessionRepository.countAnswerSheetStatsByExamScheduleIds(
      examScheduleIds,
    ),
  ]);

  const examPercentages = [];
  const stepTotals = {
    roomsAssigned: [],
    invigilators: [],
    bundles: [],
    hallTickets: [],
    answerSheets: [],
    results: [],
  };

  for (const schedule of schedules) {
    const plain = toPlain(schedule);
    const scheduleId = Number(plain.examScheduleId);
    const roomOps = roomOpsMap.get(scheduleId) || {
      rooms: 0,
      bundlesReady: 0,
      invigilatorsAssigned: 0,
    };
    const hallTickets = hallTicketMap.get(scheduleId) || {
      students: 0,
      generated: 0,
      resultsPublished: 0,
    };
    const sheets = answerSheetMap.get(scheduleId) || {
      students: 0,
      scanned: 0,
      marked: 0,
    };

    const students =
      hallTickets.students > 0 ? hallTickets.students : sheets.students;

    const roomsPct = roomOps.rooms > 0 ? 100 : 0;
    const invigilatorsPct = percentOf(
      roomOps.invigilatorsAssigned,
      roomOps.rooms,
    );
    const bundlesPct = percentOf(roomOps.bundlesReady, roomOps.rooms);
    const hallTicketsPct = percentOf(hallTickets.generated, students);
    const scannedPct = percentOf(sheets.scanned, students || sheets.students);
    const markedPct = percentOf(sheets.marked, students || sheets.students);
    const answerSheetsPct =
      (students || sheets.students) > 0
        ? percentOf(scannedPct + markedPct, 200)
        : 0;
    const resultsPct = percentOf(hallTickets.resultsPublished, students);

    const percentage = averagePercentages([
      roomsPct,
      invigilatorsPct,
      bundlesPct,
      hallTicketsPct,
      answerSheetsPct,
      resultsPct,
    ]);

    stepTotals.roomsAssigned.push(roomsPct);
    stepTotals.invigilators.push(invigilatorsPct);
    stepTotals.bundles.push(bundlesPct);
    stepTotals.hallTickets.push(hallTicketsPct);
    stepTotals.answerSheets.push(answerSheetsPct);
    stepTotals.results.push(resultsPct);
    examPercentages.push(percentage);
  }

  // Unscheduled subjects contribute 0% so progress is against total mapped subjects.
  const unscheduledCount = Math.max(
    0,
    totalSubjects - toIntegerNumber(schedules.length),
  );
  for (let i = 0; i < unscheduledCount; i++) {
    stepTotals.roomsAssigned.push(0);
    stepTotals.invigilators.push(0);
    stepTotals.bundles.push(0);
    stepTotals.hallTickets.push(0);
    stepTotals.answerSheets.push(0);
    stepTotals.results.push(0);
    examPercentages.push(0);
  }

  let publishedExams = 0;
  let scheduledWithDateCount = 0;
  for (const schedule of schedules) {
    const plain = toPlain(schedule);
    if (plain.examDate && plain.examTime) {
      scheduledWithDateCount = toIntegerNumber(decimalAdd(scheduledWithDateCount, 1));
    }
    if (Boolean(plain.published) || plain.published === 1) {
      publishedExams = toIntegerNumber(decimalAdd(publishedExams, 1));
    }
  }
  const publishedPercentage = percentOf(publishedExams, totalSubjects);
  const overallPercentage = averagePercentages(examPercentages);

  return {
    examinationSessionId: parsedSessionId,
    sessionName: session.sessionName,
    status: session.status,
    publishedAt: session.publishedAt,
    percentage: publishedPercentage,
    statusLabel: stageStatus(publishedPercentage),
    overallProgressPercentage: overallPercentage,
    totalExams: totalSubjects,
    scheduledExams: scheduledWithDateCount,
    publishedExams,
    publishedPercentage,
    stages: {
      roomsAssigned: {
        percentage: averagePercentages(stepTotals.roomsAssigned),
        status: stageStatus(averagePercentages(stepTotals.roomsAssigned)),
      },
      invigilators: {
        percentage: averagePercentages(stepTotals.invigilators),
        status: stageStatus(averagePercentages(stepTotals.invigilators)),
      },
      bundles: {
        percentage: averagePercentages(stepTotals.bundles),
        status: stageStatus(averagePercentages(stepTotals.bundles)),
      },
      hallTickets: {
        percentage: averagePercentages(stepTotals.hallTickets),
        status: stageStatus(averagePercentages(stepTotals.hallTickets)),
      },
      answerSheets: {
        percentage: averagePercentages(stepTotals.answerSheets),
        status: stageStatus(averagePercentages(stepTotals.answerSheets)),
      },
      results: {
        percentage: averagePercentages(stepTotals.results),
        status: stageStatus(averagePercentages(stepTotals.results)),
      },
    },
  };
}

export async function getProgressMetrics(examinationSessionId) {
  const parsedSessionId = Number(examinationSessionId);
  if (Number.isNaN(parsedSessionId)) {
    throw createBadRequestError("Invalid examinationSessionId");
  }

  const session =
    await examinationSessionRepository.getExaminationSessionById(
      parsedSessionId,
    );
  if (!session) {
    const error = new Error(
      `Examination session with ID ${parsedSessionId} not found`,
    );
    error.statusCode = 404;
    throw error;
  }

  const [schedules, mappedSubjects] = await Promise.all([
    examinationSessionRepository.findSchedulesForSkuStats(parsedSessionId),
    getMappedSubjectsBySessionAndTerm(
      { examinationSessionId: parsedSessionId },
      { skipTeacherAndPaperEnrichment: true },
    ),
  ]);

  const totalSubjects = toIntegerNumber(mappedSubjects.length);
  const scheduledExams = toIntegerNumber(schedules.length);

  const examScheduleIds = [];
  for (const schedule of schedules) {
    examScheduleIds.push(schedule.examScheduleId);
  }
  const scheduleSessionIds = extractScheduleSessionIds(schedules);

  const [roomBundleMap, answerSheetBySchedule, hallTicketSessionStats] =
    await Promise.all([
      examinationSessionRepository.countRoomBundleReadyByExamScheduleIds(
        examScheduleIds,
      ),
      examinationSessionRepository.countAnswerSheetStatsByExamScheduleIds(
        examScheduleIds,
      ),
      examinationSessionRepository.countStudentsAndHallTicketsForScheduleSessionIds(
        parsedSessionId,
        scheduleSessionIds,
      ),
    ]);

  let totalRooms = 0;
  let totalBundlesReady = 0;
  let totalStudents = 0;
  let totalScanned = 0;
  let totalMarked = 0;

  for (const schedule of schedules) {
    const roomStats = roomBundleMap.get(Number(schedule.examScheduleId)) || {
      rooms: 0,
      bundlesReady: 0,
    };
    const sheetStats = answerSheetBySchedule.get(
      Number(schedule.examScheduleId),
    ) || {
      students: 0,
      scanned: 0,
      marked: 0,
    };

    totalRooms += roomStats.rooms;
    totalBundlesReady += roomStats.bundlesReady;
    totalStudents += sheetStats.students;
    totalScanned += sheetStats.scanned;
    totalMarked += sheetStats.marked;
  }

  let distinctStudents = hallTicketSessionStats.students;
  if (!distinctStudents && examScheduleIds.length > 0) {
    distinctStudents =
      await examinationSessionRepository.countDistinctSeatedStudentsByExamScheduleIds(
        examScheduleIds,
      );
  }
  const issuedHallTickets =
    hallTicketSessionStats.hallTicketsIssued ??
    hallTicketSessionStats.hallTicketsPublished;

  const scheduledBundlePct = percentOf(totalBundlesReady, totalRooms);
  const hallTicketsPct = percentOf(issuedHallTickets, distinctStudents);
  const scheduledOperationsPercentage =
    totalRooms > 0 && distinctStudents > 0
      ? percentOf(scheduledBundlePct + hallTicketsPct, 200)
      : totalRooms > 0
        ? scheduledBundlePct
        : hallTicketsPct;

  // Scale scheduled-subject progress against total mapped subjects.
  const sessionOperationsPercentage = percentOf(
    decimalMultiply(scheduledOperationsPercentage, scheduledExams),
    decimalMultiply(100, totalSubjects),
  );
  const digitizationPct = percentOf(
    decimalMultiply(percentOf(totalScanned, totalStudents), scheduledExams),
    decimalMultiply(100, totalSubjects),
  );

  return {
    examinationSessionId: parsedSessionId,
    totalSubjects,
    scheduledExams,
    operations: {
      percentage: sessionOperationsPercentage,
      rooms: totalRooms,
      bundlesReady: totalBundlesReady,
      hallTickets: {
        percentage: hallTicketsPct,
        generated: issuedHallTickets,
        students: distinctStudents,
      },
    },
    digitization: {
      percentage: digitizationPct,
      students: totalStudents,
      scanned: totalScanned,
      marked: totalMarked,
    },
  };
}

function localDateOnlyString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Examination sessions dashboard overview.
 * Optional examinationSessionId scopes metrics to one session.
 */
export async function getExaminationSessionOverview(examinationSessionId) {
  const parsedSessionId =
    examinationSessionId != null && examinationSessionId !== ""
      ? Number(examinationSessionId)
      : null;

  if (parsedSessionId != null && Number.isNaN(parsedSessionId)) {
    throw createBadRequestError("Invalid examinationSessionId");
  }

  if (parsedSessionId != null) {
    const session =
      await examinationSessionRepository.getExaminationSessionById(
        parsedSessionId,
      );
    if (!session) {
      const error = new Error(
        `Examination session with ID ${parsedSessionId} not found`,
      );
      error.statusCode = 404;
      throw error;
    }
  }

  const today = localDateOnlyString();
  const stats = await examinationSessionRepository.getDashboardOverviewStats({
    examinationSessionId: parsedSessionId,
    today,
  });

  const totalStudentsForResults =
    stats.totalStudents > 0 ? stats.totalStudents : stats.totalAnswerSheets;

  return {
    today: {
      examsCount: stats.todayExamsCount,
    },
    students: {
      total: stats.totalStudents,
    },
    exams: {
      total: stats.totalExams,
    },
    answerSheets: {
      scanned: stats.scannedAnswerSheets,
      total: stats.totalAnswerSheets,
      pending: Math.max(
        0,
        stats.totalAnswerSheets - stats.scannedAnswerSheets,
      ),
    },
    bundles: {
      notReturned: stats.bundlesNotReturned,
      total: stats.totalBundles,
      returned: Math.max(0, stats.totalBundles - stats.bundlesNotReturned),
    },
    finalResults: {
      created: stats.finalResultsCreated,
      total: totalStudentsForResults,
      pending: Math.max(
        0,
        totalStudentsForResults - stats.finalResultsCreated,
      ),
    },
  };
}

export async function getExaminationSessionSubjectStudents(
  filters = {},
  options = {},
) {
  const examinationSessionId = Number(filters.examinationSessionId);
  const subjectId = Number(filters.subjectId);
  let batchId = filters.batchId ? Number(filters.batchId) : null;
  let term = filters.term ? Number(filters.term) : null;
  let courseId = filters.courseId ? Number(filters.courseId) : null;
  let sessionId = filters.sessionId ? Number(filters.sessionId) : null;
  const search = filters.search ? String(filters.search).trim() : null;
  const page = filters.page ? Math.max(1, Number(filters.page)) : 1;
  const limit =
    filters.limit === "all" ? "all" : Math.max(1, Number(filters.limit) || 10);

  if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
    const error = new Error("Valid examinationSessionId is required");
    error.statusCode = 400;
    throw error;
  }

  if (!subjectId || Number.isNaN(subjectId)) {
    const error = new Error("Valid subjectId is required");
    error.statusCode = 400;
    throw error;
  }

  // 1. Fetch Examination Session
  const sessionRecord = await scoped(model.examinationSessionModel).findByPk(
    examinationSessionId,
    {
      include: [
        {
          model: model.examSetupTypeModel,
          as: "assessmentType",
          attributes: [
            "examSetupTypeId",
            "examName",
            "examCode",
            "examCategory",
            "managedBy",
          ],
          required: false,
        },
        {
          model: model.examinationSessionTermModel,
          as: "examinationSessionTerms",
          required: false,
        },
      ],
      transaction: options.transaction,
    },
  );

  if (!sessionRecord) {
    const error = new Error(
      `Examination session with ID ${examinationSessionId} not found`,
    );
    error.statusCode = 404;
    throw error;
  }

  // 2. Fetch Subject
  const subjectRecord = await scoped(model.subjectModel).findByPk(subjectId, {
    include: [
      {
        model: model.courseModel,
        as: "course",
        attributes: [
          "courseId",
          "courseName",
          "courseCode",
          "termType",
          "totalTerms",
        ],
        required: false,
      },
    ],
    transaction: options.transaction,
  });

  if (!subjectRecord) {
    const error = new Error(`Subject with ID ${subjectId} not found`);
    error.statusCode = 404;
    throw error;
  }

  if (!courseId && subjectRecord.courseId) {
    courseId = Number(subjectRecord.courseId);
  }
  if (!term && subjectRecord.term) {
    term = Number(subjectRecord.term);
  }

  // 3. Resolve Batch & Session
  let batchRecord = null;
  if (batchId) {
    batchRecord = await scoped(model.batchModel).findByPk(batchId, {
      include: [
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "sessionName", "courseId"],
          required: false,
        },
      ],
      transaction: options.transaction,
    });
    if (batchRecord) {
      if (!sessionId && batchRecord.sessionId) {
        sessionId = Number(batchRecord.sessionId);
      }
      if (!courseId && batchRecord.session?.courseId) {
        courseId = Number(batchRecord.session.courseId);
      }
    }
  } else if (sessionRecord.examinationSessionTerms?.length) {
    const matchedTerm = sessionRecord.examinationSessionTerms.find(
      (t) =>
        (term == null || Number(t.term) === Number(term)) &&
        (courseId == null ||
          !t.courseId ||
          Number(t.courseId) === Number(courseId)) &&
        t.batchId,
    );
    if (matchedTerm?.batchId) {
      batchId = Number(matchedTerm.batchId);
      if (!term) term = Number(matchedTerm.term);
      batchRecord = await scoped(model.batchModel).findByPk(batchId, {
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            required: false,
          },
        ],
        transaction: options.transaction,
      });
      if (batchRecord?.sessionId && !sessionId) {
        sessionId = Number(batchRecord.sessionId);
      }
    }
  }

  let sessionData = null;
  if (sessionId) {
    sessionData =
      batchRecord?.session ||
      (await scoped(model.sessionModel).findByPk(sessionId, {
        attributes: ["sessionId", "sessionName", "courseId"],
        raw: true,
        transaction: options.transaction,
      }));
  }

  // 4. Resolve Class Section Terms
  let classSectionTermIds = [];
  if (batchId && term) {
    const cstRows = await model.classSectionTermModel.findAll({
      attributes: ["classSectionTermId"],
      where: { term: Number(term) },
      include: [
        {
          model: model.classSectionModel,
          as: "classSection",
          attributes: ["classSectionsId", "batchId"],
          required: true,
          where: {
            batchId: Number(batchId),
            ...buildScope(model.classSectionModel),
          },
        },
      ],
      raw: true,
      transaction: options.transaction,
    });
    classSectionTermIds = cstRows
      .map((r) => Number(r.classSectionTermId))
      .filter(Boolean);
  }

  if (!classSectionTermIds.length && sessionId && term) {
    const cstRows = await model.classSectionTermModel.findAll({
      attributes: ["classSectionTermId"],
      where: { term: Number(term) },
      include: [
        {
          model: model.classSectionModel,
          as: "classSection",
          attributes: ["classSectionsId", "sessionId"],
          required: true,
          where: {
            sessionId: Number(sessionId),
            ...buildScope(model.classSectionModel),
          },
        },
      ],
      raw: true,
      transaction: options.transaction,
    });
    classSectionTermIds = cstRows
      .map((r) => Number(r.classSectionTermId))
      .filter(Boolean);
  }

  // 5. Check student class sections history
  let historyStudentIds = [];
  if (classSectionTermIds.length > 0) {
    const historyRows = await model.studentClassSectionsHistoryModel.findAll({
      attributes: ["studentId"],
      where: { classSectionTermId: { [Op.in]: classSectionTermIds } },
      raw: true,
      transaction: options.transaction,
    });
    historyStudentIds = historyRows
      .map((r) => Number(r.studentId))
      .filter(Boolean);
  }

  // 6. Query Students
  const studentWhere = {
    ...buildScope(model.studentModel),
  };
  if (batchId) {
    studentWhere.studyBatchId = Number(batchId);
  } else if (courseId) {
    studentWhere.courseId = Number(courseId);
  }

  if (classSectionTermIds.length > 0) {
    const termOr = [{ classSectionTermId: { [Op.in]: classSectionTermIds } }];
    if (historyStudentIds.length > 0) {
      termOr.push({ studentId: { [Op.in]: historyStudentIds } });
    }
    studentWhere[Op.or] = termOr;
  }

  if (search) {
    const query = `%${search}%`;
    const searchClause = {
      [Op.or]: [
        { scholarNumber: { [Op.like]: query } },
        { enrollNumber: { [Op.like]: query } },
        { admissionNumber: { [Op.like]: query } },
        { firstName: { [Op.like]: query } },
        { middleName: { [Op.like]: query } },
        { lastName: { [Op.like]: query } },
        { fatherName: { [Op.like]: query } },
      ],
    };
    if (studentWhere[Op.or]) {
      studentWhere[Op.and] = [{ [Op.or]: studentWhere[Op.or] }, searchClause];
      delete studentWhere[Op.or];
    } else {
      studentWhere[Op.or] = searchClause[Op.or];
    }
  }

  // Resolve curriculumSubjectTermMappingId & assessmentPlanComponentId
  let curriculumSubjectTermMappingId = filters.curriculumSubjectTermMappingId
    ? Number(filters.curriculumSubjectTermMappingId)
    : null;
  if (!curriculumSubjectTermMappingId) {
    const cstmWhere = { subjectId: Number(subjectId) };
    if (term) cstmWhere.term = Number(term);
    const cstm = await scoped(
      model.curriculumSubjectTermMappingModel,
    ).findOne({
      where: cstmWhere,
      attributes: ["curriculumSubjectTermMappingId", "term"],
      raw: true,
      transaction: options.transaction,
    });
    if (cstm) {
      curriculumSubjectTermMappingId = Number(
        cstm.curriculumSubjectTermMappingId,
      );
    }
  }

  let assessmentPlanComponentId = filters.assessmentPlanComponentId
    ? Number(filters.assessmentPlanComponentId)
    : null;

  // Resolve Assessment Plan and Component for this Subject, Batch/CSTM & Examination Session
  const apsmWhere = { subjectId: Number(subjectId) };
  if (batchId) {
    apsmWhere.batchId = Number(batchId);
  }
  if (curriculumSubjectTermMappingId) {
    apsmWhere.curriculumSubjectTermMappingId = Number(curriculumSubjectTermMappingId);
  }

  const apsmInclude = [
    {
      model: model.assessmentPlanModel,
      as: "assessmentPlan",
      where: { isActive: true },
      required: true,
      include: [
        {
          model: model.assessmentPlanComponentModel,
          as: "components",
          include: [
            {
              model: model.examSetupTypeModel,
              as: "examSetupType",
              attributes: [
                "examSetupTypeId",
                "examName",
                "examCode",
                "examCategory",
                "managedBy",
              ],
              required: false,
            },
          ],
          required: false,
        },
      ],
    },
  ];

  let mappedPlanRecord = await scoped(
    model.assessmentPlanSubjectMappingModel,
  ).findOne({
    where: apsmWhere,
    include: apsmInclude,
    transaction: options.transaction,
  });

  if (!mappedPlanRecord && batchId && apsmWhere.curriculumSubjectTermMappingId) {
    delete apsmWhere.curriculumSubjectTermMappingId;
    mappedPlanRecord = await scoped(
      model.assessmentPlanSubjectMappingModel,
    ).findOne({
      where: apsmWhere,
      include: apsmInclude,
      transaction: options.transaction,
    });
  }

  if (!mappedPlanRecord) {
    mappedPlanRecord = await scoped(
      model.assessmentPlanSubjectMappingModel,
    ).findOne({
      where: { subjectId: Number(subjectId) },
      include: apsmInclude,
      transaction: options.transaction,
    });
  }

  const assessmentPlan = mappedPlanRecord?.assessmentPlan || null;
  const planComponents = assessmentPlan?.components || [];

  const subjectTotalMarks =
    planComponents.length > 0
      ? planComponents.reduce(
          (sum, c) => sum + Number(c.weightagePercentage || 0),
          0,
        )
      : 100;

  let matchedComponent = null;
  if (sessionRecord.assessmentTypeId) {
    matchedComponent = planComponents.find(
      (c) =>
        Number(c.examSetupTypeId) === Number(sessionRecord.assessmentTypeId),
    );
  }

  if (filters.assessmentPlanComponentId) {
    const compById = planComponents.find(
      (c) =>
        Number(c.assessmentPlanComponentId) ===
        Number(filters.assessmentPlanComponentId),
    );
    if (compById) {
      matchedComponent = compById;
    }
  }

  if (matchedComponent) {
    assessmentPlanComponentId = Number(
      matchedComponent.assessmentPlanComponentId,
    );
  } else if (!assessmentPlanComponentId && planComponents.length > 0) {
    matchedComponent = planComponents[0];
    assessmentPlanComponentId = Number(
      matchedComponent.assessmentPlanComponentId,
    );
  } else if (!assessmentPlanComponentId) {
    if (sessionRecord.assessmentTypeId) {
      const apc = await scoped(model.assessmentPlanComponentModel).findOne({
        where: { examSetupTypeId: Number(sessionRecord.assessmentTypeId) },
        attributes: [
          "assessmentPlanComponentId",
          "weightagePercentage",
          "assessmentType",
        ],
        raw: true,
        transaction: options.transaction,
      });
      if (apc) {
        assessmentPlanComponentId = Number(apc.assessmentPlanComponentId);
        matchedComponent = apc;
      }
    }
    if (!assessmentPlanComponentId) {
      const fallbackComp = await scoped(
        model.assessmentPlanComponentModel,
      ).findOne({
        attributes: [
          "assessmentPlanComponentId",
          "weightagePercentage",
          "assessmentType",
        ],
        raw: true,
        transaction: options.transaction,
      });
      if (fallbackComp) {
        assessmentPlanComponentId = Number(
          fallbackComp.assessmentPlanComponentId,
        );
        matchedComponent = fallbackComp;
      }
    }
  }

  const componentWeightage =
    matchedComponent?.weightagePercentage != null
      ? Number(matchedComponent.weightagePercentage)
      : 100;
  const componentAssessmentType = matchedComponent?.assessmentType || null;

  // Narrow to explicitly mapped students when `examination_session_student_subject` exists
  if (
    typeof examinationSessionStudentSubjectRepository.findMappedSubjectStudentIds ===
    "function"
  ) {
    const mappedScope =
      await examinationSessionStudentSubjectRepository.findMappedSubjectStudentIds(
        examinationSessionId,
        subjectId,
        {
          batchId,
          term,
          curriculumSubjectTermMappingId,
          transaction: options.transaction,
        },
      );
    if (mappedScope?.hasSessionMappings) {
      delete studentWhere.studyBatchId;
      delete studentWhere.courseId;
      delete studentWhere[Op.or];
      delete studentWhere[Op.and];
      studentWhere.studentId = {
        [Op.in]: mappedScope.studentIds.length ? mappedScope.studentIds : [-1],
      };
      if (search) {
        const query = `%${search}%`;
        studentWhere[Op.and] = [
          {
            [Op.or]: [
              { scholarNumber: { [Op.like]: query } },
              { enrollNumber: { [Op.like]: query } },
              { admissionNumber: { [Op.like]: query } },
              { firstName: { [Op.like]: query } },
              { middleName: { [Op.like]: query } },
              { lastName: { [Op.like]: query } },
              { fatherName: { [Op.like]: query } },
            ],
          },
        ];
      }
    }
  }

  // Calculate total students in cohort (matching studentWhere before marksStatus filter)
  const totalCohortCount = await scoped(model.studentModel).count({
    where: studentWhere,
    transaction: options.transaction,
  });

  let enteredCount = 0;
  let draftCount = 0;
  let submittedCount = 0;

  if (curriculumSubjectTermMappingId) {
    try {
      const allCohortItemRecords = await scoped(
        model.studentResultItemModel,
      ).findAll({
        attributes: ["studentId", "status"],
        where: {
          curriculumSubjectTermMappingId,
          examinationSessionId,
          ...(assessmentPlanComponentId ? { assessmentPlanComponentId } : {}),
        },
        include: [
          {
            model: model.studentModel,
            as: "student",
            attributes: [],
            required: true,
            where: studentWhere,
          },
        ],
        raw: true,
        transaction: options.transaction,
      });

      const enteredStudentIds = [];
      const draftStudentIds = [];
      const submittedStudentIds = [];

      for (const row of allCohortItemRecords) {
        const sId = Number(row.studentId);
        enteredStudentIds.push(sId);
        const st = (row.status || "DRAFT").toUpperCase();
        if (st === "SUBMITTED") {
          submittedCount++;
          submittedStudentIds.push(sId);
        } else {
          draftCount++;
          draftStudentIds.push(sId);
        }
      }
      enteredCount = enteredStudentIds.length;

      // Filter by marksStatus if requested
      const filterMarksStatus = filters.marksStatus?.toUpperCase();
      if (filterMarksStatus && filterMarksStatus !== "ALL") {
        if (filterMarksStatus === "ENTERED") {
          studentWhere.studentId = {
            [Op.in]: enteredStudentIds.length ? enteredStudentIds : [-1],
          };
        } else if (filterMarksStatus === "DRAFT") {
          studentWhere.studentId = {
            [Op.in]: draftStudentIds.length ? draftStudentIds : [-1],
          };
        } else if (filterMarksStatus === "SUBMITTED") {
          studentWhere.studentId = {
            [Op.in]: submittedStudentIds.length ? submittedStudentIds : [-1],
          };
        } else if (filterMarksStatus === "PENDING") {
          if (enteredStudentIds.length > 0) {
            if (studentWhere.studentId?.[Op.in]) {
              const enteredSet = new Set(enteredStudentIds.map(Number));
              const remaining = studentWhere.studentId[Op.in].filter(
                (id) => !enteredSet.has(Number(id)),
              );
              studentWhere.studentId = {
                [Op.in]: remaining.length ? remaining : [-1],
              };
            } else {
              studentWhere.studentId = { [Op.notIn]: enteredStudentIds };
            }
          }
        }
      }
    } catch (e) {
      console.error("Error computing cohort status breakdown:", e);
    }
  }

  const pendingCount = Math.max(0, totalCohortCount - enteredCount);

  let subjectMarksStatus = "PENDING";
  if (enteredCount === 0) {
    subjectMarksStatus = "PENDING";
  } else if (draftCount > 0) {
    subjectMarksStatus = "DRAFT";
  } else if (submittedCount > 0 && pendingCount === 0) {
    subjectMarksStatus = "SUBMITTED";
  } else if (submittedCount > 0 && pendingCount > 0) {
    subjectMarksStatus = "PARTIALLY_SUBMITTED";
  }

  const isSubjectLocked =
    submittedCount > 0 && draftCount === 0 && pendingCount === 0;

  const isAll = limit === "all";
  const limitNum = isAll ? undefined : Number(limit);
  const offsetNum = isAll ? undefined : (page - 1) * limitNum;

  const { count, rows: studentRows } = await scoped(
    model.studentModel,
  ).findAndCountAll({
    where: studentWhere,
    attributes: [
      "studentId",
      "scholarNumber",
      "enrollNumber",
      "admissionNumber",
      "firstName",
      "middleName",
      "lastName",
      "fatherName",
      "email",
      "batchId",
      "studyBatchId",
      "courseId",
      "classSectionTermId",
    ],
    order: [
      ["scholarNumber", "ASC"],
      ["firstName", "ASC"],
      ["lastName", "ASC"],
      ["studentId", "ASC"],
    ],
    limit: limitNum,
    offset: offsetNum,
    distinct: true,
    transaction: options.transaction,
  });

  // 7. Fetch Eligibility Statuses & Saved Marks
  const studentIds = studentRows.map((s) => Number(s.studentId));
  const eligibilityMap = new Map();
  const marksMap = new Map();

  if (studentIds.length > 0) {
    const [eligibilityRecords, marksRecords] = await Promise.all([
      scoped(model.examinationSessionStudentModel).findAll({
        where: {
          examinationSessionId,
          studentId: { [Op.in]: studentIds },
        },
        attributes: ["studentId", "status", "reviewReason"],
        raw: true,
        transaction: options.transaction,
      }),
      curriculumSubjectTermMappingId
        ? scoped(model.studentResultItemModel).findAll({
            where: {
              studentId: { [Op.in]: studentIds },
              curriculumSubjectTermMappingId,
              examinationSessionId,
              ...(assessmentPlanComponentId
                ? { assessmentPlanComponentId }
                : {}),
            },
            attributes: [
              "studentResultItemId",
              "studentId",
              "maximumMarks",
              "obtainedMarks",
              "status",
            ],
            raw: true,
            transaction: options.transaction,
          })
        : Promise.resolve([]),
    ]);

    for (const rec of eligibilityRecords) {
      eligibilityMap.set(Number(rec.studentId), rec);
    }
    for (const m of marksRecords) {
      marksMap.set(Number(m.studentId), m);
    }
  }

  // 8. Build student response
  const students = studentRows.map((s) => {
    const elig = eligibilityMap.get(Number(s.studentId));
    const status = elig ? elig.status : "REVIEW";
    const isEligible = status === "READY" || status === "APPROVED";
    const fullName = [s.firstName, s.middleName, s.lastName]
      .filter(Boolean)
      .join(" ");

    const mItem = marksMap.get(Number(s.studentId));
    const isMarksEntered = Boolean(mItem && mItem.obtainedMarks != null);
    const mStatus = isMarksEntered
      ? (mItem.status || "DRAFT").toUpperCase()
      : null;
    const studentMarksStatus = isMarksEntered ? mStatus : "PENDING";
    const isLocked = isMarksEntered && mStatus === "SUBMITTED";

    return {
      studentId: Number(s.studentId),
      firstName: s.firstName || null,
      middleName: s.middleName || null,
      lastName: s.lastName || null,
      fullName: fullName || null,
      scholarNumber: s.scholarNumber || null,
      enrollNumber: s.enrollNumber || null,
      admissionNumber: s.admissionNumber || null,
      fatherName: s.fatherName || null,
      email: s.email || null,
      batchId: s.studyBatchId ? Number(s.studyBatchId) : (s.batchId ? Number(s.batchId) : null),
      admissionBatchId: s.batchId ? Number(s.batchId) : null,
      studyBatchId: s.studyBatchId ? Number(s.studyBatchId) : (s.batchId ? Number(s.batchId) : null),
      courseId: s.courseId ? Number(s.courseId) : null,
      classSectionTermId: s.classSectionTermId
        ? Number(s.classSectionTermId)
        : null,
      eligibilityStatus: status,
      reviewReason: elig?.reviewReason || null,
      isEligible,
      studentResultItemId: mItem ? Number(mItem.studentResultItemId) : null,
      maximumMarks:
        mItem && mItem.maximumMarks != null
          ? Number(mItem.maximumMarks)
          : componentWeightage,
      obtainedMarks: mItem ? Number(mItem.obtainedMarks) : null,
      status: mStatus,
      marksStatus: studentMarksStatus,
      isLocked,
    };
  });

  const termType = subjectRecord.course?.termType || "Semester";
  const termTitle = term
    ? `${termType === "Year" ? "Year" : "Semester"} ${term}`
    : null;

  return {
    examinationSession: {
      examinationSessionId: Number(sessionRecord.examinationSessionId),
      sessionName: sessionRecord.sessionName,
      executionType: sessionRecord.executionType || null,
      executionProfile: sessionRecord.executionProfile || null,
      status: sessionRecord.status,
      assessmentTypeId: Number(sessionRecord.assessmentTypeId),
      assessmentType: sessionRecord.assessmentType
        ? {
            examSetupTypeId: Number(
              sessionRecord.assessmentType.examSetupTypeId,
            ),
            examName: sessionRecord.assessmentType.examName,
            examCode: sessionRecord.assessmentType.examCode,
            examCategory: sessionRecord.assessmentType.examCategory,
            managedBy: sessionRecord.assessmentType.managedBy,
          }
        : null,
      examStartDate: sessionRecord.examStartDate || null,
      examEndDate: sessionRecord.examEndDate || null,
      resultPublicationDate: sessionRecord.resultPublicationDate || null,
    },
    subject: {
      subjectId: Number(subjectRecord.subjectId),
      curriculumSubjectTermMappingId,
      assessmentPlanId: assessmentPlan
        ? Number(assessmentPlan.assessmentPlanId)
        : null,
      assessmentPlanComponentId,
      weightagePercentage: componentWeightage,
      maximumMarks: componentWeightage,
      subjectTotalMarks,
      assessmentType: componentAssessmentType,
      subjectName: subjectRecord.subjectName,
      subjectCode: subjectRecord.subjectCode,
      subjectType: subjectRecord.subjectType,
      subjectCategory: subjectRecord.subjectCategory,
      term: term ? Number(term) : null,
      termTitle,
      courseId: courseId ? Number(courseId) : Number(subjectRecord.courseId),
      courseName: subjectRecord.course?.courseName || null,
      courseCode: subjectRecord.course?.courseCode || null,
      sessionId: sessionId ? Number(sessionId) : null,
      sessionName: sessionData?.sessionName || null,
      batchId: batchId ? Number(batchId) : null,
      batch: batchRecord?.batch || null,
      marksStatus: subjectMarksStatus,
      isLocked: isSubjectLocked,
    },
    summary: {
      totalStudents: totalCohortCount,
      enteredCount,
      draftCount,
      submittedCount,
      pendingCount,
    },
    pagination: {
      totalRecords: count,
      totalPages: isAll ? 1 : Math.ceil(count / (limitNum || 10)),
      currentPage: isAll ? 1 : Number(page),
      pageSize: isAll ? count : Number(limitNum),
    },
    students,
  };
}

export async function saveExaminationSessionSubjectMarks(
  payload = {},
  options = {},
) {
  const {
    examinationSessionId: rawSessionId,
    subjectId: rawSubjectId,
    batchId: rawBatchId,
    curriculumSubjectTermMappingId: rawCstmId,
    assessmentPlanComponentId: rawApComponentId,
    maximumMarks: rawMaxMarks,
    term: rawTerm,
    status: rawStatus = "DRAFT",
    marks = [],
  } = payload;

  const examinationSessionId = Number(rawSessionId);
  const subjectId = Number(rawSubjectId);
  const batchId = rawBatchId ? Number(rawBatchId) : null;
  let term = rawTerm ? Number(rawTerm) : null;
  let curriculumSubjectTermMappingId = rawCstmId ? Number(rawCstmId) : null;
  let assessmentPlanComponentId = rawApComponentId
    ? Number(rawApComponentId)
    : null;
  const payloadStatus = String(rawStatus || "DRAFT").toUpperCase();

  if (payloadStatus !== "DRAFT" && payloadStatus !== "SUBMITTED") {
    const error = new Error("status must be either 'DRAFT' or 'SUBMITTED'");
    error.statusCode = 400;
    throw error;
  }

  if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
    const error = new Error("Valid examinationSessionId is required");
    error.statusCode = 400;
    throw error;
  }

  if (!subjectId || Number.isNaN(subjectId)) {
    const error = new Error("Valid subjectId is required");
    error.statusCode = 400;
    throw error;
  }

  if (!Array.isArray(marks) || marks.length === 0) {
    const error = new Error("marks array must contain at least one student");
    error.statusCode = 400;
    throw error;
  }

  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_MARKS_SAVE, async ({ transaction }) => {
    // 1. Validate Examination Session
    const sessionRecord = await scoped(model.examinationSessionModel).findByPk(
      examinationSessionId,
      { transaction },
    );
    if (!sessionRecord) {
      const error = new Error(
        `Examination session with ID ${examinationSessionId} not found`,
      );
      error.statusCode = 404;
      throw error;
    }

    // 2. Validate Subject
    const subjectRecord = await scoped(model.subjectModel).findByPk(subjectId, {
      transaction,
    });
    if (!subjectRecord) {
      const error = new Error(`Subject with ID ${subjectId} not found`);
      error.statusCode = 404;
      throw error;
    }
    if (!term && subjectRecord.term) {
      term = Number(subjectRecord.term);
    }

    // 3. Resolve curriculumSubjectTermMappingId
    if (!curriculumSubjectTermMappingId) {
      const cstmWhere = { subjectId: Number(subjectId) };
      if (term) cstmWhere.term = Number(term);
      const cstm = await scoped(
        model.curriculumSubjectTermMappingModel,
      ).findOne({
        where: cstmWhere,
        attributes: ["curriculumSubjectTermMappingId", "term"],
        raw: true,
        transaction,
      });
      if (cstm) {
        curriculumSubjectTermMappingId = Number(
          cstm.curriculumSubjectTermMappingId,
        );
      }
    }

    if (!curriculumSubjectTermMappingId) {
      const error = new Error(
        `Curriculum mapping not found for subject ID ${subjectId}. Please provide curriculumSubjectTermMappingId.`,
      );
      error.statusCode = 400;
      throw error;
    }

    // 4. Resolve assessmentPlanComponentId & matchedComponent
    let matchedComponent = null;

    if (assessmentPlanComponentId) {
      matchedComponent = await scoped(
        model.assessmentPlanComponentModel,
      ).findByPk(assessmentPlanComponentId, {
        attributes: [
          "assessmentPlanComponentId",
          "weightagePercentage",
          "assessmentType",
        ],
        raw: true,
        transaction,
      });
    }

    if (!matchedComponent) {
      const apsmWhere = { subjectId: Number(subjectId) };
      if (batchId) {
        apsmWhere.batchId = Number(batchId);
      }
      if (curriculumSubjectTermMappingId) {
        apsmWhere.curriculumSubjectTermMappingId = Number(
          curriculumSubjectTermMappingId,
        );
      }

      const apsmInclude = [
        {
          model: model.assessmentPlanModel,
          as: "assessmentPlan",
          where: { isActive: true },
          required: true,
          include: [
            {
              model: model.assessmentPlanComponentModel,
              as: "components",
              required: false,
            },
          ],
        },
      ];

      let mappedPlanRecord = await scoped(
        model.assessmentPlanSubjectMappingModel,
      ).findOne({
        where: apsmWhere,
        include: apsmInclude,
        transaction,
      });

      if (!mappedPlanRecord && batchId && apsmWhere.curriculumSubjectTermMappingId) {
        delete apsmWhere.curriculumSubjectTermMappingId;
        mappedPlanRecord = await scoped(
          model.assessmentPlanSubjectMappingModel,
        ).findOne({
          where: apsmWhere,
          include: apsmInclude,
          transaction,
        });
      }

      if (!mappedPlanRecord) {
        mappedPlanRecord = await scoped(
          model.assessmentPlanSubjectMappingModel,
        ).findOne({
          where: { subjectId: Number(subjectId) },
          include: apsmInclude,
          transaction,
        });
      }

      const planComponents = mappedPlanRecord?.assessmentPlan?.components || [];

      if (sessionRecord.assessmentTypeId) {
        matchedComponent = planComponents.find(
          (c) =>
            Number(c.examSetupTypeId) === Number(sessionRecord.assessmentTypeId),
        );
      }

      if (assessmentPlanComponentId) {
        const compById = planComponents.find(
          (c) =>
            Number(c.assessmentPlanComponentId) ===
            Number(assessmentPlanComponentId),
        );
        if (compById) matchedComponent = compById;
      }

      if (!matchedComponent && planComponents.length > 0) {
        matchedComponent = planComponents[0];
      }

      if (matchedComponent) {
        assessmentPlanComponentId = Number(
          matchedComponent.assessmentPlanComponentId,
        );
      }
    }

    if (!assessmentPlanComponentId) {
      if (sessionRecord.assessmentTypeId) {
        const apc = await scoped(model.assessmentPlanComponentModel).findOne({
          where: { examSetupTypeId: Number(sessionRecord.assessmentTypeId) },
          attributes: [
            "assessmentPlanComponentId",
            "weightagePercentage",
            "assessmentType",
          ],
          raw: true,
          transaction,
        });
        if (apc) {
          assessmentPlanComponentId = Number(apc.assessmentPlanComponentId);
          matchedComponent = apc;
        }
      }
      if (!assessmentPlanComponentId) {
        const fallbackComp = await scoped(
          model.assessmentPlanComponentModel,
        ).findOne({
          attributes: [
            "assessmentPlanComponentId",
            "weightagePercentage",
            "assessmentType",
          ],
          raw: true,
          transaction,
        });
        if (fallbackComp) {
          assessmentPlanComponentId = Number(
            fallbackComp.assessmentPlanComponentId,
          );
          matchedComponent = fallbackComp;
        }
      }
    }

    if (!assessmentPlanComponentId) {
      const error = new Error(
        "Assessment plan component could not be determined for this examination session.",
      );
      error.statusCode = 400;
      throw error;
    }

    const maxMarks =
      rawMaxMarks != null
        ? Number(rawMaxMarks)
        : matchedComponent?.weightagePercentage != null
          ? Number(matchedComponent.weightagePercentage)
          : 100;

    if (
      typeof examinationSessionStudentSubjectRepository.findMappedSubjectStudentIds ===
      "function"
    ) {
      const mappedScope =
        await examinationSessionStudentSubjectRepository.findMappedSubjectStudentIds(
          examinationSessionId,
          subjectId,
          {
            batchId,
            term,
            curriculumSubjectTermMappingId,
            transaction,
          },
        );
      if (mappedScope?.hasSessionMappings) {
        const allowedStudentSet = new Set(mappedScope.studentIds);
        const unmappedIds = [];
        for (const item of marks) {
          const sid = Number(item.studentId);
          if (!allowedStudentSet.has(sid)) {
            unmappedIds.push(sid);
          }
        }
        if (unmappedIds.length > 0) {
          const error = new Error(
            `Student ID(s) [${[...new Set(unmappedIds)].join(", ")}] are not mapped to subject ID ${subjectId} in this examination session.`,
          );
          error.statusCode = 400;
          throw error;
        }
      }
    }

    // 5. Upsert Marks for each student
    const savedResults = [];
    for (const item of marks) {
      const sId = Number(item.studentId);
      const isAbsent = Boolean(item.isAbsent);
      const obtMarks = isAbsent ? 0 : Number(item.obtainedMarks);
      const itemStatus = String(item.status || payloadStatus).toUpperCase();

      if (itemStatus !== "DRAFT" && itemStatus !== "SUBMITTED") {
        const error = new Error(
          `Invalid status '${itemStatus}' for student ID ${sId}. Must be 'DRAFT' or 'SUBMITTED'`,
        );
        error.statusCode = 400;
        throw error;
      }

      if (!isAbsent && (obtMarks < 0 || Number.isNaN(obtMarks))) {
        const error = new Error(`Invalid obtained marks for student ID ${sId}`);
        error.statusCode = 400;
        throw error;
      }

      if (!isAbsent && obtMarks > maxMarks) {
        const error = new Error(
          `Obtained marks (${obtMarks}) cannot exceed maximum marks (${maxMarks}) for student ID ${sId}`,
        );
        error.statusCode = 400;
        throw error;
      }

      const existing = await scoped(model.studentResultItemModel).findOne({
        where: {
          studentId: sId,
          curriculumSubjectTermMappingId: Number(
            curriculumSubjectTermMappingId,
          ),
          assessmentPlanComponentId: Number(assessmentPlanComponentId),
          examinationSessionId,
        },
        raw: true,
        transaction,
      });

      if (existing) {
        const existingStatus = (existing.status || "DRAFT").toUpperCase();
        if (existingStatus === "SUBMITTED") {
          const isMarksChanged =
            Number(existing.obtainedMarks) !== Number(obtMarks);
          const isStatusChangeAttempted = itemStatus !== "SUBMITTED";

          if (isMarksChanged || isStatusChangeAttempted) {
            const error = new Error(
              `Marks for student ID ${sId} are already SUBMITTED and locked. They cannot be modified.`,
            );
            error.statusCode = 400;
            throw error;
          }

          // Same marks & still SUBMITTED -> skip updating
          savedResults.push({
            studentResultItemId: Number(existing.studentResultItemId),
            studentId: sId,
            maximumMarks: Number(existing.maximumMarks),
            obtainedMarks: Number(existing.obtainedMarks),
            isAbsent: Number(existing.obtainedMarks) === 0,
            status: "SUBMITTED",
            action: "LOCKED_SKIPPED",
            marksStatus: "SUBMITTED",
            isLocked: true,
          });
          continue;
        }

        // Existing status is DRAFT -> updating is allowed!
        await scoped(model.studentResultItemModel).update(
          {
            maximumMarks: maxMarks,
            obtainedMarks: obtMarks,
            status: itemStatus,
            updatedAt: new Date(),
          },
          {
            where: { studentResultItemId: existing.studentResultItemId },
            transaction,
            individualHooks: true,
          },
        );

        savedResults.push({
          studentResultItemId: Number(existing.studentResultItemId),
          studentId: sId,
          maximumMarks: maxMarks,
          obtainedMarks: obtMarks,
          isAbsent,
          status: itemStatus,
          action: "UPDATED",
          marksStatus: itemStatus,
          isLocked: itemStatus === "SUBMITTED",
        });
      } else {
        const [student, latestAttemptRow] = await Promise.all([
          scoped(model.studentModel).findByPk(sId, {
            attributes: ["studentId", "universityId", "instituteId"],
            raw: true,
            transaction,
          }),
          scoped(model.studentResultItemModel).findOne({
            where: {
              studentId: sId,
              curriculumSubjectTermMappingId: Number(
                curriculumSubjectTermMappingId,
              ),
              assessmentPlanComponentId: Number(assessmentPlanComponentId),
            },
            attributes: ["attempt"],
            order: [
              ["attempt", "DESC"],
              ["studentResultItemId", "DESC"],
            ],
            raw: true,
            transaction,
          }),
        ]);

        const nextAttempt = latestAttemptRow
          ? Number(latestAttemptRow.attempt || 1) + 1
          : 1;

        const created = await scoped(model.studentResultItemModel).create(
          {
            studentId: sId,
            curriculumSubjectTermMappingId: Number(
              curriculumSubjectTermMappingId,
            ),
            assessmentPlanComponentId: Number(assessmentPlanComponentId),
            examinationSessionId,
            maximumMarks: maxMarks,
            obtainedMarks: obtMarks,
            status: itemStatus,
            creditEarned: 0,
            attempt: nextAttempt,
            universityId: student?.universityId || sessionRecord.universityId,
            instituteId: student?.instituteId || sessionRecord.instituteId,
          },
          { transaction },
        );

        savedResults.push({
          studentResultItemId: Number(created.studentResultItemId),
          studentId: sId,
          maximumMarks: maxMarks,
          obtainedMarks: obtMarks,
          isAbsent,
          status: itemStatus,
          action: "CREATED",
          marksStatus: itemStatus,
          isLocked: itemStatus === "SUBMITTED",
        });
      }
    }

    const totalSaved = savedResults.filter(
      (r) => r.action !== "LOCKED_SKIPPED",
    ).length;
    const totalSkipped = savedResults.filter(
      (r) => r.action === "LOCKED_SKIPPED",
    ).length;

    return {
      examinationSessionId,
      subjectId,
      curriculumSubjectTermMappingId,
      assessmentPlanComponentId,
      status: payloadStatus,
      maximumMarks: maxMarks,
      totalProcessed: savedResults.length,
      totalSaved,
      totalSkipped,
      marks: savedResults,
    };
  });
}

export async function updateExaminationSessionSubjectMarksStatus(
  payload = {},
  options = {},
) {
  const {
    examinationSessionId: rawSessionId,
    subjectId: rawSubjectId,
    status: rawStatus,
    studentIds = null,
    studentResultItemIds = null,
    curriculumSubjectTermMappingId: rawCstmId,
    assessmentPlanComponentId: rawApComponentId,
    term: rawTerm,
    batchId: rawBatchId,
  } = payload;

  const targetStatus = String(rawStatus || "").toUpperCase();
  if (targetStatus !== "DRAFT" && targetStatus !== "SUBMITTED") {
    const error = new Error("status must be either 'DRAFT' or 'SUBMITTED'");
    error.statusCode = 400;
    throw error;
  }

  const examinationSessionId = Number(rawSessionId);
  const subjectId = Number(rawSubjectId);
  let term = rawTerm ? Number(rawTerm) : null;
  let curriculumSubjectTermMappingId = rawCstmId ? Number(rawCstmId) : null;
  let assessmentPlanComponentId = rawApComponentId
    ? Number(rawApComponentId)
    : null;

  if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
    const error = new Error("Valid examinationSessionId is required");
    error.statusCode = 400;
    throw error;
  }

  if (!subjectId || Number.isNaN(subjectId)) {
    const error = new Error("Valid subjectId is required");
    error.statusCode = 400;
    throw error;
  }

  return withAuditEvent(AUDIT_EVENTS.EXAMINATION_SESSION_MARKS_STATUS_UPDATE, async ({ transaction }) => {
    // 1. Validate Examination Session
    const sessionRecord = await scoped(model.examinationSessionModel).findByPk(
      examinationSessionId,
      { transaction },
    );
    if (!sessionRecord) {
      const error = new Error(
        `Examination session with ID ${examinationSessionId} not found`,
      );
      error.statusCode = 404;
      throw error;
    }

    // 2. Validate Subject
    const subjectRecord = await scoped(model.subjectModel).findByPk(subjectId, {
      transaction,
    });
    if (!subjectRecord) {
      const error = new Error(`Subject with ID ${subjectId} not found`);
      error.statusCode = 404;
      throw error;
    }
    if (!term && subjectRecord.term) {
      term = Number(subjectRecord.term);
    }

    // 3. Resolve curriculumSubjectTermMappingId
    if (!curriculumSubjectTermMappingId) {
      const cstmWhere = { subjectId: Number(subjectId) };
      if (term) cstmWhere.term = Number(term);
      const cstm = await scoped(
        model.curriculumSubjectTermMappingModel,
      ).findOne({
        where: cstmWhere,
        attributes: ["curriculumSubjectTermMappingId", "term"],
        raw: true,
        transaction,
      });
      if (cstm) {
        curriculumSubjectTermMappingId = Number(
          cstm.curriculumSubjectTermMappingId,
        );
      }
    }

    if (!curriculumSubjectTermMappingId) {
      const error = new Error(
        `Curriculum mapping not found for subject ID ${subjectId}. Please provide curriculumSubjectTermMappingId.`,
      );
      error.statusCode = 400;
      throw error;
    }

    // 4. Resolve assessmentPlanComponentId
    if (!assessmentPlanComponentId) {
      if (sessionRecord.assessmentTypeId) {
        const apc = await scoped(model.assessmentPlanComponentModel).findOne({
          where: { examSetupTypeId: Number(sessionRecord.assessmentTypeId) },
          attributes: ["assessmentPlanComponentId"],
          raw: true,
          transaction,
        });
        if (apc) {
          assessmentPlanComponentId = Number(apc.assessmentPlanComponentId);
        }
      }
      if (!assessmentPlanComponentId) {
        const fallbackComp = await scoped(
          model.assessmentPlanComponentModel,
        ).findOne({
          attributes: ["assessmentPlanComponentId"],
          raw: true,
          transaction,
        });
        if (fallbackComp) {
          assessmentPlanComponentId = Number(
            fallbackComp.assessmentPlanComponentId,
          );
        }
      }
    }

    // 5. Build Where Clause
    const itemWhere = {
      curriculumSubjectTermMappingId: Number(curriculumSubjectTermMappingId),
      examinationSessionId,
    };
    if (assessmentPlanComponentId) {
      itemWhere.assessmentPlanComponentId = Number(assessmentPlanComponentId);
    }

    if (
      Array.isArray(studentResultItemIds) &&
      studentResultItemIds.length > 0
    ) {
      itemWhere.studentResultItemId = {
        [Op.in]: studentResultItemIds.map(Number),
      };
    } else if (Array.isArray(studentIds) && studentIds.length > 0) {
      itemWhere.studentId = {
        [Op.in]: studentIds.map(Number),
      };
    } else if (rawBatchId) {
      const batchStudents = await scoped(model.studentModel).findAll({
        where: {
          studyBatchId: Number(rawBatchId),
          ...buildScope(model.studentModel),
        },
        attributes: ["studentId"],
        raw: true,
        transaction,
      });
      const bStudentIds = batchStudents.map((s) => Number(s.studentId));
      itemWhere.studentId = {
        [Op.in]: bStudentIds.length ? bStudentIds : [-1],
      };
    }

    // 6. Fetch Existing Items
    const existingItems = await scoped(model.studentResultItemModel).findAll({
      where: itemWhere,
      attributes: [
        "studentResultItemId",
        "studentId",
        "status",
        "obtainedMarks",
        "maximumMarks",
      ],
      raw: true,
      transaction,
    });

    if (Array.isArray(studentIds) && studentIds.length > 0) {
      const foundStudentIds = new Set(
        existingItems.map((it) => Number(it.studentId)),
      );
      const missingStudentIds = studentIds
        .map(Number)
        .filter((sId) => !foundStudentIds.has(sId));
      if (missingStudentIds.length > 0 && targetStatus === "SUBMITTED") {
        const error = new Error(
          `Cannot submit marks: Student ID(s) [${missingStudentIds.join(", ")}] do not have marks entered yet. Please enter marks before submitting.`,
        );
        error.statusCode = 400;
        throw error;
      }
    }

    if (existingItems.length === 0) {
      const error = new Error(
        "No entered marks found to update status for the given criteria.",
      );
      error.statusCode = 404;
      throw error;
    }

    // 7. Update status
    const toUpdateIds = [];
    const records = [];
    let updatedCount = 0;
    let alreadyInStatusCount = 0;

    for (const item of existingItems) {
      const prevStatus = (item.status || "DRAFT").toUpperCase();
      const sId = Number(item.studentId);
      const rId = Number(item.studentResultItemId);

      if (prevStatus !== targetStatus) {
        toUpdateIds.push(rId);
        updatedCount++;
        records.push({
          studentResultItemId: rId,
          studentId: sId,
          previousStatus: prevStatus,
          currentStatus: targetStatus,
          isLocked: targetStatus === "SUBMITTED",
        });
      } else {
        alreadyInStatusCount++;
        records.push({
          studentResultItemId: rId,
          studentId: sId,
          previousStatus: prevStatus,
          currentStatus: targetStatus,
          isLocked: targetStatus === "SUBMITTED",
        });
      }
    }

    if (toUpdateIds.length > 0) {
      await scoped(model.studentResultItemModel).update(
        {
          status: targetStatus,
          updatedAt: new Date(),
        },
        {
          where: {
            studentResultItemId: { [Op.in]: toUpdateIds },
          },
          transaction,
          individualHooks: true,
        },
      );
    }

    return {
      examinationSessionId,
      subjectId,
      curriculumSubjectTermMappingId,
      assessmentPlanComponentId,
      status: targetStatus,
      isLocked: targetStatus === "SUBMITTED",
      totalRecords: existingItems.length,
      updatedCount,
      alreadyInStatusCount,
      records,
    };
  });
}

function collectUniquePositiveIds(rawList, fieldName) {
  const list = [];
  const seen = new Set();
  for (const rawId of rawList || []) {
    const numericId = Number(rawId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw createBadRequestError(
        `${fieldName} must contain positive integers.`,
      );
    }
    if (!seen.has(numericId)) {
      seen.add(numericId);
      list.push(numericId);
    }
  }
  return list;
}

async function resolveOrCreateSessionStudentForMapping({
  examinationSessionId,
  studentId,
  isAddedAdditionally = false,
  examinationSessionTermId = null,
  academicYearId = null,
  validSchedules = [],
  actorUserId = null,
  tx = {},
}) {
  const existingInstances =
    await examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
      examinationSessionId,
      [studentId],
      tx,
    );
  const existingEss = existingInstances?.[0] || null;
  if (existingEss) {
    if (existingEss.isActive === false) {
      throw createBadRequestError(
        `Student ID ${studentId} is inactive in examination session ${examinationSessionId}. Activate the student first.`,
      );
    }
    return existingEss;
  }

  if (isAddedAdditionally !== true) {
    const error = new Error(
      `Student ID ${studentId} is not enrolled in examination session ${examinationSessionId}. Pass isAddedAdditionally: true to enroll an additional student.`,
    );
    error.statusCode = 404;
    throw error;
  }

  const session = await examinationSessionRepository.getExaminationSessionById(
    examinationSessionId,
    tx,
  );
  if (!session) {
    const error = new Error("Examination session not found.");
    error.statusCode = 404;
    throw error;
  }

  const student = await scoped(model.studentModel).findByPk(studentId, {
    attributes: [
      "studentId",
      "universityId",
      "instituteId",
      "courseId",
      "sessionId",
      "batchId",
      "studyBatchId",
      "classSectionTermId",
    ],
    transaction: tx.transaction,
  });
  if (!student) {
    const error = new Error(`Student ID ${studentId} not found.`);
    error.statusCode = 404;
    throw error;
  }

  const sessionTerms =
    await examinationSessionRepository.findExaminationSessionTerms(
      examinationSessionId,
      tx,
    );

  let resolvedEstId =
    examinationSessionTermId != null ? Number(examinationSessionTermId) : null;
  if (resolvedEstId != null) {
    const matchedEst = (sessionTerms || []).find(
      (t) => Number(t.examinationSessionTermId) === resolvedEstId,
    );
    if (!matchedEst) {
      throw createBadRequestError(
        "examinationSessionTermId does not belong to this examination session.",
      );
    }
  } else if (validSchedules.length > 0 && sessionTerms?.length) {
    const firstSched = validSchedules[0];
    const matchedEst = sessionTerms.find(
      (t) =>
        (firstSched.batchId != null &&
          t.batchId != null &&
          Number(t.batchId) === Number(firstSched.batchId) &&
          Number(t.term) === Number(firstSched.term)) ||
        (firstSched.term != null && Number(t.term) === Number(firstSched.term)),
    );
    resolvedEstId = matchedEst ? Number(matchedEst.examinationSessionTermId) : null;
  }

  const resolvedAcademicYearId = await resolveSessionAcademicYearId(
    session,
    academicYearId ?? session.academicYearId,
    tx.transaction,
  );

  const record = {
    universityId: student.universityId || session.universityId,
    instituteId: student.instituteId || session.instituteId,
    academicYearId: resolvedAcademicYearId,
    studentId,
    examinationSessionId,
    classSectionTermId: student.classSectionTermId ?? null,
    examinationSessionTermId: resolvedEstId,
    status: ELIGIBILITY_STATUS.REVIEW,
    reviewReason: "Additional student added manually for subject mapping",
    isActive: true,
    isAddedAdditionally: true,
  };
  if (actorUserId != null) {
    record.createdBy = Number(actorUserId);
    record.updatedBy = Number(actorUserId);
  }

  await examinationSessionEligibilityRepo.bulkCreateRecords([record], tx);
  const createdInstances =
    await examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
      examinationSessionId,
      [studentId],
      tx,
    );
  const createdEss = createdInstances?.[0] || null;
  if (!createdEss) {
    throw new Error("Failed to create examination session student record.");
  }
  return createdEss;
}

/**
 * List mapped subjects from `examination_session_student_subject` for a student in an examination session.
 */
export async function getExaminationSessionStudentSubjects(
  filters = {},
  options = {},
) {
  const examinationSessionId = Number(filters.examinationSessionId);
  const studentId = Number(filters.studentId);
  if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
    throw createBadRequestError("Valid examinationSessionId is required.");
  }
  if (!studentId || Number.isNaN(studentId)) {
    throw createBadRequestError("Valid studentId is required.");
  }

  const details =
    await examinationSessionStudentSubjectRepository.findStudentSubjectMappingsWithDetails(
      examinationSessionId,
      studentId,
      options,
    );
  if (!details) {
    const error = new Error(
      `Student ID ${studentId} is not enrolled in examination session ${examinationSessionId}.`,
    );
    error.statusCode = 404;
    throw error;
  }

  const { sessionStudent, mappings } = details;
  const plainEss = toPlain(sessionStudent);

  const subjects = [];
  for (const m of mappings || []) {
    const plain = toPlain(m);
    const sched = plain.examSchedule || null;
    subjects.push({
      id: Number(plain.id),
      examinationSessionStudentId: Number(plain.examinationSessionStudentId),
      examScheduleId: Number(plain.examScheduleId),
      isActive: Boolean(plain.isActive),
      createdAt: plain.createdAt || null,
      updatedAt: plain.updatedAt || null,
      subjectId: sched?.subjectId ?? null,
      batchId: sched?.batchId ?? null,
      term: sched?.term ?? null,
      examDate: sched?.examDate ?? null,
      examTime: sched?.examTime ?? null,
      duration: sched?.duration ?? null,
      maximumMarks: sched?.maximumMarks ?? null,
      type: sched?.type ?? null,
      scheduledStatus: sched?.scheduledStatus ?? null,
      subject: sched?.subjectSchedule || null,
      batch: sched?.batch || null,
      examinationSessionSlot: sched?.examinationSessionSlot || null,
    });
  }

  return {
    examinationSessionId,
    studentId,
    examinationSessionStudentId: Number(plainEss.examinationSessionStudentId),
    examinationSessionTermId: plainEss.examinationSessionTermId ?? null,
    isActive: plainEss.isActive !== false,
    isAddedAdditionally: plainEss.isAddedAdditionally === true,
    status: plainEss.status || null,
    student: plainEss.student || null,
    subjects,
  };
}

/**
 * Map or reactivate one or more `examScheduleId`s for a student in an examination session
 * (supports enrolling an `isAddedAdditionally: true` student simultaneously).
 */
export async function assignExaminationSessionStudentSubjects(
  data = {},
  options = {},
) {
  return withAuditEvent(
    AUDIT_EVENTS.EXAMINATION_SESSION_STUDENT_SUBJECTS_UPDATE,
    async ({ transaction }) => {
      const examinationSessionId = Number(data.examinationSessionId);
      const studentId = Number(data.studentId);
      const actorUserId =
        options.userId ??
        options.user?.userId ??
        options.user?.id ??
        data.userId ??
        null;

      if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
        throw createBadRequestError("Valid examinationSessionId is required.");
      }
      if (!studentId || Number.isNaN(studentId)) {
        throw createBadRequestError("Valid studentId is required.");
      }

      const cleanScheduleIds = collectUniquePositiveIds(
        data.examScheduleIds,
        "examScheduleIds",
      );
      if (!cleanScheduleIds.length) {
        throw createBadRequestError(
          "examScheduleIds must contain at least one positive integer.",
        );
      }

      const tx = { ...options, transaction };
      const validSchedules =
        await examinationSessionStudentSubjectRepository.findValidExamSchedulesInSession(
          examinationSessionId,
          cleanScheduleIds,
          tx,
        );
      const validSet = new Set(validSchedules.map((s) => Number(s.examScheduleId)));
      const invalidIds = cleanScheduleIds.filter((id) => !validSet.has(id));
      if (invalidIds.length > 0) {
        throw createBadRequestError(
          `Exam schedule ID(s) [${invalidIds.join(", ")}] do not exist as active/unscheduled schedules in examination session ${examinationSessionId}.`,
        );
      }

      const sessionStudent = await resolveOrCreateSessionStudentForMapping({
        examinationSessionId,
        studentId,
        isAddedAdditionally: Boolean(data.isAddedAdditionally),
        examinationSessionTermId: data.examinationSessionTermId ?? null,
        academicYearId: data.academicYearId ?? null,
        validSchedules,
        actorUserId,
        tx,
      });

      const essId = Number(sessionStudent.examinationSessionStudentId);
      const existingRows =
        await examinationSessionStudentSubjectRepository.findExistingMappingsByStudentAndSchedules(
          essId,
          cleanScheduleIds,
          tx,
        );
      const existingBySchedId = new Map();
      for (const row of existingRows || []) {
        existingBySchedId.set(Number(row.examScheduleId), row);
      }

      const toReactivateIds = [];
      const toCreateRecords = [];
      let alreadyActiveCount = 0;

      for (const schedId of cleanScheduleIds) {
        const existing = existingBySchedId.get(schedId);
        if (existing) {
          if (existing.isActive === false) {
            toReactivateIds.push(Number(existing.id));
          } else {
            alreadyActiveCount += 1;
          }
          continue;
        }
        const rec = {
          examinationSessionStudentId: essId,
          examScheduleId: schedId,
          isActive: true,
          universityId: sessionStudent.universityId,
          instituteId: sessionStudent.instituteId,
        };
        if (actorUserId != null) {
          rec.createdBy = Number(actorUserId);
          rec.updatedBy = Number(actorUserId);
        }
        toCreateRecords.push(rec);
      }

      if (toReactivateIds.length > 0) {
        await examinationSessionStudentSubjectRepository.updateMappingsActiveByIds(
          toReactivateIds,
          true,
          actorUserId,
          tx,
        );
      }
      if (toCreateRecords.length > 0) {
        await examinationSessionStudentSubjectRepository.bulkCreateMappings(
          toCreateRecords,
          tx,
        );
      }

      return {
        examinationSessionId,
        studentId,
        examinationSessionStudentId: essId,
        isAddedAdditionally: sessionStudent.isAddedAdditionally === true,
        createdCount: toCreateRecords.length,
        reactivatedCount: toReactivateIds.length,
        alreadyActiveCount,
        examScheduleIds: cleanScheduleIds,
      };
    },
  );
}

/**
 * Activate or deactivate subject mappings for a student inside an examination session.
 * Guards against deactivating schedules that already have an exam seat, attendance, or answer sheet QR.
 */
export async function updateExaminationSessionStudentSubjectsStatus(
  data = {},
  options = {},
) {
  return withAuditEvent(
    AUDIT_EVENTS.EXAMINATION_SESSION_STUDENT_SUBJECTS_UPDATE,
    async ({ transaction }) => {
      const examinationSessionId = Number(data.examinationSessionId);
      const studentId = Number(data.studentId);
      const actorUserId =
        options.userId ??
        options.user?.userId ??
        options.user?.id ??
        data.userId ??
        null;

      if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
        throw createBadRequestError("Valid examinationSessionId is required.");
      }
      if (!studentId || Number.isNaN(studentId)) {
        throw createBadRequestError("Valid studentId is required.");
      }

      const hasSingleMode =
        data.examScheduleIds !== undefined || data.isActive !== undefined;
      const hasSplitMode =
        data.activeExamScheduleIds !== undefined ||
        data.inactiveExamScheduleIds !== undefined;

      if (hasSingleMode && hasSplitMode) {
        throw createBadRequestError(
          "Provide either (examScheduleIds with isActive) or activeExamScheduleIds/inactiveExamScheduleIds, not mixed.",
        );
      }

      const desiredStatusByScheduleId = new Map();
      const targetScheduleIds = [];
      const activeScheduleIds = [];
      const inactiveScheduleIds = [];

      if (hasSplitMode) {
        const activeList = collectUniquePositiveIds(
          data.activeExamScheduleIds,
          "activeExamScheduleIds",
        );
        const inactiveList = collectUniquePositiveIds(
          data.inactiveExamScheduleIds,
          "inactiveExamScheduleIds",
        );
        const activeSet = new Set(activeList);
        const overlap = inactiveList.filter((id) => activeSet.has(id));
        if (overlap.length > 0) {
          throw createBadRequestError(
            `Exam schedule ID(s) [${overlap.join(", ")}] cannot appear in both activeExamScheduleIds and inactiveExamScheduleIds.`,
          );
        }
        for (const id of activeList) {
          desiredStatusByScheduleId.set(id, true);
          targetScheduleIds.push(id);
          activeScheduleIds.push(id);
        }
        for (const id of inactiveList) {
          desiredStatusByScheduleId.set(id, false);
          targetScheduleIds.push(id);
          inactiveScheduleIds.push(id);
        }
        if (!targetScheduleIds.length) {
          throw createBadRequestError(
            "Provide at least one examScheduleId in activeExamScheduleIds or inactiveExamScheduleIds.",
          );
        }
      } else {
        if (typeof data.isActive !== "boolean") {
          throw createBadRequestError("isActive boolean is required.");
        }
        const list = collectUniquePositiveIds(
          data.examScheduleIds,
          "examScheduleIds",
        );
        if (!list.length) {
          throw createBadRequestError(
            "examScheduleIds must contain at least one positive integer.",
          );
        }
        for (const id of list) {
          desiredStatusByScheduleId.set(id, data.isActive);
          targetScheduleIds.push(id);
          if (data.isActive) activeScheduleIds.push(id);
          else inactiveScheduleIds.push(id);
        }
      }

      const tx = { ...options, transaction };
      const existingInstances =
        await examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
          examinationSessionId,
          [studentId],
          tx,
        );
      const sessionStudent = existingInstances?.[0] || null;
      if (!sessionStudent) {
        const error = new Error(
          `Student ID ${studentId} is not enrolled in examination session ${examinationSessionId}.`,
        );
        error.statusCode = 404;
        throw error;
      }

      const validSchedules =
        await examinationSessionStudentSubjectRepository.findValidExamSchedulesInSession(
          examinationSessionId,
          targetScheduleIds,
          tx,
        );
      const validSet = new Set(validSchedules.map((s) => Number(s.examScheduleId)));
      const invalidIds = targetScheduleIds.filter((id) => !validSet.has(id));
      if (invalidIds.length > 0) {
        throw createBadRequestError(
          `Exam schedule ID(s) [${invalidIds.join(", ")}] do not exist as active/unscheduled schedules in examination session ${examinationSessionId}.`,
        );
      }

      if (inactiveScheduleIds.length > 0) {
        const blockedIds =
          await examinationSessionStudentSubjectRepository.findProtectedStudentSchedulePairs(
            studentId,
            inactiveScheduleIds,
            tx,
          );
        if (blockedIds.size > 0) {
          throw createBadRequestError(
            `Cannot deactivate examScheduleId(s) [${[...blockedIds].join(", ")}] for student ${studentId} because an exam seat, attendance, or answer sheet QR already exists.`,
          );
        }
      }

      const essId = Number(sessionStudent.examinationSessionStudentId);
      const existingRows =
        await examinationSessionStudentSubjectRepository.findExistingMappingsByStudentAndSchedules(
          essId,
          targetScheduleIds,
          tx,
        );
      const existingBySchedId = new Map();
      for (const row of existingRows || []) {
        existingBySchedId.set(Number(row.examScheduleId), row);
      }

      const toActivateIds = [];
      const toDeactivateIds = [];
      const toCreateRecords = [];

      for (const schedId of targetScheduleIds) {
        const desiredActive = desiredStatusByScheduleId.get(schedId);
        const existing = existingBySchedId.get(schedId);

        if (existing) {
          const currentActive = Boolean(existing.isActive);
          if (currentActive !== desiredActive) {
            if (desiredActive) toActivateIds.push(Number(existing.id));
            else toDeactivateIds.push(Number(existing.id));
          }
          continue;
        }

        if (desiredActive) {
          const rec = {
            examinationSessionStudentId: essId,
            examScheduleId: schedId,
            isActive: true,
            universityId: sessionStudent.universityId,
            instituteId: sessionStudent.instituteId,
          };
          if (actorUserId != null) {
            rec.createdBy = Number(actorUserId);
            rec.updatedBy = Number(actorUserId);
          }
          toCreateRecords.push(rec);
        }
      }

      if (toActivateIds.length > 0) {
        await examinationSessionStudentSubjectRepository.updateMappingsActiveByIds(
          toActivateIds,
          true,
          actorUserId,
          tx,
        );
      }
      if (toDeactivateIds.length > 0) {
        await examinationSessionStudentSubjectRepository.updateMappingsActiveByIds(
          toDeactivateIds,
          false,
          actorUserId,
          tx,
        );
      }
      if (toCreateRecords.length > 0) {
        await examinationSessionStudentSubjectRepository.bulkCreateMappings(
          toCreateRecords,
          tx,
        );
      }

      const updatedCount = toActivateIds.length + toDeactivateIds.length;
      return {
        examinationSessionId,
        studentId,
        examinationSessionStudentId: essId,
        ...(hasSplitMode
          ? {
              activeExamScheduleIds: activeScheduleIds,
              inactiveExamScheduleIds: inactiveScheduleIds,
            }
          : { isActive: Boolean(data.isActive) }),
        updatedCount,
        createdCount: toCreateRecords.length,
        examScheduleIds: targetScheduleIds,
      };
    },
  );
}

/**
 * Remove student-subject mappings for a student when no exam seat, attendance,
 * or answer sheet QR exists for those schedules.
 */
export async function removeExaminationSessionStudentSubjects(
  data = {},
  options = {},
) {
  return withAuditEvent(
    AUDIT_EVENTS.EXAMINATION_SESSION_STUDENT_SUBJECTS_UPDATE,
    async ({ transaction }) => {
      const examinationSessionId = Number(data.examinationSessionId);
      const studentId = Number(data.studentId);
      if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
        throw createBadRequestError("Valid examinationSessionId is required.");
      }
      if (!studentId || Number.isNaN(studentId)) {
        throw createBadRequestError("Valid studentId is required.");
      }

      const cleanScheduleIds = collectUniquePositiveIds(
        data.examScheduleIds,
        "examScheduleIds",
      );
      if (!cleanScheduleIds.length) {
        throw createBadRequestError(
          "examScheduleIds must contain at least one positive integer.",
        );
      }

      const tx = { ...options, transaction };
      const existingInstances =
        await examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
          examinationSessionId,
          [studentId],
          tx,
        );
      const sessionStudent = existingInstances?.[0] || null;
      if (!sessionStudent) {
        const error = new Error(
          `Student ID ${studentId} is not enrolled in examination session ${examinationSessionId}.`,
        );
        error.statusCode = 404;
        throw error;
      }

      const blockedIds =
        await examinationSessionStudentSubjectRepository.findProtectedStudentSchedulePairs(
          studentId,
          cleanScheduleIds,
          tx,
        );
      if (blockedIds.size > 0) {
        throw createBadRequestError(
          `Cannot remove examScheduleId(s) [${[...blockedIds].join(", ")}] for student ${studentId} because an exam seat, attendance, or answer sheet QR already exists.`,
        );
      }

      const deletedCount =
        await examinationSessionStudentSubjectRepository.deleteMappingsBySessionStudentIdAndScheduleIds(
          sessionStudent.examinationSessionStudentId,
          cleanScheduleIds,
          tx,
        );

      return {
        examinationSessionId,
        studentId,
        examinationSessionStudentId: Number(
          sessionStudent.examinationSessionStudentId,
        ),
        deletedCount: Number(deletedCount) || 0,
        examScheduleIds: cleanScheduleIds,
      };
    },
  );
}

/**
 * List active institute students outside the current examination session whose curriculum
 * contains at least one subject scheduled in this session.
 */
export async function getExaminationSessionAdditionalCandidateStudents(
  filters = {},
  options = {},
) {
  const examinationSessionId = Number(filters.examinationSessionId);
  if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
    throw createBadRequestError("Valid examinationSessionId is required.");
  }

  const result =
    await examinationSessionStudentSubjectRepository.findAdditionalStudentCandidates(
      examinationSessionId,
      {
        search: filters.search,
        courseId: filters.courseId,
        page: filters.page,
        limit: filters.limit,
      },
      options,
    );

  return {
    examinationSessionId,
    students: result.rows || [],
    totalCount: result.totalCount || 0,
    page: result.page || 1,
    limit: result.limit || 15,
    totalPages: result.totalPages || 0,
  };
}

/**
 * List matching active exam schedules for a student's previous-term curriculum subjects
 * (`term < currentTerm`) inside the given examination session.
 */
export async function getExaminationSessionAdditionalStudentSubjects(
  filters = {},
  options = {},
) {
  const examinationSessionId = Number(filters.examinationSessionId);
  const studentId = Number(filters.studentId);
  if (!examinationSessionId || Number.isNaN(examinationSessionId)) {
    throw createBadRequestError("Valid examinationSessionId is required.");
  }
  if (!studentId || Number.isNaN(studentId)) {
    throw createBadRequestError("Valid studentId is required.");
  }

  const ctx =
    await examinationSessionStudentSubjectRepository.findStudentAdditionalSubjectContext(
      examinationSessionId,
      studentId,
      options,
    );

  if (!ctx || !ctx.student) {
    const error = new Error(`Student ID ${studentId} not found.`);
    error.statusCode = 404;
    throw error;
  }

  const cstmBySubjectId = new Map();
  for (const mapping of ctx.previousTermMappings || []) {
    const subjId = Number(mapping.subjectId);
    if (!subjId) continue;
    const list = cstmBySubjectId.get(subjId) || [];
    list.push(mapping);
    cstmBySubjectId.set(subjId, list);
  }

  const studentBatchId = Number(
    ctx.student.studyBatchId ?? ctx.student.batchId ?? 0,
  );
  const bestByOfferingKey = new Map();

  for (const sched of ctx.sessionSchedules || []) {
    const subjId = Number(sched.subjectId);
    const prevList = cstmBySubjectId.get(subjId) || [];
    if (prevList.length === 0) continue;

    const exactMapping =
      prevList.find(
        (m) =>
          sched.curriculumSubjectTermMappingId != null &&
          Number(m.curriculumSubjectTermMappingId) ===
            Number(sched.curriculumSubjectTermMappingId),
      ) ||
      prevList.find(
        (m) => sched.term != null && Number(m.term) === Number(sched.term),
      ) ||
      prevList[0];

    const score =
      (sched.curriculumSubjectTermMappingId != null &&
      Number(sched.curriculumSubjectTermMappingId) ===
        Number(exactMapping.curriculumSubjectTermMappingId)
        ? 4
        : 0) +
      (sched.term != null && Number(sched.term) === Number(exactMapping.term)
        ? 2
        : 0) +
      (studentBatchId && Number(sched.batchId) === studentBatchId ? 1 : 0);

    const offeringKey = `${subjId}::${sched.type || "Theory"}::${
      sched.subjectComponentMappingId || 0
    }`;

    const existing = bestByOfferingKey.get(offeringKey);
    if (!existing || score > existing.score) {
      bestByOfferingKey.set(offeringKey, {
        score,
        sched,
        mapping: exactMapping,
      });
    }
  }

  const subjects = Array.from(bestByOfferingKey.values())
    .sort((a, b) => {
      const termDiff =
        Number(a.mapping.term ?? 0) - Number(b.mapping.term ?? 0);
      if (termDiff !== 0) return termDiff;
      return String(a.sched.subjectSchedule?.subjectCode || "").localeCompare(
        String(b.sched.subjectSchedule?.subjectCode || ""),
      );
    })
    .map(({ sched, mapping }) => ({
      examScheduleId: Number(sched.examScheduleId),
      subjectId: Number(sched.subjectId),
      subjectCode: sched.subjectSchedule?.subjectCode || null,
      subjectName: sched.subjectSchedule?.subjectName || null,
      shortName: sched.subjectSchedule?.shortName || null,
      subjectType: sched.subjectSchedule?.subjectType || null,
      subjectCategory: sched.subjectSchedule?.subjectCategory || null,
      type: sched.type || "Theory",
      maximumMarks: sched.maximumMarks ?? null,
      duration: sched.duration || null,
      examDate: sched.examDate || null,
      examTime: sched.examTime || null,
      scheduledStatus: sched.scheduledStatus || null,
      batchId: sched.batchId ?? null,
      batch: sched.batch || null,
      term: mapping.term != null ? Number(mapping.term) : sched.term ?? null,
      scheduleTerm: sched.term != null ? Number(sched.term) : null,
      credit: mapping.credit ?? null,
      curriculumSubjectTermMappingId:
        mapping.curriculumSubjectTermMappingId ??
        sched.curriculumSubjectTermMappingId ??
        null,
      assessmentPlanSubjectMappingId:
        sched.assessmentPlanSubjectMappingId ?? null,
      assessmentPlan: sched.assessmentPlanSubjectMapping?.assessmentPlan || null,
      examinationSessionSlot: sched.examinationSessionSlot || null,
      isAlreadyAssigned: ctx.alreadyAssignedScheduleIds.has(
        Number(sched.examScheduleId),
      ),
    }));

  return {
    examinationSessionId,
    studentId,
    currentTerm: ctx.currentTerm,
    student: {
      studentId: Number(ctx.student.studentId),
      firstName: ctx.student.firstName || null,
      middleName: ctx.student.middleName || null,
      lastName: ctx.student.lastName || null,
      rollNumber: ctx.student.rollNumber || null,
      scholarNumber: ctx.student.scholarNumber || null,
      enrollNumber: ctx.student.enrollNumber || null,
      courseId: ctx.student.courseId != null ? Number(ctx.student.courseId) : null,
      course: ctx.student.course || null,
      batch: ctx.student.studyBatch || ctx.student.batch || null,
    },
    subjects,
  };
}

