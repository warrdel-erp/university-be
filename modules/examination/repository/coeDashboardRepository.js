import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import * as examinationSessionRepository from "./examinationSessionRepository.js";
import {
  QUESTION_STATUS,
  EXAM_SCHEDULE_STATUS,
  EXAM_SCHEDULE_ACTIVE_STATUSES,
  EXAM_SCHEDULE_INACTIVE_STATUSES,
} from "../../../constant.js";

const toInt = (val) => (Number.isFinite(Number(val)) ? Number(val) : 0);

export const roomSlotKey = (examDate, slotId, sectionId) =>
  `${examDate}|${Number(slotId)}|${Number(sectionId)}`;

function emptyEligibilitySummary() {
  return { ready: 0, approved: 0, review: 0, blocked: 0, total: 0 };
}

export function summarizeEligibilityRows(rows = []) {
  const summary = emptyEligibilitySummary();
  for (const row of rows) {
    const c = toInt(row.cnt);
    summary.total += c;
    const key = String(row.status || "").toLowerCase();
    if (key !== "total" && Object.hasOwn(summary, key)) summary[key] += c;
  }
  return summary;
}

async function getRoomAndInvigilatorCoverage(scheduleIds, dates, slotIds, includeRoomMeta = false) {
  const capAttrs = includeRoomMeta
    ? ["examScheduleRoomCapacityId", "examScheduleId", "classRoomSectionId", "capacity", "status"]
    : ["examScheduleRoomCapacityId", "examScheduleId", "classRoomSectionId"];

  const [roomCapacities, invigilators] = await Promise.all([
    scheduleIds.length
      ? scoped(model.examScheduleRoomCapacityModel).findAll({
          where: { examScheduleId: { [Op.in]: scheduleIds } },
          attributes: capAttrs,
          raw: true,
        })
      : [],
    dates.length && slotIds.length
      ? scoped(model.examInvigilatorAssignmentModel).findAll({
          where: { examDate: { [Op.in]: dates }, examinationSessionSlotId: { [Op.in]: slotIds } },
          attributes: ["examDate", "examinationSessionSlotId", "classRoomSectionId"],
          raw: true,
        })
      : [],
  ]);

  const capacityIds = roomCapacities.map((rc) => Number(rc.examScheduleRoomCapacityId));
  const seatCountRows = capacityIds.length
    ? await scoped(model.studentExamSeatModel).findAll({
        where: { examScheduleRoomCapacityId: { [Op.in]: capacityIds } },
        attributes: ["examScheduleRoomCapacityId", [fn("COUNT", col("student_exam_seat_id")), "cnt"]],
        group: ["examScheduleRoomCapacityId"],
        raw: true,
      })
    : [];

  const seatCountsByCapacityId = new Map(
    seatCountRows.map((r) => [Number(r.examScheduleRoomCapacityId), toInt(r.cnt)]),
  );
  const invigilatorKeys = new Set(
    invigilators.map((i) => roomSlotKey(i.examDate, i.examinationSessionSlotId, i.classRoomSectionId)),
  );

  return { roomCapacities, seatCountsByCapacityId, invigilatorKeys };
}

function fetchScopedQuestionPapers({ where, attributes, group, nest = false }) {
  const scopedWhere = where?.status
    ? where
    : { ...where, status: { [Op.ne]: QUESTION_STATUS.DRAFT } };
  return model.questionPaperModel.findAll({
    where: scopedWhere,
    attributes,
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: nest ? ["examinationSessionId", "examDate"] : [],
        where: buildScope(model.examScheduleModel),
      },
    ],
    ...(group ? { group } : {}),
    raw: true,
    ...(nest ? { nest: true } : {}),
  });
}

function extractScheduleLookups(schedules = []) {
  return {
    scheduleIds: schedules.map((s) => Number(s.examScheduleId)),
    dates: [...new Set(schedules.map((s) => s.examDate).filter(Boolean))],
    slotIds: [...new Set(schedules.map((s) => Number(s.examinationSessionSlotId)).filter(Boolean))],
  };
}

