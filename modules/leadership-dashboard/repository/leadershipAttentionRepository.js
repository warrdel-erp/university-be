import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { formatQueryDate, parseLocalDateOnly } from "../../../utility/helper.js";
import { toMoneyNumber } from "../../../utility/decimalMoney.js";
import { ayScopeOptions, roundPercent } from "../utils/leadershipHelpers.js";
import { EXAM_SCHEDULE_ACTIVE_STATUSES } from "../../../constant.js";

const UNRESOLVED_TICKET_STATUSES = ["OPEN", "ASSIGNED", "IN_PROGRESS", "ESCALATED"];
const PENDING_BILLING_STATUSES = ["pending", "scheduled", "published"];

/**
 * Computes day difference (laterDate - earlierDate) in whole days for YYYY-MM-DD strings.
 */
function diffDays(laterDateStr, earlierDateStr) {
  if (!laterDateStr || !earlierDateStr) return 0;
  const later = parseLocalDateOnly(laterDateStr).getTime();
  const earlier = parseLocalDateOnly(earlierDateStr).getTime();
  return Math.round((later - earlier) / 86400000);
}

/**
 * 1. Infrastructure — Raised AMC service tickets grouped by priority stage (LOW, MEDIUM, HIGH, CRITICAL).
 */
async function getInfrastructureTicketsAttention({ campusId }) {
  const tickets = await scoped(model.amcServiceTicketModel).findAll({
    where: { status: { [Op.in]: UNRESOLVED_TICKET_STATUSES } },
    attributes: [
      "serviceTicketId",
      "ticketNumber",
      "issue",
      "issueType",
      "priority",
      "status",
      "downtimeStartedAt",
    ],
    include: [
      {
        model: model.assetModel,
        as: "ticketAsset",
        attributes: ["assetId", "name", "code", "campusId"],
        required: campusId != null,
        ...(campusId != null ? { where: { campusId } } : {}),
      },
      {
        model: model.assetCategoryModel,
        as: "ticketAssetCategory",
        attributes: ["assetCategoryId", "name"],
        required: false,
      },
    ],
    order: [["downtimeStartedAt", "DESC"]],
    raw: true,
  });

  const priorityStageCounts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  const statusCounts = { OPEN: 0, ASSIGNED: 0, IN_PROGRESS: 0, ESCALATED: 0 };

  for (const t of tickets) {
    if (t.priority && priorityStageCounts[t.priority] !== undefined) {
      priorityStageCounts[t.priority] += 1;
    }
    if (t.status && statusCounts[t.status] !== undefined) {
      statusCounts[t.status] += 1;
    }
  }

  const priorityRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  const sorted = tickets
    .slice()
    .sort((a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9));

  const topTicket = sorted[0] || null;
  const urgentCount = priorityStageCounts.CRITICAL + priorityStageCounts.HIGH;

  return {
    key: "infrastructure_tickets",
    category: "Critical Exceptions",
    categoryKey: "critical",
    domain: "Infrastructure",
    title: topTicket ? topTicket.issue : "Infrastructure service tickets",
    subtitle: tickets.length
      ? `Infrastructure · ${priorityStageCounts.CRITICAL} critical · ${priorityStageCounts.HIGH} high · ${priorityStageCounts.MEDIUM} medium · ${priorityStageCounts.LOW} low`
      : "Infrastructure · No open tickets",
    count: tickets.length,
    urgentCount,
    priorityStageCounts,
    statusCounts,
    details: {
      priorityStageCounts,
      statusCounts,
      tickets: sorted.slice(0, 10).map((t) => ({
        serviceTicketId: Number(t.serviceTicketId),
        ticketNumber: t.ticketNumber,
        issue: t.issue,
        issueType: t.issueType,
        priority: t.priority,
        status: t.status,
        assetName: t["ticketAsset.name"] || null,
        categoryName: t["ticketAssetCategory.name"] || null,
        downtimeStartedAt: t.downtimeStartedAt,
      })),
    },
  };
}

/**
 * Resolves the lifecycle stage/position of an examination session from its dates and progress counts.
 */
