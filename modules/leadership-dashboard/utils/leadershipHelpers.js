import { Op } from "sequelize";
import { ROLES } from "../../../const/roles.js";
import { formatQueryDate, parseLocalDateOnly } from "../../../utility/helper.js";
import { getTenantStore } from "../../../utility/requestContext.js";

export const WITHDRAWN_STUDENT_STATUSES = [
  "Cancel Student",
  "Left Student",
  "transferred",
  "Admission Cancelled",
  "Withdrawn",
  "Discontinued",
  "Transferred Out",
  "Terminated",
];

export const INACTIVE_STUDENT_STATUSES = [
  ...WITHDRAWN_STUDENT_STATUSES,
  "Long Absent",
  "Non Attendant",
  "deactive",
  "graduated",
  "On Academic Break",
  "Suspended",
  "Deceased",
];

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const PRESENT_ATTENDANCE_STATUSES = new Set(["Present"]);

/**
 * Returns odd or even semester numbers for a term filter, or null when unfiltered.
 */
export function resolveTermNumbers(term) {
  if (!term) return null;
  const normalized = String(term).trim().toLowerCase();
  if (normalized === "odd") return [1, 3, 5, 7, 9, 11];
  if (normalized === "even") return [2, 4, 6, 8, 10, 12];
  return null;
}

/**
 * Checks whether a numeric term matches the selected odd/even filter.
 */
export function matchesTermFilter(termNumber, termFilter) {
  const allowed = resolveTermNumbers(termFilter);
  if (!allowed) return true;
  if (termNumber == null) return false;
  return allowed.includes(Number(termNumber));
}

/**
 * Rounds (numerator / denominator) * 100 to `decimals` places, or returns null when denominator is 0.
 */
export function roundPercent(numerator, denominator, decimals = 1) {
  if (!denominator || denominator <= 0) return null;
  const factor = 10 ** decimals;
  return Math.round((Number(numerator) / Number(denominator)) * 100 * factor) / factor;
}

/**
 * Percentage-point difference between two percentages (null if either side is unavailable).
 */
export function calcPpDelta(currentPct, previousPct, decimals = 1) {
  if (currentPct == null || previousPct == null) return null;
  const factor = 10 ** decimals;
  return Math.round((currentPct - previousPct) * factor) / factor;
}

/**
 * Returns true if an attendanceStatus counts as present.
 */
export function isPresentAttendance(status) {
  return PRESENT_ATTENDANCE_STATUSES.has(status);
}

/**
 * Parses YYYY-MM-DD (or year/title fallback) for an academicYear row into { startDate, endDate }.
 */
export function resolveAcademicYearWindow(academicYearRow) {
  if (!academicYearRow) return null;
  const startRaw = academicYearRow.startingDate;
  const endRaw = academicYearRow.endingDate;
  if (startRaw && endRaw) {
    const startParsed = formatQueryDate(startRaw);
    const endParsed = formatQueryDate(endRaw);
    if (startParsed && endParsed) {
      return { startDate: startParsed, endDate: endParsed };
    }
  }
  const match = String(academicYearRow.yearTitle || "").match(/(\d{4})/);
  if (match) {
    const startYear = Number(match[1]);
    return {
      startDate: `${startYear}-07-01`,
      endDate: `${startYear + 1}-06-30`,
    };
  }
  return null;
}

/**
 * Resolves an Indian Financial Year (Apr 1 - Mar 31) label and date range.
 * Accepts "2026-27", "FY 2026-27", "2026", or defaults to current FY for referenceDate.
 */
export function resolveFinancialYearRange(fyInput, referenceDate = new Date()) {
  let startYear;
  if (fyInput) {
    const match = String(fyInput).match(/(\d{4})/);
    if (match) {
      startYear = Number(match[1]);
    }
  }
  if (!startYear) {
    const ref = referenceDate instanceof Date ? referenceDate : parseLocalDateOnly(referenceDate);
    startYear = ref.getMonth() >= 3 ? ref.getFullYear() : ref.getFullYear() - 1;
  }

  const endYearShort = String((startYear + 1) % 100).padStart(2, "0");
  const months = [];
  for (let offset = 0; offset < 12; offset += 1) {
    const monthIndex = (3 + offset) % 12;
    const year = monthIndex >= 3 ? startYear : startYear + 1;
    const monthNum = monthIndex + 1;
    months.push({
      key: `${year}-${String(monthNum).padStart(2, "0")}`,
      year,
      month: monthNum,
      label: MONTH_LABELS[monthIndex],
    });
  }

  return {
    fyLabel: `FY ${startYear}-${endYearShort}`,
    startYear,
    startDate: `${startYear}-04-01`,
    endDate: `${startYear + 1}-03-31`,
    months,
  };
}

