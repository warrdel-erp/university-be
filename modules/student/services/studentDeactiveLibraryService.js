import * as repo from "../repository/studentDeactiveRequestRepository.js";
import * as libraryServices from "../../library/services/libraryIssueBookTransactionServices.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { toMoneyNumber } from "../../../utility/decimalMoney.js";
import {
  STUDENT_PENALTY_BOOK_REQUIRED_TYPES,
  STUDENT_PENALTY_TYPES,
} from "../../../constant.js";
import {
  assertLibraryOrAdminAccess,
  buildLibraryCycleSnapshot,
  formatClearanceRef,
  formatDateOnly,
  formatStudentSummary,
  httpError,
  loadRequestAndApprovalForDepartment,
  resolveActingUserId,
  resolveSupportingDocuments,
  summarizePenalties,
  todayDateString,
  toPlain,
} from "./studentDeactiveShared.js";

const PENALTY_TYPE_TO_RETURN_CONDITION = {
  "Damaged book": "DAMAGED",
  "Lost book": "LOST",
};

function resolvePenaltyReturnCondition(penaltyType) {
  return PENALTY_TYPE_TO_RETURN_CONDITION[penaltyType] || null;
}

function mapReturnConditionToUiStatus(issueItemRow) {
  if (!issueItemRow?.libraryReturnBookTransactionId) {
    return "Pending";
  }
  if (issueItemRow.returnCondition === "DAMAGED") return "Damaged";
  if (issueItemRow.returnCondition === "LOST") return "Lost";
  return "Returned";
}

async function buildUnifiedLibraryBookList(requestRow, penaltyRows = [], options = {}) {
  const penaltyItemIds = (Array.isArray(penaltyRows) ? penaltyRows : [])
    .map((p) => p.libraryBookIssueInventoryItemId)
    .filter((id) => id != null);

  const centralizedItems = await repo.findLibraryBooksForClearance(
    requestRow.studentId,
    penaltyItemIds,
    {
      ...options,
      sinceDate: requestRow.createdAt,
    }
  );

  const refDate = todayDateString();
  if (centralizedItems.length > 0) {
    return centralizedItems.map((item) => {
      const plain = toPlain(item);
      const issueTx = plain.issueBookTransaction || {};
      const returnTx = plain.returnBookTransaction || {};
      const inv = plain.inventory || {};
      const book = inv.bookDetails || {};
      const issueDate = formatDateOnly(issueTx.issueDate);
      const dueDate = formatDateOnly(issueTx.dueDate);
      const status = mapReturnConditionToUiStatus(plain);
      const isOverdue = status === "Pending" && Boolean(dueDate && dueDate < refDate);

      return {
        libraryBookIssueInventoryItemId: plain.libraryBookIssueInventoryItemId,
        libraryIssueBookTransactionId: plain.libraryIssueBookTransactionId,
        inventoryId: plain.inventoryId,
        accessionNumber: inv.accessionNumber ?? null,
        libraryBookId: inv.libraryBookId ?? null,
        title: book.title ?? null,
        isbn: book.isbn ?? null,
        issueDate,
        dueDate,
        returnDate: formatDateOnly(returnTx.returnDate),
        returnCondition: plain.returnCondition ?? null,
        returnRemarks: plain.returnRemarks ?? null,
        inventoryStatus: inv.status ?? null,
        status,
        isOverdue,
      };
    });
  }

  // Fallback to live issued books when issue-item join table is not populated (e.g. unit mocks)
  const liveIssued = await repo.findIssuedBooksForStudent(requestRow.studentId, options);
  const liveSnapshot = buildLibraryCycleSnapshot(liveIssued, refDate);
  return liveSnapshot.books.map((book) => ({
    ...book,
    returnDate: null,
    returnCondition: null,
    returnRemarks: null,
    inventoryStatus: "issued",
    status: "Pending",
  }));
}

