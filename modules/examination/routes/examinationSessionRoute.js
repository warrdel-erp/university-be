import { Router } from "express";
import * as examinationSessionController from "../controllers/examinationSessionController.js";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import { z } from "zod";
import {
  dateStringSchema,
  positiveIntegerQueryId,
  selectionsSchema,
} from "../../../utility/examZodSchemas.js";
import { EXAMINATION_SESSION_STATUS } from "../../../constant.js";

const router = Router();

const positiveIntIdSchema = z.coerce
  .number()
  .int()
  .positive({ message: "studentId must be a positive integer" });

const positiveSubjectIntIdSchema = z.coerce
  .number()
  .int()
  .positive({ message: "subjectId must be a positive integer" });

const studentIdArraySchema = z
  .array(positiveIntIdSchema)
  .optional()
  .transform((arr) =>
    arr ? Array.from(new Set(arr.map((id) => Number(id)))) : undefined,
  );

const subjectIdArraySchema = z
  .array(positiveSubjectIntIdSchema)
  .optional()
  .transform((arr) =>
    arr ? Array.from(new Set(arr.map((id) => Number(id)))) : undefined,
  );

function hasNoStudentListOverlap(data) {
  if (!data?.studentIds?.length || !data?.excludeStudentIds?.length) {
    return true;
  }
  const excludeSet = new Set(data.excludeStudentIds);
  for (const id of data.studentIds) {
    if (excludeSet.has(id)) {
      return false;
    }
  }
  return true;
}

function hasNoSubjectListOverlap(data) {
  if (!data?.subjectIds?.length || !data?.excludeSubjectIds?.length) {
    return true;
  }
  const excludeSet = new Set(data.excludeSubjectIds);
  for (const id of data.subjectIds) {
    if (excludeSet.has(id)) {
      return false;
    }
  }
  return true;
}

const sessionTermInputSchema = z
  .object({
    term: z.number().int().positive(),
    batchId: z.number().int().positive({
      message: "batchId must be a positive number",
    }),
    includeElectives: z.boolean().optional(),
    remarks: z.string().optional(),
    studentIds: studentIdArraySchema,
    excludeStudentIds: studentIdArraySchema,
    subjectIds: subjectIdArraySchema,
    excludeSubjectIds: subjectIdArraySchema,
  })
  .refine(hasNoStudentListOverlap, {
    message:
      "A studentId cannot appear in both studentIds and excludeStudentIds per term",
  })
  .refine(hasNoSubjectListOverlap, {
    message:
      "A subjectId cannot appear in both subjectIds and excludeSubjectIds per term",
  })
  .refine(
    (data) => !(Array.isArray(data?.subjectIds) && data.subjectIds.length === 0),
    {
      message: "At least one mapped subject must be selected per term",
    },
  );

const sessionBodyObject = z.object({
  assessmentTypeId: z.number({
    required_error: "assessmentTypeId is required",
  }),
  sessionName: z.string().min(1, "sessionName is required"),
  executionType: z
    .preprocess(
      (val) => (val === "" || val === null ? null : val),
      z.string().trim().optional().nullable(),
    ),
  executionProfile: z
    .preprocess(
      (val) => (val === "" || val === null ? null : val),
      z.string().trim().optional().nullable(),
    ),
  examStartDate: dateStringSchema.optional(),
  examEndDate: dateStringSchema.optional(),
  hallTicketReleaseDate: dateStringSchema.optional(),
  seatAllocationDate: dateStringSchema.optional(),
  evaluationStartDate: dateStringSchema.optional(),
  evaluationDeadline: dateStringSchema.optional(),
  moderationDeadline: dateStringSchema.optional(),
  resultPublicationDate: dateStringSchema.optional(),
  autoGenerateSeating: z.boolean().optional(),
  autoAllocateRooms: z.boolean().optional(),
  autoAssignInvigilators: z.boolean().optional(),
  qrAttendance: z.boolean().optional(),
  barcodeAnswerSheet: z.boolean().optional(),
  aiEvaluation: z.boolean().optional(),
  moderationWorkflow: z.boolean().optional(),
  allowRevaluation: z.boolean().optional(),
  status: z.enum(["Draft", "Published"]).optional(),
  terms: z.array(sessionTermInputSchema).optional(),
});

