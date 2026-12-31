import * as examinationSessionServices from "../services/examinationSessionServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";
import { EXAMINATION_SESSION_STATUS } from "../../../constant.js";

export const createExaminationSession = async (req, res) => {
  try {
    const payload = {
      ...req.body,
      status: EXAMINATION_SESSION_STATUS.DRAFT,
      createdBy: req.user?.userId || req.user?.id || req.body.createdBy,
      updatedBy: req.user?.userId || req.user?.id || req.body.updatedBy,
    };
    const result = await examinationSessionServices.createExaminationSession(payload);
    return SuccessResponse(res, 201, "Examination session created successfully", result);
  } catch (error) {
    console.error("Error creating examination session:", error);
    const statusCode = error.statusCode || 400;
    return ErrorResponse(res, statusCode, error.message || "Failed to create examination session");
  }
};

export const getExaminationSessions = async (req, res) => {
  try {
    const filters = {
      ...req.query,
      page: req.query.page || 1,
      limit: req.query.limit || 10,
    };
    const result = await examinationSessionServices.getExaminationSessions(filters);
    return SuccessResponse(res, 200, "Examination sessions fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination sessions:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination sessions");
  }
};

export const getExaminationSessionById = async (req, res) => {
  try {
    const id = req.query.examinationSessionId || req.query.id || req.params.id;
    const result = await examinationSessionServices.getExaminationSessionById(id);
    if (!result) {
      return ErrorResponse(res, 404, "Examination session not found");
    }
    return SuccessResponse(res, 200, "Examination session details fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination session by id:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination session");
  }
};

export const updateExaminationSession = async (req, res) => {
  try {
    const id = req.query.examinationSessionId || req.query.id || req.params.id;
    const payload = {
      ...req.body,
      updatedBy: req.user?.userId || req.user?.id || req.body.updatedBy,
    };
    const result = await examinationSessionServices.updateExaminationSession(id, payload);
    if (!result) {
      return ErrorResponse(res, 404, "Examination session not found");
    }
    return SuccessResponse(res, 200, "Examination session updated successfully", result);
  } catch (error) {
    console.error("Error updating examination session:", error);
    const statusCode = error.statusCode || 400;
    return ErrorResponse(res, statusCode, error.message || "Failed to update examination session");
  }
};

export const deleteExaminationSession = async (req, res) => {
  try {
    const id = req.query.examinationSessionId || req.query.id || req.params.id;
    const result = await examinationSessionServices.deleteExaminationSession(id);
    if (!result) {
      return ErrorResponse(res, 404, "Examination session not found");
    }
    return SuccessResponse(res, 200, "Examination session deleted successfully", result);
  } catch (error) {
    console.error("Error deleting examination session:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to delete examination session");
  }
};

export const createExaminationSessionTerm = async (req, res) => {
  try {
    const result = await examinationSessionServices.createExaminationSessionTerm(
      req.body,
      { userId: req.user?.userId || req.user?.id || null, user: req.user },
    );
    return SuccessResponse(res, 201, "Examination session term mapping created successfully", result);
  } catch (error) {
    console.error("Error creating examination session term:", error);
    const statusCode = error.statusCode || 400;
    return ErrorResponse(res, statusCode, error.message || "Failed to create examination session term");
  }
};

export const deleteExaminationSessionTerm = async (req, res) => {
  try {
    const { examinationSessionTermId, examinationSessionId, batchId, term, courseId, sessionId } = req.query;
    const target = examinationSessionTermId
      ? Number(examinationSessionTermId)
      : { examinationSessionId, batchId, term, courseId, sessionId };
    const result = await examinationSessionServices.deleteExaminationSessionTerm(target);
    if (!result) {
      return ErrorResponse(res, 404, "Examination session term mapping not found");
    }
    return SuccessResponse(res, 200, "Examination session term mapping deleted successfully", result);
  } catch (error) {
    console.error("Error deleting examination session term:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to delete examination session term");
  }
};

