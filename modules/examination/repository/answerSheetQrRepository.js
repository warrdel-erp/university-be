import { Op, fn, col, literal } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { QUESTION_STATUS } from "../../../constant.js";

function examScheduleDetailInclude() {
  return {
    model: model.examScheduleModel,
    as: "examSchedule",
    attributes: [
      "examScheduleId",
      "examDate",
      "examTime",
      "duration",
      "term",
      "batchId",
      "type",
      "examinationSessionId",
      "maximumMarks",
    ],
    required: false,
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
        required: false,
        include: [
          {
            model: model.courseModel,
            as: "courseInfo",
            attributes: ["courseId", "courseName", "courseCode", "termType"],
            required: false,
          },
        ],
      },
    ],
  };
}

function mappedListExamScheduleInclude(
  examScheduleWhere,
  search,
  { selectAttributes = true } = {},
) {
  const subjectInclude = {
    model: model.subjectModel,
    as: "subjectSchedule",
    attributes: selectAttributes
      ? ["subjectId", "subjectName", "subjectCode"]
      : [],
    required: Boolean(search),
  };

  if (search) {
    const like = `%${search}%`;
    subjectInclude.where = {
      [Op.or]: [
        { subjectName: { [Op.like]: like } },
        { subjectCode: { [Op.like]: like } },
      ],
    };
  }

  return {
    model: model.examScheduleModel,
    as: "examSchedule",
    required: true,
    where: examScheduleWhere,
    attributes: selectAttributes
      ? [
          "examScheduleId",
          "examinationSessionId",
          "examDate",
          "examTime",
          "duration",
          "term",
          "type",
          "subjectId",
          "maximumMarks",
        ]
      : [],
    include: [subjectInclude],
  };
}

export async function countUnusedByInstitute(transaction) {
  return scoped(model.answerSheetQrModel).count({
    where: {
      studentId: { [Op.is]: null },
      examScheduleId: { [Op.is]: null },
    },
    transaction,
  });
}

export async function bulkCreateAnswerSheetQr(rows, transaction) {
  return scoped(model.answerSheetQrModel).bulkCreate(rows, { transaction, individualHooks: true });
}

export async function getAnswerSheetQrById(id, transaction) {
  return scoped(model.answerSheetQrModel).findOne({
    where: { id },
    attributes: ["id", "qr", "requestId", "studentId", "examScheduleId", "assignedToUser", "deadlineDate", "evaluatedAt", "obtainedMarks", "markingStatus", "fileUploadId", "instituteId", "universityId", "createdAt"],
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["studentId", "firstName", "middleName", "lastName", "enrollNumber", "scholarNumber"],
        required: false,
      },
      examScheduleDetailInclude(),
      {
        model: model.userModel,
        as: "assignedTeacher",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
      {
        model: model.s3FileModel,
        as: "s3File",
        required: false,
        attributes: ["id", "status", "s3Key", "originalName", "mime"],
      },
    ],
    transaction,
  });
}

export async function getAnswerSheetQrGenerationRequests(limit, offset) {
  const whereClause = {
    requestId: { [Op.not]: null },
  };

  const groupedRows = await scoped(model.answerSheetQrModel).findAll({
    where: whereClause,
    attributes: [
      "requestId",
      [fn("COUNT", col("id")), "totalQrs"],
      [fn("MAX", col("created_at")), "generatedAt"],
    ],
    group: ["requestId"],
    order: [[fn("MAX", col("created_at")), "DESC"]],
    limit,
    offset,
    raw: true,
  });

  const totalRequests = await scoped(model.answerSheetQrModel).count({
    where: whereClause,
    distinct: true,
    col: "requestId",
  });

  return { groupedRows, totalRequests };
}

export async function getAnswerSheetQrUsageByRequestId(requestId) {
  return scoped(model.answerSheetQrModel).findAll({
    where: { requestId },
    attributes: ["studentId", "examScheduleId"],
    raw: true,
  });
}

