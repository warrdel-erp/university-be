import { Router } from "express";
import { z } from "zod";
import { validate } from "../../../utility/validation.js";
import userAuth from "../../../middleware/authUser.js";
import {
  generateStudentFeeInvoice,
  generateAdhocStudentFeeInvoice,
  getStudentFeeInvoiceById,
  listStudentFeeInvoicesByStudent,
  listAllStudentFeeInvoices,
  getBillingBatchesOverview,
} from "../controllers/studentFeeInvoiceController.js";

const router = Router();

const positiveIntegerId = z.coerce
  .number({ invalid_type_error: "id must be a number" })
  .int({ message: "id must be an integer" })
  .positive({ message: "id must be positive" });

const dateOnlyString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "date must be YYYY-MM-DD" });

const generateInvoiceBodySchema = z
  .object({
    billingScheduleItemId: positiveIntegerId,
    studentId: positiveIntegerId.optional(),
    studentIds: z.array(positiveIntegerId).min(1).optional(),
    batchId: positiveIntegerId.optional(),
    dueDate: dateOnlyString.optional().nullable(),
  });

const adhocFeeTypeCatalogLineSchema = z
  .object({
    feeTypeCatalogId: positiveIntegerId,
    amount: z.coerce.number().positive(),
    waiver: z.coerce.number().nonnegative().optional().nullable(),
  })
  .superRefine((line, ctx) => {
    if (line.waiver != null && line.waiver > line.amount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "waiver cannot exceed amount",
        path: ["waiver"],
      });
    }
  });

const adhocInvoiceBodySchema = z
  .object({
    studentId: positiveIntegerId,
    feeTypeCatalogs: z
      .array(adhocFeeTypeCatalogLineSchema)
      .min(1, { message: "feeTypeCatalogs must contain at least one item" }),
    total: z.coerce.number().positive().optional(),
    createDate: dateOnlyString,
    dueDate: dateOnlyString.optional().nullable(),
  })
  .superRefine((body, ctx) => {
    const ids = body.feeTypeCatalogs.map((l) => l.feeTypeCatalogId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "feeTypeCatalogs must not contain duplicate feeTypeCatalogId",
        path: ["feeTypeCatalogs"],
      });
    }
  });

const studentFeeInvoiceIdQuerySchema = z.object({
  studentFeeInvoiceId: positiveIntegerId,
});

const optionalBooleanQuery = z.preprocess((val) => {
  if (val === "" || val === null || val === undefined) return undefined;
  if (val === true || val === "true" || val === "1") return true;
  if (val === false || val === "false" || val === "0") return false;
  return val;
}, z.boolean().optional());

const studentIdQuerySchema = z.object({
  studentId: positiveIntegerId,
  isDemand: optionalBooleanQuery,
});

const invoiceFilterStatusEnum = z.enum([
  "all",
  "pending",
  "completed",
  "paid",
  "unpaid",
  "partial",
  "settled",
]);

const listAllInvoicesQuerySchema = z
  .object({
    feePlanItemId: positiveIntegerId.optional(),
    status: invoiceFilterStatusEnum.optional(),
    paymentTab: invoiceFilterStatusEnum.optional(),
    isDemand: optionalBooleanQuery,
    search: z.string().optional(),
    page: positiveIntegerId.optional(),
    limit: positiveIntegerId.optional(),
  })
  .transform((d) => ({
    feePlanItemId: d.feePlanItemId,
    status: d.status ?? d.paymentTab ?? "all",
    isDemand: d.isDemand,
    search: d.search ? d.search.trim() : undefined,
    page: d.page,
    limit: d.limit,
  }));

const billingBatchesQuerySchema = z.object({
  academicYearId: positiveIntegerId.optional(),
  courseId: positiveIntegerId.optional(),
  sessionId: positiveIntegerId.optional(),
  search: z.string().trim().optional(),
  status: z.string().trim().optional(),
});

router.post(
  "/",
  userAuth,
  validate({ body: generateInvoiceBodySchema }),
  generateStudentFeeInvoice,
);

router.post(
  "/adhoc",
  userAuth,
  validate({ body: adhocInvoiceBodySchema }),
  generateAdhocStudentFeeInvoice,
);

router.get(
  "/batches",
  userAuth,
  validate({ query: billingBatchesQuerySchema }),
  getBillingBatchesOverview,
);

router.get(
  "/billingOverview",
  userAuth,
  validate({ query: billingBatchesQuerySchema }),
  getBillingBatchesOverview,
);

router.get(
  "/all",
  userAuth,
  validate({ query: listAllInvoicesQuerySchema }),
  listAllStudentFeeInvoices,
);

router.get(
  "/single",
  userAuth,
  validate({ query: studentFeeInvoiceIdQuerySchema }),
  getStudentFeeInvoiceById,
);

router.get(
  "/",
  userAuth,
  validate({ query: studentIdQuerySchema }),
  listStudentFeeInvoicesByStudent,
);

export default router;
