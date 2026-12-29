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
  finalizeStudentDeactiveRequest,
  getLibraryClearance,
  returnLibraryBook,
  addLibraryPenalty,
  updateLibraryPenalty,
  withdrawLibraryPenalty,
  holdLibraryClearance,
  issueLibraryNoc,
  getFinanceWorkspace,
  saveFinanceProgress,
  holdFinanceClearance,
  decideFinancePenalty,
  generateFinanceDemand,
  recordFinanceDemandPayment,
  issueFinanceNoc,
  recordRefundPayment,
  getStudentLastAttendanceDate,
} from "../controllers/studentDeactiveRequestController.js";
import {
  LIBRARY_RETURN_CONDITIONS,
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_DEACTIVE_APPROVAL_STATUSES,
  STUDENT_DEACTIVE_FINAL_STATUS,
  STUDENT_DEACTIVE_REFERENCE_DATE_TYPES,
  STUDENT_DEACTIVE_REQUEST_STATUSES,
  STUDENT_PENALTY_TYPES,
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

const createStudentDeactiveRequestBodySchema = z
  .object({
    studentId: positiveIntSchema,
    actionType: z.string().trim().min(1, "actionType is required").max(50),
    toStatus: z.preprocess(
      emptyToUndefined,
      z
        .enum([STUDENT_DEACTIVE_FINAL_STATUS])
        .optional()
        .default(STUDENT_DEACTIVE_FINAL_STATUS)
    ),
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

const financeSubStatuses = [
  "Pending Review",
  "Awaiting Departments",
  "Under Review",
  "Awaiting Payment",
  "Ready for Settlement",
  "On Hold",
  "NOC Issued",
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
  financeSubStatus: z.preprocess(
    emptyToUndefined,
    z.enum(financeSubStatuses).optional()
  ),
  status: z.preprocess(emptyToUndefined, z.enum(allFilterStatuses).optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  fromDate: optionalDateStringSchema,
  toDate: optionalDateStringSchema,
});

const approvalActionParamsSchema = z.object({
  id: positiveIntSchema,
});

const studentLastAttendanceParamsSchema = z.object({
  studentId: positiveIntSchema,
});

const penaltyParamsSchema = z.object({
  id: positiveIntSchema,
  penaltyId: positiveIntSchema,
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
    paymentReference: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(150).optional()
    ),
    invoicesReconciled: optionalBooleanSchema,
    releaseDeposit: optionalBooleanSchema,
    futureBillingReviewed: optionalBooleanSchema,
    finalDemandCollected: optionalBooleanSchema,
  })
  .refine((data) => !(data.status === "REJECTED" && !data.remarks), {
    message: "remarks is required when rejecting an approval request",
    path: ["remarks"],
  })
  .refine((data) => !(data.status === "ON_HOLD" && !data.remarks), {
    message: "remarks is required when putting clearance on hold",
    path: ["remarks"],
  });

const reviewSingleQuerySchema = z.object({
  id: positiveIntSchema,
});

const libraryClearanceQuerySchema = z.object({
  showResolved: optionalBooleanSchema.default(false),
});

const returnLibraryBookBodySchema = z
  .object({
    libraryBookIssueInventoryItemId: z.preprocess(
      emptyToUndefined,
      positiveIntSchema.optional()
    ),
    inventoryId: z.preprocess(emptyToUndefined, positiveIntSchema.optional()),
    returnDate: optionalDateStringSchema,
    returnCondition: z.enum(LIBRARY_RETURN_CONDITIONS).optional().default("GOOD"),
    remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    proposedPenaltyAmount: z.preprocess(
      emptyToUndefined,
      z.coerce.number().min(0).optional().default(0)
    ),
    penaltyReason: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  })
  .refine(
    (data) => data.libraryBookIssueInventoryItemId != null || data.inventoryId != null,
    {
      message: "libraryBookIssueInventoryItemId or inventoryId is required",
      path: ["libraryBookIssueInventoryItemId"],
    }
  )
  .refine(
    (data) =>
      data.returnCondition === "GOOD" ||
      Boolean(data.remarks && data.remarks.trim()),
    {
      message: "remarks is required when returning a book as DAMAGED or LOST",
      path: ["remarks"],
    }
  );

const addLibraryPenaltyBodySchema = z.object({
  penaltyType: z.enum(STUDENT_PENALTY_TYPES),
  libraryBookIssueInventoryItemId: z.preprocess(
    emptyToUndefined,
    positiveIntSchema.optional().nullable()
  ),
  inventoryId: z.preprocess(
    emptyToUndefined,
    positiveIntSchema.optional().nullable()
  ),
  returnDate: optionalDateStringSchema,
  amount: z.coerce.number().positive("amount must be greater than 0"),
  reason: z.string().trim().min(1, "reason is required"),
  supportingEvidence: optionalSupportingDocumentsSchema,
});

const updateLibraryPenaltyBodySchema = z.object({
  penaltyType: z.enum(STUDENT_PENALTY_TYPES).optional(),
  libraryBookIssueInventoryItemId: z.preprocess(
    emptyToUndefined,
    positiveIntSchema.optional().nullable()
  ),
  inventoryId: z.preprocess(
    emptyToUndefined,
    positiveIntSchema.optional().nullable()
  ),
  returnDate: optionalDateStringSchema,
  amount: z.preprocess(
    emptyToUndefined,
    z.coerce.number().positive("amount must be greater than 0").optional()
  ),
  reason: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  supportingEvidence: optionalSupportingDocumentsSchema,
});

const holdBodySchema = z.object({
  remarks: z.string().trim().min(1, "remarks is required when putting clearance on hold"),
});

const issueLibraryNocBodySchema = z.object({
  remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

const saveFinanceProgressBodySchema = z.object({
  workflowStage: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(4).optional()
  ),
  maxStage: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(4).optional()
  ),
  invoicesReconciled: optionalBooleanSchema,
  releaseDeposit: optionalBooleanSchema,
  futureBillingReviewed: optionalBooleanSchema,
  finalDemandCollected: optionalBooleanSchema,
  paymentReference: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional().nullable()
  ),
});

const financePenaltyDecisionBodySchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    approvedAmount: z.preprocess(
      emptyToUndefined,
      z.coerce.number().min(0).optional()
    ),
    remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  })
  .refine((data) => !(data.decision === "REJECTED" && !data.remarks), {
    message: "remarks is required when rejecting a penalty",
    path: ["remarks"],
  });

