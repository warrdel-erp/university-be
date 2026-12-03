export const ALL_WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const FULL_DAY_NAMES = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};

const DAY_ALIAS_MAP = {
  mon: "Mon",
  monday: "Mon",
  tue: "Tue",
  tues: "Tue",
  tuesday: "Tue",
  wed: "Wed",
  wednesday: "Wed",
  thu: "Thu",
  thur: "Thu",
  thurs: "Thu",
  thursday: "Thu",
  fri: "Fri",
  friday: "Fri",
  sat: "Sat",
  saturday: "Sat",
  sun: "Sun",
  sunday: "Sun",
};

export const WEEKLY_OFF_PATTERNS = new Set([
  "SAME_EVERY_WEEK",
  "ALTERNATE_WEEKENDS",
  "SPECIFIC_PATTERN",
]);

export const WORKING_HOURS_MODES = new Set([
  "SAME_ALL_DAYS",
  "CUSTOM_BY_DAY",
]);

export function normalizeWorkingDays(days) {
  if (!Array.isArray(days)) return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const normalized = [];
  for (const d of days) {
    const key = String(d || "").trim().toLowerCase();
    const mapped = DAY_ALIAS_MAP[key];
    if (mapped && !normalized.includes(mapped)) {
      normalized.push(mapped);
    }
  }
  return ALL_WEEK_DAYS.filter((d) => normalized.includes(d));
}

export function getWeeklyOffDays(workingDays) {
  const active = new Set(normalizeWorkingDays(workingDays));
  return ALL_WEEK_DAYS.filter((d) => !active.has(d));
}

/**
 * Parses HH:mm, HH:mm:ss, or "hh:mm AM/PM" into minutes from 00:00 (0..1439).
 */
