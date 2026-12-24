import { Op, fn, col, where, literal, Sequelize } from 'sequelize';
import * as model from '../../../models/index.js';
import { ROLES } from '../../../const/roles.js';
import { buildScope, scoped } from '../../../utility/scoped.js';
import { formatQueryDate, parseLocalDateOnly } from '../../../utility/helper.js';
import { decimalSubtract, toMoneyNumber } from '../../../utility/decimalMoney.js';

// Month labels for fee collection graph when grouped by year.
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Day offsets used to compute weekly and monthly growth baselines.
const GROWTH_PERIODS = {
  weekly: 7,
  monthly: 30,
};

// Returns a new date shifted back by the given number of days.
function subtractDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() - days);
  return result;
}

// Percent change from baseline count to current count, one decimal place.
function calculateGrowthPercent(currentCount, previousCount) {
  if (previousCount === 0) {
    if (currentCount > 0) {
      return 100;
    }
    return 0;
  }
  return Math.round(((currentCount - previousCount) / previousCount) * 1000) / 10;
}

// Sequelize where clause for records on or before a cutoff date.
function buildDateCutoffWhere(dateExpression, cutoffDate) {
  if (typeof dateExpression === 'function') {
    return where(dateExpression(), { [Op.lte]: cutoffDate });
  }
  return { [dateExpression]: { [Op.lte]: cutoffDate } };
}

// Total count plus weekly/monthly growth from a historical baseline.
export async function getCountWithGrowth(modelRef, dateField, options = {}) {
  const { where: extraWhere = {}, include, distinct, col } = options;

  const buildCountOptions = (whereClause) => {
    const countOptions = { where: whereClause, include };
    if (distinct) {
      countOptions.distinct = true;
      countOptions.col = col;
    }
    return countOptions;
  };

  const countAtCutoff = async (periodKey) => {
    const cutoff = subtractDays(new Date(), GROWTH_PERIODS[periodKey]);
    const whereClause = { ...extraWhere };

    if (typeof dateField === 'function') {
      whereClause[Op.and] = [...(extraWhere[Op.and] || []), buildDateCutoffWhere(dateField, cutoff)];
    } else {
      whereClause[dateField] = { [Op.lte]: cutoff };
    }

    return scoped(modelRef).count(buildCountOptions(whereClause));
  };

  const [count, weeklyBaseline, monthlyBaseline] = await Promise.all([
    scoped(modelRef).count(buildCountOptions(extraWhere)),
    countAtCutoff('weekly'),
    countAtCutoff('monthly'),
  ]);

  return {
    count,
    weeklyGrowth: calculateGrowthPercent(count, weeklyBaseline),
    monthlyGrowth: calculateGrowthPercent(count, monthlyBaseline),
  };
}

// Teachers = employees assigned TEACHER role.
const teacherUserInclude = [
  {
    model: model.roleModel,
    as: 'employeeRole',
    attributes: [],
    required: true,
    where: Sequelize.where(
      Sequelize.fn('UPPER', Sequelize.col('employeeRole.role')),
      ROLES.TEACHER,
    ),
  },
];

// Enrollment date falls back to created_at when admission_date is null.
const studentEnrollmentDate = () => fn('COALESCE', col('students.admission_date'), col('students.created_at'));

// Student KPI count and growth for the dashboard card.
export async function getStudentOverviewStats() {
  return getCountWithGrowth(model.studentModel, studentEnrollmentDate);
}

// Teacher KPI: employees whose role is TEACHER.
export async function getTeacherOverviewStats() {
  return getCountWithGrowth(model.employeeModel, 'createdAt', {
    include: teacherUserInclude,
    distinct: true,
    col: 'employee_id',
  });
}

// Staff KPI count and growth — all employees from employeeModel.
export async function getStaffOverviewStats() {
  return getCountWithGrowth(model.employeeModel, 'createdAt');
}

// College department count from scoped department rows.
export async function getDepartmentCount() {
  const count = await scoped(model.departmentModel).count();
  return { count };
}

// Converts HH:mm time string to minutes from midnight.
function timeToMinutes(timeValue) {
  const parts = String(timeValue).split(':').map(Number);
  return parts[0] * 60 + parts[1];
}