export async function getAnswerSheetQrsByRequestId(
  requestId,
  limit,
  offset
) {
  return scoped(model.answerSheetQrModel).findAndCountAll({
    where: { requestId },
    attributes: ["id", "qr", "requestId", "studentId", "examScheduleId", "assignedToUser", "deadlineDate", "evaluatedAt", "obtainedMarks", "fileUploadId", "instituteId", "universityId", "createdAt"],
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["studentId", "firstName", "middleName", "lastName", "enrollNumber", "scholarNumber"],
        required: false,
      },
      examScheduleDetailInclude(),
      {
        model: model.userModel,
        as: "assignedTeacher",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
    ],
    order: [["id", "DESC"]],
    limit,
    offset,
  });
}


export async function getScopedStudent(studentId, transaction) {
  return scoped(model.studentModel).findOne({
    where: { studentId },
    attributes: ["studentId", "instituteId", "universityId"],
    transaction,
  });
}

export async function getScopedExamSchedule(examScheduleId, transaction) {
  return scoped(model.examScheduleModel).findOne({
    where: { examScheduleId },
    attributes: ["examScheduleId", "examinationSessionId", "batchId", "term"],
    transaction,
  });
}

export async function hasStudentHallTicketForExamSession(
  studentId,
  examinationSessionId,
  transaction
) {
  const row = await scoped(model.studentHallTicketModel).findOne({
    where: { studentId, examinationSessionId },
    attributes: ["id"],
    transaction,
  });
  return Boolean(row);
}

export async function mapAnswerSheetQrOnce(
  qr,
  studentId,
  examScheduleId,
  transaction
) {
  const row = await scoped(model.answerSheetQrModel).findOne({
    where: { qr },
    transaction,
  });

  if (!row) return null;

  if (row.studentId && row.examScheduleId) {
    return { answerSheetAlreadyMapped: true, row };
  }

  const existingPair = await scoped(model.answerSheetQrModel).findOne({
    where: {
      studentId,
      examScheduleId,
      id: { [Op.ne]: row.id },
    },
    transaction,
  });

  if (existingPair) {
    return { studentExamAlreadyMapped: true, row };
  }

  await row.update({ studentId, examScheduleId }, { transaction, individualHooks: true });

  return { row, answerSheetAlreadyMapped: false, studentExamAlreadyMapped: false };
}

export async function getScopedUser(userId, transaction) {
  return scoped(model.userModel).findOne({
    where: { userId },
    attributes: ["userId", "userName", "email", "defaultInstituteId", "universityId"],
    transaction,
  });
}

export async function getAnswerSheetQrsByIds(ids, transaction) {
  return scoped(model.answerSheetQrModel).findAll({
    where: {
      id: { [Op.in]: ids },
    },
    attributes: [
      "id",
      "qr",
      "studentId",
      "examScheduleId",
      "assignedToUser",
      "assignmentId",
      "evaluatedAt",
      "obtainedMarks",
      "markingStatus",
      "fileUploadId",
      "instituteId",
      "universityId",
    ],
    transaction,
  });
}

export async function createEvaluationUserAssignment(payload, transaction) {
  return scoped(model.answersheetEvalutionUserAssignmentModel).create(payload, {
    transaction,
  });
}

export async function assignTeacherByAnswerSheetIds(
  ids,
  assignedToUserId,
  deadlineDate,
  assignmentId,
  transaction
) {
  const [affectedCount] = await scoped(model.answerSheetQrModel).update(
    {
      assignedToUser: assignedToUserId,
      deadlineDate,
      assignmentId,
    },
    {
      where: { id: { [Op.in]: ids } },
      transaction,
      individualHooks: true,
    }
  );
  return affectedCount;
}

export async function assignMarksByAnswerSheetId(
  id,
  obtainedMarks,
  evaluatedAt,
  transaction
) {
  const [affectedCount] = await scoped(model.answerSheetQrModel).update(
    { obtainedMarks, evaluatedAt, markingStatus: "pending" },
    {
      where: { id },
      transaction,
      individualHooks: true,
    }
  );
  return affectedCount;
}

