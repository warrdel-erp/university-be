import * as model from "../../../models/index.js";
import { Op, fn, col } from "sequelize";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { doTimeSlotsOverlap, getTimeSlotRange } from "../../../utility/timeSlot.js";
import { EXAM_SCHEDULE_INACTIVE_STATUSES } from "../../../constant.js";

export async function assertScopedExamSchedule(examScheduleId, options = {}) {
  const { transaction, attributes = ['examScheduleId'] } = options;
  return scoped(model.examScheduleModel).findOne({
    where: { examScheduleId },
    attributes,
    transaction,
  });
}

async function assertScopedRoomCapacity(examScheduleRoomCapacityId, transaction) {
  return model.examScheduleRoomCapacityModel.findOne({
    where: { examScheduleRoomCapacityId },
    attributes: [
      'examScheduleRoomCapacityId',
      'examScheduleId',
      'classRoomSectionId',
      'capacity',
      'columns',
      'orderKey',
    ],
    transaction,
    include: [{
      model: model.examScheduleModel,
      as: 'examSchedule',
      required: true,
      where: buildScope(model.examScheduleModel),
      attributes: ['examScheduleId'],
    }],
  });
}

const activeRoomHierarchyInclude = () => ({
  model: model.floorModel,
  as: "roomFloor",
  attributes: [],
  required: true,
  paranoid: true,
  include: [
    {
      model: model.buildingModel,
      as: "floorBuilding",
      attributes: [],
      required: true,
      paranoid: true,
      include: [
        {
          model: model.campusModel,
          as: "campusbuilding",
          attributes: [],
          required: true,
          paranoid: true,
          where: buildScope(model.campusModel),
        },
      ],
    },
  ],
});

function getScheduleRange(schedule) {
  const slot = schedule.examSchedule?.examinationSessionSlot;
  return getTimeSlotRange({
    startTime: slot?.startTime || schedule.examSchedule?.examTime,
    endTime: slot?.endTime,
    duration: slot?.durationMinutes ?? schedule.examSchedule?.duration,
  });
}

function isOverlappingSchedule(schedule, startMinutes, endMinutes) {
  return doTimeSlotsOverlap(getScheduleRange(schedule), { startMinutes, endMinutes });
}

export async function findOccupiedRoomIdsByClassSchedule(day, startTime, endTime, examDate) {
  const targetRange = getTimeSlotRange({ startTime, endTime });
  if (!targetRange) return [];

  const dateCells = await model.timeTableCellDateWiseModel.findAll({
    where: { 
      date: examDate,
      classRoomSectionId: { [Op.not]: null }
    },
    attributes: ['classRoomSectionId'],
    include: [{
      model: model.timeTableCellModel,
      as: 'timeTableCell',
      attributes: ['timeTableCellId'],
      required: true,
      include: [{
        model: model.timeTableStructurePeriodsModel,
        as: 'timeTablecreation',
        attributes: ['startTime', 'endTime'],
        required: true,
      }]
    }],
    raw: true,
  });

  const busyRoomIds = new Set();
  for (const row of dateCells) {
    const periodStart = row['timeTableCell.timeTablecreation.startTime'];
    const periodEnd = row['timeTableCell.timeTablecreation.endTime'];
    const periodRange = getTimeSlotRange({ startTime: periodStart, endTime: periodEnd });
    
    if (periodRange && doTimeSlotsOverlap(targetRange, periodRange)) {
      busyRoomIds.add(row.classRoomSectionId);
    }
  }

  return [...busyRoomIds];
}

export async function addExamRoomCapacity(data, transaction) {
  const schedule = await assertScopedExamSchedule(data.examScheduleId, { transaction });
  if (!schedule) {
    throw new Error('Exam schedule not found');
  }
  return scoped(model.examScheduleRoomCapacityModel).create(data, { transaction });
}

export async function bulkAddExamRoomCapacity(data, transaction) {
  if (data?.length) {
    const schedule = await assertScopedExamSchedule(data[0].examScheduleId, { transaction });
    if (!schedule) {
      throw new Error('Exam schedule not found');
    }
  }
  return scoped(model.examScheduleRoomCapacityModel).bulkCreate(data, { transaction, individualHooks: true });
}

export async function updateExamRoomCapacity(examScheduleRoomCapacityId, data, transaction) {
  const capacity = await assertScopedRoomCapacity(examScheduleRoomCapacityId, transaction);
  if (!capacity) {
    throw new Error('Exam schedule room capacity not found');
  }
  await model.examScheduleRoomCapacityModel.update(data, {
    where: { examScheduleRoomCapacityId },
    transaction,
    individualHooks: true,
  });
  return true;
}

export async function deleteExamRoomCapacity(examScheduleRoomCapacityId, transaction) {
  const capacity = await assertScopedRoomCapacity(examScheduleRoomCapacityId, transaction);
  if (!capacity) {
    return 0;
  }
  return await model.examScheduleRoomCapacityModel.destroy({
    where: { examScheduleRoomCapacityId },
    transaction,
    individualHooks: true,
  });
}

