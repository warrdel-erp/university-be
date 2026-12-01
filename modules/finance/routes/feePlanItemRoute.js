import { Router } from "express";
import { z } from "zod";
import {
  getFeePlanBatches,
  getBatchFeePlanOverview,
  getBatchFeePlanYear,
  getBatchBillingDetails,
  createFeePlanItem,
  updateFeePlanItem,
  deleteFeePlanItem,
  addFeePlanSubItem,
  deleteFeePlanSubItem,
  publishBatchFeePlanYear,
  unpublishBatchFeePlanYear,
  getFeePlanPublishHistory,
  getFeePlanPublishHistoryById,
  getSingleFeePlanItemDetails,
  getBillingRuns,
} from "../controllers/feePlanItemController.js";
import { getStudentBillingBreakdown } from "../controllers/studentBillingBreakdownController.js";
import { studentBillingBreakdownQuerySchema } from "./studentBillingBreakdownRoute.js";
import userAuth from "../../../middleware/authUser.js";
import { checkAccess } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { validate } from "../../../utility/validation.js";

const router = Router();

const positiveIntegerId = z.coerce
  .number()
  .int("id must be an integer")
  .positive("id must be greater than 0");

const singleFeePlanItemQuerySchema = z.object({
  feePlanItemId: positiveIntegerId,
  page: positiveIntegerId.optional(),
  limit: positiveIntegerId.optional(),
});

const dateOnly = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

const amount = z.coerce.string().trim().min(1);

const feePlanStatusEnum = z.enum([
  "Published",
  "In Review",
  "Draft",
  "Setup Required",
]);

const feePlanSubItemLine = z
  .object({
    feeTypeCatalogId: positiveIntegerId,
    amount,
    isMainSubItem: z.boolean().optional(),
    isMainItem: z.boolean().optional(),
  })
  .transform((line) => ({
    feeTypeCatalogId: line.feeTypeCatalogId,
    amount: line.amount,
    isMainSubItem: line.isMainSubItem === true || line.isMainItem === true,
  }));

const assertUniqueFeeTypeCatalogIds = (feePlanSubItems, ctx) => {
  const ids = [];
  for (const line of feePlanSubItems) {
    ids.push(line.feeTypeCatalogId);
  }
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "feePlanSubItems must not contain duplicate feeTypeCatalogId",
      path: ["feePlanSubItems"],
    });
  }
};

const feePlanBatchesQuerySchema = z.object({
  courseId: positiveIntegerId.optional(),
  sessionId: positiveIntegerId.optional(),
  search: z.string().trim().optional(),
  status: feePlanStatusEnum.optional(),
});

const billingRunsQuerySchema = z.object({
  courseId: positiveIntegerId.optional(),
  sessionId: positiveIntegerId.optional(),
  batchId: positiveIntegerId.optional(),
  year: positiveIntegerId.optional(),
  term: positiveIntegerId.optional(),
  billingScheduleItemId: positiveIntegerId.optional(),
  search: z.string().trim().optional(),
});

const batchOverviewQuerySchema = z.object({
  batchId: positiveIntegerId,
});

const batchYearQuerySchema = z
  .object({
    batchId: positiveIntegerId,
    year: positiveIntegerId.optional(),
    term: positiveIntegerId.optional(),
  })
  .superRefine((q, ctx) => {
    if (q.year === undefined && q.term === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Either year or term is required",
      });
    }
  });

const feePlanItemLineItemSchema = z
  .object({
    term: positiveIntegerId.optional(),
    year: positiveIntegerId.optional(),
    name: z.string().trim().min(1),
    createDate: dateOnly,
    feePlanSubItems: z.array(feePlanSubItemLine).min(1),
  })
  .superRefine((item, ctx) => {
    assertUniqueFeeTypeCatalogIds(item.feePlanSubItems, ctx);
  });

const bulkCreateFeePlanItemBodySchema = z
  .object({
    batchId: positiveIntegerId,
    year: positiveIntegerId.optional(),
    items: z.array(feePlanItemLineItemSchema).min(1),
  })
  .superRefine((body, ctx) => {
    const terms = body.items.map((it) => it.term).filter((t) => t != null);
    if (new Set(terms).size !== terms.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Duplicate terms found in items array",
        path: ["items"],
      });
    }
  });

const singleCreateFeePlanItemBodySchema = z
  .object({
    batchId: positiveIntegerId,
    year: positiveIntegerId.optional(),
    term: positiveIntegerId.optional(),
    name: z.string().trim().min(1),
    createDate: dateOnly,
    feePlanSubItems: z.array(feePlanSubItemLine).min(1),
  })
  .superRefine((body, ctx) => {
    if (body.year === undefined && body.term === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Either term or year is required",
      });
    }
    assertUniqueFeeTypeCatalogIds(body.feePlanSubItems, ctx);
  });

