import * as studentPromoteRepo from "../repository/studentPromoteRepository.js";
import * as studentService from "./studentService.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { formatQueryDate } from "../../../utility/helper.js";
import { getAcademicYearId } from "../../../utility/requestContext.js";
import { ATTENDANCE_IGNORED_STATUSES, ATTENDANCE_PRESENT_STATUSES } from "../../../constant.js";
import {
  buildTermName,
  resolveTotalTerms,
  termsForYear,
  termsPerYear,
  yearFromTerm,
} from "../../../utility/courseTerms.js";

const EXCLUDED_STATUSES = new Set([
  "Cancel Student",
  "Left Student",
  "Long Absent",
  "Non Attendant",
  "deactive",
  "transferred",
  "Admission Cancelled",
  "Withdrawn",
  "Discontinued",
  "Transferred Out",
]);

const BLOCKED_RESULT_STATUSES = new Set(["FAIL", "FAILED", "REAPPEAR", "DETAINED", "BLOCKED", "WITHHELD"]);
const FAIL_RESULT_STATUSES = new Set(["FAIL", "FAILED", "REAPPEAR", "DETAINED"]);

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function buildStudentName(s) {
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(" ").trim();
}

function getStudentStudyBatchId(student) {
  const id = student?.studyBatchId ?? student?.batchId ?? null;
  return id != null ? Number(id) : null;
}

function extractActiveAttemptStint(allHistories = [], studyBatchId = null) {
  if (studyBatchId == null || !allHistories.length) {
    return { activeHistories: allHistories, attemptStartMs: null };
  }

  const activeHistories = [];
  let hitPriorBatch = false;
  for (const h of allHistories) {
    const hBatchId = h.studyBatchId ?? h.batchId ?? null;
    if (hBatchId != null && Number(hBatchId) !== Number(studyBatchId)) {
      hitPriorBatch = true;
      break;
    }
    activeHistories.push(h);
  }

  if (!hitPriorBatch) {
    hitPriorBatch = allHistories.some((h) => {
      const hBatchId = h.studyBatchId ?? h.batchId ?? null;
      return hBatchId != null && Number(hBatchId) !== Number(studyBatchId);
    });
  }

  let attemptStartMs = null;
  if (hitPriorBatch && activeHistories.length > 0) {
    const oldestInStint = activeHistories[activeHistories.length - 1];
    const parsed = oldestInStint?.createdAt ? Date.parse(oldestInStint.createdAt) : NaN;
    if (Number.isFinite(parsed)) {
      attemptStartMs = parsed;
    }
  }

  return { activeHistories, attemptStartMs };
}

function formatBatchRange(batchYear, duration) {
  const y = Number(batchYear);
  if (!y) return null;
  const dur = Number(duration);
  if (dur > 0) return `${y}–${String(y + dur).slice(-2)}`;
  return String(y);
}

function resolveBatchEffectiveDate(batchYear, currentTerm, course, academicYears = []) {
  const y = Number(batchYear);
  if (!y || !currentTerm || !academicYears.length) return null;

  const currentProgYear = yearFromTerm(currentTerm, course);
  const nextCalYear = y + currentProgYear;
  const match = academicYears.find((ay) => {
    const startYear = ay.startingDate ? Number(String(ay.startingDate).slice(0, 4)) : null;
    return startYear === nextCalYear;
  });

  return match?.startingDate ? formatQueryDate(match.startingDate) : null;
}

function resolveReadinessLabel(counts) {
  if (counts.applicable === 0) {
    if (counts.completed > 0) return "Completed";
    if (counts.upcoming > 0) return "Upcoming";
    return "Needs setup";
  }
  if (counts.setupOrWindow > 0 && counts.ready === 0) return "Needs setup";
  if (counts.ready === counts.applicable) return "Ready";
  if (counts.blocked > 0 && counts.ready === 0 && counts.pending === 0) return "Blocked";
  if (counts.ready > 0 || counts.resolved > 0) return "Partially ready";
  return "Needs setup";
}

function matchesReadinessFilter(readiness, filter) {
  if (!filter || filter === "ALL") return true;
  return readiness.toUpperCase().replace(/\s+/g, "_") === filter;
}

function indexProgressionSignals(
  { histories, results, overdueInvoices, decisions = [] },
  today,
  { students = [] } = {},
) {
  const studyBatchByStudentId = new Map();
  for (const s of students) {
    const sid = Number(s.studentId);
    const sbid = getStudentStudyBatchId(s);
    if (sid && sbid != null) studyBatchByStudentId.set(sid, sbid);
  }

  const rawHistoriesByStudent = new Map();
  for (const h of histories) {
    if (!rawHistoriesByStudent.has(h.studentId)) rawHistoriesByStudent.set(h.studentId, []);
    rawHistoriesByStudent.get(h.studentId).push(h);
  }

  const historiesByStudent = new Map();
  const attemptStartByStudentId = new Map();
  for (const [sid, list] of rawHistoriesByStudent.entries()) {
    const sbid = studyBatchByStudentId.get(Number(sid)) ?? null;
    const { activeHistories, attemptStartMs } = extractActiveAttemptStint(list, sbid);
    historiesByStudent.set(sid, activeHistories);
    if (attemptStartMs != null) {
      attemptStartByStudentId.set(Number(sid), attemptStartMs);
    }
  }

  const latestResultByStudentTerm = new Map();
  for (const r of results) {
    const attemptStartMs = attemptStartByStudentId.get(Number(r.studentId)) ?? null;
    if (attemptStartMs != null && r.createdAt) {
      const rMs = Date.parse(r.createdAt);
      if (Number.isFinite(rMs) && rMs < attemptStartMs) continue;
    }
    const key = `${r.studentId}|${r.term}`;
    if (!latestResultByStudentTerm.has(key)) latestResultByStudentTerm.set(key, r);
  }

  const overdueByStudent = new Map();
  const overdueAmountByStudent = new Map();
  for (const inv of overdueInvoices) {
    if (!inv.dueDate || inv.dueDate >= today) continue;
    overdueByStudent.set(inv.studentId, (overdueByStudent.get(inv.studentId) || 0) + 1);
    const due = Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0));
    overdueAmountByStudent.set(inv.studentId, (overdueAmountByStudent.get(inv.studentId) || 0) + due);
  }

  const decisionByStudentTerm = new Map();
  const confirmedPromotionByStudentTargetTerm = new Map();
  for (const d of decisions) {
    if (d.decisionStatus === "CANCELLED") continue;
    const expectedStudyBatch = studyBatchByStudentId.get(Number(d.studentId)) ?? null;
    const dStudyBatch = d.studyBatchId ?? d.batchId ?? null;
    if (expectedStudyBatch != null && dStudyBatch != null && Number(dStudyBatch) !== expectedStudyBatch) {
      continue;
    }
    const key = `${d.studentId}|${d.currentTerm}`;
    if (!decisionByStudentTerm.has(key)) decisionByStudentTerm.set(key, d);
    if (
      d.decisionStatus === "CONFIRMED" &&
      d.targetTerm != null &&
      ["PROMOTE", "CONDITIONAL_PROMOTION"].includes(d.decisionAction)
    ) {
      const targetKey = `${d.studentId}|${d.targetTerm}`;
      if (!confirmedPromotionByStudentTargetTerm.has(targetKey)) {
        confirmedPromotionByStudentTargetTerm.set(targetKey, d);
      }
    }
  }

  return {
    historiesByStudent,
    attemptStartByStudentId,
    latestResultByStudentTerm,
    overdueByStudent,
    overdueAmountByStudent,
    decisionByStudentTerm,
    confirmedPromotionByStudentTargetTerm,
  };
}

function resolveAcademicYearForTerm(batchYear, term, course, academicYears = []) {
  const y = Number(batchYear);
  if (!y || !term || !academicYears.length) return null;
  const progYear = yearFromTerm(term, course);
  const startCalYear = y + (progYear - 1);
  return (
    academicYears.find(
      (ay) => ay.startingDate && Number(String(ay.startingDate).slice(0, 4)) === startCalYear,
    ) || null
  );
}

function resolveReferenceAcademicYear(academicYears = [], batch = null, preferredAcademicYearId = null) {
  const findAy = (id) =>
    id != null ? academicYears.find((ay) => Number(ay.academicYearId) === Number(id)) || null : null;

  const tenantAyId = preferredAcademicYearId ?? getAcademicYearId() ?? null;
  return (
    findAy(tenantAyId) ||
    (tenantAyId != null ? { academicYearId: Number(tenantAyId) } : null) ||
    academicYears.find((ay) => ay.isActive) ||
    findAy(batch?.session?.academicYearId) ||
    (batch?.session?.academicYearId != null ? { academicYearId: Number(batch.session.academicYearId) } : null)
  );
}

function resolveStudentAcademicYearId(student, batchYear, currentTerm, course, academicYears = []) {
  return (
    student.studentClassSectionTerm?.classSection?.academicYearId ??
    resolveAcademicYearForTerm(batchYear, currentTerm, course, academicYears)?.academicYearId ??
    student.studentClassSectionTerm?.classSection?.classSession?.academicYearId ??
    null
  );
}

function resolveAcademicYearTerms(batchYear, activeAy, course) {
  const activeCalendarYear = activeAy?.startingDate
    ? Number(String(activeAy.startingDate).slice(0, 4))
    : null;
  const y = Number(batchYear);
  const duration = Number(course?.courseDuration) || 0;
  if (!activeCalendarYear || !y) return null;
  const yearNumber = activeCalendarYear - y + 1;
  if (yearNumber < 1 || (duration > 0 && yearNumber > duration)) return null;
  const terms = termsForYear(yearNumber, course);
  return terms.length ? terms : null;
}

function getExplicitEntryAcademicYearId(entry) {
  return (
    entry?.classSection?.academicYearId ??
    entry?.classSection?.classSession?.academicYearId ??
    entry?.academicYearId ??
    null
  );
}

function resolveEntryAcademicYearId(entry, batchYear, term, course, academicYears = []) {
  return (
    getExplicitEntryAcademicYearId(entry) ??
    resolveAcademicYearForTerm(batchYear, term, course, academicYears)?.academicYearId ??
    null
  );
}

function resolveStudentEntryForAcademicYear({
  student,
  studentHistories = [],
  decisionByStudentTerm = null,
  activeAy,
  course,
  batchYear,
  academicYears = [],
  batchSessionAcademicYearId = null,
}) {
  const targetAyId = activeAy?.academicYearId != null ? Number(activeAy.academicYearId) : null;
  const currentSectionTerm = student.studentClassSectionTerm || null;

  if (!targetAyId) {
    return {
      inAcademicYear: true,
      movedAfterAy: false,
      currentTerm: resolveStudentCurrentTerm(student, studentHistories),
      sectionTerm: currentSectionTerm,
    };
  }

  const ayTerms = resolveAcademicYearTerms(batchYear, activeAy, course);
  const ayTermSet = ayTerms ? new Set(ayTerms) : null;
  const ayMinTerm = ayTerms ? Math.min(...ayTerms) : null;
  const ayMaxTerm = ayTerms ? Math.max(...ayTerms) : null;

  const currentRawTerm = Number(currentSectionTerm?.term) || null;
  const explicitCurrentAyId = getExplicitEntryAcademicYearId(currentSectionTerm);
  const currentAyId = currentSectionTerm
    ? resolveEntryAcademicYearId(currentSectionTerm, batchYear, currentRawTerm, course, academicYears)
    : null;

  // A live enrollment belongs directly to targetAyId if:
  // - its term is NOT past targetAyId's year terms (even if classSection.academicYearId still carries the batch AY)
  // - if its term is below targetAyId's year terms (e.g. repeat Sem 1 in AY 2), explicit AY must equal targetAyId
  // - if its term is inside targetAyId's year terms, explicit AY (if set) must equal targetAyId
  const isCurrentInTargetAy = (() => {
    if (!currentSectionTerm) return false;
    if (ayMaxTerm != null && currentRawTerm != null && currentRawTerm > ayMaxTerm) return false;
    if (ayMinTerm != null && currentRawTerm != null && currentRawTerm < ayMinTerm) {
      return explicitCurrentAyId != null && Number(explicitCurrentAyId) === targetAyId;
    }
    if (ayTermSet && currentRawTerm != null && ayTermSet.has(currentRawTerm)) {
      return !(
        explicitCurrentAyId != null &&
        isAcademicYearAfter(explicitCurrentAyId, targetAyId, academicYears)
      );
    }
    if (explicitCurrentAyId != null) return Number(explicitCurrentAyId) === targetAyId;
    return currentAyId != null && Number(currentAyId) === targetAyId;
  })();

  if (isCurrentInTargetAy) {
    return {
      inAcademicYear: true,
      movedAfterAy: false,
      currentTerm: currentRawTerm || resolveStudentCurrentTerm(student, studentHistories),
      sectionTerm: currentSectionTerm,
    };
  }

  const isMovedPastTargetAy = Boolean(
    (currentAyId != null && isAcademicYearAfter(currentAyId, targetAyId, academicYears)) ||
      (ayMaxTerm != null && currentRawTerm != null && currentRawTerm > ayMaxTerm),
  );

  // 2) Student previously studied in targetAyId (studentHistories is ordered newest-first)
  const matchingHistory = studentHistories.find((h) => {
    const hTerm = Number(h.currentTerm ?? h.classSectionTerm?.term) || null;
    if (ayMaxTerm != null && hTerm != null && hTerm > ayMaxTerm) return false;
    const explicitHAyId = getExplicitEntryAcademicYearId(h);
    if (ayTermSet && hTerm != null && ayTermSet.has(hTerm)) {
      return explicitHAyId == null || Number(explicitHAyId) === targetAyId;
    }
    const hAyId = resolveEntryAcademicYearId(h, batchYear, hTerm, course, academicYears);
    return hAyId != null && Number(hAyId) === targetAyId;
  });

  if (matchingHistory) {
    const hTerm = Number(matchingHistory.currentTerm ?? matchingHistory.classSectionTerm?.term) || null;
    return {
      inAcademicYear: true,
      movedAfterAy: isMovedPastTargetAy,
      currentTerm: hTerm,
      sectionTerm: {
        classSectionTermId:
          matchingHistory.classSectionTermId ?? matchingHistory.classSectionTerm?.classSectionTermId ?? null,
        classSectionsId: matchingHistory.classSectionsId ?? matchingHistory.classSection?.classSectionsId ?? null,
        term: hTerm,
        classSection: matchingHistory.classSection || null,
      },
    };
  }

  // 2b) Fallback: confirmed promotion decision in targetAyId's terms when history lacks AY match
  if (isMovedPastTargetAy && decisionByStudentTerm && ayTerms) {
    const confirmedTerm = [...ayTerms]
      .sort((a, b) => b - a)
      .find((t) => {
        const d = decisionByStudentTerm.get(`${student.studentId}|${t}`);
        return (
          d?.decisionStatus === "CONFIRMED" &&
          ["PROMOTE", "CONDITIONAL_PROMOTION"].includes(d.decisionAction)
        );
      });
    if (confirmedTerm != null) {
      return {
        inAcademicYear: true,
        movedAfterAy: true,
        currentTerm: confirmedTerm,
        sectionTerm: null,
      };
    }
  }

  // 3) Unmapped student belonging to a batch in targetAyId
  if (
    !currentSectionTerm &&
    !studentHistories.length &&
    batchSessionAcademicYearId != null &&
    Number(batchSessionAcademicYearId) === targetAyId
  ) {
    return {
      inAcademicYear: true,
      movedAfterAy: false,
      currentTerm: null,
      sectionTerm: null,
    };
  }

  // 4) Graduated student without AY-tagged section/history in a batch of targetAyId
  if (
    student.studentStatus === "graduated" &&
    currentAyId == null &&
    batchSessionAcademicYearId != null &&
    Number(batchSessionAcademicYearId) === targetAyId
  ) {
    return {
      inAcademicYear: true,
      movedAfterAy: false,
      currentTerm: currentRawTerm,
      sectionTerm: currentSectionTerm,
    };
  }

  return {
    inAcademicYear: false,
    movedAfterAy: false,
    currentTerm: null,
    sectionTerm: null,
  };
}