function resolveExamSessionStage({
  session,
  todayStr,
  schedulesCount,
  hallTicketsCount,
  generatedResultsCount,
  publishedResultsCount,
}) {
  if (session.status === "Draft") {
    return { stage: "Exam Planning (Draft)", isOverdue: false, daysOverdue: 0 };
  }

  if (schedulesCount === 0) {
    return { stage: "Exam Planning (Schedules Pending)", isOverdue: false, daysOverdue: 0 };
  }

  const hasPublishedAll =
    publishedResultsCount > 0 && publishedResultsCount >= generatedResultsCount;
  if (hasPublishedAll) {
    return { stage: "Results Published", isOverdue: false, daysOverdue: 0 };
  }

  const pubDate = session.resultPublicationDate
    ? formatQueryDate(session.resultPublicationDate)
    : null;
  if (pubDate && todayStr > pubDate) {
    return {
      stage: "Result Publication Overdue",
      isOverdue: true,
      daysOverdue: diffDays(todayStr, pubDate),
    };
  }

  const startDate = session.examStartDate ? formatQueryDate(session.examStartDate) : null;
  const endDate = session.examEndDate ? formatQueryDate(session.examEndDate) : null;
  const evalStart = session.evaluationStartDate ? formatQueryDate(session.evaluationStartDate) : null;
  const evalDeadline = session.evaluationDeadline ? formatQueryDate(session.evaluationDeadline) : null;
  const modDeadline = session.moderationDeadline ? formatQueryDate(session.moderationDeadline) : null;

  if (startDate && todayStr < startDate) {
    return {
      stage: hallTicketsCount > 0 ? "Exam Planning (Hall Tickets Ready)" : "Exam Planning (Scheduled)",
      isOverdue: false,
      daysOverdue: 0,
    };
  }

  if (startDate && endDate && todayStr >= startDate && todayStr <= endDate) {
    return { stage: "Examinations In Progress", isOverdue: false, daysOverdue: 0 };
  }

  if (modDeadline && todayStr <= modDeadline && (!evalDeadline || todayStr > evalDeadline)) {
    return { stage: "Moderation Stage", isOverdue: false, daysOverdue: 0 };
  }

  if ((evalStart && todayStr >= evalStart) || (endDate && todayStr > endDate)) {
    return {
      stage: generatedResultsCount > 0 ? "Result Ready For Publication" : "Evaluation Stage",
      isOverdue: false,
      daysOverdue: 0,
    };
  }

  return { stage: "Exam Planning", isOverdue: false, daysOverdue: 0 };
}

/**
 * 2. Examination — Overdue result publications and current examination session lifecycle stages.
 */
