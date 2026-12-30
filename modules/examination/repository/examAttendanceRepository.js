import sequelize from "../../../database/sequelizeConfig.js";
import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { EXAM_SCHEDULE_ACTIVE_STATUSES } from "../../../constant.js";

export { sequelize };

if (!model.examScheduleRoomCapacityModel.associations.examInvigilatorAssignments) {
  model.examScheduleRoomCapacityModel.hasMany(model.examInvigilatorAssignmentModel, {
    foreignKey: "classRoomSectionId",
    sourceKey: "classRoomSectionId",
    as: "examInvigilatorAssignments",
  });
}

async function assertScopedExamSchedule(examScheduleId, transaction) {
  return scoped(model.examScheduleModel).findOne({
    where: { examScheduleId },
    attributes: ["examScheduleId"],
    transaction,
  });
}

export async function createExamAttendance(data, options = {}) {
  if (data.examScheduleId) {
    const schedule = await assertScopedExamSchedule(data.examScheduleId, options.transaction);
    if (!schedule) {
      throw new Error("Exam schedule not found");
    }
  }
  return await scoped(model.examAttendanceModel).create(data, options);
}

export async function getAllExamAttendance(academicYearId) {
  return await scoped(model.examAttendanceModel).findAll({
    attributes: {
      exclude: ["createdAt", "updatedAt", "updatedBy", "createdBy"],
    },
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["student_id", "first_name", "last_name", "scholar_number"],
        where: buildScope(model.studentModel),
        required: false,
      },
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        attributes: ["examScheduleId", "examDate", "term"],
        required: true,
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "examScheduleRoomCapacity",
        attributes: [
          "examScheduleRoomCapacityId",
          "classRoomSectionId",
          "capacity",
        ],
        required: false,
      },
      {
        model: model.studentExamSeatModel,
        as: "studentExamSeat",
        attributes: ["studentExamSeatId", "row", "column"],
        required: false,
      },
      {
        model: model.userModel,
        as: "markerUser",
        attributes: ["universityId", "userId", "userName"],
      },
    ],
  });
}

export async function getSingleExamAttendance(examAttendanceId) {
  const record = await scoped(model.examAttendanceModel).findOne({
    attributes: {
      exclude: ["createdAt", "updatedAt", "updatedBy", "createdBy"],
    },
    where: { examAttendanceId },
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["student_id", "first_name", "last_name", "scholar_number"],
        where: buildScope(model.studentModel),
        required: false,
      },
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        attributes: ["examScheduleId", "examDate", "term"],
        required: true,
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "examScheduleRoomCapacity",
        attributes: [
          "examScheduleRoomCapacityId",
          "classRoomSectionId",
          "capacity",
        ],
        required: false,
      },
      {
        model: model.studentExamSeatModel,
        as: "studentExamSeat",
        attributes: ["studentExamSeatId", "row", "column"],
        required: false,
      },
      {
        model: model.userModel,
        as: "markerUser",
        attributes: ["universityId", "userId", "userName"],
      },
    ],
  });
  return record;
}

export async function updateExamAttendances(attendances, options = {}) {
  const updatedRecords = [];
  for (const record of attendances) {
    const { examAttendanceId, ...data } = record;
    const existing = await scoped(model.examAttendanceModel).findOne({
      where: { examAttendanceId },
      attributes: ["examAttendanceId"],
      ...options,
    });
    if (!existing) {
      continue;
    }
    const [updatedRows] = await scoped(model.examAttendanceModel).update(data, {
      where: { examAttendanceId },
      ...options,
    });
    if (updatedRows > 0) {
      const updatedRecord = await scoped(model.examAttendanceModel).findByPk(
        examAttendanceId,
        options,
      );
      updatedRecords.push(updatedRecord);
    }
  }
  return updatedRecords;
}

export async function deleteExamAttendance(examAttendanceId, options = {}) {
  const existing = await scoped(model.examAttendanceModel).findOne({
    where: { examAttendanceId },
    attributes: ["examAttendanceId"],
    ...options,
  });
  if (!existing) {
    return false;
  }
  const deletedRows = await scoped(model.examAttendanceModel).destroy({
    where: { examAttendanceId },
    ...options,
  });
  return deletedRows > 0;
}

