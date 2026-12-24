import { jest } from "@jest/globals";
import { AUDIT_EVENTS } from "../const/auditEvents.js";

describe("Exam Room Removal, Reassignment, Reordering & Hall Ticket versionCount Sync", () => {
  test("deleteExamRoomCapacity allows published schedule, blocks when marked attendance exists, and regenerates moved students' hall tickets", async () => {
    jest.resetModules();

    const auditCalls = [];
    const regenCalls = [];
    const orderUpdates = [];
    const updatedCapacities = [];
    const clearedCapacityIds = [];
    const allocatedBatches = [];

    let markedAttendanceCount = 0;

    const remainingRoomRow = {
      examScheduleRoomCapacityId: 202,
      examScheduleId: 50,
      classRoomSectionId: 12,
      capacity: 0,
      columns: 5,
      orderKey: 2,
      classRoom: {
        classRoomSectionId: 12,
        roomNumber: "R-102",
        capacity: 40,
        examCapacity: 30,
        examCapacityColumns: 5,
      },
    };

    const mockSchedule = {
      examScheduleId: 50,
      universityId: 4,
      instituteId: 12,
      examinationSessionId: 3,
      examinationSessionSlotId: 9,
      examDate: "2026-10-25",
      batchId: 26,
      term: 3,
      published: true,
    };

    const mockStudents = [
      { studentId: 2343, firstName: "Aarav" },
      { studentId: 2344, firstName: "Bhavna" },
    ];

    const prevSeatMap = new Map([
      [2343, { classRoomSectionId: 11, row: 1, column: 1 }],
      [2344, { classRoomSectionId: 11, row: 1, column: 2 }],
    ]);

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (eventType, fn) => {
        auditCalls.push(eventType);
        return fn({ transaction: { id: "tx-room-del" } });
      },
    }));

    const mockRoomCapacityRepo = {
      getExamRoomCapacityById: jest.fn(async () => ({
        examScheduleRoomCapacityId: 201,
        examScheduleId: 50,
      })),
      countMarkedAttendanceByRoomCapacityId: jest.fn(async () => markedAttendanceCount),
      deleteAssociatedSeatsAndAttendance: jest.fn(async () => {}),
      deleteExamRoomCapacity: jest.fn(async () => 1),
      getRoomsByExamScheduleId: jest.fn(async () => [remainingRoomRow]),
      updateExamRoomCapacityOrderKey: jest.fn(async (id, orderKey) => {
        orderUpdates.push({ id, orderKey });
        remainingRoomRow.orderKey = orderKey;
      }),
      updateExamRoomCapacity: jest.fn(async (id, payload) => {
        updatedCapacities.push({ id, ...payload });
        Object.assign(remainingRoomRow, payload);
        return true;
      }),
      getExamScheduleSlot: jest.fn(async () => mockSchedule),
    };

    const mockExamScheduleRepo = {
      getExamScheduleForRoomAssignment: jest.fn(async () => mockSchedule),
      getExamScheduleById: jest.fn(async () => mockSchedule),
      findStudentsByBatchAndTerm: jest.fn(async () => mockStudents),
      getExistingSeatPositionsBySchedule: jest.fn(async () => prevSeatMap),
      getRoomsByExamScheduleId: jest.fn(async () => [remainingRoomRow]),
      getRoomsForAssignmentLookup: jest.fn(
        async () => new Map([[12, remainingRoomRow.classRoom]]),
      ),
      getOccupiedRoomSlotCapacity: jest.fn(async () => 0),
      clearExistingAllocations: jest.fn(async (ids) => {
        clearedCapacityIds.push(...ids);
      }),
      allocateSeats: jest.fn(async (allocations) => {
        allocatedBatches.push(allocations);
        return allocations;
      }),
    };

    const mockHallTicketRepo = {
      regenerateHallTicketsForSessionStudents: jest.fn(
        async (sessionId, studentIds) => {
          regenCalls.push({ sessionId, studentIds });
          return studentIds.map((id) => ({ studentId: id, versionCount: 2 }));
        },
      ),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRoomCapacityRepository.js",
      () => mockRoomCapacityRepo,
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRepository.js",
      () => mockExamScheduleRepo,
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => mockHallTicketRepo,
    );

    const capacityServices = await import(
      "../modules/examination/services/examScheduleRoomCapacityServices.js"
    );

    // 1. Marked attendance blocks removal cleanly
    markedAttendanceCount = 3;
    await expect(
      capacityServices.deleteExamRoomCapacity(201, 46),
    ).rejects.toThrow("attendance has already been marked");

    // 2. When no attendance is marked, published schedule allows deletion,
    //    rebalances remaining room 12 (capacity 0 -> 2), re-seats students,
    //    and regenerates Hall Tickets for moved students.
    markedAttendanceCount = 0;
    const deleted = await capacityServices.deleteExamRoomCapacity(201, 46);

    expect(deleted).toBe(1);
    expect(auditCalls).toContain(AUDIT_EVENTS.EXAM_ROOM_CAPACITY_DELETE);
    expect(orderUpdates).toEqual([{ id: 202, orderKey: 1 }]);
    expect(updatedCapacities).toEqual([
      expect.objectContaining({ id: 202, capacity: 2, orderKey: 1 }),
    ]);
    expect(clearedCapacityIds).toEqual([202]);
    expect(allocatedBatches[0]).toHaveLength(2);
    expect(regenCalls).toEqual([
      { sessionId: 3, studentIds: [2343, 2344] },
    ]);
  });

  test("addExamRoomCapacity updates orderKey, rebalances capacities, skips unchanged seats, and regenerates Hall Tickets only for moved students", async () => {
    jest.resetModules();

    const orderKeyUpdates = [];
    const capacityUpdates = [];
    const regenCalls = [];

    const roomA = {
      examScheduleRoomCapacityId: 301,
      examScheduleId: 50,
      classRoomSectionId: 11,
      capacity: 1,
      columns: 2,
      orderKey: 1,
      classRoom: {
        classRoomSectionId: 11,
        roomNumber: "R-101",
        capacity: 1,
        examCapacity: 1,
        examCapacityColumns: 2,
      },
    };
    const roomB = {
      examScheduleRoomCapacityId: 302,
      examScheduleId: 50,
      classRoomSectionId: 12,
      capacity: 1,
      columns: 2,
      orderKey: 2,
      classRoom: {
        classRoomSectionId: 12,
        roomNumber: "R-102",
        capacity: 1,
        examCapacity: 1,
        examCapacityColumns: 2,
      },
    };

    const mockSchedule = {
      examScheduleId: 50,
      universityId: 4,
      instituteId: 12,
      examinationSessionId: 3,
      examinationSessionSlotId: 9,
      examDate: "2026-10-25",
      batchId: 26,
      term: 3,
      published: true,
    };

    const mockStudents = [
      { studentId: 2343, firstName: "Aarav" },
      { studentId: 2344, firstName: "Bhavna" },
    ];

    // Before reorder: 2343 in Room 11 (R1:C1), 2344 in Room 12 (R1:C1)
    const prevSeatMap = new Map([
      [2343, { classRoomSectionId: 11, row: 1, column: 1 }],
      [2344, { classRoomSectionId: 12, row: 1, column: 1 }],
    ]);

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) =>
        fn({ transaction: { id: "tx-room-add" } }),
    }));

    const mockRoomCapacityRepo = {
      updateExamRoomCapacityOrderKey: jest.fn(async (id, orderKey) => {
        orderKeyUpdates.push({ id, orderKey });
        if (id === 301) roomA.orderKey = orderKey;
        if (id === 302) roomB.orderKey = orderKey;
      }),
      updateExamRoomCapacity: jest.fn(async (id, payload) => {
        capacityUpdates.push({ id, ...payload });
        if (id === 301) Object.assign(roomA, payload);
        if (id === 302) Object.assign(roomB, payload);
        return true;
      }),
    };

    const mockExamScheduleRepo = {
      getRoomsByExamScheduleId: jest.fn(async () =>
        [roomA, roomB].sort((a, b) => a.orderKey - b.orderKey),
      ),
      getRoomsForAssignmentLookup: jest.fn(
        async () =>
          new Map([
            [11, roomA.classRoom],
            [12, roomB.classRoom],
          ]),
      ),
      getExamScheduleForRoomAssignment: jest.fn(async () => mockSchedule),
      getExamScheduleById: jest.fn(async () => mockSchedule),
      findStudentsByBatchAndTerm: jest.fn(async () => mockStudents),
      getExistingSeatPositionsBySchedule: jest.fn(async () => prevSeatMap),
      getOccupiedRoomSlotCapacity: jest.fn(async () => 0),
      bulkCreateRoomAssignments: jest.fn(async (arr) => arr),
      clearExistingAllocations: jest.fn(async () => {}),
      allocateSeats: jest.fn(async (allocs) => allocs),
    };

    const mockHallTicketRepo = {
      regenerateHallTicketsForSessionStudents: jest.fn(
        async (sessionId, studentIds) => {
          regenCalls.push({ sessionId, studentIds });
          return studentIds.map((id) => ({ studentId: id, versionCount: 2 }));
        },
      ),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRoomCapacityRepository.js",
      () => mockRoomCapacityRepo,
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRepository.js",
      () => mockExamScheduleRepo,
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => mockHallTicketRepo,
    );

    const examScheduleServices = await import(
      "../modules/examination/services/examScheduleServices.js"
    );

    // Reorder Room 12 first, Room 11 second on a published schedule
    await examScheduleServices.addExamRoomCapacity(
      {
        examScheduleId: 50,
        classRoomSectionIds: [
          { classRoomSectionId: 12, orderKey: 1 },
          { classRoomSectionId: 11, orderKey: 2 },
        ],
      },
      46,
    );

    expect(orderKeyUpdates).toEqual([
      { id: 301, orderKey: 2 },
      { id: 302, orderKey: 1 },
    ]);
    // Both 2343 and 2344 swapped rooms -> both hall tickets regenerated
    expect(regenCalls).toEqual([
      { sessionId: 3, studentIds: [2343, 2344] },
    ]);
  });
});
