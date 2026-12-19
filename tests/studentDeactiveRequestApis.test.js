import { jest } from "@jest/globals";
import express from "express";
import fileUpload from "express-fileupload";
import request from "supertest";

const requestsStore = [];
const approvalsStore = [];
const penaltiesStore = [];
const settlementsStore = [];
const adjustmentLinesStore = [];
let nextRequestId = 1;
let nextApprovalId = 1;
let nextPenaltyId = 1;
let nextSettlementId = 1;
let nextAdjustmentLineId = 1;
let nextReturnTxId = 1;
let nextInvoiceId = 950;
let nextInvoiceItemId = 50;
let nextPaymentId = 450;
let nextPaymentItemId = 850;
let nextFeeCatalogId = 500;
let nextFeeCategoryId = 50;

const createInitialStudents = () => ({
  42: {
    studentId: 42,
    universityId: 4,
    instituteId: 10,
    campusId: 2,
    batchId: 100,
    courseId: 5,
    sessionId: 8,
    firstName: "Aarav",
    middleName: null,
    lastName: "Sharma",
    scholarNumber: "STU-2026-0042",
    enrollNumber: "ENR-0042",
    admissionNumber: "ADM-0042",
    studentStatus: "active",
    cancelDate: null,
    cancelReason: null,
    generalRemark: null,
    admisssionDate: "2026-07-15",
    course: { courseId: 5, courseName: "B.Arch", courseCode: "BARCH" },
    batch: { batchId: 100, batch: 2026 },
  },
  99: {
    studentId: 99,
    universityId: 4,
    instituteId: 10,
    campusId: 2,
    batchId: 100,
    courseId: 5,
    sessionId: 8,
    firstName: "Riya",
    middleName: null,
    lastName: "Verma",
    scholarNumber: "STU-2026-0099",
    enrollNumber: "ENR-0099",
    admissionNumber: "ADM-0099",
    studentStatus: "Left Student",
    cancelDate: null,
    cancelReason: null,
    generalRemark: null,
    admisssionDate: "2026-07-15",
  },
});

let STUDENTS_DATA = createInitialStudents();

const createInitialIssuedBooks = () => [
  {
    inventoryId: 501,
    libraryBookId: 77,
    accessionNumber: "LIB-501",
    issueDate: "2026-11-01",
    dueDate: "2026-11-15",
    status: "issued",
    condition: "good",
    studentId: 42,
    universityId: 4,
    instituteId: 10,
    bookDetails: {
      libraryBookId: 77,
      title: "Architectural Structures",
      isbn: "978-0001",
      library: { libraryCreationId: 1, instituteId: 10 },
    },
    issuedTransactionItems: [
      {
        libraryBookIssueInventoryItemId: 301,
        libraryIssueBookTransactionId: 201,
        inventoryId: 501,
      },
    ],
  },
];

const createInitialIssueTransactions = () => [
  {
    libraryIssueBookTransactionId: 201,
    memberId: 42,
    memberType: "STUDENT",
    universityId: 4,
    instituteId: 10,
    issueDate: "2026-11-01",
    dueDate: "2026-11-15",
  },
];

const createInitialIssueItems = () => [
  {
    libraryBookIssueInventoryItemId: 301,
    libraryIssueBookTransactionId: 201,
    inventoryId: 501,
    libraryReturnBookTransactionId: null,
    returnCondition: null,
    returnRemarks: null,
  },
];

const createInitialInvoices = () => [
  {
    studentFeeInvoiceId: 901,
    studentId: 42,
    universityId: 4,
    instituteId: 10,
    campusId: 2,
    feePlanItemId: 12,
    billingScheduleItemId: 701,
    studentDeactiveRequestId: null,
    createDate: "2026-08-01",
    baseAmount: "100000.00",
    discountAmount: "0.00",
    total: "100000.00",
    paidAmount: "60000.00",
    dueDate: "2026-12-01",
    status: "generated",
    isDemand: false,
    paymentStatus: "partial",
    feePlanItem: { feePlanItemId: 12, name: "Semester 1 Fee", year: 1, term: 1 },
    feeInvoiceItems: [
      {
        studentFeeInvoiceItemsId: 1,
        studentFeeInvoiceId: 901,
        feeTypeId: 10,
        amount: "80000.00",
        waiver: "0.00",
        isMainItem: true,
        feeTypeCatalog: { feeTypeCatalogId: 10, name: "Tuition", refundable: false },
      },
      {
        studentFeeInvoiceItemsId: 2,
        studentFeeInvoiceId: 901,
        feeTypeId: 11,
        amount: "20000.00",
        waiver: "0.00",
        isMainItem: false,
        feeTypeCatalog: { feeTypeCatalogId: 11, name: "Caution Deposit", refundable: true },
      },
    ],
  },
];

const createInitialPayments = () => [
  {
    studentFeePaymentId: 401,
    paymentType: "INCOMING",
    payeeType: "STUDENT",
    payeeId: 42,
    universityId: 4,
    instituteId: 10,
    amount: "60000.00",
    paymentMethod: "bank_transfer",
    paymentDate: "2026-08-05",
    referenceNumber: "PAY-INIT-401",
    transactionId: "TX-401",
    receivedBy: "Accounts",
    remark: "Initial installment",
    paymentItems: [
      {
        paymentItemId: 801,
        paymentId: 401,
        referenceId: 901,
        referenceType: "STUDENT_FEE_INVOICE",
        amount: "60000.00",
      },
    ],
  },
];

const createInitialSchedules = () => [
  {
    billingScheduleItemId: 702,
    feePlanItemId: 12,
    name: "Semester 2 Installment",
    amount: "50000.00",
    plannedDate: "2027-01-15",
    status: "scheduled",
    feePlanItem: { feePlanItemId: 12, name: "Semester 2 Fee" },
  },
];

let LIVE_ISSUED_BOOKS = createInitialIssuedBooks();
let LIVE_ISSUE_TRANSACTIONS = createInitialIssueTransactions();
let LIVE_ISSUE_ITEMS = createInitialIssueItems();
let LIVE_RETURN_TRANSACTIONS = [];
let LIVE_INVOICES = createInitialInvoices();
let LIVE_PAYMENTS = createInitialPayments();
let LIVE_SCHEDULES = createInitialSchedules();
let LIVE_STUDENT_FEE_POLICIES = [];
let LIVE_BATCH_FEE_POLICIES = [];
let LIVE_ATTENDANCE_ROWS = [];
let LIVE_FEE_CATEGORIES = [];
let LIVE_FEE_CATALOGS = [];

const USERS_DATA = {
  1: { userId: 1, userName: "Admin User", email: "admin@univ.test", defaultRoleId: 15, universityId: 4, defaultInstituteId: 10 },
  2: { userId: 2, userName: "Librarian User", email: "lib@univ.test", defaultRoleId: 32, universityId: 4, defaultInstituteId: 10 },
  3: { userId: 3, userName: "Accountant User", email: "acc@univ.test", defaultRoleId: 33, universityId: 4, defaultInstituteId: 10 },
  4: { userId: 4, userName: "Teacher User", email: "teacher@univ.test", defaultRoleId: 31, universityId: 4, defaultInstituteId: 10 },
  5: { userId: 5, userName: "Lifecycle Officer", email: "lifecycle@univ.test", defaultRoleId: 50, universityId: 4, defaultInstituteId: 10 },
};

const ROLES_DATA = {
  15: { roleId: 15, role: "CLIENT_ADMIN", code: "SYS_CLIENT_ADMIN", scope: "UNIVERSITY" },
  32: { roleId: 32, role: "LIBRARIAN", code: "SYS_LIBRARIAN", scope: "INSTITUTE" },
  33: { roleId: 33, role: "ACCOUNTANT", code: "SYS_ACCOUNTANT", scope: "INSTITUTE" },
  31: { roleId: 31, role: "TEACHER", code: "SYS_TEACHER", scope: "MY" },
  50: { roleId: 50, role: "LIFECYCLE_OFFICER", code: null, scope: "INSTITUTE" },
};

const ROLE_PERMISSIONS_DATA = {
  15: [
    { permission: "STUDENT_LIST_EDIT" },
    { permission: "ADD_STUDENT" },
    { permission: "STUDENT_LIST" },
  ],
  32: [
    { permission: "BOOK_ISSUE" },
    { permission: "RETURN_BOOK" },
    { permission: "LIBRARY_CREATION" },
  ],
  33: [
    { permission: "FEES_INVOICE" },
    { permission: "STUDENT_FEE_PAYMENTS" },
    { permission: "FEES_PLAN" },
  ],
  31: [{ permission: "USER_APPLY_LEAVE" }],
  50: [
    { permission: "STATUS_CHANGE_REQUESTS_SIDEBAR" },
    { permission: "STATUS_CHANGE_REQUESTS_VIEW" },
    { permission: "STATUS_CHANGE_REQUESTS_CREATE" },
    { permission: "STATUS_CHANGE_REQUESTS_APPROVAL" },
    { permission: "STATUS_CHANGE_REQUESTS_PENALTY_DECISION" },
  ],
};

function wrapPlain(obj) {
  if (!obj) return null;
  return { ...obj, get: () => ({ ...obj }) };
}

function matchSimpleWhere(row, where = {}) {
  for (const sym of Object.getOwnPropertySymbols(where)) {
    const desc = sym.toString();
    if (desc.includes("or")) {
      const branches = where[sym] || [];
      if (!branches.some((branch) => matchSimpleWhere(row, branch))) {
        return false;
      }
    }
  }

  for (const [key, val] of Object.entries(where)) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const syms = Object.getOwnPropertySymbols(val);
      if (syms.length > 0) {
        const sym = syms[0];
        const desc = sym.toString();
        if (desc.includes("in") && !desc.includes("notIn")) {
          if (!val[sym].includes(row[key])) return false;
          continue;
        }
        if (desc.includes("notIn")) {
          if (val[sym].includes(row[key])) return false;
          continue;
        }
        if (desc.includes("ne")) {
          if (row[key] === val[sym]) return false;
          continue;
        }
        if (desc.includes("gte")) {
          if (row[key] == null || row[key] < val[sym]) return false;
          continue;
        }
      }
    }
    if (row[key] !== val) return false;
  }
  return true;
}

const mockTx = { LOCK: { UPDATE: "UPDATE" } };

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn(mockTx)),
  },
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: mockTx })),
}));

jest.unstable_mockModule("../utility/awsServices.js", () => ({
  uploadFile: jest.fn(async (file) => ({
    Location: `https://s3.example.test/${file.name}`,
    Key: `uploads/${file.name}`,
  })),
  getSignedFileUrl: jest.fn((key, fallback) =>
    key ? `https://signed.example.test/${key}` : fallback
  ),
}));

