import { jest } from "@jest/globals";

describe("GET /examSchedule query filtering and assessmentType attributes", () => {
  test("repository filters by examinationSessionId and selects only valid examSetupTypeModel attributes", async () => {
    jest.resetModules();

    const { default: examSetupTypeModel } = await import(
      "../models/examSetupTypeModel.js"
    );

    const findAllMock = jest.fn(async () => []);
    const mockedModels = {
      examScheduleModel: { findAll: findAllMock },
      examScheduleRoomCapacityModel: { name: "examScheduleRoomCapacityModel" },
      classRoomModel: { name: "classRoomModel" },
      teacherExamAssignmentModel: { name: "teacherExamAssignmentModel" },
      employeeModel: { name: "employeeModel" },
      subjectModel: { name: "subjectModel" },
      batchModel: { name: "batchModel" },
      sessionModel: { name: "sessionModel" },
      curriculumSubjectTermMappingModel: {
        name: "curriculumSubjectTermMappingModel",
      },
      examinationSessionModel: { name: "examinationSessionModel" },
      examSetupTypeModel,
    };

    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));

    const examScheduleRepo = await import(
      "../modules/examination/repository/examScheduleRepository.js"
    );

    await examScheduleRepo.getExamSchedules({
      examinationSessionId: 6,
      includeAll: true,
    });

    expect(findAllMock).toHaveBeenCalledTimes(1);
    const queryOpts = findAllMock.mock.calls[0][0];
    expect(queryOpts.where.examinationSessionId).toBe(6);
    expect(queryOpts.where.scheduledStatus).toBeUndefined();

    const sessionInclude = queryOpts.include.find(
      (inc) => inc.as === "examinationSession",
    );
    expect(sessionInclude).toBeDefined();

    const assessmentTypeInclude = sessionInclude.include.find(
      (inc) => inc.as === "assessmentType",
    );
    expect(assessmentTypeInclude).toBeDefined();
    expect(assessmentTypeInclude.attributes).not.toContain("examType");
    for (const attr of assessmentTypeInclude.attributes) {
      expect(examSetupTypeModel.rawAttributes[attr]).toBeDefined();
    }
  });

  test("controller forwards examinationSessionId, batchId, and includeAll while ignoring invalid numeric params", async () => {
    jest.resetModules();

    const serviceGetMock = jest.fn(async () => []);
    await jest.unstable_mockModule(
      "../modules/examination/services/examScheduleServices.js",
      () => ({
        getExamSchedules: serviceGetMock,
      }),
    );
    await jest.unstable_mockModule(
      "../modules/examination/services/teacherExamAssignmentServices.js",
      () => ({}),
    );
    await jest.unstable_mockModule(
      "../modules/examination/services/examStructureScheduleMappingServices.js",
      () => ({}),
    );

    const examScheduleController = await import(
      "../modules/examination/controllers/examScheduleController.js"
    );

    const createRes = () => ({
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    });

    const res1 = createRes();
    await examScheduleController.getExamSchedules(
      { query: { examinationSessionId: "6", batchId: "12", includeAll: "true" } },
      res1,
    );

    expect(serviceGetMock).toHaveBeenCalledWith({
      examinationSessionId: 6,
      batchId: 12,
      includeAll: true,
    });
    expect(res1.statusCode).toBe(200);

    serviceGetMock.mockClear();
    const res2 = createRes();
    await examScheduleController.getExamSchedules(
      { query: { examinationSessionId: "abc", term: "6xyz", includeAll: "false" } },
      res2,
    );

    expect(serviceGetMock).toHaveBeenCalledWith({});
    expect(res2.statusCode).toBe(200);
  });
});
