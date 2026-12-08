import { getUserPermissions } from "../../../utility/authEngine.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { formatQueryDate } from "../../../utility/helper.js";
import {
  isDeanRole,
  isInstitutionalAdminRole,
} from "../utils/leadershipHelpers.js";
import * as studentRepository from "../repository/leadershipStudentRepository.js";
import * as overviewRepository from "../repository/leadershipOverviewRepository.js";
import * as academicRepository from "../repository/leadershipAcademicRepository.js";
import * as examRepository from "../repository/leadershipExamRepository.js";
import * as financeRepository from "../repository/leadershipFinanceRepository.js";
import * as attentionRepository from "../repository/leadershipAttentionRepository.js";

const FINANCE_PERMISSION_KEYS = [
  PERMISSIONS.FEES_TYPE.value,
  PERMISSIONS.FEES_PLAN.value,
  PERMISSIONS.STUDENT_FEE_PAYMENTS.value,
  PERMISSIONS.STUDENT_FEE_PLANS.value,
  PERMISSIONS.FEES_INVOICE.value,
];

const OPERATIONS_PERMISSION_KEYS = [
  PERMISSIONS.ASSET_MANAGEMENT.value,
  PERMISSIONS.LIBRARY_CREATION.value,
  PERMISSIONS.DORMITORY_ROOMS.value,
  PERMISSIONS.TRANSPORT_ROUTE.value,
  PERMISSIONS.STAFF_DIRECTORY.value,
];

/**
 * Resolves leadership dashboard capabilities from the active user's role and permissions.
 */
export async function resolveLeadershipCapabilities(user = {}) {
  const roleName = user.defaultRole || user.dataValues?.defaultRole || "";
  const userId = user.userId ?? user.dataValues?.userId;
  const defaultRoleId = user.defaultRoleId ?? user.dataValues?.defaultRoleId;
  const deanScope = isDeanRole(roleName);

  if (deanScope) {
    return {
      role: roleName,
      scopeMode: "academic",
      canViewFinance: false,
      canViewOperations: false,
    };
  }

  if (isInstitutionalAdminRole(roleName)) {
    return {
      role: roleName,
      scopeMode: "institutional",
      canViewFinance: true,
      canViewOperations: true,
    };
  }

  let permissionMap = {};
  if (userId && defaultRoleId) {
    permissionMap = await getUserPermissions(userId, defaultRoleId);
  }

  const hasAny = (keys) => keys.some((key) => Boolean(permissionMap[key]));

  return {
    role: roleName,
    scopeMode: "institutional",
    canViewFinance: hasAny(FINANCE_PERMISSION_KEYS),
    canViewOperations: hasAny(OPERATIONS_PERMISSION_KEYS),
  };
}

/**
 * Service: Top 6 KPIs, filter options, and user capabilities for Leadership Overview.
 */
export async function getLeadershipOverview({
  user,
  campusId,
  academicYearId,
  term,
  date,
} = {}) {
  const targetDate = formatQueryDate(date);
  const capabilities = await resolveLeadershipCapabilities(user);

  const [
    filters,
    studentData,
    employeeData,
    academicData,
    examData,
    financeData,
  ] = await Promise.all([
    studentRepository.getStudentAndAcademicFilters(),
    studentRepository.getStudentStrengthAndAdmissions({ campusId, academicYearId }),
    overviewRepository.getEmployeeOverview({ campusId }),
    academicRepository.getAcademicPerformanceData({
      campusId,
      academicYearId,
      term,
      date: targetDate,
    }),
    examRepository.getExaminationAnalyticsData({
      campusId,
      academicYearId,
      term,
    }),
    capabilities.canViewFinance
      ? financeRepository.getFinancePerformanceData({
          campusId,
          academicYearId,
          date: targetDate,
        })
      : Promise.resolve(null),
  ]);

  const activeStudents = studentData.summary.activeStudents;
  const teachingCount = employeeData.teachingCount;
  const studentFacultyRatio =
    teachingCount > 0 ? Math.round((activeStudents / teachingCount) * 10) / 10 : null;

  return {
    context: {
      campusId: campusId ?? null,
      academicYearId: academicYearId ?? studentData.academicYear?.academicYearId ?? null,
      term: term ?? null,
      date: targetDate,
      ...capabilities,
    },
    filters: {
      campuses: filters.campuses,
      academicYears: filters.academicYears,
      terms: ["odd", "even"],
    },
    kpis: {
      totalStudents: {
        available: true,
        value: activeStudents,
        yoyGrowthPct: studentData.summary.yoyGrowthPct,
        newEnrolments: studentData.summary.newEnrolments,
      },
      totalEmployees: {
        available: true,
        value: employeeData.totalEmployees,
        teachingCount,
        nonTeachingCount: employeeData.nonTeachingCount,
        studentFacultyRatio,
      },
      studentAttendance: {
        available: true,
        valuePct: academicData.summary.attendance.actualPct,
        targetPct: academicData.summary.attendance.targetPct,
        variancePp: academicData.summary.attendance.variancePp,
      },
      academicDelivery: {
        available: true,
        sessionDeliveryPct: academicData.summary.sessionDelivery.actualPct,
        syllabusCoveragePct: academicData.summary.syllabusCoverage.actualPct,
      },
      examinationPerformance: {
        available: true,
        passPct: examData.summary.latestPassPct,
        vsPreviousCyclePp: examData.summary.vsPreviousCyclePp,
      },
      feeCollectionEfficiency: capabilities.canViewFinance
        ? {
            available: true,
            valuePct: financeData?.feeCollection.collectionPct ?? null,
            dueDemand: financeData?.feeCollection.dueDemand ?? 0,
            collected: financeData?.feeCollection.collected ?? 0,
            overdue: financeData?.feeCollection.overdue ?? 0,
          }
        : {
            available: false,
            hiddenByPermission: true,
            valuePct: null,
          },
      syllabusCoverage: {
        available: academicData.summary.syllabusCoverage.available,
        valuePct: academicData.summary.syllabusCoverage.actualPct,
        completedTopics: academicData.summary.syllabusCoverage.completedTopics,
        totalTopics: academicData.summary.syllabusCoverage.totalTopics,
      },
    },
  };
}

