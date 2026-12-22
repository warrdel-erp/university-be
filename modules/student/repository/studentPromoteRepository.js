import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";

const COURSE_ATTRS = [
  "courseId",
  "courseName",
  "courseCode",
  "courseDuration",
  "totalTerms",
  "termType",
  "isActive",
];

export async function fetchScopedCourses({ search, courseId } = {}) {
  const where = { isActive: true };
  if (courseId != null) where.courseId = Number(courseId);
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    where[Op.or] = [{ courseName: { [Op.like]: term } }, { courseCode: { [Op.like]: term } }];
  }

  return scoped(model.courseModel).findAll({
    where,
    attributes: COURSE_ATTRS,
    order: [["courseName", "ASC"]],
    raw: true,
  });
}

export async function fetchScopedBatches({ courseIds = [], batchId = null } = {}) {
  if (!courseIds.length && batchId == null) return [];

  const sessionWhere = { ...buildScope(model.sessionModel) };
  if (courseIds.length) sessionWhere.courseId = { [Op.in]: courseIds };

  const rows = await scoped(model.batchModel).findAll({
    where: batchId != null ? { batchId: Number(batchId) } : {},
    attributes: ["batchId", "sessionId", "batch", "status", "intakeCapacity"],
    include: [
      {
        model: model.sessionModel,
        as: "session",
        attributes: ["sessionId", "sessionName", "academicYearId", "courseId"],
        required: true,
        where: sessionWhere,
        include: [
          {
            model: model.courseModel,
            as: "course",
            attributes: COURSE_ATTRS,
            required: true,
            where: buildScope(model.courseModel),
          },
        ],
      },
    ],
    order: [
      [{ model: model.sessionModel, as: "session" }, "courseId", "ASC"],
      [{ model: model.sessionModel, as: "session" }, "sessionName", "ASC"],
      ["batch", "DESC"],
      ["batchId", "DESC"],
    ],
  });

  return rows.map((r) => (r.get ? r.get({ plain: true }) : r));
}

export async function fetchBatchSectionTerms(courseIds = [], batchIds = []) {
  if (!courseIds.length || !batchIds.length) return [];

  const rows = await scoped(model.classSectionTermModel).findAll({
    attributes: ["classSectionTermId", "classSectionsId", "term"],
    include: [
      {
        model: model.classSectionModel,
        as: "classSection",
        required: true,
        attributes: ["classSectionsId", "courseId", "batchId", "sessionId", "academicYearId", "specializationId", "section"],
        where: {
          ...buildScope(model.classSectionModel),
          courseId: { [Op.in]: courseIds },
          batchId: { [Op.in]: batchIds },
        },
        include: [
          {
            model: model.sessionModel,
            as: "classSession",
            required: false,
            attributes: ["sessionId", "academicYearId"],
          },
        ],
      },
    ],
    order: [["term", "ASC"]],
  });

  return rows.map((r) => (r.get ? r.get({ plain: true }) : r));
}

export async function fetchCourseSectionTerms(courseIds = []) {
  if (!courseIds.length) return [];

  const rows = await scoped(model.classSectionTermModel).findAll({
    attributes: ["classSectionTermId", "classSectionsId", "term"],
    include: [
      {
        model: model.classSectionModel,
        as: "classSection",
        required: true,
        attributes: ["classSectionsId", "courseId", "batchId", "sessionId", "academicYearId", "specializationId", "section"],
        where: {
          ...buildScope(model.classSectionModel),
          courseId: { [Op.in]: courseIds },
        },
        include: [
          {
            model: model.sessionModel,
            as: "classSession",
            required: false,
            attributes: ["sessionId", "academicYearId"],
          },
        ],
      },
    ],
    order: [["term", "ASC"]],
  });

  return rows.map((r) => (r.get ? r.get({ plain: true }) : r));
}

const STUDENT_ATTRS = [
  "studentId",
  "scholarNumber",
  "enrollNumber",
  "firstName",
  "middleName",
  "lastName",
  "email",
  "courseId",
  "batchId",
  "sessionId",
  "specializationId",
  "classSectionTermId",
  "studentStatus",
];

const STUDENT_SECTION_INCLUDE = {
  model: model.classSectionTermModel,
  as: "studentClassSectionTerm",
  required: false,
  attributes: ["classSectionTermId", "classSectionsId", "term"],
  include: [
    {
      model: model.classSectionModel,
      as: "classSection",
      required: false,
      attributes: ["classSectionsId", "section", "specializationId", "academicYearId", "sessionId"],
      include: [
        {
          model: model.sessionModel,
          as: "classSession",
          required: false,
          attributes: ["sessionId", "academicYearId"],
        },
      ],
    },
  ],
};

