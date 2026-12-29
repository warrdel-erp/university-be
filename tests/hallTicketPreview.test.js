import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

function makeUnknownColumnError(message, code = "ER_BAD_FIELD_ERROR", errno = 1054) {
  const err = new Error(message);
  err.original = { code, errno, sqlMessage: message };
  err.parent = err.original;
  return err;
}

describe("GET /studentHallTicket/preview/:examinationSessionId/:studentId", () => {
  test("getStudentDetailForHallTicketPreview falls back when students.abc_id is missing", async () => {
    jest.resetModules();

    const sampleStudent = { studentId: 3101, firstName: "Aarav" };
    const findByPkSpy = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'students.abc_id' in 'field list'"),
      )
      .mockResolvedValueOnce(sampleStudent);

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      buildScope: jest.fn(() => ({})),
      scoped: jest.fn((m) => m),
    }));

    await jest.unstable_mockModule("../models/index.js", () => ({
      studentHallTicketModel: { tableName: "student_hall_ticket" },
      instituteModel: { tableName: "institute" },
      campusModel: { tableName: "campus" },
      universityModel: { tableName: "university" },
      acedmicYearModel: { tableName: "acedmic_year" },
      studentModel: { tableName: "students", findByPk: findByPkSpy },
      courseModel: { tableName: "course" },
      affiliatedIniversityModel: { tableName: "affiliated_university" },
      departmentModel: { tableName: "department" },
      specializationModel: { tableName: "specialization" },
      batchModel: { tableName: "batch" },
      sessionModel: { tableName: "session" },
      classSectionTermModel: { tableName: "class_section_term" },
      classSectionModel: { tableName: "class_sections" },
      examinationSessionModel: { tableName: "examination_session" },
      examSetupTypeModel: { tableName: "exam_setup_type" },
    }));

    const repo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    const result = await repo.getStudentDetailForHallTicketPreview(3101);
    expect(result).toEqual(sampleStudent);
    expect(findByPkSpy).toHaveBeenCalledTimes(2);
    expect(findByPkSpy.mock.calls[0][1].attributes).toContain("abcId");
    expect(findByPkSpy.mock.calls[1][1].attributes).not.toContain("abcId");
  });

  test("returns exact /studentHallTicket/:id detail shape for a student whose hall ticket is not yet generated", async () => {
    jest.resetModules();

    const { default: sequelize } = await import("../database/sequelizeConfig.js");
    const txSpy = jest
      .spyOn(sequelize, "transaction")
      .mockImplementation(async (cb) => cb({ id: "tx-preview-1" }));

    const examSessionDetail = {
      examinationSessionId: 8,
      sessionName: "Assignments · 2026–27 for bba",
      examStartDate: "2026-11-20",
      examEndDate: "2026-11-30",
      assessmentTypeId: 7,
      instituteId: 12,
      universityId: 4,
      assessmentType: {
        examSetupTypeId: 7,
        examName: "Assignments",
        examCode: null,
        examCategory: null,
        managedBy: "COE",
      },
      institute: {
        instituteId: 12,
        instituteName: "Aayojan School of Architecture",
        instituteCode: "Asa@rj03",
        campusData: {
          campusId: 11,
          campusName: "Jaipur",
          campusCode: "J1",
          addressLine: "ISI-4, Sitapura",
          administratorEmail: "admin@example.com",
        },
      },
      university: {
        universityId: 4,
        universityName: "Aayojan University",
      },
    };

    const studentDetail = {
      studentId: 3101,
      firstName: "Aarav",
      middleName: "Kumar",
      lastName: "Sharma",
      fatherName: "Rajesh Sharma",
      motherName: "Sunita Sharma",
      abcId: "123456789012",
      studentPhoto: "students/aarav.jpg",
      signature: "students/aarav-sign.png",
      scholarNumber: "SCH20260001",
      rollNumber: null,
      courseId: 42,
      specializationId: null,
      sessionId: 34,
      batchId: 27,
      studyBatchId: 27,
      batch: { batchId: 27, batch: 2026, sessionId: 34 },
      studyBatch: { batchId: 27, batch: 2026, sessionId: 34 },
      studentSession: { sessionId: 34, sessionName: "sessionAONE" },
      studentClassSectionTerm: { classSectionTermId: 135, term: 1 },
      course: {
        courseId: 42,
        courseName: "bba",
        courseCode: "BBA001",
        termType: "Sem",
        affiliated: {
          affiliatedUniversityId: 12,
          affiliatedUniversityName: "Rajasthan Technical University",
          affiliatedUniversityCode: "RTU",
        },
        courseProgram: {
          departmentId: 6,
          departmentName: "Management",
          departmentCode: "MGT",
        },
      },
      specialization: null,
      affiliatedUniversity: null,
      campus: null,
      institute: examSessionDetail.institute,
    };

    const schedules = [
      {
        examScheduleId: 8,
        subjectId: 422,
        batchId: 27,
        term: 1,
        curriculumSubjectTermMappingId: 133,
        examDate: "2026-11-24",
        examTime: "09:00:00",
        duration: "60",
        type: "Theory",
        batch: { batchId: 27, batch: 2026 },
        examinationSessionSlot: {
          examinationSessionSlotId: 10,
          slotNumber: 4,
          startTime: "09:00:00",
          endTime: "10:00:00",
          durationMinutes: 60,
        },
        subjectSchedule: {
          subjectId: 422,
          subjectName: "Business Mathematics",
          subjectCode: "BM",
          shortName: null,
          subjectType: "Core",
          subjectCategory: "Theory",
          courseId: 42,
        },
      },
      {
        examScheduleId: 9,
        subjectId: 419,
        batchId: 27,
        term: 1,
        curriculumSubjectTermMappingId: 134,
        examDate: "2026-11-24",
        examTime: "10:00:00",
        duration: "60",
        type: "Practical",
        batch: { batchId: 27, batch: 2026 },
        examinationSessionSlot: {
          examinationSessionSlotId: 11,
          slotNumber: 5,
          startTime: "10:00:00",
          endTime: "11:00:00",
          durationMinutes: 60,
        },
        subjectSchedule: {
          subjectId: 419,
          subjectName: "Financial Accounting Lab",
          subjectCode: "FAL",
          shortName: "FA-PR",
          subjectType: "Core",
          subjectCategory: "Practical",
          courseId: 42,
        },
      },
    ];

    const seatingMap = new Map([
      [8, { row: 1, column: 2, roomNumber: "101" }],
    ]);

    const mockRepo = {
      findExaminationSessionDetailForHallTicket: jest.fn(async () => examSessionDetail),
      getStudentsByExaminationSessionId: jest.fn(async () => [
        {
          student: {
            studentId: 3101,
            sessionId: 34,
            studentClassSectionTerm: { classSectionTermId: 135, term: 1 },
            examinationSessionEligibilities: [
              {
                examinationSessionId: 8,
                status: "REVIEW",
                academicYearId: 60,
                temporaryRollNumber: "TMP-1",
              },
            ],
          },
          classSectionTerm: { classSectionTermId: 135, term: 1 },
          mapperSessionId: 34,
        },
      ]),
      getHallTicketBySessionAndStudent: jest.fn(async () => null),
      getStudentDetailForHallTicketPreview: jest.fn(async () => studentDetail),
      findAcademicYearForHallTicketPreview: jest.fn(async () => ({
        academicYearId: 60,
        yearTitle: "2026-2027",
      })),
      getSchedulesWithSubjectsForExaminationSession: jest.fn(async () => schedules),
      getMappedExamScheduleIds: jest.fn(async () => [8]),
      getStudentRoomSeatingDetails: jest.fn(async () => seatingMap),
      getHallTicketById: jest.fn(async () => null),
    };

    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 46, universityId: 4, instituteId: 12, academicYearId: 60 };
        next();
      },
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => mockRepo,
    );

    const { default: studentHallTicketRoute } = await import(
      "../modules/examination/routes/studentHallTicketRoute.js"
    );

    const app = express();
    app.use(express.json());
    app.use("/studentHallTicket", studentHallTicketRoute);

    try {
      const res = await request(app).get("/studentHallTicket/preview/8/3101");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        id: null,
        qr: null,
        examinationSessionId: 8,
        academicYearId: 60,
        studentId: 3101,
        instituteId: 12,
        universityId: 4,
        versionCount: 0,
        isBlocked: false,
        isPublished: false,
        publishedAt: null,
        blockedAt: null,
        createdAt: null,
        updatedAt: null,
        studentFirstName: "Aarav",
        studentMiddleName: "Kumar",
        studentLastName: "Sharma",
        scholarNumber: "SCH20260001",
        rollNumber: "TMP-1",
        permanentRollNumber: null,
        isTemporaryRollNumber: true,
        term: 1,
        courseId: 42,
        courseName: "bba",
        courseCode: "BBA001",
        termType: "Sem",
        instituteName: "Aayojan School of Architecture",
        universityName: "Aayojan University",
        batchId: 27,
        batch: 2026,
        sessionId: 34,
        sessionName: "sessionAONE",
        academicYearTitle: "2026-2027",
        examName: "Assignments",
        examStartDate: "2026-11-20",
        examEndDate: "2026-11-30",
        shift: "Morning Shift",
        examTiming: "09:00 AM To 10:00 AM",
        reportingTime: "08:30 AM",
      });

      expect(res.body.data.subjects).toHaveLength(2);
      expect(res.body.data.theorySubjects).toHaveLength(1);
      expect(res.body.data.practicalSubjects).toHaveLength(1);
      expect(res.body.data.theorySubjects[0]).toMatchObject({
        examScheduleId: 8,
        isMapped: true,
        subjectCode: "BM",
        subjectName: "Business Mathematics",
        seating: { row: 1, column: 2, seatNumber: "A2", roomNumber: "101" },
      });
      expect(res.body.data.practicalSubjects[0]).toMatchObject({
        examScheduleId: 9,
        isMapped: false,
        subjectCode: "FAL",
        subjectName: "Financial Accounting Lab",
      });
      expect(mockRepo.getSchedulesWithSubjectsForExaminationSession).toHaveBeenCalledWith(
        8,
        { courseId: 42, sessionId: 34, term: 1, batchId: 27 },
        expect.anything(),
      );
    } finally {
      txSpy.mockRestore();
    }
  });

  test("returns existing ticket details when a hall ticket is already generated for that session and student", async () => {
    jest.resetModules();

    const { default: sequelize } = await import("../database/sequelizeConfig.js");
    const txSpy = jest
      .spyOn(sequelize, "transaction")
      .mockImplementation(async (cb) => cb({ id: "tx-preview-2" }));

    const existingTicket = {
      id: 16,
      qr: "qr-16",
      examinationSessionId: 3,
      academicYearId: 60,
      studentId: 2352,
      instituteId: 12,
      universityId: 4,
      versionCount: 2,
      isBlocked: false,
      isPublished: true,
      publishedAt: "2026-10-24T12:07:10.000Z",
      blockedAt: null,
      createdAt: "2026-10-24T12:06:23.000Z",
      updatedAt: "2026-10-24T12:07:10.000Z",
      student: {
        studentId: 2352,
        firstName: "Rohan",
        lastName: "Jain",
        rollNumber: "26MCA010",
        courseId: 41,
        sessionId: 33,
        batchId: 26,
        studyBatchId: 26,
        studentClassSectionTerm: { classSectionTermId: 129, term: 3 },
      },
      examinationSession: {
        examinationSessionId: 3,
        sessionName: "MCA-Assignments",
      },
      institute: { instituteId: 12, instituteName: "Test Institute" },
      university: { universityId: 4, universityName: "Test University" },
    };

    const getStudentDetailSpy = jest.fn();

    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 46, universityId: 4, instituteId: 12 };
        next();
      },
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({
        findExaminationSessionDetailForHallTicket: jest.fn(async () => ({
          examinationSessionId: 3,
        })),
        getStudentsByExaminationSessionId: jest.fn(async () => [
          {
            student: { studentId: 2352, sessionId: 33, examinationSessionEligibilities: [] },
            classSectionTerm: { classSectionTermId: 129, term: 3 },
            mapperSessionId: 33,
          },
        ]),
        getHallTicketBySessionAndStudent: jest.fn(async () => existingTicket),
        getStudentDetailForHallTicketPreview: getStudentDetailSpy,
        getSchedulesWithSubjectsForExaminationSession: jest.fn(async () => []),
        getMappedExamScheduleIds: jest.fn(async () => []),
        getStudentRoomSeatingDetails: jest.fn(async () => new Map()),
      }),
    );

    const { default: studentHallTicketRoute } = await import(
      "../modules/examination/routes/studentHallTicketRoute.js"
    );

    const app = express();
    app.use(express.json());
    app.use("/studentHallTicket", studentHallTicketRoute);

    try {
      const res = await request(app).get("/studentHallTicket/preview/3/2352");
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: 16,
        qr: "qr-16",
        versionCount: 2,
        isPublished: true,
        rollNumber: "26MCA010",
      });
      expect(getStudentDetailSpy).not.toHaveBeenCalled();
    } finally {
      txSpy.mockRestore();
    }
  });

  test("returns 404 when examination session or student in session is not found, and 400 for invalid params", async () => {
    jest.resetModules();

    const { default: sequelize } = await import("../database/sequelizeConfig.js");
    const txSpy = jest
      .spyOn(sequelize, "transaction")
      .mockImplementation(async (cb) => cb({ id: "tx-preview-404" }));

    const findSessionSpy = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ examinationSessionId: 8 });

    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 46, universityId: 4, instituteId: 12 };
        next();
      },
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({
        findExaminationSessionDetailForHallTicket: findSessionSpy,
        getStudentsByExaminationSessionId: jest.fn(async () => []),
      }),
    );

    const { default: studentHallTicketRoute } = await import(
      "../modules/examination/routes/studentHallTicketRoute.js"
    );

    const app = express();
    app.use(express.json());
    app.use("/studentHallTicket", studentHallTicketRoute);

    try {
      const badParams = await request(app).get("/studentHallTicket/preview/abc/3101");
      expect(badParams.status).toBe(400);

      const noSession = await request(app).get("/studentHallTicket/preview/999/3101");
      expect(noSession.status).toBe(404);
      expect(noSession.body.message).toBe("Examination Session not found");

      const noStudent = await request(app).get("/studentHallTicket/preview/8/999999");
      expect(noStudent.status).toBe(404);
      expect(noStudent.body.message).toBe("Student not found in this examination session");
    } finally {
      txSpy.mockRestore();
    }
  });
});
