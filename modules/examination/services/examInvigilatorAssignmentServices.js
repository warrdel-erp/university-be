import * as examInvigilatorAssignmentRepository from "../repository/examInvigilatorAssignmentRepository.js";
import * as examinationSessionStudentSubjectRepository from "../repository/examinationSessionStudentSubjectRepository.js";
import sequelize from "../../../database/sequelizeConfig.js";
import { decimalAdd, toIntegerNumber } from "../../../utility/decimalMoney.js";
import { formatDateKey } from "../../../utility/dateFormat.js";
import { getRoomCentricMetrics } from "../../../utility/roomCentricHelper.js";
import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { INVIGILATOR_ROOM_STATUS } from "../../../constant.js";
import {
  buildStudentGroupFromSchedule,
  lookupStudentCount,
} from "../../../utility/studentCount.js";
import { getStudentCountMapByGroups } from "../../../modules/student/services/studentCountServices.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { resolveStudentExamRollNumber } from "../../../utility/hallTicketEligibility.js";

function createBadRequestError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

export async function createAssignment(assignmentData, options = {}) {
  return await withAuditEvent(AUDIT_EVENTS.EXAM_INVIGILATOR_ASSIGNMENT_CREATE, async ({ transaction }) => {
    const { userId, examDate, examinationSessionSlotId } = assignmentData;

    const conflict =
      await examInvigilatorAssignmentRepository.checkActiveAssignmentConflict(
        userId,
        examDate,
        examinationSessionSlotId,
        null,
        { ...options, transaction },
      );

    if (conflict) {
      throw createBadRequestError(
        "Invigilator is already assigned to another room during this date and slot.",
      );
    }

    return await examInvigilatorAssignmentRepository.createAssignment(
      assignmentData,
      { ...options, transaction },
    );
  });
}

export async function updateAssignment(id, updateData, options = {}) {
  return await withAuditEvent(AUDIT_EVENTS.EXAM_INVIGILATOR_ASSIGNMENT_UPDATE, async ({ transaction }) => {
    const assignmentId = Number(id);
    const existing =
      await examInvigilatorAssignmentRepository.getAssignmentById(
        assignmentId,
        { ...options, transaction },
      );

    if (!existing) {
      const error = new Error("Invigilator assignment not found");
      error.statusCode = 404;
      throw error;
    }

    const userId = updateData.userId ?? existing.userId;
    const examDate = updateData.examDate ?? existing.examDate;
    const examinationSessionSlotId =
      updateData.examinationSessionSlotId ?? existing.examinationSessionSlotId;

    const conflict =
      await examInvigilatorAssignmentRepository.checkActiveAssignmentConflict(
        userId,
        examDate,
        examinationSessionSlotId,
        assignmentId,
        { ...options, transaction },
      );

    if (conflict) {
      throw createBadRequestError(
        "Invigilator is already assigned to another room during this date and slot.",
      );
    }

    await examInvigilatorAssignmentRepository.updateAssignment(
      assignmentId,
      updateData,
      { ...options, transaction },
    );

    return await examInvigilatorAssignmentRepository.getAssignmentById(
      assignmentId,
      { ...options, transaction },
    );
  });
}

export async function getAssignmentById(id, options = {}) {
  const record = await examInvigilatorAssignmentRepository.getAssignmentById(
    id,
    options,
  );
  if (!record) {
    const error = new Error("Invigilator assignment not found");
    error.statusCode = 404;
    throw error;
  }
  return record;
}

export async function getAssignments(filters, options = {}) {
  const finalFilters = { ...filters };
  if (filters.examScheduleId) {
    const schedule = await examInvigilatorAssignmentRepository.findScheduleById(
      Number(filters.examScheduleId),
      options,
    );
    if (schedule) {
      finalFilters.examDate = schedule.examDate;
      finalFilters.examinationSessionSlotId = schedule.examinationSessionSlotId;
    }
    delete finalFilters.examScheduleId;
  }
  return examInvigilatorAssignmentRepository.getAssignments(
    finalFilters,
    options,
  );
}

