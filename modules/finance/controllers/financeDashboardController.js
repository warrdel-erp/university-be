import * as financeDashboardServices from "../services/financeDashboardServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

function createHandler(serviceMethod, successMessage, fallbackErrorMessage) {
  return async (req, res) => {
    try {
      const data = await financeDashboardServices[serviceMethod](req.query);
      return SuccessResponse(res, 200, successMessage, data);
    } catch (error) {
      console.error(`Error in Finance dashboard ${serviceMethod}:`, error);
      return ErrorResponse(res, error.statusCode || 500, error.message || fallbackErrorMessage);
    }
  };
}

export const getDashboard = createHandler(
  "getDashboard",
  "Fees & Finance dashboard fetched successfully",
  "Failed to fetch Fees & Finance dashboard",
);

export const getCollectionOverview = createHandler(
  "getCollectionOverview",
  "Fee collection overview fetched successfully",
  "Failed to fetch fee collection overview",
);

export const getBreakdown = createHandler(
  "getBreakdown",
  "Fee collection breakdown fetched successfully",
  "Failed to fetch fee collection breakdown",
);

export const getAgeing = createHandler(
  "getAgeing",
  "Fee receivables & ageing fetched successfully",
  "Failed to fetch fee receivables & ageing",
);

export const getRequiringAction = createHandler(
  "getRequiringAction",
  "Requiring action items fetched successfully",
  "Failed to fetch requiring action items",
);

export const getIncomeExpenditure = createHandler(
  "getIncomeExpenditure",
  "Income & expenditure summary fetched successfully",
  "Failed to fetch income & expenditure summary",
);

export const getUpcomingObligations = createHandler(
  "getUpcomingObligations",
  "Upcoming financial obligations fetched successfully",
  "Failed to fetch upcoming financial obligations",
);
