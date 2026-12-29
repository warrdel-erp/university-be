import { jest } from "@jest/globals";

function createStudents(count) {
  const list = [];
  for (let i = 1; i <= count; i++) {
    list.push({
      studentId: 1000 + i,
      firstName: `Student${String(i).padStart(3, "0")}`,
    });
  }
  return list;
}

describe("Exam Room Allocated Seats Per Room", () => {
  test("addExamRoomCapacity respects explicit allocatedSeats (30 + 30 for 60 students in 40-seat rooms) and seats exact counts", async () => {
    jest.resetModules();

    const room1 = {
      classRoomSectionId: 11,
      roomNumber: "R-101",
      capacity: 40,
      examCapacity: 40,
      examCapacityColumns: 5,
    };
    const room2 = {
      classRoomSectionId: 12,
      roomNumber: "R-102",
      capacity: 40,
      examCapacity: 40,
      examCapacityColumns: 5,
    };

    const mockSchedule = {
      examScheduleId: 50,
      universityId: 1,
      instituteId: 1,
      examinationSessionId: 3,
      examinationSessionSlotId: 9,
      examDate: "2026-10-25",
      batchId: 26,
      term: 3,
      published: false,
    };

    const storedRows = [];
    const allocatedSeatsLog = [];

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) =>
        fn({ transaction: { id: "tx-explicit-seats" } }),
    }));

    const mockRoomCapacityRepo = {
      updateExamRoomCapacityOrderKey: jest.fn(),
      updateExamRoomCapacity: jest.fn(),
      countMarkedAttendanceByRoomCapacityId: jest.fn(async () => 0),
    };

    const mockExamScheduleRepo = {
      getRoomsByExamScheduleId: jest.fn(async () => storedRows),
      getRoomsForAssignmentLookup: jest.fn(
        async () =>
          new Map([
            [11, room1],
            [12, room2],
          ]),
      ),
      getExamScheduleForRoomAssignment: jest.fn(async () => mockSchedule),
      getExamScheduleById: jest.fn(async () => mockSchedule),
      findStudentsByBatchAndTerm: jest.fn(async () => createStudents(60)),
      getExistingSeatPositionsBySchedule: jest.fn(async () => new Map()),
      getOccupiedRoomSlotCapacity: jest.fn(async () => 0),
      bulkCreateRoomAssignments: jest.fn(async (arr) => {
        arr.forEach((item, idx) => {
          const created = {
            ...item,
            examScheduleRoomCapacityId: 501 + idx,
            classRoom: item.classRoomSectionId === 11 ? room1 : room2,
          };
          storedRows.push(created);
        });
        return storedRows;
      }),
      clearExistingAllocations: jest.fn(async () => {}),
      allocateSeats: jest.fn(async (allocs) => {
        allocatedSeatsLog.push(allocs);
        return allocs;
      }),
    };

    const mockHallTicketRepo = {
      regenerateHallTicketsForSessionStudents: jest.fn(async () => []),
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

    await examScheduleServices.addExamRoomCapacity(
      {
        examScheduleId: 50,
        classRoomSectionIds: [
          { classRoomSectionId: 11, orderKey: 1, allocatedSeats: 30 },
          { classRoomSectionId: 12, orderKey: 2, allocatedSeats: 30 },
        ],
      },
      46,
    );

    expect(storedRows.map((r) => r.capacity)).toEqual([30, 30]);
    expect(mockRoomCapacityRepo.updateExamRoomCapacity).not.toHaveBeenCalled();

    const allocated = allocatedSeatsLog[0];
    expect(allocated).toHaveLength(60);
    const room1Seats = allocated.filter((s) => s.examScheduleRoomCapacityId === 501);
    const room2Seats = allocated.filter((s) => s.examScheduleRoomCapacityId === 502);
    expect(room1Seats).toHaveLength(30);
    expect(room2Seats).toHaveLength(30);
  });

  test("supports incremental room assignment (30 < 60 skips seating, adding second room with 30 triggers seating) and enforces max validations", async () => {
    jest.resetModules();

    const room1 = {
      classRoomSectionId: 11,
      roomNumber: "R-101",
      capacity: 40,
      examCapacity: 40,
      examCapacityColumns: 5,
    };
    const room2 = {
      classRoomSectionId: 12,
      roomNumber: "R-102",
      capacity: 40,
      examCapacity: 40,
      examCapacityColumns: 5,
    };

    const mockSchedule = {
      examScheduleId: 50,
      universityId: 1,
      instituteId: 1,
      examinationSessionId: 3,
      examinationSessionSlotId: 9,
      examDate: "2026-10-25",
      batchId: 26,
      term: 3,
      published: false,
    };

    const storedRows = [];
    const allocateCalls = [];
    const occupiedMap = new Map([[12, 15]]); // Room 2 has 15 seats taken by another exam -> 25 available

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) =>
        fn({ transaction: { id: "tx-incremental" } }),
    }));

    const mockRoomCapacityRepo = {
      updateExamRoomCapacityOrderKey: jest.fn(async (id, orderKey) => {
        const row = storedRows.find((r) => r.examScheduleRoomCapacityId === id);
        if (row) row.orderKey = orderKey;
      }),
      updateExamRoomCapacity: jest.fn(async (id, payload) => {
        const row = storedRows.find((r) => r.examScheduleRoomCapacityId === id);
        if (row) Object.assign(row, payload);
        return true;
      }),
      countMarkedAttendanceByRoomCapacityId: jest.fn(async () => 0),
    };

    const mockExamScheduleRepo = {
      getRoomsByExamScheduleId: jest.fn(async () =>
        [...storedRows].sort((a, b) => a.orderKey - b.orderKey),
      ),
      getRoomsForAssignmentLookup: jest.fn(async (ids) => {
        const m = new Map();
        if (ids.includes(11)) m.set(11, room1);
        if (ids.includes(12)) m.set(12, room2);
        return m;
      }),
      getExamScheduleForRoomAssignment: jest.fn(async () => mockSchedule),
      getExamScheduleById: jest.fn(async () => mockSchedule),
      findStudentsByBatchAndTerm: jest.fn(async () => createStudents(60)),
      getExistingSeatPositionsBySchedule: jest.fn(async () => new Map()),
      getOccupiedRoomSlotCapacity: jest.fn(async (rid) => occupiedMap.get(rid) || 0),
      bulkCreateRoomAssignments: jest.fn(async (arr) => {
        const createdList = arr.map((item) => {
          const created = {
            ...item,
            examScheduleRoomCapacityId: 600 + storedRows.length + 1,
            classRoom: item.classRoomSectionId === 11 ? room1 : room2,
          };
          storedRows.push(created);
          return created;
        });
        return createdList;
      }),
      clearExistingAllocations: jest.fn(async () => {}),
      allocateSeats: jest.fn(async (allocs) => {
        allocateCalls.push(allocs);
        return allocs;
      }),
    };

    const mockHallTicketRepo = {
      regenerateHallTicketsForSessionStudents: jest.fn(async () => []),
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

    // 1. Partial assignment: Room 1 gets 35 seats (< 60 total students) -> saves room, skips seat allocation
    await examScheduleServices.addExamRoomCapacity(
      {
        examScheduleId: 50,
        classRoomSectionIds: [
          { classRoomSectionId: 11, orderKey: 1, allocatedSeats: 35 },
        ],
      },
      46,
    );
    expect(storedRows).toHaveLength(1);
    expect(storedRows[0].capacity).toBe(35);
    expect(allocateCalls).toHaveLength(0);

    // 2. Exceeds available room capacity (Room 2 has 25 available, requesting 30) -> rejects
    await expect(
      examScheduleServices.addExamRoomCapacity(
        {
          examScheduleId: 50,
          classRoomSectionIds: [
            { classRoomSectionId: 11, orderKey: 1, allocatedSeats: 35 },
            { classRoomSectionId: 12, orderKey: 2, allocatedSeats: 30 },
          ],
        },
        46,
      ),
    ).rejects.toThrow("exceeds available room capacity (25)");

    // 3. Exceeds total students (Room 1 = 40, Room 2 = 25 -> 65 > 60) -> rejects
    await expect(
      examScheduleServices.addExamRoomCapacity(
        {
          examScheduleId: 50,
          classRoomSectionIds: [
            { classRoomSectionId: 11, orderKey: 1, allocatedSeats: 40 },
            { classRoomSectionId: 12, orderKey: 2, allocatedSeats: 25 },
          ],
        },
        46,
      ),
    ).rejects.toThrow("Total allocated seats (65) cannot exceed total students (60)");

    // 4. Valid completion: Room 1 = 35, Room 2 = 25 (total = 60) -> seats 35 in Room 1 and 25 in Room 2
    await examScheduleServices.addExamRoomCapacity(
      {
        examScheduleId: 50,
        classRoomSectionIds: [
          { classRoomSectionId: 11, orderKey: 1, allocatedSeats: 35 },
          { classRoomSectionId: 12, orderKey: 2, allocatedSeats: 25 },
        ],
      },
      46,
    );

    expect(storedRows.map((r) => r.capacity)).toEqual([35, 25]);
    expect(allocateCalls).toHaveLength(1);
    expect(allocateCalls[0]).toHaveLength(60);
    expect(
      allocateCalls[0].filter((s) => s.examScheduleRoomCapacityId === storedRows[0].examScheduleRoomCapacityId),
    ).toHaveLength(35);
    expect(
      allocateCalls[0].filter((s) => s.examScheduleRoomCapacityId === storedRows[1].examScheduleRoomCapacityId),
    ).toHaveLength(25);
  });

  test("getExamScheduleRooms returns roomCapacity, availableCapacity, allocatedSeats, and allocatedSeatCount", async () => {
    jest.resetModules();

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) => fn({ transaction: { id: "tx" } }),
    }));

    const mockRoomCapacityRepo = {
      getExamScheduleSlot: jest.fn(async () => ({
        examScheduleId: 50,
        examDate: "2026-10-25",
        examinationSessionSlotId: 9,
      })),
      getRoomsByExamScheduleId: jest.fn(async () => [
        {
          examScheduleRoomCapacityId: 101,
          examScheduleId: 50,
          classRoomSectionId: 11,
          capacity: 40,
          columns: 5,
          orderKey: 1,
          classRoom: {
            classRoomSectionId: 11,
            roomNumber: "R-101",
            capacity: 40,
            examCapacity: 40,
            examCapacityColumns: 5,
          },
        },
        {
          examScheduleRoomCapacityId: 102,
          examScheduleId: 50,
          classRoomSectionId: 12,
          capacity: 20,
          columns: 5,
          orderKey: 2,
          classRoom: {
            classRoomSectionId: 12,
            roomNumber: "R-102",
            capacity: 40,
            examCapacity: 40,
            examCapacityColumns: 5,
          },
        },
      ]),
      getOccupiedCapacitiesForDateSlot: jest.fn(async () => ({
        12: 10, // Another exam took 10 seats in Room 2 -> 30 available for this exam
      })),
      getSeatAllocationCountsByRoomCapacityIds: jest.fn(async () => [
        { examScheduleRoomCapacityId: 101, allocatedSeatCount: "40" },
        { examScheduleRoomCapacityId: 102, allocatedSeatCount: "20" },
      ]),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRoomCapacityRepository.js",
      () => mockRoomCapacityRepo,
    );

    const capacityServices = await import(
      "../modules/examination/services/examScheduleRoomCapacityServices.js"
    );

    const rooms = await capacityServices.getExamScheduleRooms(50);

    expect(rooms).toEqual([
      expect.objectContaining({
        examScheduleRoomCapacityId: 101,
        classRoomSectionId: 11,
        capacity: 40,
        allocatedSeats: 40,
        allocatedSeatCount: 40,
        roomCapacity: 40,
        availableCapacity: 40,
      }),
      expect.objectContaining({
        examScheduleRoomCapacityId: 102,
        classRoomSectionId: 12,
        capacity: 20,
        allocatedSeats: 20,
        allocatedSeatCount: 20,
        roomCapacity: 40,
        availableCapacity: 30,
      }),
    ]);
  });

  test("updateExamRoomCapacity validates allocatedSeats, prevents exceeding availableCapacity/totalStudents, and reallocates seats", async () => {
    jest.resetModules();

    const room1Row = {
      examScheduleRoomCapacityId: 101,
      examScheduleId: 50,
      classRoomSectionId: 11,
      capacity: 40,
      columns: 5,
      orderKey: 1,
      classRoom: {
        classRoomSectionId: 11,
        roomNumber: "R-101",
        capacity: 40,
        examCapacity: 40,
        examCapacityColumns: 5,
      },
    };
    const room2Row = {
      examScheduleRoomCapacityId: 102,
      examScheduleId: 50,
      classRoomSectionId: 12,
      capacity: 20,
      columns: 5,
      orderKey: 2,
      classRoom: {
        classRoomSectionId: 12,
        roomNumber: "R-102",
        capacity: 40,
        examCapacity: 40,
        examCapacityColumns: 5,
      },
    };
    const mockSchedule = {
      examScheduleId: 50,
      universityId: 1,
      instituteId: 1,
      examinationSessionId: 3,
      examinationSessionSlotId: 9,
      examDate: "2026-10-25",
      batchId: 26,
      term: 3,
    };

    const allocateCalls = [];
    const clearCalls = [];

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) => fn({ transaction: { id: "tx-upd" } }),
    }));

    const mockRoomCapacityRepo = {
      getExamRoomCapacityById: jest.fn(async (id) =>
        id === 101 ? room1Row : room2Row,
      ),
      countMarkedAttendanceByRoomCapacityId: jest.fn(async () => 0),
      updateExamRoomCapacity: jest.fn(async (id, payload) => {
        const target = id === 101 ? room1Row : room2Row;
        Object.assign(target, payload);
        return true;
      }),
    };

    const mockExamScheduleRepo = {
      getExamScheduleForRoomAssignment: jest.fn(async () => mockSchedule),
      getExamScheduleById: jest.fn(async () => mockSchedule),
      findStudentsByBatchAndTerm: jest.fn(async () => createStudents(60)),
      getRoomsByExamScheduleId: jest.fn(async () => [room1Row, room2Row]),
      getOccupiedRoomSlotCapacity: jest.fn(async () => 0),
      getExistingSeatPositionsBySchedule: jest.fn(
        async () => new Map([[1001, { classRoomSectionId: 11, row: 1, column: 1 }]]),
      ),
      clearExistingAllocations: jest.fn(async (ids) => {
        clearCalls.push(ids);
      }),
      allocateSeats: jest.fn(async (allocs) => {
        allocateCalls.push(allocs);
        return allocs;
      }),
    };

    const mockHallTicketRepo = {
      regenerateHallTicketsForSessionStudents: jest.fn(async () => []),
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

    // Reducing Room 1 from 40 -> 30 makes total 50 < 60: clears stale seats without throwing
    await capacityServices.updateExamRoomCapacity(101, { allocatedSeats: 30 }, 46);
    expect(room1Row.capacity).toBe(30);
    expect(clearCalls).toEqual([[101, 102]]);
    expect(allocateCalls).toHaveLength(0);

    // Attempting Room 2 -> 35 makes total 30 + 35 = 65 > 60: rejects
    await expect(
      capacityServices.updateExamRoomCapacity(102, { allocatedSeats: 35 }, 46),
    ).rejects.toThrow("Total allocated seats (65) cannot exceed total students (60)");

    // Increasing Room 2 from 20 -> 30 makes total 30 + 30 = 60: reallocates 30 + 30
    await capacityServices.updateExamRoomCapacity(102, { allocatedSeats: 30 }, 46);
    expect(room2Row.capacity).toBe(30);
    expect(allocateCalls).toHaveLength(1);
    expect(
      allocateCalls[0].filter((s) => s.examScheduleRoomCapacityId === 101),
    ).toHaveLength(30);
    expect(
      allocateCalls[0].filter((s) => s.examScheduleRoomCapacityId === 102),
    ).toHaveLength(30);
  });
});