// True when current clock time is within period start and end.
function isPeriodInProgress(now, startTime, endTime) {
  if (!startTime || !endTime) {
    return false;
  }
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes >= timeToMinutes(startTime) && nowMinutes < timeToMinutes(endTime);
}

// Normalizes period start time to HH:mm for API response.
function formatClassStartTime(startTime) {
  if (!startTime) {
    return '';
  }
  const parts = String(startTime).split(':');
  const hour = parts[0].padStart(2, '0');
  const minute = (parts[1] ?? '00').padStart(2, '0');
  return `${hour}:${minute}`;
}

// Subject label from normal, elective, or teacher-subject mapping.
function resolveSubjectName(schedule) {
  if (schedule.timeTableSubject?.subjectName) {
    return schedule.timeTableSubject.subjectName;
  }
  if (schedule.timeTableElective?.electiveSubjectName) {
    return schedule.timeTableElective.electiveSubjectName;
  }
  if (schedule.timeTableTeacherSubject?.employeeSubject?.subjectName) {
    return schedule.timeTableTeacherSubject.employeeSubject.subjectName;
  }
  return '';
}

function resolvePrimaryTeacherName(teachers) {
  if (!teachers || teachers.length === 0) {
    return '';
  }

  let primary = null;
  for (const teacher of teachers) {
    if (String(teacher.teacherType ?? '').toLowerCase() === 'primary') {
      primary = teacher;
      break;
    }
  }

  const chosen = primary || teachers[0];
  return chosen.employeeDetails?.employeeName ?? '';
}

function resolvePrimaryTeacherType(teachers) {
  if (!teachers || teachers.length === 0) {
    return null;
  }

  for (const teacher of teachers) {
    if (String(teacher.teacherType ?? '').toLowerCase() === 'primary') {
      return teacher.teacherType;
    }
  }
  return teachers[0].teacherType ?? null;
}

// Upcoming, In Progress, or Completed from selected date and clock time.
function getClassTimelineStatus(startTime, endTime, now, currentDate) {
  if (!startTime || !endTime) {
    return 'Upcoming';
  }

  const selectedDate = parseLocalDateOnly(currentDate);
  const today = parseLocalDateOnly(new Date());

  if (selectedDate > today) {
    return 'Upcoming';
  }
  if (selectedDate < today) {
    return 'Completed';
  }

  if (isPeriodInProgress(now, startTime, endTime)) {
    return 'In Progress';
  }
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (nowMinutes < timeToMinutes(startTime)) {
    return 'Upcoming';
  }
  return 'Completed';
}

// Strips internal sort field from class list item.
function toClassResponseItem(classItem) {
  return {
    time: classItem.time,
    subject: classItem.subject,
    teacher: classItem.teacher,
    room: classItem.room,
    status: classItem.status,
  };
}

// Splits timetable slots into upcoming and today class lists.
function prepareTodaysClassList(todayItems, futureItems) {
  const upcomingClasses = [];
  const todaysClasses = [];

  for (const classItem of todayItems) {
    if (classItem.status === 'Upcoming') {
      upcomingClasses.push(classItem);
    } else {
      todaysClasses.push(classItem);
    }
  }

  upcomingClasses.sort((first, second) => first.sortMinutes - second.sortMinutes);
  todaysClasses.sort((first, second) => {
    if (first.status === 'In Progress' && second.status !== 'In Progress') {
      return -1;
    }
    if (first.status !== 'In Progress' && second.status === 'In Progress') {
      return 1;
    }
    return first.sortMinutes - second.sortMinutes;
  });
  futureItems.sort((first, second) => {
    if (first.sortDate !== second.sortDate) {
      return first.sortDate.localeCompare(second.sortDate);
    }
    return first.sortMinutes - second.sortMinutes;
  });

  const combinedUpcoming = [...upcomingClasses, ...futureItems].slice(0, 3);
  const limitedToday = todaysClasses.slice(0, 2);

  const upcoming = [];
  for (const classItem of combinedUpcoming) {
    upcoming.push(toClassResponseItem(classItem));
  }

  const today = [];
  for (const classItem of limitedToday) {
    today.push(toClassResponseItem(classItem));
  }

  return { upcomingClasses: upcoming, todaysClasses: today };
}