export async function findAndCountSchedules(
  where,
  subjectWhere,
  limit,
  offset,
) {
  const scheduleWhere = {
    ...where,
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  const result = await scoped(model.examScheduleModel).findAndCountAll({
    where: scheduleWhere,
    attributes: [
      "examScheduleId",
      "examDate",
      "term",
      "sessionId",
      "examinationSessionId",
      "examinationSessionSlotId",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
        where: Object.keys(subjectWhere).length > 0 ? subjectWhere : undefined,
        required:
          Object.keys(subjectWhere).length > 0 || where[Op.or] ? true : false,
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
        where: buildScope(model.examinationSessionSlotModel),
        required: false,
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        attributes: [
          "examScheduleRoomCapacityId",
          "classRoomSectionId",
          "capacity",
        ],
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            attributes: ["classRoomSectionId", "roomNumber"],
          },
          {
            model: model.examAttendanceModel,
            as: "examAttendances",
            attributes: ["examAttendanceId", "attendanceStatus"],
            required: false,
          },
          {
            model: model.studentExamSeatModel,
            as: "seats",
            attributes: ["studentExamSeatId"],
          },
        ],
      },
    ],
    distinct: true,
    limit,
    offset,
    order: [["examDate", "ASC"]],
  });

  const examDates = [];
  const slotIds = [];
  const classRoomSectionIds = [];

  result.rows.forEach((schedule) => {
    if (schedule.examDate && !examDates.includes(schedule.examDate)) {
      examDates.push(schedule.examDate);
    }
    if (
      schedule.examinationSessionSlotId &&
      !slotIds.includes(schedule.examinationSessionSlotId)
    ) {
      slotIds.push(schedule.examinationSessionSlotId);
    }
    (schedule.roomCapacities || []).forEach((room) => {
      if (
        room.classRoomSectionId &&
        !classRoomSectionIds.includes(room.classRoomSectionId)
      ) {
        classRoomSectionIds.push(room.classRoomSectionId);
      }
    });
  });

  let assignments = [];
  if (
    examDates.length > 0 &&
    slotIds.length > 0 &&
    classRoomSectionIds.length > 0
  ) {
    assignments = await scoped(model.examInvigilatorAssignmentModel).findAll({
      where: {
        examDate: { [Op.in]: examDates },
        examinationSessionSlotId: { [Op.in]: slotIds },
        classRoomSectionId: { [Op.in]: classRoomSectionIds },
        ...buildScope(model.examInvigilatorAssignmentModel),
      },
      attributes: [
        "examInvigilatorAssignmentId",
        "examDate",
        "examinationSessionSlotId",
        "classRoomSectionId",
      ],
      raw: true,
    });
  }

  const assignmentSet = new Set();
  assignments.forEach((inv) => {
    assignmentSet.add(
      `${inv.examDate}_${inv.examinationSessionSlotId}_${inv.classRoomSectionId}`,
    );
  });

  result.rows.forEach((schedule) => {
    (schedule.roomCapacities || []).forEach((room) => {
      const key = `${schedule.examDate}_${schedule.examinationSessionSlotId}_${room.classRoomSectionId}`;
      room.setDataValue("isInvigilatorAssigned", assignmentSet.has(key));
    });
  });

  return result;
}

export async function getScheduleDetails(examScheduleId) {
  return scoped(model.examScheduleModel).findOne({
    where: { examScheduleId },
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectName", "subjectCode"],
      },
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        attributes: ["startTime", "endTime"],
      },
    ],
  });
}

export async function getRoomCapacityDetails(examScheduleRoomCapacityId) {
  return scoped(model.examScheduleRoomCapacityModel).findOne({
    where: { examScheduleRoomCapacityId },
    include: [
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["classRoomSectionId", "roomNumber"],
      },
    ],
  });
}

export async function getRoomCapacityById(examScheduleRoomCapacityId) {
  return scoped(model.examScheduleRoomCapacityModel).findOne({
    where: { examScheduleRoomCapacityId },
  });
}

export async function updateRoomCapacityStatus(
  examScheduleRoomCapacityId,
  status,
  transaction = null,
) {
  const options = transaction ? { transaction } : {};
  return scoped(model.examScheduleRoomCapacityModel).update(
    { status },
    {
      where: { examScheduleRoomCapacityId },
      ...options,
    },
  );
}

