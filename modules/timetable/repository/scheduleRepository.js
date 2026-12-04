import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { requestContext } from "../../../utility/requestContext.js";

const AUDIT_EXCLUDED_ATTRS = ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"];
const EXCLUDED_ROLE_CODES = new Set(["SYS_STUDENT", "STUDENT", "PARENT"]);

export async function addSchedule(scheduleData, options = {}) {
  return await scoped(model.scheduleModel).create(scheduleData, options);
}

export async function getScheduleDetails({ status, scheduleType, search, page, limit } = {}) {
  const where = {};
  if (status) where.status = status;
  if (scheduleType) where.scheduleType = scheduleType;
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    where[Op.or] = [{ scheduleName: { [Op.like]: term } }, { description: { [Op.like]: term } }];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.max(1, parseInt(limit, 10) || 10);

  const result = await scoped(model.scheduleModel).findAndCountAll({
    where,
    attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
    include: [
      {
        model: model.scheduleAssignModel,
        as: "assignedEmployees",
        required: false,
        attributes: ["scheduleAssignId", "userId"],
      },
    ],
    order: [["scheduleId", "DESC"]],
    limit: pageSize,
    offset: (pageNum - 1) * pageSize,
    distinct: true,
  });

  return {
    data: result.rows,
    pagination: { total: result.count, page: pageNum, limit: pageSize },
  };
}

export async function getSingleScheduleDetails(scheduleId) {
  return await scoped(model.scheduleModel).findOne({
    where: { scheduleId },
    attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
    include: [
      {
        model: model.scheduleAssignModel,
        as: "assignedEmployees",
        required: false,
        attributes: ["scheduleAssignId", "userId"],
      },
    ],
  });
}

export async function updateSchedule(scheduleId, scheduleData, options = {}) {
  await scoped(model.scheduleModel).update(scheduleData, {
    where: { scheduleId },
    transaction: options.transaction,
    individualHooks: true,
  });

  return await scoped(model.scheduleModel).findOne({
    where: { scheduleId },
    attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
    transaction: options.transaction,
  });
}

export async function deleteSchedule(scheduleId, options = {}) {
  await scoped(model.scheduleAssignModel).destroy({
    where: { scheduleId },
    transaction: options.transaction,
    individualHooks: true,
  });

  const deleted = await scoped(model.scheduleModel).destroy({
    where: { scheduleId },
    transaction: options.transaction,
    individualHooks: true,
  });
  return deleted > 0;
}

/**
 * Fetches distinct users belonging to `roleIds` within current university/institute scope
 * via pure Sequelize ORM (`scoped(model.userModel)` + `Op.or`).
 */
async function findUsersByRoleIds(roleIds, { search = "" } = {}) {
  const cleanRoleIds = Array.from(new Set(roleIds.map(Number).filter(Boolean)));
  if (!cleanRoleIds.length) return { users: [], roleToUserIds: new Map() };

  const store = requestContext.getStore() || {};
  const roleIdSet = new Set(cleanRoleIds);

  const [rolePerms, empRoles] = await Promise.all([
    scoped(model.userRolePermissionModel).findAll({
      where: { roleId: { [Op.in]: cleanRoleIds } },
      attributes: ["userId", "roleId"],
      raw: true,
    }),
    scoped(model.employeeModel).findAll({
      where: { roleId: { [Op.in]: cleanRoleIds } },
      attributes: ["userId", "roleId"],
      raw: true,
    }),
  ]);

  const matchedRolesByUser = new Map();
  for (const row of [...rolePerms, ...empRoles]) {
    const uid = Number(row.userId);
    const rid = Number(row.roleId);
    if (!uid || !rid) continue;
    if (!matchedRolesByUser.has(uid)) matchedRolesByUser.set(uid, new Set());
    matchedRolesByUser.get(uid).add(rid);
  }

  const matchedUserIds = Array.from(matchedRolesByUser.keys());
  const roleOr = [{ defaultRoleId: { [Op.in]: cleanRoleIds } }];
  if (matchedUserIds.length) roleOr.push({ userId: { [Op.in]: matchedUserIds } });

  const andConditions = [{ [Op.or]: roleOr }];

  if (store.universityId) {
    andConditions.push({
      [Op.or]: [
        { "$employee.university_id$": store.universityId },
        { "$employee.employee_id$": null, universityId: store.universityId },
      ],
    });
  }
  if (store.instituteId) {
    andConditions.push({
      [Op.or]: [
        { "$employee.institute_id$": store.instituteId },
        { "$employee.employee_id$": null, defaultInstituteId: store.instituteId },
      ],
    });
  }

  const term = String(search || "").trim();
  if (term) {
    const like = `%${term}%`;
    andConditions.push({
      [Op.or]: [
        { userName: { [Op.like]: like } },
        { email: { [Op.like]: like } },
        { "$employee.employee_name$": { [Op.like]: like } },
        { "$employee.employee_Code$": { [Op.like]: like } },
      ],
    });
  }

  const rows = await scoped(model.userModel).findAll({
    where: { [Op.and]: andConditions },
    attributes: ["userId", "userName", "email", "status", "defaultRoleId"],
    include: [
      {
        model: model.employeeModel,
        as: "employee",
        required: false,
        attributes: ["employeeId", "employeeCode", "employeeName", "roleId", "departmentId", "employmentType"],
      },
    ],
    order: [["userName", "ASC"]],
  });

  const roleToUserIds = new Map(cleanRoleIds.map((rid) => [rid, new Set()]));
  const users = rows.map((u) => {
    const plain = u.get ? u.get({ plain: true }) : u;
    const emp = plain.employee || null;
    const uid = Number(plain.userId);
    const matched = new Set(matchedRolesByUser.get(uid) || []);

    if (roleIdSet.has(Number(plain.defaultRoleId))) matched.add(Number(plain.defaultRoleId));
    if (roleIdSet.has(Number(emp?.roleId))) matched.add(Number(emp.roleId));

    for (const rid of matched) roleToUserIds.get(rid)?.add(uid);

    return {
      userId: plain.userId,
      userName: plain.userName,
      email: plain.email,
      status: plain.status || "active",
      employeeId: emp?.employeeId || null,
      employeeCode: emp?.employeeCode || `EMP-${String(plain.userId).padStart(4, "0")}`,
      name: emp?.employeeName || plain.userName || "Unnamed Employee",
      departmentId: emp?.departmentId || null,
      employmentType: emp?.employmentType || null,
      matchedRoleIds: Array.from(matched),
    };
  });

  users.sort((a, b) => a.name.localeCompare(b.name));
  return { users, roleToUserIds };
}

