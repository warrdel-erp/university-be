import { v4 as uuidv4 } from "uuid";
import * as repo from "../repository/studentDeactiveRequestRepository.js";
import * as feeTypeCatalogRepo from "../../finance/repository/feeTypeCatalogRepository.js";
import { evaluateStudentRefundPolicyAdjustments } from "../../finance/services/refundFeePolicyService.js";
import { executeStudentFeePaymentInTx } from "../../finance/services/studentFeePaymentServices.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import {
  decimalAdd,
  decimalSubtract,
  decimalSum,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";
import {
  assertFinanceOrAdminAccess,
  buildFinanceCycleSnapshot,
  buildOperationalReadiness,
  computeFinanceSubStatus,
  computeSettlementNumbers,
  formatApprovalRow,
  formatClearanceRef,
  formatDateOnly,
  formatStudentSummary,
  generateNocNumber,
  httpError,
  loadRequestAndApprovalForDepartment,
  resolveActingUserId,
  summarizePenalties,
  todayDateString,
  toPlain,
} from "./studentDeactiveShared.js";

function formatDemandInvoiceSummary(row) {
  if (!row) return null;
  const plain = toPlain(row);
  const total = toMoneyNumber(plain.total ?? 0);
  const paidAmount = toMoneyNumber(plain.paidAmount ?? 0);
  const balanceDue = Math.max(0, decimalSubtract(total, paidAmount));
  return {
    studentFeeInvoiceId: plain.studentFeeInvoiceId,
    invoiceNo: plain.studentFeeInvoiceId,
    studentId: plain.studentId,
    studentDeactiveRequestId: plain.studentDeactiveRequestId ?? null,
    isDemand: Boolean(plain.isDemand),
    status: plain.status,
    paymentStatus: plain.paymentStatus,
    createDate: formatDateOnly(plain.createDate),
    dueDate: formatDateOnly(plain.dueDate),
    baseAmount: toMoneyNumber(plain.baseAmount ?? total),
    discountAmount: toMoneyNumber(plain.discountAmount ?? 0),
    total,
    paidAmount,
    balanceDue,
    items: (plain.feeInvoiceItems || []).map((item) => ({
      studentFeeInvoiceItemsId: item.studentFeeInvoiceItemsId ?? null,
      feeTypeId: item.feeTypeId ?? null,
      name: item.feeTypeCatalog?.name || "Settlement Demand",
      amount: toMoneyNumber(item.amount ?? 0),
      waiver: toMoneyNumber(item.waiver ?? 0),
    })),
  };
}

function buildProposedFinancialDocuments(
  adjustmentLines = [],
  settlementSummary = {},
  settlementRecord = null,
  demandInvoice = null,
  actionFlags = {}
) {
  const docs = [];
  const invoiceAdjustMap = new Map();
  for (const line of adjustmentLines) {
    const amt = toMoneyNumber(line.adjustmentAmount ?? 0);
    if (amt <= 0) continue;
    const prev = invoiceAdjustMap.get(line.studentFeeInvoiceId) || 0;
    invoiceAdjustMap.set(line.studentFeeInvoiceId, decimalAdd(prev, amt));
  }

  for (const [invoiceId, amount] of invoiceAdjustMap.entries()) {
    docs.push({
      documentType: "CREDIT_NOTE",
      source: `INV-${invoiceId}`,
      sourceId: invoiceId,
      amount,
      status: settlementRecord?.submittedAt ? "ISSUED" : "PROPOSED",
    });
  }

  if (settlementSummary.depositReleasedAmount > 0) {
    docs.push({
      documentType: "DEPOSIT_RELEASE",
      source: "Deposit ledger",
      sourceId: null,
      amount: settlementSummary.depositReleasedAmount,
      status: settlementRecord?.submittedAt ? "ISSUED" : "PROPOSED",
    });
  }

  const isDemandPaid =
    demandInvoice?.paymentStatus === "paid" ||
    settlementRecord?.executionStatus === "PAYMENT_RECEIVED";

  if (settlementSummary.approvedPenaltiesTotal > 0) {
    const isRecoverableWithDemand =
      settlementSummary.settlementOutcome === "RECOVERABLE";
    docs.push({
      documentType: "ADDITIONAL_DEMAND",
      source: "Approved recoveries",
      sourceId: null,
      amount: settlementSummary.approvedPenaltiesTotal,
      ...(isRecoverableWithDemand
        ? {
            studentFeeInvoiceId: demandInvoice?.studentFeeInvoiceId ?? null,
            coveredByFinalDemand: true,
          }
        : {}),
      status: isRecoverableWithDemand
        ? isDemandPaid
          ? "PAID"
          : demandInvoice
          ? "DEMAND_GENERATED"
          : "PROPOSED"
        : settlementRecord?.submittedAt
        ? "ISSUED"
        : "PROPOSED",
    });
  }

  if (settlementSummary.settlementOutcome === "REFUNDABLE") {
    docs.push({
      documentType: "REFUND_VOUCHER",
      documentNumber: settlementRecord?.refundVoucherNo ?? null,
      source: "Final settlement",
      sourceId: null,
      amount: settlementSummary.netAmount,
      status:
        settlementRecord?.executionStatus === "REFUND_PAID"
          ? "PAID"
          : settlementRecord?.submittedAt
          ? "ISSUED"
          : "PROPOSED",
    });
  } else if (settlementSummary.settlementOutcome === "RECOVERABLE") {
    docs.push({
      documentType: "FINAL_DEMAND",
      documentNumber: demandInvoice
        ? `INV-${demandInvoice.studentFeeInvoiceId}`
        : null,
      studentFeeInvoiceId: demandInvoice?.studentFeeInvoiceId ?? null,
      isDemand: true,
      paymentStatus: demandInvoice?.paymentStatus ?? null,
      canGenerateDemand: Boolean(actionFlags.canGenerateDemand),
      canRecordDemandPayment: Boolean(actionFlags.canRecordDemandPayment),
      source: "Final settlement",
      sourceId: demandInvoice?.studentFeeInvoiceId ?? null,
      amount: settlementSummary.netAmount,
      status: isDemandPaid
        ? "PAID"
        : demandInvoice
        ? "DEMAND_GENERATED"
        : settlementRecord?.submittedAt
        ? "ISSUED"
        : "PROPOSED",
    });
  }

  return docs;
}

function formatPaymentTransactions(paymentRows = []) {
  const transactions = [];
  const allocations = [];

  for (const row of paymentRows) {
    const plain = toPlain(row);
    const ref = plain.referenceNumber || plain.transactionId || `PAY-${plain.studentFeePaymentId}`;
    const amount = toMoneyNumber(plain.amount ?? 0);
    transactions.push({
      studentFeePaymentId: plain.studentFeePaymentId,
      reference: ref,
      paymentMethod: plain.paymentMethod,
      paymentDate: formatDateOnly(plain.paymentDate),
      amount,
      receivedBy: plain.receivedBy ?? null,
      remark: plain.remark ?? null,
    });

    for (const item of plain.paymentItems || []) {
      allocations.push({
        paymentItemId: item.paymentItemId,
        paymentId: item.paymentId,
        paymentReference: ref,
        referenceType: item.referenceType,
        referenceId: item.referenceId,
        amount: toMoneyNumber(item.amount ?? 0),
      });
    }
  }

  return { transactions, allocations };
}

