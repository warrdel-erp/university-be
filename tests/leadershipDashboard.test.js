import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const mockGetUserPermissions = jest.fn();
const mockGetStudentAndAcademicFilters = jest.fn();
const mockGetStudentStrengthAndAdmissions = jest.fn();
const mockGetEmployeeOverview = jest.fn();
const mockGetInstitutionTodayData = jest.fn();
const mockGetUpcomingMilestonesData = jest.fn();
const mockGetAcademicPerformanceData = jest.fn();
const mockGetExaminationAnalyticsData = jest.fn();
const mockGetFinancePerformanceData = jest.fn();
const mockGetLeadershipAttentionData = jest.fn();

let activeMockUser = {
  userId: 1,
  defaultRoleId: 10,
  defaultRole: "CLIENT_ADMIN",
};

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = activeMockUser;
    next();
  },
}));

await jest.unstable_mockModule("../utility/authEngine.js", () => ({
  getUserPermissions: mockGetUserPermissions,
}));

await jest.unstable_mockModule(
  "../modules/leadership-dashboard/repository/leadershipStudentRepository.js",
  () => ({
    getStudentAndAcademicFilters: mockGetStudentAndAcademicFilters,
    getStudentStrengthAndAdmissions: mockGetStudentStrengthAndAdmissions,
  }),
);

await jest.unstable_mockModule(
  "../modules/leadership-dashboard/repository/leadershipOverviewRepository.js",
  () => ({
    getEmployeeOverview: mockGetEmployeeOverview,
    getInstitutionTodayData: mockGetInstitutionTodayData,
    getUpcomingMilestonesData: mockGetUpcomingMilestonesData,
  }),
);

await jest.unstable_mockModule(
  "../modules/leadership-dashboard/repository/leadershipAcademicRepository.js",
  () => ({
    getAcademicPerformanceData: mockGetAcademicPerformanceData,
  }),
);

await jest.unstable_mockModule(
  "../modules/leadership-dashboard/repository/leadershipExamRepository.js",
  () => ({
    getExaminationAnalyticsData: mockGetExaminationAnalyticsData,
  }),
);

await jest.unstable_mockModule(
  "../modules/leadership-dashboard/repository/leadershipFinanceRepository.js",
  () => ({
    getFinancePerformanceData: mockGetFinancePerformanceData,
  }),
);

await jest.unstable_mockModule(
  "../modules/leadership-dashboard/repository/leadershipAttentionRepository.js",
  () => ({
    getLeadershipAttentionData: mockGetLeadershipAttentionData,
  }),
);

const helpers = await import(
  "../modules/leadership-dashboard/utils/leadershipHelpers.js"
);
const leadershipModule = (
  await import("../modules/leadership-dashboard/index.js")
).default;

const app = express();
app.use(express.json());
app.use(leadershipModule);

function seedDefaultRepositoryMocks() {
  mockGetUserPermissions.mockResolvedValue({});
  mockGetStudentAndAcademicFilters.mockResolvedValue({
    campuses: [{ campusId: 1, campusName: "Main Campus" }],
    academicYears: [{ academicYearId: 60, yearTitle: "2026-27", isActive: true }],
  });
  mockGetStudentStrengthAndAdmissions.mockResolvedValue({
    academicYear: { academicYearId: 60, yearTitle: "2026-27" },
    summary: {
      activeStudents: 2480,
      yoyGrowthPct: 8.2,
      newEnrolments: 620,
      graduated: 414,
      withdrawals: 18,
      available: true,
    },
    strengthTrend: { years: 3, series: [] },
    intake: {
      available: true,
      approvedIntake: 700,
      enrolled: 620,
      vacantSeats: 80,
      filledPct: 88.6,
    },
    programmeBreakdown: { groupBy: "strength", rows: [] },
  });
  mockGetEmployeeOverview.mockResolvedValue({
    totalEmployees: 186,
    teachingCount: 142,
    nonTeachingCount: 44,
  });
  mockGetInstitutionTodayData.mockResolvedValue({
    date: "2026-12-04",
    studentAttendance: { available: true, ratePct: 89.2, present: 10704, absent: 1296 },
    employeeAttendance: { available: true, ratePct: 94.6, present: 176, onLeave: 7, absent: 3 },
    academicSessions: { available: true, scheduled: 124, completed: 48, inProgress: 22, upcoming: 50, missed: 4 },
    todaysSchedule: [],
  });
  mockGetAcademicPerformanceData.mockResolvedValue({
    academicYear: { academicYearId: 60, yearTitle: "2026-27" },
    summary: {
      attendance: { available: true, actualPct: 87.4, targetPct: 85, variancePp: 2.4 },
      sessionDelivery: { available: true, actualPct: 94.2, deliveredSessions: 942, scheduledSessions: 1000, targetPct: null },
      syllabusCoverage: { available: true, actualPct: 76, completedTopics: 76, totalTopics: 100, expectedPct: null },
    },
    trend: { metric: "attendance", labels: ["Jul"], series: [], targetAvailable: true, targetPct: 85 },
    breakdown: { groupBy: "programme", rows: [] },
  });
  mockGetExaminationAnalyticsData.mockResolvedValue({
    summary: {
      activeBacklogsStudents: 208,
      activeBacklogsPct: 8.4,
      resultPublicationCoveragePct: 92,
      publishedCohorts: 23,
      eligibleCohorts: 25,
      latestPassPct: 91.6,
      vsPreviousCyclePp: 3.2,
      available: true,
    },
    historicalTrend: { cycles: 5, series: [] },
    programmePerformance: [],
    obe: { type: "PO", definedCount: 12, attainmentAvailable: false },
  });
  mockGetFinancePerformanceData.mockResolvedValue({
    financialYear: "FY 2026-27",
    cumulative: false,
    incomeExpenditure: { available: false, totalIncome: null, totalExpenditure: null },
    feeCollection: { available: true, dueDemand: 48400000, collected: 40760000, overdue: 7640000, beyond90Days: 1820000, collectionPct: 84.2, monthlyGraph: [] },
  });
  mockGetUpcomingMilestonesData.mockResolvedValue({
    horizonDays: 30,
    totalCount: 2,
    deadlinesCount: 1,
    items: [],
    unavailableCategories: ["Academic Council Meetings"],
  });
  mockGetLeadershipAttentionData.mockResolvedValue({
    date: "2026-12-04",
    filter: "all",
    counters: { criticalExceptions: 3, overdueObligations: 1, pendingDecisions: 4 },
    totalGroups: 5,
    items: [],
    summaryByDomain: [],
  });
}