export async function getInvigilators(
  examinationSessionSlotId,
  examDate,
  classRoomSectionId,
) {
  return scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      examinationSessionSlotId,
      examDate,
      classRoomSectionId,
      role: "INVIGILATOR",
    },
    include: [
      {
        model: model.userModel,
        as: "user",
        attributes: ["userId", "userName"],
      },
    ],
  });
}

export async function getStudentSeats(examScheduleRoomCapacityId) {
  return scoped(model.studentExamSeatModel).findAll({
    where: { examScheduleRoomCapacityId },
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: [
          "studentId",
          "firstName",
          "lastName",
          "scholarNumber",
          "enrollNumber",
          "admissionNumber",
        ],
      },
    ],
  });
}

export async function getAttendances(
  examScheduleId,
  examScheduleRoomCapacityId,
) {
  return scoped(model.examAttendanceModel).findAll({
    where: {
      examScheduleId,
      examScheduleRoomCapacityId,
    },
  });
}

export async function findAttendance(
  examScheduleId,
  examScheduleRoomCapacityId,
  studentId,
  transaction,
) {
  return scoped(model.examAttendanceModel).findOne({
    where: {
      examScheduleId,
      examScheduleRoomCapacityId,
      studentId,
    },
    transaction,
  });
}

export async function updateAttendance(
  attendanceRecord,
  updateData,
  transaction,
) {
  return attendanceRecord.update(updateData, { transaction });
}

export async function createAttendance(attendanceData, transaction) {
  return scoped(model.examAttendanceModel).create(attendanceData, {
    transaction,
  });
}

export async function getExamScheduleById(examScheduleId) {
  return scoped(model.examScheduleModel).findOne({
    where: { examScheduleId },
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "subjectName", "subjectCode"],
      },
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        attributes: ["startTime", "endTime"],
      },
    ],
  });
}

export async function getRoomCapacitiesByExamScheduleId(examScheduleId) {
  return scoped(model.examScheduleRoomCapacityModel).findAll({
    where: { examScheduleId },
    include: [
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["classRoomSectionId", "roomNumber"],
      },
    ],
  });
}

export async function getStudentCountsByRoomCapacityIds(ids) {
  if (!ids || ids.length === 0) return [];
  return model.studentExamSeatModel.findAll({
    where: {
      examScheduleRoomCapacityId: { [Op.in]: ids },
    },
    attributes: [
      "examScheduleRoomCapacityId",
      [sequelize.fn("COUNT", sequelize.col("student_id")), "studentCount"],
    ],
    group: ["examScheduleRoomCapacityId"],
    raw: true,
  });
}

export async function getAttendanceStatusByExamSchedule(
  examScheduleId,
  roomCapacityIds,
) {
  if (!roomCapacityIds || roomCapacityIds.length === 0) return [];
  return scoped(model.examScheduleRoomCapacityModel).findAll({
    where: {
      examScheduleId,
      examScheduleRoomCapacityId: { [Op.in]: roomCapacityIds },
    },
    attributes: ["examScheduleRoomCapacityId", "status"],
  });
}

export async function getInvigilatorsByRooms({
  examDate,
  examinationSessionSlotId,
  classRoomSectionIds,
}) {
  if (!classRoomSectionIds || classRoomSectionIds.length === 0) return [];
  return scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      examDate,
      examinationSessionSlotId,
      classRoomSectionId: { [Op.in]: classRoomSectionIds },
      role: "INVIGILATOR",
    },
    include: [
      {
        model: model.userModel,
        as: "user",
        attributes: ["userId", "userName"],
      },
    ],
  });
}

