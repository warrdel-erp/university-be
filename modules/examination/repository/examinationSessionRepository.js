import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { getAllocatedCapacityByExamScheduleIds } from "../../../utility/roomCapacity.js";
import { lookupStudentCount, buildTermCohortGroupKey } from "../../../utility/studentCount.js";
import * as studentCountRepository from "../../../modules/student/repository/studentCountRepository.js";
import { curriculumBatchTermScheduleInclude } from "../../../modules/academics/repository/curriculumBatchTermRepository.js";
import {
  QUESTION_STATUS,
  EXAM_SCHEDULE_STATUS,
  EXAM_SCHEDULE_ACTIVE_STATUSES,
  EXAM_SCHEDULE_INACTIVE_STATUSES,
} from "../../../constant.js";
import { decimalAdd, toIntegerNumber } from "../../../utility/decimalMoney.js";
import { resolveActiveAcademicYearContext } from "../../../utility/curriculumSubjectsByActiveYear.js";

const sessionInclude = [
  {
    model: model.examSetupTypeModel,
    as: "assessmentType",
    attributes: ["examSetupTypeId", "examName", "examCode", "examCategory", "managedBy"],
    required: false,
  },
  {
    model: model.examinationSessionTermModel,
    as: "examinationSessionTerms",
    attributes: [
      "examinationSessionTermId",
      "examinationSessionId",
      "courseId",
      "sessionId",
      "batchId",
      "term",
      "includeElectives",
      "remarks",
    ],
    required: false,
  },
];

export async function findExaminationSessionByAssessmentTypeId(assessmentTypeId, options = {}) {
  return scoped(model.examinationSessionModel).findOne({
    where: { assessmentTypeId: Number(assessmentTypeId) },
    transaction: options.transaction,
  });
}

export async function findExaminationSessionByAssessmentTypeIdExcludingId(assessmentTypeId, examinationSessionId, options = {}) {
  return scoped(model.examinationSessionModel).findOne({
    where: {
      assessmentTypeId: Number(assessmentTypeId),
      examinationSessionId: { [Op.ne]: Number(examinationSessionId) },
    },
    transaction: options.transaction,
  });
}

export async function createExaminationSession(sessionData, options = {}) {
  return scoped(model.examinationSessionModel).create(sessionData, options);
}

async function findExaminationSessionIdsByLifecycleStatus(
  lifecycleStatus,
  options = {},
) {
  if (lifecycleStatus === "running") {
    const rows = await scoped(model.examScheduleModel).findAll({
      where: {
        examDate: { [Op.ne]: null },
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      },
      attributes: ["examinationSessionId"],
      group: ["examinationSessionId"],
      raw: true,
      transaction: options.transaction,
    });
    const ids = [];
    for (const row of rows) {
      ids.push(Number(row.examinationSessionId));
    }
    return ids;
  }

  if (lifecycleStatus === "schedulingEvaluation") {
    const rows = await scoped(model.examScheduleModel).findAll({
      attributes: ["examinationSessionId"],
      include: [
        {
          model: model.answerSheetQrModel,
          as: "answerSheetQrs",
          attributes: [],
          required: true,
          where: buildScope(model.answerSheetQrModel),
        },
      ],
      group: ["examinationSessionId"],
      raw: true,
      transaction: options.transaction,
    });
    const ids = [];
    for (const row of rows) {
      ids.push(Number(row.examinationSessionId));
    }
    return ids;
  }

  if (lifecycleStatus === "result") {
    const rows = await scoped(model.studentResultModel).findAll({
      attributes: ["examinationSessionId"],
      group: ["examinationSessionId"],
      raw: true,
      transaction: options.transaction,
    });
    const ids = [];
    for (const row of rows) {
      ids.push(Number(row.examinationSessionId));
    }
    return ids;
  }

  return null;
}

export async function findAndCountExaminationSessions(
  { where, limit, offset, lifecycleStatus },
  options = {},
) {
  const sessionWhere = { ...where };

  if (lifecycleStatus) {
    const sessionIds = await findExaminationSessionIdsByLifecycleStatus(
      lifecycleStatus,
      options,
    );
    if (!sessionIds.length) {
      return { count: 0, rows: [] };
    }
    sessionWhere.examinationSessionId = { [Op.in]: sessionIds };
  }

  return scoped(model.examinationSessionModel).findAndCountAll({
    where: sessionWhere,
    include: sessionInclude,
    distinct: true,
    order: [["examinationSessionId", "DESC"]],
    limit,
    offset,
    transaction: options.transaction,
  });
}

export async function getExaminationSessionById(id, options = {}) {
  return scoped(model.examinationSessionModel).findOne({
    where: { examinationSessionId: Number(id) },
    include: sessionInclude,
    transaction: options.transaction,
  });
}

