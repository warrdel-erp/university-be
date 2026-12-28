import { jest } from "@jest/globals";
import {
  ROLE_STATUSES,
  VALID_ROLE_STATUSES,
  SYSTEM_ROLE_CODES,
  resolveRoleStatus,
  assertValidRoleStatusTransition,
  assertRoleDeletable,
  isSystemRole,
  getSystemRoleSeeds,
} from "../const/roles.js";
import {
  getEffectiveScope,
  isPermissionAllowedForScope,
} from "../utility/permissionUtility.js";

const mockRoleStore = new Map();
let nextRoleId = 100;

function matchWhere(row, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    const normalizedKey = key === "role_id" ? "roleId" : key;
    return row[normalizedKey] === value;
  });
}

const mockRoleModel = {
  name: "role",
  primaryKeyAttribute: "roleId",
  rawAttributes: {
    roleId: {},
    role: {},
    code: {},
    scope: {},
    status: {},
    universityId: {},
  },
  scopeConfig: { university: true, academicYear: false },
  create: jest.fn(async (data) => {
    const roleId = nextRoleId++;
    const record = {
      roleId,
      code: null,
      scope: "INSTITUTE",
      status: ROLE_STATUSES.DRAFT,
      ...data,
    };
    mockRoleStore.set(roleId, record);
    return { ...record, get: () => ({ ...record }) };
  }),
  findAll: jest.fn(async ({ where } = {}) => {
    const rows = [...mockRoleStore.values()].filter((r) => matchWhere(r, where));
    return rows.map((r) => ({ ...r, get: () => ({ ...r }) }));
  }),
  findOne: jest.fn(async ({ where } = {}) => {
    const found = [...mockRoleStore.values()].find((r) => matchWhere(r, where));
    return found ? { ...found, get: () => ({ ...found }) } : null;
  }),
  update: jest.fn(async (data, { where } = {}) => {
    const matches = [...mockRoleStore.values()].filter((r) => matchWhere(r, where));
    for (const row of matches) {
      assertValidRoleStatusTransition(row.status, data.status);
      Object.assign(row, data);
    }
    return [matches.length];
  }),
  destroy: jest.fn(async ({ where } = {}) => {
    const matches = [...mockRoleStore.values()].filter((r) => matchWhere(r, where));
    for (const row of matches) {
      assertRoleDeletable(row);
      mockRoleStore.delete(row.roleId);
    }
    return matches.length;
  }),
};

const mockRolePermissionsModel = {
  findAll: jest.fn(async () => []),
  destroy: jest.fn(async () => 0),
  bulkCreate: jest.fn(async () => []),
};

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn({})),
    query: jest.fn(),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  roleModel: mockRoleModel,
  rolePermissionsModel: mockRolePermissionsModel,
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: {} })),
}));

const roleController = await import("../modules/iam/controllers/roleController.js");
const roleServices = await import("../modules/iam/services/roleServices.js");

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status: jest.fn((code) => {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn((payload) => {
      res.body = payload;
      return res;
    }),
    send: jest.fn((payload) => {
      res.body = payload;
      return res;
    }),
  };
  return res;
}