export async function getEmployeeCategories() {
  const rawRoles = await scoped(model.roleModel).findAll({
    attributes: ["roleId", "role", "code", "scope"],
    order: [["role", "ASC"]],
  });

  const roles = rawRoles.filter((r) => {
    const name = String(r.role || "").toLowerCase();
    const code = String(r.code || "").toUpperCase();
    return !EXCLUDED_ROLE_CODES.has(code) && !name.includes("student") && !name.includes("parent");
  });

  if (!roles.length) return [];

  const { roleToUserIds } = await findUsersByRoleIds(roles.map((r) => r.roleId));
  return roles.map((r) => ({
    roleId: r.roleId,
    roleName: r.role,
    roleCode: r.code,
    scope: r.scope,
    totalMembers: roleToUserIds.get(Number(r.roleId))?.size || 0,
  }));
}

export async function getCategoryMembers(roleId, { search = "", page = 1, limit = 50, scheduleId = null } = {}) {
  const numericRoleId = Number(roleId);
  const { users } = await findUsersByRoleIds([numericRoleId], { search });
  const userIds = users.map((u) => u.userId);

  const assignmentMap = new Map();
  if (userIds.length) {
    const published = await getPublishedAssignmentsForUsers(userIds);
    for (const row of published) {
      if (!assignmentMap.has(row.userId)) assignmentMap.set(row.userId, []);
      assignmentMap.get(row.userId).push(row.schedule);
    }
  }

  let selectedIds = new Set();
  if (scheduleId) {
    const schedule = await getSingleScheduleDetails(scheduleId);
    const cat = schedule?.applicability?.find((c) => Number(c.roleId) === numericRoleId);
    if (cat?.selectionMode === "ALL") {
      selectedIds = new Set(userIds.map(Number));
    } else if (Array.isArray(cat?.employeeIds)) {
      selectedIds = new Set(cat.employeeIds.map(Number));
    }
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.max(1, parseInt(limit, 10) || 50);
  const start = (pageNum - 1) * pageSize;

  const employees = users.slice(start, start + pageSize).map(({ matchedRoleIds, userName, ...u }) => {
    const schedules = assignmentMap.get(u.userId) || [];
    return {
      ...u,
      currentSchedules: schedules,
      currentSchedule: schedules[0] || null,
      isSelected: selectedIds.has(Number(u.userId)),
    };
  });

  return {
    roleId: numericRoleId,
    totalMembers: users.length,
    page: pageNum,
    limit: pageSize,
    totalPages: Math.ceil(users.length / pageSize) || 1,
    employees,
  };
}

export async function resolveApplicabilityUsers(applicability = []) {
  if (!Array.isArray(applicability) || !applicability.length) return [];

  const roleIds = applicability.map((e) => Number(e?.roleId)).filter(Boolean);
  if (!roleIds.length) return [];

  const { users } = await findUsersByRoleIds(roleIds);
  const usersByRole = new Map();
  for (const u of users) {
    for (const rid of u.matchedRoleIds) {
      if (!usersByRole.has(rid)) usersByRole.set(rid, []);
      usersByRole.get(rid).push(u);
    }
  }

  const resolved = new Map();
  for (const entry of applicability) {
    const roleId = Number(entry?.roleId);
    if (!roleId) continue;

    const selectionMode = String(entry?.selectionMode || "ALL").toUpperCase();
    const picked = new Set((entry?.employeeIds || []).map(Number).filter(Boolean));
    if (selectionMode === "SPECIFIC" && !picked.size) continue;

    for (const u of usersByRole.get(roleId) || []) {
      if (selectionMode === "SPECIFIC" && !picked.has(Number(u.userId))) continue;
      if (!resolved.has(u.userId)) {
        resolved.set(u.userId, {
          userId: u.userId,
          employeeId: u.employeeId,
          employeeCode: u.employeeCode,
          name: u.name,
          email: u.email,
          categories: [],
        });
      }
      resolved.get(u.userId).categories.push({ roleId, roleName: entry.roleName || null, selectionMode });
    }
  }

  return Array.from(resolved.values());
}

export async function getPublishedAssignmentsForUsers(userIds = [], { excludeScheduleId = null } = {}) {
  if (!userIds.length) return [];

  const scheduleWhere = { ...buildScope(model.scheduleModel), status: "Published" };
  if (excludeScheduleId) scheduleWhere.scheduleId = { [Op.ne]: Number(excludeScheduleId) };

  const assignments = await scoped(model.scheduleAssignModel).findAll({
    where: { userId: { [Op.in]: userIds.map(Number) } },
    attributes: ["scheduleAssignId", "scheduleId", "userId"],
    include: [
      {
        model: model.scheduleModel,
        as: "schedule",
        required: true,
        where: scheduleWhere,
        attributes: ["scheduleId", "scheduleName", "scheduleType", "effectiveFrom", "effectiveTo", "status"],
      },
    ],
  });

  return assignments.map((item) => (item.get ? item.get({ plain: true }) : item));
}

export async function replaceScheduleAssignments(scheduleId, userIds = [], { createdBy, updatedBy, transaction } = {}) {
  const existing = await scoped(model.scheduleAssignModel).findAll({ where: { scheduleId }, transaction });
  const targetSet = new Set(userIds.map(Number).filter(Boolean));
  const kept = new Set();

  for (const row of existing) {
    if (!targetSet.has(Number(row.userId))) {
      await row.destroy({ transaction });
    } else {
      kept.add(Number(row.userId));
    }
  }

  const toCreate = Array.from(targetSet)
    .filter((uid) => !kept.has(uid))
    .map((userId) => ({ scheduleId, userId, createdBy, updatedBy }));

  if (toCreate.length) {
    await scoped(model.scheduleAssignModel).bulkCreate(toCreate, { transaction, individualHooks: true });
  }
}

export async function removeUsersFromSchedules(userIds = [], scheduleIds = [], options = {}) {
  if (!userIds.length || !scheduleIds.length) return 0;
  return await scoped(model.scheduleAssignModel).destroy({
    where: {
      userId: { [Op.in]: userIds.map(Number) },
      scheduleId: { [Op.in]: scheduleIds.map(Number) },
    },
    transaction: options.transaction,
    individualHooks: true,
  });
}

// ─── Legacy / Teacher Attendance Methods (Preserved) ─────────────────────────

export async function getAssignTeacher() {
  const scheduleWhere = buildScope(model.scheduleModel);
  const employeeWhere = buildScope(model.employeeModel);

  return await scoped(model.scheduleAssignModel).findAll({
    attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
    include: [
      {
        model: model.scheduleModel,
        as: "schedule",
        required: true,
        where: scheduleWhere,
        attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
      },
      {
        model: model.employeeModel,
        as: "employeeSchedule",
        required: false,
        where: employeeWhere,
        attributes: ["userId", "employeeName", "employeeCode", "departmentId", "employmentType"],
      },
    ],
  });
}

export async function attendence(data, options = {}) {
  return await scoped(model.teacherAttendeceModel).create(data, options);
}

export async function updateAttendence(teacherAttendenceId, data, options = {}) {
  return await scoped(model.teacherAttendeceModel).update(data, {
    where: { teacherAttendenceId },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function getAllAttendence(page, limit, fromDate, toDate) {
  const whereClause = {};
  const scheduleWhere = buildScope(model.scheduleModel);

  if (fromDate && toDate) whereClause.date = { [Op.between]: [fromDate, toDate] };
  else if (fromDate) whereClause.date = { [Op.gte]: fromDate };
  else if (toDate) whereClause.date = { [Op.lte]: toDate };

  const pageNumber = parseInt(page, 10) || 1;
  const pageSize = parseInt(limit, 10) || 10;

  const attendances = await scoped(model.teacherAttendeceModel).findAndCountAll({
    where: whereClause,
    attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
    include: [
      {
        model: model.scheduleAssignModel,
        as: "scheduleAssign",
        required: true,
        attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
        include: [
          {
            model: model.scheduleModel,
            as: "schedule",
            required: true,
            where: scheduleWhere,
            attributes: { exclude: AUDIT_EXCLUDED_ATTRS },
          },
          {
            model: model.employeeModel,
            as: "employeeSchedule",
            attributes: ["userId", "employeeName", "employeeCode", "departmentId", "employmentType"],
          },
        ],
      },
    ],
    limit: pageSize,
    offset: (pageNumber - 1) * pageSize,
    order: [["date", "DESC"]],
  });

  return {
    totalRecords: attendances.count,
    totalPages: Math.ceil(attendances.count / pageSize),
    currentPage: pageNumber,
    data: attendances.rows,
  };
}
