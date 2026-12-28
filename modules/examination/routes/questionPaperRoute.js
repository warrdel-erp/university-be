import { Router } from "express";
import { z } from "zod";
const router = Router();
import {
  addQuestionPaper,
  getAllQuestionPapers,
  getSingleQuestionPaper,
  updateQuestionPaper,
  deleteQuestionPaper,
  generateQuestionPaper,
  approveQuestionPaper,
  approvefinalpaper,
  getMyQuestionPapers,
  addMyQuestionPaper,
  getMySingleQuestionPaper,
  updateMyQuestionPaper,
  deleteMyQuestionPaper,
  generateMyQuestionPaper,
  cloneQuestionPaper,
  cloneMyQuestionPaper,
} from "../controllers/questionPaperController.js";

import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import { checkAccess, checkAccessAny } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { questionTypes } from "../../../constant.js";

const mcqSchema = z.object({
  type: z.literal(questionTypes.MCQ),
  content: z.object({
    options: z.array(z.string()).min(2, "MCQ must have at least 2 options"),
  }),
});

const theorySchema = z.object({
  type: z.literal(questionTypes.THEORY),
  content: z.union([z.null(), z.object({}).optional()]),
});

const theoryChoiceSchema = z.object({
  type: z.literal(questionTypes.THEORY_CHOICE),
  content: z.object({
    options: z
      .array(
        z.object({
          question: z.string(),
          Answer: z.string(),
        }),
      )
      .min(1, "At least one optional question is required"),
    mandatoryCount: z.number().min(1, "Mandatory count must be at least 1"),
  }),
});

const baseQuestionSchema = z.object({
  id: z.number().optional(), // Include ID optionally as they come from the bank
  difficulty: z.string({ required_error: "difficulty is required" }),
  bloom: z.string({ required_error: "bloom is required" }),
  marks: z.number({ required_error: "marks is required" }),
  question: z.string({ required_error: "question is required" }),
  Answer: z.string({ required_error: "Answer is required" }),
  subjectId: z.number().optional(),
  status: z.string().optional(),
  universityId: z.number().optional(),
  createdBy: z.number().optional(),
  updatedBy: z.number().optional(),
  createdAt: z.any().optional(),
  updatedAt: z.any().optional(),
  updatedBy: z.number().optional(),
});

const questionSchema = z.discriminatedUnion("type", [
  baseQuestionSchema.merge(mcqSchema),
  baseQuestionSchema.merge(theorySchema),
  baseQuestionSchema.merge(theoryChoiceSchema),
]);

const baseQuestionPaperSectionSchema = z.object({
  sectionName: z.string({ required_error: "sectionName is required" }),
  typeOfQuestions: z.enum(Object.values(questionTypes), {
    required_error: "typeOfQuestions is required",
  }),
  marksPerQuestion: z.number({
    required_error: "marksPerQuestion is required",
  }),
  questions: z.array(questionSchema, {
    required_error: "questions array is required",
  }),
});

const questionPaperSectionSchema = baseQuestionPaperSectionSchema.extend({
  questions: z
    .array(questionSchema, { required_error: "questions array is required" })
    .min(1, "At least one question is required"),
});

function validateSectionsForSubmission(data, ctx) {
  if (data.status === "Draft" || !Array.isArray(data.questionPaper)) {
    return;
  }
  data.questionPaper.forEach((section, index) => {
    if (!Array.isArray(section.questions) || section.questions.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["questionPaper", index, "questions"],
        message: "At least one question is required",
      });
    }
  });
}

const createQuestionPaperSchema = z
  .object({
    name: z.string({ required_error: "name is required" }),
    status: z.enum(["Draft", "Pending"]).optional().default("Pending"),
    questionPaper: z
      .array(baseQuestionPaperSectionSchema)
      .min(1, "Question paper must have at least one section"),
    examScheduleId: z.number({ required_error: "examScheduleId is required" }),
  })
  .superRefine(validateSectionsForSubmission);

const getAllQuestionPapersQuerySchema = z.object({
  page: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional()
    .default("1"),
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional()
    .default("10"),
  examScheduleId: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional(),
  createdBy: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional(),
  status: z.string().optional(),
});

