import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { formatQueryDate } from "../../../utility/helper.js";
import {
  ayScopeOptions,
  calcPpDelta,
  getMonthBucketsBetween,
  isPresentAttendance,
  resolveAcademicYearWindow,
  resolveTermNumbers,
  roundPercent,
  toYearMonthKey,
} from "../utils/leadershipHelpers.js";

/**
 * Resolves configured minimum attendance threshold per course from academic regulations.
 */
async function getCourseAttendanceThresholds() {
  const mappings = await model.academicRegulationCourseMappingModel.findAll({
    attributes: ["batchId"],
    include: [
      {
        model: model.academicRegulationModel,
        as: "academicRegulation",
        attributes: ["academicRegulationId", "minimumAttendance"],
        required: true,
        where: {
          ...buildScope(model.academicRegulationModel),
          minimumAttendance: { [Op.ne]: null },
        },
      },
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId"],
        required: true,
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["courseId"],
            required: true,
          },
        ],
      },
    ],
    raw: true,
  });

  const courseThresholds = new Map();
  let sum = 0;
  let count = 0;

  for (const row of mappings) {
    const courseId = Number(row["batch.session.courseId"]);
    const threshold = Number(row["academicRegulation.minimumAttendance"]);
    if (!Number.isNaN(threshold) && courseId) {
      courseThresholds.set(courseId, threshold);
      sum += threshold;
      count += 1;
    }
  }

  return {
    courseThresholds,
    defaultTargetPct: count > 0 ? Math.round((sum / count) * 10) / 10 : null,
  };
}

/**
 * Fetches Academic Performance summary, monthly trend, and Programme/Department breakdown.
 */
