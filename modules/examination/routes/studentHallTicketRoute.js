import { Router } from "express";
import { z } from "zod";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import * as studentHallTicketController from "../controllers/studentHallTicketController.js";
import {
  ELIGIBILITY_STATUS_LABELS,
  HALL_TICKET_REVIEW_FILTERS,
} from "../../../constant.js";

import { selectionsSchema } from "../../../utility/examZodSchemas.js";

const router = Router();

const idParamsSchema = z.object({
    id: z.string().regex(/^\d+$/, "id must be a number").transform((v) => Number(v))
});

const generateSchema = z.object({
    examinationSessionId: z.number({ required_error: "examinationSessionId is required" }),
    studentIds: z.array(z.number()).optional(),
});

const markAsEligibleSchema = z.object({
    examinationSessionId: z.number({ required_error: "examinationSessionId is required" }),
    studentIds: z.array(z.number()).min(1, "At least one studentId is required")
});

const assignTemporaryRollSchema = z.object({
    examinationSessionId: z.coerce.number().int().positive("examinationSessionId must be positive"),
    prefix: z.string({ required_error: "prefix is required" }).trim().min(1, "prefix cannot be empty").max(50, "prefix must be at most 50 characters"),
    startCounter: z.coerce.number().int("startCounter must be an integer").min(1, "startCounter must be at least 1"),
    studentIds: z.array(z.coerce.number().int().positive()).optional(),
    selections: selectionsSchema,
});

const updateTemporaryRollSchema = z.object({
    examinationSessionId: z.coerce.number().int().positive("examinationSessionId must be positive"),
    studentId: z.coerce.number().int().positive("studentId must be positive"),
    temporaryRollNumber: z
        .string({ required_error: "temporaryRollNumber is required" })
        .trim()
        .min(1, "temporaryRollNumber cannot be empty")
        .max(100, "temporaryRollNumber must be at most 100 characters"),
});

const parsePositiveIdList = (val) => {
    if (val === undefined || val === null || val === "") return undefined;
    const raw = Array.isArray(val) ? val : String(val).split(",");
    const ids = [];
    for (const item of raw) {
        const trimmed = String(item).trim();
        if (trimmed !== "") ids.push(trimmed);
    }
    return ids.length > 0 ? ids : undefined;
};

const optionalPositiveIdListSchema = z.preprocess(
    parsePositiveIdList,
    z.array(z.coerce.number().int().positive()).optional()
);

const previewTemporaryRollQuerySchema = z.object({
    prefix: z.string({ required_error: "prefix is required" }).trim().min(1, "prefix cannot be empty").max(50, "prefix must be at most 50 characters"),
    startCounter: z.coerce.number().int("startCounter must be an integer").min(1, "startCounter must be at least 1"),
    studentIds: optionalPositiveIdListSchema,
    selections: selectionsSchema,
});

const qrQuerySchema = z.object({
    qr: z.string().min(1, "qr is required"),
    examScheduleId: z.coerce.number().int("examScheduleId must be an integer").positive("examScheduleId must be greater than 0").optional(),
});

const reviewFilterEnum = z.enum(HALL_TICKET_REVIEW_FILTERS);

const reviewFilterStudentsSchema = z.object({
    examinationSessionId: z.coerce.number({ required_error: "examinationSessionId is required" }),
    selections: selectionsSchema,
    // Accepts comma-separated string: "PHOTOGRAPH_PENDING,ATTENDANCE_PENDING" or repeated keys
    filters: z.preprocess(
        (val) => {
            if (!val) return undefined;
            if (Array.isArray(val)) return val;
            return String(val).split(",").map(v => v.trim()).filter(Boolean);
        },
        z.array(reviewFilterEnum).optional()
    ),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).optional().default(10),
    search: z.preprocess(
        (val) => (val === "" || val === null ? undefined : val),
        z.string().optional()
    ),
});

/** Filters + optional `page` / `limit` (limit defaults 1000, clamped 10–1000 per page). */
const listHallTicketsQuerySchema = z.object({
    examinationSessionId: z.coerce.number().int("examinationSessionId must be an integer").positive("examinationSessionId must be greater than 0").optional(),
    studentId: z.coerce.number().int("studentId must be an integer").positive("studentId must be greater than 0").optional(),
    page: z.coerce.number().int("page must be an integer").min(1, "page must be at least 1").optional().default(1),
    limit: z.coerce.number().int("limit must be an integer").min(1, "limit must be at least 1").optional().default(1000),
});