export async function deleteAssignment(id, options = {}) {
  return await withAuditEvent(AUDIT_EVENTS.EXAM_INVIGILATOR_ASSIGNMENT_DELETE, async ({ transaction }) => {
    const existing =
      await examInvigilatorAssignmentRepository.getAssignmentById(id, {
        ...options,
        transaction,
      });
    if (!existing) {
      const error = new Error("Invigilator assignment not found");
      error.statusCode = 404;
      throw error;
    }
    await examInvigilatorAssignmentRepository.deleteAssignment(id, {
      ...options,
      transaction,
    });
    return { message: "Invigilator assignment deleted successfully" };
  });
}

export async function getInvigilatorSummary(filters, options = {}) {
  const mappedFilters = {
    ...filters,
    sessionId: filters.sessionId || filters.examinationSessionId,
  };

  const { rows: schedules } =
    await examInvigilatorAssignmentRepository.getSchedulesFiltered(
      mappedFilters,
      { page: 1, limit: 999999 },
      options,
    );
  const scheduleIds = schedules.map((s) => s.examScheduleId);
  if (!scheduleIds.length) {
    return {
      totalRooms: 0,
      readyRooms: 0,
      partialRooms: 0,
      pendingRooms: 0,
      requiredInvigilators: 0,
      assignedInvigilators: 0,
      pendingInvigilators: 0,
    };
  }

  const roomCapacities =
    await examInvigilatorAssignmentRepository.getRoomCapacitiesForSchedules(
      scheduleIds,
      options,
    );
  if (!roomCapacities.length) {
    return {
      totalRooms: 0,
      readyRooms: 0,
      partialRooms: 0,
      pendingRooms: 0,
      requiredInvigilators: 0,
      assignedInvigilators: 0,
      pendingInvigilators: 0,
    };
  }
  const scheduleMap = new Map(schedules.map((s) => [s.examScheduleId, s]));

  const physicalRooms = new Map();
  for (const rc of roomCapacities) {
    const sched = scheduleMap.get(rc.examScheduleId);
    if (!sched) continue;
    const key = `${formatDateKey(sched.examDate)}_${sched.examinationSessionSlotId}_${rc.classRoomSectionId}`;
    if (!physicalRooms.has(key)) {
      physicalRooms.set(key, {
        classRoomSectionId: rc.classRoomSectionId,
        examDate: sched.examDate,
        examinationSessionSlotId: sched.examinationSessionSlotId,
      });
    }
  }

  const classRoomSectionIds = [
    ...new Set(roomCapacities.map((rc) => rc.classRoomSectionId)),
  ];
  const examDates = [...new Set(schedules.map((s) => s.examDate))];
  const slotIds = [
    ...new Set(schedules.map((s) => s.examinationSessionSlotId)),
  ];

  const assignments =
    await examInvigilatorAssignmentRepository.getAssignmentsForRooms(
      classRoomSectionIds,
      examDates,
      slotIds,
      options,
    );

  const assignmentsMap = new Map();
  for (const ass of assignments) {
    const key = `${formatDateKey(ass.examDate)}_${ass.examinationSessionSlotId}_${ass.classRoomSectionId}`;
    if (!assignmentsMap.has(key)) {
      assignmentsMap.set(key, []);
    }
    assignmentsMap.get(key).push(ass);
  }

  let totalRooms = physicalRooms.size;
  let readyRooms = 0;
  let partialRooms = 0;
  let pendingRooms = 0;
  let assignedInvigilators = 0;

  const requiredPerRoom = 2;

  let pendingInvigilators = 0;
  for (const [key, room] of physicalRooms.entries()) {
    const roomAssignments = assignmentsMap.get(key) || [];
    const assignedCount = roomAssignments.length;
    assignedInvigilators = decimalAdd(assignedInvigilators, assignedCount);
    pendingInvigilators = decimalAdd(
      pendingInvigilators,
      Math.max(0, requiredPerRoom - assignedCount),
    );

    if (assignedCount >= requiredPerRoom) {
      readyRooms++;
    } else if (assignedCount > 0) {
      partialRooms++;
    } else {
      pendingRooms++;
    }
  }

  const requiredInvigilators = totalRooms * requiredPerRoom;

  return {
    totalRooms,
    readyRooms,
    partialRooms,
    pendingRooms,
    requiredInvigilators,
    assignedInvigilators,
    pendingInvigilators,
  };
}

export async function getAssignmentsByUserId(
  userId,
  examinationSessionId,
  options = {},
) {
  return examInvigilatorAssignmentRepository.getAssignmentsByUserId(
    userId,
    examinationSessionId,
    options,
  );
}