/**
 * Bulk final-submit: set markingStatus to submit for the given IDs.
 * Keeps existing obtained_marks. Optionally scopes to assignedToUserId.
 */
export async function bulkFinalSubmitByIds(
  ids,
  assignedToUserId,
  evaluatedAt,
  transaction,
) {
  const where = {
    id: { [Op.in]: ids },
    obtainedMarks: { [Op.ne]: null },
  };
  if (assignedToUserId != null) {
    where.assignedToUser = Number(assignedToUserId);
  }

  const [affectedCount] = await scoped(model.answerSheetQrModel).update(
    { markingStatus: "submit", evaluatedAt },
    { where, transaction, individualHooks: true },
  );
  return affectedCount;
}

/**
 * Final-submit one sheet and overwrite obtained_marks.
 */
export async function finalSubmitWithObtainedMarksById(
  id,
  obtainedMarks,
  assignedToUserId,
  evaluatedAt,
  transaction,
) {
  const where = { id };
  if (assignedToUserId != null) {
    where.assignedToUser = Number(assignedToUserId);
  }

  const [affectedCount] = await scoped(model.answerSheetQrModel).update(
    { obtainedMarks, markingStatus: "submit", evaluatedAt },
    { where, transaction, individualHooks: true },
  );
  return affectedCount;
}

export async function countAnswerSheetQrsByIds(ids, transaction) {
  return scoped(model.answerSheetQrModel).count({
    where: { id: { [Op.in]: ids } },
    transaction,
  });
}

export async function getScriptsAssignedToTeacher(
  assignedToUserId,
  limit,
  offset,
  examinationSessionId,
  examScheduleId,
  status,
) {
  const where = {
    assignedToUser: assignedToUserId,
  };
  if (examScheduleId != null) {
    where.examScheduleId = Number(examScheduleId);
  }
  // submitted = checked (markingStatus submit)
  // saved = draft marks filled (pending + obtainedMarks set, including 0)
  if (status === "submitted") {
    where.markingStatus = "submit";
  } else if (status === "saved") {
    where.markingStatus = "pending";
    where.obtainedMarks = { [Op.ne]: null };
  }

  const examScheduleInclude = examScheduleDetailInclude();
  if (examinationSessionId != null) {
    examScheduleInclude.required = true;
    examScheduleInclude.where = {
      examinationSessionId: Number(examinationSessionId),
      ...buildScope(model.examScheduleModel),
    };
  }

  return scoped(model.answerSheetQrModel).findAndCountAll({
    where,
    attributes: ["id", "qr", "requestId", "studentId", "examScheduleId", "assignedToUser", "deadlineDate", "evaluatedAt", "obtainedMarks", "markingStatus", "fileUploadId", "createdAt"],
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["studentId", "firstName", "middleName", "lastName", "enrollNumber", "scholarNumber"],
        required: false,
      },
      examScheduleInclude,
      {
        model: model.userModel,
        as: "assignedTeacher",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
      {
        model: model.s3FileModel,
        as: "s3File",
        required: false,
        attributes: ["id", "status", "s3Key"],
      },
    ],
    order: [["id", "DESC"]],
    limit,
    offset,
    distinct: true,
  });
}

export async function getMySingleAssignedScript(id, assignedToUserId) {
  return scoped(model.answerSheetQrModel).findOne({
    where: {
      id,
      assignedToUser: assignedToUserId,
    },
    attributes: [
      "id",
      "qr",
      "requestId",
      "examScheduleId",
      "assignedToUser",
      "deadlineDate",
      "evaluatedAt",
      "obtainedMarks",
      "markingStatus",
      "fileUploadId",
      "createdAt",
    ],
    include: [
      examScheduleDetailInclude(),
      {
        model: model.s3FileModel,
        as: "s3File",
        required: false,
        attributes: ["id", "status", "s3Key"],
      },
    ],
  });
}