export async function buildLibraryClearancePayload(
  requestRow,
  libraryApproval,
  { showResolved = false, transaction = undefined } = {}
) {
  const plainReq = toPlain(requestRow);
  const plainApproval = toPlain(libraryApproval);
  const penaltyRows = await repo.findPenaltiesByRequestId(plainReq.id, { transaction });
  const allBooks = await buildUnifiedLibraryBookList(plainReq, penaltyRows, { transaction });

  const penaltySummary = summarizePenalties(penaltyRows, "LIBRARY");
  const pendingBooks = allBooks.filter((b) => b.status === "Pending").length;
  const overdueBooks = allBooks.filter((b) => b.isOverdue).length;
  const returnedBooks = allBooks.filter((b) => b.status !== "Pending").length;
  const visibleBooks = showResolved
    ? allBooks
    : allBooks.filter((b) => b.status === "Pending");

  return {
    requestId: plainReq.id,
    clearanceRef: formatClearanceRef(plainReq.id),
    overallStatus: plainReq.overallStatus,
    actionType: plainReq.actionType,
    toStatus: plainReq.toStatus,
    student: formatStudentSummary(plainReq.student),
    clearance: {
      approvalId: plainApproval.id,
      department: "LIBRARY",
      status: plainApproval.status,
      nocNumber: plainApproval.nocNumber ?? null,
      nocIssuedAt: plainApproval.nocIssuedAt ?? null,
      remarks: plainApproval.remarks ?? null,
      canEdit:
        plainReq.overallStatus === "PENDING" &&
        !["APPROVED", "REJECTED"].includes(plainApproval.status),
      canIssueNoc:
        plainReq.overallStatus === "PENDING" &&
        !["APPROVED", "REJECTED"].includes(plainApproval.status) &&
        pendingBooks === 0,
    },
    bookMetrics: {
      pendingBooks,
      overdueBooks,
      returnedBooks,
      totalBooks: allBooks.length,
      proposedPenaltiesTotal: penaltySummary.totalProposedPenalty,
    },
    books: visibleBooks,
    penaltySummary: {
      penaltyApprovalStatus: penaltySummary.penaltyApprovalStatus,
      totalProposed: penaltySummary.totalProposedPenalty,
      awaitingApproval: penaltySummary.awaitingApprovalPenaltyTotal,
      approved: penaltySummary.approvedPenaltyTotal,
    },
    penalties: penaltySummary.penalties,
  };
}

async function syncLibraryApprovalCounters(requestId, approvalId, studentId, transaction) {
  const [issuedBooks, penalties] = await Promise.all([
    repo.findIssuedBooksForStudent(studentId, { transaction }),
    repo.findPenaltiesByRequestId(requestId, { transaction }),
  ]);
  const summary = summarizePenalties(penalties, "LIBRARY");

  await repo.updateApprovalRowById(
    approvalId,
    {
      pendingCount: issuedBooks.length,
      dueAmount: summary.activeDueTotal,
    },
    { transaction }
  );
}

/**
 * Fetches Library Clearance drawer details (issued/resolved books, penalties, NOC state).
 */
export async function getLibraryClearanceDetails({
  requestId,
  showResolved = false,
  authUser,
}) {
  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertLibraryOrAdminAccess(viewerProfile);

  const { requestRow, targetApproval } = await loadRequestAndApprovalForDepartment(
    requestId,
    "LIBRARY"
  );

  return buildLibraryClearancePayload(requestRow, targetApproval, { showResolved });
}

/**
 * Returns an issued student book through the centralized Library return service and optionally logs a penalty.
 */