const createFeePlanItemBodySchema = z.union([
  bulkCreateFeePlanItemBodySchema,
  singleCreateFeePlanItemBodySchema,
]);

const updateFeePlanItemBodySchema = z
  .object({
    feePlanItemId: positiveIntegerId,
    name: z.string().trim().min(1).optional(),
    createDate: dateOnly.optional(),
    year: positiveIntegerId.optional(),
    term: positiveIntegerId.optional(),
    feePlanSubItems: z.array(feePlanSubItemLine).min(1).optional(),
  })
  .superRefine((body, ctx) => {
    const hasUpdate =
      body.name !== undefined ||
      body.createDate !== undefined ||
      body.year !== undefined ||
      body.term !== undefined ||
      body.feePlanSubItems !== undefined;

    if (!hasUpdate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "At least one field to update is required besides feePlanItemId",
      });
    }

    if (body.feePlanSubItems !== undefined) {
      assertUniqueFeeTypeCatalogIds(body.feePlanSubItems, ctx);
    }
  });

const deleteFeePlanItemQuerySchema = z.object({
  feePlanItemId: positiveIntegerId,
});

const addFeePlanSubItemBodySchema = z
  .object({
    feePlanItemId: positiveIntegerId,
    feeTypeCatalogId: positiveIntegerId,
    amount,
    isMainSubItem: z.boolean().optional(),
    isMainItem: z.boolean().optional(),
  })
  .transform((body) => ({
    feePlanItemId: body.feePlanItemId,
    feeTypeCatalogId: body.feeTypeCatalogId,
    amount: body.amount,
    isMainSubItem: body.isMainSubItem === true || body.isMainItem === true,
  }));

const deleteFeePlanSubItemQuerySchema = z.object({
  feePlanSubitemId: positiveIntegerId,
});

const publishYearBodySchema = z
  .object({
    batchId: positiveIntegerId,
    year: positiveIntegerId.optional(),
    term: positiveIntegerId.optional(),
  })
  .superRefine((b, ctx) => {
    if (b.year === undefined && b.term === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Either year or term is required to publish/unpublish",
      });
    }
  });

const publishHistoryQuerySchema = z.object({
  batchId: positiveIntegerId,
  year: positiveIntegerId.optional(),
  term: positiveIntegerId.optional(),
});

const publishHistorySingleQuerySchema = z.object({
  feePlanPublishHistoryId: positiveIntegerId,
});

router.get(
  "/billingRuns",
  userAuth,
  validate({ query: billingRunsQuerySchema }),
  getBillingRuns,
);

router.get(
  "/billingRuns/details",
  userAuth,
  validate({ query: studentBillingBreakdownQuerySchema }),
  getStudentBillingBreakdown,
);

router.get(
  "/batches",
  userAuth,
  validate({ query: feePlanBatchesQuerySchema }),
  getFeePlanBatches,
);

router.get(
  "/batches/overview",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN.value),
  validate({ query: batchOverviewQuerySchema }),
  getBatchFeePlanOverview,
);

router.get(
  "/batches/year",
  userAuth,
  validate({ query: batchYearQuerySchema }),
  getBatchFeePlanYear,
);

router.get(
  "/batches/billing",
  userAuth,
  validate({ query: batchYearQuerySchema }),
  getBatchBillingDetails,
);

router.post(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_ADD.value),
  validate({ body: createFeePlanItemBodySchema }),
  createFeePlanItem,
);

router.patch(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_EDIT.value),
  validate({ body: updateFeePlanItemBodySchema }),
  updateFeePlanItem,
);

router.delete(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_DELETE.value),
  validate({ query: deleteFeePlanItemQuerySchema }),
  deleteFeePlanItem,
);

router.post(
  "/subItem",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_ADD.value),
  validate({ body: addFeePlanSubItemBodySchema }),
  addFeePlanSubItem,
);

router.delete(
  "/subItem",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_DELETE.value),
  validate({ query: deleteFeePlanSubItemQuerySchema }),
  deleteFeePlanSubItem,
);

router.patch(
  "/publish",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_PUBLISH.value),
  validate({ body: publishYearBodySchema }),
  publishBatchFeePlanYear,
);

router.patch(
  "/unpublish",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN_PUBLISH.value),
  validate({ body: publishYearBodySchema }),
  unpublishBatchFeePlanYear,
);

router.get(
  "/publishHistory",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN.value),
  validate({ query: publishHistoryQuerySchema }),
  getFeePlanPublishHistory,
);

router.get(
  "/publishHistory/single",
  userAuth,
  checkAccess(PERMISSIONS.FEES_PLAN.value),
  validate({ query: publishHistorySingleQuerySchema }),
  getFeePlanPublishHistoryById,
);

router.get(
  "/single",
  userAuth,
  validate({ query: singleFeePlanItemQuerySchema }),
  getSingleFeePlanItemDetails,
);

export default router;