export async function getMyAssignmentStudents(
  examInvigilatorAssignmentId,
  { search } = {},
  options = {},
) {
  const assignment =
    await examInvigilatorAssignmentRepository.getMyAssignmentWithContext(
      examInvigilatorAssignmentId,
      options,
    );

  if (!assignment) {
    const error = new Error("Invigilator assignment not found");
    error.statusCode = 404;
    throw error;
  }

  const slot = assignment.examinationSessionSlot;
  const session = slot?.examinationSession || null;
  const room = assignment.classRoom || null;

  const capacities =
    await examInvigilatorAssignmentRepository.getRoomCapacitiesForAssignment(
      {
        classRoomSectionId: assignment.classRoomSectionId,
        examinationSessionId: slot.examinationSessionId,
        examDate: assignment.examDate,
        examinationSessionSlotId: assignment.examinationSessionSlotId,
      },
      options,
    );

  const capacityMap = new Map();
  const capacityIds = [];
  const examScheduleIdsSet = new Set();
  const subjectsById = new Map();
  for (const rc of capacities) {
    const capId = Number(rc.examScheduleRoomCapacityId);
    capacityMap.set(capId, rc);
    capacityIds.push(capId);
    const scheduleId = Number(rc.examSchedule?.examScheduleId);
    if (Number.isInteger(scheduleId) && scheduleId > 0) {
      examScheduleIdsSet.add(scheduleId);
    }
    const subject = rc.examSchedule?.subjectSchedule;
    if (subject && subject.subjectId != null && !subjectsById.has(Number(subject.subjectId))) {
      subjectsById.set(Number(subject.subjectId), {
        examScheduleId:
          Number.isInteger(scheduleId) && scheduleId > 0 ? scheduleId : null,
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        subjectCode: subject.subjectCode,
      });
    }
  }
  const subjects = Array.from(subjectsById.values())?.[0] || [];
  const examScheduleIds = [...examScheduleIdsSet];

  const seats = capacityIds.length
    ? await examInvigilatorAssignmentRepository.getStudentSeatsByCapacityIds(
        capacityIds,
        options,
      )
    : [];

  const studentIds = [...new Set(seats.map((seat) => Number(seat.studentId)))];
  const [eligibilities, mappedAnswerSheets] = await Promise.all([
    studentIds.length
      ? examInvigilatorAssignmentRepository.getEligibilitiesForSessionStudents(
          slot.examinationSessionId,
          studentIds,
          options,
        )
      : [],
    studentIds.length && examScheduleIds.length
      ? examInvigilatorAssignmentRepository.getMappedAnswerSheetQrsForStudentsAndSchedules(
          studentIds,
          examScheduleIds,
          options,
        )
      : [],
  ]);

  const eligibilityByStudentId = new Map();
  for (const elig of eligibilities) {
    eligibilityByStudentId.set(Number(elig.studentId), elig);
  }

  const mappedAnswerSheetByPair = new Map();
  for (const qrRow of mappedAnswerSheets) {
    if (qrRow.studentId == null || qrRow.examScheduleId == null) continue;
    mappedAnswerSheetByPair.set(
      `${Number(qrRow.studentId)}_${Number(qrRow.examScheduleId)}`,
      qrRow,
    );
  }

  const normalizedSearch = search?.trim().toLowerCase();
  const allStudents = [];
  const students = [];
  let mappedStudentsCount = 0;

  for (const seat of seats) {
    const student = seat.student || {};
    const rowVal = Number(seat.row) || 0;
    const colVal = Number(seat.column) || 0;
    const rowChar = rowVal ? String.fromCharCode(64 + rowVal) : "";
    const seatNumber = rowChar ? `${rowChar}${colVal}` : null;

    const rc = capacityMap.get(Number(seat.examScheduleRoomCapacityId));
    const schedule = rc?.examSchedule || null;
    const subject = schedule?.subjectSchedule || null;
    const rollInfo = resolveStudentExamRollNumber(
      student,
      eligibilityByStudentId.get(Number(seat.studentId)) || null,
    );
    const studentName = [
      student.firstName,
      student.middleName,
      student.lastName,
    ]
      .filter((part) => typeof part === "string" && part.trim())
      .map((part) => part.trim())
      .join(" ");

    const examScheduleId = schedule?.examScheduleId ?? null;
    const mappedPairKey =
      examScheduleId != null
        ? `${Number(seat.studentId)}_${Number(examScheduleId)}`
        : null;
    const mappedAnswerSheet = mappedPairKey
      ? mappedAnswerSheetByPair.get(mappedPairKey) || null
      : null;
    const isAnswerSheetMapped = Boolean(mappedAnswerSheet);
    if (isAnswerSheetMapped) {
      mappedStudentsCount += 1;
    }

    const item = {
      studentExamSeatId: seat.studentExamSeatId,
      studentId: seat.studentId,
      row: rowVal,
      column: colVal,
      seatNumber,
      enrollmentNumber: student.enrollNumber || student.scholarNumber || null,
      enrollNumber: student.enrollNumber || null,
      scholarNumber: student.scholarNumber || null,
      rollNumber: rollInfo.rollNumber || null,
      isTemporaryRollNumber: rollInfo.isTemporaryRollNumber,
      studentName: studentName || null,
      examScheduleId,
      examScheduleRoomCapacityId: seat.examScheduleRoomCapacityId,
      isAnswerSheetMapped,
      isMapped: isAnswerSheetMapped,
      answerSheetQrId: mappedAnswerSheet ? mappedAnswerSheet.id : null,
      answerSheetQr: mappedAnswerSheet ? mappedAnswerSheet.qr : null,
    };

    allStudents.push(item);

    if (
      !normalizedSearch ||
      [
        item.seatNumber,
        item.enrollmentNumber,
        item.enrollNumber,
        item.scholarNumber,
        item.rollNumber,
        item.studentName,
        subject?.subjectName,
        subject?.subjectCode,
      ].some((val) =>
        String(val ?? "")
          .toLowerCase()
          .includes(normalizedSearch),
      )
    ) {
      students.push(item);
    }
  }

  return {
    examInvigilatorAssignmentId: assignment.examInvigilatorAssignmentId,
    examScheduleId: examScheduleIds[0] ?? null,
    examScheduleIds,
    examDate: assignment.examDate,
    examinationSession: session
      ? {
          examinationSessionId: session.examinationSessionId,
          sessionName: session.sessionName,
          status: session.status,
        }
      : null,
    room: {
      classRoomSectionId: assignment.classRoomSectionId,
      roomNumber: room?.roomNumber ?? null,
    },
    slot: slot
      ? {
          examinationSessionSlotId: slot.examinationSessionSlotId,
          slotNumber: slot.slotNumber,
          startTime: slot.startTime,
          endTime: slot.endTime,
        }
      : null,
    subjects,
    totalStudents: allStudents.length,
    mappedStudentsCount,
    unmappedStudentsCount: allStudents.length - mappedStudentsCount,
    students,
  };
}

