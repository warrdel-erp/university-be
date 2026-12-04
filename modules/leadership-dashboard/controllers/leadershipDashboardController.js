import * as leadershipDashboardServices from "../services/leadershipDashboardServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

/**
 * Shared controller wrapper that invokes a service handler and maps errors consistently.
 */
async function handleRequest(res, action, successMessage) {
  try {
    const result = await action();
    return SuccessResponse(res, 200, successMessage, result);
  } catch (error) {
    const statusCode = error.statusCode || (/scope/i.test(error.message) ? 400 : 500);
    return ErrorResponse(res, statusCode, error.message || "Something went wrong");
  }
}

export function getLeadershipOverview(req, res) {
  const { campusId, academicYearId, term, date } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipOverview({
        user: req.user,
        campusId,
        academicYearId,
        term,
        date,
      }),
    "Leadership dashboard overview fetched successfully",
  );
}

export function getLeadershipToday(req, res) {
  const { campusId, academicYearId, term, date } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipToday({
        campusId,
        academicYearId,
        term,
        date,
      }),
    "Institution today metrics fetched successfully",
  );
}

export function getLeadershipAcademics(req, res) {
  const { campusId, academicYearId, term, metric, groupBy, date } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipAcademics({
        campusId,
        academicYearId,
        term,
        metric,
        groupBy,
        date,
      }),
    "Academic performance metrics fetched successfully",
  );
}

export function getLeadershipStudents(req, res) {
  const { campusId, academicYearId, years, groupBy } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipStudents({
        campusId,
        academicYearId,
        years,
        groupBy,
      }),
    "Student strength and admissions metrics fetched successfully",
  );
}

export function getLeadershipExamination(req, res) {
  const { campusId, academicYearId, term, cycles, obeType } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipExamination({
        campusId,
        academicYearId,
        term,
        cycles,
        obeType,
      }),
    "Examination and quality metrics fetched successfully",
  );
}

export function getLeadershipFinance(req, res) {
  const { campusId, academicYearId, fy, cumulative, date } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipFinance({
        user: req.user,
        campusId,
        academicYearId,
        fy,
        cumulative,
        date,
      }),
    "Financial performance metrics fetched successfully",
  );
}

export function getLeadershipMilestones(req, res) {
  const { campusId, academicYearId, date, days } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipMilestones({
        user: req.user,
        campusId,
        academicYearId,
        date,
        days,
      }),
    "Upcoming institutional milestones fetched successfully",
  );
}

export function getLeadershipAttention(req, res) {
  const { campusId, academicYearId, date, category, limit } = req.query;
  return handleRequest(
    res,
    () =>
      leadershipDashboardServices.getLeadershipAttention({
        user: req.user,
        campusId,
        academicYearId,
        date,
        category,
        limit,
      }),
    "Requiring attention items fetched successfully",
  );
}
