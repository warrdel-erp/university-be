import { Router } from "express";
import { z } from "zod";
import {
    getAllExamStructureSchedule,
    publishExamSchedule,
    updateExamSchedule,
    updateExamScheduleStatus,
    deleteExamSchedule,
    addExamSchedule,
    getDetailByExamType,
    getExamDetailByStudentId,
    getExamScheduleById
} from "../controllers/examStructureScheduleMappingController.js";
import userAuth from "../../../middleware/authUser.js";
import { checkAccess } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { validate } from "../../../utility/validation.js";
import { positiveIntegerQueryId } from "../../../utility/examZodSchemas.js";
import { EXAM_SCHEDULE_STATUSES } from "../../../constant.js";

const router = Router();

const addScheduleSchema = {
  body: z
    .object({
      examScheduleId: z.coerce.number().int().positive().optional(),
      assessmentPlanSubjectMappingId: z.coerce
        .number()
        .int()
        .positive()
        .optional(),
      subjectId: z.coerce.number().int().positive().optional(),
      batchId: z.coerce.number().int().positive().optional(),
      curriculumSubjectTermMappingId: z.coerce
        .number()
        .int()
        .positive()
        .optional(),
      term: z.coerce.number().int().positive().optional(),
      examinationSessionId: z.coerce.number().int().positive().optional(),
      examinationSessionSlotId: z.coerce
        .number()
        .int()
        .positive("examinationSessionSlotId is required"),
      examDate: z.string().min(1, "examDate is required"),
      type: z.string().min(1).optional(),
      examTime: z.string().optional().nullable(),
      duration: z.string().optional().nullable(),
      maximumMarks: z.coerce.number().optional().nullable(),
    })
    .refine(
      (val) =>
        Boolean(val.examScheduleId) ||
        (Boolean(val.subjectId) &&
          Boolean(val.batchId) &&
          Boolean(val.curriculumSubjectTermMappingId) &&
          Boolean(val.term) &&
          Boolean(val.examinationSessionId) &&
          Boolean(val.type)),
      {
        message:
          "Either examScheduleId or (subjectId, batchId, curriculumSubjectTermMappingId, term, examinationSessionId, type) is required",
      },
    ),
};

const updateScheduleSchema = {
  body: z.object({
    examScheduleId: z.coerce
      .number()
      .int()
      .positive({ message: "examScheduleId is required" }),
    subjectId: z.coerce.number().int().positive().optional(),
    batchId: z.coerce.number().int().positive().optional().nullable(),
    curriculumSubjectTermMappingId: z.coerce
      .number()
      .int()
      .positive()
      .optional()
      .nullable(),
    assessmentPlanSubjectMappingId: z.coerce
      .number()
      .int()
      .positive()
      .optional()
      .nullable(),
    term: z.coerce.number().int().positive().optional().nullable(),
    examinationSessionSlotId: z.coerce
      .number()
      .int()
      .positive()
      .optional()
      .nullable(),
    examinationSessionId: z.coerce
      .number()
      .int()
      .positive()
      .optional()
      .nullable(),
    examDate: z.string().optional(),
    examTime: z.string().optional().nullable(),
    type: z.string().optional(),
    duration: z.string().optional().nullable(),
    maximumMarks: z.coerce.number().optional().nullable(),
    scheduledStatus: z.enum(EXAM_SCHEDULE_STATUSES).optional(),
  }),
};

const updateScheduleStatusSchema = {
  body: z.object({
    examScheduleId: z.coerce
      .number()
      .int()
      .positive({ message: "examScheduleId is required" }),
    scheduledStatus: z.enum(EXAM_SCHEDULE_STATUSES),
  }),
};

const deleteScheduleSchema = {
  query: z.object({
    examScheduleId: positiveIntegerQueryId,
  }),
};

router.patch("/publish", userAuth, publishExamSchedule);

router.get("/getScheduleById/:id", userAuth, getExamScheduleById);

router.get("/", userAuth, getAllExamStructureSchedule);

router.post("/schedule", userAuth, checkAccess(PERMISSIONS.EXAM_TIME_TABLE_CREATE_ADD.value, null), validate(addScheduleSchema), addExamSchedule);
router.patch("/schedule", userAuth, checkAccess(PERMISSIONS.EXAM_TIME_TABLE_CREATE_ADD.value, null), validate(updateScheduleSchema), updateExamSchedule);
router.patch("/schedule/status", userAuth, checkAccess(PERMISSIONS.EXAM_TIME_TABLE_CREATE_ADD.value, null), validate(updateScheduleStatusSchema), updateExamScheduleStatus);
router.delete("/schedule", userAuth, checkAccess(PERMISSIONS.EXAM_TIME_TABLE_CREATE_ADD.value, null), validate(deleteScheduleSchema), deleteExamSchedule);

router.get("/student", userAuth, getExamDetailByStudentId);
router.get("/examType", userAuth, getDetailByExamType);

export default router;