function isAcademicYearAfter(candidateAyId, referenceAyId, academicYears = []) {
  if (!candidateAyId || !referenceAyId) return false;
  if (Number(candidateAyId) === Number(referenceAyId)) return false;

  const candidateAy = academicYears.find((ay) => Number(ay.academicYearId) === Number(candidateAyId));
  const referenceAy = academicYears.find((ay) => Number(ay.academicYearId) === Number(referenceAyId));

  if (candidateAy?.startingDate && referenceAy?.startingDate) {
    const cDate = String(candidateAy.startingDate).slice(0, 10);
    const rDate = String(referenceAy.startingDate).slice(0, 10);
    if (cDate !== rDate) return cDate > rDate;
  }

  return Number(candidateAyId) > Number(referenceAyId);
}

function resolveNextAcademicYear(referenceAyId, academicYears = []) {
  if (!referenceAyId || !academicYears.length) return null;
  const sorted = [...academicYears].sort((a, b) => {
    const aDate = String(a.startingDate || "");
    const bDate = String(b.startingDate || "");
    if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
    return Number(a.academicYearId) - Number(b.academicYearId);
  });
  return sorted.find((ay) => isAcademicYearAfter(ay.academicYearId, referenceAyId, academicYears)) || null;
}

function isStudentFailedForTerm({ studentHistories = [], result = null, academicResults = null, currentTerm }) {
  if (currentTerm == null) return false;
  const failedHistory = studentHistories.some(
    (h) =>
      Number(h.currentTerm ?? h.classSectionTerm?.term) === Number(currentTerm) &&
      (h.status === "failed" ||
        (h.decisionStatus === "CONFIRMED" && h.decisionAction === "RETAIN")),
  );
  const normalizedResult = String(result?.resultStatus || "").trim().toUpperCase();
  const failedResult = FAIL_RESULT_STATUSES.has(normalizedResult);
  const failedSubjects = Boolean(
    academicResults && (academicResults.failedSubjects > 0 || academicResults.activeBacklogs > 0),
  );
  return failedHistory || failedResult || failedSubjects;
}

function resolveStudentProgressionTarget({
  student,
  course,
  currentTerm,
  isFailed = false,
  batchSectionTerms = [],
  courseSectionTerms = [],
  academicYears = [],
  batch = null,
}) {
  const totalTerms = resolveTotalTerms(course);
  const previousHistoryStatus = isFailed ? "failed" : "passed";
  const tpy = termsPerYear(course);
  const currentYearNum = currentTerm != null ? yearFromTerm(currentTerm, course) : null;
  const repeatFirstTerm = currentYearNum != null ? (currentYearNum - 1) * tpy + 1 : null;
  const isGraduating = currentTerm != null && totalTerms > 0 && currentTerm >= totalTerms;

  if (currentTerm == null) {
    return {
      isGraduating: false,
      currentTerm,
      forwardTerm: null,
      repeatTerm: null,
      targetTerm: null,
      crossYear: false,
      isYearEnd: false,
      isYearRepeat: false,
      forwardSection: null,
      repeatSection: null,
      targetSection: null,
      targetAcademicYearId: null,
      previousHistoryStatus,
    };
  }

  const forwardTerm = !isGraduating ? currentTerm + 1 : null;
  const forwardYearNum = forwardTerm != null ? yearFromTerm(forwardTerm, course) : null;
  const crossYear = forwardYearNum != null && currentYearNum != null && forwardYearNum > currentYearNum;
  const isYearEnd = Boolean(crossYear || isGraduating || (tpy > 0 && currentTerm % tpy === 0));
  const isYearRepeat = Boolean(isFailed && isYearEnd);
  const targetTerm = isYearRepeat ? repeatFirstTerm : forwardTerm;

  const forwardSection = !isGraduating
    ? resolveTargetSectionTerm(student, forwardTerm, batchSectionTerms)
    : null;

  const currentAyId = resolveStudentAcademicYearId(
    student,
    batch?.batch,
    currentTerm,
    course,
    academicYears,
  );
  const nextAy = resolveNextAcademicYear(currentAyId, academicYears);
  const repeatPool = courseSectionTerms.length ? courseSectionTerms : batchSectionTerms;
  const studentStudyBatchId = getStudentStudyBatchId(student);
  let repeatSection = resolveTargetSectionTerm(student, repeatFirstTerm, repeatPool, {
    matchAnyBatch: true,
    academicYearId: nextAy?.academicYearId ?? null,
    excludeAcademicYearId: nextAy ? null : currentAyId,
    excludeBatchId: studentStudyBatchId,
    academicYears,
    course,
  });
  if (!repeatSection && batch?.batch != null) {
    repeatSection = resolveTargetSectionTerm(student, repeatFirstTerm, repeatPool, {
      matchAnyBatch: true,
      excludeBatchId: studentStudyBatchId,
      targetBatchYear: Number(batch.batch) + 1,
      academicYears,
      course,
    });
  }

  if (!isYearEnd) {
    return {
      isGraduating: false,
      currentTerm,
      forwardTerm,
      repeatTerm: repeatFirstTerm,
      targetTerm,
      crossYear: false,
      isYearEnd: false,
      isYearRepeat: false,
      forwardSection,
      repeatSection,
      targetSection:
        forwardSection || resolveTargetSectionTerm(student, forwardTerm, courseSectionTerms),
      targetAcademicYearId: null,
      previousHistoryStatus,
    };
  }

  const resolvedForwardSection = !isGraduating
    ? forwardSection || resolveTargetSectionTerm(student, forwardTerm, courseSectionTerms)
    : null;

  return {
    isGraduating,
    currentTerm,
    forwardTerm,
    repeatTerm: repeatFirstTerm,
    targetTerm: isGraduating && !isYearRepeat ? null : targetTerm,
    crossYear: Boolean(crossYear),
    isYearEnd: true,
    isYearRepeat,
    forwardSection: resolvedForwardSection,
    repeatSection,
    targetSection: isYearRepeat ? repeatSection : resolvedForwardSection,
    targetAcademicYearId: nextAy?.academicYearId ?? null,
    previousHistoryStatus,
  };
}

function resolveStudentCurrentTerm(student, studentHistories) {
  const directTerm = Number(student.studentClassSectionTerm?.term);
  if (directTerm > 0) return directTerm;
  const currentHist = studentHistories.find((h) => h.status === "current");
  return Number(currentHist?.currentTerm ?? currentHist?.classSectionTerm?.term) || null;
}

function classifyStudent(
  student,
  course,
  targetTermExists,
  signals,
  activeAcademicYearId,
  academicYears = [],
  batchYear = null,
  { currentTermOverride = undefined, movedAfterAy = false } = {},
) {
  if (EXCLUDED_STATUSES.has(student.studentStatus)) {
    return { bucket: "EXCLUDED", reasons: [`Status: ${student.studentStatus}`], currentTerm: null };
  }

  if (student.studentStatus === "graduated") {
    return { bucket: "PROGRAMME_COMPLETED", reasons: ["Programme completed"], currentTerm: null };
  }

  const studentHistories = signals.historiesByStudent.get(student.studentId) || [];
  const currentTerm =
    currentTermOverride !== undefined
      ? currentTermOverride
      : resolveStudentCurrentTerm(student, studentHistories);
  const totalTerms = resolveTotalTerms(course);

  const currentAcademicYearId = resolveStudentAcademicYearId(
    student,
    batchYear,
    currentTerm,
    course,
    academicYears,
  );
  const passedCount = studentHistories.filter((h) => h.status === "passed").length;
  const confirmedPromotion =
    currentTerm != null
      ? signals.confirmedPromotionByStudentTargetTerm?.get(`${student.studentId}|${currentTerm}`) || null
      : null;

  if (
    movedAfterAy ||
    (activeAcademicYearId &&
      currentAcademicYearId &&
      isAcademicYearAfter(currentAcademicYearId, activeAcademicYearId, academicYears) &&
      (passedCount > 0 || Boolean(confirmedPromotion)))
  ) {
    return {
      bucket: "ADVANCED",
      reasons: ["Already promoted for next cycle"],
      currentTerm,
      result:
        currentTerm != null
          ? signals.latestResultByStudentTerm.get(`${student.studentId}|${currentTerm}`) || null
          : null,
      decision:
        (currentTerm != null
          ? signals.decisionByStudentTerm?.get(`${student.studentId}|${currentTerm}`) || null
          : null) || confirmedPromotion,
    };
  }

  const confirmedDecision =
    currentTerm != null
      ? signals.decisionByStudentTerm?.get(`${student.studentId}|${currentTerm}`) || null
      : null;

  if (confirmedDecision?.decisionStatus === "CONFIRMED") {
    if (confirmedDecision.decisionAction === "RETAIN") {
      return {
        bucket: "RETAINED",
        retained: true,
        reasons: confirmedDecision.decisionReason ? [confirmedDecision.decisionReason] : ["Retained"],
        currentTerm,
        result: signals.latestResultByStudentTerm.get(`${student.studentId}|${currentTerm}`) || null,
        decision: confirmedDecision,
      };
    }
    if (confirmedDecision.decisionAction === "DEFER") {
      return {
        bucket: "DEFERRED",
        reasons: confirmedDecision.reassessmentEvent
          ? [`Reassessment event: ${confirmedDecision.reassessmentEvent}`]
          : ["Deferred"],
        currentTerm,
        result: signals.latestResultByStudentTerm.get(`${student.studentId}|${currentTerm}`) || null,
        decision: confirmedDecision,
      };
    }
    if (confirmedDecision.decisionAction === "SCHEDULED") {
      return {
        bucket: "SCHEDULED",
        reasons: ["Scheduled for progression"],
        currentTerm,
        result: signals.latestResultByStudentTerm.get(`${student.studentId}|${currentTerm}`) || null,
        decision: confirmedDecision,
      };
    }
  }

  if (!currentTerm || !totalTerms) {
    return { bucket: "SETUP_OR_WINDOW", reasons: ["Current term not assigned"], currentTerm };
  }

  const isFinalTerm = currentTerm >= totalTerms;
  if (!isFinalTerm && !targetTermExists) {
    return {
      bucket: "SETUP_OR_WINDOW",
      reasons: [`Target ${buildTermName(course.termType, currentTerm + 1)} section not configured`],
      currentTerm,
    };
  }

  const overdueCount = signals.overdueByStudent.get(student.studentId) || 0;
  const failedHistory = studentHistories.some(
    (h) =>
      Number(h.currentTerm ?? h.classSectionTerm?.term) === currentTerm &&
      (h.status === "failed" ||
        (h.decisionStatus === "CONFIRMED" && h.decisionAction === "RETAIN")),
  );
  const result = signals.latestResultByStudentTerm.get(`${student.studentId}|${currentTerm}`) || null;
  const normalizedResult = String(result?.resultStatus || "").trim().toUpperCase();

  if (failedHistory || BLOCKED_RESULT_STATUSES.has(normalizedResult) || overdueCount > 0) {
    const reasons = [];
    if (failedHistory || BLOCKED_RESULT_STATUSES.has(normalizedResult)) {
      reasons.push(normalizedResult ? `Result: ${result.resultStatus}` : "Term failed");
    }
    if (overdueCount > 0) reasons.push(`${overdueCount} overdue fee invoice(s)`);
    return {
      bucket: "BLOCKED",
      retained: failedHistory || BLOCKED_RESULT_STATUSES.has(normalizedResult),
      reasons,
      currentTerm,
      result,
    };
  }

  if (!result || !result.publishedAt) {
    return {
      bucket: "PENDING",
      reasons: [!result ? "Result not generated" : "Result pending publication"],
      currentTerm,
      result,
    };
  }

  return {
    bucket: isFinalTerm ? "TO_GRADUATE" : "TO_PROMOTE",
    reasons: [],
    currentTerm,
    result,
  };
}