export async function findScopedSessions({ examinationSessionId } = {}, options = {}) {
  const where = {};
  if (examinationSessionId != null) where.examinationSessionId = Number(examinationSessionId);

  return scoped(model.examinationSessionModel).findAll({
    where,
    attributes: [
      "examinationSessionId",
      "sessionName",
      "assessmentTypeId",
      "executionType",
      "executionProfile",
      "examStartDate",
      "examEndDate",
      "hallTicketReleaseDate",
      "seatAllocationDate",
      "evaluationStartDate",
      "evaluationDeadline",
      "moderationDeadline",
      "resultPublicationDate",
      "status",
      "publishedAt",
      "updatedBy",
      "updatedAt",
    ],
    include: [
      {
        model: model.examSetupTypeModel,
        as: "assessmentType",
        attributes: ["examSetupTypeId", "examName", "examCode", "examCategory", "managedBy"],
        required: false,
      },
    ],
    order: [["examinationSessionId", "DESC"]],
    transaction: options.transaction,
  });
}

export async function findUserMapByIds(userIds = [], options = {}) {
  const uniqueIds = [...new Set(userIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (!uniqueIds.length) return new Map();

  const rows = await scoped(model.users).findAll({
    where: { userId: { [Op.in]: uniqueIds } },
    attributes: ["userId", "userName", "email"],
    raw: true,
    transaction: options.transaction,
  });

  return new Map(
    rows.map((r) => [
      Number(r.userId),
      { userId: Number(r.userId), userName: r.userName, email: r.email },
    ]),
  );
}

export async function getOverviewMetrics({ examinationSessionId, today } = {}) {
  const [baseStats, sessions] = await Promise.all([
    examinationSessionRepository.getDashboardOverviewStats({ examinationSessionId, today }),
    findScopedSessions({ examinationSessionId }),
  ]);

  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));
  let publishedSessions = 0;
  let draftSessions = 0;
  let ongoingSessions = 0;

  for (const s of sessions) {
    if (s.status === "Published") publishedSessions += 1;
    else draftSessions += 1;

    const isOngoingRange =
      s.examStartDate && s.examEndDate && s.examStartDate <= today && today <= s.examEndDate;
    const isSingleDayToday = s.examStartDate && !s.examEndDate && s.examStartDate === today;
    if (isOngoingRange || isSingleDayToday) ongoingSessions += 1;
  }

  if (!sessionIds.length) {
    return {
      baseStats,
      sessions: { total: 0, published: 0, draft: 0, ongoing: 0 },
      exams: { total: 0, today: 0, upcoming: 0, completed: 0, published: 0 },
      eligibility: emptyEligibilitySummary(),
      hallTickets: { generated: 0, published: 0, blocked: 0, pendingPublish: 0 },
      questionPapers: { total: 0, pending: 0, approved: 0, rejected: 0, finalApproved: 0 },
      bundles: { total: 0, preparing: 0, issued: 0, returned: 0, notReturned: 0 },
      answerSheets: { evaluated: 0 },
      results: { generated: 0, published: 0, pendingPublish: 0 },
    };
  }

  const scheduleRows = await scoped(model.examScheduleModel).findAll({
    where: { examinationSessionId: { [Op.in]: sessionIds } },
    attributes: ["examScheduleId", "examDate", "examinationSessionSlotId", "published", "scheduledStatus"],
    raw: true,
  });

  const allScheduleIds = scheduleRows
    .filter((sch) => sch.scheduledStatus !== EXAM_SCHEDULE_STATUS.CANCEL)
    .map((sch) => Number(sch.examScheduleId));
  const scheduledRows = scheduleRows.filter(
    (sch) =>
      sch.examDate != null &&
      !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(sch.scheduledStatus),
  );
  const { scheduleIds, dates, slotIds } = extractScheduleLookups(scheduledRows);
  let upcoming = 0;
  let completed = 0;
  let todayCount = 0;
  let publishedExams = 0;

  for (const sch of scheduledRows) {
    if (sch.published) publishedExams += 1;
    if (sch.examDate === today) todayCount += 1;
    else if (sch.examDate > today) upcoming += 1;
    else if (sch.examDate < today) completed += 1;
  }

  const [
    eligibilityCounts,
    htGenerated,
    htPublished,
    htBlocked,
    qpStatusCounts,
    qpFinalApproved,
    bundleStatusCounts,
    evaluatedSheets,
    resGenerated,
    resPublished,
  ] = await Promise.all([
    scoped(model.examinationSessionStudentModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds }, isActive: true },
      attributes: ["status", [fn("COUNT", col("examination_session_student_id")), "cnt"]],
      group: ["status"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).count({ where: { examinationSessionId: { [Op.in]: sessionIds } } }),
    scoped(model.studentHallTicketModel).count({
      where: { examinationSessionId: { [Op.in]: sessionIds }, isPublished: true, isBlocked: false },
    }),
    scoped(model.studentHallTicketModel).count({
      where: { examinationSessionId: { [Op.in]: sessionIds }, isBlocked: true },
    }),
    allScheduleIds.length
      ? fetchScopedQuestionPapers({
          where: { examScheduleId: { [Op.in]: allScheduleIds } },
          attributes: ["status", [fn("COUNT", col("question_paper.id")), "cnt"]],
          group: ["question_paper.status"],
        })
      : [],
    allScheduleIds.length
      ? model.questionPaperModel.count({
          where: { examScheduleId: { [Op.in]: allScheduleIds }, finalApproval: QUESTION_STATUS.APPROVED },
          include: [
            {
              model: model.examScheduleModel,
              as: "examSchedule",
              required: true,
              attributes: [],
              where: buildScope(model.examScheduleModel),
            },
          ],
        })
      : 0,
    dates.length && slotIds.length
      ? scoped(model.examRoomMaterialBundleModel).findAll({
          where: { examDate: { [Op.in]: dates }, examinationSessionSlotId: { [Op.in]: slotIds } },
          attributes: ["status", [fn("COUNT", col("exam_room_material_bundle_id")), "cnt"]],
          group: ["status"],
          raw: true,
        })
      : [],
    scheduleIds.length
      ? scoped(model.answerSheetQrModel).count({
          where: { examScheduleId: { [Op.in]: scheduleIds }, markingStatus: "submit" },
        })
      : 0,
    scoped(model.studentResultModel).count({ where: { examinationSessionId: { [Op.in]: sessionIds } } }),
    scoped(model.studentResultModel).count({
      where: { examinationSessionId: { [Op.in]: sessionIds }, publishedAt: { [Op.ne]: null } },
    }),
  ]);

  const questionPapers = { total: 0, pending: 0, approved: 0, rejected: 0, finalApproved: toInt(qpFinalApproved) };
  for (const row of qpStatusCounts) {
    const c = toInt(row.cnt);
    questionPapers.total += c;
    if (row.status === QUESTION_STATUS.PENDING) questionPapers.pending += c;
    else if (row.status === QUESTION_STATUS.APPROVED) questionPapers.approved += c;
    else if (row.status === QUESTION_STATUS.REJECTED) questionPapers.rejected += c;
  }

  const bundles = { total: 0, preparing: 0, issued: 0, returned: 0, notReturned: 0 };
  for (const row of bundleStatusCounts) {
    const c = toInt(row.cnt);
    bundles.total += c;
    if (row.status === "PREPARING" || row.status === "READY") {
      bundles.preparing += c;
      bundles.notReturned += c;
    } else if (row.status === "ISSUED") {
      bundles.issued += c;
      bundles.notReturned += c;
    } else if (["RECEIVED", "VERIFIED", "CLOSED"].includes(row.status)) {
      bundles.returned += c;
    }
  }

  const htGen = toInt(htGenerated);
  const htPub = toInt(htPublished);
  const htBlk = toInt(htBlocked);
  const resGen = toInt(resGenerated);
  const resPub = toInt(resPublished);

  return {
    baseStats,
    sessions: { total: sessions.length, published: publishedSessions, draft: draftSessions, ongoing: ongoingSessions },
    exams: { total: scheduledRows.length, today: todayCount, upcoming, completed, published: publishedExams },
    eligibility: summarizeEligibilityRows(eligibilityCounts),
    hallTickets: { generated: htGen, published: htPub, blocked: htBlk, pendingPublish: Math.max(0, htGen - htPub - htBlk) },
    questionPapers,
    bundles,
    answerSheets: { evaluated: toInt(evaluatedSheets) },
    results: { generated: resGen, published: resPub, pendingPublish: Math.max(0, resGen - resPub) },
  };
}

