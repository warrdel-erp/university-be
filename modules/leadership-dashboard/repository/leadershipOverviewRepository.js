import { Op, fn, col, where } from "sequelize";
import * as model from "../../../models/index.js";
import { ROLES } from "../../../const/roles.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { formatQueryDate, parseLocalDateOnly } from "../../../utility/helper.js";
import { EXAM_SCHEDULE_ACTIVE_STATUSES } from "../../../constant.js";
import {
  ayScopeOptions,
  buildActiveStudentWhere,
  classifySessionStatus,
  formatShortTime,
  isPresentAttendance,
  resolveTermNumbers,
  roundPercent,
  timeStringToMinutes,
} from "../utils/leadershipHelpers.js";

/**
 * Fetches total, teaching, and non-teaching employee counts within scope.
 */
export async function getEmployeeOverview({ campusId } = {}) {
  const employeeWhere = campusId != null ? { campusId } : undefined;

  const [totalEmployees, teachingCount] = await Promise.all([
    scoped(model.employeeModel).count({ where: employeeWhere }),
    scoped(model.employeeModel).count({
      where: employeeWhere,
      include: [
        {
          model: model.roleModel,
          as: "employeeRole",
          attributes: [],
          required: true,
          where: where(fn("UPPER", col("employeeRole.role")), ROLES.TEACHER),
        },
      ],
      distinct: true,
      col: "employee_id",
    }),
  ]);

  return {
    totalEmployees,
    teachingCount,
    nonTeachingCount: Math.max(0, totalEmployees - teachingCount),
  };
}

/**
 * Fetches dated timetable cells for a specific date, respecting published routines and scope.
 */
async function fetchDatedSessionsForDate({ campusId, academicYearId, term, date }) {
  const routineWhere = {
    isPublish: true,
    ...buildScope(model.timeTableRoutineModel, ayScopeOptions(academicYearId)),
    ...(campusId != null ? { campusId } : {}),
    ...(academicYearId != null ? { academicYearId } : {}),
  };

  const termNumbers = resolveTermNumbers(term);
  const termInclude = {
    model: model.classSectionTermModel,
    as: "timeTableClassSectionTerm",
    attributes: ["classSectionTermId", "term"],
    required: termNumbers != null,
    ...(termNumbers != null ? { where: { term: { [Op.in]: termNumbers } } } : {}),
  };

  return model.timeTableCellDateWiseModel.findAll({
    attributes: ["timeTableCellDateWiseId", "timeTableCellId", "date", "subjectId", "electiveSubjectId"],
    where: { date },
    include: [
      {
        model: model.timeTableCellModel,
        as: "timeTableCell",
        required: true,
        attributes: ["timeTableCellId", "timeTableRoutineId", "timeTableCreationId", "subjectId", "electiveSubjectId"],
        include: [
          {
            model: model.timeTableRoutineModel,
            as: "timeTableRoutine",
            required: true,
            attributes: ["timeTableRoutineId", "classSectionTermId", "courseId", "campusId", "academicYearId"],
            where: routineWhere,
            include: [termInclude],
          },
          {
            model: model.timeTableStructurePeriodsModel,
            as: "timeTablecreation",
            required: true,
            attributes: ["timeTableCreationId", "startTime", "endTime", "isBreak"],
            where: {
              [Op.or]: [{ isBreak: false }, { isBreak: { [Op.is]: null } }],
            },
          },
        ],
      },
    ],
  });
}

/**
 * Computes today's student attendance, employee attendance, academic sessions, and schedule.
 */