function emptyBatchCounts() {
  return {
    students: 0,
    toPromote: 0,
    toGraduate: 0,
    ready: 0,
    pending: 0,
    blocked: 0,
    setupOrWindow: 0,
    attention: 0,
    advanced: 0,
    completed: 0,
    processed: 0,
    retained: 0,
    deferred: 0,
    scheduled: 0,
    upcoming: 0,
    excluded: 0,
    applicable: 0,
    resolved: 0,
  };
}

function resolveAcademicYearBatchPosition({
  course,
  batchYear,
  activeAy,
  batchStudents = [],
  configuredTerms = new Set(),
  signals,
}) {
  const totalTerms = resolveTotalTerms(course);
  const duration = Number(course.courseDuration) || 0;
  const activeCalendarYear = activeAy?.startingDate
    ? Number(String(activeAy.startingDate).slice(0, 4))
    : null;

  if (!activeCalendarYear || !batchYear) {
    return { currentTerm: null, targetTerm: null, isGraduating: false, isUpcoming: false };
  }

  const currentYearNumber = activeCalendarYear - Number(batchYear) + 1;
  if (currentYearNumber < 1) {
    return { currentTerm: null, targetTerm: null, isGraduating: false, isUpcoming: true };
  }
  if (duration > 0 && currentYearNumber > duration) {
    return {
      currentTerm: totalTerms || null,
      targetTerm: null,
      isGraduating: Boolean(totalTerms),
      isUpcoming: false,
    };
  }

  const ayTerms = termsForYear(currentYearNumber, course);
  if (!ayTerms.length) {
    return { currentTerm: null, targetTerm: null, isGraduating: false, isUpcoming: false };
  }

  const ayTermSet = new Set(ayTerms);
  const activeTermFreq = new Map();
  const signalTermsInAy = new Set();
  let hasStudentPastAy = false;

  for (const s of batchStudents) {
    const sHistories = signals.historiesByStudent.get(s.studentId) || [];
    const curTerm = resolveStudentCurrentTerm(s, sHistories);
    if (curTerm != null) {
      if (ayTermSet.has(curTerm)) {
        activeTermFreq.set(curTerm, (activeTermFreq.get(curTerm) || 0) + 1);
      } else if (curTerm > ayTerms[ayTerms.length - 1]) {
        hasStudentPastAy = true;
      }
    }
    for (const h of sHistories) {
      const ht = Number(h.classSectionTerm?.term);
      if (ayTermSet.has(ht)) signalTermsInAy.add(ht);
    }
    for (const t of ayTerms) {
      if (signals.decisionByStudentTerm?.has(`${s.studentId}|${t}`)) {
        signalTermsInAy.add(t);
      }
    }
  }

  let currentTerm = null;
  if (activeTermFreq.size > 0) {
    let bestFreq = -1;
    for (const [termNum, freq] of activeTermFreq.entries()) {
      if (freq > bestFreq || (freq === bestFreq && termNum > currentTerm)) {
        bestFreq = freq;
        currentTerm = termNum;
      }
    }
  } else if (signalTermsInAy.size > 0) {
    currentTerm = Math.max(...signalTermsInAy);
  } else if (hasStudentPastAy) {
    currentTerm = ayTerms[ayTerms.length - 1];
  } else {
    const configuredInAy = ayTerms.filter((t) => configuredTerms.has(t));
    currentTerm = configuredInAy.length ? configuredInAy[configuredInAy.length - 1] : ayTerms[0];
  }

  const isGraduating = currentTerm != null && totalTerms > 0 && currentTerm >= totalTerms;
  const targetTerm = currentTerm != null && !isGraduating ? currentTerm + 1 : null;

  return { currentTerm, targetTerm, isGraduating, isUpcoming: false };
}

function resolveOverviewTermBucket({
  student,
  currentTerm,
  isGraduating,
  isUpcoming,
  targetTermExists,
  signals,
}) {
  if (EXCLUDED_STATUSES.has(student.studentStatus)) {
    return { bucket: "EXCLUDED" };
  }

  if (student.studentStatus === "graduated") {
    return { bucket: "PROGRAMME_COMPLETED" };
  }

  if (isUpcoming) {
    return { bucket: "UPCOMING" };
  }

  if (currentTerm == null) {
    return { bucket: "SETUP_OR_WINDOW" };
  }

  const decision = signals.decisionByStudentTerm?.get(`${student.studentId}|${currentTerm}`) || null;
  if (decision?.decisionStatus === "CONFIRMED") {
    switch (decision.decisionAction) {
      case "PROMOTE":
      case "CONDITIONAL_PROMOTION":
        return { bucket: "ADVANCED" };
      case "COMPLETE_PROGRAMME":
        return { bucket: "PROGRAMME_COMPLETED" };
      case "RETAIN":
        return { bucket: "RETAINED", retained: true };
      case "DEFER":
        return { bucket: "DEFERRED" };
      case "SCHEDULED":
        return { bucket: "SCHEDULED" };
      case "KEEP_PENDING":
        return { bucket: "PENDING" };
    }
  }

  if (decision?.decisionStatus === "PROPOSED") {
    switch (decision.decisionAction) {
      case "PROMOTE":
      case "CONDITIONAL_PROMOTION":
        return { bucket: isGraduating ? "TO_GRADUATE" : "TO_PROMOTE" };
      case "COMPLETE_PROGRAMME":
        return { bucket: "TO_GRADUATE" };
      case "RETAIN":
        return { bucket: "BLOCKED", retained: true };
      case "DEFER":
        return { bucket: "BLOCKED", retained: false };
      case "SCHEDULED":
        return { bucket: "SCHEDULED" };
      case "KEEP_PENDING":
        return { bucket: "PENDING" };
    }
  }

  const studentHistories = signals.historiesByStudent.get(student.studentId) || [];
  const actualTerm = resolveStudentCurrentTerm(student, studentHistories);
  const termHistory = studentHistories.find(
    (h) => Number(h.currentTerm ?? h.classSectionTerm?.term) === Number(currentTerm),
  );

  if (termHistory?.status === "passed" || (actualTerm != null && actualTerm > currentTerm)) {
    return { bucket: isGraduating ? "PROGRAMME_COMPLETED" : "ADVANCED" };
  }

  if (termHistory?.status === "failed") {
    return { bucket: "BLOCKED", retained: true };
  }

  if (actualTerm == null) {
    return { bucket: "SETUP_OR_WINDOW" };
  }

  if (actualTerm < currentTerm) {
    return { bucket: "PENDING" };
  }

  if (!isGraduating && !targetTermExists) {
    return { bucket: "SETUP_OR_WINDOW" };
  }

  return { bucket: isGraduating ? "TO_GRADUATE" : "TO_PROMOTE" };
}

function applyBucketToCounts(counts, classification) {
  counts.students += 1;
  switch (classification.bucket) {
    case "TO_PROMOTE":
      counts.toPromote += 1;
      counts.ready += 1;
      counts.applicable += 1;
      break;
    case "TO_GRADUATE":
      counts.toGraduate += 1;
      counts.ready += 1;
      counts.applicable += 1;
      break;
    case "PENDING":
      counts.pending += 1;
      counts.attention += 1;
      counts.applicable += 1;
      break;
    case "BLOCKED":
      counts.blocked += 1;
      counts.attention += 1;
      counts.applicable += 1;
      if (classification.retained) counts.retained += 1;
      break;
    case "SETUP_OR_WINDOW":
      counts.setupOrWindow += 1;
      counts.attention += 1;
      counts.applicable += 1;
      break;
    case "ADVANCED":
      counts.advanced += 1;
      counts.processed += 1;
      counts.resolved += 1;
      counts.applicable += 1;
      break;
    case "PROGRAMME_COMPLETED":
      counts.completed += 1;
      counts.processed += 1;
      counts.resolved += 1;
      counts.applicable += 1;
      break;
    case "RETAINED":
      counts.retained += 1;
      counts.processed += 1;
      counts.resolved += 1;
      counts.applicable += 1;
      break;
    case "DEFERRED":
      counts.deferred += 1;
      counts.processed += 1;
      counts.resolved += 1;
      counts.applicable += 1;
      break;
    case "SCHEDULED":
      counts.scheduled += 1;
      counts.applicable += 1;
      break;
    case "UPCOMING":
      counts.upcoming += 1;
      break;
    case "EXCLUDED":
      counts.excluded += 1;
      break;
  }
}

