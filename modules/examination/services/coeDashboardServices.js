import * as coeDashboardRepository from "../repository/coeDashboardRepository.js";
import * as examinationSessionRepository from "../repository/examinationSessionRepository.js";
import * as examinationSessionServices from "./examinationSessionServices.js";

function toLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function assertSessionIfProvided(examinationSessionId) {
  if (examinationSessionId == null || examinationSessionId === "") {
    return null;
  }
  const parsedId = Number(examinationSessionId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw createHttpError("Invalid examinationSessionId", 400);
  }
  const session = await examinationSessionRepository.getExaminationSessionById(parsedId);
  if (!session) {
    throw createHttpError(`Examination session with ID ${parsedId} not found`, 404);
  }
  return parsedId;
}

/**
 * COE Dashboard - OVERVIEW
 */
export async function getOverview(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const today = toLocalDateKey();

  const metrics = await coeDashboardRepository.getOverviewMetrics({
    examinationSessionId: parsedSessionId,
    today,
  });

  const { baseStats } = metrics;
  const totalStudents =
    baseStats.totalStudents > 0
      ? baseStats.totalStudents
      : metrics.eligibility.total;

  return {
    examinationSessionId: parsedSessionId,
    asOfDate: today,
    sessions: metrics.sessions,
    exams: {
      total: metrics.exams.total,
      today: metrics.exams.today,
      upcoming: metrics.exams.upcoming,
      completed: metrics.exams.completed,
      published: metrics.exams.published,
    },
    students: {
      total: totalStudents,
      eligibility: metrics.eligibility,
    },
    hallTickets: metrics.hallTickets,
    questionPapers: metrics.questionPapers,
    bundles: metrics.bundles,
    answerSheets: {
      total: baseStats.totalAnswerSheets,
      scanned: baseStats.scannedAnswerSheets,
      pendingScan: Math.max(
        0,
        baseStats.totalAnswerSheets - baseStats.scannedAnswerSheets,
      ),
      evaluated: metrics.answerSheets.evaluated,
      pendingEvaluation: Math.max(
        0,
        baseStats.totalAnswerSheets - metrics.answerSheets.evaluated,
      ),
    },
    results: metrics.results,
  };
}

/**
 * COE Dashboard - SESSIONS
 */
export async function getSessions(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
  const rawStatus = query.status || "all";

  const lifecycleValues = new Set(["running", "schedulingEvaluation", "result"]);
  const isLifecycle = lifecycleValues.has(rawStatus);
  const isPublishStatus = rawStatus === "Draft" || rawStatus === "Published";

  const where = {};
  if (query.assessmentTypeId) {
    where.assessmentTypeId = Number(query.assessmentTypeId);
  }
  if (query.executionType) {
    where.executionType = query.executionType;
  }
  if (query.executionProfile) {
    where.executionProfile = query.executionProfile;
  }
  if (isPublishStatus) {
    where.status = rawStatus;
  } else if (query.publishStatus === "Draft" || query.publishStatus === "Published") {
    where.status = query.publishStatus;
  }

  let sessionResult;
  if (isLifecycle || !isPublishStatus) {
    sessionResult = await examinationSessionServices.getExaminationSessions({
      search: query.search,
      status: isLifecycle ? rawStatus : "all",
      assessmentTypeId: query.assessmentTypeId,
      executionType: query.executionType,
      executionProfile: query.executionProfile,
      page,
      limit,
    });
  } else {
    const offset = (page - 1) * limit;
    if (query.search) {
      const searchVal = String(query.search).trim();
      const allScoped = await coeDashboardRepository.findScopedSessions({
        status: where.status,
        assessmentTypeId: query.assessmentTypeId,
        executionType: query.executionType,
        search: searchVal,
      });
      const paged = allScoped.slice(offset, offset + limit);
      const data = await Promise.all(
        paged.map((row) => examinationSessionServices.getExaminationSessionById(row.examinationSessionId)),
      );
      sessionResult = {
        totalRecords: allScoped.length,
        totalPages: Math.ceil(allScoped.length / limit) || 0,
        currentPage: page,
        pageSize: limit,
        data: data.filter(Boolean),
      };
    } else {
      const { count, rows } =
        await examinationSessionRepository.findAndCountExaminationSessions({
          where,
          limit,
          offset,
          lifecycleStatus: undefined,
        });
      const data = await Promise.all(
        rows.map((row) =>
          examinationSessionServices.getExaminationSessionById(
            row.examinationSessionId,
          ),
        ),
      );
      sessionResult = {
        totalRecords: count,
        totalPages: Math.ceil(count / limit) || 0,
        currentPage: page,
        pageSize: limit,
        data: data.filter(Boolean),
      };
    }
  }

  const pageRows = sessionResult.data || [];
  const pageSessionIds = pageRows
    .map((s) => Number(s.examinationSessionId))
    .filter(Boolean);

  const [allSessions, batchMetrics] = await Promise.all([
    coeDashboardRepository.findScopedSessions({}),
    coeDashboardRepository.getSessionBatchMetrics(pageSessionIds),
  ]);

  const today = toLocalDateKey();
  let publishedCount = 0;
  let draftCount = 0;
  let ongoingCount = 0;
  for (const s of allSessions) {
    if (s.status === "Published") publishedCount += 1;
    else draftCount += 1;
    if (s.examStartDate && s.examEndDate && s.examStartDate <= today && today <= s.examEndDate) {
      ongoingCount += 1;
    }
  }

  const enrichedRows = pageRows.map((row) => {
    const sid = Number(row.examinationSessionId);
    const sched = batchMetrics.schedulesBySession.get(sid) || { total: 0, published: 0 };
    const ht = batchMetrics.hallTicketsBySession.get(sid) || { generated: 0, published: 0 };
    const sheets = batchMetrics.answerSheetsBySession.get(sid) || { total: 0, scanned: 0, evaluated: 0 };
    const res = batchMetrics.resultsBySession.get(sid) || { generated: 0, published: 0 };
    const elig = batchMetrics.eligibilityBySession.get(sid) || {
      ready: 0,
      approved: 0,
      review: 0,
      blocked: 0,
      total: 0,
    };

    return {
      ...row,
      metrics: {
        schedules: sched,
        hallTickets: ht,
        answerSheets: sheets,
        results: res,
        eligibility: elig,
      },
    };
  });

  return {
    summary: {
      total: allSessions.length,
      published: publishedCount,
      draft: draftCount,
      ongoing: ongoingCount,
    },
    totalRecords: sessionResult.totalRecords || 0,
    totalPages: sessionResult.totalPages || 0,
    currentPage: sessionResult.currentPage || page,
    pageSize: sessionResult.pageSize || limit,
    rows: enrichedRows,
  };
}

