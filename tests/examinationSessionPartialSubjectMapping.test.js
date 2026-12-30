import { jest } from "@jest/globals";
import { Op } from "sequelize";

describe("Examination Session Partial Subject Mapping Validation (Option A)", () => {
  test("findMappedSubjectIdsForCourseSessionTerm filters by assessmentPlanIds and short-circuits on empty array", async () => {
    jest.resetModules();

    const findAllMock = jest.fn(async () => [{ subjectId: 101 }]);
    const mockedModels = {
      assessmentPlanSubjectMappingModel: { findAll: findAllMock },
      batchModel: {},
      sessionModel: {},
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));

    const repo = await import(
      "../modules/examination/repository/examinationSessionRepository.js"
    );

    const res = await repo.findMappedSubjectIdsForCourseSessionTerm({
      courseId: 1,
      sessionId: 2,
      batchId: 11,
      subjectIds: [101, 102],
      assessmentPlanIds: [77],
    });

    expect(res).toEqual([101]);
    expect(findAllMock).toHaveBeenCalledTimes(1);
    expect(findAllMock.mock.calls[0][0].where).toEqual({
      subjectId: { [Op.in]: [101, 102] },
      batchId: 11,
      assessmentPlanId: { [Op.in]: [77] },
    });

    const emptyRes = await repo.findMappedSubjectIdsForCourseSessionTerm({
      courseId: 1,
      sessionId: 2,
      batchId: 11,
      subjectIds: [101, 102],
      assessmentPlanIds: [],
    });
    expect(emptyRes).toEqual([]);
    expect(findAllMock).toHaveBeenCalledTimes(1);
  });

  test("createExaminationSession allows partial subject mapping for selected assessmentTypeId and rejects when 0 subjects are mapped", async () => {
    jest.resetModules();

    const state = {
      nextSessionId: 100,
      nextEstId: 500,
      sessions: new Map(),
      terms: [],
      mappedSubjectIds: [101],
      planComponents: [{ assessmentPlanId: 77 }],
    };

    const mockTx = { id: "tx-partial-map" };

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
    await jest.unstable_mockModule("../utility/studentCount.js", () => ({
      lookupStudentCount: () => 0,
      buildStudentGroupFromSchedule: () => ({}),
    }));
    await jest.unstable_mockModule(
      "../modules/student/services/studentCountServices.js",
      () => ({
        getStudentCountMapByGroups: jest.fn(async () => new Map()),
        countStudentsForExamGroup: jest.fn(async () => 0),
      }),
    );
    await jest.unstable_mockModule("../utility/roomCapacity.js", () => ({
      capacityMapFromRows: () => new Map(),
      deriveScheduleRoomFlags: () => ({}),
    }));
    await jest.unstable_mockModule(
      "../utility/curriculumSubjectsByActiveYear.js",
      () => ({
        findCurriculumSubjectsForActiveYear: jest.fn(async () => ({ rows: [] })),
        findActiveYearBatchTermsByCourseIds: jest.fn(async () => []),
        resolveActiveAcademicYearContext: jest.fn(async () => ({
          academicYearId: 5,
        })),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/academics/services/curriculumBatchTermServices.js",
      () => ({
        resolveClassSectionTermIdsFromBatchTerm: jest.fn(async () => []),
        resolveClassSectionsFromBatchTerm: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/academics/repository/curriculumBatchTermRepository.js",
      () => ({}),
    );
    await jest.unstable_mockModule(
      "../modules/academics/repository/acedmicYearRepository.js",
      () => ({}),
    );
    await jest.unstable_mockModule("../utility/examScheduleSelection.js", () => ({
      resolveSelectionCombinations: () => [],
    }));
    await jest.unstable_mockModule("../utility/s3Helper.js", () => ({}));
    await jest.unstable_mockModule(
      "../modules/examination/repository/examSessionAnswerSheetRepository.js",
      () => ({
        countBySession: jest.fn(async () => 0),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/services/examinationSessionEligibilityServices.js",
      () => ({
        calculateStudentEligibility: jest.fn(() => ({
          eligibilityStatus: "Ready",
          reasonText: null,
          reviewReasons: [],
        })),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({
        getStudentsByExaminationSessionId: jest.fn(async () => []),
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionEligibilityRepository.js",
      () => ({
        getExistingEligibilityMapForSync: jest.fn(async () => new Map()),
        getEligibilityInstancesBySessionAndStudents: jest.fn(async () => []),
        updateEligibilityFieldsById: jest.fn(async () => [1]),
        findStudentsWithHallTicketOrSeatInSession: jest.fn(async () => []),
        deleteEligibilityRecordsBySessionAndStudents: jest.fn(async () => 0),
        deleteEligibilityRecordsBySessionAndTerm: jest.fn(async () => 0),
        getEligibilityIdsBySessionAndTerm: jest.fn(async () => []),
        bulkCreateRecords: jest.fn(async () => []),
      }),
    );

    const mockedModels = {
      acedmicYearModel: { findOne: jest.fn(async () => ({ academicYearId: 5 })) },
      batchModel: {
        findAll: jest.fn(async () => [
          {
            batchId: 11,
            sessionId: 2,
            batch: 2025,
            session: { sessionId: 2, courseId: 1 },
          },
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
                  subject: {
                    subjectId: 101,
                    subjectName: "Algorithms",
                    subjectCode: "CS101",
                  },
                },
                {
                  curriculumSubjectTermMappingId: 302,
                  subjectId: 102,
                  term: 1,
                  subject: {
                    subjectId: 102,
                    subjectName: "DBMS",
                    subjectCode: "CS102",
                  },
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

    const findMappedMock = jest.fn(async () => state.mappedSubjectIds);
    const mockRepo = {
      findOverlapTermForAssessmentType: jest.fn(async () => null),
      findAssessmentPlanComponentsBySetupTypeId: jest.fn(
        async () => state.planComponents,
      ),
      findMappedSubjectIdsForCourseSessionTerm: findMappedMock,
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
      findAssessmentPlanSubjectMappings: jest.fn(async () => []),
    };

    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionRepository.js",
      () => mockRepo,
    );

    const services = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    // 1. Only 1 of 2 curriculum subjects mapped -> must succeed
    const created = await services.createExaminationSession({
      sessionName: "Partial Mapping Session",
      assessmentTypeId: 32,
      universityId: 1,
      instituteId: 1,
      createdBy: 7,
      updatedBy: 7,
      terms: [{ term: 1, batchId: 11 }],
    });

    expect(created.examinationSessionId).toBe(100);
    expect(findMappedMock).toHaveBeenCalledWith(
      expect.objectContaining({
        batchId: 11,
        subjectIds: [101, 102],
        assessmentPlanIds: [77],
      }),
      expect.any(Object),
    );

    // 2. Zero mapped subjects -> must reject with 400
    state.mappedSubjectIds = [];
    await expect(
      services.createExaminationSession({
        sessionName: "Zero Mapping Session",
        assessmentTypeId: 32,
        universityId: 1,
        instituteId: 1,
        createdBy: 7,
        updatedBy: 7,
        terms: [{ term: 1, batchId: 11 }],
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/No subjects are mapped/i),
    });

    // 3. AssessmentTypeId with zero assessment plans -> must reject with 400
    state.mappedSubjectIds = [101];
    state.planComponents = [];
    await expect(
      services.createExaminationSession({
        sessionName: "No Plan For Type Session",
        assessmentTypeId: 99,
        universityId: 1,
        instituteId: 1,
        createdBy: 7,
        updatedBy: 7,
        terms: [{ term: 1, batchId: 11 }],
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/No subjects are mapped/i),
    });
  });
});
