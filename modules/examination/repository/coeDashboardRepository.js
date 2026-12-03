import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import * as examinationSessionRepository from "./examinationSessionRepository.js";
import { QUESTION_STATUS } from "../../../constant.js";

function toInt(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Resolve scoped examination session rows (optionally narrowed to one ID or filters).
 */
export async function findScopedSessions(filters = {}, options = {}) {
  const where = {};
  if (filters.examinationSessionId != null) {
    where.examinationSessionId = Number(filters.examinationSessionId);
  }
  if (filters.status && !["all", "running", "schedulingEvaluation", "result"].includes(filters.status)) {
    where.status = filters.status;
  }
  if (filters.assessmentTypeId != null) {
    where.assessmentTypeId = Number(filters.assessmentTypeId);
  }
  if (filters.executionType) {
    where.executionType = filters.executionType;
  }
  if (filters.search) {
    where[Op.or] = [
      { sessionName: { [Op.like]: `%${filters.search}%` } },
      { executionType: { [Op.like]: `%${filters.search}%` } },
      { executionProfile: { [Op.like]: `%${filters.search}%` } },
    ];
  }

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
      "createdBy",
      "updatedBy",
      "createdAt",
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

  const rows = await model.users.findAll({
    where: { userId: { [Op.in]: uniqueIds } },
    attributes: ["userId", "userName", "email"],
    raw: true,
    transaction: options.transaction,
  });

  const map = new Map();
  for (const row of rows) {
    map.set(Number(row.userId), {
      userId: Number(row.userId),
      userName: row.userName,
      email: row.email,
    });
  }
  return map;
}

/**
 * Aggregated COE overview metrics across all scoped sessions (or one session).
 */
export async function getOverviewMetrics({ examinationSessionId, today } = {}) {
  const baseStats = await examinationSessionRepository.getDashboardOverviewStats({
    examinationSessionId,
    today,
  });

  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));

  let publishedSessions = 0;
  let draftSessions = 0;
  let ongoingSessions = 0;
  for (const s of sessions) {
    if (s.status === "Published") publishedSessions += 1;
    else draftSessions += 1;
    if (s.examStartDate && s.examEndDate && s.examStartDate <= today && today <= s.examEndDate) {
      ongoingSessions += 1;
    } else if (s.examStartDate && !s.examEndDate && s.examStartDate === today) {
      ongoingSessions += 1;
    }
  }

  if (!sessionIds.length) {
    return {
      baseStats,
      sessions: { total: 0, published: 0, draft: 0, ongoing: 0 },
      exams: { total: 0, today: 0, upcoming: 0, completed: 0, published: 0 },
      eligibility: { ready: 0, approved: 0, review: 0, blocked: 0, total: 0 },
      hallTickets: { generated: 0, published: 0, blocked: 0, pendingPublish: 0 },
      questionPapers: { total: 0, pending: 0, approved: 0, rejected: 0, finalApproved: 0 },
      bundles: { total: 0, preparing: 0, issued: 0, returned: 0, notReturned: 0 },
      answerSheets: { evaluated: 0 },
      results: { generated: 0, published: 0, pendingPublish: 0 },
    };
  }

  const scheduleRows = await scoped(model.examScheduleModel).findAll({
    where: { examinationSessionId: { [Op.in]: sessionIds } },
    attributes: [
      "examScheduleId",
      "examDate",
      "examinationSessionSlotId",
      "published",
    ],
    raw: true,
  });

  const scheduleIds = [];
  const dates = [];
  const slotIds = [];
  const dateSet = new Set();
  const slotSet = new Set();

  let upcomingExams = 0;
  let completedExams = 0;
  let todayExams = 0;
  let publishedExams = 0;

  for (const sch of scheduleRows) {
    scheduleIds.push(Number(sch.examScheduleId));
    if (sch.published) publishedExams += 1;
    if (sch.examDate === today) todayExams += 1;
    else if (sch.examDate > today) upcomingExams += 1;
    else if (sch.examDate < today) completedExams += 1;

    if (sch.examDate && !dateSet.has(sch.examDate)) {
      dateSet.add(sch.examDate);
      dates.push(sch.examDate);
    }
    const slotId = Number(sch.examinationSessionSlotId);
    if (slotId && !slotSet.has(slotId)) {
      slotSet.add(slotId);
      slotIds.push(slotId);
    }
  }

  const [
    eligibilityCounts,
    hallTicketsGenerated,
    hallTicketsPublished,
    hallTicketsBlocked,
    qpStatusCounts,
    qpFinalApproved,
    bundleStatusCounts,
    evaluatedSheets,
    resultsGenerated,
    resultsPublished,
  ] = await Promise.all([
    scoped(model.examinationSessionEligibilityModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: ["status", [fn("COUNT", col("examination_session_eligibility_id")), "cnt"]],
      group: ["status"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).count({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
    }),
    scoped(model.studentHallTicketModel).count({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        isPublished: true,
        isBlocked: false,
      },
    }),
    scoped(model.studentHallTicketModel).count({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        isBlocked: true,
      },
    }),
    scheduleIds.length
      ? model.questionPaperModel.findAll({
          where: { examScheduleId: { [Op.in]: scheduleIds } },
          attributes: ["status", [fn("COUNT", col("question_paper.id")), "cnt"]],
          include: [
            {
              model: model.examScheduleModel,
              as: "examSchedule",
              required: true,
              attributes: [],
              where: buildScope(model.examScheduleModel),
            },
          ],
          group: ["question_paper.status"],
          raw: true,
        })
      : [],
    scheduleIds.length
      ? model.questionPaperModel.count({
          where: {
            examScheduleId: { [Op.in]: scheduleIds },
            finalApproval: QUESTION_STATUS.APPROVED,
          },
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
          where: {
            examDate: { [Op.in]: dates },
            examinationSessionSlotId: { [Op.in]: slotIds },
          },
          attributes: ["status", [fn("COUNT", col("exam_room_material_bundle_id")), "cnt"]],
          group: ["status"],
          raw: true,
        })
      : [],
    scheduleIds.length
      ? scoped(model.answerSheetQrModel).count({
          where: {
            examScheduleId: { [Op.in]: scheduleIds },
            markingStatus: "submit",
          },
        })
      : 0,
    scoped(model.studentResultModel).count({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
    }),
    scoped(model.studentResultModel).count({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        publishedAt: { [Op.ne]: null },
      },
    }),
  ]);

  const eligibility = { ready: 0, approved: 0, review: 0, blocked: 0, total: 0 };
  for (const row of eligibilityCounts) {
    const c = toInt(row.cnt);
    eligibility.total += c;
    if (row.status === "READY") eligibility.ready += c;
    else if (row.status === "APPROVED") eligibility.approved += c;
    else if (row.status === "REVIEW") eligibility.review += c;
    else if (row.status === "BLOCKED") eligibility.blocked += c;
  }

  const questionPapers = {
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    finalApproved: toInt(qpFinalApproved),
  };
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

  const htGen = toInt(hallTicketsGenerated);
  const htPub = toInt(hallTicketsPublished);
  const htBlk = toInt(hallTicketsBlocked);
  const resGen = toInt(resultsGenerated);
  const resPub = toInt(resultsPublished);

  return {
    baseStats,
    sessions: {
      total: sessions.length,
      published: publishedSessions,
      draft: draftSessions,
      ongoing: ongoingSessions,
    },
    exams: {
      total: scheduleRows.length,
      today: todayExams,
      upcoming: upcomingExams,
      completed: completedExams,
      published: publishedExams,
    },
    eligibility,
    hallTickets: {
      generated: htGen,
      published: htPub,
      blocked: htBlk,
      pendingPublish: Math.max(0, htGen - htPub - htBlk),
    },
    questionPapers,
    bundles,
    answerSheets: {
      evaluated: toInt(evaluatedSheets),
    },
    results: {
      generated: resGen,
      published: resPub,
      pendingPublish: Math.max(0, resGen - resPub),
    },
  };
}

