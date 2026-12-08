import * as coeDashboardServices from "../services/coeDashboardServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

function createHandler(serviceMethod, successMessage, fallbackErrorMessage) {
  return async (req, res) => {
    try {
      const result = await coeDashboardServices[serviceMethod](req.query);
      return SuccessResponse(res, 200, successMessage, result);
    } catch (error) {
      console.error(`Error in COE dashboard ${serviceMethod}:`, error);
      return ErrorResponse(res, error.statusCode || 500, error.message || fallbackErrorMessage);
    }
  };
}

export const getOverview = createHandler(
  "getOverview",
  "COE dashboard overview fetched successfully",
  "Failed to fetch COE dashboard overview",
);

export const getSessions = createHandler(
  "getSessions",
  "COE dashboard sessions fetched successfully",
  "Failed to fetch COE dashboard sessions",
);

export const getCriticalActions = createHandler(
  "getCriticalActions",
  "COE dashboard critical actions fetched successfully",
  "Failed to fetch COE dashboard critical actions",
);

export const getTimeline = createHandler(
  "getTimeline",
  "COE dashboard timeline fetched successfully",
  "Failed to fetch COE dashboard timeline",
);

export const getPublishHistory = createHandler(
  "getPublishHistory",
  "COE dashboard publish history fetched successfully",
  "Failed to fetch COE dashboard publish history",
);

export const getOperationalHealth = createHandler(
  "getOperationalHealth",
  "COE dashboard operational health fetched successfully",
  "Failed to fetch COE dashboard operational health",
);