export async function findAnswerSheetByIdForQuestionPaper(
  answerSheetQrId,
  assignedToUserId,
) {
  const where = { id: Number(answerSheetQrId) };
  if (assignedToUserId != null) {
    where.assignedToUser = Number(assignedToUserId);
  }

  return scoped(model.answerSheetQrModel).findOne({
    where,
    attributes: ["id", "examScheduleId", "assignedToUser"],
  });
}

export async function findApprovedQuestionPaperByExamScheduleId(examScheduleId) {
  return model.questionPaperModel.findOne({
    where: {
      examScheduleId: Number(examScheduleId),
      finalApproval: QUESTION_STATUS.APPROVED,
    },
    attributes: [
      "id",
      "name",
      "examScheduleId",
      "blueprintId",
      "status",
      "finalApproval",
      "questionPaper",
      "totalMarks",
      "remarks",
      "createdAt",
      "updatedAt",
    ],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        where: buildScope(model.examScheduleModel),
        attributes: [
          "examScheduleId",
          "examinationSessionId",
          "subjectId",
          "examDate",
          "examTime",
          "maximumMarks",
          "term",
          "type",
        ],
      },
    ],
  });
}

/**
 * Answer sheets mapped to a student + exam schedule under the given session.
 */
export async function findExamScheduleIdsByWhere(where, options = {}) {
  return scoped(model.examScheduleModel).findAll({
    where,
    attributes: ["examScheduleId"],
    include: options.include,
    transaction: options.transaction,
  });
}

const MAPPED_ANSWER_SHEET_ATTRIBUTES = [
  "id",
  "qr",
  "studentId",
  "examScheduleId",
  "assignedToUser",
  "assignmentId",
  "deadlineDate",
  "evaluatedAt",
  "obtainedMarks",
  "markingStatus",
  "fileUploadId",
  "createdAt",
  "updatedAt",
];

function buildMappedAnswerSheetDetailIncludes() {
  return [
    {
      model: model.studentModel,
      as: "student",
      required: false,
      attributes: [
        "studentId",
        "firstName",
        "middleName",
        "lastName",
        "enrollNumber",
        "scholarNumber",
      ],
    },
    {
      model: model.s3FileModel,
      as: "s3File",
      required: false,
      attributes: ["id", "status", "s3Key", "originalName", "mime", "size"],
    },
    {
      model: model.userModel,
      as: "assignedTeacher",
      attributes: ["userId", "userName", "email"],
      required: false,
    },
    {
      model: model.answersheetEvalutionUserAssignmentModel,
      as: "evaluationAssignment",
      required: false,
      attributes: [
        "assignmentId",
        "assignedToUserId",
        "notes",
        "timestamp",
        "createdAt",
      ],
    },
  ];
}

export async function findAndCountMappedAnswerSheets(
  qrWhere,
  examScheduleWhere,
  limit,
  offset,
  options = {},
) {
  return scoped(model.answerSheetQrModel).findAndCountAll({
    where: qrWhere,
    attributes: MAPPED_ANSWER_SHEET_ATTRIBUTES,
    include: [
      mappedListExamScheduleInclude(examScheduleWhere, options.search),
      ...buildMappedAnswerSheetDetailIncludes(),
    ],
    order: [["id", "DESC"]],
    limit,
    offset,
    distinct: true,
    subQuery: false,
    transaction: options.transaction,
  });
}

