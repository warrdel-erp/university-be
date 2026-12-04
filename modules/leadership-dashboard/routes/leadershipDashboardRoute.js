import { Router } from "express";
import { z } from "zod";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import {
  getLeadershipAcademics,
  getLeadershipAttention,
  getLeadershipExamination,
  getLeadershipFinance,
  getLeadershipMilestones,
  getLeadershipOverview,
  getLeadershipStudents,
  getLeadershipToday,
} from "../controllers/leadershipDashboardController.js";

const router = Router();

const positiveIntId = z.coerce.number().int().positive();
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");
const termSchema = z.enum(["odd", "even"]);

const baseContextQuery = {
  campusId: positiveIntId.optional(),
  academicYearId: positiveIntId.optional(),
  term: termSchema.optional(),
  date: dateStringSchema.optional(),
};

const overviewQuerySchema = z.object(baseContextQuery);

const todayQuerySchema = z.object(baseContextQuery);

const academicsQuerySchema = z.object({
  ...baseContextQuery,
  metric: z.enum(["attendance", "delivery", "syllabus"]).optional().default("attendance"),
  groupBy: z.enum(["programme", "department"]).optional().default("programme"),
});

const studentsQuerySchema = z.object({
  campusId: positiveIntId.optional(),
  academicYearId: positiveIntId.optional(),
  years: z.coerce.number().int().refine((v) => v === 3 || v === 5, {
    message: "years must be 3 or 5",
  }).optional().default(5),
  groupBy: z.enum(["strength", "intake"]).optional().default("strength"),
});

const examinationQuerySchema = z.object({
  campusId: positiveIntId.optional(),
  academicYearId: positiveIntId.optional(),
  term: termSchema.optional(),
  cycles: z.coerce.number().int().refine((v) => v === 3 || v === 5, {
    message: "cycles must be 3 or 5",
  }).optional().default(5),
  obeType: z.enum(["PO", "CO", "PSO"]).optional().default("PO"),
});

const booleanQuerySchema = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean());

const financeQuerySchema = z.object({
  campusId: positiveIntId.optional(),
  academicYearId: positiveIntId.optional(),
  fy: z.string().trim().min(4).max(20).optional(),
  cumulative: booleanQuerySchema.optional().default(false),
  date: dateStringSchema.optional(),
});

const milestonesQuerySchema = z.object({
  campusId: positiveIntId.optional(),
  academicYearId: positiveIntId.optional(),
  date: dateStringSchema.optional(),
  days: z.coerce.number().int().refine((v) => v === 7 || v === 15 || v === 30, {
    message: "days must be 7, 15, or 30",
  }).optional().default(30),
});

const attentionQuerySchema = z.object({
  campusId: positiveIntId.optional(),
  academicYearId: positiveIntId.optional(),
  date: dateStringSchema.optional(),
  category: z.enum(["all", "critical", "overdue", "pending"]).optional().default("all"),
  limit: z.coerce.number().int().min(1).max(20).optional().default(5),
});

router.get("/overview", userAuth, validate({ query: overviewQuerySchema }), getLeadershipOverview);
router.get("/today", userAuth, validate({ query: todayQuerySchema }), getLeadershipToday);
router.get("/academics", userAuth, validate({ query: academicsQuerySchema }), getLeadershipAcademics);
router.get("/students", userAuth, validate({ query: studentsQuerySchema }), getLeadershipStudents);
router.get("/examination", userAuth, validate({ query: examinationQuerySchema }), getLeadershipExamination);
router.get("/finance", userAuth, validate({ query: financeQuerySchema }), getLeadershipFinance);
router.get("/milestones", userAuth, validate({ query: milestonesQuerySchema }), getLeadershipMilestones);
router.get("/attention", userAuth, validate({ query: attentionQuerySchema }), getLeadershipAttention);

export default router;
