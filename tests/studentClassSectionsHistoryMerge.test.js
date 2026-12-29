import { jest } from "@jest/globals";

const mockStudentFindOne = jest.fn();
const mockStudentFindAll = jest.fn();
const mockStudentUpdate = jest.fn();
const mockCstFindByPk = jest.fn();
const mockCstFindAll = jest.fn();
const mockHistoryFindOne = jest.fn();
const mockHistoryFindAll = jest.fn();
const mockHistoryCreate = jest.fn();
const mockHistoryBulkCreate = jest.fn();
const mockHistoryUpdate = jest.fn();
const mockResultFindAll = jest.fn();
const mockInvoiceFindAll = jest.fn();

await jest.unstable_mockModule("../utility/scoped.js", () => ({
  buildScope: () => ({}),
  scoped: (m) => m,
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  studentModel: {
    findOne: mockStudentFindOne,
    findAll: mockStudentFindAll,
    update: mockStudentUpdate,
  },
  classSectionTermModel: {
    findByPk: mockCstFindByPk,
    findAll: mockCstFindAll,
  },
  classSectionModel: {},
  sessionModel: {},
  studentResultModel: { findAll: mockResultFindAll },
  studentFeeInvoiceModel: { findAll: mockInvoiceFindAll },
  studentClassSectionsHistoryModel: {
    findOne: mockHistoryFindOne,
    findAll: mockHistoryFindAll,
    create: mockHistoryCreate,
    bulkCreate: mockHistoryBulkCreate,
    update: mockHistoryUpdate,
  },
}));

const historyRepo = await import(
  "../modules/student/repository/studentClassSectionsHistoryRepository.js"
);
const promoteRepo = await import(
  "../modules/student/repository/studentPromoteRepository.js"
);

