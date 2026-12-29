import { jest } from "@jest/globals";

function createModelMock(name, primaryKeyAttribute, scopeConfig, extraAttrs = {}) {
  return {
    name,
    primaryKeyAttribute,
    rawAttributes: {
      [primaryKeyAttribute]: {},
      universityId: {},
      instituteId: {},
      ...extraAttrs,
    },
    scopeConfig,
    findAll: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    findAndCountAll: jest.fn(async () => ({ count: 0, rows: [] })),
    create: jest.fn(async (payload) => payload),
    update: jest.fn(async () => [1]),
    destroy: jest.fn(async () => 1),
  };
}

const mockJobModel = createModelMock(
  "jobs",
  "jobId",
  { university: true, institute: true, academicYear: false },
  { userId: {}, departmentId: {}, jobSettingId: {} },
);
const mockJobSettingModel = createModelMock(
  "job_settings",
  "jobSettingId",
  { university: true, institute: true, academicYear: false },
);
const mockEmployeeModel = createModelMock(
  "employee",
  "employeeId",
  { university: true, institute: true, academicYear: false },
  { userId: {} },
);
const mockDepartmentModel = createModelMock(
  "department",
  "departmentId",
  { university: true, institute: true, academicYear: false },
);
const mockSubjectModel = createModelMock(
  "subject",
  "subjectId",
  { university: true, institute: true },
);
const mockCourseModel = createModelMock(
  "course",
  "courseId",
  { university: true, institute: true, academicYear: false },
);
const mockTimeTableRoutineModel = createModelMock(
  "time_table_routine",
  "timeTableRoutineId",
  { university: true, institute: true, academicYear: true },
  { academicYearId: {} },
);
const mockTimeTableStructureCourseModel = createModelMock(
  "time_table_structure_course",
  "timetableStructureCourseMapperId",
  { university: true, institute: true, academicYear: true },
  { academicYearId: {} },
);
const mockTimeTableStructurePeriodsModel = createModelMock(
  "time_table_structure_periods",
  "timeTableCreationId",
  { university: true, institute: true, academicYear: true },
  { academicYearId: {} },
);
const mockClassScheduleModel = createModelMock(
  "class_schedule_item",
  "timeTableMappingId",
  { university: true, institute: true, academicYear: true },
  { academicYearId: {}, userId: {} },
);
const mockUsersModel = createModelMock(
  "users",
  "userId",
  { university: false, institute: false, academicYear: false },
);

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn({})),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  jobModel: mockJobModel,
  jobSettingModel: mockJobSettingModel,
  employeeModel: mockEmployeeModel,
  departmentModel: mockDepartmentModel,
  subjectModel: mockSubjectModel,
  courseModel: mockCourseModel,
  timeTableRoutineModel: mockTimeTableRoutineModel,
  timeTableStructureCourseModel: mockTimeTableStructureCourseModel,
  timeTableStructurePeriodsModel: mockTimeTableStructurePeriodsModel,
  classScheduleModel: mockClassScheduleModel,
  users: mockUsersModel,
  instituteModel: { findByPk: jest.fn(async () => null) },
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: {} })),
}));

