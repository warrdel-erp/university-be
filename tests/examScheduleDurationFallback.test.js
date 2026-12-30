import { jest } from "@jest/globals";
import { Op } from "sequelize";

function createScheduleServiceHarness({
  session = { examinationSessionId: 50, assessmentTypeId: 33 },
  slot = {
    examinationSessionSlotId: 7,
    startTime: "09:00:00",
    endTime: "12:00:00",
    durationMinutes: 180,
    examinationSessionId: 50,
  },
  mappings = [
    {
      assessmentPlanSubjectMappingId: 401,
      assessmentPlanId: 77,
      batchId: 11,
      curriculumSubjectTermMappingId: 301,
      subjectId: 101,
    },
  ],
  components = [
    {
      assessmentPlanComponentId: 88,
      assessmentPlanId: 77,
      duration: null,
      weightagePercentage: 10,
    },
  ],
  fallbackComponent = null,
  existingSchedule = null,
} = {}) {
  const savedPayloads = [];
  const updatedPayloads = [];
  const mappingCalls = [];
  const componentCalls = [];
  const fallbackCalls = [];

  const mockTx = { id: "tx-dur" };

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
      findOne: jest.fn(async () => slot),
      findAll: jest.fn(async () => (slot ? [slot] : [])),
    },
    assessmentPlanSubjectMappingModel: {
      findAll: jest.fn(async (opts) => {
        mappingCalls.push(opts);
        const where = opts?.where || {};
        return mappings.filter((m) => {
          if (
            where.assessmentPlanSubjectMappingId != null &&
            Number(m.assessmentPlanSubjectMappingId) !==
              Number(where.assessmentPlanSubjectMappingId)
          ) {
            return false;
          }
          if (where.batchId != null && Number(m.batchId) !== Number(where.batchId)) {
            return false;
          }
          if (
            where.curriculumSubjectTermMappingId != null &&
            Number(m.curriculumSubjectTermMappingId) !==
              Number(where.curriculumSubjectTermMappingId)
          ) {
            return false;
          }
          if (
            where.subjectId != null &&
            Number(m.subjectId) !== Number(where.subjectId)
          ) {
            return false;
          }
          return true;
        });
      }),
    },
    assessmentPlanComponentModel: {
      findAll: jest.fn(async (opts) => {
        componentCalls.push(opts);
        const where = opts?.where || {};
        const planFilter = where.assessmentPlanId;
        const planSet =
          planFilter && typeof planFilter === "object" && planFilter[Op.in]
            ? new Set(planFilter[Op.in].map(Number))
            : planFilter != null
              ? new Set([Number(planFilter)])
              : null;
        return components.filter((c) => {
          if (planSet && !planSet.has(Number(c.assessmentPlanId))) {
            return false;
          }
          if (
            where.examSetupTypeId != null &&
            Number(c.examSetupTypeId ?? session.assessmentTypeId) !==
              Number(where.examSetupTypeId)
          ) {
            return false;
          }
          return true;
        });
      }),
    },
    examScheduleModel: {
      findAll: jest.fn(async () => []),
      findOne: jest.fn(async () => null),
    },
  };

  return {
    savedPayloads,
    updatedPayloads,
    mappingCalls,
    componentCalls,
    fallbackCalls,
    async loadService() {
      jest.resetModules();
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
      await jest.unstable_mockModule("../models/index.js", () => ({
        ...mockedModels,
        default: mockedModels,
      }));
      await jest.unstable_mockModule(
        "../modules/examination/repository/examinationSessionRepository.js",
        () => ({
          findExaminationSessionAssessmentTypeById: jest.fn(async () => session),
          findAssessmentPlanComponentDurationBySetupTypeId: jest.fn(
            async (examSetupTypeId) => {
              fallbackCalls.push(examSetupTypeId);
              return fallbackComponent;
            },
          ),
        }),
      );
      await jest.unstable_mockModule(
        "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
        () => ({
          syncStudentSubjectsForSession: jest.fn(async () => {}),
        }),
      );
      await jest.unstable_mockModule(
        "../modules/examination/repository/examStructureScheduleMappingRepository.js",
        () => ({
          findScopedExamScheduleById: jest.fn(async () => existingSchedule),
          findConflictingExamForStudentCohort: jest.fn(async () => null),
          addExamSchedule: jest.fn(async (payload) => {
            savedPayloads.push(payload);
            return { examScheduleId: 900, ...payload };
          }),
          updateExamSchedule: jest.fn(async (id, patch) => {
            updatedPayloads.push({ id, patch });
            return [1];
          }),
          countRoomAssignmentsByExamScheduleId: jest.fn(async () => 0),
          countAllocatedSeatsByExamScheduleId: jest.fn(async () => 0),
        }),
      );

      return import(
        "../modules/examination/services/examStructureScheduleMappingServices.js"
      );
    },
  };
}