export async function getExamRoomCapacityById(examScheduleRoomCapacityId) {
  return await assertScopedRoomCapacity(examScheduleRoomCapacityId);
}

export async function getRoomsByExamScheduleId(examScheduleId, transaction = null) {
  const schedule = await assertScopedExamSchedule(examScheduleId, { transaction });
  if (!schedule) {
    return [];
  }
  const rows = await model.examScheduleRoomCapacityModel.findAll({
    where: { examScheduleId },
    attributes: [
      "examScheduleRoomCapacityId",
      "examScheduleId",
      "classRoomSectionId",
      "capacity",
      "columns",
      "orderKey",
    ],
    include: [
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: [
          "classRoomSectionId",
          "roomNumber",
          "capacity",
          "examCapacity",
          "examCapacityColumns",
        ],
        required: true,
        paranoid: true,
      },
    ],
    order: [["orderKey", "ASC"]],
    transaction,
  });

  return rows.map((row) => row.get({ plain: true }));
}

export async function updateExamRoomCapacityOrderKey(examScheduleRoomCapacityId, orderKey, transaction = null) {
  await model.examScheduleRoomCapacityModel.update(
    { orderKey },
    {
      where: { examScheduleRoomCapacityId },
      transaction,
      individualHooks: true,
    }
  );
}

export async function getExamScheduleSlot(examScheduleId) {
  return await scoped(model.examScheduleModel).findByPk(examScheduleId, {
    attributes: [
      "examScheduleId",
      "examDate",
      "examTime",
      "duration",
      "examinationSessionSlotId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "subjectId",
      "term",
      "examinationSessionId",
      "assessmentPlanSubjectMappingId",
      "published",
      "scheduledStatus",
    ],
    include: [
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        attributes: ["examinationSessionSlotId", "startTime", "endTime", "durationMinutes"],
        required: false,
        paranoid: true,
      },
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch", "sessionId"],
        required: false,
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            required: false,
          },
        ],
      },
      {
        model: model.curriculumSubjectTermMappingModel,
        as: "curriculumSubjectTermMapping",
        attributes: ["curriculumSubjectTermMappingId", "curriculumId", "term", "subjectId"],
        required: false,
        include: [
          {
            model: model.curriculumModel,
            as: "curriculum",
            attributes: ["curriculumId", "courseId"],
            required: false,
          },
        ],
      },
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "courseId", "subjectName", "subjectCode"],
        required: false,
      }
    ],
    paranoid: true,
    nest: true,
    raw: true,
  });
}

export async function findOverlappingExamBusyRoomIds(examDate, excludeExamScheduleId, startMinutes, endMinutes) {
  const rows = await model.examScheduleRoomCapacityModel.findAll({
    attributes: ["classRoomSectionId"],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        attributes: ["examScheduleId", "examDate", "examTime", "duration"],
        required: true,
        paranoid: true,
        include: [
          {
            model: model.examinationSessionSlotModel,
            as: "examinationSessionSlot",
            attributes: ["startTime", "endTime", "durationMinutes"],
            required: false,
            paranoid: true,
          },
        ],
        where: {
          ...buildScope(model.examScheduleModel),
          examDate,
          examScheduleId: { [Op.ne]: excludeExamScheduleId },
        },
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: [],
        required: true,
        paranoid: true,
        include: [activeRoomHierarchyInclude()],
      },
    ],
  });

  return rows
    .map((row) => row.get({ plain: true }))
    .filter((row) => isOverlappingSchedule(row, startMinutes, endMinutes))
    .map((row) => row.classRoomSectionId);
}



export async function findAssignedRoomIdsForExam(examScheduleId) {
  const rows = await model.examScheduleRoomCapacityModel.findAll({
    attributes: ["classRoomSectionId"],
    where: { examScheduleId },
    raw: true,
  });

  return rows.map((row) => row.classRoomSectionId);
}

async function findAvailableRoomsForExamSlot(busyRoomIds) {
  const where = {};
  if (busyRoomIds.length) {
    where.classRoomSectionId = { [Op.notIn]: busyRoomIds };
  }

  const rooms = await scoped(model.classRoomModel).findAll({
    where,
    attributes: [
      "classRoomSectionId",
      "roomNumber",
      "capacity",
      "examCapacity",
      "examCapacityColumns",
    ],
    paranoid: true,
    include: [activeRoomHierarchyInclude()],
    order: [["roomNumber", "ASC"]],
    raw: true,
  });

  return rooms.map((room) => ({
    ...room,
    effectiveExamCapacity: room.examCapacity ?? room.capacity,
  }));
}

// New helper to fetch *all* rooms for the exam slot without filtering out busy rooms
export async function findAllRoomsForExamSlot() {
  const rooms = await scoped(model.classRoomModel).findAll({
    attributes: [
      "classRoomSectionId",
      "roomNumber",
      "capacity",
      "examCapacity",
      "examCapacityColumns",
    ],
    paranoid: true,
    include: [activeRoomHierarchyInclude()],
    order: [["roomNumber", "ASC"]],
    raw: true,
  });

  return rooms.map((room) => ({
    ...room,
    effectiveExamCapacity: room.examCapacity ?? room.capacity,
  }));
}