describe("Role status constants and helpers", () => {
  test("exposes Draft and Publish statuses", () => {
    expect(ROLE_STATUSES).toEqual({ DRAFT: "Draft", PUBLISH: "Publish" });
    expect(VALID_ROLE_STATUSES).toEqual(["Draft", "Publish"]);
  });

  test("resolveRoleStatus defaults to Draft and rejects invalid values", () => {
    expect(resolveRoleStatus(undefined)).toBe("Draft");
    expect(resolveRoleStatus(null)).toBe("Draft");
    expect(resolveRoleStatus("")).toBe("Draft");
    expect(resolveRoleStatus("Draft")).toBe("Draft");
    expect(resolveRoleStatus("Publish")).toBe("Publish");
    expect(() => resolveRoleStatus("Published")).toThrow(/Allowed values are: Draft, Publish/);
    expect(() => resolveRoleStatus(undefined, { allowDefault: false })).toThrow();
  });

  test("assertValidRoleStatusTransition blocks Publish -> Draft", () => {
    expect(() => assertValidRoleStatusTransition("Draft", "Publish")).not.toThrow();
    expect(() => assertValidRoleStatusTransition("Draft", "Draft")).not.toThrow();
    expect(() => assertValidRoleStatusTransition("Publish", "Publish")).not.toThrow();
    expect(() => assertValidRoleStatusTransition("Publish", undefined)).not.toThrow();
    expect(() => assertValidRoleStatusTransition("Publish", "Draft")).toThrow(
      /Cannot revert a published role back to Draft/
    );
  });

  test("assertRoleDeletable only allows Draft", () => {
    expect(() => assertRoleDeletable({ role: "Coordinator", status: "Draft" })).not.toThrow();
    expect(() => assertRoleDeletable({ role: "Coordinator", status: "Publish" })).toThrow(
      /Only Draft roles can be deleted/
    );
  });

  test("treats LIBRARIAN, ACCOUNTANT, and COE as system roles with valid scoped permissions", () => {
    expect(isSystemRole("Librarian")).toBe(true);
    expect(isSystemRole("Accountant")).toBe(true);
    expect(isSystemRole("COE")).toBe(true);
    expect(isSystemRole({ role: "Custom", code: SYSTEM_ROLE_CODES.LIBRARIAN })).toBe(true);
    expect(isSystemRole({ role: "Custom", code: SYSTEM_ROLE_CODES.ACCOUNTANT })).toBe(true);
    expect(isSystemRole({ role: "Custom", code: SYSTEM_ROLE_CODES.COE })).toBe(true);

    const seeds = getSystemRoleSeeds();
    expect(seeds.map((s) => s.code)).toEqual([
      SYSTEM_ROLE_CODES.CLIENT_ADMIN,
      SYSTEM_ROLE_CODES.TEACHER,
      SYSTEM_ROLE_CODES.LIBRARIAN,
      SYSTEM_ROLE_CODES.ACCOUNTANT,
      SYSTEM_ROLE_CODES.COE,
    ]);

    for (const seed of seeds) {
      expect(seed.status).toBe(ROLE_STATUSES.PUBLISH);
      expect(seed.permissions.length).toBeGreaterThan(0);
      for (const perm of seed.permissions) {
        expect(isPermissionAllowedForScope(perm, seed.scope)).toBe(true);
      }
    }

    const teacherSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.TEACHER);
    expect(teacherSeed.permissions).toContain("ANSWER_SHEET_MAPPING");
    expect(teacherSeed.permissions).not.toContain("ANSWER_SHEET_QRS");

    expect(getEffectiveScope("ANSWER_SHEET_MAPPING", "MY")).toBe("MY");
    expect(getEffectiveScope("ANSWER_SHEET_MAPPING", "DEPARTMENT")).toBe("DEPARTMENT");
    expect(getEffectiveScope("ANSWER_SHEET_MAPPING", "INSTITUTE")).toBe("INSTITUTE");
    expect(getEffectiveScope("ANSWER_SHEET_MAPPING", "UNIVERSITY")).toBe("UNIVERSITY");
    expect(getEffectiveScope("USER_EVALUATION", "INSTITUTE")).toBe("MY");

    const accountantSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.ACCOUNTANT);
    const coeSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.COE);
    for (const dashPerm of ["DASHBOARD", "DASHBOARD_SIDEBAR", "DASHBOARD_EXPORT", "DASHBOARD_PRINT"]) {
      expect(accountantSeed.permissions).toContain(dashPerm);
      expect(coeSeed.permissions).toContain(dashPerm);
    }
    expect(coeSeed.permissions).toContain("ANSWER_SHEET_MAPPING");
  });
});