/**
 * Fetch batch operational counts for a page of session IDs (single query pass, no N+1).
 */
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
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: [
        "examinationSessionId",
        "published",
        [fn("COUNT", col("exam_schedule_id")), "cnt"],
      ],
      group: ["examinationSessionId", "published"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: [
        "examinationSessionId",
        "isPublished",
        [fn("COUNT", col("id")), "cnt"],
      ],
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
          where: {
            examinationSessionId: { [Op.in]: sessionIds },
            ...buildScope(model.examScheduleModel),
          },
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
    scoped(model.examinationSessionEligibilityModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: [
        "examinationSessionId",
        "status",
        [fn("COUNT", col("examination_session_eligibility_id")), "cnt"],
      ],
      group: ["examinationSessionId", "status"],
      raw: true,
    }),
  ]);

  const schedulesBySession = new Map();
  for (const row of scheduleRows) {
    const sid = Number(row.examinationSessionId);
    const entry = schedulesBySession.get(sid) || { total: 0, published: 0 };
    const cnt = toInt(row.cnt);
    entry.total += cnt;
    if (row.published) entry.published += cnt;
    schedulesBySession.set(sid, entry);
  }

  const hallTicketsBySession = new Map();
  for (const row of htRows) {
    const sid = Number(row.examinationSessionId);
    const entry = hallTicketsBySession.get(sid) || { generated: 0, published: 0 };
    const cnt = toInt(row.cnt);
    entry.generated += cnt;
    if (row.isPublished) entry.published += cnt;
    hallTicketsBySession.set(sid, entry);
  }

  const answerSheetsBySession = new Map();
  for (const row of sheetRows) {
    const sid = Number(row.examinationSessionId);
    answerSheetsBySession.set(sid, {
      total: toInt(row.total),
      scanned: toInt(row.scanned),
      evaluated: toInt(row.evaluated),
    });
  }

  const resultsBySession = new Map();
  for (const row of resultRows) {
    const sid = Number(row.examinationSessionId);
    resultsBySession.set(sid, {
      generated: toInt(row.generated),
      published: toInt(row.published),
    });
  }

  const eligibilityBySession = new Map();
  for (const row of eligRows) {
    const sid = Number(row.examinationSessionId);
    const entry = eligibilityBySession.get(sid) || {
      ready: 0,
      approved: 0,
      review: 0,
      blocked: 0,
      total: 0,
    };
    const cnt = toInt(row.cnt);
    entry.total += cnt;
    if (row.status === "READY") entry.ready += cnt;
    else if (row.status === "APPROVED") entry.approved += cnt;
    else if (row.status === "REVIEW") entry.review += cnt;
    else if (row.status === "BLOCKED") entry.blocked += cnt;
    eligibilityBySession.set(sid, entry);
  }

  return {
    schedulesBySession,
    hallTicketsBySession,
    answerSheetsBySession,
    resultsBySession,
    eligibilityBySession,
  };
}

