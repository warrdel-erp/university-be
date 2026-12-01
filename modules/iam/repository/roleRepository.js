import * as model from "../../../models/index.js";
import { QueryTypes } from "sequelize";
import sequelize from "../../../database/sequelizeConfig.js";
import { scoped } from "../../../utility/scoped.js";
import { isSystemRole } from "../../../const/roles.js";

export async function addRole(RoleData, options = {}) {
  try {
    return scoped(model.roleModel).create(RoleData, options);
  } catch (error) {
    console.error("Error in add Role :", error);
    throw error;
  }
}

export async function getRoleDetails() {
  try {
    return scoped(model.roleModel).findAll({
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
    });
  } catch (error) {
    console.error("Error fetching Role details:", error);
    throw error;
  }
}

export async function getSingleRoleDetails(roleId) {
  try {
    return scoped(model.roleModel).findOne({
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
      where: { roleId },
    });
  } catch (error) {
    console.error("Error fetching Role details:", error);
    throw error;
  }
}

export async function findStudentRoleId() {
  const roles = await scoped(model.roleModel).findAll({
    attributes: ["roleId", "role"],
  });
  for (const row of roles) {
    const plain = typeof row.get === "function" ? row.get({ plain: true }) : row;
    const name = String(plain.role ?? "").trim().toUpperCase();
    if (name === "STUDENT") return plain.roleId;
  }
  return null;
}

export async function findRoleByRoleName(roleName) {
  try {
    const roleRecord = await scoped(model.roleModel).findOne({
      where: { role: roleName }
    });
    return roleRecord ? (typeof roleRecord.get === "function" ? roleRecord.get({ plain: true }) : roleRecord) : null;
  } catch (error) {
    console.error("Error finding role by name:", error);
    throw error;
  }
}

export async function deleteRole(roleId, options = {}) {
  const existing = await scoped(model.roleModel).findOne({
    attributes: ["roleId", "role", "code"],
    where: { roleId },
    ...options,
  });
  if (!existing) {
    return false;
  }

  if (isSystemRole(existing)) {
    const error = new Error(`Role '${existing.role}' is a system-generated role and cannot be deleted.`);
    error.statusCode = 403;
    throw error;
  }

  const deleted = await scoped(model.roleModel).destroy({ where: { roleId }, ...options });
  return deleted > 0;
}

export async function updateRole(roleId, RoleData, options = {}) {
  try {
    const existing = await scoped(model.roleModel).findOne({
      attributes: ["roleId", "role", "code"],
      where: { roleId },
      ...options,
    });
    if (!existing) {
      return [0];
    }

    if (isSystemRole(existing)) {
      const error = new Error(`Role '${existing.role}' is a system-generated role and cannot be edited.`);
      error.statusCode = 403;
      throw error;
    }

    // Ensure client cannot set code on custom roles
    delete RoleData.code;

    return scoped(model.roleModel).update(RoleData, { where: { roleId }, ...options });
  } catch (error) {
    console.error(`Error updating Role creation ${roleId}:`, error);
    throw error;
  }
}
