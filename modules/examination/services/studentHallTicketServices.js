import sequelize from "../../../database/sequelizeConfig.js";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";
import { getAcademicYearId } from "../../../utility/requestContext.js";
import * as studentHallTicketRepository from "../repository/studentHallTicketRepository.js";
import * as examinationSessionEligibilityRepo from "../repository/examinationSessionEligibilityRepository.js";
import * as examinationSessionEligibilityServices from "./examinationSessionEligibilityServices.js";
import * as hallTicketPdfService from "./hallTicketPdfService.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import {
  ELIGIBILITY_STATUS,
  ELIGIBILITY_STATUS_LABEL,
  HALL_TICKET_STUDENT_QUERY_PURPOSE,
  HALL_TICKET_REVIEW_FILTER,
} from "../../../constant.js";
import {
  resolveEligibilityStatus,
  mapEligibilityStatusToFrontend,
  resolveHallTicketStatus,
  evaluateReviewConditions,
  resolveStudentExamRollNumber,
  normalizeRollNumberValue,
} from "../../../utility/hallTicketEligibility.js";

export { evaluateReviewConditions };

// -- Student row mapper --

function mapStudentRow(raw, dbStatus) {
  const student = raw.student;
  const hallTicket =
    student.hallTickets && student.hallTickets.length > 0
      ? student.hallTickets[0]
      : null;
  const eligibilityRecord =
    student.examinationSessionStudents &&
    student.examinationSessionStudents.length > 0
      ? student.examinationSessionStudents[0]
      : null;
  const rollInfo = resolveStudentExamRollNumber(
    student,
    eligibilityRecord,
    hallTicket,
  );
  const isGenerated = Boolean(hallTicket);
  const isPublished = hallTicket ? hallTicket.isPublished : false;
  const effectiveDbStatus = !rollInfo.hasRollNumber
    ? ELIGIBILITY_STATUS.BLOCKED
    : dbStatus;
  const isBlocked =
    effectiveDbStatus === ELIGIBILITY_STATUS.BLOCKED
      ? true
      : hallTicket
        ? hallTicket.isBlocked
        : false;

  return {
    studentId: student.studentId,
    scholarNumber: student.scholarNumber || null,
    rollNumber: rollInfo.rollNumber,
    permanentRollNumber: rollInfo.permanentRollNumber,
    temporaryRollNumber: rollInfo.temporaryRollNumber,
    isTemporaryRollNumber: rollInfo.isTemporaryRollNumber,
    hasRollNumber: rollInfo.hasRollNumber,
    firstName: student.firstName || null,
    middleName: student.middleName || null,
    lastName: student.lastName || null,
    courseId: student.courseId,
    courseName: student.course ? student.course.courseName : null,
    batchId:
      student.studyBatchId ||
      student.batchId ||
      (student.studyBatch ? student.studyBatch.batchId : null) ||
      (student.batch ? student.batch.batchId : null) ||
      null,
    admissionBatchId: student.batchId || (student.batch ? student.batch.batchId : null) || null,
    studyBatchId:
      student.studyBatchId ||
      student.batchId ||
      (student.studyBatch ? student.studyBatch.batchId : null) ||
      (student.batch ? student.batch.batchId : null) ||
      null,
    batch: student.studyBatch ? student.studyBatch.batch : (student.batch ? student.batch.batch : null),
    sessionId: raw.mapperSessionId,
    sessionName: student.studentSession ? student.studentSession.sessionName : null,
    term: raw.classSectionTerm ? raw.classSectionTerm.term : null,
    examinationSessionStudentId:
      eligibilityRecord?.examinationSessionStudentId != null
        ? Number(eligibilityRecord.examinationSessionStudentId)
        : null,
    examinationSessionTermId: raw.examinationSessionTerm
      ? raw.examinationSessionTerm.examinationSessionTermId
      : null,
    classSectionTermId: raw.classSectionTerm
      ? raw.classSectionTerm.classSectionTermId
      : null,
    isActive: eligibilityRecord ? eligibilityRecord.isActive !== false : true,
    isAddedAdditionally: eligibilityRecord
      ? eligibilityRecord.isAddedAdditionally === true
      : false,

    totalClasses: null,
    presentClasses: null,
    attendancePercentage: null,
    minimumAttendance: null,

    hallTicketId: hallTicket ? hallTicket.id : null,
    versionCount: hallTicket ? Number(hallTicket.versionCount || 1) : 0,
    isGenerated,
    isPublished,
    isBlocked,
    markAsEligible:
      rollInfo.hasRollNumber && effectiveDbStatus === ELIGIBILITY_STATUS.APPROVED,
    hallTicketStatus: resolveHallTicketStatus(hallTicket, isBlocked),
    eligibilityStatus: mapEligibilityStatusToFrontend(effectiveDbStatus),
    reasonText: !rollInfo.hasRollNumber
      ? "Student cannot be eligible for examination without a Roll Number."
      : (eligibilityRecord ? eligibilityRecord.reviewReason : null),
    eligibilityReason:
      !rollInfo.hasRollNumber
        ? "Student cannot be eligible for examination without a Roll Number."
        : (effectiveDbStatus !== ELIGIBILITY_STATUS.READY &&
           effectiveDbStatus !== ELIGIBILITY_STATUS.APPROVED &&
           eligibilityRecord
            ? eligibilityRecord.reviewReason
            : null),
  };
}

// -- Student list --

export async function getStudentsForExaminationSession(examinationSessionId, filters = {}) {
  const repoResult = await studentHallTicketRepository.getStudentsByExaminationSessionId(
    Number(examinationSessionId),
    {
      ...filters,
      purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.LIST,
      onlyActiveEnrolled: true,
    },
  );

  const isPaginated = filters.page != null || filters.limit != null;
  const rawList = isPaginated ? repoResult.rows : repoResult;

  const processed = [];
  for (const raw of rawList) {
    const eligibilityRecords = raw.student.examinationSessionStudents;
    const eligibilityRecord =
      eligibilityRecords && eligibilityRecords.length > 0 ? eligibilityRecords[0] : null;
    const dbStatus = eligibilityRecord
      ? eligibilityRecord.status
      : ELIGIBILITY_STATUS.REVIEW;
    processed.push(mapStudentRow(raw, dbStatus));
  }

  if (!isPaginated) return processed;

  return {
    rows: processed,
    total: repoResult.total,
    page: repoResult.page,
    limit: repoResult.limit,
    totalPages: repoResult.totalPages,
  };
}

// -- Eligibility overview counts --

export async function getHallTicketEligibilityOverview(examinationSessionId, filters = {}) {
  const repoResult = await studentHallTicketRepository.getStudentsByExaminationSessionId(
    Number(examinationSessionId),
    {
      courseId: filters.courseId,
      sessionId: filters.sessionId,
      term: filters.term,
      selections: filters.selections,
      purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.LIST,
      onlyActiveEnrolled: true,
    },
  );

  let ready = 0;
  let blocked = 0;
  let review = 0;
  let approved = 0;
  let totalStudents = 0;
  let generatedCount = 0;
  let publishedCount = 0;
  let readyAndApprovedNotGenerated = 0;
  const seenStudents = new Set();

  for (const raw of repoResult) {
    const student = raw.student;
    const studentId = student.studentId;
    if (seenStudents.has(studentId)) continue;
    seenStudents.add(studentId);

    totalStudents++;

    const eligibilityRecords = student.examinationSessionStudents;
    const eligibilityRecord =
      eligibilityRecords && eligibilityRecords.length > 0 ? eligibilityRecords[0] : null;
    const hallTickets = student.hallTickets;
    const hallTicket =
      hallTickets && hallTickets.length > 0 ? hallTickets[0] : null;
    const rollInfo = resolveStudentExamRollNumber(
      student,
      eligibilityRecord,
      hallTicket,
    );
    const dbStatus = !rollInfo.hasRollNumber
      ? ELIGIBILITY_STATUS.BLOCKED
      : (eligibilityRecord
          ? eligibilityRecord.status
          : ELIGIBILITY_STATUS.REVIEW);

    if (dbStatus === ELIGIBILITY_STATUS.READY) ready++;
    else if (dbStatus === ELIGIBILITY_STATUS.APPROVED) approved++;
    else if (dbStatus === ELIGIBILITY_STATUS.BLOCKED) blocked++;
    else review++;

    if (hallTicket) {
      generatedCount++;
      if (hallTicket.isPublished) publishedCount++;
    } else if (
      dbStatus === ELIGIBILITY_STATUS.READY ||
      dbStatus === ELIGIBILITY_STATUS.APPROVED
    ) {
      readyAndApprovedNotGenerated++;
    }
  }

  return {
    totalStudents,
    ready,
    approved,
    blocked,
    review,
    generatedCount,
    publishedCount,
    readyAndApprovedNotGenerated,
  };
}

// -- Summary --

