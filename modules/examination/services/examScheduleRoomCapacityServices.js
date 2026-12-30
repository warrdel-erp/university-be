import sequelize from "../../../database/sequelizeConfig.js";
import * as examRoomCapacityRepository from "../repository/examScheduleRoomCapacityRepository.js";
import * as examScheduleRepository from "../repository/examScheduleRepository.js";
import * as examScheduleServices from "./examScheduleServices.js";
import * as examinationSessionServices from "./examinationSessionServices.js";
import { countStudentsForExamGroup } from "../../../modules/student/services/studentCountServices.js";
import * as model from "../../../models/index.js";
import { z } from "zod";
import { getTimeSlotRange, minutesToTime } from "../../../utility/timeSlot.js";
import { decimalSubtract } from "../../../utility/decimalMoney.js";
import { scoped } from "../../../utility/scoped.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const getExamSlot = (examDate, examTime, duration, examinationSessionSlot) => {
    const resolvedStartTime = examinationSessionSlot?.startTime || examTime;
    const resolvedDuration = examinationSessionSlot?.durationMinutes ?? duration;
    const range = getTimeSlotRange({
        startTime: resolvedStartTime,
        endTime: examinationSessionSlot?.endTime,
        duration: resolvedDuration,
    });

    if (!range) {
        throw new Error("Invalid exam slot time");
    }

    return {
        day: DAYS[new Date(`${examDate}T00:00:00`).getDay()],
        startTime: minutesToTime(range.startMinutes),
        endTime: minutesToTime(range.endMinutes),
        startMinutes: range.startMinutes,
        endMinutes: range.endMinutes,
    };
};

const examRoomCapacitySchema = z.object({
    classRoomSectionIds: z.array(
        z.union([
            z.number(),
            z.object({
                classRoomSectionId: z.number(),
                orderKey: z.number().int().positive().optional()
            })
        ])
    ),
    examScheduleId: z.number()
});

const updateExamRoomCapacitySchema = z.object({
    examScheduleRoomCapacityId: z.number(),
    capacity: z.number().optional(),
    columns: z.number().optional()
});

function normalizeRoomIds(classRoomSectionIds) {
    const uniqueRoomIds = new Set();
    const roomSelections = [];

    for (let index = 0; index < classRoomSectionIds.length; index++) {
        const item = classRoomSectionIds[index];
        const roomId = typeof item === "number" ? item : item.classRoomSectionId;
        const orderKey =
            typeof item === "number" || item.orderKey === undefined || item.orderKey === null
                ? index + 1
                : Number(item.orderKey);

        if (!Number.isFinite(orderKey) || orderKey <= 0) {
            throw new Error("Invalid orderKey. It must be a positive number for each selected room.");
        }

        if (uniqueRoomIds.has(roomId)) {
            continue;
        }

        uniqueRoomIds.add(roomId);
        roomSelections.push({ roomId, orderKey, index });
    }

    const normalizedOrderKeys = [...new Set(roomSelections.map((item) => item.orderKey))].sort((a, b) => a - b);
    if (normalizedOrderKeys.length !== roomSelections.length) {
        throw new Error("Invalid room order. Order keys must be unique and sequential from 1.");
    }

    const hasSequentialOrder = normalizedOrderKeys.every((orderKey, idx) => orderKey === idx + 1);
    if (!hasSequentialOrder) {
        throw new Error(`Invalid room order. For ${roomSelections.length} selected rooms, order keys must be 1 to ${roomSelections.length} without gaps.`);
    }

    roomSelections.sort((a, b) => (a.orderKey - b.orderKey) || (a.index - b.index));
    const orderedRoomIds = roomSelections.map((item) => item.roomId);
    const roomOrderLookup = new Map(roomSelections.map((item) => [item.roomId, item.orderKey]));

    return { uniqueRoomIds, orderedRoomIds, roomOrderLookup };
}

function createStatusError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

export async function addExamRoomCapacity(data, userId) {
    return examScheduleServices.addExamRoomCapacity(data, userId);
}

