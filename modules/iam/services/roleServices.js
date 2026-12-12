import * as RoleCreationService from "../repository/roleRepository.js";
import * as model from "../../../models/index.js";
import sequelize from "../../../database/sequelizeConfig.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { VALID_SCOPES } from "../../../const/scopes.js";
import {
  isSystemRole,
  resolveRoleStatus,
  assertValidRoleStatusTransition,
  assertRoleDeletable,
} from "../../../const/roles.js";
import { isPermissionAllowedForScope, getEffectiveScope } from "../../../utility/permissionUtility.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

function assertValidScope(scope) {
  if (!VALID_SCOPES.includes(scope)) {
    throw new Error(`Invalid scope '${scope}'. Allowed: ${VALID_SCOPES.join(", ")}`);
  }
}

// Permissions the role may not hold because they don't exist or don't fit the role's scope
function partitionInvalidPermissions(permissionKeys, scope) {
  const unknown = [];
  const disallowedByScope = [];

  for (const key of permissionKeys) {
    if (!PERMISSIONS[key]) {
      unknown.push(key);
    } else if (!isPermissionAllowedForScope(key, scope)) {
      disallowedByScope.push(key);
    }
  }

  return { unknown, disallowedByScope };
}

function assertPermissionsValidForScope(permissionKeys, scope, scopeErrorPrefix) {
  const { unknown, disallowedByScope } = partitionInvalidPermissions(permissionKeys, scope);
  if (unknown.length > 0) {
    const error = new Error(`Unknown permission key(s): ${unknown.join(", ")}`);
    error.statusCode = 400;
    throw error;
  }
  if (disallowedByScope.length > 0) {
    const error = new Error(`${scopeErrorPrefix}: ${disallowedByScope.join(", ")}`);
    error.statusCode = 400;
    throw error;
  }
}

export async function addRole(RoleData) {
  return withAuditEvent(AUDIT_EVENTS.ROLE_CREATE, async ({ transaction }) => {
    assertValidScope(RoleData.scope || "INSTITUTE");
    const status = resolveRoleStatus(RoleData.status);
    if (isSystemRole(RoleData.role)) {
      const error = new Error(`Cannot create role with reserved system name '${RoleData.role}'.`);
      error.statusCode = 403;
      throw error;
    }
    const existing = await RoleCreationService.findRoleByRoleName(RoleData.role);
    if (existing) {
      const error = new Error(`Role with name '${RoleData.role}' already exists.`);
      error.statusCode = 400;
      throw error;
    }
    return RoleCreationService.addRole(
      { ...RoleData, scope: RoleData.scope || "INSTITUTE", status },
      { transaction },
    );
  });
}

export async function getRoleDetails(filters = {}) {
  if (filters?.status !== undefined && filters.status !== null && filters.status !== "") {
    resolveRoleStatus(filters.status, { allowDefault: false });
  }
  return RoleCreationService.getRoleDetails(filters);
}

export async function getSingleRoleDetails(roleId) {
  return RoleCreationService.getSingleRoleDetails(roleId);
}

export async function deleteRole(roleId) {
  return withAuditEvent(AUDIT_EVENTS.ROLE_DELETE, async ({ transaction }) => {
    const role = await model.roleModel.findOne({ where: { roleId }, transaction });
    if (!role) {
      return false;
    }
    if (isSystemRole(role)) {
      const error = new Error(`System role '${role.role}' cannot be deleted.`);
      error.statusCode = 403;
      throw error;
    }
    assertRoleDeletable(role);
    return RoleCreationService.deleteRole(roleId, { transaction });
  });
}

