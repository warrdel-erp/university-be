import * as examScheduleServices from "../services/examScheduleServices.js";
import * as teacherExamAssignmentServices from "../services/teacherExamAssignmentServices.js";
import * as examStructureScheduleMappingServices from "../services/examStructureScheduleMappingServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

export const getExamSchedules = async (req, res) => {
  try {
    const {
      subjectId,
      examSetupTypeTermId,
      examinationSessionId,
      courseId,
      term,
      sessionId,
      batchId,
      scheduledStatus,
      includeAll,
    } = req.query;

    const parseOptionalInt = (val) => {
      if (val == null) return undefined;
      const trimmed = String(val).trim();
      if (!trimmed) return undefined;
      const parsed = Number(trimmed);
      return Number.isInteger(parsed) ? parsed : undefined;
    };

    const parsedSubjectId = parseOptionalInt(subjectId);
    const parsedExamSetupTypeTermId = parseOptionalInt(examSetupTypeTermId);
    const parsedExaminationSessionId = parseOptionalInt(examinationSessionId);
    const parsedCourseId = parseOptionalInt(courseId);
    const parsedTerm = parseOptionalInt(term);
    const parsedSessionId = parseOptionalInt(sessionId);
    const parsedBatchId = parseOptionalInt(batchId);

    const filters = {
      ...(parsedSubjectId !== undefined && { subjectId: parsedSubjectId }),
      ...(parsedExamSetupTypeTermId !== undefined && {
        examSetupTypeTermId: parsedExamSetupTypeTermId,
      }),
      ...(parsedExaminationSessionId !== undefined && {
        examinationSessionId: parsedExaminationSessionId,
      }),
      ...(parsedCourseId !== undefined && { courseId: parsedCourseId }),
      ...(parsedTerm !== undefined && { term: parsedTerm }),
      ...(parsedSessionId !== undefined && { sessionId: parsedSessionId }),
      ...(parsedBatchId !== undefined && { batchId: parsedBatchId }),
      ...(scheduledStatus && { scheduledStatus }),
      ...(includeAll === "true" && { includeAll: true }),
    };

    const result = await examScheduleServices.getExamSchedules(filters);
    return SuccessResponse(
      res,
      200,
      "Exam schedules fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in getExamSchedules controller:", error);
    return ErrorResponse(res, 500, "Internal Server Error", error.message);
  }
};

export const getExamScheduleById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await examScheduleServices.getExamScheduleById(id);

    if (!result) {
      return ErrorResponse(res, 404, "Exam schedule not found");
    }

    return SuccessResponse(
      res,
      200,
      "Exam schedule fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in getExamScheduleById controller:", error);
    return ErrorResponse(res, 500, "Internal Server Error", error.message);
  }
};

export const getMyExamScheduleById = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { id } = req.params;

    const assignments = await teacherExamAssignmentServices.getAssignments({
      examScheduleId: Number(id),
      userId,
    });

    if (!assignments.length) {
      return ErrorResponse(
        res,
        404,
        "Exam schedule not found or not assigned to you",
      );
    }

    const result = await examScheduleServices.getExamScheduleById(id);

    if (!result) {
      return ErrorResponse(res, 404, "Exam schedule not found");
    }

    return SuccessResponse(
      res,
      200,
      "Exam schedule fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error in getMyExamScheduleById controller:", error);
    return ErrorResponse(res, 500, "Internal Server Error", error.message);
  }
};

export const allocateSeats = async (req, res) => {
  try {
    const { examScheduleId } = req.body;
    const result = await examScheduleServices.allocateSeatsRandomly(
      examScheduleId,
      req.user.userId,
    );
    return SuccessResponse(
      res,
      200,
      "Students allocated to seats successfully",
      result,
    );
  } catch (error) {
    console.error("Error in allocateSeats controller:", error);
    return ErrorResponse(res, 500, error.message || "Internal Server Error");
  }
};

export const allocateSeatsAscending = async (req, res) => {
  try {
    const { examScheduleId } = req.body;
    const result = await examScheduleServices.allocateSeatsAscending(
      examScheduleId,
      req.user.userId,
    );
    return SuccessResponse(
      res,
      200,
      "Students allocated to seats successfully",
      result,
    );
  } catch (error) {
    console.error("Error in allocateSeatsAscending controller:", error);
    return ErrorResponse(res, 500, error.message || "Internal Server Error");
  }
};

export const allocateSeatsDescending = async (req, res) => {
  try {
    const { examScheduleId } = req.body;
    const result = await examScheduleServices.allocateSeatsDescending(
      examScheduleId,
      req.user.userId,
    );
    return SuccessResponse(
      res,
      200,
      "Students allocated to seats successfully",
      result,
    );
  } catch (error) {
    console.error("Error in allocateSeatsDescending controller:", error);
    return ErrorResponse(res, 500, error.message || "Internal Server Error");
  }
};

export const getExamScheduleStudents = async (req, res) => {
  try {
    const result = await examScheduleServices.getExamScheduleStudents(
      req.query,
    );
    return SuccessResponse(res, 200, "Students fetched successfully", result);
  } catch (error) {
    console.error("Error in getExamScheduleStudents controller:", error);
    return ErrorResponse(res, 500, error.message || "Internal Server Error");
  }
};

export const updateExamScheduleStatus = async (req, res) => {
  try {
    const { examScheduleId, scheduledStatus } = req.body;
    const result =
      await examStructureScheduleMappingServices.updateExamScheduleStatus({
        examScheduleId,
        scheduledStatus,
        updatedBy: req.user?.userId ?? null,
      });
    return SuccessResponse(
      res,
      200,
      "Exam schedule status updated successfully",
      result,
    );
  } catch (error) {
    console.error("Error in updateExamScheduleStatus controller:", error);
    return ErrorResponse(
      res,
      error.statusCode || 500,
      error.message || "Failed to update exam schedule status",
    );
  }
};
