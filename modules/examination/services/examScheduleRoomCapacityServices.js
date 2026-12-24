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

export async function addExamRoomCapacity(data, userId) {
    return examScheduleServices.addExamRoomCapacity(data, userId);
}

export async function updateExamRoomCapacity(examScheduleRoomCapacityId, data, userId) {
    const { capacity, columns } = data;
    const updatePayload = {
        examScheduleRoomCapacityId,
        capacity,
        columns
    };
    const existing = await examRoomCapacityRepository.getExamRoomCapacityById(examScheduleRoomCapacityId);
    if (!existing) {
        throw new Error("Exam room capacity not found");
    }

    updatePayload.updatedBy = userId;

    return withAuditEvent(AUDIT_EVENTS.EXAM_ROOM_CAPACITY_UPDATE, async ({ transaction }) => {
        const seatCount = await examRoomCapacityRepository.getSeatAllocationCountByCapacityId(examScheduleRoomCapacityId, transaction);
        if (seatCount > 0) {
            if (Number(existing.columns) !== Number(columns)) {
                throw new Error("Room seating configuration cannot be changed because seats have already been allocated.");
            }
            if (Number(capacity) < seatCount) {
                throw new Error("Room seating configuration cannot be changed because seats have already been allocated.");
            }
        }

        const result = await examRoomCapacityRepository.updateExamRoomCapacity(
            examScheduleRoomCapacityId,
            updatePayload,
            transaction
        );
        return result;
    });
}

export async function getExamScheduleRooms(examScheduleId) {
    const examSchedule = await examScheduleServices.getExamScheduleExists(examScheduleId);
    if (!examSchedule) {
        throw new Error("Exam schedule not found");
    }

    const rows = await examRoomCapacityRepository.getRoomsByExamScheduleId(examScheduleId);
    if (!rows.length) {
        return [];
    }

    return rows.map((plain) => {
      return {
        examScheduleRoomCapacityId: plain.examScheduleRoomCapacityId,
        examScheduleId: plain.examScheduleId,
        classRoomSectionId: plain.classRoomSectionId,
        capacity: plain.capacity,
        columns: plain.columns,
        orderKey: plain.orderKey,
        classRoom: plain.classRoom ?? null,
      };
    });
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
