import { Op } from "sequelize";
import * as coeDashboardRepository from "../repository/coeDashboardRepository.js";
import * as examinationSessionRepository from "../repository/examinationSessionRepository.js";
import * as examinationSessionServices from "./examinationSessionServices.js";

const LIFECYCLE_STATUSES = new Set(["running", "schedulingEvaluation", "result"]);
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };
const MILESTONES = [
  { key: "hallTicketReleaseDate", title: "Hall Ticket Release" },
  { key: "seatAllocationDate", title: "Seat Allocation" },
  { key: "examStartDate", title: "Examination Starts" },
  { key: "examEndDate", title: "Examination Ends" },
  { key: "evaluationStartDate", title: "Evaluation Starts" },
  { key: "evaluationDeadline", title: "Evaluation Deadline" },
  { key: "moderationDeadline", title: "Moderation Deadline" },
  { key: "resultPublicationDate", title: "Result Publication" },
];

const toPlain = (row) => (row?.get ? row.get({ plain: true }) : row);
const calcPct = (part, total) => (total ? Math.round((Number(part) / Number(total)) * 1000) / 10 : 0);
const healthStatus = (score, hasData = true) =>
  !hasData ? "NO_DATA" : score >= 80 ? "HEALTHY" : score >= 50 ? "ATTENTION_NEEDED" : "CRITICAL";

function toLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function assertSessionIfProvided(examinationSessionId) {
  if (examinationSessionId == null || examinationSessionId === "") return null;
  const parsedId = Number(examinationSessionId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) throw createHttpError("Invalid examinationSessionId", 400);

  const session = await examinationSessionRepository.getExaminationSessionById(parsedId);
  if (!session) throw createHttpError(`Examination session with ID ${parsedId} not found`, 404);
  return parsedId;
}

function accumulateBucket(map, sessionId, date, scheduleId, increment = 1) {
  if (!sessionId) return;
  const entry = map.get(sessionId) || { count: 0, earliestDate: null, scheduleIds: [] };
  entry.count += increment;
  if (scheduleId != null) entry.scheduleIds.push(scheduleId);
  if (date && (!entry.earliestDate || date < entry.earliestDate)) entry.earliestDate = date;
  map.set(sessionId, entry);
}

export async function getOverview(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const today = toLocalDateKey();
  const metrics = await coeDashboardRepository.getOverviewMetrics({ examinationSessionId: parsedSessionId, today });
  const { baseStats } = metrics;

  return {
    examinationSessionId: parsedSessionId,
    asOfDate: today,
    sessions: metrics.sessions,
    exams: metrics.exams,
    students: {
      total: baseStats.totalStudents > 0 ? baseStats.totalStudents : metrics.eligibility.total,
      eligibility: metrics.eligibility,
    },
    hallTickets: metrics.hallTickets,
    questionPapers: metrics.questionPapers,
    bundles: metrics.bundles,
    answerSheets: {
      total: baseStats.totalAnswerSheets,
      scanned: baseStats.scannedAnswerSheets,
      pendingScan: Math.max(0, baseStats.totalAnswerSheets - baseStats.scannedAnswerSheets),
      evaluated: metrics.answerSheets.evaluated,
      pendingEvaluation: Math.max(0, baseStats.totalAnswerSheets - metrics.answerSheets.evaluated),
    },
    results: metrics.results,
  };
}

