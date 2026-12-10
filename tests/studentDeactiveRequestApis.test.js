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

const USERS_DATA = {
  1: { userId: 1, userName: "Admin User", email: "admin@univ.test", defaultRoleId: 15, universityId: 4, defaultInstituteId: 10 },
  2: { userId: 2, userName: "Librarian User", email: "lib@univ.test", defaultRoleId: 32, universityId: 4, defaultInstituteId: 10 },
  3: { userId: 3, userName: "Accountant User", email: "acc@univ.test", defaultRoleId: 33, universityId: 4, defaultInstituteId: 10 },
  4: { userId: 4, userName: "Teacher User", email: "teacher@univ.test", defaultRoleId: 31, universityId: 4, defaultInstituteId: 10 },
};

const ROLES_DATA = {
  15: { roleId: 15, role: "CLIENT_ADMIN", code: "SYS_CLIENT_ADMIN", scope: "UNIVERSITY" },
  32: { roleId: 32, role: "LIBRARIAN", code: "SYS_LIBRARIAN", scope: "INSTITUTE" },
  33: { roleId: 33, role: "ACCOUNTANT", code: "SYS_ACCOUNTANT", scope: "INSTITUTE" },
  31: { roleId: 31, role: "TEACHER", code: "SYS_TEACHER", scope: "MY" },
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
      return [
        wrapPlain({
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
        }),
      ];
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
      return [
        wrapPlain({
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
        }),
      ];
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
    findAll: jest.fn(async () => [
      wrapPlain({
        billingScheduleItemId: 702,
        feePlanItemId: 12,
        name: "Semester 2 Installment",
        amount: "50000.00",
        plannedDate: "2027-01-15",
        status: "scheduled",
        feePlanItem: { feePlanItemId: 12, name: "Semester 2 Fee" },
      }),
    ]),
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

  test("GET /student-deactive-requests shows only LIBRARY to LIBRARIAN, only FINANCE to ACCOUNTANT, and all to ADMIN", async () => {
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
    expect(adminRes.body.data.counts.PENDING).toBe(1);

    // Unauthorized role blocked
    const teacherRes = await request(app)
      .get("/student-deactive-requests")
      .set("x-test-role", "TEACHER");
    expect(teacherRes.statusCode).toBe(403);
  });

  test("PATCH /student-deactive-requests/:id/approval handles LIBRARIAN -> ACCOUNTANT sequential approval and updates student status when both approve", async () => {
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

    // 2. Librarian marks IN_PROGRESS first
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

    // 3. Librarian approves LIBRARY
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

    // 5. Accountant approves FINANCE -> both approved -> student deactivated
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
    expect(accApproveRes.body.data.overallStatus).toBe("APPROVED");
    expect(accApproveRes.body.data.studentStatusApplied).toBe(true);
    expect(accApproveRes.body.data.appliedAt).toBeTruthy();

    expect(STUDENTS_DATA[42].studentStatus).toBe("Left Student");
    expect(STUDENTS_DATA[42].cancelReason).toBe("Personal reasons");
    expect(STUDENTS_DATA[42].cancelDate).toEqual(new Date("2026-12-15T00:00:00.000Z"));
  });

  test("PATCH /student-deactive-requests/:id/approval requires remarks on REJECTED, rejects parent request without changing student status, and requires department for ADMIN", async () => {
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

    // REJECTED without remarks -> 400
    const rejectNoRemarks = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({ status: "REJECTED" });
    expect(rejectNoRemarks.statusCode).toBe(400);

    // ACCOUNTANT rejects -> overallStatus REJECTED, student remains active
    const rejectRes = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "ACCOUNTANT")
      .send({
        status: "REJECTED",
        remarks: "Pending tuition balance not cleared",
      });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.body.data.overallStatus).toBe("REJECTED");
    expect(rejectRes.body.data.studentStatusApplied).toBe(false);
    expect(STUDENTS_DATA[42].studentStatus).toBe("active");

    // Subsequent LIBRARIAN approval blocked because parent request is already REJECTED
    const libAfterReject = await request(app)
      .patch("/student-deactive-requests/1/approval")
      .set("x-test-role", "LIBRARIAN")
      .send({ status: "APPROVED", remarks: "Cleared" });
    expect(libAfterReject.statusCode).toBe(400);
  });
});
