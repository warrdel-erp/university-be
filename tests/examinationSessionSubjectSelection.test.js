import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

function createDefaultModels(overrides = {}) {
  const defaultModel = () => ({
    findAll: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    findByPk: jest.fn(async () => null),
    count: jest.fn(async () => 0),
    create: jest.fn(async (data) => data),
    bulkCreate: jest.fn(async (rows) => rows),
    update: jest.fn(async () => [1]),
    destroy: jest.fn(async () => 0),
  });

  const modelNames = [
    "academicRegulationAssesmentSchemeModel",
    "academicRegulationAssessmentMapperModel",
    "academicRegulationCourseMappingModel",
    "academicRegulationModel",
    "acedmicYearModel",
    "answerSheetQrModel",
    "assessmentPlanComponentModel",
    "assessmentPlanModel",
    "assessmentPlanSubjectMappingModel",
    "batchModel",
    "classSectionModel",
    "classSectionTermModel",
    "courseModel",
    "curriculumBatchMappingModel",
    "curriculumBatchTermMappingModel",
    "curriculumModel",
    "curriculumSubjectTermMappingModel",
    "examinationSessionModel",
    "examinationSessionStudentModel",
    "examinationSessionStudentSubjectModel",
    "examinationSessionTermModel",
    "examScheduleModel",
    "examScheduleRoomCapacityModel",
    "examSetupTypeAssessmentModel",
    "examSetupTypeModel",
    "questionPaperModel",
    "sessionModel",
    "studentClassSectionHistoryModel",
    "studentClassSectionsHistoryModel",
    "studentHallTicketModel",
    "studentModel",
    "studentResultItemModel",
    "studentResultModel",
    "subjectModel",
    "teacherExamAssignmentModel",
    "examAttendanceModel",
  ];

  const models = {};
  for (const name of modelNames) {
    models[name] = overrides[name]
      ? { ...defaultModel(), ...overrides[name] }
      : defaultModel();
  }
  return models;
}