export async function getAssignmentsByRoom(
  classRoomSectionId,
  filters,
  options = {},
) {
  const examDate = filters.examDate;
  const slotId = Number(filters.examinationSessionSlotId);

  const roomCapacities =
    await examInvigilatorAssignmentRepository.getRoomCapacitiesByRoom(
      classRoomSectionId,
      {
        examinationSessionId: Number(filters.examinationSessionId),
        examDate,
        examinationSessionSlotId: slotId,
      },
      options,
    );

  if (!roomCapacities.length) {
    return null;
  }

  const firstRc = roomCapacities[0];

  const invigilatorsRaw =
    await examInvigilatorAssignmentRepository.getAssignmentsForRooms(
      [Number(classRoomSectionId)],
      [examDate],
      [slotId],
      options,
    );

  const invigilators = [];
  for (const inv of invigilatorsRaw) {
    invigilators.push({
      examInvigilatorAssignmentId: inv.examInvigilatorAssignmentId,
      userId: inv.user ? inv.user.userId : inv.userId,
      userName: inv.user ? inv.user.userName : "",
      role: inv.role,
    });
  }

  const siblingCapacityIds = [];
  for (const rc of roomCapacities) {
    siblingCapacityIds.push(rc.examScheduleRoomCapacityId);
  }

  const seatCounts = siblingCapacityIds.length
    ? await model.studentExamSeatModel.findAll({
        where: {
          examScheduleRoomCapacityId: { [Op.in]: siblingCapacityIds },
        },
        attributes: [
          "examScheduleRoomCapacityId",
          [sequelize.fn("COUNT", sequelize.col("student_id")), "studentCount"],
        ],
        group: ["examScheduleRoomCapacityId"],
        raw: true,
        transaction: options.transaction,
      })
    : [];

  const seatCountMap = new Map();
  for (const row of seatCounts) {
    seatCountMap.set(
      Number(row.examScheduleRoomCapacityId),
      parseInt(row.studentCount, 10) || 0,
    );
  }

  const exams = [];
  let totalStudentsAll = 0;

  for (const rc of roomCapacities) {
    const numberOfStudentInRoom =
      seatCountMap.get(Number(rc.examScheduleRoomCapacityId)) || 0;
    totalStudentsAll += numberOfStudentInRoom;

    const examScheduleCapacities =
      await model.examScheduleRoomCapacityModel.findAll({
        where: { examScheduleId: Number(rc.examScheduleId) },
        transaction: options.transaction,
      });
    const capacityIds = [];
    for (const c of examScheduleCapacities) {
      capacityIds.push(c.examScheduleRoomCapacityId);
    }
    const totalStudentsInSubject = capacityIds.length
      ? await model.studentExamSeatModel.count({
          where: { examScheduleRoomCapacityId: { [Op.in]: capacityIds } },
          transaction: options.transaction,
        })
      : 0;

    const subject = rc.examSchedule.subjectSchedule;
    exams.push({
      examScheduleRoomCapacityId: rc.examScheduleRoomCapacityId,
      examScheduleId: rc.examScheduleId,
      term:
        rc.examSchedule.curriculumSubjectTermMapping?.term ??
        rc.examSchedule.term,
      sessionId: rc.examSchedule.batch?.sessionId || null,
      subjectId: subject ? subject.subjectId : null,
      subjectName: subject ? subject.subjectName : null,
      subjectCode: subject ? subject.subjectCode : null,
      courseId: subject ? subject.courseId : null,
      classRoomSectionId: Number(classRoomSectionId),
      capacity: rc.capacity,
      numberOfStudentInRoom,
      totalStudentsInSubject,
    });
  }

  const roomDetails = {
    classRoomSectionId: Number(classRoomSectionId),
    roomNumber: firstRc.classRoom.roomNumber,
    numberOfExamsInRoom: roomCapacities.length,
    numberOfInvigilatorsInRoom: invigilators.length,
    totalStudentsAll,
  };

  const slot = firstRc.examSchedule.examinationSessionSlot;

  return {
    examDate,
    slot: slot
      ? {
          examinationSessionSlotId: slot.examinationSessionSlotId,
          slotNumber: slot.slotNumber,
          startTime: slot.startTime,
          endTime: slot.endTime,
        }
      : null,
    roomDetails,
    invigilators,
    exams,
  };
}

