import { Router } from "express";
import { z } from "zod";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import * as coeDashboardController from "../controllers/coeDashboardController.js";
import {
  emptyToUndefined,
  optionalQueryId,
  dateStringSchema,
} from "../../../utility/examZodSchemas.js";

const router = Router();

const overviewQuerySchema = z.object({
  examinationSessionId: optionalQueryId,
});

const sessionsStatusSchema = z.preprocess((val) => {
  if (val == null || val === "") return "all";
  const trimmed = String(val).trim();
  const normalized = trimmed.toLowerCase().replace(/[_\s-]+/g, "");
  if (normalized === "all") return "all";
  if (normalized === "running") return "running";
  if (normalized === "schedulingevaluation" || normalized === "schedulingevalution") {
    return "schedulingEvaluation";
  }
  if (normalized === "result") return "result";
  if (normalized === "draft") return "Draft";
  if (normalized === "published") return "Published";
  return trimmed;
}, z.enum(["all", "running", "schedulingEvaluation", "result", "Draft", "Published"]).default("all"));

const sessionsQuerySchema = z.object({
  status: sessionsStatusSchema,
  publishStatus: z.preprocess(emptyToUndefined, z.enum(["Draft", "Published"]).optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  executionType: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  executionProfile: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  assessmentTypeId: optionalQueryId,
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(10),
});

const criticalActionsQuerySchema = z.object({
  examinationSessionId: optionalQueryId,
  severity: z.preprocess(
    emptyToUndefined,
    z.enum(["all", "high", "medium", "low"]).optional().default("all"),
  ),
  category: z.preprocess(
    (val) => (val == null || val === "" ? undefined : String(val).trim().toUpperCase()),
    z
      .enum([
        "ALL",
        "SESSION",
        "SCHEDULING",
        "QUESTION_PAPER",
        "ELIGIBILITY",
        "HALL_TICKET",
        "OPERATIONS",
        "EVALUATION",
        "RESULT",
      ])
      .optional()
      .default("ALL"),
  ),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

const timelineQuerySchema = z.object({
  examinationSessionId: optionalQueryId,
  startDate: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  endDate: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  type: z.preprocess(
    emptyToUndefined,
    z.enum(["all", "exams", "milestones"]).optional().default("all"),
  ),
  status: z.preprocess(
    emptyToUndefined,
    z.enum(["all", "upcoming", "today", "completed", "overdue"]).optional().default("all"),
  ),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

const publishHistoryQuerySchema = z.object({
  examinationSessionId: optionalQueryId,
  publishType: z.preprocess(
    (val) => (val == null || val === "" ? undefined : String(val).trim().toUpperCase()),
    z.enum(["ALL", "SESSION", "SCHEDULE", "HALL_TICKET", "RESULT"]).optional().default("ALL"),
  ),
  startDate: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  endDate: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(10),
});

const operationalHealthQuerySchema = z.object({
  examinationSessionId: optionalQueryId,
  examDate: z.preprocess(emptyToUndefined, dateStringSchema.optional()),
});

router.get(
  "/overview",
  userAuth,
  validate({ query: overviewQuerySchema }),
  coeDashboardController.getOverview,
);

router.get(
  "/sessions",
  userAuth,
  validate({ query: sessionsQuerySchema }),
  coeDashboardController.getSessions,
);

router.get(
  "/criticalActions",
  userAuth,
  validate({ query: criticalActionsQuerySchema }),
  coeDashboardController.getCriticalActions,
);
router.get(
  "/timeline",
  userAuth,
  validate({ query: timelineQuerySchema }),
  coeDashboardController.getTimeline,
);

router.get(
  "/publishHistory",
  userAuth,
  validate({ query: publishHistoryQuerySchema }),
  coeDashboardController.getPublishHistory,
);

router.get(
  "/operationalHealth",
  userAuth,
  validate({ query: operationalHealthQuerySchema }),
  coeDashboardController.getOperationalHealth,
);

export default router;