export async function buildFinanceWorkspacePayload(
  requestRow,
  approvalRows = [],
  { transaction = undefined } = {}
) {
  const plainReq = toPlain(requestRow);
  const libApproval = approvalRows.find((a) => a.department === "LIBRARY") || null;
  const finApproval = approvalRows.find((a) => a.department === "FINANCE") || null;
  const studentBatchId =
    plainReq.student?.studyBatchId ??
    plainReq.student?.batchId ??
    plainReq.student?.studyBatch?.batchId ??
    plainReq.student?.batch?.batchId ??
    null;

  const [settlement, penaltyRows, liveData, incomingPayments] = await Promise.all([
    repo.findFinanceSettlementByRequestId(plainReq.id, { transaction }),
    repo.findPenaltiesByRequestId(plainReq.id, { transaction }),
    repo.findGeneratedInvoicesForStudent(plainReq.studentId, { transaction }).then(
      async (invoices) => {
        const billedScheduleIds = invoices
          .map((inv) => inv.billingScheduleItemId)
          .filter((id) => id != null);
        const schedules = await repo.findUnbilledSchedulesForBatch(
          studentBatchId,
          billedScheduleIds,
          { transaction }
        );
        return { invoices, schedules };
      }
    ),
    repo.findStudentIncomingPayments(plainReq.studentId, { transaction }),
  ]);

  const plainSettlement = toPlain(settlement);
  const nonDemandInvoices = (liveData.invoices || []).filter((inv) => !inv?.isDemand);
  const { billedScheduleIds: _omitted, ...financeSnapshot } =
    buildFinanceCycleSnapshot(nonDemandInvoices, liveData.schedules);

  const demandInvoiceRow = plainSettlement?.finalDemandInvoiceId
    ? await repo.findStudentFeeInvoiceById(plainSettlement.finalDemandInvoiceId, {
        transaction,
      })
    : null;
  const demandInvoice = formatDemandInvoiceSummary(demandInvoiceRow);

  const operationalReadiness = buildOperationalReadiness(libApproval, penaltyRows);
  const penaltySummary = summarizePenalties(penaltyRows, "LIBRARY");
  const releaseDeposit =
    plainSettlement?.releaseDeposit !== undefined
      ? Boolean(plainSettlement.releaseDeposit)
      : true;
  const isFinalized = finApproval?.status === "APPROVED" && Boolean(plainSettlement?.submittedAt);

  let appliedPolicy = null;
  let adjustmentLines = [];
  let feeAdjustmentsTotal = 0;

  if (isFinalized && plainSettlement) {
    const savedLines = await repo.findFinanceAdjustmentLines(plainSettlement.id, {
      transaction,
    });
    adjustmentLines = savedLines.map(toPlain);
    feeAdjustmentsTotal = toMoneyNumber(plainSettlement.feeAdjustmentsTotal ?? 0);
    if (plainSettlement.feePolicyId) {
      appliedPolicy = {
        feePolicyId: plainSettlement.feePolicyId,
        policyName:
          adjustmentLines.find((l) => l.feePolicyId === plainSettlement.feePolicyId)
            ?.policyRuleLabel || "Applied Refund Policy",
      };
    }
  } else {
    const evaluated = await evaluateStudentRefundPolicyAdjustments({
      student: plainReq.student || {
        studentId: plainReq.studentId,
        batchId: studentBatchId,
        studyBatchId: studentBatchId,
      },
      invoices: nonDemandInvoices,
      effectiveDate: formatDateOnly(plainReq.effectiveDate),
      referenceDate: formatDateOnly(plainReq.referenceDate || plainReq.requestDate),
      transaction,
    });
    appliedPolicy = evaluated.appliedPolicy;
    adjustmentLines = evaluated.lines;
    feeAdjustmentsTotal = evaluated.totalAdjustment;
  }

  const settlementSummary = isFinalized
    ? {
        postedInvoicesTotal: toMoneyNumber(plainSettlement.postedInvoicesTotal),
        paymentsReceivedTotal: toMoneyNumber(plainSettlement.paymentsReceivedTotal),
        originalOutstanding: Math.max(
          0,
          decimalSubtract(
            toMoneyNumber(plainSettlement.postedInvoicesTotal),
            toMoneyNumber(plainSettlement.paymentsReceivedTotal)
          )
        ),
        feeAdjustmentsTotal: toMoneyNumber(plainSettlement.feeAdjustmentsTotal),
        approvedPenaltiesTotal: toMoneyNumber(plainSettlement.approvedPenaltiesTotal),
        revisedLiabilityTotal: toMoneyNumber(plainSettlement.revisedLiabilityTotal),
        remainingFeeDuesOrCredit: decimalSubtract(
          toMoneyNumber(plainSettlement.revisedLiabilityTotal),
          toMoneyNumber(plainSettlement.paymentsReceivedTotal)
        ),
        refundableDepositHeld: toMoneyNumber(plainSettlement.refundableDepositHeld),
        depositReleasedAmount: toMoneyNumber(plainSettlement.depositReleasedAmount),
        depositOffsetAmount: toMoneyNumber(plainSettlement.depositOffsetAmount),
        settlementOutcome: plainSettlement.settlementOutcome,
        netAmount: toMoneyNumber(plainSettlement.netAmount),
        signedNet:
          plainSettlement.settlementOutcome === "REFUNDABLE"
            ? -toMoneyNumber(plainSettlement.netAmount)
            : toMoneyNumber(plainSettlement.netAmount),
      }
    : computeSettlementNumbers({
        postedInvoicesTotal: financeSnapshot.postedTotal,
        paymentsReceivedTotal: financeSnapshot.paidTotal,
        feeAdjustmentsTotal,
        approvedPenaltiesTotal: penaltySummary.approvedPenaltyTotal,
        refundableDepositHeld: financeSnapshot.refundableDepositPaid,
        releaseDeposit,
      });

  const { transactions, allocations } = formatPaymentTransactions(incomingPayments);
  const totalPaymentsAmount = transactions.length
    ? decimalSum(transactions.map((t) => t.amount))
    : financeSnapshot.paidTotal;
  const demandAllocatedTotal = demandInvoice
    ? decimalSum(
        allocations
          .filter(
            (a) =>
              a.referenceType === "STUDENT_FEE_INVOICE" &&
              Number(a.referenceId) === Number(demandInvoice.studentFeeInvoiceId)
          )
          .map((a) => a.amount)
      )
    : 0;
  const regularPaymentsTotal = Math.max(
    0,
    decimalSubtract(totalPaymentsAmount, demandAllocatedTotal)
  );
  const unallocatedAmount = Math.max(
    0,
    decimalSubtract(regularPaymentsTotal, financeSnapshot.postedTotal)
  );

  const invoicesReconciled = Boolean(plainSettlement?.invoicesReconciled);
  const futureBillingReviewed = Boolean(plainSettlement?.futureBillingReviewed);
  const demandPaid = demandInvoice?.paymentStatus === "paid";
  const finalDemandCollected = Boolean(plainSettlement?.finalDemandCollected) || demandPaid;
  const demandAllocRef = demandInvoice
    ? allocations.find(
        (a) =>
          a.referenceType === "STUDENT_FEE_INVOICE" &&
          Number(a.referenceId) === Number(demandInvoice.studentFeeInvoiceId)
      )?.paymentReference || null
    : null;
  const paymentReference = plainSettlement?.paymentReference ?? demandAllocRef ?? null;

  const financeSubStatus = computeFinanceSubStatus(
    finApproval,
    {
      ...plainSettlement,
      finalDemandCollected,
      paymentReference,
      settlementOutcome: settlementSummary.settlementOutcome,
    },
    operationalReadiness
  );

  const canEditWorkspace =
    plainReq.overallStatus === "PENDING" &&
    !["APPROVED", "REJECTED"].includes(finApproval?.status);

  const canGenerateDemand =
    canEditWorkspace &&
    operationalReadiness.operationalCleared &&
    invoicesReconciled &&
    futureBillingReviewed &&
    settlementSummary.settlementOutcome === "RECOVERABLE" &&
    settlementSummary.netAmount > 0 &&
    !demandInvoice;

  const canRecordDemandPayment =
    canEditWorkspace &&
    operationalReadiness.operationalCleared &&
    invoicesReconciled &&
    futureBillingReviewed &&
    Boolean(demandInvoice) &&
    !demandPaid;

  const canIssueNoc =
    canEditWorkspace &&
    operationalReadiness.operationalCleared &&
    invoicesReconciled &&
    futureBillingReviewed &&
    (settlementSummary.settlementOutcome !== "RECOVERABLE" ||
      (demandInvoice
        ? demandPaid
        : finalDemandCollected && Boolean(String(paymentReference || "").trim())));

  const canRecordRefundPayment =
    plainReq.overallStatus === "APPROVED" &&
    plainSettlement?.settlementOutcome === "REFUNDABLE" &&
    plainSettlement?.executionStatus === "REFUND_PENDING";

  return {
    requestId: plainReq.id,
    clearanceRef: formatClearanceRef(plainReq.id),
    overallStatus: plainReq.overallStatus,
    actionType: plainReq.actionType,
    toStatus: plainReq.toStatus,
    effectiveDate: formatDateOnly(plainReq.effectiveDate),
    student: formatStudentSummary(plainReq.student),
    financeSubStatus,
    clearance: formatApprovalRow(finApproval, penaltyRows),
    workflowState: {
      workflowStage: Number(plainSettlement?.workflowStage ?? 0),
      maxStage: Number(plainSettlement?.maxStage ?? 0),
      reviewStarted: Boolean(plainSettlement?.reviewStarted),
      invoicesReconciled,
      releaseDeposit,
      futureBillingReviewed,
      finalDemandCollected,
      finalDemandInvoiceId: demandInvoice?.studentFeeInvoiceId ?? null,
      executionStatus: plainSettlement?.executionStatus || "PROVISIONAL",
      paymentReference,
      refundVoucherNo: plainSettlement?.refundVoucherNo ?? null,
      refundPaymentDate: formatDateOnly(plainSettlement?.refundPaymentDate),
      canEdit: canEditWorkspace,
      canGenerateDemand,
      canRecordDemandPayment,
      canIssueNoc,
      canRecordRefundPayment,
    },
    financialOverview: {
      metrics: {
        totalInvoiced: settlementSummary.postedInvoicesTotal,
        paymentsReceived: settlementSummary.paymentsReceivedTotal,
        balanceDue: settlementSummary.originalOutstanding,
        depositHeld: settlementSummary.refundableDepositHeld,
        approvedRecoveries: settlementSummary.approvedPenaltiesTotal,
        operationalReadiness: operationalReadiness.operationalCleared ? "Ready" : "Pending",
      },
      departmentalReadiness: [
        {
          department: "LIBRARY",
          status: libApproval?.status || "PENDING",
          nocNumber: libApproval?.nocNumber ?? null,
          penaltyApprovalStatus: operationalReadiness.penaltyApprovalStatus,
          pendingPenaltyCount: operationalReadiness.pendingPenaltyCount,
          approvedPenaltyTotal: operationalReadiness.approvedPenaltyTotal,
        },
      ],
    },
    invoicesAndReceipts: {
      metrics: {
        totalInvoiced: financeSnapshot.postedTotal,
        totalPaid: totalPaymentsAmount,
        balanceDue: financeSnapshot.pendingDueAmount,
        unallocatedAmount,
      },
      raisedInvoices: financeSnapshot.invoices,
      paymentTransactions: transactions,
      paymentAllocations: allocations,
      depositHeld: financeSnapshot.refundableDepositPaid,
      invoicesReconciled,
    },
    feeAdjustments: {
      readOnly: true,
      appliedPolicy,
      adjustmentLines,
      totalFeeAdjustment: settlementSummary.feeAdjustmentsTotal,
      releaseDeposit,
      futureSchedules: financeSnapshot.futureSchedules,
      futureBillingReviewed,
    },
    departmentalRecoveries: {
      penaltyApprovalStatus: penaltySummary.penaltyApprovalStatus,
      pendingCount: penaltySummary.pendingCount,
      totalProposedPenalty: penaltySummary.totalProposedPenalty,
      approvedRecoveriesTotal: penaltySummary.approvedPenaltyTotal,
      penalties: penaltySummary.penalties,
    },
    finalSettlement: {
      reconciliation: settlementSummary,
      proposedDocuments: buildProposedFinancialDocuments(
        adjustmentLines,
        settlementSummary,
        plainSettlement,
        demandInvoice,
        { canGenerateDemand, canRecordDemandPayment }
      ),
      demandInvoice,
      canGenerateDemand,
      canRecordDemandPayment,
      readinessChecklist: {
        invoicesReconciled,
        futureBillingReviewed,
        operationalClearanceResolved: operationalReadiness.operationalCleared,
        ...(settlementSummary.settlementOutcome === "RECOVERABLE"
          ? {
              finalDemandInvoiceGenerated: Boolean(demandInvoice),
              finalDemandPaymentConfirmed:
                Boolean(demandInvoice ? demandPaid : finalDemandCollected) &&
                Boolean(String(paymentReference || "").trim()),
            }
          : {}),
      },
      executionStatus: plainSettlement?.executionStatus || "PROVISIONAL",
      paymentReference,
      refundVoucherNo: plainSettlement?.refundVoucherNo ?? null,
      refundPaymentDate: formatDateOnly(plainSettlement?.refundPaymentDate),
    },
  };
}

