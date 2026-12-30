import { jest } from "@jest/globals";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261229220000-add-apsm-and-scheduled-status-to-exam-schedule.cjs");

describe("exam_schedule pre-population, assessmentPlanSubjectMappingId & scheduled_status", () => {
  test("migration up() & down() add/remove columns, short FK/indexes <= 64 chars, and backfill rows", async () => {
    const addedColumns = [];
    const changedColumns = [];
    const addedIndexes = [];
    const addedConstraints = [];
    const rawSqlCalls = [];

    const mockQueryInterface = {
      sequelize: {
        query: jest.fn(async (sql) => {
          rawSqlCalls.push(sql);
          return [[]];
        }),
      },
      describeTable: jest.fn(async () => ({
        exam_schedule_id: { type: "INT" },
        curriculum_subject_term_mapping_id: { type: "INT" },
        type: { type: "VARCHAR(255)", allowNull: false },
        published: { type: "TINYINT(1)" },
      })),
      addColumn: jest.fn(async (_table, col, def) => {
        addedColumns.push({ col, def });
      }),
      changeColumn: jest.fn(async (_table, col, def) => {
        changedColumns.push({ col, def });
      }),
      showIndex: jest.fn(async () => []),
      addIndex: jest.fn(async (_table, fields, opts) => {
        addedIndexes.push({ fields, name: opts.name });
      }),
      addConstraint: jest.fn(async (_table, opts) => {
        addedConstraints.push(opts);
      }),
    };

    const mockSequelize = {
      INTEGER: "INTEGER",
      STRING: "STRING",
      ENUM: (...vals) => `ENUM(${vals.join(",")})`,
    };

    await migration.up(mockQueryInterface, mockSequelize);

    expect(addedColumns.map((c) => c.col)).toEqual([
      "assessment_plan_subject_mapping_id",
      "scheduled_status",
    ]);
    expect(changedColumns[0]).toEqual({
      col: "type",
      def: { type: "STRING", allowNull: true, defaultValue: "Theory" },
    });
    expect(addedConstraints).toHaveLength(1);
    expect(addedConstraints[0].name).toBe("fk_exam_schedule_apsm_id");
    expect(addedConstraints[0].name.length).toBeLessThanOrEqual(64);
    expect(addedIndexes.map((i) => i.name)).toEqual([
      "idx_exam_schedule_apsm_id",
      "idx_exam_schedule_session_status",
    ]);
    for (const idx of addedIndexes) {
      expect(idx.name.length).toBeLessThanOrEqual(64);
    }
    expect(
      rawSqlCalls.some((s) => s.includes("SET scheduled_status = 'scheduled'")),
    ).toBe(true);
    expect(
      rawSqlCalls.some((s) =>
        s.includes("SET es.assessment_plan_subject_mapping_id = matched.resolved_apsm_id"),
      ),
    ).toBe(true);

    const removedColumns = [];
    const removedIndexes = [];
    const removedConstraints = [];
    const downQueryInterface = {
      sequelize: {
        query: jest.fn(async (sql) => {
          if (sql.includes("KEY_COLUMN_USAGE")) {
            return [[{ constraintName: "fk_exam_schedule_apsm_id" }]];
          }
          return [[]];
        }),
      },
      showIndex: jest.fn(async () => [
        { name: "idx_exam_schedule_apsm_id" },
        { name: "idx_exam_schedule_session_status" },
      ]),
      removeConstraint: jest.fn(async (_t, name) => removedConstraints.push(name)),
      removeIndex: jest.fn(async (_t, name) => removedIndexes.push(name)),
      describeTable: jest.fn(async () => ({
        assessment_plan_subject_mapping_id: { type: "INT" },
        scheduled_status: { type: "ENUM" },
        type: { type: "VARCHAR(255)", allowNull: true },
      })),
      removeColumn: jest.fn(async (_t, col) => removedColumns.push(col)),
      changeColumn: jest.fn(async () => {}),
    };

    await migration.down(downQueryInterface, mockSequelize);
    expect(removedConstraints).toEqual(["fk_exam_schedule_apsm_id"]);
    expect(removedIndexes).toEqual([
      "idx_exam_schedule_apsm_id",
      "idx_exam_schedule_session_status",
    ]);
    expect(removedColumns).toEqual([
      "scheduled_status",
      "assessment_plan_subject_mapping_id",
    ]);
  });

  test("models/index.js exposes assessmentPlanSubjectMappingId, scheduledStatus & association", async () => {
    jest.resetModules();
    const models = await import("../models/index.js");
    const es = models.examScheduleModel;

    expect(es.rawAttributes.assessmentPlanSubjectMappingId).toBeDefined();
    expect(es.rawAttributes.assessmentPlanSubjectMappingId.field).toBe(
      "assessment_plan_subject_mapping_id",
    );
    expect(es.rawAttributes.scheduledStatus).toBeDefined();
    expect(es.rawAttributes.scheduledStatus.defaultValue).toBe("unscheduled");
    expect(es.rawAttributes.scheduledStatus.values).toEqual([
      "unscheduled",
      "scheduled",
      "start",
      "end",
      "cancel",
    ]);
    expect(es.rawAttributes.type.allowNull).toBe(true);
    expect(es.associations.assessmentPlanSubjectMapping).toBeDefined();
    expect(
      models.assessmentPlanSubjectMappingModel.associations.examSchedules,
    ).toBeDefined();
  });

  test("createExaminationSession pre-populates unscheduled exam_schedule rows, keeps needsScheduling working, and allows unmapping unscheduled terms", async () => {
    jest.resetModules();

    const state = {
      nextSessionId: 50,
      nextEstId: 500,
      nextScheduleId: 900,
      sessions: new Map(),
      terms: [],
      schedules: [],
      deletedUnscheduledForTermCalls: [],
    };

    const mockTx = { id: "tx-prepop" };

    await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
      default: { transaction: async (cb) => cb(mockTx) },
    }));
    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: mockTx }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule(
      "../modules/academics/services/curriculumBatchTermServices.js",
      () => ({
        applyCurriculumBatchTermToExamDetail: jest.fn(async () => ({})),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/student/services/studentCountServices.js",
      () => ({
        getStudentCountMapByGroups: jest.fn(async () => new Map()),
        countStudentsForExamGroup: jest.fn(async () => 0),
        countStudentsForTermCohort: jest.fn(async () => 0),
        findStudentsForExamGroup: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule("../utility/studentCount.js", () => ({
      buildStudentGroupFromSchedule: () => ({}),
      lookupStudentCount: () => 0,
    }));
    await jest.unstable_mockModule("../utility/studentCount.js", () => ({
      lookupStudentCount: () => 25,
      buildStudentGroupFromSchedule: (s, sub) => ({
        batchId: s?.batchId ?? sub?.batchId ?? 11,
        term: s?.term ?? sub?.term ?? 1,
      }),
    }));
    await jest.unstable_mockModule("../modules/student/services/studentCountServices.js", () => ({
      getStudentCountMapByGroups: jest.fn(async () => new Map()),
      countStudentsForExamGroup: jest.fn(async () => 25),
    }));
    await jest.unstable_mockModule("../utility/roomCapacity.js", () => ({
      capacityMapFromRows: () => new Map(),
      deriveScheduleRoomFlags: ({ roomCapacity, studentCount, published, hasSchedule }) => ({
        roomCapacity,
        roomPending: hasSchedule && roomCapacity < studentCount,
        ready: hasSchedule && !published && roomCapacity >= studentCount,
        confirmed: false,
      }),
    }));
    await jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
      findCurriculumSubjectsForActiveYear: jest.fn(async () => ({ rows: [] })),
      findActiveYearBatchTermsByCourseIds: jest.fn(async () => []),
      resolveActiveAcademicYearContext: jest.fn(async () => ({ academicYearId: 5 })),
    }));
    await jest.unstable_mockModule("../modules/academics/services/curriculumBatchTermServices.js", () => ({
      resolveClassSectionTermIdsFromBatchTerm: jest.fn(async () => []),
      resolveClassSectionsFromBatchTerm: jest.fn(async () => []),
    }));
    await jest.unstable_mockModule("../modules/academics/repository/curriculumBatchTermRepository.js", () => ({}));
    await jest.unstable_mockModule("../modules/academics/repository/acedmicYearRepository.js", () => ({}));
    await jest.unstable_mockModule("../utility/examScheduleSelection.js", () => ({
      resolveSelectionCombinations: () => [],
    }));
    await jest.unstable_mockModule("../utility/s3Helper.js", () => ({}));
    await jest.unstable_mockModule("../modules/examination/repository/examSessionAnswerSheetRepository.js", () => ({
      countBySession: jest.fn(async () => 0),
    }));
    await jest.unstable_mockModule("../modules/examination/services/examinationSessionEligibilityServices.js", () => ({
      calculateStudentEligibility: jest.fn(() => ({
        eligibilityStatus: "Ready",
        reasonText: null,
        reviewReasons: [],
      })),
    }));
    await jest.unstable_mockModule("../modules/examination/repository/studentHallTicketRepository.js", () => ({
      getStudentsByExaminationSessionId: jest.fn(async () => []),
    }));
    await jest.unstable_mockModule("../modules/examination/repository/examinationSessionEligibilityRepository.js", () => ({
      getExistingEligibilityMapForSync: jest.fn(async () => new Map()),
      getEligibilityInstancesBySessionAndStudents: jest.fn(async () => []),
      updateEligibilityFieldsById: jest.fn(async () => [1]),
      findStudentsWithHallTicketOrSeatInSession: jest.fn(async () => []),
      deleteEligibilityRecordsBySessionAndStudents: jest.fn(async () => 0),
      deleteEligibilityRecordsBySessionAndTerm: jest.fn(async () => 0),
      getEligibilityIdsBySessionAndTerm: jest.fn(async () => []),
      bulkCreateRecords: jest.fn(async () => []),
    }));

    const mockedModels = {
      acedmicYearModel: { findOne: jest.fn(async () => ({ academicYearId: 5 })) },
      batchModel: {
        findAll: jest.fn(async () => [
          { batchId: 11, sessionId: 2, batch: 2025, session: { sessionId: 2, courseId: 1 } },
        ]),
      },
      curriculumBatchMappingModel: {
        findAll: jest.fn(async () => [
          {
            curriculumId: 1,
            batchId: 11,
            curriculum: {
              curriculumId: 1,
              courseId: 1,
              subjectTermMappings: [
                {
                  curriculumSubjectTermMappingId: 301,
                  subjectId: 101,
                  term: 1,
                  subject: { subjectId: 101, subjectName: "Algorithms", subjectCode: "CS101" },
                },
                {
                  curriculumSubjectTermMappingId: 302,
                  subjectId: 102,
                  term: 1,
                  subject: { subjectId: 102, subjectName: "DBMS", subjectCode: "CS102" },
                },
              ],
            },
          },
        ]),
      },
      studentResultModel: { count: jest.fn(async () => 0) },
      examScheduleModel: { findAll: jest.fn(async () => []) },
      answerSheetQrModel: { count: jest.fn(async () => 0) },
      studentHallTicketModel: { count: jest.fn(async () => 0) },
    };

    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));

    const mockRepo = {
      findOverlapTermForAssessmentType: jest.fn(async () => null),
      findMappedSubjectIdsForCourseSessionTerm: jest.fn(async () => [101, 102]),
      createExaminationSession: jest.fn(async (data) => {
        const row = {
          examinationSessionId: state.nextSessionId++,
          universityId: 1,
          instituteId: 1,
          status: "Draft",
          ...data,
        };
        state.sessions.set(row.examinationSessionId, row);
        return row;
      }),
      createExaminationSessionTerms: jest.fn(async (rows) => {
        for (const r of rows) {
          state.terms.push({
            examinationSessionTermId: state.nextEstId++,
            ...r,
          });
        }
        return state.terms;
      }),
      getExaminationSessionById: jest.fn(async (id) => {
        const sess = state.sessions.get(Number(id));
        if (!sess) return null;
        return {
          ...sess,
          examinationSessionTerms: state.terms.filter(
            (t) => Number(t.examinationSessionId) === Number(id),
          ),
        };
      }),
      findExaminationSessionAssessmentTypeById: jest.fn(
        async (id) => state.sessions.get(Number(id)) || null,
      ),
      findExaminationSessionTerms: jest.fn(async (id) =>
        state.terms.filter((t) => Number(t.examinationSessionId) === Number(id)),
      ),
      findExaminationSessionTermById: jest.fn(
        async (estId) =>
          state.terms.find((t) => Number(t.examinationSessionTermId) === Number(estId)) ||
          null,
      ),
      findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => [
        { assessmentPlanId: 77 },
      ]),
      findAssessmentPlanComponentsByPlanIdsAndSetupType: jest.fn(async () => [
        {
          assessmentPlanComponentId: 88,
          assessmentPlanId: 77,
          duration: 180,
          weightagePercentage: 100,
        },
      ]),
      findAssessmentPlanSubjectMappings: jest.fn(async () => [
        {
          assessmentPlanSubjectMappingId: 401,
          assessmentPlanId: 77,
          batchId: 11,
          curriculumSubjectTermMappingId: 301,
          subjectId: 101,
          subjectComponentMappingId: null,
          batch: { batchId: 11, batch: 2025, sessionId: 2, session: { sessionId: 2, courseId: 1 } },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 301,
            subjectId: 101,
            term: 1,
            curriculum: { curriculumId: 1, courseId: 1 },
            subject: {
              subjectId: 101,
              subjectName: "Algorithms",
              subjectCode: "CS101",
              subjectType: "Core",
              subjectCategory: "Theory",
            },
          },
          assessmentPlan: { assessmentPlanId: 77, courseId: 1 },
        },
        {
          assessmentPlanSubjectMappingId: 402,
          assessmentPlanId: 77,
          batchId: 11,
          curriculumSubjectTermMappingId: 302,
          subjectId: 102,
          subjectComponentMappingId: null,
          batch: { batchId: 11, batch: 2025, sessionId: 2, session: { sessionId: 2, courseId: 1 } },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 302,
            subjectId: 102,
            term: 1,
            curriculum: { curriculumId: 1, courseId: 1 },
            subject: {
              subjectId: 102,
              subjectName: "DBMS",
              subjectCode: "CS102",
              subjectType: "Core",
              subjectCategory: "Practical",
            },
          },
          assessmentPlan: { assessmentPlanId: 77, courseId: 1 },
        },
      ]),
      findExamSchedulesForSessionSync: jest.fn(async (sessionId) =>
        state.schedules.filter((s) => Number(s.examinationSessionId) === Number(sessionId)),
      ),
      bulkCreateExamSchedules: jest.fn(async (rows) => {
        const created = rows.map((r) => ({
          examScheduleId: state.nextScheduleId++,
          ...r,
        }));
        state.schedules.push(...created);
        return created;
      }),
      updateExamScheduleFieldsById: jest.fn(async () => [1]),
      findCoursesByIds: jest.fn(async () => [{ courseId: 1, courseName: "B.Tech", termType: "semester" }]),
      findSessionsByIds: jest.fn(async () => [{ sessionId: 2, sessionName: "2025-26" }]),
      findSessionCourseMappingsByCoursesAndSessions: jest.fn(async () => []),
      findExamSchedulesBySubjects: jest.fn(async (sessionId, subjectIds) =>
        state.schedules.filter(
          (s) =>
            Number(s.examinationSessionId) === Number(sessionId) &&
            subjectIds.includes(Number(s.subjectId)),
        ),
      ),
      findRoomCapacitiesByExamSchedules: jest.fn(async () => []),
      findTeacherAssignmentsByExamSchedules: jest.fn(async () => []),
      findQuestionPapersByExamSchedules: jest.fn(async () => []),
      hasExamSchedulesForTerm: jest.fn(async (sessionId, term, opts = {}) =>
        state.schedules.some(
          (s) =>
            Number(s.examinationSessionId) === Number(sessionId) &&
            Number(s.term) === Number(term) &&
            (opts.batchId == null || Number(s.batchId) === Number(opts.batchId)) &&
            (s.scheduledStatus !== "unscheduled" || s.examDate != null),
        ),
      ),
      deleteUnscheduledExamSchedulesForTerm: jest.fn(async (sessionId, term, opts = {}) => {
        state.deletedUnscheduledForTermCalls.push({ sessionId, term, batchId: opts.batchId });
        const before = state.schedules.length;
        state.schedules = state.schedules.filter(
          (s) =>
            !(
              Number(s.examinationSessionId) === Number(sessionId) &&
              Number(s.term) === Number(term) &&
              (opts.batchId == null || Number(s.batchId) === Number(opts.batchId)) &&
              s.scheduledStatus === "unscheduled" &&
              s.examDate == null
            ),
        );
        return before - state.schedules.length;
      }),
      deleteExaminationSessionTerm: jest.fn(async (estId) => {
        state.terms = state.terms.filter(
          (t) => Number(t.examinationSessionTermId) !== Number(estId),
        );
        return 1;
      }),
      findSessionDeletionBlocker: jest.fn(async () => null),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionRepository.js",
      () => mockRepo,
    );

    const services = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    const created = await services.createExaminationSession({
      sessionName: "Mid Sem 2026",
      assessmentTypeId: 10,
      universityId: 1,
      instituteId: 1,
      createdBy: 7,
      updatedBy: 7,
      terms: [{ term: 1, batchId: 11 }],
    });

    expect(created.examinationSessionId).toBe(50);
    expect(state.schedules).toHaveLength(2);
    expect(state.schedules[0]).toMatchObject({
      examinationSessionId: 50,
      subjectId: 101,
      batchId: 11,
      curriculumSubjectTermMappingId: 301,
      assessmentPlanSubjectMappingId: 401,
      examDate: null,
      examTime: null,
      examinationSessionSlotId: null,
      scheduledStatus: "unscheduled",
      duration: "180",
      maximumMarks: 100,
    });

    // needsScheduling must still return pre-populated unscheduled rows
    const needs = await services.getMappedSubjectsBySessionAndTerm({
      examinationSessionId: 50,
      filterStatus: "needsScheduling",
    });
    expect(needs).toHaveLength(2);
    expect(needs[0].examScheduleId).toBe(900);
    expect(needs[0].scheduledStatus).toBe("unscheduled");
    expect(needs[0].assessmentPlanSubjectMappingId).toBe(401);
    expect(needs[0].needsScheduling).toBe(true);

    // Mark one scheduled and one cancelled -> neither should remain in needsScheduling
    state.schedules[0].scheduledStatus = "scheduled";
    state.schedules[0].examDate = "2026-12-30";
    state.schedules[0].examTime = "10:00:00";
    state.schedules[1].scheduledStatus = "cancel";

    const needsAfter = await services.getMappedSubjectsBySessionAndTerm({
      examinationSessionId: 50,
      filterStatus: "needsScheduling",
    });
    expect(needsAfter).toHaveLength(0);

    // Term unmap should fail when scheduled row exists
    await expect(
      services.deleteExaminationSessionTerm(500),
    ).rejects.toThrow("Cannot unmap term 1");

    // Reset back to unscheduled -> term unmap should clean up unscheduled rows and succeed
    state.schedules[0].scheduledStatus = "unscheduled";
    state.schedules[0].examDate = null;
    state.schedules[0].examTime = null;
    state.schedules[1].scheduledStatus = "unscheduled";

    const delRes = await services.deleteExaminationSessionTerm(500);
    expect(delRes.message).toMatch(/deleted successfully/i);
    expect(state.deletedUnscheduledForTermCalls).toEqual([
      { sessionId: 50, term: 1, batchId: 11 },
    ]);
    expect(state.schedules).toHaveLength(0);
  });

  test("addExamSchedule reuses pre-populated unscheduled row, updateExamScheduleStatus enforces transitions & cancel cleanup, and deleteExamSchedule unschedules", async () => {
    jest.resetModules();

    const state = {
      schedule: {
        examScheduleId: 900,
        subjectId: 101,
        batchId: 11,
        curriculumSubjectTermMappingId: 301,
        assessmentPlanSubjectMappingId: 401,
        term: 1,
        examinationSessionId: 50,
        examinationSessionSlotId: null,
        examDate: null,
        examTime: null,
        duration: "180",
        maximumMarks: 100,
        type: "Theory",
        published: false,
        scheduledStatus: "unscheduled",
      },
      clearedRooms: false,
      hasOps: false,
      hasLinks: false,
      deletedCount: 0,
    };

    const mockTx = { id: "tx-sched" };

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: mockTx }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule(
      "../modules/academics/services/curriculumBatchTermServices.js",
      () => ({
        applyCurriculumBatchTermToExamDetail: jest.fn(async () => ({})),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/student/services/studentCountServices.js",
      () => ({
        getStudentCountMapByGroups: jest.fn(async () => new Map()),
        countStudentsForExamGroup: jest.fn(async () => 0),
        countStudentsForTermCohort: jest.fn(async () => 0),
        findStudentsForExamGroup: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule("../utility/studentCount.js", () => ({
      buildStudentGroupFromSchedule: () => ({}),
      lookupStudentCount: () => 0,
    }));

    const mockedModels = {
      curriculumSubjectTermMappingModel: {
        findOne: jest.fn(async () => ({
          curriculumSubjectTermMappingId: 301,
          subjectId: 101,
          term: 1,
          curriculum: { curriculumId: 1, courseId: 1 },
        })),
      },
      batchModel: {
        findOne: jest.fn(async () => ({
          batchId: 11,
          sessionId: 2,
          session: { sessionId: 2, courseId: 1 },
        })),
      },
      examinationSessionSlotModel: {
        findOne: jest.fn(async () => ({
          examinationSessionSlotId: 7,
          startTime: "10:00:00",
          durationMinutes: 180,
          examinationSessionId: 50,
        })),
        findAll: jest.fn(async () => [
          {
            examinationSessionSlotId: 7,
            slotNumber: 1,
            startTime: "10:00:00",
            durationMinutes: 180,
          },
        ]),
      },
      assessmentPlanSubjectMappingModel: {
        findOne: jest.fn(async () => ({
          assessmentPlanSubjectMappingId: 401,
          assessmentPlanId: 77,
        })),
      },
      assessmentPlanComponentModel: {
        findOne: jest.fn(async () => ({
          assessmentPlanComponentId: 88,
          duration: 180,
          weightagePercentage: 100,
        })),
      },
      examScheduleModel: {
        findAll: jest.fn(async () => []),
        findOne: jest.fn(async () => null),
      },
    };
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionRepository.js",
      () => ({
        findExaminationSessionAssessmentTypeById: jest.fn(async () => ({
          examinationSessionId: 50,
          assessmentTypeId: 10,
        })),
      }),
    );

    const mockMappingRepo = {
      findScopedExamScheduleById: jest.fn(async () => ({ ...state.schedule })),
      findConflictingExamForStudentCohort: jest.fn(async () => null),
      addExamSchedule: jest.fn(async (payload) => {
        Object.assign(state.schedule, payload);
        return { ...state.schedule };
      }),
      updateExamSchedule: jest.fn(async (_id, patch) => {
        Object.assign(state.schedule, patch);
        return [1];
      }),
      hasOperationalActivityForSchedule: jest.fn(async () => state.hasOps),
      hasTeacherOrQuestionPaperForSchedule: jest.fn(async () => state.hasLinks),
      clearRoomsAndSeatsForSchedule: jest.fn(async () => {
        state.clearedRooms = true;
      }),
      countRoomAssignmentsByExamScheduleId: jest.fn(async () => 0),
      countAllocatedSeatsByExamScheduleId: jest.fn(async () => 0),
      deleteExamSchedule: jest.fn(async () => {
        state.deletedCount++;
        return true;
      }),
    };
    await jest.unstable_mockModule(
      "../modules/examination/repository/examStructureScheduleMappingRepository.js",
      () => mockMappingRepo,
    );

    const mappingServices = await import(
      "../modules/examination/services/examStructureScheduleMappingServices.js"
    );

    // Invalid transition: unscheduled -> start directly
    await expect(
      mappingServices.updateExamScheduleStatus({
        examScheduleId: 900,
        scheduledStatus: "start",
        updatedBy: 7,
      }),
    ).rejects.toThrow("Invalid scheduled_status transition");

    // Schedule pre-populated unscheduled row via addExamSchedule (updates, does not fail uniqueness)
    const scheduled = await mappingServices.addExamSchedule(
      {
        examScheduleId: 900,
        examinationSessionSlotId: 7,
        examDate: "2026-12-30",
      },
      7,
      7,
    );
    expect(scheduled.scheduledStatus).toBe("scheduled");
    expect(scheduled.examDate).toBe("2026-12-30");
    expect(scheduled.assessmentPlanSubjectMappingId).toBe(401);

    // Mark published, then cancel -> clears rooms/seats & unpublishes
    state.schedule.published = true;
    const cancelled = await mappingServices.updateExamScheduleStatus({
      examScheduleId: 900,
      scheduledStatus: "cancel",
      updatedBy: 7,
    });
    expect(cancelled.scheduledStatus).toBe("cancel");
    expect(cancelled.published).toBe(false);
    expect(state.clearedRooms).toBe(true);

    // Reschedule cancel -> scheduled
    await mappingServices.updateExamScheduleStatus({
      examScheduleId: 900,
      scheduledStatus: "scheduled",
      updatedBy: 7,
    });
    expect(state.schedule.scheduledStatus).toBe("scheduled");

    // scheduled -> start -> end, and end is terminal
    await mappingServices.updateExamScheduleStatus({
      examScheduleId: 900,
      scheduledStatus: "start",
      updatedBy: 7,
    });
    await mappingServices.updateExamScheduleStatus({
      examScheduleId: 900,
      scheduledStatus: "end",
      updatedBy: 7,
    });
    expect(state.schedule.scheduledStatus).toBe("end");
    await expect(
      mappingServices.updateExamScheduleStatus({
        examScheduleId: 900,
        scheduledStatus: "cancel",
        updatedBy: 7,
      }),
    ).rejects.toThrow("Invalid scheduled_status transition");

    // Delete resets scheduled row back to unscheduled when assessmentPlanSubjectMappingId exists
    state.schedule.scheduledStatus = "scheduled";
    await mappingServices.deleteExamSchedule(900, 7);
    expect(state.schedule.scheduledStatus).toBe("unscheduled");
    expect(state.schedule.examDate).toBeNull();
    expect(state.schedule.examinationSessionSlotId).toBeNull();
    expect(state.deletedCount).toBe(0);

    // Block cancel when attendance or answer sheet evaluation already recorded
    state.schedule.scheduledStatus = "scheduled";
    state.schedule.examDate = "2026-12-30";
    state.schedule.examTime = "10:00:00";
    state.schedule.examinationSessionSlotId = 7;
    state.hasOps = true;
    await expect(
      mappingServices.updateExamScheduleStatus({
        examScheduleId: 900,
        scheduledStatus: "cancel",
        updatedBy: 7,
      }),
    ).rejects.toThrow("attendance or answer sheet evaluation");
  });

  test("teacherExamAssignmentServices.assignExam reuses pre-populated unscheduled row and rejects cancel/end", async () => {
    jest.resetModules();

    const mockTx = { id: "tx-ta" };
    const preSchedule = {
      examScheduleId: 901,
      examinationSessionId: 50,
      subjectId: 101,
      scheduledStatus: "unscheduled",
    };

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: mockTx }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));

    const mockedModels = {
      employeeModel: { findOne: jest.fn(async () => ({ employeeId: 22, userId: 7 })) },
      examinationSessionModel: { findByPk: jest.fn(async () => ({ examinationSessionId: 50 })) },
      examScheduleModel: {
        findByPk: jest.fn(async () => preSchedule),
        findOne: jest.fn(async () => preSchedule),
        create: jest.fn(),
      },
    };
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));

    const assignExamSpy = jest.fn(async (p) => ({ teacherExamAssignmentId: 1, ...p }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/teacherExamAssignmentRepository.js",
      () => ({
        findAssignment: jest.fn(async () => null),
        assignExam: assignExamSpy,
      }),
    );

    const taServices = await import(
      "../modules/examination/services/teacherExamAssignmentServices.js"
    );

    const res = await taServices.assignExam({
      userId: 7,
      examinationSessionId: 50,
      subjectId: 101,
      curriculumSubjectTermMappingId: 301,
      batchId: 11,
      createdBy: 7,
      updatedBy: 7,
    });

    expect(mockedModels.examScheduleModel.create).not.toHaveBeenCalled();
    expect(assignExamSpy).toHaveBeenCalledWith(
      expect.objectContaining({ examScheduleId: 901, employeeId: 22 }),
      expect.any(Object),
    );
    expect(res.examScheduleId).toBe(901);

    preSchedule.scheduledStatus = "cancel";
    await expect(
      taServices.assignExam({
        userId: 7,
        examScheduleId: 901,
        createdBy: 7,
        updatedBy: 7,
      }),
    ).rejects.toThrow("cancel");
  });

  test("assessmentPlanRepository blocking helpers exclude unscheduled rows without examDate", async () => {
    jest.resetModules();

    const examFindOne = jest.fn(async () => null);
    const mockedModels = {
      assessmentPlanComponentModel: {
        findAll: jest.fn(async () => [{ examSetupTypeId: 10 }]),
      },
      assessmentPlanSubjectMappingModel: {
        findAll: jest.fn(async () => [{ subjectId: 101 }]),
      },
      examScheduleModel: {
        findOne: examFindOne,
      },
    };
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));

    const apRepo = await import(
      "../modules/examination/repository/assessmentPlanRepository.js"
    );

    await apRepo.findBlockingExamScheduleForAssessmentPlan(77);
    await apRepo.findBlockingExamScheduleForSubjectMapping({
      assessmentPlanId: 77,
      subjectId: 101,
      batchId: 11,
      curriculumSubjectTermMappingId: 301,
    });
    await apRepo.findBlockingExamScheduleForBatch(11);

    expect(examFindOne).toHaveBeenCalledTimes(3);
    for (const [opts] of examFindOne.mock.calls) {
      const syms = Object.getOwnPropertySymbols(opts.where);
      expect(syms.length).toBeGreaterThan(0);
    }
  });

  test("room assignment & seat allocation reject unscheduled, cancel, and end schedules", async () => {
    jest.resetModules();

    let currentSchedule = {
      examScheduleId: 50,
      universityId: 1,
      instituteId: 1,
      examDate: null,
      examinationSessionSlotId: null,
      scheduledStatus: "unscheduled",
    };

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: { id: "tx-rm" } }),
    }));
    await jest.unstable_mockModule(
      "../modules/student/services/studentCountServices.js",
      () => ({
        getStudentCountMapByGroups: jest.fn(async () => new Map()),
        countStudentsForExamGroup: jest.fn(async () => 0),
        countStudentsForTermCohort: jest.fn(async () => 0),
        findStudentsForExamGroup: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule("../utility/studentCount.js", () => ({
      buildStudentGroupFromSchedule: () => ({}),
      lookupStudentCount: () => 0,
    }));
    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRoomCapacityRepository.js",
      () => ({}),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({}),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examScheduleRepository.js",
      () => ({
        getRoomsByExamScheduleId: jest.fn(async () => []),
        getRoomsForAssignmentLookup: jest.fn(
          async () => new Map([[11, { classRoomSectionId: 11, roomNumber: "R1", capacity: 30 }]]),
        ),
        getExamScheduleForRoomAssignment: jest.fn(async () => currentSchedule),
        getExamScheduleById: jest.fn(async () => currentSchedule),
      }),
    );

    const examScheduleServices = await import(
      "../modules/examination/services/examScheduleServices.js"
    );

    await expect(
      examScheduleServices.addExamRoomCapacity(
        { examScheduleId: 50, classRoomSectionIds: [11] },
        7,
      ),
    ).rejects.toThrow("unscheduled");

    currentSchedule = {
      ...currentSchedule,
      examDate: "2026-12-30",
      examinationSessionSlotId: 7,
      scheduledStatus: "cancel",
    };
    await expect(
      examScheduleServices.allocateSeatsByStrategy(50, 7, "ascending"),
    ).rejects.toThrow("cancel");

    currentSchedule = {
      ...currentSchedule,
      scheduledStatus: "end",
    };
    await expect(
      examScheduleServices.allocateSeatsByStrategy(50, 7, "ascending"),
    ).rejects.toThrow("end");
  });
});