export async function getFacultyAvailability(params, options = {}) {
  const { examScheduleId, classRoomSectionId, examinationSessionSlotId, examDate } = params;

  let targetExamDate = examDate;
  let targetSlotId = examinationSessionSlotId;

  if (examScheduleId) {
    const schedule = await examInvigilatorAssignmentRepository.findScheduleById(
      examScheduleId,
      options,
    );
    if (!schedule) {
      const err = new Error("Exam schedule not found");
      err.statusCode = 404;
      throw err;
    }
    targetExamDate = schedule.examDate;
    targetSlotId = schedule.examinationSessionSlotId;
  }

  if (!targetExamDate || !targetSlotId) {
    const err = new Error("Either examScheduleId or both examDate and examinationSessionSlotId are required");
    err.statusCode = 400;
    throw err;
  }

  const [activeAssignments, allEmployees] = await Promise.all([
    examInvigilatorAssignmentRepository.getAssignmentsByDateAndSlot(
      targetExamDate,
      targetSlotId,
      options,
    ),
    examInvigilatorAssignmentRepository.getAllEmployeesWithUser(options),
  ]);

  const assignedUserIds = new Set(activeAssignments.map((a) => a.userId));

  const available = [];
  const reserved = [];

  for (const emp of allEmployees) {
    if (!emp.user) continue;
    const userData = {
      userId: emp.user.userId,
      userName: emp.user.userName,
      email: emp.user.email,
      employeeId: emp.employeeId,
    };

    if (assignedUserIds.has(emp.userId)) {
      reserved.push(userData);
    } else {
      available.push(userData);
    }
  }

  return {
    available,
    reserved,
  };
}