export async function updateRole(roleId, RoleData) {
  return withAuditEvent(AUDIT_EVENTS.ROLE_UPDATE, async ({ transaction }) => {
    const role = await model.roleModel.findOne({ where: { roleId }, transaction });
    if (!role) {
      const error = new Error(`Role not found: ${roleId}`);
      error.statusCode = 404;
      throw error;
    }
    if (isSystemRole(role)) {
      const error = new Error(`System role '${role.role}' cannot be modified.`);
      error.statusCode = 403;
      throw error;
    }
    if (RoleData.role && isSystemRole(RoleData.role)) {
      const error = new Error(`Cannot rename role to reserved system name '${RoleData.role}'.`);
      error.statusCode = 403;
      throw error;
    }

    assertValidRoleStatusTransition(role.status, RoleData.status);

    if (RoleData.scope !== undefined) {
      assertValidScope(RoleData.scope);

      // Narrowing a role's scope must not leave it holding permissions that no longer fit
      const existing = await model.rolePermissionsModel.findAll({ where: { roleId }, transaction });
      assertPermissionsValidForScope(
        existing.map((rp) => rp.permission),
        RoleData.scope,
        `Role has permissions not allowed at ${RoleData.scope} scope`,
      );
    }
    return RoleCreationService.updateRole(roleId, RoleData, { transaction });
  });
}

/**
 * Update a role's lifecycle status ('Draft' -> 'Publish').
 * Once published, a role cannot revert back to Draft.
 */
export async function updateRoleStatus(roleId, status) {
  return withAuditEvent(AUDIT_EVENTS.ROLE_STATUS_UPDATE, async ({ transaction }) => {
    const role = await model.roleModel.findOne({ where: { roleId }, transaction });
    if (!role) {
      const error = new Error(`Role not found: ${roleId}`);
      error.statusCode = 404;
      throw error;
    }
    if (isSystemRole(role)) {
      const error = new Error(`System role '${role.role}' cannot be modified.`);
      error.statusCode = 403;
      throw error;
    }

    assertValidRoleStatusTransition(role.status, status);

    await RoleCreationService.updateRole(roleId, { status }, { transaction });
    const updatedRole = await RoleCreationService.getSingleRoleDetails(roleId, { transaction });
    if (!updatedRole) {
      const error = new Error(`Role not found: ${roleId}`);
      error.statusCode = 404;
      throw error;
    }
    return updatedRole;
  });
}

/**
 * Get all permissions of a role.
 * Returns array of { rolePermissionsId, roleId, permission, scope } where `scope` is the
 * scope the permission effectively runs at for this role.
 */
export async function getRolePermissions(roleId) {
  const role = await model.roleModel.findOne({ where: { roleId } });
  if (!role) {
    throw new Error(`Role not found: ${roleId}`);
  }

  const mappings = await model.rolePermissionsModel.findAll({ where: { roleId } });

  return mappings.map((m) => ({
    rolePermissionsId: m.rolePermissionsId,
    roleId: m.roleId,
    permission: m.permission,
    scope: getEffectiveScope(m.permission, role.scope),
  }));
}

/**
 * Replace a role's permissions.
 * Accepts permission keys (or { permission } objects). Each permission must be allowed
 * at the role's scope (see `possibleScopes` in const/permissions.js).
 * @param {number} roleId
 * @param {Array<string|{permission: string}>} permissions
 */
export async function assignRolePermissions(roleId, permissions, transaction = null) {
  const runner = async (activeTransaction) => {
    const roleRecord = await model.roleModel.findOne({
      where: { role_id: roleId },
      transaction: activeTransaction
    });

    if (!roleRecord) {
      const error = new Error(`Role not found: ${roleId}`);
      error.statusCode = 404;
      throw error;
    }

    if (isSystemRole(roleRecord)) {
      const error = new Error(`Permissions for system role '${roleRecord.role}' cannot be modified.`);
      error.statusCode = 403;
      throw error;
    }

    const keys = [
      ...new Set(permissions.map((p) => (typeof p === "string" ? p : p?.permission)).filter(Boolean)),
    ];

    assertPermissionsValidForScope(
      keys,
      roleRecord.scope,
      `Permissions not allowed for a ${roleRecord.scope} role`,
    );

    await model.rolePermissionsModel.destroy({
      where: { role_id: roleId },
      transaction: activeTransaction
    });

    return await model.rolePermissionsModel.bulkCreate(
      keys.map((permission) => ({ roleId: Number(roleId), permission })),
      { transaction: activeTransaction },
    );
  };

  if (transaction) {
    return runner(transaction);
  }
  return withAuditEvent(AUDIT_EVENTS.ROLE_PERMISSIONS_ASSIGN, async ({ transaction: auditTx }) => {
    return runner(auditTx);
  });
}