const mockStudentDeactiveRequestModel = {
  name: "student_deactive_requests",
  primaryKeyAttribute: "id",
  rawAttributes: {
    id: {},
    universityId: {},
    instituteId: {},
    campusId: {},
    studentId: {},
    overallStatus: {},
    actionType: {},
    effectiveDate: {},
    reason: {},
    toStatus: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  create: jest.fn(async (data) => {
    const rec = {
      id: nextRequestId++,
      overallStatus: "PENDING",
      impactAcknowledged: false,
      createdAt: new Date("2026-12-10T09:00:00Z"),
      updatedAt: new Date("2026-12-10T09:00:00Z"),
      ...data,
    };
    requestsStore.push(rec);
    return wrapPlain(rec);
  }),
  findOne: jest.fn(async ({ where } = {}) => {
    const found = requestsStore.find((r) => matchSimpleWhere(r, where));
    if (!found) return null;
    const approvals = approvalsStore
      .filter((a) => a.studentDeactiveRequestId === found.id)
      .map((a) => ({
        ...a,
        actionUser: a.actionBy ? USERS_DATA[a.actionBy] || null : null,
      }));
    return wrapPlain({
      ...found,
      student: STUDENTS_DATA[found.studentId] || null,
      requester: USERS_DATA[found.requestedBy] || null,
      approvals,
    });
  }),
  findAndCountAll: jest.fn(async ({ where, include = [], limit = 20, offset = 0 } = {}) => {
    const approvalInc = include.find((i) => i.as === "approvals");
    const filtered = requestsStore.filter((r) => {
      if (!matchSimpleWhere(r, where)) return false;
      if (approvalInc?.required && approvalInc.where) {
        const hasMatch = approvalsStore.some(
          (a) =>
            a.studentDeactiveRequestId === r.id &&
            matchSimpleWhere(a, approvalInc.where)
        );
        if (!hasMatch) return false;
      }
      return true;
    });
    const paged = filtered.slice(offset, offset + limit).map((r) =>
      wrapPlain({
        ...r,
        student: STUDENTS_DATA[r.studentId] || null,
        requester: USERS_DATA[r.requestedBy] || null,
      })
    );
    return { count: filtered.length, rows: paged };
  }),
  findAll: jest.fn(async ({ where, group } = {}) => {
    const filtered = requestsStore.filter((r) => matchSimpleWhere(r, where));
    if (group?.includes("overallStatus")) {
      const grouped = new Map();
      for (const row of filtered) {
        grouped.set(row.overallStatus, (grouped.get(row.overallStatus) || 0) + 1);
      }
      return [...grouped.entries()].map(([overallStatus, count]) => ({
        overallStatus,
        count,
      }));
    }
    return filtered.map(wrapPlain);
  }),
  update: jest.fn(async (data, { where } = {}) => {
    const matches = requestsStore.filter((r) => matchSimpleWhere(r, where));
    for (const row of matches) {
      Object.assign(row, data);
    }
    return [matches.length];
  }),
};

const mockStudentDeactiveRequestApprovalModel = {
  name: "student_deactive_request_approvals",
  primaryKeyAttribute: "id",
  rawAttributes: {
    id: {},
    studentDeactiveRequestId: {},
    universityId: {},
    instituteId: {},
    campusId: {},
    studentId: {},
    department: {},
    status: {},
    nocNumber: {},
    nocIssuedAt: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  bulkCreate: jest.fn(async (rows) => {
    const inserted = rows.map((row) => {
      const rec = {
        id: nextApprovalId++,
        status: "PENDING",
        pendingCount: 0,
        dueAmount: 0,
        refundableAmount: 0,
        nocNumber: null,
        nocIssuedAt: null,
        createdAt: new Date("2026-12-10T09:00:00Z"),
        updatedAt: new Date("2026-12-10T09:00:00Z"),
        ...row,
      };
      approvalsStore.push(rec);
      return wrapPlain(rec);
    });
    return inserted;
  }),
  findAndCountAll: jest.fn(async ({ where, include = [], limit = 20, offset = 0 } = {}) => {
    const reqInc = include.find((i) => i.as === "deactiveRequest");
    const filtered = approvalsStore.filter((a) => {
      if (!matchSimpleWhere(a, where)) return false;
      const reqRow = requestsStore.find((r) => r.id === a.studentDeactiveRequestId);
      if (!reqRow) return false;
      if (reqInc?.where && !matchSimpleWhere(reqRow, reqInc.where)) return false;
      return true;
    });

    const paged = filtered.slice(offset, offset + limit).map((a) => {
      const reqRow = requestsStore.find((r) => r.id === a.studentDeactiveRequestId);
      return wrapPlain({
        ...a,
        actionUser: a.actionBy ? USERS_DATA[a.actionBy] || null : null,
        deactiveRequest: {
          ...reqRow,
          student: STUDENTS_DATA[reqRow.studentId] || null,
          requester: USERS_DATA[reqRow.requestedBy] || null,
        },
      });
    });

    return { count: filtered.length, rows: paged };
  }),
  findAll: jest.fn(async ({ where, group, include = [] } = {}) => {
    const reqInc = include.find((i) => i.as === "deactiveRequest");
    const filtered = approvalsStore.filter((a) => {
      if (!matchSimpleWhere(a, where)) return false;
      if (reqInc?.required) {
        const reqRow = requestsStore.find((r) => r.id === a.studentDeactiveRequestId);
        if (!reqRow) return false;
        if (reqInc.where && !matchSimpleWhere(reqRow, reqInc.where)) return false;
      }
      return true;
    });

    if (group?.includes("student_deactive_request_approvals.status")) {
      const grouped = new Map();
      for (const row of filtered) {
        grouped.set(row.status, (grouped.get(row.status) || 0) + 1);
      }
      return [...grouped.entries()].map(([status, count]) => ({ status, count }));
    }

    return filtered.map((a) =>
      wrapPlain({
        ...a,
        actionUser: a.actionBy ? USERS_DATA[a.actionBy] || null : null,
      })
    );
  }),
  update: jest.fn(async (data, { where } = {}) => {
    const matches = approvalsStore.filter((a) => matchSimpleWhere(a, where));
    for (const row of matches) {
      Object.assign(row, data);
    }
    return [matches.length];
  }),
};

function enrichPenalty(p) {
  const issueItem = p.libraryBookIssueInventoryItemId
    ? LIVE_ISSUE_ITEMS.find(
        (it) => it.libraryBookIssueInventoryItemId === p.libraryBookIssueInventoryItemId
      )
    : null;
  const inv = issueItem
    ? LIVE_ISSUED_BOOKS.find((b) => b.inventoryId === issueItem.inventoryId)
    : null;
  return {
    ...p,
    proposer: p.proposedBy ? USERS_DATA[p.proposedBy] || null : null,
    decider: p.decidedBy ? USERS_DATA[p.decidedBy] || null : null,
    libraryIssueItem: issueItem
      ? {
          ...issueItem,
          inventory: inv
            ? {
                inventoryId: inv.inventoryId,
                accessionNumber: inv.accessionNumber,
                libraryBookId: inv.libraryBookId,
                status: inv.status,
                bookDetails: inv.bookDetails,
              }
            : null,
        }
      : null,
  };
}

const mockStudentPenaltyModel = {
  name: "student_penalties",
  primaryKeyAttribute: "id",
  rawAttributes: {
    id: {},
    studentDeactiveRequestId: {},
    approvalId: {},
    universityId: {},
    instituteId: {},
    campusId: {},
    studentId: {},
    status: {},
    libraryBookIssueInventoryItemId: {},
    penaltyType: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  create: jest.fn(async (data) => {
    const rec = {
      id: nextPenaltyId++,
      status: "PENDING",
      approvedAmount: null,
      decidedBy: null,
      decidedAt: null,
      decisionRemarks: null,
      createdAt: new Date("2026-12-10T10:00:00Z"),
      updatedAt: new Date("2026-12-10T10:00:00Z"),
      ...data,
    };
    penaltiesStore.push(rec);
    return wrapPlain(enrichPenalty(rec));
  }),
  findOne: jest.fn(async ({ where } = {}) => {
    const found = penaltiesStore.find((p) => matchSimpleWhere(p, where));
    return found ? wrapPlain(enrichPenalty(found)) : null;
  }),
  findAll: jest.fn(async ({ where } = {}) =>
    penaltiesStore
      .filter((p) => matchSimpleWhere(p, where))
      .map((p) => wrapPlain(enrichPenalty(p)))
  ),
  count: jest.fn(async ({ where } = {}) =>
    penaltiesStore.filter((p) => matchSimpleWhere(p, where)).length
  ),
  update: jest.fn(async (data, { where } = {}) => {
    const matches = penaltiesStore.filter((p) => matchSimpleWhere(p, where));
    for (const row of matches) {
      Object.assign(row, data);
    }
    return [matches.length];
  }),
};

const mockFinanceSettlementModel = {
  name: "student_deactive_finance_settlements",
  primaryKeyAttribute: "id",
  rawAttributes: {
    id: {},
    studentDeactiveRequestId: {},
    approvalId: {},
    universityId: {},
    instituteId: {},
    campusId: {},
    studentId: {},
    paymentReference: {},
    executionStatus: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  create: jest.fn(async (data) => {
    const rec = {
      id: nextSettlementId++,
      workflowStage: 0,
      maxStage: 0,
      reviewStarted: false,
      invoicesReconciled: false,
      releaseDeposit: true,
      futureBillingReviewed: false,
      finalDemandCollected: false,
      postedInvoicesTotal: 0,
      paymentsReceivedTotal: 0,
      feeAdjustmentsTotal: 0,
      approvedPenaltiesTotal: 0,
      revisedLiabilityTotal: 0,
      refundableDepositHeld: 0,
      depositReleasedAmount: 0,
      depositOffsetAmount: 0,
      settlementOutcome: "NIL",
      netAmount: 0,
      executionStatus: "PROVISIONAL",
      paymentReference: null,
      refundVoucherNo: null,
      refundPaymentDate: null,
      createdAt: new Date("2026-12-10T10:00:00Z"),
      updatedAt: new Date("2026-12-10T10:00:00Z"),
      ...data,
    };
    settlementsStore.push(rec);
    return wrapPlain(rec);
  }),
  findOne: jest.fn(async ({ where } = {}) => {
    const found = settlementsStore.find((s) => matchSimpleWhere(s, where));
    if (!found) return null;
    return wrapPlain({
      ...found,
      submitter: found.submittedBy ? USERS_DATA[found.submittedBy] || null : null,
      refundRecorder: found.refundRecordedBy ? USERS_DATA[found.refundRecordedBy] || null : null,
    });
  }),
  findAll: jest.fn(async ({ where } = {}) =>
    settlementsStore.filter((s) => matchSimpleWhere(s, where)).map(wrapPlain)
  ),
  update: jest.fn(async (data, { where } = {}) => {
    const matches = settlementsStore.filter((s) => matchSimpleWhere(s, where));
    for (const row of matches) {
      Object.assign(row, data);
    }
    return [matches.length];
  }),
};

const mockFinanceAdjustmentLineModel = {
  name: "student_deactive_finance_adjustment_lines",
  primaryKeyAttribute: "id",
  rawAttributes: {
    id: {},
    financeSettlementId: {},
    studentDeactiveRequestId: {},
  },
  scopeConfig: { university: false, institute: false, academicYear: false },
  destroy: jest.fn(async ({ where } = {}) => {
    let removed = 0;
    for (let i = adjustmentLinesStore.length - 1; i >= 0; i--) {
      if (matchSimpleWhere(adjustmentLinesStore[i], where)) {
        adjustmentLinesStore.splice(i, 1);
        removed += 1;
      }
    }
    return removed;
  }),
  bulkCreate: jest.fn(async (rows = []) => {
    const inserted = rows.map((row) => {
      const rec = { id: nextAdjustmentLineId++, ...row };
      adjustmentLinesStore.push(rec);
      return wrapPlain(rec);
    });
    return inserted;
  }),
  findAll: jest.fn(async ({ where } = {}) =>
    adjustmentLinesStore.filter((l) => matchSimpleWhere(l, where)).map(wrapPlain)
  ),
};

jest.unstable_mockModule("../models/index.js", () => ({
  studentDeactiveRequestModel: mockStudentDeactiveRequestModel,
  studentDeactiveRequestApprovalModel: mockStudentDeactiveRequestApprovalModel,
  studentPenaltyModel: mockStudentPenaltyModel,
  studentDeactiveFinanceSettlementModel: mockFinanceSettlementModel,
  studentDeactiveFinanceAdjustmentLineModel: mockFinanceAdjustmentLineModel,
  studentModel: {
    name: "students",
    primaryKeyAttribute: "studentId",
    rawAttributes: { studentId: {}, universityId: {}, instituteId: {}, campusId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findOne: jest.fn(async ({ where } = {}) => wrapPlain(STUDENTS_DATA[where?.studentId])),
    findAll: jest.fn(async () => []),
    update: jest.fn(async (data, { where } = {}) => {
      const target = STUDENTS_DATA[where?.studentId];
      if (!target) return [0];
      Object.assign(target, data);
      return [1];
    }),
  },
  courseModel: { name: "course" },
  batchModel: { name: "batch" },
  userModel: { name: "users" },
  timeTableCellDateWiseModel: {
    name: "time_table_cell_date_wise",
    findAll: jest.fn(async () => []),
  },
  attendanceModel: {
    name: "attendance",
    primaryKeyAttribute: "attendanceId",
    rawAttributes: {
      attendanceId: {},
      studentId: {},
      universityId: {},
      instituteId: {},
      academicYearId: {},
    },
    scopeConfig: { university: true, institute: true, academicYear: true },
    findAll: jest.fn(async ({ where } = {}) =>
      LIVE_ATTENDANCE_ROWS.filter((row) => matchSimpleWhere(row, where)).map(wrapPlain)
    ),
  },
  libraryBookInventoryModel: {
    name: "library_book_inventory",
    rawAttributes: { inventoryId: {}, studentId: {}, status: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    findAll: jest.fn(async ({ where = {} } = {}) => {
      return LIVE_ISSUED_BOOKS.filter((b) =>
        matchSimpleWhere(b, {
          ...(where?.studentId !== undefined ? { studentId: where.studentId } : {}),
          ...(where?.status !== undefined ? { status: where.status } : {}),
        })
      ).map(wrapPlain);
    }),
    findOne: jest.fn(async ({ where } = {}) => {
      const found = LIVE_ISSUED_BOOKS.find((b) => b.inventoryId === Number(where?.inventoryId));
      return found ? wrapPlain(found) : null;
    }),
    update: jest.fn(async (data, { where } = {}) => {
      const matches = LIVE_ISSUED_BOOKS.filter((b) => matchSimpleWhere(b, where));
      for (const row of matches) {
        Object.assign(row, data);
      }
      return [matches.length];
    }),
  },
  libraryIssueBookTransactionModel: {
    name: "library_issue_book_transaction",
    rawAttributes: { libraryIssueBookTransactionId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findOne: jest.fn(async ({ where } = {}) => {
      const found = LIVE_ISSUE_TRANSACTIONS.find((t) =>
        matchSimpleWhere(t, {
          ...(where?.libraryIssueBookTransactionId
            ? { libraryIssueBookTransactionId: where.libraryIssueBookTransactionId }
            : {}),
        })
      );
      return found ? wrapPlain(found) : null;
    }),
  },
  libraryBookIssueInventoryItemModel: {
    name: "library_book_issue_inventory_item",
    rawAttributes: {
      libraryBookIssueInventoryItemId: {},
      libraryIssueBookTransactionId: {},
      inventoryId: {},
      libraryReturnBookTransactionId: {},
    },
    scopeConfig: { university: false, institute: false, academicYear: false },
    findOne: jest.fn(async ({ where, include = [] } = {}) => {
      const found = LIVE_ISSUE_ITEMS.find((it) => matchSimpleWhere(it, where));
      if (!found) return null;
      const issueTx = LIVE_ISSUE_TRANSACTIONS.find(
        (t) => t.libraryIssueBookTransactionId === found.libraryIssueBookTransactionId
      );
      const txInc = include.find((i) => i.as === "issueBookTransaction");
      if (txInc?.where && issueTx) {
        if (
          txInc.where.memberId != null &&
          Number(issueTx.memberId) !== Number(txInc.where.memberId)
        ) {
          return null;
        }
      }
      const inv = LIVE_ISSUED_BOOKS.find((b) => b.inventoryId === found.inventoryId);
      return wrapPlain({
        ...found,
        issueBookTransaction: issueTx || null,
        inventory: inv || null,
      });
    }),
    findAll: jest.fn(async ({ where, include = [] } = {}) => {
      const txInc = include.find((i) => i.as === "issueBookTransaction");
      return LIVE_ISSUE_ITEMS.filter((it) => {
        if (!matchSimpleWhere(it, where)) return false;
        const issueTx = LIVE_ISSUE_TRANSACTIONS.find(
          (t) => t.libraryIssueBookTransactionId === it.libraryIssueBookTransactionId
        );
        if (!issueTx) return false;
        if (
          txInc?.where?.memberId != null &&
          Number(issueTx.memberId) !== Number(txInc.where.memberId)
        ) {
          return false;
        }
        return true;
      }).map((it) => {
        const issueTx = LIVE_ISSUE_TRANSACTIONS.find(
          (t) => t.libraryIssueBookTransactionId === it.libraryIssueBookTransactionId
        );
        const returnTx = it.libraryReturnBookTransactionId
          ? LIVE_RETURN_TRANSACTIONS.find(
              (r) => r.libraryReturnBookTransactionId === it.libraryReturnBookTransactionId
            )
          : null;
        const inv = LIVE_ISSUED_BOOKS.find((b) => b.inventoryId === it.inventoryId);
        return wrapPlain({
          ...it,
          issueBookTransaction: issueTx || null,
          returnBookTransaction: returnTx || null,
          inventory: inv || null,
        });
      });
    }),
    update: jest.fn(async (data, { where } = {}) => {
      const matches = LIVE_ISSUE_ITEMS.filter((it) => matchSimpleWhere(it, where));
      for (const row of matches) {
        Object.assign(row, { ...data, updatedAt: new Date() });
      }
      return [matches.length];
    }),
  },
  libraryReturnBookTransactionModel: {
    name: "library_return_book_transaction",
    rawAttributes: { libraryReturnBookTransactionId: {}, returnDate: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findOne: jest.fn(async ({ where } = {}) => {
      const found = LIVE_RETURN_TRANSACTIONS.find((r) => matchSimpleWhere(r, where));
      return found ? wrapPlain(found) : null;
    }),
    create: jest.fn(async (data) => {
      const rec = { libraryReturnBookTransactionId: nextReturnTxId++, ...data };
      LIVE_RETURN_TRANSACTIONS.push(rec);
      return wrapPlain(rec);
    }),
  },
  libraryBookModel: { name: "library_book" },
  libraryCreationModel: {
    name: "library_creation",
    rawAttributes: { libraryCreationId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
  },
  studentFeeInvoiceModel: {
    name: "student_fee_invoice",
    rawAttributes: {
      studentFeeInvoiceId: {},
      studentId: {},
      status: {},
      isDemand: {},
      paymentStatus: {},
      studentDeactiveRequestId: {},
      universityId: {},
      instituteId: {},
      campusId: {},
    },
    scopeConfig: { university: true, institute: true, academicYear: false },
    create: jest.fn(async (data) => {
      const rec = {
        studentFeeInvoiceId: nextInvoiceId++,
        isDemand: false,
        paidAmount: 0,
        paymentStatus: "unpaid",
        status: "generated",
        feeInvoiceItems: [],
        feePlanItem: null,
        ...data,
      };
      LIVE_INVOICES.push(rec);
      return wrapPlain(rec);
    }),
    findOne: jest.fn(async ({ where } = {}) => {
      const found = LIVE_INVOICES.find((inv) => matchSimpleWhere(inv, where));
      if (!found) return null;
      return wrapPlain({
        ...found,
        studentFeeInvoiceStudent: found.studentId ? STUDENTS_DATA[found.studentId] || null : null,
      });
    }),
    findAll: jest.fn(async ({ where = {}, group } = {}) => {
      const matched = LIVE_INVOICES.filter((inv) => matchSimpleWhere(inv, where));
      if (Array.isArray(group) && group.includes("paymentStatus")) {
        const counts = new Map();
        for (const inv of matched) {
          counts.set(inv.paymentStatus, (counts.get(inv.paymentStatus) || 0) + 1);
        }
        return [...counts.entries()].map(([paymentStatus, count]) => ({ paymentStatus, count }));
      }
      return matched.map(wrapPlain);
    }),
    findAndCountAll: jest.fn(async ({ where = {}, limit, offset } = {}) => {
      const matched = LIVE_INVOICES.filter((inv) => matchSimpleWhere(inv, where))
        .slice()
        .sort((a, b) => b.studentFeeInvoiceId - a.studentFeeInvoiceId);
      const sliced =
        limit != null ? matched.slice(offset || 0, (offset || 0) + limit) : matched;
      return {
        count: matched.length,
        rows: sliced.map((inv) =>
          wrapPlain({
            ...inv,
            studentFeeInvoiceStudent: inv.studentId ? STUDENTS_DATA[inv.studentId] || null : null,
          })
        ),
      };
    }),
    update: jest.fn(async (data, { where = {} } = {}) => {
      const matches = LIVE_INVOICES.filter((inv) => matchSimpleWhere(inv, where));
      for (const row of matches) {
        Object.assign(row, data);
      }
      return [matches.length];
    }),
  },
  studentFeePaymentModel: {
    name: "student_fee_payment",
    rawAttributes: {
      studentFeePaymentId: {},
      payeeId: {},
      payeeType: {},
      paymentType: {},
      transactionId: {},
      universityId: {},
      instituteId: {},
      campusId: {},
    },
    scopeConfig: { university: true, institute: true, academicYear: false },
    create: jest.fn(async (data) => {
      const rec = {
        studentFeePaymentId: nextPaymentId++,
        paymentItems: [],
        ...data,
      };
      LIVE_PAYMENTS.push(rec);
      return wrapPlain(rec);
    }),
    findOne: jest.fn(async ({ where = {} } = {}) => {
      const found = LIVE_PAYMENTS.find((p) => matchSimpleWhere(p, where));
      return found ? wrapPlain(found) : null;
    }),
    findAll: jest.fn(async ({ where = {} } = {}) => {
      const matched = LIVE_PAYMENTS.filter((p) => matchSimpleWhere(p, where));
      return matched.map(wrapPlain);
    }),
  },
  paymentItemModel: {
    name: "payment_item",
    rawAttributes: { paymentItemId: {}, paymentId: {}, referenceId: {}, referenceType: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    create: jest.fn(async (data) => {
      const rec = { paymentItemId: nextPaymentItemId++, ...data };
      const parent = LIVE_PAYMENTS.find((p) => p.studentFeePaymentId === rec.paymentId);
      if (parent) {
        parent.paymentItems = parent.paymentItems || [];
        parent.paymentItems.push(rec);
      }
      return wrapPlain(rec);
    }),
    findOne: jest.fn(async ({ where = {}, raw } = {}) => {
      const allItems = LIVE_PAYMENTS.flatMap((p) =>
        (p.paymentItems || []).map((it) => ({ ...it, payment: p }))
      );
      const matched = allItems.filter((it) => matchSimpleWhere(it, where));
      if (raw) {
        const sum = matched
          .filter((it) => it.payment?.paymentType === "INCOMING")
          .reduce((acc, it) => acc + Number(it.amount || 0), 0);
        return { paidAmount: sum };
      }
      const first = matched.sort((a, b) => b.paymentItemId - a.paymentItemId)[0];
      return first ? wrapPlain(first) : null;
    }),
    findAll: jest.fn(async ({ where = {}, group, raw } = {}) => {
      const allItems = LIVE_PAYMENTS.flatMap((p) =>
        (p.paymentItems || []).map((it) => ({ ...it, payment: p }))
      );
      const matched = allItems.filter((it) => matchSimpleWhere(it, where));
      if (raw && Array.isArray(group) && group.includes("referenceId")) {
        const totals = new Map();
        for (const it of matched) {
          if (it.payment?.paymentType !== "INCOMING") continue;
          const refId = Number(it.referenceId);
          totals.set(refId, (totals.get(refId) || 0) + Number(it.amount || 0));
        }
        return [...totals.entries()].map(([referenceId, paidAmount]) => ({
          referenceId,
          paidAmount,
        }));
      }
      return matched.map(wrapPlain);
    }),
  },
  feePlanItemModel: {
    name: "fee_plan_item",
    rawAttributes: { feePlanItemId: {}, batchId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
  },
  feePlanSubItemsModel: { name: "fee_plan_sub_items" },
  instituteModel: { name: "institute" },
  acedmicYearModel: { name: "acedmic_year" },
  sessionModel: { name: "session" },
  billingScheduleSubItemsModel: { name: "billing_schedule_sub_items" },
  feePlanModel: { name: "fee_plan" },
  feePolicyBatchesModelFull: { name: "fee_policy_batches" },
  studentFeeInvoiceItemsModel: {
    name: "student_fee_invoice_items",
    rawAttributes: { studentFeeInvoiceItemsId: {}, studentFeeInvoiceId: {}, feeTypeId: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    create: jest.fn(async (data) => {
      const catalog = LIVE_FEE_CATALOGS.find((c) => c.feeTypeCatalogId === data.feeTypeId) || {
        feeTypeCatalogId: data.feeTypeId,
        name: "Settlement Demand",
        ledgerType: "Account Receivable",
        refundable: false,
      };
      const rec = {
        studentFeeInvoiceItemsId: nextInvoiceItemId++,
        feeTypeCatalog: catalog,
        ...data,
      };
      const inv = LIVE_INVOICES.find((i) => i.studentFeeInvoiceId === rec.studentFeeInvoiceId);
      if (inv) {
        inv.feeInvoiceItems = inv.feeInvoiceItems || [];
        inv.feeInvoiceItems.push(rec);
      }
      return wrapPlain(rec);
    }),
  },
  feeTypeCategoryModel: {
    name: "fee_type_categories",
    rawAttributes: { feeTypeCategoryId: {}, universityId: {}, name: {} },
    scopeConfig: { university: true, institute: false, academicYear: false },
    findOne: jest.fn(async ({ where = {} } = {}) => {
      const found = LIVE_FEE_CATEGORIES.find((c) => matchSimpleWhere(c, where));
      return found ? wrapPlain(found) : null;
    }),
    create: jest.fn(async (data) => {
      const rec = { feeTypeCategoryId: nextFeeCategoryId++, ...data };
      LIVE_FEE_CATEGORIES.push(rec);
      return wrapPlain(rec);
    }),
  },
  feeTypeCatalogModel: {
    name: "fee_type_catalog",
    rawAttributes: { feeTypeCatalogId: {}, universityId: {}, instituteId: {}, campusId: {}, name: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findOne: jest.fn(async ({ where = {} } = {}) => {
      const found = LIVE_FEE_CATALOGS.find((c) => matchSimpleWhere(c, where));
      return found ? wrapPlain(found) : null;
    }),
    create: jest.fn(async (data) => {
      const rec = { feeTypeCatalogId: nextFeeCatalogId++, ...data };
      LIVE_FEE_CATALOGS.push(rec);
      return wrapPlain(rec);
    }),
  },
  billingScheduleItemsModel: {
    name: "billing_schedule_items",
    rawAttributes: { billingScheduleItemId: {}, status: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findAll: jest.fn(async ({ where } = {}) =>
      LIVE_SCHEDULES.filter((s) =>
        matchSimpleWhere(s, {
          ...(where?.status ? { status: where.status } : {}),
          ...(where?.billingScheduleItemId
            ? { billingScheduleItemId: where.billingScheduleItemId }
            : {}),
        })
      ).map(wrapPlain)
    ),
  },
  feePolicyModel: {
    name: "fee_policy",
    rawAttributes: { feePolicyId: {}, effect: {}, publishStatus: {}, isActive: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findAll: jest.fn(async ({ include = [] } = {}) => {
      if (include.some((i) => i.as === "policyStudents")) {
        return LIVE_STUDENT_FEE_POLICIES.map(wrapPlain);
      }
      if (include.some((i) => i.as === "policyBatches")) {
        return LIVE_BATCH_FEE_POLICIES.map(wrapPlain);
      }
      return [];
    }),
  },
  feePolicyComponentsModel: { name: "fee_policy_components" },
  feePolicyBatchesModel: { name: "fee_policy_batches", findAll: jest.fn(async () => []) },
  feePolicySlabsModel: { name: "fee_policy_slabs" },
  feePolicyStudentsModel: { name: "fee_policy_students", findAll: jest.fn(async () => []) },
  roleModel: {
    findByPk: jest.fn(async (id) => wrapPlain(ROLES_DATA[Number(id)])),
    findOne: jest.fn(async ({ where } = {}) => wrapPlain(ROLES_DATA[Number(where?.roleId)])),
  },
  rolePermissionsModel: {
    findAll: jest.fn(async ({ where } = {}) =>
      (ROLE_PERMISSIONS_DATA[Number(where?.roleId)] || []).map(wrapPlain)
    ),
  },
  userRolePermissionModel: {
    findAll: jest.fn(async ({ where } = {}) => {
      const u = USERS_DATA[Number(where?.userId)];
      if (!u || Number(where?.roleId) !== u.defaultRoleId) return [];
      return [wrapPlain({ resourceId: 10 })];
    }),
  },
  employeeModel: { findOne: jest.fn(async () => null) },
  userDepartmentPositionsModel: { findAll: jest.fn(async () => []) },
  departmentPositionsModel: {},
}));

const { requestContext } = await import("../utility/requestContext.js");

jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, res, next) => {
    const roleHeader = String(req.headers["x-test-role"] || "ADMIN").toUpperCase();
    const userByRole = {
      ADMIN: USERS_DATA[1],
      LIBRARIAN: USERS_DATA[2],
      ACCOUNTANT: USERS_DATA[3],
      TEACHER: USERS_DATA[4],
      LIFECYCLE_OFFICER: USERS_DATA[5],
    };
    const activeUser = userByRole[roleHeader];
    if (!activeUser) {
      return res.status(401).json({ success: false, message: "Invalid test role" });
    }
    const roleObj = ROLES_DATA[activeUser.defaultRoleId];
    req.user = {
      ...activeUser,
      defaultRole: roleObj.role,
      defaultRoleRef: roleObj,
      dataValues: {
        ...activeUser,
        defaultRole: roleObj.role,
        defaultRoleRef: roleObj,
      },
    };
    const store = {
      userId: activeUser.userId,
      universityId: activeUser.universityId,
      instituteId: activeUser.defaultInstituteId,
      campusId: 2,
      defaultRole: roleObj.role,
    };
    requestContext.run(store, () => next());
  },
}));

const { default: studentDeactiveRequestRoute } = await import(
  "../modules/student/routes/studentDeactiveRequestRoute.js"
);
const { default: studentFeeInvoiceRoute } = await import(
  "../modules/finance/routes/studentFeeInvoiceRoute.js"
);
const { default: studentFeePaymentRoute } = await import(
  "../modules/finance/routes/studentFeePaymentRoute.js"
);

const app = express();
app.use(fileUpload());
app.use(express.json());
app.use("/student-deactive-requests", studentDeactiveRequestRoute);
app.use("/studentFeeInvoice", studentFeeInvoiceRoute);
app.use("/studentFeePayment", studentFeePaymentRoute);

describe("Student Deactive Request APIs (Library, Finance 5-Tab & Refund Execution)", () => {
  beforeEach(() => {
    requestsStore.length = 0;
    approvalsStore.length = 0;
    penaltiesStore.length = 0;
    settlementsStore.length = 0;
    adjustmentLinesStore.length = 0;
    nextRequestId = 1;
    nextApprovalId = 1;
    nextPenaltyId = 1;
    nextSettlementId = 1;
    nextAdjustmentLineId = 1;
    nextReturnTxId = 1;
    nextInvoiceId = 950;
    nextInvoiceItemId = 50;
    nextPaymentId = 450;
    nextPaymentItemId = 850;
    nextFeeCatalogId = 500;
    nextFeeCategoryId = 50;
    STUDENTS_DATA = createInitialStudents();
    LIVE_ISSUED_BOOKS = createInitialIssuedBooks();
    LIVE_ISSUE_TRANSACTIONS = createInitialIssueTransactions();
    LIVE_ISSUE_ITEMS = createInitialIssueItems();
    LIVE_RETURN_TRANSACTIONS = [];
    LIVE_INVOICES = createInitialInvoices();
    LIVE_PAYMENTS = createInitialPayments();
    LIVE_SCHEDULES = createInitialSchedules();
    LIVE_STUDENT_FEE_POLICIES = [];
    LIVE_BATCH_FEE_POLICIES = [];
    LIVE_ATTENDANCE_ROWS = [];
    LIVE_FEE_CATEGORIES = [];
    LIVE_FEE_CATALOGS = [];
  });

  test("POST /student-deactive-requests creates 1 request + 2 approvals + initial settlement row", async () => {
    const res = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        requestDate: "2026-12-10",
        effectiveDate: "2026-12-15",
        referenceDateType: "LAST_ATTENDANCE_DATE",
        referenceDate: "2026-12-09",
        remarks: "Submitted withdrawal application",
        additionalDetails: {
          applicationReference: "WD-2026-101",
          receivingOfficer: "Registrar Office",
        },
        supportingDocuments: [{ fileName: "withdrawal.pdf", fileUrl: "https://s3.test/w.pdf" }],
        impactAcknowledged: true,
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(1);
    expect(res.body.data.clearanceRef).toBe("CLR-000001");
    expect(res.body.data.overallStatus).toBe("PENDING");
    expect(res.body.data.readyForFinalApproval).toBe(false);
    expect(res.body.data.student.studentStatus).toBe("under_deactive");
    expect(STUDENTS_DATA[42].studentStatus).toBe("under_deactive");
    expect(res.body.data.approvals).toHaveLength(2);
    expect(settlementsStore).toHaveLength(1);
    expect(settlementsStore[0].executionStatus).toBe("PROVISIONAL");

    const libApproval = res.body.data.approvals.find((a) => a.department === "LIBRARY");
    const finApproval = res.body.data.approvals.find((a) => a.department === "FINANCE");

    expect(libApproval.pendingCount).toBe(1);
    expect(libApproval.cycleSnapshotJson.books[0].libraryBookIssueInventoryItemId).toBe(301);
    expect(finApproval.dueAmount).toBe(40000);
    expect(finApproval.refundableAmount).toBe(12000);
  });

  test("POST /student-deactive-requests rejects duplicate open request (409), inactive student (400), and non-deactive toStatus (400)", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    const dupRes = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Duplicate attempt",
        effectiveDate: "2026-12-15",
      });
    expect(dupRes.statusCode).toBe(409);

    const inactiveRes = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 99,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Already left",
        effectiveDate: "2026-12-15",
      });
    expect(inactiveRes.statusCode).toBe(400);

    const activeTargetRes = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "active",
        reason: "Invalid",
        effectiveDate: "2026-12-15",
      });
    expect(activeTargetRes.statusCode).toBe(400);
  });

  test("GET /student-deactive-requests shows role-scoped queues with Library & Finance KPIs and sub-statuses", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    const libRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "LIBRARIAN");
    expect(libRes.statusCode).toBe(200);
    expect(libRes.body.data.viewerRole).toBe("LIBRARIAN");
    expect(libRes.body.data.libraryKpis).toEqual({
      pending: 1,
      onHold: 0,
      nocIssued: 0,
      total: 1,
    });

    const accRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "ACCOUNTANT");
    expect(accRes.statusCode).toBe(200);
    expect(accRes.body.data.viewerRole).toBe("ACCOUNTANT");
    expect(accRes.body.data.requests[0].financeSubStatus).toBe("Pending Review");
    expect(accRes.body.data.financeKpis.pendingReview).toBe(1);

    const teacherRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "TEACHER");
    expect(teacherRes.statusCode).toBe(403);
  });

  test("Library Clearance: centralized book return (GOOD/DAMAGED/LOST), penalty Add/Edit/Withdraw, Put on Hold, and Issue NOC", async () => {
    LIVE_ISSUED_BOOKS = [
      ...createInitialIssuedBooks(),
      {
        inventoryId: 502,
        libraryBookId: 78,
        accessionNumber: "LIB-502",
        issueDate: "2026-11-10",
        dueDate: "2026-12-30",
        status: "issued",
        condition: "good",
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        bookDetails: {
          libraryBookId: 78,
          title: "Building Construction",
          isbn: "978-0002",
          library: { libraryCreationId: 1, instituteId: 10 },
        },
        issuedTransactionItems: [
          {
            libraryBookIssueInventoryItemId: 302,
            libraryIssueBookTransactionId: 202,
            inventoryId: 502,
          },
        ],
      },
    ];
    LIVE_ISSUE_TRANSACTIONS = [
      ...createInitialIssueTransactions(),
      {
        libraryIssueBookTransactionId: 202,
        memberId: 42,
        memberType: "STUDENT",
        universityId: 4,
        instituteId: 10,
        issueDate: "2026-11-10",
        dueDate: "2026-12-30",
      },
    ];
    LIVE_ISSUE_ITEMS = [
      ...createInitialIssueItems(),
      {
        libraryBookIssueInventoryItemId: 302,
        libraryIssueBookTransactionId: 202,
        inventoryId: 502,
        libraryReturnBookTransactionId: null,
        returnCondition: null,
        returnRemarks: null,
      },
    ];

    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // 1. Fetch Library Clearance (showResolved=false)
    const libGet = await request(app)
      .get("/student-deactive-requests/1/library")
      .set("x-test-role", "LIBRARIAN")
      .expect(200);
    expect(libGet.body.data.bookMetrics.pendingBooks).toBe(2);
    expect(libGet.body.data.bookMetrics.overdueBooks).toBe(1);
    expect(libGet.body.data.clearance.canIssueNoc).toBe(false);

    // 2. Put on Hold requires remarks
    await request(app)
      .post("/student-deactive-requests/1/library/hold")
      .set("x-test-role", "LIBRARIAN")
      .send({})
      .expect(400);

    const holdRes = await request(app)
      .post("/student-deactive-requests/1/library/hold")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "Awaiting return of Architectural Structures" })
      .expect(200);
    expect(holdRes.body.data.myApproval.status).toBe("ON_HOLD");

    // 3. Issue NOC blocked while books still issued
    await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "Trying early NOC" })
      .expect(400);

    // 4. Return first book in GOOD condition -> main inventory becomes 'available'
    const retGood = await request(app)
      .post("/student-deactive-requests/1/library/books/return")
      .set("x-test-role", "LIBRARIAN")
      .send({
        libraryBookIssueInventoryItemId: 301,
        returnDate: "2026-12-12",
        returnCondition: "GOOD",
      })
      .expect(200);
    expect(retGood.body.data.bookMetrics.pendingBooks).toBe(1);
    expect(LIVE_ISSUED_BOOKS[0].status).toBe("available");
    expect(LIVE_ISSUED_BOOKS[0].studentId).toBeNull();

    // 5. Return second book as LOST with proposed penalty 1200 -> inventory becomes 'lost' & PN-001 created
    const retLost = await request(app)
      .post("/student-deactive-requests/1/library/books/return")
      .set("x-test-role", "LIBRARIAN")
      .send({
        libraryBookIssueInventoryItemId: 302,
        returnDate: "2026-12-12",
        returnCondition: "LOST",
        remarks: "Student misplaced copy",
        proposedPenaltyAmount: 1200,
      })
      .expect(200);
    expect(retLost.body.data.bookMetrics.pendingBooks).toBe(0);
    expect(retLost.body.data.bookMetrics.returnedBooks).toBe(2);
    expect(retLost.body.data.penalties).toHaveLength(1);
    expect(retLost.body.data.penalties[0].penaltyRef).toBe("PN-001");
    expect(retLost.body.data.penalties[0].proposedAmount).toBe(1200);
    expect(LIVE_ISSUED_BOOKS[1].status).toBe("lost");

    // 6. Duplicate Lost book penalty blocked (409)
    await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Lost book",
        libraryBookIssueInventoryItemId: 302,
        amount: 500,
        reason: "Duplicate attempt",
      })
      .expect(409);

    // 7. Add non-book penalty ('Damage to library property'), edit it, then withdraw it
    const addPropPen = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damage to library property",
        amount: 300,
        reason: "Chair damaged",
      })
      .expect(201);
    expect(addPropPen.body.data.penalties).toHaveLength(2);
    const propPenId = addPropPen.body.data.penalties[1].id;

    const editRes = await request(app)
      .patch(`/student-deactive-requests/1/library/penalties/${propPenId}`)
      .set("x-test-role", "LIBRARIAN")
      .send({ amount: 450, reason: "Chair + table damaged" })
      .expect(200);
    expect(editRes.body.data.penalties[1].proposedAmount).toBe(450);

    const withdrawRes = await request(app)
      .patch(`/student-deactive-requests/1/library/penalties/${propPenId}/withdraw`)
      .set("x-test-role", "LIBRARIAN")
      .expect(200);
    expect(withdrawRes.body.data.penalties).toHaveLength(1);

    // 8. Librarian issues NOC even while PN-001 is PENDING (Finance Tab 4 will decide PN-001)
    const nocRes = await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "Physical books resolved; lost book recovery forwarded" })
      .expect(200);
    expect(nocRes.body.data.myApproval.status).toBe("APPROVED");
    expect(nocRes.body.data.myApproval.nocNumber).toBe("NOC-LIB-000001");
    expect(nocRes.body.data.myApproval.dueAmount).toBe(1200);
  });

  test("Finance 5-Tab Workbench: read-only Fee Policy (50% refund), Tab 4 Penalty Modify+Approve with Audit, Issue NOC, Admin Finalize, and Record Refund Payment (RV-...)", async () => {
    // Student paid full 1,00,000 (80,000 Tuition + 20,000 Caution Deposit), and 50% Tuition refund policy applies
    LIVE_INVOICES = [
      {
        ...createInitialInvoices()[0],
        paidAmount: "100000.00",
        paymentStatus: "paid",
      },
    ];
    LIVE_PAYMENTS = [
      {
        ...createInitialPayments()[0],
        amount: "100000.00",
        paymentItems: [
          {
            paymentItemId: 801,
            paymentId: 401,
            referenceId: 901,
            referenceType: "STUDENT_FEE_INVOICE",
            amount: "100000.00",
          },
        ],
      },
    ];
    LIVE_STUDENT_FEE_POLICIES = [
      {
        feePolicyId: 55,
        policyName: "Withdrawal Tuition 50% Refund",
        description: "50% of Tuition Fee refunded on withdrawal",
        appliesTo: "selected_components",
        effect: "refund",
        calculationType: "percentage",
        percentageRate: "50.00",
        fixedAmount: null,
        maxCapAmount: null,
        publishStatus: "published",
        isActive: true,
        policyComponents: [{ feePolicyComponentId: 1, feePolicyId: 55, feeTypeCatalogId: 10 }],
        policySlabs: [],
      },
    ];
    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];

    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // Library adds 1500 penalty and issues NOC
    const penCreate = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Other",
        amount: 1500,
        reason: "Library locker key lost",
      })
      .expect(201);
    const penaltyId = penCreate.body.data.penalties[0].id;

    await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "All books clear" })
      .expect(200);

    // 1. Accountant opens Finance 5-Tab Workspace
    const finWs1 = await request(app)
      .get("/student-deactive-requests/1/finance")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(finWs1.body.data.workflowState.reviewStarted).toBe(true);
    expect(finWs1.body.data.financeSubStatus).toBe("Awaiting Departments"); // PN-001 still PENDING
    expect(finWs1.body.data.invoicesAndReceipts.raisedInvoices).toHaveLength(1);
    expect(finWs1.body.data.invoicesAndReceipts.paymentTransactions).toHaveLength(1);
    expect(finWs1.body.data.feeAdjustments.readOnly).toBe(true);
    expect(finWs1.body.data.feeAdjustments.appliedPolicy.policyName).toBe(
      "Withdrawal Tuition 50% Refund"
    );
    expect(finWs1.body.data.feeAdjustments.totalFeeAdjustment).toBe(40000); // 50% of 80,000 Tuition
    expect(finWs1.body.data.departmentalRecoveries.penalties[0].proposedAmount).toBe(1500);

    // 2. Finance cannot issue NOC while penalty is PENDING or checklist incomplete
    await request(app)
      .post("/student-deactive-requests/1/finance/issue-noc")
      .set("x-test-role", "ACCOUNTANT")
      .send({})
      .expect(400);

    // 3. Finance Tab 4 modifies penalty amount from 1500 -> 1000 without remarks (400), then with remarks (200)
    await request(app)
      .patch(`/student-deactive-requests/1/finance/penalties/${penaltyId}/decision`)
      .set("x-test-role", "ACCOUNTANT")
      .send({ decision: "APPROVED", approvedAmount: 1000 })
      .expect(400);

    const penApproveRes = await request(app)
      .patch(`/student-deactive-requests/1/finance/penalties/${penaltyId}/decision`)
      .set("x-test-role", "ACCOUNTANT")
      .send({
        decision: "APPROVED",
        approvedAmount: 1000,
        remarks: "Reduced from 1500 to 1000 per duplicate key cost",
      })
      .expect(200);

    const decidedPenalty = penApproveRes.body.data.departmentalRecoveries.penalties[0];
    expect(decidedPenalty.status).toBe("APPROVED");
    expect(decidedPenalty.proposedAmount).toBe(1500); // Original preserved for audit!
    expect(decidedPenalty.approvedAmount).toBe(1000);
    expect(decidedPenalty.decisionRemarks).toMatch(/Reduced from 1500 to 1000/);

    // Check updated Tab 5 Settlement Math:
    // Posted = 100,000 | Adjustment = 40,000 | Approved Penalty = 1,000 => Revised Liability = 61,000
    // Paid = 100,000 => Credit = 39,000 | Deposit Held = 20,000 (already inside 100,000 paid! Wait: total 100k = 80k tuition + 20k deposit)
    // Wait: let's check calc: 61,000 - 100,000 - 20,000 = -59,000 REFUNDABLE
    expect(penApproveRes.body.data.finalSettlement.reconciliation.revisedLiabilityTotal).toBe(61000);
    expect(penApproveRes.body.data.finalSettlement.reconciliation.settlementOutcome).toBe("REFUNDABLE");
    expect(penApproveRes.body.data.finalSettlement.reconciliation.netAmount).toBe(59000);

    // 4. Save progress checkboxes (Tab 2 & Tab 3)
    const progRes = await request(app)
      .patch("/student-deactive-requests/1/finance/progress")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        workflowStage: 4,
        invoicesReconciled: true,
        releaseDeposit: true,
        futureBillingReviewed: true,
      })
      .expect(200);
    expect(progRes.body.data.financeSubStatus).toBe("Ready for Settlement");
    expect(progRes.body.data.workflowState.canIssueNoc).toBe(true);

    // 5. Issue Financial NOC -> sets executionStatus = REFUND_PENDING
    const finNocRes = await request(app)
      .post("/student-deactive-requests/1/finance/issue-noc")
      .set("x-test-role", "ACCOUNTANT")
      .send({ remarks: "Settlement ready for refund payout" })
      .expect(200);
    expect(finNocRes.body.data.clearance.status).toBe("APPROVED");
    expect(finNocRes.body.data.clearance.nocNumber).toBe("NOC-FIN-000001");
    expect(finNocRes.body.data.workflowState.executionStatus).toBe("REFUND_PENDING");
    expect(adjustmentLinesStore.length).toBeGreaterThan(0);

    // 6. Record Refund Payment blocked BEFORE Admin final approval
    await request(app)
      .post("/student-deactive-requests/1/finance/refund-payment")
      .set("x-test-role", "ACCOUNTANT")
      .send({ paymentReference: "NEFT-REF-001", paymentDate: "2026-12-14" })
      .expect(400);

    // 7. Admin executes Final Decision -> Student deactivated!
    await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Deactivation approved" })
      .expect(200);
    expect(STUDENTS_DATA[42].studentStatus).toBe("deactive");

    // 8. Record Refund Payment succeeds after Final Decision, generates RV-000001, prevents future date or duplicate call
    await request(app)
      .post("/student-deactive-requests/1/finance/refund-payment")
      .set("x-test-role", "ACCOUNTANT")
      .send({ paymentReference: "NEFT-REF-001", paymentDate: "2099-01-01" })
      .expect(400);

    const refundRes = await request(app)
      .post("/student-deactive-requests/1/finance/refund-payment")
      .set("x-test-role", "ACCOUNTANT")
      .send({ paymentReference: "NEFT-REF-001", paymentDate: "2026-12-14" })
      .expect(200);
    expect(refundRes.body.data.workflowState.executionStatus).toBe("REFUND_PAID");
    expect(refundRes.body.data.workflowState.refundVoucherNo).toBe("RV-000001");
    expect(refundRes.body.data.refundVoucher.amount).toBe(59000);
    expect(refundRes.body.data.refundVoucher.paymentReference).toBe("NEFT-REF-001");

    // Duplicate record refund attempt rejected
    await request(app)
      .post("/student-deactive-requests/1/finance/refund-payment")
      .set("x-test-role", "ACCOUNTANT")
      .send({ paymentReference: "NEFT-REF-002", paymentDate: "2026-12-14" })
      .expect(400);
  });

  test("Demand Invoice Flow: multiple penalties + dues -> 1 consolidated is_demand invoice, 1-click payment + NOC, and old invoices marked settled", async () => {
    // Student 42 has Invoice #901: Tuition 80k + Caution Deposit 20k = 100k, paid 60k (partial, balance 40k; deposit paid 12k)
    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];

    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Leaving university",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // Library adds 2 penalties (1000 + 500 = 1500 total) and issues Library NOC
    const pen1 = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damage to library property",
        amount: 1000,
        reason: "Desk damaged",
      })
      .expect(201);

    const pen2 = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Other",
        amount: 500,
        reason: "ID card lost",
      })
      .expect(201);

    const penalty1Id = pen1.body.data.penalties[0].id;
    const penalty2Id = pen2.body.data.penalties[1].id;

    await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "All books returned" })
      .expect(200);

    // Accountant approves both penalties in Tab 4
    await request(app)
      .patch(`/student-deactive-requests/1/finance/penalties/${penalty1Id}/decision`)
      .set("x-test-role", "ACCOUNTANT")
      .send({ decision: "APPROVED" })
      .expect(200);

    await request(app)
      .patch(`/student-deactive-requests/1/finance/penalties/${penalty2Id}/decision`)
      .set("x-test-role", "ACCOUNTANT")
      .send({ decision: "APPROVED" })
      .expect(200);

    // Mark checklist complete in Tab 2 & 3 (releaseDeposit = true)
    // Net Recoverable = (100,000 + 1,500) - 60,000 - 12,000 (deposit) = 29,500
    const progRes = await request(app)
      .patch("/student-deactive-requests/1/finance/progress")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        workflowStage: 4,
        invoicesReconciled: true,
        futureBillingReviewed: true,
        releaseDeposit: true,
      })
      .expect(200);

    expect(progRes.body.data.finalSettlement.reconciliation.settlementOutcome).toBe("RECOVERABLE");
    expect(progRes.body.data.finalSettlement.reconciliation.netAmount).toBe(29500);
    expect(progRes.body.data.finalSettlement.canGenerateDemand).toBe(true);
    expect(progRes.body.data.finalSettlement.canRecordDemandPayment).toBe(false);

    // Generate 1 single consolidated demand invoice (covering both penalties + remaining fee balance)
    const demandRes = await request(app)
      .post("/student-deactive-requests/1/finance/generate-demand")
      .set("x-test-role", "ACCOUNTANT")
      .send({})
      .expect(201);

    const demandInv = demandRes.body.data.demandInvoice;
    expect(demandInv).toBeTruthy();
    expect(demandInv.isDemand).toBe(true);
    expect(demandInv.status).toBe("generated");
    expect(demandInv.paymentStatus).toBe("unpaid");
    expect(demandInv.total).toBe(29500);
    expect(demandInv.studentDeactiveRequestId).toBe(1);
    expect(demandRes.body.data.finalSettlement.canGenerateDemand).toBe(false);
    expect(demandRes.body.data.finalSettlement.canRecordDemandPayment).toBe(true);
    // Double-counting guard: postedInvoicesTotal stays 100,000 and netAmount stays 29,500
    expect(demandRes.body.data.finalSettlement.reconciliation.postedInvoicesTotal).toBe(100000);
    expect(demandRes.body.data.finalSettlement.reconciliation.netAmount).toBe(29500);

    // Duplicate demand generation blocked (409)
    await request(app)
      .post("/student-deactive-requests/1/finance/generate-demand")
      .set("x-test-role", "ACCOUNTANT")
      .send({})
      .expect(409);

    // Demand invoice appears in GET /studentFeeInvoice/all?isDemand=true
    const demandListRes = await request(app)
      .get("/studentFeeInvoice/all?isDemand=true")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(demandListRes.body.data.invoices).toHaveLength(1);
    expect(demandListRes.body.data.invoices[0].studentFeeInvoiceId).toBe(demandInv.studentFeeInvoiceId);
    expect(demandListRes.body.data.invoices[0].isDemand).toBe(true);

    // Issue NOC blocked before demand payment
    await request(app)
      .post("/student-deactive-requests/1/finance/issue-noc")
      .set("x-test-role", "ACCOUNTANT")
      .send({})
      .expect(400);

    // Single button click: records payment transaction, marks demand paid, settles old invoice #901, issues Financial NOC
    const payAndNocRes = await request(app)
      .post("/student-deactive-requests/1/finance/demand-payment")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        paymentMethod: "bank_transfer",
        paymentDate: "2026-12-16",
        paymentReference: "UTR-DEMAND-901",
      })
      .expect(200);

    expect(payAndNocRes.body.data.paymentTransaction).toMatchObject({
      amount: 29500,
      referenceNumber: "UTR-DEMAND-901",
    });
    expect(payAndNocRes.body.data.demandInvoice.paymentStatus).toBe("paid");
    expect(payAndNocRes.body.data.demandInvoice.paidAmount).toBe(29500);
    expect(payAndNocRes.body.data.clearance.status).toBe("APPROVED");
    expect(payAndNocRes.body.data.clearance.nocNumber).toBe("NOC-FIN-000001");
    expect(payAndNocRes.body.data.workflowState.executionStatus).toBe("PAYMENT_RECEIVED");

    // Pre-existing partial invoice #901 is now marked 'settled'
    const settledListRes = await request(app)
      .get("/studentFeeInvoice/all?status=settled")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(settledListRes.body.data.invoices).toHaveLength(1);
    expect(settledListRes.body.data.invoices[0].studentFeeInvoiceId).toBe(901);
    expect(settledListRes.body.data.invoices[0].paymentStatus).toBe("settled");
    expect(settledListRes.body.data.settledInvoicesCount).toBe(1);

    // Attempting to pay a settled invoice via regular payment endpoint is blocked (400)
    await request(app)
      .post("/studentFeePayment/payment/details")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        payeeId: 42,
        payeeType: "STUDENT",
        amount: "1000",
        paymentItems: [{ referenceId: 901, referenceType: "STUDENT_FEE_INVOICE", amount: "1000" }],
      })
      .expect(400);

    // Settled invoices are excluded from /studentFeePayment/payment/details outstanding list
    const payDetailsRes = await request(app)
      .get("/studentFeePayment/payment/details?studentId=42")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(payDetailsRes.body.data.invoices).toEqual([]);
    expect(payDetailsRes.body.data.outstandingAmount).toBe(0);

    // Admin Final Decision succeeds cleanly
    const finalRes = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Demand paid and old dues settled" })
      .expect(200);
    expect(finalRes.body.data.overallStatus).toBe("APPROVED");
    expect(STUDENTS_DATA[42].studentStatus).toBe("deactive");
  });

  test("External payment via POST /studentFeePayment/payment/details on is_demand invoice syncs settlement and enables issue-noc", async () => {
    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];
    // Fully paid base invoice (100k) + 2000 penalty -> net recoverable? Wait: 100k + 2k - 100k - 20k = -18k!
    // Use non-refundable Tuition (100k, paid 60k -> 40k balance due)
    LIVE_INVOICES = [
      {
        ...createInitialInvoices()[0],
        feeInvoiceItems: [
          {
            studentFeeInvoiceItemsId: 1,
            studentFeeInvoiceId: 901,
            feeTypeId: 10,
            amount: "100000.00",
            waiver: "0.00",
            isMainItem: true,
            feeTypeCatalog: { feeTypeCatalogId: 10, name: "Tuition", refundable: false },
          },
        ],
      },
    ];

    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Leaving",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "Clear" })
      .expect(200);

    const demandRes = await request(app)
      .post("/student-deactive-requests/1/finance/generate-demand")
      .set("x-test-role", "ACCOUNTANT")
      .send({ invoicesReconciled: true, futureBillingReviewed: true })
      .expect(201);
    const demandId = demandRes.body.data.demandInvoice.studentFeeInvoiceId;
    expect(demandRes.body.data.demandInvoice.total).toBe(40000);

    // Pay via regular /studentFeePayment/payment/details endpoint
    await request(app)
      .post("/studentFeePayment/payment/details")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        payeeId: 42,
        payeeType: "STUDENT",
        paymentMethod: "cash",
        paymentDate: "2026-12-16",
        referenceNumber: "CASH-EXT-40K",
        amount: "40000",
        paymentItems: [{ referenceId: demandId, referenceType: "STUDENT_FEE_INVOICE", amount: "40000" }],
      })
      .expect(201);

    // Workspace reflects demand paid & Ready for Settlement
    const wsAfterPay = await request(app)
      .get("/student-deactive-requests/1/finance")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(wsAfterPay.body.data.workflowState.finalDemandCollected).toBe(true);
    expect(wsAfterPay.body.data.workflowState.canIssueNoc).toBe(true);
    expect(wsAfterPay.body.data.finalSettlement.demandInvoice.paymentStatus).toBe("paid");

    // Issue Financial NOC succeeds and settles invoice #901
    const nocRes = await request(app)
      .post("/student-deactive-requests/1/finance/issue-noc")
      .set("x-test-role", "ACCOUNTANT")
      .send({ remarks: "NOC after external payment" })
      .expect(200);
    expect(nocRes.body.data.clearance.status).toBe("APPROVED");
    expect(LIVE_INVOICES.find((i) => i.studentFeeInvoiceId === 901).paymentStatus).toBe("settled");
  });

  test("GET /student-deactive-requests/:id and /single return role-scoped 4-tab review payloads", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        requestDate: "2026-12-10",
        effectiveDate: "2026-12-15",
        referenceDateType: "LAST_ATTENDANCE_DATE",
        referenceDate: "2026-12-09",
        remarks: "Submitted withdrawal form",
        additionalDetails: { applicationReference: "WD-2026-200" },
        supportingDocuments: [{ fileName: "form.pdf", fileUrl: "https://s3.test/f.pdf" }],
        impactAcknowledged: true,
      })
      .expect(201);

    await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damaged book",
        libraryBookIssueInventoryItemId: 301,
        amount: 500,
        reason: "Cover damaged",
      })
      .expect(201);

    const adminById = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "ADMIN");
    const adminSingle = await request(app)
      .get("/student-deactive-requests/single?id=1")
      .set("x-test-role", "ADMIN");

    expect(adminById.statusCode).toBe(200);
    expect(adminSingle.statusCode).toBe(200);
    expect(adminById.body.data.viewerRole).toBe("ADMIN");
    expect(adminById.body.data.financialReview.departmentPenalties[0].canDecide).toBe(true);
    expect(adminById.body.data.activityHistory.length).toBeGreaterThanOrEqual(2);

    // Return book and settle fees -> liveCheck reflects updates
    LIVE_ISSUED_BOOKS = [];
    LIVE_INVOICES = [
      {
        ...createInitialInvoices()[0],
        paidAmount: "100000.00",
        paymentStatus: "paid",
      },
    ];
    LIVE_SCHEDULES = [];

    await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "Books cleared" })
      .expect(200);

    const libReview = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "LIBRARIAN")
      .expect(200);
    expect(libReview.body.data.financialReview).toBeNull();
    expect(libReview.body.data.departmentalClearance.liveCheck.finance).toBeUndefined();

    const accReview = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(accReview.body.data.departmentalClearance.operationalReadiness.libraryStatus).toBe(
      "APPROVED"
    );
    expect(accReview.body.data.departmentalClearance.operationalReadiness.operationalCleared).toBe(
      false
    );
  });

  test("Issue #3: Blocks FINANCE APPROVED when unpaid dues exist, syncs dues on IN_PROGRESS, and blocks final approval if new invoice arises", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    LIVE_ISSUED_BOOKS = [];
    await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", remarks: "Books clear" })
      .expect(200);

    const finProgressRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "IN_PROGRESS", pendingCount: 0, dueAmount: 0, remarks: "Waiting on fee payment" });
    expect(finProgressRes.statusCode).toBe(200);
    expect(finProgressRes.body.data.myApproval.pendingCount).toBe(1);
    expect(finProgressRes.body.data.myApproval.dueAmount).toBe(40000);

    await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "APPROVED", dueAmount: 0, referenceNo: "FIN-FAKE" })
      .expect(400);

    LIVE_INVOICES = [
      {
        ...createInitialInvoices()[0],
        paidAmount: "100000.00",
        paymentStatus: "paid",
      },
    ];

    await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        status: "APPROVED",
        referenceNo: "FIN-REC-OK-99",
        remarks: "Dues paid and caution deposit reconciled",
      })
      .expect(200);

    // New invoice generated after Finance clearance blocks final approval
    LIVE_INVOICES = [
      ...LIVE_INVOICES,
      {
        studentFeeInvoiceId: 902,
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        campusId: 2,
        feePlanItemId: 13,
        billingScheduleItemId: 702,
        total: "5000.00",
        paidAmount: "0.00",
        dueDate: "2026-12-20",
        status: "generated",
        isDemand: false,
        paymentStatus: "unpaid",
        feePlanItem: { feePlanItemId: 13, name: "Hostel Fee" },
        feeInvoiceItems: [],
      },
    ];

    await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Should block due to new invoice" })
      .expect(400);

    LIVE_INVOICES[1].paidAmount = "5000.00";
    LIVE_INVOICES[1].paymentStatus = "paid";
    await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "All dues settled" })
      .expect(200);
    expect(STUDENTS_DATA[42].studentStatus).toBe("deactive");
  });

  test("Accepts deactivation action types defaulting to toStatus='deactive' and transitions active -> under_deactive -> deactive", async () => {
    const actionTypes = [
      "CANCEL_ADMISSION",
      "WITHDRAW",
      "DISCONTINUE",
      "TRANSFER_OUT",
      "ACADEMIC_BREAK",
      "SUSPEND",
      "TERMINATE",
      "RECORD_DEATH",
    ];

    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];
    LIVE_INVOICES = [];
    LIVE_PAYMENTS = [];

    for (let i = 0; i < actionTypes.length; i += 1) {
      STUDENTS_DATA[42].studentStatus = "active";
      const actionType = actionTypes[i];

      const createRes = await request(app)
        .post("/student-deactive-requests")
        .set("x-test-role", "ADMIN")
        .send({
          studentId: 42,
          actionType,
          reason: `Reason for ${actionType}`,
          effectiveDate: "2026-12-15",
          impactAcknowledged: true,
        })
        .expect(201);

      expect(createRes.body.data.toStatus).toBe("deactive");
      expect(STUDENTS_DATA[42].studentStatus).toBe("under_deactive");

      const requestId = createRes.body.data.id;
      await request(app)
        .patch(`/student-deactive-requests/${requestId}/approval`)
        .set("x-test-role", "LIBRARIAN")
        .send({ status: "APPROVED", remarks: "Cleared" })
        .expect(200);

      await request(app)
        .patch(`/student-deactive-requests/${requestId}/approval`)
        .set("x-test-role", "ACCOUNTANT")
        .send({ status: "APPROVED", remarks: "Cleared" })
        .expect(200);

      expect(STUDENTS_DATA[42].studentStatus).toBe("under_deactive");

      await request(app)
        .patch(`/student-deactive-requests/${requestId}/final-decision`)
        .set("x-test-role", "ADMIN")
        .send({ decision: "APPROVED", remarks: "Finalized" })
        .expect(200);
      expect(STUDENTS_DATA[42].studentStatus).toBe("deactive");
    }
  });

  test("under_deactive lifecycle: rejects removed/under_deactive toStatus, reverts on reject, and still finalizes legacy active PENDING rows to deactive", async () => {
    for (const invalidStatus of ["under_deactive", "Withdrawn", "Admission Cancelled"]) {
      await request(app)
        .post("/student-deactive-requests")
        .set("x-test-role", "ADMIN")
        .send({
          studentId: 42,
          actionType: "WITHDRAW",
          toStatus: invalidStatus,
          reason: "Invalid target status",
          effectiveDate: "2026-12-15",
        })
        .expect(400);
    }

    // Department rejection reverts under_deactive back to active
    const firstReq = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Attempt 1",
        effectiveDate: "2026-12-15",
      })
      .expect(201);
    expect(STUDENTS_DATA[42].studentStatus).toBe("under_deactive");

    await request(app)
      .patch(`/student-deactive-requests/${firstReq.body.data.id}/approval`)
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "REJECTED", remarks: "Student cancelled exit" })
      .expect(200);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    // Admin final-decision rejection also reverts under_deactive back to active
    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];
    LIVE_INVOICES = [];
    LIVE_PAYMENTS = [];

    const secondReq = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Attempt 2",
        effectiveDate: "2026-12-15",
      })
      .expect(201);
    expect(STUDENTS_DATA[42].studentStatus).toBe("under_deactive");

    await request(app)
      .patch(`/student-deactive-requests/${secondReq.body.data.id}/approval`)
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", remarks: "Cleared" })
      .expect(200);
    await request(app)
      .patch(`/student-deactive-requests/${secondReq.body.data.id}/approval`)
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "APPROVED", remarks: "Cleared" })
      .expect(200);
    await request(app)
      .patch(`/student-deactive-requests/${secondReq.body.data.id}/final-decision`)
      .set("x-test-role", "ADMIN")
      .send({ decision: "REJECTED", remarks: "Retained" })
      .expect(200);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    // Legacy PENDING request whose student is still active (e.g. untouched old pending rows with old toStatus) still finalizes to deactive
    const legacyReq = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Legacy flow",
        effectiveDate: "2026-12-15",
      })
      .expect(201);
    requestsStore[legacyReq.body.data.id - 1].toStatus = "Admission Cancelled";
    STUDENTS_DATA[42].studentStatus = "active";

    await request(app)
      .patch(`/student-deactive-requests/${legacyReq.body.data.id}/approval`)
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", remarks: "Cleared" })
      .expect(200);
    await request(app)
      .patch(`/student-deactive-requests/${legacyReq.body.data.id}/approval`)
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "APPROVED", remarks: "Cleared" })
      .expect(200);
    await request(app)
      .patch(`/student-deactive-requests/${legacyReq.body.data.id}/final-decision`)
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Approved legacy" })
      .expect(200);
    expect(STUDENTS_DATA[42].studentStatus).toBe("deactive");
  });

  test("GET /student-deactive-requests/student/:studentId/last-attendance returns last attended & marked dates", async () => {
    // Unauthorized teacher role blocked
    await request(app)
      .get("/student-deactive-requests/student/42/last-attendance")
      .set("x-test-role", "TEACHER")
      .expect(403);

    // Non-existent student returns 404
    await request(app)
      .get("/student-deactive-requests/student/999/last-attendance")
      .set("x-test-role", "ADMIN")
      .expect(404);

    // Empty attendance returns nulls and zero counts
    const emptyRes = await request(app)
      .get("/student-deactive-requests/student/42/last-attendance")
      .set("x-test-role", "ADMIN")
      .expect(200);

    expect(emptyRes.body.data).toMatchObject({
      studentId: 42,
      admissionDate: "2026-07-15",
      lastAttendanceDate: null,
      lastPresentDate: null,
      lastMarkedDate: null,
      referenceDateType: "LAST_ATTENDANCE_DATE",
      hasAttendanceRecords: false,
      lastAttendedRecord: null,
      lastMarkedRecord: null,
      summary: {
        totalMarkedRecords: 0,
        presentCount: 0,
        absentCount: 0,
        holidayCount: 0,
      },
    });

    // Populate mixed attendance history (Present, Medical Leave via fallback date, Absent, Holiday)
    LIVE_ATTENDANCE_ROWS = [
      {
        attendanceId: 101,
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        academicYearId: 1,
        date: "2026-11-18T00:00:00.000Z",
        attendanceStatus: "Present",
        timeTableCellDateWiseId: 11,
        timeTableCellId: 2,
        classSectionTermId: 5,
        classSectionsId: 3,
      },
      {
        attendanceId: 102,
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        academicYearId: null,
        date: null,
        attendanceStatus: "Medical Leave",
        timeTableCellDateWiseId: 12,
        timeTableCellId: 3,
        classSectionTermId: 5,
        classSectionsId: 3,
        timeTableCellDateWise: { timeTableCellDateWiseId: 12, date: "2026-11-20" },
      },
      {
        attendanceId: 103,
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        academicYearId: 1,
        date: "2026-11-25T00:00:00.000Z",
        attendanceStatus: "Absent",
        timeTableCellDateWiseId: 13,
        timeTableCellId: 4,
        classSectionTermId: 5,
        classSectionsId: 3,
      },
      {
        attendanceId: 104,
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        academicYearId: 1,
        date: "2026-11-26T00:00:00.000Z",
        attendanceStatus: "Holiday",
        timeTableCellDateWiseId: 14,
        timeTableCellId: 5,
        classSectionTermId: 5,
        classSectionsId: 3,
      },
    ];

    const populatedRes = await request(app)
      .get("/student-deactive-requests/student/42/last-attendance")
      .set("x-test-role", "LIFECYCLE_OFFICER")
      .expect(200);

    expect(populatedRes.body.message).toBe("Student last attendance fetched successfully");
    expect(populatedRes.body.data).toMatchObject({
      studentId: 42,
      admissionDate: "2026-07-15",
      lastAttendanceDate: "2026-11-20",
      lastPresentDate: "2026-11-20",
      lastMarkedDate: "2026-11-25",
      referenceDateType: "LAST_ATTENDANCE_DATE",
      hasAttendanceRecords: true,
      lastAttendedRecord: {
        attendanceId: 102,
        date: "2026-11-20",
        attendanceStatus: "Medical Leave",
        timeTableCellDateWiseId: 12,
      },
      lastMarkedRecord: {
        attendanceId: 103,
        date: "2026-11-25",
        attendanceStatus: "Absent",
        timeTableCellDateWiseId: 13,
      },
      summary: {
        totalMarkedRecords: 3,
        presentCount: 2,
        absentCount: 1,
        holidayCount: 1,
      },
    });
  });

  test("POST /student-deactive-requests & library penalty support multipart/form-data file uploads", async () => {
    const createRes = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .field("studentId", "42")
      .field("actionType", "ACADEMIC_BREAK")
      .field("toStatus", "deactive")
      .field("reason", "Medical grounds")
      .field("requestDate", "2026-12-15")
      .field("effectiveDate", "2026-12-15")
      .field("referenceDateType", "EXPECTED_RETURN_DATE")
      .field("referenceDate", "2026-12-30")
      .field("impactAcknowledged", "true")
      .field("additionalDetails", JSON.stringify({ affectedSemester: "Sem 4" }))
      .attach("supportingDocuments", Buffer.from("%PDF-1.4 test"), {
        filename: "medical-note.pdf",
        contentType: "application/pdf",
      });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.data.supportingDocuments).toEqual([
      {
        fileName: "medical-note.pdf",
        fileUrl: "https://signed.example.test/uploads/medical-note.pdf",
        s3Key: "uploads/medical-note.pdf",
      },
    ]);

    const penaltyRes = await request(app)
      .post(`/student-deactive-requests/${createRes.body.data.id}/library/penalties`)
      .set("x-test-role", "LIBRARIAN")
      .field("penaltyType", "Other")
      .field("amount", "250")
      .field("reason", "Library card replacement")
      .attach("supportingEvidence", Buffer.from("evidence"), {
        filename: "damage-photo.png",
        contentType: "image/png",
      });

    expect(penaltyRes.statusCode).toBe(201);
    expect(penaltyRes.body.data.penalties[0].supportingEvidence).toEqual([
      {
        fileName: "damage-photo.png",
        fileUrl: "https://signed.example.test/uploads/damage-photo.png",
        s3Key: "uploads/damage-photo.png",
      },
    ]);
  });

  test("GET /student-deactive-requests computes Accountant financeKpis across all pages and paginates financeSubStatus beyond limit 20", async () => {
    for (let i = 1; i <= 25; i += 1) {
      const studentId = 100 + i;
      STUDENTS_DATA[studentId] = {
        ...STUDENTS_DATA[42],
        studentId,
        firstName: `Student${i}`,
        lastName: "Test",
        scholarNumber: `STU-2026-${1000 + i}`,
        enrollNumber: `ENR-${1000 + i}`,
        admissionNumber: `ADM-${1000 + i}`,
      };

      const reqId = nextRequestId++;
      requestsStore.push({
        id: reqId,
        universityId: 4,
        instituteId: 10,
        campusId: 2,
        studentId,
        actionType: "WITHDRAW",
        fromStatus: "active",
        toStatus: "deactive",
        reason: `Reason ${i}`,
        requestDate: "2026-12-10",
        effectiveDate: "2026-12-15",
        overallStatus: "PENDING",
        impactAcknowledged: true,
        requestedBy: 1,
        createdAt: new Date("2026-12-10T09:00:00Z"),
        updatedAt: new Date("2026-12-10T09:00:00Z"),
      });

      const isNocIssued = i >= 24;
      const isReadyForSettlement = i === 23;
      const isAwaitingDepartments = i === 22;
      const libStatus = isReadyForSettlement || isNocIssued ? "APPROVED" : "PENDING";
      const finStatus = isNocIssued ? "APPROVED" : "PENDING";

      approvalsStore.push({
        id: nextApprovalId++,
        studentDeactiveRequestId: reqId,
        universityId: 4,
        instituteId: 10,
        campusId: 2,
        studentId,
        department: "LIBRARY",
        status: libStatus,
        pendingCount: 0,
        dueAmount: 0,
        refundableAmount: 0,
        nocNumber: libStatus === "APPROVED" ? `NOC-LIB-${String(reqId).padStart(6, "0")}` : null,
        nocIssuedAt: libStatus === "APPROVED" ? new Date("2026-12-11T10:00:00Z") : null,
        createdAt: new Date("2026-12-10T09:00:00Z"),
        updatedAt: new Date("2026-12-10T09:00:00Z"),
      });

      const finApprovalId = nextApprovalId++;
      approvalsStore.push({
        id: finApprovalId,
        studentDeactiveRequestId: reqId,
        universityId: 4,
        instituteId: 10,
        campusId: 2,
        studentId,
        department: "FINANCE",
        status: finStatus,
        pendingCount: 0,
        dueAmount: 0,
        refundableAmount: 0,
        nocNumber: finStatus === "APPROVED" ? `NOC-FIN-${String(reqId).padStart(6, "0")}` : null,
        nocIssuedAt: finStatus === "APPROVED" ? new Date("2026-12-12T10:00:00Z") : null,
        createdAt: new Date("2026-12-10T09:00:00Z"),
        updatedAt: new Date("2026-12-10T09:00:00Z"),
      });

      settlementsStore.push({
        id: nextSettlementId++,
        studentDeactiveRequestId: reqId,
        approvalId: finApprovalId,
        universityId: 4,
        instituteId: 10,
        campusId: 2,
        studentId,
        workflowStage: 0,
        maxStage: 0,
        reviewStarted: isAwaitingDepartments || isReadyForSettlement || isNocIssued,
        invoicesReconciled: isReadyForSettlement || isNocIssued,
        releaseDeposit: true,
        futureBillingReviewed: isReadyForSettlement || isNocIssued,
        finalDemandCollected: false,
        settlementOutcome: "NIL",
        netAmount: 0,
        executionStatus: isNocIssued ? "NIL_SETTLEMENT" : "PROVISIONAL",
        paymentReference: null,
        createdAt: new Date("2026-12-10T10:00:00Z"),
        updatedAt: new Date("2026-12-10T10:00:00Z"),
      });
    }

    const expectedKpis = {
      pendingReview: 21,
      awaitingDepartments: 1,
      readyForSettlement: 1,
      nocIssued: 2,
    };

    // Unfiltered page 1 should still compute KPIs across all 25 rows
    const page1Res = await request(app)
      .get("/student-deactive-requests?page=1&limit=20")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(page1Res.body.data.requests).toHaveLength(20);
    expect(page1Res.body.paginationData).toEqual({
      total: 25,
      page: 1,
      limit: 20,
      totalPages: 2,
    });
    expect(page1Res.body.data.financeKpis).toEqual(expectedKpis);

    // Filtering by NOC Issued finds rows 24-25 past page 1 and preserves full KPIs
    const nocRes = await request(app)
      .get("/student-deactive-requests?financeSubStatus=NOC%20Issued&page=1&limit=20")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(nocRes.body.data.requests).toHaveLength(2);
    expect(nocRes.body.data.requests.every((r) => r.financeSubStatus === "NOC Issued")).toBe(true);
    expect(nocRes.body.paginationData).toEqual({
      total: 2,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    expect(nocRes.body.data.financeKpis).toEqual(expectedKpis);

    // Filtering by Pending Review paginates accurately onto page 2
    const pendingPage2Res = await request(app)
      .get("/student-deactive-requests?financeSubStatus=Pending%20Review&page=2&limit=20")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(pendingPage2Res.body.data.requests).toHaveLength(1);
    expect(pendingPage2Res.body.data.requests[0].financeSubStatus).toBe("Pending Review");
    expect(pendingPage2Res.body.paginationData).toEqual({
      total: 21,
      page: 2,
      limit: 20,
      totalPages: 2,
    });
    expect(pendingPage2Res.body.data.financeKpis).toEqual(expectedKpis);

    // Non-matching sub-status returns empty list without zeroing KPIs
    const emptySubRes = await request(app)
      .get("/student-deactive-requests?financeSubStatus=On%20Hold&page=1&limit=20")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(emptySubRes.body.data.requests).toEqual([]);
    expect(emptySubRes.body.paginationData).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
    expect(emptySubRes.body.data.financeKpis).toEqual(expectedKpis);

    // Librarian KPI total remains unfiltered total when filtering by approvalStatus=PENDING
    const libFilteredRes = await request(app)
      .get("/student-deactive-requests?approvalStatus=PENDING&page=1&limit=20")
      .set("x-test-role", "LIBRARIAN")
      .expect(200);
    expect(libFilteredRes.body.paginationData.total).toBe(22);
    expect(libFilteredRes.body.data.libraryKpis).toEqual({
      pending: 22,
      onHold: 0,
      nocIssued: 3,
      total: 25,
    });
  });

  test("GET /student-deactive-requests and GET /:id always return live pendingCount & dueAmount rather than stale DB snapshots", async () => {
    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];
    LIVE_INVOICES = [];
    LIVE_PAYMENTS = [];

    // Submit with 0 books and 0 invoices -> DB approval rows store pendingCount = 0
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    expect(approvalsStore[0].pendingCount).toBe(0);
    expect(approvalsStore[1].pendingCount).toBe(0);

    // Mutate live books & live invoices directly after request creation (stale snapshot stays 0 in approvalsStore)
    LIVE_ISSUED_BOOKS = createInitialIssuedBooks();
    LIVE_ISSUE_ITEMS = createInitialIssueItems();
    LIVE_INVOICES = createInitialInvoices(); // 1 partial invoice, total 100k, paid 60k, balance 40k

    // Librarian list endpoint must show live pendingCount = 1
    const libList = await request(app)
      .get("/student-deactive-requests?page=1&limit=20")
      .set("x-test-role", "LIBRARIAN")
      .expect(200);
    expect(libList.body.data.requests[0].myApproval.pendingCount).toBe(1);
    expect(libList.body.data.requests[0].approvals[0].cycleSnapshotJson.books).toHaveLength(1);

    // Accountant list endpoint must show live pendingCount = 1 and live dueAmount = 40000
    const accList = await request(app)
      .get("/student-deactive-requests?page=1&limit=20")
      .set("x-test-role", "ACCOUNTANT")
      .expect(200);
    expect(accList.body.data.requests[0].myApproval.pendingCount).toBe(1);
    expect(accList.body.data.requests[0].myApproval.dueAmount).toBe(40000);

    // Admin list & review endpoints must show live pendingCount = 1 for both LIBRARY and FINANCE
    const adminList = await request(app)
      .get("/student-deactive-requests?page=1&limit=20")
      .set("x-test-role", "ADMIN")
      .expect(200);
    const adminLib = adminList.body.data.requests[0].approvals.find((a) => a.department === "LIBRARY");
    const adminFin = adminList.body.data.requests[0].approvals.find((a) => a.department === "FINANCE");
    expect(adminLib.pendingCount).toBe(1);
    expect(adminFin.pendingCount).toBe(1);
    expect(adminFin.dueAmount).toBe(40000);

    const reviewRes = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "ADMIN")
      .expect(200);
    const reviewLib = reviewRes.body.data.departmentalClearance.approvals.find(
      (a) => a.department === "LIBRARY"
    );
    const reviewFin = reviewRes.body.data.departmentalClearance.approvals.find(
      (a) => a.department === "FINANCE"
    );
    expect(reviewLib.pendingCount).toBe(1);
    expect(reviewFin.pendingCount).toBe(1);
    expect(reviewRes.body.data.financialReview.financeSettlement.pendingCount).toBe(1);
    expect(reviewRes.body.data.financialReview.financeSnapshot.pendingDueAmount).toBe(40000);

    // Pay the invoice externally and return the book externally -> live counts immediately drop to 0
    LIVE_ISSUED_BOOKS = [];
    LIVE_ISSUE_ITEMS = [];
    LIVE_INVOICES[0].paidAmount = "100000.00";
    LIVE_INVOICES[0].paymentStatus = "paid";

    const adminListCleared = await request(app)
      .get("/student-deactive-requests?page=1&limit=20")
      .set("x-test-role", "ADMIN")
      .expect(200);
    expect(
      adminListCleared.body.data.requests[0].approvals.find((a) => a.department === "LIBRARY")
        .pendingCount
    ).toBe(0);
    expect(
      adminListCleared.body.data.requests[0].approvals.find((a) => a.department === "FINANCE")
        .pendingCount
    ).toBe(0);
  });

  test("Add Library Penalty syncs book return & inventory status by penaltyType (Damaged/Lost close book; Overdue keeps issued)", async () => {
    LIVE_ISSUED_BOOKS = [
      ...createInitialIssuedBooks(),
      {
        inventoryId: 502,
        libraryBookId: 78,
        accessionNumber: "LIB-502",
        issueDate: "2026-11-10",
        dueDate: "2026-12-01",
        status: "issued",
        condition: "good",
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        bookDetails: {
          libraryBookId: 78,
          title: "Building Construction",
          isbn: "978-0002",
          library: { libraryCreationId: 1, instituteId: 10 },
        },
        issuedTransactionItems: [
          {
            libraryBookIssueInventoryItemId: 302,
            libraryIssueBookTransactionId: 202,
            inventoryId: 502,
          },
        ],
      },
      {
        inventoryId: 503,
        libraryBookId: 79,
        accessionNumber: "LIB-503",
        issueDate: "2026-11-12",
        dueDate: "2026-12-02",
        status: "issued",
        condition: "good",
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        bookDetails: {
          libraryBookId: 79,
          title: "Structural Steel",
          isbn: "978-0003",
          library: { libraryCreationId: 1, instituteId: 10 },
        },
        issuedTransactionItems: [
          {
            libraryBookIssueInventoryItemId: 303,
            libraryIssueBookTransactionId: 203,
            inventoryId: 503,
          },
        ],
      },
      {
        inventoryId: 504,
        libraryBookId: 80,
        accessionNumber: "LIB-504",
        issueDate: "2026-11-14",
        dueDate: "2026-12-03",
        status: "issued",
        condition: "good",
        studentId: 42,
        universityId: 4,
        instituteId: 10,
        bookDetails: {
          libraryBookId: 80,
          title: "Fluid Mechanics",
          isbn: "978-0004",
          library: { libraryCreationId: 1, instituteId: 10 },
        },
        issuedTransactionItems: [
          {
            libraryBookIssueInventoryItemId: 304,
            libraryIssueBookTransactionId: 204,
            inventoryId: 504,
          },
        ],
      },
    ];
    LIVE_ISSUE_TRANSACTIONS = [
      ...createInitialIssueTransactions(),
      {
        libraryIssueBookTransactionId: 202,
        memberId: 42,
        memberType: "STUDENT",
        universityId: 4,
        instituteId: 10,
        issueDate: "2026-11-10",
        dueDate: "2026-12-01",
      },
      {
        libraryIssueBookTransactionId: 203,
        memberId: 42,
        memberType: "STUDENT",
        universityId: 4,
        instituteId: 10,
        issueDate: "2026-11-12",
        dueDate: "2026-12-02",
      },
      {
        libraryIssueBookTransactionId: 204,
        memberId: 42,
        memberType: "STUDENT",
        universityId: 4,
        instituteId: 10,
        issueDate: "2026-11-14",
        dueDate: "2026-12-03",
      },
    ];
    LIVE_ISSUE_ITEMS = [
      ...createInitialIssueItems(),
      {
        libraryBookIssueInventoryItemId: 302,
        libraryIssueBookTransactionId: 202,
        inventoryId: 502,
        libraryReturnBookTransactionId: null,
        returnCondition: null,
        returnRemarks: null,
      },
      {
        libraryBookIssueInventoryItemId: 303,
        libraryIssueBookTransactionId: 203,
        inventoryId: 503,
        libraryReturnBookTransactionId: null,
        returnCondition: null,
        returnRemarks: null,
      },
      {
        libraryBookIssueInventoryItemId: 304,
        libraryIssueBookTransactionId: 204,
        inventoryId: 504,
        libraryReturnBookTransactionId: null,
        returnCondition: null,
        returnRemarks: null,
      },
    ];

    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Leaving university",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // 1. Overdue fine on book 301 keeps it issued / Pending (does NOT auto-return)
    const overdueRes = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Overdue fine",
        libraryBookIssueInventoryItemId: 301,
        amount: 150,
        reason: "Returned late",
      })
      .expect(201);
    expect(overdueRes.body.data.bookMetrics.pendingBooks).toBe(4);
    expect(LIVE_ISSUED_BOOKS[0].status).toBe("issued");
    expect(LIVE_ISSUED_BOOKS[0].studentId).toBe(42);
    expect(LIVE_ISSUE_ITEMS[0].libraryReturnBookTransactionId).toBeNull();

    // Also test editing an Overdue fine on book 302 into Lost book closes book 302 as LOST
    const overdueForEditRes = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Overdue fine",
        libraryBookIssueInventoryItemId: 302,
        amount: 200,
        reason: "Very overdue",
      })
      .expect(201);
    const overdueEditPenId = overdueForEditRes.body.data.penalties[1].id;
    const editedToLostRes = await request(app)
      .patch(`/student-deactive-requests/1/library/penalties/${overdueEditPenId}`)
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Lost book",
        returnDate: "2026-12-16",
        amount: 1200,
        reason: "Lost in hostel",
      })
      .expect(200);
    expect(editedToLostRes.body.data.bookMetrics.pendingBooks).toBe(3);
    expect(LIVE_ISSUED_BOOKS[1].status).toBe("lost");
    expect(LIVE_ISSUED_BOOKS[1].condition).toBe("lost");
    expect(LIVE_ISSUED_BOOKS[1].studentId).toBeNull();
    expect(LIVE_ISSUE_ITEMS[1].returnCondition).toBe("LOST");
    expect(editedToLostRes.body.data.books.find((b) => b.inventoryId === 502)).toMatchObject({
      status: "Lost",
      returnCondition: "LOST",
      inventoryStatus: "lost",
      returnDate: "2026-12-16",
    });

    // 2. Damaged book penalty on book 301 returns/closes it as DAMAGED & updates inventory to 'damaged'
    const damagedRes = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damaged book",
        libraryBookIssueInventoryItemId: 301,
        amount: 500,
        reason: "Water damaged pages",
      })
      .expect(201);
    expect(damagedRes.body.data.bookMetrics.pendingBooks).toBe(2);
    expect(damagedRes.body.data.bookMetrics.returnedBooks).toBe(2);
    expect(LIVE_ISSUED_BOOKS[0].status).toBe("damaged");
    expect(LIVE_ISSUED_BOOKS[0].condition).toBe("damaged");
    expect(LIVE_ISSUED_BOOKS[0].studentId).toBeNull();
    expect(LIVE_ISSUE_ITEMS[0].libraryReturnBookTransactionId).toBeTruthy();
    expect(LIVE_ISSUE_ITEMS[0].returnCondition).toBe("DAMAGED");
    expect(damagedRes.body.data.books.find((b) => b.inventoryId === 501)).toMatchObject({
      status: "Damaged",
      returnCondition: "DAMAGED",
      inventoryStatus: "damaged",
    });

    // Cannot edit a Damaged book penalty to Lost book or Overdue fine after closure (409)
    const damagedPenId = damagedRes.body.data.penalties[2].id;
    await request(app)
      .patch(`/student-deactive-requests/1/library/penalties/${damagedPenId}`)
      .set("x-test-role", "LIBRARIAN")
      .send({ penaltyType: "Lost book" })
      .expect(409);

    // Editing amount/reason on Damaged book penalty still succeeds (200)
    await request(app)
      .patch(`/student-deactive-requests/1/library/penalties/${damagedPenId}`)
      .set("x-test-role", "LIBRARIAN")
      .send({ amount: 650, reason: "Water + binding damage" })
      .expect(200);

    // 3. Cannot add Damaged book on book 302 already closed as LOST via edited penalty (409)
    await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damaged book",
        inventoryId: 502,
        amount: 200,
        reason: "Conflicting type",
      })
      .expect(409);

    // 4. Book 303 returned as GOOD cannot later be penalized as Damaged book (409)
    await request(app)
      .post("/student-deactive-requests/1/library/books/return")
      .set("x-test-role", "LIBRARIAN")
      .send({
        libraryBookIssueInventoryItemId: 303,
        returnDate: "2026-12-16",
        returnCondition: "GOOD",
      })
      .expect(200);
    await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damaged book",
        libraryBookIssueInventoryItemId: 303,
        amount: 300,
        reason: "Already returned good",
      })
      .expect(409);

    // 5. Book 304 returned as DAMAGED without penalty allows adding Damaged book penalty afterwards (201)
    await request(app)
      .post("/student-deactive-requests/1/library/books/return")
      .set("x-test-role", "LIBRARIAN")
      .send({
        libraryBookIssueInventoryItemId: 304,
        returnDate: "2026-12-16",
        returnCondition: "DAMAGED",
        remarks: "Torn cover",
      })
      .expect(200);
    const penAfterDamagedReturn = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Damaged book",
        libraryBookIssueInventoryItemId: 304,
        amount: 400,
        reason: "Cover replacement cost",
      })
      .expect(201);
    expect(penAfterDamagedReturn.body.data.bookMetrics.pendingBooks).toBe(0);
    expect(penAfterDamagedReturn.body.data.clearance.canIssueNoc).toBe(true);

    // Library NOC can now be issued immediately because all 4 books were resolved/returned
    const nocRes = await request(app)
      .post("/student-deactive-requests/1/library/issue-noc")
      .set("x-test-role", "LIBRARIAN")
      .send({ remarks: "All books returned or closed via penalty" })
      .expect(200);
    expect(nocRes.body.data.myApproval.status).toBe("APPROVED");
    expect(nocRes.body.data.myApproval.nocNumber).toBe("NOC-LIB-000001");
  });

  test("POST /:id/library/penalties with Lost book directly closes issued book as lost even when returnDate is omitted", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "deactive",
        reason: "Leaving university",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    const res = await request(app)
      .post("/student-deactive-requests/1/library/penalties")
      .set("x-test-role", "LIBRARIAN")
      .send({
        penaltyType: "Lost book",
        inventoryId: 501,
        amount: 950,
        reason: "Book misplaced permanently",
      })
      .expect(201);

    expect(res.body.data.bookMetrics.pendingBooks).toBe(0);
    expect(res.body.data.bookMetrics.returnedBooks).toBe(1);
    expect(res.body.data.clearance.canIssueNoc).toBe(true);
    expect(LIVE_ISSUED_BOOKS[0].status).toBe("lost");
    expect(LIVE_ISSUED_BOOKS[0].condition).toBe("lost");
    expect(LIVE_ISSUED_BOOKS[0].studentId).toBeNull();
    expect(LIVE_ISSUE_ITEMS[0].libraryReturnBookTransactionId).toBeTruthy();
    expect(LIVE_ISSUE_ITEMS[0].returnCondition).toBe("LOST");
    expect(res.body.data.books[0]).toMatchObject({
      inventoryId: 501,
      status: "Lost",
      returnCondition: "LOST",
      inventoryStatus: "lost",
    });
    expect(res.body.data.books[0].returnDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