function createDefaultRepo(overrides = {}) {
  const defaults = {
    findExaminationSessionByAssessmentTypeId: jest.fn(async () => null),
    findExaminationSessionByAssessmentTypeIdExcludingId: jest.fn(async () => null),
    createExaminationSession: jest.fn(async (data) => data),
    findAndCountExaminationSessions: jest.fn(async () => ({ count: 0, rows: [] })),
    getExaminationSessionById: jest.fn(async () => null),
    findExaminationSessionAssessmentTypeById: jest.fn(async () => ({
      examSetupTypeId: 3,
      examSetupTypeName: "Mid Term",
    })),
    updateExaminationSession: jest.fn(async () => [1]),
    deleteExaminationSession: jest.fn(async () => 1),
    findStudentCountsBySessionIds: jest.fn(async () => new Map()),
    findDeletionBlockersBySessionIds: jest.fn(async () => new Map()),
    findSessionDeletionBlocker: jest.fn(async () => null),
    deleteDraftSessionSetupRecords: jest.fn(async () => 0),
    findClassSectionTermsByIds: jest.fn(async () => []),
    findClassSectionTermsByIdsWithSection: jest.fn(async () => []),
    findClassSectionTerms: jest.fn(async () => []),
    createExaminationSessionTerms: jest.fn(async (rows) => rows),
    createExaminationSessionTerm: jest.fn(async (row) => row),
    deleteExaminationSessionTermsBySessionId: jest.fn(async () => 0),
    deleteExaminationSessionTermsByTerms: jest.fn(async () => 0),
    findExaminationSessionTermById: jest.fn(async () => null),
    hasExamSchedulesForTerm: jest.fn(async () => false),
    deleteUnscheduledExamSchedulesForTerm: jest.fn(async () => 0),
    findDistinctCourseIdsByTerms: jest.fn(async () => []),
    deleteExaminationSessionTerm: jest.fn(async () => 1),
    findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => []),
    findAssessmentPlanComponentsByPlanIdsAndSetupType: jest.fn(async () => []),
    findAssessmentPlanComponentDurationBySetupTypeId: jest.fn(async () => []),
    findAssessmentPlanSubjectMappings: jest.fn(async () => []),
    findAssessmentPlansByIds: jest.fn(async () => []),
    findCurriculumSubjectsByCourseAndTerm: jest.fn(async () => []),
    findMappedSubjectIdsForCourseSessionTerm: jest.fn(async () => []),
    findAssessmentPlanSubjectMappingsWithSession: jest.fn(async () => []),
    findSubjects: jest.fn(async () => []),
    findExamSchedulesForSessionSync: jest.fn(async () => []),
    bulkCreateExamSchedules: jest.fn(async (rows) => rows),
    updateExamScheduleFieldsById: jest.fn(async () => [1]),
    findActiveScheduleSubjectIdsBySessionIds: jest.fn(async () => new Map()),
    findProtectedExamScheduleIds: jest.fn(async () => new Set()),
    deleteExamSchedulesAndMappingsByIds: jest.fn(async () => 0),
    findExamSchedulesBySubjects: jest.fn(async () => []),
    findRoomCapacitiesByExamSchedules: jest.fn(async () => []),
    findTeacherAssignmentsByExamSchedules: jest.fn(async () => []),
    findQuestionPapersByExamSchedules: jest.fn(async () => []),
    findCoursesByIds: jest.fn(async () => []),
    findSessionsByIds: jest.fn(async () => []),
    findClassSections: jest.fn(async () => []),
    countStudentClassSectionHistory: jest.fn(async () => 0),
    findExaminationSessionSlots: jest.fn(async () => []),
    findExamSchedulesBySlotIds: jest.fn(async () => []),
    findOverlapTermForAssessmentType: jest.fn(async () => null),
    findOverlapTermForAssessmentTypeExcludingSession: jest.fn(async () => null),
    findExaminationSessionTerms: jest.fn(async () => []),
    findExaminationSessionTermsBySessionIds: jest.fn(async () => []),
    findSchedulesForSkuStats: jest.fn(async () => []),
    findExamSchedulesForTimeline: jest.fn(async () => []),
    publishExamSchedulesByIds: jest.fn(async () => []),
    findQuestionPapersCountForSchedules: jest.fn(async () => 0),
    countHallTicketsBySession: jest.fn(async () => 0),
    countBundlesByDatesAndSlots: jest.fn(async () => 0),
    countInvigilatorStatsForSchedules: jest.fn(async () => 0),
    countAnswerSheetScanStatsBySession: jest.fn(async () => ({})),
    countSeatsByExamScheduleIds: jest.fn(async () => 0),
    countAttendanceByExamScheduleIds: jest.fn(async () => 0),
    countAnswerSheetStatsByExamScheduleIds: jest.fn(async () => 0),
    countRoomBundleReadyByExamScheduleIds: jest.fn(async () => 0),
    countHallTicketStatsBySession: jest.fn(async () => ({})),
    countStudentsAndHallTicketsForScheduleSessionIds: jest.fn(async () => new Map()),
    countDistinctSeatedStudentsByExamScheduleIds: jest.fn(async () => 0),
    countHallTicketCoverageByExamScheduleIds: jest.fn(async () => 0),
    countStudentResultStatsBySession: jest.fn(async () => ({})),
    countBundleStatusStatsByDatesAndSlots: jest.fn(async () => 0),
    countTodayPublishedSchedules: jest.fn(async () => 0),
    countPublishedSchedulesBySession: jest.fn(async () => 0),
    findSessionCourseMappingsByCoursesAndSessions: jest.fn(async () => []),
    findSessionCourseMappingsByIds: jest.fn(async () => []),
    getDashboardOverviewStats: jest.fn(async () => ({})),
  };

  return { ...defaults, ...overrides };
}

