import { jest } from "@jest/globals";
import { AUDIT_EVENTS } from "../const/auditEvents.js";

describe("Hall Ticket Delete + Insert Regeneration & versionCount Lifecycle", () => {
  test("generateOrRegenerateStudentHallTicket sets versionCount=1 on first create, then destroys old row and inserts new row with versionCount=2,3 preserving publish/override state", async () => {
    jest.resetModules();

    const callOrder = [];
    let currentDbRow = null;
    let nextId = 10;

    const createSpy = jest.fn(async (payload, options) => {
      callOrder.push(`create:v${payload.versionCount}`);
      const instance = {
        id: nextId++,
        ...payload,
        destroy: jest.fn(async (destroyOpts) => {
          callOrder.push(`destroy:id=${instance.id}:v${instance.versionCount}`);
          expect(destroyOpts).toEqual({ transaction: { id: "tx-regen" } });
          currentDbRow = null;
        }),
      };
      currentDbRow = instance;
      expect(options).toEqual({ transaction: { id: "tx-regen" } });
      return instance;
    });

    const findOneSpy = jest.fn(async () => currentDbRow);

    await jest.unstable_mockModule("../models/index.js", () => ({
      studentHallTicketModel: {
        tableName: "student_hall_ticket",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
        findOne: findOneSpy,
        create: createSpy,
      },
      eventLogModel: {
        tableName: "event_log",
        scopeConfig: { university: false, institute: false },
      },
      eventModel: { tableName: "event" },
      userModel: { tableName: "users" },
      studentModel: { tableName: "students", scopeConfig: { university: true, institute: true } },
    }));

    const repo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    const tx = { id: "tx-regen" };

    // 1st time generate -> versionCount = 1
    const v1 = await repo.generateOrRegenerateStudentHallTicket(
      {
        examinationSessionId: 2,
        academicYearId: 60,
        studentId: 2289,
        rollNumber: "TMP-1",
        isTemporaryRollNumber: true,
        markAsEligible: true,
        markedBy: 46,
        previousEligibilityStatus: "REVIEW",
      },
      tx,
    );
    expect(v1.id).toBe(10);
    expect(v1.versionCount).toBe(1);
    expect(v1.rollNumber).toBe("TMP-1");
    expect(v1.markAsEligible).toBe(true);

    // Simulate ticket got published before regeneration
    currentDbRow.isPublished = true;
    currentDbRow.publishedAt = new Date("2026-12-24T01:00:00Z");

    // 2nd time regenerate -> destroys id=10 then inserts id=11 with versionCount=2
    const v2 = await repo.generateOrRegenerateStudentHallTicket(
      {
        examinationSessionId: 2,
        academicYearId: 60,
        studentId: 2289,
        rollNumber: "26BCA015",
        isTemporaryRollNumber: false,
      },
      tx,
    );
    expect(v2.id).toBe(11);
    expect(v2.versionCount).toBe(2);
    expect(v2.rollNumber).toBe("26BCA015");
    expect(v2.isTemporaryRollNumber).toBe(false);
    expect(v2.isPublished).toBe(true);
    expect(v2.markAsEligible).toBe(true);
    expect(v2.qr).not.toBe(v1.qr);

    // 3rd time regenerate -> destroys id=11 then inserts id=12 with versionCount=3
    const v3 = await repo.generateOrRegenerateStudentHallTicket(
      {
        examinationSessionId: 2,
        academicYearId: 60,
        studentId: 2289,
        rollNumber: "26BCA015",
        isTemporaryRollNumber: false,
      },
      tx,
    );
    expect(v3.id).toBe(12);
    expect(v3.versionCount).toBe(3);

    expect(callOrder).toEqual([
      "create:v1",
      "destroy:id=10:v1",
      "create:v2",
      "destroy:id=11:v2",
      "create:v3",
    ]);
  });

  test("regenerateHallTicketsForSessionStudents increments versionCount via destroy+create and respects permanent > temp roll priority", async () => {
    jest.resetModules();

    const ops = [];
    const existingTicket = {
      id: 77,
      examinationSessionId: 3,
      academicYearId: 60,
      studentId: 2343,
      rollNumber: "TMP-1",
      isTemporaryRollNumber: true,
      versionCount: 1,
      isPublished: true,
      publishedAt: new Date("2026-12-24T01:00:00Z"),
      markAsEligible: true,
      markedBy: 46,
      markedAt: new Date("2026-12-24T00:30:00Z"),
      previousEligibilityStatus: "REVIEW",
      student: { studentId: 2343, rollNumber: "26MCA007" },
      destroy: jest.fn(async () => {
        ops.push("destroy:77");
      }),
    };

    const findAllTickets = jest.fn(async () => [existingTicket]);
    const findOneTicket = jest.fn(async () => existingTicket);
    const createTicket = jest.fn(async (payload) => {
      ops.push(`create:v${payload.versionCount}:${payload.rollNumber}`);
      return { id: 78, ...payload };
    });

    await jest.unstable_mockModule("../models/index.js", () => ({
      studentHallTicketModel: {
        tableName: "student_hall_ticket",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
        findAll: findAllTickets,
        findOne: findOneTicket,
        create: createTicket,
      },
      examinationSessionEligibilityModel: {
        tableName: "examination_session_eligibility",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
        findAll: jest.fn(async () => [
          { studentId: 2343, temporaryRollNumber: "TMP-1" },
        ]),
      },
      studentModel: {
        tableName: "students",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
      },
    }));

    const htRepo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    const tx = { id: "tx-sync" };
    const result = await htRepo.regenerateHallTicketsForSessionStudents(
      3,
      [2343],
      tx,
    );

    expect(findAllTickets).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          examinationSessionId: 3,
          isBlocked: false,
        }),
      }),
    );
    expect(ops).toEqual(["destroy:77", "create:v2:26MCA007"]);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(
      expect.objectContaining({
        id: 78,
        versionCount: 2,
        rollNumber: "26MCA007",
        isTemporaryRollNumber: false,
        isPublished: true,
        markAsEligible: true,
      }),
    );
  });

  test("getHallTicketHistory pairs DELETE+CREATE and ROLL_UPDATED logs with timestamps and roll numbers", async () => {
    jest.resetModules();

    const mockRepo = {
      findExaminationSessionById: jest.fn(async () => ({ examinationSessionId: 2 })),
      findHallTicketByStudentAndSession: jest.fn(async () => ({
        id: 11,
        rollNumber: "26BCA015",
        isTemporaryRollNumber: false,
        versionCount: 2,
      })),
      getHallTicketHistoryBySessionAndStudent: jest.fn(async () => [
        {
          eventLogId: 30,
          eventId: 202,
          entityId: "11",
          action: "CREATE",
          newData: {
            id: 11,
            studentId: 2289,
            examinationSessionId: 2,
            rollNumber: "26BCA015",
            isTemporaryRollNumber: false,
            versionCount: 2,
          },
          oldData: null,
          createdAt: "2026-12-24T04:15:00.000Z",
          event: {
            eventId: 202,
            eventType: AUDIT_EVENTS.HALL_TICKET_REGENERATE,
            user: { userId: 46, userName: "COE Admin", email: "coe@example.com" },
          },
        },
        {
          eventLogId: 29,
          eventId: 202,
          entityId: "10",
          action: "DELETE",
          oldData: {
            id: 10,
            studentId: 2289,
            examinationSessionId: 2,
            rollNumber: "26BCA015",
            isTemporaryRollNumber: false,
            versionCount: 1,
          },
          newData: null,
          createdAt: "2026-12-24T04:15:00.000Z",
          event: {
            eventId: 202,
            eventType: AUDIT_EVENTS.HALL_TICKET_REGENERATE,
            user: { userId: 46, userName: "COE Admin", email: "coe@example.com" },
          },
        },
        {
          eventLogId: 20,
          eventId: 201,
          entityId: "10",
          action: "UPDATE",
          oldData: { rollNumber: "TMP-2", isTemporaryRollNumber: true },
          newData: { rollNumber: "26BCA015", isTemporaryRollNumber: false },
          createdAt: "2026-12-24T04:10:00.000Z",
          event: {
            eventId: 201,
            eventType: AUDIT_EVENTS.STUDENT_UPDATE,
            user: { userId: 46, userName: "COE Admin", email: "coe@example.com" },
          },
        },
        {
          eventLogId: 10,
          eventId: 200,
          entityId: "10",
          action: "CREATE",
          newData: {
            id: 10,
            studentId: 2289,
            examinationSessionId: 2,
            rollNumber: "TMP-2",
            isTemporaryRollNumber: true,
            versionCount: 1,
          },
          oldData: null,
          createdAt: "2026-12-24T04:00:00.000Z",
          event: {
            eventId: 200,
            eventType: AUDIT_EVENTS.HALL_TICKET_GENERATE,
            user: { userId: 46, userName: "COE Admin", email: "coe@example.com" },
          },
        },
      ]),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => mockRepo,
    );

    const services = await import(
      "../modules/examination/services/studentHallTicketServices.js"
    );

    const res = await services.getHallTicketHistory(2, 2289);
    expect(res.currentVersionCount).toBe(2);
    expect(res.currentRollNumber).toBe("26BCA015");
    expect(res.history).toEqual([
      expect.objectContaining({
        eventLogId: 30,
        hallTicketId: 11,
        action: "REGENERATED",
        versionCount: 2,
        rollNumber: "26BCA015",
        replacedHallTicketId: 10,
      }),
      expect.objectContaining({
        eventLogId: 20,
        hallTicketId: 10,
        action: "ROLL_UPDATED",
        rollNumber: "26BCA015",
        previousRollNumber: "TMP-2",
      }),
      expect.objectContaining({
        eventLogId: 10,
        hallTicketId: 10,
        action: "GENERATED",
        versionCount: 1,
        rollNumber: "TMP-2",
        isTemporaryRollNumber: true,
      }),
    ]);
  });
});