export async function getPromotionOverview(query = {}) {
  const courses = await studentPromoteRepo.fetchScopedCourses({
    search: query.search,
    courseId: query.courseId,
  });

  if (!courses.length) {
    return buildEmptyOverviewResponse();
  }

  const courseIds = courses.map((c) => Number(c.courseId));
  const batches = await studentPromoteRepo.fetchScopedBatches({
    courseIds,
    batchId: query.batchId,
  });

  const batchIds = batches.map((b) => Number(b.batchId));
  const [sectionTerms, students, academicYears] = await Promise.all([
    studentPromoteRepo.fetchBatchSectionTerms(courseIds, batchIds),
    studentPromoteRepo.fetchStudentsForBatches(courseIds, batchIds),
    studentPromoteRepo.fetchAcademicYears(),
  ]);

  const studentIds = students.map((s) => Number(s.studentId));
  const today = formatQueryDate();
  const signalsRaw = await studentPromoteRepo.fetchStudentProgressionSignals(studentIds, {
    includeResults: false,
    includeInvoices: false,
  });
  const signals = indexProgressionSignals(signalsRaw, today, { students });

  const activeAy = resolveReferenceAcademicYear(academicYears, null, query.academicYearId);

  // Index configured section terms by courseId|batchId -> Set<term>
  const configuredTermsByBatch = new Map();
  for (const st of sectionTerms) {
    const key = `${st.classSection.courseId}|${st.classSection.batchId}`;
    if (!configuredTermsByBatch.has(key)) configuredTermsByBatch.set(key, new Set());
    configuredTermsByBatch.get(key).add(Number(st.term));
  }

  // Group students by active studyBatchId
  const studentsByBatch = new Map();
  for (const s of students) {
    const sBatchId = getStudentStudyBatchId(s);
    if (!studentsByBatch.has(sBatchId)) studentsByBatch.set(sBatchId, []);
    studentsByBatch.get(sBatchId).push(s);
  }

  const programmeMap = new Map();

  // Group batches by (courseId, sessionId) matching /main/classSectionRecord/batches
  for (const b of batches) {
    const session = b.session;
    const course = session?.course;
    if (!course) continue;

    const groupKey = `${course.courseId}_${session.sessionId}`;
    if (!programmeMap.has(groupKey)) {
      programmeMap.set(groupKey, {
        courseId: Number(course.courseId),
        courseName: course.courseName,
        courseCode: course.courseCode,
        sessionId: Number(session.sessionId),
        sessionName: session.sessionName,
        termType: course.termType,
        duration: course.courseDuration,
        totalTerms: resolveTotalTerms(course),
        counts: emptyBatchCounts(),
        batches: [],
      });
    }

    const prog = programmeMap.get(groupKey);
    const batchYear = Number(b.batch);
    const configuredTerms = configuredTermsByBatch.get(`${course.courseId}|${b.batchId}`) || new Set();
    const batchStudents = studentsByBatch.get(b.batchId) || [];
    const batchAy = resolveReferenceAcademicYear(academicYears, b, query.academicYearId) || activeAy;

    const { currentTerm, targetTerm, isGraduating, isUpcoming } = resolveAcademicYearBatchPosition({
      course,
      batchYear,
      activeAy: batchAy,
      batchStudents,
      configuredTerms,
      signals,
    });

    const targetTermExists = isGraduating || (targetTerm != null && configuredTerms.has(targetTerm));
    const bCounts = emptyBatchCounts();

    for (const s of batchStudents) {
      if (!isUpcoming) {
        const sHistories = signals.historiesByStudent.get(s.studentId) || [];
        const ayEntry = resolveStudentEntryForAcademicYear({
          student: s,
          studentHistories: sHistories,
          decisionByStudentTerm: signals.decisionByStudentTerm,
          activeAy: batchAy,
          course,
          batchYear,
          academicYears,
          batchSessionAcademicYearId: session.academicYearId ?? null,
        });
        if (!ayEntry.inAcademicYear) continue;
      }

      const outcome = resolveOverviewTermBucket({
        student: s,
        currentTerm,
        isGraduating,
        isUpcoming,
        targetTermExists,
        signals,
      });
      applyBucketToCounts(bCounts, outcome);
    }

    const readiness = resolveReadinessLabel(bCounts);
    if (!matchesReadinessFilter(readiness, query.readiness)) continue;

    for (const key of Object.keys(prog.counts)) prog.counts[key] += bCounts[key];

    const progressPct = bCounts.applicable
      ? Math.round((bCounts.resolved / bCounts.applicable) * 100)
      : 0;

    prog.batches.push({
      batchId: Number(b.batchId),
      batchYear,
      batchLabel: formatBatchRange(b.batch, course.courseDuration),
      currentTerm,
      currentTermName: currentTerm != null ? buildTermName(course.termType, currentTerm) : null,
      targetTerm,
      targetTermName: isGraduating
        ? "Graduation"
        : targetTerm != null
          ? buildTermName(course.termType, targetTerm)
          : null,
      isGraduatingBatch: isGraduating,
      effectiveDate: resolveBatchEffectiveDate(b.batch, currentTerm, course, academicYears),
      students: bCounts.students,
      ready: bCounts.ready,
      toPromote: bCounts.toPromote,
      toGraduate: bCounts.toGraduate,
      attention: bCounts.attention,
      pending: bCounts.pending,
      blocked: bCounts.blocked,
      setupIssues: bCounts.setupOrWindow,
      targetSectionsConfigured: targetTermExists,
      progress: {
        resolved: bCounts.resolved,
        applicable: bCounts.applicable,
        pct: progressPct,
        advancedOrCompleted: bCounts.processed,
        held: bCounts.retained,
      },
      readiness,
    });
  }

  const global = emptyBatchCounts();
  const programmes = [];

  for (const prog of programmeMap.values()) {
    if (query.readiness && query.readiness !== "ALL" && !prog.batches.length) continue;
    const c = prog.counts;
    for (const key of Object.keys(global)) global[key] += c[key];

    const pct = c.applicable ? Math.round((c.resolved / c.applicable) * 100) : 0;
    programmes.push({
      courseId: prog.courseId,
      courseName: prog.courseName,
      courseCode: prog.courseCode,
      sessionId: prog.sessionId,
      sessionName: prog.sessionName,
      termType: prog.termType,
      duration: prog.duration,
      totalTerms: prog.totalTerms,
      batchCount: prog.batches.length,
      students: c.students,
      toPromote: c.toPromote,
      toGraduate: c.toGraduate,
      attention: c.attention,
      progress: {
        resolved: c.resolved,
        applicable: c.applicable,
        pct,
        advancedOrCompleted: c.processed,
        held: c.retained,
      },
      readiness: resolveReadinessLabel(c),
      batches: prog.batches,
    });
  }

  return {
    summary: {
      totalStudents: global.students,
      totalProgrammes: programmes.length,
      totalBatches: programmes.reduce((sum, p) => sum + p.batchCount, 0),
      readyForProgression: {
        total: global.ready,
        toPromote: global.toPromote,
        toGraduate: global.toGraduate,
      },
      needsAttention: {
        total: global.attention,
        pending: global.pending,
        blocked: global.blocked,
        setupOrWindow: global.setupOrWindow,
      },
      resolvedDecisions: {
        total: global.resolved,
        applicable: global.applicable,
        scheduled: global.scheduled,
      },
    },
    pipeline: {
      toPromote: global.toPromote,
      toComplete: global.toGraduate,
      attention: global.attention,
      processed: global.processed,
      scheduled: global.scheduled,
      upcoming: global.upcoming,
      excluded: global.excluded,
      actuallyAdvanced: global.advanced,
      programmeCompleted: global.completed,
      retained: global.retained,
      deferred: global.deferred,
      currentlyCommitted: global.resolved + global.scheduled,
    },
    programmes,
  };
}

function buildEmptyOverviewResponse() {
  const empty = emptyBatchCounts();
  return {
    summary: {
      totalStudents: 0,
      totalProgrammes: 0,
      totalBatches: 0,
      readyForProgression: { total: 0, toPromote: 0, toGraduate: 0 },
      needsAttention: { total: 0, pending: 0, blocked: 0, setupOrWindow: 0 },
      resolvedDecisions: { total: 0, applicable: 0, scheduled: 0 },
    },
    pipeline: {
      toPromote: 0,
      toComplete: 0,
      attention: 0,
      processed: 0,
      scheduled: 0,
      upcoming: 0,
      excluded: 0,
      actuallyAdvanced: 0,
      programmeCompleted: 0,
      retained: 0,
      deferred: 0,
      currentlyCommitted: 0,
    },
    programmes: [],
  };
}

const PRESENT_ATTENDANCE_SET = new Set(ATTENDANCE_PRESENT_STATUSES);
const IGNORED_ATTENDANCE_SET = new Set(ATTENDANCE_IGNORED_STATUSES);
const FAILED_ITEM_STATUSES = new Set(["FAIL", "FAILED"]);
const PASSED_ITEM_STATUSES = new Set(["PASS", "PASSED"]);

function resolveAcademicYearTitle(batchYear, term, course, academicYears = []) {
  const y = Number(batchYear);
  if (!y || !term) return null;
  const progYear = yearFromTerm(term, course);
  const startCalYear = y + (progYear - 1);
  const matched = academicYears.find(
    (ay) => ay.startingDate && Number(String(ay.startingDate).slice(0, 4)) === startCalYear,
  );
  if (matched?.yearTitle) return matched.yearTitle;
  return `${startCalYear}–${String(startCalYear + 1).slice(-2)}`;
}

function indexSubjectResultsByStudent(resultItems = [], attemptStartByStudentId = null) {
  const componentMap = new Map();
  for (const item of resultItems) {
    const attemptStartMs = attemptStartByStudentId?.get(Number(item.studentId)) ?? null;
    if (attemptStartMs != null && item.createdAt) {
      const iMs = Date.parse(item.createdAt);
      if (Number.isFinite(iMs) && iMs < attemptStartMs) continue;
    }
    const mapping = item.curriculumSubjectTermMapping;
    if (!mapping?.subjectId) continue;
    const compKey = `${item.studentId}|${mapping.term}|${mapping.subjectId}|${item.assessmentPlanComponentId}`;
    // Ordered by attempt DESC so first entry is latest attempt
    if (!componentMap.has(compKey)) componentMap.set(compKey, item);
  }

  const subjectsByStudent = new Map();
  for (const item of componentMap.values()) {
    const mapping = item.curriculumSubjectTermMapping;
    const subjectKey = `${item.studentId}|${mapping.term}|${mapping.subjectId}`;
    if (!subjectsByStudent.has(subjectKey)) {
      subjectsByStudent.set(subjectKey, {
        studentId: item.studentId,
        term: Number(mapping.term),
        subjectId: Number(mapping.subjectId),
        subjectName: mapping.subject?.subjectName || null,
        subjectCode: mapping.subject?.subjectCode || null,
        credit: Number(mapping.credit || 0),
        obtainedMarks: 0,
        maximumMarks: 0,
        attempt: Number(item.attempt || 1),
        hasFailed: false,
        hasPending: false,
        earnedCreditFromItems: 0,
      });
    }

    const subj = subjectsByStudent.get(subjectKey);
    subj.obtainedMarks += Number(item.obtainedMarks || 0);
    subj.maximumMarks += Number(item.maximumMarks || 0);
    subj.attempt = Math.max(subj.attempt, Number(item.attempt || 1));

    const normStatus = String(item.status || "").trim().toUpperCase();
    if (FAILED_ITEM_STATUSES.has(normStatus)) {
      subj.hasFailed = true;
    } else if (normStatus === "DRAFT" || normStatus === "PENDING") {
      subj.hasPending = true;
    } else if (
      !PASSED_ITEM_STATUSES.has(normStatus) &&
      item.creditEarned != null &&
      Number(item.creditEarned) === 0 &&
      subj.credit > 0
    ) {
      subj.hasFailed = true;
    }

    if (item.creditEarned != null) {
      subj.earnedCreditFromItems = Math.max(subj.earnedCreditFromItems, Number(item.creditEarned));
    }
  }

  const byStudent = new Map();
  for (const subj of subjectsByStudent.values()) {
    const status = subj.hasFailed ? "FAILED" : subj.hasPending ? "PENDING" : "PASSED";
    if (!byStudent.has(subj.studentId)) byStudent.set(subj.studentId, []);
    byStudent.get(subj.studentId).push({
      subjectId: subj.subjectId,
      subjectName: subj.subjectName,
      subjectCode: subj.subjectCode,
      term: subj.term,
      credit: subj.credit,
      obtainedMarks: Number(subj.obtainedMarks.toFixed(2)),
      maximumMarks: Number(subj.maximumMarks.toFixed(2)),
      attempt: subj.attempt,
      status,
      earnedCredit: status === "PASSED" ? subj.earnedCreditFromItems || subj.credit : 0,
    });
  }
  return byStudent;
}

function indexAttendanceByStudent(attendanceRows = []) {
  const byKey = new Map();
  const bump = (key, isPresent) => {
    if (!byKey.has(key)) byKey.set(key, { present: 0, total: 0 });
    const entry = byKey.get(key);
    entry.total += 1;
    if (isPresent) entry.present += 1;
  };

  for (const row of attendanceRows) {
    if (IGNORED_ATTENDANCE_SET.has(row.attendanceStatus)) continue;
    const isPresent = PRESENT_ATTENDANCE_SET.has(row.attendanceStatus);
    if (row.classSectionTermId != null) {
      bump(`${row.studentId}|term:${row.classSectionTermId}`, isPresent);
    }
    bump(`${row.studentId}|ALL`, isPresent);
  }
  return byKey;
}

function buildStudentAcademicSummary(student, currentTerm, result, allSubjects = []) {
  const termSubjects = allSubjects.filter((s) => s.term === currentTerm);
  const activeBacklogs = allSubjects.filter(
    (s) => (currentTerm == null || s.term <= currentTerm) && s.status === "FAILED",
  ).length;
  const passedSubjects = termSubjects.filter((s) => s.status === "PASSED").length;
  const failedSubjects = termSubjects.filter((s) => s.status === "FAILED").length;
  const totalSubjects = termSubjects.length;

  const subjectTotalCredits = termSubjects.reduce((sum, s) => sum + Number(s.credit || 0), 0);
  const subjectEarnedCredits = termSubjects.reduce((sum, s) => sum + Number(s.earnedCredit || 0), 0);

  return {
    totalSubjects,
    passedSubjects,
    failedSubjects,
    activeBacklogs,
    totalCredits: result?.totalCredits != null ? Number(result.totalCredits) : subjectTotalCredits,
    earnedCredits: result?.earnedCredits != null ? Number(result.earnedCredits) : subjectEarnedCredits,
    resultStatus: result?.resultStatus || null,
    percentage: result?.percentage != null ? Number(result.percentage) : null,
    sgpa: result?.sgpa != null ? Number(result.sgpa) : null,
    cgpa: result?.cgpa != null ? Number(result.cgpa) : null,
    courses: termSubjects,
  };
}