async function mockCommonServiceDependencies({ mockTx, models, repo, curriculumSubjects }) {
  await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
    default: { transaction: async (cb) => cb(mockTx) },
  }));
  await jest.unstable_mockModule("../utility/scoped.js", () => ({
    scoped: (m) => m,
    buildScope: () => ({}),
  }));
  await jest.unstable_mockModule("../utility/s3Helper.js", () => ({}));
  await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
    withAuditEvent: async (_event, cb) => cb({ transaction: mockTx }),
  }));
  await jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
    resolveActiveAcademicYearContext: jest.fn(async () => ({
      academicYearId: 5,
      activeBatchYear: 2026,
    })),
    findCurriculumSubjectsForActiveYear: jest.fn(async () => ({
      academicYearId: 5,
      activeBatchYear: 2026,
      rows: curriculumSubjects,
    })),
    findActiveYearBatchTermsByCourseIds: jest.fn(async () => ({
      academicYearId: 5,
      activeBatchYear: 2026,
      rows: [
        {
          courseId: 1,
          sessionId: 10,
          term: 1,
          batch: 2026,
          batchId: 11,
          yearNumber: 1,
          curriculumBatchTermMappingId: 301,
        },
      ],
    })),
    findActiveCurriculumSubjectIds: jest.fn(async () =>
      curriculumSubjects.map((r) => r.subjectId),
    ),
  }));
  await jest.unstable_mockModule("../utility/studentCount.js", () => ({
    buildTermCohortGroupKey: jest.fn(() => "1_10_11_1"),
    normalizeTermCohortGroup: jest.fn((g) => g),
    buildStudentGroupFromSchedule: jest.fn(() => ({})),
    lookupStudentCount: jest.fn(() => 0),
  }));
  await jest.unstable_mockModule("../modules/student/services/studentCountServices.js", () => ({
    countStudentsForTermCohort: jest.fn(async () => 0),
    getStudentCountMapByGroups: jest.fn(async () => new Map()),
    countStudentsForExamGroup: jest.fn(async () => 0),
    findStudentsForExamGroup: jest.fn(async () => []),
  }));
  await jest.unstable_mockModule("../utility/roomCapacity.js", () => ({
    getSeatCountsByCapacityIds: jest.fn(async () => new Map()),
    getAllocatedCapacityByExamScheduleIds: jest.fn(async () => new Map()),
    deriveScheduleRoomFlags: jest.fn(() => ({})),
    seatCountMapFromRows: jest.fn(() => new Map()),
    capacityMapFromRows: jest.fn(() => new Map()),
  }));
  await jest.unstable_mockModule("../utility/examScheduleSelection.js", () => ({
    resolveSelectionCombinations: jest.fn(async () => []),
    findExamScheduleIdsBySelections: jest.fn(async () => []),
  }));
  await jest.unstable_mockModule(
    "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
    () => ({
      findSessionStudentSubjectContext: jest.fn(async () => null),
      bulkCreateSessionStudentSubjects: jest.fn(async () => []),
    }),
  );
  await jest.unstable_mockModule("../models/index.js", () => models);
  await jest.unstable_mockModule(
    "../modules/examination/repository/examinationSessionRepository.js",
    () => repo,
  );
}