export async function getSessionBatchMetrics(sessionIds = []) {
  if (!sessionIds.length) {
    return {
      schedulesBySession: new Map(),
      hallTicketsBySession: new Map(),
      answerSheetsBySession: new Map(),
      resultsBySession: new Map(),
      eligibilityBySession: new Map(),
    };
  }

  const [scheduleRows, htRows, sheetRows, resultRows, eligRows] = await Promise.all([
    scoped(model.examScheduleModel).findAll({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        examDate: { [Op.ne]: null },
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      },
      attributes: ["examinationSessionId", "published", [fn("COUNT", col("exam_schedule_id")), "cnt"]],
      group: ["examinationSessionId", "published"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: ["examinationSessionId", "isPublished", [fn("COUNT", col("id")), "cnt"]],
      group: ["examinationSessionId", "isPublished"],
      raw: true,
    }),
    scoped(model.answerSheetQrModel).findAll({
      where: { studentId: { [Op.ne]: null }, examScheduleId: { [Op.ne]: null } },
      attributes: [
        [col("examSchedule.examination_session_id"), "examinationSessionId"],
        [fn("COUNT", col("answer_sheet_qr.id")), "total"],
        [fn("SUM", model.sequelize.literal("CASE WHEN file_upload_id IS NOT NULL THEN 1 ELSE 0 END")), "scanned"],
        [fn("SUM", model.sequelize.literal("CASE WHEN marking_status = 'submit' THEN 1 ELSE 0 END")), "evaluated"],
      ],
      include: [
        {
          model: model.examScheduleModel,
          as: "examSchedule",
          required: true,
          attributes: [],
          where: { examinationSessionId: { [Op.in]: sessionIds }, ...buildScope(model.examScheduleModel) },
        },
      ],
      group: ["examSchedule.examination_session_id"],
      raw: true,
    }),
    scoped(model.studentResultModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: [
        "examinationSessionId",
        [fn("COUNT", col("student_result_id")), "generated"],
        [fn("SUM", model.sequelize.literal("CASE WHEN published_at IS NOT NULL THEN 1 ELSE 0 END")), "published"],
      ],
      group: ["examinationSessionId"],
      raw: true,
    }),
    scoped(model.examinationSessionStudentModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds }, isActive: true },
      attributes: ["examinationSessionId", "status", [fn("COUNT", col("examination_session_student_id")), "cnt"]],
      group: ["examinationSessionId", "status"],
      raw: true,
    }),
  ]);

  const schedulesBySession = new Map();
  for (const r of scheduleRows) {
    const sid = Number(r.examinationSessionId);
    const entry = schedulesBySession.get(sid) || { total: 0, published: 0 };
    const cnt = toInt(r.cnt);
    entry.total += cnt;
    if (r.published) entry.published += cnt;
    schedulesBySession.set(sid, entry);
  }

  const hallTicketsBySession = new Map();
  for (const r of htRows) {
    const sid = Number(r.examinationSessionId);
    const entry = hallTicketsBySession.get(sid) || { generated: 0, published: 0 };
    const cnt = toInt(r.cnt);
    entry.generated += cnt;
    if (r.isPublished) entry.published += cnt;
    hallTicketsBySession.set(sid, entry);
  }

  const answerSheetsBySession = new Map(
    sheetRows.map((r) => [
      Number(r.examinationSessionId),
      { total: toInt(r.total), scanned: toInt(r.scanned), evaluated: toInt(r.evaluated) },
    ]),
  );

  const resultsBySession = new Map(
    resultRows.map((r) => [
      Number(r.examinationSessionId),
      { generated: toInt(r.generated), published: toInt(r.published) },
    ]),
  );

  const eligGrouped = new Map();
  for (const r of eligRows) {
    const sid = Number(r.examinationSessionId);
    if (!eligGrouped.has(sid)) eligGrouped.set(sid, []);
    eligGrouped.get(sid).push(r);
  }
  const eligibilityBySession = new Map(
    [...eligGrouped.entries()].map(([sid, rows]) => [sid, summarizeEligibilityRows(rows)]),
  );

  return { schedulesBySession, hallTicketsBySession, answerSheetsBySession, resultsBySession, eligibilityBySession };
}