const createSessionSchema = {
  body: sessionBodyObject
    .extend({
      // Always force initial examination session status to Draft regardless of input
      status: z
        .any()
        .optional()
        .transform(() => EXAMINATION_SESSION_STATUS.DRAFT),
    })
    .refine(
      (data) => {
        const dates = {
          evalDeadline: data.evaluationDeadline
            ? new Date(data.evaluationDeadline).getTime()
            : null,
          modDeadline: data.moderationDeadline
            ? new Date(data.moderationDeadline).getTime()
            : null,
          resultPub: data.resultPublicationDate
            ? new Date(data.resultPublicationDate).getTime()
            : null,
        };

        if (
          dates.evalDeadline &&
          dates.modDeadline &&
          dates.evalDeadline > dates.modDeadline
        ) {
          return false;
        }
        if (
          dates.modDeadline &&
          dates.resultPub &&
          dates.modDeadline > dates.resultPub
        ) {
          return false;
        }

        return true;
      },
      {
        message:
          "Evaluation deadline must be before or equal to Moderation deadline, and Moderation deadline must be before or equal to Result publication date.",
      },
    ),
};

const updateSessionSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
  }),
  body: sessionBodyObject.partial(),
};

const getSessionByIdSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
  }),
};

const examinationSessionLifecycleStatusSchema = z.preprocess(
  (val) => {
    if (val == null || val === "") return "all";
    const normalized = String(val)
      .trim()
      .toLowerCase()
      .replace(/[_\s-]+/g, "");
    if (normalized === "all") return "all";
    if (normalized === "running") return "running";
    if (
      normalized === "schedulingevaluation" ||
      normalized === "schedulingevalution"
    ) {
      return "schedulingEvaluation";
    }
    if (normalized === "result") return "result";
    return val;
  },
  z.enum(["all", "running", "schedulingEvaluation", "result"]).default("all"),
);