describe("Examination Session Subject Selection (Route, Coverage & Schedule Sync)", () => {
  test("POST and PATCH /examinationSession validate subjectIds non-empty and disallow overlap with excludeSubjectIds", async () => {
    jest.resetModules();

    const createdPayloads = [];
    const updatedPayloads = [];

    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 7 };
        next();
      },
    }));
    await jest.unstable_mockModule(
      "../modules/examination/controllers/examinationSessionController.js",
      () => ({
        createExaminationSession: (req, res) => {
          createdPayloads.push(req.body);
          return res.status(201).json({ success: true, data: req.body });
        },
        updateExaminationSession: (req, res) => {
          updatedPayloads.push(req.body);
          return res.status(200).json({ success: true, data: req.body });
        },
        getExaminationSessions: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionById: (_req, res) => res.status(200).json({ success: true }),
        deleteExaminationSession: (_req, res) => res.status(200).json({ success: true }),
        createExaminationSessionTerm: (_req, res) => res.status(201).json({ success: true }),
        deleteExaminationSessionTerm: (_req, res) => res.status(200).json({ success: true }),
        getClassSectionTermsBySetupType: (_req, res) => res.status(200).json({ success: true }),
        getExaminationStructure: (_req, res) => res.status(200).json({ success: true }),
        getMappedSubjectsBySessionAndTerm: (_req, res) => res.status(200).json({ success: true }),
        getMappedSubjectsBySessionAndTermNeed: (_req, res) => res.status(200).json({ success: true }),
        getQuestionPaperSummary: (_req, res) => res.status(200).json({ success: true }),
        publishExaminationSession: (_req, res) => res.status(200).json({ success: true }),
        getSessionSkuStats: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionAnswerSheets: (_req, res) => res.status(200).json({ success: true }),
        getExaminationTimeline: (_req, res) => res.status(200).json({ success: true }),
        getPlanningOverview: (_req, res) => res.status(200).json({ success: true }),
        getProgressMetrics: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionOverview: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionSubjectStudents: (_req, res) => res.status(200).json({ success: true }),
        saveExaminationSessionSubjectMarks: (_req, res) => res.status(200).json({ success: true }),
        updateExaminationSessionSubjectMarksStatus: (_req, res) => res.status(200).json({ success: true }),
        updateExaminationSessionStudentsStatus: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionStudentSubjects: (_req, res) => res.status(200).json({ success: true }),
        assignExaminationSessionStudentSubjects: (_req, res) => res.status(200).json({ success: true }),
        updateExaminationSessionStudentSubjectsStatus: (_req, res) => res.status(200).json({ success: true }),
        removeExaminationSessionStudentSubjects: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionAdditionalCandidateStudents: (_req, res) => res.status(200).json({ success: true }),
        getExaminationSessionAdditionalStudentSubjects: (_req, res) => res.status(200).json({ success: true }),
      }),
    );

    const { default: route } = await import(
      "../modules/examination/routes/examinationSessionRoute.js"
    );
    const app = express();
    app.use(express.json());
    app.use("/examinationSession", route);

    const baseBody = {
      sessionName: "End Term Dec 2026",
      assessmentTypeId: 3,
      executionType: "OFFLINE",
      governanceType: "INTERNAL",
      executionProfile: "STANDARD",
    };

    const emptySubjectsRes = await request(app)
      .post("/examinationSession")
      .send({
        ...baseBody,
        terms: [{ term: 1, batchId: 11, subjectIds: [] }],
      });
    expect(emptySubjectsRes.status).toBe(400);
    expect(JSON.stringify(emptySubjectsRes.body)).toMatch(
      /At least one mapped subject must be selected per term/i,
    );

    const overlapRes = await request(app)
      .post("/examinationSession")
      .send({
        ...baseBody,
        terms: [
          {
            term: 1,
            batchId: 11,
            subjectIds: [101],
            excludeSubjectIds: [101],
          },
        ],
      });
    expect(overlapRes.status).toBe(400);
    expect(JSON.stringify(overlapRes.body)).toMatch(
      /cannot appear in both subjectIds and excludeSubjectIds/i,
    );

    const patchEmptyRes = await request(app)
      .patch("/examinationSession?examinationSessionId=99")
      .send({
        terms: [{ term: 1, batchId: 11, subjectIds: [] }],
      });
    expect(patchEmptyRes.status).toBe(400);

    const validRes = await request(app)
      .post("/examinationSession")
      .send({
        ...baseBody,
        terms: [{ term: 1, batchId: 11, subjectIds: [101, 102] }],
      });
    expect(validRes.status).toBe(201);
    expect(createdPayloads).toHaveLength(1);
    expect(createdPayloads[0].terms[0].subjectIds).toEqual([101, 102]);
  });

  test("getClassSectionTermsBySetupType returns all curriculum subjects sorted mapped-first with isMapped flags", async () => {
    jest.resetModules();

    const mockTx = { commit: jest.fn(), rollback: jest.fn() };
    const curriculumSubjects = [
      {
        subjectId: 101,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        yearNumber: 1,
        credit: 4,
        curriculumSubjectTermMappingId: 501,
        curriculumBatchTermMappingId: 301,
        subject: {
          subjectId: 101,
          subjectName: "Design Studio I",
          subjectCode: "AR-101",
          subjectType: "Practical",
          subjectCategory: "Core",
          shortName: "DSI",
        },
      },
      {
        subjectId: 102,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        yearNumber: 1,
        credit: 3,
        curriculumSubjectTermMappingId: 502,
        curriculumBatchTermMappingId: 301,
        subject: {
          subjectId: 102,
          subjectName: "Structural Analysis",
          subjectCode: "AR-102",
          subjectType: "Theory",
          subjectCategory: "Core",
          shortName: "SA",
        },
      },
      {
        subjectId: 103,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        yearNumber: 1,
        credit: 2,
        curriculumSubjectTermMappingId: 503,
        curriculumBatchTermMappingId: 301,
        subject: {
          subjectId: 103,
          subjectName: "Building Materials",
          subjectCode: "AR-103",
          subjectType: "Theory",
          subjectCategory: "Core",
          shortName: "BM",
        },
      },
    ];

    const models = createDefaultModels({
      examSetupTypeAssessmentModel: {
        findOne: jest.fn(async () => ({ examSetupTypeAssessmentId: 8, assessmentId: 4 })),
      },
      assessmentTypeModel: {
        findByPk: jest.fn(async () => ({
          examSetupTypeId: 3,
          examSetupTypeName: "Mid Term",
        })),
      },
      batchModel: {
        findAll: jest.fn(async () => [{ batchId: 11, sessionId: 10, batch: 2026 }]),
      },
    });

    const repo = createDefaultRepo({
      findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => [
        { assessmentPlanId: 55, assessmentPlanComponentId: 66 },
      ]),
      findAssessmentPlansByIds: jest.fn(async () => [
        { assessmentPlanId: 55, planName: "Plan 2026", courseId: 1 },
      ]),
      findAssessmentPlanSubjectMappings: jest.fn(async () => [
        {
          assessmentPlanSubjectMappingId: 702,
          assessmentPlanId: 55,
          subjectId: 102,
          batchId: 11,
          courseId: 1,
          sessionId: 10,
          curriculumSubjectTermMappingId: 502,
          batch: { batchId: 11, batch: 2026, sessionId: 10 },
          assessmentPlan: { assessmentPlanId: 55, planName: "Plan 2026", courseId: 1 },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 502,
            term: 1,
            credit: 3,
            curriculum: { courseId: 1 },
            subject: { subjectId: 102, subjectName: "Structural Analysis", subjectCode: "AR-102" },
          },
        },
        {
          assessmentPlanSubjectMappingId: 703,
          assessmentPlanId: 55,
          subjectId: 103,
          batchId: 11,
          courseId: 1,
          sessionId: 10,
          curriculumSubjectTermMappingId: 503,
          batch: { batchId: 11, batch: 2026, sessionId: 10 },
          assessmentPlan: { assessmentPlanId: 55, planName: "Plan 2026", courseId: 1 },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 503,
            term: 1,
            credit: 2,
            curriculum: { courseId: 1 },
            subject: { subjectId: 103, subjectName: "Building Materials", subjectCode: "AR-103" },
          },
        },
      ]),
      findCoursesByIds: jest.fn(async () => [
        { courseId: 1, courseName: "B.Arch", courseCode: "BAR", termType: "Sem" },
      ]),
      findSessionsByIds: jest.fn(async () => [
        { sessionId: 10, sessionName: "2026-27", classId: 1 },
      ]),
    });

    await mockCommonServiceDependencies({
      mockTx,
      models,
      repo,
      curriculumSubjects,
    });

    const services = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    const result = await services.getClassSectionTermsBySetupType(3);
    expect(result).toHaveLength(1);
    expect(result[0].terms).toHaveLength(1);

    const term = result[0].terms[0];
    expect(term.totalSubjects).toBe(3);
    expect(term.mappedSubjectCount).toBe(2);
    expect(term.subjects).toHaveLength(3);
    expect(term.subjects.slice(0, 2).map((s) => s.isMapped)).toEqual([true, true]);
    expect(term.subjects[2]).toMatchObject({
      subjectId: 101,
      subjectName: "Design Studio I",
      isMapped: false,
      assessmentPlanSubjectMappingId: null,
    });
  });

  test("createExaminationSession creates schedules only for selected subjectIds and rejects 0/unmapped subjects", async () => {
    jest.resetModules();

    const bulkCreatedRows = [];
    const mockTx = { commit: jest.fn(), rollback: jest.fn() };
    const curriculumSubjects = [
      {
        subjectId: 101,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        curriculumSubjectTermMappingId: 501,
        subject: { subjectId: 101, subjectName: "Design Studio I", subjectCode: "AR-101" },
      },
      {
        subjectId: 102,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        curriculumSubjectTermMappingId: 502,
        subject: { subjectId: 102, subjectName: "Structural Analysis", subjectCode: "AR-102" },
      },
    ];

    const sessionRecord = {
      examinationSessionId: 99,
      sessionName: "Mid Term 2026",
      assessmentTypeId: 3,
      academicYearId: 5,
      status: "Draft",
      executionType: "OFFLINE",
      governanceType: "INTERNAL",
      executionProfile: "STANDARD",
      createdBy: 7,
      updatedBy: 7,
      examinationSessionTerms: [
        {
          examinationSessionTermId: 7,
          examinationSessionId: 99,
          courseId: 1,
          sessionId: 10,
          batchId: 11,
          term: 1,
          get: function (opts) {
            return opts?.plain ? { ...this } : this;
          },
        },
      ],
      get: function (opts) {
        return opts?.plain ? { ...this } : this;
      },
    };

    const models = createDefaultModels({
      batchModel: {
        findAll: jest.fn(async () => [
          {
            batchId: 11,
            batch: 2026,
            sessionId: 10,
            courseId: 1,
            session: { sessionId: 10, courseId: 1 },
          },
        ]),
        findOne: jest.fn(async () => ({
          batchId: 11,
          batch: 2026,
          sessionId: 10,
          courseId: 1,
          session: { sessionId: 10, courseId: 1 },
        })),
      },
      sessionModel: {
        findAll: jest.fn(async () => [{ sessionId: 10, courseId: 1 }]),
      },
      acedmicYearModel: {
        findAll: jest.fn(async () => [{ academicYearId: 5, startingDate: "2026-07-01" }]),
      },
      assessmentTypeModel: {
        findByPk: jest.fn(async () => ({ examSetupTypeId: 3 })),
      },
      examSetupTypeAssessmentModel: {
        findOne: jest.fn(async () => ({ examSetupTypeAssessmentId: 8, assessmentId: 4 })),
      },
      examScheduleModel: {
        findAll: jest.fn(async () => []),
        bulkCreate: jest.fn(async (rows) => {
          bulkCreatedRows.push(...rows);
          return rows;
        }),
      },
    });

    const repo = createDefaultRepo({
      findExaminationSessionAssessmentTypeById: jest.fn(async () => ({
        examSetupTypeId: 3,
        examSetupTypeName: "Mid Term",
        assessmentType: { examSetupTypeId: 3 },
      })),
      createExaminationSession: jest.fn(async () => sessionRecord),
      getExaminationSessionById: jest.fn(async () => sessionRecord),
      findExaminationSessionTerms: jest.fn(async () => sessionRecord.examinationSessionTerms),
      findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => [
        { assessmentPlanId: 55, assessmentPlanComponentId: 66 },
      ]),
      findAssessmentPlanSubjectMappings: jest.fn(async () => [
        {
          assessmentPlanSubjectMappingId: 701,
          assessmentPlanId: 55,
          subjectId: 101,
          batchId: 11,
          courseId: 1,
          sessionId: 10,
          curriculumSubjectTermMappingId: 501,
          batch: { batchId: 11, batch: 2026, sessionId: 10 },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 501,
            term: 1,
            curriculum: { courseId: 1 },
          },
        },
        {
          assessmentPlanSubjectMappingId: 702,
          assessmentPlanId: 55,
          subjectId: 102,
          batchId: 11,
          courseId: 1,
          sessionId: 10,
          curriculumSubjectTermMappingId: 502,
          batch: { batchId: 11, batch: 2026, sessionId: 10 },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 502,
            term: 1,
            curriculum: { courseId: 1 },
          },
        },
      ]),
      findAssessmentPlanComponentsByPlanIdsAndSetupType: jest.fn(async () => [
        { assessmentPlanId: 55, duration: 180, totalMarks: 100 },
      ]),
      findMappedSubjectIdsForCourseSessionTerm: jest.fn(async () => [101, 102]),
      bulkCreateExamSchedules: jest.fn(async (rows) => {
        bulkCreatedRows.push(...rows);
        return rows;
      }),
      findActiveScheduleSubjectIdsBySessionIds: jest.fn(
        async () => new Map([[99, new Map([["11_1", new Set([101])]])]]),
      ),
    });

    await mockCommonServiceDependencies({
      mockTx,
      models,
      repo,
      curriculumSubjects,
    });

    const services = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    await expect(
      services.createExaminationSession({
        sessionName: "Empty Subject Session",
        assessmentTypeId: 3,
        executionType: "OFFLINE",
        governanceType: "INTERNAL",
        executionProfile: "STANDARD",
        terms: [{ term: 1, batchId: 11, subjectIds: [] }],
      }),
    ).rejects.toThrow(/At least one mapped subject must be selected/i);

    await expect(
      services.createExaminationSession({
        sessionName: "Unmapped Subject Session",
        assessmentTypeId: 3,
        executionType: "OFFLINE",
        governanceType: "INTERNAL",
        executionProfile: "STANDARD",
        terms: [{ term: 1, batchId: 11, subjectIds: [999] }],
      }),
    ).rejects.toThrow(/not mapped|At least one mapped subject/i);

    const created = await services.createExaminationSession({
      sessionName: "Partial Selected Session",
      assessmentTypeId: 3,
      executionType: "OFFLINE",
      governanceType: "INTERNAL",
      executionProfile: "STANDARD",
      createdBy: 7,
      terms: [{ term: 1, batchId: 11, subjectIds: [101] }],
    });

    expect(bulkCreatedRows).toHaveLength(1);
    expect(bulkCreatedRows[0].subjectId).toBe(101);
    expect(created.examinationSessionTerms[0].subjectIds).toEqual([101]);
  });

  test("updateExaminationSession deletes deselected unscheduled schedules, blocks protected deselection, and hydrates subjectIds", async () => {
    jest.resetModules();

    const mockTx = { commit: jest.fn(), rollback: jest.fn() };
    let protectedIds = new Set();
    const existingSchedules = [
      {
        examScheduleId: 501,
        examinationSessionId: 99,
        assessmentPlanSubjectMappingId: 701,
        subjectId: 101,
        batchId: 11,
        curriculumSubjectTermMappingId: 501,
        term: 1,
        scheduledStatus: "unscheduled",
      },
      {
        examScheduleId: 502,
        examinationSessionId: 99,
        assessmentPlanSubjectMappingId: 702,
        subjectId: 102,
        batchId: 11,
        curriculumSubjectTermMappingId: 502,
        term: 1,
        scheduledStatus: "unscheduled",
      },
    ];
    const deleteSpy = jest.fn(async () => 1);
    const curriculumSubjects = [
      {
        subjectId: 101,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        curriculumSubjectTermMappingId: 501,
        subject: { subjectId: 101, subjectName: "Design Studio I", subjectCode: "AR-101" },
      },
      {
        subjectId: 102,
        courseId: 1,
        sessionId: 10,
        term: 1,
        batch: 2026,
        batchId: 11,
        curriculumSubjectTermMappingId: 502,
        subject: { subjectId: 102, subjectName: "Structural Analysis", subjectCode: "AR-102" },
      },
    ];

    const sessionRecord = {
      examinationSessionId: 99,
      sessionName: "Mid Term 2026",
      assessmentTypeId: 3,
      academicYearId: 5,
      status: "Draft",
      examinationSessionTerms: [
        {
          examinationSessionTermId: 7,
          examinationSessionId: 99,
          courseId: 1,
          sessionId: 10,
          batchId: 11,
          term: 1,
          get: function (opts) {
            return opts?.plain ? { ...this } : this;
          },
        },
      ],
      get: function (opts) {
        return opts?.plain ? { ...this } : this;
      },
    };

    const models = createDefaultModels({
      batchModel: {
        findAll: jest.fn(async () => [
          {
            batchId: 11,
            batch: 2026,
            sessionId: 10,
            courseId: 1,
            session: { sessionId: 10, courseId: 1 },
          },
        ]),
        findOne: jest.fn(async () => ({
          batchId: 11,
          batch: 2026,
          sessionId: 10,
          courseId: 1,
          session: { sessionId: 10, courseId: 1 },
        })),
      },
      sessionModel: { findAll: jest.fn(async () => [{ sessionId: 10, courseId: 1 }]) },
      acedmicYearModel: {
        findAll: jest.fn(async () => [{ academicYearId: 5, startingDate: "2026-07-01" }]),
      },
      assessmentTypeModel: {
        findByPk: jest.fn(async () => ({ examSetupTypeId: 3 })),
      },
      examSetupTypeAssessmentModel: {
        findOne: jest.fn(async () => ({ examSetupTypeAssessmentId: 8, assessmentId: 4 })),
      },
    });

    const repo = createDefaultRepo({
      getExaminationSessionById: jest.fn(async () => sessionRecord),
      findExaminationSessionAssessmentTypeById: jest.fn(async () => ({
        examSetupTypeId: 3,
        examSetupTypeName: "Mid Term",
        assessmentType: { examSetupTypeId: 3 },
      })),
      findExaminationSessionTerms: jest.fn(async () => sessionRecord.examinationSessionTerms),
      findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => [
        { assessmentPlanId: 55, assessmentPlanComponentId: 66 },
      ]),
      findAssessmentPlanSubjectMappings: jest.fn(async () => [
        {
          assessmentPlanSubjectMappingId: 701,
          assessmentPlanId: 55,
          subjectId: 101,
          batchId: 11,
          courseId: 1,
          sessionId: 10,
          curriculumSubjectTermMappingId: 501,
          batch: { batchId: 11, batch: 2026, sessionId: 10 },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 501,
            term: 1,
            curriculum: { courseId: 1 },
          },
        },
        {
          assessmentPlanSubjectMappingId: 702,
          assessmentPlanId: 55,
          subjectId: 102,
          batchId: 11,
          courseId: 1,
          sessionId: 10,
          curriculumSubjectTermMappingId: 502,
          batch: { batchId: 11, batch: 2026, sessionId: 10 },
          curriculumSubjectTermMapping: {
            curriculumSubjectTermMappingId: 502,
            term: 1,
            curriculum: { courseId: 1 },
          },
        },
      ]),
      findAssessmentPlanComponentsByPlanIdsAndSetupType: jest.fn(async () => [
        { assessmentPlanId: 55, duration: 180, totalMarks: 100 },
      ]),
      findExamSchedulesForSessionSync: jest.fn(async () => existingSchedules),
      findProtectedExamScheduleIds: jest.fn(async () => protectedIds),
      deleteExamSchedulesAndMappingsByIds: deleteSpy,
      findAndCountExaminationSessions: jest.fn(async () => ({
        count: 1,
        rows: [sessionRecord],
      })),
      findActiveScheduleSubjectIdsBySessionIds: jest.fn(
        async () => new Map([[99, new Map([["11_1", new Set([101, 102])]])]]),
      ),
    });

    await mockCommonServiceDependencies({
      mockTx,
      models,
      repo,
      curriculumSubjects,
    });

    const services = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    // 1. Hydrates subjectIds in session summary list
    const listRes = await services.getExaminationSessions({});
    expect(listRes.data[0].examinationSessionTerms[0].subjectIds).toEqual([101, 102]);

    // 2. Protected schedule cannot be deselected
    protectedIds = new Set([502]);
    await expect(
      services.updateExaminationSession(99, {
        terms: [{ term: 1, batchId: 11, subjectIds: [101] }],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(deleteSpy).not.toHaveBeenCalled();

    // 3. Unprotected UNSCHEDULED schedule 502 IS deleted cleanly when deselected
    protectedIds = new Set();
    await services.updateExaminationSession(99, {
      terms: [{ term: 1, batchId: 11, subjectIds: [101] }],
    });
    expect(deleteSpy).toHaveBeenCalledWith([502], expect.any(Object));
  });
});