const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };

/**
 * COE Dashboard - CRITICAL_ACTIONS
 */
export async function getCriticalActions(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const severityFilter = String(query.severity || "all").toLowerCase();
  const categoryFilter = String(query.category || "all").toUpperCase();
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const today = toLocalDateKey();
  const upcomingCutoff = addDaysToDateKey(today, 7);
  const urgentCutoff = addDaysToDateKey(today, 3);

  const raw = await coeDashboardRepository.getCriticalActionInputs({
    examinationSessionId: parsedSessionId,
    today,
  });

  const sessionMap = new Map();
  for (const s of raw.sessions) {
    sessionMap.set(Number(s.examinationSessionId), s);
  }

  const roomCapacitiesBySchedule = new Map();
  for (const rc of raw.roomCapacities) {
    const sid = Number(rc.examScheduleId);
    if (!roomCapacitiesBySchedule.has(sid)) roomCapacitiesBySchedule.set(sid, []);
    roomCapacitiesBySchedule.get(sid).push(rc);
  }

  const actions = [];

  // 1. Draft sessions whose exam start date is near or passed
  for (const s of raw.sessions) {
    if (s.status === "Draft") {
      const startDate = s.examStartDate || null;
      const isUrgent = startDate != null && startDate <= upcomingCutoff;
      actions.push({
        id: `DRAFT_SESSION_${s.examinationSessionId}`,
        code: "SESSION_UNPUBLISHED",
        category: "SESSION",
        severity: isUrgent ? "high" : "medium",
        title: `Publish examination session "${s.sessionName}"`,
        description: startDate
          ? `Session is still in Draft with exam start date ${startDate}.`
          : "Session is still in Draft and not published.",
        count: 1,
        dueDate: startDate,
        examinationSessionId: Number(s.examinationSessionId),
        sessionName: s.sessionName,
        meta: { status: s.status },
      });
    }
  }

  // Group schedule-level issues by session
  const noRoomsBySession = new Map();
  const noSeatsBySession = new Map();
  const noInvigBySession = new Map();

  for (const sch of raw.schedules) {
    const esId = Number(sch.examinationSessionId);
    const schId = Number(sch.examScheduleId);
    const caps = roomCapacitiesBySchedule.get(schId) || [];

    if (!caps.length) {
      const entry = noRoomsBySession.get(esId) || { count: 0, earliestDate: null, scheduleIds: [] };
      entry.count += 1;
      entry.scheduleIds.push(schId);
      if (sch.examDate && (!entry.earliestDate || sch.examDate < entry.earliestDate)) {
        entry.earliestDate = sch.examDate;
      }
      noRoomsBySession.set(esId, entry);
      continue;
    }

    let totalSeats = 0;
    let missingInvigRooms = 0;
    for (const rc of caps) {
      totalSeats += raw.seatCountsByCapacityId.get(Number(rc.examScheduleRoomCapacityId)) || 0;
      const key = `${sch.examDate}|${Number(sch.examinationSessionSlotId)}|${Number(rc.classRoomSectionId)}`;
      if (!raw.invigilatorKeys.has(key)) {
        missingInvigRooms += 1;
      }
    }

    if (totalSeats === 0) {
      const entry = noSeatsBySession.get(esId) || { count: 0, earliestDate: null, scheduleIds: [] };
      entry.count += 1;
      entry.scheduleIds.push(schId);
      if (sch.examDate && (!entry.earliestDate || sch.examDate < entry.earliestDate)) {
        entry.earliestDate = sch.examDate;
      }
      noSeatsBySession.set(esId, entry);
    }

    if (missingInvigRooms > 0) {
      const entry = noInvigBySession.get(esId) || { count: 0, earliestDate: null, scheduleIds: [] };
      entry.count += missingInvigRooms;
      entry.scheduleIds.push(schId);
      if (sch.examDate && (!entry.earliestDate || sch.examDate < entry.earliestDate)) {
        entry.earliestDate = sch.examDate;
      }
      noInvigBySession.set(esId, entry);
    }
  }

  for (const [esId, entry] of noRoomsBySession.entries()) {
    const sess = sessionMap.get(esId);
    actions.push({
      id: `MISSING_ROOMS_${esId}`,
      code: "ROOMS_NOT_ALLOCATED",
      category: "SCHEDULING",
      severity: entry.earliestDate && entry.earliestDate <= urgentCutoff ? "high" : "medium",
      title: `${entry.count} scheduled exam(s) need room allocation`,
      description: `Rooms have not been allocated for ${entry.count} exam schedule(s) in ${sess?.sessionName || "session"}.`,
      count: entry.count,
      dueDate: entry.earliestDate,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: { examScheduleIds: entry.scheduleIds },
    });
  }

  for (const [esId, entry] of noSeatsBySession.entries()) {
    const sess = sessionMap.get(esId);
    actions.push({
      id: `MISSING_SEATS_${esId}`,
      code: "SEATS_NOT_ALLOCATED",
      category: "SCHEDULING",
      severity: entry.earliestDate && entry.earliestDate <= urgentCutoff ? "high" : "medium",
      title: `${entry.count} exam(s) pending seat allocation`,
      description: `Rooms are mapped but student seating has not been generated for ${entry.count} exam(s).`,
      count: entry.count,
      dueDate: entry.earliestDate,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: { examScheduleIds: entry.scheduleIds },
    });
  }

  for (const [esId, entry] of noInvigBySession.entries()) {
    const sess = sessionMap.get(esId);
    actions.push({
      id: `MISSING_INVIGILATORS_${esId}`,
      code: "INVIGILATORS_NOT_ASSIGNED",
      category: "OPERATIONS",
      severity: entry.earliestDate && entry.earliestDate <= urgentCutoff ? "high" : "medium",
      title: `${entry.count} room slot(s) missing invigilators`,
      description: `Invigilators have not been assigned for ${entry.count} scheduled exam room(s).`,
      count: entry.count,
      dueDate: entry.earliestDate,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: { examScheduleIds: entry.scheduleIds },
    });
  }

  // Pending question papers grouped by session
  const qpBySession = new Map();
  for (const qp of raw.pendingQuestionPapers) {
    const esId = Number(qp.examSchedule?.examinationSessionId);
    if (!esId) continue;
    const entry = qpBySession.get(esId) || { count: 0, earliestDate: null };
    entry.count += 1;
    const ed = qp.examSchedule?.examDate;
    if (ed && (!entry.earliestDate || ed < entry.earliestDate)) {
      entry.earliestDate = ed;
    }
    qpBySession.set(esId, entry);
  }
  for (const [esId, entry] of qpBySession.entries()) {
    const sess = sessionMap.get(esId);
    actions.push({
      id: `PENDING_QP_${esId}`,
      code: "QUESTION_PAPER_APPROVAL_PENDING",
      category: "QUESTION_PAPER",
      severity: entry.earliestDate && entry.earliestDate <= upcomingCutoff ? "high" : "medium",
      title: `${entry.count} question paper(s) awaiting approval`,
      description: `Question papers in ${sess?.sessionName || "session"} require review or final COE approval.`,
      count: entry.count,
      dueDate: entry.earliestDate,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: {},
    });
  }

  // Unreturned bundles for exams on or before today
  if (raw.unreturnedBundles.length > 0) {
    const overdueBundles = raw.unreturnedBundles.filter((b) => b.examDate < today).length;
    actions.push({
      id: `UNRETURNED_BUNDLES_${parsedSessionId || "ALL"}`,
      code: "MATERIAL_BUNDLES_NOT_RETURNED",
      category: "OPERATIONS",
      severity: overdueBundles > 0 ? "high" : "medium",
      title: `${raw.unreturnedBundles.length} exam room bundle(s) not returned/verified`,
      description: `${raw.unreturnedBundles.length} room material bundle(s) are still pending receipt or verification.`,
      count: raw.unreturnedBundles.length,
      dueDate: today,
      examinationSessionId: parsedSessionId,
      sessionName: parsedSessionId ? sessionMap.get(parsedSessionId)?.sessionName || null : null,
      meta: { overdueCount: overdueBundles },
    });
  }

  // Eligibility review & blocked students
  for (const row of raw.reviewEligibility) {
    const esId = Number(row.examinationSessionId);
    const cnt = Number(row.cnt) || 0;
    if (!cnt) continue;
    const sess = sessionMap.get(esId);
    const isReview = row.status === "REVIEW";
    actions.push({
      id: `ELIGIBILITY_${row.status}_${esId}`,
      code: isReview ? "ELIGIBILITY_REVIEW_PENDING" : "ELIGIBILITY_BLOCKED_STUDENTS",
      category: "ELIGIBILITY",
      severity: isReview ? "medium" : "low",
      title: isReview
        ? `${cnt} student(s) require eligibility review`
        : `${cnt} student(s) currently blocked`,
      description: isReview
        ? `Review pending conditions (attendance/fees/registration) for ${cnt} student(s) in ${sess?.sessionName || "session"}.`
        : `${cnt} student(s) have blocked eligibility status in ${sess?.sessionName || "session"}.`,
      count: cnt,
      dueDate: sess?.hallTicketReleaseDate || sess?.examStartDate || null,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: { eligibilityStatus: row.status },
    });
  }

  // Unpublished hall tickets
  for (const row of raw.unpublishedHallTickets) {
    const esId = Number(row.examinationSessionId);
    const cnt = Number(row.cnt) || 0;
    if (!cnt) continue;
    const sess = sessionMap.get(esId);
    const dueDate = sess?.hallTicketReleaseDate || sess?.examStartDate || null;
    const isHigh = Boolean(dueDate && dueDate <= urgentCutoff);
    actions.push({
      id: `UNPUBLISHED_HALL_TICKETS_${esId}`,
      code: "HALL_TICKETS_UNPUBLISHED",
      category: "HALL_TICKET",
      severity: isHigh ? "high" : "medium",
      title: `${cnt} generated hall ticket(s) pending publication`,
      description: `Hall tickets have been generated for ${cnt} student(s) in ${sess?.sessionName || "session"} but not published yet.`,
      count: cnt,
      dueDate,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: {},
    });
  }

  // Pending answer sheet evaluations
  if (raw.pendingEvaluations.length > 0) {
    const scheduleSessionMap = new Map(
      raw.schedules.map((s) => [Number(s.examScheduleId), Number(s.examinationSessionId)]),
    );
    const evalBySession = new Map();
    for (const sheet of raw.pendingEvaluations) {
      const esId = scheduleSessionMap.get(Number(sheet.examScheduleId));
      if (!esId) continue;
      const entry = evalBySession.get(esId) || { count: 0, overdue: 0, earliestDeadline: null };
      entry.count += 1;
      if (sheet.deadlineDate && sheet.deadlineDate < today) {
        entry.overdue += 1;
      }
      if (sheet.deadlineDate && (!entry.earliestDeadline || sheet.deadlineDate < entry.earliestDeadline)) {
        entry.earliestDeadline = sheet.deadlineDate;
      }
      evalBySession.set(esId, entry);
    }

    for (const [esId, entry] of evalBySession.entries()) {
      const sess = sessionMap.get(esId);
      const isOverdue =
        entry.overdue > 0 ||
        Boolean(sess?.evaluationDeadline && sess.evaluationDeadline < today);
      actions.push({
        id: `PENDING_EVALUATION_${esId}`,
        code: "ANSWER_SHEET_EVALUATION_PENDING",
        category: "EVALUATION",
        severity: isOverdue ? "high" : "medium",
        title: `${entry.count} answer sheet(s) awaiting evaluation`,
        description: isOverdue
          ? `${entry.count} answer sheet(s) have pending evaluation past deadline in ${sess?.sessionName || "session"}.`
          : `${entry.count} scanned answer sheet(s) in ${sess?.sessionName || "session"} are awaiting marks submission.`,
        count: entry.count,
        dueDate: entry.earliestDeadline || sess?.evaluationDeadline || null,
        examinationSessionId: esId,
        sessionName: sess?.sessionName || null,
        meta: { overdueCount: entry.overdue },
      });
    }
  }

  // Unpublished generated results
  for (const row of raw.unpublishedResults) {
    const esId = Number(row.examinationSessionId);
    const cnt = Number(row.cnt) || 0;
    if (!cnt) continue;
    const sess = sessionMap.get(esId);
    const isHigh = Boolean(sess?.resultPublicationDate && sess.resultPublicationDate <= today);
    actions.push({
      id: `UNPUBLISHED_RESULTS_${esId}`,
      code: "RESULTS_PENDING_PUBLICATION",
      category: "RESULT",
      severity: isHigh ? "high" : "medium",
      title: `${cnt} student result(s) ready to publish`,
      description: `${cnt} generated result(s) in ${sess?.sessionName || "session"} have not been published to students yet.`,
      count: cnt,
      dueDate: sess?.resultPublicationDate || null,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: {},
    });
  }

  // Summary across all discovered actions before severity/category filtering
  const summary = {
    total: actions.length,
    high: 0,
    medium: 0,
    low: 0,
    byCategory: {},
  };
  for (const item of actions) {
    if (item.severity === "high") summary.high += 1;
    else if (item.severity === "medium") summary.medium += 1;
    else summary.low += 1;
    summary.byCategory[item.category] = (summary.byCategory[item.category] || 0) + 1;
  }

  let filtered = actions;
  if (severityFilter && severityFilter !== "all") {
    filtered = filtered.filter((a) => a.severity === severityFilter);
  }
  if (categoryFilter && categoryFilter !== "ALL") {
    filtered = filtered.filter((a) => a.category === categoryFilter);
  }

  filtered.sort((a, b) => {
    const sevDiff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
    if (sevDiff !== 0) return sevDiff;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return b.count - a.count;
  });

  return {
    examinationSessionId: parsedSessionId,
    asOfDate: today,
    summary,
    actions: filtered.slice(0, limit),
  };
}

