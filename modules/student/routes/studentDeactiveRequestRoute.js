import { Router } from "express";
import { z } from "zod";
import userAuth from "../../../middleware/authUser.js";
import { checkAccessAny } from "../../../middleware/checkAccess.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { validate } from "../../../utility/validation.js";
import {
  createStudentDeactiveRequest,
  getStudentDeactiveRequests,
  getStudentDeactiveRequestReview,
  updateStudentDeactiveApproval,
  decideStudentDeactivePenalty,
  finalizeStudentDeactiveRequest,
} from "../controllers/studentDeactiveRequestController.js";
import {
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_DEACTIVE_APPROVAL_STATUSES,
  STUDENT_DEACTIVE_REFERENCE_DATE_TYPES,
  STUDENT_DEACTIVE_REQUEST_STATUSES,
  STUDENT_STATUS_VALUES,
} from "../../../constant.js";

const router = Router();

const emptyToUndefined = (val) =>
  val === "" || val === null || val === undefined ? undefined : val;

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const dateStringSchema = z
  .string()
  .trim()
  .regex(isoDateRegex, "Date must be in YYYY-MM-DD format");

const optionalDateStringSchema = z.preprocess(
  emptyToUndefined,
  dateStringSchema.optional()
);

const optionalBooleanSchema = z.preprocess((val) => {
  if (val === "" || val === null || val === undefined) return undefined;
  if (typeof val === "boolean") return val;
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return val;
}, z.boolean().optional());

const parseJsonValue = (val) => {
  if (val === "" || val === null || val === undefined) return undefined;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
};

const optionalJsonRecordSchema = z.preprocess(
  parseJsonValue,
  z.record(z.string(), z.any()).optional()
);

const supportingDocumentItemSchema = z.union([
  z.string().trim().min(1),
  z
    .object({
      fileName: z.string().trim().min(1),
      fileUrl: z.string().trim().min(1).optional().nullable(),
      s3Key: z.string().trim().min(1).optional().nullable(),
    })
    .passthrough(),
]);

const optionalSupportingDocumentsSchema = z.preprocess(
  parseJsonValue,
  z.array(supportingDocumentItemSchema).optional()
);

const positiveIntSchema = z.coerce
  .number({ invalid_type_error: "Must be a valid positive integer" })
  .int("Must be an integer")
  .positive("Must be a positive integer");

const inactiveTargetStatuses = STUDENT_STATUS_VALUES.filter((s) => s !== "active");

const createStudentDeactiveRequestBodySchema = z
  .object({
    studentId: positiveIntSchema,
    actionType: z.string().trim().min(1, "actionType is required").max(50),
    toStatus: z.enum(inactiveTargetStatuses),
    reason: z.string().trim().min(1, "reason is required").max(255),
    requestDate: optionalDateStringSchema,
    effectiveDate: dateStringSchema,
    referenceDateType: z.preprocess(
      emptyToUndefined,
      z.enum(STUDENT_DEACTIVE_REFERENCE_DATE_TYPES).optional()
    ),
    referenceDate: optionalDateStringSchema,
    remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    additionalDetails: optionalJsonRecordSchema,
    supportingDocuments: optionalSupportingDocumentsSchema,
    impactAcknowledged: optionalBooleanSchema.default(false),
  })
  .refine(
    (data) => {
      if (data.referenceDate && !data.referenceDateType) return false;
      return true;
    },
    {
      message: "referenceDateType is required when referenceDate is provided",
      path: ["referenceDateType"],
    }
  );

const allFilterStatuses = [
  ...new Set([
    ...STUDENT_DEACTIVE_REQUEST_STATUSES,
    ...STUDENT_DEACTIVE_APPROVAL_STATUSES,
  ]),
];

const listStudentDeactiveRequestsQuerySchema = z.object({
  page: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).optional().default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(100).optional().default(20)
  ),
  studentId: z.preprocess(emptyToUndefined, positiveIntSchema.optional()),
  actionType: z.preprocess(emptyToUndefined, z.string().trim().max(50).optional()),
  department: z.preprocess(
    emptyToUndefined,
    z.enum(STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS).optional()
  ),
  overallStatus: z.preprocess(
    emptyToUndefined,
    z.enum(STUDENT_DEACTIVE_REQUEST_STATUSES).optional()
  ),
  approvalStatus: z.preprocess(
    emptyToUndefined,
    z.enum(STUDENT_DEACTIVE_APPROVAL_STATUSES).optional()
  ),
  status: z.preprocess(emptyToUndefined, z.enum(allFilterStatuses).optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  fromDate: optionalDateStringSchema,
  toDate: optionalDateStringSchema,
});

const approvalActionParamsSchema = z.object({
  id: positiveIntSchema,
});

const updatableApprovalStatuses = STUDENT_DEACTIVE_APPROVAL_STATUSES.filter(
  (s) => s !== "PENDING"
);