export async function getCriticalActionInputs({ examinationSessionId, today } = {}) {
  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));

  if (!sessionIds.length) {
    return {
      sessions: [],
      schedules: [],
      roomCapacities: [],
      seatCountsByCapacityId: new Map(),
      invigilatorKeys: new Set(),
      pendingQuestionPapers: [],
      unreturnedBundles: [],
      reviewEligibility: [],
      unpublishedHallTickets: [],
      pendingEvaluations: [],
      unpublishedResults: [],
    };
  }

  const allSchedules = await scoped(model.examScheduleModel).findAll({
    where: { examinationSessionId: { [Op.in]: sessionIds } },
    attributes: ["examScheduleId", "examinationSessionId", "examDate", "examTime", "examinationSessionSlotId", "published", "scheduledStatus", "subjectId"],
    include: [{ model: model.subjectModel, as: "subjectSchedule", attributes: ["subjectId", "subjectName", "subjectCode"], required: false }],
    raw: true,
    nest: true,
  });

  const allScheduleIds = allSchedules
    .filter((s) => s.scheduledStatus !== EXAM_SCHEDULE_STATUS.CANCEL)
    .map((s) => Number(s.examScheduleId));
  const schedules = allSchedules.filter(
    (s) =>
      s.examDate != null &&
      !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(s.scheduledStatus),
  );
  const { scheduleIds, dates, slotIds } = extractScheduleLookups(schedules);

  const [
    coverage,
    pendingQuestionPapers,
    unreturnedBundles,
    reviewEligibility,
    unpublishedHallTickets,
    pendingEvaluations,
    unpublishedResults,
  ] = await Promise.all([
    getRoomAndInvigilatorCoverage(scheduleIds, dates, slotIds, false),
    allScheduleIds.length
      ? fetchScopedQuestionPapers({
          where: {
            examScheduleId: { [Op.in]: allScheduleIds },
            [Op.or]: [
              { status: QUESTION_STATUS.PENDING },
              { status: QUESTION_STATUS.APPROVED, finalApproval: QUESTION_STATUS.PENDING },
            ],
          },
          attributes: ["id", "name", "examScheduleId", "status", "finalApproval"],
          nest: true,
        })
      : [],
    dates.length && slotIds.length
      ? scoped(model.examRoomMaterialBundleModel).findAll({
          where: {
            examDate: { [Op.lte]: today, [Op.in]: dates },
            examinationSessionSlotId: { [Op.in]: slotIds },
            status: { [Op.in]: ["PREPARING", "READY", "ISSUED"] },
          },
          attributes: ["examRoomMaterialBundleId", "bundleCode", "examDate", "examinationSessionSlotId", "classRoomSectionId", "status"],
          raw: true,
        })
      : [],
    scoped(model.examinationSessionStudentModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds }, isActive: true, status: { [Op.in]: ["REVIEW", "BLOCKED"] } },
      attributes: ["examinationSessionId", "status", [fn("COUNT", col("examination_session_student_id")), "cnt"]],
      group: ["examinationSessionId", "status"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds }, isPublished: false, isBlocked: false },
      attributes: ["examinationSessionId", [fn("COUNT", col("id")), "cnt"]],
      group: ["examinationSessionId"],
      raw: true,
    }),
    scheduleIds.length
      ? scoped(model.answerSheetQrModel).findAll({
          where: {
            examScheduleId: { [Op.in]: scheduleIds },
            studentId: { [Op.ne]: null },
            markingStatus: "pending",
            [Op.or]: [{ fileUploadId: { [Op.ne]: null } }, { deadlineDate: { [Op.lt]: today } }],
          },
          attributes: ["id", "examScheduleId", "deadlineDate", "fileUploadId"],
          raw: true,
        })
      : [],
    scoped(model.studentResultModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds }, publishedAt: null },
      attributes: ["examinationSessionId", [fn("COUNT", col("student_result_id")), "cnt"]],
      group: ["examinationSessionId"],
      raw: true,
    }),
  ]);

  return {
    sessions,
    schedules,
    ...coverage,
    pendingQuestionPapers,
    unreturnedBundles,
    reviewEligibility,
    unpublishedHallTickets,
    pendingEvaluations,
    unpublishedResults,
  };
}