export async function findAllMappedAnswerSheetsForGrouping(
  qrWhere,
  examScheduleWhere,
  options = {},
) {
  const examScheduleInclude = mappedListExamScheduleInclude(
    examScheduleWhere,
    null,
  );
  examScheduleInclude.attributes = [
    ...examScheduleInclude.attributes,
    "examinationSessionSlotId",
  ];
  examScheduleInclude.include = [
    {
      model: model.subjectModel,
      as: "subjectSchedule",
      attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
      required: false,
      include: [
        {
          model: model.courseModel,
          as: "courseInfo",
          attributes: ["courseId", "courseName", "courseCode", "termType"],
          required: false,
        },
      ],
    },
    {
      model: model.examinationSessionSlotModel,
      as: "examinationSessionSlot",
      attributes: [
        "examinationSessionSlotId",
        "slotNumber",
        "startTime",
        "endTime",
      ],
      required: false,
    },
  ];

  return scoped(model.answerSheetQrModel).findAll({
    where: qrWhere,
    attributes: MAPPED_ANSWER_SHEET_ATTRIBUTES,
    include: [examScheduleInclude, ...buildMappedAnswerSheetDetailIncludes()],
    order: [["id", "DESC"]],
    transaction: options.transaction,
  });
}

export async function findStudentSeatRoomsForSchedules(
  studentIds,
  examScheduleIds,
  options = {},
) {
  if (!studentIds?.length || !examScheduleIds?.length) return [];

  return scoped(model.studentExamSeatModel).findAll({
    where: {
      studentId: { [Op.in]: studentIds },
    },
    attributes: [
      "studentExamSeatId",
      "studentId",
      "examScheduleRoomCapacityId",
      "row",
      "column",
    ],
    include: [
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacity",
        required: true,
        attributes: [
          "examScheduleRoomCapacityId",
          "examScheduleId",
          "classRoomSectionId",
          "capacity",
        ],
        where: {
          examScheduleId: { [Op.in]: examScheduleIds },
          ...buildScope(model.examScheduleRoomCapacityModel),
        },
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            required: true,
            attributes: [
              "classRoomSectionId",
              "roomNumber",
              "capacity",
              "examCapacity",
            ],
            where: buildScope(model.classRoomModel),
            include: [
              {
                model: model.floorModel,
                as: "roomFloor",
                required: false,
                attributes: ["floorId", "name"],
                include: [
                  {
                    model: model.buildingModel,
                    as: "floorBuilding",
                    required: false,
                    attributes: ["buildingId", "name"],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    transaction: options.transaction,
  });
}

export async function findMaterialBundlesForRoomSlots(
  classRoomSectionIds,
  examDates,
  slotIds,
  options = {},
) {
  if (!classRoomSectionIds?.length || !examDates?.length || !slotIds?.length) {
    return [];
  }

  return scoped(model.examRoomMaterialBundleModel).findAll({
    where: {
      classRoomSectionId: { [Op.in]: classRoomSectionIds },
      examDate: { [Op.in]: examDates },
      examinationSessionSlotId: { [Op.in]: slotIds },
    },
    attributes: [
      "examRoomMaterialBundleId",
      "bundleCode",
      "qrUuid",
      "status",
      "examDate",
      "examinationSessionSlotId",
      "classRoomSectionId",
    ],
    include: [
      {
        model: model.classRoomModel,
        as: "classRoom",
        required: false,
        attributes: [
          "classRoomSectionId",
          "roomNumber",
          "capacity",
          "examCapacity",
        ],
        include: [
          {
            model: model.floorModel,
            as: "roomFloor",
            required: false,
            attributes: ["floorId", "name"],
            include: [
              {
                model: model.buildingModel,
                as: "floorBuilding",
                required: false,
                attributes: ["buildingId", "name"],
              },
            ],
          },
        ],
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
        ],
      },
    ],
    transaction: options.transaction,
  });
}

/**
 * One row per assignment. An assignment may cover multiple examScheduleIds
 * and answerSheetIds; those are nested under the assignment.
 *
 * Page distinct assignmentIds from answer_sheet_qr (belongsTo exam schedule)
 * so hasMany sheet joins cannot collapse LIMIT/OFFSET to fewer assignments.
 */
export async function findAndCountMappedAssignments(
  qrWhere,
  examScheduleWhere,
  limit,
  offset,
  options = {},
) {
  const examScheduleInclude = mappedListExamScheduleInclude(
    examScheduleWhere,
    options.search,
    { selectAttributes: false },
  );

  const assignmentScopeInclude = {
    model: model.answersheetEvalutionUserAssignmentModel,
    as: "evaluationAssignment",
    required: true,
    attributes: [],
    where: buildScope(model.answersheetEvalutionUserAssignmentModel),
  };

  const count = await scoped(model.answerSheetQrModel).count({
    where: qrWhere,
    include: [examScheduleInclude, assignmentScopeInclude],
    distinct: true,
    col: "assignment_id",
    transaction: options.transaction,
  });

  if (!count) {
    return { count: 0, rows: [] };
  }

  const idRows = await scoped(model.answerSheetQrModel).findAll({
    attributes: ["assignmentId"],
    where: qrWhere,
    include: [examScheduleInclude, assignmentScopeInclude],
    group: ["answer_sheet_qr.assignment_id"],
    order: [[col("answer_sheet_qr.assignment_id"), "DESC"]],
    limit,
    offset,
    subQuery: false,
    raw: true,
    transaction: options.transaction,
  });

  const assignmentIds = [];
  for (const row of idRows) {
    const assignmentId = Number(row.assignmentId ?? row.assignment_id);
    if (assignmentId) {
      assignmentIds.push(assignmentId);
    }
  }

  if (!assignmentIds.length) {
    return { count, rows: [] };
  }

  const rows = await scoped(
    model.answersheetEvalutionUserAssignmentModel,
  ).findAll({
    where: { assignmentId: { [Op.in]: assignmentIds } },
    attributes: [
      "assignmentId",
      "assignedToUserId",
      "notes",
      "timestamp",
      "academicYearId",
      "createdBy",
      "createdAt",
      "updatedAt",
    ],
    include: [
      {
        model: model.userModel,
        as: "assignedEvaluator",
        attributes: ["userId", "userName", "email"],
        required: true,
      },
      {
        model: model.answerSheetQrModel,
        as: "answerSheetQrs",
        required: true,
        where: qrWhere,
        attributes: [
          "examScheduleId",
          "deadlineDate",
          "evaluatedAt",
          "markingStatus",
          "updatedAt",
        ],
        include: [
          mappedListExamScheduleInclude(examScheduleWhere, options.search),
        ],
      },
    ],
    order: [["assignmentId", "DESC"]],
    transaction: options.transaction,
  });

  const rowsById = new Map();
  for (const row of rows) {
    rowsById.set(Number(row.assignmentId), row);
  }

  const orderedRows = [];
  for (const assignmentId of assignmentIds) {
    const row = rowsById.get(assignmentId);
    if (row) {
      orderedRows.push(row);
    }
  }

  return { count, rows: orderedRows };
}

export async function getEvaluationAssignmentById(assignmentId) {
  return scoped(model.answersheetEvalutionUserAssignmentModel).findOne({
    where: { assignmentId },
    attributes: [
      "assignmentId",
      "universityId",
      "instituteId",
      "academicYearId",
      "assignedToUserId",
      "notes",
      "timestamp",
      "createdBy",
      "updatedBy",
      "createdAt",
      "updatedAt",
    ],
    include: [
      {
        model: model.userModel,
        as: "assignedEvaluator",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
      {
        model: model.userModel,
        as: "createdByUser",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
      {
        model: model.userModel,
        as: "updatedByUser",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
      {
        model: model.acedmicYearModel,
        as: "academicYear",
        attributes: [
          "academicYearId",
          "yearTitle",
          "startingDate",
          "endingDate",
          "isActive",
        ],
        required: false,
      },
    ],
  });
}

export async function findAnswerSheetsByAssignmentId(assignmentId) {
  return scoped(model.answerSheetQrModel).findAll({
    where: { assignmentId },
    attributes: [
      "id",
      "qr",
      "requestId",
      "examScheduleId",
      "assignedToUser",
      "assignmentId",
      "deadlineDate",
      "evaluatedAt",
      "obtainedMarks",
      "markingStatus",
      "fileUploadId",
      "createdAt",
      "updatedAt",
    ],
    include: [
      examScheduleDetailInclude(),
      {
        model: model.s3FileModel,
        as: "s3File",
        required: false,
        attributes: ["id", "status", "s3Key"],
      },
      {
        model: model.userModel,
        as: "assignedTeacher",
        attributes: ["userId", "userName", "email"],
        required: false,
      },
    ],
    order: [["id", "ASC"]],
  });
}

export async function findAssignmentAnswerSheetStats(assignmentId) {
  const today = new Date().toISOString().slice(0, 10);

  const row = await scoped(model.answerSheetQrModel).findOne({
    attributes: [
      [fn("COUNT", col("id")), "totalAssigned"],
      [
        fn(
          "SUM",
          literal("CASE WHEN marking_status = 'submit' THEN 1 ELSE 0 END"),
        ),
        "graded",
      ],
      [
        fn(
          "SUM",
          literal("CASE WHEN marking_status <> 'submit' THEN 1 ELSE 0 END"),
        ),
        "notChecked",
      ],
      [
        fn(
          "SUM",
          literal(
            `CASE WHEN marking_status <> 'submit' AND deadline_date IS NOT NULL AND deadline_date < '${today}' THEN 1 ELSE 0 END`,
          ),
        ),
        "overdue",
      ],
      [
        fn(
          "SUM",
          literal(
            `CASE WHEN marking_status <> 'submit' AND deadline_date = '${today}' THEN 1 ELSE 0 END`,
          ),
        ),
        "dueToday",
      ],
      [fn("MAX", col("deadline_date")), "deadlineDate"],
    ],
    where: { assignmentId },
    raw: true,
  });

  return {
    totalAssigned: Number(row?.totalAssigned ?? 0),
    graded: Number(row?.graded ?? 0),
    notChecked: Number(row?.notChecked ?? 0),
    overdue: Number(row?.overdue ?? 0),
    dueToday: Number(row?.dueToday ?? 0),
    deadlineDate: row?.deadlineDate ?? null,
  };
}

export async function findAnswerSheetSkuStatsByExaminationSession(
  examinationSessionId,
) {
  const today = new Date().toISOString().slice(0, 10);

  const row = await scoped(model.answerSheetQrModel).findOne({
    attributes: [
      [fn("COUNT", col("answer_sheet_qr.id")), "totalAssigned"],
      [
        fn(
          "SUM",
          literal(
            "CASE WHEN answer_sheet_qr.marking_status = 'submit' THEN 1 ELSE 0 END",
          ),
        ),
        "graded",
      ],
      [
        fn(
          "SUM",
          literal(
            "CASE WHEN answer_sheet_qr.marking_status <> 'submit' THEN 1 ELSE 0 END",
          ),
        ),
        "notChecked",
      ],
      [
        fn(
          "SUM",
          literal(
            `CASE WHEN answer_sheet_qr.marking_status <> 'submit' AND answer_sheet_qr.deadline_date IS NOT NULL AND answer_sheet_qr.deadline_date < '${today}' THEN 1 ELSE 0 END`,
          ),
        ),
        "overdue",
      ],
      [
        fn(
          "SUM",
          literal(
            `CASE WHEN answer_sheet_qr.marking_status <> 'submit' AND answer_sheet_qr.deadline_date = '${today}' THEN 1 ELSE 0 END`,
          ),
        ),
        "dueToday",
      ],
    ],
    where: {
      studentId: { [Op.ne]: null },
      examScheduleId: { [Op.ne]: null },
    },
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: [],
        where: { examinationSessionId },
      },
    ],
    raw: true,
    subQuery: false,
  });

  return {
    totalAssigned: Number(row?.totalAssigned ?? 0),
    graded: Number(row?.graded ?? 0),
    notChecked: Number(row?.notChecked ?? 0),
    overdue: Number(row?.overdue ?? 0),
    dueToday: Number(row?.dueToday ?? 0),
  };
}

export async function findMyAnswerSheetSkuStats(
  assignedToUserId,
  examinationSessionId = null,
) {
  const today = new Date().toISOString().slice(0, 10);

  const where = {
    assignedToUser: assignedToUserId,
  };

  const include = [];
  if (examinationSessionId != null) {
    include.push({
      model: model.examScheduleModel,
      as: "examSchedule",
      required: true,
      attributes: [],
      where: {
        examinationSessionId: Number(examinationSessionId),
        ...buildScope(model.examScheduleModel),
      },
    });
  }

  const row = await scoped(model.answerSheetQrModel).findOne({
    attributes: [
      [fn("COUNT", col("answer_sheet_qr.id")), "totalAssigned"],
      [
        fn(
          "SUM",
          literal(
            "CASE WHEN answer_sheet_qr.marking_status = 'submit' THEN 1 ELSE 0 END",
          ),
        ),
        "graded",
      ],
      [
        fn(
          "SUM",
          literal(
            "CASE WHEN answer_sheet_qr.marking_status <> 'submit' THEN 1 ELSE 0 END",
          ),
        ),
        "notChecked",
      ],
      [
        fn(
          "SUM",
          literal(
            `CASE WHEN answer_sheet_qr.marking_status <> 'submit' AND answer_sheet_qr.deadline_date IS NOT NULL AND answer_sheet_qr.deadline_date < '${today}' THEN 1 ELSE 0 END`,
          ),
        ),
        "overdue",
      ],
      [
        fn(
          "SUM",
          literal(
            `CASE WHEN answer_sheet_qr.marking_status <> 'submit' AND answer_sheet_qr.deadline_date = '${today}' THEN 1 ELSE 0 END`,
          ),
        ),
        "dueToday",
      ],
    ],
    where,
    include: include.length > 0 ? include : undefined,
    raw: true,
    subQuery: false,
  });

  return {
    totalAssigned: Number(row?.totalAssigned ?? 0),
    graded: Number(row?.graded ?? 0),
    notChecked: Number(row?.notChecked ?? 0),
    overdue: Number(row?.overdue ?? 0),
    dueToday: Number(row?.dueToday ?? 0),
  };
}

/**
 * Examination sessions for an evaluator, reverse-populated from assigned answer sheets.
 * Nesting comes from associations: session → terms + examSchedules → subject → course.
 */
export async function findMyEvaluationExaminationSessions(assignedToUserId) {
  return scoped(model.examinationSessionModel).findAll({
    attributes: [
      "examinationSessionId",
      "sessionName",
      "examStartDate",
      "examEndDate",
      "evaluationStartDate",
      "evaluationDeadline",
      "assessmentTypeId",
    ],
    include: [
      {
        model: model.examinationSessionTermModel,
        as: "examinationSessionTerms",
        required: false,
        attributes: [
          "examinationSessionTermId",
          "examinationSessionId",
          "term",
          "includeElectives",
          "remarks",
        ],
      },
      {
        model: model.examScheduleModel,
        as: "examSchedules",
        required: true,
        attributes: [
          "examScheduleId",
          "examDate",
          "examTime",
          "term",
          "type",
          "subjectId",
          "batchId",
          "maximumMarks",
        ],
        include: [
          {
            model: model.answerSheetQrModel,
            as: "answerSheetQrs",
            required: true,
            where: { assignedToUser: assignedToUserId },
            attributes: ["id", "evaluatedAt", "markingStatus"],
          },
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            required: true,
            attributes: [
              "subjectId",
              "subjectName",
              "subjectCode",
              "courseId",
            ],
            include: [
              {
                model: model.courseModel,
                as: "courseInfo",
                required: true,
                attributes: [
                  "courseId",
                  "courseName",
                  "courseCode",
                  "termType",
                ],
              },
            ],
          },
        ],
      },
    ],
    order: [["examinationSessionId", "DESC"]],
  });
}