export async function updateExamRoomCapacity(examScheduleRoomCapacityId, data, userId) {
    const resolvedCapacity =
        data.allocatedSeats !== undefined && data.allocatedSeats !== null
            ? Number(data.allocatedSeats)
            : Number(data.capacity);

    const existing = await examRoomCapacityRepository.getExamRoomCapacityById(examScheduleRoomCapacityId);
    if (!existing) {
        throw createStatusError("Exam room capacity not found", 404);
    }

    const resolvedColumns =
        data.columns !== undefined && data.columns !== null
            ? Number(data.columns)
            : Number(existing.columns);

    const examScheduleId = Number(existing.examScheduleId);
    const examSchedule = await examScheduleRepository.getExamScheduleForRoomAssignment(examScheduleId);
    if (!examSchedule) {
        throw createStatusError("Exam schedule not found", 404);
    }
    examScheduleServices.assertScheduleAllowsRoomAndSeatChanges?.(examSchedule);

    return withAuditEvent(AUDIT_EVENTS.EXAM_ROOM_CAPACITY_UPDATE, async ({ transaction }) => {
        const markedAttendanceCount =
            typeof examRoomCapacityRepository.countMarkedAttendanceByRoomCapacityId === "function"
                ? await examRoomCapacityRepository.countMarkedAttendanceByRoomCapacityId(
                      examScheduleRoomCapacityId,
                      transaction,
                  )
                : 0;

        if (
            markedAttendanceCount > 0 &&
            (Number(existing.columns) !== resolvedColumns || Number(existing.capacity) !== resolvedCapacity)
        ) {
            throw createStatusError(
                "Room seating configuration cannot be changed because student attendance has already been marked in this room.",
                400,
            );
        }

        const students = await examScheduleServices.resolveScheduleStudentsList(examSchedule, { transaction });
        const totalStudents = students.length;

        if (totalStudents > 0 && resolvedCapacity <= 0) {
            throw createStatusError("Allocated seats must be greater than 0.", 400);
        }

        const scheduleRooms = await examScheduleRepository.getRoomsByExamScheduleId(examScheduleId, { transaction });
        const targetRoomEntry = scheduleRooms.find(
            (rc) => Number(rc.examScheduleRoomCapacityId) === Number(examScheduleRoomCapacityId),
        );
        const classRoomSectionId = Number(existing.classRoomSectionId || targetRoomEntry?.classRoomSectionId);

        let room = targetRoomEntry?.classRoom || null;
        if (!room && classRoomSectionId) {
            const lookup = await examScheduleRepository.getRoomsForAssignmentLookup([classRoomSectionId], { transaction });
            room = lookup.get(classRoomSectionId) || null;
        }

        if (room && classRoomSectionId) {
            const roomMaxCapacity = Number(room.examCapacity ?? room.capacity ?? 0);
            const usedByOthers = await examScheduleRepository.getOccupiedRoomSlotCapacity(
                classRoomSectionId,
                examSchedule.examDate,
                examSchedule.examinationSessionSlotId,
                { excludeExamScheduleId: examScheduleId, transaction },
            );
            const availableCapacity = Math.max(0, decimalSubtract(roomMaxCapacity, usedByOthers));
            if (resolvedCapacity > availableCapacity) {
                throw createStatusError(
                    `Allocated seats (${resolvedCapacity}) for room ${room.roomNumber || classRoomSectionId} exceeds available room capacity (${availableCapacity}).`,
                    400,
                );
            }
        }

        let newTotalCapacity = 0;
        const scheduleRcIds = [];
        for (const rc of scheduleRooms) {
            scheduleRcIds.push(rc.examScheduleRoomCapacityId);
            if (Number(rc.examScheduleRoomCapacityId) === Number(examScheduleRoomCapacityId)) {
                newTotalCapacity += resolvedCapacity;
            } else {
                newTotalCapacity += Number(rc.capacity || 0);
            }
        }
        if (scheduleRooms.length === 0) {
            newTotalCapacity = resolvedCapacity;
            scheduleRcIds.push(Number(examScheduleRoomCapacityId));
        }

        if (newTotalCapacity > totalStudents) {
            throw createStatusError(
                `Total allocated seats (${newTotalCapacity}) cannot exceed total students (${totalStudents}).`,
                400,
            );
        }

        const prevCapacity = Number(existing.capacity);
        const prevColumns = Number(existing.columns);

        const prevSeatMap = await examScheduleRepository.getExistingSeatPositionsBySchedule(
            examScheduleId,
            transaction,
        );

        const result = await examRoomCapacityRepository.updateExamRoomCapacity(
            examScheduleRoomCapacityId,
            {
                examScheduleRoomCapacityId,
                capacity: resolvedCapacity,
                columns: resolvedColumns,
                updatedBy: userId,
            },
            transaction,
        );

        const configChanged =
            prevCapacity !== resolvedCapacity ||
            prevColumns !== resolvedColumns;

        if (totalStudents > 0 && newTotalCapacity < totalStudents) {
            if (prevSeatMap.size > 0 && scheduleRcIds.length > 0) {
                await examScheduleRepository.clearExistingAllocations(scheduleRcIds, transaction);
            }
        } else if (totalStudents > 0 && (configChanged || prevSeatMap.size === 0)) {
            await examScheduleServices.allocateSeatsByStrategy(
                examScheduleId,
                userId,
                "ascending",
                {
                    transaction,
                    scheduleStudents: students,
                    prevSeatMap,
                },
            );
        }

        return result;
    });
}