// Total and in-progress class counts from fetched schedules.
function buildClassesTodayStats(todayItems, now) {
  let inProgressCount = 0;
  for (const classItem of todayItems) {
    if (classItem.status === 'In Progress') {
      inProgressCount += 1;
    }
  }

  return {
    total: todayItems.length,
    inProgress: inProgressCount,
  };
}

// Published date-wise classes for today stats + upcoming timeline.
export async function getTimetableDayData(currentDate) {
  const now = new Date();
  const horizon = parseLocalDateOnly(currentDate);
  horizon.setDate(horizon.getDate() + 30);
  const horizonDate = formatQueryDate(horizon);
  const todayDateString = formatQueryDate(currentDate);

  const dateWiseRows = await model.timeTableCellDateWiseModel.findAll({
    attributes: [
      'timeTableCellDateWiseId',
      'timeTableCellId',
      'date',
      'classRoomSectionId',
    ],
    where: {
      date: {
        [Op.gte]: todayDateString,
        [Op.lte]: horizonDate,
      },
    },
    include: [
      {
        model: model.timeTableCellTeachersDateWiseModel,
        as: 'timeTableCellTeachersDateWise',
        required: false,
        attributes: [
          'timeTableCellTeachersDateWiseId',
          'userId',
          'teacherType',
        ],
        include: [
          {
            model: model.employeeModel,
            as: 'employeeDetails',
            required: false,
            attributes: ['employeeId', 'employeeName', 'userId'],
          },
        ],
      },
      {
        model: model.classRoomModel,
        as: 'classRoom',
        required: false,
        attributes: ['classRoomSectionId', 'roomNumber'],
      },
      {
        model: model.timeTableCellModel,
        as: 'timeTableCell',
        required: true,
        attributes: [
          'timeTableCellId',
          'timeTableRoutineId',
          'timeTableCreationId',
          'period',
          'day',
          'subjectId',
          'electiveSubjectId',
          'timeTableType',
        ],
        include: [
          {
            model: model.timeTableRoutineModel,
            as: 'timeTableRoutine',
            required: true,
            attributes: [
              'timeTableRoutineId',
              'startingDate',
              'endingDate',
              'isPublish',
            ],
            where: {
              isPublish: true,
              ...buildScope(model.timeTableRoutineModel),
            },
          },
          {
            model: model.timeTableStructurePeriodsModel,
            as: 'timeTablecreation',
            required: true,
            attributes: ['timeTableCreationId', 'startTime', 'endTime', 'isBreak'],
            where: {
              [Op.or]: [{ isBreak: false }, { isBreak: { [Op.is]: null } }],
            },
          },
          {
            model: model.subjectModel,
            as: 'timeTableSubject',
            required: false,
            attributes: ['subjectId', 'subjectName'],
          },
          {
            model: model.electiveSubjectModel,
            as: 'timeTableElective',
            required: false,
            attributes: ['electiveSubjectId', 'electiveSubjectName'],
          },
          {
            model: model.teacherSubjectMappingModel,
            as: 'timeTableTeacherSubject',
            required: false,
            attributes: ['teacherSubjectMappingId'],
            include: [
              {
                model: model.subjectModel,
                as: 'employeeSubject',
                required: false,
                attributes: ['subjectId', 'subjectName'],
              },
            ],
          },
          {
            model: model.classRoomModel,
            as: 'classRoom',
            required: false,
            attributes: ['classRoomSectionId', 'roomNumber'],
          },
        ],
      },
    ],
    order: [
      ['date', 'ASC'],
      ['timeTableCellDateWiseId', 'ASC'],
    ],
  });

  const todayBySlot = new Map();
  const futureBySlot = new Map();

  for (const row of dateWiseRows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    const cell = plain.timeTableCell;
    if (!cell || Number(cell.timeTableCellId) !== Number(plain.timeTableCellId)) {
      continue;
    }

    const occurrenceDate = formatQueryDate(plain.date);
    if (!occurrenceDate) {
      continue;
    }

    const period = cell.timeTablecreation;
    const startTime = period?.startTime;
    const endTime = period?.endTime;
    const teachers = plain.timeTableCellTeachersDateWise || [];
    const teacherType = resolvePrimaryTeacherType(teachers);
    const slotKey = `${occurrenceDate}|${plain.timeTableCellDateWiseId}`;

    const classItem = {
      time: formatClassStartTime(startTime),
      subject: resolveSubjectName(cell),
      teacher: resolvePrimaryTeacherName(teachers),
      room: plain.classRoom?.roomNumber
        ?? cell.classRoom?.roomNumber
        ?? '',
      status: getClassTimelineStatus(startTime, endTime, now, occurrenceDate),
      sortMinutes: startTime ? timeToMinutes(startTime) : 0,
      sortDate: occurrenceDate,
      teacherType,
    };

    if (occurrenceDate === todayDateString) {
      todayBySlot.set(slotKey, classItem);
    } else if (occurrenceDate > todayDateString) {
      futureBySlot.set(slotKey, classItem);
    }
  }

  const todayItems = [];
  for (const classItem of todayBySlot.values()) {
    todayItems.push(classItem);
  }
  const futureItems = [];
  for (const classItem of futureBySlot.values()) {
    futureItems.push(classItem);
  }

  return {
    stats: buildClassesTodayStats(todayItems, now),
    classes: prepareTodaysClassList(todayItems, futureItems),
  };
}