export async function getInstitutionTodayData({ campusId, academicYearId, term, date } = {}) {
  const targetDate = formatQueryDate(date);
  const now = new Date();

  const datedRows = await fetchDatedSessionsForDate({
    campusId,
    academicYearId,
    term,
    date: targetDate,
  });

  const cellIds = [];
  const sectionTermSessionCounts = new Map();
  const electiveSessionCounts = new Map();

  for (const row of datedRows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    const cellId = Number(plain.timeTableCellDateWiseId);
    cellIds.push(cellId);

    const routine = plain.timeTableCell?.timeTableRoutine;
    const sectionTermId = routine?.classSectionTermId;
    const electiveId = plain.electiveSubjectId ?? plain.timeTableCell?.electiveSubjectId;

    if (electiveId != null) {
      electiveSessionCounts.set(Number(electiveId), (electiveSessionCounts.get(Number(electiveId)) || 0) + 1);
    } else if (sectionTermId != null) {
      sectionTermSessionCounts.set(Number(sectionTermId), (sectionTermSessionCounts.get(Number(sectionTermId)) || 0) + 1);
    }
  }

  const [attendanceRows, lessonMappingRows, sectionStudentCounts, electiveStudentCounts, employeeToday, scheduleItems] =
    await Promise.all([
      cellIds.length > 0
        ? scoped(model.attendanceModel, ayScopeOptions(academicYearId)).findAll({
            where: { timeTableCellDateWiseId: { [Op.in]: cellIds } },
            attributes: ["attendanceId", "timeTableCellDateWiseId", "attendanceStatus"],
            raw: true,
          })
        : Promise.resolve([]),
      cellIds.length > 0
        ? scoped(model.lessonMappingModel).findAll({
            where: { timeTableCellDateWiseId: { [Op.in]: cellIds } },
            attributes: ["lessonMappingId", "timeTableCellDateWiseId"],
            raw: true,
          })
        : Promise.resolve([]),
      sectionTermSessionCounts.size > 0
        ? scoped(model.studentModel).findAll({
            where: {
              ...buildActiveStudentWhere(campusId),
              classSectionTermId: { [Op.in]: Array.from(sectionTermSessionCounts.keys()) },
            },
            attributes: [
              "classSectionTermId",
              [fn("COUNT", col("student_id")), "studentCount"],
            ],
            group: ["classSectionTermId"],
            raw: true,
          })
        : Promise.resolve([]),
      electiveSessionCounts.size > 0
        ? model.studentElectiveSubjectModel.findAll({
            where: {
              electiveSubjectId: { [Op.in]: Array.from(electiveSessionCounts.keys()) },
              ...buildScope(model.studentElectiveSubjectModel),
            },
            attributes: [
              "electiveSubjectId",
              [fn("COUNT", col("student_id")), "studentCount"],
            ],
            group: ["electiveSubjectId"],
            raw: true,
          })
        : Promise.resolve([]),
      getTodayEmployeeAttendance({ campusId, academicYearId, date: targetDate }),
      getTodayScheduleItems({ academicYearId, date: targetDate }),
    ]);

  // Student Attendance aggregation
  let presentCount = 0;
  let absentCount = 0;
  let otherLeavesCount = 0;
  const activeCellIds = new Set();

  for (const att of attendanceRows) {
    activeCellIds.add(Number(att.timeTableCellDateWiseId));
    if (isPresentAttendance(att.attendanceStatus)) {
      presentCount += 1;
    } else if (att.attendanceStatus === "Absent") {
      absentCount += 1;
    } else if (att.attendanceStatus !== "Holiday") {
      otherLeavesCount += 1;
    }
  }
  for (const lm of lessonMappingRows) {
    activeCellIds.add(Number(lm.timeTableCellDateWiseId));
  }

  let expectedDueRecords = 0;
  for (const row of sectionStudentCounts) {
    const periods = sectionTermSessionCounts.get(Number(row.classSectionTermId)) || 0;
    expectedDueRecords += Number(row.studentCount) * periods;
  }
  for (const row of electiveStudentCounts) {
    const periods = electiveSessionCounts.get(Number(row.electiveSubjectId)) || 0;
    expectedDueRecords += Number(row.studentCount) * periods;
  }

  const recordedCount = attendanceRows.length;
  const dueCount = Math.max(recordedCount, expectedDueRecords);
  const pendingCount = Math.max(0, dueCount - recordedCount);
  const studentAttendanceDenominator = presentCount + absentCount;

  // Academic sessions breakdown
  const sessionCounts = {
    scheduled: datedRows.length,
    completed: 0,
    inProgress: 0,
    upcoming: 0,
    missed: 0,
  };

  for (const row of datedRows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    const period = plain.timeTableCell?.timeTablecreation;
    const status = classifySessionStatus({
      dateStr: targetDate,
      startTime: period?.startTime,
      endTime: period?.endTime,
      now,
      hasActivity: activeCellIds.has(Number(plain.timeTableCellDateWiseId)),
    });

    if (status === "Completed") sessionCounts.completed += 1;
    else if (status === "In Progress") sessionCounts.inProgress += 1;
    else if (status === "Upcoming") sessionCounts.upcoming += 1;
    else if (status === "Missed") sessionCounts.missed += 1;
  }

  return {
    date: targetDate,
    studentAttendance: {
      available: true,
      ratePct: roundPercent(presentCount, studentAttendanceDenominator),
      present: presentCount,
      absent: absentCount,
      otherLeaves: otherLeavesCount,
      pending: pendingCount,
      recorded: recordedCount,
      due: dueCount,
      recordingCoveragePct: roundPercent(recordedCount, dueCount),
    },
    employeeAttendance: employeeToday,
    academicSessions: {
      available: true,
      ...sessionCounts,
      substitutes: {
        available: false,
        assigned: null,
        pending: null,
        reason: "Date-wise substitute request/assignment tracking is not modeled in teacher_substitute",
      },
    },
    todaysSchedule: scheduleItems,
  };
}