export async function fetchStudentsForBatches(courseIds = [], batchIds = []) {
  if (!courseIds.length || !batchIds.length) return [];

  const rows = await scoped(model.studentModel).findAll({
    where: {
      courseId: { [Op.in]: courseIds },
      batchId: { [Op.in]: batchIds },
    },
    attributes: STUDENT_ATTRS,
    include: [STUDENT_SECTION_INCLUDE],
    order: [["studentId", "ASC"]],
  });

  return rows.map((r) => (r.get ? r.get({ plain: true }) : r));
}

export async function fetchStudentsByIds(studentIds = []) {
  const ids = [...new Set(studentIds.map(Number).filter(Boolean))];
  if (!ids.length) return [];

  const rows = await scoped(model.studentModel).findAll({
    where: { studentId: { [Op.in]: ids } },
    attributes: STUDENT_ATTRS,
    include: [
      STUDENT_SECTION_INCLUDE,
      {
        model: model.courseModel,
        as: "course",
        required: false,
        attributes: COURSE_ATTRS,
      },
    ],
    order: [["studentId", "ASC"]],
  });

  return rows.map((r) => (r.get ? r.get({ plain: true }) : r));
}

export async function fetchStudentProgressionSignals(
  studentIds = [],
  { includeResults = true, includeInvoices = true } = {},
) {
  if (!studentIds.length) {
    return { histories: [], results: [], overdueInvoices: [], decisions: [] };
  }

  const [histories, results, overdueInvoices, decisions] = await Promise.all([
    scoped(model.studentClassSectionsHistoryModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: ["id", "studentId", "classSectionsId", "classSectionTermId", "status", "createdAt"],
      include: [
        {
          model: model.classSectionTermModel,
          as: "classSectionTerm",
          required: false,
          attributes: ["classSectionTermId", "term"],
        },
        {
          model: model.classSectionModel,
          as: "classSection",
          required: false,
          attributes: ["classSectionsId", "academicYearId", "sessionId", "section", "specializationId"],
          include: [
            {
              model: model.sessionModel,
              as: "classSession",
              required: false,
              attributes: ["sessionId", "academicYearId"],
            },
          ],
        },
      ],
      order: [["id", "DESC"]],
    }),
    includeResults
      ? scoped(model.studentResultModel).findAll({
          where: { studentId: { [Op.in]: studentIds } },
          attributes: [
            "studentResultId",
            "studentId",
            "term",
            "resultStatus",
            "publishedAt",
            "percentage",
            "sgpa",
            "cgpa",
            "totalCredits",
            "earnedCredits",
          ],
          order: [["studentResultId", "DESC"]],
          raw: true,
        })
      : Promise.resolve([]),
    includeInvoices
      ? scoped(model.studentFeeInvoiceModel).findAll({
          where: {
            studentId: { [Op.in]: studentIds },
            status: "generated",
            paymentStatus: { [Op.in]: ["unpaid", "partial"] },
          },
          attributes: ["studentFeeInvoiceId", "studentId", "dueDate", "total", "paidAmount"],
          raw: true,
        })
      : Promise.resolve([]),
    scoped(model.studentPromotionDecisionModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: [
        "studentPromotionDecisionId",
        "batchId",
        "studentId",
        "currentTerm",
        "targetTerm",
        "targetClassSectionTermId",
        "decisionStatus",
        "decisionAction",
        "isOverridden",
        "decisionReason",
        "reassessmentEvent",
        "remarks",
        "effectiveDate",
        "confirmedAt",
        "confirmedBy",
        "updatedAt",
      ],
      order: [["studentPromotionDecisionId", "DESC"]],
      raw: true,
    }),
  ]);

  return {
    histories: histories.map((h) => (h.get ? h.get({ plain: true }) : h)),
    results,
    overdueInvoices,
    decisions,
  };
}

export async function fetchBatchDetailedEvidence(batchId, studentIds = []) {
  const regMappingPromise = scoped(model.academicRegulationCourseMappingModel).findOne({
    where: { batchId: Number(batchId) },
    attributes: ["academicRegulationCourseMappingId", "academicRegulationId", "batchId"],
    include: [
      {
        model: model.academicRegulationModel,
        as: "academicRegulation",
        required: true,
        attributes: [
          "academicRegulationId",
          "regulationCode",
          "regulationName",
          "minimumAttendance",
          "minimumCgpa",
          "totalCredits",
          "isAtktEnabled",
          "maximumAtktSubjects",
          "isCarryForwardEnabled",
          "maximumCarryForwardSubjects",
          "promotionMethod",
          "isBacklogAllowed",
          "isNoActiveBacklogsRequired",
          "isNoPendingFeesRequired",
        ],
      },
    ],
  });

  if (!studentIds.length) {
    const regMapping = await regMappingPromise;
    return {
      resultItems: [],
      attendanceRows: [],
      regulation: regMapping?.academicRegulation?.get
        ? regMapping.academicRegulation.get({ plain: true })
        : regMapping?.academicRegulation || null,
    };
  }

  const [regMapping, resultItems, attendanceRows] = await Promise.all([
    regMappingPromise,
    scoped(model.studentResultItemModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: [
        "studentResultItemId",
        "studentId",
        "curriculumSubjectTermMappingId",
        "assessmentPlanComponentId",
        "maximumMarks",
        "obtainedMarks",
        "status",
        "creditEarned",
        "attempt",
      ],
      include: [
        {
          model: model.curriculumSubjectTermMappingModel,
          as: "curriculumSubjectTermMapping",
          required: true,
          attributes: ["curriculumSubjectTermMappingId", "term", "credit", "subjectId"],
          include: [
            {
              model: model.subjectModel,
              as: "subject",
              required: false,
              attributes: ["subjectId", "subjectName", "subjectCode"],
            },
          ],
        },
      ],
      order: [["attempt", "DESC"], ["studentResultItemId", "DESC"]],
    }),
    scoped(model.attendanceModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: ["studentId", "classSectionTermId", "attendanceStatus"],
      raw: true,
    }),
  ]);

  const plainReg = regMapping?.get ? regMapping.get({ plain: true }) : regMapping;
  return {
    resultItems: resultItems.map((item) => (item.get ? item.get({ plain: true }) : item)),
    attendanceRows,
    regulation: plainReg?.academicRegulation || null,
  };
}

