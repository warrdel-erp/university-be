import { Op, UniqueConstraintError } from "sequelize";
import crypto from "crypto";
import { mean, standardDeviation, zScore } from "simple-statistics";
import sequelize from "../../../database/sequelizeConfig.js";
import * as examResultRepository from "../repository/examResultRepository.js";
import * as examinationSessionStudentSubjectRepository from "../repository/examinationSessionStudentSubjectRepository.js";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { EXAM_SCHEDULE_ACTIVE_STATUSES } from "../../../constant.js";
import {
  buildStudentGroupFromSchedule,
  lookupStudentCount,
} from "../../../utility/studentCount.js";
import { getStudentCountMapByGroups } from "../../../modules/student/services/studentCountServices.js";
import { resolveSelectionCombinations } from "../../../utility/examScheduleSelection.js";
import {
  decimalAdd,
  decimalDivide,
  decimalMax,
  decimalMultiply,
  decimalSubtract,
  toMoneyNumber,
  toIntegerNumber,
} from "../../../utility/decimalMoney.js";

/**
 * Shared readiness from applicable exam schedules + this student's answer sheets.
 * sheetByExamScheduleId: Map(examScheduleId -> answerSheet plain row | undefined)
 */
export function calculateResultReadiness(
  applicableSchedules,
  sheetByExamScheduleId,
) {
  const exams = [];
  let submittedExams = 0;

  for (const schedule of applicableSchedules) {
    const plain = schedule.get ? schedule.get({ plain: true }) : schedule;
    const subject = plain.subjectSchedule;
    const examScheduleId = Number(plain.examScheduleId);
    const sheet = sheetByExamScheduleId.get(examScheduleId) || null;
    const isSubmitted = Boolean(sheet && sheet.markingStatus === "submit");

    if (isSubmitted) submittedExams = decimalAdd(submittedExams, 1);

    exams.push({
      examScheduleId,
      subjectId: Number(plain.subjectId),
      subjectName: subject.subjectName,
      subjectCode: subject.subjectCode,
      examDate: plain.examDate,
      answerSheetQrId: sheet ? sheet.id : null,
      answerSheetStatus: sheet ? sheet.markingStatus : null,
      isSubmitted,
      obtainedMarks:
        sheet == null || sheet.obtainedMarks == null
          ? null
          : toMoneyNumber(sheet.obtainedMarks),
      evaluatedAt: sheet ? sheet.evaluatedAt : null,
    });
  }

  const totalExams = exams.length;
  const pendingExams = decimalSubtract(totalExams, submittedExams);

  return {
    readiness: {
      status:
        totalExams > 0 && submittedExams === totalExams ? "READY" : "NOT_READY",
      totalExams,
      submittedExams,
      pendingExams,
    },
    exams,
  };
}

function schedulesForStudent(schedules, courseId, sessionId, term) {
  const applicable = [];
  for (const schedule of schedules) {
    const plain = schedule.get ? schedule.get({ plain: true }) : schedule;
    const rawCourseId = plain.subjectSchedule?.courseId || plain.courseId;
    const rawSessionId = plain.batch?.sessionId || plain.sessionId;
    if (rawCourseId != null && Number(rawCourseId) !== Number(courseId)) continue;
    if (rawSessionId != null && Number(rawSessionId) !== Number(sessionId)) continue;
    if (plain.term != null && Number(plain.term) !== Number(term)) continue;
    applicable.push(plain);
  }
  return applicable;
}

/**
 * Resolve per-student applicable schedules from `examination_session_student_subject`
 * when mappings exist for the session, falling back to `schedulesForStudent` otherwise.
 */
async function buildApplicableSchedulesMapForStudents(
  examinationSessionId,
  studentEntries = [],
  cohortSchedules = [],
  transaction = null,
) {
  const resultMap = new Map();
  const cleanIds = [];
  const seen = new Set();
  for (const entry of studentEntries || []) {
    const sid = Number(entry?.studentId);
    if (sid && !seen.has(sid)) {
      seen.add(sid);
      cleanIds.push(sid);
    }
  }
  if (!cleanIds.length) return resultMap;

  const canUseMappings =
    typeof examinationSessionStudentSubjectRepository.findActiveMappedExamScheduleIdsForStudents ===
      "function" &&
    typeof examinationSessionStudentSubjectRepository.findSchedulesByIdsWithSubjects ===
      "function";

  const mappedRes = canUseMappings
    ? await examinationSessionStudentSubjectRepository.findActiveMappedExamScheduleIdsForStudents(
        examinationSessionId,
        cleanIds,
        { transaction },
      )
    : { hasSessionMappings: false, scheduleIdsByStudentId: new Map() };

  if (!mappedRes?.hasSessionMappings) {
    for (const entry of studentEntries || []) {
      const sid = Number(entry?.studentId);
      if (!sid || resultMap.has(sid)) continue;
      resultMap.set(
        sid,
        schedulesForStudent(
          cohortSchedules,
          entry.courseId,
          entry.sessionId,
          entry.term,
        ),
      );
    }
    return resultMap;
  }

  const scheduleById = new Map();
  for (const sched of cohortSchedules || []) {
    const plain = sched.get ? sched.get({ plain: true }) : sched;
    if (plain?.examScheduleId != null) {
      scheduleById.set(Number(plain.examScheduleId), plain);
    }
  }

  const missingIds = [];
  for (const sid of cleanIds) {
    const schedSet = mappedRes.scheduleIdsByStudentId.get(sid);
    if (!schedSet) continue;
    for (const schedId of schedSet) {
      if (!scheduleById.has(schedId)) {
        missingIds.push(schedId);
      }
    }
  }

  if (missingIds.length > 0) {
    const extraRows =
      await examinationSessionStudentSubjectRepository.findSchedulesByIdsWithSubjects(
        missingIds,
        {
          examinationSessionId,
          requireExamDate: false,
          transaction,
        },
      );
    for (const row of extraRows || []) {
      const plain = row.get ? row.get({ plain: true }) : row;
      if (plain?.examScheduleId != null) {
        scheduleById.set(Number(plain.examScheduleId), plain);
      }
    }
  }

  for (const sid of cleanIds) {
    const schedSet = mappedRes.scheduleIdsByStudentId.get(sid);
    const list = [];
    if (schedSet) {
      for (const schedId of schedSet) {
        const sched = scheduleById.get(schedId);
        if (sched) list.push(sched);
      }
      list.sort((a, b) => {
        const da = a.examDate || "";
        const db = b.examDate || "";
        if (da !== db) return String(da).localeCompare(String(db));
        return Number(a.examScheduleId) - Number(b.examScheduleId);
      });
    }
    resultMap.set(sid, list);
  }
  return resultMap;
}

function sheetMapForStudent(sheets, studentId) {
  const map = new Map();
  for (const sheet of sheets) {
    if (Number(sheet.studentId) !== Number(studentId)) continue;
    map.set(Number(sheet.examScheduleId), sheet);
  }
  return map;
}

function toStudentSummary(row) {
  const plain = row.get({ plain: true });
  const rawBatchId =
    plain.studyBatchId != null
      ? plain.studyBatchId
      : plain.batchId != null
        ? plain.batchId
        : plain.studentClassSectionTerm?.classSection?.batchId != null
          ? plain.studentClassSectionTerm.classSection.batchId
          : null;
  return {
    studentId: plain.studentId,
    batchId: rawBatchId != null ? Number(rawBatchId) : null,
    admissionBatchId: plain.batchId != null ? Number(plain.batchId) : null,
    studyBatchId: rawBatchId != null ? Number(rawBatchId) : null,
    studentName: plain.studentName || null,
    scholarNo: plain.scholarNumber,
    enrollNumber: plain.enrollNumber,
    admissionDate: plain.admisssionDate || null,
    courseId: plain.course?.courseId,
    sessionId: plain.studentSession?.sessionId,
    term: Number(plain.studentClassSectionTerm?.term),
    course: plain.course,
    session: plain.studentSession,
  };
}