export async function getHallTicketSummary(examinationSessionId, filters = {}) {
  const { page, limit, ...queryFilters } = filters;
  const rawList = await studentHallTicketRepository.getStudentsByExaminationSessionId(
    examinationSessionId,
    {
      ...queryFilters,
      purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.SUMMARY,
      onlyActiveEnrolled: true,
    },
  );

  let feeClearance = 0;
  let attendanceShortage = 0;
  let registrationPending = 0;
  let missingPhotograph = 0;
  let approvedStudentCount = 0;
  let totalStudents = 0;

  const termWiseMap = new Map();
  const courseSessionTermWiseMap = new Map();
  const seenStudents = new Set();

  const blankStat = () => ({
    totalStudents: 0,
    feeClearance: 0,
    attendanceShortage: 0,
    registrationPending: 0,
    missingPhotograph: 0,
    approvedStudentCount: 0,
  });

  for (const raw of rawList) {
    const student = raw.student;
    const studentId = student.studentId;
    if (seenStudents.has(studentId)) continue;
    seenStudents.add(studentId);

    totalStudents++;

    const term = raw.classSectionTerm ? raw.classSectionTerm.term : "Unknown Term";
    const courseId = student.courseId != null ? student.courseId : "Unknown Course";
    const sessionId =
      raw.mapperSessionId != null ? raw.mapperSessionId : "Unknown Session";
    const courseName = student.course ? student.course.courseName : "Unknown";
    const sessionName = student.studentSession
      ? student.studentSession.sessionName
      : "Unknown";

    if (!termWiseMap.has(term)) termWiseMap.set(term, { term, ...blankStat() });

    const cstKey = `${courseId}_${sessionId}_${term}`;
    if (!courseSessionTermWiseMap.has(cstKey)) {
      courseSessionTermWiseMap.set(cstKey, {
        courseId,
        courseName,
        sessionId,
        sessionName,
        term,
        ...blankStat(),
      });
    }

    const termObj = termWiseMap.get(term);
    const cstObj = courseSessionTermWiseMap.get(cstKey);

    termObj.totalStudents++;
    cstObj.totalStudents++;

    const eligibilityRecords = student.examinationSessionStudents;
    const eligibilityRecord =
      eligibilityRecords && eligibilityRecords.length > 0 ? eligibilityRecords[0] : null;
    const status = eligibilityRecord
      ? eligibilityRecord.status
      : ELIGIBILITY_STATUS.REVIEW;
    const conditions = evaluateReviewConditions(
      eligibilityRecord ? eligibilityRecord.reviewReason || "" : "",
      null,
    );

    if (status === ELIGIBILITY_STATUS.APPROVED) {
      approvedStudentCount++;
      termObj.approvedStudentCount++;
      cstObj.approvedStudentCount++;
    }

    if (status !== ELIGIBILITY_STATUS.APPROVED && status !== ELIGIBILITY_STATUS.READY) {
      if (conditions[HALL_TICKET_REVIEW_FILTER.ATTENDANCE_PENDING]) {
        attendanceShortage++;
        termObj.attendanceShortage++;
        cstObj.attendanceShortage++;
      }
      if (conditions[HALL_TICKET_REVIEW_FILTER.REGISTRATION_PENDING]) {
        registrationPending++;
        termObj.registrationPending++;
        cstObj.registrationPending++;
      }
      if (conditions[HALL_TICKET_REVIEW_FILTER.PHOTOGRAPH_PENDING]) {
        missingPhotograph++;
        termObj.missingPhotograph++;
        cstObj.missingPhotograph++;
      }
      if (conditions[HALL_TICKET_REVIEW_FILTER.INVOICE_PENDING]) {
        feeClearance++;
        termObj.feeClearance++;
        cstObj.feeClearance++;
      }
    }
  }

  const summary = {
    totalStudents,
    approvedStudentCount,
    feeClearance,
    attendanceShortage,
    registrationPending,
    missingPhotograph,
  };

  if (filters.courseId && filters.term && filters.sessionId) return summary;

  const termWise = [];
  for (const value of termWiseMap.values()) {
    termWise.push(value);
  }
  const courseSessionTermWise = [];
  for (const value of courseSessionTermWiseMap.values()) {
    courseSessionTermWise.push(value);
  }

  return {
    ...summary,
    termWise,
    courseSessionTermWise,
  };
}

// -- Review filter --

export async function getStudentsByReviewReasons(examinationSessionId, filters = {}) {
  const repoResult = await studentHallTicketRepository.getStudentsByExaminationSessionId(
    Number(examinationSessionId),
    {
      courseId: filters.courseId,
      sessionId: filters.sessionId,
      term: filters.term,
      selections: filters.selections,
      search: filters.search,
      page: filters.page,
      limit: filters.limit,
      purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_FILTER,
      reviewReasonFilters: filters.filters,
      status: [ELIGIBILITY_STATUS.REVIEW],
      onlyActiveEnrolled: true,
    },
  );

  const processed = [];
  for (const raw of repoResult.rows) {
    const eligibilityRecords = raw.student.examinationSessionStudents;
    const eligibilityRecord =
      eligibilityRecords && eligibilityRecords.length > 0 ? eligibilityRecords[0] : null;
    const reason = eligibilityRecord ? eligibilityRecord.reviewReason || "" : "";
    processed.push({
      ...mapStudentRow(raw, ELIGIBILITY_STATUS.REVIEW),
      reasonText: reason || null,
      eligibilityReason: reason || null,
    });
  }

  return {
    rows: processed,
    total: repoResult.total,
    page: repoResult.page,
    limit: repoResult.limit,
    totalPages: repoResult.totalPages,
  };
}

// -- Detailed eligibility --

export async function getReviewDetails({ studentId, examinationSessionId }) {
  const list = await studentHallTicketRepository.getStudentsByExaminationSessionId(
    Number(examinationSessionId),
    {
      studentId: Number(studentId),
      purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_DETAIL,
      onlyActiveEnrolled: true,
    },
  );
  const rawRecord = list[0];

  if (!rawRecord) {
    const error = new Error("Student not found in this examination session");
    error.statusCode = 404;
    throw error;
  }

  const calculated =
    examinationSessionEligibilityServices.calculateStudentEligibility(rawRecord);
  const eligibilityRecords = rawRecord.student.examinationSessionStudents;
  const eligibilityRecord =
    eligibilityRecords && eligibilityRecords.length > 0 ? eligibilityRecords[0] : null;
  const storedStatus = eligibilityRecord
    ? eligibilityRecord.status
    : ELIGIBILITY_STATUS.REVIEW;

  const dynamicStatus = calculated.eligibilityStatus.toUpperCase();
  const resolvedStatus = resolveEligibilityStatus(storedStatus, dynamicStatus);
  const finalEligibilityStatus = mapEligibilityStatusToFrontend(resolvedStatus);

  const hallTickets = rawRecord.student.hallTickets;
  const hallTicketRecord =
    hallTickets && hallTickets.length > 0 ? hallTickets[0] : null;
  const isGenerated = Boolean(hallTicketRecord);
  const isPublished = hallTicketRecord ? hallTicketRecord.isPublished : false;
  const isBlocked =
    resolvedStatus === ELIGIBILITY_STATUS.BLOCKED
      ? true
      : hallTicketRecord
        ? hallTicketRecord.isBlocked
        : false;

  const examSession = rawRecord.examinationSession;

  return {
    eligibilityStatus: finalEligibilityStatus,
    hallTicketStatus: resolveHallTicketStatus(hallTicketRecord, isBlocked),
    hallTicketId: hallTicketRecord ? hallTicketRecord.id : null,
    versionCount: hallTicketRecord ? Number(hallTicketRecord.versionCount || 1) : 0,
    isGenerated,
    isPublished,
    isBlocked,
    markAsEligible: storedStatus === ELIGIBILITY_STATUS.APPROVED,
    student: calculated.student,
    examination: {
      examinationSessionId: Number(examinationSessionId),
      sessionName: examSession ? examSession.sessionName : null,
      assessmentTypeId: examSession ? examSession.assessmentTypeId : null,
      examSetupTypeTermId: calculated.academicContext.examSetupTypeTermId || null,
      examinationSessionTermId: calculated.academicContext.examinationSessionTermId,
    },
    attendance: calculated.attendance,
    regulation: calculated.regulation,
    reviewReasons: calculated.reviewReasons,
    overview: {
      eligibleNormally: finalEligibilityStatus === ELIGIBILITY_STATUS_LABEL.READY,
      requiresReview: finalEligibilityStatus === ELIGIBILITY_STATUS_LABEL.REVIEW,
      isBlocked: finalEligibilityStatus === ELIGIBILITY_STATUS_LABEL.BLOCKED,
      canGenerateNormally:
        !isGenerated &&
        (finalEligibilityStatus === ELIGIBILITY_STATUS_LABEL.READY ||
          finalEligibilityStatus === ELIGIBILITY_STATUS_LABEL.REVIEW),
      canGenerateWithOverride:
        !isGenerated && finalEligibilityStatus === ELIGIBILITY_STATUS_LABEL.REVIEW,
    },
  };
}

export async function getStudentEligibilityDetails(examinationSessionId, studentId) {
  const list = await studentHallTicketRepository.getStudentsByExaminationSessionId(
    Number(examinationSessionId),
    {
      studentId: Number(studentId),
      purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_DETAIL,
      onlyActiveEnrolled: true,
    },
  );
  const rawRecord = list[0];
  if (!rawRecord) {
    const error = new Error("Student not found in this examination session");
    error.statusCode = 404;
    throw error;
  }

  const calculated =
    examinationSessionEligibilityServices.calculateStudentEligibility(rawRecord);
  const dynamicStatus = calculated.eligibilityStatus.toUpperCase();

  const eligibilityRecords = rawRecord.student.examinationSessionStudents;
  const eligibilityRecord =
    eligibilityRecords && eligibilityRecords.length > 0 ? eligibilityRecords[0] : null;
  if (!eligibilityRecord) {
    const error = new Error("Student eligibility record not found for this session");
    error.statusCode = 404;
    throw error;
  }

  const hallTickets = rawRecord.student.hallTickets;
  const hallTicketRecord =
    hallTickets && hallTickets.length > 0 ? hallTickets[0] : null;
  const rollInfo = resolveStudentExamRollNumber(
    rawRecord.student,
    eligibilityRecord,
    hallTicketRecord,
  );
  const storedStatus = eligibilityRecord.status;
  const effectiveStoredStatus = !rollInfo.hasRollNumber
    ? ELIGIBILITY_STATUS.BLOCKED
    : storedStatus;
  const resolvedStatus = !rollInfo.hasRollNumber
    ? ELIGIBILITY_STATUS.BLOCKED
    : resolveEligibilityStatus(storedStatus, dynamicStatus);
  const finalEligibilityStatus = mapEligibilityStatusToFrontend(resolvedStatus);

  return {
    ...calculated.student,
    ...calculated.attendance,
    rollNumber: rollInfo.rollNumber,
    permanentRollNumber: rollInfo.permanentRollNumber,
    temporaryRollNumber: rollInfo.temporaryRollNumber,
    isTemporaryRollNumber: rollInfo.isTemporaryRollNumber,
    hasRollNumber: rollInfo.hasRollNumber,
    storedStatus: effectiveStoredStatus,
    dynamicStatus,
    eligibilityStatus: finalEligibilityStatus,
    eligibilityReason:
      !rollInfo.hasRollNumber
        ? "Student cannot be eligible for examination without a Roll Number."
        : (resolvedStatus !== ELIGIBILITY_STATUS.READY &&
           resolvedStatus !== ELIGIBILITY_STATUS.APPROVED
            ? calculated.reasonText || null
            : null),
    isGenerated: Boolean(hallTicketRecord),
    isPublished: hallTicketRecord ? hallTicketRecord.isPublished : false,
    isBlocked: !rollInfo.hasRollNumber || (hallTicketRecord ? hallTicketRecord.isBlocked : false),
    markAsEligible: rollInfo.hasRollNumber && storedStatus === ELIGIBILITY_STATUS.APPROVED,
    hallTicketStatus: resolveHallTicketStatus(
      hallTicketRecord,
      !rollInfo.hasRollNumber || resolvedStatus === ELIGIBILITY_STATUS.BLOCKED,
    ),
    hallTicketId: hallTicketRecord ? hallTicketRecord.id : null,
    versionCount: hallTicketRecord ? Number(hallTicketRecord.versionCount || 1) : 0,
    canGenerateHallTicket:
      rollInfo.hasRollNumber &&
      (resolvedStatus === ELIGIBILITY_STATUS.READY ||
       resolvedStatus === ELIGIBILITY_STATUS.APPROVED),
  };
}

