import * as studentFeeInvoiceService from "../services/studentFeeInvoiceServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

export async function generateStudentFeeInvoice(req, res) {
  try {
    const { studentId, studentIds, batchId, feePlanItemId, billingScheduleItemId, dueDate } = req.body;
    const result = await studentFeeInvoiceService.generateStudentFeeInvoice({
      studentId,
      studentIds,
      batchId,
      feePlanItemId,
      billingScheduleItemId,
      dueDate,
    });
    return SuccessResponse(res, 201, "Invoice(s) generated successfully", result);
  } catch (error) {
    return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
  }
}

export async function generateAdhocStudentFeeInvoice(req, res) {
  try {
    const { studentId, feeTypeCatalogs, total, createDate, dueDate } = req.body;
    const data = await studentFeeInvoiceService.generateAdhocStudentFeeInvoice({
      studentId,
      feeTypeCatalogs,
      total,
      createDate,
      dueDate,
    });
    return SuccessResponse(res, 201, "Adhoc fee invoice generated", data);
  } catch (error) {
    return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
  }
}

export async function getStudentFeeInvoiceById(req, res) {
  try {
    const { studentFeeInvoiceId } = req.query;
    const data = await studentFeeInvoiceService.getStudentFeeInvoiceById(studentFeeInvoiceId);
    return SuccessResponse(res, 200, "Student fee invoice fetched successfully", data);
  } catch (error) {
    return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
  }
}

export async function listStudentFeeInvoicesByStudent(req, res) {
  try {
    const { studentId, isDemand } = req.query;
    const data = await studentFeeInvoiceService.listStudentFeeInvoicesByStudentId(studentId, {
      isDemand,
    });
    return SuccessResponse(res, 200, "Student fee invoices fetched successfully", data);
  } catch (error) {
    return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
  }
}

export async function listAllStudentFeeInvoices(req, res) {
  try {
    const { feePlanItemId, status, isDemand, search, page, limit } = req.query;
    const data = await studentFeeInvoiceService.listAllStudentFeeInvoices({
      feePlanItemId,
      status,
      isDemand,
      search,
      page,
      limit,
    });
    return SuccessResponse(res, 200, "All student fee invoices fetched successfully", data);
  } catch (error) {
    return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
  }
}

export async function getBillingBatchesOverview(req, res) {
  try {
    const data = await studentFeeInvoiceService.getBillingBatchesOverview(req.query);
    return SuccessResponse(res, 200, "Billing batches overview fetched successfully", data);
  } catch (error) {
    return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
  }
}
