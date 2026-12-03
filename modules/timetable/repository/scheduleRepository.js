import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { requestContext } from "../../../utility/requestContext.js";

function getTenantContext(overrides = {}) {
  const ctx = requestContext.getStore() || {};
  return {
    universityId: overrides.universityId ?? ctx.universityId ?? null,
    instituteId: overrides.instituteId ?? ctx.instituteId ?? null,
    academicYearId: overrides.academicYearId ?? ctx.academicYearId ?? null,
  };
}

export async function getScheduleInScope(scheduleId) {
  return await scoped(model.scheduleModel).findOne({
    where: { scheduleId },
    attributes: ["scheduleId"],
  });
}

export async function addSchedule(scheduleData, options = {}) {
  try {
    return await scoped(model.scheduleModel).create(scheduleData, options);
  } catch (error) {
    console.error("Error in add Schedule :", error);
    throw error;
  }
}

export async function getScheduleDetails(filters = {}) {
  try {
    const where = {};
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.scheduleType) {
      where.scheduleType = filters.scheduleType;
    }
    if (filters.search && String(filters.search).trim()) {
      const term = `%${String(filters.search).trim()}%`;
      where[Op.or] = [
        { scheduleName: { [Op.like]: term } },
        { description: { [Op.like]: term } },
      ];
    }

    const queryOptions = {
      where,
      attributes: {
        exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
      },
      include: [
        {
          model: model.scheduleAssignModel,
          as: "assignedEmployees",
          required: false,
          attributes: ["scheduleAssignId", "userId"],
        },
      ],
      order: [["scheduleId", "DESC"]],
    };

    const page = Math.max(1, parseInt(filters.page, 10) || 1);
    const limit = Math.max(1, parseInt(filters.limit, 10) || 10);
    queryOptions.limit = limit;
    queryOptions.offset = (page - 1) * limit;
    queryOptions.distinct = true;

    const result = await scoped(model.scheduleModel).findAndCountAll(queryOptions);
    return {
      data: result.rows,
      pagination: {
        total: result.count,
        page,
        limit,
      },
    };
  } catch (error) {
    console.error("Error fetching Schedule with details:", error);
    throw error;
  }
}

export async function getSingleScheduleDetails(scheduleId) {
  try {
    return await scoped(model.scheduleModel).findOne({
      where: { scheduleId },
      attributes: {
        exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
      },
      include: [
        {
          model: model.scheduleAssignModel,
          as: "assignedEmployees",
          required: false,
          attributes: ["scheduleAssignId", "userId"],
        },
      ],
    });
  } catch (error) {
    console.error("Error fetching Schedule details:", error);
    throw error;
  }
}