const getSessionsSchema = {
  query: z.object({
    status: examinationSessionLifecycleStatusSchema,
    search: z.string().optional(),
    executionType: z.string().optional(),
    executionProfile: z.string().optional(),
    academicYearId: positiveIntegerQueryId.optional(),
    assessmentTypeId: positiveIntegerQueryId.optional(),
    universityId: positiveIntegerQueryId.optional(),
    instituteId: positiveIntegerQueryId.optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
};

const createTermSchema = {
  body: z
    .object({
      examinationSessionId: z.number({
        required_error: "examinationSessionId is required",
      }),
      term: z
        .number({
          required_error: "term is required",
        })
        .int()
        .positive(),
      batchId: z
        .number({
          required_error: "batchId is required",
        })
        .int()
        .positive({
          message: "batchId must be a positive number",
        }),
      includeElectives: z.boolean().optional(),
      remarks: z.string().optional(),
      studentIds: studentIdArraySchema,
      excludeStudentIds: studentIdArraySchema,
    })
    .refine(hasNoStudentListOverlap, {
      message:
        "A studentId cannot appear in both studentIds and excludeStudentIds",
    }),
};

const updateSessionStudentsStatusSchema = {
  body: z
    .object({
      examinationSessionId: z.coerce
        .number({
          required_error: "examinationSessionId is required",
        })
        .int()
        .positive("examinationSessionId must be a positive number"),
      studentIds: z
        .array(positiveIntIdSchema)
        .min(1, "studentIds must contain at least one studentId")
        .optional()
        .transform((arr) =>
          arr ? Array.from(new Set(arr.map((id) => Number(id)))) : undefined,
        ),
      isActive: z.boolean().optional(),
      activeStudentIds: studentIdArraySchema,
      inactiveStudentIds: studentIdArraySchema,
      examinationSessionTermId: z.coerce
        .number()
        .int()
        .positive("examinationSessionTermId must be a positive number")
        .optional(),
    })
    .refine(
      (data) => {
        const hasSingleMode =
          data.studentIds !== undefined || data.isActive !== undefined;
        const hasSplitMode =
          data.activeStudentIds !== undefined ||
          data.inactiveStudentIds !== undefined;

        if (hasSingleMode && hasSplitMode) {
          return false;
        }
        if (hasSingleMode) {
          return (
            Array.isArray(data.studentIds) &&
            data.studentIds.length > 0 &&
            typeof data.isActive === "boolean"
          );
        }
        if (hasSplitMode) {
          const activeCount = data.activeStudentIds?.length || 0;
          const inactiveCount = data.inactiveStudentIds?.length || 0;
          return activeCount + inactiveCount > 0;
        }
        return false;
      },
      {
        message:
          "Provide either (studentIds with isActive) or at least one of activeStudentIds / inactiveStudentIds, not mixed.",
      },
    )
    .refine(
      (data) =>
        hasNoStudentListOverlap({
          studentIds: data.activeStudentIds,
          excludeStudentIds: data.inactiveStudentIds,
        }),
      {
        message:
          "A studentId cannot appear in both activeStudentIds and inactiveStudentIds",
      },
    ),
};

const examScheduleIdArraySchema = z
  .array(positiveIntIdSchema)
  .min(1, "At least one examScheduleId is required")
  .optional()
  .transform((arr) =>
    arr ? Array.from(new Set(arr.map((id) => Number(id)))) : undefined,
  );

const getSessionStudentSubjectsSchema = {
  query: z.object({
    examinationSessionId: z.coerce
      .number({ required_error: "examinationSessionId is required" })
      .int()
      .positive("examinationSessionId must be a positive number"),
    studentId: z.coerce
      .number({ required_error: "studentId is required" })
      .int()
      .positive("studentId must be a positive number"),
  }),
};

const assignSessionStudentSubjectsSchema = {
  body: z.object({
    examinationSessionId: z.coerce
      .number({ required_error: "examinationSessionId is required" })
      .int()
      .positive("examinationSessionId must be a positive number"),
    studentId: z.coerce
      .number({ required_error: "studentId is required" })
      .int()
      .positive("studentId must be a positive number"),
    examScheduleIds: z
      .array(positiveIntIdSchema)
      .min(1, "examScheduleIds must contain at least one examScheduleId")
      .transform((arr) => Array.from(new Set(arr.map((id) => Number(id))))),
    isAddedAdditionally: z.boolean().optional(),
    examinationSessionTermId: z.coerce
      .number()
      .int()
      .positive("examinationSessionTermId must be a positive number")
      .optional(),
    academicYearId: z.coerce
      .number()
      .int()
      .positive("academicYearId must be a positive number")
      .optional(),
  }),
};

const updateSessionStudentSubjectsStatusSchema = {
  body: z
    .object({
      examinationSessionId: z.coerce
        .number({ required_error: "examinationSessionId is required" })
        .int()
        .positive("examinationSessionId must be a positive number"),
      studentId: z.coerce
        .number({ required_error: "studentId is required" })
        .int()
        .positive("studentId must be a positive number"),
      examScheduleIds: examScheduleIdArraySchema,
      isActive: z.boolean().optional(),
      activeExamScheduleIds: examScheduleIdArraySchema,
      inactiveExamScheduleIds: examScheduleIdArraySchema,
    })
    .refine(
      (data) => {
        const hasSingle =
          data.examScheduleIds !== undefined || data.isActive !== undefined;
        const hasSplit =
          data.activeExamScheduleIds !== undefined ||
          data.inactiveExamScheduleIds !== undefined;
        if (hasSingle && hasSplit) return false;
        if (hasSingle) {
          return (
            Array.isArray(data.examScheduleIds) &&
            data.examScheduleIds.length > 0 &&
            typeof data.isActive === "boolean"
          );
        }
        if (hasSplit) {
          const activeCount = data.activeExamScheduleIds?.length || 0;
          const inactiveCount = data.inactiveExamScheduleIds?.length || 0;
          return activeCount + inactiveCount > 0;
        }
        return false;
      },
      {
        message:
          "Provide either (examScheduleIds with isActive) or at least one of activeExamScheduleIds / inactiveExamScheduleIds, not mixed.",
      },
    )
    .refine(
      (data) => {
        if (!data.activeExamScheduleIds || !data.inactiveExamScheduleIds) {
          return true;
        }
        const activeSet = new Set(data.activeExamScheduleIds);
        return !data.inactiveExamScheduleIds.some((id) => activeSet.has(id));
      },
      {
        message:
          "An examScheduleId cannot appear in both activeExamScheduleIds and inactiveExamScheduleIds",
      },
    ),
};

const removeSessionStudentSubjectsSchema = {
  body: z.object({
    examinationSessionId: z.coerce
      .number({ required_error: "examinationSessionId is required" })
      .int()
      .positive("examinationSessionId must be a positive number"),
    studentId: z.coerce
      .number({ required_error: "studentId is required" })
      .int()
      .positive("studentId must be a positive number"),
    examScheduleIds: z
      .array(positiveIntIdSchema)
      .min(1, "examScheduleIds must contain at least one examScheduleId")
      .transform((arr) => Array.from(new Set(arr.map((id) => Number(id))))),
  }),
};

const getAdditionalStudentCandidatesSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
    search: z.string().trim().optional(),
    courseId: positiveIntegerQueryId.optional(),
    page: z.coerce.number().int().positive().optional().default(1),
    limit: z.coerce.number().int().positive().max(100).optional().default(15),
  }),
};

const getAdditionalStudentSubjectsSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
    studentId: positiveIntegerQueryId,
  }),
};

const deleteTermSchema = {
  query: z.object({
    examinationSessionTermId: positiveIntegerQueryId.optional(),
    examinationSessionId: positiveIntegerQueryId.optional(),
    batchId: positiveIntegerQueryId.optional(),
    term: z.coerce.number().int().positive().optional(),
  }),
};

const getClassSectionTermsBySetupTypeSchema = {
  query: z.object({
    examSetupTypeId: positiveIntegerQueryId.optional(),
    examinationSessionId: positiveIntegerQueryId.optional(),
    academicYearId: positiveIntegerQueryId.optional(),
    evaluationPattern: z
      .preprocess(
        (val) => (typeof val === "string" ? val.toUpperCase().trim() : val),
        z.enum([
          "INTERNAL",
          "EXTERNAL",
          "INTERNAL_EXTERNAL",
          "INTERNAL_ONLY",
          "EXTERNAL_ONLY",
        ])
      )
      .optional(),
  }),
};

const getStructureSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId.optional(),
  }),
};

const questionPaperSummarySchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
  }),
};

const getAnswerSheetsSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
  }),
};

const getSubjectsBySessionAndTermSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
    selections: selectionsSchema,

    filterStatus: z
      .enum([
        "all",
        "needsScheduling",
        "roomPending",
        "ready",
        "published",
        "notAssigned",
        "assigned",
        "moderationActive",
        "approved",
      ])
      .default("all"),
    date: dateStringSchema.optional(),
  }),
};

router.post(
  "/",
  userAuth,
  validate(createSessionSchema),
  examinationSessionController.createExaminationSession,
);

router.patch(
  "/",
  userAuth,
  validate(updateSessionSchema),
  examinationSessionController.updateExaminationSession,
);

router.get(
  "/",
  userAuth,
  validate(getSessionsSchema),
  examinationSessionController.getExaminationSessions,
);