export async function returnBookInLibraryClearance({ requestId, body, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertLibraryOrAdminAccess(viewerProfile);

  const returnCondition = body.returnCondition || "GOOD";
  if (
    (returnCondition === "DAMAGED" || returnCondition === "LOST") &&
    !String(body.remarks || "").trim()
  ) {
    throw httpError(
      "remarks is required when returning a book as DAMAGED or LOST",
      400
    );
  }

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_LIBRARY_BOOK_RETURN,
    async ({ transaction }) => {
      const { requestRow, targetApproval } = await loadRequestAndApprovalForDepartment(
        requestId,
        "LIBRARY",
        { transaction, lock: true }
      );

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot return books because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `Cannot return books because LIBRARY clearance is already '${targetApproval.status}'`,
          400
        );
      }

      const returned = await libraryServices.returnStudentIssuedBook(
        {
          studentId: requestRow.studentId,
          libraryBookIssueInventoryItemId: body.libraryBookIssueInventoryItemId,
          inventoryId: body.inventoryId,
          returnDate: body.returnDate || todayDateString(),
          returnCondition,
          returnRemarks: body.remarks ?? null,
        },
        transaction
      );

      const penaltyAmount = toMoneyNumber(body.proposedPenaltyAmount ?? 0);
      if (
        (returnCondition === "DAMAGED" || returnCondition === "LOST") &&
        penaltyAmount > 0
      ) {
        const penaltyType =
          returnCondition === "LOST" ? "Lost book" : "Damaged book";
        const duplicate = await repo.findDuplicateActivePenalty(
          requestRow.id,
          returned.libraryBookIssueInventoryItemId,
          penaltyType,
          null,
          { transaction }
        );
        if (duplicate) {
          throw httpError(
            `A matching active penalty (${duplicate.penaltyRef}) already exists for this book and type`,
            409
          );
        }

        const count = await repo.countPenaltiesForRequest(requestRow.id, { transaction });
        await repo.createStudentPenalty(
          {
            penaltyRef: `PN-${String(count + 1).padStart(3, "0")}`,
            universityId: requestRow.universityId,
            instituteId: requestRow.instituteId,
            campusId: requestRow.campusId ?? null,
            studentId: requestRow.studentId,
            studentDeactiveRequestId: requestRow.id,
            approvalId: targetApproval.id,
            libraryBookIssueInventoryItemId: returned.libraryBookIssueInventoryItemId,
            inventoryId: returned.inventoryId,
            department: "LIBRARY",
            penaltyType,
            proposedAmount: penaltyAmount,
            approvedAmount: null,
            reason: String(body.penaltyReason || body.remarks).trim(),
            supportingEvidence: null,
            status: "PENDING",
            proposedBy: Number(actingUserId),
            proposedAt: new Date(),
            createdBy: Number(actingUserId),
          },
          { transaction }
        );
      }

      await syncLibraryApprovalCounters(
        requestRow.id,
        targetApproval.id,
        requestRow.studentId,
        transaction
      );

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      const updatedLib = (plainUpdated.approvals || []).find(
        (a) => a.department === "LIBRARY"
      );
      return buildLibraryClearancePayload(plainUpdated, updatedLib, {
        showResolved: true,
        transaction,
      });
    }
  );
}

async function resolvePenaltyBookLink(requestRow, body, transaction) {
  const requiresBook = STUDENT_PENALTY_BOOK_REQUIRED_TYPES.includes(body.penaltyType);
  if (
    !requiresBook &&
    body.libraryBookIssueInventoryItemId == null &&
    body.inventoryId == null
  ) {
    return { libraryBookIssueInventoryItemId: null, inventoryId: null, matchedBook: null };
  }

  if (requiresBook && body.libraryBookIssueInventoryItemId == null && body.inventoryId == null) {
    throw httpError(
      `Associated book is required for penalty type '${body.penaltyType}'`,
      400
    );
  }

  const existingPenalties = await repo.findPenaltiesByRequestId(requestRow.id, {
    transaction,
  });
  const allBooks = await buildUnifiedLibraryBookList(requestRow, existingPenalties, {
    transaction,
  });
  const match = allBooks.find((b) =>
    body.libraryBookIssueInventoryItemId != null
      ? Number(b.libraryBookIssueInventoryItemId) ===
        Number(body.libraryBookIssueInventoryItemId)
      : Number(b.inventoryId) === Number(body.inventoryId)
  );

  if (!match) {
    throw httpError("Associated issued/returned book record not found for student", 404);
  }

  return {
    libraryBookIssueInventoryItemId: match.libraryBookIssueInventoryItemId,
    inventoryId: match.inventoryId,
    matchedBook: match,
  };
}

/**
 * Closes/returns an active issued book with DAMAGED or LOST condition when adding or updating
 * a Damaged/Lost book penalty, keeping inventory and issue-item states in sync.
 */
async function syncBookReturnForPenalty({
  requestRow,
  bookLink,
  penaltyType,
  returnDate,
  reason,
  transaction,
}) {
  const targetCondition = resolvePenaltyReturnCondition(penaltyType);
  if (!targetCondition) {
    return false;
  }

  const matchedBook = bookLink?.matchedBook;
  if (!matchedBook) {
    throw httpError(
      `Associated issued/returned book record is required for penalty type '${penaltyType}'`,
      400
    );
  }

  if (matchedBook.status !== "Pending") {
    const existingCondition = matchedBook.returnCondition || "GOOD";
    if (existingCondition === targetCondition) {
      return false;
    }
    throw httpError(
      `Book is already resolved as '${existingCondition}' and cannot be marked as '${targetCondition}'`,
      409
    );
  }

  await libraryServices.returnStudentIssuedBook(
    {
      studentId: requestRow.studentId,
      libraryBookIssueInventoryItemId: bookLink.libraryBookIssueInventoryItemId,
      inventoryId: bookLink.inventoryId,
      returnDate: returnDate || todayDateString(),
      returnCondition: targetCondition,
      returnRemarks: String(reason || "").trim() || null,
    },
    transaction
  );
  return true;
}

/**
 * Adds a new Library penalty row (`student_penalties`) in PENDING status for Finance review.
 */
