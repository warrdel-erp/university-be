import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { EXAM_SCHEDULE_ACTIVE_STATUSES } from "../../../constant.js";

const studentListAttributes = [
  "studentId",
  "batchId",
  "studyBatchId",
  "scholarNumber",
  "enrollNumber",
  "admissionNumber",
  "admisssionDate",
  [
    fn(
      "TRIM",
      fn(
        "CONCAT_WS",
        " ",
        col("students.first_name"),
        col("students.middle_name"),
        col("students.last_name"),
      ),
    ),
    "studentName",
  ],
];

function studentIncludes(filters) {
  const classSectionWhere = {
    ...buildScope(model.classSectionModel),
  };
  if (filters.academicYearId != null) {
    classSectionWhere.academicYearId = Number(filters.academicYearId);
  }
  if (filters.classSectionOr?.length) {
    classSectionWhere[Op.or] = filters.classSectionOr;
  }

  const includes = [
    {
      model: model.courseModel,
      as: "course",
      required: true,
      attributes: ["courseId", "courseName", "courseCode"],
    },
    {
      model: model.sessionModel,
      as: "studentSession",
      required: true,
      attributes: ["sessionId", "sessionName"],
    },
    {
      model: model.classSectionTermModel,
      as: "studentClassSectionTerm",
      required: true,
      attributes: ["term"],
      where: { term: { [Op.in]: filters.terms } },
      include: [
        {
          model: model.classSectionModel,
          as: "classSection",
          required: true,
          attributes: ["classSectionsId", "batchId"],
          where: classSectionWhere,
        },
      ],
    },
  ];

  if (filters.examinationSessionId) {
    includes.push({
      model: model.studentHallTicketModel,
      as: "hallTickets",
      required: true,
      attributes: ["id", "examinationSessionId"],
      where: {
        examinationSessionId: Number(filters.examinationSessionId),
        ...buildScope(model.studentHallTicketModel),
      },
    });
  }

  return includes;
}

export async function findExaminationSession(examinationSessionId) {
  const where = {};
  if (examinationSessionId != null) {
    where.examinationSessionId = Number(examinationSessionId);
  }

  return scoped(model.examinationSessionModel).findOne({
    where,
    attributes: [
      "examinationSessionId",
      "sessionName",
      "assessmentTypeId",
      "status",
    ],
    include: [
      {
        model: model.examinationSessionTermModel,
        as: "examinationSessionTerms",
        required: false,
        attributes: [
          "examinationSessionTermId",
          "examinationSessionId",
          "courseId",
          "sessionId",
          "batchId",
          "term",
        ],
      },
    ],
    order: [["examinationSessionId", "DESC"]],
  });
}

export async function findSessionCourseMappingsByIds(mappingIds) {
  const sessions = await scoped(model.sessionModel).findAll({
    where: { sessionId: { [Op.in]: mappingIds } },
    attributes: ["sessionId", "courseId"],
    raw: true,
  });
  return sessions.map((s) => ({
    sessionCourseMappingId: s.sessionId,
    courseId: s.courseId,
    sessionId: s.sessionId,
  }));
}

/**
 * Applicable exam schedules for an examination session.
 * Optional filters: courseIds, sessionIds, terms (includes null-term schedules).
 */
export async function findExamSchedulesByExaminationSessionId(
  examinationSessionId,
  filters = {},
) {
  const where = {
    examinationSessionId: Number(examinationSessionId),
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };

  if (filters.batchIds?.length) {
    where.batchId = { [Op.in]: filters.batchIds };
  }
  if (filters.terms?.length) {
    where.term = {
      [Op.or]: [{ [Op.in]: filters.terms }, { [Op.is]: null }],
    };
  }

  const subjectWhere = { ...buildScope(model.subjectModel) };
  if (filters.courseIds?.length) {
    subjectWhere.courseId = { [Op.in]: filters.courseIds };
  }

  const batchWhere = {};
  if (filters.sessionIds?.length) {
    batchWhere.sessionId = { [Op.in]: filters.sessionIds };
  }

  return scoped(model.examScheduleModel).findAll({
    where,
    attributes: [
      "examScheduleId",
      "batchId",
      "term",
      "subjectId",
      "examDate",
      "maximumMarks",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: true,
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
        where: subjectWhere,
      },
      {
        model: model.batchModel,
        as: "batch",
        required: Object.keys(batchWhere).length > 0,
        attributes: ["batchId", "batch", "sessionId"],
        where: Object.keys(batchWhere).length > 0 ? batchWhere : undefined,
      },
    ],
    order: [
      ["examDate", "ASC"],
      ["examScheduleId", "ASC"],
    ],
  });
}