const MILESTONE_DEFINITIONS = [
  { key: "hallTicketReleaseDate", title: "Hall Ticket Release" },
  { key: "seatAllocationDate", title: "Seat Allocation" },
  { key: "examStartDate", title: "Examination Starts" },
  { key: "examEndDate", title: "Examination Ends" },
  { key: "evaluationStartDate", title: "Evaluation Starts" },
  { key: "evaluationDeadline", title: "Evaluation Deadline" },
  { key: "moderationDeadline", title: "Moderation Deadline" },
  { key: "resultPublicationDate", title: "Result Publication" },
];

function resolveTimelineItemStatus(dateKey, today, sessionStatus) {
  if (!dateKey) return "upcoming";
  if (dateKey === today) return "today";
  if (dateKey > today) return "upcoming";
  if (sessionStatus === "Draft") return "overdue";
  return "completed";
}

/**
 * COE Dashboard - TIMELINE
 */
export async function getTimeline(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const startDate = query.startDate || null;
  const endDate = query.endDate || null;
  const typeFilter = String(query.type || "all").toLowerCase();
  const statusFilter = String(query.status || "all").toLowerCase();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const today = toLocalDateKey();

  const { sessions, schedules, seatCountMap } =
    await coeDashboardRepository.getTimelineRecords({
      examinationSessionId: parsedSessionId,
      startDate,
      endDate,
    });

  const sessionMap = new Map();
  for (const s of sessions) {
    sessionMap.set(Number(s.examinationSessionId), s);
  }

  const items = [];

  if (typeFilter === "all" || typeFilter === "milestones") {
    for (const s of sessions) {
      for (const def of MILESTONE_DEFINITIONS) {
        const dt = s[def.key];
        if (!dt) continue;
        if (startDate && dt < startDate) continue;
        if (endDate && dt > endDate) continue;

        items.push({
          id: `MILESTONE_${s.examinationSessionId}_${def.key}`,
          type: "MILESTONE",
          milestoneKey: def.key,
          title: `${def.title} - ${s.sessionName}`,
          date: dt,
          time: null,
          timelineStatus: resolveTimelineItemStatus(dt, today, s.status),
          examinationSessionId: Number(s.examinationSessionId),
          sessionName: s.sessionName,
          sessionStatus: s.status,
        });
      }
    }
  }

  if (typeFilter === "all" || typeFilter === "exams") {
    for (const sch of schedules) {
      const plain = sch.get ? sch.get({ plain: true }) : sch;
      const esId = Number(plain.examinationSessionId);
      const sess = sessionMap.get(esId);
      const rooms = [];
      for (const rc of plain.roomCapacities || []) {
        if (rc.classRoom?.roomNumber) {
          rooms.push(rc.classRoom.roomNumber);
        }
      }

      const tStatus =
        plain.examDate === today
          ? "today"
          : plain.examDate > today
            ? "upcoming"
            : "completed";

      items.push({
        id: `EXAM_${plain.examScheduleId}`,
        type: "EXAM",
        examScheduleId: Number(plain.examScheduleId),
        title: plain.subjectSchedule?.subjectName || "Scheduled Exam",
        subjectCode: plain.subjectSchedule?.subjectCode || null,
        subjectId: plain.subjectId ? Number(plain.subjectId) : null,
        courseId: plain.subjectSchedule?.courseId
          ? Number(plain.subjectSchedule.courseId)
          : null,
        term: plain.term != null ? Number(plain.term) : null,
        date: plain.examDate,
        time: plain.examTime,
        duration: plain.duration,
        examType: plain.type,
        maximumMarks: plain.maximumMarks != null ? Number(plain.maximumMarks) : null,
        published: Boolean(plain.published),
        slot: plain.examinationSessionSlot || null,
        rooms,
        studentCount: seatCountMap.get(Number(plain.examScheduleId)) || 0,
        timelineStatus: tStatus,
        examinationSessionId: esId,
        sessionName: sess?.sessionName || null,
      });
    }
  }

  const summary = {
    total: items.length,
    today: 0,
    upcoming: 0,
    completed: 0,
    overdue: 0,
    examsCount: 0,
    milestonesCount: 0,
  };
  for (const item of items) {
    if (item.timelineStatus === "today") summary.today += 1;
    else if (item.timelineStatus === "upcoming") summary.upcoming += 1;
    else if (item.timelineStatus === "overdue") summary.overdue += 1;
    else summary.completed += 1;

    if (item.type === "EXAM") summary.examsCount += 1;
    else summary.milestonesCount += 1;
  }

  let filtered = items;
  if (statusFilter && statusFilter !== "all") {
    filtered = filtered.filter((i) => i.timelineStatus === statusFilter);
  }

  filtered.sort((a, b) => {
    if (a.date !== b.date) return String(a.date).localeCompare(String(b.date));
    const timeA = a.time || "00:00:00";
    const timeB = b.time || "00:00:00";
    return String(timeA).localeCompare(String(timeB));
  });

  const totalRecords = filtered.length;
  const totalPages = Math.ceil(totalRecords / limit) || 0;
  const offset = (page - 1) * limit;

  return {
    examinationSessionId: parsedSessionId,
    asOfDate: today,
    summary,
    totalRecords,
    totalPages,
    currentPage: page,
    pageSize: limit,
    rows: filtered.slice(offset, offset + limit),
  };
}