/**
 * Fetch signals used to build COE critical actions.
 */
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

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: { examinationSessionId: { [Op.in]: sessionIds } },
    attributes: [
      "examScheduleId",
      "examinationSessionId",
      "examDate",
      "examTime",
      "examinationSessionSlotId",
      "published",
      "subjectId",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "subjectName", "subjectCode"],
        required: false,
      },
    ],
    raw: true,
    nest: true,
  });

  const scheduleIds = schedules.map((s) => Number(s.examScheduleId));
  const dates = [...new Set(schedules.map((s) => s.examDate).filter(Boolean))];
  const slotIds = [...new Set(schedules.map((s) => Number(s.examinationSessionSlotId)).filter(Boolean))];

  const [
    roomCapacities,
    invigilators,
    pendingQuestionPapers,
    unreturnedBundles,
    reviewEligibility,
    unpublishedHallTickets,
    pendingEvaluations,
    unpublishedResults,
  ] = await Promise.all([
    scheduleIds.length
      ? scoped(model.examScheduleRoomCapacityModel).findAll({
          where: { examScheduleId: { [Op.in]: scheduleIds } },
          attributes: [
            "examScheduleRoomCapacityId",
            "examScheduleId",
            "classRoomSectionId",
          ],
          raw: true,
        })
      : [],
    dates.length && slotIds.length
      ? scoped(model.examInvigilatorAssignmentModel).findAll({
          where: {
            examDate: { [Op.in]: dates },
            examinationSessionSlotId: { [Op.in]: slotIds },
          },
          attributes: ["examDate", "examinationSessionSlotId", "classRoomSectionId"],
          raw: true,
        })
      : [],
    scheduleIds.length
      ? model.questionPaperModel.findAll({
          where: {
            examScheduleId: { [Op.in]: scheduleIds },
            [Op.or]: [
              { status: QUESTION_STATUS.PENDING },
              {
                status: QUESTION_STATUS.APPROVED,
                finalApproval: QUESTION_STATUS.PENDING,
              },
            ],
          },
          attributes: ["id", "name", "examScheduleId", "status", "finalApproval"],
          include: [
            {
              model: model.examScheduleModel,
              as: "examSchedule",
              required: true,
              attributes: ["examinationSessionId", "examDate"],
              where: buildScope(model.examScheduleModel),
            },
          ],
          raw: true,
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
          attributes: [
            "examRoomMaterialBundleId",
            "bundleCode",
            "examDate",
            "examinationSessionSlotId",
            "classRoomSectionId",
            "status",
          ],
          raw: true,
        })
      : [],
    scoped(model.examinationSessionEligibilityModel).findAll({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        status: { [Op.in]: ["REVIEW", "BLOCKED"] },
      },
      attributes: [
        "examinationSessionId",
        "status",
        [fn("COUNT", col("examination_session_eligibility_id")), "cnt"],
      ],
      group: ["examinationSessionId", "status"],
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findAll({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        isPublished: false,
        isBlocked: false,
      },
      attributes: [
        "examinationSessionId",
        [fn("COUNT", col("id")), "cnt"],
      ],
      group: ["examinationSessionId"],
      raw: true,
    }),
    scheduleIds.length
      ? scoped(model.answerSheetQrModel).findAll({
          where: {
            examScheduleId: { [Op.in]: scheduleIds },
            studentId: { [Op.ne]: null },
            markingStatus: "pending",
            [Op.or]: [
              { fileUploadId: { [Op.ne]: null } },
              { deadlineDate: { [Op.lt]: today } },
            ],
          },
          attributes: [
            "id",
            "examScheduleId",
            "deadlineDate",
            "fileUploadId",
          ],
          raw: true,
        })
      : [],
    scoped(model.studentResultModel).findAll({
      where: {
        examinationSessionId: { [Op.in]: sessionIds },
        publishedAt: null,
      },
      attributes: [
        "examinationSessionId",
        [fn("COUNT", col("student_result_id")), "cnt"],
      ],
      group: ["examinationSessionId"],
      raw: true,
    }),
  ]);

  const capacityIds = roomCapacities.map((rc) => Number(rc.examScheduleRoomCapacityId));
  const seatCountRows = capacityIds.length
    ? await model.studentExamSeatModel.findAll({
        where: { examScheduleRoomCapacityId: { [Op.in]: capacityIds } },
        attributes: [
          "examScheduleRoomCapacityId",
          [fn("COUNT", col("student_exam_seat_id")), "cnt"],
        ],
        group: ["examScheduleRoomCapacityId"],
        raw: true,
      })
    : [];

  const seatCountsByCapacityId = new Map();
  for (const row of seatCountRows) {
    seatCountsByCapacityId.set(Number(row.examScheduleRoomCapacityId), toInt(row.cnt));
  }

  const invigilatorKeys = new Set();
  for (const inv of invigilators) {
    invigilatorKeys.add(
      `${inv.examDate}|${Number(inv.examinationSessionSlotId)}|${Number(inv.classRoomSectionId)}`,
    );
  }

  return {
    sessions,
    schedules,
    roomCapacities,
    seatCountsByCapacityId,
    invigilatorKeys,
    pendingQuestionPapers,
    unreturnedBundles,
    reviewEligibility,
    unpublishedHallTickets,
    pendingEvaluations,
    unpublishedResults,
  };
}