export async function findAnswerSheetsByStudentsAndExaminationSession(
  studentIds,
  examinationSessionId,
) {
  if (!studentIds.length) return [];

  return scoped(model.answerSheetQrModel).findAll({
    where: { studentId: { [Op.in]: studentIds } },
    attributes: [
      "id",
      "studentId",
      "examScheduleId",
      "markingStatus",
      "obtainedMarks",
      "evaluatedAt",
    ],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: [],
        where: {
          examinationSessionId: Number(examinationSessionId),
          ...buildScope(model.examScheduleModel),
        },
      },
    ],
    raw: true,
  });
}

export async function findStudents(filters) {
  const studentWhere = { ...buildScope(model.studentModel) };
  if (filters.studentId != null) {
    studentWhere.studentId = Number(filters.studentId);
  }
  if (filters.search) {
    const like = `%${filters.search}%`;
    studentWhere[Op.or] = [
      { firstName: { [Op.like]: like } },
      { middleName: { [Op.like]: like } },
      { lastName: { [Op.like]: like } },
      { scholarNumber: { [Op.like]: like } },
      { enrollNumber: { [Op.like]: like } },
      { admissionNumber: { [Op.like]: like } },
    ];
  }

  const options = {
    attributes: studentListAttributes,
    where: studentWhere,
    include: studentIncludes(filters),
    distinct: true,
    col: "student_id",
    subQuery: false,
    order: [["studentId", "ASC"]],
  };

  if (filters.limit != null) {
    options.limit = filters.limit;
    options.offset = filters.offset;
  }

  return scoped(model.studentModel).findAndCountAll(options);
}

export async function findOneStudent(filters) {
  return scoped(model.studentModel).findOne({
    attributes: studentListAttributes,
    where: {
      ...buildScope(model.studentModel),
      studentId: Number(filters.studentId),
    },
    include: studentIncludes(filters),
    subQuery: false,
  });
}

/** Count exam schedules for an examination session. */
export async function countExamSchedulesByExaminationSessionId(
  examinationSessionId,
) {
  return scoped(model.examScheduleModel).count({
    where: {
      examinationSessionId: Number(examinationSessionId),
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
    },
  });
}

/**
 * Answer-sheet SKU for a session.
 * checked = markingStatus submit; notChecked = total - checked.
 */
export async function countAnswerSheetSkuByExaminationSessionId(
  examinationSessionId,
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

  const baseWhere = {
    studentId: { [Op.ne]: null },
    examScheduleId: { [Op.ne]: null },
  };

  const [totalAnswerSheets, checked] = await Promise.all([
    scoped(model.answerSheetQrModel).count({
      where: baseWhere,
      include: [examScheduleInclude],
      distinct: true,
      col: "id",
    }),
    scoped(model.answerSheetQrModel).count({
      where: {
        ...baseWhere,
        markingStatus: "submit",
      },
      include: [examScheduleInclude],
      distinct: true,
      col: "id",
    }),
  ]);

  return {
    totalAnswerSheets: Number(totalAnswerSheets) || 0,
    checked: Number(checked) || 0,
    notChecked: Math.max(0, Number(totalAnswerSheets) - Number(checked)),
  };
}

/** Lightweight schedule contexts: examScheduleId, sessionId, term, courseId. */
export async function findExamScheduleContextsByExaminationSessionId(
  examinationSessionId,
) {
  return scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
    },
    attributes: [
      "examScheduleId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "term",
      "subjectId",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        required: true,
        attributes: ["courseId"],
        where: buildScope(model.subjectModel),
      },
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "batch", "sessionId"],
      },
      {
        model: model.curriculumSubjectTermMappingModel,
        as: "curriculumSubjectTermMapping",
        required: false,
        attributes: [
          "curriculumSubjectTermMappingId",
          "term",
        ],
      },
    ],
  });
}