async function resolveGradingScheme({
  gradingId,
  batchId,
  student,
  transaction,
}) {
  // 1. If explicit gradingId passed
  if (gradingId) {
    const scheme = await scoped(model.gradingModel).findOne({
      where: { gradingId: Number(gradingId) },
      include: [
        {
          model: model.gradingGradeModel,
          as: "grades",
          required: false,
        },
      ],
      order: [[{ model: model.gradingGradeModel, as: "grades" }, "sortOrder", "ASC"]],
      transaction,
    });
    if (scheme) return scheme;
  }

  // 2. Tareeqa 1: Resolve via Academic Regulation mapped to Batch
  let targetBatchId = batchId || student?.studyBatchId || student?.batchId;
  if (!targetBatchId && student?.sessionId) {
    const batch = await scoped(model.batchModel).findOne({
      where: { sessionId: Number(student.sessionId) },
      order: [["batchId", "DESC"]],
      transaction,
    });
    if (batch?.batchId) {
      targetBatchId = batch.batchId;
    }
  }

  if (targetBatchId) {
    const regMapping = await scoped(
      model.academicRegulationCourseMappingModel,
    ).findOne({
      where: { batchId: Number(targetBatchId) },
      include: [
        {
          model: model.academicRegulationModel,
          as: "academicRegulation",
          required: true,
          include: [
            {
              model: model.gradingModel,
              as: "gradingScheme",
              required: false,
              include: [
                {
                  model: model.gradingGradeModel,
                  as: "grades",
                  required: false,
                },
              ],
            },
            {
              model: model.academicRegulationAssesmentSchemeModel,
              as: "assessmentSchemes",
              required: false,
              include: [
                {
                  model: model.gradingModel,
                  as: "gradingScheme",
                  required: false,
                  include: [
                    {
                      model: model.gradingGradeModel,
                      as: "grades",
                      required: false,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      order: [["academicRegulationCourseMappingId", "DESC"]],
      transaction,
    });

    const reg = regMapping?.academicRegulation;
    let scheme = null;
    if (reg?.assessmentSchemes && reg.assessmentSchemes.length > 0) {
      const matched = reg.assessmentSchemes.find((s) => s.gradingScheme);
      if (matched) scheme = matched.gradingScheme;
    }
    if (!scheme && reg?.gradingScheme) {
      scheme = reg.gradingScheme;
    }

    if (scheme) {
      if (Array.isArray(scheme.grades)) {
        scheme.grades.sort(
          (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0),
        );
      }
      scheme.academicRegulation = reg;
      return scheme;
    }
  }

  // 3. Fallback: Active published grading scheme in the institute
  const fallback = await scoped(model.gradingModel).findOne({
    where: { isActive: true },
    include: [
      {
        model: model.gradingGradeModel,
        as: "grades",
        required: false,
      },
    ],
    order: [
      ["gradingId", "DESC"],
      [{ model: model.gradingGradeModel, as: "grades" }, "sortOrder", "ASC"],
    ],
    transaction,
  });

  return fallback || null;
}

export function applyGradingToStudents(evaluatedStudents, gradingScheme) {
  if (!gradingScheme || !gradingScheme.grades || !gradingScheme.grades.length) {
    return evaluatedStudents.map((item) => ({
      ...item,
      zScore: null,
      grade: null,
      gradePoint: null,
      gradingId: gradingScheme?.gradingId ? Number(gradingScheme.gradingId) : null,
    }));
  }

  const isRelative = gradingScheme.gradingMethod === "RELATIVE";
  const grades = [...gradingScheme.grades].sort(
    (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0),
  );

  if (!isRelative) {
    // ── ABSOLUTE GRADING ────────────────────────────────────────────────────
    return evaluatedStudents.map((item) => {
      let finalGrade = null;
      let finalGradePoint = null;
      const pct = item.percentage != null ? Number(item.percentage) : 0;

      for (const band of grades) {
        const minP = band.minPercentage != null ? Number(band.minPercentage) : -Infinity;
        const maxP = band.maxPercentage != null ? Number(band.maxPercentage) : Infinity;

        if (pct >= minP && pct <= maxP) {
          finalGrade = band.grade;
          finalGradePoint = band.gradePoint != null ? Number(band.gradePoint) : null;
          break;
        }
      }

      return {
        ...item,
        zScore: null,
        grade: finalGrade,
        gradePoint: finalGradePoint,
        gradingId: Number(gradingScheme.gradingId),
      };
    });
  }

  // ── RELATIVE GRADING (Z-SCORE) ──────────────────────────────────────────
  // 1. All evaluated students are eligible for relative bell curve calculation
  const eligiblePercentages = evaluatedStudents.map((item) =>
    item.percentage != null ? Number(item.percentage) : 0,
  );

  // 2. Compute Mean and Standard Deviation using simple-statistics
  let classMean = 0;
  let classStdDev = 0;

  if (eligiblePercentages.length > 0) {
    classMean = mean(eligiblePercentages);
    classStdDev = eligiblePercentages.length > 1 ? standardDeviation(eligiblePercentages) : 0;
  }

  // 3. Assign Z-Score and map to grade bands
  return evaluatedStudents.map((item) => {
    const pct = item.percentage != null ? Number(item.percentage) : 0;

    // Normal Z-Score calculation
    const calculatedZ =
      classStdDev === 0
        ? 0
        : Number(zScore(pct, classMean, classStdDev).toFixed(4));

    let finalGrade = null;
    let finalGradePoint = null;

    // Match with lowerBound and upperBound
    for (const band of grades) {
      if (band.isRuleBased) continue; // Skip rule-based fail bands for eligible students

      const lower = band.lowerBound != null ? Number(band.lowerBound) : -Infinity;
      const upper = band.upperBound != null ? Number(band.upperBound) : Infinity;

      if (calculatedZ >= lower && (band.upperBound == null || calculatedZ < upper)) {
        finalGrade = band.grade;
        finalGradePoint = band.gradePoint != null ? Number(band.gradePoint) : null;
        break;
      }
    }

    // Fallback if boundary wasn't hit
    if (!finalGrade && grades.length > 0) {
      const fallbackBand = calculatedZ < 0 ? grades[grades.length - 1] : grades[0];
      finalGrade = fallbackBand.grade;
      finalGradePoint = fallbackBand.gradePoint != null ? Number(fallbackBand.gradePoint) : null;
    }

    return {
      ...item,
      zScore: calculatedZ,
      grade: finalGrade,
      gradePoint: finalGradePoint,
      gradingId: Number(gradingScheme.gradingId),
    };
  });
}

async function resolveContext(query) {
  const examSession = await examResultRepository.findExaminationSession(
    query.examinationSessionId,
  );
  if (!examSession) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  const examinationSession = {
    examinationSessionId: examSession.examinationSessionId,
    sessionName: examSession.sessionName,
    assessmentTypeId: examSession.assessmentTypeId,
    status: examSession.status,
  };

  let terms = [];
  const batchIds = [];
  for (const row of examSession.examinationSessionTerms || []) {
    if (row.term != null) terms.push(Number(row.term));
    if (row.batchId != null) batchIds.push(Number(row.batchId));
  }

  let classSectionOr = null;
  if (query.selections?.length) {
    const filterCombinations = await resolveSelectionCombinations(query.selections);
    classSectionOr = [];
    terms = [];
    const termSeen = new Set();

    for (const comb of filterCombinations) {
      if (comb.courseId != null && comb.sessionId != null) {
        classSectionOr.push({
          courseId: Number(comb.courseId),
          sessionId: Number(comb.sessionId),
        });
      }

      for (const term of comb.terms || []) {
        const termNumber = Number(term);
        if (termSeen.has(termNumber)) continue;
        termSeen.add(termNumber);
        terms.push(termNumber);
      }
    }

    if (!classSectionOr.length || !terms.length) {
      return { examinationSession, terms, batchIds, empty: true };
    }
  }

  if (!terms.length) {
    return { examinationSession, terms, batchIds, empty: true };
  }

  return { examinationSession, terms, batchIds, classSectionOr, empty: false };
}

export async function listStudents(query) {
  const page = query.page;
  const limit = query.limit;
  const filterStatus = query.filterStatus;
  const context = await resolveContext(query);

  if (context.empty) {
    return {
      data: { examinationSession: context.examinationSession, items: [] },
      pagination: { page, limit, total: 0, totalPages: 0 },
    };
  }

  const studentQuery = {
    search: query.search,
    terms: context.terms,
    examinationSessionId: context.examinationSession.examinationSessionId,
    classSectionOr: context.classSectionOr,
  };

  // Status filter needs readiness + published flags before paging
  if (!filterStatus) {
    studentQuery.limit = limit;
    studentQuery.offset = (page - 1) * limit;
  }

  const { rows, count } = await examResultRepository.findStudents(studentQuery);

  const items = [];
  const studentIds = [];
  const courseIds = new Set();
  const sessionIds = new Set();
  const termSet = new Set();

  for (const row of rows) {
    const student = toStudentSummary(row);
    items.push(student);
    studentIds.push(student.studentId);
    courseIds.add(student.courseId);
    sessionIds.add(student.sessionId);
    termSet.add(student.term);
  }

  if (items.length) {
    const examinationSessionId =
      context.examinationSession.examinationSessionId;

    const [schedules, sheets, publishedRows] = await Promise.all([
      examResultRepository.findExamSchedulesByExaminationSessionId(
        examinationSessionId,
        {
          courseIds: [...courseIds],
          sessionIds: [...sessionIds],
          terms: [...termSet],
        },
      ),
      examResultRepository.findAnswerSheetsByStudentsAndExaminationSession(
        studentIds,
        examinationSessionId,
      ),
      examResultRepository.findStudentResultsByExaminationSessionAndStudentIds(
        examinationSessionId,
        studentIds,
      ),
    ]);

    const applicableByStudent = await buildApplicableSchedulesMapForStudents(
      examinationSessionId,
      items,
      schedules,
    );

    const publishedByKey = new Map();
    for (const result of publishedRows) {
      const plain = result.get ? result.get({ plain: true }) : result;
      const key = `${Number(plain.studentId)}_${Number(plain.courseId)}_${Number(plain.sessionId)}_${Number(plain.term)}`;
      publishedByKey.set(key, plain);
    }

    for (const item of items) {
      const applicable = applicableByStudent.get(Number(item.studentId)) || [];
      const { readiness } = calculateResultReadiness(
        applicable,
        sheetMapForStudent(sheets, item.studentId),
      );

      const published = publishedByKey.get(
        `${Number(item.studentId)}_${Number(item.courseId)}_${Number(item.sessionId)}_${Number(item.term)}`,
      );
      item.totalExams = readiness.totalExams;
      item.submittedExams = readiness.submittedExams;
      item.pendingExams = readiness.pendingExams;
      item.readinessStatus = readiness.status;
      item.isPublished = Boolean(published);
      item.studentResultId = published
        ? Number(published.studentResultId)
        : null;
      item.percentage =
        published && published.percentage != null
          ? toMoneyNumber(published.percentage)
          : null;
      item.grade = published ? published.grade || null : null;
      item.gradePoint =
        published && published.gradePoint != null
          ? toMoneyNumber(published.gradePoint)
          : null;
      item.zScore =
        published && published.zScore != null
          ? Number(published.zScore)
          : null;

      // Published wins; otherwise use answer-sheet readiness
      if (published) {
        item.filterStatus = published.resultStatus === "Generated" ? "Generated" : "Published";
      } else if (readiness.status === "READY") {
        item.filterStatus = "Ready";
      } else {
        item.filterStatus = "NotReady";
      }

      delete item.course;
      delete item.session;
    }
  }

  let filteredItems = items;
  let total = count;

  if (filterStatus) {
    filteredItems = [];
    for (const item of items) {
      if (item.filterStatus !== filterStatus) continue;
      filteredItems.push(item);
    }
    total = filteredItems.length;
    const offset = (page - 1) * limit;
    filteredItems = filteredItems.slice(offset, offset + limit);
  }

  return {
    data: {
      examinationSession: context.examinationSession,
      items: filteredItems,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 0,
    },
  };
}

export async function getStudentById(studentId, query) {
  const context = await resolveContext(query);
  if (context.empty) {
    const err = new Error("Student not found for exam result.");
    err.statusCode = 404;
    throw err;
  }

  const row = await examResultRepository.findOneStudent({
    studentId,
    terms: context.terms,
    classSectionOr: context.classSectionOr,
  });
  if (!row) {
    const err = new Error("Student not found for exam result.");
    err.statusCode = 404;
    throw err;
  }

  const student = toStudentSummary(row);
  const examinationSessionId = context.examinationSession.examinationSessionId;

  const [schedules, sheets] = await Promise.all([
    examResultRepository.findExamSchedulesByExaminationSessionId(
      examinationSessionId,
      {
        courseIds: [student.courseId],
        sessionIds: [student.sessionId],
        terms: [student.term],
      },
    ),
    examResultRepository.findAnswerSheetsByStudentsAndExaminationSession(
      [student.studentId],
      examinationSessionId,
    ),
  ]);

  const applicableByStudent = await buildApplicableSchedulesMapForStudents(
    examinationSessionId,
    [student],
    schedules,
  );
  const applicable = applicableByStudent.get(Number(student.studentId)) || [];
  const { readiness, exams } = calculateResultReadiness(
    applicable,
    sheetMapForStudent(sheets, student.studentId),
  );

  return {
    examinationSession: context.examinationSession,
    student: {
      studentId: student.studentId,
      studentName: student.studentName,
      scholarNo: student.scholarNo,
      enrollNumber: student.enrollNumber,
      admissionDate: student.admissionDate,
      courseId: student.courseId,
      sessionId: student.sessionId,
      term: student.term,
      course: student.course,
      session: student.session,
    },
    readiness,
    exams,
  };
}

function emptySku(examinationSessionId) {
  return {
    examinationSessionId: Number(examinationSessionId),
    totalExams: 0,
    totalStudents: 0,
    totalAnswerSheets: 0,
    checked: 0,
    notChecked: 0,
    ready: 0,
    notReady: 0,
  };
}

/**
 * Flat SKU card for an examination session.
 * totalStudents = same whole-term count as examination session list
 * checked = answerSheetQr.markingStatus submit
 * ready = student has every applicable schedule submitted
 */
export async function getSku(query) {
  const examinationSessionId = Number(query.examinationSessionId);

  const examSession =
    await examResultRepository.findExaminationSession(examinationSessionId);
  if (!examSession) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  const terms = [];
  const courseSessionCombos = [];
  for (const row of examSession.examinationSessionTerms || []) {
    if (row.term != null) terms.push(Number(row.term));
    if (row.courseId != null && row.sessionId != null) {
      courseSessionCombos.push({
        courseId: Number(row.courseId),
        sessionId: Number(row.sessionId),
      });
    }
  }

  if (!terms.length) {
    return emptySku(examinationSessionId);
  }

  const [totalExams, sheetSku, scheduleRows] = await Promise.all([
    examResultRepository.countExamSchedulesByExaminationSessionId(
      examinationSessionId,
    ),
    examResultRepository.countAnswerSheetSkuByExaminationSessionId(
      examinationSessionId,
    ),
    examResultRepository.findExamScheduleContextsByExaminationSessionId(
      examinationSessionId,
    ),
  ]);

  const studentGroups = [];
  for (const row of scheduleRows) {
    const group = buildStudentGroupFromSchedule(row);
    if (group) studentGroups.push(group);
  }
  const studentCountMap = studentGroups.length
    ? await getStudentCountMapByGroups(studentGroups)
    : new Map();

  let studentTotal = 0;
  const seenGroupKeys = new Set();
  for (const group of studentGroups) {
    const key = [
      group.sessionId,
      group.courseId,
      group.term,
      group.batchId,
    ].join("_");
    if (seenGroupKeys.has(key)) continue;
    seenGroupKeys.add(key);
    studentTotal = toIntegerNumber(
      decimalAdd(studentTotal, lookupStudentCount(studentCountMap, group)),
    );
  }

  if (!totalExams || !scheduleRows.length) {
    return {
      examinationSessionId,
      totalExams: Number(totalExams) || 0,
      totalStudents: studentTotal,
      totalAnswerSheets: sheetSku.totalAnswerSheets,
      checked: sheetSku.checked,
      notChecked: sheetSku.notChecked,
      ready: 0,
      notReady: studentTotal,
    };
  }

  const schedules = [];
  for (const row of scheduleRows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    const rawSessionId = plain.batch?.sessionId || plain.sessionId;
    const rawCourseId = plain.subjectSchedule?.courseId || plain.courseId;
    schedules.push({
      examScheduleId: Number(plain.examScheduleId),
      courseId: rawCourseId != null ? Number(rawCourseId) : null,
      sessionId: rawSessionId != null ? Number(rawSessionId) : null,
      term: plain.term == null ? null : Number(plain.term),
    });
  }

  const [studentRows, submitPairs, existingResults] = await Promise.all([
    examResultRepository.findApplicableStudentContexts({
      terms,
      courseSessionCombos,
      examinationSessionId,
    }),
    examResultRepository.findSubmittedAnswerSheetPairsByExaminationSessionId(
      examinationSessionId,
    ),
    examResultRepository.findStudentResultsByExaminationSession(
      examinationSessionId,
    ),
  ]);

  const publishedByKey = new Map();
  for (const result of existingResults || []) {
    const plain = result.get ? result.get({ plain: true }) : result;
    const key = `${Number(plain.studentId)}_${Number(plain.courseId)}_${Number(plain.sessionId)}_${Number(plain.term)}`;
    publishedByKey.set(key, plain);
  }

  const submitSet = new Set();
  for (const pair of submitPairs) {
    submitSet.add(`${Number(pair.studentId)}-${Number(pair.examScheduleId)}`);
  }

  const skuStudentEntries = [];
  const skuSeen = new Set();
  for (const row of studentRows) {
    const sid = Number(row.studentId);
    if (!sid || skuSeen.has(sid)) continue;
    skuSeen.add(sid);
    skuStudentEntries.push({
      studentId: sid,
      courseId: Number(row.courseId),
      sessionId: Number(row.sessionId),
      term: Number(row.studentClassSectionTerm.term),
    });
  }
  const applicableByStudentInSku = await buildApplicableSchedulesMapForStudents(
    examinationSessionId,
    skuStudentEntries,
    schedules,
  );

  let ready = 0;
  let notReady = 0;
  let generated = 0;
  let published = 0;
  let readyTotal = 0;
  const studentSeen = new Set();

  for (const row of studentRows) {
    const studentId = Number(row.studentId);
    if (studentSeen.has(studentId)) continue;
    studentSeen.add(studentId);

    const courseId = Number(row.courseId);
    const sessionId = Number(row.sessionId);
    const term = Number(row.studentClassSectionTerm.term);

    const studentResult = publishedByKey.get(
      `${studentId}_${courseId}_${sessionId}_${term}`
    );

    if (studentResult) {
      const status = String(studentResult.resultStatus || "").toLowerCase();
      if (status === "generated") {
        generated += 1;
      } else {
        published += 1;
      }
      readyTotal += 1;
      continue;
    }

    const applicable = applicableByStudentInSku.get(studentId) || [];

    // No applicable exams => NOT_READY (same as list/detail readiness)
    if (!applicable.length) {
      notReady += 1;
      continue;
    }

    let isReady = true;
    for (const schedule of applicable) {
      if (!submitSet.has(`${studentId}-${schedule.examScheduleId}`)) {
        isReady = false;
        break;
      }
    }
    if (isReady) {
      ready += 1;
      readyTotal += 1;
    } else {
      notReady += 1;
    }
  }

  const accounted = ready + notReady + generated + published;
  if (studentTotal > accounted) {
    notReady += (studentTotal - accounted);
  }

  return {
    examinationSessionId,
    totalExams: Number(totalExams) || 0,
    totalStudents: studentTotal,
    totalAnswerSheets: sheetSku.totalAnswerSheets,
    checked: sheetSku.checked,
    notChecked: sheetSku.notChecked,
    ready,
    notReady,
    generated,
    published,
    readyTotal,
  };
}

/**
 * Create student_result headers for one or more students in an examination session.
 * Subject marks live on answerSheetQr (student_result_subject).
 * Requires readiness READY (every applicable schedule submitted).
 */
export async function createExaminationSessionResult(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const requestedGradingId = body.gradingId != null ? Number(body.gradingId) : null;
  const requestedBatchId = body.batchId != null ? Number(body.batchId) : null;
  const studentIds = [];
  const studentIdSeen = new Set();
  for (const studentId of body.studentIds) {
    const id = Number(studentId);
    if (studentIdSeen.has(id)) continue;
    studentIdSeen.add(id);
    studentIds.push(id);
  }

  const context = await resolveContext({ examinationSessionId });
  if (context.empty) {
    const err = new Error("Examination session has no applicable terms.");
    err.statusCode = 400;
    throw err;
  }

  return await withAuditEvent(AUDIT_EVENTS.EXAM_RESULT_CREATE, async ({ transaction }) => {
    try {
      // -------------------------------------------------------------
      // PASS 1: Validate readiness and collect marks for all students
      // -------------------------------------------------------------
    const evaluatedStudents = [];

    for (const studentId of studentIds) {
      const row = await examResultRepository.findOneStudent({
        studentId,
        terms: context.terms,
        classSectionOr: context.classSectionOr,
      });
      if (!row) {
        const err = new Error(
          `Student not found for exam result. studentId=${studentId}`,
        );
        err.statusCode = 404;
        throw err;
      }

      const student = toStudentSummary(row);

      const [schedules, sheets] = await Promise.all([
        examResultRepository.findExamSchedulesByExaminationSessionId(
          examinationSessionId,
          {
            courseIds: [student.courseId],
            sessionIds: [student.sessionId],
            terms: [student.term],
          },
        ),
        examResultRepository.findAnswerSheetsByStudentsAndExaminationSession(
          [student.studentId],
          examinationSessionId,
        ),
      ]);

      const applicableByStudent = await buildApplicableSchedulesMapForStudents(
        examinationSessionId,
        [student],
        schedules,
        transaction,
      );
      const applicable =
        applicableByStudent.get(Number(student.studentId)) || [];
      const { readiness, exams } = calculateResultReadiness(
        applicable,
        sheetMapForStudent(sheets, student.studentId),
      );

      if (!applicable.length) {
        const err = new Error(
          `No applicable exams found for this student. studentId=${studentId}`,
        );
        err.statusCode = 400;
        throw err;
      }

      if (readiness.status !== "READY") {
        const err = new Error(
          `Student result is not ready. All answer sheets must be submitted. studentId=${studentId}`,
        );
        err.statusCode = 400;
        throw err;
      }

      const existing = await examResultRepository.findStudentResult(
        {
          examinationSessionId,
          studentId: student.studentId,
          courseId: student.courseId,
          sessionId: student.sessionId,
          term: student.term,
        },
        transaction,
      );
      if (existing) {
        const err = new Error(
          `Student result already exists for this examination session. studentId=${studentId}`,
        );
        err.statusCode = 409;
        throw err;
      }

      const maximumByScheduleId = new Map();
      for (const schedule of applicable) {
        maximumByScheduleId.set(
          Number(schedule.examScheduleId),
          toMoneyNumber(schedule.maximumMarks),
        );
      }

      let totalMarks = 0;
      let obtainedMarks = 0;
      for (const exam of exams) {
        totalMarks = decimalAdd(
          totalMarks,
          maximumByScheduleId.get(exam.examScheduleId) || 0,
        );
        obtainedMarks = decimalAdd(
          obtainedMarks,
          toMoneyNumber(exam.obtainedMarks),
        );
      }

      const percentage =
        totalMarks === 0
          ? null
          : decimalMultiply(decimalDivide(obtainedMarks, totalMarks), 100);

      evaluatedStudents.push({
        student,
        applicable,
        readiness,
        exams,
        totalMarks,
        obtainedMarks,
        percentage: percentage == null ? null : toMoneyNumber(percentage),
      });
    }

    // -------------------------------------------------------------
    // RESOLVE GRADING SCHEME (Tareeqa 1: Academic Regulation)
    // -------------------------------------------------------------
    const sampleStudent = evaluatedStudents[0]?.student;
    const studentWithBatch = evaluatedStudents.find(
      (e) => (e.student?.studyBatchId ?? e.student?.batchId) != null,
    );
    const resolvedStudentBatchId =
      studentWithBatch?.student?.studyBatchId ??
      studentWithBatch?.student?.batchId ??
      null;

    let scheduleBatchId = null;
    for (const item of evaluatedStudents) {
      for (const sch of item.applicable || []) {
        if (sch.batchId != null) {
          scheduleBatchId = Number(sch.batchId);
          break;
        }
        if (sch.batch?.batchId != null) {
          scheduleBatchId = Number(sch.batch.batchId);
          break;
        }
      }
      if (scheduleBatchId) break;
    }

    const fallbackBatchId =
      requestedBatchId ||
      resolvedStudentBatchId ||
      scheduleBatchId ||
      context.batchIds?.[0] ||
      null;

    const gradingScheme = await resolveGradingScheme({
      gradingId: requestedGradingId,
      batchId: fallbackBatchId,
      student: sampleStudent,
      transaction,
    });

    // -------------------------------------------------------------
    // APPLY GRADING (Handles both ABSOLUTE and RELATIVE Z-score)
    // -------------------------------------------------------------
    const gradedStudents = applyGradingToStudents(evaluatedStudents, gradingScheme);

    // -------------------------------------------------------------
    // PASS 2: Save results to database
    // -------------------------------------------------------------
    const createdResults = [];

    for (const item of gradedStudents) {
      const created = await examResultRepository.createStudentResult(
        {
          examinationSessionId,
          studentId: item.student.studentId,
          courseId: item.student.courseId,
          sessionId: item.student.sessionId,
          term: item.student.term,
          totalMarks: item.totalMarks,
          obtainedMarks: item.obtainedMarks,
          percentage: item.percentage,
          zScore: item.zScore,
          grade: item.grade,
          gradePoint: item.gradePoint,
          gradingId: item.gradingId,
          resultStatus: "Generated",
        },
        transaction,
      );

      const plain = created.get({ plain: true });
      createdResults.push({
        studentResult: {
          studentResultId: Number(plain.studentResultId),
          examinationSessionId: Number(plain.examinationSessionId),
          studentId: Number(plain.studentId),
          courseId: Number(plain.courseId),
          sessionId: Number(plain.sessionId),
          term: Number(plain.term),
          totalMarks: toMoneyNumber(plain.totalMarks),
          obtainedMarks: toMoneyNumber(plain.obtainedMarks),
          percentage:
            plain.percentage == null ? null : toMoneyNumber(plain.percentage),
          zScore: plain.zScore == null ? null : Number(plain.zScore),
          grade: plain.grade || null,
          gradePoint:
            plain.gradePoint == null ? null : toMoneyNumber(plain.gradePoint),
          gradingId: plain.gradingId ? Number(plain.gradingId) : null,
          resultStatus: plain.resultStatus,
        },
        readiness: item.readiness,
        subjects: item.exams,
      });
    }

      return {
        examinationSession: context.examinationSession,
        items: createdResults,
      };
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        const err = new Error(
          "Student result already exists for this examination session.",
        );
        err.statusCode = 409;
        throw err;
      }
      throw error;
    }
  });
}

export async function getStudentResultDetails(query) {
  const examinationSessionId = Number(query.examinationSessionId);
  const studentId = Number(query.studentId);

  const examSession =
    await examResultRepository.findExaminationSession(examinationSessionId);
  if (!examSession) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  const result = await examResultRepository.findStudentResult({
    studentId,
    examinationSessionId,
  });
  if (!result) {
    const err = new Error("Student result not found.");
    err.statusCode = 404;
    throw err;
  }

  const plainResult = result.get({ plain: true });

  const studentRow = await examResultRepository.findOneStudent({
    studentId,
    terms: [Number(plainResult.term)],
    examinationSessionId,
    classSectionOr: [
      {
        courseId: Number(plainResult.courseId),
        sessionId: Number(plainResult.sessionId),
      },
    ],
  });

  const [schedules, sheets] = await Promise.all([
    examResultRepository.findExamSchedulesByExaminationSessionId(
      examinationSessionId,
      {
        courseIds: [Number(plainResult.courseId)],
        sessionIds: [Number(plainResult.sessionId)],
        terms: [Number(plainResult.term)],
      },
    ),
    examResultRepository.findAnswerSheetsByStudentsAndExaminationSession(
      [studentId],
      examinationSessionId,
    ),
  ]);

  const applicableByStudent = await buildApplicableSchedulesMapForStudents(
    examinationSessionId,
    [
      {
        studentId,
        courseId: plainResult.courseId,
        sessionId: plainResult.sessionId,
        term: plainResult.term,
      },
    ],
    schedules,
  );
  const applicable = applicableByStudent.get(Number(studentId)) || [];
  const { readiness, exams } = calculateResultReadiness(
    applicable,
    sheetMapForStudent(sheets, studentId),
  );

  const student = studentRow
    ? toStudentSummary(studentRow)
    : {
        studentId,
        studentName: null,
        scholarNo: null,
        enrollNumber: null,
        admissionDate: null,
        courseId: Number(plainResult.courseId),
        sessionId: Number(plainResult.sessionId),
        term: Number(plainResult.term),
        course: null,
        session: null,
      };

  return {
    examinationSession: {
      examinationSessionId: examSession.examinationSessionId,
      sessionName: examSession.sessionName,
      assessmentTypeId: examSession.assessmentTypeId,
      status: examSession.status,
    },
    student: {
      studentId: student.studentId,
      studentName: student.studentName,
      scholarNo: student.scholarNo,
      enrollNumber: student.enrollNumber,
      admissionDate: student.admissionDate,
      courseId: student.courseId,
      sessionId: student.sessionId,
      term: student.term,
      course: student.course,
      session: student.session,
    },
    studentResult: {
      studentResultId: Number(plainResult.studentResultId),
      examinationSessionId: Number(plainResult.examinationSessionId),
      studentId: Number(plainResult.studentId),
      courseId: Number(plainResult.courseId),
      sessionId: Number(plainResult.sessionId),
      term: Number(plainResult.term),
      totalMarks:
        plainResult.totalMarks == null
          ? null
          : toMoneyNumber(plainResult.totalMarks),
      obtainedMarks:
        plainResult.obtainedMarks == null
          ? null
          : toMoneyNumber(plainResult.obtainedMarks),
      percentage:
        plainResult.percentage == null
          ? null
          : toMoneyNumber(plainResult.percentage),
      zScore: plainResult.zScore == null ? null : Number(plainResult.zScore),
      grade: plainResult.grade || null,
      gradePoint:
        plainResult.gradePoint == null ? null : toMoneyNumber(plainResult.gradePoint),
      gradingId: plainResult.gradingId ? Number(plainResult.gradingId) : null,
      sgpa: plainResult.sgpa == null ? null : toMoneyNumber(plainResult.sgpa),
      cgpa: plainResult.cgpa == null ? null : toMoneyNumber(plainResult.cgpa),
      resultStatus: plainResult.resultStatus,
    },
    readiness,
    exams,
  };
}

export async function publishExaminationSessionResults(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const studentIds = [];
  const studentIdSeen = new Set();
  for (const studentId of body.studentIds) {
    const id = Number(studentId);
    if (studentIdSeen.has(id)) continue;
    studentIdSeen.add(id);
    studentIds.push(id);
  }

  if (!studentIds.length) {
    const err = new Error("No valid student IDs provided.");
    err.statusCode = 400;
    throw err;
  }

  return await withAuditEvent(AUDIT_EVENTS.EXAM_RESULT_PUBLISH, async ({ transaction }) => {
    const results = await examResultRepository.findStudentResultsByExaminationSessionAndStudentIds(
      examinationSessionId,
      studentIds,
      transaction,
    );

    if (results.length !== studentIds.length) {
      const err = new Error("Some student results are not generated yet.");
      err.statusCode = 400;
      throw err;
    }

    for (const result of results) {
      if (result.resultStatus === "Published") {
        const err = new Error(`Student result already published for studentId=${result.studentId}`);
        err.statusCode = 400;
        throw err;
      }
    }

    const publishBatchId = crypto.randomUUID();
    const publishedAt = new Date();

    await examResultRepository.updateStudentResults(
      {
        examinationSessionId,
        studentId: studentIds,
      },
      {
        resultStatus: "Published",
        publishedAt,
        publishBatchId,
      },
      transaction,
    );

    return {
      message: "Results published successfully.",
      publishBatchId,
      publishedCount: results.length,
    };
  });
}

export async function getPublishHistory(query) {
  const examinationSessionId = Number(query.examinationSessionId);
  const batches = await examResultRepository.findPublishBatches(examinationSessionId);
  return batches;
}

export async function getPublishHistoryByBatchId(publishBatchId) {
  const results = await examResultRepository.findStudentResultsByBatchId(publishBatchId);
  return results;
}

/**
 * Returns complete step-by-step calculation breakdown for relative (Z-Score) or absolute grading.
 * Designed for frontend stepper, worked example table, and cohort summary cards.
 * Read-only / dry-run (no DB writes).
 */
export async function getCalculationBreakdown(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const requestedGradingId = body.gradingId != null ? Number(body.gradingId) : null;
  const requestedBatchId = body.batchId != null ? Number(body.batchId) : null;
  const studentIds = [];
  const studentIdSeen = new Set();
  if (Array.isArray(body.studentIds) && body.studentIds.length > 0) {
    for (const studentId of body.studentIds) {
      const id = Number(studentId);
      if (studentIdSeen.has(id)) continue;
      studentIdSeen.add(id);
      studentIds.push(id);
    }
  } else {
    const allStudentsResult = await listStudents({
      examinationSessionId,
      filterStatus: "Ready",
      limit: 10000,
    });
    const items = allStudentsResult?.data?.items || (Array.isArray(allStudentsResult?.data) ? allStudentsResult.data : []);
    for (const st of items) {
      const id = Number(st.studentId);
      if (!studentIdSeen.has(id)) {
        studentIdSeen.add(id);
        studentIds.push(id);
      }
    }
  }

  const context = await resolveContext({ examinationSessionId });
  if (context.empty) {
    const err = new Error("Examination session has no applicable terms.");
    err.statusCode = 400;
    throw err;
  }

  const evaluatedStudents = [];

  for (const studentId of studentIds) {
    const row = await examResultRepository.findOneStudent({
      studentId,
      terms: context.terms,
      classSectionOr: context.classSectionOr,
    });
    if (!row) {
      const err = new Error(
        `Student not found for exam result. studentId=${studentId}`,
      );
      err.statusCode = 404;
      throw err;
    }

    const student = toStudentSummary(row);

    const [schedules, sheets] = await Promise.all([
      examResultRepository.findExamSchedulesByExaminationSessionId(
        examinationSessionId,
        {
          courseIds: [student.courseId],
          sessionIds: [student.sessionId],
          terms: [student.term],
        },
      ),
      examResultRepository.findAnswerSheetsByStudentsAndExaminationSession(
        [student.studentId],
        examinationSessionId,
      ),
    ]);

    const applicableByStudent = await buildApplicableSchedulesMapForStudents(
      examinationSessionId,
      [student],
      schedules,
      transaction,
    );
    const applicable = applicableByStudent.get(Number(student.studentId)) || [];
    const { readiness, exams } = calculateResultReadiness(
      applicable,
      sheetMapForStudent(sheets, student.studentId),
    );

    if (!applicable.length) {
      const err = new Error(
        `No applicable exams found for this student. studentId=${studentId}`,
      );
      err.statusCode = 400;
      throw err;
    }

    if (readiness.status !== "READY") {
      const err = new Error(
        `Student result is not ready. All answer sheets must be submitted. studentId=${studentId}`,
      );
      err.statusCode = 400;
      throw err;
    }

    const maximumByScheduleId = new Map();
    for (const schedule of applicable) {
      maximumByScheduleId.set(
        Number(schedule.examScheduleId),
        toMoneyNumber(schedule.maximumMarks),
      );
    }

    let totalMarks = 0;
    let obtainedMarks = 0;
    for (const exam of exams) {
      totalMarks = decimalAdd(
        totalMarks,
        maximumByScheduleId.get(exam.examScheduleId) || 0,
      );
      obtainedMarks = decimalAdd(
        obtainedMarks,
        toMoneyNumber(exam.obtainedMarks),
      );
    }

    const percentage =
      totalMarks === 0
        ? null
        : decimalMultiply(decimalDivide(obtainedMarks, totalMarks), 100);

    evaluatedStudents.push({
      student,
      applicable,
      readiness,
      exams,
      totalMarks,
      obtainedMarks,
      percentage: percentage == null ? null : toMoneyNumber(percentage),
    });
  }

  // Resolve grading scheme (Tareeqa 1: Academic Regulation)
  const sampleStudent = evaluatedStudents[0]?.student;
  const studentWithBatch = evaluatedStudents.find(
    (e) => (e.student?.studyBatchId ?? e.student?.batchId) != null,
  );
  const resolvedStudentBatchId =
    studentWithBatch?.student?.studyBatchId ??
    studentWithBatch?.student?.batchId ??
    null;

  let scheduleBatchId = null;
  for (const item of evaluatedStudents) {
    for (const sch of item.applicable || []) {
      if (sch.batchId != null) {
        scheduleBatchId = Number(sch.batchId);
        break;
      }
      if (sch.batch?.batchId != null) {
        scheduleBatchId = Number(sch.batch.batchId);
        break;
      }
    }
    if (scheduleBatchId) break;
  }

  const fallbackBatchId =
    requestedBatchId ||
    resolvedStudentBatchId ||
    scheduleBatchId ||
    context.batchIds?.[0] ||
    null;

  const gradingScheme = await resolveGradingScheme({
    gradingId: requestedGradingId,
    batchId: fallbackBatchId,
    student: sampleStudent,
  });

  if (!gradingScheme) {
    const err = new Error("No grading scheme found for this examination session.");
    err.statusCode = 400;
    throw err;
  }

  const isRelative = gradingScheme.gradingMethod === "RELATIVE";
  const grades = gradingScheme.grades
    ? [...gradingScheme.grades].sort(
        (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0),
      )
    : [];

  const failBand =
    grades.find((b) => b.isRuleBased || b.isPass === false) ||
    grades[grades.length - 1];

  // Grade Bands formatted according to developer specification
  const gradeBands = grades.map((b) => {
    let zRange = "N/A";
    if (b.isRuleBased) {
      zRange = "Rule-based";
    } else if (b.lowerBound != null && b.upperBound != null) {
      const lower = Number(b.lowerBound);
      const upper = Number(b.upperBound);
      zRange = `${lower >= 0 ? "+" : ""}${lower.toFixed(2)} <= z < ${upper >= 0 ? "+" : ""}${upper.toFixed(2)}`;
    } else if (b.lowerBound != null) {
      const lower = Number(b.lowerBound);
      zRange = `z >= ${lower >= 0 ? "+" : ""}${lower.toFixed(2)}`;
    } else if (b.upperBound != null) {
      const upper = Number(b.upperBound);
      zRange = `z < ${upper >= 0 ? "+" : ""}${upper.toFixed(2)}`;
    }

    return {
      grade: b.grade,
      gradePoint: b.gradePoint != null ? toMoneyNumber(b.gradePoint) : null,
      zRange,
      minPercentage: b.minPercentage != null ? toMoneyNumber(b.minPercentage) : null,
      maxPercentage: b.maxPercentage != null ? toMoneyNumber(b.maxPercentage) : null,
      lowerBound: b.lowerBound != null ? Number(b.lowerBound) : null,
      upperBound: b.upperBound != null ? Number(b.upperBound) : null,
      isRuleBased: Boolean(b.isRuleBased),
      developerTreatment: "Policy data - not hard-coded",
    };
  });

  // Calculate cohort statistics (all evaluated students are eligible)
  const eligibleStudents = evaluatedStudents;
  const directFailStudents = [];

  const eligibleScores = eligibleStudents.map((s) => Number(s.percentage) || 0);
  const N = eligibleScores.length;
  const totalScore = eligibleScores.reduce((acc, score) => acc + score, 0);
  const classMean = N > 0 ? totalScore / N : 0;

  // Deviations & Sum of Squared Deviations
  let sumSquaredDeviations = 0;
  const deviationsByStudentId = new Map();

  for (const item of eligibleStudents) {
    const score = Number(item.percentage) || 0;
    const deviation = score - classMean;
    const devSquared = deviation * deviation;
    sumSquaredDeviations += devSquared;
    deviationsByStudentId.set(item.student.studentId, {
      deviation,
      devSquared,
    });
  }

  // Population Variance & Standard Deviation (Image Step 3.5 & 3.6)
  const populationVariance = N > 0 ? sumSquaredDeviations / N : 0;
  const standardDev = Math.sqrt(populationVariance);

  // Build Students Worked Example Table (Image Section 4)
  const studentsTable = evaluatedStudents.map((item) => {
    const pct = item.percentage != null ? Number(item.percentage) : 0;

    if (!isRelative) {
      let finalGrade = null;
      let finalGradePoint = null;
      for (const band of grades) {
        const minP = band.minPercentage != null ? Number(band.minPercentage) : -Infinity;
        const maxP = band.maxPercentage != null ? Number(band.maxPercentage) : Infinity;
        if (pct >= minP && pct <= maxP) {
          finalGrade = band.grade;
          finalGradePoint = band.gradePoint != null ? toMoneyNumber(band.gradePoint) : null;
          break;
        }
      }

      return {
        studentId: item.student.studentId,
        studentName: item.student.studentName,
        scholarNo: item.student.scholarNo,
        enrollNumber: item.student.enrollNumber,
        finalScore: pct,
        deviation: null,
        deviationRaw: null,
        deviationSquared: null,
        calculationFormula: "Absolute Percentage Match",
        zScore: null,
        zScoreRaw: null,
        grade: finalGrade,
        gradePoint: finalGradePoint,
        isDirectFail: false,
      };
    }

    const devData = deviationsByStudentId.get(item.student.studentId) || {
      deviation: pct - classMean,
      devSquared: (pct - classMean) * (pct - classMean),
    };
    const calculatedZ =
      standardDev === 0 ? 0 : Number(zScore(pct, classMean, standardDev).toFixed(4));

    let finalGrade = null;
    let finalGradePoint = null;

    for (const band of grades) {
      if (band.isRuleBased) continue;
      const lower = band.lowerBound != null ? Number(band.lowerBound) : -Infinity;
      const upper = band.upperBound != null ? Number(band.upperBound) : Infinity;

      if (calculatedZ >= lower && (band.upperBound == null || calculatedZ < upper)) {
        finalGrade = band.grade;
        finalGradePoint = band.gradePoint != null ? toMoneyNumber(band.gradePoint) : null;
        break;
      }
    }

    if (!finalGrade && grades.length > 0) {
      const fallbackBand = calculatedZ < 0 ? grades[grades.length - 1] : grades[0];
      finalGrade = fallbackBand.grade;
      finalGradePoint = fallbackBand.gradePoint != null ? toMoneyNumber(fallbackBand.gradePoint) : null;
    }

    return {
      studentId: item.student.studentId,
      studentName: item.student.studentName,
      scholarNo: item.student.scholarNo,
      enrollNumber: item.student.enrollNumber,
      finalScore: pct,
      deviation: devData.deviation >= 0 ? `+${devData.deviation.toFixed(2)}` : devData.deviation.toFixed(2),
      deviationRaw: Number(devData.deviation.toFixed(4)),
      deviationSquared: Number(devData.devSquared.toFixed(4)),
      calculationFormula: `(${pct} - ${classMean.toFixed(2)}) / ${standardDev.toFixed(4)}`,
      zScore: calculatedZ >= 0 ? `+${calculatedZ.toFixed(4)}` : calculatedZ.toFixed(4),
      zScoreRaw: calculatedZ,
      grade: finalGrade,
      gradePoint: finalGradePoint,
      isDirectFail: false,
    };
  });

  let filteredStudentsTable = studentsTable;
  if (body.search) {
    const term = String(body.search).toLowerCase().trim();
    filteredStudentsTable = studentsTable.filter((st) =>
      (st.studentName && String(st.studentName).toLowerCase().includes(term)) ||
      (st.scholarNo && String(st.scholarNo).toLowerCase().includes(term)) ||
      (st.enrollNumber && String(st.enrollNumber).toLowerCase().includes(term)) ||
      (st.grade && String(st.grade).toLowerCase().includes(term))
    );
  }

  const total = filteredStudentsTable.length;
  const isAll = body.limit === "all" || Number(body.limit) === -1;
  const page = isAll ? 1 : Math.max(1, Number(body.page) || 1);
  const limit = isAll ? (total || 1) : Math.max(1, Number(body.limit) || 10);
  const totalPages = Math.ceil(total / limit) || 1;
  const offset = (page - 1) * limit;
  const paginatedStudentsTable = isAll ? filteredStudentsTable : filteredStudentsTable.slice(offset, offset + limit);

  const pagination = {
    total,
    totalRecords: total,
    page,
    limit,
    totalPages,
  };

  const cohortStatistics = {
    includedStudents: N,
    excludedDirectFails: directFailStudents.length,
    totalStudents: evaluatedStudents.length,
    totalScore: Number(totalScore.toFixed(2)),
    mean: Number(classMean.toFixed(4)),
    sumSquaredDeviations: Number(sumSquaredDeviations.toFixed(4)),
    populationVariance: Number(populationVariance.toFixed(4)),
    standardDeviation: Number(standardDev.toFixed(6)),
    standardDeviationDisplay: Number(standardDev.toFixed(4)),
  };

  const steps = [
    {
      step: "3.1",
      title: "Step 1 - Total & Count",
      formula: "N = Count of eligible students, Sum = Σ(Score)",
      summary: `N = ${N}; Total Score = ${totalScore.toFixed(2)}`,
    },
    {
      step: "3.2",
      title: "Step 2 - Calculate Mean (μ)",
      formula: "μ = Σ(Score) / N",
      summary: `μ = ${totalScore.toFixed(2)} / ${N} = ${classMean.toFixed(4)}`,
    },
    {
      step: "3.3",
      title: "Step 3 - Calculate each deviation",
      formula: "Deviation = x - μ",
      summary: "Shows how far each student's score is from the cohort mean.",
    },
    {
      step: "3.4",
      title: "Step 4 - Square each deviation",
      formula: "Deviation² = (x - μ)²",
      summary: `Sum of squared deviations = ${sumSquaredDeviations.toFixed(4)}`,
    },
    {
      step: "3.5",
      title: "Step 5 - Calculate population variance",
      formula: "σ² = Σ(x - μ)² / N",
      summary: `σ² = ${sumSquaredDeviations.toFixed(4)} / ${N} = ${populationVariance.toFixed(4)}`,
    },
    {
      step: "3.6",
      title: "Step 6 - Calculate standard deviation (σ)",
      formula: "σ = √variance",
      summary: `σ = √${populationVariance.toFixed(4)} = ${standardDev.toFixed(6)}`,
    },
    {
      step: "3.7",
      title: "Step 7 - Calculate each student's Z-score",
      formula: "z = (x - μ) / σ",
      summary: "Evaluates standard deviation units from the cohort mean.",
    },
    {
      step: "3.8",
      title: "Step 8 - Map Z-score to configured grade band",
      formula: "Policy grade bands matching",
      summary: "Maps calculated Z-score to active grading policy grades.",
    },
  ];

  return {
    schemeDetails: {
      gradingId: Number(gradingScheme.gradingId),
      gradingName: gradingScheme.gradingName,
      gradingMethod: gradingScheme.gradingMethod,
      distributionType: gradingScheme.distributionType || null,
      isRelative,
      academicRegulation: gradingScheme.academicRegulation
        ? {
            academicRegulationId:
              Number(gradingScheme.academicRegulation.academicRegulationId),
            regulationCode: gradingScheme.academicRegulation.regulationCode,
            regulationName: gradingScheme.academicRegulation.regulationName,
          }
        : null,
    },
    cohortStatistics,
    pagination,
    studentsTable: paginatedStudentsTable,
    gradeBands,
    steps,
  };
}

export async function getSubjectCalculationBreakdown(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const subjectId = Number(body.subjectId);
  const requestedTerm = body.term != null ? Number(body.term) : null;
  const requestedGradingId = body.gradingId != null ? Number(body.gradingId) : null;
  const requestedBatchId = body.batchId != null ? Number(body.batchId) : null;
  const requestedExamScheduleId = body.examScheduleId != null ? Number(body.examScheduleId) : null;

  if (!examinationSessionId || !subjectId) {
    const err = new Error("examinationSessionId and subjectId are required.");
    err.statusCode = 400;
    throw err;
  }

  const examSession = await examResultRepository.findExaminationSession(
    examinationSessionId,
  );
  if (!examSession) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  const scheduleWhere = {
    examinationSessionId,
    subjectId,
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (requestedTerm != null) {
    scheduleWhere.term = requestedTerm;
  }
  if (requestedExamScheduleId) {
    scheduleWhere.examScheduleId = requestedExamScheduleId;
    delete scheduleWhere.scheduledStatus;
  }
  if (requestedBatchId) {
    scheduleWhere.batchId = requestedBatchId;
  }

  const schedule = await scoped(model.examScheduleModel).findOne({
    where: scheduleWhere,
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: true,
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
      },
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "batch", "sessionId"],
      },
    ],
  });

  if (!schedule) {
    const err = new Error(
      `Exam schedule not found for examinationSessionId=${examinationSessionId}, subjectId=${subjectId}`,
    );
    err.statusCode = 404;
    throw err;
  }

  const term = schedule.term != null ? Number(schedule.term) : null;


  const examScheduleId = Number(schedule.examScheduleId);
  const maximumMarks = toMoneyNumber(schedule.maximumMarks) || 100;

  const teacherIdFilter =
    body.teacherId != null
      ? Number(body.teacherId)
      : body.assignedToUserId != null
        ? Number(body.assignedToUserId)
        : null;

  const sheetWhere = {
    examScheduleId,
    studentId: { [Op.ne]: null },
    markingStatus: "submit",
  };
  if (teacherIdFilter != null) {
    sheetWhere.assignedToUser = teacherIdFilter;
  }
  if (Array.isArray(body.studentIds) && body.studentIds.length > 0) {
    sheetWhere.studentId = { [Op.in]: body.studentIds.map(Number) };
  }

  const answerSheets = await scoped(model.answerSheetQrModel).findAll({
    where: sheetWhere,
    attributes: [
      "id",
      "studentId",
      "examScheduleId",
      "markingStatus",
      "obtainedMarks",
      "evaluatedAt",
      "assignedToUser",
      "deadlineDate",
      "assignmentId",
    ],
    raw: true,
  });

  if (!answerSheets.length) {
    const err = new Error(
      teacherIdFilter
        ? `No submitted answer sheets found for this teacher (teacherId=${teacherIdFilter}) for subjectId=${subjectId}.`
        : `No submitted answer sheets found for subjectId=${subjectId}.`,
    );
    err.statusCode = 404;
    throw err;
  }

  const allTeacherIds = [
    ...new Set(
      answerSheets
        .map((s) => Number(s.assignedToUser || s.assigned_to_user))
        .filter(Boolean),
    ),
  ];
  let teacherUserMap = new Map();
  if (allTeacherIds.length > 0) {
    const tUsers = await scoped(model.userModel).findAll({
      where: { userId: { [Op.in]: allTeacherIds } },
      attributes: ["userId", "userName", "email", "phone"],
      raw: true,
    });
    teacherUserMap = new Map(tUsers.map((t) => [Number(t.userId), t]));
  }

  const studentIds = [...new Set(answerSheets.map((s) => Number(s.studentId)))];

  let studentMap = new Map();
  if (studentIds.length > 0) {
    const students = await scoped(model.studentModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: [
        "studentId",
        "batchId",
        "studyBatchId",
        "scholarNumber",
        "enrollNumber",
        "admissionNumber",
        [
          sequelize.fn(
            "TRIM",
            sequelize.fn(
              "CONCAT_WS",
              " ",
              sequelize.col("students.first_name"),
              sequelize.col("students.middle_name"),
              sequelize.col("students.last_name"),
            ),
          ),
          "studentName",
        ],
      ],
      raw: true,
    });
    studentMap = new Map(students.map((s) => [Number(s.studentId), s]));
  }

  const evaluatedStudents = [];
  for (const sheet of answerSheets) {
    const sId = Number(sheet.studentId || sheet.student_id);
    const st = studentMap.get(sId);
    const obtainedMarks = sheet.obtainedMarks == null ? 0 : toMoneyNumber(sheet.obtainedMarks);
    const percentage = maximumMarks > 0
      ? toMoneyNumber(decimalMultiply(decimalDivide(obtainedMarks, maximumMarks), 100))
      : 0;

    const tId = Number(sheet.assignedToUser || sheet.assigned_to_user) || null;
    const tUser = tId ? teacherUserMap.get(tId) : null;

    evaluatedStudents.push({
      student: {
        studentId: sId,
        studentName: st?.studentName || `Student ${sId}`,
        scholarNo: st?.scholarNumber || null,
        enrollNumber: st?.enrollNumber || null,
        batchId: st?.studyBatchId || st?.batchId || schedule.batchId || null,
        studyBatchId: st?.studyBatchId || st?.batchId || schedule.batchId || null,
        admissionBatchId: st?.batchId || null,
      },
      obtainedMarks,
      maximumMarks,
      percentage,
      evaluatedAt: sheet.evaluatedAt,
      assignedTeacher: tUser
        ? {
            teacherId: Number(tUser.userId),
            teacherName: tUser.userName,
            email: tUser.email,
            phone: tUser.phone || null,
          }
        : null,
      assignmentId: sheet.assignmentId ? Number(sheet.assignmentId) : null,
      answerSheetQrId: Number(sheet.id),
    });
  }

  const sampleStudent = evaluatedStudents[0]?.student;
  const fallbackBatchId =
    requestedBatchId ||
    schedule.batchId ||
    sampleStudent?.batchId ||
    null;

  const gradingScheme = await resolveGradingScheme({
    gradingId: requestedGradingId,
    batchId: fallbackBatchId,
    student: sampleStudent,
  });

  if (!gradingScheme) {
    const err = new Error("No active grading scheme found for this cohort.");
    err.statusCode = 404;
    throw err;
  }

  const isRelative = gradingScheme.gradingMethod === "RELATIVE";
  const grades = Array.isArray(gradingScheme.grades)
    ? [...gradingScheme.grades].sort(
        (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0),
      )
    : [];

  const failBand =
    grades.find((b) => b.isRuleBased || b.isPass === false) ||
    grades[grades.length - 1];



  const gradeBands = grades.map((b) => {
    let zRange = "N/A";
    if (b.lowerBound != null && b.upperBound != null) {
      const lower = Number(b.lowerBound);
      const upper = Number(b.upperBound);
      zRange = `${lower >= 0 ? "+" : ""}${lower.toFixed(2)} to ${upper >= 0 ? "+" : ""}${upper.toFixed(2)}`;
    } else if (b.lowerBound != null) {
      const lower = Number(b.lowerBound);
      zRange = `z >= ${lower >= 0 ? "+" : ""}${lower.toFixed(2)}`;
    } else if (b.upperBound != null) {
      const upper = Number(b.upperBound);
      zRange = `z < ${upper >= 0 ? "+" : ""}${upper.toFixed(2)}`;
    }

    return {
      grade: b.grade,
      gradePoint: b.gradePoint != null ? toMoneyNumber(b.gradePoint) : null,
      zRange,
      minPercentage: b.minPercentage != null ? toMoneyNumber(b.minPercentage) : null,
      maxPercentage: b.maxPercentage != null ? toMoneyNumber(b.maxPercentage) : null,
      lowerBound: b.lowerBound != null ? Number(b.lowerBound) : null,
      upperBound: b.upperBound != null ? Number(b.upperBound) : null,
      isRuleBased: Boolean(b.isRuleBased),
      developerTreatment: "Policy data - not hard-coded",
    };
  });

  const eligibleStudents = evaluatedStudents;
  const directFailStudents = [];

  const eligibleScores = eligibleStudents.map((s) => Number(s.percentage) || 0);
  const N = eligibleScores.length;
  const totalScore = eligibleScores.reduce((acc, score) => acc + score, 0);
  const classMean = N > 0 ? totalScore / N : 0;

  let sumSquaredDeviations = 0;
  const deviationsByStudentId = new Map();

  for (const item of eligibleStudents) {
    const score = Number(item.percentage) || 0;
    const deviation = score - classMean;
    const devSquared = deviation * deviation;
    sumSquaredDeviations += devSquared;
    deviationsByStudentId.set(item.student.studentId, {
      deviation,
      devSquared,
    });
  }

  const populationVariance = N > 0 ? sumSquaredDeviations / N : 0;
  const standardDev = Math.sqrt(populationVariance);

  const studentsTable = evaluatedStudents.map((item) => {
    const pct = item.percentage != null ? Number(item.percentage) : 0;

    if (!isRelative) {
      let finalGrade = null;
      let finalGradePoint = null;
      for (const band of grades) {
        const minP = band.minPercentage != null ? Number(band.minPercentage) : -Infinity;
        const maxP = band.maxPercentage != null ? Number(band.maxPercentage) : Infinity;
        if (pct >= minP && pct <= maxP) {
          finalGrade = band.grade;
          finalGradePoint = band.gradePoint != null ? toMoneyNumber(band.gradePoint) : null;
          break;
        }
      }

      return {
        studentId: item.student.studentId,
        studentName: item.student.studentName,
        scholarNo: item.student.scholarNo,
        enrollNumber: item.student.enrollNumber,
        obtainedMarks: item.obtainedMarks,
        maximumMarks: item.maximumMarks,
        finalScore: pct,
        deviation: null,
        deviationRaw: null,
        deviationSquared: null,
        calculationFormula: "Absolute Percentage Match",
        zScore: null,
        zScoreRaw: null,
        grade: finalGrade,
        gradePoint: finalGradePoint,
        isDirectFail: false,
        answerSheetQrId: item.answerSheetQrId,
        assignedTeacher: item.assignedTeacher,
        evaluatedAt: item.evaluatedAt,
      };
    }

    const devData = deviationsByStudentId.get(item.student.studentId) || {
      deviation: pct - classMean,
      devSquared: (pct - classMean) * (pct - classMean),
    };
    const calculatedZ =
      standardDev === 0 ? 0 : Number(zScore(pct, classMean, standardDev).toFixed(4));

    let finalGrade = null;
    let finalGradePoint = null;

    for (const band of grades) {
      if (band.isRuleBased) continue;
      const lower = band.lowerBound != null ? Number(band.lowerBound) : -Infinity;
      const upper = band.upperBound != null ? Number(band.upperBound) : Infinity;

      if (calculatedZ >= lower && (band.upperBound == null || calculatedZ < upper)) {
        finalGrade = band.grade;
        finalGradePoint = band.gradePoint != null ? toMoneyNumber(band.gradePoint) : null;
        break;
      }
    }

    if (!finalGrade && grades.length > 0) {
      const fallbackBand = calculatedZ < 0 ? grades[grades.length - 1] : grades[0];
      finalGrade = fallbackBand.grade;
      finalGradePoint = fallbackBand.gradePoint != null ? toMoneyNumber(fallbackBand.gradePoint) : null;
    }

    return {
      studentId: item.student.studentId,
      studentName: item.student.studentName,
      scholarNo: item.student.scholarNo,
      enrollNumber: item.student.enrollNumber,
      obtainedMarks: item.obtainedMarks,
      maximumMarks: item.maximumMarks,
      finalScore: pct,
      deviation: devData.deviation >= 0 ? `+${devData.deviation.toFixed(2)}` : devData.deviation.toFixed(2),
      deviationRaw: Number(devData.deviation.toFixed(4)),
      deviationSquared: Number(devData.devSquared.toFixed(4)),
      calculationFormula: `(${pct} - ${classMean.toFixed(2)}) / ${standardDev.toFixed(4)}`,
      zScore: calculatedZ >= 0 ? `+${calculatedZ.toFixed(4)}` : calculatedZ.toFixed(4),
      zScoreRaw: calculatedZ,
      grade: finalGrade,
      gradePoint: finalGradePoint,
      isDirectFail: false,
      answerSheetQrId: item.answerSheetQrId,
      assignedTeacher: item.assignedTeacher,
      evaluatedAt: item.evaluatedAt,
    };
  });

  let filteredStudentsTable = studentsTable;
  if (body.search) {
    const termSearch = String(body.search).toLowerCase().trim();
    filteredStudentsTable = studentsTable.filter((st) =>
      (st.studentName && String(st.studentName).toLowerCase().includes(termSearch)) ||
      (st.scholarNo && String(st.scholarNo).toLowerCase().includes(termSearch)) ||
      (st.enrollNumber && String(st.enrollNumber).toLowerCase().includes(termSearch)) ||
      (st.grade && String(st.grade).toLowerCase().includes(termSearch)) ||
      (st.assignedTeacher?.teacherName && String(st.assignedTeacher.teacherName).toLowerCase().includes(termSearch)) ||
      (st.assignedTeacher?.email && String(st.assignedTeacher.email).toLowerCase().includes(termSearch))
    );
  }

  const total = filteredStudentsTable.length;
  const isAll = body.limit === "all" || Number(body.limit) === -1;
  const page = isAll ? 1 : Math.max(1, Number(body.page) || 1);
  const limit = isAll ? (total || 1) : Math.max(1, Number(body.limit) || 10);
  const totalPages = Math.ceil(total / limit) || 1;
  const offset = (page - 1) * limit;
  const paginatedStudentsTable = isAll ? filteredStudentsTable : filteredStudentsTable.slice(offset, offset + limit);

  const pagination = {
    total,
    totalRecords: total,
    page,
    limit,
    totalPages,
  };

  const cohortStatistics = {
    includedStudents: N,
    excludedDirectFails: directFailStudents.length,
    totalStudents: evaluatedStudents.length,
    totalScore: Number(totalScore.toFixed(2)),
    mean: Number(classMean.toFixed(4)),
    sumSquaredDeviations: Number(sumSquaredDeviations.toFixed(4)),
    populationVariance: Number(populationVariance.toFixed(4)),
    standardDeviation: Number(standardDev.toFixed(6)),
    standardDeviationDisplay: Number(standardDev.toFixed(4)),
  };

  const steps = [
    {
      step: "1.1",
      title: "Step 1 - Total & Count for Subject",
      formula: "N = Count of eligible students, Sum = Σ(Subject Percentage)",
      summary: `N = ${N}; Total Score = ${totalScore.toFixed(2)}`,
    },
    {
      step: "1.2",
      title: "Step 2 - Calculate Subject Mean (μ)",
      formula: "μ = Σ(Score) / N",
      summary: `μ = ${totalScore.toFixed(2)} / ${N} = ${classMean.toFixed(4)}`,
    },
    {
      step: "1.3",
      title: "Step 3 - Calculate Deviations",
      formula: "Deviation = x - μ",
      summary: "Shows how far each student's score is from the subject cohort mean.",
    },
    {
      step: "1.4",
      title: "Step 4 - Square each deviation",
      formula: "Deviation² = (x - μ)²",
      summary: `Sum of squared deviations = ${sumSquaredDeviations.toFixed(4)}`,
    },
    {
      step: "1.5",
      title: "Step 5 - Calculate Standard Deviation (σ)",
      formula: "σ = √(Σ(x - μ)² / N)",
      summary: `σ = √(${populationVariance.toFixed(6)}) = ${standardDev.toFixed(6)}`,
    },
    {
      step: "1.6",
      title: "Step 6 - Calculate Z-Score for Subject",
      formula: "z = (x - μ) / σ",
      summary: "Z-score standardized for this specific subject.",
    },
    {
      step: "1.7",
      title: "Step 7 - Assign Subject Grade",
      formula: "Policy grade bands matching",
      summary: "Maps calculated Z-score to active grading policy grades.",
    },
  ];

  let teacherSummary = null;
  if (teacherIdFilter && teacherUserMap.has(teacherIdFilter)) {
    const t = teacherUserMap.get(teacherIdFilter);
    teacherSummary = {
      teacherId: Number(t.userId),
      teacherName: t.userName,
      email: t.email,
      phone: t.phone || null,
    };
  } else if (teacherUserMap.size === 1) {
    const t = Array.from(teacherUserMap.values())[0];
    teacherSummary = {
      teacherId: Number(t.userId),
      teacherName: t.userName,
      email: t.email,
      phone: t.phone || null,
    };
  }

  const shouldSave = body.save === true || body.save === "true";
  if (shouldSave && isRelative) {
    try {
      await examResultRepository.saveSubjectZScoreCalculation({
        examinationSessionId,
        subjectId,
        examScheduleId,
        teacherId: teacherIdFilter || null,
        calculationType: teacherIdFilter ? "TEACHER" : "SUBJECT",
        evaluatedStudentsCount: evaluatedStudents.length,
        classMean: cohortStatistics?.classMean != null ? cohortStatistics.classMean : null,
        standardDev: cohortStatistics?.standardDeviation != null ? cohortStatistics.standardDeviation : null,
        gradingId: gradingScheme?.gradingId ? Number(gradingScheme.gradingId) : null,
        createdBy: body.createdBy ? Number(body.createdBy) : null,
      });
    } catch (saveErr) {
      console.warn("Failed to auto-save subject Z-score calculation metadata:", saveErr.message);
    }
  }

  return {
    teacher: teacherSummary,
    subject: {
      subjectId: Number(schedule.subjectId),
      subjectName: schedule.subjectSchedule?.subjectName,
      subjectCode: schedule.subjectSchedule?.subjectCode,
      examScheduleId,
      term,
      maximumMarks,
    },
    examinationSession: {
      examinationSessionId: Number(examSession.examinationSessionId),
      sessionName: examSession.sessionName,
      assessmentTypeId: examSession.assessmentTypeId,
      status: examSession.status,
    },
    schemeDetails: {
      gradingId: Number(gradingScheme.gradingId),
      gradingName: gradingScheme.gradingName,
      gradingMethod: gradingScheme.gradingMethod,
      distributionType: gradingScheme.distributionType || null,
      isRelative,
      academicRegulation: gradingScheme.academicRegulation
        ? {
            academicRegulationId:
              Number(gradingScheme.academicRegulation.academicRegulationId),
            regulationCode: gradingScheme.academicRegulation.regulationCode,
            regulationName: gradingScheme.academicRegulation.regulationName,
          }
        : null,
    },
    cohortStatistics,
    pagination,
    studentsTable: paginatedStudentsTable,
    gradeBands,
    steps,
  };
}

export async function getTeacherZScoreList(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const teacherId =
    body.teacherId != null
      ? Number(body.teacherId)
      : body.assignedToUserId != null
        ? Number(body.assignedToUserId)
        : null;
  const subjectId = body.subjectId != null ? Number(body.subjectId) : null;

  if (!examinationSessionId) {
    const err = new Error("examinationSessionId is required.");
    err.statusCode = 400;
    throw err;
  }

  if (!teacherId) {
    const err = new Error("teacherId (or assignedToUserId) is required.");
    err.statusCode = 400;
    throw err;
  }

  const teacherUser = await scoped(model.userModel).findOne({
    where: { userId: teacherId },
    attributes: ["userId", "userName", "email", "phone"],
    raw: true,
  });

  if (!teacherUser) {
    const err = new Error(`Teacher user not found for userId=${teacherId}`);
    err.statusCode = 404;
    throw err;
  }

  const teacher = {
    teacherId: Number(teacherUser.userId),
    teacherName: teacherUser.userName,
    email: teacherUser.email,
    phone: teacherUser.phone || null,
  };

  // If specific subjectId is passed, use getSubjectCalculationBreakdown directly
  if (subjectId != null) {
    const result = await getSubjectCalculationBreakdown({
      ...body,
      examinationSessionId,
      subjectId,
      teacherId,
    });
    return {
      teacher,
      ...result,
    };
  }

  // If no subjectId passed, find all subjects evaluated by this teacher in this session
  const examSession = await examResultRepository.findExaminationSession(
    examinationSessionId,
  );
  if (!examSession) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId,
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
    },
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: true,
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
      },
    ],
    order: [["examScheduleId", "ASC"]],
  });

  const examScheduleIds = schedules.map((s) => Number(s.examScheduleId));
  if (!examScheduleIds.length) {
    return {
      teacher,
      examinationSession: {
        examinationSessionId: Number(examSession.examinationSessionId),
        sessionName: examSession.sessionName,
        status: examSession.status,
      },
      totalSubjects: 0,
      subjects: [],
    };
  }

  const submittedSheets = await scoped(model.answerSheetQrModel).findAll({
    where: {
      examScheduleId: { [Op.in]: examScheduleIds },
      assignedToUser: teacherId,
      markingStatus: "submit",
      studentId: { [Op.ne]: null },
    },
    attributes: ["examScheduleId"],
    raw: true,
  });

  const distinctScheduleIds = [
    ...new Set(submittedSheets.map((s) => Number(s.examScheduleId))),
  ];

  const subjectsBreakdown = [];
  for (const sched of schedules) {
    const schedId = Number(sched.examScheduleId);
    if (!distinctScheduleIds.includes(schedId)) continue;

    try {
      const breakdown = await getSubjectCalculationBreakdown({
        examinationSessionId,
        subjectId: Number(sched.subjectId),
        examScheduleId: schedId,
        teacherId,
        page: body.page,
        limit: body.limit,
        search: body.search,
      });
      subjectsBreakdown.push(breakdown);
    } catch (err) {
      console.warn(
        `Failed to calculate Z-score for subjectId=${sched.subjectId}, teacherId=${teacherId}:`,
        err.message,
      );
    }
  }

  return {
    teacher,
    examinationSession: {
      examinationSessionId: Number(examSession.examinationSessionId),
      sessionName: examSession.sessionName,
      status: examSession.status,
    },
    totalSubjects: subjectsBreakdown.length,
    subjects: subjectsBreakdown,
  };
}

