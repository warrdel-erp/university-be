import * as studentDeactiveRequestService from "../services/studentDeactiveRequestService.js";
import { ErrorResponse, SuccessResponse } from "../../../utility/response.js";

async function handleAction(res, actionFn, successMessage, statusCode = 200, label = "action") {
  try {
    const result = await actionFn();
    return SuccessResponse(res, statusCode, successMessage, result);
  } catch (error) {
    console.error(`Error in ${label}:`, error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
}

export async function createStudentDeactiveRequest(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.submitStudentDeactiveRequest({
        body: req.body,
        files: req.files,
        authUser: req.user,
      }),
    "Student deactivation request submitted successfully",
    201,
    "createStudentDeactiveRequest"
  );
}

export async function getStudentDeactiveRequests(req, res) {
  try {
    const result = await studentDeactiveRequestService.listStudentDeactiveRequests({
      query: req.query,
      authUser: req.user,
    });
    return SuccessResponse(
      res,
      200,
      "Student deactivation requests fetched successfully",
      {
        viewerRole: result.viewerRole,
        visibleDepartments: result.visibleDepartments,
        counts: result.counts,
        ...(result.libraryKpis ? { libraryKpis: result.libraryKpis } : {}),
        ...(result.financeKpis ? { financeKpis: result.financeKpis } : {}),
        requests: result.requests,
      },
      result.pagination
    );
  } catch (error) {
    console.error("Error in getStudentDeactiveRequests:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
}

export async function updateStudentDeactiveApproval(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.updateStudentDeactiveApprovalStatus({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    `Approval status updated to ${req.body.status} successfully`,
    200,
    "updateStudentDeactiveApproval"
  );
}

export async function getStudentDeactiveRequestReview(req, res) {
  const requestId = req.params.id ?? req.query.id;
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.getStudentDeactiveRequestReview({
        requestId,
        authUser: req.user,
      }),
    "Student deactivation request review fetched successfully",
    200,
    "getStudentDeactiveRequestReview"
  );
}

export async function finalizeStudentDeactiveRequest(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.finalizeStudentDeactiveRequest({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    `Student deactivation request ${req.body.decision} successfully`,
    200,
    "finalizeStudentDeactiveRequest"
  );
}

// ─── Library Clearance Controllers ────────────────────────────────────────────

export async function getLibraryClearance(req, res) {
  const showResolved =
    req.query.showResolved === true || req.query.showResolved === "true";
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.getLibraryClearanceDetails({
        requestId: req.params.id,
        showResolved,
        authUser: req.user,
      }),
    "Library clearance details fetched successfully",
    200,
    "getLibraryClearance"
  );
}

export async function returnLibraryBook(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.returnBookInLibraryClearance({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    "Book return recorded successfully",
    200,
    "returnLibraryBook"
  );
}

export async function addLibraryPenalty(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.addLibraryPenalty({
        requestId: req.params.id,
        body: req.body,
        files: req.files,
        authUser: req.user,
      }),
    "Library penalty added successfully",
    201,
    "addLibraryPenalty"
  );
}

export async function updateLibraryPenalty(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.updateLibraryPenalty({
        requestId: req.params.id,
        penaltyId: req.params.penaltyId,
        body: req.body,
        files: req.files,
        authUser: req.user,
      }),
    "Library penalty updated successfully",
    200,
    "updateLibraryPenalty"
  );
}

export async function withdrawLibraryPenalty(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.withdrawLibraryPenalty({
        requestId: req.params.id,
        penaltyId: req.params.penaltyId,
        authUser: req.user,
      }),
    "Library penalty withdrawn successfully",
    200,
    "withdrawLibraryPenalty"
  );
}

export async function holdLibraryClearance(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.updateStudentDeactiveApprovalStatus({
        requestId: req.params.id,
        body: {
          department: "LIBRARY",
          status: "ON_HOLD",
          remarks: req.body.remarks,
        },
        authUser: req.user,
      }),
    "Library clearance placed on hold successfully",
    200,
    "holdLibraryClearance"
  );
}

export async function issueLibraryNoc(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.updateStudentDeactiveApprovalStatus({
        requestId: req.params.id,
        body: {
          department: "LIBRARY",
          status: "APPROVED",
          remarks: req.body?.remarks,
        },
        authUser: req.user,
      }),
    "Library NOC issued successfully",
    200,
    "issueLibraryNoc"
  );
}

// ─── Fees & Finance 5-Tab & Settlement Execution Controllers ──────────────────

export async function getFinanceWorkspace(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.getFinanceClearanceWorkspace({
        requestId: req.params.id,
        authUser: req.user,
      }),
    "Finance clearance workspace fetched successfully",
    200,
    "getFinanceWorkspace"
  );
}

export async function saveFinanceProgress(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.saveFinanceProgress({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    "Finance clearance progress saved successfully",
    200,
    "saveFinanceProgress"
  );
}

export async function holdFinanceClearance(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.updateStudentDeactiveApprovalStatus({
        requestId: req.params.id,
        body: {
          department: "FINANCE",
          status: "ON_HOLD",
          remarks: req.body.remarks,
        },
        authUser: req.user,
      }),
    "Finance clearance placed on hold successfully",
    200,
    "holdFinanceClearance"
  );
}

export async function decideFinancePenalty(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.decideFinancePenalty({
        requestId: req.params.id,
        penaltyId: req.params.penaltyId,
        body: req.body,
        authUser: req.user,
      }),
    `Penalty ${req.body.decision} successfully`,
    200,
    "decideFinancePenalty"
  );
}

export async function generateFinanceDemand(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.generateFinanceDemandInvoice({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    "Settlement demand invoice generated successfully",
    201,
    "generateFinanceDemand"
  );
}

export async function recordFinanceDemandPayment(req, res) {
  const successMsg =
    req.body?.issueNoc === false
      ? "Demand payment recorded successfully"
      : "Demand payment recorded and Financial NOC issued successfully";
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.recordFinanceDemandPayment({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    successMsg,
    200,
    "recordFinanceDemandPayment"
  );
}

export async function issueFinanceNoc(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.issueFinanceNoc({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    "Financial NOC issued successfully",
    200,
    "issueFinanceNoc"
  );
}

export async function recordRefundPayment(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.recordRefundPayment({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      }),
    "Refund payment recorded successfully",
    200,
    "recordRefundPayment"
  );
}

export async function getStudentLastAttendanceDate(req, res) {
  return handleAction(
    res,
    () =>
      studentDeactiveRequestService.getStudentLastAttendanceDate({
        studentId: req.params.studentId,
      }),
    "Student last attendance fetched successfully",
    200,
    "getStudentLastAttendanceDate"
  );
}
