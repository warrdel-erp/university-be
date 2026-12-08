import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";
import {
  ayScopeOptions,
  buildActiveStudentWhere,
  calcPpDelta,
  matchesTermFilter,
  roundPercent,
} from "../utils/leadershipHelpers.js";

/**
 * Resolves whether a studentResult row is a pass using gradingGradeModel rules (with safe fallback).
 */
function isPassingResult(resultRow, gradePassLookup) {
  if (resultRow.gradingId != null && resultRow.grade != null) {
    const key = `${resultRow.gradingId}|${String(resultRow.grade).trim().toUpperCase()}`;
    if (gradePassLookup.has(key)) {
      return gradePassLookup.get(key);
    }
  }
  if (resultRow.grade != null) {
    const normalizedGrade = String(resultRow.grade).trim().toUpperCase();
    if (normalizedGrade === "F" || normalizedGrade === "FAIL" || normalizedGrade === "AB") {
      return false;
    }
  }
  if (resultRow.gradePoint != null) {
    return Number(resultRow.gradePoint) > 0;
  }
  return null;
}

/**
 * Computes Examination & Academic Quality analytics (backlogs, publication coverage, cycles, programme performance, OBE counts).
 */
export async function getExaminationAnalyticsData({
  campusId,
  academicYearId,
  term,
  cycles = 5,
  obeType = "PO",
} = {}) {
  const [
    courses,
    examSessions,
    sessionTerms,
    results,
    gradeBands,
    activeStudentsCount,
    poCount,
    coCount,
  ] = await Promise.all([
    scoped(model.courseModel).findAll({
      attributes: ["courseId", "courseName"],
      order: [["courseName", "ASC"]],
      raw: true,
    }),
    scoped(model.examinationSessionModel).findAll({
      attributes: ["examinationSessionId", "sessionName", "examStartDate", "status", "publishedAt"],
      order: [
        ["examStartDate", "DESC"],
        ["examinationSessionId", "DESC"],
      ],
      raw: true,
    }),
    scoped(model.examinationSessionTermModel).findAll({
      attributes: ["examinationSessionId", "courseId", "sessionId", "term"],
      include: [
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "academicYearId"],
          required: false,
        },
      ],
      raw: true,
    }),
    scoped(model.studentResultModel).findAll({
      attributes: [
        "studentResultId",
        "examinationSessionId",
        "studentId",
        "courseId",
        "sessionId",
        "term",
        "grade",
        "gradePoint",
        "gradingId",
        "resultStatus",
        "publishedAt",
      ],
      include: [
        {
          model: model.studentModel,
          as: "student",
          attributes: ["studentId", "campusId"],
          required: campusId != null,
          where: campusId != null ? { campusId } : undefined,
        },
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "academicYearId"],
          required: false,
        },
      ],
      raw: true,
    }),
    model.gradingGradeModel.findAll({
      attributes: ["gradingId", "grade", "isPass"],
      raw: true,
    }),
    scoped(model.studentModel).count({
      where: buildActiveStudentWhere(campusId),
    }),
    obeType === "PO"
      ? scoped(model.poModel, ayScopeOptions(academicYearId)).count({
          where: academicYearId != null ? { academicYearId } : undefined,
        })
      : Promise.resolve(0),
    obeType === "CO"
      ? scoped(model.coModel, ayScopeOptions(academicYearId)).count({
          where: academicYearId != null ? { academicYearId } : undefined,
        })
      : Promise.resolve(0),
  ]);

  const gradePassLookup = new Map();
  for (const band of gradeBands) {
    if (band.isPass != null) {
      gradePassLookup.set(
        `${band.gradingId}|${String(band.grade).trim().toUpperCase()}`,
        Boolean(band.isPass),
      );
    }
  }

  // Filter results by term & academicYearId for current-context programme stats & coverage
  const filteredSessionTerms = sessionTerms.filter((st) => {
    if (!matchesTermFilter(st.term, term)) return false;
    if (academicYearId != null && st["session.academicYearId"] != null) {
      return Number(st["session.academicYearId"]) === Number(academicYearId);
    }
    return true;
  });

  const publishedResults = results.filter((r) => String(r.resultStatus || "").toLowerCase() === "published");

  const contextPublishedResults = publishedResults.filter((r) => {
    if (!matchesTermFilter(r.term, term)) return false;
    if (academicYearId != null && r["session.academicYearId"] != null) {
      return Number(r["session.academicYearId"]) === Number(academicYearId);
    }
    return true;
  });

  // Result publication coverage: eligible cohorts (examSession + course + term) vs published cohorts
  const eligibleCohortKeys = new Set();
  for (const st of filteredSessionTerms) {
    if (st.examinationSessionId && st.courseId && st.term != null) {
      eligibleCohortKeys.add(`${st.examinationSessionId}|${st.courseId}|${st.term}`);
    }
  }
  const publishedCohortKeys = new Set();
  for (const r of contextPublishedResults) {
    if (r.examinationSessionId && r.courseId && r.term != null) {
      publishedCohortKeys.add(`${r.examinationSessionId}|${r.courseId}|${r.term}`);
    }
  }
  const eligibleCohorts = eligibleCohortKeys.size;
  const publishedCohorts = Array.from(eligibleCohortKeys).filter((key) =>
    publishedCohortKeys.has(key),
  ).length;

  // Historical cycle pass percentages (ordered oldest -> newest in selected cycles slice)
  const resultsByExamSession = new Map();
  for (const r of publishedResults) {
    if (!matchesTermFilter(r.term, term)) continue;
    const sid = Number(r.examinationSessionId);
    if (!sid) continue;
    if (!resultsByExamSession.has(sid)) resultsByExamSession.set(sid, []);
    resultsByExamSession.get(sid).push(r);
  }

  const sessionsWithResults = examSessions.filter((es) =>
    resultsByExamSession.has(Number(es.examinationSessionId)),
  );
  const recentSessionsDesc = sessionsWithResults.slice(0, cycles);
  const historicalSeries = recentSessionsDesc
    .slice()
    .reverse()
    .map((es) => {
      const esResults = resultsByExamSession.get(Number(es.examinationSessionId)) || [];
      let evaluated = 0;
      let passed = 0;
      for (const r of esResults) {
        const verdict = isPassingResult(r, gradePassLookup);
        if (verdict === null) continue;
        evaluated += 1;
        if (verdict) passed += 1;
      }
      return {
        examinationSessionId: Number(es.examinationSessionId),
        sessionName: es.sessionName,
        examStartDate: es.examStartDate,
        passPct: roundPercent(passed, evaluated),
        totalEvaluated: evaluated,
        passedCount: passed,
      };
    });

  const latestCycle = historicalSeries.length > 0 ? historicalSeries[historicalSeries.length - 1] : null;
  const previousCycle = historicalSeries.length > 1 ? historicalSeries[historicalSeries.length - 2] : null;

  // Active backlogs: latest published outcome per (studentId, courseId, term)
  const latestOutcomeByStudentCohort = new Map();
  const sessionOrder = new Map(
    examSessions.map((es, idx) => [Number(es.examinationSessionId), idx]),
  );

  for (const r of contextPublishedResults) {
    const key = `${r.studentId}|${r.courseId}|${r.term}`;
    const existing = latestOutcomeByStudentCohort.get(key);
    const rank = sessionOrder.get(Number(r.examinationSessionId)) ?? Number.MAX_SAFE_INTEGER;
    if (!existing || rank < existing.rank) {
      latestOutcomeByStudentCohort.set(key, { rank, row: r });
    }
  }

  const backlogStudents = new Set();
  const backlogStudentsByCourse = new Map();
  for (const { row } of latestOutcomeByStudentCohort.values()) {
    const verdict = isPassingResult(row, gradePassLookup);
    if (verdict === false) {
      const sId = Number(row.studentId);
      const cId = Number(row.courseId);
      backlogStudents.add(sId);
      if (!backlogStudentsByCourse.has(cId)) backlogStudentsByCourse.set(cId, new Set());
      backlogStudentsByCourse.get(cId).add(sId);
    }
  }

  // Programme-wise pass % & change vs previous session
  const latestSessionId = recentSessionsDesc[0]?.examinationSessionId;
  const prevSessionId = recentSessionsDesc[1]?.examinationSessionId;

  const programmePerformance = courses.map((course) => {
    const cId = Number(course.courseId);
    const courseResults = contextPublishedResults.filter((r) => Number(r.courseId) === cId);

    const calcCoursePass = (targetSessionId) => {
      const subset = targetSessionId
        ? courseResults.filter((r) => Number(r.examinationSessionId) === Number(targetSessionId))
        : courseResults;
      let evalCount = 0;
      let passCount = 0;
      for (const r of subset) {
        const verdict = isPassingResult(r, gradePassLookup);
        if (verdict === null) continue;
        evalCount += 1;
        if (verdict) passCount += 1;
      }
      return roundPercent(passCount, evalCount);
    };

    const currentPassPct = latestSessionId ? calcCoursePass(latestSessionId) : calcCoursePass(null);
    const prevPassPct = prevSessionId ? calcCoursePass(prevSessionId) : null;

    return {
      courseId: cId,
      courseName: course.courseName,
      passPct: currentPassPct ?? calcCoursePass(null),
      changePp: calcPpDelta(currentPassPct, prevPassPct),
      backlogsCount: backlogStudentsByCourse.get(cId)?.size || 0,
    };
  });

  // OBE response: PO/CO defined count + explicit unavailable attainment notice
  let obePayload;
  if (obeType === "PSO") {
    obePayload = {
      type: "PSO",
      definedCount: 0,
      attainmentAvailable: false,
      reason: "PSO (Program Specific Outcomes) model and approved attainment summary tables are not present in DB",
    };
  } else {
    obePayload = {
      type: obeType,
      definedCount: obeType === "PO" ? poCount : coCount,
      attainmentAvailable: false,
      reason: "Approved OBE attainment summary / target tables are not present in DB",
    };
  }

  return {
    summary: {
      activeBacklogsStudents: backlogStudents.size,
      activeBacklogsPct: roundPercent(backlogStudents.size, activeStudentsCount),
      resultPublicationCoveragePct: roundPercent(publishedCohorts, eligibleCohorts),
      publishedCohorts,
      eligibleCohorts,
      latestPassPct: latestCycle?.passPct ?? null,
      vsPreviousCyclePp: calcPpDelta(latestCycle?.passPct ?? null, previousCycle?.passPct ?? null),
      available: true,
    },
    historicalTrend: {
      cycles: historicalSeries.length,
      series: historicalSeries,
    },
    programmePerformance,
    obe: obePayload,
  };
}
