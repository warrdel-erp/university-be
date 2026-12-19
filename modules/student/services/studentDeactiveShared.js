import * as repo from "../repository/studentDeactiveRequestRepository.js";
import * as awsServices from "../../../utility/awsServices.js";
import { getTenantStore } from "../../../utility/requestContext.js";
import { parseJsonColumnValue } from "../../../utility/jsonColumn.js";
import {
  decimalAdd,
  decimalMultiply,
  decimalSubtract,
  decimalSum,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";
import { isCatalogItemRefundable } from "../../finance/services/refundFeePolicyService.js";
import {
  isStudentStatusActive,
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_DEACTIVE_INTERMEDIATE_STATUS,
} from "../../../constant.js";

export function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function toPlain(row) {
  if (!row) return null;
  return typeof row.get === "function" ? row.get({ plain: true }) : row;
}

export function todayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === "string") return val.slice(0, 10);
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

export function formatClearanceRef(requestId) {
  return `CLR-${String(requestId).padStart(6, "0")}`;
}

export function generateNocNumber(department, requestId) {
  const deptCode = department === "LIBRARY" ? "LIB" : "FIN";
  return `NOC-${deptCode}-${String(requestId).padStart(6, "0")}`;
}

export function resolveActingUserId(authUser) {
  const store = getTenantStore();
  return authUser?.userId ?? authUser?.dataValues?.userId ?? store.userId ?? null;
}

export function isStudentCurrentlyActive(studentStatus) {
  return isStudentStatusActive(studentStatus);
}

export function isStudentUnderDeactive(studentStatus) {
  return studentStatus === STUDENT_DEACTIVE_INTERMEDIATE_STATUS;
}

export function canFinalizeDeactiveStudentStatus(studentStatus) {
  return isStudentCurrentlyActive(studentStatus) || isStudentUnderDeactive(studentStatus);
}

export function buildLibraryCycleSnapshot(issuedRows = [], referenceDate = todayDateString()) {
  const books = issuedRows.map((row) => {
    const plain = toPlain(row);
    const dueDate = formatDateOnly(plain.dueDate);
    const isOverdue = Boolean(dueDate && dueDate < referenceDate);
    const activeItem = Array.isArray(plain.issuedTransactionItems)
      ? plain.issuedTransactionItems[0]
      : null;

    return {
      libraryBookIssueInventoryItemId:
        plain.libraryBookIssueInventoryItemId ??
        activeItem?.libraryBookIssueInventoryItemId ??
        null,
      libraryIssueBookTransactionId:
        plain.libraryIssueBookTransactionId ??
        activeItem?.libraryIssueBookTransactionId ??
        null,
      inventoryId: plain.inventoryId,
      accessionNumber: plain.accessionNumber,
      libraryBookId: plain.libraryBookId,
      title: plain.bookDetails?.title || null,
      isbn: plain.bookDetails?.isbn || null,
      issueDate: formatDateOnly(plain.issueDate),
      dueDate,
      isOverdue,
    };
  });

  return {
    activeBooksCount: books.length,
    overdueBooksCount: books.filter((b) => b.isOverdue).length,
    books,
  };
}