describe("Merged student_class_sections_history lifecycle", () => {
  const tx = { id: "tx-1" };

  beforeEach(() => {
    jest.clearAllMocks();
    mockStudentFindOne.mockResolvedValue({
      studentId: 101,
      universityId: 4,
      instituteId: 12,
      campusId: 2,
      batchId: 18,
      studyBatchId: 18,
    });
    mockStudentFindAll.mockResolvedValue([
      {
        studentId: 101,
        universityId: 4,
        instituteId: 12,
        campusId: 2,
        batchId: 18,
        studyBatchId: 18,
        classSectionTermId: 32,
        studentClassSectionTerm: {
          classSectionTermId: 32,
          classSectionsId: 226,
          term: 2,
        },
      },
    ]);
    mockCstFindByPk.mockResolvedValue({ term: 2 });
    mockCstFindAll.mockResolvedValue([{ classSectionTermId: 32, term: 2 }]);
    mockHistoryCreate.mockImplementation(async (row) => ({ id: 900, ...row }));
    mockHistoryBulkCreate.mockImplementation(async (rows) => rows);
    mockHistoryUpdate.mockResolvedValue([1]);
    mockResultFindAll.mockResolvedValue([]);
    mockInvoiceFindAll.mockResolvedValue([]);
  });

  it("enriches tenant/term context and updates existing current row on same-term reassignment", async () => {
    const existingUpdate = jest.fn(async (patch) => ({ id: 50, ...patch }));
    mockHistoryFindOne.mockResolvedValueOnce({
      id: 50,
      studentId: 101,
      currentTerm: 2,
      status: "current",
      update: existingUpdate,
    });

    await historyRepo.createHistory(
      {
        studentId: 101,
        classSectionsId: 255,
        classSectionTermId: 99,
        status: "current",
        createdBy: 7,
      },
      tx,
    );

    expect(existingUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        universityId: 4,
        instituteId: 12,
        campusId: 2,
        batchId: 18,
        classSectionsId: 255,
        classSectionTermId: 99,
        currentTerm: 2,
        updatedBy: 7,
      }),
      { transaction: tx },
    );
    expect(mockHistoryCreate).not.toHaveBeenCalled();
  });

  it("transitions old current row atomically with confirmed decision and creates clean next current row", async () => {
    const closeUpdate = jest.fn(async (patch) => ({ id: 50, ...patch }));
    mockHistoryFindOne.mockResolvedValueOnce({
      id: 50,
      studentId: 101,
      currentTerm: 2,
      status: "current",
      update: closeUpdate,
    });
    mockCstFindByPk.mockResolvedValueOnce({ term: 3 });

    const { previousRow, currentRow } = await historyRepo.transitionCurrentHistory(
      {
        studentId: 101,
        previousClassSectionsId: 226,
        previousClassSectionTermId: 32,
        previousCurrentTerm: 2,
        previousStatus: "passed",
        nextClassSectionsId: 253,
        nextClassSectionTermId: 97,
        nextCurrentTerm: 3,
        nextBatchId: 18,
        createdBy: 7,
        decision: {
          batchId: 18,
          currentTerm: 2,
          targetTerm: 3,
          targetClassSectionTermId: 97,
          decisionStatus: "CONFIRMED",
          decisionAction: "PROMOTE",
          isOverridden: false,
          confirmedBy: 7,
        },
      },
      tx,
    );

    expect(closeUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "passed",
        targetTerm: 3,
        targetClassSectionTermId: 97,
        decisionStatus: "CONFIRMED",
        decisionAction: "PROMOTE",
        updatedBy: 7,
      }),
      { transaction: tx },
    );
    expect(previousRow.status).toBe("passed");
    expect(mockHistoryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        universityId: 4,
        instituteId: 12,
        batchId: 18,
        studentId: 101,
        classSectionsId: 253,
        classSectionTermId: 97,
        currentTerm: 3,
        status: "current",
      }),
      { transaction: tx },
    );
    expect(currentRow.decisionStatus).toBeUndefined();
  });

  it("stages PROPOSED decision on current row and RESET clears only decision fields without deleting row", async () => {
    const stagedUpdate = jest.fn(async function (patch) {
      Object.assign(this, patch);
      return this;
    });
    const currentRowInstance = {
      id: 77,
      studentId: 101,
      batchId: 18,
      currentTerm: 2,
      status: "current",
      update: stagedUpdate,
      get: function () {
        return { ...this };
      },
    };
    mockHistoryFindOne.mockResolvedValueOnce(currentRowInstance);

    const saved = await promoteRepo.upsertPromotionDecisions(
      [
        {
          batchId: 18,
          studentId: 101,
          currentTerm: 2,
          targetTerm: 3,
          targetClassSectionTermId: 97,
          decisionStatus: "PROPOSED",
          decisionAction: "PROMOTE",
          decisionReason: "Manual override",
          userId: 7,
        },
      ],
      { transaction: tx },
    );

    expect(saved).toHaveLength(1);
    expect(saved[0].studentPromotionDecisionId).toBe(77);
    expect(stagedUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        decisionStatus: "PROPOSED",
        decisionAction: "PROMOTE",
        targetTerm: 3,
        targetClassSectionTermId: 97,
      }),
      { transaction: tx },
    );

    const resetCount = await promoteRepo.resetProposedDecisions(
      { batchId: 18, studentIds: [101] },
      { transaction: tx },
    );
    expect(resetCount).toBe(1);
    expect(mockHistoryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        decisionStatus: null,
        decisionAction: null,
        targetTerm: null,
        targetClassSectionTermId: null,
        isOverridden: false,
      }),
      expect.objectContaining({
        where: expect.objectContaining({
          decisionStatus: "PROPOSED",
          studyBatchId: 18,
        }),
        transaction: tx,
      }),
    );
  });

  it("derives decisions only from rows with decisionStatus and decisionAction in progression signals", async () => {
    mockHistoryFindAll.mockResolvedValueOnce([
      {
        id: 88,
        studentId: 101,
        batchId: 18,
        classSectionsId: 253,
        classSectionTermId: 97,
        currentTerm: 3,
        status: "current",
        decisionStatus: null,
        decisionAction: null,
        classSectionTerm: { classSectionTermId: 97, term: 3 },
      },
      {
        id: 77,
        studentId: 101,
        batchId: 18,
        classSectionsId: 226,
        classSectionTermId: 32,
        currentTerm: 2,
        targetTerm: 3,
        targetClassSectionTermId: 97,
        status: "passed",
        decisionStatus: "CONFIRMED",
        decisionAction: "PROMOTE",
        isOverridden: false,
        classSectionTerm: { classSectionTermId: 32, term: 2 },
      },
    ]);

    const signals = await promoteRepo.fetchStudentProgressionSignals([101]);
    expect(signals.histories).toHaveLength(2);
    expect(signals.decisions).toHaveLength(1);
    expect(signals.decisions[0]).toMatchObject({
      studentPromotionDecisionId: 77,
      currentTerm: 2,
      targetTerm: 3,
      decisionStatus: "CONFIRMED",
      decisionAction: "PROMOTE",
    });
  });

  it("enriches bulkCreateHistory entries with tenant context and currentTerm", async () => {
    await historyRepo.bulkCreateHistory(
      [
        {
          studentId: 101,
          classSectionsId: 226,
          classSectionTermId: 32,
          status: "current",
          createdBy: 7,
        },
      ],
      tx,
    );

    expect(mockHistoryBulkCreate).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          studentId: 101,
          universityId: 4,
          instituteId: 12,
          campusId: 2,
          batchId: 18,
          studyBatchId: 18,
          currentTerm: 2,
          status: "current",
        }),
      ],
      { transaction: tx, individualHooks: true },
    );
  });

  it("preserves admission batchId and updates studyBatchId when retaining into next batch", async () => {
    const closeUpdate = jest.fn(async (patch) => ({ id: 60, ...patch }));
    mockHistoryFindOne.mockResolvedValueOnce({
      id: 60,
      studentId: 101,
      batchId: 18,
      studyBatchId: 18,
      currentTerm: 2,
      status: "current",
      update: closeUpdate,
    });
    mockCstFindByPk.mockResolvedValueOnce({ term: 1 });

    const { previousRow, currentRow } = await historyRepo.transitionCurrentHistory(
      {
        studentId: 101,
        previousClassSectionsId: 226,
        previousClassSectionTermId: 32,
        previousCurrentTerm: 2,
        previousStatus: "failed",
        nextClassSectionsId: 310,
        nextClassSectionTermId: 150,
        nextCurrentTerm: 1,
        nextBatchId: 18,
        nextStudyBatchId: 19,
        createdBy: 7,
        decision: {
          batchId: 18,
          studyBatchId: 18,
          currentTerm: 2,
          targetTerm: 1,
          targetClassSectionTermId: 150,
          decisionStatus: "CONFIRMED",
          decisionAction: "RETAIN",
          isOverridden: true,
          decisionReason: "Year-end fail",
          confirmedBy: 7,
        },
      },
      tx,
    );

    expect(previousRow.status).toBe("failed");
    expect(closeUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        decisionStatus: "CONFIRMED",
        decisionAction: "RETAIN",
        targetTerm: 1,
        targetClassSectionTermId: 150,
      }),
      { transaction: tx },
    );
    expect(mockHistoryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        batchId: 18,
        studyBatchId: 19,
        classSectionsId: 310,
        classSectionTermId: 150,
        currentTerm: 1,
        status: "current",
      }),
      { transaction: tx },
    );
    expect(currentRow.studyBatchId).toBe(19);
  });
});
