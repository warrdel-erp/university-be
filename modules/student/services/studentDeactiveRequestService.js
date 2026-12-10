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
      if (item.feeTypeCatalog?.refundable) {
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

function formatApprovalRow(row) {
  if (!row) return null;
  const plain = toPlain(row);
  return {
    id: plain.id,
    studentDeactiveRequestId: plain.studentDeactiveRequestId,
    department: plain.department,
    status: plain.status,
    pendingCount: Number(plain.pendingCount ?? 0),
    dueAmount: toMoneyNumber(plain.dueAmount ?? 0),
    refundableAmount: toMoneyNumber(plain.refundableAmount ?? 0),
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

function formatRequestResponse(requestRow, approvals = [], includeMyApproval = false) {
  const plain = toPlain(requestRow);
  const formattedApprovals = approvals.map(formatApprovalRow);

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

      const [issuedBooks, generatedInvoices] = await Promise.all([
        repo.findIssuedBooksForStudent(student.studentId, { transaction }),
        repo.findGeneratedInvoicesForStudent(student.studentId, { transaction }),
      ]);

      const billedScheduleIds = generatedInvoices
        .map((inv) => inv.billingScheduleItemId)
        .filter((id) => id != null);

      const unbilledSchedules = await repo.findUnbilledSchedulesForBatch(
        student.batchId,
        billedScheduleIds,
        { transaction }
      );

      const requestDate = body.requestDate || todayDateString();
      const librarySnapshot = buildLibraryCycleSnapshot(issuedBooks, requestDate);
      const financeSnapshotFull = buildFinanceCycleSnapshot(
        generatedInvoices,
        unbilledSchedules
      );
      const { billedScheduleIds: _omitted, ...financeSnapshot } = financeSnapshotFull;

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
      return formatRequestResponse(plainCreated, plainCreated.approvals || [], false);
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

    const requests = result.rows.map((approvalRow) => {
      const plainApproval = toPlain(approvalRow);
      const { deactiveRequest, ...approvalOnly } = plainApproval;
      return formatRequestResponse(deactiveRequest, [approvalOnly], true);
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
    return formatRequestResponse(plainReq, deptApprovals, false);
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

/**
 * Updates a department approval row (`IN_PROGRESS`, `BLOCKED`, `APPROVED`, `REJECTED`).
 * Rejecting marks the parent request `REJECTED`; approving both LIBRARY and FINANCE
 * marks the parent request `APPROVED` and updates `students.student_status`.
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

      const now = new Date();
      const approvalPatch = {
        status: body.status,
        actionBy: Number(actingUserId),
        actionAt: now,
        updatedBy: Number(actingUserId),
      };

      if (body.remarks !== undefined) approvalPatch.remarks = body.remarks;
      if (body.pendingCount !== undefined) approvalPatch.pendingCount = body.pendingCount;
      if (body.dueAmount !== undefined) approvalPatch.dueAmount = body.dueAmount;
      if (body.refundableAmount !== undefined) {
        approvalPatch.refundableAmount = body.refundableAmount;
      }
      if (body.referenceNo !== undefined) approvalPatch.referenceNo = body.referenceNo;
      if (body.settlementDataJson !== undefined) {
        approvalPatch.settlementDataJson = body.settlementDataJson;
      }

      await repo.updateApprovalRowById(targetApproval.id, approvalPatch, {
        transaction,
      });

      let studentStatusApplied = false;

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
      } else if (body.status === "APPROVED") {
        const allApproved =
          approvalRows.length === STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS.length &&
          approvalRows.every((row) =>
            row.id === targetApproval.id
              ? body.status === "APPROVED"
              : row.status === "APPROVED"
          );

        if (allApproved) {
          await repo.updateDeactiveRequestById(
            requestRow.id,
            {
              overallStatus: "APPROVED",
              completedAt: now,
              appliedAt: now,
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
          studentStatusApplied = true;
        }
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
        return {
          ...formatRequestResponse(plainUpdated, ownApproval, true),
          studentStatusApplied,
        };
      }

      return {
        ...formatRequestResponse(plainUpdated, allApprovals, false),
        studentStatusApplied,
      };
    }
  );
}