/**
 * Students applicable to session schedules (course/session/term).
 * Returns only ids + courseId/sessionId/term.
 */
export async function findApplicableStudentContexts(filters) {
  const studentWhere = { ...buildScope(model.studentModel) };

  const classSectionWhere = {
    ...buildScope(model.classSectionModel),
  };
  if (filters.academicYearId != null) {
    classSectionWhere.academicYearId = Number(filters.academicYearId);
  }
  if (filters.classSectionOr?.length) {
    classSectionWhere[Op.or] = filters.classSectionOr;
  }

  const courseSessionOr = [];
  for (const combo of filters.courseSessionCombos || []) {
    courseSessionOr.push({
      courseId: Number(combo.courseId),
      sessionId: Number(combo.sessionId),
    });
  }
  if (courseSessionOr.length) {
    studentWhere[Op.or] = courseSessionOr;
  }

  const includes = [
    {
      model: model.classSectionTermModel,
      as: "studentClassSectionTerm",
      required: true,
      attributes: ["term"],
      where: { term: { [Op.in]: filters.terms } },
      include: [
        {
          model: model.classSectionModel,
          as: "classSection",
          required: true,
          attributes: [],
          where: classSectionWhere,
        },
      ],
    },
  ];

  if (filters.examinationSessionId) {
    includes.push({
      model: model.studentHallTicketModel,
      as: "hallTickets",
      required: true,
      attributes: ["id", "examinationSessionId"],
      where: {
        examinationSessionId: Number(filters.examinationSessionId),
        ...buildScope(model.studentHallTicketModel),
      },
    });
  }

  return scoped(model.studentModel).findAll({
    attributes: ["studentId", "courseId", "sessionId"],
    where: studentWhere,
    include: includes,
    raw: true,
    nest: true,
  });
}

/** Submitted (checked) answer sheets for a session: studentId + examScheduleId only. */
export async function findSubmittedAnswerSheetPairsByExaminationSessionId(
  examinationSessionId,
) {
  return scoped(model.answerSheetQrModel).findAll({
    where: {
      studentId: { [Op.ne]: null },
      examScheduleId: { [Op.ne]: null },
      markingStatus: "submit",
    },
    attributes: ["studentId", "examScheduleId"],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: [],
        where: {
          examinationSessionId: Number(examinationSessionId),
          ...buildScope(model.examScheduleModel),
        },
      },
    ],
    raw: true,
  });
}

export async function findStudentResult(where, transaction) {
  const resultWhere = {
    examinationSessionId: Number(where.examinationSessionId),
    studentId: Number(where.studentId),
  };
  if (where.courseId != null) resultWhere.courseId = Number(where.courseId);
  if (where.sessionId != null) resultWhere.sessionId = Number(where.sessionId);
  if (where.term != null) resultWhere.term = Number(where.term);

  return scoped(model.studentResultModel).findOne({
    where: resultWhere,
    attributes: [
      "studentResultId",
      "examinationSessionId",
      "studentId",
      "courseId",
      "sessionId",
      "term",
      "totalCredits",
      "earnedCredits",
      "totalMarks",
      "obtainedMarks",
      "percentage",
      "zScore",
      "grade",
      "gradePoint",
      "gradingId",
      "sgpa",
      "cgpa",
      "resultStatus",
      "publishedAt",
      "publishBatchId",
      "createdAt",
      "updatedAt",
    ],
    transaction,
  });
}

export async function findStudentResultsByExaminationSession(
  examinationSessionId,
  transaction,
) {
  return scoped(model.studentResultModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
    },
    attributes: [
      "studentResultId",
      "studentId",
      "courseId",
      "sessionId",
      "term",
      "resultStatus",
    ],
    transaction,
  });
}

export async function findStudentResultsByExaminationSessionAndStudentIds(
  examinationSessionId,
  studentIds,
  transaction,
) {
  if (!studentIds.length) return [];

  return scoped(model.studentResultModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      studentId: { [Op.in]: studentIds },
    },
    attributes: [
      "studentResultId",
      "studentId",
      "courseId",
      "sessionId",
      "term",
      "resultStatus",
      "totalMarks",
      "obtainedMarks",
      "percentage",
      "zScore",
      "grade",
      "gradePoint",
      "gradingId",
    ],
    transaction,
  });
}