const jobRepository = await import("../modules/shared/repository/jobRepository.js");
const jobController = await import("../modules/shared/controllers/jobController.js");
const jobSettingsController = await import("../modules/shared/controllers/jobSettingsController.js");
const { requestContext } = await import("../utility/requestContext.js");

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("jobs & jobSettings tenant scoping", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("fetchTimetableAsJobs scopes all timetable models and restricts user attributes", async () => {
    mockTimeTableRoutineModel.findAll.mockResolvedValueOnce([
      {
        timeTableRoutineId: 70,
        startingDate: "2026-12-19",
        endingDate: "2026-12-19",
        structureCourseMapping: { timeTableNameId: 18 },
      },
    ]);
    mockTimeTableStructurePeriodsModel.findOne.mockResolvedValueOnce({
      timeTableCreationId: 1,
      weekOff: "[]",
    });
    mockClassScheduleModel.findAll.mockResolvedValueOnce([]);

    await requestContext.run(
      { userId: 1584, universityId: 4, instituteId: 12, academicYearId: 59 },
      async () => {
        await jobRepository.fetchTimetableAsJobs({}, "2026-12-19", "2026-12-19");
      },
    );

    const routineOpts = mockTimeTableRoutineModel.findAll.mock.calls[0][0];
    expect(routineOpts.where).toMatchObject({
      isPublish: true,
      universityId: 4,
      instituteId: 12,
      academicYearId: 59,
    });
    expect(routineOpts.include[0].where).toEqual({
      universityId: 4,
      instituteId: 12,
      academicYearId: 59,
    });

    const periodOpts = mockTimeTableStructurePeriodsModel.findOne.mock.calls[0][0];
    expect(periodOpts.where).toEqual({
      timeTableNameId: 18,
      universityId: 4,
      instituteId: 12,
      academicYearId: 59,
    });

    const scheduleOpts = mockClassScheduleModel.findAll.mock.calls[0][0];
    expect(scheduleOpts.where).toMatchObject({
      timeTableRoutineId: 70,
      universityId: 4,
      instituteId: 12,
      academicYearId: 59,
    });
    expect(scheduleOpts.include[0].attributes).toEqual(["userId", "userName"]);
  });

  test("fetchTimetableAsJobs still enforces university and institute when academicYearId is absent", async () => {
    mockTimeTableRoutineModel.findAll.mockResolvedValueOnce([]);

    await requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, async () => {
      await jobRepository.fetchTimetableAsJobs({}, "2026-12-19", "2026-12-19");
    });

    const routineOpts = mockTimeTableRoutineModel.findAll.mock.calls[0][0];
    expect(routineOpts.where).toMatchObject({ universityId: 4, instituteId: 12 });
    expect(routineOpts.where.academicYearId).toBeUndefined();
    expect(routineOpts.include[0].where).toEqual({ universityId: 4, instituteId: 12 });
  });

  test("fetchTimetableAsJobs fails closed when context is missing universityId", async () => {
    await expect(
      requestContext.run({ userId: 46, instituteId: 12 }, () =>
        jobRepository.fetchTimetableAsJobs({}, "2026-12-19", "2026-12-19"),
      ),
    ).rejects.toThrow(/university scope/i);
    expect(mockTimeTableRoutineModel.findAll).not.toHaveBeenCalled();
  });

  test("getAllJobs and fetchJobs apply tenant scope to both jobModel and all nested includes", async () => {
    await requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, async () => {
      await jobRepository.getAllJobs();
      await jobRepository.fetchJobs({}, "2026-12-19", "2026-12-19");
    });

    const allOpts = mockJobModel.findAll.mock.calls[0][0];
    expect(allOpts.where).toMatchObject({ universityId: 4, instituteId: 12 });
    for (const inc of allOpts.include) {
      expect(inc.where).toEqual({ universityId: 4, instituteId: 12 });
    }

    const fetchOpts = mockJobModel.findAll.mock.calls[1][0];
    expect(fetchOpts.where).toMatchObject({ universityId: 4, instituteId: 12 });
    for (const inc of fetchOpts.include) {
      expect(inc.where).toEqual({ universityId: 4, instituteId: 12 });
    }
  });

  test("addJob and updateJob strip forged tenant and audit fields from body", async () => {
    mockJobModel.findOne.mockResolvedValueOnce(null);

    const createReq = {
      user: { userId: 46 },
      body: {
        jobId: 999,
        universityId: 99,
        instituteId: 88,
        createdBy: 777,
        updatedBy: 777,
        deletedAt: "2026-01-01",
        jobTitle: "Exam Duty",
        userId: 46,
        jobDate: "2026-12-19",
        startTime: "09:00",
        endTime: "10:00",
      },
    };
    const createRes = makeRes();

    await requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, async () => {
      await jobController.addJob(createReq, createRes);
    });

    expect(createRes.statusCode).toBe(201);
    const createdPayload = mockJobModel.create.mock.calls[0][0];
    expect(createdPayload).toMatchObject({
      universityId: 4,
      instituteId: 12,
      createdBy: 46,
      updatedBy: 46,
      jobTitle: "Exam Duty",
    });
    expect(createdPayload.jobId).toBeUndefined();
    expect(createdPayload.deletedAt).toBeUndefined();

    mockJobModel.findOne
      .mockResolvedValueOnce({
        jobId: 55,
        jobDate: "2026-12-19",
        startTime: "09:00",
        endTime: "10:00",
        userId: 46,
        location: "A1",
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ jobId: 55 })
      .mockResolvedValueOnce({ jobId: 55, jobTitle: "Updated Duty" });

    const updateReq = {
      params: { id: 55 },
      user: { userId: 46 },
      body: {
        jobId: 1000,
        universityId: 99,
        instituteId: 88,
        createdBy: 777,
        deletedAt: "2026-01-01",
        jobTitle: "Updated Duty",
      },
    };
    const updateRes = makeRes();

    await requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, async () => {
      await jobController.updateJob(updateReq, updateRes);
    });

    expect(updateRes.statusCode).toBe(200);
    const [updateData, updateOpts] = mockJobModel.update.mock.calls[0];
    expect(updateData).toEqual({ jobTitle: "Updated Duty", updatedBy: 46 });
    expect(updateOpts.where).toEqual({ jobId: 55, universityId: 4, instituteId: 12 });
  });

  test("addJobType and updateJobType strip forged tenant and audit fields from body", async () => {
    mockJobSettingModel.findOne.mockResolvedValue({ jobSettingId: 7 });

    const createReq = {
      user: { userId: 46 },
      body: {
        jobSettingId: 999,
        universityId: 99,
        instituteId: 88,
        createdBy: 777,
        jobTypeName: "Invigilation",
      },
    };
    const createRes = makeRes();

    await requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, async () => {
      await jobSettingsController.addJobType(createReq, createRes);
    });

    expect(createRes.statusCode).toBe(201);
    const createdPayload = mockJobSettingModel.create.mock.calls[0][0];
    expect(createdPayload).toMatchObject({
      universityId: 4,
      instituteId: 12,
      createdBy: 46,
      updatedBy: 46,
      jobTypeName: "Invigilation",
    });
    expect(createdPayload.jobSettingId).toBeUndefined();

    const updateReq = {
      params: { id: 7 },
      user: { userId: 46 },
      body: {
        jobSettingId: 888,
        universityId: 99,
        instituteId: 88,
        createdBy: 777,
        jobTypeName: "Lab Supervision",
      },
    };
    const updateRes = makeRes();

    await requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, async () => {
      await jobSettingsController.updateJobType(updateReq, updateRes);
    });

    expect(updateRes.statusCode).toBe(200);
    const [updateData, updateOpts] = mockJobSettingModel.update.mock.calls[0];
    expect(updateData).toEqual({ jobTypeName: "Lab Supervision", updatedBy: 46 });
    expect(updateOpts.where).toEqual({ jobSettingId: 7, universityId: 4, instituteId: 12 });
  });
});
