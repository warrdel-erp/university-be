export const ALL_WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DEFAULT_WORKING_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_SET = new Set(ALL_WEEK_DAYS);
const WEEKLY_OFF_PATTERNS = new Set(["SAME_EVERY_WEEK", "ALTERNATE_WEEKENDS", "SPECIFIC_PATTERN"]);
const WORKING_HOURS_MODES = new Set(["SAME_ALL_DAYS", "CUSTOM_BY_DAY"]);

export function normalizeWorkingDays(days) {
  if (!Array.isArray(days)) return DEFAULT_WORKING_DAYS;
  const picked = new Set(
    days.map((d) => String(d || "").trim().slice(0, 3)).filter((d) => DAY_SET.has(d))
  );
  return ALL_WEEK_DAYS.filter((d) => picked.has(d));
}

export function getWeeklyOffDays(workingDays) {
  const active = new Set(normalizeWorkingDays(workingDays));
  return ALL_WEEK_DAYS.filter((d) => !active.has(d));
}

export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const raw = String(timeStr).trim();

  const amPm = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (amPm) {
    let h = parseInt(amPm[1], 10);
    const m = parseInt(amPm[2], 10);
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    h = amPm[3].toUpperCase() === "AM" ? (h === 12 ? 0 : h) : (h === 12 ? 12 : h + 12);
    return h * 60 + m;
  }

  const h24 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24) {
    const h = parseInt(h24[1], 10);
    const m = parseInt(h24[2], 10);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : null;
  }

  return null;
}

