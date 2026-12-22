import { Router } from "express";
import { z } from "zod";
import { validate } from "../../../utility/validation.js";
import userAuth from "../../../middleware/authUser.js";
import { getStudentBillingBreakdown, getSingleStudentBillingBreakdown } from "../controllers/studentBillingBreakdownController.js";

const router = Router();

const positiveIntegerId = z.coerce
  .number({ invalid_type_error: "id must be a number" })
  .int({ message: "id must be an integer" })
  .positive({ message: "id must be positive" });

export const studentBillingBreakdownQuerySchema = z
  .object({
    batchId: positiveIntegerId.optional(),
    billingScheduleItemId: positiveIntegerId.optional(),
    studentId: positiveIntegerId.optional(),
    feePlanItemId: positiveIntegerId.optional(),
    year: positiveIntegerId.optional(),
    term: positiveIntegerId.optional(),
    currentTerm: z.string().trim().optional(),
    termType: z.string().trim().optional(),
    search: z.string().trim().optional(),
    page: positiveIntegerId.optional(),
    limit: positiveIntegerId.optional(),
  })
  .refine(
    (data) => Boolean(data.billingScheduleItemId || data.batchId),
    {
      message: "Either billingScheduleItemId or batchId is required",
      path: ["billingScheduleItemId"],
    }
  );

const singleStudentBillingBreakdownQuerySchema = z.object({
  billingScheduleItemId: positiveIntegerId,
  studentId: positiveIntegerId,
  term: positiveIntegerId.optional(),
});

router.get(
  "/",
  userAuth,
  validate({ query: singleStudentBillingBreakdownQuerySchema }),
  getSingleStudentBillingBreakdown
);

router.get(
  "/details",
  userAuth,
  validate({ query: studentBillingBreakdownQuerySchema }),
  getStudentBillingBreakdown
);

export default router;
