import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import {
  ELIGIBILITY_REVIEW_REASON_CODE,
  ELIGIBILITY_STATUS,
  ELIGIBILITY_STATUS_LABEL,
  HALL_TICKET_REVIEW_FILTER,
} from "../constant.js";
import { AUDIT_EVENTS } from "../const/auditEvents.js";
import {
  evaluateReviewConditions,
  resolveStudentExamRollNumber,
} from "../utility/hallTicketEligibility.js";
import { calculateStudentEligibility } from "../modules/examination/services/examinationSessionEligibilityServices.js";

// -- Unit tests for pure helpers & eligibility rules --

describe("Roll Number Priority & Eligibility Rules", () => {
  test("permanent rollNumber always overrides temporaryRollNumber and ticket snapshot", () => {
    const resolved = resolveStudentExamRollNumber(
      { rollNumber: "26BCA015" },
      { temporaryRollNumber: "TMP-1" },
      { rollNumber: "TMP-1", isTemporaryRollNumber: true },
    );
    expect(resolved).toEqual({
      rollNumber: "26BCA015",
      permanentRollNumber: "26BCA015",
      temporaryRollNumber: null,
      isTemporaryRollNumber: false,
      hasRollNumber: true,
    });
  });

  test("falls back to temporaryRollNumber when permanent rollNumber is missing", () => {
    const resolved = resolveStudentExamRollNumber(
      { rollNumber: null },
      { temporaryRollNumber: "TMP-1" },
      null,
    );
    expect(resolved).toEqual({
      rollNumber: "TMP-1",
      permanentRollNumber: null,
      temporaryRollNumber: "TMP-1",
      isTemporaryRollNumber: true,
      hasRollNumber: true,
    });
  });

  test("calculateStudentEligibility blocks when rollNumber and temporaryRollNumber are missing, even if enrollNumber exists", () => {
    const result = calculateStudentEligibility({
      student: {
        studentId: 101,
        firstName: "Aarav",
        lastName: "Sharma",
        fatherName: "Rajesh",
        birthDate: "2005-01-01",
        phoneNumber: "9999999999",
        email: "aarav@example.com",
        scholarNumber: "SCH-101",
        enrollNumber: "ENR-101",
        rollNumber: null,
        admisssionDate: "2026-07-01",
        documentStatus: "Complete Documents",
        studentPhoto: { url: "https://example.com/p.jpg" },
        pAddress: "123 Street",
        pCity: "Jaipur",
        pState: "Rajasthan",
        pCountry: "India",
        pPincode: 302001,
        courseId: 40,
        sessionId: 31,
        attendances: [{ classSectionTermId: 5, attendanceStatus: "Present" }],
        studentFeeInvoices: [],
        assessmentPlans: [],
        examinationSessionStudents: [],
        hallTickets: [],
      },
      classSectionTerm: { classSectionTermId: 5, term: 1 },
      examinationSessionTerm: { examinationSessionTermId: 1 },
      mapperSessionId: 31,
    });

    expect(result.eligibilityStatus).toBe(ELIGIBILITY_STATUS_LABEL.BLOCKED);
    expect(result.reviewReasons[0].code).toBe(
      ELIGIBILITY_REVIEW_REASON_CODE.MISSING_ROLL_NUMBER,
    );
    expect(result.student.rollNumber).toBeNull();
    expect(result.student.enrollmentNumber).toBeUndefined();
    expect(result.student.enrollNumber).toBeUndefined();
  });

  test("calculateStudentEligibility allows temporaryRollNumber and resolves READY when other checks pass", () => {
    const result = calculateStudentEligibility({
      student: {
        studentId: 102,
        firstName: "Priya",
        lastName: "Verma",
        fatherName: "Suresh",
        birthDate: "2005-02-01",
        phoneNumber: "9999999998",
        email: "priya@example.com",
        scholarNumber: "SCH-102",
        enrollNumber: null,
        rollNumber: null,
        admisssionDate: "2026-07-01",
        documentStatus: "Complete Documents",
        studentPhoto: { url: "https://example.com/p2.jpg" },
        pAddress: "456 Street",
        pCity: "Jaipur",
        pState: "Rajasthan",
        pCountry: "India",
        pPincode: 302001,
        courseId: 40,
        sessionId: 31,
        attendances: [{ classSectionTermId: 5, attendanceStatus: "Present" }],
        studentFeeInvoices: [],
        assessmentPlans: [],
        examinationSessionStudents: [{ temporaryRollNumber: "TMP-1" }],
        hallTickets: [],
      },
      classSectionTerm: { classSectionTermId: 5, term: 1 },
      examinationSessionTerm: { examinationSessionTermId: 1 },
      mapperSessionId: 31,
    });

    expect(result.eligibilityStatus).toBe(ELIGIBILITY_STATUS_LABEL.READY);
    expect(result.student.rollNumber).toBe("TMP-1");
    expect(result.student.temporaryRollNumber).toBe("TMP-1");
    expect(result.student.isTemporaryRollNumber).toBe(true);
  });

  test("evaluateReviewConditions flags REGISTRATION_PENDING for MISSING_ROLL_NUMBER", () => {
    const flags = evaluateReviewConditions("", [
      { code: ELIGIBILITY_REVIEW_REASON_CODE.MISSING_ROLL_NUMBER },
    ]);
    expect(flags[HALL_TICKET_REVIEW_FILTER.REGISTRATION_PENDING]).toBe(true);
  });
});