async function getExaminationAttention({ todayStr }) {
  const sessions = await scoped(model.examinationSessionModel).findAll({
    attributes: [
      "examinationSessionId",
      "sessionName",
      "status",
      "examStartDate",
      "examEndDate",
      "hallTicketReleaseDate",
      "seatAllocationDate",
      "evaluationStartDate",
      "evaluationDeadline",
      "moderationDeadline",
      "resultPublicationDate",
      "publishedAt",
    ],
    order: [
      ["examStartDate", "DESC"],
      ["examinationSessionId", "DESC"],
    ],
    raw: true,
  });

  if (sessions.length === 0) {
    return {
      key: "examination_status",
      category: "Overdue Obligations",
      categoryKey: "overdue",
      domain: "Examination",
      title: "Examination session status",
      subtitle: "Examination · No examination sessions created",
      count: 0,
      overdueCount: 0,
      details: { overdueCount: 0, activeSessionsCount: 0, sessions: [] },
    };
  }

  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));

  const [scheduleCounts, hallTicketCounts, resultCounts] = await Promise.all([
    scoped(model.examScheduleModel).findAll({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      },
      attributes: [
        "examinationSessionId",
        [fn("COUNT", col("exam_schedule_id")), "scheduleCount"],
      ],
      group: ["examinationSessionId"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: [
        "examinationSessionId",
        [fn("COUNT", col("id")), "hallTicketCount"],
      ],
      group: ["examinationSessionId"],
      raw: true,
    }),
    scoped(model.studentResultModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: ["examinationSessionId", "resultStatus"],
      raw: true,
    }),
  ]);

  const scheduleMap = new Map(
    scheduleCounts.map((r) => [Number(r.examinationSessionId), Number(r.scheduleCount)]),
  );
  const hallTicketMap = new Map(
    hallTicketCounts.map((r) => [Number(r.examinationSessionId), Number(r.hallTicketCount)]),
  );

  const generatedMap = new Map();
  const publishedMap = new Map();
  for (const r of resultCounts) {
    const sid = Number(r.examinationSessionId);
    generatedMap.set(sid, (generatedMap.get(sid) || 0) + 1);
    if (String(r.resultStatus || "").toLowerCase() === "published") {
      publishedMap.set(sid, (publishedMap.get(sid) || 0) + 1);
    }
  }

  const enrichedSessions = sessions.map((session) => {
    const sid = Number(session.examinationSessionId);
    const schedulesCount = scheduleMap.get(sid) || 0;
    const hallTicketsCount = hallTicketMap.get(sid) || 0;
    const generatedResultsCount = generatedMap.get(sid) || 0;
    const publishedResultsCount = publishedMap.get(sid) || 0;

    const stageInfo = resolveExamSessionStage({
      session,
      todayStr,
      schedulesCount,
      hallTicketsCount,
      generatedResultsCount,
      publishedResultsCount,
    });

    return {
      examinationSessionId: sid,
      sessionName: session.sessionName,
      status: session.status,
      stage: stageInfo.stage,
      isOverdue: stageInfo.isOverdue,
      daysOverdue: stageInfo.daysOverdue,
      schedulesCount,
      hallTicketsCount,
      generatedResultsCount,
      publishedResultsCount,
      examStartDate: session.examStartDate,
      examEndDate: session.examEndDate,
      evaluationDeadline: session.evaluationDeadline,
      moderationDeadline: session.moderationDeadline,
      resultPublicationDate: session.resultPublicationDate,
    };
  });

  const overdueSessions = enrichedSessions
    .filter((s) => s.isOverdue)
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  const inProgressOrPlanning = enrichedSessions.filter(
    (s) => s.stage !== "Results Published",
  );

  const leadSession = overdueSessions[0] || inProgressOrPlanning[0] || enrichedSessions[0];
  const hasOverdue = overdueSessions.length > 0;

  return {
    key: "examination_status",
    category: hasOverdue ? "Overdue Obligations" : "Pending Decisions",
    categoryKey: hasOverdue ? "overdue" : "pending",
    domain: "Examination",
    title: hasOverdue
      ? "Result publication overdue"
      : `${leadSession.sessionName} · ${leadSession.stage}`,
    subtitle: hasOverdue
      ? `Examination · ${leadSession.daysOverdue} days overdue (${leadSession.sessionName})`
      : `Examination · ${leadSession.stage} · Status: ${leadSession.status}`,
    count: hasOverdue ? overdueSessions.length : inProgressOrPlanning.length,
    overdueCount: overdueSessions.length,
    details: {
      overdueCount: overdueSessions.length,
      activeSessionsCount: inProgressOrPlanning.length,
      sessions: (hasOverdue ? overdueSessions : inProgressOrPlanning).slice(0, 10),
    },
  };
}

/**
 * 3. Finance — Pending billing schedules & ungenerated/overdue fee invoices.
 */