const generateFinanceDemandBodySchema = z.object({
  feeTypeCatalogId: z.preprocess(emptyToUndefined, positiveIntSchema.optional()),
  createDate: optionalDateStringSchema,
  dueDate: optionalDateStringSchema,
  invoicesReconciled: optionalBooleanSchema,
  futureBillingReviewed: optionalBooleanSchema,
  releaseDeposit: optionalBooleanSchema,
});

const recordDemandPaymentBodySchema = z.object({
  amount: z.preprocess(
    emptyToUndefined,
    z.coerce.number().positive("amount must be greater than 0").optional()
  ),
  paymentMethod: z.preprocess(
    emptyToUndefined,
    z.enum(["credit_card", "bank_transfer", "cash", "cheque"]).optional().default("cash")
  ),
  paymentDate: optionalDateStringSchema,
  paymentReference: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional()
  ),
  referenceNumber: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional()
  ),
  transactionId: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional()
  ),
  receivedBy: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional()
  ),
  remark: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  issueNoc: optionalBooleanSchema.default(true),
});

const issueFinanceNocBodySchema = z.object({
  invoicesReconciled: optionalBooleanSchema,
  releaseDeposit: optionalBooleanSchema,
  futureBillingReviewed: optionalBooleanSchema,
  finalDemandCollected: optionalBooleanSchema,
  paymentReference: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional()
  ),
  referenceNo: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150).optional()
  ),
  remarks: z.preprocess(emptyToUndefined, z.string().trim().optional()),
});

