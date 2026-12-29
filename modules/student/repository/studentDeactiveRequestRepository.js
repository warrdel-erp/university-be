import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { requestContext } from "../../../utility/requestContext.js";
import { getUserPermissions } from "../../../utility/authEngine.js";
import {
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_DEACTIVE_APPROVAL_STATUSES,
  STUDENT_DEACTIVE_REQUEST_STATUSES,
} from "../../../constant.js";

const ADMIN_ROLE_TOKENS = new Set([
  "ADMIN",
  "CLIENT_ADMIN",
  "SYS_CLIENT_ADMIN",
  "SUPERADMIN",
]);

const LIBRARY_PERMISSION_KEYS = [
  "BOOK_ISSUE",
  "RETURN_BOOK",
  "LIBRARY_CREATION",
  "CATALOGUE",
  "CREATE_LIBRARY",
  "ISSUE_RETURN_BOOKS",
];

const FINANCE_PERMISSION_KEYS = [
  "FEES_INVOICE",
  "STUDENT_FEE_PAYMENTS",
  "FEES_PLAN",
  "FEES_TYPE",
  "STUDENT_FEE_PLANS",
];

const STUDENT_ADMIN_PERMISSION_KEYS = [
  "STUDENT_LIST_EDIT",
  "ADD_STUDENT",
  "STATUS_CHANGE_REQUESTS_PENALTY_DECISION",
  "STATUS_CHANGE_REQUESTS_FINAL_DECISION",
];

const STATUS_CHANGE_ACCESS_PERMISSION_KEYS = [
  "STATUS_CHANGE_REQUESTS",
  "STATUS_CHANGE_REQUESTS_SIDEBAR",
  "STATUS_CHANGE_REQUESTS_VIEW",
  "STATUS_CHANGE_REQUESTS_CREATE",
];

const STUDENT_SUMMARY_ATTRIBUTES = [
  "studentId",
  "firstName",
  "middleName",
  "lastName",
  "scholarNumber",
  "enrollNumber",
  "admissionNumber",
  "studentStatus",
  "batchId",
  "studyBatchId",
  "courseId",
  "sessionId",
  "campusId",
  "instituteId",
  "universityId",
];

const APPROVAL_ATTRIBUTES = [
  "id",
  "studentDeactiveRequestId",
  "universityId",
  "instituteId",
  "campusId",
  "studentId",
  "department",
  "status",
  "pendingCount",
  "dueAmount",
  "refundableAmount",
  "cycleSnapshotJson",
  "settlementDataJson",
  "referenceNo",
  "nocNumber",
  "nocIssuedAt",
  "actionBy",
  "actionAt",
  "remarks",
  "createdBy",
  "updatedBy",
  "createdAt",
  "updatedAt",
];

const REQUEST_ATTRIBUTES = [
  "id",
  "universityId",
  "instituteId",
  "campusId",
  "studentId",
  "actionType",
  "fromStatus",
  "toStatus",
  "reason",
  "requestDate",
  "effectiveDate",
  "referenceDateType",
  "referenceDate",
  "remarks",
  "additionalDetails",
  "supportingDocuments",
  "impactAcknowledged",
  "overallStatus",
  "requestedBy",
  "completedAt",
  "appliedAt",
  "createdBy",
  "updatedBy",
  "createdAt",
  "updatedAt",
];

function studentInclude(studentWhere = undefined) {
  return {
    model: model.studentModel,
    as: "student",
    attributes: STUDENT_SUMMARY_ATTRIBUTES,
    ...(studentWhere ? { where: studentWhere, required: true } : { required: false }),
    include: [
      {
        model: model.courseModel,
        as: "course",
        attributes: ["courseId", "courseName", "courseCode"],
        required: false,
      },
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch"],
        required: false,
      },
      {
        model: model.batchModel,
        as: "studyBatch",
        attributes: ["batchId", "batch"],
        required: false,
      },
    ],
  };
}

function userInclude(as, required = false) {
  return {
    model: model.userModel,
    as,
    attributes: ["userId", "userName", "email"],
    required,
  };
}

function buildStatusCountMap(keys, rows, statusKey) {
  const counts = {};
  for (const key of keys) {
    counts[key] = 0;
  }
  for (const row of rows) {
    const label = row[statusKey];
    if (label && label in counts) {
      counts[label] = Number(row.count || 0);
    }
  }
  return counts;
}

/**
 * Fetches an active/scoped student row with row-level lock for deactivation request submission.
 */
export async function findStudentForDeactiveRequest(studentId, options = {}) {
  return scoped(model.studentModel, { scopeConfig: { academicYear: false } }).findOne({
    where: { studentId: Number(studentId) },
    attributes: [...STUDENT_SUMMARY_ATTRIBUTES, "admisssionDate"],
    lock: options.lock ? options.transaction?.LOCK.UPDATE : undefined,
    transaction: options.transaction,
  });
}

/**
 * Checks whether the student already has an open (PENDING/RETURNED) deactivation request.
 */
export async function findOpenRequestForStudent(studentId, options = {}) {
  return scoped(model.studentDeactiveRequestModel).findOne({
    where: {
      studentId: Number(studentId),
      overallStatus: { [Op.in]: ["PENDING", "RETURNED"] },
    },
    attributes: ["id", "overallStatus", "actionType", "toStatus", "createdAt"],
    transaction: options.transaction,
  });
}

/**
 * Queries currently issued library book inventory items for a student within tenant scope.
 */