describe("Role status lifecycle in service and controller", () => {
  beforeEach(() => {
    mockRoleStore.clear();
    nextRoleId = 100;
    jest.clearAllMocks();
  });

  test("POST addRole defaults status to Draft", async () => {
    const req = { body: { role: "Coordinator", scope: "INSTITUTE" } };
    const res = makeRes();

    await roleController.addRole(req, res);

    expect(res.statusCode).toBe(201);
    expect(res.body.Role.status).toBe("Draft");
  });

  test("POST addRole rejects reserved system role names including Librarian, Accountant, and COE", async () => {
    for (const roleName of ["Librarian", "Accountant", "COE"]) {
      const req = { body: { role: roleName, scope: "INSTITUTE" } };
      const res = makeRes();

      await roleController.addRole(req, res);

      expect(res.statusCode).toBe(403);
      expect(res.body.message).toMatch(/reserved system name/);
    }
  });

  test("POST addRole rejects invalid status", async () => {
    const req = { body: { role: "Coordinator", status: "Published" } };
    const res = makeRes();

    await roleController.addRole(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/Allowed values are: Draft, Publish/);
  });

  test("Draft role can be deleted via query or params", async () => {
    const createdByQuery = await roleServices.addRole({ role: "Temp Role Query", code: null });
    const reqQuery = { query: { roleId: createdByQuery.roleId }, params: {} };
    const resQuery = makeRes();

    await roleController.deleteRole(reqQuery, resQuery);

    expect(resQuery.statusCode).toBe(200);
    expect(mockRoleStore.has(createdByQuery.roleId)).toBe(false);

    const createdByParam = await roleServices.addRole({ role: "Temp Role Param", code: null });
    const reqParam = { query: {}, params: { roleId: createdByParam.roleId } };
    const resParam = makeRes();

    await roleController.deleteRole(reqParam, resParam);

    expect(resParam.statusCode).toBe(200);
    expect(mockRoleStore.has(createdByParam.roleId)).toBe(false);
  });

  test("Publish role cannot be deleted and cannot revert back to Draft", async () => {
    const created = await roleServices.addRole({ role: "Registrar", code: null });

    // Transition Draft -> Publish via status controller
    const publishReq = {
      params: { roleId: created.roleId },
      body: { status: "Publish" },
    };
    const publishRes = makeRes();
    await roleController.updateRoleStatus(publishReq, publishRes);

    expect(publishRes.statusCode).toBe(200);
    expect(publishRes.body.Role.status).toBe("Publish");

    // Attempt Publish -> Draft via PATCH /role/status
    const revertStatusReq = {
      params: { roleId: created.roleId },
      body: { status: "Draft" },
    };
    const revertStatusRes = makeRes();
    await roleController.updateRoleStatus(revertStatusReq, revertStatusRes);

    expect(revertStatusRes.statusCode).toBe(400);
    expect(revertStatusRes.body.message).toMatch(/Cannot revert a published role back to Draft/);

    // Attempt Publish -> Draft via PATCH /role/
    const revertUpdateReq = {
      body: { roleId: created.roleId, status: "Draft" },
    };
    const revertUpdateRes = makeRes();
    await roleController.updateRole(revertUpdateReq, revertUpdateRes);

    expect(revertUpdateRes.statusCode).toBe(400);
    expect(revertUpdateRes.body.message).toMatch(/Cannot revert a published role back to Draft/);

    // Attempt DELETE on Publish role
    const deleteReq = { query: { roleId: created.roleId }, params: {} };
    const deleteRes = makeRes();
    await roleController.deleteRole(deleteReq, deleteRes);

    expect(deleteRes.statusCode).toBe(400);
    expect(deleteRes.body.message).toMatch(/Only Draft roles can be deleted/);
    expect(mockRoleStore.has(created.roleId)).toBe(true);
  });

  test("GET getAllRole supports optional status filter and rejects invalid filter", async () => {
    await roleServices.addRole({ role: "Draft Role", code: null });
    await roleServices.addRole({ role: "Published Role", status: "Publish", code: null });

    const draftRes = makeRes();
    await roleController.getAllRole({ query: { status: "Draft" } }, draftRes);
    expect(draftRes.statusCode).toBe(200);
    expect(draftRes.body).toHaveLength(1);
    expect(draftRes.body[0].role).toBe("Draft Role");

    const badRes = makeRes();
    await roleController.getAllRole({ query: { status: "Invalid" } }, badRes);
    expect(badRes.statusCode).toBe(400);
  });

  test("POST assignRolePermissions allows STATUS_CHANGE_REQUESTS_* on INSTITUTE role and returns 400 on unknown or out-of-scope permissions", async () => {
    const created = await roleServices.addRole({
      role: "Lifecycle Officer",
      scope: "INSTITUTE",
      code: null,
    });

    const assignReq = {
      body: {
        roleId: created.roleId,
        permissions: [
          "STATUS_CHANGE_REQUESTS_SIDEBAR",
          "STATUS_CHANGE_REQUESTS_VIEW",
          "STATUS_CHANGE_REQUESTS_CREATE",
          "STATUS_CHANGE_REQUESTS_APPROVAL",
          "STATUS_CHANGE_REQUESTS_PENALTY_DECISION",
          "STATUS_CHANGE_REQUESTS_FINAL_DECISION",
        ],
      },
    };
    const assignRes = makeRes();
    await roleController.assignRolePermissions(assignReq, assignRes);

    expect(assignRes.statusCode).toBe(200);
    expect(mockRolePermissionsModel.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([
        { roleId: created.roleId, permission: "STATUS_CHANGE_REQUESTS_SIDEBAR" },
        { roleId: created.roleId, permission: "STATUS_CHANGE_REQUESTS_VIEW" },
        { roleId: created.roleId, permission: "STATUS_CHANGE_REQUESTS_CREATE" },
        { roleId: created.roleId, permission: "STATUS_CHANGE_REQUESTS_APPROVAL" },
        { roleId: created.roleId, permission: "STATUS_CHANGE_REQUESTS_PENALTY_DECISION" },
        { roleId: created.roleId, permission: "STATUS_CHANGE_REQUESTS_FINAL_DECISION" },
      ]),
      expect.any(Object)
    );

    const unknownReq = {
      body: {
        roleId: created.roleId,
        permissions: ["NON_EXISTENT_PERMISSION"],
      },
    };
    const unknownRes = makeRes();
    await roleController.assignRolePermissions(unknownReq, unknownRes);
    expect(unknownRes.statusCode).toBe(400);
    expect(unknownRes.body.message).toMatch(/Unknown permission key\(s\): NON_EXISTENT_PERMISSION/);

    const outOfScopeReq = {
      body: {
        roleId: created.roleId,
        permissions: ["ROLES_ACCESS_CONTROL"],
      },
    };
    const outOfScopeRes = makeRes();
    await roleController.assignRolePermissions(outOfScopeReq, outOfScopeRes);
    expect(outOfScopeRes.statusCode).toBe(400);
    expect(outOfScopeRes.body.message).toMatch(/Permissions not allowed for a INSTITUTE role: ROLES_ACCESS_CONTROL/);
  });
});