/**
 * Computes today's employee attendance (scheduled vs present vs on leave).
 */
async function getTodayEmployeeAttendance({ campusId, academicYearId, date }) {
  const employeeIncludeWhere = {
    ...buildScope(model.employeeModel),
    ...(campusId != null ? { campusId } : {}),
  };

  const assignments = await model.scheduleAssignModel.findAll({
    attributes: ["scheduleAssignId", "userId"],
    include: [
      {
        model: model.employeeModel,
        as: "employeeSchedule",
        required: true,
        attributes: ["employeeId", "userId"],
        where: employeeIncludeWhere,
      },
    ],
    raw: true,
  });

  const scheduledUserIds = new Set();
  const assignIdToUserId = new Map();
  for (const item of assignments) {
    scheduledUserIds.add(Number(item.userId));
    assignIdToUserId.set(Number(item.scheduleAssignId), Number(item.userId));
  }

  const assignIds = Array.from(assignIdToUserId.keys());

  const [checkIns, approvedLeaves] = await Promise.all([
    assignIds.length > 0
      ? scoped(model.teacherAttendeceModel, ayScopeOptions(academicYearId)).findAll({
          where: {
            scheduleAssignId: { [Op.in]: assignIds },
            ...(academicYearId != null ? { academicYearId } : {}),
            [Op.and]: [where(fn("DATE", col("teacher_attendence.date")), date)],
          },
          attributes: ["scheduleAssignId"],
          raw: true,
        })
      : Promise.resolve([]),
    scoped(model.leaveRequestModel).findAll({
      where: {
        ...(campusId != null ? { campusId } : {}),
        status: "approved",
        startDate: { [Op.lte]: date },
        endDate: { [Op.gte]: date },
      },
      attributes: ["userId"],
      raw: true,
    }),
  ]);

  const presentUsers = new Set();
  for (const row of checkIns) {
    const uid = assignIdToUserId.get(Number(row.scheduleAssignId));
    if (uid != null) presentUsers.add(uid);
  }

  const onLeaveUsers = new Set();
  for (const leave of approvedLeaves) {
    const uid = Number(leave.userId);
    if (!presentUsers.has(uid)) {
      onLeaveUsers.add(uid);
    }
  }

  const scheduledCount = scheduledUserIds.size;
  const presentCount = presentUsers.size;
  const onLeaveCount = onLeaveUsers.size;
  const absentCount = Math.max(0, scheduledCount - presentCount - onLeaveCount);

  return {
    available: true,
    ratePct: roundPercent(presentCount, scheduledCount),
    present: presentCount,
    onLeave: onLeaveCount,
    absent: absentCount,
    scheduledEmployees: scheduledCount,
  };
}

/**
 * Fetches today's exams, campus jobs/events, and holidays sorted chronologically.
 */