router.get(
  "/single",
  userAuth,
  validate(getSessionByIdSchema),
  examinationSessionController.getExaminationSessionById,
);
router.get(
  "/classSectionTerms",
  userAuth,
  validate(getClassSectionTermsBySetupTypeSchema),
  examinationSessionController.getClassSectionTermsBySetupType,
);
router.get(
  "/structure",
  userAuth,
  validate(getStructureSchema),
  examinationSessionController.getExaminationStructure,
);

router.get(
  "/subjects",
  userAuth,
  validate(getSubjectsBySessionAndTermSchema),
  examinationSessionController.getMappedSubjectsBySessionAndTerm,
);

router.get(
  "/questionPaper",
  userAuth,
  validate(getSubjectsBySessionAndTermSchema),
  examinationSessionController.getMappedSubjectsBySessionAndTermNeed,
);

router.get(
  "/questionPaperSummary",
  userAuth,
  validate(questionPaperSummarySchema),
  examinationSessionController.getQuestionPaperSummary,
);

router.get(
  "/answerSheets",
  userAuth,
  validate(getAnswerSheetsSchema),
  examinationSessionController.getExaminationSessionAnswerSheets,
);

router.delete(
  "/",
  userAuth,
  validate(getSessionByIdSchema),
  examinationSessionController.deleteExaminationSession,
);
router.post(
  "/term",
  userAuth,
  validate(createTermSchema),
  examinationSessionController.createExaminationSessionTerm,
);
router.delete(
  "/term",
  userAuth,
  validate(deleteTermSchema),
  examinationSessionController.deleteExaminationSessionTerm,
);

router.post(
  "/publish",
  userAuth,
  validate({
    query: z.object({
      examinationSessionId: z.coerce.number({
        required_error: "examinationSessionId is required",
      }),
    }),
  }),
  examinationSessionController.publishExaminationSession,
);

router.get(
  "/skuStats",
  userAuth,
  validate({
    query: z.object({
      examinationSessionId: positiveIntegerQueryId,
    }),
  }),
  examinationSessionController.getSessionSkuStats,
);

const dashboardSessionQuerySchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
  }),
};

const timelineQuerySchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
  }),
};

router.get(
  "/planningOverview",
  userAuth,
  validate(dashboardSessionQuerySchema),
  examinationSessionController.getPlanningOverview,
);

router.get(
  "/timeline",
  userAuth,
  validate(timelineQuerySchema),
  examinationSessionController.getExaminationTimeline,
);

router.get(
  "/progressMetrics",
  userAuth,
  validate(dashboardSessionQuerySchema),
  examinationSessionController.getProgressMetrics,
);

router.get(
  "/overview",
  userAuth,
  validate({
    query: z.object({
      examinationSessionId: positiveIntegerQueryId.optional(),
    }),
  }),
  examinationSessionController.getExaminationSessionOverview,
);

const getSubjectStudentsSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerQueryId,
    subjectId: positiveIntegerQueryId,
    batchId: positiveIntegerQueryId.optional(),
    term: z.coerce.number().int().positive().optional(),
    courseId: positiveIntegerQueryId.optional(),
    sessionId: positiveIntegerQueryId.optional(),
    curriculumSubjectTermMappingId: positiveIntegerQueryId.optional(),
    assessmentPlanComponentId: positiveIntegerQueryId.optional(),
    marksStatus: z
      .enum([
        "ALL",
        "ENTERED",
        "PENDING",
        "DRAFT",
        "SUBMITTED",
        "all",
        "entered",
        "pending",
        "draft",
        "submitted",
      ])
      .optional()
      .default("ALL"),
    search: z.string().trim().optional(),
    page: z.coerce.number().int().positive().optional().default(1),
    limit: z.preprocess(
      (val) => (val === "" || val === undefined ? undefined : val),
      z
        .union([z.coerce.number().int().positive(), z.literal("all")])
        .optional()
        .default(10),
    ),
  }),
};