async function getFinanceBillingAttention({ campusId, academicYearId, todayStr }) {
  const [pendingSchedules, ungeneratedInvoices, overdueInvoices] = await Promise.all([
    scoped(model.billingScheduleItemsModel).findAll({
      where: { status: { [Op.in]: PENDING_BILLING_STATUSES } },
      attributes: ["billingScheduleItemId", "name", "amount", "plannedDate", "status"],
      include: [
        {
          model: model.feePlanItemModel,
          as: "feePlanItem",
          attributes: ["feePlanItemId", "name"],
          required: academicYearId != null,
          ...(academicYearId != null
            ? {
                include: [
                  {
                    model: model.batchModel,
                    as: "batch",
                    attributes: ["batchId"],
                    required: true,
                    include: [
                      {
                        model: model.sessionModel,
                        as: "session",
                        attributes: ["sessionId", "academicYearId"],
                        required: true,
                        where: { academicYearId },
                      },
                    ],
                  },
                ],
              }
            : {}),
        },
      ],
      order: [["plannedDate", "ASC"]],
      raw: true,
    }),
    scoped(model.studentFeeInvoiceModel).count({
      where: { status: "non_generated" },
      include:
        campusId != null
          ? [
              {
                model: model.studentModel,
                as: "studentFeeInvoiceStudent",
                attributes: [],
                required: true,
                where: { campusId },
              },
            ]
          : [],
    }),
    scoped(model.studentFeeInvoiceModel).count({
      where: {
        status: "generated",
        paymentStatus: { [Op.in]: ["unpaid", "partial"] },
        dueDate: { [Op.lt]: todayStr },
      },
      include:
        campusId != null
          ? [
              {
                model: model.studentModel,
                as: "studentFeeInvoiceStudent",
                attributes: [],
                required: true,
                where: { campusId },
              },
            ]
          : [],
    }),
  ]);

  const overdueSchedulesCount = pendingSchedules.filter(
    (item) => item.plannedDate && formatQueryDate(item.plannedDate) <= todayStr,
  ).length;
  const totalCount = pendingSchedules.length + ungeneratedInvoices;

  return {
    key: "finance_billing",
    category: "Pending Decisions",
    categoryKey: "pending",
    domain: "Finance",
    title: "Pending billing runs & fee requests",
    subtitle: `Finance · ${pendingSchedules.length} pending billing schedules · ${ungeneratedInvoices} ungenerated invoices`,
    count: totalCount,
    details: {
      pendingBillingCount: pendingSchedules.length,
      overdueBillingCount: overdueSchedulesCount,
      nonGeneratedInvoicesCount: ungeneratedInvoices,
      overdueInvoicesCount: overdueInvoices,
      pendingBillingItems: pendingSchedules.slice(0, 10).map((item) => ({
        billingScheduleItemId: Number(item.billingScheduleItemId),
        name: item.name || item["feePlanItem.name"] || "Billing Schedule",
        amount: toMoneyNumber(item.amount ?? 0),
        plannedDate: item.plannedDate,
        status: item.status,
      })),
    },
  };
}

/**
 * 4. Academics — Teachers & courses behind their planned lecture schedules (lecture_window vs completed topics).
 */
