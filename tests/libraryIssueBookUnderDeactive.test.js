import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const STUDENTS = {
  42: {
    studentId: 42,
    userId: 420,
    universityId: 1,
    instituteId: 10,
    firstName: "Aarav",
    middleName: null,
    lastName: "Sharma",
    scholarNumber: "SCH-042",
    email: "aarav@test.edu",
    phoneNumber: "9999999999",
    studentStatus: "active",
  },
  43: {
    studentId: 43,
    userId: 430,
    universityId: 1,
    instituteId: 10,
    firstName: "Diya",
    middleName: null,
    lastName: "Verma",
    scholarNumber: "SCH-043",
    email: "diya@test.edu",
    phoneNumber: "8888888888",
    studentStatus: "under_deactive",
  },
  44: {
    studentId: 44,
    userId: 440,
    universityId: 1,
    instituteId: 10,
    firstName: "Kabir",
    middleName: null,
    lastName: "Mehta",
    scholarNumber: "SCH-044",
    email: "kabir@test.edu",
    phoneNumber: "7777777777",
    studentStatus: "deactive",
  },
};

const EMPLOYEES = {
  501: {
    employeeId: 77,
    userId: 501,
    universityId: 1,
    instituteId: 10,
    employeeName: "Prof. Rao",
    employeeCode: "EMP-501",
  },
};

let INVENTORIES = {};
let ISSUE_TXS = [];
let ISSUE_ITEMS = [];
let RETURN_TXS = [];
let nextTxId = 1;
let nextIssueItemId = 1;
let nextReturnTxId = 1;

function wrap(row) {
  if (!row) return null;
  return {
    ...row,
    get: () => ({ ...row }),
  };
}

function matchWhere(row, where = {}) {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const symKey = Object.getOwnPropertySymbols(v)[0];
      if (symKey && Array.isArray(v[symKey])) {
        return v[symKey].includes(row[k]);
      }
      return true;
    }
    return row[k] === v;
  });
}

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_evt, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

const { requestContext } = await import("../utility/requestContext.js");

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 2, universityId: 1, instituteId: 10 };
    requestContext.run({ userId: 2, universityId: 1, instituteId: 10 }, () => next());
  },
}));