describe("Leadership Helpers", () => {
  it("resolves term numbers and percentage helpers accurately", () => {
    expect(helpers.resolveTermNumbers("odd")).toEqual([1, 3, 5, 7, 9, 11]);
    expect(helpers.resolveTermNumbers("even")).toEqual([2, 4, 6, 8, 10, 12]);
    expect(helpers.resolveTermNumbers(undefined)).toBeNull();
    expect(helpers.roundPercent(85, 100)).toBe(85);
    expect(helpers.roundPercent(1, 0)).toBeNull();
    expect(helpers.calcPpDelta(91.6, 88.4)).toBe(3.2);
    expect(helpers.calcPpDelta(null, 88.4)).toBeNull();
  });

  it("resolves Indian financial year range and monthly buckets", () => {
    const fy = helpers.resolveFinancialYearRange("FY 2026-27");
    expect(fy.fyLabel).toBe("FY 2026-27");
    expect(fy.startDate).toBe("2026-04-01");
    expect(fy.endDate).toBe("2027-03-31");
    expect(fy.months).toHaveLength(12);
    expect(fy.months[0]).toEqual({ key: "2026-04", year: 2026, month: 4, label: "Apr" });
    expect(fy.months[11]).toEqual({ key: "2027-03", year: 2027, month: 3, label: "Mar" });
  });

  it("classifies dated sessions into Completed, In Progress, Upcoming, and Missed", () => {
    const now = new Date("2026-12-04T11:30:00");
    expect(
      helpers.classifySessionStatus({
        dateStr: "2026-12-03",
        startTime: "09:00",
        endTime: "10:00",
        now,
        hasActivity: false,
      }),
    ).toBe("Missed");
    expect(
      helpers.classifySessionStatus({
        dateStr: "2026-12-04",
        startTime: "11:00",
        endTime: "12:00",
        now,
        hasActivity: false,
      }),
    ).toBe("In Progress");
    expect(
      helpers.classifySessionStatus({
        dateStr: "2026-12-04",
        startTime: "09:00",
        endTime: "10:00",
        now,
        hasActivity: true,
      }),
    ).toBe("Completed");
    expect(
      helpers.classifySessionStatus({
        dateStr: "2026-12-04",
        startTime: "14:00",
        endTime: "15:00",
        now,
        hasActivity: false,
      }),
    ).toBe("Upcoming");
  });
});

