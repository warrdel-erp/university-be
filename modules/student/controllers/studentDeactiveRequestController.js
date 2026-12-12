import * as studentDeactiveRequestService from "../services/studentDeactiveRequestService.js";
import { ErrorResponse, SuccessResponse } from "../../../utility/response.js";

export async function createStudentDeactiveRequest(req, res) {
  try {
    const result = await studentDeactiveRequestService.submitStudentDeactiveRequest({
      body: req.body,
      files: req.files,
      authUser: req.user,
    });
    return SuccessResponse(
      res,
      201,
      "Student deactivation request submitted successfully",
      result
    );
  } catch (error) {
    console.error("Error in createStudentDeactiveRequest:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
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
  try {
    const result =
      await studentDeactiveRequestService.updateStudentDeactiveApprovalStatus({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      });

    const statusLabel = req.body.status;
    return SuccessResponse(
      res,
      200,
      `Approval status updated to ${statusLabel} successfully`,
      result
    );
  } catch (error) {
    console.error("Error in updateStudentDeactiveApproval:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
}

export async function getStudentDeactiveRequestReview(req, res) {
  try {
    const requestId = req.params.id ?? req.query.id;
    const result =
      await studentDeactiveRequestService.getStudentDeactiveRequestReview({
        requestId,
        authUser: req.user,
      });

    return SuccessResponse(
      res,
      200,
      "Student deactivation request review fetched successfully",
      result
    );
  } catch (error) {
    console.error("Error in getStudentDeactiveRequestReview:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
}

export async function decideStudentDeactivePenalty(req, res) {
  try {
    const result =
      await studentDeactiveRequestService.decideStudentDeactivePenalty({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      });

    return SuccessResponse(
      res,
      200,
      `Department penalty ${req.body.decision} successfully`,
      result
    );
  } catch (error) {
    console.error("Error in decideStudentDeactivePenalty:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
}

export async function finalizeStudentDeactiveRequest(req, res) {
  try {
    const result =
      await studentDeactiveRequestService.finalizeStudentDeactiveRequest({
        requestId: req.params.id,
        body: req.body,
        authUser: req.user,
      });

    return SuccessResponse(
      res,
      200,
      `Student deactivation request ${req.body.decision} successfully`,
      result
    );
  } catch (error) {
    console.error("Error in finalizeStudentDeactiveRequest:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Internal Server Error"
    );
  }
}