export const getClassSectionTermsBySetupType = async (req, res) => {
  try {
    const { examSetupTypeId, examinationSessionId, academicYearId, evaluationPattern } = req.query;
    const resolvedAcademicYearId =
      academicYearId ||
      req.headers?.["academic-year-id"] ||
      req.academicYearId;
    const result = await examinationSessionServices.getClassSectionTermsBySetupType(
      examSetupTypeId,
      {
        examinationSessionId,
        academicYearId: resolvedAcademicYearId ? Number(resolvedAcademicYearId) : undefined,
        evaluationPattern,
      }
    );
    return SuccessResponse(res, 200, "Mapped class section terms fetched successfully", result);
  } catch (error) {
    console.error("Error fetching mapped class section terms:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch mapped class section terms");
  }
};

export const getExaminationStructure = async (req, res) => {
  try {
    const result = await examinationSessionServices.getExaminationStructure(req.query);
    return SuccessResponse(res, 200, "Examination structure fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination structure:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination structure");
  }
};

export const getMappedSubjectsBySessionAndTerm = async (req, res) => {
  try {
    const result = await examinationSessionServices.getMappedSubjectsBySessionAndTerm(req.query);
    return SuccessResponse(res, 200, "Mapped subjects fetched successfully", result);
  } catch (error) {
    console.error("Error fetching mapped subjects:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch mapped subjects");
  }
};

export const getMappedSubjectsBySessionAndTermNeed = async (req, res) => {
  try {
    const result = await examinationSessionServices.getMappedSubjectsBySessionAndTermNeed(req.query);
    return SuccessResponse(res, 200, "Mapped subjects (need) fetched successfully", result);
  } catch (error) {
    console.error("Error fetching mapped subjects (need):", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch mapped subjects (need)");
  }
};

export const getQuestionPaperSummary = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result = await examinationSessionServices.getQuestionPaperSummary(examinationSessionId);
    return SuccessResponse(res, 200, "Question paper summary stats fetched successfully", result);
  } catch (error) {
    console.error("Error fetching question paper summary:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch question paper summary stats");
  }
};

export const publishExaminationSession = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    if (!examinationSessionId) {
      return ErrorResponse(res, 400, "examinationSessionId is required");
    }
    const userId = req.user?.userId || req.user?.id;
    const result = await examinationSessionServices.publishExaminationSession(Number(examinationSessionId), userId);
    return SuccessResponse(res, 200, "Examination session published successfully", result);
  } catch (error) {
    console.error("Error publishing examination session:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to publish examination session");
  }
};

export const getSessionSkuStats = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result = await examinationSessionServices.getSessionSkuStats(
      Number(examinationSessionId),
    );
    return SuccessResponse(res, 200, "SKU data fetched successfully", result);
  } catch (error) {
    console.error("Error fetching SKU data:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch SKU data");
  }
};


export const getExaminationSessionAnswerSheets = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result = await examinationSessionServices.getExaminationSessionAnswerSheets(examinationSessionId);
    return SuccessResponse(res, 200, "Examination session answer sheets fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination session answer sheets:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination session answer sheets");
  }
};

export const getExaminationTimeline = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result = await examinationSessionServices.getExaminationTimeline(
      Number(examinationSessionId),
    );
    return SuccessResponse(
      res,
      200,
      "Examination timeline fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error fetching examination timeline:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch examination timeline",
    );
  }
};

export const getPlanningOverview = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result = await examinationSessionServices.getPlanningOverview(
      Number(examinationSessionId),
    );
    return SuccessResponse(
      res,
      200,
      "Planning overview fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error fetching planning overview:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch planning overview",
    );
  }
};

export const getProgressMetrics = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result = await examinationSessionServices.getProgressMetrics(
      Number(examinationSessionId),
    );
    return SuccessResponse(
      res,
      200,
      "Progress metrics fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error fetching progress metrics:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch progress metrics",
    );
  }
};

export const getExaminationSessionOverview = async (req, res) => {
  try {
    const { examinationSessionId } = req.query;
    const result =
      await examinationSessionServices.getExaminationSessionOverview(
        examinationSessionId,
      );
    return SuccessResponse(
      res,
      200,
      "Examination session overview fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error fetching examination session overview:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch examination session overview",
    );
  }
};