const recordRefundPaymentBodySchema = z.object({
  paymentReference: z
    .string()
    .trim()
    .min(1, "paymentReference is required")
    .max(150),
  paymentDate: dateStringSchema,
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

const libraryClearancePermissions = [
  PERMISSIONS.STATUS_CHANGE_REQUESTS_VIEW.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_APPROVAL.value,
  PERMISSIONS.STUDENT_LIST_EDIT.value,
  PERMISSIONS.ADD_STUDENT.value,
  PERMISSIONS.BOOK_ISSUE.value,
  PERMISSIONS.RETURN_BOOK.value,
  PERMISSIONS.LIBRARY_CREATION.value,
  PERMISSIONS.CATALOGUE.value,
];

const financeClearancePermissions = [
  PERMISSIONS.STATUS_CHANGE_REQUESTS_VIEW.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_APPROVAL.value,
  PERMISSIONS.STATUS_CHANGE_REQUESTS_PENALTY_DECISION.value,
  PERMISSIONS.STUDENT_LIST_EDIT.value,
  PERMISSIONS.ADD_STUDENT.value,
  PERMISSIONS.FEES_INVOICE.value,
  PERMISSIONS.STUDENT_FEE_PAYMENTS.value,
  PERMISSIONS.FEES_PLAN.value,
  PERMISSIONS.FEES_TYPE.value,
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
  "/student/:studentId/last-attendance",
  userAuth,
  checkAccessAny(readReviewPermissions),
  validate({ params: studentLastAttendanceParamsSchema }),
  getStudentLastAttendanceDate
);

// ─── Library Clearance Routes ─────────────────────────────────────────────────

router.get(
  "/:id/library",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: approvalActionParamsSchema, query: libraryClearanceQuerySchema }),
  getLibraryClearance
);

router.post(
  "/:id/library/books/return",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: returnLibraryBookBodySchema }),
  returnLibraryBook
);

router.post(
  "/:id/library/penalties",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: addLibraryPenaltyBodySchema }),
  addLibraryPenalty
);

router.patch(
  "/:id/library/penalties/:penaltyId",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: penaltyParamsSchema, body: updateLibraryPenaltyBodySchema }),
  updateLibraryPenalty
);

router.patch(
  "/:id/library/penalties/:penaltyId/withdraw",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: penaltyParamsSchema }),
  withdrawLibraryPenalty
);

router.delete(
  "/:id/library/penalties/:penaltyId",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: penaltyParamsSchema }),
  withdrawLibraryPenalty
);

router.post(
  "/:id/library/hold",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: holdBodySchema }),
  holdLibraryClearance
);

router.post(
  "/:id/library/issue-noc",
  userAuth,
  checkAccessAny(libraryClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: issueLibraryNocBodySchema }),
  issueLibraryNoc
);

// ─── Fees & Finance 5-Tab & Settlement Execution Routes ───────────────────────

router.get(
  "/:id/finance",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema }),
  getFinanceWorkspace
);

router.patch(
  "/:id/finance/progress",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: saveFinanceProgressBodySchema }),
  saveFinanceProgress
);

router.post(
  "/:id/finance/hold",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: holdBodySchema }),
  holdFinanceClearance
);

router.patch(
  "/:id/finance/penalties/:penaltyId/decision",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: penaltyParamsSchema, body: financePenaltyDecisionBodySchema }),
  decideFinancePenalty
);

router.post(
  "/:id/finance/generate-demand",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: generateFinanceDemandBodySchema }),
  generateFinanceDemand
);

router.post(
  "/:id/finance/demand-payment",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: recordDemandPaymentBodySchema }),
  recordFinanceDemandPayment
);

router.post(
  "/:id/finance/issue-noc",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: issueFinanceNocBodySchema }),
  issueFinanceNoc
);

router.post(
  "/:id/finance/refund-payment",
  userAuth,
  checkAccessAny(financeClearancePermissions),
  validate({ params: approvalActionParamsSchema, body: recordRefundPaymentBodySchema }),
  recordRefundPayment
);

// ─── General Review, Approval & Final Decision Routes ─────────────────────────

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
