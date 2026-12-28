import { createRequire } from "node:module";
import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import { getSystemRoleSeeds, SYSTEM_ROLE_CODES } from "../const/roles.js";

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261228103500-sync-teacher-answer-sheet-mapping-permission.cjs");

const seeds = getSystemRoleSeeds();
const teacherSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.TEACHER);
const coeSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.COE);

const USERS_DATA = {
  1: {
    userId: 1,
    userName: "Teacher User",
    email: "teacher@univ.test",
    defaultRoleId: 60,
    universityId: 4,
    defaultInstituteId: 10,
  },
  2: {
    userId: 2,
    userName: "COE User",
    email: "coe@univ.test",
    defaultRoleId: 61,
    universityId: 4,
    defaultInstituteId: 10,
  },
  3: {
    userId: 3,
    userName: "Student User",
    email: "student@univ.test",
    defaultRoleId: 62,
    universityId: 4,
    defaultInstituteId: 10,
  },
};

const ROLES_DATA = {
  60: { roleId: 60, role: "TEACHER", code: "SYS_TEACHER", scope: "MY" },
  61: { roleId: 61, role: "COE", code: "SYS_COE", scope: "INSTITUTE" },
  62: { roleId: 62, role: "STUDENT", code: "SYS_STUDENT", scope: "MY" },
};

const ROLE_PERMISSIONS_DATA = {
  60: teacherSeed.permissions.map((permission) => ({ permission })),
  61: coeSeed.permissions.map((permission) => ({ permission })),
  62: [{ permission: "USER_ISSUED_BOOKS" }],
};

function wrapPlain(obj) {
  if (!obj) return null;
  return { ...obj, get: () => ({ ...obj }) };
}