export async function getRoomAssignmentDetail(
  examScheduleId,
  classRoomSectionId,
  options = {},
) {
  const schedule = await examInvigilatorAssignmentRepository.findScheduleById(
    examScheduleId,
    options,
  );
  if (!schedule) {
    const error = new Error("Exam schedule not found");
    error.statusCode = 404;
    throw error;
  }

  const roomCapacity =
    await examInvigilatorAssignmentRepository.findRoomCapacityByScheduleAndSection(
      examScheduleId,
      classRoomSectionId,
      options,
    );
  if (!roomCapacity) {
    const error = new Error(
      "Room capacity not found for this schedule and section",
    );
    error.statusCode = 404;
    throw error;
  }

  const [assignments, duplicateChecks, seatCounts] = await Promise.all([
    examInvigilatorAssignmentRepository.getAssignmentsForRooms(
      [classRoomSectionId],
      [formatDateKey(schedule.examDate)],
      [schedule.examinationSessionSlotId],
      options,
    ),
    examInvigilatorAssignmentRepository.getDuplicateChecks(
      [classRoomSectionId],
      [formatDateKey(schedule.examDate)],
      [schedule.examinationSessionSlotId],
      options,
    ),
    examInvigilatorAssignmentRepository.getSeatCounts(
      [roomCapacity.examScheduleRoomCapacityId],
      options,
    ),
  ]);

  const seatCount = seatCounts[0]
    ? parseInt(seatCounts[0].studentCount, 10) || 0
    : 0;
  const duplicateExam = duplicateChecks[0]
    ? (parseInt(duplicateChecks[0].scheduleCount, 10) || 0) > 1
    : false;

  const plainRoom = roomCapacity.get({ plain: true });
  plainRoom.studentCount = seatCount;
  plainRoom.duplicateExam = duplicateExam;
  plainRoom.examInvigilatorAssignments = assignments || [];
  plainRoom.totalInvigilators = assignments.length;
  plainRoom.invigilatorRequired = 2;

  return plainRoom;
}

/**
 * Room-centric list: returns unique rooms, each carrying all exam schedules
 * (with subject, term, courseId, sessionId) assigned to that room.
 * Filters: examinationSessionId (required), examDate (optional).
 */

