import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";
import { formatQueryDate } from "../../../utility/helper.js";
import {
  INACTIVE_STUDENT_STATUSES,
  WITHDRAWN_STUDENT_STATUSES,
  resolveAcademicYearWindow,
  roundPercent,
} from "../utils/leadershipHelpers.js";

/**
 * Fetches campus and academic year filter dropdown options in tenant scope.
 */
export async function getStudentAndAcademicFilters() {
  const [campuses, academicYears] = await Promise.all([
    scoped(model.campusModel).findAll({
      attributes: ["campusId", "campusName", "campusCode", "campusType"],
      order: [["campusName", "ASC"]],
      raw: true,
    }),
    scoped(model.acedmicYearModel).findAll({
      attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate", "isActive"],
      order: [["startingDate", "DESC"]],
      raw: true,
    }),
  ]);

  return { campuses, academicYears };
}

/**
 * Checks whether a date value falls inside [startDate, endDate] inclusive (YYYY-MM-DD).
 */
function isWithinDateWindow(dateValue, window) {
  if (!dateValue || !window) return false;
  const formatted = formatQueryDate(dateValue);
  return formatted >= window.startDate && formatted <= window.endDate;
}

/**
 * Checks if a student was enrolled on or before cutoffDate and had not exited on or before cutoffDate.
 */
function isStudentActiveAtDate(student, cutoffDate) {
  const enrolledAt = formatQueryDate(student.admisssionDate || student.enrollDate || student.createdAt);
  if (!enrolledAt || enrolledAt > cutoffDate) return false;

  if (WITHDRAWN_STUDENT_STATUSES.includes(student.studentStatus) || student.studentStatus === "deactive") {
    const exitDate = student.cancelDate ? formatQueryDate(student.cancelDate) : formatQueryDate(student.updatedAt);
    if (exitDate && exitDate <= cutoffDate) return false;
  }

  if (student.studentStatus === "graduated") {
    const gradDate = formatQueryDate(student.updatedAt);
    if (gradDate && gradDate <= cutoffDate) return false;
  }

  return true;
}

/**
 * Computes Student Strength, Enrolments, Graduated, Withdrawals, Multi-Year Trend, and Intake Capacity.
 */