/**
 * COE Dashboard - PUBLISH_HISTORY
 */
export async function getPublishHistory(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const publishType = String(query.publishType || "all").toUpperCase();
  const startDate = query.startDate || null;
  const endDate = query.endDate || null;
  const search = query.search ? String(query.search).trim().toLowerCase() : null;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));

  const {
    sessions,
    publishedSessions,
    publishedSchedules,
    publishedHallTickets,
    publishedResults,
    userMap,
  } = await coeDashboardRepository.getPublishHistoryRecords({
    examinationSessionId: parsedSessionId,
    publishType,
    startDate,
    endDate,
  });

  const sessionMap = new Map();
  for (const s of sessions) {
    sessionMap.set(Number(s.examinationSessionId), s);
  }

  const entries = [];

  for (const s of publishedSessions) {
    const publishedTimestamp = s.publishedAt || s.updatedAt;
    if (startDate || endDate) {
      const dateStr = publishedTimestamp ? new Date(publishedTimestamp).toISOString().slice(0, 10) : null;
      if (startDate && (!dateStr || dateStr < startDate)) continue;
      if (endDate && (!dateStr || dateStr > endDate)) continue;
    }

    entries.push({
      id: `SESSION_PUBLISH_${s.examinationSessionId}`,
      publishType: "SESSION",
      title: `Session Published: ${s.sessionName}`,
      examinationSessionId: Number(s.examinationSessionId),
      sessionName: s.sessionName,
      publishedAt: publishedTimestamp,
      publishedBy: s.updatedBy ? userMap.get(Number(s.updatedBy)) || null : null,
      count: 1,
      meta: {
        assessmentType: s.assessmentType || null,
        executionType: s.executionType || null,
      },
    });
  }

  for (const sch of publishedSchedules) {
    const plain = sch.get ? sch.get({ plain: true }) : sch;
    const esId = Number(plain.examinationSessionId);
    const sess = sessionMap.get(esId);
    const subjectName = plain.subjectSchedule?.subjectName || "Exam Schedule";
    const subjectCode = plain.subjectSchedule?.subjectCode || null;

    entries.push({
      id: `SCHEDULE_PUBLISH_${plain.examScheduleId}`,
      publishType: "SCHEDULE",
      title: `Schedule Published: ${subjectName}${subjectCode ? ` (${subjectCode})` : ""}`,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      publishedAt: plain.updatedAt,
      publishedBy: plain.updatedBy ? userMap.get(Number(plain.updatedBy)) || null : null,
      count: 1,
      meta: {
        examScheduleId: Number(plain.examScheduleId),
        examDate: plain.examDate,
        examTime: plain.examTime,
        term: plain.term,
        subjectName,
        subjectCode,
      },
    });
  }

  for (const ht of publishedHallTickets) {
    const esId = Number(ht.examinationSessionId);
    const sess = sessionMap.get(esId);
    const studentCount = Number(ht.studentCount) || 0;
    const tsIso = ht.publishedAt ? new Date(ht.publishedAt).toISOString() : "";

    entries.push({
      id: `HALL_TICKET_PUBLISH_${esId}_${tsIso}`,
      publishType: "HALL_TICKET",
      title: `Hall Tickets Published (${studentCount} student${studentCount === 1 ? "" : "s"})`,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      publishedAt: ht.publishedAt,
      publishedBy: null,
      count: studentCount,
      meta: {
        studentCount,
      },
    });
  }

  for (const res of publishedResults) {
    const esId = Number(res.examinationSessionId);
    const sess = sessionMap.get(esId);
    const studentCount = Number(res.studentCount) || 0;

    entries.push({
      id: `RESULT_PUBLISH_${res.publishBatchId || `${esId}_${res.publishedAt}`}`,
      publishType: "RESULT",
      title: `Results Published (${studentCount} student${studentCount === 1 ? "" : "s"})`,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      publishedAt: res.publishedAt,
      publishedBy: null,
      count: studentCount,
      meta: {
        publishBatchId: res.publishBatchId || null,
        studentCount,
      },
    });
  }

  const summary = {
    total: entries.length,
    byType: {
      SESSION: 0,
      SCHEDULE: 0,
      HALL_TICKET: 0,
      RESULT: 0,
    },
  };
  for (const e of entries) {
    summary.byType[e.publishType] = (summary.byType[e.publishType] || 0) + 1;
  }

  let filtered = entries;
  if (search) {
    filtered = filtered.filter((e) => {
      const hay = [
        e.title,
        e.sessionName,
        e.publishType,
        e.meta?.subjectName,
        e.meta?.subjectCode,
        e.meta?.publishBatchId,
        e.publishedBy?.userName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(search);
    });
  }

  filtered.sort((a, b) => {
    const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
    const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
    return tb - ta;
  });

  const totalRecords = filtered.length;
  const totalPages = Math.ceil(totalRecords / limit) || 0;
  const offset = (page - 1) * limit;

  return {
    examinationSessionId: parsedSessionId,
    summary,
    totalRecords,
    totalPages,
    currentPage: page,
    pageSize: limit,
    rows: filtered.slice(offset, offset + limit),
  };
}