export async function getTimelineRecords({ examinationSessionId, startDate, endDate } = {}) {
  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));
  if (!sessionIds.length) return { sessions: [], schedules: [], seatCountMap: new Map() };

  const scheduleWhere = {
    examinationSessionId: { [Op.in]: sessionIds },
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (startDate && endDate) scheduleWhere.examDate = { [Op.between]: [startDate, endDate] };
  else if (startDate) scheduleWhere.examDate = { [Op.gte]: startDate };
  else if (endDate) scheduleWhere.examDate = { [Op.lte]: endDate };
  else scheduleWhere.examDate = { [Op.ne]: null };

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: scheduleWhere,
    attributes: [
      "examScheduleId",
      "examinationSessionId",
      "examDate",
      "examTime",
      "duration",
      "type",
      "maximumMarks",
      "term",
      "published",
      "subjectId",
      "examinationSessionSlotId",
    ],
    include: [
      { model: model.subjectModel, as: "subjectSchedule", attributes: ["subjectId", "subjectName", "subjectCode", "courseId"], required: false },
      { model: model.examinationSessionSlotModel, as: "examinationSessionSlot", attributes: ["examinationSessionSlotId", "slotNumber", "startTime", "endTime", "durationMinutes"], required: false },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        attributes: ["examScheduleRoomCapacityId", "capacity", "classRoomSectionId"],
        required: false,
        include: [{ model: model.classRoomModel, as: "classRoom", attributes: ["classRoomSectionId", "roomNumber"], required: false }],
      },
    ],
    order: [["examDate", "ASC"], ["examTime", "ASC"]],
  });

  const examScheduleIds = schedules.map((s) => Number(s.examScheduleId));
  const seatCountMap = examScheduleIds.length
    ? await examinationSessionRepository.countSeatsByExamScheduleIds(examScheduleIds)
    : new Map();

  return { sessions, schedules, seatCountMap };
}