// -- Hall ticket generation --

async function buildGenerationReadiness({ examinationSessionId, transaction }) {
  const examinationSession = await studentHallTicketRepository.findExaminationSessionById(
    examinationSessionId,
    transaction,
  );
  if (!examinationSession) {
    const error = new Error("Examination Session not found");
    error.statusCode = 404;
    throw error;
  }

  const schedules = await studentHallTicketRepository.getSchedulesByExaminationSessionId(
    examinationSessionId,
    transaction,
  );

  let canGenerate = false;
  for (const schedule of schedules) {
    if (schedule.examDate && schedule.examTime) {
      canGenerate = true;
      break;
    }
  }

  return {
    examinationSession,
    totalSchedules: schedules.length,
    canGenerate,
  };
}

async function assertStudentsHaveRollNumber(
  examinationSessionId,
  studentIds,
  messagePrefix,
  transaction,
) {
  if (!studentIds || studentIds.length === 0) return;

  const missingStudents =
    await examinationSessionEligibilityRepo.getStudentsMissingRollNumbers(
      examinationSessionId,
      studentIds,
      { transaction },
    );

  if (missingStudents.length > 0) {
    const names = [];
    for (const s of missingStudents) {
      const fullName = `${s.firstName || ""} ${s.lastName || ""}`.trim();
      names.push(fullName || `ID ${s.studentId}`);
    }
    const error = new Error(`${messagePrefix} (${names.join(", ")})`);
    error.statusCode = 400;
    throw error;
  }
}

function buildTempRollAssignmentPlan(cohortRows, requestedStudentIds, prefix, startCounter, usedNumbers) {
  const seenStudents = new Set();
  const requestedSet =
    requestedStudentIds && requestedStudentIds.length > 0
      ? new Set(requestedStudentIds.map(Number))
      : null;

  const matchedCohort = [];
  for (const raw of cohortRows) {
    const student = raw.student;
    if (!student || seenStudents.has(student.studentId)) continue;
    if (requestedSet && !requestedSet.has(Number(student.studentId))) continue;
    seenStudents.add(student.studentId);
    matchedCohort.push(raw);
  }

  const targetRows = [];
  let alreadyHasRollCount = 0;

  for (const raw of matchedCohort) {
    const student = raw.student;
    const eligList = student.examinationSessionStudents;
    const eligibilityRecord = eligList && eligList.length > 0 ? eligList[0] : null;
    const hasPermanent = Boolean(normalizeRollNumberValue(student.rollNumber));
    const hasTemporary = Boolean(
      normalizeRollNumberValue(eligibilityRecord?.temporaryRollNumber),
    );
    if (hasPermanent || hasTemporary) {
      alreadyHasRollCount++;
      continue;
    }
    targetRows.push(raw);
  }

  targetRows.sort((a, b) => {
    const sA = String(a.student.scholarNumber || "");
    const sB = String(b.student.scholarNumber || "");
    const cmp = sA.localeCompare(sB);
    if (cmp !== 0) return cmp;
    return Number(a.student.studentId) - Number(b.student.studentId);
  });

  let counter = Number(startCounter);
  let firstAssignedCounter = null;
  let skippedCounterSlots = 0;
  const assignments = [];

  for (const raw of targetRows) {
    while (usedNumbers.has(`${prefix}${counter}`)) {
      counter++;
      skippedCounterSlots++;
    }
    if (firstAssignedCounter == null) {
      firstAssignedCounter = counter;
    }
    const candidate = `${prefix}${counter}`;
    usedNumbers.add(candidate);
    counter++;

    const st = raw.student;
    const studentName = [st.firstName, st.middleName, st.lastName]
      .filter(Boolean)
      .join(" ");
    assignments.push({
      raw,
      studentId: Number(st.studentId),
      scholarNumber: st.scholarNumber || null,
      studentName: studentName || null,
      temporaryRollNumber: candidate,
    });
  }

  return {
    totalCohortCount: matchedCohort.length,
    alreadyHasRollCount,
    skippedCounterSlots,
    nextAvailableCounter: firstAssignedCounter ?? counter,
    nextCounterAfterBatch: counter,
    assignments,
  };
}

function mapCalculatedEligibility(rawRecord, temporaryRollNumber) {
  const calculated =
    examinationSessionEligibilityServices.calculateStudentEligibility({
      ...rawRecord,
      eligibilityRecord: { temporaryRollNumber },
    });

  let status = ELIGIBILITY_STATUS.REVIEW;
  if (calculated.eligibilityStatus === ELIGIBILITY_STATUS_LABEL.READY) {
    status = ELIGIBILITY_STATUS.READY;
  } else if (calculated.eligibilityStatus === ELIGIBILITY_STATUS_LABEL.BLOCKED) {
    status = ELIGIBILITY_STATUS.BLOCKED;
  }

  let reviewReason = null;
  if (status !== ELIGIBILITY_STATUS.READY) {
    reviewReason = calculated.reasonText || null;
    if (!reviewReason && calculated.reviewReasons && calculated.reviewReasons.length > 0) {
      reviewReason = calculated.reviewReasons[0].message;
    }
  }

  return { status, reviewReason };
}

export async function previewTemporaryRollNumbers({
  examinationSessionId,
  prefix,
  startCounter,
  studentIds,
  selections,
}) {
  const sessionId = Number(examinationSessionId);
  const examinationSession =
    await studentHallTicketRepository.findExaminationSessionById(sessionId);
  if (!examinationSession) {
    const error = new Error("Examination Session not found");
    error.statusCode = 404;
    throw error;
  }

  const cohortRows =
    await studentHallTicketRepository.getStudentsByExaminationSessionId(
      sessionId,
      {
        selections,
        purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.ELIGIBILITY_SYNC,
        onlyActiveEnrolled: true,
      },
    );

  const usedNumbers =
    await examinationSessionEligibilityRepo.getUsedRollNumbersForSessionPrefix(
      sessionId,
      prefix,
    );

  const plan = buildTempRollAssignmentPlan(
    cohortRows,
    studentIds,
    prefix,
    startCounter,
    usedNumbers,
  );

  const previewAssignments = [];
  for (const item of plan.assignments) {
    previewAssignments.push({
      studentId: item.studentId,
      scholarNumber: item.scholarNumber,
      studentName: item.studentName,
      temporaryRollNumber: item.temporaryRollNumber,
    });
  }

  return {
    examinationSessionId: sessionId,
    prefix,
    startCounter: Number(startCounter),
    nextAvailableCounter: plan.nextAvailableCounter,
    nextCounterAfterBatch: plan.nextCounterAfterBatch,
    skippedCounterSlots: plan.skippedCounterSlots,
    totalStudentsInScope: plan.totalCohortCount,
    alreadyHasRollCount: plan.alreadyHasRollCount,
    missingRollNumberCount: previewAssignments.length,
    assignments: previewAssignments,
  };
}