function calcPercentage(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / Number(total)) * 1000) / 10;
}

function healthStatusFromScore(score, hasData = true) {
  if (!hasData) return "NO_DATA";
  if (score >= 80) return "HEALTHY";
  if (score >= 50) return "ATTENTION_NEEDED";
  return "CRITICAL";
}

/**
 * COE Dashboard - OPERATIONAL_HEALTH
 */
export async function getOperationalHealth(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const examDate = query.examDate || null;
  const today = toLocalDateKey();

  const raw = await coeDashboardRepository.getOperationalHealthMetrics({
    examinationSessionId: parsedSessionId,
    examDate,
    today,
  });

  const scheduleMap = new Map(
    raw.schedules.map((s) => [Number(s.examScheduleId), s]),
  );

  // 1. Room Allocation & Seating & Attendance Room Status
  const schedulesWithRoomsSet = new Set();
  const schedulesWithSeatsSet = new Set();
  const roomSlotSet = new Set();
  const roomSlotKeyToDate = new Map();

  let totalCapacity = 0;
  let totalAllocatedSeats = 0;
  let submittedOrVerifiedRooms = 0;
  let inProgressRooms = 0;
  let pendingRooms = 0;

  for (const rc of raw.roomCapacities) {
    const schId = Number(rc.examScheduleId);
    const rcId = Number(rc.examScheduleRoomCapacityId);
    schedulesWithRoomsSet.add(schId);
    totalCapacity += Number(rc.capacity) || 0;

    const seats = raw.seatCountsByCapacityId.get(rcId) || 0;
    totalAllocatedSeats += seats;
    if (seats > 0) {
      schedulesWithSeatsSet.add(schId);
    }

    if (rc.status === "SUBMITTED" || rc.status === "VERIFIED") {
      submittedOrVerifiedRooms += 1;
    } else if (rc.status === "IN_PROGRESS") {
      inProgressRooms += 1;
    } else {
      pendingRooms += 1;
    }

    const sch = scheduleMap.get(schId);
    if (sch?.examDate && sch?.examinationSessionSlotId && rc.classRoomSectionId) {
      const key = `${sch.examDate}|${Number(sch.examinationSessionSlotId)}|${Number(rc.classRoomSectionId)}`;
      roomSlotSet.add(key);
      roomSlotKeyToDate.set(key, sch.examDate);
    }
  }

  const totalSchedules = raw.schedules.length;
  const totalRoomSlots = roomSlotSet.size;

  let coveredRoomSlots = 0;
  for (const key of roomSlotSet) {
    if (raw.invigilatorKeys.has(key)) {
      coveredRoomSlots += 1;
    }
  }

  // 2. Material Bundles
  let preparing = 0;
  let ready = 0;
  let issued = 0;
  let received = 0;
  let verified = 0;
  let closed = 0;
  const readyBundleRoomSlots = new Set();

  for (const b of raw.bundles) {
    if (b.status === "PREPARING") preparing += 1;
    else if (b.status === "READY") ready += 1;
    else if (b.status === "ISSUED") issued += 1;
    else if (b.status === "RECEIVED") received += 1;
    else if (b.status === "VERIFIED") verified += 1;
    else if (b.status === "CLOSED") closed += 1;

    if (["READY", "ISSUED", "RECEIVED", "VERIFIED", "CLOSED"].includes(b.status)) {
      const key = `${b.examDate}|${Number(b.examinationSessionSlotId)}|${Number(b.classRoomSectionId)}`;
      readyBundleRoomSlots.add(key);
    }
  }

  let coveredBundleSlots = 0;
  for (const key of roomSlotSet) {
    if (readyBundleRoomSlots.has(key)) {
      coveredBundleSlots += 1;
    }
  }

  // 3. Question Papers
  let qpApproved = 0;
  let qpFinalApproved = 0;
  let qpPending = 0;
  let qpRejected = 0;
  for (const qp of raw.questionPapers) {
    if (qp.status === "Approved") qpApproved += 1;
    else if (qp.status === "Rejected") qpRejected += 1;
    else qpPending += 1;
    if (qp.finalApproval === "Approved") qpFinalApproved += 1;
  }

  // 4. Eligibility & Hall Tickets
  const elig = { ready: 0, approved: 0, review: 0, blocked: 0, total: 0 };
  for (const row of raw.eligibilityRows) {
    const cnt = Number(row.cnt) || 0;
    elig.total += cnt;
    if (row.status === "READY") elig.ready += cnt;
    else if (row.status === "APPROVED") elig.approved += cnt;
    else if (row.status === "REVIEW") elig.review += cnt;
    else if (row.status === "BLOCKED") elig.blocked += cnt;
  }

  let htGenerated = 0;
  let htPublished = 0;
  let htBlocked = 0;
  for (const ht of raw.hallTickets) {
    htGenerated += 1;
    if (ht.isBlocked) htBlocked += 1;
    else if (ht.isPublished) htPublished += 1;
  }

  // 5. Attendance
  const studentAttendance = { present: 0, absent: 0, pending: 0, total: 0 };
  for (const row of raw.attendanceRows) {
    const cnt = Number(row.cnt) || 0;
    studentAttendance.total += cnt;
    if (row.attendanceStatus === "PRESENT") studentAttendance.present += cnt;
    else if (row.attendanceStatus === "ABSENT") studentAttendance.absent += cnt;
    else studentAttendance.pending += cnt;
  }

  // 6. Evaluation (Answer Sheets)
  const sheetRow = raw.answerSheetRows[0] || {};
  const totalAnswerSheets = Number(sheetRow.total) || 0;
  const scannedAnswerSheets = Number(sheetRow.scanned) || 0;
  const evaluatedAnswerSheets = Number(sheetRow.evaluated) || 0;
  const overdueEvaluation = Number(sheetRow.overduePending) || 0;

  // 7. Results
  const resRow = raw.resultRows[0] || {};
  const resultsGenerated = Number(resRow.generated) || 0;
  const resultsPublished = Number(resRow.published) || 0;

  // Compute pillar scores
  const roomScore = calcPercentage(schedulesWithRoomsSet.size, totalSchedules);
  const seatScore = calcPercentage(schedulesWithSeatsSet.size, totalSchedules);
  const invigScore = calcPercentage(coveredRoomSlots, totalRoomSlots);
  const bundleDenominator = totalRoomSlots > 0 ? totalRoomSlots : raw.bundles.length;
  const bundleNumerator =
    totalRoomSlots > 0 ? coveredBundleSlots : ready + issued + received + verified + closed;
  const bundleScore = calcPercentage(bundleNumerator, bundleDenominator);
  const qpTotal = raw.questionPapers.length;
  const qpScore = calcPercentage(qpFinalApproved || qpApproved, qpTotal);
  const eligibleTarget = elig.ready + elig.approved;
  const htDenominator = eligibleTarget > 0 ? eligibleTarget : htGenerated;
  const htScore = calcPercentage(htPublished, htDenominator);
  const attendanceDenominator = raw.roomCapacities.length;
  const attendanceScore = calcPercentage(
    submittedOrVerifiedRooms,
    attendanceDenominator,
  );
  const evalScore = calcPercentage(evaluatedAnswerSheets, totalAnswerSheets);
  const resultScore = calcPercentage(resultsPublished, resultsGenerated);

  const pillars = {
    roomAllocation: {
      score: roomScore,
      status: healthStatusFromScore(roomScore, totalSchedules > 0),
      totalSchedules,
      schedulesWithRooms: schedulesWithRoomsSet.size,
      totalRoomsAllocated: raw.roomCapacities.length,
      totalCapacity,
    },
    seatAllocation: {
      score: seatScore,
      status: healthStatusFromScore(seatScore, totalSchedules > 0),
      totalSchedules,
      schedulesWithSeats: schedulesWithSeatsSet.size,
      totalAllocatedSeats,
      seatUtilizationPercentage: calcPercentage(totalAllocatedSeats, totalCapacity),
    },
    invigilation: {
      score: invigScore,
      status: healthStatusFromScore(invigScore, totalRoomSlots > 0),
      totalRoomSlots,
      coveredRoomSlots,
      missingRoomSlots: Math.max(0, totalRoomSlots - coveredRoomSlots),
    },
    materialBundles: {
      score: bundleScore,
      status: healthStatusFromScore(bundleScore, bundleDenominator > 0),
      totalBundles: raw.bundles.length,
      preparing,
      ready,
      issued,
      received,
      verified,
      closed,
      returnedOrVerified: received + verified + closed,
    },
    questionPapers: {
      score: qpScore,
      status: healthStatusFromScore(qpScore, qpTotal > 0),
      total: qpTotal,
      approved: qpApproved,
      finalApproved: qpFinalApproved,
      pending: qpPending,
      rejected: qpRejected,
    },
    hallTickets: {
      score: htScore,
      status: healthStatusFromScore(htScore, htDenominator > 0),
      generated: htGenerated,
      published: htPublished,
      blocked: htBlocked,
      pendingPublish: Math.max(0, htGenerated - htPublished - htBlocked),
      eligibleStudents: eligibleTarget,
    },
    attendance: {
      score: attendanceScore,
      status: healthStatusFromScore(attendanceScore, attendanceDenominator > 0),
      totalRooms: attendanceDenominator,
      submittedOrVerifiedRooms,
      inProgressRooms,
      pendingRooms,
      studentAttendance,
    },
    evaluation: {
      score: evalScore,
      status: healthStatusFromScore(evalScore, totalAnswerSheets > 0),
      totalAnswerSheets,
      scanned: scannedAnswerSheets,
      evaluated: evaluatedAnswerSheets,
      pendingEvaluation: Math.max(0, totalAnswerSheets - evaluatedAnswerSheets),
      overdueEvaluation,
      scanPercentage: calcPercentage(scannedAnswerSheets, totalAnswerSheets),
      evaluationPercentage: evalScore,
    },
    results: {
      score: resultScore,
      status: healthStatusFromScore(resultScore, resultsGenerated > 0),
      generated: resultsGenerated,
      published: resultsPublished,
      pendingPublish: Math.max(0, resultsGenerated - resultsPublished),
    },
  };

  const activePillars = Object.values(pillars).filter((p) => p.status !== "NO_DATA");
  const overallScore = activePillars.length
    ? Math.round(
        (activePillars.reduce((acc, p) => acc + p.score, 0) / activePillars.length) * 10,
      ) / 10
    : 0;

  return {
    examinationSessionId: parsedSessionId,
    examDate,
    asOfDate: today,
    overall: {
      score: overallScore,
      status: healthStatusFromScore(overallScore, activePillars.length > 0),
      activePillarsCount: activePillars.length,
    },
    pillars,
  };
}