// Builds year / month / week filters for Sequelize date columns.
function getDateFilterConditions(dateColumn, { year, month, week }) {
  const selectedYear = year ?? new Date().getFullYear();
  const conditions = [where(fn('YEAR', dateColumn), selectedYear)];

  if (week != null) {
    conditions.push(where(fn('WEEK', dateColumn, 1), week));
    return conditions;
  }

  if (month != null) {
    conditions.push(where(fn('MONTH', dateColumn), month));
  }

  return conditions;
}

// Only generated invoices count toward fee totals.
const GENERATED_INVOICE_WHERE = { status: 'generated' };

// Unpaid or partially paid generated invoices for pending amount.
const PENDING_INVOICE_WHERE = {
  status: 'generated',
  paymentStatus: { [Op.in]: ['unpaid', 'partial'] },
};

// Invoice filter for fee collection graph query.
function getGraphInvoiceWhereClause(dateFilters) {
  return {
    [Op.and]: [
      { status: 'generated' },
      ...getDateFilterConditions(col('student_fee_invoice.create_date'), dateFilters),
    ],
  };
}

// Graph bucket size follows the narrowest filter: week → day of week, month → day, year → month.
function getGraphConfiguration(dateColumn, dateFilters) {
  if (dateFilters.week != null) {
    return {
      groupExpression: fn('WEEKDAY', dateColumn),
      groupResultAlias: 'bucket',
      getBucketLabel: (value) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][Number(value)],
    };
  }

  if (dateFilters.month != null) {
    return {
      groupExpression: fn('DAY', dateColumn),
      groupResultAlias: 'bucket',
      getBucketLabel: (value) => String(value),
    };
  }

  return {
    groupExpression: fn('MONTH', dateColumn),
    groupResultAlias: 'bucket',
    getBucketLabel: (value) => MONTH_LABELS[Number(value) - 1],
  };
}

// Maps grouped SQL rows to collectionGraph label/amount pairs.
function prepareGraphData(graphRecords, getBucketLabel) {
  const collectionGraph = [];
  for (const record of graphRecords) {
    collectionGraph.push({
      label: getBucketLabel(record.bucket),
      amount: Math.round(toMoneyNumber(record.amount ?? 0)),
    });
  }
  return collectionGraph;
}