export function normalizeTimeToHHMMSS(timeStr) {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return null;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00`;
}

export function formatDurationLabel(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : `${h}h ${String(m).padStart(2, "0")}m`;
}

export function calculateSpanMinutes(startTime, endTime, crossesMidnight = false) {
  const startMins = parseTimeToMinutes(startTime);
  const endMins = parseTimeToMinutes(endTime);
  if (startMins === null || endMins === null) return 0;

  if (endMins > startMins) return endMins - startMins;
  if (crossesMidnight) return 1440 - startMins + endMins;

  return null;
}

function normalizeBreak(brk, index, { warnings }) {
  const breakType = String(brk?.breakType || "FIXED").toUpperCase() === "FLEXIBLE" ? "FLEXIBLE" : "FIXED";
  const isPaid = Boolean(brk?.isPaid);
  const crossesMidnight = Boolean(brk?.crossesMidnight);

  let durationMinutes = Math.max(0, Number(brk?.durationMinutes) || 0);
  if (breakType === "FIXED" && brk?.startTime && brk?.endTime) {
    const span = calculateSpanMinutes(brk.startTime, brk.endTime, crossesMidnight);
    if (span === null) {
      warnings?.push({
        code: "INVALID_BREAK_TIME_RANGE",
        message: `Break "${brk?.breakName || `Break ${index + 1}`}" end time (${brk.endTime}) is before start time (${brk.startTime}) without crossesMidnight enabled.`,
      });
    } else {
      durationMinutes = span;
    }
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

export function computeShiftMetrics({
  startTime,
  endTime,
  overnightShift = false,
  breaks = [],
  warnings = null,
} = {}) {
  const normalizedBreaks = Array.isArray(breaks)
    ? breaks.map((b, i) => normalizeBreak(b, i, { warnings }))
    : [];

  let shiftDurationMinutes = 0;
  if (startTime && endTime) {
    const span = calculateSpanMinutes(startTime, endTime, Boolean(overnightShift));
    if (span === null) {
      warnings?.push({
        code: "INVALID_SHIFT_TIME_RANGE",
        message: `End time (${endTime}) is earlier than start time (${startTime}) without Overnight Shift enabled.`,
      });
    } else {
      shiftDurationMinutes = span;
    }
  }

  const paidBreakMinutes = normalizedBreaks.reduce((s, b) => (b.isPaid ? s + b.durationMinutes : s), 0);
  const unpaidBreakMinutes = normalizedBreaks.reduce((s, b) => (b.isPaid ? s : s + b.durationMinutes), 0);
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

function sumWeekDays(dayMetricsMap, daysSubset) {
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
  let dayGroups = [];
  let breaks = [];
  let summaryMetrics;

  if (workingHoursMode === "CUSTOM_BY_DAY") {
    const configuredDays = new Set();
    dayGroups = (Array.isArray(payload.dayGroups) ? payload.dayGroups : []).map((grp, idx) => {
      const days = normalizeWorkingDays(grp?.days || []);
      const metrics = computeShiftMetrics({
        startTime: grp?.startTime,
        endTime: grp?.endTime,
        overnightShift: grp?.overnightShift,
        breaks: grp?.breaks || [],
        warnings,
      });
      for (const day of days) {
        configuredDays.add(day);
        dayMetricsMap.set(day, metrics);
      }
      return {
        id: grp?.id || `grp-${idx + 1}`,
        groupName: String(grp?.groupName || "").trim() || days.join(", "),
        days,
        ...metrics,
      };
    });

    const unconfiguredDays = workingDays.filter((d) => !configuredDays.has(d));
    if (unconfiguredDays.length > 0) {
      warnings.push({
        code: "INCOMPLETE_DAY_GROUPS",
        message: `${configuredDays.size} of ${workingDays.length} working days configured. Unconfigured days: ${unconfiguredDays.join(", ")}.`,
      });
    }

    const base = dayGroups[0] || computeShiftMetrics({});
    summaryMetrics = {
      shiftDurationMinutes: base.shiftDurationMinutes,
      totalBreakMinutes: base.totalBreakMinutes,
      paidBreakMinutes: base.paidBreakMinutes,
      unpaidBreakMinutes: base.unpaidBreakMinutes,
      netWorkingMinutes: base.netWorkingMinutes,
      payableMinutes: base.payableMinutes,
      labels: base.labels,
      configuredWorkingDaysCount: workingDays.length - unconfiguredDays.length,
      totalWorkingDaysCount: workingDays.length,
      unconfiguredDays,
      allWorkingDaysConfigured: unconfiguredDays.length === 0 && workingDays.length > 0,
    };
  } else {
    const shift = computeShiftMetrics({
      startTime: payload.startTime,
      endTime: payload.endTime,
      overnightShift: payload.overnightShift,
      breaks: payload.breaks || [],
      warnings,
    });
    breaks = shift.breaks;
    for (const day of workingDays) dayMetricsMap.set(day, shift);

    summaryMetrics = {
      shiftDurationMinutes: shift.shiftDurationMinutes,
      totalBreakMinutes: shift.totalBreakMinutes,
      paidBreakMinutes: shift.paidBreakMinutes,
      unpaidBreakMinutes: shift.unpaidBreakMinutes,
      netWorkingMinutes: shift.netWorkingMinutes,
      payableMinutes: shift.payableMinutes,
      labels: shift.labels,
      configuredWorkingDaysCount: workingDays.length,
      totalWorkingDaysCount: workingDays.length,
      unconfiguredDays: [],
      allWorkingDaysConfigured: workingDays.length > 0,
    };
  }

  const week1 = sumWeekDays(dayMetricsMap, workingDays);
  const week2Days =
    weeklyOffPattern === "ALTERNATE_WEEKENDS" && workingDays.includes("Sat")
      ? workingDays.filter((d) => d !== "Sat")
      : workingDays;
  const week2 = sumWeekDays(dayMetricsMap, week2Days);
  const weeklyTotals = { week1, week2 };

  const maxWeeklyNet = Math.max(week1.netWorkingMinutes, week2.netWorkingMinutes);
  if (maxWeeklyNet > 48 * 60) {
    warnings.push({
      code: "STATUTORY_WEEKLY_HOURS_EXCEEDED",
      message: `Weekly net working hours are ${Math.round((maxWeeklyNet / 60) * 10) / 10} hours. Verify against applicable institutional and statutory limits.`,
    });
  }

  return {
    workingDays,
    weeklyOffDays,
    weeklyOffPattern,
    workingHoursMode,
    breaks,
    dayGroups,
    summaryMetrics,
    weeklyTotals,
    validation: { warningCount: warnings.length, warnings },
  };
}

export function dateRangesOverlap(fromA, toA, fromB, toB) {
  return (fromA) <= (toB || "9999-12-31") && (fromB) <= (toA || "9999-12-31");
}

export function formatScheduleResponse(scheduleRecord, extras = {}) {
  const raw = scheduleRecord?.get ? scheduleRecord.get({ plain: true }) : { ...scheduleRecord };
  const computed = computeScheduleMetricsAndValidation(raw);

  return {
    ...raw,
    workingDays: computed.workingDays,
    weeklyOffDays: computed.weeklyOffDays,
    breaks: computed.workingHoursMode === "CUSTOM_BY_DAY" ? [] : computed.breaks,
    dayGroups: computed.workingHoursMode === "CUSTOM_BY_DAY" ? computed.dayGroups : [],
    summary: { ...computed.summaryMetrics, weeklyTotals: computed.weeklyTotals },
    validation: computed.validation,
    ...extras,
  };
}