let capturedStore = null;
const mockMapAnswerSheetQr = jest.fn();
const mockGetMappedAnswerSheetsByExamSession = jest.fn();

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn((name) => ({
      name,
      rawAttributes: {},
      findOne: jest.fn(),
      findAll: jest.fn(),
      belongsTo: jest.fn(),
      hasMany: jest.fn(),
      hasOne: jest.fn(),
      belongsToMany: jest.fn(),
    })),
    literal: jest.fn((v) => v),
    transaction: jest.fn(),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  roleModel: {
    findByPk: jest.fn(async (id) => wrapPlain(ROLES_DATA[Number(id)])),
    findOne: jest.fn(async ({ where } = {}) => wrapPlain(ROLES_DATA[Number(where?.roleId)])),
  },
  rolePermissionsModel: {
    findAll: jest.fn(async ({ where } = {}) =>
      (ROLE_PERMISSIONS_DATA[Number(where?.roleId)] || []).map(wrapPlain),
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
    const roleHeader = String(req.headers["x-test-role"] || "TEACHER").toUpperCase();
    const userByRole = {
      TEACHER: USERS_DATA[1],
      COE: USERS_DATA[2],
      STUDENT: USERS_DATA[3],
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

jest.unstable_mockModule("../modules/examination/controllers/answerSheetQrController.js", () => ({
  generateAnswerSheetQrBulk: jest.fn(),
  getAnswerSheetQrById: jest.fn(),
  mapAnswerSheetQr: async (req, res) => {
    capturedStore = { ...requestContext.getStore() };
    return mockMapAnswerSheetQr(req, res);
  },
  getAnswerSheetQrGenerationRequests: jest.fn(),
  getAnswerSheetQrsByRequestId: jest.fn(),
  assignAnswerSheetsToTeachers: jest.fn(),
  getScriptsAssignedToTeacher: jest.fn(),
  getMyAssignedScripts: jest.fn(),
  getMyAnswerSheetSkuStats: jest.fn(),
  getAnswerSheetSkuStats: jest.fn(),
  getMyEvaluationSummary: jest.fn(),
  getMyEvaluationExaminationSessions: jest.fn(),
  assignObtainedMarksToAnswerSheet: jest.fn(),
  assignMyObtainedMarksToAnswerSheet: jest.fn(),
  bulkFinalSubmitObtainedMarks: jest.fn(),
  bulkMyFinalSubmitObtainedMarks: jest.fn(),
  splitAnswerSheetPdf: jest.fn(),
  getSplitPdfJobStatus: jest.fn(),
  getMappedAnswerSheetsByExamSession: mockGetMappedAnswerSheetsByExamSession,
  listEvaluationAssignmentsByExamSession: jest.fn(),
  getMySingleAssignedScript: jest.fn(),
  getEvaluationAssignmentById: jest.fn(),
  getApprovedQuestionPaperByAnswerSheetId: jest.fn(),
  getMyApprovedQuestionPaperByAnswerSheetId: jest.fn(),
  saveMyAnswerSheetAnnotation: jest.fn(),
  submitMyAnswerSheetAnnotation: jest.fn(),
  getMyAnswerSheetAnnotation: jest.fn(),
}));

const { default: answerSheetQrRoute } = await import(
  "../modules/examination/routes/answerSheetQrRoute.js"
);

const app = express();
app.use(express.json());
app.use("/answerSheetQr", answerSheetQrRoute);

describe("TEACHER access on PATCH /answerSheetQr/map", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedStore = null;
    mockMapAnswerSheetQr.mockImplementation((_req, res) =>
      res.status(200).json({ success: true, message: "QR code mapped successfully" }),
    );
    mockGetMappedAnswerSheetsByExamSession.mockImplementation((_req, res) =>
      res.status(200).json({ success: true, data: [] }),
    );
  });

  test("TEACHER with SYS_TEACHER permissions can call PATCH /answerSheetQr/map (200)", async () => {
    const res = await request(app)
      .patch("/answerSheetQr/map")
      .set("x-test-role", "TEACHER")
      .send({ qr: "QR-1001", studentId: 12, examScheduleId: 5 });

    expect(res.statusCode).toBe(200);
    expect(mockMapAnswerSheetQr).toHaveBeenCalledTimes(1);
    expect(capturedStore.permissionScope).toBe("MY");
    expect(capturedStore.accessFilter).toBeNull();
  });

  test("TEACHER is still denied (403) on GET /answerSheetQr/list requiring ANSWER_SHEET_QRS", async () => {
    const res = await request(app)
      .get("/answerSheetQr/list?examinationSessionId=1")
      .set("x-test-role", "TEACHER");

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ message: "Access denied: Insufficient permissions" });
    expect(mockGetMappedAnswerSheetsByExamSession).not.toHaveBeenCalled();
  });

  test("COE keeps INSTITUTE scope on PATCH /answerSheetQr/map (200)", async () => {
    const res = await request(app)
      .patch("/answerSheetQr/map")
      .set("x-test-role", "COE")
      .send({ qr: "QR-1002", studentId: 14, examScheduleId: 5 });

    expect(res.statusCode).toBe(200);
    expect(mockMapAnswerSheetQr).toHaveBeenCalledTimes(1);
    expect(capturedStore.permissionScope).toBe("INSTITUTE");
    expect(capturedStore.accessFilter).toBeNull();
  });

  test("STUDENT without ANSWER_SHEET_MAPPING gets 403 on PATCH /answerSheetQr/map", async () => {
    const res = await request(app)
      .patch("/answerSheetQr/map")
      .set("x-test-role", "STUDENT")
      .send({ qr: "QR-1003", studentId: 15, examScheduleId: 5 });

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ message: "Access denied: Insufficient permissions" });
    expect(mockMapAnswerSheetQr).not.toHaveBeenCalled();
  });
});