// Fee cards and collection graph for the dashboard.
export async function getFeeCollectionOverviewStats({ year, month, week } = {}) {
  const dateFilters = { year, month, week };
  const invoiceDateColumn = col('student_fee_invoice.create_date');
  const graphConfiguration = getGraphConfiguration(invoiceDateColumn, dateFilters);
  const graphInvoiceWhereClause = getGraphInvoiceWhereClause(dateFilters);

  const [collectedRecord, pendingRecord, graphRecords] = await Promise.all([
    scoped(model.studentFeeInvoiceModel).findOne({
      attributes: [[fn('SUM', col('student_fee_invoice.paid_amount')), 'collectedAmount']],
      where: GENERATED_INVOICE_WHERE,
      raw: true,
    }),
    scoped(model.studentFeeInvoiceModel).findOne({
      attributes: [
        [fn('SUM', col('student_fee_invoice.total')), 'totalAmount'],
        [fn('SUM', col('student_fee_invoice.paid_amount')), 'paidAmount'],
      ],
      where: PENDING_INVOICE_WHERE,
      raw: true,
    }),
    scoped(model.studentFeeInvoiceModel).findAll({
      attributes: [
        [graphConfiguration.groupExpression, graphConfiguration.groupResultAlias],
        [fn('SUM', col('student_fee_invoice.paid_amount')), 'amount'],
      ],
      where: graphInvoiceWhereClause,
      group: [graphConfiguration.groupExpression],
      order: [[graphConfiguration.groupExpression, 'ASC']],
      raw: true,
    }),
  ]);

  const collectedAmount = Math.round(toMoneyNumber(collectedRecord?.collectedAmount ?? 0));
  const pendingTotalAmount = toMoneyNumber(pendingRecord?.totalAmount ?? 0);
  const pendingPaidAmount = toMoneyNumber(pendingRecord?.paidAmount ?? 0);
  const pendingAmount = Math.round(decimalSubtract(pendingTotalAmount, pendingPaidAmount));

  const totalOutstandingAndCollected = toMoneyNumber(collectedAmount) + toMoneyNumber(pendingAmount);
  let collectionEfficiency = 0;
  if (totalOutstandingAndCollected > 0) {
    collectionEfficiency = Math.round((collectedAmount / totalOutstandingAndCollected) * 1000) / 10;
  }

  return {
    collectedAmount,
    pendingAmount,
    collectionEfficiency,
    collectionGraph: prepareGraphData(graphRecords, graphConfiguration.getBucketLabel),
  };
}

// Adds percentage share per course to student analytics output.
function prepareDepartmentDistribution(departmentRecords) {
  let totalStudents = 0;
  for (const record of departmentRecords) {
    totalStudents += Number(record.studentCount);
  }

  const departmentDistribution = [];
  for (const record of departmentRecords) {
    const studentCount = Number(record.studentCount);
    let percentage = 0;
    if (totalStudents > 0) {
      percentage = Math.round((studentCount / totalStudents) * 100);
    }
    departmentDistribution.push({
      departmentName: record.departmentName,
      studentCount,
      percentage,
    });
  }

  return { totalStudents, departmentDistribution };
}

// Student count per course for the distribution chart.
export async function getStudentAttendanceOverviewStats() {
  const [courses, batches, studentCountsByBatch] = await Promise.all([
    scoped(model.courseModel).findAll({
      attributes: ['courseId', 'courseName'],
      order: [['courseName', 'ASC']],
      raw: true,
    }),
    scoped(model.batchModel).findAll({
      attributes: ['batchId', 'sessionId'],
      include: [
        {
          model: model.sessionModel,
          as: 'session',
          attributes: ['courseId'],
          required: true,
        },
      ],
      raw: true,
    }),
    scoped(model.studentModel).findAll({
      attributes: [
        'studyBatchId',
        [fn('COUNT', fn('DISTINCT', col('students.student_id'))), 'studentCount'],
      ],
      group: ['studyBatchId'],
      raw: true,
    }),
  ]);

  const batchToCourse = new Map();
  for (const b of batches) {
    const courseId = b['session.courseId'];
    if (courseId) batchToCourse.set(Number(b.batchId), Number(courseId));
  }

  const studentCountByCourseId = new Map();
  for (const row of studentCountsByBatch) {
    const courseId = batchToCourse.get(Number(row.studyBatchId));
    if (courseId) {
      studentCountByCourseId.set(
        courseId,
        (studentCountByCourseId.get(courseId) || 0) + Number(row.studentCount),
      );
    }
  }

  const courseRecords = [];
  for (const course of courses) {
    const studentCount = studentCountByCourseId.get(course.courseId);
    courseRecords.push({
      departmentName: course.courseName,
      studentCount: studentCount != null ? studentCount : 0,
    });
  }

  courseRecords.sort((first, second) => {
    if (second.studentCount !== first.studentCount) {
      return second.studentCount - first.studentCount;
    }
    return first.departmentName.localeCompare(second.departmentName);
  });

  return prepareDepartmentDistribution(courseRecords);
}

