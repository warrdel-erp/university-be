import { jest } from "@jest/globals";

const modelMocks = {
  studentResultModel: { findAll: jest.fn(async () => []) },
  studentResultItemModel: { findAll: jest.fn(async () => []) },
  subjectZScoreCalculationModel: { findAll: jest.fn(async () => []) },
  examSessionAnswerSheetModel: { findAll: jest.fn(async () => []) },
  studentHallTicketModel: { findAll: jest.fn(async () => []) },
  examScheduleModel: { findAll: jest.fn(async () => []) },
  examinationSessionStudentModel: {
    findAll: jest.fn(async () => []),
    destroy: jest.fn(async () => 0),
  },
  examinationSessionSlotModel: {
    findAll: jest.fn(async () => []),
    destroy: jest.fn(async () => 0),
  },
  examinationSessionTermModel: {
    destroy: jest.fn(async () => 0),
  },
  examInvigilatorAssignmentModel: { findAll: jest.fn(async () => []) },
  examRoomMaterialBundleModel: { findAll: jest.fn(async () => []) },
  examinationSessionModel: { destroy: jest.fn(async () => 1) },
};

jest.unstable_mockModule("../utility/scoped.js", () => ({
  scoped: (m) => m,
  buildScope: () => ({}),
}));

jest.unstable_mockModule("../models/index.js", () => ({
  ...modelMocks,
  default: modelMocks,
}));

jest.unstable_mockModule("../utility/roomCapacity.js", () => ({
  getAllocatedCapacityByExamScheduleIds: jest.fn(async () => new Map()),
}));

jest.unstable_mockModule("../utility/studentCount.js", () => ({
  lookupStudentCount: () => 0,
  buildTermCohortGroupKey: () => "",
}));

jest.unstable_mockModule("../modules/student/repository/studentCountRepository.js", () => ({
  countTermCohortStudents: jest.fn(async () => 0),
}));

jest.unstable_mockModule("../modules/academics/repository/curriculumBatchTermRepository.js", () => ({
  curriculumBatchTermScheduleInclude: [],
}));

jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
  resolveActiveAcademicYearContext: jest.fn(async () => ({ academicYearId: 1 })),
}));

const repo = await import(
  "../modules/examination/repository/examinationSessionRepository.js"
);

describe("examinationSessionRepository deletion blockers & draft cleanup", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const m of Object.values(modelMocks)) {
      if (m.findAll) m.findAll.mockResolvedValue([]);
      if (m.destroy) m.destroy.mockResolvedValue(0);
    }
  });

  test("returns null when a session has no operational blockers", async () => {
    const blocker = await repo.findSessionDeletionBlocker(15);
    expect(blocker).toBeNull();
  });

  test("prioritizes student results over exam schedules when multiple blockers exist", async () => {
    modelMocks.studentResultModel.findAll.mockResolvedValueOnce([
      { examinationSessionId: 15 },
    ]);
    modelMocks.examScheduleModel.findAll.mockResolvedValueOnce([
      { examinationSessionId: 15 },
    ]);

    const blocker = await repo.findSessionDeletionBlocker(15);
    expect(blocker).toBe("student results");
  });

  test("detects slot-linked invigilator assignments and material bundles", async () => {
    modelMocks.examinationSessionSlotModel.findAll.mockResolvedValueOnce([
      { examinationSessionSlotId: 501, examinationSessionId: 21 },
      { examinationSessionSlotId: 502, examinationSessionId: 22 },
    ]);
    modelMocks.examInvigilatorAssignmentModel.findAll.mockResolvedValueOnce([
      { examinationSessionSlotId: 501 },
    ]);
    modelMocks.examRoomMaterialBundleModel.findAll.mockResolvedValueOnce([
      { examinationSessionSlotId: 502 },
    ]);

    const map = await repo.findDeletionBlockersBySessionIds([21, 22, 23]);
    expect(map.get(21)).toBe("invigilator assignments");
    expect(map.get(22)).toBe("exam room material bundles");
    expect(map.has(23)).toBe(false);
  });

  test("detects eligibility approvals, blocks, or temporary roll number assignments", async () => {
    modelMocks.examinationSessionStudentModel.findAll.mockResolvedValueOnce([
      { examinationSessionId: 30 },
    ]);

    const blocker = await repo.findSessionDeletionBlocker(30);
    expect(blocker).toBe("eligibility approvals or temporary roll numbers");
  });

  test("deleteDraftSessionSetupRecords removes unscheduled exam schedules, eligibility, terms, and slots inside transaction", async () => {
    const tx = { id: "tx-clean" };
    modelMocks.examScheduleModel.destroy = jest.fn(async () => 2);
    await repo.deleteDraftSessionSetupRecords(44, { transaction: tx });

    expect(modelMocks.examScheduleModel.destroy).toHaveBeenCalledWith({
      where: {
        examinationSessionId: 44,
        scheduledStatus: "unscheduled",
      },
      transaction: tx,
      individualHooks: true,
    });
    expect(modelMocks.examinationSessionStudentModel.destroy).toHaveBeenCalledWith({
      where: { examinationSessionId: 44 },
      transaction: tx,
      individualHooks: true,
    });
    expect(modelMocks.examinationSessionTermModel.destroy).toHaveBeenCalledWith({
      where: { examinationSessionId: 44 },
      transaction: tx,
      individualHooks: true,
    });
    expect(modelMocks.examinationSessionSlotModel.destroy).toHaveBeenCalledWith({
      where: { examinationSessionId: 44 },
      transaction: tx,
      individualHooks: true,
    });
  });

  test("findDeletionBlockersBySessionIds excludes unscheduled schedules via where clause", async () => {
    await repo.findSessionDeletionBlocker(55);

    const examScheduleCall = modelMocks.examScheduleModel.findAll.mock.calls[0][0];
    expect(examScheduleCall.where.examinationSessionId).toBeTruthy();
    const orSym = Object.getOwnPropertySymbols(examScheduleCall.where)[0];
    expect(examScheduleCall.where[orSym]).toBeDefined();
  });
});