function buildSettlementDefaults(requestRow, actingUserId) {
  return {
    universityId: requestRow.universityId,
    instituteId: requestRow.instituteId,
    campusId: requestRow.campusId ?? null,
    studentId: requestRow.studentId,
    createdBy: Number(actingUserId),
  };
}

/**
 * Fetches the 5-Tab Finance Workspace payload and marks `reviewStarted = true` for Accountant.
 */
export async function getFinanceClearanceWorkspace({ requestId, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  const { requestRow, approvalRows, targetApproval } =
    await loadRequestAndApprovalForDepartment(requestId, "FINANCE");

  if (
    actingUserId &&
    viewerProfile.viewerRole === "ACCOUNTANT" &&
    requestRow.overallStatus === "PENDING" &&
    !["APPROVED", "REJECTED"].includes(targetApproval.status)
  ) {
    const existingSettlement = await repo.findFinanceSettlementByRequestId(requestRow.id);
    if (!existingSettlement?.reviewStarted) {
      await repo.upsertFinanceSettlement(
        requestRow.id,
        targetApproval.id,
        buildSettlementDefaults(requestRow, actingUserId),
        { reviewStarted: true, updatedBy: Number(actingUserId) }
      );
    }
  }

  return buildFinanceWorkspacePayload(requestRow, approvalRows);
}

/**
 * Saves Finance 5-tab progress / flags ("Save & Exit"). Tab 3 adjustment amounts remain strictly read-only.
 */
export async function saveFinanceProgress({ requestId, body, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_FINANCE_SAVE,
    async ({ transaction }) => {
      const { requestRow, approvalRows, targetApproval } =
        await loadRequestAndApprovalForDepartment(requestId, "FINANCE", {
          transaction,
          lock: true,
        });

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot update finance progress because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `Cannot update finance progress because FINANCE clearance is already '${targetApproval.status}'`,
          400
        );
      }

      if (body.paymentReference) {
        const dup = await repo.findSettlementByPaymentReference(
          requestRow.universityId,
          body.paymentReference,
          requestRow.id,
          { transaction }
        );
        if (dup) {
          throw httpError(
            `Payment reference '${body.paymentReference}' is already used on request ID ${dup.studentDeactiveRequestId}`,
            409
          );
        }
      }

      const existing = await repo.findFinanceSettlementByRequestId(requestRow.id, {
        lock: true,
        transaction,
      });

      const nextStage =
        body.workflowStage !== undefined
          ? Number(body.workflowStage)
          : Number(existing?.workflowStage ?? 0);
      const nextMaxStage = Math.max(
        Number(existing?.maxStage ?? 0),
        body.maxStage !== undefined ? Number(body.maxStage) : nextStage
      );

      const patch = {
        reviewStarted: true,
        workflowStage: nextStage,
        maxStage: nextMaxStage,
        updatedBy: Number(actingUserId),
      };
      if (body.invoicesReconciled !== undefined) {
        patch.invoicesReconciled = Boolean(body.invoicesReconciled);
      }
      if (body.releaseDeposit !== undefined) {
        patch.releaseDeposit = Boolean(body.releaseDeposit);
      }
      if (body.futureBillingReviewed !== undefined) {
        patch.futureBillingReviewed = Boolean(body.futureBillingReviewed);
      }
      if (body.finalDemandCollected !== undefined) {
        patch.finalDemandCollected = Boolean(body.finalDemandCollected);
      }
      if (body.paymentReference !== undefined) {
        patch.paymentReference = body.paymentReference || null;
      }

      await repo.upsertFinanceSettlement(
        requestRow.id,
        targetApproval.id,
        buildSettlementDefaults(requestRow, actingUserId),
        patch,
        { transaction }
      );

      if (targetApproval.status === "PENDING") {
        await repo.updateApprovalRowById(
          targetApproval.id,
          { status: "IN_PROGRESS", updatedBy: Number(actingUserId) },
          { transaction }
        );
      }

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      return buildFinanceWorkspacePayload(plainUpdated, plainUpdated.approvals || approvalRows, {
        transaction,
      });
    }
  );
}