function evaluateObservationsAndPolicy({
  classification,
  academicResults,
  attendance,
  overdueCount,
  overdueAmount,
  regulation,
  isGraduating,
  isCrossYear = false,
}) {
  const observations = [];
  const currentTerm = classification.currentTerm;
  const result = classification.result;

  const addObs = (code, label, severity = "warning") => {
    if (!observations.some((o) => o.code === code)) observations.push({ code, label, severity });
  };

  if (classification.bucket === "SETUP_OR_WINDOW") {
    addObs("SETUP_REQUIRED", "Section setup", "warning");
  }
  if (!result || !result.publishedAt) {
    if (!["EXCLUDED", "ADVANCED", "PROGRAMME_COMPLETED", "SETUP_OR_WINDOW"].includes(classification.bucket)) {
      addObs("RESULTS", !result ? "Result missing" : "Result unpublished", "warning");
    }
  } else if (BLOCKED_RESULT_STATUSES.has(String(result.resultStatus || "").trim().toUpperCase())) {
    addObs("RESULTS", `Result: ${result.resultStatus}`, "blocking");
  }

  if (academicResults.activeBacklogs > 0 || academicResults.failedSubjects > 0) {
    addObs("ACTIVE_BACKLOGS", `${academicResults.activeBacklogs || academicResults.failedSubjects} active backlog(s)`, "blocking");
  }

  if (
    academicResults.totalCredits > 0 &&
    academicResults.earnedCredits < academicResults.totalCredits
  ) {
    addObs("CREDITS", `${academicResults.earnedCredits}/${academicResults.totalCredits} credits`, "warning");
  }

  if (overdueCount > 0) {
    addObs("OVERDUE_FEES", "Overdue fees", regulation?.isNoPendingFeesRequired ? "blocking" : "warning");
  }

  if (
    regulation?.minimumAttendance != null &&
    attendance.percentage != null &&
    attendance.percentage < Number(regulation.minimumAttendance)
  ) {
    addObs("ATTENDANCE", `Attendance ${attendance.percentage}% < ${regulation.minimumAttendance}%`, "blocking");
  }

  // Determine suggested policy action when not yet committed
  const isCommitted = ["ADVANCED", "PROGRAMME_COMPLETED", "RETAINED", "DEFERRED", "SCHEDULED"].includes(
    classification.bucket,
  );
  let eligibilityStatus = "ELIGIBLE";
  let eligibilityLabel = "Eligible";
  let suggestedAction = isGraduating ? "COMPLETE_PROGRAMME" : "PROMOTE";

  if (classification.bucket === "EXCLUDED") {
    eligibilityStatus = "EXCLUDED";
    eligibilityLabel = "Excluded";
    suggestedAction = "EXCLUDED";
  } else if (isCommitted && (isCrossYear || isGraduating || classification.bucket === "RETAINED")) {
    eligibilityStatus = "PROCESSED";
    eligibilityLabel = "Processed";
    const committedMap = {
      ADVANCED: "PROMOTE",
      PROGRAMME_COMPLETED: "COMPLETED",
      RETAINED: "RETAINED",
      DEFERRED: "DEFERRED",
      SCHEDULED: "SCHEDULED",
    };
    suggestedAction = committedMap[classification.bucket];
  } else if (classification.bucket === "PENDING" || classification.bucket === "SETUP_OR_WINDOW") {
    eligibilityStatus = "UNRESOLVED";
    eligibilityLabel = "Unresolved";
    suggestedAction = "KEEP_PENDING";
  } else {
    const failedAcademically =
      classification.retained || academicResults.failedSubjects > 0 || academicResults.activeBacklogs > 0;
    const atktAllowed = Boolean(regulation?.isAtktEnabled || regulation?.isCarryForwardEnabled);
    const maxAtkt = regulation?.maximumAtktSubjects ?? regulation?.maximumCarryForwardSubjects;
    const backlogCount = academicResults.activeBacklogs || academicResults.failedSubjects || 1;
    const withinAtktLimit = atktAllowed && (maxAtkt == null || backlogCount <= Number(maxAtkt));

    const hasAttendanceHold = observations.some((o) => o.code === "ATTENDANCE");
    const hasFeeHold = overdueCount > 0 && Boolean(regulation?.isNoPendingFeesRequired);

    if (failedAcademically && !isCrossYear) {
      eligibilityStatus = "ELIGIBLE_WITH_WARNINGS";
      eligibilityLabel = "Eligible with Warnings";
      suggestedAction = isGraduating ? "COMPLETE_PROGRAMME" : "PROMOTE";
    } else if (failedAcademically && (!currentTerm || !withinAtktLimit)) {
      eligibilityStatus = "NOT_ELIGIBLE";
      eligibilityLabel = "Not Eligible";
      suggestedAction = "PROMOTE";
    } else if (failedAcademically && withinAtktLimit) {
      eligibilityStatus = "ELIGIBLE_WITH_WARNINGS";
      eligibilityLabel = "Eligible with Warnings";
      suggestedAction = "CONDITIONAL_PROMOTION";
    } else if (hasAttendanceHold || hasFeeHold) {
      eligibilityStatus = "NOT_ELIGIBLE";
      eligibilityLabel = "Not Eligible";
      suggestedAction = "DEFER";
    } else if (observations.length > 0) {
      eligibilityStatus = "ELIGIBLE_WITH_WARNINGS";
      eligibilityLabel = "Eligible with Warnings";
    }
  }

  return {
    observations,
    eligibilityStatus,
    eligibilityLabel,
    suggestedAction,
    isCommitted,
    isIndividualProgression:
      ["CONDITIONAL_PROMOTION", "RETAIN", "DEFER"].includes(suggestedAction) ||
      academicResults.activeBacklogs > 0,
    feeDues: { overdueCount, overdueAmount },
  };
}

function buildStudentRow(
  student,
  course,
  totalTerms,
  configuredTerms,
  sectionsByTerm,
  signals,
  subjectMap,
  attendanceMap,
  regulation,
  activeAy,
  academicYears = [],
  batchYear = null,
  batchSectionTerms = [],
  courseSectionTerms = [],
  batch = null,
  targetResolutionOut = null,
  ayEntry = null,
) {
  const sHistories = signals.historiesByStudent.get(student.studentId) || [];
  const curTerm = ayEntry ? ayEntry.currentTerm : resolveStudentCurrentTerm(student, sHistories);
  const effectiveSectionTerm = ayEntry ? ayEntry.sectionTerm : student.studentClassSectionTerm || null;
  const effectiveStudent =
    effectiveSectionTerm && effectiveSectionTerm !== student.studentClassSectionTerm
      ? {
          ...student,
          classSectionTermId: effectiveSectionTerm.classSectionTermId ?? student.classSectionTermId,
          studentClassSectionTerm: effectiveSectionTerm,
        }
      : student;
  const targetTermExists = curTerm ? configuredTerms.has(curTerm + 1) : false;
  const classification = classifyStudent(
    effectiveStudent,
    course,
    targetTermExists,
    signals,
    activeAy?.academicYearId,
    academicYears,
    batchYear,
    {
      currentTermOverride: ayEntry ? curTerm : undefined,
      movedAfterAy: Boolean(ayEntry?.movedAfterAy),
    },
  );

  const isGraduating = curTerm != null && totalTerms > 0 && curTerm >= totalTerms;

  const academicResults = buildStudentAcademicSummary(
    effectiveStudent,
    curTerm,
    classification.result,
    subjectMap.get(student.studentId) || [],
  );

  const isFailed = isStudentFailedForTerm({
    studentHistories: sHistories,
    result: classification.result,
    academicResults,
    currentTerm: curTerm,
  });
  const targetResolution = resolveStudentProgressionTarget({
    student: effectiveStudent,
    course,
    currentTerm: curTerm,
    isFailed,
    batchSectionTerms,
    courseSectionTerms,
    academicYears,
    batch,
  });
  if (targetResolutionOut) {
    targetResolutionOut.set(Number(student.studentId), targetResolution);
  }
  const targetTerm = targetResolution.targetTerm;

  const currentClassSectionTermId =
    effectiveSectionTerm?.classSectionTermId ?? student.classSectionTermId ?? null;
  const isRetainedCohortStudent = signals.attemptStartByStudentId?.has(Number(student.studentId));
  const attEntry =
    (currentClassSectionTermId != null
      ? attendanceMap.get(`${student.studentId}|term:${currentClassSectionTermId}`)
      : null) ||
    (isRetainedCohortStudent
      ? { present: 0, total: 0 }
      : attendanceMap.get(`${student.studentId}|ALL`) || {
          present: 0,
          total: 0,
        });
  const attendance = {
    presentSessions: attEntry.present,
    totalSessions: attEntry.total,
    percentage: attEntry.total > 0 ? Math.round((attEntry.present / attEntry.total) * 1000) / 10 : null,
  };

  const overdueCount = signals.overdueByStudent.get(student.studentId) || 0;
  const overdueAmount = signals.overdueAmountByStudent?.get(student.studentId) || 0;

  const evalResult = evaluateObservationsAndPolicy({
    classification,
    academicResults,
    attendance,
    overdueCount,
    overdueAmount,
    regulation,
    isGraduating,
    isCrossYear: targetResolution.crossYear,
  });

  const savedDecision =
    (curTerm != null ? signals.decisionByStudentTerm?.get(`${student.studentId}|${curTerm}`) || null : null) ||
    (classification.bucket === "ADVANCED" ? classification.decision || null : null);
  const isProposedOverride = savedDecision?.decisionStatus === "PROPOSED";
  const isConfirmed =classification.bucket === "ADVANCED" || savedDecision?.decisionStatus === "CONFIRMED";

  const activeAction =
    classification.bucket === "ADVANCED"
      ? evalResult.suggestedAction
      : isConfirmed || isProposedOverride
        ? savedDecision.decisionAction
        : evalResult.suggestedAction;

  const repeatForNonPromote =
    activeAction === "RETAIN" ||
    (targetResolution.isYearEnd &&
      targetResolution.crossYear &&
      ["DEFER", "SCHEDULED"].includes(activeAction));
  const resolvedTargetTerm =
    activeAction === "COMPLETE_PROGRAMME"
      ? null
      : activeAction === "CONDITIONAL_PROMOTION"
        ? targetResolution.forwardTerm
        : repeatForNonPromote
          ? targetResolution.repeatTerm
          : targetTerm;
  const isGraduationTarget =
    activeAction === "COMPLETE_PROGRAMME" || (isGraduating && !repeatForNonPromote);

  const isTerminalCommitted =
    ["ADVANCED", "PROGRAMME_COMPLETED"].includes(classification.bucket) ||
    (isConfirmed && !["RETAIN", "DEFER", "SCHEDULED", "KEEP_PENDING"].includes(savedDecision?.decisionAction));

  return {
    studentId: student.studentId,
    scholarNumber: student.scholarNumber,
    enrollNumber: student.enrollNumber,
    admissionBatchId: student.batchId ?? null,
    studyBatchId: getStudentStudyBatchId(student),
    studentName: buildStudentName(student),
    email: student.email,
    studentStatus: student.studentStatus,
    currentTerm: curTerm,
    currentTermName: curTerm != null ? buildTermName(course.termType, curTerm) : null,
    targetTerm: resolvedTargetTerm,
    targetTermName: isGraduationTarget
      ? "Graduation"
      : resolvedTargetTerm != null
        ? buildTermName(course.termType, resolvedTargetTerm)
        : null,
    bucket: classification.bucket,
    reasons: classification.reasons,
    resultStatus: academicResults.resultStatus,
    percentage: academicResults.percentage,
    sgpa: academicResults.sgpa,
    academicResults,
    attendance,
    feeDues: evalResult.feeDues,
    eligibility: {
      status: evalResult.eligibilityStatus,
      label: evalResult.eligibilityLabel,
    },
    observations: evalResult.observations,
    isCommitted:
      isTerminalCommitted ||
      ((evalResult.isCommitted || isConfirmed) && (targetResolution.isYearEnd || activeAction === "RETAIN")),
    isIndividualProgression:
      evalResult.isIndividualProgression ||
      ["CONDITIONAL_PROMOTION", "RETAIN", "DEFER"].includes(activeAction),
    proposedDecision: {
      action: activeAction,
      suggestedAction: evalResult.suggestedAction,
      source: isConfirmed ? "CONFIRMED" : isProposedOverride ? "ADJUSTED" : "SUGGESTED",
      canReset: Boolean(isProposedOverride && savedDecision?.isOverridden),
      decisionReason: savedDecision?.decisionReason || null,
      reassessmentEvent: savedDecision?.reassessmentEvent || null,
      remarks: savedDecision?.remarks || null,
      effectiveDate: savedDecision?.effectiveDate || null,
      confirmedAt: savedDecision?.confirmedAt || null,
    },
  };
}

function summarizeBatchRows(rows) {
  const counts = emptyBatchCounts();
  const proposedSummary = {
    toConfirm: 0,
    alreadyProcessedOrExcluded: 0,
    promote: 0,
    retain: 0,
    defer: 0,
    conditionalPromotion: 0,
    completeProgramme: 0,
    keepPending: 0,
  };
  const tabs = {
    ready: 0,
    needsAttention: 0,
    individualProgression: 0,
    processedOrScheduled: 0,
    all: rows.length,
  };
  const obsCountMap = new Map();

  for (const r of rows) {
    applyBucketToCounts(counts, { bucket: r.bucket, retained: r.bucket === "BLOCKED" });

    for (const o of r.observations) {
      if (!obsCountMap.has(o.code)) obsCountMap.set(o.code, { code: o.code, label: o.label, count: 0 });
      obsCountMap.get(o.code).count += 1;
    }

    if (r.bucket === "TO_PROMOTE" || r.bucket === "TO_GRADUATE") tabs.ready += 1;
    else if (["PENDING", "BLOCKED", "SETUP_OR_WINDOW"].includes(r.bucket)) tabs.needsAttention += 1;

    if (r.isIndividualProgression && !r.isCommitted && r.bucket !== "EXCLUDED") {
      tabs.individualProgression += 1;
    }
    if (r.isCommitted) {
      tabs.processedOrScheduled += 1;
    }

    if (r.isCommitted || r.bucket === "EXCLUDED") {
      proposedSummary.alreadyProcessedOrExcluded += 1;
    } else {
      proposedSummary.toConfirm += 1;
      switch (r.proposedDecision.action) {
        case "PROMOTE":
          proposedSummary.promote += 1;
          break;
        case "RETAIN":
          proposedSummary.retain += 1;
          break;
        case "DEFER":
          proposedSummary.defer += 1;
          break;
        case "CONDITIONAL_PROMOTION":
          proposedSummary.conditionalPromotion += 1;
          break;
        case "COMPLETE_PROGRAMME":
          proposedSummary.completeProgramme += 1;
          break;
        case "KEEP_PENDING":
          proposedSummary.keepPending += 1;
          break;
      }
    }
  }

  return {
    counts,
    summary: {
      totalStudents: counts.students,
      bulkReady: counts.ready,
      needsAttention: counts.attention,
      processed: counts.processed,
      individualProgression: tabs.individualProgression,
      scheduled: counts.scheduled,
      excluded: counts.excluded,
      upcoming: counts.upcoming,
      actuallyAdvanced: counts.advanced,
      programmeCompleted: counts.completed,
      retained: counts.retained,
      deferred: counts.deferred,
      resolved: counts.resolved,
      currentlyCommitted: counts.resolved + counts.scheduled,
    },
    proposedSummary,
    tabs,
    observationCounts: [...obsCountMap.values()].sort((a, b) => b.count - a.count),
  };
}