// Helper to fetch rooms for allocation lookup by IDs
export async function getRoomsForAllocationLookup(classRoomSectionIds) {
  const rooms = await scoped(model.classRoomModel).findAll({
    where: { classRoomSectionId: classRoomSectionIds },
    attributes: [
      "classRoomSectionId",
      "roomNumber",
      "capacity",
      "examCapacity",
      "examCapacityColumns",
    ],
    paranoid: true,
    include: [activeRoomHierarchyInclude()],
    raw: true,
  });

  const roomMap = new Map();
  rooms.forEach((room) => {
    roomMap.set(room.classRoomSectionId, {
      ...room,
      effectiveExamCapacity: room.examCapacity ?? room.capacity,
    });
  });
  return roomMap;
}

export async function getSeatAllocationCountByCapacityId(examScheduleRoomCapacityId, transaction = null) {
  return await model.studentExamSeatModel.count({
    where: { examScheduleRoomCapacityId },
    transaction,
  });
}

export async function getSeatAllocationCountsByRoomCapacityIds(examScheduleRoomCapacityIds, transaction = null) {
  if (!examScheduleRoomCapacityIds?.length) return [];
  const rows = await model.studentExamSeatModel.findAll({
    where: {
      examScheduleRoomCapacityId: { [Op.in]: examScheduleRoomCapacityIds }
    },
    attributes: [
      'examScheduleRoomCapacityId',
      [fn('COUNT', col('student_exam_seat_id')), 'allocatedSeatCount']
    ],
    group: ['examScheduleRoomCapacityId'],
    raw: true,
    transaction,
  });
  return rows;
}

export async function getAlreadyAssignedCapacity(examScheduleId, transaction = null) {
  return await model.examScheduleRoomCapacityModel.sum('capacity', {
    where: { examScheduleId },
    transaction
  }) || 0;
}

export async function getOccupiedCapacityForRoomSlot(classRoomSectionId, examDate, examinationSessionSlotId, transaction = null) {
  const schedules = await model.examScheduleModel.findAll({
    where: {
      examDate,
      examinationSessionSlotId,
      scheduledStatus: { [Op.notIn]: EXAM_SCHEDULE_INACTIVE_STATUSES },
    },
    attributes: ['examScheduleId'],
    raw: true,
    transaction
  });
  const scheduleIds = schedules.map(s => s.examScheduleId);
  if (scheduleIds.length === 0) {
    return 0;
  }
  return await model.examScheduleRoomCapacityModel.sum('capacity', {
    where: {
      classRoomSectionId,
      examScheduleId: { [Op.in]: scheduleIds }
    },
    transaction
  }) || 0;
}

export async function getOccupiedCapacitiesForDateSlot(
  examDate,
  examinationSessionSlotId,
  transaction = null,
  excludeExamScheduleId = null,
) {
  const scheduleWhere = {
    examDate,
    scheduledStatus: { [Op.notIn]: EXAM_SCHEDULE_INACTIVE_STATUSES },
  };
  if (examinationSessionSlotId != null) {
    scheduleWhere.examinationSessionSlotId = examinationSessionSlotId;
  }
  if (excludeExamScheduleId != null) {
    scheduleWhere.examScheduleId = { [Op.ne]: Number(excludeExamScheduleId) };
  }
  const schedules = await scoped(model.examScheduleModel).findAll({
    where: scheduleWhere,
    attributes: ['examScheduleId'],
    raw: true,
    transaction
  });
  const scheduleIds = schedules.map(s => s.examScheduleId);
  if (scheduleIds.length === 0) {
    return {};
  }
  const rows = await model.examScheduleRoomCapacityModel.findAll({
    attributes: [
      'classRoomSectionId',
      [fn('SUM', col('capacity')), 'totalUsedCapacity']
    ],
    where: {
      examScheduleId: { [Op.in]: scheduleIds }
    },
    group: ['classRoomSectionId'],
    raw: true,
    transaction
  });

  return rows.reduce((acc, r) => {
    acc[r.classRoomSectionId] = Number(r.totalUsedCapacity || 0);
    return acc;
  }, {});
}

export async function countMarkedAttendanceByRoomCapacityId(examScheduleRoomCapacityId, transaction = null) {
  return await model.examAttendanceModel.count({
    where: {
      examScheduleRoomCapacityId: Number(examScheduleRoomCapacityId),
      attendanceStatus: { [Op.in]: ["PRESENT", "ABSENT"] },
    },
    transaction,
  });
}

export async function deleteAssociatedSeatsAndAttendance(examScheduleRoomCapacityId, transaction = null) {
  // Delete attendance records first
  await model.examAttendanceModel.destroy({
    where: { examScheduleRoomCapacityId },
    transaction,
    individualHooks: true,
  });

  // Delete seating records
  await model.studentExamSeatModel.destroy({
    where: { examScheduleRoomCapacityId },
    transaction,
    individualHooks: true,
  });
}