export async function assignTemporaryRollNumbers({
  examinationSessionId,
  prefix,
  startCounter,
  studentIds,
  selections,
  user,
}) {
  return await withAuditEvent(
    AUDIT_EVENTS.HALL_TICKET_TEMP_ROLL_ASSIGN,
    async ({ transaction }) => {
      const sessionId = Number(examinationSessionId);
      const userId = (user && user.userId) || (user && user.id) || null;

      const examinationSession =
        await studentHallTicketRepository.findExaminationSessionById(
          sessionId,
          transaction,
        );
      if (!examinationSession) {
        const error = new Error("Examination Session not found");
        error.statusCode = 404;
        throw error;
      }

      const cohortRows =
        await studentHallTicketRepository.getStudentsByExaminationSessionId(
          sessionId,
          {
            selections,
            purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.ELIGIBILITY_SYNC,
            onlyActiveEnrolled: true,
          },
          transaction,
        );

      if (studentIds && studentIds.length > 0 && cohortRows.length > 0) {
        const cohortSet = new Set();
        for (const r of cohortRows) {
          if (r.student?.studentId != null) {
            cohortSet.add(Number(r.student.studentId));
          }
        }
        let anyMatched = false;
        for (const id of studentIds) {
          if (cohortSet.has(Number(id))) {
            anyMatched = true;
            break;
          }
        }
        if (!anyMatched) {
          const error = new Error(
            "Selected student(s) not found in this examination session",
          );
          error.statusCode = 404;
          throw error;
        }
      }

      const usedNumbers =
        await examinationSessionEligibilityRepo.getUsedRollNumbersForSessionPrefix(
          sessionId,
          prefix,
          { transaction },
        );

      const plan = buildTempRollAssignmentPlan(
        cohortRows,
        studentIds,
        prefix,
        startCounter,
        usedNumbers,
      );

      if (plan.assignments.length === 0) {
        return {
          examinationSessionId: sessionId,
          prefix,
          startCounter: Number(startCounter),
          nextCounter: plan.nextCounterAfterBatch,
          assignedCount: 0,
          skippedCount: plan.alreadyHasRollCount,
          assignments: [],
        };
      }

      const targetIds = [];
      for (const item of plan.assignments) {
        targetIds.push(item.studentId);
      }

      const [detailRows, existingInstances] = await Promise.all([
        studentHallTicketRepository.getStudentsByExaminationSessionId(
          sessionId,
          {
            studentId: targetIds,
            purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_DETAIL,
            onlyActiveEnrolled: true,
          },
          transaction,
        ),
        examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
          sessionId,
          targetIds,
          { transaction },
        ),
      ]);

      const detailByStudentId = new Map();
      for (const detail of detailRows) {
        if (detail.student?.studentId != null) {
          detailByStudentId.set(Number(detail.student.studentId), detail);
        }
      }

      const existingByStudentId = new Map();
      for (const inst of existingInstances) {
        existingByStudentId.set(Number(inst.studentId), inst);
      }

      const effectiveAcademicYearId =
        getAcademicYearId() ||
        (user && user.academicYearId ? Number(user.academicYearId) : undefined) ||
        examinationSession.academicYearId ||
        null;

      const recordsToCreate = [];
      const responseAssignments = [];

      try {
        for (const item of plan.assignments) {
          const detailRaw = detailByStudentId.get(item.studentId) || item.raw;
          const { status: calculatedStatus, reviewReason } =
            mapCalculatedEligibility(detailRaw, item.temporaryRollNumber);

          const existing = existingByStudentId.get(item.studentId);
          if (existing) {
            const nextStatus =
              existing.status === ELIGIBILITY_STATUS.APPROVED
                ? ELIGIBILITY_STATUS.APPROVED
                : calculatedStatus;
            await existing.update(
              {
                temporaryRollNumber: item.temporaryRollNumber,
                status: nextStatus,
                reviewReason:
                  nextStatus === ELIGIBILITY_STATUS.READY ||
                  nextStatus === ELIGIBILITY_STATUS.APPROVED
                    ? null
                    : reviewReason,
                updatedBy: userId,
              },
              { transaction },
            );
          } else {
            const st = item.raw.student;
            recordsToCreate.push({
              universityId: st.universityId || examinationSession.universityId,
              instituteId: st.instituteId || examinationSession.instituteId,
              academicYearId: effectiveAcademicYearId,
              studentId: item.studentId,
              examinationSessionId: sessionId,
              classSectionTermId:
                item.raw?.classSectionTerm?.classSectionTermId ??
                st.classSectionTermId ??
                null,
              examinationSessionTermId:
                item.raw?.examinationSessionTerm?.examinationSessionTermId ??
                null,
              status: calculatedStatus,
              temporaryRollNumber: item.temporaryRollNumber,
              isAddedAdditionally: false,
              reviewReason,
              createdBy: userId,
              updatedBy: userId,
            });
          }

          responseAssignments.push({
            studentId: item.studentId,
            scholarNumber: item.scholarNumber,
            studentName: item.studentName,
            temporaryRollNumber: item.temporaryRollNumber,
          });
        }

        if (recordsToCreate.length > 0) {
          await examinationSessionEligibilityRepo.createEligibilityRecordsWithAudit(
            recordsToCreate,
            { transaction },
          );
        }
      } catch (error) {
        if (error?.name === "SequelizeUniqueConstraintError") {
          const conflictError = new Error(
            "One or more generated temporary roll numbers already exist. Please retry.",
          );
          conflictError.statusCode = 409;
          throw conflictError;
        }
        throw error;
      }

      return {
        examinationSessionId: sessionId,
        prefix,
        startCounter: Number(startCounter),
        nextCounter: plan.nextCounterAfterBatch,
        skippedCounterSlots: plan.skippedCounterSlots,
        assignedCount: responseAssignments.length,
        skippedCount: plan.alreadyHasRollCount,
        assignments: responseAssignments,
      };
    },
  );
}

export async function updateTemporaryRollNumbers({
  examinationSessionId,
  studentId,
  temporaryRollNumber,
  user,
}) {
  return await withAuditEvent(
    AUDIT_EVENTS.HALL_TICKET_TEMP_ROLL_UPDATE,
    async ({ transaction }) => {
      const sessionId = Number(examinationSessionId);
      const numericStudentId = Number(studentId);
      const cleanRoll = normalizeRollNumberValue(temporaryRollNumber);
      const userId = (user && user.userId) || (user && user.id) || null;

      if (!cleanRoll) {
        const error = new Error("temporaryRollNumber cannot be empty");
        error.statusCode = 400;
        throw error;
      }

      const examinationSession =
        await studentHallTicketRepository.findExaminationSessionById(
          sessionId,
          transaction,
        );
      if (!examinationSession) {
        const error = new Error("Examination Session not found");
        error.statusCode = 404;
        throw error;
      }

      const detailRows =
        await studentHallTicketRepository.getStudentsByExaminationSessionId(
          sessionId,
          {
            studentId: [numericStudentId],
            purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_DETAIL,
            onlyActiveEnrolled: true,
          },
          transaction,
        );
      const detailRaw = detailRows.find(
        (r) => Number(r.student?.studentId) === numericStudentId,
      );
      if (!detailRaw) {
        const error = new Error(
          "Student not found in this examination session",
        );
        error.statusCode = 404;
        throw error;
      }

      const st = detailRaw.student;
      if (normalizeRollNumberValue(st.rollNumber)) {
        const error = new Error(
          "Cannot update temporary roll number for a student who already has a permanent roll number",
        );
        error.statusCode = 400;
        throw error;
      }

      const existingInstances =
        await examinationSessionEligibilityRepo.getEligibilityInstancesBySessionAndStudents(
          sessionId,
          [numericStudentId],
          { transaction },
        );
      const existing = existingInstances[0] || null;
      if (!existing) {
        const error = new Error(
          "Temporary roll number record not found for this student in this examination session",
        );
        error.statusCode = 404;
        throw error;
      }

      const hasConflict =
        await examinationSessionEligibilityRepo.findRollNumberConflictForSession(
          sessionId,
          cleanRoll,
          numericStudentId,
          { transaction },
        );
      if (hasConflict) {
        const error = new Error(
          `Temporary roll number "${cleanRoll}" is already in use`,
        );
        error.statusCode = 409;
        throw error;
      }

      const previousTemporaryRollNumber =
        normalizeRollNumberValue(existing.temporaryRollNumber) || null;
      const { status: calculatedStatus, reviewReason } =
        mapCalculatedEligibility(detailRaw, cleanRoll);
      const nextStatus =
        existing.status === ELIGIBILITY_STATUS.APPROVED
          ? ELIGIBILITY_STATUS.APPROVED
          : calculatedStatus;

      try {
        await existing.update(
          {
            temporaryRollNumber: cleanRoll,
            status: nextStatus,
            reviewReason:
              nextStatus === ELIGIBILITY_STATUS.READY ||
              nextStatus === ELIGIBILITY_STATUS.APPROVED
                ? null
                : reviewReason,
            updatedBy: userId,
          },
          { transaction },
        );

        const tempTickets =
          await examinationSessionEligibilityRepo.getTemporaryHallTicketsBySessionAndStudents(
            sessionId,
            [numericStudentId],
            { transaction },
          );
        let updatedTicketsCount = 0;
        for (const ticket of tempTickets) {
          if (ticket.rollNumber === cleanRoll) continue;
          await ticket.update({ rollNumber: cleanRoll }, { transaction });
          updatedTicketsCount++;
        }

        const studentName = [st.firstName, st.middleName, st.lastName]
          .filter(Boolean)
          .join(" ");

        return {
          examinationSessionId: sessionId,
          studentId: numericStudentId,
          scholarNumber: st.scholarNumber || null,
          studentName: studentName || null,
          previousTemporaryRollNumber,
          temporaryRollNumber: cleanRoll,
          updatedTicketsCount,
        };
      } catch (error) {
        if (error?.name === "SequelizeUniqueConstraintError") {
          const conflictError = new Error(
            `Temporary roll number "${cleanRoll}" is already in use`,
          );
          conflictError.statusCode = 409;
          throw conflictError;
        }
        throw error;
      }
    },
  );
}

export async function generateHallTickets({ examinationSessionId, studentIds, user }) {
  return await withAuditEvent(AUDIT_EVENTS.HALL_TICKET_GENERATE, async ({ transaction }) => {
    const readiness = await buildGenerationReadiness({ examinationSessionId, transaction });

    if (!readiness.canGenerate) {
      const error = new Error(
        "Schedule at least one subject with exam date and time for this examination session before generating hall tickets.",
      );
      error.statusCode = 400;
      throw error;
    }

    await assertStudentsHaveRollNumber(
      examinationSessionId,
      studentIds,
      "Cannot generate hall ticket: Student(s) without roll number cannot have a hall ticket generated",
      transaction,
    );

    const effectiveAcademicYearId =
      getAcademicYearId() ||
      (user && user.academicYearId ? Number(user.academicYearId) : undefined) ||
      readiness.examinationSession.academicYearId;

    const eligibleStudents =
      await examinationSessionEligibilityRepo.getEligibleStudentsForGeneration(
        examinationSessionId,
        studentIds,
        { transaction },
      );

    if (!eligibleStudents.length) return { generatedCount: 0, hallTickets: [] };

    const generatedTickets = [];
    for (const target of eligibleStudents) {
      const ticket =
        await studentHallTicketRepository.generateOrRegenerateStudentHallTicket(
          {
            examinationSessionId,
            academicYearId: effectiveAcademicYearId,
            studentId: target.studentId,
            rollNumber: target.rollNumber,
            isTemporaryRollNumber: target.isTemporaryRollNumber,
          },
          transaction,
        );
      generatedTickets.push(ticket);
    }

    return {
      generatedCount: generatedTickets.length,
      assessmentType: readiness.examinationSession.assessmentType,
      hallTickets: generatedTickets,
    };
  });
}