export async function getAcademicPerformanceData({
  campusId,
  academicYearId,
  term,
  metric = "attendance",
  groupBy = "programme",
  date,
} = {}) {
  const referenceDate = formatQueryDate(date);
  const academicYears = await scoped(model.acedmicYearModel).findAll({
    attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate", "isActive"],
    order: [["startingDate", "DESC"]],
    raw: true,
  });

  const selectedAy =
    (academicYearId != null
      ? academicYears.find((ay) => Number(ay.academicYearId) === Number(academicYearId))
      : academicYears.find((ay) => ay.isActive)) || academicYears[0] || null;

  const ayWindow = resolveAcademicYearWindow(selectedAy);
  const termNumbers = resolveTermNumbers(term);

  const effectiveAyId = academicYearId ?? selectedAy?.academicYearId;

  const routineWhere = {
    isPublish: true,
    ...buildScope(model.timeTableRoutineModel, ayScopeOptions(effectiveAyId)),
    ...(campusId != null ? { campusId } : {}),
    ...(effectiveAyId != null ? { academicYearId: effectiveAyId } : {}),
  };

  const sessionDateWhere = ayWindow
    ? {
        date: {
          [Op.gte]: ayWindow.startDate,
          [Op.lte]: referenceDate < ayWindow.endDate ? referenceDate : ayWindow.endDate,
        },
      }
    : { date: { [Op.lte]: referenceDate } };

  const [courses, departments, datedSessions, thresholdConfig] = await Promise.all([
    scoped(model.courseModel).findAll({
      attributes: ["courseId", "courseName", "departmentId"],
      order: [["courseName", "ASC"]],
      raw: true,
    }),
    scoped(model.departmentModel).findAll({
      attributes: ["departmentId", "departmentName"],
      order: [["departmentName", "ASC"]],
      raw: true,
    }),
    model.timeTableCellDateWiseModel.findAll({
      where: sessionDateWhere,
      attributes: ["timeTableCellDateWiseId", "date", "subjectId"],
      include: [
        {
          model: model.timeTableCellModel,
          as: "timeTableCell",
          required: true,
          attributes: ["timeTableCellId", "subjectId"],
          include: [
            {
              model: model.timeTableRoutineModel,
              as: "timeTableRoutine",
              required: true,
              attributes: ["timeTableRoutineId", "courseId", "classSectionTermId", "campusId", "academicYearId"],
              where: routineWhere,
              include: [
                {
                  model: model.classSectionTermModel,
                  as: "timeTableClassSectionTerm",
                  attributes: ["classSectionTermId", "term"],
                  required: termNumbers != null,
                  ...(termNumbers != null ? { where: { term: { [Op.in]: termNumbers } } } : {}),
                },
                {
                  model: model.courseModel,
                  as: "timeTableCourse",
                  attributes: ["courseId", "courseName", "departmentId"],
                  required: false,
                },
              ],
            },
            {
              model: model.timeTableStructurePeriodsModel,
              as: "timeTablecreation",
              required: true,
              attributes: ["timeTableCreationId", "isBreak"],
              where: {
                [Op.or]: [{ isBreak: false }, { isBreak: { [Op.is]: null } }],
              },
            },
          ],
        },
      ],
      raw: true,
    }),
    getCourseAttendanceThresholds(),
  ]);

  const cellIds = [];
  const sessionCourseMap = new Map();
  const sessionMonthMap = new Map();
  const courseDeptMap = new Map();

  for (const course of courses) {
    courseDeptMap.set(Number(course.courseId), Number(course.departmentId));
  }

  for (const row of datedSessions) {
    const id = Number(row.timeTableCellDateWiseId);
    const courseId = Number(row["timeTableCell.timeTableRoutine.courseId"]);
    cellIds.push(id);
    if (courseId) sessionCourseMap.set(id, courseId);
    sessionMonthMap.set(id, toYearMonthKey(row.date));
  }

  const [attendanceRows, lessonMappingRows, topicRows] = await Promise.all([
    cellIds.length > 0
      ? scoped(model.attendanceModel, ayScopeOptions(effectiveAyId)).findAll({
          where: { timeTableCellDateWiseId: { [Op.in]: cellIds } },
          attributes: ["attendanceId", "studentId", "timeTableCellDateWiseId", "attendanceStatus"],
          raw: true,
        })
      : Promise.resolve([]),
    scoped(model.lessonMappingModel).findAll({
      where: ayWindow
        ? {
            [Op.or]: [
              { date: { [Op.between]: [ayWindow.startDate, ayWindow.endDate] } },
              { completeDate: { [Op.between]: [ayWindow.startDate, ayWindow.endDate] } },
            ],
          }
        : undefined,
      attributes: ["lessonMappingId", "topicId", "timeTableCellDateWiseId", "date", "completeDate"],
      include: [
        {
          model: model.topicModel,
          as: "mappingTopic",
          attributes: ["topicId", "lessonId"],
          required: true,
          include: [
            {
              model: model.lessonModel,
              as: "lessonTopic",
              attributes: ["lessonId", "subjectId", "academicYearId"],
              required: true,
              where: {
                ...buildScope(model.lessonModel, ayScopeOptions(effectiveAyId)),
                ...(effectiveAyId != null ? { academicYearId: effectiveAyId } : {}),
              },
              include: [
                {
                  model: model.subjectModel,
                  as: "lessonSubject",
                  attributes: ["subjectId", "courseId"],
                  required: false,
                },
              ],
            },
          ],
        },
      ],
      raw: true,
    }),
    scoped(model.topicModel).findAll({
      attributes: ["topicId", "lessonId"],
      include: [
        {
          model: model.lessonModel,
          as: "lessonTopic",
          attributes: ["lessonId", "subjectId", "academicYearId"],
          required: true,
          where: {
            ...buildScope(model.lessonModel, ayScopeOptions(effectiveAyId)),
            ...(effectiveAyId != null ? { academicYearId: effectiveAyId } : {}),
          },
          include: [
            {
              model: model.subjectModel,
              as: "lessonSubject",
              attributes: ["subjectId", "courseId"],
              required: false,
            },
          ],
        },
      ],
      raw: true,
    }),
  ]);

  const activeSessionIds = new Set();
  const groupStats = new Map();
  const ensureGroup = (id, name) => {
    if (!groupStats.has(id)) {
      groupStats.set(id, {
        id,
        name,
        attPresent: 0,
        attTotal: 0,
        scheduledSessions: 0,
        deliveredSessions: 0,
        completedTopics: new Set(),
        totalTopics: new Set(),
        studentAttendance: new Map(),
      });
    }
    return groupStats.get(id);
  };

  if (groupBy === "department") {
    for (const d of departments) ensureGroup(Number(d.departmentId), d.departmentName);
  } else {
    for (const c of courses) ensureGroup(Number(c.courseId), c.courseName);
  }

  const resolveGroupIdForCourse = (courseId) => {
    if (!courseId) return null;
    if (groupBy === "department") return courseDeptMap.get(Number(courseId)) || null;
    return Number(courseId);
  };

  const monthlyAtt = new Map();
  const monthlyDelivery = new Map();
  const monthlyTopics = new Map();

  let totalPresent = 0;
  let totalAttRecords = 0;

  for (const att of attendanceRows) {
    const cellId = Number(att.timeTableCellDateWiseId);
    activeSessionIds.add(cellId);

    const present = isPresentAttendance(att.attendanceStatus);
    if (present) totalPresent += 1;
    totalAttRecords += 1;

    const monthKey = sessionMonthMap.get(cellId);
    if (monthKey) {
      const m = monthlyAtt.get(monthKey) || { present: 0, total: 0 };
      if (present) m.present += 1;
      m.total += 1;
      monthlyAtt.set(monthKey, m);
    }

    const courseId = sessionCourseMap.get(cellId);
    const gId = resolveGroupIdForCourse(courseId);
    const g = gId != null ? groupStats.get(gId) : null;
    if (g) {
      if (present) g.attPresent += 1;
      g.attTotal += 1;
      const sId = Number(att.studentId);
      const stu = g.studentAttendance.get(sId) || { present: 0, total: 0, courseId };
      if (present) stu.present += 1;
      stu.total += 1;
      g.studentAttendance.set(sId, stu);
    }
  }

  for (const lm of lessonMappingRows) {
    if (lm.timeTableCellDateWiseId != null) {
      activeSessionIds.add(Number(lm.timeTableCellDateWiseId));
    }
  }

  for (const row of datedSessions) {
    const cellId = Number(row.timeTableCellDateWiseId);
    const delivered = activeSessionIds.has(cellId);
    const monthKey = sessionMonthMap.get(cellId);
    if (monthKey) {
      const m = monthlyDelivery.get(monthKey) || { delivered: 0, scheduled: 0 };
      m.scheduled += 1;
      if (delivered) m.delivered += 1;
      monthlyDelivery.set(monthKey, m);
    }

    const gId = resolveGroupIdForCourse(sessionCourseMap.get(cellId));
    const g = gId != null ? groupStats.get(gId) : null;
    if (g) {
      g.scheduledSessions += 1;
      if (delivered) g.deliveredSessions += 1;
    }
  }

  const allTopicIds = new Set();
  for (const topic of topicRows) {
    const tId = Number(topic.topicId);
    allTopicIds.add(tId);
    const courseId = topic["lessonTopic.lessonSubject.courseId"];
    const gId = resolveGroupIdForCourse(courseId);
    const g = gId != null ? groupStats.get(gId) : null;
    if (g) g.totalTopics.add(tId);
  }

  const completedTopicIds = new Set();
  for (const lm of lessonMappingRows) {
    if (!lm.completeDate) continue;
    const tId = Number(lm.topicId);
    completedTopicIds.add(tId);
    const monthKey = toYearMonthKey(lm.completeDate);
    if (monthKey) {
      if (!monthlyTopics.has(monthKey)) monthlyTopics.set(monthKey, new Set());
      monthlyTopics.get(monthKey).add(tId);
    }
    const courseId = lm["mappingTopic.lessonTopic.lessonSubject.courseId"];
    const gId = resolveGroupIdForCourse(courseId);
    const g = gId != null ? groupStats.get(gId) : null;
    if (g) g.completedTopics.add(tId);
  }

  const attendanceActualPct = roundPercent(totalPresent, totalAttRecords);
  const deliveryActualPct = roundPercent(activeSessionIds.size, datedSessions.length);
  const syllabusActualPct = roundPercent(completedTopicIds.size, allTopicIds.size);

  // Build cumulative trend series
  const trendStart = ayWindow?.startDate || `${referenceDate.slice(0, 4)}-07-01`;
  const trendEnd = ayWindow?.endDate && ayWindow.endDate < referenceDate ? ayWindow.endDate : referenceDate;
  const monthBuckets = getMonthBucketsBetween(trendStart, trendEnd);

  let cumAttPresent = 0;
  let cumAttTotal = 0;
  let cumDeliv = 0;
  let cumSched = 0;
  const cumTopics = new Set();

  const trendSeries = monthBuckets.map((bucket) => {
    const attBucket = monthlyAtt.get(bucket.key);
    if (attBucket) {
      cumAttPresent += attBucket.present;
      cumAttTotal += attBucket.total;
    }
    const delBucket = monthlyDelivery.get(bucket.key);
    if (delBucket) {
      cumDeliv += delBucket.delivered;
      cumSched += delBucket.scheduled;
    }
    const topicBucket = monthlyTopics.get(bucket.key);
    if (topicBucket) {
      for (const tid of topicBucket) cumTopics.add(tid);
    }

    let value = null;
    if (metric === "attendance") value = roundPercent(cumAttPresent, cumAttTotal);
    else if (metric === "delivery") value = roundPercent(cumDeliv, cumSched);
    else if (metric === "syllabus") value = roundPercent(cumTopics.size, allTopicIds.size);

    return {
      monthKey: bucket.key,
      label: bucket.label,
      actualPct: value,
    };
  });

  const breakdownRows = Array.from(groupStats.values()).map((g) => {
    let riskCount = null;
    if (g.studentAttendance.size > 0) {
      let count = 0;
      let hasAnyThreshold = false;
      for (const stu of g.studentAttendance.values()) {
        const threshold =
          thresholdConfig.courseThresholds.get(Number(stu.courseId)) ?? thresholdConfig.defaultTargetPct;
        if (threshold == null) continue;
        hasAnyThreshold = true;
        const pct = roundPercent(stu.present, stu.total);
        if (pct != null && pct < threshold) count += 1;
      }
      riskCount = hasAnyThreshold ? count : null;
    }

    return {
      id: g.id,
      name: g.name,
      attendancePct: roundPercent(g.attPresent, g.attTotal),
      deliveryPct: roundPercent(g.deliveredSessions, g.scheduledSessions),
      syllabusPct: roundPercent(g.completedTopics.size, g.totalTopics.size),
      attendanceRiskCount: riskCount,
    };
  });

  return {
    academicYear: selectedAy
      ? { academicYearId: Number(selectedAy.academicYearId), yearTitle: selectedAy.yearTitle }
      : null,
    summary: {
      attendance: {
        available: true,
        actualPct: attendanceActualPct,
        targetPct: thresholdConfig.defaultTargetPct,
        variancePp: calcPpDelta(attendanceActualPct, thresholdConfig.defaultTargetPct),
      },
      sessionDelivery: {
        available: true,
        actualPct: deliveryActualPct,
        deliveredSessions: activeSessionIds.size,
        scheduledSessions: datedSessions.length,
        targetPct: null,
      },
      syllabusCoverage: {
        available: allTopicIds.size > 0,
        actualPct: syllabusActualPct,
        completedTopics: completedTopicIds.size,
        totalTopics: allTopicIds.size,
        expectedPct: null,
      },
    },
    trend: {
      metric,
      labels: trendSeries.map((item) => item.label),
      series: trendSeries,
      targetAvailable: metric === "attendance" && thresholdConfig.defaultTargetPct != null,
      targetPct: metric === "attendance" ? thresholdConfig.defaultTargetPct : null,
    },
    breakdown: {
      groupBy,
      rows: breakdownRows,
    },
  };
}