// JSON_CONTAINS filter for notice audience messageTo array.
function messageToContains(target) {
  return literal(`JSON_CONTAINS(message_to, '"${target}"')`);
}

// Dashboard notice board respects the same audience rules as the notice module.
function getNoticeAudienceWhereClause(role) {
  const normalizedRole = String(role ?? '').toUpperCase();

  if (normalizedRole === ROLES.ADMIN) {
    return {};
  }

  if (normalizedRole === ROLES.TEACHER) {
    return {
      [Op.or]: [
        messageToContains(ROLES.ADMIN),
        messageToContains(ROLES.TEACHER),
        messageToContains(ROLES.STUDENT),
      ],
    };
  }

  return {
    [Op.or]: [messageToContains(ROLES.STUDENT), messageToContains('Student')],
  };
}

// Display date prefers noticeDate over publishDate.
function getNoticeEffectiveDate(notice) {
  if (notice.noticeDate) {
    return notice.noticeDate;
  }
  return notice.publishDate;
}

// Sequelize row to plain notice object with parsed messageTo.
function toNoticeResponseItem(notice) {
  const plain = notice.get({ plain: true });
  if (typeof plain.messageTo === 'string') {
    plain.messageTo = JSON.parse(plain.messageTo);
  }
  return plain;
}

// Today and upcoming notices capped by limit for the notice board.
export async function getDashboardNotices(role, limit = 10, currentDate) {
  const audienceWhere = getNoticeAudienceWhereClause(role);

  const notices = await scoped(model.noticeModel).findAll({
    attributes: ['noticeId', 'title', 'notice', 'noticeDate', 'publishDate', 'messageTo', 'role'],
    where: Object.keys(audienceWhere).length > 0 ? audienceWhere : undefined,
    order: [['noticeId', 'DESC']],
  });

  const todaysNotices = [];
  const upcomingNotices = [];

  for (const notice of notices) {
    const effectiveDate = getNoticeEffectiveDate(notice);
    if (!effectiveDate || effectiveDate < currentDate) {
      continue;
    }

    const item = toNoticeResponseItem(notice);

    if (effectiveDate === currentDate) {
      todaysNotices.push(item);
    } else {
      upcomingNotices.push({ item, effectiveDate });
    }
  }

  upcomingNotices.sort((first, second) => first.effectiveDate.localeCompare(second.effectiveDate));

  const upcoming = [];
  for (const row of upcomingNotices) {
    upcoming.push(row.item);
  }

  return {
    todaysNotices: todaysNotices.slice(0, limit),
    upcomingNotices: upcoming.slice(0, limit),
  };
}

// Institute jobs on the selected date as dashboard events.
export async function getDashboardEvents(currentDate) {
  const now = new Date();

  const jobs = await scoped(model.jobModel).findAll({
    where: { jobDate: currentDate },
    attributes: ['jobTitle', 'startTime', 'endTime', 'location'],
    order: [['startTime', 'ASC']],
  });

  const events = [];
  for (const job of jobs) {
    events.push({
      time: formatClassStartTime(job.startTime),
      title: job.jobTitle,
      location: job.location ?? '',
      status: getClassTimelineStatus(job.startTime, job.endTime, now, currentDate),
    });
  }

  return events;
}