export async function findExaminationSessionAssessmentTypeById(id, options = {}) {
  return scoped(model.examinationSessionModel).findOne({
    where: { examinationSessionId: Number(id) },
    attributes: ["assessmentTypeId", "status"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function updateExaminationSession(id, updateData, options = {}) {
  return scoped(model.examinationSessionModel).update(updateData, {
    where: { examinationSessionId: Number(id) },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function deleteExaminationSession(id, options = {}) {
  return scoped(model.examinationSessionModel).destroy({
    where: { examinationSessionId: Number(id) },
    transaction: options.transaction,
    individualHooks: true,
  });
}

/**
 * Returns Map<examinationSessionId, { totalRows, activeTotal, activeByTermId }>
 * from `examination_session_student` so session student counts reflect
 * enrolled active students rather than the entire batch cohort.
 */
export async function findStudentCountsBySessionIds(
  examinationSessionIds = [],
  options = {},
) {
  const uniqueIds = [
    ...new Set(
      (examinationSessionIds || [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const result = new Map();
  if (!uniqueIds.length || !model.examinationSessionStudentModel?.findAll) {
    return result;
  }

  const rows = await scoped(model.examinationSessionStudentModel).findAll({
    where: { examinationSessionId: { [Op.in]: uniqueIds } },
    attributes: [
      "examinationSessionId",
      "examinationSessionTermId",
      "isActive",
      [fn("COUNT", fn("DISTINCT", col("student_id"))), "cnt"],
    ],
    group: ["examinationSessionId", "examinationSessionTermId", "isActive"],
    raw: true,
    transaction: options.transaction,
  });

  for (const row of rows || []) {
    const sid = Number(row.examinationSessionId);
    if (!sid) continue;
    let entry = result.get(sid);
    if (!entry) {
      entry = { totalRows: 0, activeTotal: 0, activeByTermId: new Map() };
      result.set(sid, entry);
    }
    const cnt = Number(row.cnt) || 0;
    entry.totalRows += cnt;
    if (row.isActive === true || row.isActive === 1) {
      entry.activeTotal += cnt;
      if (row.examinationSessionTermId != null) {
        const estId = Number(row.examinationSessionTermId);
        entry.activeByTermId.set(
          estId,
          (entry.activeByTermId.get(estId) || 0) + cnt,
        );
      }
    }
  }

  return result;
}

const DIRECT_DELETION_BLOCKER_CHECKS = [
  { modelKey: "studentResultModel", label: "student results" },
  { modelKey: "studentResultItemModel", label: "student marks or result items" },
  { modelKey: "subjectZScoreCalculationModel", label: "z-score calculations" },
  { modelKey: "examSessionAnswerSheetModel", label: "uploaded answer sheets" },
  { modelKey: "studentHallTicketModel", label: "hall tickets" },
  {
    modelKey: "examScheduleModel",
    label: "exam schedules",
    where: {
      [Op.or]: [
        { scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.UNSCHEDULED } },
        { examDate: { [Op.ne]: null } },
      ],
    },
  },
];

/**
 * Returns a Map<examinationSessionId, reason> for sessions that already have
 * operational or academic activity and therefore must not be deleted.
 */
export async function findDeletionBlockersBySessionIds(
  examinationSessionIds = [],
  options = {},
) {
  const uniqueIds = [
    ...new Set(
      (examinationSessionIds || [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const blockers = new Map();
  if (!uniqueIds.length) return blockers;

  const tx = options.transaction;
  const sessionWhere = { examinationSessionId: { [Op.in]: uniqueIds } };

  const directResults = await Promise.all(
    DIRECT_DELETION_BLOCKER_CHECKS.map(({ modelKey, where: extraWhere }) =>
      scoped(model[modelKey]).findAll({
        where: extraWhere ? { ...sessionWhere, ...extraWhere } : sessionWhere,
        attributes: ["examinationSessionId"],
        group: ["examinationSessionId"],
        raw: true,
        transaction: tx,
      }),
    ),
  );

  for (let i = 0; i < DIRECT_DELETION_BLOCKER_CHECKS.length; i++) {
    const { label } = DIRECT_DELETION_BLOCKER_CHECKS[i];
    for (const row of directResults[i] || []) {
      const sid = Number(row.examinationSessionId);
      if (sid && !blockers.has(sid)) {
        blockers.set(sid, label);
      }
    }
  }

  const remainingIds = uniqueIds.filter((sid) => !blockers.has(sid));
  if (!remainingIds.length) return blockers;

  const remainingWhere = { examinationSessionId: { [Op.in]: remainingIds } };
  const [eligibilityActionRows, slotRows] = await Promise.all([
    scoped(model.examinationSessionStudentModel).findAll({
      where: {
        ...remainingWhere,
        [Op.or]: [
          { approvedAt: { [Op.ne]: null } },
          { blockedAt: { [Op.ne]: null } },
          {
            temporaryRollNumber: {
              [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }],
            },
          },
        ],
      },
      attributes: ["examinationSessionId"],
      group: ["examinationSessionId"],
      raw: true,
      transaction: tx,
    }),
    scoped(model.examinationSessionSlotModel).findAll({
      where: remainingWhere,
      attributes: ["examinationSessionSlotId", "examinationSessionId"],
      raw: true,
      transaction: tx,
    }),
  ]);

  for (const row of eligibilityActionRows || []) {
    const sid = Number(row.examinationSessionId);
    if (sid && !blockers.has(sid)) {
      blockers.set(sid, "eligibility approvals or temporary roll numbers");
    }
  }

  const stillRemainingIds = remainingIds.filter((sid) => !blockers.has(sid));
  if (stillRemainingIds.length && model.examScheduleModel?.findAll) {
    const unscheduledRows = await scoped(model.examScheduleModel).findAll({
      where: { examinationSessionId: { [Op.in]: stillRemainingIds } },
      attributes: ["examScheduleId", "examinationSessionId"],
      raw: true,
      transaction: tx,
    });
    const scheduleIds = [];
    const sessionByScheduleId = new Map();
    for (const r of unscheduledRows || []) {
      const schId = Number(r.examScheduleId);
      const sid = Number(r.examinationSessionId);
      if (schId && sid) {
        scheduleIds.push(schId);
        sessionByScheduleId.set(schId, sid);
      }
    }
    if (scheduleIds.length) {
      const schedWhere = { examScheduleId: { [Op.in]: scheduleIds } };
      const [taRows, qpRows] = await Promise.all([
        model.teacherExamAssignmentModel?.findAll
          ? scoped(model.teacherExamAssignmentModel).findAll({
              where: schedWhere,
              attributes: ["examScheduleId"],
              group: ["examScheduleId"],
              raw: true,
              transaction: tx,
            })
          : [],
        model.questionPaperModel?.findAll
          ? scoped(model.questionPaperModel).findAll({
              where: schedWhere,
              attributes: ["examScheduleId"],
              group: ["examScheduleId"],
              raw: true,
              transaction: tx,
            })
          : [],
      ]);
      for (const row of taRows || []) {
        const sid = sessionByScheduleId.get(Number(row.examScheduleId));
        if (sid && !blockers.has(sid)) {
          blockers.set(sid, "teacher exam assignments");
        }
      }
      for (const row of qpRows || []) {
        const sid = sessionByScheduleId.get(Number(row.examScheduleId));
        if (sid && !blockers.has(sid)) {
          blockers.set(sid, "question papers");
        }
      }
    }
  }

  if (slotRows.length) {
    const sessionIdBySlotId = new Map();
    const slotIds = [];
    for (const slot of slotRows) {
      const slotId = Number(slot.examinationSessionSlotId);
      const sid = Number(slot.examinationSessionId);
      if (slotId && sid && !blockers.has(sid)) {
        sessionIdBySlotId.set(slotId, sid);
        slotIds.push(slotId);
      }
    }

    if (slotIds.length) {
      const slotWhere = { examinationSessionSlotId: { [Op.in]: slotIds } };
      const [invigilatorRows, bundleRows] = await Promise.all([
        scoped(model.examInvigilatorAssignmentModel).findAll({
          where: slotWhere,
          attributes: ["examinationSessionSlotId"],
          group: ["examinationSessionSlotId"],
          raw: true,
          transaction: tx,
        }),
        scoped(model.examRoomMaterialBundleModel).findAll({
          where: slotWhere,
          attributes: ["examinationSessionSlotId"],
          group: ["examinationSessionSlotId"],
          raw: true,
          transaction: tx,
        }),
      ]);

      for (const row of invigilatorRows || []) {
        const sid = sessionIdBySlotId.get(Number(row.examinationSessionSlotId));
        if (sid && !blockers.has(sid)) {
          blockers.set(sid, "invigilator assignments");
        }
      }
      for (const row of bundleRows || []) {
        const sid = sessionIdBySlotId.get(Number(row.examinationSessionSlotId));
        if (sid && !blockers.has(sid)) {
          blockers.set(sid, "exam room material bundles");
        }
      }
    }
  }

  return blockers;
}

export async function findSessionDeletionBlocker(
  examinationSessionId,
  options = {},
) {
  const sid = Number(examinationSessionId);
  if (!Number.isInteger(sid) || sid <= 0) return null;
  const blockers = await findDeletionBlockersBySessionIds([sid], options);
  return blockers.get(sid) || null;
}

/**
 * Cleans up auto-created setup records for an unused Draft examination session
 * before the session itself is deleted.
 */
export async function deleteDraftSessionSetupRecords(
  examinationSessionId,
  options = {},
) {
  const sid = Number(examinationSessionId);
  const tx = options.transaction;

  if (model.examinationSessionStudentSubjectModel?.destroy) {
    const essRows = model.examinationSessionStudentModel?.findAll
      ? await scoped(model.examinationSessionStudentModel).findAll({
          where: { examinationSessionId: sid },
          attributes: ["examinationSessionStudentId"],
          raw: true,
          transaction: tx,
        })
      : [];
    const essIds = (essRows || [])
      .map((r) => Number(r.examinationSessionStudentId))
      .filter(Boolean);
    if (essIds.length > 0) {
      await scoped(model.examinationSessionStudentSubjectModel).destroy({
        where: { examinationSessionStudentId: { [Op.in]: essIds } },
        transaction: tx,
        individualHooks: true,
      });
    }
  }

  if (model.examScheduleModel?.destroy) {
    await scoped(model.examScheduleModel).destroy({
      where: {
        examinationSessionId: sid,
        scheduledStatus: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
      },
      transaction: tx,
      individualHooks: true,
    });
  }

  await scoped(model.examinationSessionStudentModel).destroy({
    where: { examinationSessionId: sid },
    transaction: tx,
    individualHooks: true,
  });

  await deleteExaminationSessionTermsBySessionId(sid, { transaction: tx });

  await scoped(model.examinationSessionSlotModel).destroy({
    where: { examinationSessionId: sid },
    transaction: tx,
    individualHooks: true,
  });
}

export async function findClassSectionTermsByIds(classSectionTermIds, options = {}) {
  return model.classSectionTermModel.findAll({
    where: { classSectionTermId: { [Op.in]: classSectionTermIds } },
    attributes: ["classSectionTermId", "classSectionsId", "term"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function findClassSectionTermsByIdsWithSection(
  classSectionTermIds,
  options = {},
) {
  if (!classSectionTermIds.length) return [];
  return model.classSectionTermModel.findAll({
    where: { classSectionTermId: { [Op.in]: classSectionTermIds } },
    attributes: ["classSectionTermId", "classSectionsId", "term"],
    include: [
      {
        model: model.classSectionModel,
        as: "classSection",
        required: true,
        attributes: ["classSectionsId", "courseId", "sessionId", "academicYearId", "section"],
      },
    ],
    transaction: options.transaction,
  });
}

export async function findClassSectionTerms(where, options = {}) {
  return model.classSectionTermModel.findAll({
    where,
    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
    raw: true,
    transaction: options.transaction,
  });
}

export async function createExaminationSessionTerms(termData, options = {}) {
  if (!termData.length) return [];
  return scoped(model.examinationSessionTermModel).bulkCreate(termData, {
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function createExaminationSessionTerm(termData, options = {}) {
  return scoped(model.examinationSessionTermModel).create(termData, options);
}

export async function deleteExaminationSessionTermsBySessionId(examinationSessionId, options = {}) {
  return scoped(model.examinationSessionTermModel).destroy({
    where: { examinationSessionId: Number(examinationSessionId) },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function deleteExaminationSessionTermsByTerms(
  examinationSessionId,
  terms,
  options = {},
) {
  if (!terms.length) return 0;
  return scoped(model.examinationSessionTermModel).destroy({
    where: {
      examinationSessionId: Number(examinationSessionId),
      term: { [Op.in]: terms },
    },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function findExaminationSessionTermById(examinationSessionTermId, options = {}) {
  return scoped(model.examinationSessionTermModel).findOne({
    where: { examinationSessionTermId: Number(examinationSessionTermId) },
    attributes: [
      "examinationSessionTermId",
      "examinationSessionId",
      "courseId",
      "sessionId",
      "batchId",
      "term",
      "includeElectives",
      "remarks",
    ],
    transaction: options.transaction,
  });
}

/** True when any scheduled/cancelled exam or teacher/QP-linked schedule exists for this session + term. */
export async function hasExamSchedulesForTerm(
  examinationSessionId,
  term,
  options = {},
) {
  const baseWhere = {
    examinationSessionId: Number(examinationSessionId),
    term: Number(term),
  };
  if (options.batchId != null) {
    baseWhere.batchId = Number(options.batchId);
  }

  const activeCount = await scoped(model.examScheduleModel).count({
    where: {
      ...baseWhere,
      [Op.or]: [
        { scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.UNSCHEDULED } },
        { examDate: { [Op.ne]: null } },
      ],
    },
    transaction: options.transaction,
  });
  if (activeCount > 0) return true;

  if (
    model.examScheduleModel?.findAll &&
    (model.teacherExamAssignmentModel?.count || model.questionPaperModel?.count)
  ) {
    const unscheduledRows = await scoped(model.examScheduleModel).findAll({
      where: baseWhere,
      attributes: ["examScheduleId"],
      raw: true,
      transaction: options.transaction,
    });
    const scheduleIds = unscheduledRows.map((r) => Number(r.examScheduleId)).filter(Boolean);
    if (scheduleIds.length) {
      const linkWhere = { examScheduleId: { [Op.in]: scheduleIds } };
      const [taCount, qpCount] = await Promise.all([
        model.teacherExamAssignmentModel?.count
          ? scoped(model.teacherExamAssignmentModel).count({
              where: linkWhere,
              transaction: options.transaction,
            })
          : 0,
        model.questionPaperModel?.count
          ? scoped(model.questionPaperModel).count({
              where: linkWhere,
              transaction: options.transaction,
            })
          : 0,
      ]);
      if (taCount > 0 || qpCount > 0) return true;
    }
  }

  return false;
}

export async function deleteUnscheduledExamSchedulesForTerm(
  examinationSessionId,
  term,
  options = {},
) {
  if (!model.examScheduleModel?.destroy) return 0;
  const whereClause = {
    examinationSessionId: Number(examinationSessionId),
    term: Number(term),
    scheduledStatus: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
    examDate: null,
  };
  if (options.batchId != null) {
    whereClause.batchId = Number(options.batchId);
  }
  if (
    model.examinationSessionStudentSubjectModel?.destroy &&
    model.examScheduleModel?.findAll
  ) {
    const targetRows = await scoped(model.examScheduleModel).findAll({
      where: whereClause,
      attributes: ["examScheduleId"],
      raw: true,
      transaction: options.transaction,
    });
    const schedIds = (targetRows || [])
      .map((r) => Number(r.examScheduleId))
      .filter(Boolean);
    if (schedIds.length > 0) {
      await scoped(model.examinationSessionStudentSubjectModel).destroy({
        where: { examScheduleId: { [Op.in]: schedIds } },
        transaction: options.transaction,
        individualHooks: true,
      });
    }
  }
  return scoped(model.examScheduleModel).destroy({
    where: whereClause,
    transaction: options.transaction,
    individualHooks: true,
  });
}

/** Distinct courseIds that have class sections for the given term numbers in an academic year. */
export async function findDistinctCourseIdsByTerms(
  terms,
  academicYearId,
  options = {},
) {
  if (!terms.length || !academicYearId) return [];
  const rows = await model.classSectionTermModel.findAll({
    attributes: ["classSectionTermId"],
    where: { term: { [Op.in]: terms } },
    include: [
      {
        model: model.classSectionModel,
        as: "classSection",
        required: true,
        attributes: ["courseId"],
        where: { academicYearId: Number(academicYearId) },
      },
    ],
    transaction: options.transaction,
  });
  const courseIdSet = new Set();
  for (const row of rows) {
    courseIdSet.add(Number(row.classSection.courseId));
  }
  return [...courseIdSet];
}

export async function deleteExaminationSessionTerm(examinationSessionTermId, options = {}) {
  return model.examinationSessionTermModel.destroy({
    where: { examinationSessionTermId: Number(examinationSessionTermId) },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function findAssessmentPlanComponentsBySetupTypeId(examSetupTypeId, options = {}) {
  return scoped(model.assessmentPlanComponentModel).findAll({
    where: { examSetupTypeId: Number(examSetupTypeId) },
    attributes: ["assessmentPlanId"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function findAssessmentPlanComponentsByPlanIdsAndSetupType(
  planIds,
  examSetupTypeId,
  options = {},
) {
  if (!planIds?.length || !examSetupTypeId || !model.assessmentPlanComponentModel?.findAll) {
    return [];
  }
  return scoped(model.assessmentPlanComponentModel).findAll({
    where: {
      assessmentPlanId: { [Op.in]: planIds },
      examSetupTypeId: Number(examSetupTypeId),
    },
    attributes: ["assessmentPlanComponentId", "assessmentPlanId", "duration", "weightagePercentage"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function findAssessmentPlanComponentDurationBySetupTypeId(examSetupTypeId, options = {}) {
  const withDuration = await scoped(model.assessmentPlanComponentModel).findOne({
    where: {
      examSetupTypeId: Number(examSetupTypeId),
      duration: { [Op.ne]: null },
    },
    attributes: ["assessmentPlanComponentId", "duration", "weightagePercentage"],
    order: [["assessmentPlanComponentId", "DESC"]],
    raw: true,
    transaction: options.transaction,
  });
  if (withDuration) return withDuration;

  return scoped(model.assessmentPlanComponentModel).findOne({
    where: { examSetupTypeId: Number(examSetupTypeId) },
    attributes: ["assessmentPlanComponentId", "duration", "weightagePercentage"],
    order: [["assessmentPlanComponentId", "DESC"]],
    raw: true,
    transaction: options.transaction,
  });
}

export async function findAssessmentPlanSubjectMappings(where = {}, options = {}) {
  const rootWhere = {};
  const batchWhere = {};
  const sessionWhere = {};

  if (where.assessmentPlanId !== undefined) {
    rootWhere.assessmentPlanId = where.assessmentPlanId;
  }
  if (where.subjectId !== undefined) {
    rootWhere.subjectId = where.subjectId;
  }
  if (where.batchId !== undefined) {
    rootWhere.batchId = where.batchId;
  }
  if (where.curriculumSubjectTermMappingId !== undefined) {
    rootWhere.curriculumSubjectTermMappingId = where.curriculumSubjectTermMappingId;
  }
  if (where.sessionId !== undefined) {
    batchWhere.sessionId = where.sessionId;
  }
  if (where.courseId !== undefined) {
    sessionWhere.courseId = where.courseId;
  }

  return scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where: rootWhere,
    attributes: [
      "assessmentPlanSubjectMappingId",
      "assessmentPlanId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "subjectId",
      "subjectComponentMappingId",
    ],
    include: [
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch", "sessionId"],
        where: Object.keys(batchWhere).length > 0 ? batchWhere : undefined,
        required: Object.keys(batchWhere).length > 0,
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            where: Object.keys(sessionWhere).length > 0 ? sessionWhere : undefined,
            required: Object.keys(sessionWhere).length > 0,
          },
        ],
      },
      {
        model: model.curriculumSubjectTermMappingModel,
        as: "curriculumSubjectTermMapping",
        attributes: [
          "curriculumSubjectTermMappingId",
          "curriculumId",
          "subjectId",
          "term",
          "credit",
        ],
        required: false,
        include: [
          {
            model: model.curriculumModel,
            as: "curriculum",
            attributes: ["curriculumId", "name", "courseId"],
            required: false,
          },
          {
            model: model.subjectModel,
            as: "subject",
            attributes: ["subjectId", "subjectName", "subjectCode", "subjectType", "subjectCategory"],
            required: false,
          },
        ],
      },
      {
        model: model.assessmentPlanModel,
        as: "assessmentPlan",
        attributes: ["assessmentPlanId", "planName", "planCode", "batchId"],
        required: false,
      },
    ],
    transaction: options.transaction,
  });
}

export async function findAssessmentPlansByIds(planIds, options = {}) {
  if (!planIds.length) return [];
  return scoped(model.assessmentPlanModel).findAll({
    where: { assessmentPlanId: { [Op.in]: planIds } },
    attributes: [
      "assessmentPlanId",
      "batchId",
      "planName",
      "planCode",
    ],
    raw: true,
    transaction: options.transaction,
  });
}

/**
 * Curriculum subjects for courseId + term across every admission batch.
 * Path: curriculum → curriculum_batch_mapping → curriculum_subject_term_mapping
 */
export async function findCurriculumSubjectsByCourseAndTerm(
  courseId,
  term,
  options = {},
) {
  return model.curriculumSubjectTermMappingModel.findAll({
    attributes: [
      "curriculumSubjectTermMappingId",
      "curriculumId",
      "subjectId",
      "term",
      "credit",
    ],
    where: { term: Number(term) },
    include: [
      {
        model: model.curriculumModel,
        as: "curriculum",
        attributes: ["curriculumId", "name", "courseId"],
        required: true,
        where: {
          ...buildScope(model.curriculumModel),
          courseId: Number(courseId),
        },
        include: [
          {
            model: model.curriculumBatchMappingModel,
            as: "batchMappings",
            attributes: ["curriculumBatchMappingId", "batchId"],
            include: [
              {
                model: model.batchModel,
                as: "batch",
                attributes: ["batchId", "batch", "sessionId"],
                required: false,
              },
            ],
            required: true,
          },
        ],
      },
      {
        model: model.subjectModel,
        as: "subject",
        attributes: ["subjectId", "subjectName", "subjectCode"],
        required: true,
      },
    ],
    transaction: options.transaction,
  });
}


/**
 * SubjectIds that have assessment_plan_subject_mapping for courseId + sessionId (+ assessmentPlanIds).
 * Term is already enforced by the curriculum subject list passed in.
 */
export async function findMappedSubjectIdsForCourseSessionTerm(
  { courseId, sessionId, batchId, subjectIds, assessmentPlanIds },
  options = {},
) {
  if (!subjectIds.length) {
    return [];
  }

  const where = {
    subjectId: { [Op.in]: subjectIds },
  };
  if (batchId != null) {
    where.batchId = Number(batchId);
  }
  if (Array.isArray(assessmentPlanIds)) {
    const planIds = assessmentPlanIds.map(Number).filter(Boolean);
    if (!planIds.length) {
      return [];
    }
    where.assessmentPlanId = { [Op.in]: planIds };
  }

  const rows = await scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where,
    include:
      batchId != null
        ? []
        : [
          {
            model: model.batchModel,
            as: "batch",
            attributes: ["batchId", "sessionId"],
            where: sessionId ? { sessionId: Number(sessionId) } : undefined,
            required: Boolean(sessionId),
            include: [
              {
                model: model.sessionModel,
                as: "session",
                attributes: ["sessionId", "courseId"],
                where: courseId ? { courseId: Number(courseId) } : undefined,
                required: Boolean(courseId),
              },
            ],
          },
        ],
    attributes: ["subjectId"],
    transaction: options.transaction,
  });

  const mappedIds = [];
  const seen = new Set();
  for (const row of rows) {
    const subjectId = Number(row.subjectId);
    if (seen.has(subjectId)) continue;
    seen.add(subjectId);
    mappedIds.push(subjectId);
  }
  return mappedIds;
}

export async function findAssessmentPlanSubjectMappingsWithSession(where, options = {}) {
  return findAssessmentPlanSubjectMappings(where, options);
}

export async function findSubjects(where, options = {}) {
  return scoped(model.subjectModel).findAll({
    where,
    attributes: ["subjectId", "subjectName", "subjectCode", "subjectType", "subjectCategory", "courseId"],
    include: [
      {
        model: model.courseModel,
        as: "course",
        attributes: ["termType"],
      }
    ],
    raw: true,
    nest: true,
    transaction: options.transaction,
  });
}

export async function findExamSchedulesForSessionSync(examinationSessionId, options = {}) {
  if (!model.examScheduleModel?.findAll) return [];
  return scoped(model.examScheduleModel).findAll({
    where: { examinationSessionId: Number(examinationSessionId) },
    attributes: [
      "examScheduleId",
      "examinationSessionId",
      "assessmentPlanSubjectMappingId",
      "subjectId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "term",
      "scheduledStatus",
      "examDate",
      "duration",
      "maximumMarks",
      "type",
    ],
    raw: true,
    transaction: options.transaction,
  });
}

export async function bulkCreateExamSchedules(rows, options = {}) {
  if (!rows?.length || !model.examScheduleModel?.bulkCreate) return [];
  return scoped(model.examScheduleModel).bulkCreate(rows, {
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function updateExamScheduleFieldsById(examScheduleId, patch, options = {}) {
  if (!model.examScheduleModel?.update) return [0];
  return scoped(model.examScheduleModel).update(patch, {
    where: { examScheduleId: Number(examScheduleId) },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function findActiveScheduleSubjectIdsBySessionIds(
  examinationSessionIds = [],
  options = {},
) {
  const uniqueIds = [
    ...new Set(
      (examinationSessionIds || [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const result = new Map();
  if (!uniqueIds.length || !model.examScheduleModel?.findAll) {
    return result;
  }

  const rows = await scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: { [Op.in]: uniqueIds },
      scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.CANCEL },
    },
    attributes: ["examinationSessionId", "subjectId", "batchId", "term"],
    raw: true,
    transaction: options.transaction,
  });

  for (const row of rows || []) {
    const sid = Number(row.examinationSessionId);
    const subjId = Number(row.subjectId);
    const term = row.term != null ? Number(row.term) : null;
    const batchId = row.batchId != null ? Number(row.batchId) : 0;
    if (!sid || !subjId || term == null) continue;

    if (!result.has(sid)) {
      result.set(sid, new Map());
    }
    const byKey = result.get(sid);
    for (const key of [`${batchId}_${term}`, `term_${term}`]) {
      if (!byKey.has(key)) byKey.set(key, new Set());
      byKey.get(key).add(subjId);
    }
  }

  return result;
}

export async function findProtectedExamScheduleIds(
  examScheduleIds = [],
  options = {},
) {
  const cleanIds = [
    ...new Set(
      (examScheduleIds || [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const protectedSet = new Set();
  if (!cleanIds.length) return protectedSet;

  const tx = options.transaction;
  const where = { examScheduleId: { [Op.in]: cleanIds } };
  const checks = [
    model.teacherExamAssignmentModel,
    model.questionPaperModel,
    model.examScheduleRoomCapacityModel,
    model.answerSheetQrModel,
    model.examAttendanceModel,
  ];

  const rowsList = await Promise.all(
    checks.map((m) =>
      m?.findAll
        ? scoped(m).findAll({
            where,
            attributes: ["examScheduleId"],
            group: ["examScheduleId"],
            raw: true,
            transaction: tx,
          })
        : [],
    ),
  );

  for (const rows of rowsList) {
    for (const row of rows || []) {
      const id = Number(row.examScheduleId);
      if (id) protectedSet.add(id);
    }
  }

  return protectedSet;
}

export async function deleteExamSchedulesAndMappingsByIds(
  examScheduleIds = [],
  options = {},
) {
  const cleanIds = [
    ...new Set(
      (examScheduleIds || [])
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  if (!cleanIds.length) return 0;

  const tx = options.transaction;
  if (model.examinationSessionStudentSubjectModel?.destroy) {
    await scoped(model.examinationSessionStudentSubjectModel).destroy({
      where: { examScheduleId: { [Op.in]: cleanIds } },
      transaction: tx,
    });
  }

  if (!model.examScheduleModel?.destroy) return 0;
  return scoped(model.examScheduleModel).destroy({
    where: { examScheduleId: { [Op.in]: cleanIds } },
    transaction: tx,
  });
}

export async function findExamSchedulesBySubjects(examinationSessionId, subjectIds, options = {}) {
  if (!subjectIds || subjectIds.length === 0) return [];
  const whereClause = {
    examinationSessionId: Number(examinationSessionId),
    subjectId: { [Op.in]: subjectIds }
  };
  if (options.date) {
    whereClause.examDate = options.date;
  }
  return scoped(model.examScheduleModel).findAll({
    where: whereClause,
    attributes: [
      "examScheduleId",
      "subjectId",
      "batchId",
      "examDate",
      "examTime",
      "type",
      "duration",
      "maximumMarks",
      "examinationSessionSlotId",
      "term",
      "curriculumSubjectTermMappingId",
      "assessmentPlanSubjectMappingId",
      "published",
      "scheduledStatus",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["courseId"],
      },
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "sessionId", "batch"],
      },
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        attributes: ["slotNumber", "startTime", "endTime", "durationMinutes"],
      }
    ],
    order: [["examScheduleId", "DESC"]],
    transaction: options.transaction,
  });
}

/** Sum allocated capacity per examScheduleId (DB-level GROUP BY). */
export async function findRoomCapacitiesByExamSchedules(examScheduleIds, options = {}) {
  return getAllocatedCapacityByExamScheduleIds(examScheduleIds, options);
}

export async function findTeacherAssignmentsByExamSchedules(examScheduleIds, options = {}) {
  if (!examScheduleIds.length) return [];
  return scoped(model.teacherExamAssignmentModel).findAll({
    where: { examScheduleId: { [Op.in]: examScheduleIds } },
    attributes: ["teacherExamAssignmentId", "examScheduleId", "createdAt", "deadline"],
    include: [
      {
        model: model.employeeModel,
        as: "teacherEmployee",
        attributes: ["employeeId", "userId", "employeeCode"],
        required: true,
        include: [
          {
            model: model.userModel,
            as: "user",
            attributes: ["userId", "userName", "email", "phone"],
          }
        ]
      }
    ],
    transaction: options.transaction,
  });
}

export async function findQuestionPapersByExamSchedules(examScheduleIds, options = {}) {
  if (!examScheduleIds.length) return [];
  return scoped(model.questionPaperModel).findAll({
    where: {
      examScheduleId: { [Op.in]: examScheduleIds },
      status: { [Op.ne]: "Draft" },
    },
    attributes: ["id", "name", "examScheduleId", "createdBy", "updatedBy", "status", "finalApproval", "createdAt", "updatedAt"],
    include: [
      {
        model: model.userModel,
        as: "updater",
        attributes: ["userId", "userName"],
        required: false,
      }
    ],
    transaction: options.transaction,
  });
}

export async function findCoursesByIds(courseIds, options = {}) {
  return scoped(model.courseModel).findAll({
    where: { courseId: { [Op.in]: courseIds } },
    attributes: ["courseId", "courseName", "courseCode", "courseDuration", "termType", "totalTerms"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function findSessionsByIds(sessionIds, options = {}) {
  return scoped(model.sessionModel).findAll({
    where: { sessionId: { [Op.in]: sessionIds } },
    attributes: ["sessionId", "sessionName"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function findClassSections(where, options = {}) {
  return scoped(model.classSectionModel).findAll({
    where,
    attributes: ["classSectionsId", "courseId"],
    raw: true,
    transaction: options.transaction,
  });
}

export async function countStudentClassSectionHistory(where, options = {}) {
  return model.studentClassSectionsHistoryModel.count({
    where,
    transaction: options.transaction,
  });
}

export async function findExaminationSessionSlots(examinationSessionId, options = {}) {
  return scoped(model.examinationSessionSlotModel).findAll({
    where: { examinationSessionId: Number(examinationSessionId) },
    attributes: ["examinationSessionSlotId", "slotNumber", "startTime", "endTime", "durationMinutes"],
    order: [["slotNumber", "ASC"]],
    transaction: options.transaction,
    raw: true,
  });
}

export async function findExamSchedulesBySlotIds(slotIds, options = {}) {
  return scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionSlotId: { [Op.in]: slotIds },
    },
    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "subjectName", "subjectCode"],
      },
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        attributes: ["examinationSessionSlotId", "slotNumber", "startTime", "endTime", "durationMinutes"],
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            attributes: ["classRoomSectionId", "roomNumber"],
          },
        ],
      },
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["courseId"],
      },
    ],
    order: [
      ["examDate", "ASC"],
      [{ model: model.examinationSessionSlotModel, as: "examinationSessionSlot" }, "slotNumber", "ASC"],
      ["examTime", "ASC"],
    ],
    transaction: options.transaction,
  });
}

function buildTermOverlapWhere(terms) {
  if (!Array.isArray(terms) || terms.length === 0) return null;

  const conditions = terms.map((item) => {
    if (typeof item === "number" || typeof item === "string") {
      return { term: Number(item) };
    }
    const cond = { term: Number(item.term) };
    if (item.courseId != null) cond.courseId = Number(item.courseId);
    if (item.sessionId != null) cond.sessionId = Number(item.sessionId);
    if (item.batchId != null) cond.batchId = Number(item.batchId);
    return cond;
  });

  return conditions.length === 1 ? conditions[0] : { [Op.or]: conditions };
}

export async function findOverlapTermForAssessmentType(assessmentTypeId, terms, options = {}) {
  const whereClause = buildTermOverlapWhere(terms);
  if (!whereClause) return null;

  return scoped(model.examinationSessionTermModel).findOne({
    where: whereClause,
    include: [
      {
        model: model.examinationSessionModel,
        as: "examinationSession",
        where: { assessmentTypeId: Number(assessmentTypeId) },
        required: true,
      },
    ],
    transaction: options.transaction,
  });
}

export async function findOverlapTermForAssessmentTypeExcludingSession(assessmentTypeId, sessionId, terms, options = {}) {
  const whereClause = buildTermOverlapWhere(terms);
  if (!whereClause) return null;

  return scoped(model.examinationSessionTermModel).findOne({
    where: whereClause,
    include: [
      {
        model: model.examinationSessionModel,
        as: "examinationSession",
        where: {
          assessmentTypeId: Number(assessmentTypeId),
          examinationSessionId: { [Op.ne]: Number(sessionId) },
        },
        required: true,
      },
    ],
    transaction: options.transaction,
  });
}

export async function findExaminationSessionTerms(examinationSessionId, options = {}) {
  return scoped(model.examinationSessionTermModel).findAll({
    where: { examinationSessionId: Number(examinationSessionId) },
    attributes: [
      "examinationSessionTermId",
      "examinationSessionId",
      "courseId",
      "sessionId",
      "batchId",
      "term",
      "includeElectives",
      "remarks",
    ],
    transaction: options.transaction,
  });
}

export async function findExaminationSessionTermsBySessionIds(
  examinationSessionIds,
  options = {},
) {
  if (!examinationSessionIds.length) return [];
  return scoped(model.examinationSessionTermModel).findAll({
    where: { examinationSessionId: { [Op.in]: examinationSessionIds } },
    attributes: [
      "examinationSessionTermId",
      "examinationSessionId",
      "courseId",
      "sessionId",
      "batchId",
      "term",
      "includeElectives",
      "remarks",
    ],
    transaction: options.transaction,
  });
}

/**
 * Assumption: dashboard metrics only include exam_schedule rows that match
 * examination_session_term (courseId + sessionId + term). Used by SKU count APIs only.
 */
function buildExamScheduleTermScopeOr(
  terms,
  { includeExaminationSessionId = false } = {},
) {
  const orConditions = [];
  for (const termRow of terms) {
    const clause = {
      term: Number(termRow.term),
    };
    if (includeExaminationSessionId && termRow.examinationSessionId != null) {
      clause.examinationSessionId = Number(termRow.examinationSessionId);
    }
    if (termRow.batchId != null) {
      clause.batchId = Number(termRow.batchId);
    } else if (termRow.sessionId != null) {
      clause["$batch.session_id$"] = Number(termRow.sessionId);
    }
    if (termRow.courseId != null) {
      clause["$subjectSchedule.course_id$"] = Number(termRow.courseId);
    }
    orConditions.push(clause);
  }
  return orConditions;
}

export async function findSchedulesForSkuStats(examinationSessionId, options = {}) {
  return scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      ...(options.includeUnscheduled
        ? {}
        : {
            examDate: { [Op.ne]: null },
            scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
          }),
    },
    attributes: [
      "examScheduleId",
      "examDate",
      "examinationSessionSlotId",
      "term",
      "batchId",
      "curriculumSubjectTermMappingId",
      "assessmentPlanSubjectMappingId",
      "published",
      "scheduledStatus",
      "subjectId",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: false,
        attributes: ["subjectId", "courseId"],
      },
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "sessionId", "batch"],
      },
    ],
    transaction: options.transaction,
  });
}

/** All exam schedules for a session, ordered by date then time. */
export async function findExamSchedulesForTimeline(
  examinationSessionId,
  options = {},
) {
  return scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      examDate: { [Op.ne]: null },
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
    },
    attributes: [
      "examScheduleId",
      "examDate",
      "examTime",
      "duration",
      "term",
      "batchId",
      "subjectId",
      "curriculumSubjectTermMappingId",
      "assessmentPlanSubjectMappingId",
      "examinationSessionSlotId",
      "published",
      "scheduledStatus",
      "type",
      "maximumMarks",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: false,
        attributes: [
          "subjectId",
          "subjectName",
          "subjectCode",
          "courseId",
        ],
      },
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "sessionId", "batch"],
      },
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        required: false,
        attributes: [
          "examinationSessionSlotId",
          "slotNumber",
          "startTime",
          "endTime",
          "durationMinutes",
        ],
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        required: false,
        attributes: [
          "examScheduleRoomCapacityId",
          "capacity",
          "classRoomSectionId",
          "status",
        ],
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            required: false,
            attributes: ["classRoomSectionId", "roomNumber"],
          },
        ],
      },
    ],
    order: [
      ["examDate", "ASC"],
      ["examTime", "ASC"],
      ["examScheduleId", "ASC"],
    ],
    transaction: options.transaction,
  });
}

export async function publishExamSchedulesByIds(examScheduleIds, userId, options = {}) {
  if (!examScheduleIds.length) return 0;
  const [affected] = await scoped(model.examScheduleModel).update(
    { published: true, updatedBy: userId },
    {
      where: { examScheduleId: { [Op.in]: examScheduleIds } },
      transaction: options.transaction,
      individualHooks: true,
    },
  );
  return affected;
}

export async function findQuestionPapersCountForSchedules(examScheduleIds, options = {}) {
  if (!examScheduleIds.length) return { total: 0, approved: 0 };

  const whereBase = {
    examScheduleId: { [Op.in]: examScheduleIds },
    status: { [Op.ne]: QUESTION_STATUS.DRAFT },
  };
  const [total, approved] = await Promise.all([
    scoped(model.questionPaperModel).count({
      where: whereBase,
      transaction: options.transaction,
    }),
    scoped(model.questionPaperModel).count({
      where: {
        ...whereBase,
        [Op.or]: [
          { finalApproval: QUESTION_STATUS.APPROVED },
          { status: QUESTION_STATUS.APPROVED },
        ],
      },
      transaction: options.transaction,
    }),
  ]);

  return { total, approved };
}

export async function countHallTicketsBySession(examinationSessionId, options = {}) {
  const where = { examinationSessionId: Number(examinationSessionId) };
  if (options.publishedOnly === true) {
    where.isPublished = true;
  }
  return scoped(model.studentHallTicketModel).count({
    where,
    transaction: options.transaction,
  });
}

export async function countBundlesByDatesAndSlots(uniqueDates, uniqueSlotIds, options = {}) {
  if (!uniqueDates.length || !uniqueSlotIds.length) {
    return { total: 0, received: 0 };
  }

  const baseWhere = {
    examDate: { [Op.in]: uniqueDates },
    examinationSessionSlotId: { [Op.in]: uniqueSlotIds },
  };

  const [total, received] = await Promise.all([
    scoped(model.examRoomMaterialBundleModel).count({
      where: baseWhere,
      transaction: options.transaction,
    }),
    scoped(model.examRoomMaterialBundleModel).count({
      where: { ...baseWhere, status: "RECEIVED" },
      transaction: options.transaction,
    }),
  ]);

  return { total, received };
}

/**
 * Invigilator coverage for session schedules.
 * total    = distinct room + date + slot from exam_schedule_room_capacity
 * assigned = those units with at least one invigilator assignment
 */
export async function countInvigilatorStatsForSchedules(examScheduleIds, options = {}) {
  if (!examScheduleIds.length) {
    return { total: 0, assigned: 0 };
  }

  const roomRows = await scoped(model.examScheduleRoomCapacityModel).findAll({
    where: { examScheduleId: { [Op.in]: examScheduleIds } },
    attributes: ["classRoomSectionId"],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: ["examDate", "examinationSessionSlotId"],
        where: buildScope(model.examScheduleModel),
      },
    ],
    transaction: options.transaction,
  });

  const roomUnitKeys = new Set();
  const dates = [];
  const slotIds = [];
  const roomIds = [];
  const dateSeen = new Set();
  const slotSeen = new Set();
  const roomSeen = new Set();

  for (const row of roomRows) {
    const examDate = row.examSchedule.examDate;
    const examinationSessionSlotId = row.examSchedule.examinationSessionSlotId;
    const classRoomSectionId = row.classRoomSectionId;
    const key = `${examDate}|${examinationSessionSlotId}|${classRoomSectionId}`;

    if (!roomUnitKeys.has(key)) {
      roomUnitKeys.add(key);
    }
    if (!dateSeen.has(examDate)) {
      dateSeen.add(examDate);
      dates.push(examDate);
    }
    if (!slotSeen.has(examinationSessionSlotId)) {
      slotSeen.add(examinationSessionSlotId);
      slotIds.push(examinationSessionSlotId);
    }
    if (!roomSeen.has(classRoomSectionId)) {
      roomSeen.add(classRoomSectionId);
      roomIds.push(classRoomSectionId);
    }
  }

  if (roomUnitKeys.size === 0) {
    return { total: 0, assigned: 0 };
  }

  const assignmentRows = await scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      examDate: { [Op.in]: dates },
      examinationSessionSlotId: { [Op.in]: slotIds },
      classRoomSectionId: { [Op.in]: roomIds },
    },
    attributes: ["examDate", "examinationSessionSlotId", "classRoomSectionId"],
    transaction: options.transaction,
  });

  const assignedKeys = new Set();
  for (const row of assignmentRows) {
    const key = `${row.examDate}|${row.examinationSessionSlotId}|${row.classRoomSectionId}`;
    if (roomUnitKeys.has(key)) {
      assignedKeys.add(key);
    }
  }

  return {
    total: roomUnitKeys.size,
    assigned: assignedKeys.size,
  };
}

/**
 * Answer sheets mapped to a student for schedules in this examination session.
 * total   = studentId IS NOT NULL
 * scanned = those with fileUploadId (s3 file) set
 * submit  = those with markingStatus submit
 */
export async function countAnswerSheetScanStatsBySession(
  examinationSessionId,
  options = {},
) {
  const examScheduleInclude = {
    model: model.examScheduleModel,
    as: "examSchedule",
    required: true,
    attributes: [],
    where: {
      examinationSessionId: Number(examinationSessionId),
      ...buildScope(model.examScheduleModel),
    },
  };

  const mappedWhere = {
    studentId: { [Op.ne]: null },
    examScheduleId: { [Op.ne]: null },
  };

  const [total, scanned, submit] = await Promise.all([
    scoped(model.answerSheetQrModel).count({
      where: mappedWhere,
      include: [examScheduleInclude],
      distinct: true,
      col: "id",
      transaction: options.transaction,
    }),
    scoped(model.answerSheetQrModel).count({
      where: {
        ...mappedWhere,
        fileUploadId: { [Op.ne]: null },
      },
      include: [examScheduleInclude],
      distinct: true,
      col: "id",
      transaction: options.transaction,
    }),
    scoped(model.answerSheetQrModel).count({
      where: {
        ...mappedWhere,
        markingStatus: "submit",
      },
      include: [examScheduleInclude],
      distinct: true,
      col: "id",
      transaction: options.transaction,
    }),
  ]);

  return {
    total: Number(total) || 0,
    scanned: Number(scanned) || 0,
    submit: Number(submit) || 0,
  };
}

export async function countSeatsByExamScheduleIds(examScheduleIds, options = {}) {
  if (!examScheduleIds.length) return new Map();

  const rows = await model.studentExamSeatModel.findAll({
    attributes: [
      [col("roomCapacity.exam_schedule_id"), "examScheduleId"],
      [fn("COUNT", col("student_exam_seat_id")), "seatCount"],
    ],
    include: [
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacity",
        required: true,
        attributes: [],
        where: { examScheduleId: { [Op.in]: examScheduleIds } },
      },
    ],
    group: ["roomCapacity.exam_schedule_id"],
    raw: true,
    transaction: options.transaction,
  });

  const map = new Map();
  for (const row of rows) {
    map.set(Number(row.examScheduleId), Number(row.seatCount) || 0);
  }
  return map;
}

export async function countAttendanceByExamScheduleIds(
  examScheduleIds,
  options = {},
) {
  if (!examScheduleIds.length) return new Map();

  const rows = await scoped(model.examAttendanceModel).findAll({
    where: { examScheduleId: { [Op.in]: examScheduleIds } },
    attributes: [
      "examScheduleId",
      "attendanceStatus",
      [fn("COUNT", col("exam_attendance_id")), "count"],
    ],
    group: ["examScheduleId", "attendanceStatus"],
    raw: true,
    transaction: options.transaction,
  });

  const map = new Map();
  for (const scheduleId of examScheduleIds) {
    map.set(Number(scheduleId), { present: 0, absent: 0, pending: 0, total: 0 });
  }

  for (const row of rows) {
    const scheduleId = Number(row.examScheduleId);
    const entry = map.get(scheduleId);
    const count = Number(row.count) || 0;
    entry.total += count;
    if (row.attendanceStatus === "PRESENT") {
      entry.present += count;
    } else if (row.attendanceStatus === "ABSENT") {
      entry.absent += count;
    } else {
      entry.pending += count;
    }
  }

  return map;
}

export async function countAnswerSheetStatsByExamScheduleIds(
  examScheduleIds,
  options = {},
) {
  if (!examScheduleIds.length) return new Map();

  const [studentRows, scannedRows, markedRows] = await Promise.all([
    scoped(model.answerSheetQrModel).findAll({
      where: {
        examScheduleId: { [Op.in]: examScheduleIds },
        studentId: { [Op.ne]: null },
      },
      attributes: ["examScheduleId", [fn("COUNT", col("id")), "count"]],
      group: ["examScheduleId"],
      raw: true,
      transaction: options.transaction,
    }),
    scoped(model.answerSheetQrModel).findAll({
      where: {
        examScheduleId: { [Op.in]: examScheduleIds },
        studentId: { [Op.ne]: null },
        fileUploadId: { [Op.ne]: null },
      },
      attributes: ["examScheduleId", [fn("COUNT", col("id")), "count"]],
      group: ["examScheduleId"],
      raw: true,
      transaction: options.transaction,
    }),
    scoped(model.answerSheetQrModel).findAll({
      where: {
        examScheduleId: { [Op.in]: examScheduleIds },
        studentId: { [Op.ne]: null },
        [Op.or]: [
          { markingStatus: "submit" },
          { evaluatedAt: { [Op.ne]: null } },
        ],
      },
      attributes: ["examScheduleId", [fn("COUNT", col("id")), "count"]],
      group: ["examScheduleId"],
      raw: true,
      transaction: options.transaction,
    }),
  ]);

  const map = new Map();
  for (const scheduleId of examScheduleIds) {
    map.set(Number(scheduleId), {
      students: 0,
      scanned: 0,
      marked: 0,
    });
  }

  for (const row of studentRows) {
    map.get(Number(row.examScheduleId)).students = Number(row.count) || 0;
  }
  for (const row of scannedRows) {
    map.get(Number(row.examScheduleId)).scanned = Number(row.count) || 0;
  }
  for (const row of markedRows) {
    map.get(Number(row.examScheduleId)).marked = Number(row.count) || 0;
  }

  return map;
}

const BUNDLE_READY_OR_LATER = [
  "READY",
  "ISSUED",
  "RECEIVED",
  "VERIFIED",
  "CLOSED",
];

/**
 * Per examSchedule: room count vs bundles at READY or later
 * (matched by examDate + slot + classRoomSectionId).
 */
export async function countRoomBundleReadyByExamScheduleIds(
  examScheduleIds,
  options = {},
) {
  if (!examScheduleIds.length) return new Map();

  const roomRows = await scoped(model.examScheduleRoomCapacityModel).findAll({
    where: { examScheduleId: { [Op.in]: examScheduleIds } },
    attributes: ["examScheduleId", "classRoomSectionId"],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: ["examDate", "examinationSessionSlotId"],
        where: buildScope(model.examScheduleModel),
      },
    ],
    transaction: options.transaction,
  });

  const map = new Map();
  for (const scheduleId of examScheduleIds) {
    map.set(Number(scheduleId), {
      rooms: 0,
      bundlesReady: 0,
      invigilatorsAssigned: 0,
      roomKeys: [],
    });
  }

  const dates = [];
  const slotIds = [];
  const roomIds = [];
  const dateSeen = new Set();
  const slotSeen = new Set();
  const roomSeen = new Set();

  for (const row of roomRows) {
    const scheduleId = Number(row.examScheduleId);
    const entry = map.get(scheduleId);
    if (!entry) {
      continue;
    }

    const examDate = row.examSchedule.examDate;
    const examinationSessionSlotId = row.examSchedule.examinationSessionSlotId;
    const classRoomSectionId = row.classRoomSectionId;
    const key = `${examDate}|${examinationSessionSlotId}|${classRoomSectionId}`;

    entry.rooms += 1;
    entry.roomKeys.push(key);

    if (!dateSeen.has(examDate)) {
      dateSeen.add(examDate);
      dates.push(examDate);
    }
    if (!slotSeen.has(examinationSessionSlotId)) {
      slotSeen.add(examinationSessionSlotId);
      slotIds.push(examinationSessionSlotId);
    }
    if (!roomSeen.has(classRoomSectionId)) {
      roomSeen.add(classRoomSectionId);
      roomIds.push(classRoomSectionId);
    }
  }

  if (!dates.length || !slotIds.length || !roomIds.length) {
    for (const [, entry] of map) {
      delete entry.roomKeys;
    }
    return map;
  }

  const [bundles, assignments] = await Promise.all([
    scoped(model.examRoomMaterialBundleModel).findAll({
      where: {
        examDate: { [Op.in]: dates },
        examinationSessionSlotId: { [Op.in]: slotIds },
        classRoomSectionId: { [Op.in]: roomIds },
        status: { [Op.in]: BUNDLE_READY_OR_LATER },
      },
      attributes: [
        "examDate",
        "examinationSessionSlotId",
        "classRoomSectionId",
      ],
      transaction: options.transaction,
    }),
    scoped(model.examInvigilatorAssignmentModel).findAll({
      where: {
        examDate: { [Op.in]: dates },
        examinationSessionSlotId: { [Op.in]: slotIds },
        classRoomSectionId: { [Op.in]: roomIds },
      },
      attributes: [
        "examDate",
        "examinationSessionSlotId",
        "classRoomSectionId",
      ],
      transaction: options.transaction,
    }),
  ]);

  const readyKeys = new Set();
  for (const bundle of bundles) {
    readyKeys.add(
      `${bundle.examDate}|${bundle.examinationSessionSlotId}|${bundle.classRoomSectionId}`,
    );
  }

  const assignedKeys = new Set();
  for (const assignment of assignments) {
    assignedKeys.add(
      `${assignment.examDate}|${assignment.examinationSessionSlotId}|${assignment.classRoomSectionId}`,
    );
  }

  for (const [, entry] of map) {
    let bundlesReady = 0;
    let invigilatorsAssigned = 0;
    for (const key of entry.roomKeys) {
      if (readyKeys.has(key)) {
        bundlesReady += 1;
      }
      if (assignedKeys.has(key)) {
        invigilatorsAssigned += 1;
      }
    }
    entry.bundlesReady = bundlesReady;
    entry.invigilatorsAssigned = invigilatorsAssigned;
    delete entry.roomKeys;
  }

  return map;
}

export async function countHallTicketStatsBySession(
  examinationSessionId,
  options = {},
) {
  const where = { examinationSessionId: Number(examinationSessionId) };
  const [total, published] = await Promise.all([
    scoped(model.studentHallTicketModel).count({
      where,
      transaction: options.transaction,
    }),
    scoped(model.studentHallTicketModel).count({
      where: { ...where, isPublished: true },
      transaction: options.transaction,
    }),
  ]);

  return {
    total: Number(total) || 0,
    published: Number(published) || 0,
  };
}

/**
 * Students for exam schedules (student.sessionId in schedule sessionIds)
 * and hall tickets generated for this examination session for those students.
 */
export async function countStudentsAndHallTicketsForScheduleSessionIds(
  examinationSessionId,
  sessionIds,
  options = {},
) {
  const uniqueSessionIds = [];
  const seen = new Set();
  for (const sessionId of sessionIds || []) {
    const id = Number(sessionId);
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    uniqueSessionIds.push(id);
  }

  if (!uniqueSessionIds.length) {
    const sessionTerms = await scoped(model.examinationSessionTermModel).findAll({
      where: { examinationSessionId: Number(examinationSessionId) },
      attributes: ["sessionId"],
      transaction: options.transaction,
    });
    for (const st of sessionTerms) {
      const id = Number(st.sessionId);
      if (id && !seen.has(id)) {
        seen.add(id);
        uniqueSessionIds.push(id);
      }
    }
  }

  const [
    eligibilityStudentCount,
    studentCount,
    hallTicketsGenerated,
    hallTicketsPublished,
    hallTicketsIssued,
  ] = await Promise.all([
    scoped(model.examinationSessionStudentModel).count({
      where: { examinationSessionId: Number(examinationSessionId), isActive: true },
      distinct: true,
      col: "student_id",
      transaction: options.transaction,
    }),
    uniqueSessionIds.length
      ? scoped(model.studentModel).count({
        where: { sessionId: { [Op.in]: uniqueSessionIds } },
        distinct: true,
        col: "student_id",
        transaction: options.transaction,
      })
      : 0,
    scoped(model.studentHallTicketModel).count({
      where: { examinationSessionId: Number(examinationSessionId) },
      distinct: true,
      col: "student_id",
      transaction: options.transaction,
    }),
    scoped(model.studentHallTicketModel).count({
      where: {
        examinationSessionId: Number(examinationSessionId),
        isPublished: true,
      },
      distinct: true,
      col: "student_id",
      transaction: options.transaction,
    }),
    scoped(model.studentHallTicketModel).count({
      where: {
        examinationSessionId: Number(examinationSessionId),
        isPublished: true,
        isBlocked: false,
      },
      distinct: true,
      col: "student_id",
      transaction: options.transaction,
    }),
  ]);

  const students =
    eligibilityStudentCount > 0 ? eligibilityStudentCount : studentCount;

  return {
    students: Number(students) || 0,
    hallTicketsGenerated: Number(hallTicketsGenerated) || 0,
    hallTicketsPublished: Number(hallTicketsPublished) || 0,
    hallTicketsIssued: Number(hallTicketsIssued) || 0,
  };
}

export async function countDistinctSeatedStudentsByExamScheduleIds(
  examScheduleIds,
  options = {},
) {
  if (!examScheduleIds || !examScheduleIds.length) {
    return 0;
  }

  const count = await model.studentExamSeatModel.count({
    distinct: true,
    col: "student_id",
    include: [
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacity",
        required: true,
        attributes: [],
        where: { examScheduleId: { [Op.in]: examScheduleIds } },
      },
    ],
    transaction: options.transaction,
  });

  return Number(count) || 0;
}

/**
 * Per examSchedule: seated students vs hall tickets generated and published results.
 */
export async function countHallTicketCoverageByExamScheduleIds(
  examinationSessionId,
  examScheduleIds,
  options = {},
) {
  const map = new Map();
  for (const scheduleId of examScheduleIds) {
    map.set(Number(scheduleId), {
      students: 0,
      generated: 0,
      resultsPublished: 0,
    });
  }

  if (!examScheduleIds.length) {
    return map;
  }

  const [tickets, results, seats] = await Promise.all([
    scoped(model.studentHallTicketModel).findAll({
      where: {
        examinationSessionId: Number(examinationSessionId),
        isPublished: true,
        isBlocked: false,
      },
      attributes: ["studentId"],
      raw: true,
      transaction: options.transaction,
    }),
    scoped(model.studentResultModel).findAll({
      where: {
        examinationSessionId: Number(examinationSessionId),
        publishedAt: { [Op.ne]: null },
      },
      attributes: ["studentId"],
      raw: true,
      transaction: options.transaction,
    }),
    model.studentExamSeatModel.findAll({
      attributes: ["studentId"],
      include: [
        {
          model: model.examScheduleRoomCapacityModel,
          as: "roomCapacity",
          required: true,
          attributes: ["examScheduleId"],
          where: { examScheduleId: { [Op.in]: examScheduleIds } },
        },
      ],
      transaction: options.transaction,
    }),
  ]);

  const ticketStudentIds = new Set();
  for (const ticket of tickets) {
    ticketStudentIds.add(Number(ticket.studentId));
  }

  const resultStudentIds = new Set();
  for (const result of results) {
    resultStudentIds.add(Number(result.studentId));
  }

  for (const seat of seats) {
    const scheduleId = Number(seat.roomCapacity.examScheduleId);
    const entry = map.get(scheduleId);
    if (!entry) {
      continue;
    }
    const studentId = Number(seat.studentId);
    entry.students += 1;
    if (ticketStudentIds.has(studentId)) {
      entry.generated += 1;
    }
    if (resultStudentIds.has(studentId)) {
      entry.resultsPublished += 1;
    }
  }

  return map;
}

export async function countStudentResultStatsBySession(
  examinationSessionId,
  options = {},
) {
  const where = { examinationSessionId: Number(examinationSessionId) };
  const [total, published] = await Promise.all([
    scoped(model.studentResultModel).count({
      where,
      transaction: options.transaction,
    }),
    scoped(model.studentResultModel).count({
      where: { ...where, publishedAt: { [Op.ne]: null } },
      transaction: options.transaction,
    }),
  ]);

  return {
    total: Number(total) || 0,
    published: Number(published) || 0,
  };
}

export async function countBundleStatusStatsByDatesAndSlots(
  uniqueDates,
  uniqueSlotIds,
  options = {},
) {
  if (!uniqueDates.length || !uniqueSlotIds.length) {
    return {
      total: 0,
      received: 0,
      verified: 0,
      issued: 0,
      preparing: 0,
    };
  }

  const baseWhere = {
    examDate: { [Op.in]: uniqueDates },
    examinationSessionSlotId: { [Op.in]: uniqueSlotIds },
  };

  const [total, received, verified, issued, preparing] = await Promise.all([
    scoped(model.examRoomMaterialBundleModel).count({
      where: baseWhere,
      transaction: options.transaction,
    }),
    scoped(model.examRoomMaterialBundleModel).count({
      where: {
        ...baseWhere,
        status: { [Op.in]: ["RECEIVED", "VERIFIED", "CLOSED"] },
      },
      transaction: options.transaction,
    }),
    scoped(model.examRoomMaterialBundleModel).count({
      where: { ...baseWhere, status: { [Op.in]: ["VERIFIED", "CLOSED"] } },
      transaction: options.transaction,
    }),
    scoped(model.examRoomMaterialBundleModel).count({
      where: {
        ...baseWhere,
        status: { [Op.in]: ["ISSUED", "RECEIVED", "VERIFIED", "CLOSED"] },
      },
      transaction: options.transaction,
    }),
    scoped(model.examRoomMaterialBundleModel).count({
      where: { ...baseWhere, status: { [Op.in]: ["PREPARING", "READY"] } },
      transaction: options.transaction,
    }),
  ]);

  return {
    total: Number(total) || 0,
    received: Number(received) || 0,
    verified: Number(verified) || 0,
    issued: Number(issued) || 0,
    preparing: Number(preparing) || 0,
  };
}

export async function countTodayPublishedSchedules(
  examinationSessionId,
  examDate,
  options = {},
) {
  return scoped(model.examScheduleModel).count({
    where: {
      examinationSessionId: Number(examinationSessionId),
      published: true,
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      examDate,
    },
    transaction: options.transaction,
  });
}

export async function countPublishedSchedulesBySession(
  examinationSessionId,
  options = {},
) {
  return scoped(model.examScheduleModel).count({
    where: {
      examinationSessionId: Number(examinationSessionId),
      published: true,
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
    },
    transaction: options.transaction,
  });
}

export async function findSessionCourseMappingsByCoursesAndSessions(courseIds, sessionIds, options = {}) {
  return scoped(model.sessionCouseMappingModel).findAll({
    where: {
      courseId: { [Op.in]: courseIds },
      sessionId: { [Op.in]: sessionIds }
    },
    attributes: ["sessionCourseMappingId", "courseId", "sessionId"],
    include: [
      {
        model: model.courseModel,
        as: "courses",
        attributes: ["courseName"],
      },
      {
        model: model.sessionModel,
        as: "session",
        attributes: ["sessionName"],
      }
    ],
    transaction: options.transaction,
  });
}

export async function findSessionCourseMappingsByIds(sessionCourseMappingIds, options = {}) {
  return scoped(model.sessionCouseMappingModel).findAll({
    where: {
      sessionCourseMappingId: { [Op.in]: sessionCourseMappingIds }
    },
    attributes: ["sessionCourseMappingId", "courseId", "sessionId"],
    transaction: options.transaction,
    raw: true,
  });
}

/**
 * Dashboard overview aggregates across scoped examination sessions.
 * Optional examinationSessionId narrows to one session.
 * Exam schedules are limited to examination_session_term (course + session + term).
 */
export async function getDashboardOverviewStats({
  examinationSessionId,
  today,
} = {}) {
  const sessionWhere = {};
  if (examinationSessionId != null) {
    sessionWhere.examinationSessionId = Number(examinationSessionId);
  }

  const sessions = await scoped(model.examinationSessionModel).findAll({
    where: sessionWhere,
    attributes: ["examinationSessionId"],
  });

  const sessionIds = [];
  for (const session of sessions) {
    sessionIds.push(Number(session.examinationSessionId));
  }

  const emptyStats = {
    todayExamsCount: 0,
    totalExams: 0,
    totalStudents: 0,
    scannedAnswerSheets: 0,
    totalAnswerSheets: 0,
    bundlesNotReturned: 0,
    totalBundles: 0,
    finalResultsCreated: 0,
  };

  if (!sessionIds.length) return emptyStats;

  const terms = await findExaminationSessionTermsBySessionIds(sessionIds);
  if (!terms.length) return emptyStats;

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: { [Op.in]: sessionIds },
      examDate: { [Op.ne]: null },
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      [Op.or]: buildExamScheduleTermScopeOr(terms, {
        includeExaminationSessionId: true,
      }),
    },
    attributes: ["examScheduleId", "examDate", "examinationSessionSlotId"],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: true,
        attributes: ["subjectId", "courseId"],
      },
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "sessionId", "batch"],
      },
    ],
    subQuery: false,
  });

  const examScheduleIds = [];
  const slotIds = [];
  const dates = [];
  const slotSeen = new Set();
  const dateSeen = new Set();
  let todayExamsCount = 0;

  for (const schedule of schedules) {
    examScheduleIds.push(Number(schedule.examScheduleId));

    if (schedule.examDate === today) {
      todayExamsCount = toIntegerNumber(decimalAdd(todayExamsCount, 1));
    }

    const slotId = Number(schedule.examinationSessionSlotId);
    if (slotId && !slotSeen.has(slotId)) {
      slotSeen.add(slotId);
      slotIds.push(slotId);
    }

    if (schedule.examDate && !dateSeen.has(schedule.examDate)) {
      dateSeen.add(schedule.examDate);
      dates.push(schedule.examDate);
    }
  }

  const studentCountsBySession = await findStudentCountsBySessionIds(sessionIds);
  const fallbackSessionIds = new Set(
    sessionIds.filter((sid) => !(studentCountsBySession.get(sid)?.totalRows > 0)),
  );

  const resultOr = [];
  const fallbackStudentGroups = [];
  const groupSeen = new Set();
  for (const termRow of terms) {
    const termSessId = Number(termRow.examinationSessionId);
    const courseId = termRow.courseId != null ? Number(termRow.courseId) : null;
    const sessionId = termRow.sessionId != null ? Number(termRow.sessionId) : null;
    const term = Number(termRow.term);
    const batchId = termRow.batchId != null ? Number(termRow.batchId) : null;

    const resultClause = { term };
    if (courseId != null) resultClause.courseId = courseId;
    if (sessionId != null) resultClause.sessionId = sessionId;
    resultOr.push(resultClause);

    if (
      fallbackSessionIds.has(termSessId) &&
      (batchId != null || (courseId != null && sessionId != null))
    ) {
      const key = `${sessionId || 0}_${courseId || 0}_${term}_${batchId || 0}`;
      if (!groupSeen.has(key)) {
        groupSeen.add(key);
        fallbackStudentGroups.push({
          sessionId,
          courseId,
          term,
          batchId,
        });
      }
    }
  }

  const [
    studentCountMap,
    totalAnswerSheets,
    scannedAnswerSheets,
    finalResultsCreated,
    totalBundles,
    returnedBundles,
  ] = await Promise.all([
    fallbackStudentGroups.length
      ? (async () => {
        const countMap = new Map();
        const unique = [];
        const seen = new Set();
        for (const group of fallbackStudentGroups) {
          const key = buildTermCohortGroupKey(group);
          if (seen.has(key)) continue;
          seen.add(key);
          unique.push(group);
        }
        await Promise.all(
          unique.map(async (group) => {
            countMap.set(
              buildTermCohortGroupKey(group),
              await studentCountRepository.countTermCohortStudents(group),
            );
          }),
        );
        return countMap;
      })()
      : Promise.resolve(new Map()),
    examScheduleIds.length
      ? scoped(model.answerSheetQrModel).count({
        where: {
          examScheduleId: { [Op.in]: examScheduleIds },
          studentId: { [Op.ne]: null },
        },
      })
      : 0,
    examScheduleIds.length
      ? scoped(model.answerSheetQrModel).count({
        where: {
          examScheduleId: { [Op.in]: examScheduleIds },
          studentId: { [Op.ne]: null },
          fileUploadId: { [Op.ne]: null },
        },
      })
      : 0,
    scoped(model.studentResultModel).count({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        publishedAt: { [Op.ne]: null },
        [Op.or]: resultOr,
      },
      distinct: true,
      col: "studentId",
    }),
    dates.length && slotIds.length
      ? scoped(model.examRoomMaterialBundleModel).count({
        where: {
          examDate: { [Op.in]: dates },
          examinationSessionSlotId: { [Op.in]: slotIds },
        },
      })
      : 0,
    dates.length && slotIds.length
      ? scoped(model.examRoomMaterialBundleModel).count({
        where: {
          examDate: { [Op.in]: dates },
          examinationSessionSlotId: { [Op.in]: slotIds },
          status: { [Op.in]: ["RECEIVED", "VERIFIED", "CLOSED"] },
        },
      })
      : 0,
  ]);

  let totalStudents = 0;
  for (const sid of sessionIds) {
    const entry = studentCountsBySession.get(sid);
    if (entry && entry.totalRows > 0) {
      totalStudents = toIntegerNumber(decimalAdd(totalStudents, entry.activeTotal));
    }
  }
  for (const group of fallbackStudentGroups) {
    totalStudents = toIntegerNumber(
      decimalAdd(totalStudents, lookupStudentCount(studentCountMap, group)),
    );
  }

  const totalBundlesNum = toIntegerNumber(totalBundles);
  const returnedBundlesNum = toIntegerNumber(returnedBundles);

  return {
    todayExamsCount,
    totalExams: toIntegerNumber(examScheduleIds.length),
    totalStudents,
    scannedAnswerSheets: toIntegerNumber(scannedAnswerSheets),
    totalAnswerSheets: toIntegerNumber(totalAnswerSheets),
    bundlesNotReturned: toIntegerNumber(
      Math.max(0, totalBundlesNum - returnedBundlesNum),
    ),
    totalBundles: totalBundlesNum,
    finalResultsCreated: toIntegerNumber(finalResultsCreated),
  };
}


