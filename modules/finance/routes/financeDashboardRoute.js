import { Router } from "express";
import { z } from "zod";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import * as financeDashboardController from "../controllers/financeDashboardController.js";

const router = Router();

const emptyToUndefined = (val) => (val === "" || val === null ? undefined : val);
const optionalDateOnly = z.preprocess(
  emptyToUndefined,
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD").optional(),
);
const horizonSchema = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().refine((v) => [7, 15, 30].includes(v), {
    message: "horizon must be 7, 15, or 30",
  }).optional(),
);

const baseFilterQuery = {
  fy: z.preprocess(emptyToUndefined, z.string().trim().min(4).max(20).optional()),
  date: optionalDateOnly,
};

const roleSchema = z.preprocess(emptyToUndefined, z.enum(["head", "fees"]).optional().default("head"));
const periodSchema = z.preprocess(emptyToUndefined, z.enum(["monthly", "quarterly"]).optional().default("monthly"));
const groupBySchema = z.preprocess(emptyToUndefined, z.enum(["programme", "batch"]).optional().default("programme"));
const incomeViewSchema = z.preprocess(emptyToUndefined, z.enum(["trend", "expense"]).optional().default("trend"));

router.get(
  "/",
  userAuth,
  validate({
    query: z.object({
      ...baseFilterQuery,
      role: roleSchema,
      period: periodSchema,
      groupBy: groupBySchema,
      incomeView: incomeViewSchema,
      view: z.preprocess(emptyToUndefined, z.enum(["trend", "expense"]).optional()),
      horizon: horizonSchema.default(15),
    }),
  }),
  financeDashboardController.getDashboard,
);

router.get(
  "/collection-overview",
  userAuth,
  validate({ query: z.object({ ...baseFilterQuery, period: periodSchema }) }),
  financeDashboardController.getCollectionOverview,
);

router.get(
  "/breakdown",
  userAuth,
  validate({ query: z.object({ ...baseFilterQuery, groupBy: groupBySchema }) }),
  financeDashboardController.getBreakdown,
);

router.get(
  "/ageing",
  userAuth,
  validate({ query: z.object(baseFilterQuery) }),
  financeDashboardController.getAgeing,
);

router.get(
  "/requiring-action",
  userAuth,
  validate({ query: z.object({ ...baseFilterQuery, role: roleSchema }) }),
  financeDashboardController.getRequiringAction,
);

router.get(
  "/income-expenditure",
  userAuth,
  validate({ query: z.object({ ...baseFilterQuery, incomeView: incomeViewSchema, view: z.preprocess(emptyToUndefined, z.enum(["trend", "expense"]).optional()) }) }),
  financeDashboardController.getIncomeExpenditure,
);

router.get(
  "/upcoming-obligations",
  userAuth,
  validate({ query: z.object({ date: optionalDateOnly, horizon: horizonSchema.default(15) }) }),
  financeDashboardController.getUpcomingObligations,
);

export default router;