/**
 * Tab 4 single-action penalty decision by Finance (or Admin):
 * Approve (with optional modified amount + change reason) or Reject.
 * Preserves `proposedAmount` on `student_penalties` for full audit trail.
 */
export async function decideFinancePenalty({
  requestId,
  penaltyId,
  body,
  authUser,
}) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_DECISION,
    async ({ transaction }) => {
      const { requestRow, approvalRows, targetApproval } =
        await loadRequestAndApprovalForDepartment(requestId, "FINANCE", {
          transaction,
          lock: true,
        });

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot decide penalty because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (targetApproval.status === "APPROVED") {
        throw httpError(
          "Cannot change penalty decision after FINANCE clearance is finalized",
          400
        );
      }

      const penaltyRow = await repo.findPenaltyByIdForUpdate(penaltyId, requestRow.id, {
        transaction,
      });
      if (!penaltyRow) {
        throw httpError(`Penalty with ID ${penaltyId} not found`, 404);
      }
      if (penaltyRow.status !== "PENDING") {
        throw httpError(
          `Penalty '${penaltyRow.penaltyRef}' is already '${penaltyRow.status}'`,
          400
        );
      }

      const proposedAmount = toMoneyNumber(penaltyRow.proposedAmount);
      let approvedAmount = 0;
      const trimmedRemarks = String(body.remarks || "").trim();

      if (body.decision === "APPROVED") {
        approvedAmount =
          body.approvedAmount !== undefined
            ? toMoneyNumber(body.approvedAmount)
            : proposedAmount;

        if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
          throw httpError(
            "approvedAmount must be greater than 0 when approving; use REJECTED to reject",
            400
          );
        }
        if (approvedAmount !== proposedAmount && !trimmedRemarks) {
          throw httpError(
            "remarks is required when modifying the proposed penalty amount",
            400
          );
        }
      } else {
        if (!trimmedRemarks) {
          throw httpError("remarks is required when rejecting a penalty", 400);
        }
        approvedAmount = 0;
      }

      const now = new Date();
      await repo.updateStudentPenaltyById(
        penaltyRow.id,
        {
          status: body.decision,
          approvedAmount,
          decidedBy: Number(actingUserId),
          decidedAt: now,
          decisionRemarks: trimmedRemarks || null,
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      // Sync LIBRARY approval row's dueAmount without touching LIBRARY's NOC status
      const libApproval = approvalRows.find((a) => a.department === "LIBRARY");
      if (libApproval) {
        const latestPenalties = await repo.findPenaltiesByRequestId(requestRow.id, {
          transaction,
        });
        const libSummary = summarizePenalties(latestPenalties, "LIBRARY");
        await repo.updateApprovalRowById(
          libApproval.id,
          { dueAmount: libSummary.activeDueTotal, updatedBy: Number(actingUserId) },
          { transaction }
        );
      }

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      return buildFinanceWorkspacePayload(plainUpdated, plainUpdated.approvals || [], {
        transaction,
      });
    }
  );
}

/**
 * Executes Finance NOC issuance (`APPROVED`), freezing settlement totals and policy adjustment lines.
 * Shared by both `POST /:id/finance/issue-noc` and `PATCH /:id/approval` (`FINANCE` -> `APPROVED`).
 */
