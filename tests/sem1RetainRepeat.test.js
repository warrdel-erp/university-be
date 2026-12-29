import { jest } from "@jest/globals";

const mockGetStudentForPromate = jest.fn();
const mockPromoteStudentRepo = jest.fn();
const mockTransitionCurrentHistory = jest.fn();
const mockFindClassSectionTermById = jest.fn();
const mockGetCourseByCourseId = jest.fn();

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_event, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

await jest.unstable_mockModule("../modules/student/repository/studentRepository.js", () => ({
  getStudentForPromate: mockGetStudentForPromate,
  promoteStudent: mockPromoteStudentRepo,
}));

await jest.unstable_mockModule(
  "../modules/student/repository/studentClassSectionsHistoryRepository.js",
  () => ({
    transitionCurrentHistory: mockTransitionCurrentHistory,
  }),
);

await jest.unstable_mockModule(
  "../modules/student/repository/classSectionTermRepository.js",
  () => ({
    findClassSectionTermById: mockFindClassSectionTermById,
  }),
);

await jest.unstable_mockModule("../modules/academics/repository/courseRepository.js", () => ({
  getCourseByCourseId: mockGetCourseByCourseId,
  getCourseByName: jest.fn(),
  getClassByName: jest.fn(),
}));

await jest.unstable_mockModule(
  "../modules/timetable/repository/timeTablecreateRepository.js",
  () => ({}),
);

await jest.unstable_mockModule("../modules/iam/services/userServices.js", () => ({
  studentRegister: jest.fn(),
}));

const { promoteStudent } = await import("../modules/student/services/studentService.js");

describe("studentService.promoteStudent mid-year Sem 1 RETAIN repeat transition", () => {
  const tx = { id: "tx-sem1-retain" };

  beforeEach(() => {
    jest.clearAllMocks();

    mockGetStudentForPromate.mockResolvedValue({
      studentId: 2185,
      instituteId: 12,
      courseId: 34,
      batchId: 12,
      studyBatchId: 12,
      sessionId: 17,
      classSectionTermId: 69,
      studentClassSectionTerm: {
        classSectionTermId: 69,
        classSectionsId: 239,
        term: 1,
        classSection: {
          classSectionsId: 239,
          batchId: 12,
          academicYearId: 60,
          section: "A",
          specializationId: null,
        },
      },
    });

    mockFindClassSectionTermById.mockResolvedValue({
      classSectionTermId: 201,
      classSectionsId: 310,
      term: 1,
      classSection: {
        classSectionsId: 310,
        instituteId: 12,
        courseId: 34,
        batchId: 17,
        sessionId: 22,
        academicYearId: 61,
        specializationId: null,
        year: 1,
        activeYear: "2027-2028",
      },
    });

    mockGetCourseByCourseId.mockResolvedValue({
      courseId: 34,
      courseDuration: 5,
      totalTerms: 10,
      termType: "Sem",
    });

    mockPromoteStudentRepo.mockResolvedValue({ studentId: 2185, studyBatchId: 17, classSectionTermId: 201 });
    mockTransitionCurrentHistory.mockResolvedValue({ previousRow: {}, currentRow: {} });
  });

  it("marks Sem 1 history failed and transfers studyBatchId to junior batch Sem 1 when isYearRepeat is true", async () => {
    const res = await promoteStudent({
      studentId: 2185,
      classSectionTermId: 201,
      isYearRepeat: true,
      previousHistoryStatus: "failed",
      createdBy: 9,
      transaction: tx,
      decision: {
        batchId: 12,
        studyBatchId: 12,
        currentTerm: 1,
        targetTerm: 1,
        targetClassSectionTermId: 201,
        decisionStatus: "CONFIRMED",
        decisionAction: "RETAIN",
        decisionReason: "Failed Sem 1",
      },
    });

    expect(mockPromoteStudentRepo).toHaveBeenCalledWith(
      2185,
      {
        classSectionTermId: 201,
        sessionId: 22,
        studyBatchId: 17,
      },
      tx,
    );
    expect(mockTransitionCurrentHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 2185,
        previousClassSectionsId: 239,
        previousClassSectionTermId: 69,
        previousCurrentTerm: 1,
        previousStatus: "failed",
        nextClassSectionsId: 310,
        nextClassSectionTermId: 201,
        nextCurrentTerm: 1,
        nextBatchId: 12,
        nextStudyBatchId: 17,
        createdBy: 9,
        decision: expect.objectContaining({
          decisionAction: "RETAIN",
          decisionStatus: "CONFIRMED",
          targetTerm: 1,
          targetClassSectionTermId: 201,
        }),
      }),
      tx,
    );
    expect(res.promotion.current).toMatchObject({
      batchId: 12,
      studyBatchId: 17,
      classSectionTermId: 201,
    });
  });

  it("still rejects moving Sem 1 -> Sem 1 when isYearRepeat is not set", async () => {
    await expect(
      promoteStudent({
        studentId: 2185,
        classSectionTermId: 201,
        createdBy: 9,
        transaction: tx,
      }),
    ).rejects.toThrow("Target classSectionTermId must be the next term after the student's current term");
    expect(mockPromoteStudentRepo).not.toHaveBeenCalled();
  });

  it("allows cross-batch Sem 1 RETAIN even when junior batch shares academicYearId (batchId differs)", async () => {
    mockFindClassSectionTermById.mockResolvedValueOnce({
      classSectionTermId: 201,
      classSectionsId: 310,
      term: 1,
      classSection: {
        classSectionsId: 310,
        instituteId: 12,
        courseId: 34,
        batchId: 17,
        sessionId: 17,
        academicYearId: 60,
        specializationId: null,
        year: 1,
        activeYear: "2026-2027",
      },
    });

    const res = await promoteStudent({
      studentId: 2185,
      classSectionTermId: 201,
      isYearRepeat: true,
      previousHistoryStatus: "failed",
      createdBy: 9,
      transaction: tx,
    });

    expect(mockPromoteStudentRepo).toHaveBeenCalledWith(
      2185,
      {
        classSectionTermId: 201,
        sessionId: 17,
        studyBatchId: 17,
      },
      tx,
    );
    expect(res.promotion.current.studyBatchId).toBe(17);
  });
});
