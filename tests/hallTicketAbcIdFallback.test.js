import { jest } from "@jest/globals";
import { createRequire } from "module";
import express from "express";
import request from "supertest";

const require = createRequire(import.meta.url);
const abcIdMigration = require("../migrations/20261224130000-add-abc-id-to-students.cjs");

function makeUnknownColumnError(message, code = "ER_BAD_FIELD_ERROR", errno = 1054) {
  const err = new Error(message);
  err.original = { code, errno, sqlMessage: message };
  err.parent = err.original;
  return err;
}

function getStudentInclude(queryArg) {
  return (queryArg?.include || []).find((inc) => inc.as === "student");
}

describe("Hall Ticket abc_id Migration & Missing-Column Fallback", () => {
  test("20261224130000-add-abc-id-to-students.cjs up/down is idempotent", async () => {
    const { DataTypes } = await import("sequelize");
    const SequelizeMock = { STRING: DataTypes.STRING };

    // 1. Fresh table missing abc_id and uq_students_abc_id
    const qiMissing = {
      describeTable: jest.fn(async () => ({
        student_id: {},
        pan_number: {},
      })),
      addColumn: jest.fn(async () => {}),
      showIndex: jest.fn(async () => []),
      addIndex: jest.fn(async () => {}),
      removeIndex: jest.fn(async () => {}),
      removeColumn: jest.fn(async () => {}),
    };

    await abcIdMigration.up(qiMissing, SequelizeMock);
    expect(qiMissing.addColumn).toHaveBeenCalledWith("students", "abc_id", {
      type: DataTypes.STRING(100),
      allowNull: true,
      after: "pan_number",
    });
    expect(qiMissing.addIndex).toHaveBeenCalledWith("students", ["abc_id"], {
      name: "uq_students_abc_id",
      unique: true,
    });

    // 2. Already migrated table (no-op)
    const qiExisting = {
      describeTable: jest.fn(async () => ({
        student_id: {},
        pan_number: {},
        abc_id: {},
      })),
      addColumn: jest.fn(async () => {}),
      showIndex: jest.fn(async () => [
        {
          name: "uq_students_abc_id",
          unique: true,
          fields: [{ attribute: "abc_id" }],
        },
      ]),
      addIndex: jest.fn(async () => {}),
      removeIndex: jest.fn(async () => {}),
      removeColumn: jest.fn(async () => {}),
    };

    await abcIdMigration.up(qiExisting, SequelizeMock);
    expect(qiExisting.addColumn).not.toHaveBeenCalled();
    expect(qiExisting.addIndex).not.toHaveBeenCalled();

    // 3. Down removes index and column when present, no-op when missing
    await abcIdMigration.down(qiExisting);
    expect(qiExisting.removeIndex).toHaveBeenCalledWith("students", "uq_students_abc_id");
    expect(qiExisting.removeColumn).toHaveBeenCalledWith("students", "abc_id");

    await abcIdMigration.down(qiMissing);
    expect(qiMissing.removeIndex).not.toHaveBeenCalled();
    expect(qiMissing.removeColumn).not.toHaveBeenCalled();
  });

  test("repository retries without abcId on Unknown column 'student.abc_id' and rethrows other errors", async () => {
    jest.resetModules();

    const sampleRow = { id: 1, studentId: 100, student: { studentId: 100 } };
    const findByPkSpy = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'student.abc_id' in 'SELECT'"),
      )
      .mockResolvedValueOnce(sampleRow)
      .mockResolvedValueOnce({ ...sampleRow, student: { studentId: 100, abcId: "123456789012" } })
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'student.other_col' in 'SELECT'"),
      );

    const findOneSpy = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'student.abc_id' in 'field list'"),
      )
      .mockResolvedValueOnce(sampleRow);

    const findAllSpy = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'student.abc_id' in 'SELECT'"),
      )
      .mockResolvedValueOnce([sampleRow])
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'student.abc_id' in 'SELECT'"),
      )
      .mockResolvedValueOnce([sampleRow]);

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      buildScope: jest.fn(() => ({})),
      scoped: jest.fn((m) => m),
    }));

    await jest.unstable_mockModule("../models/index.js", () => ({
      studentHallTicketModel: {
        tableName: "student_hall_ticket",
        findByPk: findByPkSpy,
        findOne: findOneSpy,
        findAll: findAllSpy,
      },
      instituteModel: { tableName: "institute" },
      campusModel: { tableName: "campus" },
      universityModel: { tableName: "university" },
      acedmicYearModel: { tableName: "acedmic_year" },
      studentModel: { tableName: "students", scopeConfig: {} },
      courseModel: { tableName: "course" },
      affiliatedIniversityModel: { tableName: "affiliated_university" },
      departmentModel: { tableName: "department" },
      specializationModel: { tableName: "specialization" },
      batchModel: { tableName: "batch" },
      sessionModel: { tableName: "session" },
      classSectionTermModel: { tableName: "class_section_term" },
      classSectionModel: { tableName: "class_sections" },
      examinationSessionModel: { tableName: "examination_session", scopeConfig: {} },
      examSetupTypeModel: { tableName: "exam_setup_type" },
    }));

    const repo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    // 1. getHallTicketById falls back when abc_id is missing
    const resById = await repo.getHallTicketById(1);
    expect(resById).toEqual(sampleRow);
    expect(findByPkSpy).toHaveBeenCalledTimes(2);
    expect(getStudentInclude(findByPkSpy.mock.calls[0][1]).attributes).toContain("abcId");
    expect(getStudentInclude(findByPkSpy.mock.calls[1][1]).attributes).not.toContain("abcId");

    // 2. Subsequent call tries abcId again (so migrating DB takes effect immediately)
    const resAfterMigrate = await repo.getHallTicketById(1);
    expect(resAfterMigrate.student.abcId).toBe("123456789012");
    expect(getStudentInclude(findByPkSpy.mock.calls[2][1]).attributes).toContain("abcId");

    // 3. Unrelated missing column errors are NOT swallowed
    await expect(repo.getHallTicketById(1)).rejects.toThrow(
      "Unknown column 'student.other_col' in 'SELECT'",
    );

    // 4. getHallTicketByQr, getHallTicketsByIds, and getAllHallTickets also fall back
    expect(await repo.getHallTicketByQr("qr-1")).toEqual(sampleRow);
    expect(findOneSpy).toHaveBeenCalledTimes(2);

    expect(await repo.getHallTicketsByIds([1])).toEqual([sampleRow]);
    expect(await repo.getAllHallTickets({})).toEqual([sampleRow]);
    expect(findAllSpy).toHaveBeenCalledTimes(4);
  });

  test("GET /studentHallTicket/1 succeeds with abcId: null when students.abc_id is missing in DB", async () => {
    jest.resetModules();

    const { default: sequelize } = await import("../database/sequelizeConfig.js");
    const txSpy = jest
      .spyOn(sequelize, "transaction")
      .mockImplementation(async (cb) => cb({ id: "tx-http-1" }));

    const ticketWithoutAbcId = {
      id: 1,
      qr: "qr-1",
      examinationSessionId: 3,
      academicYearId: 87,
      studentId: 101,
      instituteId: 12,
      universityId: 4,
      versionCount: 1,
      isBlocked: false,
      isPublished: true,
      rollNumber: "26MCA001",
      isTemporaryRollNumber: false,
      student: {
        studentId: 101,
        firstName: "Aarav",
        middleName: null,
        lastName: "Verma",
        fatherName: "Rajesh Verma",
        motherName: "Sunita Verma",
        scholarNumber: "SCH-1",
        rollNumber: "26MCA001",
        courseId: 41,
        sessionId: 33,
        batchId: 26,
        studyBatchId: 26,
        studentClassSectionTerm: { classSectionTermId: 13, term: 3 },
        course: { courseId: 41, courseName: "MCA", courseCode: "MCA001", termType: "Sem" },
      },
      institute: { instituteId: 12, instituteName: "Test Institute", instituteCode: "TI" },
      university: { universityId: 4, universityName: "Test University" },
      examinationSession: {
        examinationSessionId: 3,
        sessionName: "Dec-2026",
        assessmentTypeId: 1,
        assessmentType: { examName: "End Sem", examCategory: "EXAM" },
      },
    };

    const findByPkSpy = jest
      .fn()
      .mockRejectedValueOnce(
        makeUnknownColumnError("Unknown column 'student.abc_id' in 'SELECT'"),
      )
      .mockResolvedValueOnce(ticketWithoutAbcId);

    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 1, universityId: 4, instituteId: 12 };
        next();
      },
    }));

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      buildScope: jest.fn(() => ({})),
      scoped: jest.fn((m) => m),
    }));

    await jest.unstable_mockModule("../models/index.js", () => ({
      studentHallTicketModel: {
        tableName: "student_hall_ticket",
        findByPk: findByPkSpy,
      },
      examScheduleModel: {
        tableName: "exam_schedule",
        findAll: jest.fn(async () => []),
      },
      answerSheetQrModel: {
        tableName: "answer_sheet_qr",
        findAll: jest.fn(async () => []),
      },
      studentExamSeatModel: {
        tableName: "student_exam_seat",
        findAll: jest.fn(async () => []),
      },
      examScheduleRoomCapacityModel: { tableName: "exam_schedule_room_capacity" },
      classRoomModel: { tableName: "class_room" },
      subjectModel: { tableName: "subject", scopeConfig: {} },
      examinationSessionSlotModel: { tableName: "examination_session_slot" },
      curriculumSubjectTermMappingModel: { tableName: "curriculum_subject_term_mapping" },
      instituteModel: { tableName: "institute" },
      campusModel: { tableName: "campus" },
      universityModel: { tableName: "university" },
      acedmicYearModel: { tableName: "acedmic_year" },
      studentModel: {
        tableName: "students",
        scopeConfig: {},
        findOne: jest.fn(async () => ({ studentId: 101 })),
      },
      courseModel: { tableName: "course" },
      affiliatedIniversityModel: { tableName: "affiliated_university" },
      departmentModel: { tableName: "department" },
      specializationModel: { tableName: "specialization" },
      batchModel: { tableName: "batch" },
      sessionModel: { tableName: "session" },
      classSectionTermModel: { tableName: "class_section_term" },
      classSectionModel: { tableName: "class_sections" },
      examinationSessionModel: { tableName: "examination_session", scopeConfig: {} },
      examSetupTypeModel: { tableName: "exam_setup_type" },
    }));

    const { default: studentHallTicketRoute } = await import(
      "../modules/examination/routes/studentHallTicketRoute.js"
    );

    const app = express();
    app.use(express.json());
    app.use("/studentHallTicket", studentHallTicketRoute);

    try {
      const res = await request(app).get("/studentHallTicket/1");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        id: 1,
        studentId: 101,
        studentFirstName: "Aarav",
        abcId: null,
        rollNumber: "26MCA001",
      });
    } finally {
      txSpy.mockRestore();
    }
  });
});