export async function getPublishHistoryRecords({ examinationSessionId, publishType = "all", startDate, endDate } = {}) {
  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));
  if (!sessionIds.length) {
    return { sessions: [], publishedSessions: [], publishedSchedules: [], publishedHallTickets: [], publishedResults: [], userMap: new Map() };
  }

  const normalizedType = String(publishType || "all").toUpperCase();
  const want = (t) => normalizedType === "ALL" || normalizedType === t;

  const dateFilter = (field) => {
    if (!startDate && !endDate) return {};
    const cond = {};
    if (startDate) cond[Op.gte] = new Date(`${startDate}T00:00:00.000Z`);
    if (endDate) cond[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
    return { [field]: cond };
  };

  const publishedSessions = want("SESSION")
    ? sessions.filter((s) => s.status === "Published" || s.publishedAt != null)
    : [];

  const [publishedSchedules, publishedHallTickets, publishedResults] = await Promise.all([
    want("SCHEDULE")
      ? scoped(model.examScheduleModel).findAll({
          where: {
            examinationSessionId: { [Op.in]: sessionIds },
            published: true,
            examDate: { [Op.ne]: null },
            scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
            ...dateFilter("updatedAt"),
          },
          attributes: ["examScheduleId", "examinationSessionId", "examDate", "examTime", "term", "updatedBy", "updatedAt"],
          include: [{ model: model.subjectModel, as: "subjectSchedule", attributes: ["subjectId", "subjectName", "subjectCode"], required: false }],
          order: [["updatedAt", "DESC"]],
        })
      : [],
    want("HALL_TICKET")
      ? scoped(model.studentHallTicketModel).findAll({
          where: { examinationSessionId: { [Op.in]: sessionIds }, isPublished: true, publishedAt: { [Op.ne]: null }, ...dateFilter("publishedAt") },
          attributes: ["examinationSessionId", "publishedAt", [fn("COUNT", col("id")), "studentCount"]],
          group: ["examinationSessionId", "publishedAt"],
          order: [["publishedAt", "DESC"]],
          raw: true,
        })
      : [],
    want("RESULT")
      ? scoped(model.studentResultModel).findAll({
          where: { examinationSessionId: { [Op.in]: sessionIds }, publishedAt: { [Op.ne]: null }, ...dateFilter("publishedAt") },
          attributes: ["examinationSessionId", "publishBatchId", "publishedAt", [fn("COUNT", col("student_result_id")), "studentCount"]],
          group: ["examinationSessionId", "publishBatchId", "publishedAt"],
          order: [["publishedAt", "DESC"]],
          raw: true,
        })
      : [],
  ]);

  const userIds = [
    ...publishedSessions.map((s) => s.updatedBy),
    ...publishedSchedules.map((sch) => sch.updatedBy),
  ].filter(Boolean);

  return {
    sessions,
    publishedSessions,
    publishedSchedules,
    publishedHallTickets,
    publishedResults,
    userMap: await findUserMapByIds(userIds),
  };
}