const publishHallTicketsSchema = z.object({
    examinationSessionId: z.number({ required_error: "examinationSessionId is required" }),
    studentIds: z.array(z.number()).optional(),
});

const examinationSessionIdParamsSchema = z.object({
    examinationSessionId: z.string().regex(/^\d+$/, "examinationSessionId must be a number").transform((v) => Number(v))
});

const studentEligibilityParamsSchema = z.object({
    examinationSessionId: z.string().regex(/^\d+$/, "examinationSessionId must be a number").transform((v) => Number(v)),
    studentId: z.string().regex(/^\d+$/, "studentId must be a number").transform((v) => Number(v)),
});

const reviewDetailsParamsSchema = z.object({
    studentId: z.string().regex(/^\d+$/, "studentId must be a number").transform((v) => Number(v)),
});

const reviewDetailsQuerySchema = z.object({
    examinationSessionId: z.string().regex(/^\d+$/, "examinationSessionId must be a number").transform((v) => Number(v)),
});

const STATUS_LABEL_BY_UPPER = new Map(
    ELIGIBILITY_STATUS_LABELS.map((label) => [label.toUpperCase(), label]),
);

const sessionStudentsQuerySchema = z.object({
    selections: selectionsSchema,
    // Accepts single or comma-separated: "Ready,Review" or "READY,REVIEW" or repeated ?status=Ready&status=Review
    status: z.preprocess(
        (val) => {
            if (val === "" || val === null || val === undefined) return undefined;
            const rawItems = Array.isArray(val)
                ? val.filter(Boolean)
                : String(val).split(",").map((v) => v.trim()).filter(Boolean);
            if (!rawItems.length) return undefined;
            return rawItems.map((item) => {
                const upper = String(item).trim().toUpperCase();
                return STATUS_LABEL_BY_UPPER.get(upper) || item;
            });
        },
        z.array(z.enum(ELIGIBILITY_STATUS_LABELS)).optional()
    ),
    search: z.preprocess(
        (val) => (val === "" || val === null ? undefined : val),
        z.string().optional()
    ),
    page: z.coerce.number().int("page must be an integer").min(1, "page must be at least 1").optional().default(1),
    limit: z.coerce.number().int("limit must be an integer").min(1, "limit must be at least 1").optional().default(10),
});

const HALL_TICKET_PRINT_STATUS_BY_UPPER = new Map([
    ["GENERATED", "Generated"],
    ["PUBLISHED", "Published"],
]);

const bulkPrintQuerySchema = z.object({
    selections: selectionsSchema,
    status: sessionStudentsQuerySchema.shape.status,
    search: sessionStudentsQuerySchema.shape.search,
    courseId: optionalPositiveIdListSchema,
    sessionId: optionalPositiveIdListSchema,
    term: optionalPositiveIdListSchema,
    studentIds: optionalPositiveIdListSchema,
    hallTicketStatus: z.preprocess(
        (val) => {
            if (val === "" || val === null || val === undefined) return undefined;
            const rawItems = Array.isArray(val)
                ? val.filter(Boolean)
                : String(val).split(",").map((v) => v.trim()).filter(Boolean);
            if (!rawItems.length) return undefined;
            return rawItems.map((item) => {
                const upper = String(item).trim().toUpperCase();
                return HALL_TICKET_PRINT_STATUS_BY_UPPER.get(upper) || item;
            });
        },
        z.array(z.enum(["Generated", "Published"])).optional()
    ),
});

// 1. Cancel / block an already-generated hall ticket
router.patch("/block/:id", userAuth, validate({ params: idParamsSchema }), studentHallTicketController.blockHallTicket);

// 2. Verify / fetch hall ticket through QR
router.get("/byQr", userAuth, validate({ query: qrQuerySchema }), studentHallTicketController.getHallTicketByQr);