async function getAcademicsBehindScheduleAttention({ campusId, academicYearId, todayStr }) {
  const windows = await scoped(model.lectureWindowModel, ayScopeOptions(academicYearId)).findAll({
    where: {
      ...(academicYearId != null ? { academicYearId } : {}),
      startDate: { [Op.lte]: todayStr },
    },
    attributes: [
      "lectureWindowId",
      "userId",
      "subjectId",
      "academicYearId",
      "name",
      "startDate",
      "endDate",
    ],
    include: [
      {
        model: model.employeeModel,
        as: "lectureWindowEmployee",
        attributes: ["employeeId", "employeeName", "campusId"],
        required: campusId != null,
        ...(campusId != null ? { where: { campusId } } : {}),
      },
      {
        model: model.subjectModel,
        as: "lectureWindowSubject",
        attributes: ["subjectId", "subjectName", "courseId"],
        required: false,
        include: [
          {
            model: model.courseModel,
            as: "course",
            attributes: ["courseId", "courseName"],
            required: false,
          },
        ],
      },
    ],
    order: [["endDate", "ASC"]],
    raw: true,
  });

  if (windows.length === 0) {
    return {
      key: "academics_behind_schedule",
      category: "Critical Exceptions",
      categoryKey: "critical",
      domain: "Academics",
      title: "Courses behind teaching schedule",
      subtitle: "Academics · 0 courses · 0 teachers",
      count: 0,
      details: {
        behindCoursesCount: 0,
        behindTeachersCount: 0,
        behindWindowsCount: 0,
        behindSchedules: [],
      },
    };
  }

  const windowIds = windows.map((w) => Number(w.lectureWindowId));

  const [lessons, completedMappings] = await Promise.all([
    scoped(model.lessonModel, ayScopeOptions(academicYearId)).findAll({
      where: { lectureWindowId: { [Op.in]: windowIds } },
      attributes: ["lessonId", "lectureWindowId"],
      include: [
        {
          model: model.topicModel,
          as: "topicSession",
          attributes: ["topicId"],
          required: false,
        },
      ],
      raw: true,
    }),
    scoped(model.lessonMappingModel).findAll({
      where: { completeDate: { [Op.ne]: null } },
      attributes: ["topicId", "completeDate"],
      raw: true,
    }),
  ]);

  const completedTopicIds = new Set(completedMappings.map((m) => Number(m.topicId)));
  const topicsByWindow = new Map();

  for (const row of lessons) {
    const wId = Number(row.lectureWindowId);
    const topicId = row["topicSession.topicId"];
    if (!topicsByWindow.has(wId)) topicsByWindow.set(wId, new Set());
    if (topicId != null) topicsByWindow.get(wId).add(Number(topicId));
  }

  const behindTeachers = new Set();
  const behindCourses = new Set();
  const behindSchedules = [];

  for (const w of windows) {
    const wId = Number(w.lectureWindowId);
    const topicSet = topicsByWindow.get(wId);
    const plannedTopics = topicSet ? topicSet.size : 0;
    if (plannedTopics === 0) continue;

    let completedTopics = 0;
    for (const tid of topicSet) {
      if (completedTopicIds.has(tid)) completedTopics += 1;
    }

    const startStr = formatQueryDate(w.startDate);
    const endStr = formatQueryDate(w.endDate);
    const totalDays = Math.max(1, diffDays(endStr, startStr));
    const elapsedDays = Math.max(0, Math.min(totalDays, diffDays(todayStr, startStr)));

    const actualPct = roundPercent(completedTopics, plannedTopics) ?? 0;
    const expectedPct = todayStr > endStr ? 100 : roundPercent(elapsedDays, totalDays) ?? 0;

    const isBehind =
      (todayStr > endStr && completedTopics < plannedTopics) ||
      actualPct + 10 < expectedPct;

    if (!isBehind) continue;

    if (w.userId != null) behindTeachers.add(Number(w.userId));
    const courseId = w["lectureWindowSubject.course.courseId"] ?? w["lectureWindowSubject.courseId"];
    if (courseId != null) behindCourses.add(Number(courseId));

    behindSchedules.push({
      lectureWindowId: wId,
      windowName: w.name || "Planned Schedule",
      teacherUserId: w.userId != null ? Number(w.userId) : null,
      teacherName: w["lectureWindowEmployee.employeeName"] || "Assigned Faculty",
      subjectName: w["lectureWindowSubject.subjectName"] || null,
      courseId: courseId != null ? Number(courseId) : null,
      courseName: w["lectureWindowSubject.course.courseName"] || null,
      startDate: startStr,
      endDate: endStr,
      plannedTopics,
      completedTopics,
      actualPct,
      expectedPct,
    });
  }

  const behindCoursesCount = behindCourses.size || behindSchedules.length;
  const behindTeachersCount = behindTeachers.size;

  return {
    key: "academics_behind_schedule",
    category: "Critical Exceptions",
    categoryKey: "critical",
    domain: "Academics",
    title: "Courses behind teaching schedule",
    subtitle: `Academics · ${behindCoursesCount} courses · ${behindTeachersCount} teachers behind schedule`,
    count: behindCoursesCount,
    details: {
      behindCoursesCount,
      behindTeachersCount,
      behindWindowsCount: behindSchedules.length,
      behindSchedules: behindSchedules.slice(0, 10),
    },
  };
}

/**
 * 5. Administration — Pending leave approvals from leave_requests and approval_requests.
 */