export async function getExamScheduleRooms(examScheduleId) {
    const examSchedule = await examRoomCapacityRepository.getExamScheduleSlot(examScheduleId);
    if (!examSchedule) {
        throw createStatusError("Exam schedule not found", 404);
    }

    const rows = await examRoomCapacityRepository.getRoomsByExamScheduleId(examScheduleId);
    if (!rows.length) {
        return [];
    }

    const capacityIds = [];
    for (const row of rows) {
        capacityIds.push(Number(row.examScheduleRoomCapacityId));
    }

    const [occupiedByOthersMap, seatCountRows] = await Promise.all([
        examRoomCapacityRepository.getOccupiedCapacitiesForDateSlot(
            examSchedule.examDate,
            examSchedule.examinationSessionSlotId,
            null,
            examScheduleId,
        ),
        examRoomCapacityRepository.getSeatAllocationCountsByRoomCapacityIds(capacityIds),
    ]);

    const seatCountMap = new Map();
    for (const row of seatCountRows || []) {
        seatCountMap.set(
            Number(row.examScheduleRoomCapacityId),
            parseInt(row.allocatedSeatCount, 10) || 0,
        );
    }

    const result = [];
    for (const plain of rows) {
        const roomMaxCapacity = Number(plain.classRoom?.examCapacity ?? plain.classRoom?.capacity ?? 0);
        const usedByOthers = Number(occupiedByOthersMap[plain.classRoomSectionId] || 0);
        const availableCapacity = Math.max(0, decimalSubtract(roomMaxCapacity, usedByOthers));
        const allocatedSeats = Number(plain.capacity) || 0;
        const allocatedSeatCount = seatCountMap.get(Number(plain.examScheduleRoomCapacityId)) || 0;

        result.push({
            examScheduleRoomCapacityId: plain.examScheduleRoomCapacityId,
            examScheduleId: plain.examScheduleId,
            classRoomSectionId: plain.classRoomSectionId,
            capacity: plain.capacity,
            allocatedSeats,
            allocatedSeatCount,
            roomCapacity: roomMaxCapacity,
            availableCapacity,
            columns: plain.columns,
            orderKey: plain.orderKey,
            classRoom: plain.classRoom ?? null,
        });
    }

    return result;
}