export function buildFinanceCycleSnapshot(invoiceRows = [], scheduleRows = []) {
  const invoices = [];
  let postedTotal = 0;
  let paidTotal = 0;
  let pendingDueAmount = 0;
  let unpaidInvoicesCount = 0;
  let refundableDepositTotal = 0;
  let refundableDepositPaid = 0;
  const billedScheduleIds = [];

  for (const row of invoiceRows) {
    const plain = toPlain(row);
    if (plain.isDemand === true) continue;
    const total = toMoneyNumber(plain.total ?? 0);
    const paidAmount = toMoneyNumber(plain.paidAmount ?? 0);
    const rawBalanceDue = Math.max(0, decimalSubtract(total, paidAmount));
    const isCleared = ["paid", "settled"].includes(plain.paymentStatus);
    const balanceDue = isCleared ? 0 : rawBalanceDue;

    postedTotal = decimalAdd(postedTotal, total);
    paidTotal = decimalAdd(paidTotal, paidAmount);
    pendingDueAmount = decimalAdd(pendingDueAmount, balanceDue);

    if (!isCleared && balanceDue > 0) {
      unpaidInvoicesCount += 1;
    }
    if (plain.billingScheduleItemId != null) {
      billedScheduleIds.push(plain.billingScheduleItemId);
    }

    let invoiceRefundableAmount = 0;
    const items = [];
    for (const item of plain.feeInvoiceItems || []) {
      const netItem = Math.max(
        0,
        decimalSubtract(toMoneyNumber(item.amount ?? 0), toMoneyNumber(item.waiver ?? 0))
      );
      const isDeposit = isCatalogItemRefundable(item.feeTypeCatalog);
      if (isDeposit) {
        invoiceRefundableAmount = decimalAdd(invoiceRefundableAmount, netItem);
      }
      items.push({
        studentFeeInvoiceItemsId: item.studentFeeInvoiceItemsId ?? null,
        feeTypeId: item.feeTypeId ?? null,
        name: item.feeTypeCatalog?.name || "Fee Component",
        amount: toMoneyNumber(item.amount ?? 0),
        waiver: toMoneyNumber(item.waiver ?? 0),
        netAmount: netItem,
        refundable: isDeposit,
      });
    }

    if (invoiceRefundableAmount > 0) {
      refundableDepositTotal = decimalAdd(refundableDepositTotal, invoiceRefundableAmount);
      if (total > 0 && paidAmount > 0) {
        const paidPortion =
          paidAmount >= total
            ? invoiceRefundableAmount
            : Math.min(
                invoiceRefundableAmount,
                decimalMultiply(invoiceRefundableAmount, paidAmount / total)
              );
        refundableDepositPaid = decimalAdd(refundableDepositPaid, paidPortion);
      }
    }

    invoices.push({
      studentFeeInvoiceId: plain.studentFeeInvoiceId,
      title: plain.feePlanItem?.name || "Fee Invoice",
      createDate: formatDateOnly(plain.createDate),
      dueDate: formatDateOnly(plain.dueDate),
      paymentStatus: plain.paymentStatus,
      total,
      paidAmount,
      balanceDue,
      refundableAmount: invoiceRefundableAmount,
      items,
    });
  }

  const futureSchedules = scheduleRows.map((row) => {
    const plain = toPlain(row);
    return {
      billingScheduleItemId: plain.billingScheduleItemId,
      feePlanItemId: plain.feePlanItemId,
      name: plain.name || plain.feePlanItem?.name || "Scheduled Demand",
      plannedDate: formatDateOnly(plain.plannedDate),
      amount: toMoneyNumber(plain.amount ?? 0),
      status: plain.status,
    };
  });

  return {
    postedTotal,
    paidTotal,
    pendingDueAmount,
    unpaidInvoicesCount,
    refundableDepositTotal,
    refundableDepositPaid,
    futureUnpostedCount: futureSchedules.length,
    futureUnpostedTotal: decimalSum(futureSchedules.map((s) => s.amount)),
    invoices,
    futureSchedules,
    billedScheduleIds,
  };
}

/**
 * Queries live LIBRARY (issued books) and/or FINANCE (generated invoices + future schedules)
 * snapshots for a student. Shared by submit, Library/Finance workspaces, and Review endpoints.
 */
