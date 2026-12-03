import * as coeDashboardServices from "../services/coeDashboardServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

export async function getOverview(req, res) {
  try {
    const result = await coeDashboardServices.getOverview(req.query);
    return SuccessResponse(
      res,
      200,
      "COE dashboard overview fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in COE dashboard getOverview:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to fetch COE dashboard overview",
    );
  }
}

export async function getSessions(req, res) {
  try {
    const result = await coeDashboardServices.getSessions(req.query);
    return SuccessResponse(
      res,
      200,
      "COE dashboard sessions fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in COE dashboard getSessions:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to fetch COE dashboard sessions",
    );
  }
}

export async function getCriticalActions(req, res) {
  try {
    const result = await coeDashboardServices.getCriticalActions(req.query);
    return SuccessResponse(
      res,
      200,
      "COE dashboard critical actions fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in COE dashboard getCriticalActions:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to fetch COE dashboard critical actions",
    );
  }
}

export async function getTimeline(req, res) {
  try {
    const result = await coeDashboardServices.getTimeline(req.query);
    return SuccessResponse(
      res,
      200,
      "COE dashboard timeline fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in COE dashboard getTimeline:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to fetch COE dashboard timeline",
    );
  }
}

export async function getPublishHistory(req, res) {
  try {
    const result = await coeDashboardServices.getPublishHistory(req.query);
    return SuccessResponse(
      res,
      200,
      "COE dashboard publish history fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in COE dashboard getPublishHistory:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to fetch COE dashboard publish history",
    );
  }
}

export async function getOperationalHealth(req, res) {
  try {
    const result = await coeDashboardServices.getOperationalHealth(req.query);
    return SuccessResponse(
      res,
      200,
      "COE dashboard operational health fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in COE dashboard getOperationalHealth:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to fetch COE dashboard operational health",
    );
  }
}
