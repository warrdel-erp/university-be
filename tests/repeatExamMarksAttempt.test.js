import { jest } from "@jest/globals";

const mockSessionFindByPk = jest.fn();
const mockSubjectFindByPk = jest.fn();
const mockCstmFindOne = jest.fn();
const mockApsmFindOne = jest.fn();
const mockResultItemFindOne = jest.fn();
const mockResultItemCreate = jest.fn();
const mockResultItemUpdate = jest.fn();
const mockStudentFindByPk = jest.fn();

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_event, fn) => fn({ transaction: { id: "tx-exam" } }),
}));

await jest.unstable_mockModule("../utility/scoped.js", () => ({
  buildScope: () => ({}),
  scoped: (m) => m,
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  examinationSessionModel: { findByPk: mockSessionFindByPk },
  subjectModel: { findByPk: mockSubjectFindByPk },
  curriculumSubjectTermMappingModel: { findOne: mockCstmFindOne },
  assessmentPlanSubjectMappingModel: { findOne: mockApsmFindOne },
  assessmentPlanComponentModel: { findOne: jest.fn() },
  assessmentPlanModel: {},
  examSetupTypeModel: {},
  studentModel: { findByPk: mockStudentFindByPk },
  studentResultItemModel: {
    findOne: mockResultItemFindOne,
    create: mockResultItemCreate,
    update: mockResultItemUpdate,
  },
}));

const { saveExaminationSessionSubjectMarks } = await import(
  "../modules/examination/services/examinationSessionServices.js"
);

describe("Repeat attempt marks entry in examinationSessionServices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSessionFindByPk.mockResolvedValue({
      examinationSessionId: 20,
      assessmentTypeId: 3,
      universityId: 4,
      instituteId: 12,
    });
    mockSubjectFindByPk.mockResolvedValue({ subjectId: 55, term: 2 });
    mockCstmFindOne.mockResolvedValue({ curriculumSubjectTermMappingId: 90, term: 2 });
    mockApsmFindOne.mockResolvedValue({
      assessmentPlan: {
        components: [{ assessmentPlanComponentId: 7, examSetupTypeId: 3, weightagePercentage: 100 }],
      },
    });
    mockStudentFindByPk.mockResolvedValue({
      studentId: 101,
      universityId: 4,
      instituteId: 12,
    });
  });

  it("creates attempt 2 for a new examinationSessionId even when prior session marks are SUBMITTED", async () => {
    // 1st findOne (scoped to examinationSessionId: 20) -> null
    // 2nd findOne (latest attempt across sessions for student+cstm+component) -> attempt 1
    mockResultItemFindOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ attempt: 1 });
    mockResultItemCreate.mockResolvedValueOnce({ studentResultItemId: 502 });

    const res = await saveExaminationSessionSubjectMarks({
      examinationSessionId: 20,
      subjectId: 55,
      status: "SUBMITTED",
      marks: [{ studentId: 101, obtainedMarks: 78 }],
    });

    expect(mockResultItemFindOne).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          studentId: 101,
          curriculumSubjectTermMappingId: 90,
          assessmentPlanComponentId: 7,
          examinationSessionId: 20,
        }),
      }),
    );
    expect(mockResultItemCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 101,
        curriculumSubjectTermMappingId: 90,
        assessmentPlanComponentId: 7,
        examinationSessionId: 20,
        obtainedMarks: 78,
        status: "SUBMITTED",
        attempt: 2,
      }),
      expect.anything(),
    );
    expect(res.marks[0]).toMatchObject({
      studentResultItemId: 502,
      obtainedMarks: 78,
      status: "SUBMITTED",
      action: "CREATED",
    });
  });

  it("still blocks modifying SUBMITTED marks within the same examinationSessionId", async () => {
    mockResultItemFindOne.mockResolvedValueOnce({
      studentResultItemId: 501,
      studentId: 101,
      maximumMarks: 100,
      obtainedMarks: 22,
      status: "SUBMITTED",
      examinationSessionId: 10,
      attempt: 1,
    });

    await expect(
      saveExaminationSessionSubjectMarks({
        examinationSessionId: 10,
        subjectId: 55,
        status: "SUBMITTED",
        marks: [{ studentId: 101, obtainedMarks: 80 }],
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("already SUBMITTED and locked"),
    });
  });
});
