import moment from "moment";
import * as scheduleCreationRepository from "../repository/scheduleRepository.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import {
  computeScheduleMetricsAndValidation,
  dateRangesOverlap,
  formatScheduleResponse,
} from "../utils/workScheduleUtils.js";

const toPlain = (row) => (row?.get ? row.get({ plain: true }) : row);

function createHttpError(message, statusCode = 400, details = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function buildNormalizedScheduleData(input = {}, existing = null) {
  const base = toPlain(existing) || {};
  const pick = (key, fallback = null) => (input[key] !== undefined ? input[key] : base[key] ?? fallback);

  const effectiveFrom = pick("effectiveFrom");
  const effectiveTo = pick("effectiveTo");
  if (effectiveFrom && effectiveTo && effectiveTo < effectiveFrom) {
    throw createHttpError("Applicable To date cannot be earlier than Applicable From date", 400);
  }

  const merged = {
    scheduleName: input.scheduleName ?? base.scheduleName,
    scheduleType: pick("scheduleType", "Fixed Schedule"),
    description: pick("description"),
    effectiveFrom,
    effectiveTo,
    workingDays: input.workingDays !== undefined ? input.workingDays : base.workingDays,
    weeklyOffPattern: pick("weeklyOffPattern", "SAME_EVERY_WEEK"),
    specificOffPattern: pick("specificOffPattern"),
    workingHoursMode: pick("workingHoursMode", "SAME_ALL_DAYS"),
    overnightShift:
      input.overnightShift !== undefined ? Boolean(input.overnightShift) : Boolean(base.overnightShift),
    startTime: pick("startTime"),
    endTime: pick("endTime"),
    breaks: pick("breaks", []),
    dayGroups: pick("dayGroups", []),
    applicability: pick("applicability", []),
    status: (input.status ?? base.status) === "Published" ? "Published" : "Draft",
    academicYearId: input.academicYearId ?? base.academicYearId,
    campusId: pick("campusId", undefined),
    departmentId: pick("departmentId", undefined),
  };

  const computed = computeScheduleMetricsAndValidation(merged);
  const isCustomByDay = computed.workingHoursMode === "CUSTOM_BY_DAY";

  const normalized = {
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
    startTime: isCustomByDay ? null : merged.startTime || null,
    endTime: isCustomByDay ? null : merged.endTime || null,
    breaks: isCustomByDay ? [] : computed.breaks,
    dayGroups: isCustomByDay ? computed.dayGroups : [],
    applicability: Array.isArray(merged.applicability) ? merged.applicability : [],
    shiftDurationMinutes: computed.summaryMetrics.shiftDurationMinutes,
    totalBreakMinutes: computed.summaryMetrics.totalBreakMinutes,
    paidBreakMinutes: computed.summaryMetrics.paidBreakMinutes,
    unpaidBreakMinutes: computed.summaryMetrics.unpaidBreakMinutes,
    netWorkingMinutes: computed.summaryMetrics.netWorkingMinutes,
    payableMinutes: computed.summaryMetrics.payableMinutes,
    status: merged.status,
    academicYearId: merged.academicYearId,
  };

  if (merged.campusId !== undefined) normalized.campusId = merged.campusId;
  if (merged.departmentId !== undefined) normalized.departmentId = merged.departmentId;

  return { normalized, computed };
}

function assertPublishableSchedule(normalized, computed) {
  if (!String(normalized.scheduleName || "").trim()) {
    throw createHttpError("Schedule Name is required before publishing", 400);
  }
  if (!normalized.effectiveFrom) {
    throw createHttpError("Applicable From date is required before publishing", 400);
  }
  if (!normalized.workingDays?.length) {
    throw createHttpError("At least one working day must be selected before publishing", 400);
  }
  if (normalized.workingHoursMode === "SAME_ALL_DAYS") {
    if (!normalized.startTime || !normalized.endTime) {
      throw createHttpError("Shift Start Time and Shift End Time are required before publishing", 400);
    }
  } else if (!normalized.dayGroups?.length) {
    throw createHttpError("At least one day group must be configured before publishing", 400);
  } else if (!computed.summaryMetrics.allWorkingDaysConfigured) {
    throw createHttpError(
      `All working days must be configured before publishing. Unconfigured: ${computed.summaryMetrics.unconfiguredDays.join(", ")}`,
      400
    );
  }
}

export async function validateScheduleApplicability(payload = {}) {
  let base = {};
  if (payload.scheduleId) {
    const record = await scheduleCreationRepository.getSingleScheduleDetails(payload.scheduleId);
    if (!record) throw createHttpError("Schedule not found", 404);
    base = toPlain(record);
  }

  const applicability = payload.applicability !== undefined ? payload.applicability : base.applicability || [];
  const effectiveFrom = payload.effectiveFrom !== undefined ? payload.effectiveFrom : base.effectiveFrom || null;
  const effectiveTo = payload.effectiveTo !== undefined ? payload.effectiveTo : base.effectiveTo || null;
  const scheduleName = payload.scheduleName || base.scheduleName || "this work schedule";

  const targetUsers = await scheduleCreationRepository.resolveApplicabilityUsers(applicability);
  if (!targetUsers.length) {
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

  const existingPublished = await scheduleCreationRepository.getPublishedAssignmentsForUsers(
    targetUsers.map((u) => u.userId),
    { excludeScheduleId: payload.scheduleId || null }
  );

  const userOverlaps = new Map();
  for (const row of existingPublished) {
    const sch = row.schedule;
    if (!sch || !dateRangesOverlap(effectiveFrom, effectiveTo, sch.effectiveFrom, sch.effectiveTo)) continue;
    if (!userOverlaps.has(row.userId)) userOverlaps.set(row.userId, []);
    const list = userOverlaps.get(row.userId);
    if (!list.some((s) => Number(s.scheduleId) === Number(sch.scheduleId))) list.push(sch);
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

async function preparePublishValidation(scheduleId, normalized, computed) {
  assertPublishableSchedule(normalized, computed);
  const validation = await validateScheduleApplicability({
    scheduleId,
    scheduleName: normalized.scheduleName,
    effectiveFrom: normalized.effectiveFrom,
    effectiveTo: normalized.effectiveTo,
    applicability: normalized.applicability,
  });

  if (validation.blockingCount > 0) {
    throw createHttpError(
      `${validation.blockingCount} employees have conflicting schedule assignments. Resolve conflicts before publishing.`,
      409,
      validation
    );
  }
  return validation;
}

async function syncPublishedAssignments(scheduleId, validation, { createdBy, updatedBy, transaction }) {
  const staleScheduleIds = new Set();
  const userIdsToClear = [];

  for (const warn of validation.reassignmentWarnings) {
    userIdsToClear.push(warn.userId);
    if (warn.currentSchedule?.scheduleId) staleScheduleIds.add(warn.currentSchedule.scheduleId);
  }

  if (userIdsToClear.length && staleScheduleIds.size) {
    await scheduleCreationRepository.removeUsersFromSchedules(
      userIdsToClear,
      Array.from(staleScheduleIds),
      { transaction }
    );
  }

  await scheduleCreationRepository.replaceScheduleAssignments(
    scheduleId,
    validation.targetUsers.map((u) => u.userId),
    { createdBy, updatedBy, transaction }
  );
}

export async function addSchedule(scheduleData, createdBy, updatedBy) {
  const { normalized, computed } = buildNormalizedScheduleData(scheduleData);
  const isPublishing = normalized.status === "Published";
  const validation = isPublishing ? await preparePublishValidation(null, normalized, computed) : null;
  if (isPublishing) normalized.publishedAt = new Date();

  const event = isPublishing ? AUDIT_EVENTS.SCHEDULE_PUBLISH : AUDIT_EVENTS.SCHEDULE_CREATE;
  const created = await withAuditEvent(event, async ({ transaction }) => {
    const row = await scheduleCreationRepository.addSchedule(
      { ...normalized, createdBy, updatedBy },
      { transaction }
    );
    if (isPublishing) {
      await syncPublishedAssignments(row.scheduleId, validation, { createdBy, updatedBy, transaction });
    }
    return row;
  });

  return formatScheduleResponse(created, {
    assignedEmployeesCount: validation ? validation.totalTargetEmployees : 0,
  });
}

export async function getScheduleDetails(filters = {}) {
  const { data, pagination } = await scheduleCreationRepository.getScheduleDetails(filters);
  return {
    data: data.map((row) => {
      const plain = toPlain(row);
      const { assignedEmployees = [], ...rest } = plain;
      return formatScheduleResponse(rest, { assignedEmployeesCount: assignedEmployees.length });
    }),
    pagination,
  };
}

export async function getSingleScheduleDetails(scheduleId) {
  const row = await scheduleCreationRepository.getSingleScheduleDetails(scheduleId);
  if (!row) return null;

  const { assignedEmployees = [], ...rest } = toPlain(row);
  const assignmentValidation = rest.applicability?.length
    ? await validateScheduleApplicability(rest)
    : null;

  return formatScheduleResponse(rest, {
    assignedEmployeesCount: assignedEmployees.length,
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
  if (!existing) throw createHttpError("Schedule not found", 404);

  const { normalized, computed } = buildNormalizedScheduleData(scheduleData, existing);
  const isPublishing = normalized.status === "Published";
  const validation = isPublishing ? await preparePublishValidation(scheduleId, normalized, computed) : null;
  if (isPublishing && !existing.publishedAt) normalized.publishedAt = new Date();

  const updated = await withAuditEvent(AUDIT_EVENTS.SCHEDULE_UPDATE, async ({ transaction }) => {
    const row = await scheduleCreationRepository.updateSchedule(
      scheduleId,
      { ...normalized, updatedBy },
      { transaction }
    );
    if (isPublishing) {
      await syncPublishedAssignments(scheduleId, validation, {
        createdBy: existing.createdBy || updatedBy,
        updatedBy,
        transaction,
      });
    }
    return row;
  });

  return formatScheduleResponse(updated, {
    assignedEmployeesCount: validation ? validation.totalTargetEmployees : undefined,
  });
}

export async function publishSchedule(scheduleId, payload = {}, updatedBy) {
  const existing = await scheduleCreationRepository.getSingleScheduleDetails(scheduleId);
  if (!existing) throw createHttpError("Schedule not found", 404);

  const { normalized, computed } = buildNormalizedScheduleData(
    { ...payload, status: "Published" },
    existing
  );
  const validation = await preparePublishValidation(scheduleId, normalized, computed);

  const published = await withAuditEvent(AUDIT_EVENTS.SCHEDULE_PUBLISH, async ({ transaction }) => {
    const row = await scheduleCreationRepository.updateSchedule(
      scheduleId,
      { ...normalized, status: "Published", publishedAt: existing.publishedAt || new Date(), updatedBy },
      { transaction }
    );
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
  if (!existing) throw createHttpError("Schedule not found", 404);

  const action = String(payload.action || "").toUpperCase();
  const userIds = (payload.userIds || []).map(Number).filter(Boolean);
  if (!userIds.length) throw createHttpError("userIds array is required to resolve conflicts", 400);

  if (action === "EXCLUDE_FROM_SCHEDULE") {
    const excludedSet = new Set(userIds);
    const applicability = Array.isArray(existing.applicability) ? existing.applicability : [];
    const updatedApplicability = [];

    for (const entry of applicability) {
      const mode = String(entry?.selectionMode || "ALL").toUpperCase();
      let ids = Array.isArray(entry.employeeIds) ? entry.employeeIds : [];
      if (mode === "ALL") {
        const { employees } = await scheduleCreationRepository.getCategoryMembers(entry.roleId, { limit: 10000 });
        ids = employees.map((e) => e.userId);
      }
      const remaining = ids.filter((id) => !excludedSet.has(Number(id)));
      if (remaining.length) {
        updatedApplicability.push({ ...entry, selectionMode: "SPECIFIC", employeeIds: remaining });
      }
    }

    await withAuditEvent(AUDIT_EVENTS.SCHEDULE_UPDATE, async ({ transaction }) => {
      await scheduleCreationRepository.updateSchedule(
        scheduleId,
        { applicability: updatedApplicability, updatedBy },
        { transaction }
      );
    });
  } else if (action === "REMOVE_CONFLICTING_ASSIGNMENTS") {
    const assignments = await scheduleCreationRepository.getPublishedAssignmentsForUsers(userIds, {
      excludeScheduleId: scheduleId,
    });
    const otherScheduleIds = Array.from(new Set(assignments.map((a) => a.scheduleId)));
    if (otherScheduleIds.length) {
      await withAuditEvent(AUDIT_EVENTS.SCHEDULE_UPDATE, async ({ transaction }) => {
        await scheduleCreationRepository.removeUsersFromSchedules(userIds, otherScheduleIds, { transaction });
      });
    }
  } else {
    throw createHttpError(`Unsupported conflict resolution action: ${action}`, 400);
  }

  return await validateScheduleApplicability({ scheduleId });
}

export async function getEmployeeCategories() {
  return await scheduleCreationRepository.getEmployeeCategories();
}

export async function getCategoryMembers(roleId, filters = {}) {
  return await scheduleCreationRepository.getCategoryMembers(roleId, filters);
}

// ─── Legacy / Teacher Attendance Services (Preserved) ────────────────────────

export async function getAssignTeacher() {
  return await scheduleCreationRepository.getAssignTeacher();
}

export async function attendence(data, createdBy, updatedBy) {
  data.createdBy = createdBy;
  data.updatedBy = updatedBy;
  data.date = moment().format("YYYY-MM-DD");

  if (data.checkIn) data.checkIn = moment(data.checkIn, "HH:mm:ss").format("HH:mm:ss");
  if (data.checkOut) data.checkOut = moment(data.checkOut, "HH:mm:ss").format("HH:mm:ss");

  return await withAuditEvent(AUDIT_EVENTS.SCHEDULE_ATTENDANCE_MARK, async ({ transaction }) => {
    return await scheduleCreationRepository.attendence(data, { transaction });
  });
}

export async function updateAttendence(teacherAttendenceId, data, updatedBy) {
  data.updatedBy = updatedBy;
  return await withAuditEvent(AUDIT_EVENTS.SCHEDULE_ATTENDANCE_UPDATE, async ({ transaction }) => {
    return await scheduleCreationRepository.updateAttendence(teacherAttendenceId, data, { transaction });
  });
}

export async function getAllAttendence(page, limit, fromDate, toDate) {
  return await scheduleCreationRepository.getAllAttendence(page, limit, fromDate, toDate);
}