/**
 * Fetch sessions and exam schedules for the COE timeline view.
 */
export async function getTimelineRecords({ examinationSessionId, startDate, endDate } = {}) {
  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));

  if (!sessionIds.length) {
    return { sessions: [], schedules: [], seatCountMap: new Map() };
  }

  const scheduleWhere = {
    examinationSessionId: { [Op.in]: sessionIds },
  };
  if (startDate && endDate) {
    scheduleWhere.examDate = { [Op.between]: [startDate, endDate] };
  } else if (startDate) {
    scheduleWhere.examDate = { [Op.gte]: startDate };
  } else if (endDate) {
    scheduleWhere.examDate = { [Op.lte]: endDate };
  }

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
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
        required: false,
      },
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        attributes: [
          "examinationSessionSlotId",
          "slotNumber",
          "startTime",
          "endTime",
          "durationMinutes",
        ],
        required: false,
      },
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        attributes: ["examScheduleRoomCapacityId", "capacity", "classRoomSectionId"],
        required: false,
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            attributes: ["classRoomSectionId", "roomNumber"],
            required: false,
          },
        ],
      },
    ],
    order: [
      ["examDate", "ASC"],
      ["examTime", "ASC"],
    ],
  });

  const examScheduleIds = schedules.map((s) => Number(s.examScheduleId));
  const seatCountMap = examScheduleIds.length
    ? await examinationSessionRepository.countSeatsByExamScheduleIds(examScheduleIds)
    : new Map();

  return { sessions, schedules, seatCountMap };
}