// -- Mocked Service, Audit & Route Integration Tests --

describe("Temporary Roll Number Generation, Hall Ticket Lifecycle & Audit Sync", () => {
  let assignEvents;
  let mockStudentHallTicketRepo;
  let mockEligibilityRepo;
  let mockAuditCalls;
  let studentHallTicketServices;
  let studentHallTicketRoute;
  let mockEligDbRows;
  let mockGeneratedTickets;

  const COHORT_ROWS = [
    {
      student: {
        studentId: 2289,
        universityId: 4,
        instituteId: 12,
        scholarNumber: "SCH-001",
        enrollNumber: null,
        rollNumber: null,
        firstName: "Manish",
        middleName: null,
        lastName: "Prajapat",
        fatherName: "Father",
        birthDate: "2004-01-01",
        phoneNumber: "9999999991",
        email: "m@example.com",
        admisssionDate: "2026-07-01",
        documentStatus: "Complete Documents",
        studentPhoto: { url: "photo1" },
        pAddress: "Addr",
        pCity: "Jaipur",
        pState: "RJ",
        pCountry: "IN",
        pPincode: 302001,
        courseId: 40,
        sessionId: 31,
        attendances: [{ classSectionTermId: 5, attendanceStatus: "Present" }],
        studentFeeInvoices: [],
        assessmentPlans: [],
        examinationSessionStudents: [
          {
            examinationSessionStudentId: 11,
            studentId: 2289,
            examinationSessionId: 2,
            status: ELIGIBILITY_STATUS.APPROVED,
            temporaryRollNumber: null,
            reviewReason: "Missing roll",
          },
        ],
        hallTickets: [],
      },
      classSectionTerm: { classSectionTermId: 5, term: 1 },
      examinationSessionTerm: { examinationSessionTermId: 1, term: 1 },
      mapperSessionId: 31,
    },
    {
      student: {
        studentId: 2290,
        universityId: 4,
        instituteId: 12,
        scholarNumber: "SCH-002",
        enrollNumber: "ENR-2",
        rollNumber: null,
        firstName: "Test",
        middleName: null,
        lastName: "Student",
        fatherName: "Father",
        birthDate: "2004-02-01",
        phoneNumber: "9999999992",
        email: "t@example.com",
        admisssionDate: "2026-07-01",
        documentStatus: "Complete Documents",
        studentPhoto: { url: "photo2" },
        pAddress: "Addr",
        pCity: "Jaipur",
        pState: "RJ",
        pCountry: "IN",
        pPincode: 302001,
        courseId: 40,
        sessionId: 31,
        attendances: [{ classSectionTermId: 5, attendanceStatus: "Present" }],
        studentFeeInvoices: [],
        assessmentPlans: [],
        examinationSessionStudents: [],
        hallTickets: [],
      },
      classSectionTerm: { classSectionTermId: 5, term: 1 },
      examinationSessionTerm: { examinationSessionTermId: 1, term: 1 },
      mapperSessionId: 31,
    },
    {
      student: {
        studentId: 2291,
        universityId: 4,
        instituteId: 12,
        scholarNumber: "SCH-003",
        enrollNumber: "ENR-3",
        rollNumber: "26BCA003",
        firstName: "Aarav",
        middleName: null,
        lastName: "Perm",
        courseId: 40,
        sessionId: 31,
        examinationSessionStudents: [
          {
            examinationSessionStudentId: 13,
            studentId: 2291,
            examinationSessionId: 2,
            status: ELIGIBILITY_STATUS.READY,
            temporaryRollNumber: null,
          },
        ],
        hallTickets: [],
      },
      classSectionTerm: { classSectionTermId: 5, term: 1 },
      examinationSessionTerm: { examinationSessionTermId: 1, term: 1 },
      mapperSessionId: 31,
    },
  ];

  beforeEach(async () => {
    jest.resetModules();
    assignEvents = [];
    mockAuditCalls = [];
    mockGeneratedTickets = [];
    mockEligDbRows = [
      {
        examinationSessionStudentId: 11,
        studentId: 2289,
        examinationSessionId: 2,
        status: ELIGIBILITY_STATUS.APPROVED,
        temporaryRollNumber: null,
        reviewReason: "Missing roll",
        update: jest.fn(async function (patch) {
          Object.assign(this, patch);
          assignEvents.push({ type: "UPDATE", studentId: this.studentId, patch });
          return this;
        }),
      },
    ];

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (eventType, fn) => {
        mockAuditCalls.push(eventType);
        return fn({ transaction: { id: "tx-1" } });
      },
    }));

    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 46, universityId: 4, instituteId: 12, academicYearId: 60 };
        next();
      },
    }));

    mockStudentHallTicketRepo = {
      findExaminationSessionById: jest.fn(async () => ({
        examinationSessionId: 2,
        universityId: 4,
        instituteId: 12,
        academicYearId: 60,
        assessmentType: { examName: "Assignments" },
      })),
      getSchedulesByExaminationSessionId: jest.fn(async () => [
        { examScheduleId: 1, examDate: "2026-10-15", examTime: "09:00:00" },
      ]),
      getStudentsByExaminationSessionId: jest.fn(async (_sid, filters) => {
        const list = filters?.studentId
          ? COHORT_ROWS.filter((r) => new Set(filters.studentId.map(Number)).has(r.student.studentId))
          : COHORT_ROWS;
        if (filters?.page != null || filters?.limit != null) {
          return {
            rows: list,
            total: list.length,
            page: filters.page || 1,
            limit: filters.limit || 10,
            totalPages: 1,
          };
        }
        return list;
      }),
      generateOrRegenerateStudentHallTicket: jest.fn(async (payload) => {
        const existingIdx = mockGeneratedTickets.findIndex(
          (t) =>
            Number(t.examinationSessionId) === Number(payload.examinationSessionId) &&
            Number(t.studentId) === Number(payload.studentId),
        );
        let versionCount = 1;
        if (existingIdx >= 0) {
          versionCount = Number(mockGeneratedTickets[existingIdx].versionCount || 1) + 1;
          mockGeneratedTickets.splice(existingIdx, 1);
        }
        const ticket = {
          id: 100 + mockGeneratedTickets.length + versionCount,
          versionCount,
          ...payload,
        };
        mockGeneratedTickets.push(ticket);
        return ticket;
      }),
      getExistingHallTicketStudentIds: jest.fn(async (sid, studentIds) => {
        const set = new Set();
        const targetFilter = studentIds ? new Set(studentIds.map(Number)) : null;
        for (const t of mockGeneratedTickets) {
          if (Number(t.examinationSessionId) !== Number(sid)) continue;
          if (targetFilter && !targetFilter.has(Number(t.studentId))) continue;
          set.add(Number(t.studentId));
        }
        return set;
      }),
      findHallTicketByStudentAndSession: jest.fn(async (studentId, sid) => {
        return (
          mockGeneratedTickets.find(
            (t) =>
              Number(t.studentId) === Number(studentId) &&
              Number(t.examinationSessionId) === Number(sid),
          ) || null
        );
      }),
      getHallTicketHistoryBySessionAndStudent: jest.fn(async () => [
        {
          eventLogId: 2,
          eventId: 12,
          entityId: "102",
          action: "CREATE",
          newData: { id: 102, rollNumber: "TMP-2", isTemporaryRollNumber: true, versionCount: 2 },
          oldData: null,
          createdAt: "2026-12-24T04:10:00.000Z",
          event: {
            eventId: 12,
            eventType: AUDIT_EVENTS.HALL_TICKET_REGENERATE,
            user: { userId: 46, userName: "COE Admin", email: "coe@example.com" },
          },
        },
        {
          eventLogId: 1,
          eventId: 11,
          entityId: "100",
          action: "CREATE",
          newData: { id: 100, rollNumber: "TMP-2", isTemporaryRollNumber: true, versionCount: 1 },
          oldData: null,
          createdAt: "2026-12-24T04:00:00.000Z",
          event: {
            eventId: 11,
            eventType: AUDIT_EVENTS.HALL_TICKET_GENERATE,
            user: { userId: 46, userName: "COE Admin", email: "coe@example.com" },
          },
        },
      ]),
      countHallTickets: jest.fn(async () => mockGeneratedTickets.length),
      publishHallTickets: jest.fn(async () => mockGeneratedTickets.length),
      getAllHallTickets: jest.fn(async () => []),
    };

    mockEligibilityRepo = {
      getUsedRollNumbersForSessionPrefix: jest.fn(async () => new Set(["TMP-1"])),
      findRollNumberConflictForSession: jest.fn(async (sid, rollNumber, excludeStudentId) => {
        const conflictElig = mockEligDbRows.find(
          (row) =>
            Number(row.examinationSessionId) === Number(sid) &&
            row.temporaryRollNumber === rollNumber &&
            Number(row.studentId) !== Number(excludeStudentId),
        );
        const conflictPerm = COHORT_ROWS.find((r) => r.student.rollNumber === rollNumber);
        return Boolean(conflictElig || conflictPerm);
      }),
      getEligibilityInstancesBySessionAndStudents: jest.fn(async (_sid, targetIds) => {
        const set = new Set(targetIds.map(Number));
        return mockEligDbRows.filter((row) => set.has(row.studentId));
      }),
      getTemporaryHallTicketsBySessionAndStudents: jest.fn(async (sid, targetIds) => {
        const set = new Set(targetIds.map(Number));
        return mockGeneratedTickets.filter(
          (t) =>
            Number(t.examinationSessionId) === Number(sid) &&
            set.has(Number(t.studentId)) &&
            t.isTemporaryRollNumber === true &&
            !t.isBlocked,
        );
      }),
      createEligibilityRecordsWithAudit: jest.fn(async (records) => {
        for (const r of records) {
          assignEvents.push({ type: "CREATE", studentId: r.studentId, record: r });
          mockEligDbRows.push({
            ...r,
            update: jest.fn(async function (patch) {
              Object.assign(this, patch);
              assignEvents.push({ type: "UPDATE", studentId: this.studentId, patch });
              return this;
            }),
          });
        }
        return records;
      }),
      getStudentsMissingRollNumbers: jest.fn(async (_sid, ids) => {
        if (!ids) return [];
        const set = new Set(ids.map(Number));
        return COHORT_ROWS
          .filter((r) => set.has(r.student.studentId))
          .filter((r) => {
            const elig = mockEligDbRows.find((e) => e.studentId === r.student.studentId);
            return !r.student.rollNumber && !elig?.temporaryRollNumber;
          })
          .map((r) => r.student);
      }),
      getEligibleStudentsForGeneration: jest.fn(async (_sid, ids) => {
        const set = ids ? new Set(ids.map(Number)) : null;
        return COHORT_ROWS
          .filter((r) => !set || set.has(r.student.studentId))
          .map((r) => {
            const elig = mockEligDbRows.find((e) => e.studentId === r.student.studentId);
            const resolved = resolveStudentExamRollNumber(r.student, elig);
            if (!resolved.hasRollNumber) return null;
            return {
              studentId: r.student.studentId,
              rollNumber: resolved.rollNumber,
              isTemporaryRollNumber: resolved.isTemporaryRollNumber,
            };
          })
          .filter(Boolean);
      }),
      bulkApproveEligibility: jest.fn(async () => 1),
      getStudentIdsWithRollNumber: jest.fn(async () => [2289, 2290, 2291]),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => mockStudentHallTicketRepo,
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionEligibilityRepository.js",
      () => mockEligibilityRepo,
    );

    studentHallTicketServices = await import(
      "../modules/examination/services/studentHallTicketServices.js"
    );
    studentHallTicketRoute = (
      await import("../modules/examination/routes/studentHallTicketRoute.js")
    ).default;
  });

  test("assignTemporaryRollNumbers auto-skips TMP-1, assigns TMP-2 and TMP-3, upserts missing eligibility, and fires audit event", async () => {
    const res = await studentHallTicketServices.assignTemporaryRollNumbers({
      examinationSessionId: 2,
      prefix: "TMP-",
      startCounter: 1,
      user: { userId: 46, academicYearId: 60 },
    });

    expect(mockAuditCalls).toContain(AUDIT_EVENTS.HALL_TICKET_TEMP_ROLL_ASSIGN);
    expect(res.assignedCount).toBe(2);
    expect(res.skippedCount).toBe(1); // student 2291 already has permanent rollNumber
    expect(res.skippedCounterSlots).toBe(1); // TMP-1 skipped
    expect(res.nextCounter).toBe(4);
    expect(res.assignments).toEqual([
      {
        studentId: 2289,
        scholarNumber: "SCH-001",
        studentName: "Manish Prajapat",
        temporaryRollNumber: "TMP-2",
      },
      {
        studentId: 2290,
        scholarNumber: "SCH-002",
        studentName: "Test Student",
        temporaryRollNumber: "TMP-3",
      },
    ]);

    expect(assignEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "UPDATE",
          studentId: 2289,
          patch: expect.objectContaining({
            temporaryRollNumber: "TMP-2",
            status: ELIGIBILITY_STATUS.APPROVED,
            reviewReason: null,
          }),
        }),
        expect.objectContaining({
          type: "CREATE",
          studentId: 2290,
          record: expect.objectContaining({
            temporaryRollNumber: "TMP-3",
            status: ELIGIBILITY_STATUS.READY,
            reviewReason: null,
          }),
        }),
      ]),
    );
  });

  test("updateTemporaryRollNumbers updates a single student temp roll, syncs temp ticket, rejects duplicates/permanent/missing rows, and fires audit event", async () => {
    await studentHallTicketServices.assignTemporaryRollNumbers({
      examinationSessionId: 2,
      prefix: "TMP-",
      startCounter: 1,
      user: { userId: 46, academicYearId: 60 },
    });

    const ticketUpdates = [];
    mockGeneratedTickets.push({
      id: 201,
      examinationSessionId: 2,
      studentId: 2289,
      rollNumber: "TMP-2",
      isTemporaryRollNumber: true,
      isBlocked: false,
      update: jest.fn(async function (patch) {
        Object.assign(this, patch);
        ticketUpdates.push({ studentId: this.studentId, patch });
        return this;
      }),
    });

    // Rejects duplicate temporary roll number belonging to another student (2290 has TMP-3)
    await expect(
      studentHallTicketServices.updateTemporaryRollNumbers({
        examinationSessionId: 2,
        studentId: 2289,
        temporaryRollNumber: "TMP-3",
        user: { userId: 46, academicYearId: 60 },
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Rejects permanent roll number student
    await expect(
      studentHallTicketServices.updateTemporaryRollNumbers({
        examinationSessionId: 2,
        studentId: 2291,
        temporaryRollNumber: "TMP-99",
        user: { userId: 46, academicYearId: 60 },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Rejects when eligibility row does not exist
    mockEligDbRows = mockEligDbRows.filter((r) => r.studentId !== 2290);
    await expect(
      studentHallTicketServices.updateTemporaryRollNumbers({
        examinationSessionId: 2,
        studentId: 2290,
        temporaryRollNumber: "TMP-88",
        user: { userId: 46, academicYearId: 60 },
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    // Updates single student temp roll number cleanly and syncs non-blocked temporary hall ticket
    const res = await studentHallTicketServices.updateTemporaryRollNumbers({
      examinationSessionId: 2,
      studentId: 2289,
      temporaryRollNumber: "TMP-99",
      user: { userId: 46, academicYearId: 60 },
    });

    expect(mockAuditCalls).toContain(AUDIT_EVENTS.HALL_TICKET_TEMP_ROLL_UPDATE);
    expect(res).toEqual({
      examinationSessionId: 2,
      studentId: 2289,
      scholarNumber: "SCH-001",
      studentName: "Manish Prajapat",
      previousTemporaryRollNumber: "TMP-2",
      temporaryRollNumber: "TMP-99",
      updatedTicketsCount: 1,
    });
    expect(mockEligDbRows.find((r) => r.studentId === 2289).status).toBe(ELIGIBILITY_STATUS.APPROVED);
    expect(ticketUpdates).toEqual([{ studentId: 2289, patch: { rollNumber: "TMP-99" } }]);
  });

  test("generateHallTickets blocks students without roll number and succeeds once temp roll is assigned", async () => {
    await expect(
      studentHallTicketServices.generateHallTickets({
        examinationSessionId: 2,
        studentIds: [2289],
        user: { userId: 46 },
      }),
    ).rejects.toThrow("without roll number");

    await studentHallTicketServices.assignTemporaryRollNumbers({
      examinationSessionId: 2,
      prefix: "TMP-",
      startCounter: 1,
      user: { userId: 46, academicYearId: 60 },
    });

    const genRes = await studentHallTicketServices.generateHallTickets({
      examinationSessionId: 2,
      studentIds: [2289, 2290, 2291],
      user: { userId: 46, academicYearId: 60 },
    });

    expect(genRes.generatedCount).toBe(3);
    expect(mockGeneratedTickets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          studentId: 2289,
          rollNumber: "TMP-2",
          isTemporaryRollNumber: true,
        }),
        expect.objectContaining({
          studentId: 2290,
          rollNumber: "TMP-3",
          isTemporaryRollNumber: true,
        }),
        expect.objectContaining({
          studentId: 2291,
          rollNumber: "26BCA003",
          isTemporaryRollNumber: false,
        }),
      ]),
    );
  });

  test("HTTP routes /temporaryRollPreview/:id and /assignTemporaryRollNumbers validate inputs and return 200", async () => {
    const app = express();
    app.use(express.json());
    app.use("/studentHallTicket", studentHallTicketRoute);

    const invalid = await request(app)
      .post("/studentHallTicket/assignTemporaryRollNumbers")
      .send({ examinationSessionId: 2, prefix: "", startCounter: 0 });
    expect(invalid.status).toBe(400);

    const previewRes = await request(app)
      .get("/studentHallTicket/temporaryRollPreview/2?prefix=TMP-&startCounter=1");
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.nextAvailableCounter).toBe(2);
    expect(previewRes.body.data.missingRollNumberCount).toBe(2);

    const assignRes = await request(app)
      .post("/studentHallTicket/assignTemporaryRollNumbers")
      .send({ examinationSessionId: 2, prefix: "TMP-", startCounter: 1 });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.assignedCount).toBe(2);
    expect(assignRes.body.data.assignments[0].temporaryRollNumber).toBe("TMP-2");

    const blockedStatusRes = await request(app)
      .get("/studentHallTicket/sessionStudents/2?status=BLOCKED&page=1&limit=10");
    expect(blockedStatusRes.status).toBe(200);
    expect(Array.isArray(blockedStatusRes.body.data)).toBe(true);
    expect(blockedStatusRes.body.data.length).toBeGreaterThan(0);
    expect(blockedStatusRes.body.data[0].enrollmentNumber).toBeUndefined();
    expect(blockedStatusRes.body.data[0].enrollNumber).toBeUndefined();

    const regenBeforeGen = await request(app)
      .post("/studentHallTicket/regenerate")
      .send({ examinationSessionId: 2, studentIds: [2289] });
    expect(regenBeforeGen.status).toBe(400);

    const firstGen = await request(app)
      .post("/studentHallTicket/generate")
      .send({ examinationSessionId: 2, studentIds: [2289] });
    expect(firstGen.status).toBe(201);
    expect(firstGen.body.data.hallTickets[0].versionCount).toBe(1);

    const regenRes = await request(app)
      .post("/studentHallTicket/regenerate")
      .send({ examinationSessionId: 2, studentIds: [2289] });
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.data.regeneratedCount).toBe(1);
    expect(regenRes.body.data.hallTickets[0].versionCount).toBe(2);
    expect(mockAuditCalls).toContain(AUDIT_EVENTS.HALL_TICKET_REGENERATE);

    const historyRes = await request(app)
      .get("/studentHallTicket/history/2/2289");
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.currentVersionCount).toBe(2);
    expect(historyRes.body.data.history).toHaveLength(2);
    expect(historyRes.body.data.history[0]).toEqual(
      expect.objectContaining({
        action: "REGENERATED",
        versionCount: 2,
        rollNumber: "TMP-2",
      }),
    );
  });

  test("previewTemporaryRollNumbers and assignTemporaryRollNumbers scope query to onlyActiveEnrolled examination students", async () => {
    const excludedStudent = {
      student: {
        studentId: 2295,
        universityId: 4,
        instituteId: 12,
        scholarNumber: "SCH-999",
        rollNumber: null,
        firstName: "Excluded",
        lastName: "Student",
        courseId: 40,
        sessionId: 31,
        examinationSessionStudents: [
          {
            examinationSessionStudentId: 99,
            studentId: 2295,
            examinationSessionId: 2,
            status: ELIGIBILITY_STATUS.REVIEW,
            isActive: false,
            temporaryRollNumber: null,
          },
        ],
        hallTickets: [],
      },
      classSectionTerm: { classSectionTermId: 5, term: 1 },
      examinationSessionTerm: { examinationSessionTermId: 1, term: 1 },
      mapperSessionId: 31,
    };

    mockStudentHallTicketRepo.getStudentsByExaminationSessionId.mockImplementation(
      async (_sid, filters) => {
        const base = [...COHORT_ROWS, excludedStudent];
        const filtered = filters?.onlyActiveEnrolled
          ? base.filter((row) =>
              row.student.examinationSessionStudents?.some((e) => e.isActive !== false),
            )
          : base;
        if (filters?.studentId) {
          const ids = new Set(filters.studentId.map(Number));
          return filtered.filter((r) => ids.has(r.student.studentId));
        }
        return filtered;
      },
    );

    const preview = await studentHallTicketServices.previewTemporaryRollNumbers({
      examinationSessionId: 2,
      prefix: "TMP-",
      startCounter: 1,
    });

    expect(mockStudentHallTicketRepo.getStudentsByExaminationSessionId).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ onlyActiveEnrolled: true }),
    );
    expect(preview.assignments.map((a) => a.studentId)).not.toContain(2295);
    expect(preview.assignments.map((a) => a.studentId)).toEqual([2289]);

    const assigned = await studentHallTicketServices.assignTemporaryRollNumbers({
      examinationSessionId: 2,
      prefix: "TMP-",
      startCounter: 1,
      user: { userId: 46, academicYearId: 60 },
    });

    expect(mockStudentHallTicketRepo.getStudentsByExaminationSessionId).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ onlyActiveEnrolled: true }),
      expect.any(Object),
    );
    expect(assigned.assignments.map((a) => a.studentId)).toEqual([2289]);
  });
});