export async function getSubjectStudentsWithSubmittedAnswerSheets(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const subjectId = body.subjectId != null ? Number(body.subjectId) : null;
  const term = body.term != null ? Number(body.term) : null;
  const teacherIdFilter =
    body.teacherId != null
      ? Number(body.teacherId)
      : body.assignedToUserId != null
        ? Number(body.assignedToUserId)
        : null;

  if (!examinationSessionId) {
    const err = new Error("examinationSessionId is required.");
    err.statusCode = 400;
    throw err;
  }

  const examSession = await examResultRepository.findExaminationSession(
    examinationSessionId,
  );
  if (!examSession) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  const scheduleWhere = {
    examinationSessionId,
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (subjectId != null) {
    scheduleWhere.subjectId = subjectId;
  }
  if (term != null) {
    scheduleWhere.term = term;
  }

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: scheduleWhere,
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: true,
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
      },
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "batch", "sessionId"],
      },
    ],
    order: [["examScheduleId", "ASC"]],
  });

  if (subjectId != null && !schedules.length) {
    const err = new Error(
      `Exam schedule not found for examinationSessionId=${examinationSessionId}, subjectId=${subjectId}`,
    );
    err.statusCode = 404;
    throw err;
  }

  const examScheduleIds = schedules.map((s) => Number(s.examScheduleId));

  const answerSheetWhere = {
    examScheduleId: { [Op.in]: examScheduleIds },
    studentId: { [Op.ne]: null },
    markingStatus: "submit",
  };
  if (teacherIdFilter != null) {
    answerSheetWhere.assignedToUser = teacherIdFilter;
  }

  let answerSheets = [];
  if (examScheduleIds.length > 0) {
    answerSheets = await scoped(model.answerSheetQrModel).findAll({
      where: answerSheetWhere,
      attributes: [
        "id",
        "studentId",
        "examScheduleId",
        "markingStatus",
        "obtainedMarks",
        "evaluatedAt",
        "assignedToUser",
        "deadlineDate",
        "assignmentId",
      ],
      raw: true,
    });
  }

  const sheetsByScheduleId = new Map();
  for (const sheet of answerSheets) {
    const schedId = Number(sheet.examScheduleId);
    if (!sheetsByScheduleId.has(schedId)) {
      sheetsByScheduleId.set(schedId, []);
    }
    sheetsByScheduleId.get(schedId).push(sheet);
  }

  const studentIds = [...new Set(answerSheets.map((s) => Number(s.studentId)))];
  let studentMap = new Map();
  if (studentIds.length > 0) {
    const students = await scoped(model.studentModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: [
        "studentId",
        "batchId",
        "studyBatchId",
        "scholarNumber",
        "enrollNumber",
        "admissionNumber",
        [
          sequelize.fn(
            "TRIM",
            sequelize.fn(
              "CONCAT_WS",
              " ",
              sequelize.col("students.first_name"),
              sequelize.col("students.middle_name"),
              sequelize.col("students.last_name"),
            ),
          ),
          "studentName",
        ],
      ],
      raw: true,
    });
    studentMap = new Map(students.map((s) => [Number(s.studentId), s]));
  }

  const teacherIds = [
    ...new Set(
      answerSheets
        .map((s) => Number(s.assignedToUser || s.assigned_to_user))
        .filter((id) => Boolean(id) && !Number.isNaN(id)),
    ),
  ];
  let teacherMap = new Map();
  if (teacherIds.length > 0) {
    const teachers = await scoped(model.userModel).findAll({
      where: { userId: { [Op.in]: teacherIds } },
      attributes: ["userId", "userName", "email", "phone"],
      raw: true,
    });
    teacherMap = new Map(teachers.map((t) => [Number(t.userId), t]));
  }

  const assignmentIds = [
    ...new Set(
      answerSheets
        .map((s) => Number(s.assignmentId || s.assignment_id))
        .filter((id) => Boolean(id) && !Number.isNaN(id)),
    ),
  ];
  let assignmentMap = new Map();
  if (assignmentIds.length > 0) {
    const assignments = await scoped(
      model.answersheetEvalutionUserAssignmentModel,
    ).findAll({
      where: { assignmentId: { [Op.in]: assignmentIds } },
      attributes: ["assignmentId", "notes", "timestamp"],
      raw: true,
    });
    assignmentMap = new Map(
      assignments.map((a) => [Number(a.assignmentId), a]),
    );
  }

  const formatStudent = (sheet, schedule) => {
    const sId = Number(sheet.studentId || sheet.student_id);
    const st = studentMap.get(sId);
    const maximumMarks = toMoneyNumber(schedule.maximumMarks) || 100;
    const obtainedMarks =
      sheet.obtainedMarks == null ? null : toMoneyNumber(sheet.obtainedMarks);
    const percentage =
      obtainedMarks != null && maximumMarks > 0
        ? toMoneyNumber(
            decimalMultiply(decimalDivide(obtainedMarks, maximumMarks), 100),
          )
        : null;

    const tId = Number(sheet.assignedToUser || sheet.assigned_to_user) || null;
    const teacherUser = tId ? teacherMap.get(tId) : null;
    const asgId = Number(sheet.assignmentId || sheet.assignment_id) || null;
    const asg = asgId ? assignmentMap.get(asgId) : null;

    return {
      studentId: sId,
      studentName: st?.studentName || `Student ${sId}`,
      scholarNo: st?.scholarNumber || null,
      enrollNumber: st?.enrollNumber || null,
      batchId: st?.studyBatchId || st?.batchId || schedule.batchId || null,
      studyBatchId: st?.studyBatchId || st?.batchId || schedule.batchId || null,
      admissionBatchId: st?.batchId || null,
      answerSheetQrId: Number(sheet.id),
      markingStatus: sheet.markingStatus,
      obtainedMarks,
      maximumMarks,
      percentage,
      evaluatedAt: sheet.evaluatedAt,
      deadlineDate: sheet.deadlineDate || sheet.deadline_date || null,
      assignmentId: asgId,
      assignmentNotes: asg?.notes || null,
      assignedTeacher: teacherUser
        ? {
            teacherId: Number(teacherUser.userId),
            teacherName: teacherUser.userName,
            email: teacherUser.email,
            phone: teacherUser.phone || null,
          }
        : null,
    };
  };

  const groupStudentsByTeacher = (students) => {
    const teacherGroups = new Map();
    for (const st of students) {
      const tId = st.assignedTeacher?.teacherId || null;
      const key = tId != null ? String(tId) : "unassigned";

      if (!teacherGroups.has(key)) {
        teacherGroups.set(key, {
          teacherId: tId,
          teacherName: st.assignedTeacher?.teacherName || "Unassigned",
          email: st.assignedTeacher?.email || null,
          phone: st.assignedTeacher?.phone || null,
          evaluatedStudentsCount: 0,
          students: [],
        });
      }

      const group = teacherGroups.get(key);
      group.evaluatedStudentsCount += 1;
      group.students.push(st);
    }
    return Array.from(teacherGroups.values());
  };

  // Case 1: Specific subjectId requested
  if (subjectId != null) {
    const schedule = schedules[0];
    const sheets = sheetsByScheduleId.get(Number(schedule.examScheduleId)) || [];
    const maximumMarks = toMoneyNumber(schedule.maximumMarks) || 100;

    let studentsList = sheets.map((sheet) => formatStudent(sheet, schedule));

    if (body.search) {
      const termSearch = String(body.search).toLowerCase().trim();
      studentsList = studentsList.filter(
        (st) =>
          (st.studentName &&
            String(st.studentName).toLowerCase().includes(termSearch)) ||
          (st.scholarNo &&
            String(st.scholarNo).toLowerCase().includes(termSearch)) ||
          (st.enrollNumber &&
            String(st.enrollNumber).toLowerCase().includes(termSearch)) ||
          (st.assignedTeacher?.teacherName &&
            String(st.assignedTeacher.teacherName).toLowerCase().includes(termSearch)) ||
          (st.assignedTeacher?.email &&
            String(st.assignedTeacher.email).toLowerCase().includes(termSearch)),
      );
    }

    const total = studentsList.length;
    const isAll = body.limit === "all" || Number(body.limit) === -1;
    const page = isAll ? 1 : Math.max(1, Number(body.page) || 1);
    const limit = isAll
      ? total || 1
      : Math.max(1, Number(body.limit) || 10);
    const totalPages = Math.ceil(total / limit) || 1;
    const offset = (page - 1) * limit;
    const paginatedStudents = isAll
      ? studentsList
      : studentsList.slice(offset, offset + limit);

    const teachersList = groupStudentsByTeacher(studentsList);

    const calculations = await examResultRepository.findSubjectZScoreCalculations({
      examinationSessionId: Number(examSession.examinationSessionId),
      subjectId: Number(schedule.subjectId),
    });

    const subjectCalc = calculations.find((c) => c.calculationType === "SUBJECT");
    const isSubjectZScoreCalculated = Boolean(subjectCalc);

    const teacherCalcMap = new Map();
    for (const c of calculations) {
      if (c.calculationType === "TEACHER" && c.teacherId != null) {
        teacherCalcMap.set(Number(c.teacherId), c);
      }
    }
    const anyTeacherCalculated = teacherCalcMap.size > 0;

    const enhancedTeachersList = teachersList.map((t) => {
      const tId = t.teacherId != null ? Number(t.teacherId) : null;
      const tCalc = tId ? teacherCalcMap.get(tId) : null;
      const isCalculated = Boolean(tCalc);
      const isButtonDisabled = isSubjectZScoreCalculated || isCalculated;
      const disabledReason = isSubjectZScoreCalculated
        ? "Subject-wide Z-Score has already been calculated."
        : isCalculated
          ? "Z-Score for this teacher has already been calculated."
          : null;

      return {
        ...t,
        isZScoreCalculated: isCalculated,
        isButtonDisabled,
        disabledReason,
        calculatedAt: tCalc?.createdAt || null,
        classMean: tCalc?.classMean != null ? Number(tCalc.classMean) : null,
        standardDev: tCalc?.standardDev != null ? Number(tCalc.standardDev) : null,
        evaluatedCountInCalculation: tCalc?.evaluatedStudentsCount || null,
      };
    });

    const isSubjectButtonDisabled = isSubjectZScoreCalculated || anyTeacherCalculated;
    const subjectDisabledReason = isSubjectZScoreCalculated
      ? "Subject-wide Z-Score has already been calculated."
      : anyTeacherCalculated
        ? "Teacher-wise Z-Score calculation is in progress/completed."
        : null;

    const completedTeachersCount = enhancedTeachersList.filter((t) => t.isZScoreCalculated).length;
    const mode = isSubjectZScoreCalculated
      ? "SUBJECT"
      : anyTeacherCalculated
        ? "TEACHER"
        : "PENDING";

    return {
      examinationSession: {
        examinationSessionId: Number(examSession.examinationSessionId),
        sessionName: examSession.sessionName,
        status: examSession.status,
      },
      subject: {
        subjectId: Number(schedule.subjectId),
        subjectName: schedule.subjectSchedule?.subjectName,
        subjectCode: schedule.subjectSchedule?.subjectCode,
        term: schedule.term != null ? Number(schedule.term) : null,
        examScheduleId: Number(schedule.examScheduleId),
        maximumMarks,
        submittedStudentsCount: sheets.length,
        isSubjectZScoreCalculated,
        isSubjectButtonDisabled,
        disabledReason: subjectDisabledReason,
        calculatedAt: subjectCalc?.createdAt || null,
      },
      zScoreSummary: {
        mode,
        isSubjectZScoreCalculated,
        isSubjectButtonDisabled,
        totalTeachers: enhancedTeachersList.length,
        completedTeachersCount,
        pendingTeachersCount: Math.max(0, enhancedTeachersList.length - completedTeachersCount),
        calculatedAt: subjectCalc?.createdAt || null,
      },
      totalTeachers: enhancedTeachersList.length,
      teachers: enhancedTeachersList,
      totalStudents: total,
      students: paginatedStudents,
      pagination: {
        total,
        totalRecords: total,
        page,
        limit,
        totalPages,
      },
    };
  }

  // Case 2: No specific subjectId passed -> return only subjects with submitted answer sheets
  const allCalculations = await scoped(model.subjectZScoreCalculationModel).findAll({
    where: { examinationSessionId: Number(examSession.examinationSessionId) },
    raw: true,
  });
  const calcsBySubjectId = new Map();
  for (const c of allCalculations) {
    const sId = Number(c.subjectId);
    if (!calcsBySubjectId.has(sId)) calcsBySubjectId.set(sId, []);
    calcsBySubjectId.get(sId).push(c);
  }

  const subjectsWithSubmittedSheets = [];
  for (const schedule of schedules) {
    const sheets = sheetsByScheduleId.get(Number(schedule.examScheduleId)) || [];
    if (!sheets.length) continue; // Only subjects that have submitted answer sheets

    const maximumMarks = toMoneyNumber(schedule.maximumMarks) || 100;
    const students = sheets.map((sheet) => formatStudent(sheet, schedule));
    const teachersList = groupStudentsByTeacher(students);
    const subCalcs = calcsBySubjectId.get(Number(schedule.subjectId)) || [];
    const isSubjDone = subCalcs.some((c) => c.calculationType === "SUBJECT");
    const teacherDoneSet = new Set(
      subCalcs
        .filter((c) => c.calculationType === "TEACHER" && c.teacherId != null)
        .map((c) => Number(c.teacherId)),
    );

    const enhancedTeachers = teachersList.map((t) => {
      const isCalculated = t.teacherId != null && teacherDoneSet.has(Number(t.teacherId));
      return {
        ...t,
        isZScoreCalculated: isCalculated,
        isButtonDisabled: isSubjDone || isCalculated,
      };
    });

    subjectsWithSubmittedSheets.push({
      subjectId: Number(schedule.subjectId),
      subjectName: schedule.subjectSchedule?.subjectName,
      subjectCode: schedule.subjectSchedule?.subjectCode,
      term: schedule.term != null ? Number(schedule.term) : null,
      examScheduleId: Number(schedule.examScheduleId),
      maximumMarks,
      submittedStudentsCount: students.length,
      isSubjectZScoreCalculated: isSubjDone,
      isSubjectButtonDisabled: isSubjDone || teacherDoneSet.size > 0,
      totalTeachers: enhancedTeachers.length,
      teachers: enhancedTeachers,
      students,
    });
  }

  return {
    examinationSession: {
      examinationSessionId: Number(examSession.examinationSessionId),
      sessionName: examSession.sessionName,
      status: examSession.status,
    },
    totalSubjects: subjectsWithSubmittedSheets.length,
    subjects: subjectsWithSubmittedSheets,
  };
}

export async function resetSubjectZScoreCalculation(body) {
  const examinationSessionId = Number(body.examinationSessionId);
  const subjectId = Number(body.subjectId);
  const teacherId = body.teacherId != null ? Number(body.teacherId) : null;

  if (!examinationSessionId || !subjectId) {
    const err = new Error("examinationSessionId and subjectId are required.");
    err.statusCode = 400;
    throw err;
  }

  return await withAuditEvent(
    AUDIT_EVENTS.EXAM_RESULT_ZSCORE_RESET,
    async ({ transaction }) => {
      const deletedCount = await examResultRepository.deleteSubjectZScoreCalculation(
        {
          examinationSessionId,
          subjectId,
          teacherId,
        },
        transaction,
      );

      return {
        success: true,
        message: teacherId
          ? `Z-Score calculation reset for teacherId=${teacherId}`
          : "Z-Score calculation reset for subject",
        deletedCount,
      };
    },
  );
}