/**
 * Fetch publish records across examination sessions, schedules, hall tickets, and results.
 */
export async function getPublishHistoryRecords({
  examinationSessionId,
  publishType = "all",
  startDate,
  endDate,
} = {}) {
  const sessions = await findScopedSessions({ examinationSessionId });
  const sessionIds = sessions.map((s) => Number(s.examinationSessionId));

  if (!sessionIds.length) {
    return {
      sessions: [],
      publishedSessions: [],
      publishedSchedules: [],
      publishedHallTickets: [],
      publishedResults: [],
      userMap: new Map(),
    };
  }

  const normalizedType = String(publishType || "all").toUpperCase();
  const wantAll = normalizedType === "ALL";

  const dateFilter = (fieldName) => {
    if (!startDate && !endDate) return undefined;
    const cond = {};
    if (startDate) cond[Op.gte] = new Date(`${startDate}T00:00:00.000Z`);
    if (endDate) cond[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
    return { [fieldName]: cond };
  };

  const publishedSessions = wantAll || normalizedType === "SESSION"
    ? sessions.filter((s) => s.status === "Published" || s.publishedAt != null)
    : [];

  const [publishedSchedules, publishedHallTickets, publishedResults] = await Promise.all([
    wantAll || normalizedType === "SCHEDULE"
      ? scoped(model.examScheduleModel).findAll({
          where: {
            examinationSessionId: { [Op.in]: sessionIds },
            published: true,
            ...(dateFilter("updatedAt") || {}),
          },
          attributes: [
            "examScheduleId",
            "examinationSessionId",
            "examDate",
            "examTime",
            "term",
            "updatedBy",
            "updatedAt",
          ],
          include: [
            {
              model: model.subjectModel,
              as: "subjectSchedule",
              attributes: ["subjectId", "subjectName", "subjectCode"],
              required: false,
            },
          ],
          order: [["updatedAt", "DESC"]],
        })
      : [],
    wantAll || normalizedType === "HALL_TICKET"
      ? scoped(model.studentHallTicketModel).findAll({
          where: {
            examinationSessionId: { [Op.in]: sessionIds },
            isPublished: true,
            publishedAt: { [Op.ne]: null },
            ...(dateFilter("publishedAt") || {}),
          },
          attributes: [
            "examinationSessionId",
            "publishedAt",
            [fn("COUNT", col("id")), "studentCount"],
          ],
          group: ["examinationSessionId", "publishedAt"],
          order: [["publishedAt", "DESC"]],
          raw: true,
        })
      : [],
    wantAll || normalizedType === "RESULT"
      ? scoped(model.studentResultModel).findAll({
          where: {
            examinationSessionId: { [Op.in]: sessionIds },
            publishedAt: { [Op.ne]: null },
            ...(dateFilter("publishedAt") || {}),
          },
          attributes: [
            "examinationSessionId",
            "publishBatchId",
            "publishedAt",
            [fn("COUNT", col("student_result_id")), "studentCount"],
          ],
          group: ["examinationSessionId", "publishBatchId", "publishedAt"],
          order: [["publishedAt", "DESC"]],
          raw: true,
        })
      : [],
  ]);

  const userIds = [];
  for (const s of publishedSessions) {
    if (s.updatedBy) userIds.push(s.updatedBy);
  }
  for (const sch of publishedSchedules) {
    if (sch.updatedBy) userIds.push(sch.updatedBy);
  }

  const userMap = await findUserMapByIds(userIds);

  return {
    sessions,
    publishedSessions,
    publishedSchedules,
    publishedHallTickets,
    publishedResults,
    userMap,
  };
}

/**
 * Fetch detailed metrics across operational pillars for COE operational health.
 */
export async function getOperationalHealthMetrics({
  examinationSessionId,
  examDate,
  today,
} = {}) {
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
  };
  if (examDate) {
    scheduleWhere.examDate = examDate;
  }

  const schedules = await scoped(model.examScheduleModel).findAll({
    where: scheduleWhere,
    attributes: [
      "examScheduleId",
      "examinationSessionId",
      "examDate",
      "examinationSessionSlotId",
      "published",
    ],
    raw: true,
  });

  const scheduleIds = schedules.map((s) => Number(s.examScheduleId));
  const dates = [...new Set(schedules.map((s) => s.examDate).filter(Boolean))];
  const slotIds = [
    ...new Set(schedules.map((s) => Number(s.examinationSessionSlotId)).filter(Boolean)),
  ];

  const [
    roomCapacities,
    invigilators,
    bundles,
    questionPapers,
    attendanceRows,
    hallTickets,
    eligibilityRows,
    answerSheetRows,
    resultRows,
  ] = await Promise.all([
    scheduleIds.length
      ? scoped(model.examScheduleRoomCapacityModel).findAll({
          where: { examScheduleId: { [Op.in]: scheduleIds } },
          attributes: [
            "examScheduleRoomCapacityId",
            "examScheduleId",
            "classRoomSectionId",
            "capacity",
            "status",
          ],
          raw: true,
        })
      : [],
    dates.length && slotIds.length
      ? scoped(model.examInvigilatorAssignmentModel).findAll({
          where: {
            examDate: { [Op.in]: dates },
            examinationSessionSlotId: { [Op.in]: slotIds },
          },
          attributes: ["examDate", "examinationSessionSlotId", "classRoomSectionId"],
          raw: true,
        })
      : [],
    dates.length && slotIds.length
      ? scoped(model.examRoomMaterialBundleModel).findAll({
          where: {
            examDate: { [Op.in]: dates },
            examinationSessionSlotId: { [Op.in]: slotIds },
          },
          attributes: [
            "examRoomMaterialBundleId",
            "examDate",
            "examinationSessionSlotId",
            "classRoomSectionId",
            "status",
          ],
          raw: true,
        })
      : [],
    scheduleIds.length
      ? model.questionPaperModel.findAll({
          where: { examScheduleId: { [Op.in]: scheduleIds } },
          attributes: ["id", "status", "finalApproval"],
          include: [
            {
              model: model.examScheduleModel,
              as: "examSchedule",
              required: true,
              attributes: [],
              where: buildScope(model.examScheduleModel),
            },
          ],
          raw: true,
        })
      : [],
    scheduleIds.length
      ? scoped(model.examAttendanceModel).findAll({
          where: { examScheduleId: { [Op.in]: scheduleIds } },
          attributes: [
            "attendanceStatus",
            [fn("COUNT", col("exam_attendance_id")), "cnt"],
          ],
          group: ["attendanceStatus"],
          raw: true,
        })
      : [],
    scoped(model.studentHallTicketModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: ["id", "isPublished", "isBlocked"],
      raw: true,
    }),
    scoped(model.examinationSessionEligibilityModel).findAll({
      where: { examinationSessionId: { [Op.in]: sessionIds } },
      attributes: [
        "status",
        [fn("COUNT", col("examination_session_eligibility_id")), "cnt"],
      ],
      group: ["status"],
      raw: true,
    }),
    scheduleIds.length
      ? scoped(model.answerSheetQrModel).findAll({
          where: {
            examScheduleId: { [Op.in]: scheduleIds },
            studentId: { [Op.ne]: null },
          },
          attributes: [
            [fn("COUNT", col("answer_sheet_qr.id")), "total"],
            [
              fn(
                "SUM",
                model.sequelize.literal(
                  "CASE WHEN file_upload_id IS NOT NULL THEN 1 ELSE 0 END",
                ),
              ),
              "scanned",
            ],
            [
              fn(
                "SUM",
                model.sequelize.literal(
                  "CASE WHEN marking_status = 'submit' THEN 1 ELSE 0 END",
                ),
              ),
              "evaluated",
            ],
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
        [
          fn(
            "SUM",
            model.sequelize.literal("CASE WHEN published_at IS NOT NULL THEN 1 ELSE 0 END"),
          ),
          "published",
        ],
      ],
      raw: true,
    }),
  ]);

  const capacityIds = roomCapacities.map((rc) => Number(rc.examScheduleRoomCapacityId));
  const seatCountRows = capacityIds.length
    ? await model.studentExamSeatModel.findAll({
        where: { examScheduleRoomCapacityId: { [Op.in]: capacityIds } },
        attributes: [
          "examScheduleRoomCapacityId",
          [fn("COUNT", col("student_exam_seat_id")), "cnt"],
        ],
        group: ["examScheduleRoomCapacityId"],
        raw: true,
      })
    : [];

  const seatCountsByCapacityId = new Map();
  for (const row of seatCountRows) {
    seatCountsByCapacityId.set(Number(row.examScheduleRoomCapacityId), toInt(row.cnt));
  }

  const invigilatorKeys = new Set();
  for (const inv of invigilators) {
    invigilatorKeys.add(
      `${inv.examDate}|${Number(inv.examinationSessionSlotId)}|${Number(inv.classRoomSectionId)}`,
    );
  }

  return {
    sessions,
    schedules,
    roomCapacities,
    seatCountsByCapacityId,
    invigilatorKeys,
    bundles,
    questionPapers,
    attendanceRows,
    hallTickets,
    eligibilityRows,
    answerSheetRows,
    resultRows,
  };
}
