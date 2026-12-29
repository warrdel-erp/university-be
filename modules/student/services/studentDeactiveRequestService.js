import * as repo from "../repository/studentDeactiveRequestRepository.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { parseJsonColumnValue } from "../../../utility/jsonColumn.js";
import {
  decimalAdd,
  decimalSubtract,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";
import {
  ATTENDANCE_IGNORED_STATUSES,
  ATTENDANCE_PRESENT_STATUSES,
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_DEACTIVE_FINAL_STATUS,
  STUDENT_DEACTIVE_INTERMEDIATE_STATUS,
} from "../../../constant.js";
import {
  buildFinanceCycleSnapshot,
  buildLibraryCycleSnapshot,
  buildOperationalReadiness,
  canFinalizeDeactiveStudentStatus,
  computeFinanceSubStatus,
  fetchStudentDepartmentSnapshots,
  formatApprovalRow,
  formatClearanceRef,
  formatDateOnly,
  formatStudentSummary,
  generateNocNumber,
  httpError,
  isStudentCurrentlyActive,
  isStudentUnderDeactive,
  resolveActingUserId,
  resolveSupportingDocuments,
  resolveTargetDepartmentForAction,
  signSupportingDocumentList,
  summarizePenalties,
  todayDateString,
  toPlain,
} from "./studentDeactiveShared.js";
import {
  finalizeFinanceApprovalWithinTx,
} from "./studentDeactiveFinanceService.js";

export {
  getLibraryClearanceDetails,
  returnBookInLibraryClearance,
  addLibraryPenalty,
  updateLibraryPenalty,
  withdrawLibraryPenalty,
} from "./studentDeactiveLibraryService.js";

export {
  getFinanceClearanceWorkspace,
  saveFinanceProgress,
  decideFinancePenalty,
  generateFinanceDemandInvoice,
  recordFinanceDemandPayment,
  issueFinanceNoc,
  recordRefundPayment,
} from "./studentDeactiveFinanceService.js";

function computeAdminProgressFlags(
  plainRequest,
  approvals = [],
  penaltyRows = [],
  settlementRow = null,
  liveCheck = null
) {
  const lib = approvals.find((a) => a.department === "LIBRARY");
  const fin = approvals.find((a) => a.department === "FINANCE");
  const readiness = buildOperationalReadiness(lib, penaltyRows);
  const hasPendingPenalty = readiness.penaltyApprovalStatus === "PENDING";
  const hasLiveIssuedBooks =
    liveCheck?.library != null && Number(liveCheck.library.activeBooksCount ?? 0) > 0;

  const settlementExecuted = Boolean(
    settlementRow &&
      ["NIL_SETTLEMENT", "PAYMENT_RECEIVED", "REFUND_PENDING", "REFUND_PAID"].includes(
        settlementRow.executionStatus
      )
  );
  const hasNewUnpaidAfterNoc =
    settlementExecuted &&
    liveCheck?.finance != null &&
    (Number(liveCheck.finance.pendingDueAmount ?? 0) > 0 ||
      Number(liveCheck.finance.unpaidInvoicesCount ?? 0) > 0) &&
    toMoneyNumber(liveCheck.finance.postedTotal ?? 0) >
      toMoneyNumber(settlementRow?.postedInvoicesTotal ?? 0);

  const hasLiveFinanceDues =
    hasNewUnpaidAfterNoc ||
    (!settlementExecuted &&
      liveCheck?.finance != null &&
      (Number(liveCheck.finance.pendingDueAmount ?? 0) > 0 ||
        Number(liveCheck.finance.unpaidInvoicesCount ?? 0) > 0));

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
    financeSubStatus = undefined,
    penaltyRows = [],
    settlementRow = null,
    liveLibrarySnapshot = null,
    liveFinanceSnapshot = null,
    liveCheck = null,
  } = typeof options === "boolean" ? { includeMyApproval: options } : options;

  const plain = toPlain(requestRow);
  const formattedApprovals = approvals.map((a) =>
    formatApprovalRow(a, penaltyRows, {
      liveLibrarySnapshot,
      liveFinanceSnapshot,
      settlementRow,
    })
  );
  const resolvedLiveCheck =
    liveCheck ||
    (liveLibrarySnapshot || liveFinanceSnapshot
      ? buildRoleScopedLiveCheck({
          librarySnapshot: liveLibrarySnapshot,
          financeSnapshot: liveFinanceSnapshot,
        })
      : null);
  const adminFlags = includeAdminFlags
    ? computeAdminProgressFlags(
        plain,
        formattedApprovals,
        penaltyRows,
        settlementRow,
        resolvedLiveCheck
      )
    : {};

  return {
    id: plain.id,
    clearanceRef: formatClearanceRef(plain.id),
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
    additionalDetails: parseJsonColumnValue(plain.additionalDetails) ?? null,
    supportingDocuments: signSupportingDocumentList(plain.supportingDocuments ?? null),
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
    ...(financeSubStatus ? { financeSubStatus } : {}),
    ...(includeMyApproval ? { myApproval: formattedApprovals[0] || null } : {}),
    approvals: formattedApprovals,
  };
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function resolveEffectiveAttendanceDate(plain) {
  const candidates = [
    formatDateOnly(plain?.date),
    formatDateOnly(plain?.timeTableCellDateWise?.date),
  ];
  return candidates.find((val) => val && ISO_DATE_PATTERN.test(val)) || null;
}

function isNewerAttendanceEntry(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;
  if (candidate.date !== current.date) {
    return candidate.date > current.date;
  }
  return Number(candidate.attendanceId || 0) > Number(current.attendanceId || 0);
}

function formatAttendanceEntry(plain, effectiveDate) {
  return {
    attendanceId: plain.attendanceId ?? null,
    date: effectiveDate,
    attendanceStatus: plain.attendanceStatus ?? null,
    timeTableCellDateWiseId: plain.timeTableCellDateWiseId ?? null,
    timeTableCellId: plain.timeTableCellId ?? null,
    classSectionTermId: plain.classSectionTermId ?? null,
    classSectionsId: plain.classSectionsId ?? null,
  };
}

/**
 * Computes the student's latest attended and latest marked dates plus summary counts
 * from attendance rows in a single pass.
 */
function pickLatestAttendanceSummary(rows = []) {
  let lastAttendedRecord = null;
  let lastMarkedRecord = null;
  let totalMarkedRecords = 0;
  let presentCount = 0;
  let absentCount = 0;
  let holidayCount = 0;

  for (const row of rows) {
    const plain = toPlain(row);
    const status = plain?.attendanceStatus;
    if (!status) continue;

    if (ATTENDANCE_IGNORED_STATUSES.includes(status)) {
      holidayCount += 1;
      continue;
    }

    totalMarkedRecords += 1;
    const effectiveDate = resolveEffectiveAttendanceDate(plain);
    const entry = effectiveDate ? formatAttendanceEntry(plain, effectiveDate) : null;

    if (isNewerAttendanceEntry(entry, lastMarkedRecord)) {
      lastMarkedRecord = entry;
    }

    if (ATTENDANCE_PRESENT_STATUSES.includes(status)) {
      presentCount += 1;
      if (isNewerAttendanceEntry(entry, lastAttendedRecord)) {
        lastAttendedRecord = entry;
      }
    } else {
      absentCount += 1;
    }
  }

  return {
    lastAttendedRecord,
    lastMarkedRecord,
    summary: {
      totalMarkedRecords,
      presentCount,
      absentCount,
      holidayCount,
    },
  };
}

/**
 * Fetches a student's last attendance date and summary for pre-filling the
 * Deactivate Student form (`referenceDateType: LAST_ATTENDANCE_DATE`).
 */
export async function getStudentLastAttendanceDate({ studentId }) {
  const student = await repo.findStudentForDeactiveRequest(studentId);
  if (!student) {
    throw httpError(`Student with ID ${studentId} not found`, 404);
  }

  const plainStudent = toPlain(student);
  const attendanceRows = await repo.findStudentAttendanceHistoryForLastDate(
    plainStudent.studentId
  );
  const { lastAttendedRecord, lastMarkedRecord, summary } =
    pickLatestAttendanceSummary(attendanceRows);

  return {
    studentId: Number(plainStudent.studentId),
    student: formatStudentSummary(plainStudent),
    admissionDate: formatDateOnly(plainStudent.admisssionDate),
    lastAttendanceDate: lastAttendedRecord?.date ?? null,
    lastPresentDate: lastAttendedRecord?.date ?? null,
    lastMarkedDate: lastMarkedRecord?.date ?? null,
    referenceDateType: "LAST_ATTENDANCE_DATE",
    hasAttendanceRecords: summary.totalMarkedRecords > 0 || summary.holidayCount > 0,
    lastAttendedRecord,
    lastMarkedRecord,
    summary,
  };
}

/**
 * Submits a student deactivation request and creates independent LIBRARY and FINANCE approval records.
 */
export async function submitStudentDeactiveRequest({ body, files, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const targetStatus = body.toStatus || STUDENT_DEACTIVE_FINAL_STATUS;
  if (targetStatus !== STUDENT_DEACTIVE_FINAL_STATUS) {
    throw httpError(
      `Invalid target status '${targetStatus}'. Final deactivation status must be '${STUDENT_DEACTIVE_FINAL_STATUS}'.`,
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

      const existingOpen = await repo.findOpenRequestForStudent(body.studentId, {
        transaction,
      });
      if (existingOpen) {
        throw httpError(
          `An open deactivation request (ID ${existingOpen.id}) already exists for this student`,
          409
        );
      }

      if (!isStudentCurrentlyActive(student.studentStatus)) {
        throw httpError(
          `Student is already inactive (current status: '${student.studentStatus}')`,
          400
        );
      }

      const requestDate = body.requestDate || todayDateString();
      const { librarySnapshot, financeSnapshot } =
        await fetchStudentDepartmentSnapshots(
          student.studentId,
          student.studyBatchId ?? student.batchId,
          {
          includeLibrary: true,
          includeFinance: true,
          referenceDate: requestDate,
          transaction,
        });

      const resolvedCampusId = student.campusId ?? null;
      const requestPayload = {
        universityId: student.universityId,
        instituteId: student.instituteId,
        campusId: resolvedCampusId,
        studentId: student.studentId,
        actionType: body.actionType,
        fromStatus: student.studentStatus || "active",
        toStatus: targetStatus,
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

      await repo.applyStudentDeactivationStatus(
        student.studentId,
        { studentStatus: STUDENT_DEACTIVE_INTERMEDIATE_STATUS },
        { transaction }
      );

      const created = await repo.createDeactiveRequestWithApprovals(
        requestPayload,
        approvalPayloads,
        { transaction }
      );

      const plainCreated = toPlain(created);
      const financeApproval = (plainCreated.approvals || []).find(
        (a) => a.department === "FINANCE"
      );
      if (financeApproval) {
        await repo.upsertFinanceSettlement(
          plainCreated.id,
          financeApproval.id,
          {
            universityId: student.universityId,
            instituteId: student.instituteId,
            campusId: resolvedCampusId,
            studentId: student.studentId,
            createdBy: Number(actingUserId),
          },
          {
            workflowStage: 0,
            maxStage: 0,
            reviewStarted: false,
            releaseDeposit: true,
            postedInvoicesTotal: financeSnapshot.postedTotal,
            paymentsReceivedTotal: financeSnapshot.paidTotal,
            refundableDepositHeld: financeSnapshot.refundableDepositPaid,
            executionStatus: "PROVISIONAL",
          },
          { transaction }
        );
      }

      return formatRequestResponse(plainCreated, plainCreated.approvals || [], {
        includeAdminFlags: true,
      });
    }
  );
}

function groupPenaltiesByRequestId(penaltyRows = []) {
  const map = new Map();
  for (const row of penaltyRows) {
    const plain = toPlain(row);
    const list = map.get(plain.studentDeactiveRequestId) || [];
    list.push(plain);
    map.set(plain.studentDeactiveRequestId, list);
  }
  return map;
}

async function loadLiveSnapshotsByStudentMap(
  studentIds = [],
  { includeLibrary = false, includeFinance = false, transaction = undefined } = {}
) {
  const [issuedBooksByStudent, invoicesByStudent] = await Promise.all([
    includeLibrary
      ? repo.findLiveIssuedBooksByStudentIds(studentIds, { transaction })
      : Promise.resolve(new Map()),
    includeFinance
      ? repo.findLiveInvoicesByStudentIds(studentIds, { transaction })
      : Promise.resolve(new Map()),
  ]);

  const libraryByStudentId = new Map();
  for (const [sid, books] of issuedBooksByStudent.entries()) {
    libraryByStudentId.set(sid, buildLibraryCycleSnapshot(books));
  }

  const financeByStudentId = new Map();
  for (const [sid, invoices] of invoicesByStudent.entries()) {
    const { billedScheduleIds: _omitted, ...finSnapshot } = buildFinanceCycleSnapshot(
      invoices,
      []
    );
    financeByStudentId.set(sid, finSnapshot);
  }

  return { libraryByStudentId, financeByStudentId };
}

function groupSettlementsByRequestId(settlementRows = []) {
  const map = new Map();
  for (const row of settlementRows) {
    const plain = toPlain(row);
    map.set(plain.studentDeactiveRequestId, plain);
  }
  return map;
}

/**
 * Resolves full Finance queue KPIs and `financeSubStatus` filtering prior to SQL pagination
 * so KPI counts reflect all matching rows and sub-status pages include records beyond limit 20.
 */
async function listFinanceScopedRequests(query, pagination, viewerProfile) {
  const meta = await repo.findDepartmentFinanceQueueMetadata(query);
  const penaltiesByReqId = groupPenaltiesByRequestId(meta.penaltyRows);
  const settlementByRequestId = groupSettlementsByRequestId(meta.financeSettlementRows);

  const libRowByRequestId = new Map();
  for (const libRow of meta.libraryReadinessRows) {
    const plainLib = toPlain(libRow);
    libRowByRequestId.set(plainLib.studentDeactiveRequestId, plainLib);
  }

  const financeKpis = {
    pendingReview: 0,
    awaitingDepartments: 0,
    readyForSettlement: 0,
    nocIssued: 0,
  };
  const stateByRequestId = new Map();
  const matchingApprovalIds = [];
  const targetApprovalStatus = meta.filterState.targetApprovalStatus;

  for (const row of meta.financeApprovalRows) {
    const plainApproval = toPlain(row);
    const reqId = plainApproval.studentDeactiveRequestId;
    const reqPenalties = penaltiesByReqId.get(reqId) || [];
    const readiness = buildOperationalReadiness(libRowByRequestId.get(reqId) || null, reqPenalties);
    const settlement = settlementByRequestId.get(reqId) || null;
    const financeSubStatus = computeFinanceSubStatus(plainApproval, settlement, readiness);

    if (financeSubStatus === "NOC Issued") financeKpis.nocIssued += 1;
    else if (financeSubStatus === "Awaiting Departments") financeKpis.awaitingDepartments += 1;
    else if (financeSubStatus === "Ready for Settlement") financeKpis.readyForSettlement += 1;
    else financeKpis.pendingReview += 1;

    stateByRequestId.set(reqId, { readiness, financeSubStatus, reqPenalties, settlement });

    const matchesSubStatus = !query.financeSubStatus || financeSubStatus === query.financeSubStatus;
    const matchesApproval = !targetApprovalStatus || plainApproval.status === targetApprovalStatus;
    if (matchesSubStatus && matchesApproval) {
      matchingApprovalIds.push(plainApproval.id);
    }
  }

  const result = await repo.findDepartmentScopedRequests(
    "FINANCE",
    {
      ...query,
      ...(query.financeSubStatus ? { approvalIds: matchingApprovalIds } : {}),
    },
    pagination,
    {
      filterState: meta.filterState,
      precomputedCounts: meta.counts,
      skipSecondaryLookups: true,
    }
  );

  const pageStudentIds = result.rows.map(
    (approvalRow) => approvalRow.deactiveRequest?.studentId ?? approvalRow.studentId
  );
  const liveSnapshots = await loadLiveSnapshotsByStudentMap(pageStudentIds, {
    includeFinance: true,
  });

  const requests = result.rows.map((approvalRow) => {
    const plainApproval = toPlain(approvalRow);
    const { deactiveRequest, ...approvalOnly } = plainApproval;
    const state = stateByRequestId.get(deactiveRequest.id) || {};
    const liveFinanceSnapshot =
      liveSnapshots.financeByStudentId.get(Number(deactiveRequest.studentId)) ?? null;
    return formatRequestResponse(deactiveRequest, [approvalOnly], {
      includeMyApproval: true,
      operationalReadiness: state.readiness,
      financeSubStatus: state.financeSubStatus,
      penaltyRows: state.reqPenalties || [],
      settlementRow: state.settlement || null,
      liveFinanceSnapshot,
    });
  });

  return {
    viewerRole: viewerProfile.viewerRole,
    visibleDepartments: viewerProfile.visibleDepartments,
    counts: result.counts,
    financeKpis,
    requests,
    pagination: {
      total: result.total,
      page: result.page,
      limit: result.limit,
    },
  };
}

/**
 * Fetches role-scoped deactivation requests:
 * - LIBRARIAN -> LIBRARY queue + Library KPIs
 * - ACCOUNTANT -> FINANCE queue + Finance 7 sub-statuses & 4 KPIs
 * - ADMIN -> all requests with both LIBRARY & FINANCE approvals
 */
export async function listStudentDeactiveRequests({ query = {}, authUser }) {
  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  const pagination = {
    page: query.page || 1,
    limit: query.limit || 20,
  };

  if (viewerProfile.viewerRole !== "ADMIN") {
    const department = viewerProfile.visibleDepartments[0];
    if (department === "FINANCE") {
      return listFinanceScopedRequests(query, pagination, viewerProfile);
    }

    const result = await repo.findDepartmentScopedRequests(department, query, pagination);
    const penaltiesByReqId = groupPenaltiesByRequestId(result.penaltyRows);
    const pageStudentIds = result.rows.map(
      (approvalRow) => approvalRow.deactiveRequest?.studentId ?? approvalRow.studentId
    );
    const liveSnapshots = await loadLiveSnapshotsByStudentMap(pageStudentIds, {
      includeLibrary: department === "LIBRARY",
      includeFinance: department === "FINANCE",
    });

    const requests = result.rows.map((approvalRow) => {
      const plainApproval = toPlain(approvalRow);
      const { deactiveRequest, ...approvalOnly } = plainApproval;
      const reqPenalties = penaltiesByReqId.get(deactiveRequest.id) || [];
      const sid = Number(deactiveRequest.studentId);

      return formatRequestResponse(deactiveRequest, [approvalOnly], {
        includeMyApproval: true,
        penaltyRows: reqPenalties,
        liveLibrarySnapshot: liveSnapshots.libraryByStudentId.get(sid) ?? null,
        liveFinanceSnapshot: liveSnapshots.financeByStudentId.get(sid) ?? null,
      });
    });

    const totalLibraryCount = Object.values(result.counts || {}).reduce(
      (sum, n) => sum + Number(n || 0),
      0
    );

    return {
      viewerRole: viewerProfile.viewerRole,
      visibleDepartments: viewerProfile.visibleDepartments,
      counts: result.counts,
      libraryKpis: {
        pending: result.counts.PENDING || 0,
        onHold: result.counts.ON_HOLD || 0,
        nocIssued: result.counts.APPROVED || 0,
        total: totalLibraryCount,
      },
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

  const penaltiesByRequestId = groupPenaltiesByRequestId(result.penaltyRows);
  const settlementByRequestId = groupSettlementsByRequestId(result.financeSettlementRows);
  const liveSnapshots = await loadLiveSnapshotsByStudentMap(
    result.rows.map((r) => r.studentId),
    { includeLibrary: true, includeFinance: true }
  );

  const requests = result.rows.map((reqRow) => {
    const plainReq = toPlain(reqRow);
    const deptApprovals = approvalsByRequestId.get(plainReq.id) || [];
    const reqPenalties = penaltiesByRequestId.get(plainReq.id) || [];
    const settlementRow = settlementByRequestId.get(plainReq.id) || null;
    const sid = Number(plainReq.studentId);
    const liveLibrarySnapshot = liveSnapshots.libraryByStudentId.get(sid) ?? null;
    const liveFinanceSnapshot = liveSnapshots.financeByStudentId.get(sid) ?? null;

    return formatRequestResponse(plainReq, deptApprovals, {
      includeAdminFlags: true,
      penaltyRows: reqPenalties,
      settlementRow,
      liveLibrarySnapshot,
      liveFinanceSnapshot,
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

/**
 * Updates a department approval row (`IN_PROGRESS`, `ON_HOLD`, `BLOCKED`, `APPROVED`, `REJECTED`).
 * Enforces Library NOC (0 active books; penalties allowed to remain PENDING for Finance Tab 4),
 * Finance NOC (Library NOC + zero PENDING penalties + settlement checks), and Option B final decision.
 */
export async function updateStudentDeactiveApprovalStatus({
  requestId,
  body,
  authUser,
}) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  if (body.status === "REJECTED" && !String(body.remarks || "").trim()) {
    throw httpError("remarks is required when rejecting an approval request", 400);
  }
  if (body.status === "ON_HOLD" && !String(body.remarks || "").trim()) {
    throw httpError("remarks is required when putting clearance on hold", 400);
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

      let librarySnapshot = null;
      let financeSnapshot = null;

      if (targetDepartment === "FINANCE" && body.status === "APPROVED") {
        await finalizeFinanceApprovalWithinTx({
          requestRow,
          approvalRows,
          finApproval: targetApproval,
          body,
          actingUserId,
          transaction,
        });
      } else {
        let studentBatchId = null;
        if (targetDepartment === "FINANCE") {
          const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
            transaction,
          });
          studentBatchId = student?.studyBatchId ?? student?.batchId ?? null;
        }

        const snapshots = await fetchStudentDepartmentSnapshots(
          requestRow.studentId,
          studentBatchId,
          {
            includeLibrary: targetDepartment === "LIBRARY",
            includeFinance: targetDepartment === "FINANCE",
            transaction,
          }
        );
        librarySnapshot = snapshots.librarySnapshot;
        financeSnapshot = snapshots.financeSnapshot;

        if (targetDepartment === "LIBRARY" && body.status === "APPROVED") {
          const activeBooksCount = librarySnapshot?.activeBooksCount ?? 0;
          if (activeBooksCount > 0) {
            throw httpError(
              `Cannot approve LIBRARY clearance: student still has ${activeBooksCount} active issued book(s). Return all books before issuing NOC.`,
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
          const penalties = await repo.findPenaltiesByRequestId(requestRow.id, { transaction });
          const penaltySummary = summarizePenalties(penalties, "LIBRARY");
          if (librarySnapshot) {
            approvalPatch.cycleSnapshotJson = librarySnapshot;
            approvalPatch.pendingCount = librarySnapshot.activeBooksCount;
          }
          approvalPatch.dueAmount = penaltySummary.activeDueTotal;
          if (body.status === "APPROVED") {
            approvalPatch.nocNumber =
              targetApproval.nocNumber || generateNocNumber("LIBRARY", requestRow.id);
            approvalPatch.nocIssuedAt = targetApproval.nocIssuedAt || now;
          }
        } else {
          const penalties = await repo.findPenaltiesByRequestId(requestRow.id, { transaction });
          const penaltySummary = summarizePenalties(penalties, "LIBRARY");
          if (financeSnapshot) {
            approvalPatch.cycleSnapshotJson = financeSnapshot;
            approvalPatch.pendingCount = financeSnapshot.unpaidInvoicesCount;
            const netPenaltyRecovery = Math.max(
              0,
              decimalSubtract(
                penaltySummary.approvedPenaltyTotal,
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

          const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
            lock: true,
            transaction,
          });
          if (isStudentUnderDeactive(student?.studentStatus)) {
            await repo.applyStudentDeactivationStatus(
              requestRow.studentId,
              { studentStatus: requestRow.fromStatus || "active" },
              { transaction }
            );
          }
        }
      }

      const [updatedRequest, latestPenalties, latestSettlement] = await Promise.all([
        repo.findDeactiveRequestById(requestRow.id, { transaction }),
        repo.findPenaltiesByRequestId(requestRow.id, { transaction }),
        repo.findFinanceSettlementByRequestId(requestRow.id, { transaction }),
      ]);
      const plainUpdated = toPlain(updatedRequest);
      const allApprovals = plainUpdated?.approvals || [];

      const needLibraryLive =
        !librarySnapshot &&
        (viewerProfile.viewerRole === "ADMIN" || targetDepartment === "LIBRARY");
      const needFinanceLive =
        !financeSnapshot &&
        (viewerProfile.viewerRole === "ADMIN" || targetDepartment === "FINANCE");

      if (needLibraryLive || needFinanceLive) {
        const refreshedSnapshots = await fetchStudentDepartmentSnapshots(
          requestRow.studentId,
          plainUpdated?.student?.studyBatchId ?? plainUpdated?.student?.batchId ?? null,
          {
            includeLibrary: needLibraryLive,
            includeFinance: needFinanceLive,
            transaction,
          }
        );
        if (needLibraryLive) librarySnapshot = refreshedSnapshots.librarySnapshot;
        if (needFinanceLive) financeSnapshot = refreshedSnapshots.financeSnapshot;
      }

      if (viewerProfile.viewerRole !== "ADMIN") {
        const ownApproval = allApprovals.filter(
          (a) => a.department === targetDepartment
        );
        const latestLib = allApprovals.find((a) => a.department === "LIBRARY");
        const readiness =
          targetDepartment === "FINANCE"
            ? buildOperationalReadiness(latestLib, latestPenalties)
            : undefined;
        const financeSubStatus =
          targetDepartment === "FINANCE"
            ? computeFinanceSubStatus(ownApproval[0], latestSettlement, readiness)
            : undefined;

        return {
          ...formatRequestResponse(plainUpdated, ownApproval, {
            includeMyApproval: true,
            operationalReadiness: readiness,
            financeSubStatus,
            penaltyRows: latestPenalties,
            settlementRow: latestSettlement,
            liveLibrarySnapshot: librarySnapshot,
            liveFinanceSnapshot: financeSnapshot,
          }),
          studentStatusApplied: false,
        };
      }

      return formatRequestResponse(plainUpdated, allApprovals, {
        includeAdminFlags: true,
        penaltyRows: latestPenalties,
        settlementRow: latestSettlement,
        liveLibrarySnapshot: librarySnapshot,
        liveFinanceSnapshot: financeSnapshot,
      });
    }
  );
}

function buildSynthesizedActivityHistory(
  plainRequest,
  visibleApprovals = [],
  penaltyRows = [],
  settlementRow = null
) {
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

  for (const p of penaltyRows) {
    history.push({
      eventLogId: null,
      eventType: AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_CREATE,
      action: "CREATE",
      entity: "student_penalties",
      entityId: String(p.id),
      title: `Penalty ${p.penaltyRef} proposed (${p.penaltyType})`,
      actor: p.proposer ? toPlain(p.proposer) : null,
      timestamp: p.proposedAt || p.createdAt,
      details: {
        penaltyRef: p.penaltyRef,
        proposedAmount: toMoneyNumber(p.proposedAmount),
        status: p.status,
      },
    });
    if (p.decidedAt) {
      history.push({
        eventLogId: null,
        eventType: AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_DECISION,
        action: "UPDATE",
        entity: "student_penalties",
        entityId: String(p.id),
        title: `Penalty ${p.penaltyRef} ${p.status}`,
        actor: p.decider ? toPlain(p.decider) : null,
        timestamp: p.decidedAt,
        details: {
          penaltyRef: p.penaltyRef,
          proposedAmount: toMoneyNumber(p.proposedAmount),
          approvedAmount: p.approvedAmount != null ? toMoneyNumber(p.approvedAmount) : 0,
          remarks: p.decisionRemarks ?? null,
        },
      });
    }
  }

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
          nocNumber: approval.nocNumber ?? null,
          referenceNo: approval.referenceNo ?? null,
          remarks: approval.remarks ?? null,
        },
      });
    }
  }

  if (settlementRow?.refundRecordedAt) {
    history.push({
      eventLogId: null,
      eventType: AUDIT_EVENTS.STUDENT_DEACTIVE_REFUND_RECORD,
      action: "UPDATE",
      entity: "student_deactive_finance_settlements",
      entityId: String(settlementRow.id),
      title: `Refund paid (${settlementRow.refundVoucherNo})`,
      actor: settlementRow.refundRecorder ? toPlain(settlementRow.refundRecorder) : null,
      timestamp: settlementRow.refundRecordedAt,
      details: {
        refundVoucherNo: settlementRow.refundVoucherNo,
        paymentReference: settlementRow.paymentReference,
        refundPaymentDate: formatDateOnly(settlementRow.refundPaymentDate),
        amount: toMoneyNumber(settlementRow.netAmount),
      },
    });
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
  penaltyRows = [],
  settlementRow = null,
  liveFinanceSnapshot = null
) {
  if (viewerRole === "LIBRARIAN") {
    return null;
  }

  const finApproval = allApprovals.find((a) => a.department === "FINANCE");
  const libPenaltyMeta = summarizePenalties(penaltyRows, "LIBRARY");

  const departmentPenalties = [];
  if (libPenaltyMeta.penalties.length > 0) {
    departmentPenalties.push({
      department: "LIBRARY",
      approvalStatus: libPenaltyMeta.penaltyApprovalStatus,
      totalProposedPenalty: libPenaltyMeta.totalProposedPenalty,
      approvedPenaltyTotal: libPenaltyMeta.approvedPenaltyTotal,
      canDecide:
        ["ACCOUNTANT", "ADMIN"].includes(viewerRole) &&
        plainRequest.overallStatus === "PENDING" &&
        libPenaltyMeta.pendingCount > 0 &&
        finApproval?.status !== "APPROVED",
      penalties: libPenaltyMeta.penalties,
    });
  }

  const formattedFin = formatApprovalRow(finApproval, penaltyRows, {
    liveFinanceSnapshot,
    settlementRow,
  });
  return {
    departmentPenalties,
    approvedRecoveriesTotal: libPenaltyMeta.approvedPenaltyTotal,
    financeSnapshot: liveFinanceSnapshot ?? formattedFin?.cycleSnapshotJson ?? null,
    liveFinanceSnapshot,
    settlementSummary: settlementRow ? toPlain(settlementRow) : null,
    financeSettlement: formattedFin
      ? {
          id: formattedFin.id,
          status: formattedFin.status,
          nocNumber: formattedFin.nocNumber,
          nocIssuedAt: formattedFin.nocIssuedAt,
          pendingCount: formattedFin.pendingCount,
          dueAmount: formattedFin.dueAmount,
          refundableAmount: formattedFin.refundableAmount,
          referenceNo: formattedFin.referenceNo,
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

function formatReviewPayload(
  plainRequest,
  viewerProfile,
  { rawLogs = [], liveCheck = null, penaltyRows = [], settlementRow = null } = {}
) {
  const allApprovals = plainRequest.approvals || [];
  const visibleApprovals =
    viewerProfile.viewerRole === "ADMIN"
      ? allApprovals
      : allApprovals.filter((a) =>
          viewerProfile.visibleDepartments.includes(a.department)
        );

  const formattedVisibleApprovals = visibleApprovals.map((a) =>
    formatApprovalRow(a, penaltyRows, {
      liveLibrarySnapshot: liveCheck?.library ?? null,
      liveFinanceSnapshot: liveCheck?.finance ?? null,
      settlementRow,
    })
  );
  const formattedAllApprovals = allApprovals.map((a) =>
    formatApprovalRow(a, penaltyRows, {
      liveLibrarySnapshot: liveCheck?.library ?? null,
      liveFinanceSnapshot: liveCheck?.finance ?? null,
      settlementRow,
    })
  );
  const libApproval = allApprovals.find((a) => a.department === "LIBRARY");
  const adminFlags = computeAdminProgressFlags(
    plainRequest,
    formattedAllApprovals,
    penaltyRows,
    settlementRow,
    liveCheck
  );
  const operationalReadiness =
    viewerProfile.viewerRole !== "LIBRARIAN"
      ? buildOperationalReadiness(libApproval, penaltyRows)
      : undefined;

  const visiblePenalties =
    viewerProfile.viewerRole === "LIBRARIAN"
      ? penaltyRows.filter((p) => p.department === "LIBRARY")
      : penaltyRows;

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
      : buildSynthesizedActivityHistory(
          plainRequest,
          visibleApprovals,
          visiblePenalties,
          viewerProfile.viewerRole === "LIBRARIAN" ? null : settlementRow
        );

  return {
    viewerRole: viewerProfile.viewerRole,
    visibleDepartments: viewerProfile.visibleDepartments,
    requestDetails: {
      id: plainRequest.id,
      clearanceRef: formatClearanceRef(plainRequest.id),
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
      additionalDetails: parseJsonColumnValue(plainRequest.additionalDetails) ?? null,
      supportingDocuments: signSupportingDocumentList(plainRequest.supportingDocuments ?? null),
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
      penaltyRows,
      settlementRow,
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
    plainRequest.student?.studyBatchId ??
    plainRequest.student?.batchId ??
    plainRequest.student?.studyBatch?.batchId ??
    plainRequest.student?.batch?.batchId ??
    null;

  const [penaltyRows, settlementRow, liveSnapshots] = await Promise.all([
    repo.findPenaltiesByRequestId(plainRequest.id, options),
    viewerProfile.viewerRole === "LIBRARIAN"
      ? Promise.resolve(null)
      : repo.findFinanceSettlementByRequestId(plainRequest.id, options),
    fetchStudentDepartmentSnapshots(plainRequest.studentId, studentBatchId, {
      includeLibrary,
      includeFinance,
      transaction: options.transaction,
    }),
  ]);

  const rawLogs = await repo.findActivityLogsForDeactiveRequest(
    plainRequest.id,
    visibleApprovalIds,
    {
      ...options,
      penaltyIds: penaltyRows.map((p) => p.id),
      settlementId: settlementRow?.id ?? null,
    }
  );

  const liveCheck = buildRoleScopedLiveCheck(liveSnapshots);
  return formatReviewPayload(plainRequest, viewerProfile, {
    rawLogs,
    liveCheck,
    penaltyRows,
    settlementRow,
  });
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
 * Admin final deactivation decision (Option B).
 * Approves the overall request and updates `students.student_status` only after
 * both LIBRARY and FINANCE clearances are APPROVED and no pending penalties remain.
 */
export async function finalizeStudentDeactiveRequest({
  requestId,
  body,
  authUser,
}) {
  const actingUserId = resolveActingUserId(authUser);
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

      const [approvalRows, penaltyRows, settlementRow] = await Promise.all([
        repo.findApprovalsByRequestIdForUpdate(requestId, { transaction }),
        repo.findPenaltiesByRequestId(requestId, { transaction }),
        repo.findFinanceSettlementByRequestId(requestId, { transaction }),
      ]);
      const now = new Date();
      const parsedExistingDetails = parseJsonColumnValue(requestRow.additionalDetails);
      const existingDetails =
        parsedExistingDetails &&
        typeof parsedExistingDetails === "object" &&
        !Array.isArray(parsedExistingDetails)
          ? { ...parsedExistingDetails }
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

        const student = await repo.findStudentForDeactiveRequest(requestRow.studentId, {
          lock: true,
          transaction,
        });
        if (isStudentUnderDeactive(student?.studentStatus)) {
          await repo.applyStudentDeactivationStatus(
            requestRow.studentId,
            { studentStatus: requestRow.fromStatus || "active" },
            { transaction }
          );
        }

        const updated = await repo.findDeactiveRequestById(requestRow.id, {
          transaction,
        });
        const plainUpdated = toPlain(updated);
        return formatRequestResponse(plainUpdated, plainUpdated.approvals || [], {
          includeAdminFlags: true,
          penaltyRows,
          settlementRow,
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

      const libPenaltyMeta = summarizePenalties(penaltyRows, "LIBRARY");
      if (libPenaltyMeta.pendingCount > 0) {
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
      if (!canFinalizeDeactiveStudentStatus(student.studentStatus)) {
        throw httpError(
          `Student is already inactive (current status: '${student.studentStatus}')`,
          400
        );
      }

      const { librarySnapshot, financeSnapshot } = await fetchStudentDepartmentSnapshots(
        requestRow.studentId,
        student.studyBatchId ?? student.batchId ?? null,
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

      const settlementExecuted = Boolean(
        settlementRow &&
          ["NIL_SETTLEMENT", "PAYMENT_RECEIVED", "REFUND_PENDING", "REFUND_PAID"].includes(
            settlementRow.executionStatus
          )
      );

      const liveUnpaidInvoices = financeSnapshot?.unpaidInvoicesCount ?? 0;
      const livePendingDue = financeSnapshot?.pendingDueAmount ?? 0;

      if (settlementRow?.finalDemandInvoiceId) {
        const demandInvoice = await repo.findStudentFeeInvoiceById(
          settlementRow.finalDemandInvoiceId,
          { transaction }
        );
        if (!demandInvoice || demandInvoice.paymentStatus !== "paid") {
          throw httpError(
            `Cannot finalize student deactivation: demand invoice #${settlementRow.finalDemandInvoiceId} is not fully paid yet`,
            400
          );
        }
      }

      if (settlementExecuted) {
        if (
          (liveUnpaidInvoices > 0 || livePendingDue > 0) &&
          toMoneyNumber(financeSnapshot?.postedTotal ?? 0) >
            toMoneyNumber(settlementRow.postedInvoicesTotal ?? 0)
        ) {
          throw httpError(
            `Cannot finalize student deactivation: student currently has ${liveUnpaidInvoices} unpaid invoice(s) with pending due of ${livePendingDue} generated after Financial NOC`,
            400
          );
        }
      } else if (liveUnpaidInvoices > 0 || livePendingDue > 0) {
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
        studentStatus: STUDENT_DEACTIVE_FINAL_STATUS,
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
        penaltyRows,
        settlementRow,
      });
    }
  );
}