export function parseTimeToMinutes(timeStr) {
  if (timeStr === null || timeStr === undefined || timeStr === "") return null;
  const raw = String(timeStr).trim();

  const amPmMatch = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (amPmMatch) {
    let hours = parseInt(amPmMatch[1], 10);
    const mins = parseInt(amPmMatch[2], 10);
    const period = amPmMatch[4].toUpperCase();
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null;
    if (period === "AM") {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
    return hours * 60 + mins;
  }

  const h24Match = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24Match) {
    const hours = parseInt(h24Match[1], 10);
    const mins = parseInt(h24Match[2], 10);
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  return null;
}

export function normalizeTimeToHHMMSS(timeStr) {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return null;
  const h = String(Math.floor(mins / 60)).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}:00`;
}

export function formatDurationLabel(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function calculateSpanMinutes(startTime, endTime, crossesMidnight = false) {
  const startMins = parseTimeToMinutes(startTime);
  const endMins = parseTimeToMinutes(endTime);
  if (startMins === null || endMins === null) return 0;

  if (crossesMidnight) {
    if (endMins <= startMins) {
      return 1440 - startMins + endMins;
    }
    return endMins - startMins;
  }

  if (endMins <= startMins) {
    const error = new Error(
      `End time (${endTime}) must be after start time (${startTime}) unless overnight / crossesMidnight is enabled`
    );
    error.statusCode = 400;
    throw error;
  }
  return endMins - startMins;
}

export function normalizeAndComputeBreak(brk, index = 0) {
  const breakType = String(brk?.breakType || "FIXED").toUpperCase() === "FLEXIBLE"
    ? "FLEXIBLE"
    : "FIXED";
  const isPaid = Boolean(brk?.isPaid);
  const crossesMidnight = Boolean(brk?.crossesMidnight);

  let durationMinutes = 0;
  if (breakType === "FIXED") {
    if (brk?.startTime && brk?.endTime) {
      durationMinutes = calculateSpanMinutes(brk.startTime, brk.endTime, crossesMidnight);
    } else if (brk?.durationMinutes !== undefined && brk?.durationMinutes !== null) {
      durationMinutes = Math.max(0, Number(brk.durationMinutes) || 0);
    }
  } else {
    durationMinutes = Math.max(0, Number(brk?.durationMinutes) || 0);
  }

  return {
    id: brk?.id || `brk-${index + 1}`,
    breakName: String(brk?.breakName || "").trim() || `Break ${index + 1}`,
    breakType,
    startTime: brk?.startTime || null,
    endTime: brk?.endTime || null,
    windowStart: brk?.windowStart || null,
    windowEnd: brk?.windowEnd || null,
    crossesMidnight,
    durationMinutes,
    isPaid,
    paymentTreatment: isPaid ? "Paid" : "Unpaid",
  };
}

export function computeShiftMetrics({ startTime, endTime, overnightShift = false, breaks = [] }) {
  const normalizedBreaks = Array.isArray(breaks)
    ? breaks.map((b, idx) => normalizeAndComputeBreak(b, idx))
    : [];

  let shiftDurationMinutes = 0;
  if (startTime && endTime) {
    shiftDurationMinutes = calculateSpanMinutes(startTime, endTime, Boolean(overnightShift));
  }

  let paidBreakMinutes = 0;
  let unpaidBreakMinutes = 0;
  for (const brk of normalizedBreaks) {
    if (brk.isPaid) paidBreakMinutes += brk.durationMinutes;
    else unpaidBreakMinutes += brk.durationMinutes;
  }

  const totalBreakMinutes = paidBreakMinutes + unpaidBreakMinutes;
  const netWorkingMinutes = Math.max(0, shiftDurationMinutes - totalBreakMinutes);
  const payableMinutes = Math.max(0, shiftDurationMinutes - unpaidBreakMinutes);

  return {
    startTime: startTime ? normalizeTimeToHHMMSS(startTime) : null,
    endTime: endTime ? normalizeTimeToHHMMSS(endTime) : null,
    overnightShift: Boolean(overnightShift),
    breaks: normalizedBreaks,
    shiftDurationMinutes,
    totalBreakMinutes,
    paidBreakMinutes,
    unpaidBreakMinutes,
    netWorkingMinutes,
    payableMinutes,
    labels: {
      shiftDuration: formatDurationLabel(shiftDurationMinutes),
      totalBreakDuration: formatDurationLabel(totalBreakMinutes),
      paidBreaks: formatDurationLabel(paidBreakMinutes),
      unpaidBreaks: formatDurationLabel(unpaidBreakMinutes),
      netWorkingHours: formatDurationLabel(netWorkingMinutes),
      scheduledPayableHours: formatDurationLabel(payableMinutes),
    },
  };
}

function buildWeeklyTotals(dayMetricsMap, workingDays, weeklyOffPattern) {
  const sumDays = (daysSubset) => {
    let netWorkingMinutes = 0;
    let payableMinutes = 0;
    for (const day of daysSubset) {
      const m = dayMetricsMap.get(day);
      if (m) {
        netWorkingMinutes += m.netWorkingMinutes;
        payableMinutes += m.payableMinutes;
      }
    }
    return {
      workingDays: daysSubset,
      netWorkingMinutes,
      payableMinutes,
      netWorkingHoursLabel: formatDurationLabel(netWorkingMinutes),
      scheduledPayableHoursLabel: formatDurationLabel(payableMinutes),
    };
  };

  const week1 = sumDays(workingDays);
  let week2Days = workingDays;
  if (weeklyOffPattern === "ALTERNATE_WEEKENDS" && workingDays.includes("Sat")) {
    week2Days = workingDays.filter((d) => d !== "Sat");
  }
  const week2 = sumDays(week2Days);

  return { week1, week2 };
}

export function computeScheduleMetricsAndValidation(payload = {}) {
  const workingDays = normalizeWorkingDays(payload.workingDays);
  const weeklyOffDays = getWeeklyOffDays(workingDays);
  const weeklyOffPattern = WEEKLY_OFF_PATTERNS.has(payload.weeklyOffPattern)
    ? payload.weeklyOffPattern
    : "SAME_EVERY_WEEK";
  const workingHoursMode = WORKING_HOURS_MODES.has(payload.workingHoursMode)
    ? payload.workingHoursMode
    : "SAME_ALL_DAYS";

  const warnings = [];
  const dayMetricsMap = new Map();
  let normalizedDayGroups = [];
  let normalizedBreaks = [];
  let summaryMetrics;

  if (workingHoursMode === "CUSTOM_BY_DAY") {
    const rawGroups = Array.isArray(payload.dayGroups) ? payload.dayGroups : [];
    const configuredDaysSet = new Set();

    normalizedDayGroups = rawGroups.map((grp, idx) => {
      const groupDays = normalizeWorkingDays(grp?.days || []);
      const metrics = computeShiftMetrics({
        startTime: grp?.startTime,
        endTime: grp?.endTime,
        overnightShift: grp?.overnightShift,
        breaks: grp?.breaks || [],
      });

      for (const day of groupDays) {
        configuredDaysSet.add(day);
        dayMetricsMap.set(day, metrics);
      }

      return {
        id: grp?.id || `grp-${idx + 1}`,
        groupName: String(grp?.groupName || "").trim() || groupDays.join(", "),
        days: groupDays,
        startTime: metrics.startTime,
        endTime: metrics.endTime,
        overnightShift: metrics.overnightShift,
        breaks: metrics.breaks,
        shiftDurationMinutes: metrics.shiftDurationMinutes,
        totalBreakMinutes: metrics.totalBreakMinutes,
        paidBreakMinutes: metrics.paidBreakMinutes,
        unpaidBreakMinutes: metrics.unpaidBreakMinutes,
        netWorkingMinutes: metrics.netWorkingMinutes,
        payableMinutes: metrics.payableMinutes,
        labels: metrics.labels,
      };
    });

    const unconfiguredDays = workingDays.filter((d) => !configuredDaysSet.has(d));
    if (workingDays.length > 0 && unconfiguredDays.length > 0) {
      warnings.push({
        code: "INCOMPLETE_DAY_GROUPS",
        message: `${configuredDaysSet.size} of ${workingDays.length} working days configured. Unconfigured days: ${unconfiguredDays.join(", ")}.`,
      });
    }

    const primaryGroup = normalizedDayGroups[0] || {
      shiftDurationMinutes: 0,
      totalBreakMinutes: 0,
      paidBreakMinutes: 0,
      unpaidBreakMinutes: 0,
      netWorkingMinutes: 0,
      payableMinutes: 0,
    };

    summaryMetrics = {
      shiftDurationMinutes: primaryGroup.shiftDurationMinutes,
      totalBreakMinutes: primaryGroup.totalBreakMinutes,
      paidBreakMinutes: primaryGroup.paidBreakMinutes,
      unpaidBreakMinutes: primaryGroup.unpaidBreakMinutes,
      netWorkingMinutes: primaryGroup.netWorkingMinutes,
      payableMinutes: primaryGroup.payableMinutes,
      labels: primaryGroup.labels || computeShiftMetrics({}).labels,
      configuredWorkingDaysCount: workingDays.length - unconfiguredDays.length,
      totalWorkingDaysCount: workingDays.length,
      unconfiguredDays,
      allWorkingDaysConfigured: unconfiguredDays.length === 0 && workingDays.length > 0,
    };
  } else {
    const shiftMetrics = computeShiftMetrics({
      startTime: payload.startTime,
      endTime: payload.endTime,
      overnightShift: payload.overnightShift,
      breaks: payload.breaks || [],
    });
    normalizedBreaks = shiftMetrics.breaks;

    for (const day of workingDays) {
      dayMetricsMap.set(day, shiftMetrics);
    }

    summaryMetrics = {
      shiftDurationMinutes: shiftMetrics.shiftDurationMinutes,
      totalBreakMinutes: shiftMetrics.totalBreakMinutes,
      paidBreakMinutes: shiftMetrics.paidBreakMinutes,
      unpaidBreakMinutes: shiftMetrics.unpaidBreakMinutes,
      netWorkingMinutes: shiftMetrics.netWorkingMinutes,
      payableMinutes: shiftMetrics.payableMinutes,
      labels: shiftMetrics.labels,
      configuredWorkingDaysCount: workingDays.length,
      totalWorkingDaysCount: workingDays.length,
      unconfiguredDays: [],
      allWorkingDaysConfigured: workingDays.length > 0,
    };
  }

  const weeklyTotals = buildWeeklyTotals(dayMetricsMap, workingDays, weeklyOffPattern);
  const maxWeeklyNetMinutes = Math.max(
    weeklyTotals.week1.netWorkingMinutes,
    weeklyTotals.week2.netWorkingMinutes
  );

  if (maxWeeklyNetMinutes > 48 * 60) {
    const hoursRounded = Math.round((maxWeeklyNetMinutes / 60) * 10) / 10;
    warnings.push({
      code: "STATUTORY_WEEKLY_HOURS_EXCEEDED",
      message: `Weekly net working hours are ${hoursRounded} hours. Verify against applicable institutional and statutory limits.`,
    });
  }

  return {
    workingDays,
    weeklyOffDays,
    weeklyOffPattern,
    workingHoursMode,
    breaks: normalizedBreaks,
    dayGroups: normalizedDayGroups,
    summaryMetrics,
    weeklyTotals,
    validation: {
      warningCount: warnings.length,
      warnings,
    },
  };
}

export function dateRangesOverlap(fromA, toA, fromB, toB) {
  const startA = fromA || "0000-01-01";
  const endA = toA || "9999-12-31";
  const startB = fromB || "0000-01-01";
  const endB = toB || "9999-12-31";
  return startA <= endB && startB <= endA;
}

export function formatScheduleResponse(scheduleRecord, extras = {}) {
  const raw = scheduleRecord?.get ? scheduleRecord.get({ plain: true }) : { ...scheduleRecord };
  const computed = computeScheduleMetricsAndValidation({
    workingDays: raw.workingDays,
    weeklyOffPattern: raw.weeklyOffPattern,
    workingHoursMode: raw.workingHoursMode,
    startTime: raw.startTime,
    endTime: raw.endTime,
    overnightShift: raw.overnightShift,
    breaks: raw.breaks,
    dayGroups: raw.dayGroups,
  });

  return {
    ...raw,
    workingDays: computed.workingDays,
    weeklyOffDays: computed.weeklyOffDays,
    breaks: raw.workingHoursMode === "CUSTOM_BY_DAY" ? [] : computed.breaks,
    dayGroups: raw.workingHoursMode === "CUSTOM_BY_DAY" ? computed.dayGroups : [],
    summary: {
      ...computed.summaryMetrics,
      weeklyTotals: computed.weeklyTotals,
    },
    validation: computed.validation,
    ...extras,
  };
}