export async function regenerateHallTickets({ examinationSessionId, studentIds, user }) {
  return await withAuditEvent(AUDIT_EVENTS.HALL_TICKET_REGENERATE, async ({ transaction }) => {
    const readiness = await buildGenerationReadiness({ examinationSessionId, transaction });

    if (!readiness.canGenerate) {
      const error = new Error(
        "Schedule at least one subject with exam date and time for this examination session before regenerating hall tickets.",
      );
      error.statusCode = 400;
      throw error;
    }

    await assertStudentsHaveRollNumber(
      examinationSessionId,
      studentIds,
      "Cannot regenerate hall ticket: Student(s) without roll number cannot have a hall ticket regenerated",
      transaction,
    );

    const effectiveAcademicYearId =
      getAcademicYearId() ||
      (user && user.academicYearId ? Number(user.academicYearId) : undefined) ||
      readiness.examinationSession.academicYearId;

    const eligibleStudents =
      await examinationSessionEligibilityRepo.getEligibleStudentsForGeneration(
        examinationSessionId,
        studentIds,
        { transaction },
      );

    if (!eligibleStudents.length) {
      const error = new Error("No eligible students found to regenerate hall tickets.");
      error.statusCode = 400;
      throw error;
    }

    const eligibleIds = [];
    for (const target of eligibleStudents) {
      eligibleIds.push(target.studentId);
    }

    const existingStudentIds =
      await studentHallTicketRepository.getExistingHallTicketStudentIds(
        examinationSessionId,
        eligibleIds,
        transaction,
      );

    const targetsToRegenerate = [];
    for (const target of eligibleStudents) {
      if (existingStudentIds.has(Number(target.studentId))) {
        targetsToRegenerate.push(target);
      }
    }

    if (!targetsToRegenerate.length) {
      const error = new Error(
        "No generated hall tickets found to regenerate. Please generate hall tickets first.",
      );
      error.statusCode = 400;
      throw error;
    }

    const regeneratedTickets = [];
    for (const target of targetsToRegenerate) {
      const ticket =
        await studentHallTicketRepository.generateOrRegenerateStudentHallTicket(
          {
            examinationSessionId,
            academicYearId: effectiveAcademicYearId,
            studentId: target.studentId,
            rollNumber: target.rollNumber,
            isTemporaryRollNumber: target.isTemporaryRollNumber,
          },
          transaction,
        );
      regeneratedTickets.push(ticket);
    }

    return {
      regeneratedCount: regeneratedTickets.length,
      generatedCount: regeneratedTickets.length,
      assessmentType: readiness.examinationSession.assessmentType,
      hallTickets: regeneratedTickets,
    };
  });
}

export async function getHallTicketHistory(examinationSessionId, studentId) {
  const numericSessionId = Number(examinationSessionId);
  const numericStudentId = Number(studentId);

  const session = await studentHallTicketRepository.findExaminationSessionById(
    numericSessionId,
  );
  if (!session) {
    const error = new Error("Examination Session not found");
    error.statusCode = 404;
    throw error;
  }

  const [currentTicket, logs] = await Promise.all([
    studentHallTicketRepository.findHallTicketByStudentAndSession(
      numericStudentId,
      numericSessionId,
    ),
    studentHallTicketRepository.getHallTicketHistoryBySessionAndStudent(
      numericSessionId,
      numericStudentId,
    ),
  ]);

  const deletedVersionByEventId = new Map();
  for (const log of logs) {
    if (log.action !== "DELETE") continue;
    const oldData = log.oldData || {};
    deletedVersionByEventId.set(log.eventId, {
      replacedHallTicketId: log.entityId ? Number(log.entityId) : (oldData.id ?? null),
      previousVersionCount: Number(oldData.versionCount || 1),
      previousRollNumber: oldData.rollNumber || null,
    });
  }

  const history = [];
  for (const log of logs) {
    const eventInfo = log.event;
    const actor = eventInfo?.user
      ? {
          userId: eventInfo.user.userId,
          userName: eventInfo.user.userName,
          email: eventInfo.user.email,
        }
      : null;

    if (log.action === "CREATE") {
      const newData = log.newData || {};
      const versionCount = Number(newData.versionCount || 1);
      const eventType =
        eventInfo?.eventType ||
        (versionCount > 1
          ? AUDIT_EVENTS.HALL_TICKET_REGENERATE
          : AUDIT_EVENTS.HALL_TICKET_GENERATE);
      const isRegeneration =
        versionCount > 1 || eventType === AUDIT_EVENTS.HALL_TICKET_REGENERATE;
      const replacedInfo = deletedVersionByEventId.get(log.eventId) || null;

      history.push({
        eventLogId: Number(log.eventLogId),
        hallTicketId: log.entityId ? Number(log.entityId) : (newData.id ?? null),
        action: isRegeneration ? "REGENERATED" : "GENERATED",
        eventType,
        versionCount,
        rollNumber: newData.rollNumber || null,
        isTemporaryRollNumber: Boolean(newData.isTemporaryRollNumber),
        replacedHallTicketId: replacedInfo?.replacedHallTicketId ?? null,
        previousRollNumber: replacedInfo?.previousRollNumber ?? null,
        timestamp: log.createdAt,
        performedBy: actor,
      });
    } else if (log.action === "UPDATE") {
      const newData = log.newData || {};
      const oldData = log.oldData || {};
      const hasRollChange = "rollNumber" in newData || "isTemporaryRollNumber" in newData;
      const hasPublishChange = "isPublished" in newData;
      const hasBlockChange = "isBlocked" in newData;
      if (!hasRollChange && !hasPublishChange && !hasBlockChange) continue;

      let actionLabel = "UPDATED";
      if (hasRollChange) actionLabel = "ROLL_UPDATED";
      else if (newData.isPublished === true) actionLabel = "PUBLISHED";
      else if (newData.isBlocked === true) actionLabel = "BLOCKED";

      history.push({
        eventLogId: Number(log.eventLogId),
        hallTicketId: log.entityId ? Number(log.entityId) : null,
        action: actionLabel,
        eventType: eventInfo?.eventType || null,
        versionCount: null,
        rollNumber: newData.rollNumber ?? null,
        previousRollNumber: oldData.rollNumber ?? null,
        isTemporaryRollNumber:
          newData.isTemporaryRollNumber !== undefined
            ? Boolean(newData.isTemporaryRollNumber)
            : null,
        timestamp: log.createdAt,
        performedBy: actor,
      });
    }
  }

  return {
    examinationSessionId: numericSessionId,
    studentId: numericStudentId,
    currentHallTicketId: currentTicket ? currentTicket.id : null,
    currentVersionCount: currentTicket ? Number(currentTicket.versionCount || 1) : 0,
    currentRollNumber: currentTicket ? currentTicket.rollNumber || null : null,
    isTemporaryRollNumber: currentTicket ? Boolean(currentTicket.isTemporaryRollNumber) : false,
    history,
  };
}

// -- Mark as eligible --

export async function markAsEligible({ examinationSessionId, studentIds, user }) {
  return await withAuditEvent(AUDIT_EVENTS.HALL_TICKET_MARK_ELIGIBLE, async ({ transaction }) => {
    await assertStudentsHaveRollNumber(
      examinationSessionId,
      studentIds,
      "Cannot mark as eligible: Student(s) without roll number cannot be approved for examination",
      transaction,
    );

    const requestedCount = studentIds.length;
    const approvedCount = await examinationSessionEligibilityRepo.bulkApproveEligibility(
      examinationSessionId,
      studentIds,
      (user && user.userId) || (user && user.id),
      { transaction },
    );

    return {
      requestedCount,
      approvedCount,
      skippedCount: requestedCount - approvedCount,
    };
  });
}

// -- Publishing and blocking --

export async function publishHallTickets({ examinationSessionId, studentIds }) {
  return await withAuditEvent(AUDIT_EVENTS.HALL_TICKET_PUBLISH, async ({ transaction }) => {
    let targets = null;
    if (studentIds && studentIds.length > 0) {
      await assertStudentsHaveRollNumber(
        examinationSessionId,
        studentIds,
        "Cannot publish hall ticket: Student(s) without roll number cannot be published",
        transaction,
      );

      const generatedCountForTargets = await studentHallTicketRepository.countHallTickets(
        {
          examinationSessionId,
          studentId: studentIds,
        },
        transaction,
      );

      if (generatedCountForTargets === 0) {
        const error = new Error(
          "No generated hall tickets found for the specified student(s). Please generate them first.",
        );
        error.statusCode = 400;
        throw error;
      }
      targets = studentIds;
    }

    const generatedCount = await studentHallTicketRepository.countHallTickets(
      {
        examinationSessionId,
        ...(targets ? { studentId: targets } : {}),
      },
      transaction,
    );

    if (generatedCount === 0) {
      const error = new Error(
        targets && targets.length > 0
          ? "No generated hall tickets found for the specified student(s). Please generate them first."
          : "No generated hall tickets found for this examination session. Please generate them first.",
      );
      error.statusCode = 400;
      throw error;
    }

    const validStudentIds =
      await examinationSessionEligibilityRepo.getStudentIdsWithRollNumber(
        examinationSessionId,
        targets,
        { transaction },
      );

    const publishedCount = await studentHallTicketRepository.publishHallTickets(
      examinationSessionId,
      targets,
      validStudentIds,
      transaction,
    );
    return { examinationSessionId, publishedCount };
  });
}