export async function createStudentResult(payload, transaction) {
  return scoped(model.studentResultModel).create(payload, { transaction });
}

export async function updateStudentResults(where, payload, transaction) {
  return scoped(model.studentResultModel).update(payload, {
    where,
    transaction,
    individualHooks: true,
  });
}

export async function findPublishBatches(examinationSessionId) {
  return scoped(model.studentResultModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      publishBatchId: { [Op.ne]: null },
    },
    attributes: [
      "publishBatchId",
      "publishedAt",
      [fn("COUNT", col("student_result_id")), "studentCount"],
    ],
    group: ["publish_batch_id", "published_at"],
    order: [["published_at", "DESC"]],
    raw: true,
  });
}

export async function findStudentResultsByBatchId(publishBatchId) {
  return scoped(model.studentResultModel).findAll({
    where: { publishBatchId },
    attributes: [
      "studentResultId",
      "examinationSessionId",
      "studentId",
      "courseId",
      "sessionId",
      "term",
      "totalMarks",
      "obtainedMarks",
      "percentage",
      "zScore",
      "grade",
      "gradePoint",
      "gradingId",
      "resultStatus",
      "publishedAt",
      "publishBatchId",
    ],
    raw: true,
  });
}

export async function findSubjectZScoreCalculations({ examinationSessionId, subjectId }) {
  const where = {
    examinationSessionId,
    subjectId,
  };
  return scoped(model.subjectZScoreCalculationModel).findAll({
    where,
    attributes: [
      "id",
      "examinationSessionId",
      "subjectId",
      "examScheduleId",
      "teacherId",
      "calculationType",
      "evaluatedStudentsCount",
      "classMean",
      "standardDev",
      "gradingId",
      "createdBy",
      "createdAt",
      "updatedAt",
    ],
    raw: true,
  });
}

export async function saveSubjectZScoreCalculation(data, transaction) {
  const where = {
    examinationSessionId: data.examinationSessionId,
    subjectId: data.subjectId,
  };
  if (data.teacherId != null) {
    where.teacherId = data.teacherId;
    where.calculationType = "TEACHER";
  } else {
    where.calculationType = "SUBJECT";
  }

  const existing = await scoped(model.subjectZScoreCalculationModel).findOne({
    where,
    transaction,
  });

  if (existing) {
    await scoped(model.subjectZScoreCalculationModel).update(
      {
        examScheduleId: data.examScheduleId ?? existing.examScheduleId,
        evaluatedStudentsCount: data.evaluatedStudentsCount ?? existing.evaluatedStudentsCount,
        classMean: data.classMean ?? existing.classMean,
        standardDev: data.standardDev ?? existing.standardDev,
        gradingId: data.gradingId ?? existing.gradingId,
        createdBy: data.createdBy ?? existing.createdBy,
        updatedAt: new Date(),
      },
      {
        where: { id: existing.id },
        transaction,
        individualHooks: true,
      },
    );
    return existing.id;
  }

  const created = await scoped(model.subjectZScoreCalculationModel).create(
    {
      examinationSessionId: data.examinationSessionId,
      subjectId: data.subjectId,
      examScheduleId: data.examScheduleId || null,
      teacherId: data.teacherId || null,
      calculationType: data.calculationType || (data.teacherId ? "TEACHER" : "SUBJECT"),
      evaluatedStudentsCount: data.evaluatedStudentsCount || 0,
      classMean: data.classMean != null ? data.classMean : null,
      standardDev: data.standardDev != null ? data.standardDev : null,
      gradingId: data.gradingId || null,
      createdBy: data.createdBy || null,
    },
    { transaction },
  );
  return created.id;
}

export async function deleteSubjectZScoreCalculation({ examinationSessionId, subjectId, teacherId }, transaction) {
  const where = {
    examinationSessionId,
    subjectId,
  };
  if (teacherId != null) {
    where.teacherId = teacherId;
  }
  return scoped(model.subjectZScoreCalculationModel).destroy({
    where,
    transaction,
    individualHooks: true,
  });
}


