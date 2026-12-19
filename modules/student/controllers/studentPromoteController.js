import * as studentPromoteService from "../services/studentPromoteServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

export async function getPromotionOverview(req, res) {
  try {
    const data = await studentPromoteService.getPromotionOverview(req.query);
    return SuccessResponse(res, 200, "Student progression overview fetched successfully", data);
  } catch (error) {
    console.error("Error in getPromotionOverview:", error);
    return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to fetch progression overview");
  }
}

export async function getBatchProgressionDetails(req, res) {
  try {
    const data = await studentPromoteService.getBatchProgressionDetails(req.params.batchId, req.query);
    return SuccessResponse(res, 200, "Batch progression details fetched successfully", data);
  } catch (error) {
    console.error("Error in getBatchProgressionDetails:", error);
    return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to fetch batch progression details");
  }
}

export async function saveBatchProposedDecisions(req, res) {
  try {
    const data = await studentPromoteService.saveBatchProposedDecisions(
      req.params.batchId,
      req.body,
      req.user?.userId,
    );
    return SuccessResponse(res, 200, "Proposed student decisions saved successfully", data);
  } catch (error) {
    console.error("Error in saveBatchProposedDecisions:", error);
    return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to save proposed decisions");
  }
}

export async function reassessBatchEligibility(req, res) {
  try {
    const data = await studentPromoteService.reassessBatchEligibility(req.params.batchId);
    return SuccessResponse(res, 200, "Batch eligibility reassessed successfully", data);
  } catch (error) {
    console.error("Error in reassessBatchEligibility:", error);
    return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to reassess batch eligibility");
  }
}

export async function reviewProgression(req, res) {
  try {
    const payload = req.params.batchId ? { ...req.body, batchId: req.params.batchId } : req.body;
    const data = await studentPromoteService.reviewProgression(payload);
    return SuccessResponse(res, 200, "Progression review generated successfully", data);
  } catch (error) {
    console.error("Error in reviewProgression:", error);
    return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to generate progression review");
  }
}

export async function executeProgression(req, res) {
  try {
    const data = await studentPromoteService.executeProgression(req.body, req.user?.userId);
    return SuccessResponse(res, 200, "Student progression executed successfully", data);
  } catch (error) {
    console.error("Error in executeProgression:", error);
    return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to execute student progression");
  }
}
