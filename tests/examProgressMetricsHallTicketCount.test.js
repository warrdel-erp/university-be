import { jest } from "@jest/globals";

const mockRepo = {
  getExaminationSessionById: jest.fn(),
  findSchedulesForSkuStats: jest.fn(),
  findExaminationSessionAssessmentTypeById: jest.fn(),
  findExaminationSessionTerms: jest.fn(),
  countRoomBundleReadyByExamScheduleIds: jest.fn(),
  countAnswerSheetStatsByExamScheduleIds: jest.fn(),
  countStudentsAndHallTicketsForScheduleSessionIds: jest.fn(),
  countDistinctSeatedStudentsByExamScheduleIds: jest.fn(),
};

await jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionRepository.js",
  () => mockRepo,
);

const { getProgressMetrics } = await import(
  "../modules/examination/services/examinationSessionServices.js"
);

describe("examinationSessionServices.getProgressMetrics - distinct student hall ticket count", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRepo.getExaminationSessionById.mockResolvedValue({
      examinationSessionId: 6,
      status: "Draft",
    });
    mockRepo.findExaminationSessionAssessmentTypeById.mockResolvedValue({
      examinationSessionId: 6,
      status: "Draft",
      assessmentTypeId: null,
    });
    mockRepo.findExaminationSessionTerms.mockResolvedValue([]);
    mockRepo.countRoomBundleReadyByExamScheduleIds.mockResolvedValue(new Map());
    mockRepo.countAnswerSheetStatsByExamScheduleIds.mockResolvedValue(new Map());
  });

  test("returns distinct student count (111) instead of summing seats across 8 schedules (888)", async () => {
    const schedules = Array.from({ length: 8 }, (_, idx) => ({
      examScheduleId: 100 + idx,
      sessionId: 10,
      batch: { sessionId: 10 },
    }));
    mockRepo.findSchedulesForSkuStats.mockResolvedValue(schedules);
    mockRepo.countStudentsAndHallTicketsForScheduleSessionIds.mockResolvedValue({
      students: 111,
      hallTicketsGenerated: 20,
      hallTicketsPublished: 15,
      hallTicketsIssued: 12,
    });

    const result = await getProgressMetrics(6);

    expect(
      mockRepo.countStudentsAndHallTicketsForScheduleSessionIds,
    ).toHaveBeenCalledWith(6, [10]);
    expect(
      mockRepo.countDistinctSeatedStudentsByExamScheduleIds,
    ).not.toHaveBeenCalled();
    expect(result.operations.hallTickets).toEqual({
      percentage: 11,
      generated: 12,
      students: 111,
    });
  });

  test("falls back to distinct seated students when eligibility and session student counts are zero", async () => {
    mockRepo.findSchedulesForSkuStats.mockResolvedValue([
      { examScheduleId: 201, sessionId: null, batch: null },
      { examScheduleId: 202, sessionId: null, batch: null },
    ]);
    mockRepo.countStudentsAndHallTicketsForScheduleSessionIds.mockResolvedValue({
      students: 0,
      hallTicketsGenerated: 0,
      hallTicketsPublished: 0,
      hallTicketsIssued: 0,
    });
    mockRepo.countDistinctSeatedStudentsByExamScheduleIds.mockResolvedValue(45);

    const result = await getProgressMetrics(6);

    expect(
      mockRepo.countDistinctSeatedStudentsByExamScheduleIds,
    ).toHaveBeenCalledWith([201, 202]);
    expect(result.operations.hallTickets).toEqual({
      percentage: 0,
      generated: 0,
      students: 45,
    });
  });
});