export const getExaminationSessionSubjectStudents = async (req, res) => {
  try {
    const result =
      await examinationSessionServices.getExaminationSessionSubjectStudents(
        req.query,
        { user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Subject students fetched successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error fetching examination session subject students:",
      error,
    );
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch subject students",
    );
  }
};

export const saveExaminationSessionSubjectMarks = async (req, res) => {
  try {
    const result =
      await examinationSessionServices.saveExaminationSessionSubjectMarks(
        req.body,
        { user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Subject marks saved successfully",
      result,
    );
  } catch (error) {
    console.error("Error saving examination session subject marks:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to save subject marks",
    );
  }
};

export const updateExaminationSessionSubjectMarksStatus = async (req, res) => {
  try {
    const result =
      await examinationSessionServices.updateExaminationSessionSubjectMarksStatus(
        req.body,
        { user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      `Subject marks status updated successfully to ${result.status}`,
      result,
    );
  } catch (error) {
    console.error(
      "Error updating examination session subject marks status:",
      error,
    );
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to update subject marks status",
    );
  }
};

export const updateExaminationSessionStudentsStatus = async (req, res) => {
  try {
    const result =
      await examinationSessionServices.updateExaminationSessionStudentsStatus(
        req.body,
        { userId: req.user?.userId || req.user?.id || null, user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Examination session students status updated successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error updating examination session students status:",
      error,
    );
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to update examination session students status",
    );
  }
};

export const getExaminationSessionStudentSubjects = async (req, res) => {
  try {
    const result =
      await examinationSessionServices.getExaminationSessionStudentSubjects(
        req.query,
        { user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Examination session student subjects fetched successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error fetching examination session student subjects:",
      error,
    );
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch examination session student subjects",
    );
  }
};

export const assignExaminationSessionStudentSubjects = async (req, res) => {
  try {
    const result =
      await examinationSessionServices.assignExaminationSessionStudentSubjects(
        req.body,
        { userId: req.user?.userId || req.user?.id || null, user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Examination session student subjects mapped successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error mapping examination session student subjects:",
      error,
    );
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to map examination session student subjects",
    );
  }
};

export const updateExaminationSessionStudentSubjectsStatus = async (
  req,
  res,
) => {
  try {
    const result =
      await examinationSessionServices.updateExaminationSessionStudentSubjectsStatus(
        req.body,
        { userId: req.user?.userId || req.user?.id || null, user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Examination session student subjects status updated successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error updating examination session student subjects status:",
      error,
    );
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message ||
        "Failed to update examination session student subjects status",
    );
  }
};

export const removeExaminationSessionStudentSubjects = async (req, res) => {
  try {
    const payload =
      req.body && Object.keys(req.body).length > 0 ? req.body : req.query;
    const result =
      await examinationSessionServices.removeExaminationSessionStudentSubjects(
        payload,
        { userId: req.user?.userId || req.user?.id || null, user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Examination session student subjects removed successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error removing examination session student subjects:",
      error,
    );
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to remove examination session student subjects",
    );
  }
};

export const getExaminationSessionAdditionalCandidateStudents = async (
  req,
  res,
) => {
  try {
    const result =
      await examinationSessionServices.getExaminationSessionAdditionalCandidateStudents(
        req.query,
        { userId: req.user?.userId || req.user?.id || null, user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Additional student candidates fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error fetching additional student candidates:", error);
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch additional student candidates",
    );
  }
};

export const getExaminationSessionAdditionalStudentSubjects = async (
  req,
  res,
) => {
  try {
    const result =
      await examinationSessionServices.getExaminationSessionAdditionalStudentSubjects(
        req.query,
        { userId: req.user?.userId || req.user?.id || null, user: req.user },
      );
    return SuccessResponse(
      res,
      200,
      "Additional student matching subjects fetched successfully",
      result,
    );
  } catch (error) {
    console.error(
      "Error fetching additional student matching subjects:",
      error,
    );
    const statusCode = error.statusCode || 400;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to fetch additional student matching subjects",
    );
  }
};