// 3. Publish hall tickets (all or specific student IDs) for the examination session
router.post("/publish", userAuth, validate({ body: publishHallTicketsSchema }), studentHallTicketController.publishHallTickets);

// 5. Generate hall tickets (all eligible or specific student IDs)
router.post("/generate", userAuth, validate({ body: generateSchema }), studentHallTicketController.generateHallTickets);

// 5b. Regenerate existing hall tickets (deletes old row and inserts new row with incremented versionCount)
router.post("/regenerate", userAuth, validate({ body: generateSchema }), studentHallTicketController.regenerateHallTickets);

// 5c. Get hall ticket generation / regeneration history by session and student
router.get("/history/:examinationSessionId/:studentId", userAuth, validate({ params: studentEligibilityParamsSchema }), studentHallTicketController.getHallTicketHistory);

// 6. Mark student as eligible (COE/Admin override)
router.post("/markAsEligible", userAuth, validate({ body: markAsEligibleSchema }), studentHallTicketController.markAsEligible);

// 6b. Preview temporary roll numbers for students missing roll numbers before generation
router.get("/temporaryRollPreview/:examinationSessionId", userAuth, validate({ params: examinationSessionIdParamsSchema, query: previewTemporaryRollQuerySchema }), studentHallTicketController.previewTemporaryRollNumbers);

// 6c. Assign temporary roll numbers for students missing roll numbers before generation
router.post("/assignTemporaryRollNumbers", userAuth, validate({ body: assignTemporaryRollSchema }), studentHallTicketController.assignTemporaryRollNumbers);

// 6d. Update temporary roll number for a single student without a permanent roll number
router.patch("/assignTemporaryRollNumbers", userAuth, validate({ body: updateTemporaryRollSchema }), studentHallTicketController.updateTemporaryRollNumbers);

// 7. Get one student's detailed eligibility before generating ticket
router.get("/eligibility/:examinationSessionId/:studentId", userAuth, validate({ params: studentEligibilityParamsSchema }), studentHallTicketController.getStudentEligibilityDetails);

// 7b. Get detailed review requirements for a student
router.get("/reviewDetails/:studentId", userAuth, validate({ params: reviewDetailsParamsSchema, query: reviewDetailsQuerySchema }), studentHallTicketController.getReviewDetails);

// 7c. Preview complete hall ticket details for a student in an examination session (including before hall ticket generation)
router.get("/preview/:examinationSessionId/:studentId", userAuth, validate({ params: studentEligibilityParamsSchema }), studentHallTicketController.previewStudentHallTicket);

// 8. Get hall ticket eligibility overview counts for summary cards
router.get("/eligibilityOverview/:examinationSessionId", userAuth, validate({ params: examinationSessionIdParamsSchema, query: sessionStudentsQuerySchema }), studentHallTicketController.getHallTicketEligibilityOverview);

// 8b. Get optimized hall ticket eligibility and lifecycle summary
router.get("/summary/:examinationSessionId", userAuth, validate({ params: examinationSessionIdParamsSchema, query: sessionStudentsQuerySchema }), studentHallTicketController.getHallTicketSummary);

// 9. Get session students for examination session
router.get("/sessionStudents/:examinationSessionId", userAuth, validate({ params: examinationSessionIdParamsSchema, query: sessionStudentsQuerySchema }), studentHallTicketController.getStudentsForExaminationSession);

// 9a. Bulk print generated & published hall tickets as a combined downloadable PDF
router.get("/bulkPrint/:examinationSessionId", userAuth, validate({ params: examinationSessionIdParamsSchema, query: bulkPrintQuerySchema }), studentHallTicketController.bulkPrintHallTickets);

// 9b. Filter students by review reasons/failures
router.get("/reviewFilterStudents", userAuth, validate({ query: reviewFilterStudentsSchema }), studentHallTicketController.getStudentsByReviewReasons);

// 10. Additional List route
router.get("/", userAuth, validate({ query: listHallTicketsQuerySchema }), studentHallTicketController.getAllHallTickets);

// 11. Get complete hall ticket with student + exam schedule + room details (Wildcard /:id route must come after specific routes)
router.get("/:id", userAuth, validate({ params: idParamsSchema }), studentHallTicketController.getHallTicketById);

export default router;