export async function findIssuedBooksForStudent(studentId, options = {}) {
  const include = [
    {
      model: model.libraryBookModel,
      as: "bookDetails",
      attributes: ["libraryBookId", "title", "isbn"],
      required: true,
      include: [
        {
          model: model.libraryCreationModel,
          as: "library",
          attributes: ["libraryCreationId", "instituteId"],
          where: buildScope(model.libraryCreationModel),
          required: true,
        },
      ],
    },
  ];

  if (
    model.libraryBookIssueInventoryItemModel &&
    typeof model.libraryBookIssueInventoryItemModel.findAll === "function"
  ) {
    include.push({
      model: model.libraryBookIssueInventoryItemModel,
      as: "issuedTransactionItems",
      where: { libraryReturnBookTransactionId: null },
      attributes: [
        "libraryBookIssueInventoryItemId",
        "libraryIssueBookTransactionId",
        "inventoryId",
      ],
      required: false,
    });
  }

  return scoped(model.libraryBookInventoryModel).findAll({
    where: {
      studentId: Number(studentId),
      status: "issued",
    },
    attributes: [
      "inventoryId",
      "libraryBookId",
      "accessionNumber",
      "issueDate",
      "dueDate",
      "status",
    ],
    include,
    order: [["dueDate", "ASC"], ["inventoryId", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Queries currently issued library books in bulk for a list of students.
 */
export async function findLiveIssuedBooksByStudentIds(studentIds = [], options = {}) {
  const uniqueIds = [
    ...new Set((studentIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0)),
  ];
  const byStudent = new Map(uniqueIds.map((id) => [id, []]));
  if (!uniqueIds.length || !model.libraryBookInventoryModel) return byStudent;

  const include = [];
  if (model.libraryBookModel) {
    const bookInclude = {
      model: model.libraryBookModel,
      as: "bookDetails",
      attributes: ["libraryBookId", "title", "isbn"],
      required: true,
    };
    if (model.libraryCreationModel) {
      bookInclude.include = [
        {
          model: model.libraryCreationModel,
          as: "library",
          attributes: ["libraryCreationId", "instituteId"],
          where: buildScope(model.libraryCreationModel),
          required: true,
        },
      ];
    }
    include.push(bookInclude);
  }

  if (
    model.libraryBookIssueInventoryItemModel &&
    typeof model.libraryBookIssueInventoryItemModel.findAll === "function"
  ) {
    include.push({
      model: model.libraryBookIssueInventoryItemModel,
      as: "issuedTransactionItems",
      where: { libraryReturnBookTransactionId: null },
      attributes: [
        "libraryBookIssueInventoryItemId",
        "libraryIssueBookTransactionId",
        "inventoryId",
      ],
      required: false,
    });
  }

  const rows = await scoped(model.libraryBookInventoryModel).findAll({
    where: {
      studentId: { [Op.in]: uniqueIds },
      status: "issued",
    },
    attributes: [
      "inventoryId",
      "studentId",
      "libraryBookId",
      "accessionNumber",
      "issueDate",
      "dueDate",
      "status",
    ],
    include,
    order: [["dueDate", "ASC"], ["inventoryId", "ASC"]],
    transaction: options.transaction,
  });

  for (const row of rows) {
    const sid = Number(row.studentId);
    if (!byStudent.has(sid)) byStudent.set(sid, []);
    byStudent.get(sid).push(row);
  }
  return byStudent;
}

/**
 * Fetches centralized issue/return book rows for Library Clearance using live DB records.
 */
export async function findLibraryBooksForClearance(
  studentId,
  extraItemIds = [],
  options = {}
) {
  if (
    !model.libraryBookIssueInventoryItemModel ||
    typeof model.libraryBookIssueInventoryItemModel.findAll !== "function"
  ) {
    return [];
  }

  const orConditions = [{ libraryReturnBookTransactionId: null }];
  if (extraItemIds.length > 0) {
    orConditions.push({
      libraryBookIssueInventoryItemId: {
        [Op.in]: extraItemIds.map((id) => Number(id)),
      },
    });
  }
  if (options.sinceDate) {
    const parsedSince = new Date(options.sinceDate);
    if (!Number.isNaN(parsedSince.getTime())) {
      orConditions.push({
        updatedAt: {
          [Op.gte]: parsedSince,
        },
      });
    }
  }

  return scoped(model.libraryBookIssueInventoryItemModel).findAll({
    where: { [Op.or]: orConditions },
    attributes: [
      "libraryBookIssueInventoryItemId",
      "libraryIssueBookTransactionId",
      "inventoryId",
      "libraryReturnBookTransactionId",
      "returnCondition",
      "returnRemarks",
    ],
    include: [
      {
        model: model.libraryIssueBookTransactionModel,
        as: "issueBookTransaction",
        where: {
          ...buildScope(model.libraryIssueBookTransactionModel),
          memberId: Number(studentId),
          memberType: "STUDENT",
        },
        required: true,
        attributes: ["libraryIssueBookTransactionId", "issueDate", "dueDate"],
      },
      {
        model: model.libraryReturnBookTransactionModel,
        as: "returnBookTransaction",
        required: false,
        attributes: ["libraryReturnBookTransactionId", "returnDate"],
      },
      {
        model: model.libraryBookInventoryModel,
        as: "inventory",
        required: true,
        attributes: ["inventoryId", "libraryBookId", "accessionNumber", "status", "condition"],
        include: [
          {
            model: model.libraryBookModel,
            as: "bookDetails",
            attributes: ["libraryBookId", "title", "isbn"],
            required: false,
          },
        ],
      },
    ],
    order: [["libraryBookIssueInventoryItemId", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Queries student incoming fee payments and invoice allocations for Finance Tab 2.
 */
export async function findStudentIncomingPayments(studentId, options = {}) {
  if (
    !model.studentFeePaymentModel ||
    typeof model.studentFeePaymentModel.findAll !== "function"
  ) {
    return [];
  }

  const include = [];
  if (model.paymentItemModel && typeof model.paymentItemModel.findAll === "function") {
    include.push({
      model: model.paymentItemModel,
      as: "paymentItems",
      attributes: ["paymentItemId", "paymentId", "referenceId", "referenceType", "amount"],
      required: false,
    });
  }

  return scoped(model.studentFeePaymentModel).findAll({
    where: {
      payeeId: Number(studentId),
      payeeType: "STUDENT",
      paymentType: "INCOMING",
    },
    attributes: [
      "studentFeePaymentId",
      "amount",
      "paymentMethod",
      "paymentDate",
      "referenceNumber",
      "transactionId",
      "receivedBy",
      "remark",
      "created_at",
    ],
    include,
    order: [["paymentDate", "DESC"], ["studentFeePaymentId", "DESC"]],
    transaction: options.transaction,
  });
}

/**
 * Queries generated fee invoices and line items for a student within tenant scope.
 */
export async function findGeneratedInvoicesForStudent(studentId, options = {}) {
  const where = {
    studentId: Number(studentId),
    status: "generated",
  };
  if (!options.includeDemand) {
    where.isDemand = false;
  }

  return scoped(model.studentFeeInvoiceModel).findAll({
    where,
    attributes: [
      "studentFeeInvoiceId",
      "feePlanItemId",
      "billingScheduleItemId",
      "studentDeactiveRequestId",
      "baseAmount",
      "discountAmount",
      "total",
      "createDate",
      "dueDate",
      "status",
      "isDemand",
      "paymentStatus",
      "paidAmount",
    ],
    include: [
      {
        model: model.feePlanItemModel,
        as: "feePlanItem",
        attributes: ["feePlanItemId", "name", "year", "term"],
        required: false,
      },
      {
        model: model.studentFeeInvoiceItemsModel,
        as: "feeInvoiceItems",
        attributes: ["studentFeeInvoiceItemsId", "feeTypeId", "amount", "waiver", "isMainItem"],
        required: false,
        include: [
          {
            model: model.feeTypeCatalogModel,
            as: "feeTypeCatalog",
            attributes: ["feeTypeCatalogId", "name", "ledgerType", "refundable"],
            required: false,
          },
        ],
      },
    ],
    order: [["studentFeeInvoiceId", "DESC"]],
    transaction: options.transaction,
  });
}

/**
 * Queries generated non-demand fee invoices and line items in bulk for a list of students.
 */
export async function findLiveInvoicesByStudentIds(studentIds = [], options = {}) {
  const uniqueIds = [
    ...new Set((studentIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0)),
  ];
  const byStudent = new Map(uniqueIds.map((id) => [id, []]));
  if (!uniqueIds.length || !model.studentFeeInvoiceModel) return byStudent;

  const where = {
    studentId: { [Op.in]: uniqueIds },
    status: "generated",
    isDemand: false,
  };

  const rows = await scoped(model.studentFeeInvoiceModel).findAll({
    where,
    attributes: [
      "studentFeeInvoiceId",
      "studentId",
      "feePlanItemId",
      "billingScheduleItemId",
      "studentDeactiveRequestId",
      "baseAmount",
      "discountAmount",
      "total",
      "createDate",
      "dueDate",
      "status",
      "isDemand",
      "paymentStatus",
      "paidAmount",
    ],
    include: [
      {
        model: model.feePlanItemModel,
        as: "feePlanItem",
        attributes: ["feePlanItemId", "name", "year", "term"],
        required: false,
      },
      {
        model: model.studentFeeInvoiceItemsModel,
        as: "feeInvoiceItems",
        attributes: ["studentFeeInvoiceItemsId", "feeTypeId", "amount", "waiver", "isMainItem"],
        required: false,
        include: [
          {
            model: model.feeTypeCatalogModel,
            as: "feeTypeCatalog",
            attributes: ["feeTypeCatalogId", "name", "ledgerType", "refundable"],
            required: false,
          },
        ],
      },
    ],
    order: [["studentFeeInvoiceId", "DESC"]],
    transaction: options.transaction,
  });

  for (const row of rows) {
    const sid = Number(row.studentId);
    if (!byStudent.has(sid)) byStudent.set(sid, []);
    byStudent.get(sid).push(row);
  }
  return byStudent;
}

/**
 * Queries pending/scheduled billing schedule items on the student's batch not yet billed to the student.
 */
export async function findUnbilledSchedulesForBatch(batchId, billedScheduleIds = [], options = {}) {
  if (!batchId) return [];

  const where = {
    status: { [Op.in]: ["pending", "scheduled", "published"] },
  };
  if (billedScheduleIds.length > 0) {
    where.billingScheduleItemId = { [Op.notIn]: billedScheduleIds };
  }

  return scoped(model.billingScheduleItemsModel).findAll({
    where,
    attributes: ["billingScheduleItemId", "feePlanItemId", "name", "amount", "plannedDate", "status"],
    include: [
      {
        model: model.feePlanItemModel,
        as: "feePlanItem",
        attributes: ["feePlanItemId", "name", "batchId", "year", "term", "publishStatus"],
        where: {
          ...buildScope(model.feePlanItemModel),
          batchId: Number(batchId),
          publishStatus: "published",
        },
        required: true,
      },
    ],
    order: [["plannedDate", "ASC"], ["billingScheduleItemId", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Creates a student deactivation request and its LIBRARY/FINANCE approval rows atomically.
 */
export async function createDeactiveRequestWithApprovals(
  requestPayload,
  approvalPayloads,
  options = {}
) {
  const createdRequest = await scoped(model.studentDeactiveRequestModel).create(requestPayload, {
    transaction: options.transaction,
  });

  const rowsToInsert = approvalPayloads.map((item) => ({
    ...item,
    studentDeactiveRequestId: createdRequest.id,
  }));

  await scoped(model.studentDeactiveRequestApprovalModel).bulkCreate(rowsToInsert, {
    transaction: options.transaction,
  });

  return findDeactiveRequestById(createdRequest.id, { transaction: options.transaction });
}

/**
 * Loads a single deactivation request by ID along with student, requester, and department approvals.
 */
export async function findDeactiveRequestById(requestId, options = {}) {
  return scoped(model.studentDeactiveRequestModel).findOne({
    where: { id: Number(requestId) },
    attributes: REQUEST_ATTRIBUTES,
    include: [
      studentInclude(),
      userInclude("requester"),
      {
        model: model.studentDeactiveRequestApprovalModel,
        as: "approvals",
        attributes: APPROVAL_ATTRIBUTES,
        where: buildScope(model.studentDeactiveRequestApprovalModel),
        required: false,
        include: [userInclude("actionUser")],
      },
    ],
    order: [[{ model: model.studentDeactiveRequestApprovalModel, as: "approvals" }, "department", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Resolves whether the active user role views ADMIN (all), LIBRARIAN (LIBRARY), or ACCOUNTANT (FINANCE).
 */
export async function resolveUserRoleProfile(authUser, options = {}) {
  const store = requestContext.getStore() ?? {};
  const userId = authUser?.userId ?? authUser?.dataValues?.userId ?? store.userId;
  const defaultRoleId =
    authUser?.defaultRoleId ?? authUser?.dataValues?.defaultRoleId ?? null;

  let roleRecord = null;
  if (defaultRoleId) {
    roleRecord = await model.roleModel.findByPk(Number(defaultRoleId), {
      attributes: ["roleId", "role", "code", "scope"],
      transaction: options.transaction,
    });
  }

  const roleRef = authUser?.defaultRoleRef || authUser?.dataValues?.defaultRoleRef;
  const roleName = String(
    roleRecord?.role ||
      roleRef?.role ||
      authUser?.defaultRole ||
      authUser?.dataValues?.defaultRole ||
      store.defaultRole ||
      ""
  )
    .trim()
    .toUpperCase();
  const roleCode = String(roleRecord?.code || roleRef?.code || "")
    .trim()
    .toUpperCase();
  const roleScope = String(roleRecord?.scope || roleRef?.scope || "")
    .trim()
    .toUpperCase();

  if (
    ADMIN_ROLE_TOKENS.has(roleName) ||
    roleCode === "SYS_CLIENT_ADMIN" ||
    roleScope === "UNIVERSITY"
  ) {
    return {
      viewerRole: "ADMIN",
      visibleDepartments: [...STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS],
      roleName: roleRecord?.role || roleName || "ADMIN",
      roleCode: roleCode || null,
    };
  }

  if (roleName === "LIBRARIAN" || roleCode === "SYS_LIBRARIAN") {
    return {
      viewerRole: "LIBRARIAN",
      visibleDepartments: ["LIBRARY"],
      roleName: roleRecord?.role || "LIBRARIAN",
      roleCode: roleCode || null,
    };
  }

  if (roleName === "ACCOUNTANT" || roleCode === "SYS_ACCOUNTANT") {
    return {
      viewerRole: "ACCOUNTANT",
      visibleDepartments: ["FINANCE"],
      roleName: roleRecord?.role || "ACCOUNTANT",
      roleCode: roleCode || null,
    };
  }

  // Fallback for custom roles based on assigned permissions
  if (userId && defaultRoleId) {
    const permissions = await getUserPermissions(userId, Number(defaultRoleId));
    const hasPerm = (keys) => keys.some((k) => Boolean(permissions?.[k]));

    const hasStudentAdmin = hasPerm(STUDENT_ADMIN_PERMISSION_KEYS);
    const hasLibrary = hasPerm(LIBRARY_PERMISSION_KEYS);
    const hasFinance = hasPerm(FINANCE_PERMISSION_KEYS);
    const hasStatusChangeAccess = hasPerm(STATUS_CHANGE_ACCESS_PERMISSION_KEYS);

    if (hasStudentAdmin || (hasLibrary && hasFinance)) {
      return {
        viewerRole: "ADMIN",
        visibleDepartments: [...STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS],
        roleName: roleRecord?.role || roleName || "CUSTOM_ADMIN",
        roleCode: roleCode || null,
      };
    }
    if (hasLibrary) {
      return {
        viewerRole: "LIBRARIAN",
        visibleDepartments: ["LIBRARY"],
        roleName: roleRecord?.role || roleName || "LIBRARIAN",
        roleCode: roleCode || null,
      };
    }
    if (hasFinance) {
      return {
        viewerRole: "ACCOUNTANT",
        visibleDepartments: ["FINANCE"],
        roleName: roleRecord?.role || roleName || "ACCOUNTANT",
        roleCode: roleCode || null,
      };
    }
    if (hasStatusChangeAccess) {
      return {
        viewerRole: "ADMIN",
        visibleDepartments: [...STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS],
        roleName: roleRecord?.role || roleName || "CUSTOM_LIFECYCLE",
        roleCode: roleCode || null,
      };
    }
  }

  const error = new Error(
    "Access denied: Active role is not authorized to view student deactivation requests"
  );
  error.statusCode = 403;
  throw error;
}

async function resolveMatchingStudentIds(search, options = {}) {
  const term = String(search || "").trim();
  if (!term) return null;

  const pattern = { [Op.like]: `%${term}%` };
  const rows = await scoped(model.studentModel, { scopeConfig: { academicYear: false } }).findAll({
    where: {
      [Op.or]: [
        { firstName: pattern },
        { middleName: pattern },
        { lastName: pattern },
        { scholarNumber: pattern },
        { enrollNumber: pattern },
        { admissionNumber: pattern },
      ],
    },
    attributes: ["studentId"],
    raw: true,
    transaction: options.transaction,
  });

  return rows.map((row) => row.studentId);
}

function buildRequestFilters(filters = {}, matchedStudentIds = null) {
  const where = {};

  if (filters.studentId != null) {
    where.studentId = Number(filters.studentId);
  }
  if (filters.actionType) {
    where.actionType = filters.actionType;
  }
  if (filters.overallStatus) {
    where.overallStatus = filters.overallStatus;
  }
  if (filters.fromDate || filters.toDate) {
    where.effectiveDate = {};
    if (filters.fromDate) where.effectiveDate[Op.gte] = filters.fromDate;
    if (filters.toDate) where.effectiveDate[Op.lte] = filters.toDate;
  }

  const term = String(filters.search || "").trim();
  if (term) {
    const pattern = { [Op.like]: `%${term}%` };
    const orConditions = [{ reason: pattern }, { actionType: pattern }, { toStatus: pattern }];
    if (matchedStudentIds && matchedStudentIds.length > 0) {
      orConditions.push({ studentId: { [Op.in]: matchedStudentIds } });
    }
    const numericId = Number(term);
    if (Number.isInteger(numericId) && numericId > 0) {
      orConditions.push({ id: numericId });
    }
    where[Op.and] = [...(where[Op.and] || []), { [Op.or]: orConditions }];
  }

  return where;
}

async function buildDepartmentRequestFilterState(department, filters = {}, options = {}) {
  const matchedStudentIds = await resolveMatchingStudentIds(filters.search, options);
  const statusIsRequestOnly =
    filters.status &&
    STUDENT_DEACTIVE_REQUEST_STATUSES.includes(filters.status) &&
    !STUDENT_DEACTIVE_APPROVAL_STATUSES.includes(filters.status);
  const effectiveOverallStatus =
    filters.overallStatus || (statusIsRequestOnly ? filters.status : undefined);

  const requestWhere = buildRequestFilters(
    {
      studentId: filters.studentId,
      actionType: filters.actionType,
      overallStatus: effectiveOverallStatus,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      search: filters.search,
    },
    matchedStudentIds
  );

  const baseApprovalWhere = { department };
  if (filters.studentId != null) {
    baseApprovalWhere.studentId = Number(filters.studentId);
  }

  const targetApprovalStatus =
    filters.approvalStatus || (!statusIsRequestOnly ? filters.status : undefined);

  return {
    requestWhere,
    baseApprovalWhere,
    targetApprovalStatus,
  };
}

/**
 * Fetches lightweight Finance queue metadata across all matching rows (prior to sub-status
 * filtering and pagination) so Finance KPIs and `financeSubStatus` pagination remain accurate.
 */
export async function findDepartmentFinanceQueueMetadata(filters = {}, options = {}) {
  const filterState = await buildDepartmentRequestFilterState("FINANCE", filters, options);
  const { requestWhere, baseApprovalWhere } = filterState;

  const financeApprovalRows = await scoped(model.studentDeactiveRequestApprovalModel).findAll({
    where: baseApprovalWhere,
    attributes: ["id", "studentDeactiveRequestId", "status"],
    include: [
      {
        model: model.studentDeactiveRequestModel,
        as: "deactiveRequest",
        attributes: [],
        where: { ...buildScope(model.studentDeactiveRequestModel), ...requestWhere },
        required: true,
      },
    ],
    order: [["createdAt", "DESC"], ["id", "DESC"]],
    transaction: options.transaction,
  });

  const requestIds = financeApprovalRows.map((row) => row.studentDeactiveRequestId);
  const [libraryReadinessRows, penaltyRows, financeSettlementRows] =
    requestIds.length > 0
      ? await Promise.all([
          findLibraryReadinessForRequests(requestIds, options),
          findPenaltiesByRequestIds(requestIds, {
            ...options,
            attributes: [
              "id",
              "studentDeactiveRequestId",
              "department",
              "status",
              "proposedAmount",
              "approvedAmount",
            ],
          }),
          findFinanceSettlementsByRequestIds(requestIds, {
            ...options,
            attributes: [
              "studentDeactiveRequestId",
              "reviewStarted",
              "invoicesReconciled",
              "futureBillingReviewed",
              "finalDemandCollected",
              "finalDemandInvoiceId",
              "paymentReference",
              "settlementOutcome",
            ],
          }),
        ])
      : [[], [], []];

  const countRows = financeApprovalRows.map((row) => ({ status: row.status, count: 1 }));
  const counts = {};
  for (const key of STUDENT_DEACTIVE_APPROVAL_STATUSES) {
    counts[key] = 0;
  }
  for (const row of countRows) {
    if (row.status && row.status in counts) {
      counts[row.status] += 1;
    }
  }

  return {
    filterState,
    financeApprovalRows,
    libraryReadinessRows,
    penaltyRows,
    financeSettlementRows,
    counts,
  };
}

/**
 * Fetches department-scoped deactivation requests for LIBRARIAN or ACCOUNTANT.
 */
export async function findDepartmentScopedRequests(
  department,
  filters = {},
  pagination = { page: 1, limit: 20 },
  options = {}
) {
  const page = Math.max(1, Number(pagination.page) || 1);
  const limit = Math.max(1, Number(pagination.limit) || 20);
  const offset = (page - 1) * limit;

  const filterState =
    options.filterState || (await buildDepartmentRequestFilterState(department, filters, options));
  const { requestWhere, baseApprovalWhere, targetApprovalStatus } = filterState;

  if (Array.isArray(filters.approvalIds) && filters.approvalIds.length === 0) {
    return {
      rows: [],
      libraryReadinessRows: [],
      penaltyRows: [],
      financeSettlementRows: [],
      total: 0,
      page,
      limit,
      counts:
        options.precomputedCounts ||
        buildStatusCountMap(STUDENT_DEACTIVE_APPROVAL_STATUSES, [], "status"),
    };
  }

  const approvalWhere = { ...baseApprovalWhere };
  if (targetApprovalStatus) {
    approvalWhere.status = targetApprovalStatus;
  }
  if (Array.isArray(filters.approvalIds) && filters.approvalIds.length > 0) {
    approvalWhere.id = { [Op.in]: filters.approvalIds.map((id) => Number(id)) };
  }

  const [result, rawCounts] = await Promise.all([
    scoped(model.studentDeactiveRequestApprovalModel).findAndCountAll({
      where: approvalWhere,
      attributes: APPROVAL_ATTRIBUTES,
      include: [
        {
          model: model.studentDeactiveRequestModel,
          as: "deactiveRequest",
          attributes: REQUEST_ATTRIBUTES,
          where: { ...buildScope(model.studentDeactiveRequestModel), ...requestWhere },
          required: true,
          include: [studentInclude(), userInclude("requester")],
        },
        userInclude("actionUser"),
      ],
      order: [["createdAt", "DESC"], ["id", "DESC"]],
      limit,
      offset,
      transaction: options.transaction,
    }),
    options.precomputedCounts
      ? Promise.resolve(null)
      : scoped(model.studentDeactiveRequestApprovalModel).findAll({
          where: baseApprovalWhere,
          attributes: [
            "status",
            [fn("COUNT", col("student_deactive_request_approvals.id")), "count"],
          ],
          include: [
            {
              model: model.studentDeactiveRequestModel,
              as: "deactiveRequest",
              attributes: [],
              where: { ...buildScope(model.studentDeactiveRequestModel), ...requestWhere },
              required: true,
            },
          ],
          group: ["student_deactive_request_approvals.status"],
          raw: true,
          transaction: options.transaction,
        }),
  ]);

  const requestIds = result.rows.map((r) => r.studentDeactiveRequestId);
  const shouldLoadSecondary = requestIds.length > 0 && !options.skipSecondaryLookups;
  const [libraryReadinessRows, penaltyRows, financeSettlementRows] = shouldLoadSecondary
    ? await Promise.all([
        department === "FINANCE"
          ? findLibraryReadinessForRequests(requestIds, options)
          : Promise.resolve([]),
        findPenaltiesByRequestIds(requestIds, options),
        department === "FINANCE"
          ? findFinanceSettlementsByRequestIds(requestIds, options)
          : Promise.resolve([]),
      ])
    : [[], [], []];

  return {
    rows: result.rows,
    libraryReadinessRows,
    penaltyRows,
    financeSettlementRows,
    total: result.count,
    page,
    limit,
    counts:
      options.precomputedCounts ||
      buildStatusCountMap(STUDENT_DEACTIVE_APPROVAL_STATUSES, rawCounts, "status"),
  };
}

async function findLibraryReadinessForRequests(requestIds = [], options = {}) {
  if (!requestIds.length) return [];
  return scoped(model.studentDeactiveRequestApprovalModel).findAll({
    where: {
      studentDeactiveRequestId: { [Op.in]: requestIds },
      department: "LIBRARY",
    },
    attributes: ["studentDeactiveRequestId", "status", "nocNumber", "nocIssuedAt"],
    transaction: options.transaction,
  });
}

/**
 * Fetches all deactivation requests with both LIBRARY and FINANCE approvals for ADMIN.
 */
export async function findAllRequestsForAdmin(
  filters = {},
  pagination = { page: 1, limit: 20 },
  options = {}
) {
  const page = Math.max(1, Number(pagination.page) || 1);
  const limit = Math.max(1, Number(pagination.limit) || 20);
  const offset = (page - 1) * limit;

  const matchedStudentIds = await resolveMatchingStudentIds(filters.search, options);
  const baseRequestWhere = buildRequestFilters(
    {
      studentId: filters.studentId,
      actionType: filters.actionType,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      search: filters.search,
    },
    matchedStudentIds
  );

  const statusIsApprovalOnly =
    filters.status &&
    STUDENT_DEACTIVE_APPROVAL_STATUSES.includes(filters.status) &&
    !STUDENT_DEACTIVE_REQUEST_STATUSES.includes(filters.status);

  const requestWhere = { ...baseRequestWhere };
  const targetOverallStatus =
    filters.overallStatus ||
    (!filters.department && !statusIsApprovalOnly ? filters.status : undefined);
  if (targetOverallStatus) {
    requestWhere.overallStatus = targetOverallStatus;
  }

  const approvalFilterWhere = { ...buildScope(model.studentDeactiveRequestApprovalModel) };
  let hasApprovalFilter = false;
  if (filters.department) {
    approvalFilterWhere.department = filters.department;
    hasApprovalFilter = true;
  }
  const deptApprovalStatus =
    filters.approvalStatus ||
    (filters.department || statusIsApprovalOnly ? filters.status : undefined);
  if (deptApprovalStatus) {
    approvalFilterWhere.status = deptApprovalStatus;
    hasApprovalFilter = true;
  }

  const queryInclude = [studentInclude(), userInclude("requester")];
  if (hasApprovalFilter) {
    queryInclude.push({
      model: model.studentDeactiveRequestApprovalModel,
      as: "approvals",
      attributes: ["id"],
      where: approvalFilterWhere,
      required: true,
    });
  }

  const [result, rawCounts] = await Promise.all([
    scoped(model.studentDeactiveRequestModel).findAndCountAll({
      where: requestWhere,
      attributes: REQUEST_ATTRIBUTES,
      include: queryInclude,
      distinct: true,
      order: [["createdAt", "DESC"], ["id", "DESC"]],
      limit,
      offset,
      transaction: options.transaction,
    }),
    scoped(model.studentDeactiveRequestModel).findAll({
      where: baseRequestWhere,
      attributes: ["overallStatus", [fn("COUNT", col("id")), "count"]],
      group: ["overallStatus"],
      raw: true,
      transaction: options.transaction,
    }),
  ]);

  const requestIds = result.rows.map((row) => row.id);
  const [approvals, penaltyRows, financeSettlementRows] = requestIds.length
    ? await Promise.all([
        scoped(model.studentDeactiveRequestApprovalModel).findAll({
          where: { studentDeactiveRequestId: { [Op.in]: requestIds } },
          attributes: APPROVAL_ATTRIBUTES,
          include: [userInclude("actionUser")],
          order: [["department", "ASC"]],
          transaction: options.transaction,
        }),
        findPenaltiesByRequestIds(requestIds, options),
        findFinanceSettlementsByRequestIds(requestIds, options),
      ])
    : [[], [], []];

  return {
    rows: result.rows,
    approvals,
    penaltyRows,
    financeSettlementRows,
    total: result.count,
    page,
    limit,
    counts: buildStatusCountMap(STUDENT_DEACTIVE_REQUEST_STATUSES, rawCounts, "overallStatus"),
  };
}

/**
 * Fetches a deactivation request with an exclusive row lock for concurrent approval updates.
 */
export async function findDeactiveRequestByIdForUpdate(requestId, options = {}) {
  return scoped(model.studentDeactiveRequestModel).findOne({
    where: { id: Number(requestId) },
    attributes: REQUEST_ATTRIBUTES,
    lock: options.transaction?.LOCK.UPDATE,
    transaction: options.transaction,
  });
}

/**
 * Fetches all department approval rows for a request with row locks.
 */
export async function findApprovalsByRequestIdForUpdate(requestId, options = {}) {
  return scoped(model.studentDeactiveRequestApprovalModel).findAll({
    where: { studentDeactiveRequestId: Number(requestId) },
    attributes: APPROVAL_ATTRIBUTES,
    lock: options.transaction?.LOCK.UPDATE,
    order: [["department", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Fetches immutable audit trail entries from event_log + event for a request and its visible approvals.
 */
export async function findActivityLogsForDeactiveRequest(
  requestId,
  approvalIds = [],
  options = {}
) {
  if (!model.eventLogModel || typeof model.eventLogModel.findAll !== "function") {
    return [];
  }

  const entityFilters = [
    {
      entity: "student_deactive_requests",
      entityId: String(requestId),
    },
  ];

  if (approvalIds.length > 0) {
    entityFilters.push({
      entity: "student_deactive_request_approvals",
      entityId: { [Op.in]: approvalIds.map((id) => String(id)) },
    });
  }

  if (Array.isArray(options.penaltyIds) && options.penaltyIds.length > 0) {
    entityFilters.push({
      entity: "student_penalties",
      entityId: { [Op.in]: options.penaltyIds.map((id) => String(id)) },
    });
  }

  if (options.settlementId != null) {
    entityFilters.push({
      entity: "student_deactive_finance_settlements",
      entityId: String(options.settlementId),
    });
  }

  return scoped(model.eventLogModel).findAll({
    where: { [Op.or]: entityFilters },
    attributes: [
      "eventLogId",
      "eventId",
      "entity",
      "entityId",
      "action",
      "oldData",
      "newData",
      "createdAt",
    ],
    include: [
      {
        model: model.eventModel,
        as: "event",
        attributes: ["eventId", "eventType", "status", "userId", "createdAt"],
        required: false,
        include: [userInclude("user")],
      },
    ],
    order: [["createdAt", "ASC"], ["eventLogId", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Updates a department approval row within an active transaction.
 */
export async function updateApprovalRowById(approvalId, patchData, options = {}) {
  return scoped(model.studentDeactiveRequestApprovalModel).update(patchData, {
    where: { id: Number(approvalId) },
    transaction: options.transaction,
  });
}

/**
 * Updates parent student_deactive_requests row within an active transaction.
 */
export async function updateDeactiveRequestById(requestId, patchData, options = {}) {
  return scoped(model.studentDeactiveRequestModel).update(patchData, {
    where: { id: Number(requestId) },
    transaction: options.transaction,
  });
}

/**
 * Applies finalized deactivation status fields to the student record.
 */
export async function applyStudentDeactivationStatus(studentId, patchData, options = {}) {
  return scoped(model.studentModel, { scopeConfig: { academicYear: false } }).update(
    patchData,
    {
      where: { studentId: Number(studentId) },
      transaction: options.transaction,
    }
  );
}

// ─── Student Penalties Repository Helpers ─────────────────────────────────────

const PENALTY_ATTRIBUTES = [
  "id",
  "penaltyRef",
  "universityId",
  "instituteId",
  "campusId",
  "studentId",
  "studentDeactiveRequestId",
  "approvalId",
  "libraryBookIssueInventoryItemId",
  "inventoryId",
  "department",
  "penaltyType",
  "proposedAmount",
  "approvedAmount",
  "reason",
  "supportingEvidence",
  "status",
  "proposedBy",
  "proposedAt",
  "decidedBy",
  "decidedAt",
  "decisionRemarks",
  "createdBy",
  "updatedBy",
  "createdAt",
  "updatedAt",
];

function penaltyIncludes() {
  const includes = [userInclude("proposer"), userInclude("decider")];
  if (
    model.libraryBookIssueInventoryItemModel &&
    typeof model.libraryBookIssueInventoryItemModel.findAll === "function"
  ) {
    includes.push({
      model: model.libraryBookIssueInventoryItemModel,
      as: "libraryIssueItem",
      attributes: [
        "libraryBookIssueInventoryItemId",
        "libraryIssueBookTransactionId",
        "inventoryId",
        "returnCondition",
      ],
      required: false,
      include: [
        {
          model: model.libraryBookInventoryModel,
          as: "inventory",
          attributes: ["inventoryId", "accessionNumber", "libraryBookId", "status"],
          required: false,
          include: [
            {
              model: model.libraryBookModel,
              as: "bookDetails",
              attributes: ["libraryBookId", "title", "isbn"],
              required: false,
            },
          ],
        },
      ],
    });
  }
  return includes;
}

export async function findPenaltiesByRequestId(requestId, options = {}) {
  if (!model.studentPenaltyModel || typeof model.studentPenaltyModel.findAll !== "function") {
    return [];
  }

  return scoped(model.studentPenaltyModel).findAll({
    where: { studentDeactiveRequestId: Number(requestId) },
    attributes: PENALTY_ATTRIBUTES,
    include: penaltyIncludes(),
    order: [["id", "ASC"]],
    transaction: options.transaction,
  });
}

export async function findPenaltiesByRequestIds(requestIds = [], options = {}) {
  if (
    !requestIds.length ||
    !model.studentPenaltyModel ||
    typeof model.studentPenaltyModel.findAll !== "function"
  ) {
    return [];
  }

  return scoped(model.studentPenaltyModel).findAll({
    where: { studentDeactiveRequestId: { [Op.in]: requestIds.map((id) => Number(id)) } },
    attributes: options.attributes || PENALTY_ATTRIBUTES,
    order: [["id", "ASC"]],
    transaction: options.transaction,
  });
}

export async function findPenaltyByIdForUpdate(penaltyId, requestId, options = {}) {
  if (!model.studentPenaltyModel || typeof model.studentPenaltyModel.findOne !== "function") {
    return null;
  }

  return scoped(model.studentPenaltyModel).findOne({
    where: {
      id: Number(penaltyId),
      studentDeactiveRequestId: Number(requestId),
    },
    attributes: PENALTY_ATTRIBUTES,
    lock: options.transaction?.LOCK.UPDATE,
    transaction: options.transaction,
  });
}

export async function findDuplicateActivePenalty(
  requestId,
  libraryBookIssueInventoryItemId,
  penaltyType,
  excludePenaltyId = null,
  options = {}
) {
  if (
    !libraryBookIssueInventoryItemId ||
    !model.studentPenaltyModel ||
    typeof model.studentPenaltyModel.findOne !== "function"
  ) {
    return null;
  }

  const where = {
    studentDeactiveRequestId: Number(requestId),
    libraryBookIssueInventoryItemId: Number(libraryBookIssueInventoryItemId),
    penaltyType,
    status: { [Op.in]: ["PENDING", "APPROVED"] },
  };
  if (excludePenaltyId != null) {
    where.id = { [Op.ne]: Number(excludePenaltyId) };
  }

  return scoped(model.studentPenaltyModel).findOne({
    where,
    attributes: ["id", "penaltyRef", "status"],
    transaction: options.transaction,
  });
}

export async function countPenaltiesForRequest(requestId, options = {}) {
  if (!model.studentPenaltyModel || typeof model.studentPenaltyModel.count !== "function") {
    return 0;
  }
  return scoped(model.studentPenaltyModel).count({
    where: { studentDeactiveRequestId: Number(requestId) },
    paranoid: false,
    transaction: options.transaction,
  });
}

export async function createStudentPenalty(data, options = {}) {
  const created = await scoped(model.studentPenaltyModel).create(data, {
    transaction: options.transaction,
  });
  return scoped(model.studentPenaltyModel).findOne({
    where: { id: created.id },
    attributes: PENALTY_ATTRIBUTES,
    include: penaltyIncludes(),
    transaction: options.transaction,
  });
}

export async function updateStudentPenaltyById(penaltyId, patchData, options = {}) {
  await scoped(model.studentPenaltyModel).update(patchData, {
    where: { id: Number(penaltyId) },
    transaction: options.transaction,
  });
  return scoped(model.studentPenaltyModel).findOne({
    where: { id: Number(penaltyId) },
    attributes: PENALTY_ATTRIBUTES,
    include: penaltyIncludes(),
    transaction: options.transaction,
  });
}

// ─── Finance Settlement & Adjustment Lines Helpers ────────────────────────────

const SETTLEMENT_ATTRIBUTES = [
  "id",
  "studentDeactiveRequestId",
  "approvalId",
  "universityId",
  "instituteId",
  "campusId",
  "studentId",
  "workflowStage",
  "maxStage",
  "reviewStarted",
  "invoicesReconciled",
  "releaseDeposit",
  "futureBillingReviewed",
  "finalDemandCollected",
  "finalDemandInvoiceId",
  "feePolicyId",
  "postedInvoicesTotal",
  "paymentsReceivedTotal",
  "feeAdjustmentsTotal",
  "approvedPenaltiesTotal",
  "revisedLiabilityTotal",
  "refundableDepositHeld",
  "depositReleasedAmount",
  "depositOffsetAmount",
  "settlementOutcome",
  "netAmount",
  "executionStatus",
  "paymentReference",
  "refundVoucherNo",
  "refundPaymentDate",
  "submittedBy",
  "submittedAt",
  "refundRecordedBy",
  "refundRecordedAt",
  "createdBy",
  "updatedBy",
  "createdAt",
  "updatedAt",
];

export async function findFinanceSettlementByRequestId(requestId, options = {}) {
  if (
    !model.studentDeactiveFinanceSettlementModel ||
    typeof model.studentDeactiveFinanceSettlementModel.findOne !== "function"
  ) {
    return null;
  }

  return scoped(model.studentDeactiveFinanceSettlementModel).findOne({
    where: { studentDeactiveRequestId: Number(requestId) },
    attributes: SETTLEMENT_ATTRIBUTES,
    include: [
      userInclude("submitter"),
      userInclude("refundRecorder"),
    ],
    ...(options.lock ? { lock: options.transaction?.LOCK.UPDATE } : {}),
    transaction: options.transaction,
  });
}

export async function findFinanceSettlementsByRequestIds(requestIds = [], options = {}) {
  if (
    !requestIds.length ||
    !model.studentDeactiveFinanceSettlementModel ||
    typeof model.studentDeactiveFinanceSettlementModel.findAll !== "function"
  ) {
    return [];
  }

  return scoped(model.studentDeactiveFinanceSettlementModel).findAll({
    where: { studentDeactiveRequestId: { [Op.in]: requestIds.map((id) => Number(id)) } },
    attributes: options.attributes || SETTLEMENT_ATTRIBUTES,
    transaction: options.transaction,
  });
}

export async function upsertFinanceSettlement(
  requestId,
  approvalId,
  createDefaults,
  patchData,
  options = {}
) {
  if (
    !model.studentDeactiveFinanceSettlementModel ||
    typeof model.studentDeactiveFinanceSettlementModel.findOne !== "function"
  ) {
    return null;
  }

  const existing = await scoped(model.studentDeactiveFinanceSettlementModel).findOne({
    where: { studentDeactiveRequestId: Number(requestId) },
    attributes: SETTLEMENT_ATTRIBUTES,
    lock: options.transaction?.LOCK.UPDATE,
    transaction: options.transaction,
  });

  if (existing) {
    await scoped(model.studentDeactiveFinanceSettlementModel).update(patchData, {
      where: { id: existing.id },
      transaction: options.transaction,
    });
    return findFinanceSettlementByRequestId(requestId, options);
  }

  const created = await scoped(model.studentDeactiveFinanceSettlementModel).create(
    {
      studentDeactiveRequestId: Number(requestId),
      approvalId: Number(approvalId),
      ...createDefaults,
      ...patchData,
    },
    { transaction: options.transaction }
  );
  return findFinanceSettlementByRequestId(created.studentDeactiveRequestId, options);
}

export async function findSettlementByPaymentReference(
  universityId,
  paymentReference,
  excludeRequestId = null,
  options = {}
) {
  if (
    !paymentReference ||
    !model.studentDeactiveFinanceSettlementModel ||
    typeof model.studentDeactiveFinanceSettlementModel.findOne !== "function"
  ) {
    return null;
  }

  const where = {
    universityId: Number(universityId),
    paymentReference: String(paymentReference).trim(),
  };
  if (excludeRequestId != null) {
    where.studentDeactiveRequestId = { [Op.ne]: Number(excludeRequestId) };
  }

  return scoped(model.studentDeactiveFinanceSettlementModel).findOne({
    where,
    attributes: ["id", "studentDeactiveRequestId", "paymentReference"],
    transaction: options.transaction,
  });
}

export async function replaceFinanceAdjustmentLines(
  financeSettlementId,
  requestId,
  lines = [],
  options = {}
) {
  if (
    !model.studentDeactiveFinanceAdjustmentLineModel ||
    typeof model.studentDeactiveFinanceAdjustmentLineModel.destroy !== "function"
  ) {
    return [];
  }

  await model.studentDeactiveFinanceAdjustmentLineModel.destroy({
    where: { financeSettlementId: Number(financeSettlementId) },
    transaction: options.transaction,
  });

  if (!lines.length) return [];

  return model.studentDeactiveFinanceAdjustmentLineModel.bulkCreate(
    lines.map((line) => ({
      ...line,
      financeSettlementId: Number(financeSettlementId),
      studentDeactiveRequestId: Number(requestId),
    })),
    { transaction: options.transaction, individualHooks: true }
  );
}

export async function findFinanceAdjustmentLines(financeSettlementId, options = {}) {
  if (
    !financeSettlementId ||
    !model.studentDeactiveFinanceAdjustmentLineModel ||
    typeof model.studentDeactiveFinanceAdjustmentLineModel.findAll !== "function"
  ) {
    return [];
  }

  return model.studentDeactiveFinanceAdjustmentLineModel.findAll({
    where: { financeSettlementId: Number(financeSettlementId) },
    order: [["id", "ASC"]],
    transaction: options.transaction,
  });
}

/**
 * Fetches attendance rows for a student within tenant scope (ignoring academic year so
 * cross-year attendance and rows with nullable academicYearId are still found).
 */
export async function findStudentAttendanceHistoryForLastDate(studentId, options = {}) {
  if (!model.attendanceModel || typeof model.attendanceModel.findAll !== "function") {
    return [];
  }

  const include = [];
  if (
    model.timeTableCellDateWiseModel &&
    typeof model.timeTableCellDateWiseModel.findAll === "function"
  ) {
    include.push({
      model: model.timeTableCellDateWiseModel,
      as: "timeTableCellDateWise",
      attributes: ["timeTableCellDateWiseId", "date"],
      required: false,
    });
  }

  return scoped(model.attendanceModel, { scopeConfig: { academicYear: false } }).findAll({
    where: { studentId: Number(studentId) },
    attributes: [
      "attendanceId",
      "studentId",
      "date",
      "attendanceStatus",
      "timeTableCellDateWiseId",
      "timeTableCellId",
      "classSectionTermId",
      "classSectionsId",
    ],
    include,
    order: [["date", "DESC"], ["attendanceId", "DESC"]],
    transaction: options.transaction,
  });
}

// ─── Demand Invoice & Settled Invoices Helpers ───────────────────────────────

export async function findStudentFeeInvoiceById(invoiceId, options = {}) {
  if (!invoiceId || !model.studentFeeInvoiceModel || typeof model.studentFeeInvoiceModel.findOne !== "function") {
    return null;
  }

  return scoped(model.studentFeeInvoiceModel).findOne({
    where: { studentFeeInvoiceId: Number(invoiceId) },
    attributes: [
      "studentFeeInvoiceId",
      "universityId",
      "instituteId",
      "campusId",
      "studentId",
      "feePlanItemId",
      "billingScheduleItemId",
      "studentDeactiveRequestId",
      "baseAmount",
      "discountAmount",
      "total",
      "createDate",
      "dueDate",
      "status",
      "isDemand",
      "paymentStatus",
      "paidAmount",
    ],
    include: [
      {
        model: model.studentFeeInvoiceItemsModel,
        as: "feeInvoiceItems",
        attributes: ["studentFeeInvoiceItemsId", "feeTypeId", "amount", "waiver", "isMainItem"],
        required: false,
        include: [
          {
            model: model.feeTypeCatalogModel,
            as: "feeTypeCatalog",
            attributes: ["feeTypeCatalogId", "name", "ledgerType", "refundable"],
            required: false,
          },
        ],
      },
    ],
    ...(options.lock ? { lock: options.transaction?.LOCK.UPDATE } : {}),
    transaction: options.transaction,
  });
}

export async function findOrCreateSettlementDemandFeeCatalog(
  universityId,
  instituteId,
  campusId = null,
  options = {}
) {
  if (!model.feeTypeCatalogModel || typeof model.feeTypeCatalogModel.findOne !== "function") {
    return null;
  }

  const preferredNames = [
    "Settlement Demand",
    "Final Settlement Demand",
    "Deactivation Demand",
    "Library Penalty",
    "Penalty",
  ];

  const existing = await scoped(model.feeTypeCatalogModel).findOne({
    where: {
      instituteId: Number(instituteId),
      name: { [Op.in]: preferredNames },
    },
    attributes: ["feeTypeCatalogId", "name", "ledgerType", "refundable", "feeTypeCategoryId"],
    order: [["feeTypeCatalogId", "ASC"]],
    transaction: options.transaction,
  });
  if (existing) return existing;

  let category = null;
  if (model.feeTypeCategoryModel && typeof model.feeTypeCategoryModel.findOne === "function") {
    category = await scoped(model.feeTypeCategoryModel).findOne({
      where: { universityId: Number(universityId) },
      attributes: ["feeTypeCategoryId", "name"],
      order: [["feeTypeCategoryId", "ASC"]],
      transaction: options.transaction,
    });
    if (!category && typeof model.feeTypeCategoryModel.create === "function") {
      category = await scoped(model.feeTypeCategoryModel).create(
        {
          universityId: Number(universityId),
          name: "Settlement & Recoveries",
          description: "System fee category for deactivation settlement demands",
        },
        { transaction: options.transaction }
      );
    }
  }

  const created = await scoped(model.feeTypeCatalogModel).create(
    {
      universityId: Number(universityId),
      instituteId: Number(instituteId),
      campusId: campusId ?? null,
      feeTypeCategoryId: category?.feeTypeCategoryId ?? 1,
      name: "Settlement Demand",
      code: "SETTLEMENT_DEMAND",
      description: "Consolidated student deactivation settlement & penalty demand",
      amount: 0,
      ledgerType: "Account Receivable",
      refundable: false,
    },
    { transaction: options.transaction }
  );

  return created;
}

export async function createDemandInvoiceWithItem(invoiceData, itemData, options = {}) {
  const createdInvoice = await scoped(model.studentFeeInvoiceModel).create(invoiceData, {
    transaction: options.transaction,
  });

  if (
    model.studentFeeInvoiceItemsModel &&
    typeof model.studentFeeInvoiceItemsModel.create === "function"
  ) {
    await scoped(model.studentFeeInvoiceItemsModel).create(
      {
        ...itemData,
        studentFeeInvoiceId: createdInvoice.studentFeeInvoiceId,
      },
      { transaction: options.transaction }
    );
  }

  return findStudentFeeInvoiceById(createdInvoice.studentFeeInvoiceId, {
    transaction: options.transaction,
  });
}

export async function markStudentOpenInvoicesSettled(studentId, requestId, options = {}) {
  if (!model.studentFeeInvoiceModel || typeof model.studentFeeInvoiceModel.update !== "function") {
    return [0];
  }

  return scoped(model.studentFeeInvoiceModel).update(
    {
      paymentStatus: "settled",
      studentDeactiveRequestId: Number(requestId),
    },
    {
      where: {
        studentId: Number(studentId),
        isDemand: false,
        status: "generated",
        paymentStatus: { [Op.in]: ["unpaid", "partial"] },
      },
      transaction: options.transaction,
    }
  );
}

export async function findLatestPaymentForInvoice(invoiceId, options = {}) {
  if (
    !invoiceId ||
    !model.paymentItemModel ||
    typeof model.paymentItemModel.findOne !== "function"
  ) {
    return null;
  }

  const item = await scoped(model.paymentItemModel).findOne({
    where: {
      referenceId: Number(invoiceId),
      referenceType: "STUDENT_FEE_INVOICE",
    },
    attributes: ["paymentItemId", "paymentId", "referenceId", "amount"],
    include: [
      {
        model: model.studentFeePaymentModel,
        as: "payment",
        attributes: [
          "studentFeePaymentId",
          "amount",
          "paymentMethod",
          "paymentDate",
          "referenceNumber",
          "transactionId",
        ],
        required: true,
        where: {
          paymentType: "INCOMING",
          ...buildScope(model.studentFeePaymentModel),
        },
      },
    ],
    order: [["paymentItemId", "DESC"]],
    transaction: options.transaction,
  });

  return item?.payment ?? null;
}