export async function deleteSchedule(scheduleId, options = {}) {
  await model.scheduleAssignModel.destroy({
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

export async function updateSchedule(scheduleId, scheduleData, options = {}) {
  try {
    await scoped(model.scheduleModel).update(scheduleData, {
      where: { scheduleId },
      transaction: options.transaction,
      individualHooks: true,
    });
    return await scoped(model.scheduleModel).findOne({
      where: { scheduleId },
      attributes: {
        exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
      },
      transaction: options.transaction,
    });
  } catch (error) {
    console.error(`Error updating Schedule ${scheduleId}:`, error);
    throw error;
  }
}

/**
 * Fetches users belonging to any of the given roleIds via pure Sequelize ORM
 * (`scoped(model.userModel)` + `Op.or`), checking `defaultRoleId`, `employee.roleId`,
 * and `user_role_permission_scope.roleId` within university/institute scope.
 */
async function findUsersByRoleIds(roleIds = [], { search = "", ...tenantOverrides } = {}) {
  const cleanRoleIds = Array.from(new Set(roleIds.map(Number).filter(Boolean)));
  if (cleanRoleIds.length === 0) {
    return { users: [], roleToUserIds: new Map() };
  }

  const { universityId, instituteId } = getTenantContext(tenantOverrides);
  const roleIdSet = new Set(cleanRoleIds);

  const [rolePerms, empRoles] = await Promise.all([
    model.userRolePermissionModel.findAll({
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

  const roleToMatchedIds = new Map();
  const matchedUserIdSet = new Set();

  for (const row of [...rolePerms, ...empRoles]) {
    const uid = Number(row.userId);
    const rid = Number(row.roleId);
    if (!uid || !rid) continue;
    matchedUserIdSet.add(uid);
    if (!roleToMatchedIds.has(uid)) {
      roleToMatchedIds.set(uid, new Set());
    }
    roleToMatchedIds.get(uid).add(rid);
  }

  const roleFilterOr = [{ defaultRoleId: { [Op.in]: cleanRoleIds } }];
  if (matchedUserIdSet.size > 0) {
    roleFilterOr.push({ userId: { [Op.in]: Array.from(matchedUserIdSet) } });
  }

  const andConditions = [{ [Op.or]: roleFilterOr }];

  if (universityId) {
    andConditions.push({
      [Op.or]: [
        { "$employee.university_id$": universityId },
        { "$employee.employee_id$": null, universityId },
      ],
    });
  }

  if (instituteId) {
    andConditions.push({
      [Op.or]: [
        { "$employee.institute_id$": instituteId },
        { "$employee.employee_id$": null, defaultInstituteId: instituteId },
      ],
    });
  }

  const searchTrimmed = String(search || "").trim();
  if (searchTrimmed) {
    const term = `%${searchTrimmed}%`;
    andConditions.push({
      [Op.or]: [
        { userName: { [Op.like]: term } },
        { email: { [Op.like]: term } },
        { "$employee.employee_name$": { [Op.like]: term } },
        { "$employee.employee_Code$": { [Op.like]: term } },
      ],
    });
  }

  const users = await scoped(model.userModel).findAll({
    where: { [Op.and]: andConditions },
    attributes: ["userId", "userName", "email", "status", "defaultRoleId"],
    include: [
      {
        model: model.employeeModel,
        as: "employee",
        required: false,
        attributes: [
          "employeeId",
          "employeeCode",
          "employeeName",
          "roleId",
          "departmentId",
          "employmentType",
        ],
      },
    ],
    order: [["userName", "ASC"]],
  });

  const roleToUserIds = new Map();
  for (const rid of cleanRoleIds) {
    roleToUserIds.set(rid, new Set());
  }

  const formattedUsers = users.map((u) => {
    const plain = u.get ? u.get({ plain: true }) : u;
    const emp = plain.employee || null;
    const uid = Number(plain.userId);
    const matchedRoles = new Set(roleToMatchedIds.get(uid) || []);

    if (plain.defaultRoleId && roleIdSet.has(Number(plain.defaultRoleId))) {
      matchedRoles.add(Number(plain.defaultRoleId));
    }
    if (emp?.roleId && roleIdSet.has(Number(emp.roleId))) {
      matchedRoles.add(Number(emp.roleId));
    }

    for (const rid of matchedRoles) {
      roleToUserIds.get(rid)?.add(uid);
    }

    return {
      userId: plain.userId,
      userName: plain.userName,
      email: plain.email,
      userStatus: plain.status,
      employeeId: emp?.employeeId || null,
      employeeCode: emp?.employeeCode || null,
      employeeName: emp?.employeeName || null,
      departmentId: emp?.departmentId || null,
      employmentType: emp?.employmentType || null,
      matchedRoleIds: Array.from(matchedRoles),
    };
  });

  formattedUsers.sort((a, b) =>
    String(a.employeeName || a.userName || "").localeCompare(
      String(b.employeeName || b.userName || "")
    )
  );

  return { users: formattedUsers, roleToUserIds };
}

export async function getEmployeeCategories(filters = {}) {
  const { universityId, instituteId } = getTenantContext(filters);

  const rawRoles = await scoped(model.roleModel).findAll({
    where: universityId ? { universityId } : {},
    attributes: ["roleId", "role", "code", "scope"],
    order: [["role", "ASC"]],
  });

  const roles = rawRoles.filter((r) => {
    const roleName = String(r.role || "").toLowerCase();
    const code = String(r.code || "").toUpperCase();
    if (code === "SYS_STUDENT" || code === "STUDENT" || code === "PARENT") return false;
    if (roleName.includes("student") || roleName.includes("studnet") || roleName.includes("parent")) {
      return false;
    }
    return true;
  });

  if (roles.length === 0) return [];

  const roleIds = roles.map((r) => r.roleId);
  const { roleToUserIds } = await findUsersByRoleIds(roleIds, { universityId, instituteId });

  return roles.map((r) => ({
    roleId: r.roleId,
    roleName: r.role,
    roleCode: r.code,
    scope: r.scope,
    totalMembers: roleToUserIds.get(Number(r.roleId))?.size || 0,
  }));
}

export async function getCategoryMembers(
  roleId,
  { search = "", page = 1, limit = 50, scheduleId = null, ...tenantOverrides } = {}
) {
  const numericRoleId = Number(roleId);
  const { users } = await findUsersByRoleIds([numericRoleId], { search, ...tenantOverrides });

  const userIds = users.map((u) => u.userId).filter(Boolean);
  const assignmentMap = new Map();

  if (userIds.length > 0) {
    const publishedAssignments = await getPublishedAssignmentsForUsers(userIds, tenantOverrides);
    for (const row of publishedAssignments) {
      if (!assignmentMap.has(row.userId)) {
        assignmentMap.set(row.userId, []);
      }
      assignmentMap.get(row.userId).push(row.schedule);
    }
  }

  let selectedIds = new Set();
  if (scheduleId) {
    const schedule = await getSingleScheduleDetails(scheduleId);
    if (schedule && Array.isArray(schedule.applicability)) {
      const cat = schedule.applicability.find((c) => Number(c.roleId) === numericRoleId);
      if (cat?.selectionMode === "ALL") {
        selectedIds = new Set(userIds.map(Number));
      } else if (Array.isArray(cat?.employeeIds)) {
        const picked = new Set(cat.employeeIds.map(Number));
        for (const u of users) {
          if (picked.has(Number(u.userId)) || (u.employeeId && picked.has(Number(u.employeeId)))) {
            selectedIds.add(Number(u.userId));
          }
        }
      }
    }
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.max(1, parseInt(limit, 10) || 50);
  const start = (pageNum - 1) * pageSize;

  const formatted = users.slice(start, start + pageSize).map((u) => {
    const schedules = assignmentMap.get(u.userId) || [];
    return {
      userId: u.userId,
      employeeId: u.employeeId || null,
      employeeCode: u.employeeCode || `EMP-${String(u.userId).padStart(4, "0")}`,
      name: u.employeeName || u.userName || "Unnamed Employee",
      email: u.email,
      status: u.userStatus || "active",
      departmentId: u.departmentId || null,
      employmentType: u.employmentType || null,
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
    employees: formatted,
  };
}

export async function resolveApplicabilityUsers(applicability = [], tenantOverrides = {}) {
  if (!Array.isArray(applicability) || applicability.length === 0) {
    return [];
  }

  const roleIds = applicability.map((e) => Number(e?.roleId)).filter(Boolean);
  if (roleIds.length === 0) return [];

  const { users } = await findUsersByRoleIds(roleIds, tenantOverrides);
  const usersByRole = new Map();
  for (const u of users) {
    for (const rid of u.matchedRoleIds) {
      if (!usersByRole.has(rid)) usersByRole.set(rid, []);
      usersByRole.get(rid).push(u);
    }
  }

  const resolvedMap = new Map();

  for (const entry of applicability) {
    const roleId = Number(entry?.roleId);
    if (!roleId) continue;

    const selectionMode = String(entry?.selectionMode || "ALL").toUpperCase();
    const explicitIds = Array.isArray(entry?.employeeIds)
      ? entry.employeeIds.map(Number).filter(Boolean)
      : [];

    if (selectionMode === "SPECIFIC" && explicitIds.length === 0) {
      continue;
    }

    const explicitSet = new Set(explicitIds);
    const candidates = usersByRole.get(roleId) || [];

    for (const row of candidates) {
      if (selectionMode === "SPECIFIC") {
        const matchesUser = explicitSet.has(Number(row.userId));
        const matchesEmp = row.employeeId && explicitSet.has(Number(row.employeeId));
        if (!matchesUser && !matchesEmp) continue;
      }

      if (!resolvedMap.has(row.userId)) {
        resolvedMap.set(row.userId, {
          userId: row.userId,
          employeeId: row.employeeId || null,
          employeeCode: row.employeeCode || `EMP-${String(row.userId).padStart(4, "0")}`,
          name: row.employeeName || row.userName || "Unnamed Employee",
          email: row.email || null,
          categories: [],
        });
      }

      resolvedMap.get(row.userId).categories.push({
        roleId,
        roleName: entry.roleName || null,
        selectionMode,
      });
    }
  }

  return Array.from(resolvedMap.values());
}

export async function getPublishedAssignmentsForUsers(
  userIds = [],
  { excludeScheduleId = null, ...tenantOverrides } = {}
) {
  if (!Array.isArray(userIds) || userIds.length === 0) return [];
  const { universityId, instituteId } = getTenantContext(tenantOverrides);

  const scheduleWhere = {
    status: "Published",
  };
  if (universityId) scheduleWhere.universityId = universityId;
  if (instituteId) scheduleWhere.instituteId = instituteId;
  if (excludeScheduleId) {
    scheduleWhere.scheduleId = { [Op.ne]: Number(excludeScheduleId) };
  }

  const assignments = await model.scheduleAssignModel.findAll({
    where: {
      userId: { [Op.in]: userIds.map(Number) },
    },
    attributes: ["scheduleAssignId", "scheduleId", "userId"],
    include: [
      {
        model: model.scheduleModel,
        as: "schedule",
        required: true,
        where: scheduleWhere,
        attributes: [
          "scheduleId",
          "scheduleName",
          "scheduleType",
          "effectiveFrom",
          "effectiveTo",
          "status",
        ],
      },
    ],
  });

  return assignments.map((item) => {
    const plain = item.get ? item.get({ plain: true }) : item;
    return {
      scheduleAssignId: plain.scheduleAssignId,
      scheduleId: plain.scheduleId,
      userId: plain.userId,
      schedule: plain.schedule,
    };
  });
}

export async function replaceScheduleAssignments(
  scheduleId,
  userIds = [],
  { createdBy, updatedBy, transaction } = {}
) {
  const existing = await model.scheduleAssignModel.findAll({
    where: { scheduleId },
    transaction,
  });

  const targetSet = new Set(userIds.map(Number).filter(Boolean));
  const existingUserSet = new Set();

  for (const row of existing) {
    if (!targetSet.has(Number(row.userId))) {
      await row.destroy({ transaction });
    } else {
      existingUserSet.add(Number(row.userId));
    }
  }

  const toCreate = Array.from(targetSet)
    .filter((uid) => !existingUserSet.has(uid))
    .map((userId) => ({
      scheduleId,
      userId,
      createdBy,
      updatedBy,
    }));

  if (toCreate.length > 0) {
    await model.scheduleAssignModel.bulkCreate(toCreate, {
      transaction,
      individualHooks: true,
    });
  }
}

export async function removeUsersFromSchedules(userIds = [], scheduleIds = [], options = {}) {
  if (!userIds.length || !scheduleIds.length) return 0;
  return await model.scheduleAssignModel.destroy({
    where: {
      userId: { [Op.in]: userIds.map(Number) },
      scheduleId: { [Op.in]: scheduleIds.map(Number) },
    },
    transaction: options.transaction,
    individualHooks: true,
  });
}

// ─── Legacy / Teacher Attendance Methods (Preserved) ─────────────────────────

export async function assignTeacher(data, options = {}) {
  try {
    return await model.scheduleAssignModel.create(data, options);
  } catch (error) {
    console.error("Error in add assign Teacher :", error);
    throw error;
  }
}

export async function getAssignmentByScheduleAndEmployee(scheduleId, userId) {
  try {
    return await model.scheduleAssignModel.findOne({
      where: { scheduleId, userId },
    });
  } catch (error) {
    console.error("Error fetching assignment by scheduleId and userId:", error);
    throw error;
  }
}

export async function getAssignTeacher() {
  try {
    const scheduleWhere = buildScope(model.scheduleModel);
    const employeeWhere = buildScope(model.employeeModel);

    return await model.scheduleAssignModel.findAll({
      attributes: {
        exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
      },
      include: [
        {
          model: model.scheduleModel,
          as: "schedule",
          required: true,
          where: scheduleWhere,
          attributes: {
            exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
          },
        },
        {
          model: model.employeeModel,
          as: "employeeSchedule",
          required: false,
          where: employeeWhere,
          attributes: [
            "userId",
            "employeeName",
            "employeeCode",
            "departmentId",
            "employmentType",
          ],
        },
      ],
    });
  } catch (error) {
    console.error("Error fetching assigned teachers:", error);
    throw error;
  }
}

export async function attendence(data, options = {}) {
  try {
    return await model.teacherAttendeceModel.create(data, options);
  } catch (error) {
    console.error("Error in add teacher attendence:", error);
    throw error;
  }
}

export async function updateAttendence(teacherAttendenceId, data, options = {}) {
  try {
    return await model.teacherAttendeceModel.update(data, {
      where: { teacherAttendenceId },
      transaction: options.transaction,
      individualHooks: true,
    });
  } catch (error) {
    console.error(`Error updating teacher attendence ${teacherAttendenceId}:`, error);
    throw error;
  }
}

export async function getAllAttendence(page, limit, fromDate, toDate) {
  try {
    const whereClause = {};
    const scheduleWhere = buildScope(model.scheduleModel);

    if (fromDate && toDate) {
      whereClause.date = { [Op.between]: [fromDate, toDate] };
    } else if (fromDate) {
      whereClause.date = { [Op.gte]: fromDate };
    } else if (toDate) {
      whereClause.date = { [Op.lte]: toDate };
    }

    const pageNumber = parseInt(page, 10) || 1;
    const pageSize = parseInt(limit, 10) || 10;
    const offset = (pageNumber - 1) * pageSize;

    const attendances = await model.teacherAttendeceModel.findAndCountAll({
      where: whereClause,
      attributes: {
        exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
      },
      include: [
        {
          model: model.scheduleAssignModel,
          as: "scheduleAssign",
          required: true,
          attributes: {
            exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
          },
          include: [
            {
              model: model.scheduleModel,
              as: "schedule",
              required: true,
              where: scheduleWhere,
              attributes: {
                exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy"],
              },
            },
            {
              model: model.employeeModel,
              as: "employeeSchedule",
              attributes: [
                "userId",
                "employeeName",
                "employeeCode",
                "departmentId",
                "employmentType",
              ],
            },
          ],
        },
      ],
      limit: pageSize,
      offset,
      order: [["date", "DESC"]],
    });

    return {
      totalRecords: attendances.count,
      totalPages: Math.ceil(attendances.count / pageSize),
      currentPage: pageNumber,
      data: attendances.rows,
    };
  } catch (error) {
    console.error("Error fetching attendance with details:", error);
    throw error;
  }
}
