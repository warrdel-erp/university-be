import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const requestsStore = [];
const approvalsStore = [];
let nextRequestId = 1;
let nextApprovalId = 1;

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
    bookDetails: {
      libraryBookId: 77,
      title: "Architectural Structures",
      isbn: "978-0001",
    },
  },
];

const createInitialInvoices = () => [
  {
    studentFeeInvoiceId: 901,
    feePlanItemId: 12,
    billingScheduleItemId: 701,
    total: "100000.00",
    paidAmount: "60000.00",
    dueDate: "2026-12-01",
    status: "generated",
    paymentStatus: "partial",
    feePlanItem: { feePlanItemId: 12, name: "Semester 1 Fee" },
    feeInvoiceItems: [
      {
        studentFeeInvoiceItemsId: 1,
        feeTypeId: 10,
        amount: "80000.00",
        waiver: "0.00",
        isMainItem: true,
        feeTypeCatalog: { feeTypeCatalogId: 10, name: "Tuition", refundable: false },
      },
      {
        studentFeeInvoiceItemsId: 2,
        feeTypeId: 11,
        amount: "20000.00",
        waiver: "0.00",
        isMainItem: false,
        feeTypeCatalog: { feeTypeCatalogId: 11, name: "Caution Deposit", refundable: true },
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
let LIVE_INVOICES = createInitialInvoices();
let LIVE_SCHEDULES = createInitialSchedules();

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
  for (const [key, val] of Object.entries(where)) {
    if (typeof key === "symbol") continue;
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

jest.unstable_mockModule("../models/index.js", () => ({
  studentDeactiveRequestModel: mockStudentDeactiveRequestModel,
  studentDeactiveRequestApprovalModel: mockStudentDeactiveRequestApprovalModel,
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
  libraryBookInventoryModel: {
    name: "library_book_inventory",
    rawAttributes: { inventoryId: {}, studentId: {}, status: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    findAll: jest.fn(async ({ where } = {}) => {
      if (Number(where?.studentId) !== 42) return [];
      return LIVE_ISSUED_BOOKS.map(wrapPlain);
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
    rawAttributes: { studentFeeInvoiceId: {}, studentId: {}, status: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findAll: jest.fn(async ({ where } = {}) => {
      if (Number(where?.studentId) !== 42) return [];
      return LIVE_INVOICES.map(wrapPlain);
    }),
  },
  feePlanItemModel: {
    name: "fee_plan_item",
    rawAttributes: { feePlanItemId: {}, batchId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
  },
  studentFeeInvoiceItemsModel: { name: "student_fee_invoice_items" },
  feeTypeCatalogModel: { name: "fee_type_catalog" },
  billingScheduleItemsModel: {
    name: "billing_schedule_items",
    rawAttributes: { billingScheduleItemId: {}, status: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findAll: jest.fn(async () => LIVE_SCHEDULES.map(wrapPlain)),
  },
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

const app = express();
app.use(express.json());
app.use("/student-deactive-requests", studentDeactiveRequestRoute);

describe("Student Deactive Request APIs (POST & role-based GET)", () => {
  beforeEach(() => {
    requestsStore.length = 0;
    approvalsStore.length = 0;
    nextRequestId = 1;
    nextApprovalId = 1;
    STUDENTS_DATA = createInitialStudents();
    LIVE_ISSUED_BOOKS = createInitialIssuedBooks();
    LIVE_INVOICES = createInitialInvoices();
    LIVE_SCHEDULES = createInitialSchedules();
  });

  test("POST /student-deactive-requests creates 1 request + 2 department approvals with live snapshots", async () => {
    const res = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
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
    expect(res.body.data.fromStatus).toBe("active");
    expect(res.body.data.toStatus).toBe("Left Student");
    expect(res.body.data.overallStatus).toBe("PENDING");
    expect(res.body.data.readyForFinalApproval).toBe(false);
    expect(res.body.data.hasPendingPenalty).toBe(false);
    expect(res.body.data.studentStatusApplied).toBe(false);
    expect(res.body.data.approvals).toHaveLength(2);

    const libApproval = res.body.data.approvals.find((a) => a.department === "LIBRARY");
    const finApproval = res.body.data.approvals.find((a) => a.department === "FINANCE");

    expect(libApproval).toBeDefined();
    expect(libApproval.status).toBe("PENDING");
    expect(libApproval.pendingCount).toBe(1);
    expect(libApproval.cycleSnapshotJson.overdueBooksCount).toBe(1);
    expect(libApproval.cycleSnapshotJson.books[0].title).toBe("Architectural Structures");

    expect(finApproval).toBeDefined();
    expect(finApproval.status).toBe("PENDING");
    expect(finApproval.pendingCount).toBe(1);
    expect(finApproval.dueAmount).toBe(40000);
    expect(finApproval.refundableAmount).toBe(12000);
    expect(finApproval.cycleSnapshotJson.futureUnpostedCount).toBe(1);
    expect(finApproval.cycleSnapshotJson.futureUnpostedTotal).toBe(50000);
  });

  test("POST /student-deactive-requests rejects duplicate open request (409), inactive student (400), and active toStatus (400)", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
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
        toStatus: "Left Student",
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

  test("GET /student-deactive-requests shows only LIBRARY to LIBRARIAN, only FINANCE + operationalReadiness to ACCOUNTANT, and all to ADMIN", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // Librarian view
    const libRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "LIBRARIAN");
    expect(libRes.statusCode).toBe(200);
    expect(libRes.body.data.viewerRole).toBe("LIBRARIAN");
    expect(libRes.body.data.visibleDepartments).toEqual(["LIBRARY"]);
    expect(libRes.body.data.requests).toHaveLength(1);
    expect(libRes.body.data.requests[0].approvals).toHaveLength(1);
    expect(libRes.body.data.requests[0].approvals[0].department).toBe("LIBRARY");
    expect(libRes.body.data.requests[0].myApproval.department).toBe("LIBRARY");
    expect(libRes.body.data.requests[0].operationalReadiness).toBeUndefined();

    // Librarian cannot query FINANCE
    const libForbidden = await request(app)
      .get("/student-deactive-requests?department=FINANCE")
      .set("x-test-role", "LIBRARIAN");
    expect(libForbidden.statusCode).toBe(403);

    // Accountant view
    const accRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "ACCOUNTANT");
    expect(accRes.statusCode).toBe(200);
    expect(accRes.body.data.viewerRole).toBe("ACCOUNTANT");
    expect(accRes.body.data.visibleDepartments).toEqual(["FINANCE"]);
    expect(accRes.body.data.requests).toHaveLength(1);
    expect(accRes.body.data.requests[0].approvals).toHaveLength(1);
    expect(accRes.body.data.requests[0].approvals[0].department).toBe("FINANCE");
    expect(accRes.body.data.requests[0].myApproval.department).toBe("FINANCE");
    expect(accRes.body.data.requests[0].operationalReadiness).toEqual({
      libraryStatus: "PENDING",
      penaltyApprovalStatus: "NONE",
      approvedPenaltyTotal: 0,
      operationalCleared: false,
    });

    // Accountant cannot query LIBRARY
    const accForbidden = await request(app)
      .get("/student-deactive-requests?department=LIBRARY")
      .set("x-test-role", "ACCOUNTANT");
    expect(accForbidden.statusCode).toBe(403);

    // Admin view
    const adminRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "ADMIN");
    expect(adminRes.statusCode).toBe(200);
    expect(adminRes.body.data.viewerRole).toBe("ADMIN");
    expect(adminRes.body.data.visibleDepartments).toEqual(["LIBRARY", "FINANCE"]);
    expect(adminRes.body.data.requests).toHaveLength(1);
    expect(adminRes.body.data.requests[0].approvals).toHaveLength(2);
    expect(adminRes.body.data.requests[0].myApproval).toBeUndefined();
    expect(adminRes.body.data.requests[0].readyForFinalApproval).toBe(false);
    expect(adminRes.body.data.requests[0].hasPendingPenalty).toBe(false);
    expect(adminRes.body.data.requests[0].studentStatusApplied).toBe(false);
    expect(adminRes.body.data.counts.PENDING).toBe(1);

    // Unauthorized role blocked
    const teacherRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "TEACHER");
    expect(teacherRes.statusCode).toBe(403);
  });

  test("Enforces Finance-last clearance and Option B (ADMIN final-decision required before deactivating student)", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
        remarks: "Approved withdrawal form",
      })
      .expect(201);

    // 1. Cross-department blocked
    const crossDeptRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", department: "FINANCE" });
    expect(crossDeptRes.statusCode).toBe(403);

    // 2. Finance cannot APPROVE before Library approves (400), though IN_PROGRESS is allowed
    const finEarlyApproveRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "APPROVED", remarks: "Trying early finance clearance" });
    expect(finEarlyApproveRes.statusCode).toBe(400);
    expect(finEarlyApproveRes.body.message).toMatch(/LIBRARY/i);

    const finProgressRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "IN_PROGRESS", remarks: "Reviewing tuition ledger" });
    expect(finProgressRes.statusCode).toBe(200);
    expect(finProgressRes.body.data.myApproval.status).toBe("IN_PROGRESS");

    // 3. Librarian marks IN_PROGRESS then APPROVES LIBRARY
    const libProgressRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({
        status: "IN_PROGRESS",
        remarks: "Waiting for 1 book return",
        pendingCount: 1,
      });
    expect(libProgressRes.statusCode).toBe(200);
    expect(libProgressRes.body.data.myApproval.status).toBe("IN_PROGRESS");
    expect(libProgressRes.body.data.overallStatus).toBe("PENDING");
    expect(libProgressRes.body.data.studentStatusApplied).toBe(false);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    const libApproveRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({
        status: "APPROVED",
        remarks: "All books returned and cleared",
        pendingCount: 0,
        dueAmount: 0,
        referenceNo: "LIB-CLR-001",
      });
    expect(libApproveRes.statusCode).toBe(200);
    expect(libApproveRes.body.data.myApproval.department).toBe("LIBRARY");
    expect(libApproveRes.body.data.myApproval.status).toBe("APPROVED");
    expect(libApproveRes.body.data.overallStatus).toBe("PENDING");
    expect(libApproveRes.body.data.studentStatusApplied).toBe(false);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    // 4. Duplicate approve blocked
    const dupLibApproveRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED" });
    expect(dupLibApproveRes.statusCode).toBe(400);

    // 5. Accountant approves FINANCE -> still PENDING until ADMIN executes final-decision (Option B)
    const accApproveRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        status: "APPROVED",
        remarks: "Dues settled & deposit adjusted",
        pendingCount: 0,
        dueAmount: 0,
        refundableAmount: 12000,
        referenceNo: "FIN-REC-2026-42",
        settlementDataJson: { settlementState: "RECONCILED", netRefundable: 12000 },
      });
    expect(accApproveRes.statusCode).toBe(200);
    expect(accApproveRes.body.data.myApproval.department).toBe("FINANCE");
    expect(accApproveRes.body.data.myApproval.status).toBe("APPROVED");
    expect(accApproveRes.body.data.overallStatus).toBe("PENDING");
    expect(accApproveRes.body.data.studentStatusApplied).toBe(false);
    expect(accApproveRes.body.data.appliedAt).toBeNull();
    expect(accApproveRes.body.data.operationalReadiness.operationalCleared).toBe(true);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    // 6. Non-ADMIN cannot execute final-decision
    const accFinalForbidden = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ACCOUNTANT")
      .send({ decision: "APPROVED", remarks: "Unauthorized attempt" });
    expect(accFinalForbidden.statusCode).toBe(403);

    // 7. ADMIN executes PATCH /:id/final-decision -> student deactivated
    const adminFinalRes = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "All clearances verified; withdraw student" });
    expect(adminFinalRes.statusCode).toBe(200);
    expect(adminFinalRes.body.data.overallStatus).toBe("APPROVED");
    expect(adminFinalRes.body.data.studentStatusApplied).toBe(true);
    expect(adminFinalRes.body.data.appliedAt).toBeTruthy();
    expect(adminFinalRes.body.data.additionalDetails.finalDecision.decision).toBe("APPROVED");

    expect(STUDENTS_DATA[42].studentStatus).toBe("Left Student");
    expect(STUDENTS_DATA[42].cancelReason).toBe("Personal reasons");
    expect(STUDENTS_DATA[42].cancelDate).toEqual(new Date("2026-12-15T00:00:00.000Z"));
  });

  test("Handles Library penalty proposal, blocks Finance until ADMIN penalty-decision, and supports REJECTED penalty path", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // Librarian proposes penalty alongside LIBRARY APPROVED
    const libPenaltyRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({
        status: "APPROVED",
        remarks: "1 book lost; fine proposed for admin review",
        pendingCount: 1,
        settlementDataJson: {
          penalties: [
            { category: "Lost Book", reason: "Architectural Structures lost", amount: 1500 },
          ],
        },
      });
    expect(libPenaltyRes.statusCode).toBe(200);
    expect(libPenaltyRes.body.data.myApproval.status).toBe("APPROVED");
    expect(libPenaltyRes.body.data.myApproval.dueAmount).toBe(1500);
    expect(libPenaltyRes.body.data.myApproval.settlementDataJson.penaltyApprovalStatus).toBe("PENDING");
    expect(libPenaltyRes.body.data.myApproval.settlementDataJson.totalProposedPenalty).toBe(1500);

    // Finance cannot APPROVE while Library penalty decision is PENDING
    const finBlockedByPenalty = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "APPROVED", remarks: "Trying while penalty pending" });
    expect(finBlockedByPenalty.statusCode).toBe(400);
    expect(finBlockedByPenalty.body.message).toMatch(/penalty/i);

    // Non-ADMIN blocked on penalty-decision
    const libPenaltyForbidden = await request(app)
      .patch("/student-deactive-requests/1/penalty-decision")
      .set("x-test-role", "LIBRARIAN")
      .send({ decision: "APPROVED", remarks: "Self approval attempt" });
    expect(libPenaltyForbidden.statusCode).toBe(403);

    // Invalid decision value rejected
    const invalidDecisionRes = await request(app)
      .patch("/student-deactive-requests/1/penalty-decision")
      .set("x-test-role", "ADMIN")
      .send({ department: "LIBRARY", decision: "PENDING" });
    expect(invalidDecisionRes.statusCode).toBe(400);

    // ADMIN approves proposed penalty
    const adminApprovePenaltyRes = await request(app)
      .patch("/student-deactive-requests/1/penalty-decision")
      .set("x-test-role", "ADMIN")
      .send({
        department: "LIBRARY",
        decision: "APPROVED",
        remarks: "Approved fine to deduct from deposit",
      });
    expect(adminApprovePenaltyRes.statusCode).toBe(200);
    expect(
      adminApprovePenaltyRes.body.data.financialReview.departmentPenalties[0].approvalStatus
    ).toBe("APPROVED");
    expect(
      adminApprovePenaltyRes.body.data.financialReview.departmentPenalties[0].approvedPenaltyTotal
    ).toBe(1500);
    expect(adminApprovePenaltyRes.body.data.financialReview.approvedRecoveriesTotal).toBe(1500);

    // Duplicate penalty decision rejected
    const dupPenaltyRes = await request(app)
      .patch("/student-deactive-requests/1/penalty-decision")
      .set("x-test-role", "ADMIN")
      .send({ department: "LIBRARY", decision: "APPROVED" });
    expect(dupPenaltyRes.statusCode).toBe(400);

    // Now ACCOUNTANT can approve FINANCE
    const finApproveAfterPenalty = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        status: "APPROVED",
        remarks: "Deducted 1500 library fine + cleared tuition",
        dueAmount: 0,
        refundableAmount: 10500,
      });
    expect(finApproveAfterPenalty.statusCode).toBe(200);
    expect(finApproveAfterPenalty.body.data.myApproval.status).toBe("APPROVED");

    // ADMIN completes final decision
    const finalRes = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Finalized" });
    expect(finalRes.statusCode).toBe(200);
    expect(STUDENTS_DATA[42].studentStatus).toBe("Left Student");

    // Verify REJECTED penalty path on student 99's peer/re-activated test: reactivate 42 for second cycle
    STUDENTS_DATA[42].studentStatus = "active";
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
        reason: "Second request",
        effectiveDate: "2026-12-20",
      })
      .expect(201);

    await request(app)
      .patch("/student-deactive-requests/2/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", dueAmount: 800, remarks: "Late fee fine" })
      .expect(200);

    const rejectPenaltyRes = await request(app)
      .patch("/student-deactive-requests/2/penalty-decision")
      .set("x-test-role", "ADMIN")
      .send({ department: "LIBRARY", decision: "REJECTED", remarks: "Waived by principal" });
    expect(rejectPenaltyRes.statusCode).toBe(200);
    expect(
      rejectPenaltyRes.body.data.financialReview.departmentPenalties[0].approvalStatus
    ).toBe("REJECTED");
    expect(
      rejectPenaltyRes.body.data.financialReview.departmentPenalties[0].approvedPenaltyTotal
    ).toBe(0);
    expect(rejectPenaltyRes.body.data.financialReview.approvedRecoveriesTotal).toBe(0);

    // ACCOUNTANT can proceed once ADMIN rejects/waives the penalty
    const finAfterWaiverRes = await request(app)
      .patch("/student-deactive-requests/2/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "APPROVED", remarks: "Penalty waived; dues cleared", dueAmount: 0 });
    expect(finAfterWaiverRes.statusCode).toBe(200);
  });

  test("GET /student-deactive-requests/:id and /single return role-scoped 4-tab review payloads", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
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
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({
        status: "APPROVED",
        remarks: "Cleared with damaged-book fine",
        dueAmount: 500,
      })
      .expect(200);

    // 1. ADMIN full 4-tab view (via /:id and /single?id=)
    const adminById = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "ADMIN");
    const adminSingle = await request(app)
      .get("/student-deactive-requests/single?id=1")
      .set("x-test-role", "ADMIN");

    expect(adminById.statusCode).toBe(200);
    expect(adminSingle.statusCode).toBe(200);
    expect(adminById.body.data.viewerRole).toBe("ADMIN");
    expect(adminById.body.data.visibleDepartments).toEqual(["LIBRARY", "FINANCE"]);
    expect(adminById.body.data.requestDetails.additionalDetails.applicationReference).toBe(
      "WD-2026-200"
    );
    expect(adminById.body.data.departmentalClearance.approvals).toHaveLength(2);
    expect(adminById.body.data.departmentalClearance.liveCheck.library.activeBooksCount).toBe(1);
    expect(adminById.body.data.departmentalClearance.liveCheck.library.allBooksReturned).toBe(false);
    expect(adminById.body.data.departmentalClearance.liveCheck.finance.pendingDueAmount).toBe(40000);
    expect(adminById.body.data.departmentalClearance.liveCheck.finance.allDuesCleared).toBe(false);
    expect(adminById.body.data.financialReview).toBeTruthy();
    expect(adminById.body.data.financialReview.liveFinanceSnapshot.allDuesCleared).toBe(false);
    expect(adminById.body.data.financialReview.departmentPenalties[0].canDecide).toBe(true);
    expect(adminById.body.data.activityHistory.length).toBeGreaterThanOrEqual(2);

    // Simulate student returning the book & paying fees after request creation -> liveCheck updates while frozen snapshot remains
    LIVE_ISSUED_BOOKS = [];
    LIVE_INVOICES = [
      {
        ...createInitialInvoices()[0],
        paidAmount: "100000.00",
        paymentStatus: "paid",
      },
    ];
    LIVE_SCHEDULES = [];

    const adminAfterSettle = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "ADMIN");
    expect(adminAfterSettle.statusCode).toBe(200);
    expect(adminAfterSettle.body.data.departmentalClearance.approvals[0].cycleSnapshotJson.activeBooksCount).toBe(1);
    expect(adminAfterSettle.body.data.departmentalClearance.liveCheck.library.activeBooksCount).toBe(0);
    expect(adminAfterSettle.body.data.departmentalClearance.liveCheck.library.allBooksReturned).toBe(true);
    expect(adminAfterSettle.body.data.departmentalClearance.liveCheck.finance.pendingDueAmount).toBe(0);
    expect(adminAfterSettle.body.data.departmentalClearance.liveCheck.finance.unpaidInvoicesCount).toBe(0);
    expect(adminAfterSettle.body.data.departmentalClearance.liveCheck.finance.allDuesCleared).toBe(true);

    // 2. LIBRARIAN scoped review (only LIBRARY + liveCheck.library only, financialReview null)
    const libReview = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "LIBRARIAN");
    expect(libReview.statusCode).toBe(200);
    expect(libReview.body.data.viewerRole).toBe("LIBRARIAN");
    expect(libReview.body.data.visibleDepartments).toEqual(["LIBRARY"]);
    expect(libReview.body.data.departmentalClearance.approvals).toHaveLength(1);
    expect(libReview.body.data.departmentalClearance.approvals[0].department).toBe("LIBRARY");
    expect(libReview.body.data.departmentalClearance.liveCheck.library.allBooksReturned).toBe(true);
    expect(libReview.body.data.departmentalClearance.liveCheck.finance).toBeUndefined();
    expect(libReview.body.data.departmentalClearance.operationalReadiness).toBeUndefined();
    expect(libReview.body.data.financialReview).toBeNull();

    // 3. ACCOUNTANT scoped review (only FINANCE + liveCheck.finance only + operationalReadiness + financialReview without admin controls)
    const accReview = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "ACCOUNTANT");
    expect(accReview.statusCode).toBe(200);
    expect(accReview.body.data.viewerRole).toBe("ACCOUNTANT");
    expect(accReview.body.data.visibleDepartments).toEqual(["FINANCE"]);
    expect(accReview.body.data.departmentalClearance.approvals).toHaveLength(1);
    expect(accReview.body.data.departmentalClearance.approvals[0].department).toBe("FINANCE");
    expect(accReview.body.data.departmentalClearance.liveCheck.library).toBeUndefined();
    expect(accReview.body.data.departmentalClearance.liveCheck.finance.allDuesCleared).toBe(true);
    expect(accReview.body.data.departmentalClearance.operationalReadiness).toEqual({
      libraryStatus: "APPROVED",
      penaltyApprovalStatus: "PENDING",
      approvedPenaltyTotal: 0,
      operationalCleared: false,
    });
    expect(accReview.body.data.financialReview).toBeTruthy();
    expect(accReview.body.data.financialReview.liveFinanceSnapshot.allDuesCleared).toBe(true);
    expect(accReview.body.data.financialReview.departmentPenalties[0].canDecide).toBe(false);
    expect(accReview.body.data.requestDetails.canFinalApprove).toBeUndefined();

    // 4. Unauthorized role -> 403
    const teacherReview = await request(app)
      .get("/student-deactive-requests/1")
      .set("x-test-role", "TEACHER");
    expect(teacherReview.statusCode).toBe(403);
  });

  test("PATCH /student-deactive-requests/:id/approval and /final-decision enforce validation and REJECTED paths without deactivating student", async () => {
    await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "ADMIN")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      })
      .expect(201);

    // ADMIN without department -> 400
    const adminNoDept = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ADMIN")
      .send({ status: "APPROVED" });
    expect(adminNoDept.statusCode).toBe(400);

    // ADMIN final APPROVED before departments approve -> 400
    const earlyFinalApprove = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Too early" });
    expect(earlyFinalApprove.statusCode).toBe(400);

    // REJECTED without remarks -> 400 (department approval and admin final-decision)
    const rejectNoRemarks = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "REJECTED" });
    expect(rejectNoRemarks.statusCode).toBe(400);

    const finalRejectNoRemarks = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "REJECTED" });
    expect(finalRejectNoRemarks.statusCode).toBe(400);

    // ADMIN rejects overall request at final-decision -> REJECTED, student remains active
    const finalRejectRes = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "REJECTED", remarks: "Dean placed request on hold" });
    expect(finalRejectRes.statusCode).toBe(200);
    expect(finalRejectRes.body.data.overallStatus).toBe("REJECTED");
    expect(finalRejectRes.body.data.studentStatusApplied).toBe(false);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    // Subsequent LIBRARIAN approval or repeat final-decision blocked because parent request is already REJECTED
    const libAfterReject = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", remarks: "Cleared" });
    expect(libAfterReject.statusCode).toBe(400);

    const repeatFinal = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "ADMIN")
      .send({ decision: "APPROVED", remarks: "Retry" });
    expect(repeatFinal.statusCode).toBe(400);
  });

  test("Custom INSTITUTE role with STATUS_CHANGE_REQUESTS_* permissions can submit/view/decide penalties, while final-decision stays blocked without FINAL_DECISION", async () => {
    const createRes = await request(app)
      .post("/student-deactive-requests")
      .set("x-test-role", "LIFECYCLE_OFFICER")
      .send({
        studentId: 42,
        actionType: "WITHDRAW",
        toStatus: "Left Student",
        reason: "Personal reasons",
        effectiveDate: "2026-12-15",
      });
    expect(createRes.statusCode).toBe(201);

    const listRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "LIFECYCLE_OFFICER");
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.data.requests).toHaveLength(1);

    await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", dueAmount: 500, remarks: "Book damage" })
      .expect(200);

    const penaltyRes = await request(app)
      .patch("/student-deactive-requests/1/penalty-decision")
      .set("x-test-role", "LIFECYCLE_OFFICER")
      .send({ department: "LIBRARY", decision: "APPROVED", remarks: "Verified" });
    expect(penaltyRes.statusCode).toBe(200);

    const finalForbidden = await request(app)
      .patch("/student-deactive-requests/1/final-decision")
      .set("x-test-role", "LIFECYCLE_OFFICER")
      .send({ decision: "APPROVED", remarks: "No final permission" });
    expect(finalForbidden.statusCode).toBe(403);
  });
});
