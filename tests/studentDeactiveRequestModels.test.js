import {
  libraryBookInventoryModel,
  libraryBookIssueInventoryItemModel,
  studentDeactiveFinanceAdjustmentLineModel,
  studentDeactiveFinanceSettlementModel,
  studentDeactiveRequestApprovalModel,
  studentDeactiveRequestModel,
  studentFeeInvoiceModel,
  studentPenaltyModel,
} from "../models/index.js";
import { parseJsonColumnValue } from "../utility/jsonColumn.js";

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
        "finalDemandInvoice",
      ])
    );

    expect(Object.keys(studentFeeInvoiceModel.associations)).toEqual(
      expect.arrayContaining(["deactiveRequest", "demandSettlement"])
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
      finalDemandInvoiceId: 901,
      createdBy: 10,
    });

    await expect(settlementInstance.validate()).resolves.toBeDefined();
    expect(settlementInstance.executionStatus).toBe("PROVISIONAL");
    expect(settlementInstance.settlementOutcome).toBe("NIL");
    expect(settlementInstance.releaseDeposit).toBe(true);
    expect(settlementInstance.finalDemandInvoiceId).toBe(901);

    const demandInvoice = studentFeeInvoiceModel.build({
      universityId: 1,
      instituteId: 1,
      studentId: 42,
      createDate: "2026-12-16",
      total: 1500,
      status: "generated",
      isDemand: true,
      paymentStatus: "unpaid",
      studentDeactiveRequestId: 1,
    });
    await expect(demandInvoice.validate()).resolves.toBeDefined();
    expect(demandInvoice.isDemand).toBe(true);

    const settledInvoice = studentFeeInvoiceModel.build({
      universityId: 1,
      instituteId: 1,
      studentId: 42,
      createDate: "2026-08-01",
      total: 10000,
      status: "generated",
      isDemand: false,
      paymentStatus: "settled",
      studentDeactiveRequestId: 1,
    });
    await expect(settledInvoice.validate()).resolves.toBeDefined();
    expect(settledInvoice.paymentStatus).toBe("settled");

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

  test("normalizes stringified and double-encoded JSON fields via get() and set()", () => {
    const rawFinalDecision = JSON.stringify({
      finalDecision: { decision: "APPROVED", decidedBy: 46 },
    });
    const doubleEncodedDocs = JSON.stringify(
      JSON.stringify([{ fileName: "clearance.pdf", s3Key: "docs/clearance.pdf" }]),
    );

    const reqFromDb = studentDeactiveRequestModel.build(
      {
        universityId: 1,
        instituteId: 1,
        studentId: 42,
        actionType: "WITHDRAW",
        fromStatus: "active",
        toStatus: "Left Student",
        reason: "Transfer",
        requestDate: "2026-12-10",
        effectiveDate: "2026-12-15",
        requestedBy: 10,
        createdBy: 10,
        additionalDetails: rawFinalDecision,
        supportingDocuments: doubleEncodedDocs,
      },
      { isNewRecord: false, raw: true },
    );

    expect(reqFromDb.additionalDetails).toEqual({
      finalDecision: { decision: "APPROVED", decidedBy: 46 },
    });
    expect(reqFromDb.supportingDocuments).toEqual([
      { fileName: "clearance.pdf", s3Key: "docs/clearance.pdf" },
    ]);
    expect(reqFromDb.get({ plain: true }).additionalDetails).toEqual({
      finalDecision: { decision: "APPROVED", decidedBy: 46 },
    });

    const reqOnSet = studentDeactiveRequestModel.build({
      universityId: 1,
      instituteId: 1,
      studentId: 42,
      actionType: "WITHDRAW",
      fromStatus: "active",
      toStatus: "Left Student",
      reason: "Transfer",
      requestDate: "2026-12-10",
      effectiveDate: "2026-12-15",
      requestedBy: 10,
      createdBy: 10,
      additionalDetails: rawFinalDecision,
      supportingDocuments: "not-valid-json",
    });

    expect(reqOnSet.getDataValue("additionalDetails")).toEqual({
      finalDecision: { decision: "APPROVED", decidedBy: 46 },
    });
    expect(reqOnSet.getDataValue("supportingDocuments")).toBe("not-valid-json");

    const approvalFromDb = studentDeactiveRequestApprovalModel.build(
      {
        studentDeactiveRequestId: 1,
        universityId: 1,
        instituteId: 1,
        studentId: 42,
        department: "LIBRARY",
        createdBy: 10,
        cycleSnapshotJson: JSON.stringify({ activeBooksCount: 1, books: [] }),
        settlementDataJson: JSON.stringify(JSON.stringify({ outcome: "NIL" })),
      },
      { isNewRecord: false, raw: true },
    );

    expect(approvalFromDb.cycleSnapshotJson).toEqual({
      activeBooksCount: 1,
      books: [],
    });
    expect(approvalFromDb.settlementDataJson).toEqual({ outcome: "NIL" });

    const penaltyFromDb = studentPenaltyModel.build(
      {
        penaltyRef: "PN-001",
        universityId: 1,
        instituteId: 1,
        studentId: 42,
        studentDeactiveRequestId: 1,
        approvalId: 1,
        department: "LIBRARY",
        penaltyType: "Lost book",
        proposedAmount: 500,
        reason: "Lost",
        proposedBy: 10,
        createdBy: 10,
        supportingEvidence: JSON.stringify([{ fileName: "proof.png" }]),
      },
      { isNewRecord: false, raw: true },
    );

    expect(penaltyFromDb.supportingEvidence).toEqual([{ fileName: "proof.png" }]);
  });

  test("parseJsonColumnValue handles null, empty, plain string, and nested JSON strings safely", () => {
    expect(parseJsonColumnValue(null)).toBeNull();
    expect(parseJsonColumnValue(undefined)).toBeUndefined();
    expect(parseJsonColumnValue("")).toBe("");
    expect(parseJsonColumnValue("   ")).toBe("   ");
    expect(parseJsonColumnValue('""')).toBe("");
    expect(parseJsonColumnValue('"hello"')).toBe("hello");
    expect(parseJsonColumnValue("plain-text")).toBe("plain-text");
    expect(parseJsonColumnValue('  {"a":1}  ')).toEqual({ a: 1 });
    expect(parseJsonColumnValue({ already: "object" })).toEqual({
      already: "object",
    });
  });
});
