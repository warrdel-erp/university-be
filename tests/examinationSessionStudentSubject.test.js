import { jest } from "@jest/globals";
import { createRequire } from "module";
import { Op } from "sequelize";
import express from "express";
import request from "supertest";

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261229230000-create-examination-session-student-subject.cjs");

describe("examination_session_student_subject migration, model, sync, APIs & consumers", () => {
  test("migration up() creates table, <=64-char indexes & FKs idempotently and down() drops them cleanly", async () => {
    const state = { tables: [], indexes: [], fks: [], createdCols: [] };
    const ops = [];

    const mockQueryInterface = {
      sequelize: {
        query: jest.fn(async (sql) => {
          if (sql.includes("KEY_COLUMN_USAGE")) {
            return [state.fks];
          }
          return [[]];
        }),
      },
      showAllTables: jest.fn(async () => [...state.tables]),
      createTable: jest.fn(async (name, cols) => {
        ops.push(`createTable:${name}`);
        state.tables.push(name);
        state.createdCols = Object.keys(cols);
      }),
      showIndex: jest.fn(async () => [...state.indexes]),
      addIndex: jest.fn(async (_t, fields, opts) => {
        ops.push(`addIndex:${opts.name}`);
        state.indexes.push({ name: opts.name, fields, unique: Boolean(opts.unique) });
      }),
      addConstraint: jest.fn(async (_t, opts) => {
        ops.push(`addConstraint:${opts.name}`);
        state.fks.push({
          constraintName: opts.name,
          columnName: opts.fields[0],
          references: opts.references,
        });
      }),
      removeConstraint: jest.fn(async (_t, name) => {
        ops.push(`removeConstraint:${name}`);
        state.fks = state.fks.filter((f) => f.constraintName !== name);
      }),
      dropTable: jest.fn(async (name) => {
        ops.push(`dropTable:${name}`);
        state.tables = state.tables.filter((t) => t !== name);
      }),
    };

    const mockSequelize = {
      BIGINT: "BIGINT",
      INTEGER: "INTEGER",
      BOOLEAN: "BOOLEAN",
      DATE: "DATE",
      literal: (v) => v,
    };

    await migration.up(mockQueryInterface, mockSequelize);

    expect(state.createdCols).toEqual([
      "id",
      "examination_session_student_id",
      "exam_schedule_id",
      "is_active",
      "university_id",
      "institute_id",
      "created_by",
      "updated_by",
      "created_at",
      "updated_at",
    ]);
    expect(state.indexes.map((i) => i.name)).toEqual([
      "uq_exam_sess_stud_subj_sched",
      "idx_esss_schedule_active",
      "idx_esss_stud_active",
    ]);
    expect(state.fks.map((f) => f.constraintName)).toEqual([
      "fk_esss_sess_student_id",
      "fk_esss_exam_schedule_id",
      "fk_esss_university_id",
      "fk_esss_institute_id",
      "fk_esss_created_by",
      "fk_esss_updated_by",
    ]);
    for (const idx of state.indexes) {
      expect(idx.name.length).toBeLessThanOrEqual(64);
    }
    for (const fk of state.fks) {
      expect(fk.constraintName.length).toBeLessThanOrEqual(64);
    }

    const afterFirstUp = ops.length;
    await migration.up(mockQueryInterface, mockSequelize);
    expect(ops.length).toBe(afterFirstUp);

    await migration.down(mockQueryInterface);
    expect(state.fks).toHaveLength(0);
    expect(state.tables).toHaveLength(0);

    const afterFirstDown = ops.length;
    await migration.down(mockQueryInterface);
    expect(ops.length).toBe(afterFirstDown);
  });

  test("syncStudentSubjectsForSession maps regular core + assigned electives, honors includeElectives=false, preserves opt-outs, and skips isAddedAdditionally students", async () => {
    jest.resetModules();

    const state = {
      bulkCreated: [],
      sessionStudents: [
        {
          examinationSessionStudentId: 10,
          universityId: 1,
          instituteId: 2,
          studentId: 101,
          examinationSessionId: 50,
          examinationSessionTermId: 5,
          isActive: true,
          isAddedAdditionally: false,
          student: {
            studentId: 101,
            courseId: 1,
            studyBatchId: 11,
            studentClassSectionTerm: { term: 1 },
          },
        },
        {
          examinationSessionStudentId: 11,
          universityId: 1,
          instituteId: 2,
          studentId: 102,
          examinationSessionId: 50,
          examinationSessionTermId: 6,
          isActive: true,
          isAddedAdditionally: false,
          student: {
            studentId: 102,
            courseId: 1,
            studyBatchId: 12,
            studentClassSectionTerm: { term: 2 },
          },
        },
        {
          examinationSessionStudentId: 12,
          universityId: 1,
          instituteId: 2,
          studentId: 999,
          examinationSessionId: 50,
          examinationSessionTermId: 5,
          isActive: true,
          isAddedAdditionally: true,
          student: {
            studentId: 999,
            courseId: 1,
            studyBatchId: 9,
            studentClassSectionTerm: { term: 3 },
          },
        },
      ],
      examSchedules: [
        // Core sub A for term 1 batch 11 (already deactivated opt-out for student 101!)
        {
          examScheduleId: 501,
          universityId: 1,
          instituteId: 2,
          examinationSessionId: 50,
          subjectId: 1001,
          batchId: 11,
          term: 1,
          scheduledStatus: "unscheduled",
          subjectSchedule: { subjectId: 1001, courseId: 1, subjectType: "Core" },
        },
        // Core sub B for term 1 batch 11 -> should be mapped to student 101
        {
          examScheduleId: 502,
          universityId: 1,
          instituteId: 2,
          examinationSessionId: 50,
          subjectId: 1002,
          batchId: 11,
          term: 1,
          scheduledStatus: "scheduled",
          subjectSchedule: { subjectId: 1002, courseId: 1, subjectType: "Core" },
        },
        // Assigned Elective for term 1 batch 11 -> should be mapped to student 101
        {
          examScheduleId: 503,
          universityId: 1,
          instituteId: 2,
          examinationSessionId: 50,
          subjectId: 1003,
          batchId: 11,
          term: 1,
          scheduledStatus: "unscheduled",
          subjectSchedule: { subjectId: 1003, courseId: 1, subjectType: "Elective" },
        },
        // Unassigned Elective for term 1 batch 11 -> must NOT be mapped to student 101
        {
          examScheduleId: 504,
          universityId: 1,
          instituteId: 2,
          examinationSessionId: 50,
          subjectId: 1004,
          batchId: 11,
          term: 1,
          scheduledStatus: "unscheduled",
          subjectSchedule: { subjectId: 1004, courseId: 1, subjectType: "Open Elective" },
        },
        // Cancelled schedule -> must be ignored (filtered in context query)
        // Term 2 batch 12 Core + Elective (includeElectives=false -> only Core)
        {
          examScheduleId: 505,
          universityId: 1,
          instituteId: 2,
          examinationSessionId: 50,
          subjectId: 2001,
          batchId: 12,
          term: 2,
          scheduledStatus: "unscheduled",
          subjectSchedule: { subjectId: 2001, courseId: 1, subjectType: "Core" },
        },
        {
          examScheduleId: 506,
          universityId: 1,
          instituteId: 2,
          examinationSessionId: 50,
          subjectId: 2002,
          batchId: 12,
          term: 2,
          scheduledStatus: "unscheduled",
          subjectSchedule: { subjectId: 2002, courseId: 1, subjectType: "Elective" },
        },
      ],
      sessionTerms: [
        { examinationSessionTermId: 5, courseId: 1, batchId: 11, term: 1, includeElectives: true },
        { examinationSessionTermId: 6, courseId: 1, batchId: 12, term: 2, includeElectives: false },
      ],
      existingMappings: [
        // Existing manual opt-out (isActive: false) for 101 on 501
        { id: 1, examinationSessionStudentId: 10, examScheduleId: 501, isActive: false },
      ],
    };

    const mockModels = {
      examinationSessionStudentSubjectModel: {
        findAll: jest.fn(async () => state.existingMappings),
        bulkCreate: jest.fn(async (rows) => {
          state.bulkCreated.push(...rows);
          return rows;
        }),
      },
      examinationSessionStudentModel: {
        findAll: jest.fn(async () => state.sessionStudents),
      },
      examScheduleModel: {
        findAll: jest.fn(async () => state.examSchedules),
      },
      examinationSessionTermModel: {
        findAll: jest.fn(async () => state.sessionTerms),
      },
      studentModel: { findByPk: jest.fn() },
      classSectionTermModel: { findAll: jest.fn() },
      classSectionModel: { findAll: jest.fn() },
      subjectModel: { findAll: jest.fn() },
      curriculumSubjectTermMappingModel: { findAll: jest.fn() },
      curriculumElectiveAssignmentModel: {
        findAll: jest.fn(async ({ where }) => {
          if (where?.studentId) {
            return [{ studentId: 101, subjectId: 1003 }];
          }
          return [{ subjectId: 1003 }];
        }),
      },
      electivePoolSubjectMappingModel: {
        findAll: jest.fn(async () => [{ subjectId: 1004 }]),
      },
      studentElectiveSubjectModel: { findAll: jest.fn(async () => []) },
      electiveSubjectModel: { findAll: jest.fn(async () => []) },
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockModels,
      default: mockModels,
    }));

    const repo = await import(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js"
    );

    const res = await repo.syncStudentSubjectsForSession(50, { userId: 7 });
    expect(res.createdCount).toBe(3);
    expect(
      state.bulkCreated.map((r) => [r.examinationSessionStudentId, r.examScheduleId]),
    ).toEqual([
      [10, 502],
      [10, 503],
      [11, 505],
    ]);
    // 501 opt-out wasn't re-created; 504 unassigned elective skipped; 506 includeElectives=false skipped; 999 additional skipped
    expect(state.bulkCreated.every((r) => r.createdBy === 7 && r.isActive === true)).toBe(true);
  });

  test("examinationSessionStudentSubjectRepository queries active mappings cleanly with correct model aliases", async () => {
    jest.resetModules();

    const mockModels = {
      examinationSessionStudentSubjectModel: {
        findAll: jest.fn(async ({ attributes }) => {
          if (attributes?.[0] === "examScheduleId") {
            return [{ examScheduleId: 501, studentCount: 3 }];
          }
          return [{ examinationSessionStudent: { studentId: 101 } }];
        }),
        count: jest.fn(async () => 2),
      },
      examinationSessionStudentModel: {
        findAll: jest.fn(async () => []),
      },
      examScheduleModel: {
        findAll: jest.fn(async () => []),
      },
      studentModel: {
        findAll: jest.fn(async () => [{ studentId: 101 }, { studentId: 999 }]),
        findAndCountAll: jest.fn(async () => ({ count: 2, rows: [{ studentId: 101 }, { studentId: 999 }] })),
      },
      courseModel: { findAll: jest.fn() },
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockModels,
      default: mockModels,
    }));

    const repo = await import(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js"
    );

    const counts = await repo.countActiveMappedStudentsByExamScheduleIds([501]);
    expect(counts.get(501)).toBe(3);

    const countQuery = mockModels.examinationSessionStudentSubjectModel.findAll.mock.calls[0][0];
    expect(countQuery.where).toEqual({
      examScheduleId: { [Op.in]: [501] },
      isActive: true,
    });
    expect(countQuery.include[0].as).toBe("examinationSessionStudent");
    expect(countQuery.include[0].where).toEqual({ isActive: true });

    const students = await repo.findActiveMappedStudentsByExamScheduleId(501, {
      paginated: true,
      page: 1,
      limit: 10,
    });
    expect(students.totalCount).toBe(2);
    const stuQuery = mockModels.studentModel.findAndCountAll.mock.calls[0][0];
    expect(stuQuery.include[0].as).toBe("examinationSessionStudents");
    expect(stuQuery.include[0].include[0].as).toBe("subjectMappings");
  });

  test("GET/POST/PATCH/DELETE /examinationSession/students/subjects routes manage backlog & single-subject mappings with seat/QR guards", async () => {
    jest.resetModules();

    const state = {
      nextEssId: 20,
      nextMappingId: 100,
      sessionStudents: [
        {
          examinationSessionStudentId: 10,
          universityId: 1,
          instituteId: 2,
          studentId: 101,
          examinationSessionId: 50,
          examinationSessionTermId: 5,
          isActive: true,
          isAddedAdditionally: false,
          status: "READY",
          student: { studentId: 101, firstName: "Aarav", scholarNumber: "S101" },
        },
      ],
      mappings: [
        {
          id: 90,
          examinationSessionStudentId: 10,
          examScheduleId: 501,
          isActive: true,
          universityId: 1,
          instituteId: 2,
          examSchedule: {
            examScheduleId: 501,
            subjectId: 1001,
            term: 1,
            batchId: 11,
            scheduledStatus: "scheduled",
            subjectSchedule: { subjectId: 1001, subjectName: "Math", subjectCode: "M1" },
          },
        },
      ],
      protectedScheduleIds: new Set([501]),
      validScheduleIds: new Set([501, 502]),
    };

    const mockTx = { id: "tx-route" };
    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 77, id: 77, universityId: 1, instituteId: 2 };
        next();
      },
    }));
    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: mockTx }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      default: {},
      studentModel: {
        findByPk: jest.fn(async (id) => ({
          studentId: Number(id),
          universityId: 1,
          instituteId: 2,
          classSectionTermId: 33,
        })),
      },
      acedmicYearModel: {
        findOne: jest.fn(async () => ({ academicYearId: 9 })),
      },
      batchModel: {},
      sessionModel: {},
    }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionRepository.js",
      () => ({
        getExaminationSessionById: jest.fn(async (id) => ({
          examinationSessionId: id,
          universityId: 1,
          instituteId: 2,
          academicYearId: 9,
        })),
        findExaminationSessionTerms: jest.fn(async () => [
          { examinationSessionTermId: 5, term: 1, batchId: 11 },
        ]),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionEligibilityRepository.js",
      () => ({
        getEligibilityInstancesBySessionAndStudents: jest.fn(async (sessId, sids) =>
          state.sessionStudents.filter(
            (r) =>
              Number(r.examinationSessionId) === Number(sessId) &&
              sids.map(Number).includes(Number(r.studentId)),
          ),
        ),
        bulkCreateRecords: jest.fn(async (records) => {
          for (const rec of records) {
            state.sessionStudents.push({
              examinationSessionStudentId: state.nextEssId++,
              ...rec,
              student: { studentId: rec.studentId, firstName: "Backlog", scholarNumber: "BL1" },
            });
          }
          return records;
        }),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
      () => ({
        findStudentSubjectMappingsWithDetails: jest.fn(async (sessId, sid) => {
          const ess = state.sessionStudents.find(
            (r) => Number(r.examinationSessionId) === Number(sessId) && Number(r.studentId) === Number(sid),
          );
          if (!ess) return null;
          return {
            sessionStudent: ess,
            mappings: state.mappings.filter(
              (m) => Number(m.examinationSessionStudentId) === Number(ess.examinationSessionStudentId),
            ),
          };
        }),
        findValidExamSchedulesInSession: jest.fn(async (_sessId, schedIds) =>
          schedIds
            .filter((id) => state.validScheduleIds.has(Number(id)))
            .map((id) => ({ examScheduleId: id, batchId: 11, term: 1 })),
        ),
        findExistingMappingsByStudentAndSchedules: jest.fn(async (essId, schedIds) =>
          state.mappings.filter(
            (m) =>
              Number(m.examinationSessionStudentId) === Number(essId) &&
              schedIds.map(Number).includes(Number(m.examScheduleId)),
          ),
        ),
        updateMappingsActiveByIds: jest.fn(async (ids, isActive) => {
          let count = 0;
          for (const m of state.mappings) {
            if (ids.includes(Number(m.id))) {
              m.isActive = isActive;
              count++;
            }
          }
          return [count];
        }),
        bulkCreateMappings: jest.fn(async (recs) => {
          for (const r of recs) {
            state.mappings.push({
              id: state.nextMappingId++,
              ...r,
              examSchedule: { examScheduleId: r.examScheduleId, subjectId: 1002, term: 1, batchId: 11 },
            });
          }
          return recs;
        }),
        findProtectedStudentSchedulePairs: jest.fn(async (_sid, schedIds) => {
          const set = new Set();
          for (const id of schedIds) {
            if (state.protectedScheduleIds.has(Number(id))) set.add(Number(id));
          }
          return set;
        }),
        deleteMappingsBySessionStudentIdAndScheduleIds: jest.fn(async (essId, schedIds) => {
          const before = state.mappings.length;
          state.mappings = state.mappings.filter(
            (m) =>
              !(
                Number(m.examinationSessionStudentId) === Number(essId) &&
                schedIds.map(Number).includes(Number(m.examScheduleId))
              ),
          );
          return before - state.mappings.length;
        }),
      }),
    );

    const { default: examinationSessionRoute } = await import(
      "../modules/examination/routes/examinationSessionRoute.js"
    );
    const app = express();
    app.use(express.json());
    app.use("/examinationSession", examinationSessionRoute);

    // 1. GET mapped subjects
    const getRes = await request(app).get(
      "/examinationSession/students/subjects?examinationSessionId=50&studentId=101",
    );
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.subjects).toHaveLength(1);
    expect(getRes.body.data.subjects[0].examScheduleId).toBe(501);

    // 2. POST enroll additional student 999 with only schedule 502
    const postRes = await request(app)
      .post("/examinationSession/students/subjects")
      .send({
        examinationSessionId: 50,
        studentId: 999,
        examScheduleIds: [502],
        isAddedAdditionally: true,
      });
    expect(postRes.status).toBe(200);
    expect(postRes.body.data).toMatchObject({
      examinationSessionId: 50,
      studentId: 999,
      isAddedAdditionally: true,
      createdCount: 1,
      examScheduleIds: [502],
    });

    // 3. PATCH cannot deactivate schedule 501 because student 101 has protected seat/QR
    const blockedPatch = await request(app)
      .patch("/examinationSession/students/subjects/status")
      .send({
        examinationSessionId: 50,
        studentId: 101,
        examScheduleIds: [501],
        isActive: false,
      });
    expect(blockedPatch.status).toBe(400);
    expect(blockedPatch.body.message).toMatch(/501/);

    // 4. PATCH deactivate clean mapping 502 for student 999 succeeds
    const cleanPatch = await request(app)
      .patch("/examinationSession/students/subjects/status")
      .send({
        examinationSessionId: 50,
        studentId: 999,
        inactiveExamScheduleIds: [502],
      });
    expect(cleanPatch.status).toBe(200);
    expect(cleanPatch.body.data.updatedCount).toBe(1);

    // 5. DELETE clean mapping 502 for student 999 succeeds
    const delRes = await request(app)
      .delete("/examinationSession/students/subjects")
      .send({
        examinationSessionId: 50,
        studentId: 999,
        examScheduleIds: [502],
      });
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deletedCount).toBe(1);
  });

  test("examScheduleServices uses mapped student counts and mapped students list when session uses student-subject mappings", async () => {
    jest.resetModules();

    const mappedStudents = [
      { studentId: 101, scholarNumber: "SCH101", firstName: "Aarav" },
      { studentId: 999, scholarNumber: "SCH999", firstName: "Backlog" },
    ];

    const mockExamScheduleRepo = {
      getExamSchedules: jest.fn(async () => [
        {
          examScheduleId: 501,
          examinationSessionId: 50,
          batchId: 11,
          term: 1,
          setDataValue(k, v) {
            this[k] = v;
          },
        },
        {
          examScheduleId: 504,
          examinationSessionId: 50,
          batchId: 11,
          term: 1,
          setDataValue(k, v) {
            this[k] = v;
          },
        },
      ]),
      getExamScheduleById: jest.fn(async () => ({
        examScheduleId: 501,
        examinationSessionId: 50,
        batchId: 11,
        term: 1,
        setDataValue(k, v) {
          this[k] = v;
        },
      })),
      getMappedSessionIds: jest.fn(async () => new Set([50])),
      countActiveMappedStudentsByExamScheduleIds: jest.fn(async () => new Map([[501, 2]])),
      hasStudentSubjectMappings: jest.fn(async () => true),
      findMappedStudentsByExamScheduleId: jest.fn(async (_id, opts = {}) =>
        opts.paginated ? { rows: mappedStudents, totalCount: 2 } : mappedStudents,
      ),
      getStudentSeatAllocationsBySchedule: jest.fn(async () => []),
      findStudentsByBatchAndTerm: jest.fn(async () => []),
      findAdditionalStudentsBySessionAndTerm: jest.fn(async () => []),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRepository.js",
      () => mockExamScheduleRepo,
    );
    await jest.unstable_mockModule(
      "../modules/student/services/studentCountServices.js",
      () => ({
        getStudentCountMapByGroups: jest.fn(async () => new Map()),
        countStudentsForTermCohort: jest.fn(async () => 0),
        findStudentsForExamGroup: jest.fn(async () => []),
        countStudentsForExamGroup: jest.fn(async () => 0),
      }),
    );

    const examScheduleServices = await import(
      "../modules/examination/services/examScheduleServices.js"
    );

    const list = await examScheduleServices.getExamSchedules({ examinationSessionId: 50 });
    expect(list[0].studentCount).toBe(2);
    // Unmapped elective in mapped session should show 0 instead of cohort count
    expect(list[1].studentCount).toBe(0);

    const resolved = await examScheduleServices.resolveScheduleStudentsList({
      examScheduleId: 501,
      examinationSessionId: 50,
      batchId: 11,
      term: 1,
    });
    expect(resolved.map((s) => s.studentId)).toEqual([101, 999]);
    expect(mockExamScheduleRepo.findStudentsByBatchAndTerm).not.toHaveBeenCalled();

    const paged = await examScheduleServices.getExamScheduleStudents({ examScheduleId: 501 });
    expect(paged.totalCount).toBe(2);
    expect(paged.result.map((s) => s.studentId)).toEqual([101, 999]);
  });

  test("studentHallTicketServices preview filters strictly to active mapped schedules (including cross-batch backlog)", async () => {
    jest.resetModules();

    const backlogSchedule = {
      examScheduleId: 777,
      subjectId: 90,
      batchId: 9,
      term: 1,
      examDate: "2026-12-10",
      examTime: "09:00:00",
      duration: "60",
      type: "Theory",
      batch: { batchId: 9, batch: 2024 },
      examinationSessionSlot: null,
      subjectSchedule: {
        subjectId: 90,
        subjectName: "Backlog Subject",
        subjectCode: "BL101",
        subjectType: "Core",
        subjectCategory: "Theory",
      },
    };

    const mockHtRepo = {
      findExaminationSessionDetailForHallTicket: jest.fn(async () => ({
        examinationSessionId: 50,
        sessionName: "Dec 2026",
        assessmentType: { examName: "End Sem", examCategory: "THEORY" },
        institute: { instituteId: 1, instituteName: "Inst" },
        university: { universityId: 1, universityName: "Univ" },
      })),
      getStudentsByExaminationSessionId: jest.fn(async () => [
        {
          student: {
            studentId: 999,
            sessionId: 2,
            examinationSessionStudents: [
              { examinationSessionId: 50, status: "APPROVED", isAddedAdditionally: true },
            ],
          },
          classSectionTerm: { classSectionTermId: 15, term: 3 },
          mapperSessionId: 2,
        },
      ]),
      getHallTicketBySessionAndStudent: jest.fn(async () => null),
      getStudentDetailForHallTicketPreview: jest.fn(async () => ({
        studentId: 999,
        firstName: "Backlog",
        lastName: "Student",
        scholarNumber: "BL999",
        rollNumber: "24CS999",
        courseId: 1,
        sessionId: 2,
        batchId: 11,
        studyBatchId: 11,
        studentClassSectionTerm: { classSectionTermId: 15, term: 3 },
        course: { courseId: 1, courseName: "BTech", termType: "Sem" },
        studentSession: { sessionId: 2, sessionName: "2026-27" },
      })),
      findAcademicYearForHallTicketPreview: jest.fn(async () => ({ academicYearId: 1, yearTitle: "2026-27" })),
      getStudentMappedScheduleIds: jest.fn(async () => ({
        hasMappings: true,
        scheduleIds: [777],
      })),
      getSchedulesByIdsWithSubjects: jest.fn(async () => [backlogSchedule]),
      getSchedulesWithSubjectsForExaminationSession: jest.fn(async () => []),
      getMappedExamScheduleIds: jest.fn(async () => [777]),
      getStudentRoomSeatingDetails: jest.fn(async () => new Map()),
    };

    const { default: sequelize } = await import("../database/sequelizeConfig.js");
    const txSpy = jest
      .spyOn(sequelize, "transaction")
      .mockImplementation(async (cb) => cb({ id: "tx-ht" }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => mockHtRepo,
    );

    try {
      const htServices = await import(
        "../modules/examination/services/studentHallTicketServices.js"
      );
      const preview = await htServices.previewStudentHallTicket(50, 999);
      expect(mockHtRepo.getSchedulesByIdsWithSubjects).toHaveBeenCalledWith(
        [777],
        expect.objectContaining({ examinationSessionId: 50, requireExamDate: true }),
      );
      expect(mockHtRepo.getSchedulesWithSubjectsForExaminationSession).not.toHaveBeenCalled();
      expect(preview.subjects.map((s) => s.examScheduleId)).toEqual([777]);
      expect(preview.subjects[0].subjectName).toBe("Backlog Subject");
    } finally {
      txSpy.mockRestore();
    }
  });

  test("saveExaminationSessionSubjectMarks rejects students not mapped to the subject when session mappings exist", async () => {
    jest.resetModules();

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: { id: "tx-marks" } }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      default: {},
      examinationSessionModel: {
        findByPk: jest.fn(async () => ({ examinationSessionId: 50, assessmentTypeId: 3 })),
      },
      subjectModel: {
        findByPk: jest.fn(async () => ({ subjectId: 1004, term: 1 })),
      },
      curriculumSubjectTermMappingModel: {
        findOne: jest.fn(async () => ({ curriculumSubjectTermMappingId: 304, term: 1 })),
      },
      assessmentPlanSubjectMappingModel: {
        findOne: jest.fn(async () => ({
          assessmentPlan: {
            components: [{ assessmentPlanComponentId: 7, examSetupTypeId: 3, weightagePercentage: 100 }],
          },
        })),
      },
      assessmentPlanComponentModel: {},
      assessmentPlanModel: {},
      examSetupTypeModel: {},
    }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
      () => ({
        findMappedSubjectStudentIds: jest.fn(async () => ({
          hasSessionMappings: true,
          studentIds: [101],
        })),
      }),
    );

    const { saveExaminationSessionSubjectMarks } = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    await expect(
      saveExaminationSessionSubjectMarks({
        examinationSessionId: 50,
        subjectId: 1004,
        marks: [{ studentId: 102, obtainedMarks: 50 }],
      }),
    ).rejects.toThrow(/102.*not mapped to subject ID 1004/i);
  });

  test("examResultServices computes readiness strictly from each student's mapped subjects", async () => {
    jest.resetModules();

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      default: {},
    }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
      () => ({
        findActiveMappedExamScheduleIdsForStudents: jest.fn(async () => ({
          hasSessionMappings: true,
          scheduleIdsByStudentId: new Map([
            [101, new Set([501, 503])],
          ]),
        })),
        findSchedulesByIdsWithSubjects: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examResultRepository.js",
      () => ({
        findExaminationSession: jest.fn(async () => ({
          examinationSessionId: 50,
          sessionName: "Dec 2026",
          assessmentTypeId: 3,
          status: "Draft",
          examinationSessionTerms: [
            { examinationSessionTermId: 5, courseId: 1, sessionId: 2, batchId: 11, term: 1 },
          ],
        })),
        findSessionCourseMappingsByIds: jest.fn(async () => []),
        findCourseById: jest.fn(async () => null),
        findSessionById: jest.fn(async () => null),
        findStudents: jest.fn(async () => ({
          count: 1,
          rows: [
            {
              get: () => ({
                studentId: 101,
                studentName: "Aarav",
                scholarNumber: "S101",
                enrollNumber: "E101",
                courseId: 1,
                sessionId: 2,
                batchId: 11,
                studyBatchId: 11,
                course: { courseId: 1, courseName: "BTech" },
                studentSession: { sessionId: 2, sessionName: "2026-27" },
                studentClassSectionTerm: { term: 1, classSection: { classSectionsId: 4, batchId: 11 } },
              }),
            },
          ],
        })),
        findExamSchedulesByExaminationSessionId: jest.fn(async () => [
          { examScheduleId: 501, term: 1, subjectSchedule: { subjectId: 1001, courseId: 1 }, batch: { sessionId: 2 }, maximumMarks: 100 },
          { examScheduleId: 503, term: 1, subjectSchedule: { subjectId: 1003, courseId: 1 }, batch: { sessionId: 2 }, maximumMarks: 100 },
          // Unmapped Elective E2 in same cohort! Previously blocked readiness
          { examScheduleId: 504, term: 1, subjectSchedule: { subjectId: 1004, courseId: 1 }, batch: { sessionId: 2 }, maximumMarks: 100 },
        ]),
        findAnswerSheetsByStudentsAndExaminationSession: jest.fn(async () => [
          { studentId: 101, examScheduleId: 501, markingStatus: "submit", obtainedMarks: 80 },
          { studentId: 101, examScheduleId: 503, markingStatus: "submit", obtainedMarks: 90 },
        ]),
        findStudentResultsByExaminationSessionAndStudentIds: jest.fn(async () => []),
      }),
    );

    const examResultServices = await import(
      "../modules/examination/services/examResultServices.js"
    );

    const res = await examResultServices.listStudents({ examinationSessionId: 50 });
    expect(res.data.items).toHaveLength(1);
    expect(res.data.items[0]).toMatchObject({
      studentId: 101,
      totalExams: 2,
      submittedExams: 2,
      pendingExams: 0,
      readinessStatus: "READY",
    });
  });

  test("answerSheetQrServices.mapAnswerSheetQr rejects mapping when student is not mapped to examScheduleId", async () => {
    jest.resetModules();

    const mockTx = { id: "tx-qr" };
    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: mockTx }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      default: {},
    }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/answerSheetQrRepository.js",
      () => ({
        getScopedStudent: jest.fn(async () => ({ studentId: 101 })),
        getScopedExamSchedule: jest.fn(async () => ({
          examScheduleId: 504,
          examinationSessionId: 50,
        })),
        hasStudentHallTicketForExamSession: jest.fn(async () => true),
        mapAnswerSheetQrOnce: jest.fn(),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
      () => ({
        findActiveMappedExamScheduleIdsForStudents: jest.fn(async () => ({
          hasSessionMappings: true,
          scheduleIdsByStudentId: new Map([[101, new Set([501])]]),
        })),
      }),
    );

    const { mapAnswerSheetQr } = await import(
      "../modules/examination/services/answerSheetQrServices.js"
    );

    await expect(mapAnswerSheetQr("QR-1", 101, 504)).rejects.toThrow(
      /not mapped to this exam schedule/i,
    );
  });

  test("studentHallTicketServices exposes examinationSessionStudentId, isActive, and isAddedAdditionally and invigilator rooms use mapped counts", async () => {
    jest.resetModules();

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({
        getStudentsByExaminationSessionId: jest.fn(async () => [
          {
            student: {
              studentId: 999,
              scholarNumber: "BL999",
              rollNumber: "24CS999",
              firstName: "Backlog",
              courseId: 1,
              course: { courseName: "BTech" },
              studentSession: { sessionName: "2026-27" },
              examinationSessionStudents: [
                {
                  examinationSessionStudentId: 88,
                  examinationSessionId: 50,
                  status: "APPROVED",
                  isActive: true,
                  isAddedAdditionally: true,
                },
              ],
              hallTickets: [],
            },
            classSectionTerm: { classSectionTermId: 15, term: 1 },
            examinationSessionTerm: { examinationSessionTermId: 5, term: 1 },
            mapperSessionId: 2,
          },
        ]),
      }),
    );

    const htServices = await import(
      "../modules/examination/services/studentHallTicketServices.js"
    );
    const students = await htServices.getStudentsForExaminationSession(50);
    expect(students).toHaveLength(1);
    expect(students[0]).toMatchObject({
      studentId: 999,
      examinationSessionStudentId: 88,
      isActive: true,
      isAddedAdditionally: true,
    });

    jest.resetModules();
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      default: {},
    }));
    await jest.unstable_mockModule(
      "../modules/student/services/studentCountServices.js",
      () => ({
        getStudentCountMapByGroups: jest.fn(async () => new Map()),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examInvigilatorAssignmentRepository.js",
      () => ({
        getRoomsWithExams: jest.fn(async () => [
          {
            examScheduleRoomCapacityId: 31,
            classRoomSectionId: 20,
            capacity: 30,
            classRoom: { classRoomSectionId: 20, roomNumber: "101", capacity: 30, examCapacity: 30 },
            examSchedule: {
              examScheduleId: 501,
              examinationSessionId: 50,
              examDate: "2026-12-10",
              examinationSessionSlotId: 3,
              term: 1,
              examinationSessionSlot: { examinationSessionSlotId: 3, slotNumber: 1, startTime: "09:00:00", endTime: "12:00:00" },
              subjectSchedule: { subjectId: 1001, subjectName: "Math", subjectCode: "M1", courseId: 1 },
            },
          },
        ]),
        getAssignmentsForRooms: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
      () => ({
        getMappedSessionIds: jest.fn(async () => new Set([50])),
        countActiveMappedStudentsByExamScheduleIds: jest.fn(async () => new Map([[501, 17]])),
      }),
    );

    const invigServices = await import(
      "../modules/examination/services/examInvigilatorAssignmentServices.js"
    );
    const rooms = await invigServices.getListOfRoomsRoomWise({}, { page: 1, limit: 10 });
    expect(rooms.rooms[0].studentCount).toBe(17);
    expect(rooms.rooms[0].exams[0].studentCount).toBe(17);
  });
});
