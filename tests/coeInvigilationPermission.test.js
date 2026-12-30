import { createRequire } from "node:module";
import { jest } from "@jest/globals";
import {
  COE_DEFAULT_PERMISSIONS,
  SYSTEM_ROLE_CODES,
  getSystemRoleSeeds,
} from "../const/roles.js";
import {
  getEffectiveScope,
  isPermissionAllowedForScope,
} from "../utility/permissionUtility.js";

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261229133500-sync-coe-user-invigilation-permission.cjs");

const seeds = getSystemRoleSeeds();
const coeSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.COE);
const librarianSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.LIBRARIAN);
const accountantSeed = seeds.find((s) => s.code === SYSTEM_ROLE_CODES.ACCOUNTANT);

const ROLES_DATA = {
  50: { roleId: 50, role: "COE", code: "SYS_COE", scope: "INSTITUTE" },
};

const ROLE_PERMISSIONS_DATA = {
  50: coeSeed.permissions.map((permission) => ({
    roleId: 50,
    permission,
  })),
};

function wrapPlain(obj) {
  if (!obj) return null;
  return { ...obj, get: () => ({ ...obj }) };
}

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
    findOne: jest.fn(async ({ where } = {}) =>
      wrapPlain(ROLES_DATA[Number(where?.roleId)]),
    ),
  },
  rolePermissionsModel: {
    findAll: jest.fn(async ({ where } = {}) =>
      (ROLE_PERMISSIONS_DATA[Number(where?.roleId)] || []).map(wrapPlain),
    ),
  },
  userRolePermissionModel: {
    findAll: jest.fn(async ({ where } = {}) => {
      if (Number(where?.userId) !== 101 || Number(where?.roleId) !== 50) {
        return [];
      }
      return [
        {
          roleId: 50,
          resourceId: 10,
          userRole: ROLES_DATA[50],
        },
      ];
    }),
  },
  employeeModel: { findOne: jest.fn(async () => null) },
  userDepartmentPositionsModel: { findAll: jest.fn(async () => []) },
  departmentPositionsModel: {},
}));

const { getUserPermissions } = await import("../utility/authEngine.js");
const { getUserPermissionsByUserId } = await import(
  "../modules/iam/repository/userPermissionRepository.js"
);

describe("COE USER_INVIGILATION permission configuration", () => {
  test("COE_DEFAULT_PERMISSIONS and SYS_COE seed include USER_INVIGILATION without leaking to Librarian/Accountant", () => {
    expect(COE_DEFAULT_PERMISSIONS).toContain("USER_INVIGILATION");
    expect(coeSeed.permissions).toContain("USER_INVIGILATION");
    expect(librarianSeed.permissions).not.toContain("USER_INVIGILATION");
    expect(accountantSeed.permissions).not.toContain("USER_INVIGILATION");

    expect(isPermissionAllowedForScope("USER_INVIGILATION", "INSTITUTE")).toBe(true);
    expect(getEffectiveScope("USER_INVIGILATION", "INSTITUTE")).toBe("MY");
  });

  test("authEngine and userPermissionRepository resolve USER_INVIGILATION at MY scope for COE user", async () => {
    const permissionsMap = await getUserPermissions(101, 50);
    expect(permissionsMap.USER_INVIGILATION).toEqual({
      permissionKey: "USER_INVIGILATION",
      scopeKey: "MY",
      resourceIds: [101],
    });

    const userPermissionsList = await getUserPermissionsByUserId(101, 50);
    expect(userPermissionsList).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          permission: "USER_INVIGILATION",
          scope: "MY",
          roleId: 50,
          roleName: "COE",
          resourceIds: [101],
        }),
      ]),
    );
  });
});

describe("Migration 20261229133500-sync-coe-user-invigilation-permission", () => {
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

      if (normalized.startsWith("SELECT role_id FROM role WHERE university_id = :universityId AND (")) {
        const uId = options.replacements.universityId;
        const role = rolesByUniv[uId];
        return [role ? [role] : []];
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

  test("up inserts USER_INVIGILATION for SYS_COE only where missing", async () => {
    const { queryInterface, insertedRoles, insertedPerms } = createMockQueryInterface({
      rolesByUniv: {
        1: { role_id: 10 },
        2: { role_id: 20 },
      },
      existingPermsByRole: {
        10: [],
        20: ["USER_INVIGILATION"],
      },
    });

    await migration.up(queryInterface);

    expect(insertedRoles).toHaveLength(0);
    expect(insertedPerms).toHaveLength(1);
    expect(insertedPerms[0]).toMatchObject({
      role_id: 10,
      permission: "USER_INVIGILATION",
    });
  });

  test("up creates SYS_COE with full COE seed including USER_INVIGILATION if role is missing", async () => {
    const { queryInterface, insertedRoles, insertedPerms } = createMockQueryInterface({
      rolesByUniv: {
        7: null,
      },
    });

    await migration.up(queryInterface);

    expect(insertedRoles).toHaveLength(1);
    expect(insertedRoles[0]).toMatchObject({
      role: "COE",
      code: "SYS_COE",
      scope: "INSTITUTE",
      status: "Publish",
      university_id: 7,
    });
    expect(insertedPerms.map((p) => p.permission)).toContain("USER_INVIGILATION");
  });

  test("down removes USER_INVIGILATION from COE roles", async () => {
    const { queryInterface, deletedQueries } = createMockQueryInterface();

    await migration.down(queryInterface);

    expect(deletedQueries).toHaveLength(1);
    expect(deletedQueries[0]).toEqual({
      code: "SYS_COE",
      roleName: "COE",
      permissions: ["USER_INVIGILATION"],
    });
  });
});
