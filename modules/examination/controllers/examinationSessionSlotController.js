import * as examinationSessionSlotServices from "../services/examinationSessionSlotServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

export const createExaminationSessionSlot = async (req, res) => {
  try {
    const result = await examinationSessionSlotServices.createExaminationSessionSlot({
      payload: req.body,
      user: req.user,
    });
    return SuccessResponse(res, 201, "Examination session slot created successfully", result);
  } catch (error) {
    console.error("Error creating examination session slot:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to create examination session slot");
  }
};

const parseSlotQueryParams = (query) => {
  const { examinationSessionId, date, filterStatus, batchId, term } = query;
  let { selections } = query;

  if (batchId || term) {
    selections = selections ? [...selections] : [];
    selections.push({
      batchId: batchId ? Number(batchId) : undefined,
      terms: term ? [Number(term)] : undefined,
    });
  }

  return { examinationSessionId, date, filterStatus, selections };
};

export const getExaminationSessionSlotsCount = async (req, res) => {
  try {
    const params = parseSlotQueryParams(req.query);
    const result = await examinationSessionSlotServices.getExaminationSessionSlotsCount(params);
    return SuccessResponse(res, 200, "Examination session slots counts fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination session slots counts:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination session slots counts");
  }
};

export const getExaminationSessionSlots = async (req, res) => {
  try {
    const params = parseSlotQueryParams(req.query);
    const result = await examinationSessionSlotServices.getExaminationSessionSlots(params);
    return SuccessResponse(res, 200, "Examination session slots fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination session slots:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination session slots");
  }
};

export const getExaminationSessionSlotById = async (req, res) => {
  try {
    const { examinationSessionId, examinationSessionSlotId } = req.query;
    const result = await examinationSessionSlotServices.getExaminationSessionSlotById({
      examinationSessionId,
      examinationSessionSlotId,
    });
    if (!result || (Array.isArray(result) && result.length === 0)) {
      return ErrorResponse(res, 404, "Examination session slot not found");
    }
    return SuccessResponse(res, 200, "Examination session slot fetched successfully", result);
  } catch (error) {
    console.error("Error fetching examination session slot:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to fetch examination session slot");
  }
};

export const updateExaminationSessionSlot = async (req, res) => {
  try {
    const result = await examinationSessionSlotServices.updateExaminationSessionSlots({
      payloadArray: req.body,
      user: req.user,
    });
    return SuccessResponse(res, 200, "Examination session slots updated successfully", result);
  } catch (error) {
    console.error("Error updating examination session slot:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to update examination session slot");
  }
};

export const deleteExaminationSessionSlot = async (req, res) => {
  try {
    const { examinationSessionSlotId } = req.query;
    await examinationSessionSlotServices.deleteExaminationSessionSlot(examinationSessionSlotId);
    return SuccessResponse(res, 200, "Examination session slot deleted successfully");
  } catch (error) {
    console.error("Error deleting examination session slot:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message || "Failed to delete examination session slot");
  }
};

export const addMoreSlots = async (req, res) => {
  try {
    const examinationSessionId =req.body?.examinationSessionId

    if (!examinationSessionId) {
      return ErrorResponse(res, 400, "examinationSessionId is required");
    }

    const result =await examinationSessionSlotServices.addMoreSlotsToExaminationSession({
        payload:req.body,
        user: req.user,
      });

    return SuccessResponse(
      res,
      201,
      "Examination session slots added successfully",
      result,
    );
  } catch (error) {
    console.error("Error adding examination session slots:", error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(
      res,
      statusCode,
      error.message || "Failed to add examination session slots",
    );
  }
};