export async function getSessions(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
  const rawStatus = query.status || "all";
  const isLifecycle = LIFECYCLE_STATUSES.has(rawStatus);
  const publishStatus =
    rawStatus === "Draft" || rawStatus === "Published"
      ? rawStatus
      : query.publishStatus === "Draft" || query.publishStatus === "Published"
        ? query.publishStatus
        : null;

  let sessionResult;
  if (isLifecycle || !publishStatus) {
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
    const where = { status: publishStatus };
    if (query.assessmentTypeId) where.assessmentTypeId = Number(query.assessmentTypeId);
    if (query.executionType) where.executionType = query.executionType;
    if (query.executionProfile) where.executionProfile = query.executionProfile;
    if (query.search) {
      const like = `%${String(query.search).trim()}%`;
      where[Op.or] = [
        { sessionName: { [Op.like]: like } },
        { executionType: { [Op.like]: like } },
        { executionProfile: { [Op.like]: like } },
      ];
    }

    const { count, rows } = await examinationSessionRepository.findAndCountExaminationSessions({
      where,
      limit,
      offset: (page - 1) * limit,
    });
    const hydrated = await Promise.all(
      rows.map((r) => examinationSessionServices.getExaminationSessionById(r.examinationSessionId)),
    );
    sessionResult = {
      totalRecords: count,
      totalPages: Math.ceil(count / limit) || 0,
      currentPage: page,
      pageSize: limit,
      data: hydrated.filter(Boolean),
    };
  }

  const pageRows = sessionResult.data || [];
  const pageIds = pageRows.map((s) => Number(s.examinationSessionId)).filter(Boolean);
  const [allSessions, batch] = await Promise.all([
    coeDashboardRepository.findScopedSessions({}),
    coeDashboardRepository.getSessionBatchMetrics(pageIds),
  ]);

  const today = toLocalDateKey();
  let published = 0;
  let draft = 0;
  let ongoing = 0;
  for (const s of allSessions) {
    if (s.status === "Published") published += 1;
    else draft += 1;
    if (s.examStartDate && s.examEndDate && s.examStartDate <= today && today <= s.examEndDate) ongoing += 1;
  }

  return {
    summary: { total: allSessions.length, published, draft, ongoing },
    totalRecords: sessionResult.totalRecords || 0,
    totalPages: sessionResult.totalPages || 0,
    currentPage: sessionResult.currentPage || page,
    pageSize: sessionResult.pageSize || limit,
    rows: pageRows.map((row) => {
      const sid = Number(row.examinationSessionId);
      return {
        ...row,
        metrics: {
          schedules: batch.schedulesBySession.get(sid) || { total: 0, published: 0 },
          hallTickets: batch.hallTicketsBySession.get(sid) || { generated: 0, published: 0 },
          answerSheets: batch.answerSheetsBySession.get(sid) || { total: 0, scanned: 0, evaluated: 0 },
          results: batch.resultsBySession.get(sid) || { generated: 0, published: 0 },
          eligibility: batch.eligibilityBySession.get(sid) || { ready: 0, approved: 0, review: 0, blocked: 0, total: 0 },
        },
      };
    }),
  };
}

