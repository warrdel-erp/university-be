import { Router } from "express";
import { z } from "zod";
import * as courseController from "../controllers/courseController.js";
import userAuth from "../../../middleware/authUser.js";
import { validate } from "../../../utility/validation.js";
import { checkAccess } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";

const router = Router();

const getCourseSessionsSchema = z.object({});

const optionalPositiveIntegerId = z
  .union([
    z.string().regex(/^\d+$/).transform(Number),
    z.number().int().positive().optional(),
  ])
  .optional();

const listCoursesSchema = z.object({
  instituteId: z
    .string()
    .regex(/^\d+$/, "Institute Id must be a number")
    .optional()
    .transform((val) => (val ? parseInt(val) : undefined)),
  campusId: z
    .string()
    .regex(/^\d+$/, "Campus Id must be a number")
    .optional()
    .transform((val) => (val ? parseInt(val) : undefined)),
});

const courseListWithSubjectsSchema = z.object({});

const classSectionsGroupedSchema = z.object({
  batchId: z.coerce.number().int().positive("batchId is required"),
  year: z.coerce.number().int().positive().optional(),
  term: z.coerce.number().int().positive().optional(),
});

const courseIdParamSchema = z.object({
  courseId: z.coerce.number().int().positive(),
});

const getSingleCourseQuerySchema = z.object({
  courseId: z.preprocess(
    (val) => (val === "" || val === null ? undefined : val),
    z.union([
      z.string().regex(/^\d+$/).transform(Number),
      z.number().int().positive({ message: "courseId is required" }),
    ]),
  ),
});

const getSubjectsByTeacherQuerySchema = z.object({
  userId: z.coerce
    .number()
    .int()
    .positive({ message: "userId must be a positive integer" })
    .optional(),
  search: z.string().optional(),
  batchId: optionalPositiveIntegerId,
  courseId: optionalPositiveIntegerId,
  sessionId: optionalPositiveIntegerId,
  year: optionalPositiveIntegerId,
});

const getCoursesWithDurationYearsSchema = z.object({
  search: z.string().trim().optional(),
});

// Routes
router.get(
  "/",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value),
  validate({ query: listCoursesSchema }),
  courseController.listCourses,
);

router.get(
  "/years",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value, null),
  validate({ query: getCoursesWithDurationYearsSchema }),
  courseController.getCoursesWithDurationYears,
);

router.get(
  "/single",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value),
  validate({ query: getSingleCourseQuerySchema }),
  courseController.getSingleCourse,
);

router.get(
  "/withSubjects",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value),
  validate({ query: courseListWithSubjectsSchema }),
  courseController.getCourseWithSubjects,
);

router.get(
  "/subjects",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value, null),
  validate({ query: getSubjectsByTeacherQuerySchema }),
  courseController.getTeacherMappedSubjects,
);
router.get("/my/single", userAuth, courseController.getMyMappedSubjectById);
router.get("/my/subjects", userAuth, courseController.getMyMappedSubjects);
router.get(
  "/my/:courseId/sessions",
  userAuth,
  validate({ params: courseIdParamSchema, query: getCourseSessionsSchema }),
  courseController.getMyCourseSessions,
);

router.get(
  "/:courseId/sessions",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value),
  validate({ params: courseIdParamSchema, query: getCourseSessionsSchema }),
  courseController.getCourseSessions,
);

router.get(
  "/termsWithClassSections",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value, null),
  validate({ query: classSectionsGroupedSchema }),
  courseController.getTermsWithClassSections,
);

router.get(
  "/:courseId/terms",
  userAuth,
  checkAccess(PERMISSIONS.COURSES.value, null),
  courseController.getTermOptionsByCourse,
);

router.delete(
  "/:courseId",
  userAuth,
  checkAccess(PERMISSIONS.COURSES_DELETE.value, null),
  validate({ params: courseIdParamSchema }),
  courseController.deleteCourse,
);

export default router;