const updateApprovalBodySchema = z
  .object({
    status: z.enum(updatableApprovalStatuses),
    department: z.preprocess(
      emptyToUndefined,
      z.enum(STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS).optional()
    ),
    remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    pendingCount: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).optional()
    ),
    dueAmount: z.preprocess(
      emptyToUndefined,
      z.coerce.number().min(0).optional()
    ),
    refundableAmount: z.preprocess(
      emptyToUndefined,
      z.coerce.number().min(0).optional()
    ),
    referenceNo: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(150).optional()
    ),
    settlementDataJson: optionalJsonRecordSchema,
  })
  .refine((data) => !(data.status === "REJECTED" && !data.remarks), {
    message: "remarks is required when rejecting an approval request",
    path: ["remarks"],
  });

const reviewSingleQuerySchema = z.object({
  id: positiveIntSchema,
});

const penaltyDecisionBodySchema = z.object({
  department: z.preprocess(
    emptyToUndefined,
    z.enum(STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS).optional().default("LIBRARY")
  ),
  decision: z.enum(["APPROVED", "REJECTED"]),
  remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

const finalDecisionBodySchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  })
  .refine((data) => !(data.decision === "REJECTED" && !data.remarks), {
    message: "remarks is required when rejecting a deactivation request",
    path: ["remarks"],
  });

const readReviewPermissions = [
  PERMISSIONS.STATUS_CHANGE_REQUESTS.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_SIDEBAR.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_VIEW.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_CREATE.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_APPROVAL.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_PENALTY_DECISION.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_FINAL_DECISION.value,
  PERMISSIONS.STUDENT_LIST_EDIT.value,
  PERMISSIONS.ADD_STUDENT.value,
  PERMISSIONS.BOOK_ISSUE.value,
  PERMISSIONS.RETURN_BOOK.value,
  PERMISSIONS.LIBRARY_CREATION.value,
  PERMISSIONS.CATALOGUE.value,
  PERMISSIONS.FEES_INVOICE.value,
  PERMISSIONS.STUDENT_FEE_PAYMENTS.value,
  PERMISSIONS.FEES_PLAN.value,
  PERMISSIONS.FEES_TYPE.value,
  PERMISSIONS.STUDENT_LIST.value,
];

router.post(
  "/",
  userAuth,
  checkAccessAny([
    PERMISSIONS.STATUS_CHANGE_REQUESTS_CREATE.value,
    PERMISSIONS.STUDENT_LIST_EDIT.value,
    PERMISSIONS.ADD_STUDENT.value,
  ]),
  validate({ body: createStudentDeactiveRequestBodySchema }),
  createStudentDeactiveRequest
);

router.get(
  "/",
  userAuth,
  checkAccessAny(readReviewPermissions),
  validate({ query: listStudentDeactiveRequestsQuerySchema }),
  getStudentDeactiveRequests
);

router.get(
  "/single",
  userAuth,
  checkAccessAny(readReviewPermissions),
  validate({ query: reviewSingleQuerySchema }),
  getStudentDeactiveRequestReview
);

router.get(
  "/:id",
  userAuth,
  checkAccessAny(readReviewPermissions),
  validate({ params: approvalActionParamsSchema }),
  getStudentDeactiveRequestReview
);

router.patch(
  "/:id/approval",
  userAuth,
  checkAccessAny([
    PERMISSIONS.STATUS_CHANGE_REQUESTS_APPROVAL.value,
    PERMISSIONS.STUDENT_LIST_EDIT.value,
    PERMISSIONS.ADD_STUDENT.value,
    PERMISSIONS.BOOK_ISSUE.value,
    PERMISSIONS.RETURN_BOOK.value,
    PERMISSIONS.LIBRARY_CREATION.value,
    PERMISSIONS.CATALOGUE.value,
    PERMISSIONS.FEES_INVOICE.value,
    PERMISSIONS.STUDENT_FEE_PAYMENTS.value,
    PERMISSIONS.FEES_PLAN.value,
    PERMISSIONS.FEES_TYPE.value,
  ]),
  validate({
    params: approvalActionParamsSchema,
    body: updateApprovalBodySchema,
  }),
  updateStudentDeactiveApproval
);

router.patch(
  "/:id/penalty-decision",
  userAuth,
  checkAccessAny([
    PERMISSIONS.STATUS_CHANGE_REQUESTS_PENALTY_DECISION.value,
    PERMISSIONS.STUDENT_LIST_EDIT.value,
    PERMISSIONS.ADD_STUDENT.value,
  ]),
  validate({
    params: approvalActionParamsSchema,
    body: penaltyDecisionBodySchema,
  }),
  decideStudentDeactivePenalty
);

router.patch(
  "/:id/final-decision",
  userAuth,
  checkAccessAny([
    PERMISSIONS.STATUS_CHANGE_REQUESTS_FINAL_DECISION.value,
    PERMISSIONS.STUDENT_LIST_EDIT.value,
    PERMISSIONS.ADD_STUDENT.value,
  ]),
  validate({
    params: approvalActionParamsSchema,
    body: finalDecisionBodySchema,
  }),
  finalizeStudentDeactiveRequest
);

export default router;