await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn({})),
    where: jest.fn(),
    fn: jest.fn(),
    col: jest.fn(),
  },
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  studentModel: {
    name: "students",
    rawAttributes: { studentId: {}, userId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findOne: jest.fn(async ({ where } = {}) => {
      const match = Object.values(STUDENTS).find((s) => matchWhere(s, where));
      return wrap(match);
    }),
    findAll: jest.fn(async ({ where } = {}) =>
      Object.values(STUDENTS)
        .filter((s) => matchWhere(s, where))
        .map((s) => wrap({ ...s, course: null }))
    ),
  },
  employeeModel: {
    name: "employee",
    rawAttributes: { userId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    count: jest.fn(async ({ where } = {}) =>
      Object.values(EMPLOYEES).filter((e) => matchWhere(e, where)).length
    ),
    findOne: jest.fn(async ({ where } = {}) => {
      const match = Object.values(EMPLOYEES).find((e) => matchWhere(e, where));
      return wrap(match);
    }),
    findAll: jest.fn(async () => Object.values(EMPLOYEES).map(wrap)),
  },
  libraryBookInventoryModel: {
    name: "library_book_inventory",
    rawAttributes: { inventoryId: {}, status: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    findOne: jest.fn(async ({ where } = {}) => {
      const match = Object.values(INVENTORIES).find((inv) => matchWhere(inv, where));
      return wrap(match);
    }),
    count: jest.fn(async ({ where } = {}) =>
      Object.values(INVENTORIES).filter((inv) => matchWhere(inv, where)).length
    ),
    findAll: jest.fn(async ({ where } = {}) =>
      Object.values(INVENTORIES)
        .filter((inv) => matchWhere(inv, where))
        .map(wrap)
    ),
    update: jest.fn(async (data, { where } = {}) => {
      const matches = Object.values(INVENTORIES).filter((inv) => matchWhere(inv, where));
      for (const m of matches) Object.assign(m, data);
      return [matches.length];
    }),
  },
  libraryIssueBookTransactionModel: {
    name: "library_issue_book_transaction",
    rawAttributes: {
      libraryIssueBookTransactionId: {},
      universityId: {},
      instituteId: {},
    },
    scopeConfig: { university: true, institute: true, academicYear: false },
    create: jest.fn(async (data) => {
      const rec = { libraryIssueBookTransactionId: nextTxId++, ...data };
      ISSUE_TXS.push(rec);
      return wrap(rec);
    }),
    findOne: jest.fn(async ({ where } = {}) => {
      const found = ISSUE_TXS.find((t) => matchWhere(t, where));
      if (!found) return null;
      const items = ISSUE_ITEMS.filter(
        (it) => it.libraryIssueBookTransactionId === found.libraryIssueBookTransactionId
      ).map((it) => ({
        ...it,
        inventory: {
          ...INVENTORIES[it.inventoryId],
          bookDetails: { libraryBookId: 1, title: "Clean Code", library: { libraryCreationId: 1 } },
        },
        returnBookTransaction: it.libraryReturnBookTransactionId
          ? RETURN_TXS.find(
              (r) => r.libraryReturnBookTransactionId === it.libraryReturnBookTransactionId
            ) || null
          : null,
      }));
      return {
        ...found,
        get: () => ({ ...found, inventoryItems: items }),
      };
    }),
    update: jest.fn(async (data, { where } = {}) => {
      const matches = ISSUE_TXS.filter((t) => matchWhere(t, where));
      for (const m of matches) Object.assign(m, data);
      return [matches.length];
    }),
  },
  libraryBookIssueInventoryItemModel: {
    name: "library_book_issue_inventory_item",
    rawAttributes: {
      libraryBookIssueInventoryItemId: {},
      libraryIssueBookTransactionId: {},
      libraryReturnBookTransactionId: {},
    },
    scopeConfig: { university: false, institute: false, academicYear: false },
    bulkCreate: jest.fn(async (rows) => {
      const inserted = rows.map((r) => {
        const rec = {
          libraryBookIssueInventoryItemId: nextIssueItemId++,
          libraryReturnBookTransactionId: null,
          ...r,
        };
        ISSUE_ITEMS.push(rec);
        return wrap(rec);
      });
      return inserted;
    }),
    findOne: jest.fn(async ({ where } = {}) => {
      const match = ISSUE_ITEMS.find((it) => matchWhere(it, where));
      return wrap(match);
    }),
    findAll: jest.fn(async ({ where, group } = {}) => {
      const matched = ISSUE_ITEMS.filter((it) => matchWhere(it, where));
      if (Array.isArray(group)) {
        return [];
      }
      return matched.map(wrap);
    }),
    update: jest.fn(async (data, { where } = {}) => {
      const matches = ISSUE_ITEMS.filter((it) => matchWhere(it, where));
      for (const m of matches) Object.assign(m, data);
      return [matches.length];
    }),
  },
  libraryReturnBookTransactionModel: {
    name: "library_return_book_transaction",
    rawAttributes: { libraryReturnBookTransactionId: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    findOne: jest.fn(async ({ where } = {}) => {
      const match = RETURN_TXS.find((r) => matchWhere(r, where));
      return wrap(match);
    }),
    create: jest.fn(async (data) => {
      const rec = { libraryReturnBookTransactionId: nextReturnTxId++, ...data };
      RETURN_TXS.push(rec);
      return wrap(rec);
    }),
  },
  libraryCreationModel: {
    name: "library_creation",
    rawAttributes: { libraryCreationId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
  },
  libraryBookModel: { name: "library_book", rawAttributes: { libraryBookId: {} } },
  courseModel: { name: "course" },
  userModel: { name: "users" },
}));

const { default: libraryIssueBookTransactionRoute } = await import(
  "../modules/library/routes/libraryIssueBookTransactionRoute.js"
);

const app = express();
app.use(express.json());
app.use("/libraryIssueBook", libraryIssueBookTransactionRoute);

describe("Library Book Issue Guard for under_deactive Students", () => {
  beforeEach(() => {
    STUDENTS[42].studentStatus = "active";
    STUDENTS[43].studentStatus = "under_deactive";
    INVENTORIES = {
      101: { inventoryId: 101, accessionNumber: "ACC-101", status: "available" },
      102: { inventoryId: 102, accessionNumber: "ACC-102", status: "available" },
      103: { inventoryId: 103, accessionNumber: "ACC-103", status: "available" },
    };
    ISSUE_TXS = [];
    ISSUE_ITEMS = [];
    RETURN_TXS = [];
    nextTxId = 1;
    nextIssueItemId = 1;
    nextReturnTxId = 1;
  });

  test("blocks POST /libraryIssueBook for under_deactive student (by studentId and userId) while allowing active student and teacher", async () => {
    const blockedByStudentId = await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 43,
        memberType: "STUDENT",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 101 }],
      });
    expect(blockedByStudentId.statusCode).toBe(400);
    expect(blockedByStudentId.body.message).toMatch(/under_deactive/i);
    expect(INVENTORIES[101].status).toBe("available");
    expect(ISSUE_TXS).toHaveLength(0);

    const blockedByUserId = await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 430,
        memberType: "STUDENT",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 101 }],
      });
    expect(blockedByUserId.statusCode).toBe(400);
    expect(blockedByUserId.body.message).toMatch(/under_deactive/i);

    await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 42,
        memberType: "STUDENT",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 101 }],
      })
      .expect(201);
    expect(INVENTORIES[101].status).toBe("issued");

    await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 501,
        memberType: "TEACHER",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 102 }],
      })
      .expect(201);
    expect(INVENTORIES[102].status).toBe("issued");
  });

  test("blocks issuing new books via PATCH /libraryIssueBook when student becomes under_deactive, but still allows returning issued books", async () => {
    await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 42,
        memberType: "STUDENT",
        issueDate: "2026-12-10",
        dueDate: "2026-12-20",
        inventoryItems: [{ inventoryId: 101 }],
      })
      .expect(201);

    // Student submits deactivation request -> status becomes under_deactive
    STUDENTS[42].studentStatus = "under_deactive";

    // Adding/re-issuing books via PATCH must fail BEFORE touching active item 101
    const blockedPatch = await request(app)
      .patch("/libraryIssueBook")
      .send({
        libraryIssueBookTransactionId: 1,
        inventoryItems: [{ inventoryId: 103 }],
      });
    expect(blockedPatch.statusCode).toBe(400);
    expect(blockedPatch.body.message).toMatch(/under_deactive/i);
    expect(INVENTORIES[101].status).toBe("issued");
    expect(INVENTORIES[103].status).toBe("available");

    // Returning previously issued book still succeeds
    const returnRes = await request(app)
      .patch("/libraryIssueBook")
      .send({
        libraryIssueBookTransactionId: 1,
        returnItems: [
          {
            libraryBookIssueInventoryItemId: 1,
            returnDate: "2026-12-17",
          },
        ],
      });
    expect(returnRes.statusCode).toBe(200);
    expect(INVENTORIES[101].status).toBe("available");
  });

  test("blocks POST and PATCH book issue for deactive, Cancel Student, and allows legacy null studentStatus", async () => {
    STUDENTS[44].studentStatus = "deactive";
    const blockedDeactive = await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 44,
        memberType: "STUDENT",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 101 }],
      });
    expect(blockedDeactive.statusCode).toBe(400);
    expect(blockedDeactive.body.message).toMatch(/deactive/i);

    STUDENTS[44].studentStatus = "Cancel Student";
    const blockedCancel = await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 44,
        memberType: "STUDENT",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 101 }],
      });
    expect(blockedCancel.statusCode).toBe(400);
    expect(blockedCancel.body.message).toMatch(/Cancel Student/i);

    // Legacy null status remains eligible
    STUDENTS[42].studentStatus = null;
    await request(app)
      .post("/libraryIssueBook")
      .send({
        memberId: 42,
        memberType: "STUDENT",
        issueDate: "2026-12-17",
        dueDate: "2026-12-24",
        inventoryItems: [{ inventoryId: 101 }],
      })
      .expect(201);
    expect(INVENTORIES[101].status).toBe("issued");
  });
});