async function getTodayScheduleItems({ academicYearId, date }) {
  const [jobs, exams, holidays] = await Promise.all([
    scoped(model.jobModel).findAll({
      where: { jobDate: date },
      attributes: ["jobId", "jobTitle", "startTime", "endTime", "location"],
      order: [["startTime", "ASC"]],
      raw: true,
    }),
    scoped(model.examScheduleModel).findAll({
      where: {
        examDate: date,
        published: true,
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      },
      attributes: ["examScheduleId", "examDate", "examTime", "type"],
      include: [
        {
          model: model.subjectModel,
          as: "subjectSchedule",
          attributes: ["subjectId", "subjectName"],
          required: false,
        },
        {
          model: model.examinationSessionModel,
          as: "examinationSession",
          attributes: ["examinationSessionId", "sessionName"],
          required: false,
        },
      ],
      raw: true,
    }),
    scoped(model.holidayModel, ayScopeOptions(academicYearId)).findAll({
      where: {
        ...(academicYearId != null ? { academicYearId } : {}),
        [Op.and]: [where(fn("DATE", col("holiday.date")), date)],
      },
      attributes: ["holidayId", "name", "event"],
      raw: true,
    }),
  ]);

  const items = [];

  for (const exam of exams) {
    const subjectName = exam["subjectSchedule.subjectName"] || "Examination";
    const sessionName = exam["examinationSession.sessionName"] || exam.type || "Examination";
    items.push({
      id: `exam-${exam.examScheduleId}`,
      title: `${subjectName} Examination`,
      category: "Examination",
      subtitle: sessionName,
      time: formatShortTime(exam.examTime),
      sortMinutes: timeStringToMinutes(exam.examTime) ?? 9999,
    });
  }

  for (const job of jobs) {
    items.push({
      id: `job-${job.jobId}`,
      title: job.jobTitle,
      category: "Event",
      subtitle: job.location || "Campus Schedule",
      time: formatShortTime(job.startTime),
      sortMinutes: timeStringToMinutes(job.startTime) ?? 9999,
    });
  }

  for (const holiday of holidays) {
    items.push({
      id: `holiday-${holiday.holidayId}`,
      title: holiday.name || holiday.event || "Holiday",
      category: "Holiday",
      subtitle: holiday.event || "Institutional Holiday",
      time: "All Day",
      sortMinutes: 0,
    });
  }

  items.sort((a, b) => a.sortMinutes - b.sortMinutes);
  return items.map(({ sortMinutes, ...rest }) => rest);
}

/**
 * Returns upcoming institutional milestones within [date, date + days].
 */