export async function fetchStudentDepartmentSnapshots(
  studentId,
  batchId,
  {
    includeLibrary = true,
    includeFinance = true,
    referenceDate = todayDateString(),
    transaction = undefined,
    returnRawInvoices = false,
  } = {}
) {
  const [issuedBooks, generatedInvoices] = await Promise.all([
    includeLibrary
      ? repo.findIssuedBooksForStudent(studentId, { transaction })
      : Promise.resolve([]),
    includeFinance
      ? repo.findGeneratedInvoicesForStudent(studentId, { transaction })
      : Promise.resolve([]),
  ]);

  let financeSnapshot = null;
  if (includeFinance) {
    const billedScheduleIds = generatedInvoices
      .map((inv) => inv.billingScheduleItemId)
      .filter((id) => id != null);

    const unbilledSchedules = await repo.findUnbilledSchedulesForBatch(
      batchId,
      billedScheduleIds,
      { transaction }
    );
    const { billedScheduleIds: _omitted, ...restFinance } =
      buildFinanceCycleSnapshot(generatedInvoices, unbilledSchedules);
    financeSnapshot = restFinance;
  }

  return {
    librarySnapshot: includeLibrary
      ? buildLibraryCycleSnapshot(issuedBooks, referenceDate)
      : null,
    financeSnapshot,
    ...(returnRawInvoices ? { rawInvoices: generatedInvoices } : {}),
  };
}

export async function resolveSupportingDocuments(existingDocs = [], files = null) {
  const parsedDocs = parseJsonColumnValue(existingDocs);
  const docs = Array.isArray(parsedDocs) ? [...parsedDocs] : [];
  if (!files || typeof files !== "object") {
    return docs.length > 0 ? docs : null;
  }

  const fileList = [];
  for (const entry of Object.values(files)) {
    if (Array.isArray(entry)) {
      fileList.push(...entry);
    } else if (entry) {
      fileList.push(entry);
    }
  }

  for (const file of fileList) {
    const fileData = file?.data ?? file?.buffer;
    if (!file || !fileData) continue;
    const uploaded = await awsServices.uploadFile(file);
    docs.push({
      fileName: file.name || file.originalname || "document",
      fileUrl: uploaded.Location,
      s3Key: uploaded.Key || null,
    });
  }

  return docs.length > 0 ? docs : null;
}

/**
 * Generates fresh signed download URLs for stored S3 document entries when an `s3Key` exists.
 */
export function signSupportingDocumentList(docs) {
  const parsedDocs = parseJsonColumnValue(docs);
  if (!Array.isArray(parsedDocs)) return parsedDocs ?? null;
  if (typeof awsServices.getSignedFileUrl !== "function") return parsedDocs;

  return parsedDocs.map((doc) => {
    if (!doc || typeof doc !== "object" || !doc.s3Key) {
      return doc;
    }
    return {
      ...doc,
      fileUrl: awsServices.getSignedFileUrl(doc.s3Key, doc.fileUrl ?? null),
    };
  });
}