export async function getTeacherDashboardClasses(
  userId,
  date,
  pagination = {},
) {

  const { page, limit } = pagination;

  const userCellIds = await model.timeTableCellTeachersDateWiseModel.findAll({
    where: { userId },
    attributes: ["timeTableCellDateWiseId"],
  });

  const timeTableCellDateWiseId= { timeTableCellDateWiseId: { [Op.in]: userCellIds.map((r) => r.timeTableCellDateWiseId)}}

  const baseWhere = {...timeTableCellDateWiseId,...(date && { date })};

  const attendanceData=  await model.attendanceModel.findAll({
    where: {...timeTableCellDateWiseId ,...(date && { date : new Date(date).toISOString() })},
    include:{
              model: model.classSectionModel,
              as: 'classAttendance',
              required: false,
              attributes: ['classSectionsId','section'],
            }
  });

  const total = await model.timeTableCellDateWiseModel.count({
    where: baseWhere,
  });
  let rows = [];
  if (total === 0) return { rows, total };

  const findOptions = {
    where: baseWhere,
    attributes: [
      "timeTableCellDateWiseId",
      "timeTableCellId",
      "date",
      "classRoomSectionId",
      "subjectId",
      "electiveSubjectId",
    ],
    include: 
    [
      {
        model: model.timeTableCellModel,
        as: 'timeTableCell',
        required: true,
        include: {
          model: model.timeTableRoutineModel,
          as: 'timeTableRoutine',
          attributes: ['classSectionTermId','courseId'],
          include:[ {
            model: model.classSectionTermModel,
            as: 'timeTableClassSectionTerm',
            required: false,
            attributes: ['term','classSectionsId'],
            include:{
              model: model.classSectionModel,
              as: 'classSection',
              required: false,
              attributes: ['classSectionsId','section'],
            }
          },
        {
            model: model.courseModel,
            as: 'timeTableCourse',
            required: false,
            attributes: ['courseId','courseName','courseCode','termType'],
          }
        ],
        },
        attributes: ['day', 'period','isAttendence'],
      },
      {
        model: model.subjectModel,
        as: 'timeTableSubject',
        required: false,
        where: buildScope(model.subjectModel),
        attributes: ['subjectId','subjectName','subjectCode','subjectType'],
      },
      {
        model: model.electiveSubjectModel,
        as: 'timeTableElective',
        required: false,
        where: buildScope(model.electiveSubjectModel),
        attributes: ['electiveSubjectId','electiveSubjectName','electiveSubjectCode'],
      },

      {
        model: model.classRoomModel,
        as: 'classRoom',
        required: false,
        attributes: ['classRoomSectionId','roomNumber'],
      },
    ],
    raw: true,
  nest: true,
    order: [["date", "ASC"]],
  };
  if (page && limit) {
      rows = await model.timeTableCellDateWiseModel.findAll({
      where: baseWhere,
      attributes: ["timeTableCellDateWiseId"],
      order: [["date", "ASC"]],
      limit,
      offset: (page - 1) * limit,
      raw: true,
    });
  }else{
     rows = await model.timeTableCellDateWiseModel.findAll(findOptions);
  }
    
  return { rows, total,attendanceData };
}

export async function getMyTeacherDashboardEvaluation(userId) {
  return scoped(model.evalutionModel).findAll({
          where: { userId },
          include: [
            {
              model: model.subjectModel,
              as: 'subjectEvalution',
              attributes: ['subjectId', 'subjectName', 'subjectCode'],
              where: buildScope(model.subjectModel),
              required: false,
            },
            {
              model: model.examSetupTypeModel,
              as: 'examSetupTypeEvalution',
              attributes: ['examSetupTypeId', 'examName', 'examCategory', 'examCode'],
              where: buildScope(model.examSetupTypeModel),
              required: false,
            },
          ],
          raw: true,
          nest: true,
          order: [['createdAt', 'DESC']],
        })
}

