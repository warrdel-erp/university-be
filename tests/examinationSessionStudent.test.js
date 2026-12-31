import { jest } from "@jest/globals";
import { createRequire } from "module";
import util from "util";

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261229200000-rename-eligibility-to-examination-session-student.cjs");

describe("examination_session_student migration & business guards", () => {
  test("migration up() renames table & PK, adds class_section_term_id & is_added_additionally without duplicate EST FK, and keeps all constraint/index names <= 64 chars", async () => {
    const rawSqlCalls = [];
    const addedColumns = [];
    const addedIndexes = [];
    const addedConstraints = [];
    const renamedTables = [];

    const mockQueryInterface = {
      sequelize: {
        getDialect: () => "mysql",
        query: jest.fn(async (sql) => {
          rawSqlCalls.push(sql);
          if (sql.includes("COLUMN_NAME = 'class_section_term_id'")) {
            return [[]];
          }
          if (sql.includes("COLUMN_NAME = 'examination_session_term_id'")) {
            return [[{ constraintName: "fk_exam_eligibility_session_term" }]];
          }
          return [[]];
        }),
      },
      showAllTables: jest.fn(async () => ["examination_session_eligibility"]),
      renameTable: jest.fn(async (from, to) => {
        renamedTables.push([from, to]);
      }),
      describeTable: jest.fn(async () => ({
        examination_session_eligibility_id: { type: "BIGINT" },
        examination_session_id: { type: "BIGINT" },
        examination_session_term_id: { type: "BIGINT" },
        status: { type: "ENUM" },
        is_active: { type: "TINYINT(1)" },
        temporary_roll_number: { type: "VARCHAR(100)" },
      })),
      addColumn: jest.fn(async (_t, col, def) => {
        addedColumns.push({ col, def });
      }),
      showIndex: jest.fn(async () => [
        { name: "idx_exam_eligibility_session_term_active" },
      ]),
      addIndex: jest.fn(async (_t, fields, opts) => {
        addedIndexes.push({ fields, name: opts.name });
      }),
      addConstraint: jest.fn(async (_t, opts) => {
        addedConstraints.push(opts);
      }),
    };

    const mockSequelize = {
      INTEGER: "INTEGER",
      BIGINT: "BIGINT",
      BOOLEAN: "BOOLEAN",
    };

    await migration.up(mockQueryInterface, mockSequelize);

    expect(renamedTables).toEqual([
      ["examination_session_eligibility", "examination_session_student"],
    ]);
    expect(rawSqlCalls.some((s) => s.includes("CHANGE COLUMN `examination_session_eligibility_id` `examination_session_student_id` BIGINT NOT NULL AUTO_INCREMENT"))).toBe(true);
    expect(addedColumns.map((c) => c.col)).toEqual([
      "class_section_term_id",
      "is_added_additionally",
    ]);
    expect(addedConstraints).toHaveLength(1);
    expect(addedConstraints[0].name).toBe("fk_exam_session_student_cst_id");
    expect(addedConstraints[0].name.length).toBeLessThanOrEqual(64);
    for (const idx of addedIndexes) {
      expect(idx.name.length).toBeLessThanOrEqual(64);
    }
  });

  test("migration down() reverts only 20261229200000 additions while preserving 20261228183000 columns & FK", async () => {
    const removedIndexes = [];
    const removedConstraints = [];
    const removedColumns = [];
    const renamedTables = [];
    const rawSqlCalls = [];

    const mockQueryInterface = {
      sequelize: {
        getDialect: () => "mysql",
        query: jest.fn(async (sql) => {
          rawSqlCalls.push(sql);
          if (sql.includes("COLUMN_NAME = 'class_section_term_id'")) {
            return [[{ constraintName: "fk_exam_session_student_cst_id" }]];
          }
          if (sql.includes("CONSTRAINT_NAME = 'fk_exam_session_student_est_id'")) {
            return [[]];
          }
          return [[]];
        }),
      },
      showAllTables: jest.fn(async () => ["examination_session_student"]),
      showIndex: jest.fn(async () => [
        { name: "idx_exam_session_student_added_additionally" },
        { name: "idx_exam_session_student_cst_id" },
        { name: "idx_exam_session_student_est_id" },
        { name: "idx_exam_eligibility_session_term_active" },
      ]),
      removeIndex: jest.fn(async (_t, name) => removedIndexes.push(name)),
      removeConstraint: jest.fn(async (_t, name) => removedConstraints.push(name)),
      describeTable: jest.fn(async () => ({
        examination_session_student_id: { type: "BIGINT" },
        class_section_term_id: { type: "INT" },
        examination_session_term_id: { type: "BIGINT" },
        is_active: { type: "TINYINT(1)" },
        is_added_additionally: { type: "TINYINT(1)" },
      })),
      removeColumn: jest.fn(async (_t, col) => removedColumns.push(col)),
      renameTable: jest.fn(async (from, to) => renamedTables.push([from, to])),
    };

    await migration.down(mockQueryInterface);

    expect(removedConstraints).toEqual(["fk_exam_session_student_cst_id"]);
    expect(removedColumns).toEqual([
      "is_added_additionally",
      "class_section_term_id",
    ]);
    expect(removedColumns).not.toContain("examination_session_term_id");
    expect(removedColumns).not.toContain("is_active");
    expect(removedIndexes).not.toContain("idx_exam_eligibility_session_term_active");
    expect(rawSqlCalls.some((s) => s.includes("CHANGE COLUMN `examination_session_student_id` `examination_session_eligibility_id` BIGINT NOT NULL AUTO_INCREMENT"))).toBe(true);
    expect(renamedTables).toEqual([
      ["examination_session_student", "examination_session_eligibility"],
    ]);
  });

  test("deleteEligibilityRecordsBySessionAndStudents preserves isAddedAdditionally: true rows by default", async () => {
    jest.resetModules();
    const destroyMock = jest.fn(async () => 2);

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: () => ({ destroy: destroyMock }),
      buildScope: () => ({}),
    }));

    await jest.unstable_mockModule("../models/index.js", () => ({
      examinationSessionStudentModel: {},
      studentHallTicketModel: {},
      studentExamSeatModel: {},
      examScheduleRoomCapacityModel: {},
      examScheduleModel: {},
      studentModel: {},
    }));

    const repo = await import(
      "../modules/examination/repository/examinationSessionEligibilityRepository.js"
    );

    await repo.deleteEligibilityRecordsBySessionAndStudents(9, [101, 102]);
    expect(destroyMock).toHaveBeenCalledWith({
      where: {
        examinationSessionId: 9,
        isAddedAdditionally: false,
        studentId: expect.any(Object),
      },
      transaction: undefined,
    });

    await repo.deleteEligibilityRecordsBySessionAndStudents(9, [101], {
      includeAdditional: true,
    });
    expect(destroyMock.mock.calls[1][0].where.isAddedAdditionally).toBeUndefined();
  });

  test("calculateStudentEligibility handles null classSectionTerm without crashing", async () => {
    jest.resetModules();
    const { calculateStudentEligibility } = await import(
      "../modules/examination/services/examinationSessionEligibilityServices.js"
    );

    const res = calculateStudentEligibility({
      student: {
        studentId: 700,
        firstName: "Rohan",
        lastName: "Sharma",
        fatherName: "Rajesh",
        birthDate: "2004-05-10",
        phoneNumber: "9999999999",
        email: "rohan@example.com",
        scholarNumber: "SCH-700",
        rollNumber: "24CS700",
        admisssionDate: "2024-07-01",
        documentStatus: "Complete Documents",
        studentPhoto: { url: "https://example.com/p.jpg" },
        pAddress: "Addr",
        pCity: "Jaipur",
        pState: "RJ",
        pCountry: "IN",
        pPincode: 302001,
        courseId: 10,
        sessionId: 20,
        attendances: [{ classSectionTermId: 99, attendanceStatus: "Present" }],
        studentFeeInvoices: [],
        assessmentPlans: [],
        examinationSessionStudents: [{ temporaryRollNumber: null }],
        hallTickets: [],
      },
      classSectionTerm: null,
      examinationSessionTerm: { examinationSessionTermId: 55, term: 3 },
      mapperSessionId: 20,
    });

    expect(res.academicContext.classSectionTermId).toBeNull();
    expect(res.academicContext.examinationSessionTermId).toBe(55);
    expect(res.academicContext.term).toBe(3);
  });

  test("getStudentsByExaminationSessionId includes active additionally-added students and resolves term/CST safely", async () => {
    jest.resetModules();

    const examSession = {
      examinationSessionId: 12,
      sessionName: "Dec 2026",
      assessmentTypeId: 1,
      academicYearId: 60,
    };

    const additionalStudentRow = {
      studentId: 888,
      firstName: "Extra",
      lastName: "Backlog",
      rollNumber: "22CS888",
      scholarNumber: "SCH-888",
      courseId: 40,
      sessionId: 22,
      batchId: 15,
      studyBatchId: 15,
      classSectionTermId: 999,
      studentClassSectionTerm: { classSectionTermId: 999, term: 1 },
      sectionHistory: [],
      examinationSessionStudents: [
        {
          examinationSessionId: 12,
          classSectionTermId: 135,
          examinationSessionTermId: 77,
          status: "APPROVED",
          isActive: true,
          isAddedAdditionally: true,
          temporaryRollNumber: null,
        },
      ],
      hallTickets: [],
    };

    const mockModels = {
      examinationSessionModel: {
        findByPk: jest.fn(async () => examSession),
      },
      examinationSessionTermModel: {
        findAll: jest.fn(async () => [
          {
            examinationSessionTermId: 77,
            term: 3,
            courseId: 40,
            sessionId: 34,
            batchId: 26,
          },
        ]),
      },
      examinationSessionStudentModel: {
        findAll: jest.fn(async () => [
          {
            studentId: 888,
            classSectionTermId: 135,
            examinationSessionTermId: 77,
          },
        ]),
      },
      classSectionTermModel: {
        findAll: jest.fn(async () => []),
      },
      studentClassSectionsHistoryModel: {
        findAll: jest.fn(async () => []),
      },
      studentModel: {
        findAll: jest.fn(async () => [additionalStudentRow]),
      },
      courseModel: {},
      batchModel: {},
      sessionModel: {},
      studentHallTicketModel: {},
      acedmicYearModel: {
        findOne: jest.fn(async () => ({ academicYearId: 60 })),
      },
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));

    await jest.unstable_mockModule("../models/index.js", () => mockModels);

    const htRepo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    const rows = await htRepo.getStudentsByExaminationSessionId(12);
    expect(rows).toHaveLength(1);
    expect(rows[0].student.studentId).toBe(888);
    expect(rows[0].classSectionTerm).toEqual({
      classSectionTermId: 135,
      term: 3,
    });
    expect(rows[0].examinationSessionTerm).toEqual({
      examinationSessionTermId: 77,
      term: 3,
    });

    const studentWhereArg = mockModels.studentModel.findAll.mock.calls[0][0].where;
    expect(util.inspect(studentWhereArg, { depth: null })).toContain("888");
  });

  test("getStudentsByExaminationSessionId enforces INNER JOIN + isActive: true only when onlyActiveEnrolled is true", async () => {
    jest.resetModules();

    const mockModels = {
      examinationSessionModel: {
        findByPk: jest.fn(async () => ({
          examinationSessionId: 12,
          sessionName: "Dec 2026",
          assessmentTypeId: 1,
          academicYearId: 60,
        })),
      },
      examinationSessionTermModel: {
        findAll: jest.fn(async () => [
          {
            examinationSessionTermId: 77,
            term: 1,
            courseId: 40,
            sessionId: 34,
            batchId: 26,
          },
        ]),
      },
      examinationSessionStudentModel: {
        findAll: jest.fn(async () => []),
      },
      classSectionTermModel: {
        findAll: jest.fn(async () => [
          {
            classSectionTermId: 135,
            term: 1,
            classSection: {
              courseId: 40,
              sessionId: 34,
              batchId: 26,
              academicYearId: 60,
            },
          },
        ]),
      },
      studentClassSectionsHistoryModel: {
        findAll: jest.fn(async () => []),
      },
      studentModel: {
        findAll: jest.fn(async () => []),
      },
      courseModel: {},
      batchModel: {},
      sessionModel: {},
      studentHallTicketModel: {},
      acedmicYearModel: {
        findOne: jest.fn(async () => ({ academicYearId: 60 })),
      },
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));

    await jest.unstable_mockModule("../models/index.js", () => mockModels);

    const htRepo = await import(
      "../modules/examination/repository/studentHallTicketRepository.js"
    );

    await htRepo.getStudentsByExaminationSessionId(12, {
      purpose: "eligibilitySync",
      onlyActiveEnrolled: true,
    });

    const activeCall = mockModels.studentModel.findAll.mock.calls[0][0];
    const activeEssInclude = activeCall.include.find(
      (inc) => inc.as === "examinationSessionStudents",
    );
    expect(activeEssInclude.required).toBe(true);
    expect(activeEssInclude.where).toEqual({
      examinationSessionId: 12,
      isActive: true,
    });

    mockModels.studentModel.findAll.mockClear();

    await htRepo.getStudentsByExaminationSessionId(12, {
      purpose: "eligibilitySync",
    });

    const syncCall = mockModels.studentModel.findAll.mock.calls[0][0];
    const syncEssInclude = syncCall.include.find(
      (inc) => inc.as === "examinationSessionStudents",
    );
    expect(syncEssInclude.required).toBe(false);
    expect(syncEssInclude.where).toEqual({
      examinationSessionId: 12,
    });
  });

  test("resolveScheduleStudentsList appends additional students without duplicating cohort students", async () => {
    jest.resetModules();

    await jest.unstable_mockModule("../modules/examination/repository/examScheduleRepository.js", () => ({
      findStudentsByBatchAndTerm: jest.fn(async () => [
        { studentId: 101, scholarNumber: "SCH-101" },
      ]),
      findAdditionalStudentsBySessionAndTerm: jest.fn(async () => [
        { studentId: 101, scholarNumber: "SCH-101" },
        { studentId: 888, scholarNumber: "SCH-888" },
      ]),
    }));

    await jest.unstable_mockModule("../models/index.js", () => ({}));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));

    const { resolveScheduleStudentsList } = await import(
      "../modules/examination/services/examScheduleServices.js"
    );

    const students = await resolveScheduleStudentsList({
      examinationSessionId: 12,
      batchId: 26,
      term: 3,
    });

    expect(students.map((s) => s.studentId)).toEqual([101, 888]);
  });
});