export async function finalizeFinanceApprovalWithinTx({
  requestRow,
  approvalRows,
  finApproval,
  body = {},
  actingUserId,
  transaction,
  requireChecklist = false,
}) {
  const libApproval = approvalRows.find((a) => a.department === "LIBRARY");
  if (!libApproval || libApproval.status !== "APPROVED") {
    throw httpError(
      `Cannot finalize FINANCE approval until LIBRARY clearance is approved (current status: '${libApproval?.status || "PENDING"}')`,
      400
    );
  }

  const penaltyRows = await repo.findPenaltiesByRequestId(requestRow.id, { transaction });
  const penaltySummary = summarizePenalties(penaltyRows, "LIBRARY");
  if (penaltySummary.pendingCount > 0) {
    throw httpError(
      "Pending LIBRARY penalty must be approved or rejected in Finance Tab 4 before issuing Financial NOC",
      400
    );
  }

  const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
    transaction,
  });
  const studentBatchId = student?.studyBatchId ?? student?.batchId ?? null;
  const [rawInvoices, existingSettlement] = await Promise.all([
    repo.findGeneratedInvoicesForStudent(requestRow.studentId, { transaction }),
    repo.findFinanceSettlementByRequestId(requestRow.id, { lock: true, transaction }),
  ]);
  const invoices = rawInvoices.filter((inv) => !inv?.isDemand);

  const billedScheduleIds = invoices
    .map((inv) => inv.billingScheduleItemId)
    .filter((id) => id != null);
  const schedules = await repo.findUnbilledSchedulesForBatch(
    studentBatchId,
    billedScheduleIds,
    { transaction }
  );

  const { billedScheduleIds: _omitted, ...financeSnapshot } =
    buildFinanceCycleSnapshot(invoices, schedules);

  const releaseDeposit =
    body.releaseDeposit !== undefined
      ? Boolean(body.releaseDeposit)
      : existingSettlement?.releaseDeposit !== undefined
      ? Boolean(existingSettlement.releaseDeposit)
      : true;

  const evaluated = await evaluateStudentRefundPolicyAdjustments({
    student: student || {
      studentId: requestRow.studentId,
      batchId: studentBatchId,
      studyBatchId: studentBatchId,
    },
    invoices,
    effectiveDate: formatDateOnly(requestRow.effectiveDate),
    referenceDate: formatDateOnly(requestRow.referenceDate || requestRow.requestDate),
    transaction,
  });

  const settlementSummary = computeSettlementNumbers({
    postedInvoicesTotal: financeSnapshot.postedTotal,
    paymentsReceivedTotal: financeSnapshot.paidTotal,
    feeAdjustmentsTotal: evaluated.totalAdjustment,
    approvedPenaltiesTotal: penaltySummary.approvedPenaltyTotal,
    refundableDepositHeld: financeSnapshot.refundableDepositPaid,
    releaseDeposit,
  });

  const invoicesReconciled =
    body.invoicesReconciled !== undefined
      ? Boolean(body.invoicesReconciled)
      : Boolean(existingSettlement?.invoicesReconciled);
  const futureBillingReviewed =
    body.futureBillingReviewed !== undefined
      ? Boolean(body.futureBillingReviewed)
      : Boolean(existingSettlement?.futureBillingReviewed);
  const finalDemandCollected =
    body.finalDemandCollected !== undefined
      ? Boolean(body.finalDemandCollected)
      : Boolean(existingSettlement?.finalDemandCollected);

  const hasChecklist = invoicesReconciled && futureBillingReviewed;
  if (!hasChecklist && (financeSnapshot.unpaidInvoicesCount > 0 || financeSnapshot.pendingDueAmount > 0)) {
    throw httpError(
      `Cannot approve FINANCE clearance: student still has ${financeSnapshot.unpaidInvoicesCount} unpaid invoice(s) with pending due of ${financeSnapshot.pendingDueAmount}. Complete reconciliation & settlement checks first.`,
      400
    );
  }

  if ((requireChecklist || existingSettlement?.reviewStarted) && !hasChecklist) {
    throw httpError(
      "Complete invoice reconciliation and future billing review before issuing Financial NOC",
      400
    );
  }

  let effectivePaymentRef = String(
    body.paymentReference ??
      body.referenceNo ??
      existingSettlement?.paymentReference ??
      finApproval.referenceNo ??
      ""
  ).trim();
  let resolvedFinalDemandCollected = finalDemandCollected;

  if (settlementSummary.settlementOutcome === "RECOVERABLE") {
    if (existingSettlement?.finalDemandInvoiceId) {
      const demandInvoiceRow = await repo.findStudentFeeInvoiceById(
        existingSettlement.finalDemandInvoiceId,
        { lock: true, transaction }
      );
      if (!demandInvoiceRow || demandInvoiceRow.paymentStatus !== "paid") {
        throw httpError(
          `Demand invoice #${existingSettlement.finalDemandInvoiceId} must be paid before issuing Financial NOC`,
          400
        );
      }
      if (!effectivePaymentRef) {
        const latestPayment = await repo.findLatestPaymentForInvoice(
          existingSettlement.finalDemandInvoiceId,
          { transaction }
        );
        effectivePaymentRef = String(
          latestPayment?.referenceNumber ||
            latestPayment?.transactionId ||
            (latestPayment?.studentFeePaymentId
              ? `PAY-${latestPayment.studentFeePaymentId}`
              : "")
        ).trim();
      }
      resolvedFinalDemandCollected = true;
    } else if (requireChecklist) {
      throw httpError(
        "Generate and pay the demand invoice before issuing Financial NOC for a recoverable settlement",
        400
      );
    } else {
      if ((existingSettlement || hasChecklist) && !finalDemandCollected && !body.referenceNo) {
        throw httpError(
          "Confirm final demand collection before issuing Financial NOC for a recoverable settlement",
          400
        );
      }
      if (!effectivePaymentRef) {
        throw httpError(
          "paymentReference / referenceNo is required when net settlement is recoverable",
          400
        );
      }
    }
  } else {
    const hasDepositOrPenalty =
      penaltySummary.approvedPenaltyTotal > 0 ||
      financeSnapshot.refundableDepositPaid > 0;
    if (hasDepositOrPenalty && !hasChecklist && !effectivePaymentRef) {
      throw httpError(
        "referenceNo is required when approving FINANCE clearance with refundable deposits or approved penalties",
        400
      );
    }
  }

  if (effectivePaymentRef) {
    const dup = await repo.findSettlementByPaymentReference(
      requestRow.universityId,
      effectivePaymentRef,
      requestRow.id,
      { transaction }
    );
    if (dup) {
      throw httpError(
        `Payment reference '${effectivePaymentRef}' is already used on request ID ${dup.studentDeactiveRequestId}`,
        409
      );
    }
  }

  const now = new Date();
  const executionStatus =
    settlementSummary.settlementOutcome === "RECOVERABLE"
      ? "PAYMENT_RECEIVED"
      : settlementSummary.settlementOutcome === "REFUNDABLE"
      ? "REFUND_PENDING"
      : "NIL_SETTLEMENT";

  const savedSettlement = await repo.upsertFinanceSettlement(
    requestRow.id,
    finApproval.id,
    buildSettlementDefaults(requestRow, actingUserId),
    {
      workflowStage: 4,
      maxStage: 4,
      reviewStarted: true,
      invoicesReconciled: hasChecklist ? true : invoicesReconciled,
      releaseDeposit,
      futureBillingReviewed: hasChecklist ? true : futureBillingReviewed,
      finalDemandCollected:
        settlementSummary.settlementOutcome === "RECOVERABLE"
          ? resolvedFinalDemandCollected || true
          : finalDemandCollected,
      feePolicyId: evaluated.appliedPolicy?.feePolicyId ?? null,
      postedInvoicesTotal: settlementSummary.postedInvoicesTotal,
      paymentsReceivedTotal: settlementSummary.paymentsReceivedTotal,
      feeAdjustmentsTotal: settlementSummary.feeAdjustmentsTotal,
      approvedPenaltiesTotal: settlementSummary.approvedPenaltiesTotal,
      revisedLiabilityTotal: settlementSummary.revisedLiabilityTotal,
      refundableDepositHeld: settlementSummary.refundableDepositHeld,
      depositReleasedAmount: settlementSummary.depositReleasedAmount,
      depositOffsetAmount: settlementSummary.depositOffsetAmount,
      settlementOutcome: settlementSummary.settlementOutcome,
      netAmount: settlementSummary.netAmount,
      executionStatus,
      paymentReference:
        settlementSummary.settlementOutcome === "RECOVERABLE"
          ? effectivePaymentRef || null
          : existingSettlement?.paymentReference ?? null,
      submittedBy: Number(actingUserId),
      submittedAt: now,
      updatedBy: Number(actingUserId),
    },
    { transaction }
  );

  if (savedSettlement?.id) {
    await repo.replaceFinanceAdjustmentLines(
      savedSettlement.id,
      requestRow.id,
      evaluated.lines,
      { transaction }
    );
  }

  const nocNumber = finApproval.nocNumber || generateNocNumber("FINANCE", requestRow.id);
  const resolvedDueAmount =
    settlementSummary.settlementOutcome === "RECOVERABLE"
      ? settlementSummary.netAmount
      : 0;
  const resolvedRefundable =
    settlementSummary.settlementOutcome === "REFUNDABLE"
      ? settlementSummary.netAmount
      : body.refundableAmount !== undefined
      ? toMoneyNumber(body.refundableAmount)
      : Math.max(
          0,
          decimalSubtract(
            financeSnapshot.refundableDepositPaid ?? 0,
            penaltySummary.approvedPenaltyTotal
          )
        );

  await repo.updateApprovalRowById(
    finApproval.id,
    {
      status: "APPROVED",
      pendingCount: 0,
      dueAmount: resolvedDueAmount,
      refundableAmount: resolvedRefundable,
      cycleSnapshotJson: financeSnapshot,
      referenceNo: effectivePaymentRef || finApproval.referenceNo || null,
      nocNumber,
      nocIssuedAt: finApproval.nocIssuedAt || now,
      actionBy: Number(actingUserId),
      actionAt: now,
      ...(body.remarks !== undefined ? { remarks: body.remarks } : {}),
      updatedBy: Number(actingUserId),
    },
    { transaction }
  );

  await repo.markStudentOpenInvoicesSettled(requestRow.studentId, requestRow.id, {
    transaction,
  });
}

