import moment from "moment";
import * as scheduleCreationRepository from "../repository/scheduleRepository.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import {
  computeScheduleMetricsAndValidation,
  dateRangesOverlap,
  formatScheduleResponse,
} from "../utils/workScheduleUtils.js";

function createHttpError(message, statusCode = 400, details = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

function buildNormalizedScheduleData(input = {}, existing = null) {
  const base = existing?.get ? existing.get({ plain: true }) : existing || {};
  const merged = {
    scheduleName: input.scheduleName ?? base.scheduleName,
    scheduleType: input.scheduleType ?? base.scheduleType ?? "Fixed Schedule",
    description: input.description !== undefined ? input.description : base.description ?? null,
    effectiveFrom: input.effectiveFrom !== undefined ? input.effectiveFrom : base.effectiveFrom ?? null,
    effectiveTo: input.effectiveTo !== undefined ? input.effectiveTo : base.effectiveTo ?? null,
    workingDays: input.workingDays !== undefined ? input.workingDays : base.workingDays,
    weeklyOffPattern:
      input.weeklyOffPattern ?? base.weeklyOffPattern ?? "SAME_EVERY_WEEK",
    specificOffPattern:
      input.specificOffPattern !== undefined
        ? input.specificOffPattern
        : base.specificOffPattern ?? null,
    workingHoursMode:
      input.workingHoursMode ?? base.workingHoursMode ?? "SAME_ALL_DAYS",
    overnightShift:
      input.overnightShift !== undefined
        ? Boolean(input.overnightShift)
        : Boolean(base.overnightShift),
    startTime: input.startTime !== undefined ? input.startTime : base.startTime ?? null,
    endTime: input.endTime !== undefined ? input.endTime : base.endTime ?? null,
    breaks: input.breaks !== undefined ? input.breaks : base.breaks || [],
    dayGroups: input.dayGroups !== undefined ? input.dayGroups : base.dayGroups || [],
    applicability:
      input.applicability !== undefined ? input.applicability : base.applicability || [],
    status: input.status ?? base.status ?? "Draft",
    academicYearId: input.academicYearId ?? base.academicYearId,
    campusId: input.campusId !== undefined ? input.campusId : base.campusId,
    departmentId: input.departmentId !== undefined ? input.departmentId : base.departmentId,
  };

  if (merged.effectiveFrom && merged.effectiveTo && merged.effectiveTo < merged.effectiveFrom) {
    throw createHttpError("Applicable To date cannot be earlier than Applicable From date", 400);
  }

  const computed = computeScheduleMetricsAndValidation(merged);

  const normalized = stripUndefined({
    scheduleName: merged.scheduleName,
    scheduleType: merged.scheduleType,
    description: merged.description,
    effectiveFrom: merged.effectiveFrom || null,
    effectiveTo: merged.effectiveTo || null,
    workingDays: computed.workingDays,
    weeklyOffPattern: computed.weeklyOffPattern,
    specificOffPattern:
      computed.weeklyOffPattern === "SAME_EVERY_WEEK" ? null : merged.specificOffPattern || null,
    workingHoursMode: computed.workingHoursMode,
    overnightShift: merged.overnightShift,
    startTime:
      computed.workingHoursMode === "CUSTOM_BY_DAY"
        ? null
        : merged.startTime || null,
    endTime:
      computed.workingHoursMode === "CUSTOM_BY_DAY"
        ? null
        : merged.endTime || null,
    breaks: computed.workingHoursMode === "CUSTOM_BY_DAY" ? [] : computed.breaks,
    dayGroups: computed.workingHoursMode === "CUSTOM_BY_DAY" ? computed.dayGroups : [],
    applicability: Array.isArray(merged.applicability) ? merged.applicability : [],
    shiftDurationMinutes: computed.summaryMetrics.shiftDurationMinutes,
    totalBreakMinutes: computed.summaryMetrics.totalBreakMinutes,
    paidBreakMinutes: computed.summaryMetrics.paidBreakMinutes,
    unpaidBreakMinutes: computed.summaryMetrics.unpaidBreakMinutes,
    netWorkingMinutes: computed.summaryMetrics.netWorkingMinutes,
    payableMinutes: computed.summaryMetrics.payableMinutes,
    status: merged.status === "Published" ? "Published" : "Draft",
    academicYearId: merged.academicYearId,
    campusId: merged.campusId,
    departmentId: merged.departmentId,
  });

  return { normalized, computed };
}

function assertPublishableSchedule(normalized, computed) {
  if (!normalized.scheduleName || !String(normalized.scheduleName).trim()) {
    throw createHttpError("Schedule Name is required before publishing", 400);
  }
  if (!normalized.effectiveFrom) {
    throw createHttpError("Applicable From date is required before publishing", 400);
  }
  if (!Array.isArray(normalized.workingDays) || normalized.workingDays.length === 0) {
    throw createHttpError("At least one working day must be selected before publishing", 400);
  }
  if (normalized.workingHoursMode === "SAME_ALL_DAYS") {
    if (!normalized.startTime || !normalized.endTime) {
      throw createHttpError("Shift Start Time and Shift End Time are required before publishing", 400);
    }
  } else {
    if (!Array.isArray(normalized.dayGroups) || normalized.dayGroups.length === 0) {
      throw createHttpError("At least one day group must be configured before publishing", 400);
    }
    if (!computed.summaryMetrics.allWorkingDaysConfigured) {
      throw createHttpError(
        `All working days must be configured before publishing. Unconfigured: ${computed.summaryMetrics.unconfiguredDays.join(", ")}`,
        400
      );
    }
  }
}

function excludeUsersFromApplicability(applicability = [], excludeUserIds = [], roleMembersMap = new Map()) {
  if (!excludeUserIds.length) return applicability;
  const excludedSet = new Set(excludeUserIds.map(Number));

  return applicability
    .map((entry) => {
      const roleId = Number(entry?.roleId);
      const selectionMode = String(entry?.selectionMode || "ALL").toUpperCase();
      if (selectionMode === "ALL") {
        const allMembers = roleMembersMap.get(roleId) || [];
        const remainingIds = allMembers
          .filter((u) => !excludedSet.has(Number(u.userId)))
          .map((u) => u.userId);
        return {
          ...entry,
          selectionMode: "SPECIFIC",
          employeeIds: remainingIds,
        };
      }
      const existingIds = Array.isArray(entry.employeeIds) ? entry.employeeIds : [];
      return {
        ...entry,
        employeeIds: existingIds.filter((id) => !excludedSet.has(Number(id))),
      };
    })
    .filter((entry) => entry.selectionMode === "ALL" || (entry.employeeIds && entry.employeeIds.length > 0));
}

export async function validateScheduleApplicability(payload = {}) {
  let scheduleRecord = null;
  if (payload.scheduleId) {
    scheduleRecord = await scheduleCreationRepository.getSingleScheduleDetails(payload.scheduleId);
    if (!scheduleRecord) {
      throw createHttpError("Schedule not found", 404);
    }
  }

  const base = scheduleRecord?.get ? scheduleRecord.get({ plain: true }) : scheduleRecord || {};
  const applicability = payload.applicability !== undefined ? payload.applicability : base.applicability || [];
  const effectiveFrom = payload.effectiveFrom !== undefined ? payload.effectiveFrom : base.effectiveFrom || null;
  const effectiveTo = payload.effectiveTo !== undefined ? payload.effectiveTo : base.effectiveTo || null;
  const scheduleName = payload.scheduleName || base.scheduleName || "this work schedule";
  const excludedSet = new Set((payload.excludeUserIds || []).map(Number));

  const targetUsers = (await scheduleCreationRepository.resolveApplicabilityUsers(applicability)).filter(
    (u) => !excludedSet.has(Number(u.userId))
  );

  if (targetUsers.length === 0) {
    return {
      totalTargetEmployees: 0,
      blockingCount: 0,
      warningCount: 0,
      canPublish: true,
      blockingConflicts: [],
      reassignmentWarnings: [],
      targetUsers: [],
    };
  }

  const userIds = targetUsers.map((u) => u.userId);
  const existingPublished = await scheduleCreationRepository.getPublishedAssignmentsForUsers(userIds, {
    excludeScheduleId: payload.scheduleId || null,
  });

  const userOverlaps = new Map();
  for (const row of existingPublished) {
    const sch = row.schedule;
    if (!sch) continue;
    if (!dateRangesOverlap(effectiveFrom, effectiveTo, sch.effectiveFrom, sch.effectiveTo)) {
      continue;
    }
    if (!userOverlaps.has(row.userId)) {
      userOverlaps.set(row.userId, []);
    }
    const existingList = userOverlaps.get(row.userId);
    if (!existingList.some((s) => Number(s.scheduleId) === Number(sch.scheduleId))) {
      existingList.push(sch);
    }
  }

  const blockingConflicts = [];
  const reassignmentWarnings = [];

  for (const user of targetUsers) {
    const overlaps = userOverlaps.get(user.userId) || [];
    if (overlaps.length >= 2) {
      blockingConflicts.push({
        ...user,
        reason: "MULTIPLE_OVERLAPPING_SCHEDULES",
        message: `Assigned to ${overlaps.length} overlapping published schedules`,
        conflictingSchedules: overlaps,
      });
    } else if (overlaps.length === 1) {
      reassignmentWarnings.push({
        ...user,
        reason: "REASSIGNMENT_REQUIRED",
        message: `Will be reassigned from "${overlaps[0].scheduleName}" to "${scheduleName}"`,
        currentSchedule: overlaps[0],
      });
    }
  }

  return {
    totalTargetEmployees: targetUsers.length,
    blockingCount: blockingConflicts.length,
    warningCount: reassignmentWarnings.length,
    canPublish: blockingConflicts.length === 0,
    blockingConflicts,
    reassignmentWarnings,
    targetUsers,
  };
}

async function syncPublishedAssignments(scheduleId, validationResult, { createdBy, updatedBy, transaction }) {
  const reassignedScheduleIds = new Set();
  const userIdsToReassign = [];

  for (const warn of validationResult.reassignmentWarnings) {
    userIdsToReassign.push(warn.userId);
    if (warn.currentSchedule?.scheduleId) {
      reassignedScheduleIds.add(warn.currentSchedule.scheduleId);
    }
  }

  for (const conflict of validationResult.blockingConflicts) {
    userIdsToReassign.push(conflict.userId);
    for (const s of conflict.conflictingSchedules || []) {
      reassignedScheduleIds.add(s.scheduleId);
    }
  }

  if (userIdsToReassign.length > 0 && reassignedScheduleIds.size > 0) {
    await scheduleCreationRepository.removeUsersFromSchedules(
      userIdsToReassign,
      Array.from(reassignedScheduleIds),
      { transaction }
    );
  }

  const finalUserIds = validationResult.targetUsers.map((u) => u.userId);
  await scheduleCreationRepository.replaceScheduleAssignments(scheduleId, finalUserIds, {
    createdBy,
    updatedBy,
    transaction,
  });
}

export async function addSchedule(scheduleData, createdBy, updatedBy) {
  const { normalized, computed } = buildNormalizedScheduleData(scheduleData);
  const isPublishing = normalized.status === "Published";
  let validation = null;

  if (isPublishing) {
    assertPublishableSchedule(normalized, computed);
    validation = await validateScheduleApplicability({
      scheduleName: normalized.scheduleName,
      effectiveFrom: normalized.effectiveFrom,
      effectiveTo: normalized.effectiveTo,
      applicability: normalized.applicability,
      excludeUserIds: scheduleData.excludeUserIds || [],
    });

    if (validation.blockingCount > 0 && scheduleData.resolveAction !== "REASSIGN_ALL") {
      throw createHttpError(
        `${validation.blockingCount} employees have conflicting schedule assignments. Resolve conflicts before publishing.`,
        409,
        validation
      );
    }
    normalized.publishedAt = new Date();
  }

  const data = {
    ...normalized,
    createdBy,
    updatedBy,
  };

  const eventName = isPublishing ? AUDIT_EVENTS.SCHEDULE_PUBLISH : AUDIT_EVENTS.SCHEDULE_CREATE;
  const created = await withAuditEvent(eventName, async ({ transaction }) => {
    const row = await scheduleCreationRepository.addSchedule(data, { transaction });
    if (isPublishing && validation) {
      await syncPublishedAssignments(row.scheduleId, validation, {
        createdBy,
        updatedBy,
        transaction,
      });
    }
    return row;
  });

  return formatScheduleResponse(created, {
    assignedEmployeesCount: isPublishing && validation ? validation.totalTargetEmployees : 0,
  });
}

function formatScheduleListRow(row) {
  const plain = row.get ? row.get({ plain: true }) : row;
  const assignedCount = Array.isArray(plain.assignedEmployees)
    ? plain.assignedEmployees.length
    : 0;
  const { assignedEmployees, ...rest } = plain;
  return formatScheduleResponse(rest, { assignedEmployeesCount: assignedCount });
}

export async function getScheduleDetails(filters = {}) {
  const result = await scheduleCreationRepository.getScheduleDetails(filters);

  if (Array.isArray(result)) {
    const data = result.map(formatScheduleListRow);
    const page = Math.max(1, parseInt(filters.page, 10) || 1);
    const limit = Math.max(1, parseInt(filters.limit, 10) || 10);
    return {
      data,
      pagination: {
        total: data.length,
        page,
        limit,
      },
    };
  }

  return {
    data: (result.data || []).map(formatScheduleListRow),
    pagination: result.pagination || {
      total: result.totalRecords ?? (result.data || []).length,
      page: result.currentPage ?? (Math.max(1, parseInt(filters.page, 10) || 1)),
      limit: Math.max(1, parseInt(filters.limit, 10) || 10),
    },
  };
}

export async function getSingleScheduleDetails(scheduleId) {
  const row = await scheduleCreationRepository.getSingleScheduleDetails(scheduleId);
  if (!row) return null;

  const plain = row.get ? row.get({ plain: true }) : row;
  const assignedCount = Array.isArray(plain.assignedEmployees)
    ? plain.assignedEmployees.length
    : 0;
  const { assignedEmployees, ...rest } = plain;

  let assignmentValidation = null;
  if (Array.isArray(rest.applicability) && rest.applicability.length > 0) {
    assignmentValidation = await validateScheduleApplicability({
      scheduleId: rest.scheduleId,
      scheduleName: rest.scheduleName,
      effectiveFrom: rest.effectiveFrom,
      effectiveTo: rest.effectiveTo,
      applicability: rest.applicability,
    });
  }

  return formatScheduleResponse(rest, {
    assignedEmployeesCount: assignedCount,
    assignmentValidation,
  });
}

export async function deleteSchedule(scheduleId) {
  return await withAuditEvent(AUDIT_EVENTS.SCHEDULE_DELETE, async ({ transaction }) => {
    return await scheduleCreationRepository.deleteSchedule(scheduleId, { transaction });
  });
}

export async function updateSchedule(scheduleId, scheduleData, updatedBy) {
  const existing = await scheduleCreationRepository.getSingleScheduleDetails(scheduleId);
  if (!existing) {
    throw createHttpError("Schedule not found", 404);
  }

  const { normalized, computed } = buildNormalizedScheduleData(scheduleData, existing);
  const isPublishing = normalized.status === "Published";
  let validation = null;

  if (isPublishing) {
    assertPublishableSchedule(normalized, computed);
    validation = await validateScheduleApplicability({
      scheduleId,
      scheduleName: normalized.scheduleName,
      effectiveFrom: normalized.effectiveFrom,
      effectiveTo: normalized.effectiveTo,
      applicability: normalized.applicability,
      excludeUserIds: scheduleData.excludeUserIds || [],
    });

    if (validation.blockingCount > 0 && scheduleData.resolveAction !== "REASSIGN_ALL") {
      throw createHttpError(
        `${validation.blockingCount} employees have conflicting schedule assignments. Resolve conflicts before publishing.`,
        409,
        validation
      );
    }

    if (!existing.publishedAt) {
      normalized.publishedAt = new Date();
    }
  }

  normalized.updatedBy = updatedBy;

  const updated = await withAuditEvent(AUDIT_EVENTS.SCHEDULE_UPDATE, async ({ transaction }) => {
    const row = await scheduleCreationRepository.updateSchedule(scheduleId, normalized, { transaction });
    if (isPublishing && validation) {
      await syncPublishedAssignments(scheduleId, validation, {
        createdBy: existing.createdBy || updatedBy,
        updatedBy,
        transaction,
      });
    }
    return row;
  });

  return formatScheduleResponse(updated, {
    assignedEmployeesCount: isPublishing && validation ? validation.totalTargetEmployees : undefined,
  });
}

export async function publishSchedule(scheduleId, payload = {}, updatedBy) {
  const existing = await scheduleCreationRepository.getSingleScheduleDetails(scheduleId);
  if (!existing) {
    throw createHttpError("Schedule not found", 404);
  }

  const { normalized, computed } = buildNormalizedScheduleData(
    { ...payload, status: "Published" },
    existing
  );
  assertPublishableSchedule(normalized, computed);

  let finalApplicability = normalized.applicability;
  const excludeUserIds = Array.isArray(payload.excludeUserIds) ? payload.excludeUserIds : [];
  if (excludeUserIds.length > 0) {
    const roleMembersMap = new Map();
    for (const entry of finalApplicability) {
      if (String(entry?.selectionMode || "ALL").toUpperCase() === "ALL") {
        const members = await scheduleCreationRepository.getCategoryMembers(entry.roleId, { limit: 10000 });
        roleMembersMap.set(Number(entry.roleId), members.employees || []);
      }
    }
    finalApplicability = excludeUsersFromApplicability(finalApplicability, excludeUserIds, roleMembersMap);
  }

  const validation = await validateScheduleApplicability({
    scheduleId,
    scheduleName: normalized.scheduleName,
    effectiveFrom: normalized.effectiveFrom,
    effectiveTo: normalized.effectiveTo,
    applicability: finalApplicability,
  });

  if (validation.blockingCount > 0 && payload.resolveAction !== "REASSIGN_ALL") {
    throw createHttpError(
      `${validation.blockingCount} employees have conflicting schedule assignments. Resolve conflicts before publishing.`,
      409,
      validation
    );
  }

  const updatePayload = {
    ...normalized,
    applicability: finalApplicability,
    status: "Published",
    publishedAt: existing.publishedAt || new Date(),
    updatedBy,
  };

  const published = await withAuditEvent(AUDIT_EVENTS.SCHEDULE_PUBLISH, async ({ transaction }) => {
    const row = await scheduleCreationRepository.updateSchedule(scheduleId, updatePayload, { transaction });
    await syncPublishedAssignments(scheduleId, validation, {
      createdBy: existing.createdBy || updatedBy,
      updatedBy,
      transaction,
    });
    return row;
  });

  return formatScheduleResponse(published, {
    assignedEmployeesCount: validation.totalTargetEmployees,
    assignmentValidation: validation,
  });
}

export async function resolveScheduleConflicts(scheduleId, payload = {}, updatedBy) {
  const existing = await scheduleCreationRepository.getSingleScheduleDetails(scheduleId);
  if (!existing) {
    throw createHttpError("Schedule not found", 404);
  }

  const action = String(payload.action || "EXCLUDE_FROM_SCHEDULE").toUpperCase();
  const userIds = Array.isArray(payload.userIds) ? payload.userIds.map(Number).filter(Boolean) : [];
  if (userIds.length === 0) {
    throw createHttpError("userIds array is required to resolve conflicts", 400);
  }

  if (action === "EXCLUDE_FROM_SCHEDULE") {
    const applicability = Array.isArray(existing.applicability) ? existing.applicability : [];
    const roleMembersMap = new Map();
    for (const entry of applicability) {
      if (String(entry?.selectionMode || "ALL").toUpperCase() === "ALL") {
        const members = await scheduleCreationRepository.getCategoryMembers(entry.roleId, { limit: 10000 });
        roleMembersMap.set(Number(entry.roleId), members.employees || []);
      }
    }
    const updatedApplicability = excludeUsersFromApplicability(applicability, userIds, roleMembersMap);
    await withAuditEvent(AUDIT_EVENTS.SCHEDULE_UPDATE, async ({ transaction }) => {
      await scheduleCreationRepository.updateSchedule(
        scheduleId,
        { applicability: updatedApplicability, updatedBy },
        { transaction }
      );
    });
  } else if (action === "REMOVE_CONFLICTING_ASSIGNMENTS") {
    const publishedAssignments = await scheduleCreationRepository.getPublishedAssignmentsForUsers(userIds, {
      excludeScheduleId: scheduleId,
    });
    const otherScheduleIds = Array.from(new Set(publishedAssignments.map((a) => a.scheduleId)));
    if (otherScheduleIds.length > 0) {
      await withAuditEvent(AUDIT_EVENTS.SCHEDULE_UPDATE, async ({ transaction }) => {
        await scheduleCreationRepository.removeUsersFromSchedules(userIds, otherScheduleIds, { transaction });
      });
    }
  } else {
    throw createHttpError(`Unsupported conflict resolution action: ${action}`, 400);
  }

  return await validateScheduleApplicability({ scheduleId });
}

export async function getEmployeeCategories(filters = {}) {
  return await scheduleCreationRepository.getEmployeeCategories(filters);
}

export async function getCategoryMembers(roleId, filters = {}) {
  return await scheduleCreationRepository.getCategoryMembers(roleId, filters);
}

// ─── Legacy / Teacher Attendance Services (Preserved) ────────────────────────

export async function assignTeacher(scheduleId, userId, createdBy, updatedBy) {
  const schedule = await scheduleCreationRepository.getScheduleInScope(scheduleId);
  if (!schedule) {
    throw new Error("Schedule not found for this university and institute");
  }

  const existingAssignment = await scheduleCreationRepository.getAssignmentByScheduleAndEmployee(
    scheduleId,
    userId
  );
  if (existingAssignment) {
    throw new Error("This teacher is already assigned to this exam schedule");
  }

  const data = { scheduleId, userId, createdBy, updatedBy };
  return await withAuditEvent(AUDIT_EVENTS.SCHEDULE_TEACHER_ASSIGN, async ({ transaction }) => {
    return await scheduleCreationRepository.assignTeacher(data, { transaction });
  });
}

export async function getAssignTeacher() {
  return await scheduleCreationRepository.getAssignTeacher();
}

export async function attendence(data, createdBy, updatedBy) {
  data.createdBy = createdBy;
  data.updatedBy = updatedBy;

  data.date = moment().format("YYYY-MM-DD");

  if (data.checkIn) {
    data.checkIn = moment(data.checkIn, "HH:mm:ss").format("HH:mm:ss");
  }
  if (data.checkOut) {
    data.checkOut = moment(data.checkOut, "HH:mm:ss").format("HH:mm:ss");
  }

  return await withAuditEvent(AUDIT_EVENTS.SCHEDULE_ATTENDANCE_MARK, async ({ transaction }) => {
    return await scheduleCreationRepository.attendence(data, { transaction });
  });
}

export async function updateAttendence(teacherAttendenceId, data, updatedBy) {
  data.updatedBy = updatedBy;
  return await withAuditEvent(AUDIT_EVENTS.SCHEDULE_ATTENDANCE_UPDATE, async ({ transaction }) => {
    return await scheduleCreationRepository.updateAttendence(teacherAttendenceId, data, {
      transaction,
    });
  });
}

export async function getAllAttendence(page, limit, fromDate, toDate) {
  return await scheduleCreationRepository.getAllAttendence(page, limit, fromDate, toDate);
}