export async function blockHallTicket(id) {
  return await withAuditEvent(AUDIT_EVENTS.HALL_TICKET_BLOCK, async ({ transaction }) => {
    const ticket = await studentHallTicketRepository.blockHallTicket(id, transaction);
    if (!ticket) {
      const error = new Error("Hall ticket not found");
      error.statusCode = 404;
      throw error;
    }
    return ticket;
  });
}

// -- Hall ticket detail helpers --

function resolveScheduleTerm(plain) {
  if (plain.term != null) return Number(plain.term);
  if (plain.curriculumSubjectTermMapping?.term != null) {
    return Number(plain.curriculumSubjectTermMapping.term);
  }
  return null;
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const parts = String(timeStr).trim().split(":");
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function formatMinutes12Hour(totalMinutes) {
  if (!Number.isFinite(totalMinutes)) return null;
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  const hh = String(h12).padStart(2, "0");
  const mm = String(mins).padStart(2, "0");
  return `${hh}:${mm} ${period}`;
}

function deriveShiftAndTiming(slot, examTime, duration) {
  const startRaw = slot?.startTime || examTime || null;
  const startMinutes = parseTimeToMinutes(startRaw);
  if (startMinutes == null) {
    return { shift: null, examTiming: null, reportingTime: null };
  }

  let endMinutes = parseTimeToMinutes(slot?.endTime);
  if (endMinutes == null) {
    const durMins = Number(slot?.durationMinutes ?? duration);
    if (Number.isFinite(durMins) && durMins > 0) {
      endMinutes = startMinutes + durMins;
    }
  }

  let shift = "Evening Shift";
  if (startMinutes < 12 * 60) {
    shift = "Morning Shift";
  } else if (startMinutes < 17 * 60) {
    shift = "Afternoon Shift";
  }

  const startFormatted = formatMinutes12Hour(startMinutes);
  const endFormatted = endMinutes != null ? formatMinutes12Hour(endMinutes) : null;
  const reportingFormatted = formatMinutes12Hour(startMinutes - 30);

  return {
    shift,
    examTiming: endFormatted ? `${startFormatted} To ${endFormatted}` : startFormatted,
    reportingTime: reportingFormatted,
  };
}

function schedulesToSubjectList(scheduleRows, mappedScheduleIds, roomSeatingMap) {
  const mappedSet = new Set(mappedScheduleIds);
  const subjects = [];

  for (const row of scheduleRows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    const sub = plain.subjectSchedule;
    const seatInfo = roomSeatingMap.get(plain.examScheduleId);
    const slot = plain.examinationSessionSlot || null;
    const timingInfo = deriveShiftAndTiming(slot, plain.examTime, plain.duration);

    let seatNumber = "";
    if (seatInfo && seatInfo.row && seatInfo.column) {
      const rowChar = String.fromCharCode(64 + Number(seatInfo.row));
      seatNumber = `${rowChar}${seatInfo.column}`;
    }

    subjects.push({
      examScheduleId: plain.examScheduleId,
      isMapped:
        plain.examScheduleId != null && mappedSet.has(plain.examScheduleId),
      subjectId: sub
        ? sub.subjectId
        : plain.subjectId != null
          ? plain.subjectId
          : null,
      subjectName: sub ? sub.subjectName : null,
      subjectCode: sub ? sub.subjectCode : null,
      shortName: sub ? sub.shortName || null : null,
      paperCode: sub ? sub.shortName || null : null,
      subjectType: sub ? sub.subjectType || null : null,
      subjectCategory: sub ? sub.subjectCategory || null : null,
      batchId: plain.batchId || (plain.batch ? plain.batch.batchId : null) || null,
      batch: plain.batch ? plain.batch.batch : null,
      curriculumSubjectTermMappingId: plain.curriculumSubjectTermMappingId || null,
      term: resolveScheduleTerm(plain),
      examDate: plain.examDate || null,
      examTime: plain.examTime || null,
      duration: plain.duration || null,
      scheduleKind: plain.type || null,
      shift: timingInfo.shift,
      examTiming: timingInfo.examTiming,
      reportingTime: timingInfo.reportingTime,
      slot,
      subject: sub || null,
      seating: seatInfo
        ? {
            row: seatInfo.row,
            column: seatInfo.column,
            seatNumber,
            roomNumber: seatInfo.roomNumber,
          }
        : null,
    });
  }

  return subjects;
}

function flattenHallTicketDetail(
  ticket,
  scheduleRows,
  mappedScheduleIds,
  roomSeatingMap,
  resolvedTerm = null,
  eligibilityRecord = null,
) {
  const st = ticket.student;
  const es = ticket.examinationSession;
  const assessmentType = es ? es.assessmentType : null;
  const academicYear = ticket.academicYear || (es ? es.academicYear : null);
  const rollInfo = resolveStudentExamRollNumber(st, eligibilityRecord, ticket);
  const course = st ? st.course : null;
  const specialization = st ? st.specialization : null;
  const affiliatedUniversity =
    (st && st.affiliatedUniversity) || (course && course.affiliated) || null;
  const department = (course && course.courseProgram) || null;
  const institute = ticket.institute || null;
  const university = ticket.university || null;
  const campus = (st && st.campus) || (institute && institute.campusData) || null;

  const subjects = schedulesToSubjectList(scheduleRows, mappedScheduleIds, roomSeatingMap);
  const theorySubjects = [];
  const practicalSubjects = [];
  for (const subj of subjects) {
    const categoryLower = String(subj.subjectCategory || "").toLowerCase();
    if (categoryLower === "practical" || categoryLower === "lab") {
      practicalSubjects.push(subj);
    } else {
      theorySubjects.push(subj);
    }
  }

  const firstTimedSubject = subjects.find((s) => Boolean(s.examTiming)) || subjects[0] || null;
  const instituteName = institute ? institute.instituteName : null;

  return {
    id: ticket.id ?? null,
    qr: ticket.qr ?? null,
    examinationSessionId: ticket.examinationSessionId,
    academicYearId: ticket.academicYearId ?? null,
    studentId: ticket.studentId,
    instituteId: ticket.instituteId ?? null,
    universityId: ticket.universityId ?? null,
    versionCount: ticket.versionCount != null ? Number(ticket.versionCount) : 1,
    isBlocked: ticket.isBlocked || false,
    isPublished: ticket.isPublished || false,
    publishedAt: ticket.publishedAt || null,
    blockedAt: ticket.blockedAt || null,
    createdAt: ticket.createdAt ?? null,
    updatedAt: ticket.updatedAt ?? null,
    studentFirstName: st ? st.firstName : null,
    studentMiddleName: st ? st.middleName : null,
    studentLastName: st ? st.lastName : null,
    fatherName: st ? st.fatherName || null : null,
    motherName: st ? st.motherName || null : null,
    abcId: st ? st.abcId || null : null,
    studentPhoto: st ? st.studentPhoto || null : null,
    signature: st ? st.signature || null : null,
    scholarNumber: st ? st.scholarNumber : null,
    rollNumber: rollInfo.rollNumber,
    permanentRollNumber: rollInfo.permanentRollNumber,
    isTemporaryRollNumber: rollInfo.isTemporaryRollNumber,
    term:
      resolvedTerm != null
        ? resolvedTerm
        : st && st.studentClassSectionTerm
          ? st.studentClassSectionTerm.term
          : null,
    courseId: st ? st.courseId : null,
    courseName: course ? course.courseName : null,
    courseCode: course ? course.courseCode || null : null,
    termType: course ? course.termType || null : null,
    specializationId: st ? st.specializationId || null : null,
    specializationName: specialization ? specialization.specializationName || null : null,
    specializationCode: specialization ? specialization.specializationCode || null : null,
    departmentName: department ? department.departmentName || null : null,
    instituteName,
    instituteCode: institute ? institute.instituteCode || null : null,
    universityName: university ? university.universityName || null : null,
    affiliatedUniversityId: affiliatedUniversity
      ? affiliatedUniversity.affiliatedUniversityId || null
      : null,
    affiliatedUniversityName: affiliatedUniversity
      ? affiliatedUniversity.affiliatedUniversityName || null
      : null,
    affiliatedUniversityCode: affiliatedUniversity
      ? affiliatedUniversity.affiliatedUniversityCode || null
      : null,
    campusName: campus ? campus.campusName || null : null,
    campusCode: campus ? campus.campusCode || null : null,
    campusAddressLine: campus ? campus.addressLine || null : null,
    contactEmail: campus ? campus.administratorEmail || null : null,
    examCentreName: instituteName,
    collegeOfStudyName: instituteName,
    batchId: st
      ? (st.studyBatchId ||
          st.batchId ||
          (st.studyBatch ? st.studyBatch.batchId : null) ||
          (st.batch ? st.batch.batchId : null) ||
          null)
      : null,
    admissionBatchId: st
      ? (st.batchId || (st.batch ? st.batch.batchId : null) || null)
      : null,
    studyBatchId: st
      ? (st.studyBatchId ||
          st.batchId ||
          (st.studyBatch ? st.studyBatch.batchId : null) ||
          (st.batch ? st.batch.batchId : null) ||
          null)
      : null,
    batch: st
      ? (st.studyBatch ? st.studyBatch.batch : st.batch ? st.batch.batch : null)
      : null,
    sessionId: st ? st.sessionId : null,
    sessionName: st && st.studentSession ? st.studentSession.sessionName : (es ? es.sessionName : null),
    academicYearTitle: academicYear ? academicYear.yearTitle : null,
    assessmentTypeId: es ? es.assessmentTypeId : null,
    examType: assessmentType ? assessmentType.examCategory : null,
    examName: assessmentType ? assessmentType.examName : null,
    examStartDate: es ? es.examStartDate || null : null,
    examEndDate: es ? es.examEndDate || null : null,
    shift: firstTimedSubject ? firstTimedSubject.shift || null : null,
    examTiming: firstTimedSubject ? firstTimedSubject.examTiming || null : null,
    reportingTime: firstTimedSubject ? firstTimedSubject.reportingTime || null : null,
    subjects,
    theorySubjects,
    practicalSubjects,
  };
}

async function fetchHallTicketWithSchedules(
  ticket,
  transaction,
  {
    resolvedTerm = null,
    resolvedSessionId = null,
    eligibilityRecord = null,
    examScheduleId = null,
  } = {},
) {
  const student = ticket.student;
  if (!student) {
    return flattenHallTicketDetail(
      ticket,
      [],
      [],
      new Map(),
      resolvedTerm,
      eligibilityRecord,
    );
  }

  const term =
    resolvedTerm != null
      ? resolvedTerm
      : student.studentClassSectionTerm
        ? student.studentClassSectionTerm.term
        : null;
  const courseId = student.courseId;
  const sessionId = resolvedSessionId ?? student.sessionId;
  const batchId =
    student.studyBatchId ||
    student.batchId ||
    (student.studyBatch ? student.studyBatch.batchId : null) ||
    (student.batch ? student.batch.batchId : null) ||
    null;

  let schedules = null;
  if (
    typeof studentHallTicketRepository.getStudentMappedScheduleIds ===
      "function" &&
    typeof studentHallTicketRepository.getSchedulesByIdsWithSubjects ===
      "function"
  ) {
    const mappedRes =
      await studentHallTicketRepository.getStudentMappedScheduleIds(
        ticket.examinationSessionId,
        ticket.studentId,
        transaction,
      );
    if (mappedRes?.hasMappings) {
      schedules = mappedRes.scheduleIds.length
        ? await studentHallTicketRepository.getSchedulesByIdsWithSubjects(
            mappedRes.scheduleIds,
            {
              examinationSessionId: ticket.examinationSessionId,
              requireExamDate: true,
              transaction,
            },
          )
        : [];
    }
  }

  if (schedules === null) {
    if (term == null || courseId == null || sessionId == null) {
      return flattenHallTicketDetail(
        ticket,
        [],
        [],
        new Map(),
        term,
        eligibilityRecord,
      );
    }

    schedules =
      await studentHallTicketRepository.getSchedulesWithSubjectsForExaminationSession(
        ticket.examinationSessionId,
        { courseId, sessionId, term, batchId },
        transaction,
      );
  }

  const filteredSchedules =
    examScheduleId != null
      ? schedules.filter(
          (schedule) => Number(schedule.examScheduleId) === Number(examScheduleId),
        )
      : schedules;

  const examScheduleIds = [];
  for (const schedule of filteredSchedules) {
    if (schedule.examScheduleId != null) {
      examScheduleIds.push(schedule.examScheduleId);
    }
  }

  const [mappedScheduleIds, roomSeatingMap] = await Promise.all([
    studentHallTicketRepository.getMappedExamScheduleIds(
      ticket.studentId,
      examScheduleIds,
      transaction,
    ),
    studentHallTicketRepository.getStudentRoomSeatingDetails(
      ticket.studentId,
      examScheduleIds,
      transaction,
    ),
  ]);

  return flattenHallTicketDetail(
    ticket,
    filteredSchedules,
    mappedScheduleIds,
    roomSeatingMap,
    term,
    eligibilityRecord,
  );
}

// -- Hall ticket detail / preview / QR --

/**
 * Build a complete hall ticket preview payload for a student in an examination session
 * matching the `GET /studentHallTicket/:id` response shape, including before generation.
 */
export async function previewStudentHallTicket(
  examinationSessionId,
  studentId,
  user = null,
) {
  const numericSessionId = Number(examinationSessionId);
  const numericStudentId = Number(studentId);

  return await sequelize.transaction(async (transaction) => {
    const examSessionDetail =
      await studentHallTicketRepository.findExaminationSessionDetailForHallTicket(
        numericSessionId,
        transaction,
      );
    if (!examSessionDetail) {
      const error = new Error("Examination Session not found");
      error.statusCode = 404;
      throw error;
    }

    const cohortRows =
      await studentHallTicketRepository.getStudentsByExaminationSessionId(
        numericSessionId,
        {
          studentId: numericStudentId,
          purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.LIST,
          onlyActiveEnrolled: true,
        },
        transaction,
      );
    const cohortRow = cohortRows && cohortRows.length > 0 ? cohortRows[0] : null;
    if (!cohortRow || !cohortRow.student) {
      const error = new Error("Student not found in this examination session");
      error.statusCode = 404;
      throw error;
    }

    const cohortStudent = cohortRow.student;
    const eligibilityRecords = cohortStudent.examinationSessionStudents;
    const eligibilityRecord =
      eligibilityRecords && eligibilityRecords.length > 0
        ? eligibilityRecords[0]
        : null;
    const resolvedTerm =
      cohortRow.classSectionTerm?.term ??
      cohortStudent.studentClassSectionTerm?.term ??
      null;
    const resolvedSessionId =
      cohortRow.mapperSessionId ?? cohortStudent.sessionId ?? null;

    const existingTicket =
      await studentHallTicketRepository.getHallTicketBySessionAndStudent(
        numericSessionId,
        numericStudentId,
        transaction,
      );
    if (existingTicket) {
      return fetchHallTicketWithSchedules(existingTicket, transaction, {
        resolvedTerm,
        resolvedSessionId,
        eligibilityRecord,
      });
    }

    const studentDetail =
      await studentHallTicketRepository.getStudentDetailForHallTicketPreview(
        numericStudentId,
        transaction,
      );
    if (!studentDetail) {
      const error = new Error("Student not found");
      error.statusCode = 404;
      throw error;
    }

    const resolvedAcademicYearId =
      eligibilityRecord?.academicYearId ||
      getAcademicYearId() ||
      (user && user.academicYearId ? Number(user.academicYearId) : null) ||
      null;
    const academicYear =
      await studentHallTicketRepository.findAcademicYearForHallTicketPreview(
        resolvedAcademicYearId,
        transaction,
      );

    const previewTicket = {
      id: null,
      qr: null,
      examinationSessionId: numericSessionId,
      academicYearId: academicYear
        ? academicYear.academicYearId
        : resolvedAcademicYearId,
      studentId: numericStudentId,
      instituteId:
        studentDetail.institute?.instituteId ??
        examSessionDetail.instituteId ??
        null,
      universityId: examSessionDetail.universityId ?? null,
      versionCount: 0,
      isBlocked: false,
      isPublished: false,
      publishedAt: null,
      blockedAt: null,
      createdAt: null,
      updatedAt: null,
      rollNumber: null,
      isTemporaryRollNumber: false,
      student: studentDetail,
      examinationSession: examSessionDetail,
      academicYear,
      institute:
        examSessionDetail.institute || studentDetail.institute || null,
      university: examSessionDetail.university || null,
    };

    return fetchHallTicketWithSchedules(previewTicket, transaction, {
      resolvedTerm,
      resolvedSessionId,
      eligibilityRecord,
    });
  });
}

export async function getHallTicketById(id) {
  return await sequelize.transaction(async (transaction) => {
    const ticket = await studentHallTicketRepository.getHallTicketById(id, transaction);
    if (!ticket) return null;
    return fetchHallTicketWithSchedules(ticket, transaction);
  });
}

export async function getHallTicketDetailsByQr(qr, options = {}) {
  const { examScheduleId = null } = options;
  return await sequelize.transaction(async (transaction) => {
    const ticket = await studentHallTicketRepository.getHallTicketByQr(qr, transaction);
    if (!ticket) return null;
    return fetchHallTicketWithSchedules(ticket, transaction, { examScheduleId });
  });
}

// -- Hall ticket list --

export async function getAllHallTickets(filters, pagination = {}) {
  const page = pagination.page != null ? pagination.page : 1;
  const rawLimit = pagination.limit != null ? pagination.limit : 1000;
  const limit = Math.min(1000, Math.max(10, rawLimit));
  const offset = (page - 1) * limit;

  return await sequelize.transaction(async (transaction) => {
    const [rows, total] = await Promise.all([
      studentHallTicketRepository.getAllHallTickets(filters, transaction, {
        limit,
        offset,
      }),
      studentHallTicketRepository.countHallTickets(filters, transaction),
    ]);
    for (const row of rows) {
      const rollInfo = resolveStudentExamRollNumber(row.student, null, row);
      if (row.setDataValue) {
        row.setDataValue("rollNumber", rollInfo.rollNumber);
        row.setDataValue("isTemporaryRollNumber", rollInfo.isTemporaryRollNumber);
      } else {
        row.rollNumber = rollInfo.rollNumber;
        row.isTemporaryRollNumber = rollInfo.isTemporaryRollNumber;
      }
    }
    return { rows, total, page, limit };
  });
}

export async function getAllHallTicketsForUser(query = {}, user) {
  const filters = {};
  if (query.examinationSessionId) {
    filters.examinationSessionId = query.examinationSessionId;
  }
  const academicYearId =
    query.academicYearId ||
    getAcademicYearId() ||
    (user && user.academicYearId ? Number(user.academicYearId) : undefined);
  if (academicYearId) filters.academicYearId = academicYearId;
  if (query.studentId) filters.studentId = query.studentId;

  return getAllHallTickets(filters, { page: query.page, limit: query.limit });
}

// -- Bulk print PDF --

function resolveBulkPrintPublishedFilter(hallTicketStatus) {
  if (!hallTicketStatus) return undefined;
  const values = Array.isArray(hallTicketStatus)
    ? hallTicketStatus
    : [hallTicketStatus];
  const normalized = new Set(
    values.map((v) => String(v).trim().toLowerCase()).filter(Boolean),
  );
  const wantsGenerated = normalized.has("generated");
  const wantsPublished = normalized.has("published");
  if (wantsPublished && !wantsGenerated) return true;
  if (wantsGenerated && !wantsPublished) return false;
  return undefined;
}

function compareBulkPrintTickets(a, b) {
  const courseCmp = String(a.courseName || "").localeCompare(
    String(b.courseName || ""),
    undefined,
    { sensitivity: "base" },
  );
  if (courseCmp !== 0) return courseCmp;

  const termA = a.term != null ? Number(a.term) : Number.MAX_SAFE_INTEGER;
  const termB = b.term != null ? Number(b.term) : Number.MAX_SAFE_INTEGER;
  if (termA !== termB) return termA - termB;

  const rollCmp = String(a.rollNumber || "").localeCompare(
    String(b.rollNumber || ""),
    undefined,
    { numeric: true, sensitivity: "base" },
  );
  if (rollCmp !== 0) return rollCmp;

  return Number(a.studentId || 0) - Number(b.studentId || 0);
}

export async function bulkPrintHallTickets(examinationSessionId, filters = {}) {
  const numericSessionId = Number(examinationSessionId);
  const examinationSession =
    await studentHallTicketRepository.findExaminationSessionById(numericSessionId);
  if (!examinationSession) {
    const error = new Error("Examination Session not found");
    error.statusCode = 404;
    throw error;
  }

  const hallTicketIsPublished = resolveBulkPrintPublishedFilter(
    filters.hallTicketStatus,
  );

  const cohortRows =
    await studentHallTicketRepository.getStudentsByExaminationSessionId(
      numericSessionId,
      {
        selections: filters.selections,
        status: filters.status,
        search: filters.search,
        courseId: filters.courseId,
        sessionId: filters.sessionId,
        term: filters.term,
        ...(filters.studentIds && filters.studentIds.length > 0
          ? { studentId: filters.studentIds }
          : {}),
        purpose: HALL_TICKET_STUDENT_QUERY_PURPOSE.LIST,
        requireHallTicket: true,
        onlyActiveEnrolled: true,
        ...(hallTicketIsPublished !== undefined ? { hallTicketIsPublished } : {}),
      },
    );

  const seenStudentIds = new Set();
  const pickedEntries = [];
  for (const raw of cohortRows || []) {
    const student = raw.student;
    if (!student || seenStudentIds.has(Number(student.studentId))) continue;
    seenStudentIds.add(Number(student.studentId));

    const hallTicket =
      student.hallTickets && student.hallTickets.length > 0
        ? student.hallTickets[0]
        : null;
    if (!hallTicket || hallTicket.isBlocked) continue;

    if (hallTicketIsPublished === true && !hallTicket.isPublished) continue;
    if (hallTicketIsPublished === false && hallTicket.isPublished) continue;

    const eligibilityRecords = student.examinationSessionStudents;
    const eligibilityRecord =
      eligibilityRecords && eligibilityRecords.length > 0
        ? eligibilityRecords[0]
        : null;
    const rollInfo = resolveStudentExamRollNumber(
      student,
      eligibilityRecord,
      hallTicket,
    );
    if (!rollInfo.hasRollNumber) continue;

    const dbStatus = eligibilityRecord
      ? eligibilityRecord.status
      : ELIGIBILITY_STATUS.REVIEW;
    if (dbStatus === ELIGIBILITY_STATUS.BLOCKED) continue;

    pickedEntries.push({
      studentId: Number(student.studentId),
      hallTicketId: Number(hallTicket.id),
      eligibilityRecord,
      resolvedTerm:
        raw.classSectionTerm?.term ??
        student.studentClassSectionTerm?.term ??
        null,
      resolvedSessionId: raw.mapperSessionId ?? student.sessionId ?? null,
    });
  }

  if (pickedEntries.length === 0) {
    const error = new Error(
      "No generated hall tickets found matching the given criteria.",
    );
    error.statusCode = 404;
    throw error;
  }

  const entryByTicketId = new Map();
  const ticketIds = [];
  for (const entry of pickedEntries) {
    entryByTicketId.set(entry.hallTicketId, entry);
    ticketIds.push(entry.hallTicketId);
  }

  const flattenedTickets = await sequelize.transaction(async (transaction) => {
    const tickets = await studentHallTicketRepository.getHallTicketsByIds(
      ticketIds,
      transaction,
    );
    if (!tickets.length) return [];

    const schedulesByCohortKey = new Map();
    const ticketContexts = [];
    const allStudentIds = [];
    const allScheduleIdSet = new Set();

    const canUseExplicitStudentMappings =
      typeof studentHallTicketRepository.getMappedScheduleIdsByStudentsInSession ===
        "function" &&
      typeof studentHallTicketRepository.getSchedulesByIdsWithSubjects ===
        "function";

    const ticketStudentIds = tickets.map((t) => Number(t.studentId)).filter(Boolean);
    const explicitMappedResult = canUseExplicitStudentMappings
      ? await studentHallTicketRepository.getMappedScheduleIdsByStudentsInSession(
          numericSessionId,
          ticketStudentIds,
          transaction,
        )
      : { hasMappings: false, scheduleIdsByStudentId: new Map() };

    let explicitScheduleById = new Map();
    if (explicitMappedResult?.hasMappings) {
      const unionMappedIds = [];
      for (const sid of ticketStudentIds) {
        const set = explicitMappedResult.scheduleIdsByStudentId.get(sid);
        if (!set) continue;
        for (const schedId of set) {
          if (!allScheduleIdSet.has(schedId)) {
            allScheduleIdSet.add(schedId);
            unionMappedIds.push(schedId);
          }
        }
      }
      if (unionMappedIds.length > 0) {
        const fetched =
          await studentHallTicketRepository.getSchedulesByIdsWithSubjects(
            unionMappedIds,
            {
              examinationSessionId: numericSessionId,
              requireExamDate: true,
              transaction,
            },
          );
        for (const sched of fetched || []) {
          if (sched.examScheduleId != null) {
            explicitScheduleById.set(Number(sched.examScheduleId), sched);
          }
        }
      }
    }

    for (const ticket of tickets) {
      const entry = entryByTicketId.get(Number(ticket.id)) || null;
      const student = ticket.student;
      const studentId = Number(ticket.studentId);
      allStudentIds.push(studentId);

      const resolvedTerm =
        entry?.resolvedTerm ??
        (student?.studentClassSectionTerm
          ? student.studentClassSectionTerm.term
          : null);
      const courseId = student?.courseId ?? null;
      const sessionId = entry?.resolvedSessionId ?? student?.sessionId ?? null;
      const batchId = student
        ? student.studyBatchId ||
          student.batchId ||
          (student.studyBatch ? student.studyBatch.batchId : null) ||
          (student.batch ? student.batch.batchId : null) ||
          null
        : null;

      let schedules = [];
      if (explicitMappedResult?.hasMappings) {
        const mappedSet = explicitMappedResult.scheduleIdsByStudentId.get(studentId);
        if (mappedSet) {
          for (const schedId of mappedSet) {
            const sched = explicitScheduleById.get(schedId);
            if (sched) schedules.push(sched);
          }
          schedules.sort((a, b) => {
            const da = a.examDate || "";
            const db = b.examDate || "";
            if (da !== db) return String(da).localeCompare(String(db));
            return Number(a.examScheduleId) - Number(b.examScheduleId);
          });
        }
      } else if (resolvedTerm != null && courseId != null && sessionId != null) {
        const cohortKey = `${courseId}:${sessionId}:${resolvedTerm}:${batchId ?? ""}`;
        if (!schedulesByCohortKey.has(cohortKey)) {
          const fetched =
            await studentHallTicketRepository.getSchedulesWithSubjectsForExaminationSession(
              ticket.examinationSessionId,
              { courseId, sessionId, term: resolvedTerm, batchId },
              transaction,
            );
          schedulesByCohortKey.set(cohortKey, fetched || []);
        }
        schedules = schedulesByCohortKey.get(cohortKey);
        for (const schedule of schedules) {
          if (schedule.examScheduleId != null) {
            allScheduleIdSet.add(Number(schedule.examScheduleId));
          }
        }
      }

      ticketContexts.push({
        ticket,
        schedules,
        resolvedTerm,
        eligibilityRecord: entry?.eligibilityRecord || null,
      });
    }

    const allScheduleIds = Array.from(allScheduleIdSet);
    const [mappedByStudent, seatingByStudent] = await Promise.all([
      studentHallTicketRepository.getMappedExamScheduleIdsByStudents(
        allStudentIds,
        allScheduleIds,
        transaction,
      ),
      studentHallTicketRepository.getStudentRoomSeatingDetailsByStudents(
        allStudentIds,
        allScheduleIds,
        transaction,
      ),
    ]);

    const mapped = [];
    for (const ctx of ticketContexts) {
      const sid = Number(ctx.ticket.studentId);
      const mappedIds = mappedByStudent.get(sid) || [];
      const seatingMap = seatingByStudent.get(sid) || new Map();
      mapped.push(
        flattenHallTicketDetail(
          ctx.ticket,
          ctx.schedules,
          mappedIds,
          seatingMap,
          ctx.resolvedTerm,
          ctx.eligibilityRecord,
        ),
      );
    }

    mapped.sort(compareBulkPrintTickets);
    return mapped;
  });

  if (flattenedTickets.length === 0) {
    const error = new Error(
      "No generated hall tickets found matching the given criteria.",
    );
    error.statusCode = 404;
    throw error;
  }

  const { pdfBuffer, count } =
    await hallTicketPdfService.generateBulkHallTicketsPdf(flattenedTickets);

  return {
    pdfBuffer,
    count,
    examinationSessionId: numericSessionId,
    sessionName: examinationSession.sessionName || null,
  };
}