export async function getOperationalHealthMetrics({ examinationSessionId, examDate, today } = {}) {
  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));

  if (!sessionIds.length) {
    return {
      sessions: [],
      schedules: [],
      roomCapacities: [],
      seatCountsByCapacityId: new Map(),
      invigilatorKeys: new Set(),
      bundles: [],
      questionPapers: [],
      attendanceRows: [],
      hallTickets: [],
      eligibilityRows: [],
      answerSheetRows: [],
      resultRows: [],
    };
  }

  const scheduleWhere = {
    examinationSessionId: { [Op.in]: sessionIds },
    scheduledStatus: { [Op.notIn]: EXAM_SCHEDULE_INACTIVE_STATUSES },
  };
  if (examDate) scheduleWhere.examDate = examDate;

  const allSchedules = await scoped(model.examScheduleModel).findAll({
    where: scheduleWhere,
    attributes: ["examScheduleId", "examinationSessionId", "examDate", "examinationSessionSlotId", "published", "scheduledStatus"],
    raw: true,
  });

  const allScheduleIds = allSchedules
    .filter((s) => s.scheduledStatus !== EXAM_SCHEDULE_STATUS.CANCEL)
    .map((s) => Number(s.examScheduleId));
  const schedules = examDate
    ? allSchedules.filter((s) => !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(s.scheduledStatus))
    : allSchedules.filter(
        (s) =>
          s.examDate != null &&
          !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(s.scheduledStatus),
      );
  const { scheduleIds, dates, slotIds } = extractScheduleLookups(schedules);

  const [coverage, bundles, questionPapers, attendanceRows, hallTickets, eligibilityRows, answerSheetRows, resultRows] =
    await Promise.all([
      getRoomAndInvigilatorCoverage(scheduleIds, dates, slotIds, true),
      dates.length && slotIds.length
        ? scoped(model.examRoomMaterialBundleModel).findAll({
            where: { examDate: { [Op.in]: dates }, examinationSessionSlotId: { [Op.in]: slotIds } },
            attributes: ["examRoomMaterialBundleId", "examDate", "examinationSessionSlotId", "classRoomSectionId", "status"],
            raw: true,
          })
        : [],
      allScheduleIds.length
        ? fetchScopedQuestionPapers({
            where: { examScheduleId: { [Op.in]: allScheduleIds } },
            attributes: ["id", "status", "finalApproval"],
          })
        : [],
      scheduleIds.length
        ? scoped(model.examAttendanceModel).findAll({
            where: { examScheduleId: { [Op.in]: scheduleIds } },
            attributes: ["attendanceStatus", [fn("COUNT", col("exam_attendance_id")), "cnt"]],
            group: ["attendanceStatus"],
            raw: true,
          })
        : [],
      scoped(model.studentHallTicketModel).findAll({
        where: { examinationSessionId: { [Op.in]: sessionIds } },
        attributes: ["id", "isPublished", "isBlocked"],
        raw: true,
      }),
      scoped(model.examinationSessionStudentModel).findAll({
        where: { examinationSessionId: { [Op.in]: sessionIds }, isActive: true },
        attributes: ["status", [fn("COUNT", col("examination_session_student_id")), "cnt"]],
        group: ["status"],
        raw: true,
      }),
      scheduleIds.length
        ? scoped(model.answerSheetQrModel).findAll({
            where: { examScheduleId: { [Op.in]: scheduleIds }, studentId: { [Op.ne]: null } },
            attributes: [
              [fn("COUNT", col("answer_sheet_qr.id")), "total"],
              [fn("SUM", model.sequelize.literal("CASE WHEN file_upload_id IS NOT NULL THEN 1 ELSE 0 END")), "scanned"],
              [fn("SUM", model.sequelize.literal("CASE WHEN marking_status = 'submit' THEN 1 ELSE 0 END")), "evaluated"],
              [
                fn(
                  "SUM",
                  model.sequelize.literal(
                    `CASE WHEN marking_status = 'pending' AND deadline_date IS NOT NULL AND deadline_date < ${model.sequelize.escape(today)} THEN 1 ELSE 0 END`,
                  ),
                ),
                "overduePending",
              ],
            ],
            raw: true,
          })
        : [],
      scoped(model.studentResultModel).findAll({
        where: { examinationSessionId: { [Op.in]: sessionIds } },
        attributes: [
          [fn("COUNT", col("student_result_id")), "generated"],
          [fn("SUM", model.sequelize.literal("CASE WHEN published_at IS NOT NULL THEN 1 ELSE 0 END")), "published"],
        ],
        raw: true,
      }),
    ]);

  return {
    sessions,
    schedules,
    ...coverage,
    bundles,
    questionPapers,
    attendanceRows,
    hallTickets,
    eligibilityRows,
    answerSheetRows,
    resultRows,
  };
}
