import { Router } from "express";
import { z } from "zod";
import {
  addSchedule,
  getAllSchedule,
  getSingleScheduleDetails,
  updateSchedule,
  deleteSchedule,
  publishSchedule,
  validateScheduleApplicability,
  resolveScheduleConflicts,
  previewScheduleSummary,
  getEmployeeCategories,
  getCategoryMembers,
  assignTeacher,
  getAssignTeacher,
  getMyAssignTeacher,
  attendence,
  addMyAttendence,
  updateAttendence,
  updateMyAttendence,
  getAllAttendence,
  getMyAttendence,
} from "../controllers/scheduleController.js";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";

const router = Router();
const numberId = z.coerce.number();

const breakItemSchema = z.object({
  id: z.string().optional(),
  breakName: z.string().min(1),
  breakType: z.enum(["FIXED", "FLEXIBLE", "Fixed", "Flexible"]).default("FIXED"),
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  windowStart: z.string().nullable().optional(),
  windowEnd: z.string().nullable().optional(),
  durationMinutes: z.coerce.number().min(0).optional(),
  isPaid: z.boolean().default(false),
  crossesMidnight: z.boolean().default(false),
});

const dayGroupSchema = z.object({
  id: z.string().optional(),
  groupName: z.string().optional(),
  days: z.array(z.string()).min(1),
  startTime: z.string(),
  endTime: z.string(),
  overnightShift: z.boolean().default(false),
  breaks: z.array(breakItemSchema).optional().default([]),
});

const applicabilityItemSchema = z.object({
  roleId: numberId,
  roleName: z.string().optional(),
  selectionMode: z.enum(["ALL", "SPECIFIC"]).default("ALL"),
  employeeIds: z.array(numberId).optional().default([]),
});

const scheduleBaseFields = {
  academicYearId: numberId.optional(),
  campusId: numberId.nullable().optional(),
  departmentId: numberId.nullable().optional(),
  scheduleType: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  effectiveFrom: z.string().nullable().optional(),
  effectiveTo: z.string().nullable().optional(),
  workingDays: z.array(z.string()).optional(),
  weeklyOffPattern: z
    .enum(["SAME_EVERY_WEEK", "ALTERNATE_WEEKENDS", "SPECIFIC_PATTERN"])
    .optional(),
  specificOffPattern: z.string().nullable().optional(),
  workingHoursMode: z.enum(["SAME_ALL_DAYS", "CUSTOM_BY_DAY"]).optional(),
  overnightShift: z.boolean().optional(),
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  breaks: z.array(breakItemSchema).optional(),
  dayGroups: z.array(dayGroupSchema).optional(),
  applicability: z.array(applicabilityItemSchema).optional(),
  status: z.enum(["Draft", "Published"]).optional(),
  excludeUserIds: z.array(numberId).optional(),
  resolveAction: z.enum(["REASSIGN_ALL"]).optional(),
};

const addScheduleSchema = z.object({
  scheduleName: z.string().min(1, "scheduleName is required"),
  ...scheduleBaseFields,
});

const updateScheduleSchema = z.object({
  scheduleId: numberId.optional(),
  scheduleName: z.string().min(1).optional(),
  ...scheduleBaseFields,
});

const validateApplicabilitySchema = z.object({
  scheduleId: numberId.nullable().optional(),
  scheduleName: z.string().optional(),
  effectiveFrom: z.string().nullable().optional(),
  effectiveTo: z.string().nullable().optional(),
  applicability: z.array(applicabilityItemSchema).optional().default([]),
  excludeUserIds: z.array(numberId).optional(),
});

const resolveConflictsSchema = z.object({
  scheduleId: numberId.optional(),
  action: z.enum(["EXCLUDE_FROM_SCHEDULE", "REMOVE_CONFLICTING_ASSIGNMENTS"]),
  userIds: z.array(numberId).min(1),
});

const addAttendenceSchema = z.object({
  scheduleAssignId: numberId,
  checkIn: z.string().optional(),
  checkOut: z.string().optional(),
});

const updateAttendenceSchema = z.object({
  teacherAttendenceId: numberId,
  checkIn: z.string().optional(),
  checkOut: z.string().optional(),
});

// ─── Work Schedule Endpoints ─────────────────────────────────────────────────
router.get("/categories", userAuth, getEmployeeCategories);
router.get("/categories/:roleId/members", userAuth, getCategoryMembers);
router.post(
  "/validate-applicability",
  userAuth,
  validate({ body: validateApplicabilitySchema }),
  validateScheduleApplicability
);
router.post("/preview-summary", userAuth, previewScheduleSummary);

router.post("/", userAuth, validate({ body: addScheduleSchema }), addSchedule);
router.get("/", userAuth, getAllSchedule);
router.get("/single", userAuth, getSingleScheduleDetails);
router.patch("/", userAuth, validate({ body: updateScheduleSchema }), updateSchedule);
router.delete("/", userAuth, deleteSchedule);

// ─── Legacy / Teacher Assignment & Attendance Routes (Preserved) ──────────────
router.post("/assignTeacher", userAuth, assignTeacher);
router.get("/assignTeacher/my", userAuth, getMyAssignTeacher);
router.get("/assignTeacher", userAuth, getAssignTeacher);

// ─── Parameterized Work Schedule Routes (Kept last to avoid collisions) ───────
router.get("/:scheduleId/validation", userAuth, validateScheduleApplicability);
router.post(
  "/:scheduleId/resolve-conflicts",
  userAuth,
  validate({ body: resolveConflictsSchema }),
  resolveScheduleConflicts
);
router.patch("/:scheduleId/publish", userAuth, publishSchedule);

router.post("/attendence/my", userAuth, validate({ body: addAttendenceSchema }), addMyAttendence);
router.patch("/attendence/my", userAuth, validate({ body: updateAttendenceSchema }), updateMyAttendence);
router.post("/attendence", userAuth, validate({ body: addAttendenceSchema }), attendence);
router.patch("/attendence", userAuth, validate({ body: updateAttendenceSchema }), updateAttendence);
router.get("/attendence/my", userAuth, getMyAttendence);
router.get("/attendence", userAuth, getAllAttendence);

export default router;