export function formatStudentSummary(student) {
  if (!student) return null;
  const plain = toPlain(student);
  const fullName = [plain.firstName, plain.middleName, plain.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return {
    studentId: plain.studentId,
    name: fullName || null,
    firstName: plain.firstName,
    middleName: plain.middleName,
    lastName: plain.lastName,
    scholarNumber: plain.scholarNumber,
    enrollNumber: plain.enrollNumber,
    admissionNumber: plain.admissionNumber,
    studentStatus: plain.studentStatus || "active",
    course: plain.course ? toPlain(plain.course) : null,
    batch: plain.batch ? toPlain(plain.batch) : null,
  };
}

export function formatPenaltyRow(row) {
  if (!row) return null;
  const plain = toPlain(row);
  const book = plain.libraryIssueItem?.inventory?.bookDetails;
  return {
    id: plain.id,
    penaltyRef: plain.penaltyRef,
    studentDeactiveRequestId: plain.studentDeactiveRequestId,
    approvalId: plain.approvalId,
    libraryBookIssueInventoryItemId: plain.libraryBookIssueInventoryItemId ?? null,
    inventoryId: plain.inventoryId ?? null,
    libraryIssueBookTransactionId:
      plain.libraryIssueItem?.libraryIssueBookTransactionId ?? null,
    accessionNumber: plain.libraryIssueItem?.inventory?.accessionNumber ?? null,
    bookTitle: book?.title ?? null,
    department: plain.department,
    penaltyType: plain.penaltyType,
    proposedAmount: toMoneyNumber(plain.proposedAmount ?? 0),
    approvedAmount:
      plain.approvedAmount != null ? toMoneyNumber(plain.approvedAmount) : null,
    reason: plain.reason,
    supportingEvidence: signSupportingDocumentList(plain.supportingEvidence ?? null),
    status: plain.status,
    proposedBy: plain.proposedBy,
    proposer: plain.proposer ? toPlain(plain.proposer) : null,
    proposedAt: plain.proposedAt,
    decidedBy: plain.decidedBy ?? null,
    decider: plain.decider ? toPlain(plain.decider) : null,
    decidedAt: plain.decidedAt ?? null,
    decisionRemarks: plain.decisionRemarks ?? null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export function summarizePenalties(penaltyRows = [], department = null) {
  const plainRows = penaltyRows.map(toPlain);
  const scopedRows = department
    ? plainRows.filter((p) => p.department === department)
    : plainRows;
  const activeRows = scopedRows.filter((p) => p.status !== "WITHDRAWN");

  const pendingRows = activeRows.filter((p) => p.status === "PENDING");
  const approvedRows = activeRows.filter((p) => p.status === "APPROVED");
  const rejectedRows = activeRows.filter((p) => p.status === "REJECTED");

  let penaltyApprovalStatus = "NONE";
  if (pendingRows.length > 0) {
    penaltyApprovalStatus = "PENDING";
  } else if (approvedRows.length > 0) {
    penaltyApprovalStatus = "APPROVED";
  } else if (rejectedRows.length > 0) {
    penaltyApprovalStatus = "REJECTED";
  }

  const totalProposedPenalty = decimalSum(
    activeRows.map((p) => toMoneyNumber(p.proposedAmount ?? 0))
  );
  const awaitingApprovalPenaltyTotal = decimalSum(
    pendingRows.map((p) => toMoneyNumber(p.proposedAmount ?? 0))
  );
  const approvedPenaltyTotal = decimalSum(
    approvedRows.map((p) => toMoneyNumber(p.approvedAmount ?? p.proposedAmount ?? 0))
  );

  return {
    penaltyApprovalStatus,
    pendingCount: pendingRows.length,
    totalProposedPenalty,
    awaitingApprovalPenaltyTotal,
    approvedPenaltyTotal,
    activeDueTotal: decimalAdd(approvedPenaltyTotal, awaitingApprovalPenaltyTotal),
    penalties: activeRows.map(formatPenaltyRow),
  };
}

export function buildOperationalReadiness(libraryApproval, penaltyRows = []) {
  const plain = toPlain(libraryApproval);
  const libraryStatus = plain?.status || "PENDING";
  const penaltyMeta = summarizePenalties(penaltyRows, "LIBRARY");
  return {
    libraryStatus,
    nocNumber: plain?.nocNumber ?? null,
    nocIssuedAt: plain?.nocIssuedAt ?? null,
    penaltyApprovalStatus: penaltyMeta.penaltyApprovalStatus,
    pendingPenaltyCount: penaltyMeta.pendingCount,
    approvedPenaltyTotal: penaltyMeta.approvedPenaltyTotal,
    operationalCleared:
      libraryStatus === "APPROVED" && penaltyMeta.penaltyApprovalStatus !== "PENDING",
  };
}

export function computeFinanceSubStatus(
  finApproval,
  settlement,
  operationalReadiness
) {
  const status = finApproval?.status || "PENDING";
  if (status === "APPROVED") return "NOC Issued";
  if (status === "ON_HOLD") return "On Hold";
  if (!settlement?.reviewStarted) return "Pending Review";
  if (!operationalReadiness?.operationalCleared) return "Awaiting Departments";
  if (!settlement?.invoicesReconciled || !settlement?.futureBillingReviewed) {
    return "Under Review";
  }
  const outcome = settlement?.settlementOutcome || "NIL";
  if (
    outcome === "RECOVERABLE" &&
    (!settlement?.finalDemandCollected || !String(settlement?.paymentReference || "").trim())
  ) {
    return "Awaiting Payment";
  }
  return "Ready for Settlement";
}

export function computeSettlementNumbers({
  postedInvoicesTotal = 0,
  paymentsReceivedTotal = 0,
  feeAdjustmentsTotal = 0,
  approvedPenaltiesTotal = 0,
  refundableDepositHeld = 0,
  releaseDeposit = true,
}) {
  const revisedLiabilityTotal = Math.max(
    0,
    decimalAdd(
      Math.max(0, decimalSubtract(postedInvoicesTotal, feeAdjustmentsTotal)),
      approvedPenaltiesTotal
    )
  );
  const remainingFeeDuesOrCredit = decimalSubtract(
    revisedLiabilityTotal,
    paymentsReceivedTotal
  );
  const depositReleasedAmount = releaseDeposit ? toMoneyNumber(refundableDepositHeld) : 0;
  const depositOffsetAmount = Math.min(
    depositReleasedAmount,
    Math.max(0, remainingFeeDuesOrCredit)
  );
  const signedNet = decimalSubtract(remainingFeeDuesOrCredit, depositReleasedAmount);

  let settlementOutcome = "NIL";
  if (signedNet > 0) {
    settlementOutcome = "RECOVERABLE";
  } else if (signedNet < 0) {
    settlementOutcome = "REFUNDABLE";
  }

  return {
    postedInvoicesTotal: toMoneyNumber(postedInvoicesTotal),
    paymentsReceivedTotal: toMoneyNumber(paymentsReceivedTotal),
    originalOutstanding: Math.max(
      0,
      decimalSubtract(postedInvoicesTotal, paymentsReceivedTotal)
    ),
    feeAdjustmentsTotal: toMoneyNumber(feeAdjustmentsTotal),
    approvedPenaltiesTotal: toMoneyNumber(approvedPenaltiesTotal),
    revisedLiabilityTotal,
    remainingFeeDuesOrCredit,
    refundableDepositHeld: toMoneyNumber(refundableDepositHeld),
    depositReleasedAmount,
    depositOffsetAmount,
    settlementOutcome,
    netAmount: Math.abs(toMoneyNumber(signedNet)),
    signedNet: toMoneyNumber(signedNet),
  };
}

export function formatApprovalRow(row, penaltyRows = [], options = {}) {
  if (!row) return null;
  const plain = toPlain(row);
  const penaltyMeta = summarizePenalties(penaltyRows, plain.department);
  const { liveLibrarySnapshot = null, liveFinanceSnapshot = null, settlementRow = null } =
    options;

  let pendingCount = Number(plain.pendingCount ?? 0);
  let dueAmount = toMoneyNumber(plain.dueAmount ?? 0);
  let refundableAmount = toMoneyNumber(plain.refundableAmount ?? 0);
  let cycleSnapshotJson = parseJsonColumnValue(plain.cycleSnapshotJson) ?? null;

  if (plain.department === "LIBRARY" && liveLibrarySnapshot) {
    pendingCount = Number(liveLibrarySnapshot.activeBooksCount ?? 0);
    dueAmount = penaltyMeta.activeDueTotal;
    cycleSnapshotJson = liveLibrarySnapshot;
  } else if (plain.department === "FINANCE" && liveFinanceSnapshot) {
    pendingCount = Number(liveFinanceSnapshot.unpaidInvoicesCount ?? 0);
    const livePendingDue = toMoneyNumber(liveFinanceSnapshot.pendingDueAmount ?? 0);
    const liveDepositPaid = toMoneyNumber(liveFinanceSnapshot.refundableDepositPaid ?? 0);
    const libPenaltyMeta = summarizePenalties(penaltyRows, "LIBRARY");
    const isFinalizedSettlement =
      plain.status === "APPROVED" && livePendingDue === 0 && Boolean(settlementRow);

    if (isFinalizedSettlement) {
      dueAmount =
        settlementRow.settlementOutcome === "RECOVERABLE"
          ? toMoneyNumber(settlementRow.netAmount ?? 0)
          : toMoneyNumber(plain.dueAmount ?? 0);
      refundableAmount =
        settlementRow.settlementOutcome === "REFUNDABLE"
          ? toMoneyNumber(settlementRow.netAmount ?? 0)
          : toMoneyNumber(plain.refundableAmount ?? 0);
    } else {
      const netPenaltyRecovery = Math.max(
        0,
        decimalSubtract(libPenaltyMeta.approvedPenaltyTotal, liveDepositPaid)
      );
      dueAmount = decimalAdd(livePendingDue, netPenaltyRecovery);
      refundableAmount =
        livePendingDue === 0
          ? Math.max(0, decimalSubtract(liveDepositPaid, libPenaltyMeta.approvedPenaltyTotal))
          : 0;
    }
    cycleSnapshotJson = liveFinanceSnapshot;
  }

  return {
    id: plain.id,
    studentDeactiveRequestId: plain.studentDeactiveRequestId,
    department: plain.department,
    status: plain.status,
    pendingCount,
    dueAmount,
    refundableAmount,
    penaltyApprovalStatus: penaltyMeta.penaltyApprovalStatus,
    totalProposedPenalty: penaltyMeta.totalProposedPenalty,
    approvedPenaltyTotal: penaltyMeta.approvedPenaltyTotal,
    cycleSnapshotJson,
    referenceNo: plain.referenceNo ?? null,
    nocNumber: plain.nocNumber ?? null,
    nocIssuedAt: plain.nocIssuedAt ?? null,
    actionBy: plain.actionBy ?? null,
    actionUser: plain.actionUser ? toPlain(plain.actionUser) : null,
    actionAt: plain.actionAt ?? null,
    remarks: plain.remarks ?? null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export function resolveTargetDepartmentForAction(viewerProfile, requestedDepartment) {
  if (viewerProfile.viewerRole === "ADMIN") {
    if (
      !requestedDepartment ||
      !STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS.includes(requestedDepartment)
    ) {
      throw httpError(
        "department ('LIBRARY' or 'FINANCE') is required when updating approval as ADMIN",
        400
      );
    }
    return requestedDepartment;
  }

  const allowedDepartment = viewerProfile.visibleDepartments[0];
  if (requestedDepartment && requestedDepartment !== allowedDepartment) {
    throw httpError(
      `Access denied: ${viewerProfile.viewerRole} role can only act on ${allowedDepartment} approval`,
      403
    );
  }
  return allowedDepartment;
}

export async function loadRequestAndApprovalForDepartment(
  requestId,
  department,
  { transaction, lock = false } = {}
) {
  const requestRow = lock
    ? await repo.findDeactiveRequestByIdForUpdate(requestId, { transaction })
    : await repo.findDeactiveRequestById(requestId, { transaction });

  if (!requestRow) {
    throw httpError(`Student deactivation request with ID ${requestId} not found`, 404);
  }

  const approvalRows = lock
    ? await repo.findApprovalsByRequestIdForUpdate(requestId, { transaction })
    : requestRow.approvals || [];

  const targetApproval = approvalRows.find((a) => a.department === department);
  if (!targetApproval) {
    throw httpError(
      `${department} approval record not found for request ID ${requestId}`,
      404
    );
  }

  return { requestRow, approvalRows, targetApproval };
}

export function assertFinanceOrAdminAccess(viewerProfile) {
  if (!["ACCOUNTANT", "ADMIN"].includes(viewerProfile.viewerRole)) {
    throw httpError(
      "Access denied: Only FINANCE (Accountant) or ADMIN can perform this action",
      403
    );
  }
}

export function assertLibraryOrAdminAccess(viewerProfile) {
  if (!["LIBRARIAN", "ADMIN"].includes(viewerProfile.viewerRole)) {
    throw httpError(
      "Access denied: Only LIBRARIAN or ADMIN can perform this action",
      403
    );
  }
}