/**
 * Builds monthly buckets between two YYYY-MM-DD dates inclusive (capped at 12 months).
 */
export function getMonthBucketsBetween(startDateStr, endDateStr) {
  const start = parseLocalDateOnly(startDateStr);
  const end = parseLocalDateOnly(endDateStr);
  const buckets = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const limitDate = new Date(end.getFullYear(), end.getMonth(), 1);

  while (cursor <= limitDate && buckets.length < 18) {
    const year = cursor.getFullYear();
    const monthIdx = cursor.getMonth();
    buckets.push({
      key: `${year}-${String(monthIdx + 1).padStart(2, "0")}`,
      year,
      month: monthIdx + 1,
      label: MONTH_LABELS[monthIdx],
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return buckets;
}

/**
 * Extracts YYYY-MM key from a Date or date string without timezone shifts when YYYY-MM-DD.
 */
export function toYearMonthKey(dateInput) {
  if (!dateInput) return null;
  if (typeof dateInput === "string") {
    const match = dateInput.match(/^(\d{4})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}`;
  }
  const formatted = formatQueryDate(dateInput);
  return formatted ? formatted.slice(0, 7) : null;
}

/**
 * Converts HH:mm[:ss] time string to minutes from midnight; returns null if invalid.
 */
export function timeStringToMinutes(timeStr) {
  if (!timeStr) return null;
  const parts = String(timeStr).split(":").map(Number);
  if (Number.isNaN(parts[0])) return null;
  return parts[0] * 60 + (parts[1] || 0);
}

/**
 * Formats HH:mm[:ss] into HH:mm.
 */
export function formatShortTime(timeStr) {
  if (!timeStr) return "";
  const parts = String(timeStr).split(":");
  const hour = String(parts[0] || "00").padStart(2, "0");
  const minute = String(parts[1] || "00").padStart(2, "0");
  return `${hour}:${minute}`;
}

/**
 * Classifies a dated period into Completed, In Progress, Upcoming, or Missed.
 */
export function classifySessionStatus({ dateStr, startTime, endTime, now, hasActivity }) {
  const selected = parseLocalDateOnly(dateStr);
  const today = parseLocalDateOnly(now);

  if (selected > today) return "Upcoming";
  if (selected < today) {
    return hasActivity ? "Completed" : "Missed";
  }

  const startMin = timeStringToMinutes(startTime);
  const endMin = timeStringToMinutes(endTime);
  if (startMin == null || endMin == null) return "Upcoming";

  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (nowMin < startMin) return "Upcoming";
  if (nowMin >= startMin && nowMin < endMin) return "In Progress";
  return hasActivity ? "Completed" : "Missed";
}

/**
 * Sequelize WHERE clause matching active (non-withdrawn, non-graduated) students.
 */
export function buildActiveStudentWhere(campusId) {
  return {
    ...(campusId != null ? { campusId } : {}),
    [Op.or]: [
      { studentStatus: { [Op.is]: null } },
      { studentStatus: { [Op.notIn]: INACTIVE_STUDENT_STATUSES } },
    ],
  };
}

/**
 * Normalizes a role name for leadership persona checks.
 */
export function normalizeRoleName(roleName) {
  return String(roleName || "").trim().toUpperCase().replace(/\s+/g, "_");
}

/**
 * Determines whether a role name represents Dean scope.
 */
export function isDeanRole(roleName) {
  return normalizeRoleName(roleName).includes("DEAN");
}

/**
 * Determines whether a role name is a built-in institutional admin role.
 */
export function isInstitutionalAdminRole(roleName) {
  const normalized = normalizeRoleName(roleName);
  return (
    normalized === ROLES.ADMIN ||
    normalized === ROLES.CLIENT_ADMIN ||
    normalized === "OWNER" ||
    normalized === "PRINCIPAL"
  );
}

/**
 * Allows an explicit academicYearId query filter to override the user's default academic year
 * without weakening university/institute/campus tenant isolation.
 */
export function ayScopeOptions(academicYearId) {
  if (academicYearId != null) {
    return { scopeConfig: { academicYear: false } };
  }
  const store = getTenantStore();
  if (store?.academicYearId == null) {
    return { scopeConfig: { academicYear: false } };
  }
  return {};
}