export async function getStudentStrengthAndAdmissions({
  campusId,
  academicYearId,
  years = 5,
  groupBy = "strength",
} = {}) {
  const [academicYears, courses, batches, students] = await Promise.all([
    scoped(model.acedmicYearModel).findAll({
      attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate", "isActive"],
      order: [["startingDate", "DESC"]],
      raw: true,
    }),
    scoped(model.courseModel).findAll({
      attributes: ["courseId", "courseName", "courseCode"],
      order: [["courseName", "ASC"]],
      raw: true,
    }),
    scoped(model.batchModel).findAll({
      attributes: ["batchId", "sessionId", "intakeCapacity", "status"],
      include: [
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "courseId", "academicYearId"],
          required: true,
        },
      ],
      raw: true,
    }),
    scoped(model.studentModel).findAll({
      where: campusId != null ? { campusId } : undefined,
      attributes: [
        "studentId",
        "courseId",
        "batchId",
        "sessionId",
        "studentStatus",
        "admisssionDate",
        "enrollDate",
        "cancelDate",
        "createdAt",
        "updatedAt",
      ],
      include: [
        {
          model: model.sessionModel,
          as: "studentSession",
          attributes: ["sessionId", "academicYearId"],
          required: false,
        },
      ],
      raw: true,
    }),
  ]);

  const selectedAy =
    (academicYearId != null
      ? academicYears.find((ay) => Number(ay.academicYearId) === Number(academicYearId))
      : academicYears.find((ay) => ay.isActive)) || academicYears[0] || null;

  const selectedWindow = resolveAcademicYearWindow(selectedAy);
  const selectedAyIdx = selectedAy
    ? academicYears.findIndex((ay) => Number(ay.academicYearId) === Number(selectedAy.academicYearId))
    : -1;
  const previousAy = selectedAyIdx >= 0 && selectedAyIdx + 1 < academicYears.length
    ? academicYears[selectedAyIdx + 1]
    : null;
  const previousWindow = resolveAcademicYearWindow(previousAy);

  const activeStudentsWhereCount = students.filter(
    (s) => !INACTIVE_STUDENT_STATUSES.includes(s.studentStatus),
  ).length;

  let newEnrolments = 0;
  let graduated = 0;
  let withdrawals = 0;
  let prevYearActiveCount = 0;

  const currentCourseStats = new Map();
  const prevCourseActive = new Map();

  for (const course of courses) {
    currentCourseStats.set(Number(course.courseId), {
      courseId: Number(course.courseId),
      courseName: course.courseName,
      courseCode: course.courseCode,
      students: 0,
      withdrawals: 0,
    });
    prevCourseActive.set(Number(course.courseId), 0);
  }

  for (const student of students) {
    const courseId = Number(student.courseId);
    const enrollmentDate = student.admisssionDate || student.enrollDate || student.createdAt;
    const studentAyId = student["studentSession.academicYearId"];

    const isActiveNow =
      !WITHDRAWN_STUDENT_STATUSES.includes(student.studentStatus) &&
      student.studentStatus !== "deactive" &&
      student.studentStatus !== "graduated";

    if (isActiveNow && (!selectedWindow || isStudentActiveAtDate(student, selectedWindow.endDate))) {
      const entry = currentCourseStats.get(courseId);
      if (entry) entry.students += 1;
    }

    if (previousWindow && isStudentActiveAtDate(student, previousWindow.endDate)) {
      prevYearActiveCount += 1;
      prevCourseActive.set(courseId, (prevCourseActive.get(courseId) || 0) + 1);
    }

    const matchesSelectedEnrolment = selectedAy
      ? (studentAyId != null
          ? Number(studentAyId) === Number(selectedAy.academicYearId)
          : isWithinDateWindow(enrollmentDate, selectedWindow))
      : true;

    if (matchesSelectedEnrolment) {
      newEnrolments += 1;
    }

    if (student.studentStatus === "graduated") {
      if (!selectedWindow || isWithinDateWindow(student.updatedAt, selectedWindow)) {
        graduated += 1;
      }
    }

    if (WITHDRAWN_STUDENT_STATUSES.includes(student.studentStatus)) {
      const exitDate = student.cancelDate || student.updatedAt;
      if (!selectedWindow || isWithinDateWindow(exitDate, selectedWindow)) {
        withdrawals += 1;
        const entry = currentCourseStats.get(courseId);
        if (entry) entry.withdrawals += 1;
      }
    }
  }

  const trendYears = academicYears.slice(0, years).reverse();
  const strengthTrend = trendYears.map((ay) => {
    const win = resolveAcademicYearWindow(ay);
    const activeCount = win
      ? students.filter((s) => isStudentActiveAtDate(s, win.endDate)).length
      : activeStudentsWhereCount;
    return {
      academicYearId: Number(ay.academicYearId),
      yearTitle: ay.yearTitle,
      activeStudents: activeCount,
    };
  });

  // Admission intake from batchModel.intakeCapacity
  const enrolledByBatch = new Map();
  for (const s of students) {
    if (s.batchId != null) {
      enrolledByBatch.set(Number(s.batchId), (enrolledByBatch.get(Number(s.batchId)) || 0) + 1);
    }
  }

  let totalApprovedIntake = 0;
  let totalIntakeEnrolled = 0;
  let hasConfiguredIntake = false;
  const intakeByCourse = new Map();

  for (const course of courses) {
    intakeByCourse.set(Number(course.courseId), {
      courseId: Number(course.courseId),
      courseName: course.courseName,
      approvedIntake: 0,
      enrolled: 0,
      vacantSeats: 0,
      hasConfiguredIntake: false,
    });
  }

  for (const batch of batches) {
    const batchAyId = batch["session.academicYearId"];
    if (selectedAy && Number(batchAyId) !== Number(selectedAy.academicYearId)) {
      continue;
    }
    if (batch.intakeCapacity == null) continue;

    hasConfiguredIntake = true;
    const cap = Number(batch.intakeCapacity);
    const enrolled = enrolledByBatch.get(Number(batch.batchId)) || 0;
    totalApprovedIntake += cap;
    totalIntakeEnrolled += enrolled;

    const cId = Number(batch["session.courseId"]);
    const cIntake = intakeByCourse.get(cId);
    if (cIntake) {
      cIntake.hasConfiguredIntake = true;
      cIntake.approvedIntake += cap;
      cIntake.enrolled += enrolled;
      cIntake.vacantSeats = Math.max(0, cIntake.approvedIntake - cIntake.enrolled);
    }
  }

  const totalActiveInContext = selectedWindow
    ? Array.from(currentCourseStats.values()).reduce((sum, item) => sum + item.students, 0)
    : activeStudentsWhereCount;

  const yoyGrowthPct =
    previousWindow && prevYearActiveCount > 0
      ? Math.round(((totalActiveInContext - prevYearActiveCount) / prevYearActiveCount) * 1000) / 10
      : null;

  const strengthRows = Array.from(currentCourseStats.values()).map((row) => {
    const prevCount = prevCourseActive.get(row.courseId) || 0;
    const growthPct =
      previousWindow && prevCount > 0
        ? Math.round(((row.students - prevCount) / prevCount) * 1000) / 10
        : null;
    return {
      courseId: row.courseId,
      courseName: row.courseName,
      students: row.students,
      yoyGrowthPct: growthPct,
      withdrawals: row.withdrawals,
    };
  });

  const intakeRows = Array.from(intakeByCourse.values()).map((row) => ({
    courseId: row.courseId,
    courseName: row.courseName,
    approvedIntake: row.hasConfiguredIntake ? row.approvedIntake : null,
    enrolled: row.enrolled,
    vacantSeats: row.hasConfiguredIntake ? row.vacantSeats : null,
  }));

  return {
    academicYear: selectedAy
      ? { academicYearId: Number(selectedAy.academicYearId), yearTitle: selectedAy.yearTitle }
      : null,
    summary: {
      activeStudents: totalActiveInContext,
      yoyGrowthPct,
      newEnrolments,
      graduated,
      withdrawals,
      available: true,
    },
    strengthTrend: {
      years: trendYears.length,
      series: strengthTrend,
    },
    intake: hasConfiguredIntake
      ? {
          available: true,
          approvedIntake: totalApprovedIntake,
          enrolled: totalIntakeEnrolled,
          vacantSeats: Math.max(0, totalApprovedIntake - totalIntakeEnrolled),
          filledPct: roundPercent(totalIntakeEnrolled, totalApprovedIntake),
        }
      : {
          available: false,
          approvedIntake: null,
          enrolled: newEnrolments,
          vacantSeats: null,
          filledPct: null,
          reason: "Batch intakeCapacity is not configured for the selected academic year",
        },
    programmeBreakdown: {
      groupBy,
      rows: groupBy === "intake" ? intakeRows : strengthRows,
    },
  };
}