export async function getUpcomingMilestonesData({
  campusId,
  academicYearId,
  date,
  days = 30,
  canViewFinance = false,
} = {}) {
  const baseDate = formatQueryDate(date);
  const startDateObj = parseLocalDateOnly(baseDate);
  const endDateObj = new Date(startDateObj);
  endDateObj.setDate(endDateObj.getDate() + days);
  const endDate = formatQueryDate(endDateObj);

  const [examSessions, examSchedules, holidays, jobs, billingItems, dueInvoices] = await Promise.all([
    scoped(model.examinationSessionModel).findAll({
      where: {
        [Op.or]: [
          { examStartDate: { [Op.between]: [baseDate, endDate] } },
          { hallTicketReleaseDate: { [Op.between]: [baseDate, endDate] } },
          { evaluationDeadline: { [Op.between]: [baseDate, endDate] } },
          { resultPublicationDate: { [Op.between]: [baseDate, endDate] } },
        ],
      },
      attributes: [
        "examinationSessionId",
        "sessionName",
        "examStartDate",
        "hallTicketReleaseDate",
        "evaluationDeadline",
        "resultPublicationDate",
      ],
      raw: true,
    }),
    scoped(model.examScheduleModel).findAll({
      where: {
        published: true,
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
        examDate: { [Op.between]: [baseDate, endDate] },
      },
      attributes: ["examScheduleId", "examDate", "type"],
      include: [
        {
          model: model.subjectModel,
          as: "subjectSchedule",
          attributes: ["subjectName"],
          required: false,
        },
      ],
      order: [["examDate", "ASC"]],
      raw: true,
    }),
    scoped(model.holidayModel, ayScopeOptions(academicYearId)).findAll({
      where: {
        ...(academicYearId != null ? { academicYearId } : {}),
        [Op.and]: [
          where(fn("DATE", col("holiday.date")), { [Op.gte]: baseDate }),
          where(fn("DATE", col("holiday.date")), { [Op.lte]: endDate }),
        ],
      },
      attributes: ["holidayId", "date", "name", "event"],
      raw: true,
    }),
    scoped(model.jobModel).findAll({
      where: {
        jobDate: { [Op.between]: [baseDate, endDate] },
      },
      attributes: ["jobId", "jobTitle", "jobDate", "location"],
      order: [["jobDate", "ASC"]],
      raw: true,
    }),
    canViewFinance
      ? scoped(model.billingScheduleItemsModel).findAll({
          where: {
            plannedDate: { [Op.between]: [baseDate, endDate] },
            status: { [Op.ne]: "cancelled" },
          },
          attributes: ["billingScheduleItemId", "name", "plannedDate"],
          order: [["plannedDate", "ASC"]],
          raw: true,
        })
      : Promise.resolve([]),
    canViewFinance
      ? scoped(model.studentFeeInvoiceModel).findAll({
          where: {
            status: "generated",
            paymentStatus: { [Op.in]: ["unpaid", "partial"] },
            dueDate: { [Op.between]: [baseDate, endDate] },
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
          attributes: [
            "dueDate",
            [fn("COUNT", col("student_fee_invoice_id")), "invoiceCount"],
          ],
          group: ["dueDate"],
          order: [["dueDate", "ASC"]],
          raw: true,
        })
      : Promise.resolve([]),
  ]);

  const milestones = [];

  const pushIfInRange = (itemDate, entry) => {
    const formatted = formatQueryDate(itemDate);
    if (!formatted || formatted < baseDate || formatted > endDate) return;
    const diffMs = parseLocalDateOnly(formatted).getTime() - startDateObj.getTime();
    const daysRemaining = Math.round(diffMs / 86400000);
    milestones.push({
      ...entry,
      date: formatted,
      daysRemaining,
    });
  };

  for (const session of examSessions) {
    pushIfInRange(session.examStartDate, {
      id: `exam-start-${session.examinationSessionId}`,
      title: `${session.sessionName} begins`,
      category: "Examination",
      isDeadline: false,
    });
    pushIfInRange(session.hallTicketReleaseDate, {
      id: `exam-ht-${session.examinationSessionId}`,
      title: `${session.sessionName} hall ticket release`,
      category: "Examination",
      isDeadline: true,
    });
    pushIfInRange(session.evaluationDeadline, {
      id: `exam-eval-${session.examinationSessionId}`,
      title: `${session.sessionName} evaluation deadline`,
      category: "Examination",
      isDeadline: true,
    });
    pushIfInRange(session.resultPublicationDate, {
      id: `exam-pub-${session.examinationSessionId}`,
      title: `${session.sessionName} result publication`,
      category: "Examination",
      isDeadline: true,
    });
  }

  for (const sch of examSchedules.slice(0, 10)) {
    const subjectName = sch["subjectSchedule.subjectName"] || "Subject";
    pushIfInRange(sch.examDate, {
      id: `exam-sch-${sch.examScheduleId}`,
      title: `${subjectName} (${sch.type || "Exam"})`,
      category: "Examination",
      isDeadline: false,
    });
  }

  for (const holiday of holidays) {
    pushIfInRange(holiday.date, {
      id: `holiday-${holiday.holidayId}`,
      title: holiday.name || holiday.event || "Holiday",
      category: "Holiday",
      isDeadline: false,
    });
  }

  for (const job of jobs) {
    pushIfInRange(job.jobDate, {
      id: `job-${job.jobId}`,
      title: job.jobTitle,
      category: "Academics",
      isDeadline: false,
    });
  }

  for (const bill of billingItems) {
    pushIfInRange(bill.plannedDate, {
      id: `billing-${bill.billingScheduleItemId}`,
      title: bill.name || "Fee billing schedule",
      category: "Finance",
      isDeadline: true,
    });
  }

  for (const inv of dueInvoices) {
    pushIfInRange(inv.dueDate, {
      id: `invoice-due-${inv.dueDate}`,
      title: `Fee invoice due date (${inv.invoiceCount} pending)`,
      category: "Finance",
      isDeadline: true,
    });
  }

  milestones.sort((a, b) => a.daysRemaining - b.daysRemaining);

  return {
    horizonDays: days,
    startDate: baseDate,
    endDate,
    totalCount: milestones.length,
    deadlinesCount: milestones.filter((item) => item.isDeadline).length,
    items: milestones,
    unavailableCategories: [
      "Academic Council Meetings",
      "Accreditation / Compliance Deadlines",
    ],
  };
}