export async function getListOfRoomsRoomWise(
  filters,
  pagination,
  options = {},
) {
  const { page = 1, limit = 10 } = pagination;

  // Fetch all room-capacity rows matching the filters
  const allRows = await examInvigilatorAssignmentRepository.getRoomsWithExams(
    filters,
    options,
  );

  // Fetch assignments to calculate count and status
  const classRoomSectionIds = [
    ...new Set(allRows.map((rc) => rc.classRoomSectionId)),
  ];
  const examDates = [
    ...new Set(allRows.map((rc) => rc.examSchedule?.examDate)),
  ].filter(Boolean);
  const slotIds = [
    ...new Set(allRows.map((rc) => rc.examSchedule?.examinationSessionSlotId)),
  ].filter(Boolean);

  const assignments =
    classRoomSectionIds.length && examDates.length && slotIds.length
      ? await examInvigilatorAssignmentRepository.getAssignmentsForRooms(
          classRoomSectionIds,
          examDates,
          slotIds,
          options,
        )
      : [];

  const assignmentsMap = new Map();
  for (const ass of assignments) {
    const key = `${formatDateKey(ass.examDate)}_${ass.examinationSessionSlotId}_${ass.classRoomSectionId}`;
    if (!assignmentsMap.has(key)) {
      assignmentsMap.set(key, []);
    }
    assignmentsMap.get(key).push(ass);
  }

  const studentGroups = [];
  const scheduleIds = [];
  const sessionIds = [];
  for (const rc of allRows) {
    if (!rc.examSchedule) continue;
    const group = buildStudentGroupFromSchedule(rc.examSchedule);
    if (group) studentGroups.push(group);
    if (rc.examSchedule.examScheduleId != null) {
      scheduleIds.push(Number(rc.examSchedule.examScheduleId));
    }
    if (rc.examSchedule.examinationSessionId != null) {
      sessionIds.push(Number(rc.examSchedule.examinationSessionId));
    }
  }

  const canUseMappedCounts =
    typeof examinationSessionStudentSubjectRepository.getMappedSessionIds ===
      "function" &&
    typeof examinationSessionStudentSubjectRepository.countActiveMappedStudentsByExamScheduleIds ===
      "function";

  const [studentCountMap, mappedSessionSet, mappedCountMap] = await Promise.all([
    studentGroups.length
      ? getStudentCountMapByGroups(studentGroups, options)
      : Promise.resolve(new Map()),
    canUseMappedCounts && sessionIds.length
      ? examinationSessionStudentSubjectRepository.getMappedSessionIds(
          sessionIds,
          options,
        )
      : Promise.resolve(new Set()),
    canUseMappedCounts && scheduleIds.length
      ? examinationSessionStudentSubjectRepository.countActiveMappedStudentsByExamScheduleIds(
          scheduleIds,
          options,
        )
      : Promise.resolve(new Map()),
  ]);

  // Group by classRoomSectionId + examDate + examinationSessionSlotId
  const roomMap = new Map();

  for (const rc of allRows) {
    const roomId = rc.classRoomSectionId;
    const schedule = rc.examSchedule;
    const subject = schedule?.subjectSchedule;
    const slot = schedule?.examinationSessionSlot;

    const examDate = schedule?.examDate;
    const slotId = schedule?.examinationSessionSlotId;
    const examDateStr = formatDateKey(examDate);
    const key = `${roomId}_${examDateStr}_${slotId}`;

    const assKey = `${examDateStr}_${slotId}_${roomId}`;
    const roomAssignments = assignmentsMap.get(assKey) || [];
    const assignedCount = roomAssignments.length;

    let invigilatorStatus = INVIGILATOR_ROOM_STATUS.PENDING;
    if (assignedCount >= 2) {
      invigilatorStatus = INVIGILATOR_ROOM_STATUS.READY;
    } else if (assignedCount > 0) {
      invigilatorStatus = INVIGILATOR_ROOM_STATUS.PARTIAL;
    }

    if (!roomMap.has(key)) {
      roomMap.set(key, {
        classRoomSectionId: roomId,
        roomNumber: rc.classRoom?.roomNumber,
        roomCapacity: rc.classRoom?.capacity,
        examCapacity: rc.classRoom?.examCapacity,
        examDate,
        slot: slot
          ? {
              examinationSessionSlotId: slot.examinationSessionSlotId,
              slotNumber: slot.slotNumber,
              startTime: slot.startTime,
              endTime: slot.endTime,
            }
          : null,
        invigilatorCount: assignedCount,
        invigilatorStatus,
        studentCount: 0,
        exams: [],
      });
    }

    const schedId =
      schedule?.examScheduleId != null ? Number(schedule.examScheduleId) : null;
    const sessId =
      schedule?.examinationSessionId != null
        ? Number(schedule.examinationSessionId)
        : null;
    const studentCount =
      schedId && sessId && mappedSessionSet.has(sessId)
        ? mappedCountMap.get(schedId) ?? 0
        : schedule
          ? lookupStudentCount(
              studentCountMap,
              buildStudentGroupFromSchedule(schedule),
            )
          : 0;

    roomMap.get(key).studentCount = toIntegerNumber(
      decimalAdd(roomMap.get(key).studentCount, studentCount),
    );

    roomMap.get(key).exams.push({
      examScheduleRoomCapacityId: rc.examScheduleRoomCapacityId,
      examScheduleId: schedule?.examScheduleId,
      curriculumBatchTermMappingId: schedule?.curriculumBatchTermMappingId || null,
      term: schedule?.term,
      sessionId: schedule?.sessionId,
      subjectId: subject?.subjectId,
      subjectName: subject?.subjectName,
      subjectCode: subject?.subjectCode,
      courseId: subject?.courseId,
      capacity: rc.capacity,
      studentCount,
    });
  }

  // Convert map to array
  const allUniqueRooms = Array.from(roomMap.values());

  // Paginate at the unique-room level
  const total = allUniqueRooms.length;
  const pageNum = Number(page);
  const limitNum = Number(limit);
  const offset = (pageNum - 1) * limitNum;
  const paginatedRooms = allUniqueRooms.slice(offset, offset + limitNum);

  return {
    rooms: paginatedRooms,
    total,
    page: pageNum,
    limit: limitNum,
  };
}