/**
 * Issues Financial NOC (`POST /student-deactive-requests/:id/finance/issue-noc`).
 */
export async function issueFinanceNoc({ requestId, body = {}, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_APPROVAL_UPDATE,
    async ({ transaction }) => {
      const { requestRow, approvalRows, targetApproval } =
        await loadRequestAndApprovalForDepartment(requestId, "FINANCE", {
          transaction,
          lock: true,
        });

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot issue Financial NOC because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `FINANCE clearance is already finalized as '${targetApproval.status}'`,
          400
        );
      }

      await finalizeFinanceApprovalWithinTx({
        requestRow,
        approvalRows,
        finApproval: targetApproval,
        body,
        actingUserId,
        transaction,
        requireChecklist: true,
      });

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      return buildFinanceWorkspacePayload(plainUpdated, plainUpdated.approvals || [], {
        transaction,
      });
    }
  );
}

/**
 * Records actual refund payout (`REFUND_PENDING` -> `REFUND_PAID`) after Admin Final Approval,
 * enforcing unique payment reference and generating a Refund Voucher (`RV-...`).
 */
export async function recordRefundPayment({ requestId, body, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  const paymentReference = String(body.paymentReference || "").trim();
  if (!paymentReference) {
    throw httpError("paymentReference is required", 400);
  }

  const paymentDate = formatDateOnly(body.paymentDate);
  if (!paymentDate || paymentDate > todayDateString()) {
    throw httpError("paymentDate must be a valid date not in the future", 400);
  }

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_REFUND_RECORD,
    async ({ transaction }) => {
      const { requestRow, approvalRows, targetApproval } =
        await loadRequestAndApprovalForDepartment(requestId, "FINANCE", {
          transaction,
          lock: true,
        });

      if (requestRow.overallStatus !== "APPROVED") {
        throw httpError(
          `Refund payment can only be recorded after final deactivation approval (current overallStatus: '${requestRow.overallStatus}')`,
          400
        );
      }

      const settlement = await repo.findFinanceSettlementByRequestId(requestRow.id, {
        lock: true,
        transaction,
      });
      if (!settlement) {
        throw httpError("Finance settlement record not found for this request", 404);
      }
      if (settlement.settlementOutcome !== "REFUNDABLE") {
        throw httpError(
          `Refund payment cannot be recorded for settlement outcome '${settlement.settlementOutcome}'`,
          400
        );
      }
      if (settlement.executionStatus === "REFUND_PAID") {
        throw httpError(
          `Refund payment is already recorded with voucher '${settlement.refundVoucherNo}'`,
          400
        );
      }
      if (settlement.executionStatus !== "REFUND_PENDING") {
        throw httpError(
          `Refund payment requires executionStatus 'REFUND_PENDING' (current: '${settlement.executionStatus}')`,
          400
        );
      }

      const dup = await repo.findSettlementByPaymentReference(
        requestRow.universityId,
        paymentReference,
        requestRow.id,
        { transaction }
      );
      if (dup) {
        throw httpError(
          `Payment reference '${paymentReference}' is already used on request ID ${dup.studentDeactiveRequestId}`,
          409
        );
      }

      const now = new Date();
      const refundVoucherNo = `RV-${String(requestRow.id).padStart(6, "0")}`;

      await repo.upsertFinanceSettlement(
        requestRow.id,
        targetApproval.id,
        buildSettlementDefaults(requestRow, actingUserId),
        {
          executionStatus: "REFUND_PAID",
          paymentReference,
          refundVoucherNo,
          refundPaymentDate: paymentDate,
          refundRecordedBy: Number(actingUserId),
          refundRecordedAt: now,
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      if (!targetApproval.referenceNo) {
        await repo.updateApprovalRowById(
          targetApproval.id,
          { referenceNo: paymentReference, updatedBy: Number(actingUserId) },
          { transaction }
        );
      }

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      const workspace = await buildFinanceWorkspacePayload(
        plainUpdated,
        plainUpdated.approvals || approvalRows,
        { transaction }
      );

      return {
        ...workspace,
        refundVoucher: {
          voucherNo: refundVoucherNo,
          clearanceRef: formatClearanceRef(requestRow.id),
          student: workspace.student,
          amount: toMoneyNumber(settlement.netAmount),
          paymentDate,
          paymentReference,
          recordedAt: now.toISOString(),
        },
      };
    }
  );
}

/**
 * Generates ONE consolidated demand invoice (`is_demand = true`, `status = "generated"`)
 * covering net recoverable dues + approved penalties for a RECOVERABLE deactivation settlement.
 */
export async function generateFinanceDemandInvoice({ requestId, body = {}, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_DEMAND_GENERATE,
    async ({ transaction }) => {
      const { requestRow, approvalRows, targetApproval } =
        await loadRequestAndApprovalForDepartment(requestId, "FINANCE", {
          transaction,
          lock: true,
        });

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot generate demand invoice because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `Cannot generate demand invoice because FINANCE clearance is already '${targetApproval.status}'`,
          400
        );
      }

      const libApproval = approvalRows.find((a) => a.department === "LIBRARY");
      if (!libApproval || libApproval.status !== "APPROVED") {
        throw httpError(
          `Cannot generate demand invoice until LIBRARY clearance is approved (current status: '${libApproval?.status || "PENDING"}')`,
          400
        );
      }

      const penaltyRows = await repo.findPenaltiesByRequestId(requestRow.id, { transaction });
      const penaltySummary = summarizePenalties(penaltyRows, "LIBRARY");
      if (penaltySummary.pendingCount > 0) {
        throw httpError(
          "Pending LIBRARY penalty must be decided in Finance Tab 4 before generating demand invoice",
          400
        );
      }

      const existingSettlement = await repo.findFinanceSettlementByRequestId(requestRow.id, {
        lock: true,
        transaction,
      });

      if (existingSettlement?.finalDemandInvoiceId) {
        throw httpError(
          `Demand invoice (ID ${existingSettlement.finalDemandInvoiceId}) has already been generated for this request`,
          409
        );
      }

      const invoicesReconciled =
        body.invoicesReconciled !== undefined
          ? Boolean(body.invoicesReconciled)
          : Boolean(existingSettlement?.invoicesReconciled);
      const futureBillingReviewed =
        body.futureBillingReviewed !== undefined
          ? Boolean(body.futureBillingReviewed)
          : Boolean(existingSettlement?.futureBillingReviewed);

      if (!invoicesReconciled || !futureBillingReviewed) {
        throw httpError(
          "Complete invoice reconciliation and future billing review before generating demand invoice",
          400
        );
      }

      const releaseDeposit =
        body.releaseDeposit !== undefined
          ? Boolean(body.releaseDeposit)
          : existingSettlement?.releaseDeposit !== undefined
          ? Boolean(existingSettlement.releaseDeposit)
          : true;

      const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
        transaction,
      });
      const studentBatchId = student?.studyBatchId ?? student?.batchId ?? null;
      const rawInvoices = await repo.findGeneratedInvoicesForStudent(requestRow.studentId, {
        transaction,
      });
      const nonDemandInvoices = rawInvoices.filter((inv) => !inv?.isDemand);

      const billedScheduleIds = nonDemandInvoices
        .map((inv) => inv.billingScheduleItemId)
        .filter((id) => id != null);
      const schedules = await repo.findUnbilledSchedulesForBatch(
        studentBatchId,
        billedScheduleIds,
        { transaction }
      );

      const { billedScheduleIds: _omitted, ...financeSnapshot } =
        buildFinanceCycleSnapshot(nonDemandInvoices, schedules);

      const evaluated = await evaluateStudentRefundPolicyAdjustments({
        student: student || {
          studentId: requestRow.studentId,
          batchId: studentBatchId,
          studyBatchId: studentBatchId,
        },
        invoices: nonDemandInvoices,
        effectiveDate: formatDateOnly(requestRow.effectiveDate),
        referenceDate: formatDateOnly(requestRow.referenceDate || requestRow.requestDate),
        transaction,
      });

      const settlementSummary = computeSettlementNumbers({
        postedInvoicesTotal: financeSnapshot.postedTotal,
        paymentsReceivedTotal: financeSnapshot.paidTotal,
        feeAdjustmentsTotal: evaluated.totalAdjustment,
        approvedPenaltiesTotal: penaltySummary.approvedPenaltyTotal,
        refundableDepositHeld: financeSnapshot.refundableDepositPaid,
        releaseDeposit,
      });

      if (
        settlementSummary.settlementOutcome !== "RECOVERABLE" ||
        settlementSummary.netAmount <= 0
      ) {
        throw httpError(
          `Demand invoice can only be generated when settlement outcome is RECOVERABLE (current: '${settlementSummary.settlementOutcome}', netAmount: ${settlementSummary.netAmount})`,
          400
        );
      }

      let catalog = null;
      if (body.feeTypeCatalogId) {
        catalog = await feeTypeCatalogRepo.findFeeTypeCatalogById(
          Number(body.feeTypeCatalogId),
          { transaction }
        );
        if (!catalog) {
          throw httpError(`Fee type catalog with ID ${body.feeTypeCatalogId} not found`, 404);
        }
      } else {
        catalog = await repo.findOrCreateSettlementDemandFeeCatalog(
          requestRow.universityId,
          requestRow.instituteId,
          requestRow.campusId ?? null,
          { transaction }
        );
      }

      const createDate = body.createDate || todayDateString();
      const dueDate = body.dueDate ?? createDate;

      const createdInvoiceRow = await repo.createDemandInvoiceWithItem(
        {
          universityId: requestRow.universityId,
          instituteId: requestRow.instituteId,
          campusId: requestRow.campusId ?? null,
          studentId: requestRow.studentId,
          feePlanItemId: null,
          billingScheduleItemId: null,
          studentDeactiveRequestId: requestRow.id,
          isDemand: true,
          createDate,
          dueDate,
          baseAmount: settlementSummary.netAmount,
          discountAmount: 0,
          total: settlementSummary.netAmount,
          paidAmount: 0,
          status: "generated",
          paymentStatus: "unpaid",
        },
        {
          feeTypeId: catalog?.feeTypeCatalogId ?? 1,
          amount: settlementSummary.netAmount,
          waiver: 0,
          isMainItem: false,
        },
        { transaction }
      );

      await repo.upsertFinanceSettlement(
        requestRow.id,
        targetApproval.id,
        buildSettlementDefaults(requestRow, actingUserId),
        {
          workflowStage: Math.max(Number(existingSettlement?.workflowStage ?? 0), 4),
          maxStage: Math.max(Number(existingSettlement?.maxStage ?? 0), 4),
          reviewStarted: true,
          invoicesReconciled: true,
          futureBillingReviewed: true,
          releaseDeposit,
          finalDemandCollected: false,
          finalDemandInvoiceId: createdInvoiceRow.studentFeeInvoiceId,
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      if (targetApproval.status === "PENDING") {
        await repo.updateApprovalRowById(
          targetApproval.id,
          { status: "IN_PROGRESS", updatedBy: Number(actingUserId) },
          { transaction }
        );
      }

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      const workspace = await buildFinanceWorkspacePayload(
        plainUpdated,
        plainUpdated.approvals || approvalRows,
        { transaction }
      );

      return {
        ...workspace,
        demandInvoice: formatDemandInvoiceSummary(createdInvoiceRow),
      };
    }
  );
}

