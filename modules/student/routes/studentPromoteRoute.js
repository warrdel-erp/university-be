import { Router } from "express";
import { z } from "zod";
import userAuth from "../../../middleware/authUser.js";
import { checkAccess } from "../../../middleware/checkAccess.js";
import { validate } from "../../../utility/validation.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import * as studentPromoteController from "../controllers/studentPromoteController.js";

const router = Router();

const emptyToUndefined = (val) => (val === "" || val === null ? undefined : val);
const optionalPositiveInt = z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional());

const normalizeEnumInput = (val) =>
  val == null || val === "" ? undefined : String(val).trim().toUpperCase().replace(/\s+/g, "_");

const overviewQuerySchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  courseId: optionalPositiveInt,
  batchId: optionalPositiveInt,
  academicYearId: optionalPositiveInt,
  readiness: z.preprocess(
    normalizeEnumInput,
    z.enum(["ALL", "READY", "PARTIALLY_READY", "NEEDS_SETUP", "BLOCKED", "COMPLETED"]).optional().default("ALL"),
  ),
});

const batchParamsSchema = z.object({
  batchId: z.coerce.number().int().positive(),
});

const batchDetailsQuerySchema = z.object({
  tab: z.preprocess(
    normalizeEnumInput,
    z.enum(["ALL", "READY", "NEEDS_ATTENTION", "INDIVIDUAL_PROGRESSION", "PROCESSED_SCHEDULED"]).optional().default("ALL"),
  ),
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  academicYearId: optionalPositiveInt,
  eligibility: z.preprocess(
    normalizeEnumInput,
    z.enum(["ALL", "ELIGIBLE", "ELIGIBLE_WITH_WARNINGS", "NOT_ELIGIBLE", "UNRESOLVED", "EXCLUDED", "PROCESSED"]).optional().default("ALL"),
  ),
  observation: z.preprocess(normalizeEnumInput, z.string().optional()),
  proposedDecision: z.preprocess(
    normalizeEnumInput,
    z
      .enum(["ALL", "PROMOTE", "RETAIN", "DEFER", "CONDITIONAL_PROMOTION", "COMPLETE_PROGRAMME", "KEEP_PENDING", "SCHEDULED"])
      .optional()
      .default("ALL"),
  ),
  page: optionalPositiveInt,
  limit: optionalPositiveInt,
});

const stageDecisionBodySchema = z.object({
  studentIds: z.array(z.coerce.number().int().positive()).min(1, "studentIds must contain at least one student"),
  action: z.preprocess(
    normalizeEnumInput,
    z.enum(["PROMOTE", "RETAIN", "DEFER", "CONDITIONAL_PROMOTION", "COMPLETE_PROGRAMME", "KEEP_PENDING", "SCHEDULED", "RESET"]),
  ),
  decisionReason: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
  reassessmentEvent: z.preprocess(emptyToUndefined, z.string().trim().max(255).optional()),
  remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  effectiveDate: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

const batchReviewBodySchema = z.object({
  batchId: optionalPositiveInt,
  studentIds: z.preprocess(
    emptyToUndefined,
    z.array(z.coerce.number().int().positive()).optional().default([]),
  ),
  targetDate: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

const executeBodySchema = z
  .object({
    batchId: optionalPositiveInt,
    studentIds: z.preprocess(
      emptyToUndefined,
      z
        .array(z.coerce.number().int().positive())
        .min(1, "studentIds must contain at least one student")
        .optional(),
    ),
    effectiveDate: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    acknowledgeWarnings: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    const hasBatchId = data.batchId != null;
    const hasStudentIds = data.studentIds != null;
    if (hasBatchId && hasStudentIds) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide either batchId or studentIds, not both",
      });
    } else if (!hasBatchId && !hasStudentIds) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Either batchId or studentIds is required",
      });
    }
  });

router.get(
  "/overview",
  userAuth,
  validate({ query: overviewQuerySchema }),
  studentPromoteController.getPromotionOverview,
);

router.get(
  "/batch/:batchId",
  userAuth,
  validate({ params: batchParamsSchema, query: batchDetailsQuerySchema }),
  studentPromoteController.getBatchProgressionDetails,
);

router.post(
  "/batch/:batchId/decisions",
  userAuth,
  checkAccess(PERMISSIONS.STUDENT_PROMOTE_EXECUTE.value, null),
  validate({ params: batchParamsSchema, body: stageDecisionBodySchema }),
  studentPromoteController.saveBatchProposedDecisions,
);

router.post(
  "/batch/:batchId/reassess",
  userAuth,
  validate({ params: batchParamsSchema }),
  studentPromoteController.reassessBatchEligibility,
);

router.post(
  "/batch/:batchId/review",
  userAuth,
  validate({ params: batchParamsSchema, body: batchReviewBodySchema }),
  studentPromoteController.reviewProgression,
);

router.post(
  "/execute",
  userAuth,
  checkAccess(PERMISSIONS.STUDENT_PROMOTE_EXECUTE.value, null),
  validate({ body: executeBodySchema }),
  studentPromoteController.executeProgression,
);

export default router;