export async function addLibraryPenalty({ requestId, body, files, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertLibraryOrAdminAccess(viewerProfile);

  if (!STUDENT_PENALTY_TYPES.includes(body.penaltyType)) {
    throw httpError(`Invalid penaltyType '${body.penaltyType}'`, 400);
  }

  const supportingEvidence = await resolveSupportingDocuments(
    body.supportingEvidence,
    files
  );

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_CREATE,
    async ({ transaction }) => {
      const { requestRow, targetApproval } = await loadRequestAndApprovalForDepartment(
        requestId,
        "LIBRARY",
        { transaction, lock: true }
      );

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot add penalty because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `Cannot add penalty because LIBRARY clearance is already '${targetApproval.status}'`,
          400
        );
      }

      const bookLink = await resolvePenaltyBookLink(
        requestRow,
        body,
        transaction
      );
      if (bookLink.libraryBookIssueInventoryItemId != null) {
        const duplicate = await repo.findDuplicateActivePenalty(
          requestRow.id,
          bookLink.libraryBookIssueInventoryItemId,
          body.penaltyType,
          null,
          { transaction }
        );
        if (duplicate) {
          throw httpError(
            `A matching active penalty (${duplicate.penaltyRef}) already exists for this book and type`,
            409
          );
        }
      }

      const didReturnBook = await syncBookReturnForPenalty({
        requestRow,
        bookLink,
        penaltyType: body.penaltyType,
        returnDate: body.returnDate,
        reason: body.reason,
        transaction,
      });

      const count = await repo.countPenaltiesForRequest(requestRow.id, { transaction });
      await repo.createStudentPenalty(
        {
          penaltyRef: `PN-${String(count + 1).padStart(3, "0")}`,
          universityId: requestRow.universityId,
          instituteId: requestRow.instituteId,
          campusId: requestRow.campusId ?? null,
          studentId: requestRow.studentId,
          studentDeactiveRequestId: requestRow.id,
          approvalId: targetApproval.id,
          libraryBookIssueInventoryItemId: bookLink.libraryBookIssueInventoryItemId,
          inventoryId: bookLink.inventoryId,
          department: "LIBRARY",
          penaltyType: body.penaltyType,
          proposedAmount: toMoneyNumber(body.amount),
          approvedAmount: null,
          reason: String(body.reason).trim(),
          supportingEvidence,
          status: "PENDING",
          proposedBy: Number(actingUserId),
          proposedAt: new Date(),
          createdBy: Number(actingUserId),
        },
        { transaction }
      );

      await syncLibraryApprovalCounters(
        requestRow.id,
        targetApproval.id,
        requestRow.studentId,
        transaction
      );

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      const updatedLib = (plainUpdated.approvals || []).find(
        (a) => a.department === "LIBRARY"
      );
      return buildLibraryClearancePayload(plainUpdated, updatedLib, {
        showResolved: didReturnBook,
        transaction,
      });
    }
  );
}

/**
 * Updates a PENDING Library penalty before Finance decides on it.
 */
