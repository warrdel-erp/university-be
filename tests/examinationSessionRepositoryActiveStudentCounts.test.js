import { jest } from "@jest/globals";

describe("examinationSessionRepository active student counts", () => {
  test("findStudentCountsBySessionIds aggregates active vs total rows and feeds getDashboardOverviewStats", async () => {
    jest.resetModules();

    const mockedModels = {
      examinationSessionModel: {
        findAll: jest.fn(async () => [{ examinationSessionId: 16 }]),
      },
      examinationSessionTermModel: {
        findAll: jest.fn(async () => [
          { examinationSessionId: 16, courseId: 34, sessionId: 17, batchId: 12, term: 1 },
        ]),
      },
      examScheduleModel: {
        findAll: jest.fn(async () => []),
      },
      examinationSessionStudentModel: {
        findAll: jest.fn(async () => [
          { examinationSessionId: 16, examinationSessionTermId: 17, isActive: 1, cnt: 10 },
          { examinationSessionId: 16, examinationSessionTermId: 17, isActive: 0, cnt: 101 },
        ]),
      },
      answerSheetQrModel: { count: jest.fn(async () => 0) },
      studentResultModel: { count: jest.fn(async () => 0) },
      examRoomMaterialBundleModel: { count: jest.fn(async () => 0) },
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));
    await jest.unstable_mockModule(
      "../modules/student/repository/studentCountRepository.js",
      () => ({
        countTermCohortStudents: jest.fn(async () => 111),
        expandClassSectionTermIdsByTerms: jest.fn(async () => ({
          classSectionTermIds: [],
        })),
      }),
    );

    const repo = await import(
      "../modules/examination/repository/examinationSessionRepository.js"
    );

    const map = await repo.findStudentCountsBySessionIds([16]);
    const entry = map.get(16);
    expect(entry.totalRows).toBe(111);
    expect(entry.activeTotal).toBe(10);
    expect(entry.activeByTermId.get(17)).toBe(10);

    const dashboardStats = await repo.getDashboardOverviewStats({
      today: "2026-12-31",
    });
    expect(dashboardStats.totalStudents).toBe(10);
  });
});