const saveSubjectMarksSchema = {
  body: z.object({
    examinationSessionId: positiveIntegerQueryId,
    subjectId: positiveIntegerQueryId,
    curriculumSubjectTermMappingId: positiveIntegerQueryId.optional(),
    assessmentPlanComponentId: positiveIntegerQueryId.optional(),
    maximumMarks: z.coerce.number().positive().optional().default(100),
    term: z.coerce.number().int().positive().optional(),
    status: z
      .enum(["DRAFT", "SUBMITTED", "draft", "submitted"])
      .optional()
      .default("DRAFT"),
    marks: z
      .array(
        z.object({
          studentId: z.coerce
            .number()
            .int()
            .positive("studentId must be a positive integer"),
          obtainedMarks: z.coerce
            .number()
            .min(0, "obtainedMarks must be at least 0")
            .nullable()
            .optional(),
          isAbsent: z.boolean().optional().default(false),
          status: z
            .enum(["DRAFT", "SUBMITTED", "draft", "submitted"])
            .optional(),
          remarks: z.string().trim().optional(),
        }),
      )
      .min(1, "marks array must contain at least one student"),
  }),
};

const updateSubjectMarksStatusSchema = {
  body: z.object({
    examinationSessionId: positiveIntegerQueryId,
    subjectId: positiveIntegerQueryId,
    status: z.enum(["DRAFT", "SUBMITTED", "draft", "submitted"]),
    studentIds: z
      .array(
        z.coerce
          .number()
          .int()
          .positive("studentId must be a positive integer"),
      )
      .optional(),
    studentResultItemIds: z
      .array(
        z.coerce
          .number()
          .int()
          .positive("studentResultItemId must be a positive integer"),
      )
      .optional(),
    curriculumSubjectTermMappingId: positiveIntegerQueryId.optional(),
    assessmentPlanComponentId: positiveIntegerQueryId.optional(),
    term: z.coerce.number().int().positive().optional(),
    batchId: positiveIntegerQueryId.optional(),
  }),
};

router.get(
  "/subjectStudents",
  userAuth,
  validate(getSubjectStudentsSchema),
  examinationSessionController.getExaminationSessionSubjectStudents,
);

router.post(
  "/subjectMarks",
  userAuth,
  validate(saveSubjectMarksSchema),
  examinationSessionController.saveExaminationSessionSubjectMarks,
);

router.patch(
  "/subjectMarks/status",
  userAuth,
  validate(updateSubjectMarksStatusSchema),
  examinationSessionController.updateExaminationSessionSubjectMarksStatus,
);

router.patch(
  "/subjectMarksStatus",
  userAuth,
  validate(updateSubjectMarksStatusSchema),
  examinationSessionController.updateExaminationSessionSubjectMarksStatus,
);

router.patch(
  "/students/status",
  userAuth,
  validate(updateSessionStudentsStatusSchema),
  examinationSessionController.updateExaminationSessionStudentsStatus,
);

router.get(
  "/students/subjects",
  userAuth,
  validate(getSessionStudentSubjectsSchema),
  examinationSessionController.getExaminationSessionStudentSubjects,
);

router.post(
  "/students/subjects",
  userAuth,
  validate(assignSessionStudentSubjectsSchema),
  examinationSessionController.assignExaminationSessionStudentSubjects,
);

router.patch(
  "/students/subjects/status",
  userAuth,
  validate(updateSessionStudentSubjectsStatusSchema),
  examinationSessionController.updateExaminationSessionStudentSubjectsStatus,
);

router.delete(
  "/students/subjects",
  userAuth,
  validate(removeSessionStudentSubjectsSchema),
  examinationSessionController.removeExaminationSessionStudentSubjects,
);

router.get(
  "/students/additionalCandidates",
  userAuth,
  validate(getAdditionalStudentCandidatesSchema),
  examinationSessionController.getExaminationSessionAdditionalCandidateStudents,
);

router.get(
  "/students/additionalSubjects",
  userAuth,
  validate(getAdditionalStudentSubjectsSchema),
  examinationSessionController.getExaminationSessionAdditionalStudentSubjects,
);

export default router;