/**
 * Service: Institution Today live attendance, sessions, and schedule.
 */
export async function getLeadershipToday({
  campusId,
  academicYearId,
  term,
  date,
} = {}) {
  return overviewRepository.getInstitutionTodayData({
    campusId,
    academicYearId,
    term,
    date,
  });
}

/**
 * Service: Academic Performance summary, trends, and programme/department breakdown.
 */
export async function getLeadershipAcademics({
  campusId,
  academicYearId,
  term,
  metric,
  groupBy,
  date,
} = {}) {
  return academicRepository.getAcademicPerformanceData({
    campusId,
    academicYearId,
    term,
    metric,
    groupBy,
    date,
  });
}

/**
 * Service: Student Strength, Enrolments, Withdrawals, Multi-Year Trend, and Intake.
 */
export async function getLeadershipStudents({
  campusId,
  academicYearId,
  years,
  groupBy,
} = {}) {
  return studentRepository.getStudentStrengthAndAdmissions({
    campusId,
    academicYearId,
    years,
    groupBy,
  });
}

/**
 * Service: Examination results, historical cycles, backlogs, and OBE metadata.
 */
export async function getLeadershipExamination({
  campusId,
  academicYearId,
  term,
  cycles,
  obeType,
} = {}) {
  return examRepository.getExaminationAnalyticsData({
    campusId,
    academicYearId,
    term,
    cycles,
    obeType,
  });
}

/**
 * Service: Financial Performance (enforces finance permission).
 */
export async function getLeadershipFinance({
  user,
  campusId,
  academicYearId,
  fy,
  cumulative,
  date,
} = {}) {
  const capabilities = await resolveLeadershipCapabilities(user);
  if (!capabilities.canViewFinance) {
    const error = new Error("Access denied: Finance permission required");
    error.statusCode = 403;
    throw error;
  }

  return financeRepository.getFinancePerformanceData({
    campusId,
    academicYearId,
    fy,
    cumulative,
    date,
  });
}

/**
 * Service: Upcoming institutional milestones (excludes Finance items when user lacks finance permission).
 */
export async function getLeadershipMilestones({
  user,
  campusId,
  academicYearId,
  date,
  days,
} = {}) {
  const capabilities = await resolveLeadershipCapabilities(user);
  return overviewRepository.getUpcomingMilestonesData({
    campusId,
    academicYearId,
    date,
    days,
    canViewFinance: capabilities.canViewFinance,
  });
}

/**
 * Service: Requiring Attention counters and priority items (excludes Finance items without finance permission).
 */
export async function getLeadershipAttention({
  user,
  campusId,
  academicYearId,
  date,
  category,
  limit,
} = {}) {
  const capabilities = await resolveLeadershipCapabilities(user);
  return attentionRepository.getLeadershipAttentionData({
    campusId,
    academicYearId,
    date,
    category,
    limit,
    canViewFinance: capabilities.canViewFinance,
  });
}
