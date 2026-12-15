import {
  libraryBookInventoryModel,
  libraryBookIssueInventoryItemModel,
  studentDeactiveFinanceAdjustmentLineModel,
  studentDeactiveFinanceSettlementModel,
  studentDeactiveRequestApprovalModel,
  studentDeactiveRequestModel,
  studentPenaltyModel,
} from "../models/index.js";

describe("Student Deactivation, Penalties & Finance Settlement Models", () => {
  test("use `id` primary key and standard tenant scopeConfig", () => {
    expect(studentDeactiveRequestModel.primaryKeyAttribute).toBe("id");
    expect(studentDeactiveRequestModel.scopeConfig).toEqual({
      university: true,
      institute: true,
      academicYear: false,
    });

    expect(studentDeactiveRequestApprovalModel.primaryKeyAttribute).toBe("id");
    expect(studentDeactiveRequestApprovalModel.scopeConfig).toEqual({
      university: true,
      institute: true,
      academicYear: false,
    });

    expect(studentPenaltyModel.primaryKeyAttribute).toBe("id");
    expect(studentPenaltyModel.scopeConfig).toEqual({
      university: true,
      institute: true,
      academicYear: false,
    });

    expect(studentDeactiveFinanceSettlementModel.primaryKeyAttribute).toBe("id");
    expect(studentDeactiveFinanceSettlementModel.scopeConfig).toEqual({
      university: true,
      institute: true,
      academicYear: false,
    });

    expect(studentDeactiveFinanceAdjustmentLineModel.primaryKeyAttribute).toBe("id");
    expect(studentDeactiveFinanceAdjustmentLineModel.scopeConfig).toEqual({
      university: false,
      institute: false,
      academicYear: false,
    });
  });

  test("register expected associations", () => {
    expect(Object.keys(studentDeactiveRequestModel.associations)).toEqual(
      expect.arrayContaining([
        "approvals",
        "penalties",
        "financeSettlement",
        "student",
        "university",
        "institute",
        "campus",
        "requester",
        "creator",
        "updater",
      ])
    );

    expect(Object.keys(studentDeactiveRequestApprovalModel.associations)).toEqual(
      expect.arrayContaining([
        "deactiveRequest",
        "penalties",
        "financeSettlement",
        "student",
        "university",
        "institute",
        "campus",
        "actionUser",
        "creator",
        "updater",
      ])
    );

    expect(Object.keys(studentPenaltyModel.associations)).toEqual(
      expect.arrayContaining([
        "deactiveRequest",
        "approval",
        "student",
        "libraryIssueItem",
        "inventoryCopy",
        "proposer",
        "decider",
      ])
    );

    expect(Object.keys(studentDeactiveFinanceSettlementModel.associations)).toEqual(
      expect.arrayContaining([
        "deactiveRequest",
        "approval",
        "student",
        "feePolicy",
        "adjustmentLines",
        "submitter",
        "refundRecorder",
      ])
    );
  });

  test("validate valid request, approval (ON_HOLD), penalty, settlement, and library statuses", async () => {
    const requestInstance = studentDeactiveRequestModel.build({
      universityId: 1,
      instituteId: 1,
      campusId: 1,
      studentId: 42,
      actionType: "WITHDRAW",
      fromStatus: "active",
      toStatus: "Left Student",
      reason: "Personal reasons",
      requestDate: "2026-12-10",
      effectiveDate: "2026-12-15",
      referenceDateType: "LAST_ATTENDANCE_DATE",
      referenceDate: "2026-12-09",
      requestedBy: 10,
      createdBy: 10,
    });

    await expect(requestInstance.validate()).resolves.toBeDefined();
    expect(requestInstance.overallStatus).toBe("PENDING");
    expect(requestInstance.impactAcknowledged).toBe(false);

    const approvalInstance = studentDeactiveRequestApprovalModel.build({
      studentDeactiveRequestId: 1,
      universityId: 1,
      instituteId: 1,
      campusId: 1,
      studentId: 42,
      department: "LIBRARY",
      status: "ON_HOLD",
      nocNumber: "NOC-LIB-000001",
      createdBy: 10,
    });

    await expect(approvalInstance.validate()).resolves.toBeDefined();
    expect(approvalInstance.status).toBe("ON_HOLD");
    expect(approvalInstance.pendingCount).toBe(0);

    const penaltyInstance = studentPenaltyModel.build({
      penaltyRef: "PN-001",
      universityId: 1,
      instituteId: 1,
      campusId: 1,
      studentId: 42,
      studentDeactiveRequestId: 1,
      approvalId: 1,
      department: "LIBRARY",
      penaltyType: "Damaged book",
      proposedAmount: 500,
      reason: "Torn cover",
      proposedBy: 10,
      createdBy: 10,
    });

    await expect(penaltyInstance.validate()).resolves.toBeDefined();
    expect(penaltyInstance.status).toBe("PENDING");

    const settlementInstance = studentDeactiveFinanceSettlementModel.build({
      studentDeactiveRequestId: 1,
      approvalId: 2,
      universityId: 1,
      instituteId: 1,
      studentId: 42,
      createdBy: 10,
    });

    await expect(settlementInstance.validate()).resolves.toBeDefined();
    expect(settlementInstance.executionStatus).toBe("PROVISIONAL");
    expect(settlementInstance.settlementOutcome).toBe("NIL");
    expect(settlementInstance.releaseDeposit).toBe(true);

    const lostCopy = libraryBookInventoryModel.build({
      libraryBookId: 1,
      accessionNumber: "ACC-999",
      status: "lost",
    });
    await expect(lostCopy.validate()).resolves.toBeDefined();

    const issueItem = libraryBookIssueInventoryItemModel.build({
      libraryIssueBookTransactionId: 1,
      inventoryId: 1,
      returnCondition: "DAMAGED",
      returnRemarks: "Pages torn",
    });
    await expect(issueItem.validate()).resolves.toBeDefined();
  });
});