describe("examSchedule duration resolution and slot fallback", () => {
  test("repository fallback prefers components with non-null duration before falling back to nullable rows", async () => {
    jest.resetModules();

    const findOneMock = jest
      .fn()
      .mockResolvedValueOnce({
        assessmentPlanComponentId: 55,
        duration: 90,
        weightagePercentage: 40,
      });

    const mockedModels = {
      assessmentPlanComponentModel: { findOne: findOneMock },
    };
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));

    const repo = await import(
      "../modules/examination/repository/examinationSessionRepository.js"
    );

    const res1 = await repo.findAssessmentPlanComponentDurationBySetupTypeId(33);
    expect(res1).toEqual({
      assessmentPlanComponentId: 55,
      duration: 90,
      weightagePercentage: 40,
    });
    expect(findOneMock).toHaveBeenCalledTimes(1);
    expect(findOneMock.mock.calls[0][0].where).toEqual({
      examSetupTypeId: 33,
      duration: { [Op.ne]: null },
    });

    findOneMock.mockReset();
    findOneMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        assessmentPlanComponentId: 49,
        duration: null,
        weightagePercentage: 10,
      });

    const res2 = await repo.findAssessmentPlanComponentDurationBySetupTypeId(33);
    expect(res2).toEqual({
      assessmentPlanComponentId: 49,
      duration: null,
      weightagePercentage: 10,
    });
    expect(findOneMock).toHaveBeenCalledTimes(2);
    expect(findOneMock.mock.calls[1][0].where).toEqual({
      examSetupTypeId: 33,
    });
  });

  test("addExamSchedule falls back to slot.durationMinutes when component.duration is null", async () => {
    const harness = createScheduleServiceHarness({
      components: [
        {
          assessmentPlanComponentId: 49,
          assessmentPlanId: 77,
          duration: null,
          weightagePercentage: 10,
        },
      ],
      slot: {
        examinationSessionSlotId: 7,
        startTime: "09:00:00",
        endTime: "11:00:00",
        durationMinutes: 120,
        examinationSessionId: 50,
      },
    });
    const service = await harness.loadService();

    const result = await service.addExamSchedule(
      {
        subjectId: 101,
        batchId: 11,
        curriculumSubjectTermMappingId: 301,
        term: 1,
        examinationSessionId: 50,
        examinationSessionSlotId: 7,
        examDate: "2026-12-30",
        type: "Theory",
      },
      7,
      7,
    );

    expect(result.duration).toBe("120");
    expect(result.maximumMarks).toBe(10);
    expect(result.assessmentPlanSubjectMappingId).toBe(401);
    expect(harness.fallbackCalls).toHaveLength(0);
  });

  test("addExamSchedule derives duration from slot startTime/endTime when durationMinutes and component.duration are both null", async () => {
    const harness = createScheduleServiceHarness({
      components: [
        {
          assessmentPlanComponentId: 49,
          assessmentPlanId: 77,
          duration: null,
          weightagePercentage: 15,
        },
      ],
      slot: {
        examinationSessionSlotId: 7,
        startTime: "10:00:00",
        endTime: "11:30:00",
        durationMinutes: null,
        examinationSessionId: 50,
      },
    });
    const service = await harness.loadService();

    const result = await service.addExamSchedule(
      {
        subjectId: 101,
        batchId: 11,
        curriculumSubjectTermMappingId: 301,
        term: 1,
        examinationSessionId: 50,
        examinationSessionSlotId: 7,
        examDate: "2026-12-30",
        type: "Theory",
      },
      7,
      7,
    );

    expect(result.duration).toBe("90");
    expect(result.maximumMarks).toBe(15);
  });

  test("addExamSchedule prioritizes explicit assessmentPlanSubjectMappingId and resolves matching plan across multiple mappings", async () => {
    const harness = createScheduleServiceHarness({
      mappings: [
        {
          assessmentPlanSubjectMappingId: 400,
          assessmentPlanId: 70,
          batchId: 11,
          curriculumSubjectTermMappingId: 301,
          subjectId: 101,
        },
        {
          assessmentPlanSubjectMappingId: 401,
          assessmentPlanId: 77,
          batchId: 11,
          curriculumSubjectTermMappingId: 301,
          subjectId: 101,
        },
      ],
      components: [
        {
          assessmentPlanComponentId: 88,
          assessmentPlanId: 77,
          examSetupTypeId: 33,
          duration: 60,
          weightagePercentage: 25,
        },
      ],
    });
    const service = await harness.loadService();

    const result = await service.addExamSchedule(
      {
        assessmentPlanSubjectMappingId: 401,
        subjectId: 101,
        batchId: 11,
        curriculumSubjectTermMappingId: 301,
        term: 1,
        examinationSessionId: 50,
        examinationSessionSlotId: 7,
        examDate: "2026-12-30",
        type: "Theory",
      },
      7,
      7,
    );

    expect(result.duration).toBe("60");
    expect(result.maximumMarks).toBe(25);
    expect(result.assessmentPlanSubjectMappingId).toBe(401);
    expect(harness.mappingCalls[0].where).toEqual({
      assessmentPlanSubjectMappingId: 401,
    });
  });

  test("addExamSchedule throws 400 when both component.duration and slot duration are unavailable", async () => {
    const harness = createScheduleServiceHarness({
      components: [
        {
          assessmentPlanComponentId: 49,
          assessmentPlanId: 77,
          duration: null,
          weightagePercentage: 10,
        },
      ],
      slot: {
        examinationSessionSlotId: 7,
        startTime: "09:00:00",
        endTime: null,
        durationMinutes: null,
        examinationSessionId: 50,
      },
    });
    const service = await harness.loadService();

    await expect(
      service.addExamSchedule(
        {
          subjectId: 101,
          batchId: 11,
          curriculumSubjectTermMappingId: 301,
          term: 1,
          examinationSessionId: 50,
          examinationSessionSlotId: 7,
          examDate: "2026-12-30",
          type: "Theory",
        },
        7,
        7,
      ),
    ).rejects.toThrow("Duration is not configured in the assessment plan component.");
  });

  test("updateExamSchedule falls back to slot.durationMinutes when component.duration is null", async () => {
    const harness = createScheduleServiceHarness({
      existingSchedule: {
        examScheduleId: 900,
        subjectId: 101,
        batchId: 11,
        curriculumSubjectTermMappingId: 301,
        assessmentPlanSubjectMappingId: 401,
        term: 1,
        examinationSessionId: 50,
        examinationSessionSlotId: 7,
        examDate: "2026-12-30",
        examTime: "09:00:00",
        duration: null,
        maximumMarks: null,
        type: "Theory",
        published: false,
        scheduledStatus: "scheduled",
      },
      components: [
        {
          assessmentPlanComponentId: 49,
          assessmentPlanId: 77,
          duration: null,
          weightagePercentage: 20,
        },
      ],
      slot: {
        examinationSessionSlotId: 7,
        startTime: "09:00:00",
        endTime: "10:30:00",
        durationMinutes: 90,
        examinationSessionId: 50,
      },
    });
    const service = await harness.loadService();

    await service.updateExamSchedule(
      900,
      {
        examScheduleId: 900,
        examDate: "2026-12-31",
      },
      7,
    );

    expect(harness.updatedPayloads).toHaveLength(1);
    expect(harness.updatedPayloads[0].patch).toMatchObject({
      examDate: "2026-12-31",
      duration: "90",
      maximumMarks: 20,
    });
  });
});