describe("Leadership Dashboard Routes & Permissions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    activeMockUser = { userId: 1, defaultRoleId: 10, defaultRole: "CLIENT_ADMIN" };
    seedDefaultRepositoryMocks();
  });

  it("returns overview KPIs including fee collection efficiency for admin/owner", async () => {
    const res = await request(app).get("/dashboard/leadership/overview?campusId=1&academicYearId=60&term=odd");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.context.canViewFinance).toBe(true);
    expect(res.body.data.kpis.totalStudents.value).toBe(2480);
    expect(res.body.data.kpis.totalEmployees.studentFacultyRatio).toBe(17.5);
    expect(res.body.data.kpis.feeCollectionEfficiency.available).toBe(true);
    expect(res.body.data.kpis.feeCollectionEfficiency.valuePct).toBe(84.2);
  });

  it("hides finance KPI and blocks /finance with 403 for Dean role", async () => {
    activeMockUser = { userId: 2, defaultRoleId: 20, defaultRole: "Dean" };

    const overviewRes = await request(app).get("/dashboard/leadership/overview");
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.context.scopeMode).toBe("academic");
    expect(overviewRes.body.data.context.canViewFinance).toBe(false);
    expect(overviewRes.body.data.context.canViewOperations).toBe(false);
    expect(overviewRes.body.data.kpis.feeCollectionEfficiency.hiddenByPermission).toBe(true);
    expect(mockGetFinancePerformanceData).not.toHaveBeenCalled();

    const financeRes = await request(app).get("/dashboard/leadership/finance");
    expect(financeRes.status).toBe(403);
    expect(financeRes.body.success).toBe(false);
  });

  it("enforces custom role permission for /finance and /milestones", async () => {
    activeMockUser = { userId: 3, defaultRoleId: 30, defaultRole: "CUSTOM_EXEC" };
    mockGetUserPermissions.mockResolvedValue({});

    const deniedFinance = await request(app).get("/dashboard/leadership/finance");
    expect(deniedFinance.status).toBe(403);

    await request(app).get("/dashboard/leadership/milestones?days=15");
    expect(mockGetUpcomingMilestonesData).toHaveBeenCalledWith(
      expect.objectContaining({ days: 15, canViewFinance: false }),
    );

    mockGetUserPermissions.mockResolvedValue({ STUDENT_FEE_PAYMENTS: { permissionKey: "STUDENT_FEE_PAYMENTS" } });
    const allowedFinance = await request(app).get("/dashboard/leadership/finance?fy=2026-27&cumulative=true");
    expect(allowedFinance.status).toBe(200);
    expect(allowedFinance.body.data.feeCollection.collectionPct).toBe(84.2);
  });

  it("serves today, academics, students, and examination endpoints", async () => {
    const [todayRes, acadRes, studRes, examRes] = await Promise.all([
      request(app).get("/dashboard/leadership/today?date=2026-12-04"),
      request(app).get("/dashboard/leadership/academics?metric=syllabus&groupBy=department"),
      request(app).get("/dashboard/leadership/students?years=3&groupBy=intake"),
      request(app).get("/dashboard/leadership/examination?cycles=3&obeType=PSO"),
    ]);

    expect(todayRes.status).toBe(200);
    expect(todayRes.body.data.academicSessions.scheduled).toBe(124);
    expect(acadRes.status).toBe(200);
    expect(mockGetAcademicPerformanceData).toHaveBeenCalledWith(
      expect.objectContaining({ metric: "syllabus", groupBy: "department" }),
    );
    expect(studRes.status).toBe(200);
    expect(mockGetStudentStrengthAndAdmissions).toHaveBeenCalledWith(
      expect.objectContaining({ years: 3, groupBy: "intake" }),
    );
    expect(examRes.status).toBe(200);
    expect(mockGetExaminationAnalyticsData).toHaveBeenCalledWith(
      expect.objectContaining({ cycles: 3, obeType: "PSO" }),
    );
  });

  it("validates invalid query parameters with 400", async () => {
    const badDate = await request(app).get("/dashboard/leadership/today?date=12-04-2026");
    const badDays = await request(app).get("/dashboard/leadership/milestones?days=10");
    const badYears = await request(app).get("/dashboard/leadership/students?years=4");
    const badObe = await request(app).get("/dashboard/leadership/examination?obeType=XYZ");

    expect(badDate.status).toBe(400);
    expect(badDays.status).toBe(400);
    expect(badYears.status).toBe(400);
    expect(badObe.status).toBe(400);
  });

  it("serves /attention with permission gating and validates query params", async () => {
    const adminRes = await request(app).get("/dashboard/leadership/attention?category=critical&limit=5");
    expect(adminRes.status).toBe(200);
    expect(mockGetLeadershipAttentionData).toHaveBeenCalledWith(
      expect.objectContaining({ category: "critical", limit: 5, canViewFinance: true }),
    );

    activeMockUser = { userId: 2, defaultRoleId: 20, defaultRole: "Dean" };
    const deanRes = await request(app).get("/dashboard/leadership/attention");
    expect(deanRes.status).toBe(200);
    expect(mockGetLeadershipAttentionData).toHaveBeenCalledWith(
      expect.objectContaining({ canViewFinance: false }),
    );

    const badCategory = await request(app).get("/dashboard/leadership/attention?category=invalid");
    expect(badCategory.status).toBe(400);
  });
});
