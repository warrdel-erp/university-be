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
          {
            model: model.batchModel,
            as: "batch",
            required: false,
            attributes: ["batchId", "batch"],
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
          {
            model: model.batchModel,
            as: "batch",
            required: false,
            attributes: ["batchId", "batch"],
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
  "studyBatchId",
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
      studyBatchId: { [Op.in]: batchIds },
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

  const [histories, results, overdueInvoices] = await Promise.all([
    scoped(model.studentClassSectionsHistoryModel).findAll({
      where: { studentId: { [Op.in]: studentIds } },
      attributes: [
        "id",
        "studentId",
        "batchId",
        "studyBatchId",
        "classSectionsId",
        "classSectionTermId",
        "currentTerm",
        "targetTerm",
        "targetClassSectionTermId",
        "status",
        "decisionStatus",
        "decisionAction",
        "isOverridden",
        "decisionReason",
        "reassessmentEvent",
        "remarks",
        "effectiveDate",
        "confirmedAt",
        "confirmedBy",
        "createdAt",
        "updatedAt",
      ],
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
            "examinationSessionId",
            "term",
            "resultStatus",
            "publishedAt",
            "percentage",
            "sgpa",
            "cgpa",
            "totalCredits",
            "earnedCredits",
            "createdAt",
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
  ]);

  const plainHistories = histories.map((h) => (h.get ? h.get({ plain: true }) : h));
  const decisions = plainHistories
    .filter((h) => h.decisionStatus != null && h.decisionAction != null)
    .map((h) => ({
      studentPromotionDecisionId: h.id,
      id: h.id,
      batchId: h.batchId,
      studyBatchId: h.studyBatchId ?? h.batchId ?? null,
      studentId: h.studentId,
      currentTerm: h.currentTerm ?? h.classSectionTerm?.term ?? null,
      targetTerm: h.targetTerm,
      targetClassSectionTermId: h.targetClassSectionTermId,
      decisionStatus: h.decisionStatus,
      decisionAction: h.decisionAction,
      isOverridden: h.isOverridden,
      decisionReason: h.decisionReason,
      reassessmentEvent: h.reassessmentEvent,
      remarks: h.remarks,
      effectiveDate: h.effectiveDate,
      confirmedAt: h.confirmedAt,
      confirmedBy: h.confirmedBy,
      updatedAt: h.updatedAt,
    }));

  return {
    histories: plainHistories,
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
        "examinationSessionId",
        "maximumMarks",
        "obtainedMarks",
        "status",
        "creditEarned",
        "attempt",
        "createdAt",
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
      attributes: ["studentId", "classSectionTermId", "attendanceStatus", "createdAt"],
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

  const studentIds = [...new Set(entries.map((e) => Number(e.studentId)).filter(Boolean))];
  const scopedStudents = await scoped(model.studentModel).findAll({
    where: { studentId: { [Op.in]: studentIds } },
    attributes: [
      "studentId",
      "universityId",
      "instituteId",
      "campusId",
      "batchId",
      "studyBatchId",
      "classSectionTermId",
    ],
    include: [
      {
        model: model.classSectionTermModel,
        as: "studentClassSectionTerm",
        required: false,
        attributes: ["classSectionTermId", "classSectionsId", "term"],
      },
    ],
    transaction,
  });
  const studentById = new Map(
    scopedStudents.map((s) => {
      const plain = s.get ? s.get({ plain: true }) : s;
      return [Number(plain.studentId), plain];
    }),
  );

  const saved = [];

  for (const entry of entries) {
    const sid = Number(entry.studentId);
    const curTerm = Number(entry.currentTerm);
    const student = studentById.get(sid);
    if (!student) {
      throw new Error(`Student ${sid} not found in scope`);
    }

    const resolvedStudyBatchId = Number(entry.studyBatchId ?? entry.batchId);
    const payload = {
      batchId: student.batchId != null ? Number(student.batchId) : Number(entry.batchId),
      studyBatchId: resolvedStudyBatchId,
      currentTerm: curTerm,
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

    let targetRow = await model.studentClassSectionsHistoryModel.findOne({
      where: {
        studentId: sid,
        currentTerm: curTerm,
        studyBatchId: resolvedStudyBatchId,
      },
      order: [["id", "DESC"]],
      transaction,
    });

    if (!targetRow) {
      targetRow = await model.studentClassSectionsHistoryModel.findOne({
        where: {
          studentId: sid,
          currentTerm: curTerm,
          studyBatchId: null,
        },
        order: [["id", "DESC"]],
        transaction,
      });
    }

    if (!targetRow) {
      targetRow = await model.studentClassSectionsHistoryModel.findOne({
        where: {
          studentId: sid,
          [Op.or]: [{ studyBatchId: resolvedStudyBatchId }, { studyBatchId: null }],
        },
        include: [
          {
            model: model.classSectionTermModel,
            as: "classSectionTerm",
            required: true,
            attributes: [],
            where: { term: curTerm },
          },
        ],
        order: [["id", "DESC"]],
        transaction,
      });
    }

    if (targetRow) {
      await targetRow.update(payload, { transaction });
      const plain = targetRow.get ? targetRow.get({ plain: true }) : targetRow;
      saved.push({ ...plain, studentPromotionDecisionId: plain.id });
    } else if (
      student.studentClassSectionTerm?.classSectionsId &&
      Number(student.studentClassSectionTerm.term) === curTerm
    ) {
      const existingCurrent = await model.studentClassSectionsHistoryModel.findOne({
        where: { studentId: sid, status: "current" },
        transaction,
      });
      if (existingCurrent) {
        await existingCurrent.update({ status: "passed", updatedBy: entry.userId ?? null }, { transaction });
      }
      const created = await model.studentClassSectionsHistoryModel.create(
        {
          universityId: student.universityId,
          instituteId: student.instituteId,
          campusId: student.campusId,
          studentId: sid,
          classSectionsId: Number(student.studentClassSectionTerm.classSectionsId),
          classSectionTermId: Number(student.classSectionTermId),
          status: "current",
          createdBy: entry.userId ?? null,
          ...payload,
        },
        { transaction },
      );
      const plain = created.get ? created.get({ plain: true }) : created;
      saved.push({ ...plain, studentPromotionDecisionId: plain.id });
    } else {
      throw new Error(`No section history row found for student ${sid} in term ${curTerm}`);
    }
  }

  return saved;
}

export async function resetProposedDecisions({ batchId, studentIds = [] }, { transaction } = {}) {
  const ids = [...new Set(studentIds.map(Number).filter(Boolean))];
  if (!ids.length) return 0;

  const scopedStudents = await scoped(model.studentModel).findAll({
    where: { studentId: { [Op.in]: ids } },
    attributes: ["studentId"],
    raw: true,
    transaction,
  });
  const scopedIds = scopedStudents.map((s) => Number(s.studentId));
  if (!scopedIds.length) return 0;

  const [affected] = await model.studentClassSectionsHistoryModel.update(
    {
      targetTerm: null,
      targetClassSectionTermId: null,
      decisionStatus: null,
      decisionAction: null,
      isOverridden: false,
      decisionReason: null,
      reassessmentEvent: null,
      remarks: null,
      effectiveDate: null,
      confirmedAt: null,
      confirmedBy: null,
    },
    {
      where: {
        studentId: { [Op.in]: scopedIds },
        decisionStatus: "PROPOSED",
        ...(batchId != null ? { studyBatchId: Number(batchId) } : {}),
      },
      individualHooks: true,
      transaction,
    },
  );

  return affected;
}

export async function fetchAcademicYears() {
  return scoped(model.acedmicYearModel).findAll({
    attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate", "isActive"],
    order: [["startingDate", "ASC"]],
    raw: true,
  });
}

export async function graduateStudents(studentIds = [], { transaction } = {}) {
  const ids = [...new Set(studentIds.map(Number).filter(Boolean))];
  if (!ids.length) return 0;

  const scopedStudents = await scoped(model.studentModel).findAll({
    where: { studentId: { [Op.in]: ids } },
    attributes: ["studentId"],
    raw: true,
    transaction,
  });
  const scopedIds = scopedStudents.map((s) => Number(s.studentId));
  if (!scopedIds.length) return 0;

  const [affected] = await scoped(model.studentModel).update(
    { studentStatus: "graduated" },
    {
      where: { studentId: { [Op.in]: scopedIds } },
      transaction,
      individualHooks: true,
    },
  );

  await model.studentClassSectionsHistoryModel.update(
    { status: "passed" },
    {
      where: { studentId: { [Op.in]: scopedIds }, status: "current" },
      transaction,
      individualHooks: true,
    },
  );

  return affected;
}
