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

  test("getSchedulesWithSubjectsForExaminationSession falls back when batchId is null or term lives on curriculum mapping", async () => {
    jest.resetModules();

    const fallbackRows = [
      {
        examScheduleId: 55,
        batchId: null,
        term: null,
        curriculumSubjectTermMapping: { curriculumSubjectTermMappingId: 88, term: 4 },
        subject: { subjectId: 201, subjectName: "Design Studio", subjectCode: "AR401" },
      },
    ];

    const findAllSpy = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(fallbackRows);

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      buildScope: jest.fn(() => ({})),
      scoped: jest.fn((m) => m),
    }));

    await jest.unstable_mockModule("../models/index.js", () => ({
      examScheduleModel: {
        tableName: "exam_schedule",
        findAll: findAllSpy,
      },
      subjectModel: { tableName: "subject", scopeConfig: {} },
      examinationSessionSlotModel: { tableName: "examination_session_slot" },
      batchModel: { tableName: "batch" },
      curriculumSubjectTermMappingModel: { tableName: "curriculum_subject_term_mapping" },
    }));

    const repo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    const rows = await repo.getSchedulesWithSubjectsForExaminationSession(3, {
      courseId: 47,
      sessionId: 32,
      term: 4,
      batchId: 40,
    });

    expect(findAllSpy).toHaveBeenCalledTimes(2);
    const secondCallArgs = findAllSpy.mock.calls[1][0];
    expect(secondCallArgs.subQuery).toBe(false);
    expect(secondCallArgs.where.examinationSessionId).toBe(3);
    expect(rows).toEqual(fallbackRows);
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

  test("getHallTicketById preserves existing fields and populates admit card details with Theory/Practical split", async () => {
    jest.resetModules();

    const ticket = {
      id: 99,
      qr: "qr-uuid-99",
      examinationSessionId: 3,
      academicYearId: 87,
      studentId: 2174,
      instituteId: 12,
      universityId: 4,
      versionCount: 1,
      isBlocked: false,
      isPublished: true,
      publishedAt: "2026-12-24T04:48:33.000Z",
      blockedAt: null,
      createdAt: "2026-12-24T04:48:33.000Z",
      updatedAt: "2026-12-24T04:48:33.000Z",
      rollNumber: "26EAAAR029",
      permanentRollNumber: "26EAAAR029",
      isTemporaryRollNumber: false,
      student: {
        studentId: 2174,
        firstName: "Dakshita",
        middleName: null,
        lastName: "Agrawal",
        scholarNumber: "Asa@rj03/P1/2026/100001",
        rollNumber: "26EAAAR029",
        fatherName: "Harish Agrawal",
        motherName: "Anita Agrawal",
        abcId: "618616672148",
        studentPhoto: "students/dakshita-photo.jpg",
        signature: "students/dakshita-sign.png",
        courseId: 47,
        specializationId: 12,
        sessionId: 32,
        batchId: 40,
        admissionBatchId: 40,
        studyBatchId: 40,
        studentClassSectionTerm: { term: 1 },
        batch: { batchId: 40, batch: 2026 },
        studyBatch: { batchId: 40, batch: 2026 },
        session: { sessionId: 32, sessionName: "Dec-2026" },
        course: {
          courseId: 47,
          courseName: "B.Arch.",
          courseCode: "BAR001",
          termType: "Sem",
          affiliated: {
            affiliatedUniversityId: 9,
            affiliatedUniversityName: "RTU, Kota",
            affiliatedUniversityCode: "RTU",
          },
          courseProgram: {
            departmentName: "Architecture",
          },
        },
        specialization: {
          specializationId: 12,
          specializationName: "ARCHITECTURE",
          specializationCode: "ARCH",
        },
        affiliatedUniversity: null,
        campus: {
          campusId: 3,
          campusName: "Jaipur",
          campusCode: "JPR",
          addressLine: "ISI-4, RIICO, Sitapura, Jaipur",
          administratorEmail: "ysr@aayojan.edu.in",
        },
      },
      institute: {
        instituteId: 12,
        instituteName: "Aayojan School of Architecture, Jaipur",
        instituteCode: "ASA",
        campusData: null,
      },
      university: {
        universityId: 4,
        universityName: "Aayojan University",
      },
      examinationSession: {
        examinationSessionId: 3,
        academicYear: { academicYearTitle: "2026-27" },
        assessmentTypeId: 49,
        examType: "EXAMINATION",
        examName: "UNIVERSITY EXAM-SESSION 2026-27",
        examStartDate: "2026-12-01",
        examEndDate: "2026-12-20",
      },
    };

    const schedules = [
      {
        examScheduleId: 101,
        subjectId: 501,
        batchId: null,
        term: null,
        curriculumSubjectTermMappingId: 301,
        curriculumSubjectTermMapping: { curriculumSubjectTermMappingId: 301, term: 1 },
        examDate: "2026-12-02",
        examTime: "10:00:00",
        duration: "150",
        type: "Theory",
        batch: null,
        examinationSessionSlot: {
          examinationSessionSlotId: 1,
          slotNumber: 1,
          startTime: "10:00:00",
          endTime: "12:30:00",
          durationMinutes: 150,
        },
        subjectSchedule: {
          subjectId: 501,
          subjectName: "Ecology & Built Environment",
          subjectCode: "1AR1",
          shortName: "1A1132",
          subjectType: "Core",
          subjectCategory: "Theory",
          courseId: 47,
        },
      },
      {
        examScheduleId: 102,
        subjectId: 502,
        batchId: null,
        term: null,
        curriculumSubjectTermMappingId: 302,
        curriculumSubjectTermMapping: { curriculumSubjectTermMappingId: 302, term: 1 },
        examDate: "2026-12-05",
        examTime: "10:00:00",
        duration: "150",
        type: "Practical",
        batch: null,
        examinationSessionSlot: {
          examinationSessionSlotId: 1,
          slotNumber: 1,
          startTime: "10:00:00",
          endTime: "12:30:00",
          durationMinutes: 150,
        },
        subjectSchedule: {
          subjectId: 502,
          subjectName: "Architectural Graphics-I",
          subjectCode: "1AR4",
          shortName: null,
          subjectType: "Core",
          subjectCategory: "Practical",
          courseId: 47,
        },
      },
    ];

    const seatingMap = new Map([
      [101, { row: 1, column: 2, seatNumber: "A2", roomNumber: "Hall-1" }],
    ]);

    const { default: sequelize } = await import("../database/sequelizeConfig.js");
    const txSpy = jest
      .spyOn(sequelize, "transaction")
      .mockImplementation(async (cb) => cb({ id: "tx-detail" }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({
        getHallTicketById: jest.fn(async () => ticket),
        getSchedulesWithSubjectsForExaminationSession: jest.fn(async () => schedules),
        getMappedExamScheduleIds: jest.fn(async () => [101]),
        getStudentRoomSeatingDetails: jest.fn(async () => seatingMap),
      }),
    );

    const services = await import(
      "../modules/examination/services/studentHallTicketServices.js"
    );

    let detail;
    try {
      detail = await services.getHallTicketById(99);
    } finally {
      txSpy.mockRestore();
    }

    expect(detail).toMatchObject({
      id: 99,
      qr: "qr-uuid-99",
      studentId: 2174,
      studentFirstName: "Dakshita",
      studentLastName: "Agrawal",
      rollNumber: "26EAAAR029",
      term: 1,
      courseId: 47,
      courseName: "B.Arch.",
      courseCode: "BAR001",
      termType: "Sem",
      fatherName: "Harish Agrawal",
      motherName: "Anita Agrawal",
      abcId: "618616672148",
      studentPhoto: "students/dakshita-photo.jpg",
      signature: "students/dakshita-sign.png",
      specializationId: 12,
      specializationName: "ARCHITECTURE",
      specializationCode: "ARCH",
      departmentName: "Architecture",
      instituteName: "Aayojan School of Architecture, Jaipur",
      instituteCode: "ASA",
      universityName: "Aayojan University",
      affiliatedUniversityId: 9,
      affiliatedUniversityName: "RTU, Kota",
      affiliatedUniversityCode: "RTU",
      campusName: "Jaipur",
      campusCode: "JPR",
      campusAddressLine: "ISI-4, RIICO, Sitapura, Jaipur",
      contactEmail: "ysr@aayojan.edu.in",
      examCentreName: "Aayojan School of Architecture, Jaipur",
      collegeOfStudyName: "Aayojan School of Architecture, Jaipur",
      examStartDate: "2026-12-01",
      examEndDate: "2026-12-20",
      shift: "Morning Shift",
      examTiming: "10:00 AM To 12:30 PM",
      reportingTime: "09:30 AM",
    });

    expect(detail.subjects).toHaveLength(2);
    expect(detail.theorySubjects).toHaveLength(1);
    expect(detail.practicalSubjects).toHaveLength(1);
    expect(detail.theorySubjects[0]).toMatchObject({
      subjectCode: "1AR1",
      subjectName: "Ecology & Built Environment",
      shortName: "1A1132",
      paperCode: "1A1132",
      isMapped: true,
      term: 1,
      shift: "Morning Shift",
      examTiming: "10:00 AM To 12:30 PM",
      reportingTime: "09:30 AM",
      seating: { row: 1, column: 2, seatNumber: "A2", roomNumber: "Hall-1" },
    });
    expect(detail.practicalSubjects[0]).toMatchObject({
      subjectCode: "1AR4",
      subjectName: "Architectural Graphics-I",
      subjectCategory: "Practical",
    });
  });
});