export async function updateLibraryPenalty({
  requestId,
  penaltyId,
  body,
  files,
  authUser,
}) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertLibraryOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_UPDATE,
    async ({ transaction }) => {
      const { requestRow, targetApproval } = await loadRequestAndApprovalForDepartment(
        requestId,
        "LIBRARY",
        { transaction, lock: true }
      );

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot edit penalty because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `Cannot edit penalty because LIBRARY clearance is already '${targetApproval.status}'`,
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
          `Only PENDING penalties can be edited (current status: '${penaltyRow.status}')`,
          400
        );
      }

      const nextPenaltyType = body.penaltyType || penaltyRow.penaltyType;
      if (!STUDENT_PENALTY_TYPES.includes(nextPenaltyType)) {
        throw httpError(`Invalid penaltyType '${nextPenaltyType}'`, 400);
      }

      const nextItemId =
        body.libraryBookIssueInventoryItemId !== undefined
          ? body.libraryBookIssueInventoryItemId
          : penaltyRow.libraryBookIssueInventoryItemId;
      const nextInventoryId =
        body.inventoryId !== undefined ? body.inventoryId : penaltyRow.inventoryId;

      const bookLink = await resolvePenaltyBookLink(
        requestRow,
        {
          penaltyType: nextPenaltyType,
          libraryBookIssueInventoryItemId: nextItemId,
          inventoryId: nextInventoryId,
        },
        transaction
      );

      if (bookLink.libraryBookIssueInventoryItemId != null) {
        const duplicate = await repo.findDuplicateActivePenalty(
          requestRow.id,
          bookLink.libraryBookIssueInventoryItemId,
          nextPenaltyType,
          penaltyRow.id,
          { transaction }
        );
        if (duplicate) {
          throw httpError(
            `A matching active penalty (${duplicate.penaltyRef}) already exists for this book and type`,
            409
          );
        }
      }

      const prevTargetCondition = resolvePenaltyReturnCondition(penaltyRow.penaltyType);
      const nextTargetCondition = resolvePenaltyReturnCondition(nextPenaltyType);
      const bookChanged =
        Number(bookLink.libraryBookIssueInventoryItemId || 0) !==
        Number(penaltyRow.libraryBookIssueInventoryItemId || 0);

      if (
        prevTargetCondition &&
        (nextTargetCondition !== prevTargetCondition || bookChanged)
      ) {
        throw httpError(
          `Cannot change penaltyType or book on '${penaltyRow.penaltyType}' after the book was closed as '${prevTargetCondition}'`,
          409
        );
      }

      const nextReason =
        body.reason !== undefined ? String(body.reason).trim() : penaltyRow.reason;

      const didReturnBook = await syncBookReturnForPenalty({
        requestRow,
        bookLink,
        penaltyType: nextPenaltyType,
        returnDate: body.returnDate,
        reason: nextReason,
        transaction,
      });

      const nextEvidence =
        files || body.supportingEvidence !== undefined
          ? await resolveSupportingDocuments(
              body.supportingEvidence ?? penaltyRow.supportingEvidence,
              files
            )
          : penaltyRow.supportingEvidence;

      await repo.updateStudentPenaltyById(
        penaltyRow.id,
        {
          penaltyType: nextPenaltyType,
          libraryBookIssueInventoryItemId: bookLink.libraryBookIssueInventoryItemId,
          inventoryId: bookLink.inventoryId,
          proposedAmount:
            body.amount !== undefined
              ? toMoneyNumber(body.amount)
              : penaltyRow.proposedAmount,
          reason: nextReason,
          supportingEvidence: nextEvidence,
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      await syncLibraryApprovalCounters(
        requestRow.id,
        targetApproval.id,
        requestRow.studentId,
        transaction
      );

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      const updatedLib = (plainUpdated.approvals || []).find(
        (a) => a.department === "LIBRARY"
      );
      return buildLibraryClearancePayload(plainUpdated, updatedLib, {
        showResolved: didReturnBook,
        transaction,
      });
    }
  );
}

/**
 * Withdraws a PENDING Library penalty (`status = 'WITHDRAWN'`).
 */
export async function withdrawLibraryPenalty({ requestId, penaltyId, authUser }) {
  const actingUserId = resolveActingUserId(authUser);
  if (!actingUserId) {
    throw httpError("Authenticated user context not found", 401);
  }

  const viewerProfile = await repo.resolveUserRoleProfile(authUser);
  assertLibraryOrAdminAccess(viewerProfile);

  return withAuditEvent(
    AUDIT_EVENTS.STUDENT_DEACTIVE_PENALTY_WITHDRAW,
    async ({ transaction }) => {
      const { requestRow, targetApproval } = await loadRequestAndApprovalForDepartment(
        requestId,
        "LIBRARY",
        { transaction, lock: true }
      );

      if (requestRow.overallStatus !== "PENDING") {
        throw httpError(
          `Cannot withdraw penalty because request is already '${requestRow.overallStatus}'`,
          400
        );
      }
      if (["APPROVED", "REJECTED"].includes(targetApproval.status)) {
        throw httpError(
          `Cannot withdraw penalty because LIBRARY clearance is already '${targetApproval.status}'`,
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
          `Only PENDING penalties can be withdrawn (current status: '${penaltyRow.status}')`,
          400
        );
      }

      await repo.updateStudentPenaltyById(
        penaltyRow.id,
        {
          status: "WITHDRAWN",
          updatedBy: Number(actingUserId),
        },
        { transaction }
      );

      await syncLibraryApprovalCounters(
        requestRow.id,
        targetApproval.id,
        requestRow.studentId,
        transaction
      );

      const updated = await repo.findDeactiveRequestById(requestRow.id, { transaction });
      const plainUpdated = toPlain(updated);
      const updatedLib = (plainUpdated.approvals || []).find(
        (a) => a.department === "LIBRARY"
      );
      return buildLibraryClearancePayload(plainUpdated, updatedLib, { transaction });
    }
  );
}