export async function getCriticalActions(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const severityFilter = String(query.severity || "all").toLowerCase();
  const categoryFilter = String(query.category || "all").toUpperCase();
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const today = toLocalDateKey();
  const upcomingCutoff = addDaysToDateKey(today, 7);
  const urgentCutoff = addDaysToDateKey(today, 3);

  const raw = await coeDashboardRepository.getCriticalActionInputs({ examinationSessionId: parsedSessionId, today });
  const sessionMap = new Map(raw.sessions.map((s) => [Number(s.examinationSessionId), s]));

  const roomCapsBySch = new Map();
  for (const rc of raw.roomCapacities) {
    const sid = Number(rc.examScheduleId);
    if (!roomCapsBySch.has(sid)) roomCapsBySch.set(sid, []);
    roomCapsBySch.get(sid).push(rc);
  }

  const actions = [];

  for (const s of raw.sessions) {
    if (s.status !== "Draft") continue;
    const due = s.examStartDate || null;
    actions.push({
      id: `DRAFT_SESSION_${s.examinationSessionId}`,
      code: "SESSION_UNPUBLISHED",
      category: "SESSION",
      severity: due && due <= upcomingCutoff ? "high" : "medium",
      title: `Publish examination session "${s.sessionName}"`,
      description: due ? `Session is still in Draft with exam start date ${due}.` : "Session is still in Draft and not published.",
      count: 1,
      dueDate: due,
      examinationSessionId: Number(s.examinationSessionId),
      sessionName: s.sessionName,
      meta: { status: s.status },
    });
  }

  const noRooms = new Map();
  const noSeats = new Map();
  const noInvig = new Map();

  for (const sch of raw.schedules) {
    const esId = Number(sch.examinationSessionId);
    const schId = Number(sch.examScheduleId);
    const caps = roomCapsBySch.get(schId) || [];

    if (!caps.length) {
      accumulateBucket(noRooms, esId, sch.examDate, schId);
      continue;
    }

    let seats = 0;
    let missingInvig = 0;
    for (const rc of caps) {
      seats += raw.seatCountsByCapacityId.get(Number(rc.examScheduleRoomCapacityId)) || 0;
      const key = coeDashboardRepository.roomSlotKey(sch.examDate, sch.examinationSessionSlotId, rc.classRoomSectionId);
      if (!raw.invigilatorKeys.has(key)) missingInvig += 1;
    }

    if (seats === 0) accumulateBucket(noSeats, esId, sch.examDate, schId);
    if (missingInvig > 0) accumulateBucket(noInvig, esId, sch.examDate, schId, missingInvig);
  }

  const pushBucketActions = (map, prefix, code, category, titleFn, descFn) => {
    for (const [esId, entry] of map.entries()) {
      const sess = sessionMap.get(esId);
      actions.push({
        id: `${prefix}_${esId}`,
        code,
        category,
        severity: entry.earliestDate && entry.earliestDate <= urgentCutoff ? "high" : "medium",
        title: titleFn(entry.count),
        description: descFn(entry.count, sess?.sessionName || "session"),
        count: entry.count,
        dueDate: entry.earliestDate,
        examinationSessionId: esId,
        sessionName: sess?.sessionName || null,
        meta: { examScheduleIds: entry.scheduleIds },
      });
    }
  };

  pushBucketActions(
    noRooms,
    "MISSING_ROOMS",
    "ROOMS_NOT_ALLOCATED",
    "SCHEDULING",
    (c) => `${c} scheduled exam(s) need room allocation`,
    (c, s) => `Rooms have not been allocated for ${c} exam schedule(s) in ${s}.`,
  );
  pushBucketActions(
    noSeats,
    "MISSING_SEATS",
    "SEATS_NOT_ALLOCATED",
    "SCHEDULING",
    (c) => `${c} exam(s) pending seat allocation`,
    (c) => `Rooms are mapped but student seating has not been generated for ${c} exam(s).`,
  );
  pushBucketActions(
    noInvig,
    "MISSING_INVIGILATORS",
    "INVIGILATORS_NOT_ASSIGNED",
    "OPERATIONS",
    (c) => `${c} room slot(s) missing invigilators`,
    (c) => `Invigilators have not been assigned for ${c} scheduled exam room(s).`,
  );

  const qpBySession = new Map();
  for (const qp of raw.pendingQuestionPapers) {
    accumulateBucket(qpBySession, Number(qp.examSchedule?.examinationSessionId), qp.examSchedule?.examDate);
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

  if (raw.unreturnedBundles.length) {
    const overdue = raw.unreturnedBundles.filter((b) => b.examDate < today).length;
    actions.push({
      id: `UNRETURNED_BUNDLES_${parsedSessionId || "ALL"}`,
      code: "MATERIAL_BUNDLES_NOT_RETURNED",
      category: "OPERATIONS",
      severity: overdue > 0 ? "high" : "medium",
      title: `${raw.unreturnedBundles.length} exam room bundle(s) not returned/verified`,
      description: `${raw.unreturnedBundles.length} room material bundle(s) are still pending receipt or verification.`,
      count: raw.unreturnedBundles.length,
      dueDate: today,
      examinationSessionId: parsedSessionId,
      sessionName: parsedSessionId ? sessionMap.get(parsedSessionId)?.sessionName || null : null,
      meta: { overdueCount: overdue },
    });
  }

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
      title: isReview ? `${cnt} student(s) require eligibility review` : `${cnt} student(s) currently blocked`,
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

  for (const row of raw.unpublishedHallTickets) {
    const esId = Number(row.examinationSessionId);
    const cnt = Number(row.cnt) || 0;
    if (!cnt) continue;
    const sess = sessionMap.get(esId);
    const dueDate = sess?.hallTicketReleaseDate || sess?.examStartDate || null;
    actions.push({
      id: `UNPUBLISHED_HALL_TICKETS_${esId}`,
      code: "HALL_TICKETS_UNPUBLISHED",
      category: "HALL_TICKET",
      severity: dueDate && dueDate <= urgentCutoff ? "high" : "medium",
      title: `${cnt} generated hall ticket(s) pending publication`,
      description: `Hall tickets have been generated for ${cnt} student(s) in ${sess?.sessionName || "session"} but not published yet.`,
      count: cnt,
      dueDate,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: {},
    });
  }

  if (raw.pendingEvaluations.length) {
    const schSession = new Map(raw.schedules.map((s) => [Number(s.examScheduleId), Number(s.examinationSessionId)]));
    const evalBySession = new Map();
    for (const sheet of raw.pendingEvaluations) {
      const esId = schSession.get(Number(sheet.examScheduleId));
      if (!esId) continue;
      const entry = evalBySession.get(esId) || { count: 0, overdue: 0, earliestDeadline: null };
      entry.count += 1;
      if (sheet.deadlineDate && sheet.deadlineDate < today) entry.overdue += 1;
      if (sheet.deadlineDate && (!entry.earliestDeadline || sheet.deadlineDate < entry.earliestDeadline)) {
        entry.earliestDeadline = sheet.deadlineDate;
      }
      evalBySession.set(esId, entry);
    }

    for (const [esId, entry] of evalBySession.entries()) {
      const sess = sessionMap.get(esId);
      const isOverdue = entry.overdue > 0 || Boolean(sess?.evaluationDeadline && sess.evaluationDeadline < today);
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

  for (const row of raw.unpublishedResults) {
    const esId = Number(row.examinationSessionId);
    const cnt = Number(row.cnt) || 0;
    if (!cnt) continue;
    const sess = sessionMap.get(esId);
    actions.push({
      id: `UNPUBLISHED_RESULTS_${esId}`,
      code: "RESULTS_PENDING_PUBLICATION",
      category: "RESULT",
      severity: sess?.resultPublicationDate && sess.resultPublicationDate <= today ? "high" : "medium",
      title: `${cnt} student result(s) ready to publish`,
      description: `${cnt} generated result(s) in ${sess?.sessionName || "session"} have not been published to students yet.`,
      count: cnt,
      dueDate: sess?.resultPublicationDate || null,
      examinationSessionId: esId,
      sessionName: sess?.sessionName || null,
      meta: {},
    });
  }

  const summary = { total: actions.length, high: 0, medium: 0, low: 0, byCategory: {} };
  for (const item of actions) {
    summary[item.severity] += 1;
    summary.byCategory[item.category] = (summary.byCategory[item.category] || 0) + 1;
  }

  const filtered = actions
    .filter((a) => severityFilter === "all" || a.severity === severityFilter)
    .filter((a) => categoryFilter === "ALL" || a.category === categoryFilter)
    .sort((a, b) => {
      const sevDiff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
      if (sevDiff !== 0) return sevDiff;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate !== b.dueDate) return a.dueDate ? -1 : 1;
      return b.count - a.count;
    });

  return { examinationSessionId: parsedSessionId, asOfDate: today, summary, actions: filtered.slice(0, limit) };
}

export async function getTimeline(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const { startDate = null, endDate = null } = query;
  const typeFilter = String(query.type || "all").toLowerCase();
  const statusFilter = String(query.status || "all").toLowerCase();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const today = toLocalDateKey();

  const { sessions, schedules, seatCountMap } = await coeDashboardRepository.getTimelineRecords({
    examinationSessionId: parsedSessionId,
    startDate,
    endDate,
  });

  const sessionMap = new Map(sessions.map((s) => [Number(s.examinationSessionId), s]));
  const items = [];

  if (typeFilter === "all" || typeFilter === "milestones") {
    for (const s of sessions) {
      for (const def of MILESTONES) {
        const dt = s[def.key];
        if (!dt || (startDate && dt < startDate) || (endDate && dt > endDate)) continue;
        const timelineStatus =
          dt === today ? "today" : dt > today ? "upcoming" : s.status === "Draft" ? "overdue" : "completed";
        items.push({
          id: `MILESTONE_${s.examinationSessionId}_${def.key}`,
          type: "MILESTONE",
          milestoneKey: def.key,
          title: `${def.title} - ${s.sessionName}`,
          date: dt,
          time: null,
          timelineStatus,
          examinationSessionId: Number(s.examinationSessionId),
          sessionName: s.sessionName,
          sessionStatus: s.status,
        });
      }
    }
  }

  if (typeFilter === "all" || typeFilter === "exams") {
    for (const sch of schedules) {
      const p = toPlain(sch);
      const esId = Number(p.examinationSessionId);
      items.push({
        id: `EXAM_${p.examScheduleId}`,
        type: "EXAM",
        examScheduleId: Number(p.examScheduleId),
        title: p.subjectSchedule?.subjectName || "Scheduled Exam",
        subjectCode: p.subjectSchedule?.subjectCode || null,
        subjectId: p.subjectId ? Number(p.subjectId) : null,
        courseId: p.subjectSchedule?.courseId ? Number(p.subjectSchedule.courseId) : null,
        term: p.term != null ? Number(p.term) : null,
        date: p.examDate,
        time: p.examTime,
        duration: p.duration,
        examType: p.type,
        maximumMarks: p.maximumMarks != null ? Number(p.maximumMarks) : null,
        published: Boolean(p.published),
        slot: p.examinationSessionSlot || null,
        rooms: (p.roomCapacities || []).map((rc) => rc.classRoom?.roomNumber).filter(Boolean),
        studentCount: seatCountMap.get(Number(p.examScheduleId)) || 0,
        timelineStatus: p.examDate === today ? "today" : p.examDate > today ? "upcoming" : "completed",
        examinationSessionId: esId,
        sessionName: sessionMap.get(esId)?.sessionName || null,
      });
    }
  }

  const summary = { total: items.length, today: 0, upcoming: 0, completed: 0, overdue: 0, examsCount: 0, milestonesCount: 0 };
  for (const item of items) {
    summary[item.timelineStatus] += 1;
    if (item.type === "EXAM") summary.examsCount += 1;
    else summary.milestonesCount += 1;
  }

  const filtered = items
    .filter((i) => statusFilter === "all" || i.timelineStatus === statusFilter)
    .sort((a, b) =>
      a.date !== b.date
        ? String(a.date).localeCompare(String(b.date))
        : String(a.time || "00:00:00").localeCompare(String(b.time || "00:00:00")),
    );

  const offset = (page - 1) * limit;
  return {
    examinationSessionId: parsedSessionId,
    asOfDate: today,
    summary,
    totalRecords: filtered.length,
    totalPages: Math.ceil(filtered.length / limit) || 0,
    currentPage: page,
    pageSize: limit,
    rows: filtered.slice(offset, offset + limit),
  };
}

export async function getPublishHistory(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const publishType = String(query.publishType || "all").toUpperCase();
  const { startDate = null, endDate = null } = query;
  const search = query.search ? String(query.search).trim().toLowerCase() : null;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));

  const { sessions, publishedSessions, publishedSchedules, publishedHallTickets, publishedResults, userMap } =
    await coeDashboardRepository.getPublishHistoryRecords({
      examinationSessionId: parsedSessionId,
      publishType,
      startDate,
      endDate,
    });

  const sessionMap = new Map(sessions.map((s) => [Number(s.examinationSessionId), s]));
  const entries = [];

  for (const s of publishedSessions) {
    const publishedAt = s.publishedAt || s.updatedAt;
    if (startDate || endDate) {
      const dateStr = publishedAt ? new Date(publishedAt).toISOString().slice(0, 10) : null;
      if ((startDate && (!dateStr || dateStr < startDate)) || (endDate && (!dateStr || dateStr > endDate))) continue;
    }
    entries.push({
      id: `SESSION_PUBLISH_${s.examinationSessionId}`,
      publishType: "SESSION",
      title: `Session Published: ${s.sessionName}`,
      examinationSessionId: Number(s.examinationSessionId),
      sessionName: s.sessionName,
      publishedAt,
      publishedBy: s.updatedBy ? userMap.get(Number(s.updatedBy)) || null : null,
      count: 1,
      meta: { assessmentType: s.assessmentType || null, executionType: s.executionType || null },
    });
  }

  for (const sch of publishedSchedules) {
    const p = toPlain(sch);
    const esId = Number(p.examinationSessionId);
    const subjectName = p.subjectSchedule?.subjectName || "Exam Schedule";
    const subjectCode = p.subjectSchedule?.subjectCode || null;
    entries.push({
      id: `SCHEDULE_PUBLISH_${p.examScheduleId}`,
      publishType: "SCHEDULE",
      title: `Schedule Published: ${subjectName}${subjectCode ? ` (${subjectCode})` : ""}`,
      examinationSessionId: esId,
      sessionName: sessionMap.get(esId)?.sessionName || null,
      publishedAt: p.updatedAt,
      publishedBy: p.updatedBy ? userMap.get(Number(p.updatedBy)) || null : null,
      count: 1,
      meta: { examScheduleId: Number(p.examScheduleId), examDate: p.examDate, examTime: p.examTime, term: p.term, subjectName, subjectCode },
    });
  }

  for (const ht of publishedHallTickets) {
    const esId = Number(ht.examinationSessionId);
    const cnt = Number(ht.studentCount) || 0;
    const tsIso = ht.publishedAt ? new Date(ht.publishedAt).toISOString() : "";
    entries.push({
      id: `HALL_TICKET_PUBLISH_${esId}_${tsIso}`,
      publishType: "HALL_TICKET",
      title: `Hall Tickets Published (${cnt} student${cnt === 1 ? "" : "s"})`,
      examinationSessionId: esId,
      sessionName: sessionMap.get(esId)?.sessionName || null,
      publishedAt: ht.publishedAt,
      publishedBy: null,
      count: cnt,
      meta: { studentCount: cnt },
    });
  }

  for (const res of publishedResults) {
    const esId = Number(res.examinationSessionId);
    const cnt = Number(res.studentCount) || 0;
    entries.push({
      id: `RESULT_PUBLISH_${res.publishBatchId || `${esId}_${res.publishedAt}`}`,
      publishType: "RESULT",
      title: `Results Published (${cnt} student${cnt === 1 ? "" : "s"})`,
      examinationSessionId: esId,
      sessionName: sessionMap.get(esId)?.sessionName || null,
      publishedAt: res.publishedAt,
      publishedBy: null,
      count: cnt,
      meta: { publishBatchId: res.publishBatchId || null, studentCount: cnt },
    });
  }

  const summary = { total: entries.length, byType: { SESSION: 0, SCHEDULE: 0, HALL_TICKET: 0, RESULT: 0 } };
  for (const e of entries) summary.byType[e.publishType] = (summary.byType[e.publishType] || 0) + 1;

  const filtered = entries
    .filter((e) => {
      if (!search) return true;
      return [e.title, e.sessionName, e.publishType, e.meta?.subjectName, e.meta?.subjectCode, e.meta?.publishBatchId, e.publishedBy?.userName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(search);
    })
    .sort((a, b) => (b.publishedAt ? new Date(b.publishedAt).getTime() : 0) - (a.publishedAt ? new Date(a.publishedAt).getTime() : 0));

  const offset = (page - 1) * limit;
  return {
    examinationSessionId: parsedSessionId,
    summary,
    totalRecords: filtered.length,
    totalPages: Math.ceil(filtered.length / limit) || 0,
    currentPage: page,
    pageSize: limit,
    rows: filtered.slice(offset, offset + limit),
  };
}

export async function getOperationalHealth(query = {}) {
  const parsedSessionId = await assertSessionIfProvided(query.examinationSessionId);
  const examDate = query.examDate || null;
  const today = toLocalDateKey();

  const raw = await coeDashboardRepository.getOperationalHealthMetrics({ examinationSessionId: parsedSessionId, examDate, today });
  const scheduleMap = new Map(raw.schedules.map((s) => [Number(s.examScheduleId), s]));

  const withRooms = new Set();
  const withSeats = new Set();
  const roomSlots = new Set();
  let totalCapacity = 0;
  let totalAllocatedSeats = 0;
  let submittedOrVerifiedRooms = 0;
  let inProgressRooms = 0;
  let pendingRooms = 0;

  for (const rc of raw.roomCapacities) {
    const schId = Number(rc.examScheduleId);
    withRooms.add(schId);
    totalCapacity += Number(rc.capacity) || 0;

    const seats = raw.seatCountsByCapacityId.get(Number(rc.examScheduleRoomCapacityId)) || 0;
    totalAllocatedSeats += seats;
    if (seats > 0) withSeats.add(schId);

    if (rc.status === "SUBMITTED" || rc.status === "VERIFIED") submittedOrVerifiedRooms += 1;
    else if (rc.status === "IN_PROGRESS") inProgressRooms += 1;
    else pendingRooms += 1;

    const sch = scheduleMap.get(schId);
    if (sch?.examDate && sch?.examinationSessionSlotId && rc.classRoomSectionId) {
      roomSlots.add(coeDashboardRepository.roomSlotKey(sch.examDate, sch.examinationSessionSlotId, rc.classRoomSectionId));
    }
  }

  let coveredRoomSlots = 0;
  for (const k of roomSlots) if (raw.invigilatorKeys.has(k)) coveredRoomSlots += 1;

  const bundleCounts = { PREPARING: 0, READY: 0, ISSUED: 0, RECEIVED: 0, VERIFIED: 0, CLOSED: 0 };
  const readyBundleSlots = new Set();
  for (const b of raw.bundles) {
    if (b.status in bundleCounts) bundleCounts[b.status] += 1;
    if (b.status !== "PREPARING") {
      readyBundleSlots.add(coeDashboardRepository.roomSlotKey(b.examDate, b.examinationSessionSlotId, b.classRoomSectionId));
    }
  }
  let coveredBundleSlots = 0;
  for (const k of roomSlots) if (readyBundleSlots.has(k)) coveredBundleSlots += 1;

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

  const elig = coeDashboardRepository.summarizeEligibilityRows(raw.eligibilityRows);
  let htPublished = 0;
  let htBlocked = 0;
  for (const ht of raw.hallTickets) {
    if (ht.isBlocked) htBlocked += 1;
    else if (ht.isPublished) htPublished += 1;
  }

  const studentAttendance = { present: 0, absent: 0, pending: 0, total: 0 };
  for (const r of raw.attendanceRows) {
    const cnt = Number(r.cnt) || 0;
    studentAttendance.total += cnt;
    if (r.attendanceStatus === "PRESENT") studentAttendance.present += cnt;
    else if (r.attendanceStatus === "ABSENT") studentAttendance.absent += cnt;
    else studentAttendance.pending += cnt;
  }

  const sheetRow = raw.answerSheetRows[0] || {};
  const totalSheets = Number(sheetRow.total) || 0;
  const scannedSheets = Number(sheetRow.scanned) || 0;
  const evalSheets = Number(sheetRow.evaluated) || 0;
  const overdueEval = Number(sheetRow.overduePending) || 0;

  const resRow = raw.resultRows[0] || {};
  const resGen = Number(resRow.generated) || 0;
  const resPub = Number(resRow.published) || 0;

  const totalSchedules = raw.schedules.length;
  const totalSlots = roomSlots.size;
  const bundleDenom = totalSlots || raw.bundles.length;
  const bundleNum = totalSlots
    ? coveredBundleSlots
    : bundleCounts.READY + bundleCounts.ISSUED + bundleCounts.RECEIVED + bundleCounts.VERIFIED + bundleCounts.CLOSED;
  const eligibleTarget = elig.ready + elig.approved;
  const htGen = raw.hallTickets.length;
  const htDenom = eligibleTarget || htGen;
  const attDenom = raw.roomCapacities.length;

  const makePillar = (score, hasData, fields) => ({ score, status: healthStatus(score, hasData), ...fields });

  const roomScore = calcPct(withRooms.size, totalSchedules);
  const seatScore = calcPct(withSeats.size, totalSchedules);
  const invigScore = calcPct(coveredRoomSlots, totalSlots);
  const bundleScore = calcPct(bundleNum, bundleDenom);
  const qpScore = calcPct(qpFinalApproved || qpApproved, raw.questionPapers.length);
  const htScore = calcPct(htPublished, htDenom);
  const attScore = calcPct(submittedOrVerifiedRooms, attDenom);
  const evalScore = calcPct(evalSheets, totalSheets);
  const resScore = calcPct(resPub, resGen);

  const pillars = {
    roomAllocation: makePillar(roomScore, totalSchedules > 0, {
      totalSchedules,
      schedulesWithRooms: withRooms.size,
      totalRoomsAllocated: raw.roomCapacities.length,
      totalCapacity,
    }),
    seatAllocation: makePillar(seatScore, totalSchedules > 0, {
      totalSchedules,
      schedulesWithSeats: withSeats.size,
      totalAllocatedSeats,
      seatUtilizationPercentage: calcPct(totalAllocatedSeats, totalCapacity),
    }),
    invigilation: makePillar(invigScore, totalSlots > 0, {
      totalRoomSlots: totalSlots,
      coveredRoomSlots,
      missingRoomSlots: Math.max(0, totalSlots - coveredRoomSlots),
    }),
    materialBundles: makePillar(bundleScore, bundleDenom > 0, {
      totalBundles: raw.bundles.length,
      preparing: bundleCounts.PREPARING,
      ready: bundleCounts.READY,
      issued: bundleCounts.ISSUED,
      received: bundleCounts.RECEIVED,
      verified: bundleCounts.VERIFIED,
      closed: bundleCounts.CLOSED,
      returnedOrVerified: bundleCounts.RECEIVED + bundleCounts.VERIFIED + bundleCounts.CLOSED,
    }),
    questionPapers: makePillar(qpScore, raw.questionPapers.length > 0, {
      total: raw.questionPapers.length,
      approved: qpApproved,
      finalApproved: qpFinalApproved,
      pending: qpPending,
      rejected: qpRejected,
    }),
    hallTickets: makePillar(htScore, htDenom > 0, {
      generated: htGen,
      published: htPublished,
      blocked: htBlocked,
      pendingPublish: Math.max(0, htGen - htPublished - htBlocked),
      eligibleStudents: eligibleTarget,
    }),
    attendance: makePillar(attScore, attDenom > 0, {
      totalRooms: attDenom,
      submittedOrVerifiedRooms,
      inProgressRooms,
      pendingRooms,
      studentAttendance,
    }),
    evaluation: makePillar(evalScore, totalSheets > 0, {
      totalAnswerSheets: totalSheets,
      scanned: scannedSheets,
      evaluated: evalSheets,
      pendingEvaluation: Math.max(0, totalSheets - evalSheets),
      overdueEvaluation: overdueEval,
      scanPercentage: calcPct(scannedSheets, totalSheets),
      evaluationPercentage: evalScore,
    }),
    results: makePillar(resScore, resGen > 0, {
      generated: resGen,
      published: resPub,
      pendingPublish: Math.max(0, resGen - resPub),
    }),
  };

  const active = Object.values(pillars).filter((p) => p.status !== "NO_DATA");
  const overallScore = active.length
    ? Math.round((active.reduce((s, p) => s + p.score, 0) / active.length) * 10) / 10
    : 0;

  return {
    examinationSessionId: parsedSessionId,
    examDate,
    asOfDate: today,
    overall: { score: overallScore, status: healthStatus(overallScore, active.length > 0), activePillarsCount: active.length },
    pillars,
  };
}