export async function upsertPromotionDecisions(entries = [], { transaction } = {}) {
  if (!entries.length) return [];

  const saved = [];

  for (const entry of entries) {
    const where = {
      batchId: Number(entry.batchId),
      studentId: Number(entry.studentId),
      currentTerm: Number(entry.currentTerm),
    };

    const payload = {
      ...where,
      targetTerm: entry.targetTerm != null ? Number(entry.targetTerm) : null,
      targetClassSectionTermId:
        entry.targetClassSectionTermId != null ? Number(entry.targetClassSectionTermId) : null,
      decisionStatus: entry.decisionStatus || "PROPOSED",
      decisionAction: entry.decisionAction,
      isOverridden: entry.isOverridden ?? true,
      decisionReason: entry.decisionReason ?? null,
      reassessmentEvent: entry.reassessmentEvent ?? null,
      remarks: entry.remarks ?? null,
      effectiveDate: entry.effectiveDate ?? null,
      confirmedAt: entry.confirmedAt ?? null,
      confirmedBy: entry.confirmedBy ?? null,
      updatedBy: entry.userId ?? null,
    };

    const existing = await scoped(model.studentPromotionDecisionModel).findOne({
      where,
      transaction,
    });

    if (existing) {
      await existing.update(payload, { transaction });
      saved.push(existing.get ? existing.get({ plain: true }) : existing);
    } else {
      const created = await scoped(model.studentPromotionDecisionModel).create(
        {
          ...payload,
          createdBy: entry.userId ?? null,
        },
        { transaction },
      );
      saved.push(created.get ? created.get({ plain: true }) : created);
    }
  }

  return saved;
}

export async function resetProposedDecisions({ batchId, studentIds = [] }, { transaction } = {}) {
  if (!studentIds.length) return 0;

  return scoped(model.studentPromotionDecisionModel).destroy({
    where: {
      batchId: Number(batchId),
      studentId: { [Op.in]: studentIds.map(Number) },
      decisionStatus: "PROPOSED",
    },
    transaction,
  });
}

export async function recordRetainedHistory(
  { studentId, classSectionsId, classSectionTermId, createdBy },
  { transaction } = {},
) {
  if (!classSectionsId) return null;

  const existingFailed = await scoped(model.studentClassSectionsHistoryModel).findOne({
    where: {
      studentId: Number(studentId),
      classSectionsId: Number(classSectionsId),
      ...(classSectionTermId != null ? { classSectionTermId: Number(classSectionTermId) } : {}),
      status: "failed",
    },
    transaction,
  });

  if (existingFailed) return existingFailed;

  return model.studentClassSectionsHistoryModel.create(
    {
      studentId: Number(studentId),
      classSectionsId: Number(classSectionsId),
      classSectionTermId: classSectionTermId != null ? Number(classSectionTermId) : null,
      status: "failed",
      createdBy: createdBy ?? null,
    },
    { transaction },
  );
}

export async function fetchAcademicYears() {
  return scoped(model.acedmicYearModel).findAll({
    attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate", "isActive"],
    order: [["startingDate", "ASC"]],
    raw: true,
  });
}

export async function graduateStudents(studentIds = [], { transaction } = {}) {
  const [affected] = await scoped(model.studentModel).update(
    { studentStatus: "graduated" },
    {
      where: { studentId: { [Op.in]: studentIds } },
      transaction,
      individualHooks: true,
    },
  );

  await scoped(model.studentClassSectionsHistoryModel).update(
    { status: "passed" },
    {
      where: { studentId: { [Op.in]: studentIds }, status: "current" },
      transaction,
      individualHooks: true,
    },
  );

  return affected;
}