export async function getTeacherEvaluationTasks(employeeId, userId) {
  const [evaluations, teacherExamAssignments, sheetAssignments] = await Promise.all([
    scoped(model.evalutionModel).findAll({
          where: { userId },
          include: [
            {
              model: model.subjectModel,
              as: 'subjectEvalution',
              attributes: ['subjectId', 'subjectName', 'subjectCode'],
              where: buildScope(model.subjectModel),
              required: false,
            },
            {
              model: model.examSetupTypeModel,
              as: 'examSetupTypeEvalution',
              attributes: ['examSetupTypeId', 'examName', 'examCategory', 'examCode'],
              where: buildScope(model.examSetupTypeModel),
              required: false,
            },
          ],
          raw: true,
          nest: true,
          order: [['createdAt', 'DESC']],
        }),
     scoped(model.teacherExamAssignmentModel).findAll({
          where: { employeeId: Number(employeeId) },
          include: [
            {
              model: model.examScheduleModel,
              as: 'examSchedule',
              required: false,
              where: buildScope(model.examScheduleModel),
              include: [
                {
                  model: model.subjectModel,
                  as: 'subjectSchedule',
                  required: false,
                  attributes: ['subjectId', 'subjectName', 'subjectCode'],
                },
              ],
            },
          ],
          raw: true,
          nest: true,
          order: [['deadline', 'ASC']],
        }),
     scoped(model.answersheetEvalutionUserAssignmentModel).findAll({
          where: { assignedToUserId: userId },
          include: [
            {
              model: model.answerSheetQrModel,
              as: 'answerSheetQrs',
              required: false,
              attributes: ['id', 'markingStatus', 'deadlineDate'],
              include: [
                {
                  model: model.examScheduleModel,
                  as: 'examSchedule',
                  required: false,
                  include: [
                    {
                      model: model.subjectModel,
                      as: 'subjectSchedule',
                      required: false,
                      attributes: ['subjectId', 'subjectName', 'subjectCode'],
                    },
                  ],
                },
              ],
            },
          ],
          raw: true,
          nest: true,
          order: [['createdAt', 'DESC']],
        })
  ]);

  return {
    evaluations,
    teacherExamAssignments,
    sheetAssignments,
  };
}

export async function getTeacherExamDutyTasks(userId, date) {
  if (!userId) return [];

  return scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      userId,
      ...(date && { examDate: date }),
    },
    include: [
      {
        model: model.classRoomModel,
        as: 'classRoom',
        required: false,
        attributes: ['classRoomSectionId', 'roomNumber'],
      },
      {
        model: model.examinationSessionSlotModel,
        as: 'examinationSessionSlot',
        required: false,
        attributes: ['examinationSessionSlotId', 'slotNumber', 'startTime', 'endTime'],
        include: [
          {
            model: model.examinationSessionModel,
            as: 'examinationSession',
            required: false,
            attributes: ['examinationSessionId', 'sessionName'],
          },
        ],
      },
    ],
    raw: true,
    nest: true,
    order: [['examDate', 'ASC']],
  });
}

export async function getTeacherUpcomingDeadlines(employeeId, userId) {

  const [paperSettingDeadlines, sheetAssignments] = await Promise.all([
     scoped(model.teacherExamAssignmentModel).findAll({
          where: {
            employeeId: Number(employeeId),
            deadline: { [Op.ne]: null },
          },
          include: [
            {
              model: model.examScheduleModel,
              as: 'examSchedule',
              required: false,
              where: buildScope(model.examScheduleModel),
              include: [
                {
                  model: model.subjectModel,
                  as: 'subjectSchedule',
                  required: false,
                  attributes: ['subjectId', 'subjectName', 'subjectCode'],
                },
                {
                  model: model.examinationSessionModel,
                  as: 'examinationSession',
                  required: false,
                  attributes: ['examinationSessionId', 'sessionName'],
                },
              ],
            },
          ],
          raw: true,
          nest: true,
          order: [['deadline', 'ASC']],
        }),
     scoped(model.answersheetEvalutionUserAssignmentModel).findAll({
          where: { assignedToUserId: userId },
          include: [
            {
              model: model.answerSheetQrModel,
              as: 'answerSheetQrs',
              required: true,
              where: {
                deadlineDate: { [Op.ne]: null },
              },
              attributes: ['id', 'markingStatus', 'deadlineDate'],
              include: [
                {
                  model: model.examScheduleModel,
                  as: 'examSchedule',
                  required: false,
                  include: [
                    {
                      model: model.subjectModel,
                      as: 'subjectSchedule',
                      required: false,
                      attributes: ['subjectId', 'subjectName', 'subjectCode'],
                    },
                  ],
                },
              ],
            },
          ],
          raw: true,
          nest: true,
          order: [['createdAt', 'DESC']],
        })
  ]);

  return [
    ...paperSettingDeadlines,
    ...sheetAssignments,
  ];
}
