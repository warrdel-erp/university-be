import * as repo from "../repository/studentDeactiveRequestRepository.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { getTenantStore } from "../../../utility/requestContext.js";
import { uploadFile } from "../../../utility/awsServices.js";
import {
  decimalAdd,
  decimalMultiply,
  decimalSubtract,
  decimalSum,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";
import {
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_STATUS_VALUES,
} from "../../../constant.js";

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function toPlain(row) {
  if (!row) return null;
  return typeof row.get === "function" ? row.get({ plain: true }) : row;
}

function todayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === "string") return val.slice(0, 10);
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

function isStudentCurrentlyActive(studentStatus) {
  return studentStatus == null || studentStatus === "active";
}

function buildLibraryCycleSnapshot(issuedRows = [], referenceDate = todayDateString()) {
  const books = issuedRows.map((row) => {
    const plain = toPlain(row);
    const dueDate = formatDateOnly(plain.dueDate);
    const isOverdue = Boolean(dueDate && dueDate < referenceDate);

    return {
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

function isCatalogItemRefundable(feeTypeCatalog) {
  if (!feeTypeCatalog) return false;
  if (feeTypeCatalog.refundable === true || feeTypeCatalog.refundable === 1) {
    return true;
  }
  if (feeTypeCatalog.refundable === false || feeTypeCatalog.refundable === 0) {
    return false;
  }
  const name = String(feeTypeCatalog.name || "").toLowerCase();
  return (
    feeTypeCatalog.ledgerType === "Account Payable" &&
    (name.includes("caution") || name.includes("security deposit"))
  );
}

function buildFinanceCycleSnapshot(invoiceRows = [], scheduleRows = []) {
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
    const total = toMoneyNumber(plain.total ?? 0);
    const paidAmount = toMoneyNumber(plain.paidAmount ?? 0);
    const balanceDue = Math.max(0, decimalSubtract(total, paidAmount));

    postedTotal = decimalAdd(postedTotal, total);
    paidTotal = decimalAdd(paidTotal, paidAmount);
    pendingDueAmount = decimalAdd(pendingDueAmount, balanceDue);

    if (plain.paymentStatus !== "paid" && balanceDue > 0) {
      unpaidInvoicesCount += 1;
    }
    if (plain.billingScheduleItemId != null) {
      billedScheduleIds.push(plain.billingScheduleItemId);
    }

    let invoiceRefundableAmount = 0;
    for (const item of plain.feeInvoiceItems || []) {
      if (isCatalogItemRefundable(item.feeTypeCatalog)) {
        const netItem = Math.max(
          0,
          decimalSubtract(toMoneyNumber(item.amount ?? 0), toMoneyNumber(item.waiver ?? 0))
        );
        invoiceRefundableAmount = decimalAdd(invoiceRefundableAmount, netItem);
      }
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
      dueDate: formatDateOnly(plain.dueDate),
      paymentStatus: plain.paymentStatus,
      total,
      paidAmount,
      balanceDue,
      refundableAmount: invoiceRefundableAmount,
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
 * snapshots for a student. Shared by submit and role-scoped Review endpoints.
 */
async function fetchStudentDepartmentSnapshots(
  studentId,
  batchId,
  {
    includeLibrary = true,
    includeFinance = true,
    referenceDate = todayDateString(),
    transaction = undefined,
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
  };
}

async function resolveSupportingDocuments(existingDocs = [], files = null) {
  const docs = Array.isArray(existingDocs) ? [...existingDocs] : [];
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
    if (!file || !file.data) continue;
    const uploaded = await uploadFile(file);
    docs.push({
      fileName: file.name,
      fileUrl: uploaded.Location,
      s3Key: uploaded.Key || null,
    });
  }

  return docs.length > 0 ? docs : null;
}

function formatStudentSummary(student) {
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

function extractPenaltyMeta(approvalRow) {
  const plain = toPlain(approvalRow);
  const settlement = plain?.settlementDataJson && typeof plain.settlementDataJson === "object"
    ? plain.settlementDataJson
    : {};
  const penalties = Array.isArray(settlement.penalties) ? settlement.penalties : [];

  let penaltyApprovalStatus = settlement.penaltyApprovalStatus || null;
  if (!penaltyApprovalStatus) {
    if (penalties.some((p) => p?.status === "PENDING")) {
      penaltyApprovalStatus = "PENDING";
    } else if (penalties.some((p) => p?.status === "APPROVED")) {
      penaltyApprovalStatus = "APPROVED";
    } else if (penalties.some((p) => p?.status === "REJECTED")) {
      penaltyApprovalStatus = "REJECTED";
    } else {
      penaltyApprovalStatus = "NONE";
    }
  }

  const totalProposedPenalty =
    settlement.totalProposedPenalty != null
      ? toMoneyNumber(settlement.totalProposedPenalty)
      : decimalSum(penalties.map((p) => toMoneyNumber(p?.amount ?? 0)));

  const approvedPenaltyTotal =
    settlement.approvedPenaltyTotal != null
      ? toMoneyNumber(settlement.approvedPenaltyTotal)
      : decimalSum(
          penalties
            .filter((p) => p?.status === "APPROVED")
            .map((p) => toMoneyNumber(p?.amount ?? 0))
        );

  return {
    penaltyApprovalStatus,
    totalProposedPenalty,
    approvedPenaltyTotal,
    penalties,
  };
}

function buildOperationalReadiness(libraryApproval) {
  const plain = toPlain(libraryApproval);
  const libraryStatus = plain?.status || "PENDING";
  const penaltyMeta = extractPenaltyMeta(plain);
  return {
    libraryStatus,
    penaltyApprovalStatus: penaltyMeta.penaltyApprovalStatus,
    approvedPenaltyTotal: penaltyMeta.approvedPenaltyTotal,
    operationalCleared:
      libraryStatus === "APPROVED" && penaltyMeta.penaltyApprovalStatus !== "PENDING",
  };
}

function formatApprovalRow(row) {
  if (!row) return null;
  const plain = toPlain(row);
  const penaltyMeta = extractPenaltyMeta(plain);
  return {
    id: plain.id,
    studentDeactiveRequestId: plain.studentDeactiveRequestId,
    department: plain.department,
    status: plain.status,
    pendingCount: Number(plain.pendingCount ?? 0),
    dueAmount: toMoneyNumber(plain.dueAmount ?? 0),
    refundableAmount: toMoneyNumber(plain.refundableAmount ?? 0),
    penaltyApprovalStatus: penaltyMeta.penaltyApprovalStatus,
    totalProposedPenalty: penaltyMeta.totalProposedPenalty,
    approvedPenaltyTotal: penaltyMeta.approvedPenaltyTotal,
    cycleSnapshotJson: plain.cycleSnapshotJson ?? null,
    settlementDataJson: plain.settlementDataJson ?? null,
    referenceNo: plain.referenceNo ?? null,
    actionBy: plain.actionBy ?? null,
    actionUser: plain.actionUser ? toPlain(plain.actionUser) : null,
    actionAt: plain.actionAt ?? null,
    remarks: plain.remarks ?? null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

function computeAdminProgressFlags(plainRequest, approvals = [], liveCheck = null) {
  const lib = approvals.find((a) => a.department === "LIBRARY");
  const fin = approvals.find((a) => a.department === "FINANCE");
  const readiness = buildOperationalReadiness(lib);
  const hasPendingPenalty = readiness.penaltyApprovalStatus === "PENDING";
  const hasLiveIssuedBooks =
    liveCheck?.library != null && Number(liveCheck.library.activeBooksCount ?? 0) > 0;
  const hasLiveFinanceDues =
    liveCheck?.finance != null &&
    (Number(liveCheck.finance.pendingDueAmount ?? 0) > 0 ||
      Number(liveCheck.finance.unpaidInvoicesCount ?? 0) > 0);
  const readyForFinalApproval =
    plainRequest.overallStatus === "PENDING" &&
    readiness.operationalCleared &&
    fin?.status === "APPROVED" &&
    !hasLiveIssuedBooks &&
    !hasLiveFinanceDues;

  return {
    readyForFinalApproval,
    hasPendingPenalty,
    studentStatusApplied: Boolean(plainRequest.appliedAt),
  };
}

function formatRequestResponse(requestRow, approvals = [], options = {}) {
  const {
    includeMyApproval = false,
    includeAdminFlags = false,
    operationalReadiness = undefined,
  } = typeof options === "boolean" ? { includeMyApproval: options } : options;

  const plain = toPlain(requestRow);
  const formattedApprovals = approvals.map(formatApprovalRow);
  const adminFlags = includeAdminFlags
    ? computeAdminProgressFlags(plain, formattedApprovals)
    : {};

  return {
    id: plain.id,
    universityId: plain.universityId,
    instituteId: plain.instituteId,
    campusId: plain.campusId,
    studentId: plain.studentId,
    student: formatStudentSummary(plain.student),
    actionType: plain.actionType,
    fromStatus: plain.fromStatus,
    toStatus: plain.toStatus,
    reason: plain.reason,
    requestDate: formatDateOnly(plain.requestDate),
    effectiveDate: formatDateOnly(plain.effectiveDate),
    referenceDateType: plain.referenceDateType ?? null,
    referenceDate: formatDateOnly(plain.referenceDate),
    remarks: plain.remarks ?? null,
    additionalDetails: plain.additionalDetails ?? null,
    supportingDocuments: plain.supportingDocuments ?? null,
    impactAcknowledged: Boolean(plain.impactAcknowledged),
    overallStatus: plain.overallStatus,
    requestedBy: plain.requestedBy,
    requester: plain.requester ? toPlain(plain.requester) : null,
    completedAt: plain.completedAt ?? null,
    appliedAt: plain.appliedAt ?? null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    ...adminFlags,
    ...(operationalReadiness ? { operationalReadiness } : {}),
    ...(includeMyApproval ? { myApproval: formattedApprovals[0] || null } : {}),
    approvals: formattedApprovals,
  };
}

/**
 * Submits a student deactivation request and creates independent LIBRARY and FINANCE approval records.
 */
export async function submitStudentDeactiveRequest({ body, files, authUser }) {
  const store = getTenantStore();
  const actingUserId =
    authUser?.userId ?? authUser?.dataValues?.userId ?? store.userId;

  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  if (!STUDENT_STATUS_VALUES.includes(body.toStatus) || body.toStatus === "active") {
    throw httpError(
      `Invalid target status '${body.toStatus}'. Must be an inactive student status.`,
      400
    );
  }

  const supportingDocuments = await resolveSupportingDocuments(
    body.supportingDocuments,
    files
  );

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_REQUEST_CREATE,
    async ({ transaction }) => {
      const student = await repo.findStudentForDeactiveRequest(body.studentId, {
        lock: true,
        transaction,
      });

      if (!student) {
        throw httpError(`Student with ID ${body.studentId} not found`, 404);
      }

      if (!isStudentCurrentlyActive(student.studentStatus)) {
        throw httpError(
          `Student is already inactive (current status: '${student.studentStatus}')`,
          400
        );
      }

      const existingOpen = await repo.findOpenRequestForStudent(body.studentId, {
        transaction,
      });
      if (existingOpen) {
        throw httpError(
          `An open deactivation request (ID ${existingOpen.id}) already exists for this student`,
          409
        );
      }

      const requestDate = body.requestDate || todayDateString();
      const { librarySnapshot, financeSnapshot } =
        await fetchStudentDepartmentSnapshots(student.studentId, student.batchId, {
          includeLibrary: true,
          includeFinance: true,
          referenceDate: requestDate,
          transaction,
        });

      const resolvedCampusId = student.campusId ?? store.campusId ?? null;
      const requestPayload = {
        universityId: student.universityId,
        instituteId: student.instituteId,
        campusId: resolvedCampusId,
        studentId: student.studentId,
        actionType: body.actionType,
        fromStatus: student.studentStatus || "active",
        toStatus: body.toStatus,
        reason: body.reason,
        requestDate,
        effectiveDate: body.effectiveDate,
        referenceDateType: body.referenceDateType ?? null,
        referenceDate: body.referenceDate ?? null,
        remarks: body.remarks ?? null,
        additionalDetails: body.additionalDetails ?? null,
        supportingDocuments,
        impactAcknowledged: Boolean(body.impactAcknowledged),
        overallStatus: "PENDING",
        requestedBy: Number(actingUserId),
        createdBy: Number(actingUserId),
      };

      const approvalPayloads = [
        {
          universityId: student.universityId,
          instituteId: student.instituteId,
          campusId: resolvedCampusId,
          studentId: student.studentId,
          department: "LIBRARY",
          status: "PENDING",
          pendingCount: librarySnapshot.activeBooksCount,
          dueAmount: 0.0,
          refundableAmount: 0.0,
          cycleSnapshotJson: librarySnapshot,
          createdBy: Number(actingUserId),
        },
        {
          universityId: student.universityId,
          instituteId: student.instituteId,
          campusId: resolvedCampusId,
          studentId: student.studentId,
          department: "FINANCE",
          status: "PENDING",
          pendingCount: financeSnapshot.unpaidInvoicesCount,
          dueAmount: financeSnapshot.pendingDueAmount,
          refundableAmount: financeSnapshot.refundableDepositPaid,
          cycleSnapshotJson: financeSnapshot,
          createdBy: Number(actingUserId),
        },
      ];

      const created = await repo.createDeactiveRequestWithApprovals(
        requestPayload,
        approvalPayloads,
        { transaction }
      );

      const plainCreated = toPlain(created);
      return formatRequestResponse(plainCreated, plainCreated.approvals || [], {
        includeAdminFlags: true,
      });
    }
  );
}

/**
 * Lists student deactivation requests filtered strictly according to the caller's role:
 * - LIBRARIAN -> only LIBRARY approvals/requests
 * - ACCOUNTANT -> only FINANCE approvals/requests
 * - ADMIN -> all requests with both LIBRARY and FINANCE approvals
 */
export async function listStudentDeactiveRequests({ query = {}, authUser }) {
  const viewerProfile = await repo.resolveUserRoleProfile(authUser);

  if (
    viewerProfile.viewerRole !== "ADMIN" &&
    query.department &&
    !viewerProfile.visibleDepartments.includes(query.department)
  ) {
    throw httpError(
      `Access denied: ${viewerProfile.viewerRole} role can only view ${viewerProfile.visibleDepartments.join(", ")} requests`,
      403
    );
  }

  const pagination = {
    page: query.page ?? 1,
    limit: query.limit ?? 20,
  };

  if (viewerProfile.viewerRole !== "ADMIN") {
    const department = viewerProfile.visibleDepartments[0];
    const result = await repo.findDepartmentScopedRequests(department, query, pagination);

    const readinessByRequestId = new Map();
    if (department === "FINANCE" && Array.isArray(result.libraryReadinessRows)) {
      for (const libRow of result.libraryReadinessRows) {
        const plainLib = toPlain(libRow);
        readinessByRequestId.set(
          plainLib.studentDeactiveRequestId,
          buildOperationalReadiness(plainLib)
        );
      }
    }

    const requests = result.rows.map((approvalRow) => {
      const plainApproval = toPlain(approvalRow);
      const { deactiveRequest, ...approvalOnly } = plainApproval;
      return formatRequestResponse(deactiveRequest, [approvalOnly], {
        includeMyApproval: true,
        operationalReadiness:
          department === "FINANCE"
            ? readinessByRequestId.get(deactiveRequest.id) ||
              buildOperationalReadiness(null)
            : undefined,
      });
    });

    return {
      viewerRole: viewerProfile.viewerRole,
      visibleDepartments: viewerProfile.visibleDepartments,
      counts: result.counts,
      requests,
      pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
      },
    };
  }

  const result = await repo.findAllRequestsForAdmin(query, pagination);
  const approvalsByRequestId = new Map();
  for (const approval of result.approvals) {
    const plainApproval = toPlain(approval);
    const list = approvalsByRequestId.get(plainApproval.studentDeactiveRequestId) || [];
    list.push(plainApproval);
    approvalsByRequestId.set(plainApproval.studentDeactiveRequestId, list);
  }

  const requests = result.rows.map((reqRow) => {
    const plainReq = toPlain(reqRow);
    const deptApprovals = approvalsByRequestId.get(plainReq.id) || [];
    return formatRequestResponse(plainReq, deptApprovals, {
      includeAdminFlags: true,
    });
  });

  return {
    viewerRole: viewerProfile.viewerRole,
    visibleDepartments: viewerProfile.visibleDepartments,
    counts: result.counts,
    requests,
    pagination: {
      total: result.total,
      page: result.page,
      limit: result.limit,
    },
  };
}

function resolveTargetDepartmentForAction(viewerProfile, requestedDepartment) {
  if (viewerProfile.viewerRole === "ADMIN") {
    if (!requestedDepartment || !STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS.includes(requestedDepartment)) {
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

function mergeLibraryPenaltySettlement({
  currentSettlementData,
  incomingSettlementData,
  dueAmount,
  remarks,
}) {
  const existing =
    currentSettlementData && typeof currentSettlementData === "object"
      ? { ...currentSettlementData }
      : {};
  const existingMeta = extractPenaltyMeta({ settlementDataJson: existing });
  const hasIncomingSettlement = incomingSettlementData !== undefined;
  const incoming =
    incomingSettlementData && typeof incomingSettlementData === "object"
      ? { ...incomingSettlementData }
      : null;

  if (incoming && Array.isArray(incoming.penalties)) {
    if (
      existingMeta.penaltyApprovalStatus === "APPROVED" ||
      existingMeta.penaltyApprovalStatus === "REJECTED"
    ) {
      throw httpError(
        `LIBRARY penalties are already decided as '${existingMeta.penaltyApprovalStatus}' and cannot be modified`,
        400
      );
    }

    const normalizedPenalties = incoming.penalties.map((item, idx) => {
      const amount = toMoneyNumber(item?.amount ?? 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw httpError("Each proposed penalty must have a positive amount", 400);
      }
      return {
        ref: item?.ref || `PN-${String(idx + 1).padStart(3, "0")}`,
        category: item?.category || "Library penalty",
        reason: item?.reason || remarks || "Library recovery",
        amount,
        tx: item?.tx ?? null,
        status: "PENDING",
        decidedBy: null,
        decidedAt: null,
        decisionRemarks: null,
      };
    });

    const totalProposedPenalty = decimalSum(normalizedPenalties.map((p) => p.amount));
    return {
      settlementDataJson: {
        ...existing,
        ...incoming,
        penalties: normalizedPenalties,
        penaltyApprovalStatus: normalizedPenalties.length > 0 ? "PENDING" : "NONE",
        totalProposedPenalty,
        approvedPenaltyTotal: 0,
        ...(normalizedPenalties.length === 0
          ? {
              penaltyDecidedBy: null,
              penaltyDecidedAt: null,
              penaltyDecisionRemarks: null,
            }
          : {}),
      },
      resolvedDueAmount: normalizedPenalties.length > 0 ? totalProposedPenalty : 0,
    };
  }

  if (dueAmount !== undefined && toMoneyNumber(dueAmount) > 0) {
    if (existingMeta.penaltyApprovalStatus === "NONE") {
      const amt = toMoneyNumber(dueAmount);
      return {
        settlementDataJson: {
          ...existing,
          ...(incoming || {}),
          penalties: [
            {
              ref: "PN-001",
              category: "Library penalty",
              reason: remarks || "Proposed library recovery",
              amount: amt,
              tx: null,
              status: "PENDING",
              decidedBy: null,
              decidedAt: null,
              decisionRemarks: null,
            },
          ],
          penaltyApprovalStatus: "PENDING",
          totalProposedPenalty: amt,
          approvedPenaltyTotal: 0,
        },
        resolvedDueAmount: amt,
      };
    }
  }

  const preservedDueAmount =
    existingMeta.penaltyApprovalStatus === "APPROVED"
      ? existingMeta.approvedPenaltyTotal
      : existingMeta.penaltyApprovalStatus === "PENDING"
      ? existingMeta.totalProposedPenalty
      : existingMeta.penaltyApprovalStatus === "REJECTED"
      ? 0
      : dueAmount;

  if (hasIncomingSettlement) {
    const {
      penalties: _ignoredPenalties,
      penaltyApprovalStatus: _ignoredStatus,
      totalProposedPenalty: _ignoredProposed,
      approvedPenaltyTotal: _ignoredApproved,
      penaltyDecidedBy: _ignoredDecidedBy,
      penaltyDecidedAt: _ignoredDecidedAt,
      penaltyDecisionRemarks: _ignoredDecisionRemarks,
      ...safeIncoming
    } = incoming || {};

    return {
      settlementDataJson: {
        ...existing,
        ...safeIncoming,
      },
      resolvedDueAmount: preservedDueAmount,
    };
  }

  return {
    settlementDataJson: undefined,
    resolvedDueAmount: preservedDueAmount,
  };
}

/**
 * Updates a department approval row (`IN_PROGRESS`, `BLOCKED`, `APPROVED`, `REJECTED`).
 * Enforces Fee & Finance as the last clearance and Option B (no auto-deactivation;
 * ADMIN must execute final decision after both departments clear).
 */
export async function updateStudentDeactiveApprovalStatus({
  requestId,
  body,
  authUser,
}) {
  const store = getTenantStore();
  const actingUserId =
    authUser?.userId ?? authUser?.dataValues?.userId ?? store.userId;

  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  if (body.status === "REJECTED" && !String(body.remarks || "").trim()) {
    throw httpError("remarks is required when rejecting an approval request", 400);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  const targetDepartment = resolveTargetDepartmentForAction(
    viewerProfile,
    body.department
  );

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_APPROVAL_UPDATE,
    async ({ transaction }) => {
      const requestRow = await repo.findDeactiveRequestByIdForUpdate(requestId, {
        transaction,
      });

      if (!requestRow) {
        throw httpError(`Student deactivation request with ID ${requestId} not found`, 404);
      }

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot update approval because request is already '${requestRow.overallStatus}'`,
          400
        );
      }

      const approvalRows = await repo.findApprovalsByRequestIdForUpdate(requestId, {
        transaction,
      });
      const targetApproval = approvalRows.find(
        (row) => row.department === targetDepartment
      );

      if (!targetApproval) {
        throw httpError(
          `${targetDepartment} approval record not found for request ID ${requestId}`,
          404
        );
      }

      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `${targetDepartment} approval is already finalized as '${targetApproval.status}'`,
          400
        );
      }

      const libraryApproval = approvalRows.find((row) => row.department === "LIBRARY");
      if (targetDepartment === "FINANCE" && body.status === "APPROVED") {
        if (!libraryApproval || libraryApproval.status !== "APPROVED") {
          throw httpError(
            `Cannot finalize FINANCE approval until LIBRARY clearance is approved (current status: '${libraryApproval?.status || "PENDING"}')`,
            400
          );
        }
        const libPenaltyMeta = extractPenaltyMeta(libraryApproval);
        if (libPenaltyMeta.penaltyApprovalStatus === "PENDING") {
          throw httpError(
            "Pending LIBRARY penalty must be approved or rejected by ADMIN before finalizing FINANCE clearance",
            400
          );
        }
      }

      let studentBatchId = null;
      if (targetDepartment === "FINANCE") {
        const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
          transaction,
        });
        studentBatchId = student?.batchId ?? null;
      }

      const { librarySnapshot, financeSnapshot } =
        await fetchStudentDepartmentSnapshots(requestRow.studentId, studentBatchId, {
          includeLibrary: targetDepartment === "LIBRARY",
          includeFinance: targetDepartment === "FINANCE",
          transaction,
        });

      if (targetDepartment === "LIBRARY" && body.status === "APPROVED") {
        const activeBooksCount = librarySnapshot?.activeBooksCount ?? 0;
        if (activeBooksCount > 0) {
          throw httpError(
            `Cannot approve LIBRARY clearance: student still has ${activeBooksCount} active issued book(s). Return all books before approving clearance.`,
            400
          );
        }
      }

      const libPenaltyMeta = extractPenaltyMeta(libraryApproval);
      if (targetDepartment === "FINANCE" && body.status === "APPROVED") {
        const unpaidInvoicesCount = financeSnapshot?.unpaidInvoicesCount ?? 0;
        const pendingDueAmount = financeSnapshot?.pendingDueAmount ?? 0;
        if (unpaidInvoicesCount > 0 || pendingDueAmount > 0) {
          throw httpError(
            `Cannot approve FINANCE clearance: student still has ${unpaidInvoicesCount} unpaid invoice(s) with pending due of ${pendingDueAmount}. Settle all dues before approving clearance.`,
            400
          );
        }

        const depositPaid = financeSnapshot?.refundableDepositPaid ?? 0;
        const resolvedRefundable =
          body.refundableAmount !== undefined
            ? toMoneyNumber(body.refundableAmount)
            : Math.max(0, decimalSubtract(depositPaid, libPenaltyMeta.approvedPenaltyTotal));
        const hasFinancialSettlement =
          libPenaltyMeta.approvedPenaltyTotal > 0 ||
          depositPaid > 0 ||
          resolvedRefundable > 0;
        const effectiveReferenceNo =
          body.referenceNo !== undefined ? body.referenceNo : targetApproval.referenceNo;

        if (hasFinancialSettlement && !String(effectiveReferenceNo || "").trim()) {
          throw httpError(
            "referenceNo is required when approving FINANCE clearance with refundable deposits or approved penalties",
            400
          );
        }
      }

      const now = new Date();
      const approvalPatch = {
        status: body.status,
        actionBy: Number(actingUserId),
        actionAt: now,
        updatedBy: Number(actingUserId),
      };

      if (body.remarks !== undefined) approvalPatch.remarks = body.remarks;
      if (body.pendingCount !== undefined) approvalPatch.pendingCount = body.pendingCount;
      if (body.refundableAmount !== undefined) {
        approvalPatch.refundableAmount = body.refundableAmount;
      }
      if (body.referenceNo !== undefined) approvalPatch.referenceNo = body.referenceNo;

      if (targetDepartment === "LIBRARY") {
        if (librarySnapshot) {
          approvalPatch.cycleSnapshotJson = librarySnapshot;
          approvalPatch.pendingCount = librarySnapshot.activeBooksCount;
        }
        const merged = mergeLibraryPenaltySettlement({
          currentSettlementData: targetApproval.settlementDataJson,
          incomingSettlementData: body.settlementDataJson,
          dueAmount: body.dueAmount,
          remarks: body.remarks,
        });
        if (merged.settlementDataJson !== undefined) {
          approvalPatch.settlementDataJson = merged.settlementDataJson;
        }
        if (merged.resolvedDueAmount !== undefined) {
          approvalPatch.dueAmount = merged.resolvedDueAmount;
        }
      } else {
        if (financeSnapshot) {
          approvalPatch.cycleSnapshotJson = financeSnapshot;
          approvalPatch.pendingCount = financeSnapshot.unpaidInvoicesCount;
          const netPenaltyRecovery = Math.max(
            0,
            decimalSubtract(
              libPenaltyMeta.approvedPenaltyTotal,
              financeSnapshot.refundableDepositPaid ?? 0
            )
          );
          if (financeSnapshot.pendingDueAmount > 0 || body.dueAmount === undefined) {
            approvalPatch.dueAmount = decimalAdd(
              financeSnapshot.pendingDueAmount,
              netPenaltyRecovery
            );
          } else {
            approvalPatch.dueAmount = body.dueAmount;
          }
        } else if (body.dueAmount !== undefined) {
          approvalPatch.dueAmount = body.dueAmount;
        }
        if (body.settlementDataJson !== undefined) {
          approvalPatch.settlementDataJson = body.settlementDataJson;
        }
      }

      await repo.updateApprovalRowById(targetApproval.id, approvalPatch, {
        transaction,
      });

      if (body.status === "REJECTED") {
        await repo.updateDeactiveRequestById(
          requestRow.id,
          {
            overallStatus: "REJECTED",
            completedAt: now,
            updatedBy: Number(actingUserId),
          },
          { transaction }
        );
      }

      const updatedRequest = await repo.findDeactiveRequestById(requestRow.id, {
        transaction,
      });
      const plainUpdated = toPlain(updatedRequest);
      const allApprovals = plainUpdated?.approvals || [];

      if (viewerProfile.viewerRole !== "ADMIN") {
        const ownApproval = allApprovals.filter(
          (a) => a.department === targetDepartment
        );
        const latestLib = allApprovals.find((a) => a.department === "LIBRARY");
        return {
          ...formatRequestResponse(plainUpdated, ownApproval, {
            includeMyApproval: true,
            operationalReadiness:
              targetDepartment === "FINANCE"
                ? buildOperationalReadiness(latestLib)
                : undefined,
          }),
          studentStatusApplied: false,
        };
      }

      return formatRequestResponse(plainUpdated, allApprovals, {
        includeAdminFlags: true,
      });
    }
  );
}

function buildSynthesizedActivityHistory(plainRequest, visibleApprovals = []) {
  const history = [
    {
      eventLogId: null,
      eventType: AUDIT_EVENTS.STUDENT_DEACTIVE_REQUEST_CREATE,
      action: "CREATE",
      entity: "student_deactive_requests",
      entityId: String(plainRequest.id),
      title: `${plainRequest.actionType} requested`,
      actor: plainRequest.requester ? toPlain(plainRequest.requester) : null,
      timestamp: plainRequest.createdAt,
      details: {
        fromStatus: plainRequest.fromStatus,
        toStatus: plainRequest.toStatus,
        reason: plainRequest.reason,
      },
    },
  ];

  for (const approval of visibleApprovals) {
    if (approval.actionAt) {
      history.push({
        eventLogId: null,
        eventType: AUDIT_EVENTS.STUDENT_DEACTIVE_APPROVAL_UPDATE,
        action: "UPDATE",
        entity: "student_deactive_request_approvals",
        entityId: String(approval.id),
        title: `${approval.department} marked ${approval.status}`,
        actor: approval.actionUser ? toPlain(approval.actionUser) : null,
        timestamp: approval.actionAt,
        details: {
          department: approval.department,
          status: approval.status,
          referenceNo: approval.referenceNo ?? null,
          remarks: approval.remarks ?? null,
        },
      });
    }
  }

  if (plainRequest.completedAt && ["APPROVED", "REJECTED"].includes(plainRequest.overallStatus)) {
    history.push({
      eventLogId: null,
      eventType: AUDIT_EVENTS.STUDENT_DEACTIVE_FINAL_DECISION,
      action: "UPDATE",
      entity: "student_deactive_requests",
      entityId: String(plainRequest.id),
      title: `Final decision ${plainRequest.overallStatus}`,
      actor: null,
      timestamp: plainRequest.completedAt,
      details: {
        overallStatus: plainRequest.overallStatus,
        appliedAt: plainRequest.appliedAt ?? null,
      },
    });
  }

  return history.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

function buildFinancialReviewSection(
  plainRequest,
  allApprovals,
  viewerRole,
  liveFinanceSnapshot = null
) {
  if (viewerRole === "LIBRARIAN") {
    return null;
  }

  const libApproval = allApprovals.find((a) => a.department === "LIBRARY");
  const finApproval = allApprovals.find((a) => a.department === "FINANCE");
  const libMeta = extractPenaltyMeta(libApproval);

  const departmentPenalties = [];
  if (libMeta.penalties.length > 0 || libMeta.totalProposedPenalty > 0) {
    departmentPenalties.push({
      department: "LIBRARY",
      approvalStatus: libMeta.penaltyApprovalStatus,
      totalProposedPenalty: libMeta.totalProposedPenalty,
      approvedPenaltyTotal: libMeta.approvedPenaltyTotal,
      canDecide:
        viewerRole === "ADMIN" &&
        plainRequest.overallStatus === "PENDING" &&
        libMeta.penaltyApprovalStatus === "PENDING" &&
        finApproval?.status !== "APPROVED",
      penalties: libMeta.penalties,
    });
  }

  const formattedFin = formatApprovalRow(finApproval);
  return {
    departmentPenalties,
    approvedRecoveriesTotal: libMeta.approvedPenaltyTotal,
    financeSnapshot: formattedFin?.cycleSnapshotJson ?? null,
    liveFinanceSnapshot,
    financeSettlement: formattedFin
      ? {
          id: formattedFin.id,
          status: formattedFin.status,
          pendingCount: formattedFin.pendingCount,
          dueAmount: formattedFin.dueAmount,
          refundableAmount: formattedFin.refundableAmount,
          referenceNo: formattedFin.referenceNo,
          settlementDataJson: formattedFin.settlementDataJson,
          actionBy: formattedFin.actionBy,
          actionUser: formattedFin.actionUser,
          actionAt: formattedFin.actionAt,
          remarks: formattedFin.remarks,
        }
      : null,
  };
}

function buildRoleScopedLiveCheck(snapshots = {}) {
  return {
    checkedAt: new Date().toISOString(),
    ...(snapshots.librarySnapshot
      ? {
          library: {
            ...snapshots.librarySnapshot,
            allBooksReturned: snapshots.librarySnapshot.activeBooksCount === 0,
          },
        }
      : {}),
    ...(snapshots.financeSnapshot
      ? {
          finance: {
            ...snapshots.financeSnapshot,
            allDuesCleared:
              snapshots.financeSnapshot.pendingDueAmount === 0 &&
              snapshots.financeSnapshot.unpaidInvoicesCount === 0,
          },
        }
      : {}),
  };
}

function formatReviewPayload(plainRequest, viewerProfile, rawLogs = [], liveCheck = null) {
  const allApprovals = plainRequest.approvals || [];
  const visibleApprovals =
    viewerProfile.viewerRole === "ADMIN"
      ? allApprovals
      : allApprovals.filter((a) =>
          viewerProfile.visibleDepartments.includes(a.department)
        );

  const formattedVisibleApprovals = visibleApprovals.map(formatApprovalRow);
  const libApproval = allApprovals.find((a) => a.department === "LIBRARY");
  const adminFlags = computeAdminProgressFlags(
    plainRequest,
    allApprovals.map(formatApprovalRow),
    liveCheck
  );
  const operationalReadiness =
    viewerProfile.viewerRole !== "LIBRARIAN"
      ? buildOperationalReadiness(libApproval)
      : undefined;

  const activityHistory =
    rawLogs.length > 0
      ? rawLogs.map((log) => {
          const plainLog = toPlain(log);
          return {
            eventLogId: plainLog.eventLogId,
            eventId: plainLog.eventId,
            eventType: plainLog.event?.eventType || null,
            action: plainLog.action,
            entity: plainLog.entity,
            entityId: plainLog.entityId,
            actor: plainLog.event?.user ? toPlain(plainLog.event.user) : null,
            timestamp: plainLog.createdAt,
            oldData: plainLog.oldData ?? null,
            newData: plainLog.newData ?? null,
          };
        })
      : buildSynthesizedActivityHistory(plainRequest, visibleApprovals);

  return {
    viewerRole: viewerProfile.viewerRole,
    visibleDepartments: viewerProfile.visibleDepartments,
    requestDetails: {
      id: plainRequest.id,
      universityId: plainRequest.universityId,
      instituteId: plainRequest.instituteId,
      campusId: plainRequest.campusId,
      studentId: plainRequest.studentId,
      student: formatStudentSummary(plainRequest.student),
      actionType: plainRequest.actionType,
      fromStatus: plainRequest.fromStatus,
      toStatus: plainRequest.toStatus,
      reason: plainRequest.reason,
      requestDate: formatDateOnly(plainRequest.requestDate),
      effectiveDate: formatDateOnly(plainRequest.effectiveDate),
      referenceDateType: plainRequest.referenceDateType ?? null,
      referenceDate: formatDateOnly(plainRequest.referenceDate),
      remarks: plainRequest.remarks ?? null,
      additionalDetails: plainRequest.additionalDetails ?? null,
      supportingDocuments: plainRequest.supportingDocuments ?? null,
      impactAcknowledged: Boolean(plainRequest.impactAcknowledged),
      overallStatus: plainRequest.overallStatus,
      requestedBy: plainRequest.requestedBy,
      requester: plainRequest.requester ? toPlain(plainRequest.requester) : null,
      completedAt: plainRequest.completedAt ?? null,
      appliedAt: plainRequest.appliedAt ?? null,
      createdAt: plainRequest.createdAt,
      updatedAt: plainRequest.updatedAt,
      ...(viewerProfile.viewerRole === "ADMIN"
        ? {
            ...adminFlags,
            canFinalApprove: adminFlags.readyForFinalApproval,
          }
        : {
            studentStatusApplied: adminFlags.studentStatusApplied,
          }),
    },
    departmentalClearance: {
      ...(operationalReadiness ? { operationalReadiness } : {}),
      ...(liveCheck ? { liveCheck } : {}),
      approvals: formattedVisibleApprovals,
    },
    financialReview: buildFinancialReviewSection(
      plainRequest,
      allApprovals,
      viewerProfile.viewerRole,
      liveCheck?.finance ?? null
    ),
    activityHistory,
  };
}

async function buildReviewResponse(plainRequest, viewerProfile, options = {}) {
  const visibleApprovalIds = (plainRequest.approvals || [])
    .filter((a) => viewerProfile.visibleDepartments.includes(a.department))
    .map((a) => a.id);

  const includeLibrary = viewerProfile.visibleDepartments.includes("LIBRARY");
  const includeFinance = viewerProfile.visibleDepartments.includes("FINANCE");
  const studentBatchId =
    plainRequest.student?.batchId ?? plainRequest.student?.batch?.batchId ?? null;

  const [rawLogs, liveSnapshots] = await Promise.all([
    repo.findActivityLogsForDeactiveRequest(plainRequest.id, visibleApprovalIds, options),
    fetchStudentDepartmentSnapshots(plainRequest.studentId, studentBatchId, {
      includeLibrary,
      includeFinance,
      transaction: options.transaction,
    }),
  ]);

  const liveCheck = buildRoleScopedLiveCheck(liveSnapshots);
  return formatReviewPayload(plainRequest, viewerProfile, rawLogs, liveCheck);
}

/**
 * Fetches role-scoped 4-tab Review payload for Status Change Requests -> Review.
 */
export async function getStudentDeactiveRequestReview({ requestId, authUser }) {
  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  const requestRow = await repo.findDeactiveRequestById(requestId);

  if (!requestRow) {
    throw httpError(`Student deactivation request with ID ${requestId} not found`, 404);
  }

  return buildReviewResponse(toPlain(requestRow), viewerProfile);
}

/**
 * Admin decision for pending department penalty proposals in Financial Review (Tab 3).
 */
export async function decideStudentDeactivePenalty({
  requestId,
  body,
  authUser,
}) {
  const store = getTenantStore();
  const actingUserId =
    authUser?.userId ?? authUser?.dataValues?.userId ?? store.userId;

  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  if (viewerProfile.viewerRole !== "ADMIN") {
    throw httpError("Access denied: Only ADMIN can approve or reject penalties", 403);
  }

  const targetDepartment = body.department || "LIBRARY";

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_DECISION,
    async ({ transaction }) => {
      const requestRow = await repo.findDeactiveRequestByIdForUpdate(requestId, {
        transaction,
      });
      if (!requestRow) {
        throw httpError(`Student deactivation request with ID ${requestId} not found`, 404);
      }
      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot decide penalty because request is already '${requestRow.overallStatus}'`,
          400
        );
      }

      const approvalRows = await repo.findApprovalsByRequestIdForUpdate(requestId, {
        transaction,
      });
      const targetApproval = approvalRows.find(
        (row) => row.department === targetDepartment
      );
      const financeApproval = approvalRows.find(
        (row) => row.department === "FINANCE"
      );

      if (!targetApproval) {
        throw httpError(
          `${targetDepartment} approval record not found for request ID ${requestId}`,
          404
        );
      }

      if (financeApproval?.status === "APPROVED") {
        throw httpError(
          "Cannot change penalty decision after FINANCE clearance is finalized",
          400
        );
      }

      const penaltyMeta = extractPenaltyMeta(targetApproval);
      if (penaltyMeta.penaltyApprovalStatus !== "PENDING") {
        throw httpError(
          `No pending penalty found for ${targetDepartment} (current penalty status: '${penaltyMeta.penaltyApprovalStatus}')`,
          400
        );
      }

      const now = new Date();
      const decidedPenalties = penaltyMeta.penalties.map((p) =>
        p?.status === "PENDING"
          ? {
              ...p,
              status: body.decision,
              decidedBy: Number(actingUserId),
              decidedAt: now.toISOString(),
              decisionRemarks: body.remarks ?? null,
            }
          : p
      );

      const approvedPenaltyTotal =
        body.decision === "APPROVED" ? penaltyMeta.totalProposedPenalty : 0;

      const updatedSettlement = {
        ...(targetApproval.settlementDataJson || {}),
        penalties: decidedPenalties,
        penaltyApprovalStatus: body.decision,
        totalProposedPenalty: penaltyMeta.totalProposedPenalty,
        approvedPenaltyTotal,
        penaltyDecidedBy: Number(actingUserId),
        penaltyDecidedAt: now.toISOString(),
        penaltyDecisionRemarks: body.remarks ?? null,
      };

      await repo.updateApprovalRowById(
        targetApproval.id,
        {
          settlementDataJson: updatedSettlement,
          dueAmount: approvedPenaltyTotal,
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      const updatedRequest = await repo.findDeactiveRequestById(requestRow.id, {
        transaction,
      });
      return buildReviewResponse(toPlain(updatedRequest), viewerProfile, {
        transaction,
      });
    }
  );
}

/**
 * Admin final deactivation decision (Option B).
 * Approves the overall request and updates `students.student_status` only after
 * both LIBRARY and FINANCE clearances are APPROVED and no pending penalties remain.
 */
export async function finalizeStudentDeactiveRequest({
  requestId,
  body,
  authUser,
}) {
  const store = getTenantStore();
  const actingUserId =
    authUser?.userId ?? authUser?.dataValues?.userId ?? store.userId;

  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  if (viewerProfile.viewerRole !== "ADMIN") {
    throw httpError(
      "Access denied: Only ADMIN can perform final deactivation approval or rejection",
      403
    );
  }

  if (body.decision === "REJECTED" && !String(body.remarks || "").trim()) {
    throw httpError("remarks is required when rejecting a deactivation request", 400);
  }

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_FINAL_DECISION,
    async ({ transaction }) => {
      const requestRow = await repo.findDeactiveRequestByIdForUpdate(requestId, {
        transaction,
      });

      if (!requestRow) {
        throw httpError(`Student deactivation request with ID ${requestId} not found`, 404);
      }

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot finalize request because overallStatus is already '${requestRow.overallStatus}'`,
          400
        );
      }

      const approvalRows = await repo.findApprovalsByRequestIdForUpdate(requestId, {
        transaction,
      });
      const now = new Date();
      const existingDetails =
        requestRow.additionalDetails && typeof requestRow.additionalDetails === "object"
          ? { ...requestRow.additionalDetails }
          : {};

      const nextAdditionalDetails = {
        ...existingDetails,
        finalDecision: {
          decision: body.decision,
          decidedBy: Number(actingUserId),
          decidedAt: now.toISOString(),
          remarks: body.remarks ?? null,
        },
      };

      if (body.decision === "REJECTED") {
        await repo.updateDeactiveRequestById(
          requestRow.id,
          {
            overallStatus: "REJECTED",
            completedAt: now,
            additionalDetails: nextAdditionalDetails,
            updatedBy: Number(actingUserId),
          },
          { transaction }
        );

        const updated = await repo.findDeactiveRequestById(requestRow.id, {
          transaction,
        });
        const plainUpdated = toPlain(updated);
        return formatRequestResponse(plainUpdated, plainUpdated.approvals || [], {
          includeAdminFlags: true,
        });
      }

      const libraryApproval = approvalRows.find((r) => r.department === "LIBRARY");
      const financeApproval = approvalRows.find((r) => r.department === "FINANCE");

      if (!libraryApproval || libraryApproval.status !== "APPROVED") {
        throw httpError(
          `Cannot approve deactivation until LIBRARY clearance is APPROVED (current status: '${libraryApproval?.status || "PENDING"}')`,
          400
        );
      }

      const libPenaltyMeta = extractPenaltyMeta(libraryApproval);
      if (libPenaltyMeta.penaltyApprovalStatus === "PENDING") {
        throw httpError(
          "Cannot approve deactivation while LIBRARY penalty decision is still PENDING",
          400
        );
      }

      if (!financeApproval || financeApproval.status !== "APPROVED") {
        throw httpError(
          `Cannot approve deactivation until FINANCE clearance is APPROVED (current status: '${financeApproval?.status || "PENDING"}')`,
          400
        );
      }

      const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
        lock: true,
        transaction,
      });
      if (!student) {
        throw httpError(`Student with ID ${requestRow.studentId} not found`, 404);
      }
      if (!isStudentCurrentlyActive(student.studentStatus)) {
        throw httpError(
          `Student is already inactive (current status: '${student.studentStatus}')`,
          400
        );
      }

      const { librarySnapshot, financeSnapshot } = await fetchStudentDepartmentSnapshots(
        requestRow.studentId,
        student.batchId ?? null,
        {
          includeLibrary: true,
          includeFinance: true,
          transaction,
        }
      );
      const liveActiveBooks = librarySnapshot?.activeBooksCount ?? 0;
      if (liveActiveBooks > 0) {
        throw httpError(
          `Cannot finalize student deactivation: student currently has ${liveActiveBooks} active issued book(s) in LIBRARY`,
          400
        );
      }

      const liveUnpaidInvoices = financeSnapshot?.unpaidInvoicesCount ?? 0;
      const livePendingDue = financeSnapshot?.pendingDueAmount ?? 0;
      if (liveUnpaidInvoices > 0 || livePendingDue > 0) {
        throw httpError(
          `Cannot finalize student deactivation: student currently has ${liveUnpaidInvoices} unpaid invoice(s) with pending due of ${livePendingDue} in FINANCE`,
          400
        );
      }

      await repo.updateDeactiveRequestById(
        requestRow.id,
        {
          overallStatus: "APPROVED",
          completedAt: now,
          appliedAt: now,
          additionalDetails: nextAdditionalDetails,
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      const effectiveDateStr = formatDateOnly(requestRow.effectiveDate);
      const studentPatch = {
        studentStatus: requestRow.toStatus,
        cancelDate: effectiveDateStr
          ? new Date(`${effectiveDateStr}T00:00:00.000Z`)
          : now,
        cancelReason: requestRow.reason,
      };
      if (requestRow.remarks) {
        studentPatch.generalRemark = requestRow.remarks;
      }

      await repo.applyStudentDeactivationStatus(
        requestRow.studentId,
        studentPatch,
        { transaction }
      );

      const updated = await repo.findDeactiveRequestById(requestRow.id, {
        transaction,
      });
      const plainUpdated = toPlain(updated);
      return formatRequestResponse(plainUpdated, plainUpdated.approvals || [], {
        includeAdminFlags: true,
      });
    }
  );
}