/**
 * Records full payment for the generated demand invoice (`student_fee_payment` + `payment_item`),
 * marks the demand invoice `paid`, issues Financial NOC (`NOC-FIN-xxxxxx`), and marks
 * pre-existing open invoices `settled` — all in a single atomic transaction.
 */
export async function recordFinanceDemandPayment({ requestId, body = {}, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertFinanceOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_DEMAND_PAYMENT,
    async ({ transaction }) => {
      const { requestRow, approvalRows, targetApproval } =
        await loadRequestAndApprovalForDepartment(requestId, "FINANCE", {
          transaction,
          lock: true,
        });

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot record demand payment because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `FINANCE clearance is already finalized as '${targetApproval.status}'`,
          400
        );
      }

      const existingSettlement = await repo.findFinanceSettlementByRequestId(requestRow.id, {
        lock: true,
        transaction,
      });

      if (!existingSettlement?.finalDemandInvoiceId) {
        throw httpError(
          "No demand invoice found for this request. Generate the demand invoice first.",
          400
        );
      }

      const demandInvoice = await repo.findStudentFeeInvoiceById(
        existingSettlement.finalDemandInvoiceId,
        { lock: true, transaction }
      );
      if (!demandInvoice) {
        throw httpError(
          `Demand invoice with ID ${existingSettlement.finalDemandInvoiceId} not found`,
          404
        );
      }

      const requestedPaymentRef = String(
        body.paymentReference || body.referenceNumber || ""
      ).trim();

      if (requestedPaymentRef) {
        const dup = await repo.findSettlementByPaymentReference(
          requestRow.universityId,
          requestedPaymentRef,
          requestRow.id,
          { transaction }
        );
        if (dup) {
          throw httpError(
            `Payment reference '${requestedPaymentRef}' is already used on request ID ${dup.studentDeactiveRequestId}`,
            409
          );
        }
      }

      const invoiceTotal = toMoneyNumber(demandInvoice.total ?? 0);
      const invoicePaid = toMoneyNumber(demandInvoice.paidAmount ?? 0);
      const dueAmount = Math.max(0, decimalSubtract(invoiceTotal, invoicePaid));

      let paymentExecution = null;
      let resolvedRef = requestedPaymentRef;
      let resolvedTransactionId = String(body.transactionId || "").trim();

      if (demandInvoice.paymentStatus !== "paid" && dueAmount > 0) {
        if (
          body.amount !== undefined &&
          Math.abs(toMoneyNumber(body.amount) - dueAmount) > 0.009
        ) {
          throw httpError(
            `Full demand amount (${dueAmount}) is required for settlement demand payment`,
            400
          );
        }

        resolvedRef = resolvedRef || uuidv4();
        resolvedTransactionId = resolvedTransactionId || uuidv4();
        const paymentDate = body.paymentDate || todayDateString();

        paymentExecution = await executeStudentFeePaymentInTx({
          body: {
            universityId: requestRow.universityId,
            instituteId: requestRow.instituteId,
            campusId: requestRow.campusId ?? null,
            payeeId: requestRow.studentId,
            payeeType: "STUDENT",
            paymentType: "INCOMING",
            amount: dueAmount,
            paymentMethod: body.paymentMethod || "cash",
            paymentDate,
            referenceNumber: resolvedRef,
            transactionId: resolvedTransactionId,
            receivedBy: body.receivedBy ?? null,
            remark:
              body.remark ??
              body.remarks ??
              `Settlement demand payment for ${formatClearanceRef(requestRow.id)}`,
            paymentItems: [
              {
                referenceId: demandInvoice.studentFeeInvoiceId,
                referenceType: "STUDENT_FEE_INVOICE",
                amount: dueAmount,
              },
            ],
          },
          createdBy: Number(actingUserId),
          transaction,
          requireFullDemandPayment: true,
        });
      } else if (!resolvedRef) {
        const latestPayment = await repo.findLatestPaymentForInvoice(
          demandInvoice.studentFeeInvoiceId,
          { transaction }
        );
        resolvedRef = String(
          existingSettlement.paymentReference ||
            latestPayment?.referenceNumber ||
            latestPayment?.transactionId ||
            (latestPayment?.studentFeePaymentId
              ? `PAY-${latestPayment.studentFeePaymentId}`
              : "")
        ).trim();
      }

      await repo.upsertFinanceSettlement(
        requestRow.id,
        targetApproval.id,
        buildSettlementDefaults(requestRow, actingUserId),
        {
          reviewStarted: true,
          invoicesReconciled: true,
          futureBillingReviewed: true,
          finalDemandCollected: true,
          ...(resolvedRef ? { paymentReference: resolvedRef } : {}),
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      const shouldIssueNoc = body.issueNoc !== false;
      if (shouldIssueNoc) {
        await finalizeFinanceApprovalWithinTx({
          requestRow,
          approvalRows,
          finApproval: targetApproval,
          body: {
            paymentReference: resolvedRef,
            finalDemandCollected: true,
            invoicesReconciled: true,
            futureBillingReviewed: true,
            ...(body.remarks !== undefined ? { remarks: body.remarks } : {}),
          },
          actingUserId,
          transaction,
          requireChecklist: true,
        });
      }

      const [updatedRequest, updatedDemandInvoice] = await Promise.all([
        repo.findDeactiveRequestById(requestRow.id, { transaction }),
        repo.findStudentFeeInvoiceById(demandInvoice.studentFeeInvoiceId, { transaction }),
      ]);
      const plainUpdated = toPlain(updatedRequest);
      const workspace = await buildFinanceWorkspacePayload(
        plainUpdated,
        plainUpdated.approvals || approvalRows,
        { transaction }
      );

      return {
        ...workspace,
        demandInvoice: formatDemandInvoiceSummary(updatedDemandInvoice),
        paymentTransaction: paymentExecution
          ? {
              studentFeePaymentId: paymentExecution.studentFeePaymentId,
              amount: paymentExecution.paymentTotal,
              referenceNumber: resolvedRef,
              transactionId: resolvedTransactionId || null,
            }
          : null,
      };
    }
  );
}