function filterBatchStudents(rows, filters = {}) {
  const tab = String(filters.tab || "ALL").trim().toUpperCase();
  const search = String(filters.search || "").trim().toLowerCase();
  const eligibility = String(filters.eligibility || "ALL").trim().toUpperCase();
  const observation = String(filters.observation || "").trim().toUpperCase();
  const proposedDecision = String(filters.proposedDecision || "ALL").trim().toUpperCase();

  return rows.filter((r) => {
    if (tab === "READY" && !["TO_PROMOTE", "TO_GRADUATE"].includes(r.bucket)) return false;
    if (tab === "NEEDS_ATTENTION" && !["PENDING", "BLOCKED", "SETUP_OR_WINDOW"].includes(r.bucket)) {
      return false;
    }
    if (tab === "INDIVIDUAL_PROGRESSION" && (!r.isIndividualProgression || r.isCommitted || r.bucket === "EXCLUDED")) {
      return false;
    }
    if (tab === "PROCESSED_SCHEDULED" && !r.isCommitted) return false;

    if (search) {
      const hay = `${r.studentName} ${r.scholarNumber || ""} ${r.enrollNumber || ""} ${r.email || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }

    if (eligibility !== "ALL" && r.eligibility.status !== eligibility) return false;
    if (observation && !r.observations.some((o) => o.code === observation)) return false;
    if (proposedDecision !== "ALL" && r.proposedDecision.action !== proposedDecision) return false;

    return true;
  });
}

function resolveTargetSectionTerm(
  student,
  targetTerm,
  candidateSections = [],
  {
    matchAnyBatch = false,
    academicYearId = null,
    excludeAcademicYearId = null,
    excludeBatchId = null,
    targetBatchYear = null,
    academicYears = [],
    course = null,
  } = {},
) {
  if (targetTerm == null || !candidateSections.length) return null;

  const secOf = (st) => st.classSection || st;
  const batchOf = (st) => secOf(st)?.batchId ?? st.batchId ?? null;
  const ayOf = (st) => {
    const explicit = st.academicYearId ?? secOf(st)?.academicYearId ?? null;
    if (explicit != null) return explicit;
    const secBatchYear = secOf(st)?.batch?.batch;
    if (secBatchYear != null && academicYears.length) {
      const computed = resolveAcademicYearForTerm(
        secBatchYear,
        Number(st.term),
        course,
        academicYears,
      );
      if (computed?.academicYearId != null) return computed.academicYearId;
    }
    return secOf(st)?.classSession?.academicYearId ?? null;
  };
  const studentStudyBatchId = getStudentStudyBatchId(student);

  let sameTerm = candidateSections.filter((st) => Number(st.term) === Number(targetTerm));
  if (!matchAnyBatch) {
    sameTerm = sameTerm.filter((st) => {
      const bId = batchOf(st);
      return bId == null || studentStudyBatchId == null || Number(bId) === Number(studentStudyBatchId);
    });
  } else {
    if (excludeBatchId != null) {
      sameTerm = sameTerm.filter((st) => {
        const bId = batchOf(st);
        return bId == null || Number(bId) !== Number(excludeBatchId);
      });
    }
    if (targetBatchYear != null) {
      sameTerm = sameTerm.filter((st) => {
        const bYear = secOf(st)?.batch?.batch;
        return bYear != null && Number(bYear) === Number(targetBatchYear);
      });
    } else if (academicYearId != null) {
      sameTerm = sameTerm.filter((st) => {
        const secAy = ayOf(st);
        return secAy != null && Number(secAy) === Number(academicYearId);
      });
    } else if (excludeAcademicYearId != null) {
      sameTerm = sameTerm.filter((st) => {
        const secAy = ayOf(st);
        if (secAy != null) return Number(secAy) !== Number(excludeAcademicYearId);
        const bId = batchOf(st);
        return studentStudyBatchId == null || bId == null || Number(bId) !== Number(studentStudyBatchId);
      });
    }
  }
  if (!sameTerm.length) return null;

  const currentSection = student.studentClassSectionTerm?.classSection || null;
  const currentSpecId = student.specializationId ?? currentSection?.specializationId ?? null;
  const currentSectionName = String(currentSection?.section || "").trim().toLowerCase();

  const specOf = (st) => secOf(st)?.specializationId ?? null;
  const nameOf = (st) => String(secOf(st)?.section || "").trim().toLowerCase();

  const isExactSpec = (st) =>
    currentSpecId == null ? specOf(st) == null : specOf(st) != null && Number(specOf(st)) === Number(currentSpecId);
  const isCompatibleSpec = (st) =>
    currentSpecId == null || specOf(st) == null || Number(specOf(st)) === Number(currentSpecId);

  return (
    (currentSectionName &&
      sameTerm.find((st) => isExactSpec(st) && nameOf(st) === currentSectionName)) ||
    (currentSectionName &&
      sameTerm.find((st) => isCompatibleSpec(st) && nameOf(st) === currentSectionName)) ||
    sameTerm.find((st) => isExactSpec(st)) ||
    sameTerm.find((st) => isCompatibleSpec(st)) ||
    null
  );
}

async function loadFullBatchContext(batchId, options = {}) {
  const parsedBatchId = Number(batchId);
  const batches = await studentPromoteRepo.fetchScopedBatches({ batchId: parsedBatchId });
  const batch = batches[0];
  if (!batch) throw createHttpError(`Batch with ID ${parsedBatchId} not found`, 404);

  const course = batch.session.course;
  const totalTerms = resolveTotalTerms(course);
  const [sectionTerms, courseSectionTermsRaw, students, academicYears] = await Promise.all([
    studentPromoteRepo.fetchBatchSectionTerms([course.courseId], [parsedBatchId]),
    studentPromoteRepo.fetchCourseSectionTerms
      ? studentPromoteRepo.fetchCourseSectionTerms([course.courseId])
      : Promise.resolve([]),
    studentPromoteRepo.fetchStudentsForBatches([course.courseId], [parsedBatchId]),
    studentPromoteRepo.fetchAcademicYears(),
  ]);
  const courseSectionTerms = (courseSectionTermsRaw.length ? courseSectionTermsRaw : sectionTerms).map((st) => ({
    ...st,
    termName: st.termName || buildTermName(course.termType, Number(st.term)),
  }));

  const studentIds = students.map((s) => Number(s.studentId));
  const today = formatQueryDate();
  const [signalsRaw, detailedEvidence] = await Promise.all([
    studentPromoteRepo.fetchStudentProgressionSignals(studentIds),
    studentPromoteRepo.fetchBatchDetailedEvidence
      ? studentPromoteRepo.fetchBatchDetailedEvidence(parsedBatchId, studentIds)
      : Promise.resolve({ resultItems: [], attendanceRows: [], regulation: null }),
  ]);

  const signals = indexProgressionSignals(signalsRaw, today, { students });
  const activeAy = resolveReferenceAcademicYear(academicYears, batch, options.academicYearId);
  const activeAyId = activeAy?.academicYearId != null ? Number(activeAy.academicYearId) : null;
  const subjectMap = indexSubjectResultsByStudent(
    detailedEvidence.resultItems,
    signals.attemptStartByStudentId,
  );
  const attendanceMap = indexAttendanceByStudent(detailedEvidence.attendanceRows);

  const allConfiguredTerms = new Set(sectionTerms.map((st) => Number(st.term)));
  const ayTerms = resolveAcademicYearTerms(batch.batch, activeAy, course);
  const ayMinTerm = ayTerms ? Math.min(...ayTerms) : null;
  const ayMaxTerm = ayTerms ? Math.max(...ayTerms) : null;
  const aySectionTerms = activeAyId
    ? sectionTerms.filter((st) => {
        const termNum = Number(st.term);
        if (ayMaxTerm != null && termNum > ayMaxTerm) return false;
        const explicitAyId = getExplicitEntryAcademicYearId(st);
        if (ayMinTerm != null && termNum < ayMinTerm) {
          return explicitAyId != null && Number(explicitAyId) === activeAyId;
        }
        if (ayTerms && termNum >= ayMinTerm && termNum <= ayMaxTerm) {
          return !(explicitAyId != null && isAcademicYearAfter(explicitAyId, activeAyId, academicYears));
        }
        const secAyId = resolveEntryAcademicYearId(
          st,
          batch.batch,
          termNum,
          course,
          academicYears,
        );
        return secAyId != null && Number(secAyId) === activeAyId;
      })
    : sectionTerms;

  const sectionsByTerm = new Map();
  const configuredTerms = new Set();
  for (const st of aySectionTerms) {
    const t = Number(st.term);
    configuredTerms.add(t);
    if (!sectionsByTerm.has(t)) sectionsByTerm.set(t, []);
    sectionsByTerm.get(t).push({
      classSectionTermId: st.classSectionTermId,
      classSectionsId: st.classSectionsId,
      section: st.classSection.section,
      specializationId: st.classSection.specializationId,
      batchId: st.classSection.batchId,
      academicYearId: st.classSection.academicYearId ?? st.classSection.classSession?.academicYearId ?? null,
      term: t,
      termName: buildTermName(course.termType, t),
    });
  }

  const allStudents = [];
  const ayRawStudents = [];
  const targetSectionByStudentId = new Map();
  const targetResolutionByStudentId = new Map();
  for (const rawStudent of students) {
    const sHistories = signals.historiesByStudent.get(rawStudent.studentId) || [];
    const ayEntry = resolveStudentEntryForAcademicYear({
      student: rawStudent,
      studentHistories: sHistories,
      decisionByStudentTerm: signals.decisionByStudentTerm,
      activeAy,
      course,
      batchYear: batch.batch,
      academicYears,
      batchSessionAcademicYearId: batch.session?.academicYearId ?? null,
    });
    if (!ayEntry.inAcademicYear) continue;

    ayRawStudents.push(rawStudent);
    const row = buildStudentRow(
      rawStudent,
      course,
      totalTerms,
      allConfiguredTerms,
      sectionsByTerm,
      signals,
      subjectMap,
      attendanceMap,
      detailedEvidence.regulation,
      activeAy,
      academicYears,
      batch.batch,
      sectionTerms,
      courseSectionTerms,
      batch,
      targetResolutionByStudentId,
      ayEntry,
    );
    allStudents.push(row);
    const resolution = targetResolutionByStudentId.get(Number(row.studentId));
    if (resolution?.targetSection) {
      targetSectionByStudentId.set(Number(row.studentId), resolution.targetSection);
    } else if (row.targetTerm != null) {
      targetSectionByStudentId.set(
        Number(row.studentId),
        resolveTargetSectionTerm(
          ayEntry.sectionTerm
            ? { ...rawStudent, studentClassSectionTerm: ayEntry.sectionTerm }
            : rawStudent,
          row.targetTerm,
          sectionsByTerm.get(row.targetTerm) || [],
        ),
      );
    }
  }

  // Dominant term across active academic year students for top context header
  const termCounts = new Map();
  for (const row of allStudents) {
    if (row.currentTerm) termCounts.set(row.currentTerm, (termCounts.get(row.currentTerm) || 0) + 1);
  }
  let dominantTerm = null;
  let maxCount = 0;
  for (const [term, c] of termCounts.entries()) {
    if (c > maxCount) {
      maxCount = c;
      dominantTerm = term;
    }
  }

  let fallbackPosition = null;
  if (dominantTerm == null && activeAy) {
    fallbackPosition = resolveAcademicYearBatchPosition({
      course,
      batchYear: batch.batch,
      activeAy,
      batchStudents: ayRawStudents,
      configuredTerms,
      signals,
    });
    dominantTerm = fallbackPosition.currentTerm;
  }

  const isGraduating = dominantTerm != null && totalTerms > 0 && dominantTerm >= totalTerms;
  const targetTerm = dominantTerm != null && !isGraduating ? dominantTerm + 1 : null;
  const defaultEffectiveDate = resolveBatchEffectiveDate(
    batch.batch,
    dominantTerm,
    course,
    academicYears,
  );

  return {
    batch,
    course,
    totalTerms,
    academicYears,
    activeAy,
    dominantTerm,
    isGraduating,
    targetTerm,
    defaultEffectiveDate,
    sectionsByTerm,
    targetSectionByStudentId,
    targetResolutionByStudentId,
    regulation: detailedEvidence.regulation,
    rawStudents: ayRawStudents,
    allStudents,
  };
}

function buildBatchContextPayload(loaded) {
  return {
    batchId: loaded.batch.batchId,
    batchLabel: formatBatchRange(loaded.batch.batch, loaded.course.courseDuration),
    courseId: loaded.course.courseId,
    courseName: loaded.course.courseName,
    courseCode: loaded.course.courseCode,
    academicYearId: loaded.activeAy?.academicYearId ?? null,
    academicYearTitle: loaded.activeAy?.yearTitle ?? null,
    currentAcademicPosition: loaded.dominantTerm
      ? {
          term: loaded.dominantTerm,
          termName: buildTermName(loaded.course.termType, loaded.dominantTerm),
          academicYearTitle:
            loaded.activeAy?.yearTitle ||
            resolveAcademicYearTitle(
              loaded.batch.batch,
              loaded.dominantTerm,
              loaded.course,
              loaded.academicYears,
            ),
        }
      : null,
    targetAcademicPosition: loaded.isGraduating
      ? { term: null, termName: "Graduation", academicYearTitle: null, isGraduatingBatch: true }
      : loaded.targetTerm
        ? {
            term: loaded.targetTerm,
            termName: buildTermName(loaded.course.termType, loaded.targetTerm),
            academicYearTitle: resolveAcademicYearTitle(
              loaded.batch.batch,
              loaded.targetTerm,
              loaded.course,
              loaded.academicYears,
            ),
            isGraduatingBatch: false,
          }
        : null,
    defaultEffectiveDate: loaded.defaultEffectiveDate,
    policy: loaded.regulation,
  };
}

export async function getBatchProgressionDetails(batchId, filters = {}) {
  const loaded = await loadFullBatchContext(batchId, { academicYearId: filters.academicYearId });
  const { counts, summary, proposedSummary, tabs, observationCounts } = summarizeBatchRows(
    loaded.allStudents,
  );
  const filteredStudents = filterBatchStudents(loaded.allStudents, filters);

  const totalCount = filteredStudents.length;
  const hasPagination = filters.page != null || filters.limit != null;
  const page = hasPagination ? Number(filters.page) || 1 : 1;
  const limit = hasPagination ? Number(filters.limit) || totalCount || 50 : totalCount;
  const offset = (page - 1) * limit;
  const paginatedStudents = hasPagination ? filteredStudents.slice(offset, offset + limit) : filteredStudents;

  const { batchId: _b, batchLabel: _bl, courseId: _ci, courseName: _cn, courseCode: _cc, ...context } =
    buildBatchContextPayload(loaded);

  return {
    context,
    batch: {
      batchId: loaded.batch.batchId,
      batchYear: Number(loaded.batch.batch),
      batchLabel: formatBatchRange(loaded.batch.batch, loaded.course.courseDuration),
      courseId: loaded.course.courseId,
      courseName: loaded.course.courseName,
      courseCode: loaded.course.courseCode,
      termType: loaded.course.termType,
      totalTerms: loaded.totalTerms,
      termsPerYear: termsPerYear(loaded.course),
      readiness: resolveReadinessLabel(counts),
    },
    summary,
    proposedSummary,
    tabs,
    observationCounts,
    counts,
    students: paginatedStudents,
    ...(hasPagination ? { pagination: { page, limit, total: totalCount } } : {}),
  };
}

function validateDecisionFields(action, { decisionReason, reassessmentEvent }) {
  if (action === "RETAIN" && !String(decisionReason || "").trim()) {
    throw createHttpError("decisionReason is required for RETAIN decision", 400);
  }
  if (action === "DEFER") {
    if (!String(decisionReason || "").trim()) {
      throw createHttpError("decisionReason is required for DEFER decision", 400);
    }
    if (!String(reassessmentEvent || "").trim()) {
      throw createHttpError("reassessmentEvent is required for DEFER decision", 400);
    }
  }
}

export async function saveBatchProposedDecisions(batchId, payload, userId) {
  const {
    studentIds = [],
    action,
    decisionReason = null,
    reassessmentEvent = null,
    remarks = null,
    effectiveDate = null,
  } = payload;

  if (!Array.isArray(studentIds) || !studentIds.length) {
    throw createHttpError("studentIds must contain at least one student ID", 400);
  }

  const loaded = await loadFullBatchContext(batchId);
  const byId = new Map(loaded.allStudents.map((s) => [Number(s.studentId), s]));
  const targetStudents = studentIds.map((id) => {
    const row = byId.get(Number(id));
    if (!row) throw createHttpError(`Student ${id} does not belong to batch ${batchId}`, 404);
    if (row.isCommitted || row.bucket === "EXCLUDED") {
      throw createHttpError(`Student ${id} cannot be modified (${row.proposedDecision.action})`, 400);
    }
    if (!row.currentTerm) {
      throw createHttpError(`Student ${id} has no assigned current term`, 400);
    }
    return row;
  });

  if (action === "RESET") {
    return withAuditEvent(AUDIT_EVENTS.STUDENT_PROMOTE, async ({ transaction }) => {
      const deletedCount = await studentPromoteRepo.resetProposedDecisions(
        { batchId: Number(batchId), studentIds },
        { transaction },
      );
      return { action: "RESET", resetCount: deletedCount, studentIds: studentIds.map(Number) };
    });
  }

  validateDecisionFields(action, { decisionReason, reassessmentEvent });

  const needsTargetSection = ["PROMOTE", "CONDITIONAL_PROMOTION", "SCHEDULED"].includes(action);
  const resolvedEffectiveDate = effectiveDate || (action === "SCHEDULED" ? loaded.defaultEffectiveDate : null);
  if (action === "SCHEDULED" && !resolvedEffectiveDate) {
    throw createHttpError("effectiveDate is required for SCHEDULED decision", 400);
  }

  const entries = targetStudents.map((row) => {
    const resolveTargetForAction = needsTargetSection || action === "RETAIN";
    const resolvedTarget = resolveTargetForAction ? resolvePlanActionTarget(loaded, row, action) : null;
    const matchedSection = resolvedTarget?.matchedSection ?? null;
    if (needsTargetSection && !matchedSection?.classSectionTermId) {
      throw createHttpError(
        `Target next-term section is not configured for student ${row.studentId}`,
        400,
      );
    }

    return {
      batchId: row.admissionBatchId != null ? Number(row.admissionBatchId) : Number(batchId),
      studyBatchId: Number(batchId),
      studentId: Number(row.studentId),
      currentTerm: Number(row.currentTerm),
      targetTerm: resolveTargetForAction ? resolvedTarget?.targetTerm ?? row.targetTerm : null,
      targetClassSectionTermId: matchedSection?.classSectionTermId ?? null,
      decisionStatus: "PROPOSED",
      decisionAction: action,
      isOverridden: true,
      decisionReason: decisionReason ? String(decisionReason).trim() : null,
      reassessmentEvent: reassessmentEvent ? String(reassessmentEvent).trim() : null,
      remarks: remarks ? String(remarks).trim() : null,
      effectiveDate: resolvedEffectiveDate || null,
      userId,
    };
  });

  return withAuditEvent(AUDIT_EVENTS.STUDENT_PROMOTE, async ({ transaction }) => {
    const saved = await studentPromoteRepo.upsertPromotionDecisions(entries, { transaction });
    return {
      batchId: Number(batchId),
      action,
      updatedCount: saved.length,
      decisions: saved,
    };
  });
}

export async function reassessBatchEligibility(batchId) {
  return getBatchProgressionDetails(batchId);
}

function getItemValidationErrors(item, row) {
  const errors = [];
  if (row.isCommitted || row.bucket === "EXCLUDED") {
    errors.push(`Student ${row.studentId} cannot be modified (${row.proposedDecision.action})`);
    return errors;
  }

  const { action, classSectionTermId, decisionReason, reassessmentEvent, effectiveDate } = item;
  if (action === "PROMOTE") {
    if (row.targetTerm == null) errors.push(`Student ${row.studentId} has reached the final term`);
    if (!classSectionTermId) errors.push(`Target next-term section is not configured for student ${row.studentId}`);
  } else if (action === "CONDITIONAL_PROMOTION") {
    if (row.targetTerm == null) errors.push(`Student ${row.studentId} has reached the final term`);
    if (!classSectionTermId) errors.push(`Target next-term section is not configured for student ${row.studentId}`);
  } else if (action === "COMPLETE_PROGRAMME" || action === "GRADUATE") {
    const isFinalTerm = item.isGraduating != null ? Boolean(item.isGraduating) : row.targetTerm == null;
    if (!isFinalTerm) errors.push(`Student ${row.studentId} has not reached the final term`);
    else if (row.bucket !== "TO_GRADUATE" && row.eligibility.status !== "ELIGIBLE" && row.eligibility.status !== "ELIGIBLE_WITH_WARNINGS") {
      errors.push(`Student ${row.studentId} is not eligible for programme completion`);
    }
  } else if (action === "RETAIN") {
    if (!String(decisionReason || "").trim()) errors.push(`decisionReason is required for RETAIN decision (student ${row.studentId})`);
    if (!classSectionTermId) {
      errors.push(`Target next-batch repeat section is not configured for student ${row.studentId}`);
    }
  } else if (action === "DEFER") {
    if (!String(decisionReason || "").trim()) errors.push(`decisionReason is required for DEFER decision (student ${row.studentId})`);
    if (!String(reassessmentEvent || "").trim()) errors.push(`reassessmentEvent is required for DEFER decision (student ${row.studentId})`);
  } else if (action === "SCHEDULED") {
    if (!classSectionTermId) errors.push(`Target next-term section is not configured for student ${row.studentId}`);
    if (!effectiveDate) errors.push(`effectiveDate is required for SCHEDULED decision (student ${row.studentId})`);
  }
  if (
    item.moveToNextTerm &&
    !classSectionTermId &&
    !errors.some(
      (e) =>
        e.includes("Target next-term section") ||
        e.includes("Target next-batch repeat section"),
    )
  ) {
    errors.push(`Target next-term section is not configured for student ${row.studentId}`);
  }

  return errors;
}

function resolvePlanActionTarget(lb, row, action) {
  const resolution = lb.targetResolutionByStudentId?.get(Number(row.studentId));
  if (action === "COMPLETE_PROGRAMME" || action === "GRADUATE") {
    return {
      matchedSection: null,
      targetTerm: null,
      previousHistoryStatus: resolution?.previousHistoryStatus ?? "passed",
    };
  }
  if (action === "CONDITIONAL_PROMOTION") {
    return {
      matchedSection: resolution?.forwardSection ?? lb.targetSectionByStudentId.get(Number(row.studentId)) ?? null,
      targetTerm: resolution?.forwardTerm ?? row.targetTerm,
      previousHistoryStatus: resolution?.previousHistoryStatus ?? "passed",
    };
  }
  if (
    action === "RETAIN" ||
    (resolution?.isYearEnd && resolution?.crossYear && ["DEFER", "SCHEDULED"].includes(action))
  ) {
    return {
      matchedSection: resolution?.repeatSection ?? null,
      targetTerm: resolution?.repeatTerm ?? row.currentTerm ?? row.targetTerm,
      previousHistoryStatus: action === "RETAIN" ? "failed" : (resolution?.previousHistoryStatus ?? "passed"),
    };
  }
  return {
    matchedSection: resolution?.targetSection ?? lb.targetSectionByStudentId.get(Number(row.studentId)) ?? null,
    targetTerm: resolution?.targetTerm ?? row.targetTerm,
    previousHistoryStatus: resolution?.previousHistoryStatus ?? "passed",
  };
}

async function buildBatchProgressionPlan({ batchId, studentIds = [], effectiveDate = null } = {}) {
  const parsedBatchId = Number(batchId);
  if (!parsedBatchId) {
    throw createHttpError("batchId is required", 400);
  }

  const lb = await loadFullBatchContext(parsedBatchId);
  const rawStudentById = new Map(lb.rawStudents.map((s) => [Number(s.studentId), s]));
  const rowById = new Map(lb.allStudents.map((row) => [Number(row.studentId), row]));

  const requestedIds = Array.isArray(studentIds)
    ? [...new Set(studentIds.map(Number).filter(Boolean))]
    : [];
  const requestedIdSet = requestedIds.length ? new Set(requestedIds) : null;

  if (requestedIdSet) {
    const missingId = requestedIds.find((sid) => !rowById.has(sid));
    if (missingId != null) {
      throw createHttpError(`Student ${missingId} does not belong to requested batch`, 404);
    }
  }

  const batchLabel = formatBatchRange(lb.batch.batch, lb.course.courseDuration);
  const executableItems = [];
  const reviewRows = [];
  const countsByDecision = {
    PROMOTE: 0,
    CONDITIONAL_PROMOTION: 0,
    COMPLETE_PROGRAMME: 0,
    RETAIN: 0,
    DEFER: 0,
    SCHEDULED: 0,
    KEEP_PENDING: 0,
    ALREADY_PROCESSED: 0,
    EXCLUDED: 0,
    NOT_IN_RUN: 0,
  };
  let warningsCount = 0;
  let invalidCount = 0;

  const intraYearHoldActions = new Set(["RETAIN", "DEFER", "SCHEDULED", "KEEP_PENDING"]);

  for (const row of lb.allStudents) {
    const sid = Number(row.studentId);
    const isSelected = !requestedIdSet || requestedIdSet.has(sid);
    const resolution = lb.targetResolutionByStudentId?.get(sid);
    const action = row.proposedDecision.action;
    const intraYearTransition =
      !row.isCommitted &&
      row.bucket !== "EXCLUDED" &&
      row.targetTerm != null &&
      resolution != null &&
      !resolution.crossYear &&
      !resolution.isGraduating &&
      action !== "RETAIN" &&
      intraYearHoldActions.has(action);
    const isYearRepeatMove =
      !row.isCommitted &&
      row.bucket !== "EXCLUDED" &&
      action === "RETAIN";
    const moveToNextTerm = intraYearTransition || isYearRepeatMove;
    const isActionable = !row.isCommitted && row.bucket !== "EXCLUDED" && (action !== "KEEP_PENDING" || moveToNextTerm);
    const inRun = isSelected && isActionable;

    const target = resolvePlanActionTarget(lb, row, action);
    const chosen = inRun
      ? {
          studentId: sid,
          batchId: Number(lb.batch.batchId),
          admissionBatchId: row.admissionBatchId ?? Number(lb.batch.batchId),
          action,
          source: row.proposedDecision.source,
          classSectionTermId: target.matchedSection?.classSectionTermId ?? null,
          matchedSection: target.matchedSection,
          currentTerm: row.currentTerm,
          targetTerm: target.targetTerm,
          previousHistoryStatus: target.previousHistoryStatus,
          isGraduating: Boolean(resolution?.isGraduating),
          isYearEnd: Boolean(resolution?.isYearEnd),
          isYearRepeat: Boolean(isYearRepeatMove),
          moveToNextTerm,
          decisionReason: row.proposedDecision.decisionReason ?? null,
          reassessmentEvent: row.proposedDecision.reassessmentEvent ?? null,
          remarks: row.proposedDecision.remarks ?? null,
          effectiveDate: effectiveDate ?? row.proposedDecision.effectiveDate ?? lb.defaultEffectiveDate,
        }
      : null;

    const rowTargetTerm = target.targetTerm;
    const rowTargetTermName =
      rowTargetTerm != null ? buildTermName(lb.course.termType, rowTargetTerm) : row.targetTermName;

    const displayAction = inRun
      ? chosen.action
      : row.isCommitted
        ? "ALREADY_PROCESSED"
        : row.bucket === "EXCLUDED"
          ? "EXCLUDED"
          : action === "KEEP_PENDING"
            ? "KEEP_PENDING"
            : "NOT_IN_RUN";

    countsByDecision[displayAction] = (countsByDecision[displayAction] || 0) + 1;

    const validationErrors = inRun ? getItemValidationErrors(chosen, row) : [];
    if (validationErrors.length) invalidCount += 1;

    const hasWarnings =
      inRun &&
      !["RETAIN", "DEFER"].includes(chosen.action) &&
      row.eligibility.status === "ELIGIBLE_WITH_WARNINGS";
    if (hasWarnings) warningsCount += 1;

    if (inRun) executableItems.push(chosen);

    reviewRows.push({
      studentId: row.studentId,
      scholarNumber: row.scholarNumber,
      enrollNumber: row.enrollNumber,
      studentName: row.studentName,
      batchId: lb.batch.batchId,
      batchLabel,
      currentTerm: row.currentTerm,
      currentTermName: row.currentTermName,
      targetTerm: target.targetTerm,
      targetTermName: rowTargetTermName,
      eligibility: row.eligibility,
      observations: row.observations,
      academicResults: row.academicResults,
      attendance: row.attendance,
      feeDues: row.feeDues,
      inRun,
      action: displayAction,
      suggestedAction: row.proposedDecision.suggestedAction,
      source: chosen?.source || row.proposedDecision.source,
      effectiveDate: inRun && !["RETAIN", "DEFER"].includes(chosen.action) ? chosen.effectiveDate : null,
      remarks: chosen?.remarks || row.proposedDecision.remarks || null,
      decisionReason: chosen?.decisionReason || row.proposedDecision.decisionReason || null,
      reassessmentEvent: chosen?.reassessmentEvent || row.proposedDecision.reassessmentEvent || null,
      hasWarnings,
      validationErrors,
    });
  }

  return {
    scope: requestedIdSet ? "SELECTED_STUDENTS" : "ALL_ACTIONABLE",
    contexts: [buildBatchContextPayload(lb)],
    rawStudentById,
    executableItems,
    reviewRows,
    summary: {
      totalStudents: reviewRows.length,
      inRunCount: executableItems.length,
      outsideRunCount: reviewRows.length - executableItems.length,
      warningsCount,
      invalidCount,
      requiresWarningAcknowledgement: warningsCount > 0,
      canConfirm: executableItems.length > 0 && invalidCount === 0,
      countsByDecision,
    },
  };
}

export async function reviewProgression({ batchId, studentIds = [], targetDate = null } = {}) {
  const plan = await buildBatchProgressionPlan({
    batchId,
    studentIds,
    effectiveDate: targetDate ?? null,
  });
  return {
    scope: plan.scope,
    contexts: plan.contexts,
    summary: plan.summary,
    students: plan.reviewRows,
  };
}

async function applyConfirmedAction(item, rawStudentById, userId, transaction) {
  const {
    studentId,
    batchId,
    action,
    classSectionTermId,
    currentTerm,
    targetTerm,
    decisionReason,
    reassessmentEvent,
    remarks,
    effectiveDate,
  } = item;

  const rawStudent = rawStudentById.get(Number(studentId));
  const admissionBatchId = rawStudent?.batchId != null ? Number(rawStudent.batchId) : Number(batchId);

  if (action === "PROMOTE" || action === "CONDITIONAL_PROMOTION") {
    if (!classSectionTermId) {
      throw createHttpError(`Target next-term section is not configured for student ${studentId}`, 400);
    }
    const decisionPayload =
      batchId && currentTerm
        ? {
            batchId: admissionBatchId,
            studyBatchId: Number(batchId),
            currentTerm: Number(currentTerm),
            targetTerm,
            targetClassSectionTermId: Number(classSectionTermId),
            decisionStatus: "CONFIRMED",
            decisionAction: action,
            isOverridden: item.source === "ADJUSTED" || action === "CONDITIONAL_PROMOTION",
            decisionReason: decisionReason ?? null,
            reassessmentEvent: null,
            remarks: remarks ?? null,
            effectiveDate: effectiveDate ?? null,
            confirmedAt: new Date(),
            confirmedBy: userId ?? null,
          }
        : null;
    const promoted = await studentService.promoteStudent({
      studentId: Number(studentId),
      classSectionTermId: Number(classSectionTermId),
      ...(item.previousHistoryStatus === "failed" ? { previousHistoryStatus: "failed" } : {}),
      createdBy: userId,
      transaction,
      decision: decisionPayload,
    });
    return { studentId: Number(studentId), action, status: "CONFIRMED", promotion: promoted.promotion };
  }

  if (action === "GRADUATE" || action === "COMPLETE_PROGRAMME") {
    await studentPromoteRepo.graduateStudents([Number(studentId)], { transaction });
    if (batchId && currentTerm && studentPromoteRepo.upsertPromotionDecisions) {
      await studentPromoteRepo.upsertPromotionDecisions(
        [
          {
            batchId: admissionBatchId,
            studyBatchId: Number(batchId),
            studentId: Number(studentId),
            currentTerm: Number(currentTerm),
            targetTerm: null,
            targetClassSectionTermId: null,
            decisionStatus: "CONFIRMED",
            decisionAction: "COMPLETE_PROGRAMME",
            isOverridden: item.source === "ADJUSTED",
            decisionReason: decisionReason ?? null,
            remarks: remarks ?? null,
            effectiveDate: effectiveDate ?? null,
            confirmedAt: new Date(),
            confirmedBy: userId ?? null,
            userId,
          },
        ],
        { transaction },
      );
    }
    return { studentId: Number(studentId), action: "COMPLETE_PROGRAMME", status: "CONFIRMED" };
  }

  validateDecisionFields(action, { decisionReason, reassessmentEvent });

  if (!batchId || !currentTerm) {
    throw createHttpError(`batchId and currentTerm are required for ${action} action`, 400);
  }

  const decisionStatus = !item.moveToNextTerm && action === "KEEP_PENDING" ? "PROPOSED" : "CONFIRMED";
  const decisionPayload = {
    batchId: admissionBatchId,
    studyBatchId: Number(batchId),
    studentId: Number(studentId),
    currentTerm: Number(currentTerm),
    targetTerm,
    targetClassSectionTermId: classSectionTermId ? Number(classSectionTermId) : null,
    decisionStatus,
    decisionAction: action,
    isOverridden: item.source === "ADJUSTED",
    decisionReason: decisionReason ?? null,
    reassessmentEvent: reassessmentEvent ?? null,
    remarks: remarks ?? null,
    effectiveDate: effectiveDate ?? null,
    confirmedAt: decisionStatus === "CONFIRMED" ? new Date() : null,
    confirmedBy: decisionStatus === "CONFIRMED" ? userId ?? null : null,
    userId,
  };

  if (item.moveToNextTerm) {
    if (!classSectionTermId) {
      throw createHttpError(`Target next-term section is not configured for student ${studentId}`, 400);
    }
    const promoted = await studentService.promoteStudent({
      studentId: Number(studentId),
      classSectionTermId: Number(classSectionTermId),
      ...(item.isYearRepeat ? { isYearRepeat: true } : {}),
      ...(item.previousHistoryStatus === "failed" || action === "RETAIN"
        ? { previousHistoryStatus: "failed" }
        : {}),
      createdBy: userId,
      transaction,
      decision: decisionPayload,
    });
    return {
      studentId: Number(studentId),
      action,
      status: decisionStatus,
      promotion: promoted.promotion,
    };
  }

  await studentPromoteRepo.upsertPromotionDecisions([decisionPayload], { transaction });

  return {
    studentId: Number(studentId),
    action,
    status: decisionStatus,
  };
}

export async function executeProgression(payload = {}, userId) {
  const {
    batchId = null,
    studentIds = [],
    effectiveDate = null,
    acknowledgeWarnings = true,
  } = payload;

  const hasBatchId = batchId != null;
  const normalizedStudentIds = Array.isArray(studentIds)
    ? [...new Set(studentIds.map(Number).filter(Boolean))]
    : [];
  const hasStudentIds = normalizedStudentIds.length > 0;

  if (hasBatchId === hasStudentIds) {
    throw createHttpError(
      hasBatchId
        ? "Provide either batchId or studentIds, not both"
        : "Either batchId or studentIds is required",
      400,
    );
  }

  let plans;
  if (hasBatchId) {
    plans = [
      await buildBatchProgressionPlan({
        batchId: Number(batchId),
        effectiveDate: effectiveDate ?? null,
      }),
    ];
  } else {
    const directStudents = await studentPromoteRepo.fetchStudentsByIds(normalizedStudentIds);
    const byId = new Map(directStudents.map((s) => [Number(s.studentId), s]));
    const missingId = normalizedStudentIds.find((id) => !byId.has(id));
    if (missingId != null) {
      throw createHttpError(`Student with ID ${missingId} not found`, 404);
    }
    const studentIdsByBatch = new Map();
    for (const s of directStudents) {
      const bid = getStudentStudyBatchId(s);
      if (!bid) {
        throw createHttpError(`Unable to resolve batchId for student ${s.studentId}`, 400);
      }
      if (!studentIdsByBatch.has(bid)) studentIdsByBatch.set(bid, []);
      studentIdsByBatch.get(bid).push(Number(s.studentId));
    }
    plans = await Promise.all(
      [...studentIdsByBatch.entries()].map(([bid, sids]) =>
        buildBatchProgressionPlan({
          batchId: bid,
          studentIds: sids,
          effectiveDate: effectiveDate ?? null,
        }),
      ),
    );
  }

  const executableItems = plans.flatMap((p) => p.executableItems);
  const rawStudentById = new Map();
  let invalidCount = 0;
  let warningsCount = 0;
  let firstInvalidError = null;
  for (const p of plans) {
    for (const [sid, raw] of p.rawStudentById.entries()) rawStudentById.set(sid, raw);
    invalidCount += p.summary.invalidCount;
    warningsCount += p.summary.warningsCount;
    if (!firstInvalidError && p.summary.invalidCount > 0) {
      firstInvalidError = p.reviewRows.find((r) => r.validationErrors.length > 0)?.validationErrors[0] ?? null;
    }
  }

  if (!executableItems.length) {
    throw createHttpError("No actionable students found for progression", 400);
  }
  if (invalidCount > 0) {
    throw createHttpError(firstInvalidError || "Validation failed for progression plan", 400);
  }
  if (acknowledgeWarnings === false && warningsCount > 0) {
    throw createHttpError(
      `Acknowledge ${warningsCount} non-blocking warning(s) before confirming`,
      400,
    );
  }

  return withAuditEvent(AUDIT_EVENTS.STUDENT_PROMOTE, async ({ transaction }) => {
    const outcomes = [];
    for (const item of executableItems) {
      outcomes.push(await applyConfirmedAction(item, rawStudentById, userId, transaction));
    }

    const countsByAction = {};
    for (const o of outcomes) {
      countsByAction[o.action] = (countsByAction[o.action] || 0) + 1;
    }

    return {
      processedCount: outcomes.length,
      countsByAction,
      outcomes,
    };
  });
}