export async function deleteExamRoomCapacity(examScheduleRoomCapacityId, userId) {
    const existing = await examRoomCapacityRepository.getExamRoomCapacityById(examScheduleRoomCapacityId);
    if (!existing) {
        throw new Error("Exam room capacity not found");
    }

    const examScheduleId = existing.examScheduleId;
    const examSchedule = await examScheduleRepository.getExamScheduleForRoomAssignment(examScheduleId);
    if (!examSchedule) {
        throw new Error("Exam schedule not found");
    }
    examScheduleServices.assertScheduleAllowsRoomAndSeatChanges?.(examSchedule);

    return withAuditEvent(AUDIT_EVENTS.EXAM_ROOM_CAPACITY_DELETE, async ({ transaction }) => {
        const markedAttendanceCount = await examRoomCapacityRepository.countMarkedAttendanceByRoomCapacityId(
            examScheduleRoomCapacityId,
            transaction
        );
        if (markedAttendanceCount > 0) {
            throw new Error("Room cannot be removed because student attendance has already been marked in this room.");
        }

        const prevSeatMap = await examScheduleRepository.getExistingSeatPositionsBySchedule(
            examScheduleId,
            transaction
        );

        await examRoomCapacityRepository.deleteAssociatedSeatsAndAttendance(
            examScheduleRoomCapacityId,
            transaction
        );

        const result = await examRoomCapacityRepository.deleteExamRoomCapacity(
            examScheduleRoomCapacityId,
            transaction
        );

        // Fetch remaining room capacities, re-sequence orderKey from 1, and rebalance capacities
        const remainingRooms = await examRoomCapacityRepository.getRoomsByExamScheduleId(examScheduleId, transaction);
        let currentOrder = 1;
        for (const room of remainingRooms) {
            if (room.examScheduleRoomCapacityId !== Number(examScheduleRoomCapacityId)) {
                await examRoomCapacityRepository.updateExamRoomCapacityOrderKey(
                    room.examScheduleRoomCapacityId,
                    currentOrder,
                    transaction
                );
                currentOrder++;
            }
        }

        if (remainingRooms.length > 0) {
            const students = await examScheduleServices.resolveScheduleStudentsList(examSchedule, { transaction });
            const totalStudents = students.length;
            await examScheduleServices.rebalanceRoomCapacitiesForSchedule({
                examSchedule,
                totalStudents,
                userId,
                transaction,
            });
        }

        // Auto allocate seats using "ascending" strategy for remaining rooms and sync changed hall tickets
        try {
            await examScheduleServices.allocateSeatsByStrategy(
                examScheduleId,
                userId,
                "ascending",
                { transaction, prevSeatMap }
            );
        } catch (seatErr) {
            console.error("Auto seat allocation after room deletion skipped or failed:", seatErr.message);
        }

        return result;
    });
}

export async function getAvailableRoomsForExamSchedule(examScheduleId) {
    const examSchedule = await examRoomCapacityRepository.getExamScheduleSlot(examScheduleId);
    if (!examSchedule) throw new Error("Exam schedule not found");
    examScheduleServices.assertScheduleAllowsRoomAndSeatChanges?.(examSchedule);

    const slot = getExamSlot(
        examSchedule.examDate,
        examSchedule.examTime,
        examSchedule.duration,
        examSchedule.examinationSessionSlot,
    );

    const { examDate, day, startTime, endTime, startMinutes, endMinutes } = {
        examDate: examSchedule.examDate,
        ...slot,
    };

    const [classBusyRoomIds, assignedRoomIds, occupiedCapacitiesMap] = await Promise.all([
        examRoomCapacityRepository.findOccupiedRoomIdsByClassSchedule(day, startTime, endTime, examDate),
        examRoomCapacityRepository.findAssignedRoomIdsForExam(examScheduleId),
        examRoomCapacityRepository.getOccupiedCapacitiesForDateSlot(examDate, examSchedule.examinationSessionSlotId),
    ]);

    const allRooms = await examRoomCapacityRepository.findAllRoomsForExamSlot();
    const availableRooms = [];

    for (let i = 0; i < allRooms.length; i++) {
        const room = allRooms[i];
        const isConflict = classBusyRoomIds.includes(room.classRoomSectionId) || assignedRoomIds.includes(room.classRoomSectionId);
        
        if (isConflict) {
            continue;
        }

        const roomMaxCapacity = room.examCapacity ?? room.capacity;
        const usedCapacity = occupiedCapacitiesMap[room.classRoomSectionId] || 0;
        const remainingCapacity = Math.max(0, roomMaxCapacity - usedCapacity);

        if (remainingCapacity > 0) {
            availableRooms.push({
                ...room,
                roomCapacity: roomMaxCapacity,
                availableCapacity: remainingCapacity,
                examCapacity: remainingCapacity,
                effectiveExamCapacity: remainingCapacity,
            });
        }
    }

    return {
        examScheduleId: examSchedule.examScheduleId,
        examDate: examSchedule.examDate,
        examTime: examSchedule.examTime,
        duration: examSchedule.duration,
        examinationSessionSlotId: examSchedule.examinationSessionSlotId,
        examinationSessionSlot: examSchedule.examinationSessionSlot,
        slotStartTime: startTime,
        slotEndTime: endTime,
        day,
        rooms: availableRooms,
    };
}