export async function getSchedulesForSummary(examinationSessionId, filters) {
  const { courseId, sessionId, term, examDate, examinationSessionSlotId } =
    filters;

  const where = {
    examinationSessionId: Number(examinationSessionId),
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (examDate) {
    where.examDate = examDate;
  }
  if (examinationSessionSlotId) {
    where.examinationSessionSlotId = Number(examinationSessionSlotId);
  }
  if (sessionId) {
    where.sessionId = Number(sessionId);
  }
  if (term) {
    where.term = Number(term);
  }

  const subjectWhere = {};
  if (courseId) {
    subjectWhere.courseId = Number(courseId);
  }

  return scoped(model.examScheduleModel).findAll({
    where,
    attributes: ["examScheduleId", "examDate"],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "courseId"],
        where: Object.keys(subjectWhere).length > 0 ? subjectWhere : undefined,
        required: Object.keys(subjectWhere).length > 0 ? true : false,
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        attributes: ["examScheduleRoomCapacityId", "status"],
        required: false,
        include: [
          {
            model: model.studentExamSeatModel,
            as: "seats",
            attributes: ["studentExamSeatId"],
            required: true,
          },
        ],
      },
    ],
  });
}

export async function getAttendancesWithStudent(
  examScheduleId,
  examScheduleRoomCapacityId,
) {
  return scoped(model.examAttendanceModel).findAll({
    where: {
      examScheduleId,
      examScheduleRoomCapacityId,
    },
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: [
          "studentId",
          "firstName",
          "lastName",
          "scholarNumber",
          "enrollNumber",
          "admissionNumber",
        ],
      },
      {
        model: model.studentExamSeatModel,
        as: "studentExamSeat",
        attributes: ["row", "column"],
      },
    ],
  });
}

export async function getAttendanceCountsByRoom(examScheduleId) {
  return scoped(model.examAttendanceModel).findAll({
    where: { examScheduleId },
    attributes: [
      "examScheduleRoomCapacityId",
      "attendanceStatus",
      [sequelize.fn("COUNT", sequelize.col("exam_attendance_id")), "count"],
    ],
    group: ["examScheduleRoomCapacityId", "attendanceStatus"],
    raw: true,
  });
}

export async function getAttendanceCountsForRoomCapacities(roomCapacityIds) {
  if (!roomCapacityIds || roomCapacityIds.length === 0) return [];
  return scoped(model.examAttendanceModel).findAll({
    where: {
      examScheduleRoomCapacityId: { [Op.in]: roomCapacityIds }
    },
    attributes: [
      "examScheduleRoomCapacityId",
      "attendanceStatus",
      [sequelize.fn("COUNT", sequelize.col("exam_attendance_id")), "count"]
    ],
    group: ["examScheduleRoomCapacityId", "attendanceStatus"],
    raw: true
  });
}

export async function getInvigilatorAssignmentsForSchedules({ examDates, slotIds, classRoomSectionIds }) {
  if (!examDates.length || !slotIds.length || !classRoomSectionIds.length) return [];
  return scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      examDate: { [Op.in]: examDates },
      examinationSessionSlotId: { [Op.in]: slotIds },
      classRoomSectionId: { [Op.in]: classRoomSectionIds }
    },
    attributes: ["examDate", "examinationSessionSlotId", "classRoomSectionId"],
    raw: true
  });
}

export async function getRoomCapacitiesForRoomSlot(classRoomSectionId, examDate, examinationSessionSlotId, transaction = null) {
  return await model.examScheduleRoomCapacityModel.findAll({
    where: { classRoomSectionId },
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        where: {
          examDate,
          examinationSessionSlotId,
          scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
        },
        include: [
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            attributes: ["subjectId", "subjectName", "subjectCode"],
            required: false,
            include: [
              {
                model: model.courseModel,
                as: "courseInfo",
                attributes: ["courseName"],
                required: false,
              }
            ]
          },
          {
            model: model.examinationSessionSlotModel,
            as: "examinationSessionSlot",
            attributes: ["examinationSessionSlotId", "startTime", "endTime"],
            required: false,
          }
        ]
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["classRoomSectionId", "roomNumber"],
        required: false,
      }
    ],
    transaction
  });
}

export async function getStudentSeatsByCapacityIds(capacityIds, transaction = null) {
  return await model.studentExamSeatModel.findAll({
    where: { examScheduleRoomCapacityId: { [Op.in]: capacityIds } },
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: [
          "studentId",
          "firstName",
          "lastName",
          "scholarNumber",
          "enrollNumber",
          "admissionNumber",
        ],
      }
    ],
    transaction
  });
}

export async function getAttendancesByCapacityIds(capacityIds, transaction = null) {
  return await model.examAttendanceModel.findAll({
    where: { examScheduleRoomCapacityId: { [Op.in]: capacityIds } },
    transaction
  });
}