describe("Migration 20261228103500-sync-teacher-answer-sheet-mapping-permission", () => {
  function createMockQueryInterface({ existingPermsByRole = {}, rolesByUniv = {} } = {}) {
    const insertedRoles = [];
    const insertedPerms = [];
    const deletedQueries = [];

    const query = jest.fn(async (sql, options = {}) => {
      const normalized = String(sql).replace(/\s+/g, " ").trim();

      if (normalized.startsWith("SELECT university_id FROM university")) {
        return [
          Object.keys(rolesByUniv).map((id) => ({ university_id: Number(id) })),
        ];
      }

      if (normalized.startsWith("SELECT role_id FROM role WHERE university_id = :universityId")) {
        const uId = options.replacements.universityId;
        const role = rolesByUniv[uId];
        if (role) return [[role]];
        const created = insertedRoles.find((r) => r.university_id === uId);
        return [created ? [{ role_id: created.role_id }] : []];
      }

      if (normalized.startsWith("SELECT role_id FROM role WHERE university_id = :universityId AND code = :code")) {
        const uId = options.replacements.universityId;
        const created = insertedRoles.find((r) => r.university_id === uId);
        return [created ? [{ role_id: created.role_id }] : []];
      }

      if (normalized.startsWith("SELECT permission FROM role_permissions")) {
        const roleId = options.replacements.roleId;
        const existing = existingPermsByRole[roleId] || [];
        return [existing.map((permission) => ({ permission }))];
      }

      if (normalized.startsWith("DELETE rp FROM role_permissions rp")) {
        deletedQueries.push(options.replacements);
        return [1];
      }

      return [[]];
    });

    const bulkInsert = jest.fn(async (table, rows) => {
      if (table === "role") {
        rows.forEach((r, idx) =>
          insertedRoles.push({ ...r, role_id: 900 + insertedRoles.length + idx }),
        );
      } else if (table === "role_permissions") {
        insertedPerms.push(...rows);
      }
    });

    return {
      queryInterface: {
        bulkInsert,
        sequelize: {
          transaction: jest.fn(async (fn) => fn({ id: "tx-1" })),
          query,
        },
      },
      insertedRoles,
      insertedPerms,
      deletedQueries,
    };
  }

  test("up inserts ANSWER_SHEET_MAPPING for SYS_TEACHER only where missing", async () => {
    const { queryInterface, insertedRoles, insertedPerms } = createMockQueryInterface({
      rolesByUniv: {
        1: { role_id: 10 },
        2: { role_id: 20 },
      },
      existingPermsByRole: {
        10: [],
        20: ["ANSWER_SHEET_MAPPING"],
      },
    });

    await migration.up(queryInterface);

    expect(insertedRoles).toHaveLength(0);
    expect(insertedPerms).toHaveLength(1);
    expect(insertedPerms[0]).toMatchObject({
      role_id: 10,
      permission: "ANSWER_SHEET_MAPPING",
    });
  });

  test("up creates SYS_TEACHER with full teacher seed including ANSWER_SHEET_MAPPING if role is missing", async () => {
    const { queryInterface, insertedRoles, insertedPerms } = createMockQueryInterface({
      rolesByUniv: {
        7: null,
      },
    });

    await migration.up(queryInterface);

    expect(insertedRoles).toHaveLength(1);
    expect(insertedRoles[0]).toMatchObject({
      role: "TEACHER",
      code: "SYS_TEACHER",
      scope: "MY",
      status: "Publish",
      university_id: 7,
    });
    expect(insertedPerms.map((p) => p.permission)).toContain("ANSWER_SHEET_MAPPING");
  });

  test("down removes ANSWER_SHEET_MAPPING from TEACHER roles", async () => {
    const { queryInterface, deletedQueries } = createMockQueryInterface();

    await migration.down(queryInterface);

    expect(deletedQueries).toHaveLength(1);
    expect(deletedQueries[0]).toEqual({
      code: "SYS_TEACHER",
      roleName: "TEACHER",
      permissions: ["ANSWER_SHEET_MAPPING"],
    });
  });
});