const getMyQuestionPapersQuerySchema = z.object({
  page: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional()
    .default("1"),
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional()
    .default("10"),
  examScheduleId: z
    .string()
    .regex(/^\d+$/)
    .transform((val) => parseInt(val))
    .optional(),
  status: z.string().optional(),
});

const updateQuestionPaperSchema = z
  .object({
    id: z.number({ required_error: "id is required" }),
    name: z.string().optional(),
    status: z.enum(["Draft", "Pending"]).optional(),
    questionPaper: z
      .array(baseQuestionPaperSectionSchema)
      .min(1, "Question paper must have at least one section")
      .optional(),
  })
  .superRefine(validateSectionsForSubmission);

const cloneQuestionPaperSchema = z.object({
  name: z.string().optional(),
  examScheduleId: z.number().optional(),
  blueprintId: z.number().nullable().optional(),
  questionPaper: z
    .array(questionPaperSectionSchema)
    .min(1, "Question paper must have at least one section")
    .optional(),
  remarks: z.string().nullable().optional(),
});

const generateQuestionPaperSchema = z.object({
  name: z.string({ required_error: "name is required" }),
  blueprintId: z.number({ required_error: "blueprintId is required" }),
  examScheduleId: z.number({ required_error: "examScheduleId is required" }),
  numberOfPapers: z.number().int().min(1).max(50).optional().default(1),
});

const approveQuestionPaperSchema = z.object({
  questionPaperId: z.number({ required_error: "questionPaperId is required" }),
  status: z.enum(["Approved", "Rejected"], {
    required_error:
      "status is required and must be either Approved or Rejected",
  }),
  remarks: z.string().optional(),
});

const finalApprovalSchema = z.object({
  examScheduleId: z.coerce.number({
    required_error: "examScheduleId is required",
  }),
});

router.post(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER_ADD.value, null),
  validate({ body: createQuestionPaperSchema }),
  addQuestionPaper,
);

router.post(
  "/my",
  userAuth,
  validate({ body: createQuestionPaperSchema }),
  addMyQuestionPaper,
);

router.post(
  "/generate",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER_ADD.value, null),
  validate({ body: generateQuestionPaperSchema }),
  generateQuestionPaper,
);

router.post(
  "/my/generate",
  userAuth,
  validate({ body: generateQuestionPaperSchema }),
  generateMyQuestionPaper,
);

router.post(
  "/clone/:id",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER_ADD.value, null),
  validate({ body: cloneQuestionPaperSchema }),
  cloneQuestionPaper,
);

router.post(
  "/my/clone/:id",
  userAuth,
  validate({ body: cloneQuestionPaperSchema }),
  cloneMyQuestionPaper,
);

router.get(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER.value, null),
  validate({ query: getAllQuestionPapersQuerySchema }),
  getAllQuestionPapers,
);

router.get(
  "/my",
  userAuth,
  validate({ query: getMyQuestionPapersQuerySchema }),
  getMyQuestionPapers,
);

router.get("/my/:id", userAuth, getMySingleQuestionPaper);

router.get(
  "/:id",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER.value, null),
  getSingleQuestionPaper,
);

router.put(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER_EDIT.value, null),
  validate({ body: updateQuestionPaperSchema }),
  updateQuestionPaper,
);

router.put(
  "/my",
  userAuth,
  validate({ body: updateQuestionPaperSchema }),
  updateMyQuestionPaper,
);

router.delete("/my/:id", userAuth, deleteMyQuestionPaper);

router.delete(
  "/:id",
  userAuth,
  checkAccess(PERMISSIONS.QUESTION_PAPER_BUILDER_DELETE.value, null),
  deleteQuestionPaper,
);

router.put(
  "/approve",
  userAuth,
  validate({ body: approveQuestionPaperSchema }),
  approveQuestionPaper,
);

router.patch(
  "/finalApproved",
  userAuth,
  validate({ body: finalApprovalSchema }),
  approvefinalpaper,
);

export default router;