async function getPendingLeaveApprovalsAttention({ campusId }) {
  const pendingLeaves = await scoped(model.leaveRequestModel, {
    scopeConfig: { university: true, institute: true },
  }).findAll({
    where: {
      status: "pending",
      ...(campusId != null ? { campusId } : {}),
    },
    attributes: ["requestId", "userId", "departmentId", "startDate", "endDate", "totalDays", "reason", "createdAt"],
    include: [
      {
        model: model.userModel,
        as: "user",
        attributes: ["userId", "userName"],
        required: false,
      },
      {
        model: model.departmentModel,
        as: "department",
        attributes: ["departmentId", "departmentName"],
        required: false,
      },
    ],
    order: [["createdAt", "ASC"]],
    raw: true,
  });

  const leaveIds = pendingLeaves.map((l) => Number(l.requestId));
  const pendingSteps =
    leaveIds.length > 0
      ? await scoped(model.approvalRequestModel).findAll({
          where: {
            approvalFor: "leave",
            resourceId: { [Op.in]: leaveIds },
            status: "pending",
          },
          attributes: ["resourceId", "level"],
          raw: true,
        })
      : [];

  const levelByLeaveId = new Map();
  for (const step of pendingSteps) {
    const rid = Number(step.resourceId);
    const existing = levelByLeaveId.get(rid);
    if (existing == null || Number(step.level) < existing) {
      levelByLeaveId.set(rid, Number(step.level));
    }
  }

  return {
    key: "admin_leave_approvals",
    category: "Pending Decisions",
    categoryKey: "pending",
    domain: "Administration",
    title: "Pending leave approvals",
    subtitle: `Administration · ${pendingLeaves.length} pending leave requests`,
    count: pendingLeaves.length,
    details: {
      pendingLeaveCount: pendingLeaves.length,
      requests: pendingLeaves.slice(0, 10).map((lr) => ({
        requestId: Number(lr.requestId),
        userId: Number(lr.userId),
        applicantName: lr["user.userName"] || "Employee",
        departmentName: lr["department.departmentName"] || null,
        startDate: lr.startDate,
        endDate: lr.endDate,
        totalDays: Number(lr.totalDays),
        reason: lr.reason || null,
        currentLevel: levelByLeaveId.get(Number(lr.requestId)) ?? 1,
      })),
    },
  };
}

/**
 * Fetches Requiring Attention counters and prioritized items across the 5 dashboard domains.
 */
export async function getLeadershipAttentionData({
  campusId,
  academicYearId,
  date,
  category = "all",
  limit = 5,
  canViewFinance = false,
} = {}) {
  const todayStr = formatQueryDate(date);

  const [infraGroup, examGroup, financeGroup, academicsGroup, adminLeaveGroup] =
    await Promise.all([
      getInfrastructureTicketsAttention({ campusId }),
      getExaminationAttention({ todayStr }),
      canViewFinance
        ? getFinanceBillingAttention({ campusId, academicYearId, todayStr })
        : Promise.resolve(null),
      getAcademicsBehindScheduleAttention({ campusId, academicYearId, todayStr }),
      getPendingLeaveApprovalsAttention({ campusId }),
    ]);

  const allGroups = [
    infraGroup,
    examGroup,
    financeGroup,
    academicsGroup,
    adminLeaveGroup,
  ].filter(Boolean);

  const counters = {
    criticalExceptions: 0,
    overdueObligations: 0,
    pendingDecisions: 0,
  };

  for (const group of allGroups) {
    if (group.categoryKey === "critical") {
      counters.criticalExceptions += Number(group.count || 0);
    } else if (group.categoryKey === "overdue") {
      counters.overdueObligations += Number(group.count || 0);
    } else if (group.categoryKey === "pending") {
      counters.pendingDecisions += Number(group.count || 0);
    }
  }

  const activeGroups = allGroups.filter(
    (g) => g.count > 0 || (g.key === "examination_status" && g.details.sessions.length > 0),
  );

  const filteredGroups =
    category === "all"
      ? activeGroups
      : activeGroups.filter((g) => g.categoryKey === category);

  return {
    date: todayStr,
    filter: category,
    counters,
    totalGroups: filteredGroups.length,
    items: filteredGroups.slice(0, limit),
    summaryByDomain: allGroups,
  };
}
