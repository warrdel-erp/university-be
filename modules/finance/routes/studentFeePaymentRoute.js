import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";
import { validate } from "../../../utility/validation.js";
import userAuth from "../../../middleware/authUser.js";
import { checkAccess } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import {
  recordStudentFeePaymentFromDetails,
  listStudentFeePayments,
  getStudentFeePaymentById,
  getPaymentDetails,
} from "../controllers/studentFeePaymentController.js";

const router = Router();

const positiveIntegerId = z.coerce
  .number({ invalid_type_error: "id must be a number" })
  .int({ message: "id must be an integer" })
  .positive({ message: "id must be positive" });

const moneyAmount = z.coerce.string().trim().min(1);

const paymentMethodEnum = z.enum(["credit_card", "bank_transfer", "cash", "cheque"]);
const paymentTypeEnum = z.enum(["INCOMING", "OUTGOING"]);
const payeeTypeEnum = z.enum(["STUDENT", "VENDOR", "OTHER"]);
const referenceTypeEnum = z.enum([
  "STUDENT_FEE_INVOICE",
  "STUDENT_LIBRARY_INVOICE",
  "OTHER",
  "ASSET_SECURITY",
]);

const paymentDateSchema = z
  .string()
  .trim()
  .refine((val) => val === "" || !isNaN(Date.parse(val)), {
    message: "paymentDate must be a valid date string (e.g. YYYY-MM-DD)",
  })
  .transform((val) => {
    if (!val) return undefined;
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    const d = new Date(val);
    return isNaN(d.getTime()) ? val : d.toISOString().split("T")[0];
  });

const paymentDetailsPaymentItemSchema = z
  .object({
    referenceId: positiveIntegerId.optional(),
    studentFeeInvoiceId: positiveIntegerId.optional(),
    billingScheduleItemId: positiveIntegerId.optional(),
    billing_schedule_item_id: positiveIntegerId.optional(),
    referenceType: referenceTypeEnum.optional().default("STUDENT_FEE_INVOICE"),
    amount: moneyAmount,
  })
  .refine(
    (data) =>
      data.referenceId != null ||
      data.studentFeeInvoiceId != null ||
      data.billingScheduleItemId != null ||
      data.billing_schedule_item_id != null,
    {
      message:
        "Either billingScheduleItemId, billing_schedule_item_id, studentFeeInvoiceId, or referenceId is required",
    }
  );

const recordPaymentDetailsBodySchema = z.object({
  payeeId: positiveIntegerId,
  amount: moneyAmount,
  paymentItems: z
    .array(paymentDetailsPaymentItemSchema)
    .min(1, "At least one payment item is required"),
  paymentMethod: paymentMethodEnum.optional().default("cash"),
  paymentDate: paymentDateSchema.optional().nullable(),
  paymentType: paymentTypeEnum.optional().default("INCOMING"),
  payeeType: payeeTypeEnum,
  referenceNumber: z.string().trim().default(() => uuidv4()),
  transactionId: z.string().trim().default(() => uuidv4()),
  receivedBy: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  remark: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value === "" || value == null ? null : value)),
});

const paginationQueryFields = {
  page: z.coerce
    .number()
    .int("page must be an integer")
    .min(1, "page must be at least 1")
    .optional()
    .default(1),
  limit: z.coerce
    .number()
    .int("limit must be an integer")
    .min(1, "limit must be at least 1")
    .max(100, "limit must be at most 100")
    .optional()
    .default(20),
};

const listPaymentsQuerySchema = z.object({
  studentFeeInvoiceId: positiveIntegerId.optional(),
  payeeId: positiveIntegerId.optional(),
  paymentDate: paymentDateSchema.optional().nullable(),
  search: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  ...paginationQueryFields,
});

const paymentDetailsQuerySchema = z.object({
  studentId: positiveIntegerId,
  billingScheduleItemId: positiveIntegerId.optional(),
  billing_schedule_item_id: positiveIntegerId.optional(),
});

const studentFeePaymentIdQuerySchema = z.object({
  studentFeePaymentId: positiveIntegerId,
});

router.get(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.STUDENT_FEE_PAYMENTS.value, null),
  validate({ query: listPaymentsQuerySchema }),
  listStudentFeePayments
);

router.get(
  "/single",
  userAuth,
  validate({ query: studentFeePaymentIdQuerySchema }),
  getStudentFeePaymentById
);

router.get(
  "/payment/details",
  userAuth,
  validate({ query: paymentDetailsQuerySchema }),
  getPaymentDetails
);

router.post(
  "/payment/details",
  userAuth,
  validate({ body: recordPaymentDetailsBodySchema }),
  recordStudentFeePaymentFromDetails
);

export default router;
