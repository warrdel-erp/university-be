import { v4 as uuidv4 } from "uuid";
import { Op, UniqueConstraintError } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import * as answerSheetQrRepository from "../repository/answerSheetQrRepository.js";
import * as answerSheetAnnotationRepository from "../repository/answerSheetAnnotationRepository.js";
import * as examinationSessionRepository from "../repository/examinationSessionRepository.js";
import * as examinationSessionStudentSubjectRepository from "../repository/examinationSessionStudentSubjectRepository.js";
import sequelize from "../../../database/sequelizeConfig.js";
import { buildTermName } from "../../../utility/courseTerms.js";
import * as s3Helper from "../../../utility/s3Helper.js";
import { resolveSelectionCombinations } from "../../../utility/examScheduleSelection.js";
import { formatDateKey } from "../../../utility/dateFormat.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

const MAX_UNUSED_QR_PER_INSTITUTE = 5000;

function getStudentDisplayName(student) {
  if (!student) return null;
  return [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ").trim() || null;
}

function resolveExamScheduleTerm(examSchedule) {
  if (examSchedule?.term != null) return Number(examSchedule.term);
  return null;
}

function resolveExamScheduleTermType(examSchedule) {
  const termType = examSchedule?.subjectSchedule?.courseInfo?.termType;
  if (termType == null || String(termType).trim() === "") return null;
  return String(termType).trim();
}

function resolveExamTermName(examSchedule) {
  const term = resolveExamScheduleTerm(examSchedule);
  if (term == null) return null;
  const termType = examSchedule?.subjectSchedule?.courseInfo?.termType;
  return buildTermName(termType, term);
}

function buildExamContext(item, options = {}) {
  const { includeStudentIdentity = true } = options;
  const examSchedule = item?.examSchedule;
  const subject = examSchedule?.subjectSchedule;
  const course = subject?.courseInfo;
  const student = item?.student;
  const term = resolveExamScheduleTerm(examSchedule);
  const termType = resolveExamScheduleTermType(examSchedule);

  return {
    ...(includeStudentIdentity
      ? {
        studentDisplayName: getStudentDisplayName(student),
        enrollNumber: student?.enrollNumber || null,
        scholarNumber: student?.scholarNumber || null,
      }
      : {}),
    courseId: course?.courseId ?? null,
    courseName: course?.courseName || null,
    courseCode: course?.courseCode || null,
    subjectName: subject?.subjectName || null,
    subjectCode: subject?.subjectCode || null,
    examType: examSchedule?.type || null,
    examName: null,
    examDate: examSchedule?.examDate || null,
    examTime: examSchedule?.examTime || null,
    maximumMarks:
      examSchedule?.maximumMarks != null
        ? Number(examSchedule.maximumMarks)
        : null,
    term,
    termType,
    sessionId: examSchedule?.sessionId || null,
  };
}

const examScheduleSubjectInclude = [
  {
    model: model.subjectModel,
    as: "subjectSchedule",
    attributes: [],
    required: true,
  },
];

function intersectExamScheduleIds(scheduleIds, examScheduleId) {
  if (!examScheduleId || !examScheduleId.length) {
    return scheduleIds;
  }

  const allowed = new Set();
  for (const id of examScheduleId) {
    allowed.add(Number(id));
  }

  const filtered = [];
  for (const scheduleId of scheduleIds) {
    if (allowed.has(Number(scheduleId))) {
      filtered.push(scheduleId);
    }
  }

  return filtered;
}

async function resolveExamScheduleIdsFromSelections(
  examinationSessionId,
  selections,
) {
  const combinations = await resolveSelectionCombinations(selections);
  if (!combinations.length) {
    return [];
  }

  const selectionOr = [];
  for (const comb of combinations) {
    const clause = {};
    if (comb.batchId != null) clause.batchId = comb.batchId;
    if (comb.courseId != null) clause["$subjectSchedule.course_id$"] = comb.courseId;
    if (comb.terms && comb.terms.length > 0) {
      clause.term = { [Op.in]: comb.terms };
    }
    selectionOr.push(clause);
  }

  if (!selectionOr.length) {
    return [];
  }

  const rows = await answerSheetQrRepository.findExamScheduleIdsByWhere(
    {
      examinationSessionId: Number(examinationSessionId),
      [Op.or]: selectionOr,
    },
    { include: examScheduleSubjectInclude },
  );

  const examScheduleIds = [];
  for (const row of rows) {
    examScheduleIds.push(row.examScheduleId);
  }

  return examScheduleIds;
}

async function resolveMappedListExamScheduleIds(
  examinationSessionId,
  { selections, examScheduleId },
) {
  if (selections && selections.length > 0) {
    const scheduleIds = await resolveExamScheduleIdsFromSelections(
      examinationSessionId,
      selections,
    );
    if (!scheduleIds.length) {
      return null;
    }

    const resolved = intersectExamScheduleIds(scheduleIds, examScheduleId);
    return resolved.length ? resolved : null;
  }

  if (examScheduleId && examScheduleId.length > 0) {
    return examScheduleId;
  }

  return undefined;
}

function buildMappedExamScheduleWhere(
  examinationSessionId,
  { examDate, examinationSessionSlotId, examScheduleIds, term, subjectId, selections },
) {
  const where = { examinationSessionId: Number(examinationSessionId) };

  if (examDate) {
    where.examDate = examDate;
  }

  if (examinationSessionSlotId) {
    where.examinationSessionSlotId = Number(examinationSessionSlotId);
  }

  if (examScheduleIds && examScheduleIds.length > 0) {
    where.examScheduleId = { [Op.in]: examScheduleIds };
  }

  if (!selections?.length && term && term.length > 0) {
    where.term = { [Op.in]: term };
  }

  if (subjectId && subjectId.length > 0) {
    where.subjectId = { [Op.in]: subjectId };
  }

  return where;
}

function buildMappedAnswerSheetQrWhere(status) {
  const qrWhere = {
    studentId: { [Op.ne]: null },
    examScheduleId: { [Op.ne]: null },
  };

  if (status === "unassigned") {
    qrWhere.assignedToUser = null;
  } else if (status === "graded") {
    // checked = final submit
    qrWhere.markingStatus = "submit";
  }

  return qrWhere;
}

function buildMappedListFilters({
  examinationSessionId,
  examScheduleId,
  term,
  selections,
  examDate,
  examinationSessionSlotId,
  subjectId,
  search,
  status,
  groupBy,
}) {
  return {
    examinationSessionId,
    examScheduleId: examScheduleId || [],
    term: term || [],
    selections: selections || [],
    examDate: examDate || null,
    examinationSessionSlotId: examinationSessionSlotId || null,
    subjectId: subjectId || [],
    search: search || null,
    status: status || null,
    ...(groupBy ? { groupBy } : {}),
  };
}

function emptyMappedListResponse(filters, page, limit, groupBy) {
  if (groupBy) {
    return {
      data: {
        filters,
        groupBy,
        summary: {
          totalAnswerSheets: 0,
          totalStudents: 0,
          evaluatedCount: 0,
          pendingCount: 0,
          totalGroups: 0,
        },
        groups: [],
        items: [],
      },
      pagination: {
        page,
        limit,
        total: 0,
        totalPages: 0,
      },
    };
  }

  return {
    data: {
      filters,
      items: [],
    },
    pagination: {
      page,
      limit,
      total: 0,
      totalPages: 0,
    },
  };
}

async function resolveMappedListQueryContext({
  examinationSessionId,
  page = 1,
  limit = 20,
  examScheduleId,
  term,
  subjectId,
  search,
  examDate,
  examinationSessionSlotId,
  selections,
  status,
  groupBy,
}) {
  const filters = buildMappedListFilters({
    examinationSessionId,
    examScheduleId,
    term,
    selections,
    examDate,
    examinationSessionSlotId,
    subjectId,
    search,
    status,
    groupBy,
  });

  const resolvedExamScheduleIds = await resolveMappedListExamScheduleIds(
    examinationSessionId,
    { selections, examScheduleId },
  );

  if (resolvedExamScheduleIds === null) {
    return {
      empty: true,
      response: emptyMappedListResponse(filters, page, limit, groupBy),
    };
  }

  return {
    empty: false,
    page,
    limit,
    filters,
    search: search || null,
    examScheduleWhere: buildMappedExamScheduleWhere(examinationSessionId, {
      examDate,
      examinationSessionSlotId,
      examScheduleIds: resolvedExamScheduleIds,
      term,
      subjectId,
      selections,
    }),
    qrWhere: buildMappedAnswerSheetQrWhere(status),
  };
}

export async function generateBulkAnswerSheetQr(count) {
  return withAuditEvent(
    AUDIT_EVENTS.ANSWER_SHEET_QR_BULK_CREATE,
    async ({ transaction }) => {
      if (!Number.isInteger(count) || count <= 0) {
        {
          const err = new Error("Please provide a valid positive integer for count.");
          err.statusCode = 400;
          throw err;
        }
      }

      const unusedCount = await answerSheetQrRepository.countUnusedByInstitute(transaction);

      if (unusedCount + count > MAX_UNUSED_QR_PER_INSTITUTE) {
        {
          const err = new Error(`Cannot generate QR codes. This institute already has ${unusedCount} unused codes. Maximum allowed unused codes is ${MAX_UNUSED_QR_PER_INSTITUTE}.`);
          err.statusCode = 409;
          throw err;
        }
      }

      const requestId = uuidv4();
      const payload = Array.from({ length: count }, () => ({
        qr: uuidv4(),
        requestId,
      }));

      const created = await answerSheetQrRepository.bulkCreateAnswerSheetQr(payload, transaction);

      return {
        requestId,
        createdCount: created.length,
        unusedCountAfterCreation: unusedCount + created.length,
        items: created,
      };
    },
  );
}

export async function mapAnswerSheetQr(qr, studentId, examScheduleId) {
  try {
    return await withAuditEvent(
      AUDIT_EVENTS.ANSWER_SHEET_QR_MAP,
      async ({ transaction }) => {
        const [student, examSchedule] = await Promise.all([
          answerSheetQrRepository.getScopedStudent(studentId, transaction),
          answerSheetQrRepository.getScopedExamSchedule(examScheduleId, transaction),
        ]);

        if (!student) {
          const err = new Error("Student not found in your institute.");
          err.statusCode = 404;
          throw err;
        }
        if (!examSchedule) {
          const err = new Error("Exam schedule not found in your institute.");
          err.statusCode = 404;
          throw err;
        }

        const hasHallTicket = await answerSheetQrRepository.hasStudentHallTicketForExamSession(
          studentId,
          examSchedule.examinationSessionId,
          transaction
        );
        if (!hasHallTicket) {
          {
            const err = new Error("Student does not have a hall ticket for this examination session.");
            err.statusCode = 400;
            throw err;
          }
        }

        if (
          examSchedule.examinationSessionId != null &&
          typeof examinationSessionStudentSubjectRepository.findActiveMappedExamScheduleIdsForStudents ===
            "function"
        ) {
          const mappedRes =
            await examinationSessionStudentSubjectRepository.findActiveMappedExamScheduleIdsForStudents(
              examSchedule.examinationSessionId,
              [studentId],
              { transaction },
            );
          if (mappedRes?.hasSessionMappings) {
            const mappedSet = mappedRes.scheduleIdsByStudentId.get(
              Number(studentId),
            );
            if (!mappedSet || !mappedSet.has(Number(examScheduleId))) {
              const err = new Error(
                "Student is not mapped to this exam schedule in the examination session.",
              );
              err.statusCode = 400;
              throw err;
            }
          }
        }

        const result = await answerSheetQrRepository.mapAnswerSheetQrOnce(
          qr,
          studentId,
          examScheduleId,
          transaction
        );

        if (!result) {
          const err = new Error("QR code not found.");
          err.statusCode = 404;
          throw err;
        }
        if (result.answerSheetAlreadyMapped) {
          {
            const err = new Error("This answer sheet is already mapped");
            err.statusCode = 409;
            throw err;
          }
        }
        if (result.studentExamAlreadyMapped) {
          {
            const err = new Error("This student is already assigned to this exam schedule");
            err.statusCode = 409;
            throw err;
          }
        }

        const { row } = result;
        return {
          id: row.id,
          qr: row.qr,
          requestId: row.requestId ?? null,
          studentId: row.studentId,
          examScheduleId: row.examScheduleId,
          assignedToUser: row.assignedToUser ?? null,
          evaluatedAt: row.evaluatedAt ?? null,
          obtainedMarks: row.obtainedMarks ?? null,
          instituteId: row.instituteId,
          universityId: row.universityId,
        };
      },
    );
  } catch (error) {
    if (error instanceof UniqueConstraintError || error?.name === "SequelizeUniqueConstraintError") {
      const constraintMsg = `${error.parent?.sqlMessage || ""} ${error.message || ""}`;
      const fieldKeys = Object.keys(error.fields || {});
      const isStudentExamPairConflict =
        constraintMsg.includes("uq_answer_sheet_qr_student_exam") ||
        (fieldKeys.some((k) => k === "student_id" || k === "studentId") &&
          fieldKeys.some((k) => k === "exam_schedule_id" || k === "examScheduleId"));
      if (isStudentExamPairConflict) {
        const err = new Error("This student is already assigned to this exam schedule");
        err.statusCode = 409;
        throw err;
      }
    }
    throw error;
  }
}

export async function getAnswerSheetQrDetailById(id) {
  const result = await sequelize.transaction(async (transaction) => {
    const row = await answerSheetQrRepository.getAnswerSheetQrById(id, transaction);

    if (!row) {
      {
        const err = new Error("Answer sheet QR not found.");
        err.statusCode = 404;
        throw err;
      }
    }

    const isMapped = row.studentId !== null && row.examScheduleId !== null;
    const examContext = isMapped
      ? buildExamContext(row, { includeStudentIdentity: false })
      : {
        courseId: null,
        courseName: null,
        courseCode: null,
        subjectName: null,
        subjectCode: null,
        examType: null,
        examName: null,
        examDate: null,
        examTime: null,
        maximumMarks: null,
        term: null,
        termType: null,
        sessionId: null,
      };

    const plainRow = row.get ? row.get({ plain: true }) : row;

    const s3File = plainRow.s3File || null;
    if (s3File?.s3Key) {
      s3File.url = await s3Helper.getDownloadSignedUrl(s3File.s3Key);
    }

    return {
      id: plainRow.id,
      qr: plainRow.qr,
      requestId: plainRow.requestId ?? null,
      studentId: plainRow.studentId,
      examScheduleId: plainRow.examScheduleId,
      assignedToUser: plainRow.assignedToUser ?? null,
      deadlineDate: plainRow.deadlineDate ?? null,
      assignedTeacherName: plainRow.assignedTeacher?.userName || null,
      evaluatedAt: plainRow.evaluatedAt ?? null,
      obtainedMarks: plainRow.obtainedMarks ?? null,
      markingStatus: plainRow.markingStatus ?? "pending",
      fileUploadId: plainRow.fileUploadId ?? null,
      instituteId: plainRow.instituteId,
      universityId: plainRow.universityId,
      isMapped,
      ...examContext,
      s3File,
    };
  });
  return result;
}

export async function getAnswerSheetQrGenerationRequests(page = 1, limit = 10) {
  const offset = (page - 1) * limit;

  const { groupedRows, totalRequests } = await answerSheetQrRepository.getAnswerSheetQrGenerationRequests(
    limit,
    offset
  );

  const data = await Promise.all(
    groupedRows.map(async (request) => {
      const usageRows = await answerSheetQrRepository.getAnswerSheetQrUsageByRequestId(
        request.requestId
      );

      let mappedQrs = 0;
      for (const row of usageRows) {
        if (row.studentId != null || row.examScheduleId != null) {
          mappedQrs++;
        }
      }

      const totalQrs = usageRows.length;
      const unmappedQrs = totalQrs - mappedQrs;

      return {
        requestId: request.requestId,
        totalQrs,
        mappedQrs,
        unmappedQrs,
        generatedAt: request.generatedAt,
      };
    })
  );

  return {
    data,
    paginationData: {
      total: totalRequests,
      page,
      limit,
      totalPages: Math.ceil(totalRequests / limit),
    },
  };
}

export async function getAnswerSheetQrsByRequestId(
  requestId,
  page = 1,
  limit = 20
) {
  const offset = (page - 1) * limit;

  const { count, rows } = await answerSheetQrRepository.getAnswerSheetQrsByRequestId(
    requestId,
    limit,
    offset
  );

  const data = rows.map((item) => {
    const term = resolveExamScheduleTerm(item.examSchedule);
    const termName = resolveExamTermName(item.examSchedule);

    return {
      id: item.id,
      qr: item.qr,
      requestId: item.requestId ?? null,
      studentId: item.studentId,
      examScheduleId: item.examScheduleId,
      assignedToUser: item.assignedToUser ?? null,
      assignedTeacherName: item.assignedTeacher?.userName || null,
      evaluatedAt: item.evaluatedAt ?? null,
      obtainedMarks: item.obtainedMarks ?? null,
      instituteId: item.instituteId,
      universityId: item.universityId,
      isUsed: item.studentId !== null || item.examScheduleId !== null,
      createdAt: item.createdAt,
      studentDisplayName:
        [item.student?.firstName, item.student?.middleName, item.student?.lastName]
          .filter(Boolean)
          .join(" ")
          .trim(),
      enrollNumber: item.student?.enrollNumber || null,
      scholarNumber: item.student?.scholarNumber || null,
      subjectName: item.examSchedule?.subjectSchedule?.subjectName || null,
      subjectCode: item.examSchedule?.subjectSchedule?.subjectCode || null,
      examType: item.examSchedule?.type || null,
      examName: null,
      examDate: item.examSchedule?.examDate || null,
      examTime: item.examSchedule?.examTime || null,
      term,
      termName,
      semesterId: null,
      semesterName: termName,
      sessionId: item.examSchedule?.sessionId || null,
    };
  });

  return {
    data,
    pagination: {
      page,
      limit,
      total: count,
    },
  };
}

export async function assignAnswerSheetsToTeachers(
  assignedToUserId,
  answerSheetQrIds,
  deadlineDate,
  notes,
  createdBy,
) {
  const uniqueAnswerSheetQrIds = [];
  const seenIds = new Set();
  for (const answerSheetQrId of answerSheetQrIds) {
    const id = Number(answerSheetQrId);
    if (seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);
    uniqueAnswerSheetQrIds.push(id);
  }

  return withAuditEvent(
    AUDIT_EVENTS.ANSWER_SHEET_QR_ASSIGN_TEACHERS,
    async ({ transaction }) => {
      const teacher = await answerSheetQrRepository.getScopedUser(
        assignedToUserId,
        transaction
      );
      if (!teacher) {
        {
          const err = new Error(`User not found for userId: ${assignedToUserId}`);
          err.statusCode = 404;
          throw err;
        }
      }

      const answerSheets = await answerSheetQrRepository.getAnswerSheetQrsByIds(
        uniqueAnswerSheetQrIds,
        transaction
      );

      if (answerSheets.length !== uniqueAnswerSheetQrIds.length) {
        {
          const err = new Error("One or more answer sheet QR records were not found.");
          err.statusCode = 404;
          throw err;
        }
      }

      const unmappedIds = [];

      for (const answerSheet of answerSheets) {
        if (!answerSheet.studentId || !answerSheet.examScheduleId) {
          unmappedIds.push(answerSheet.id);
        }
      }

      if (unmappedIds.length > 0) {
        {
          const err = new Error(
            `Answer sheet QR records must be mapped before evaluator assignment: ${unmappedIds.join(", ")}`,
          );
          err.statusCode = 400;
          throw err;
        }
      }

      const assignment = await answerSheetQrRepository.createEvaluationUserAssignment(
        {
          assignedToUserId: Number(assignedToUserId),
          notes: notes || null,
          timestamp: new Date(),
          createdBy,
          updatedBy: createdBy,
        },
        transaction,
      );

      const assignmentId = assignment.assignmentId;

      await answerSheetQrRepository.assignTeacherByAnswerSheetIds(
        uniqueAnswerSheetQrIds,
        assignedToUserId,
        deadlineDate,
        assignmentId,
        transaction
      );
    },
  );
}

export async function getScriptsAssignedToTeacher(
  assignedToUserId,
  page = 1,
  limit = 20,
  examinationSessionId,
  examScheduleId,
  status,
) {
  const teacher = await answerSheetQrRepository.getScopedUser(assignedToUserId);
  if (!teacher) {
    {
      const err = new Error("Teacher user not found in your institute.");
      err.statusCode = 404;
      throw err;
    }
  }

  const offset = (page - 1) * limit;
  const { count, rows } = await answerSheetQrRepository.getScriptsAssignedToTeacher(
    assignedToUserId,
    limit,
    offset,
    examinationSessionId,
    examScheduleId,
    status,
  );

  const items = [];
  const urlJobs = [];

  for (const row of rows) {
    const item = row.get({ plain: true });
    const examContext = buildExamContext(item, { includeStudentIdentity: true });
    const s3File = item.s3File
      ? {
          id: item.s3File.id,
          status: item.s3File.status,
          s3Key: item.s3File.s3Key,
          url: null,
        }
      : null;

    if (s3File && s3File.s3Key) {
      urlJobs.push(
        s3Helper.getDownloadSignedUrl(s3File.s3Key).then((url) => {
          s3File.url = url;
        }),
      );
    }

    items.push({
      id: item.id,
      qr: item.qr,
      requestId: item.requestId ?? null,
      studentId: item.studentId,
      examScheduleId: item.examScheduleId,
      assignedToUser: item.assignedToUser ?? null,
      deadlineDate: item.deadlineDate ?? null,
      assignedTeacherName: item.assignedTeacher?.userName || null,
      assignedTeacherEmail: item.assignedTeacher?.email || null,
      evaluatedAt: item.evaluatedAt ?? null,
      obtainedMarks: item.obtainedMarks ?? null,
      markingStatus: item.markingStatus ?? "pending",
      fileUploadId: item.fileUploadId ?? null,
      s3File,
      ...examContext,
      createdAt: item.createdAt,
    });
  }

  if (urlJobs.length > 0) {
    await Promise.all(urlJobs);
  }

  return {
    data: {
      items,
      teacher: {
        userId: teacher.userId,
        userName: teacher.userName,
        email: teacher.email,
      }
    },
    pagination: {
      page,
      limit,
      total: count,
      totalPages: Math.ceil(count / limit),
    },
  };
}

const MY_ANSWER_SHEET_SKU_LABELS = {
  totalAssigned: "Total Assigned",
  graded: "Graded",
  notChecked: "Not Checked",
  overdue: "Overdue",
  dueToday: "Due Today",
};

function buildSkuResponse(stats) {
  const sku = [];
  for (const key of Object.keys(MY_ANSWER_SHEET_SKU_LABELS)) {
    sku.push({
      key,
      label: MY_ANSWER_SHEET_SKU_LABELS[key],
      value: stats[key] ?? 0,
    });
  }
  return { sku };
}

export async function getMyAnswerSheetSkuStats(
  assignedToUserId,
  examinationSessionId = null,
) {
  const stats = await answerSheetQrRepository.findMyAnswerSheetSkuStats(
    assignedToUserId,
    examinationSessionId,
  );
  return buildSkuResponse(stats);
}

export async function getAnswerSheetSkuStatsByExaminationSession(
  examinationSessionId,
) {
  const stats =
    await answerSheetQrRepository.findAnswerSheetSkuStatsByExaminationSession(
      Number(examinationSessionId),
    );
  return buildSkuResponse(stats);
}

export async function assignObtainedMarksToAnswerSheet(
  answerSheetQrId,
  obtainedMarks,
  assignedToUserId = null,
) {
  return withAuditEvent(
    AUDIT_EVENTS.ANSWER_SHEET_QR_MARKS_ASSIGN,
    async ({ transaction }) => {
      const answerSheet = await answerSheetQrRepository.getAnswerSheetQrById(
        answerSheetQrId,
        transaction,
      );

      if (!answerSheet) {
        const err = new Error("Answer sheet QR not found.");
        err.statusCode = 404;
        throw err;
      }

      if (
        assignedToUserId != null &&
        Number(answerSheet.assignedToUser) !== Number(assignedToUserId)
      ) {
        const err = new Error(
          `Answer sheet ${answerSheetQrId} is not assigned to the current user.`,
        );
        err.statusCode = 403;
        throw err;
      }

      const evaluatedAt = new Date();
      await answerSheetQrRepository.assignMarksByAnswerSheetId(
        answerSheetQrId,
        obtainedMarks,
        evaluatedAt,
        transaction,
      );

      await syncStudentResultItems([answerSheetQrId], transaction);

      return {
        answerSheetQrId,
        evaluatedAt,
        obtained_marks: obtainedMarks,
        markingStatus: "pending",
        updated: true,
      };
    },
  );
}

/**
 * Bulk final-submit answer sheets.
 * Sets markingStatus to "submit". Existing obtained_marks are kept unless an item
 * optionally sends obtained_marks. When assignedToUserId is provided, only that
 * user's sheets are updated.
 */
export async function bulkFinalSubmitObtainedMarks(items, assignedToUserId) {
  const seenIds = new Set();
  const uniqueIds = [];
  const marksById = new Map();

  for (const item of items) {
    const answerSheetQrId =
      typeof item === "number" ? item : Number(item.answerSheetQrId);
    if (seenIds.has(answerSheetQrId)) {
      continue;
    }
    seenIds.add(answerSheetQrId);
    uniqueIds.push(answerSheetQrId);

    if (typeof item === "object" && item.obtained_marks !== undefined) {
      marksById.set(answerSheetQrId, item.obtained_marks);
    }
  }

  return withAuditEvent(
    AUDIT_EVENTS.ANSWER_SHEET_QR_MARKS_FINAL_SUBMIT,
    async ({ transaction }) => {
      const existingCount = await answerSheetQrRepository.countAnswerSheetQrsByIds(
        uniqueIds,
        transaction,
      );
      if (existingCount !== uniqueIds.length) {
        {
          const err = new Error("One or more answer sheet QR records were not found.");
          err.statusCode = 404;
          throw err;
        }
      }

      const evaluatedAt = new Date();
      const idsStatusOnly = [];

      for (const answerSheetQrId of uniqueIds) {
        if (!marksById.has(answerSheetQrId)) {
          idsStatusOnly.push(answerSheetQrId);
          continue;
        }

        const affected =
          await answerSheetQrRepository.finalSubmitWithObtainedMarksById(
            answerSheetQrId,
            marksById.get(answerSheetQrId),
            assignedToUserId,
            evaluatedAt,
            transaction,
          );
        if (affected !== 1) {
          {
            const err = new Error(
              assignedToUserId != null
                ? `Answer sheet ${answerSheetQrId} is not assigned to the current user.`
                : `Answer sheet ${answerSheetQrId} could not be submitted.`,
            );
            err.statusCode = assignedToUserId != null ? 403 : 404;
            throw err;
          }
        }
      }

      if (idsStatusOnly.length > 0) {
        const submittedCount =
          await answerSheetQrRepository.bulkFinalSubmitByIds(
            idsStatusOnly,
            assignedToUserId,
            evaluatedAt,
            transaction,
          );

        if (submittedCount !== idsStatusOnly.length) {
          {
            const err = new Error(
              assignedToUserId != null
                ? "One or more answer sheets are not assigned to the current user."
                : "One or more answer sheet QR records could not be submitted.",
            );
            err.statusCode = assignedToUserId != null ? 403 : 404;
            throw err;
          }
        }
      }

      await syncStudentResultItems(uniqueIds, transaction);
    },
  );
}

async function syncStudentResultItems(uniqueIds, transaction) {
  if (!uniqueIds || !uniqueIds.length) return;

  const sheets = await scoped(model.answerSheetQrModel).findAll({
    where: { id: { [Op.in]: uniqueIds } },
    attributes: [
      "id",
      "studentId",
      "examScheduleId",
      "obtainedMarks",
      "universityId",
      "instituteId",
    ],
    transaction,
  });

  const validSheets = sheets.filter(
    (s) => s.studentId != null && s.examScheduleId != null,
  );
  if (!validSheets.length) return;

  const scheduleIds = [
    ...new Set(validSheets.map((s) => Number(s.examScheduleId))),
  ];
  const schedules = await scoped(model.examScheduleModel).findAll({
    where: { examScheduleId: { [Op.in]: scheduleIds } },
    attributes: [
      "examScheduleId",
      "curriculumSubjectTermMappingId",
      "maximumMarks",
      "examinationSessionId",
      "batchId",
      "subjectId",
      "term",
    ],
    transaction,
  });

  const scheduleMap = new Map();
  const sessionIds = new Set();
  const cstmIds = new Set();
  for (const sched of schedules) {
    scheduleMap.set(Number(sched.examScheduleId), sched);
    if (sched.examinationSessionId) sessionIds.add(Number(sched.examinationSessionId));
    if (sched.curriculumSubjectTermMappingId) {
      cstmIds.add(Number(sched.curriculumSubjectTermMappingId));
    }
  }

  // Fallback: If any schedule lacks curriculumSubjectTermMappingId, try resolving via batch and subject
  const missingCstmSchedules = schedules.filter(
    (s) => !s.curriculumSubjectTermMappingId && s.subjectId && s.batchId,
  );
  if (missingCstmSchedules.length > 0) {
    const batchIds = [...new Set(missingCstmSchedules.map((s) => Number(s.batchId)))];
    const batchMappings = await scoped(model.curriculumBatchMappingModel).findAll({
      where: { batchId: { [Op.in]: batchIds } },
      attributes: ["batchId", "curriculumId"],
      transaction,
    });
    const curriculumByBatch = new Map();
    for (const bm of batchMappings) {
      if (bm.batchId && bm.curriculumId) {
        curriculumByBatch.set(Number(bm.batchId), Number(bm.curriculumId));
      }
    }

    const curriculumIds = [...new Set(curriculumByBatch.values())];
    const subjectIds = [...new Set(missingCstmSchedules.map((s) => Number(s.subjectId)))];

    if (curriculumIds.length > 0 && subjectIds.length > 0) {
      const cstmMappings = await scoped(model.curriculumSubjectTermMappingModel).findAll({
        where: {
          curriculumId: { [Op.in]: curriculumIds },
          subjectId: { [Op.in]: subjectIds },
        },
        attributes: [
          "curriculumSubjectTermMappingId",
          "curriculumId",
          "subjectId",
          "term",
        ],
        transaction,
      });

      const cstmByCurrSubj = new Map();
      for (const m of cstmMappings) {
        cstmByCurrSubj.set(
          `${Number(m.curriculumId)}_${Number(m.subjectId)}_${Number(m.term)}`,
          Number(m.curriculumSubjectTermMappingId),
        );
        if (!cstmByCurrSubj.has(`${Number(m.curriculumId)}_${Number(m.subjectId)}`)) {
          cstmByCurrSubj.set(
            `${Number(m.curriculumId)}_${Number(m.subjectId)}`,
            Number(m.curriculumSubjectTermMappingId),
          );
        }
      }

      for (const sched of missingCstmSchedules) {
        const currId = curriculumByBatch.get(Number(sched.batchId));
        if (currId) {
          const resolvedCstmId =
            (sched.term
              ? cstmByCurrSubj.get(`${currId}_${Number(sched.subjectId)}_${Number(sched.term)}`)
              : null) ||
            cstmByCurrSubj.get(`${currId}_${Number(sched.subjectId)}`);
          if (resolvedCstmId) {
            sched.curriculumSubjectTermMappingId = resolvedCstmId;
            cstmIds.add(resolvedCstmId);
          }
        }
      }
    }
  }

  const sessions = await scoped(model.examinationSessionModel).findAll({
    where: { examinationSessionId: { [Op.in]: [...sessionIds] } },
    attributes: ["examinationSessionId", "assessmentTypeId"],
    transaction,
  });
  const sessionMap = new Map();
  const assessmentTypeIds = new Set();
  for (const sess of sessions) {
    sessionMap.set(Number(sess.examinationSessionId), sess);
    if (sess.assessmentTypeId) assessmentTypeIds.add(Number(sess.assessmentTypeId));
  }

  const planMappings = await scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where: {
      curriculumSubjectTermMappingId: { [Op.in]: [...cstmIds] },
    },
    attributes: [
      "curriculumSubjectTermMappingId",
      "assessmentPlanId",
      "batchId",
      "subjectId",
    ],
    transaction,
  });
  const planIdByCstm = new Map();
  const planIds = new Set();
  for (const pm of planMappings) {
    if (pm.curriculumSubjectTermMappingId && pm.assessmentPlanId) {
      planIdByCstm.set(
        Number(pm.curriculumSubjectTermMappingId),
        Number(pm.assessmentPlanId),
      );
      planIds.add(Number(pm.assessmentPlanId));
    }
  }

  const componentWhere = {};
  const orConditions = [];
  if (assessmentTypeIds.size > 0) {
    orConditions.push({ examSetupTypeId: { [Op.in]: [...assessmentTypeIds] } });
  }
  if (planIds.size > 0) {
    orConditions.push({ assessmentPlanId: { [Op.in]: [...planIds] } });
  }
  if (orConditions.length > 0) {
    componentWhere[Op.or] = orConditions;
  }

  const components = await scoped(model.assessmentPlanComponentModel).findAll({
    where: componentWhere,
    attributes: ["assessmentPlanComponentId", "assessmentPlanId", "examSetupTypeId"],
    transaction,
  });
  const componentMap = new Map();
  const componentsByPlan = new Map();
  for (const comp of components) {
    if (comp.assessmentPlanId && comp.examSetupTypeId) {
      componentMap.set(
        `${Number(comp.assessmentPlanId)}_${Number(comp.examSetupTypeId)}`,
        Number(comp.assessmentPlanComponentId),
      );
    }
    if (comp.examSetupTypeId && !componentMap.has(`type_${Number(comp.examSetupTypeId)}`)) {
      componentMap.set(`type_${Number(comp.examSetupTypeId)}`, Number(comp.assessmentPlanComponentId));
    }
    if (comp.assessmentPlanId && !componentsByPlan.has(Number(comp.assessmentPlanId))) {
      componentsByPlan.set(Number(comp.assessmentPlanId), Number(comp.assessmentPlanComponentId));
    }
  }

  for (const sheet of validSheets) {
    const schedule = scheduleMap.get(Number(sheet.examScheduleId));
    if (!schedule || !schedule.curriculumSubjectTermMappingId) continue;

    const session = sessionMap.get(Number(schedule.examinationSessionId));
    const assessmentTypeId = session?.assessmentTypeId
      ? Number(session.assessmentTypeId)
      : null;
    const planId = planIdByCstm.get(
      Number(schedule.curriculumSubjectTermMappingId),
    );

    let assessmentPlanComponentId = null;
    if (planId && assessmentTypeId) {
      assessmentPlanComponentId = componentMap.get(
        `${planId}_${assessmentTypeId}`,
      );
    }
    if (!assessmentPlanComponentId && assessmentTypeId) {
      assessmentPlanComponentId = componentMap.get(`type_${assessmentTypeId}`);
    }
    if (!assessmentPlanComponentId && planId) {
      assessmentPlanComponentId = componentsByPlan.get(planId);
    }

    const examSessionId =
      schedule.examinationSessionId != null
        ? Number(schedule.examinationSessionId)
        : null;

    let existing = null;
    if (assessmentPlanComponentId) {
      existing = await scoped(model.studentResultItemModel).findOne({
        where: {
          studentId: Number(sheet.studentId),
          curriculumSubjectTermMappingId: Number(
            schedule.curriculumSubjectTermMappingId,
          ),
          assessmentPlanComponentId: Number(assessmentPlanComponentId),
          ...(examSessionId != null ? { examinationSessionId: examSessionId } : {}),
        },
        transaction,
      });
    }

    if (!existing && examSessionId == null) {
      existing = await scoped(model.studentResultItemModel).findOne({
        where: {
          studentId: Number(sheet.studentId),
          curriculumSubjectTermMappingId: Number(
            schedule.curriculumSubjectTermMappingId,
          ),
        },
        transaction,
      });
    }

    if (!assessmentPlanComponentId && existing) {
      assessmentPlanComponentId = existing.assessmentPlanComponentId;
    }

    if (!assessmentPlanComponentId) {
      const fallbackComp = await scoped(model.assessmentPlanComponentModel).findOne({
        transaction,
      });
      if (fallbackComp) {
        assessmentPlanComponentId = fallbackComp.assessmentPlanComponentId;
      }
    }

    if (!assessmentPlanComponentId) continue;

    const maxMarks =
      schedule.maximumMarks != null ? Number(schedule.maximumMarks) : 100;
    const obtMarks =
      sheet.obtainedMarks != null ? Number(sheet.obtainedMarks) : 0;

    if (existing) {
      await scoped(model.studentResultItemModel).update(
        {
          maximumMarks: maxMarks,
          obtainedMarks: obtMarks,
          assessmentPlanComponentId: Number(assessmentPlanComponentId),
          updatedAt: new Date(),
        },
        {
          where: { studentResultItemId: existing.studentResultItemId },
          transaction,
          individualHooks: true,
        },
      );
    } else {
      const prevAttemptRow = await scoped(model.studentResultItemModel).findOne({
        where: {
          studentId: Number(sheet.studentId),
          curriculumSubjectTermMappingId: Number(
            schedule.curriculumSubjectTermMappingId,
          ),
          assessmentPlanComponentId: Number(assessmentPlanComponentId),
        },
        attributes: ["attempt"],
        order: [
          ["attempt", "DESC"],
          ["studentResultItemId", "DESC"],
        ],
        raw: true,
        transaction,
      });
      const nextAttempt = prevAttemptRow
        ? Number(prevAttemptRow.attempt || 1) + 1
        : 1;

      await scoped(model.studentResultItemModel).create(
        {
          studentId: Number(sheet.studentId),
          curriculumSubjectTermMappingId: Number(
            schedule.curriculumSubjectTermMappingId,
          ),
          assessmentPlanComponentId: Number(assessmentPlanComponentId),
          examinationSessionId: examSessionId,
          maximumMarks: maxMarks,
          obtainedMarks: obtMarks,
          creditEarned: 0,
          attempt: nextAttempt,
          universityId: sheet.universityId,
          instituteId: sheet.instituteId,
        },
        { transaction },
      );
    }
  }
}

function buildRoomDescriptor(classRoom, seatRow = null) {
  if (!classRoom) return null;
  const floor = classRoom.roomFloor || null;
  const building = floor?.floorBuilding || null;
  return {
    classRoomSectionId: Number(classRoom.classRoomSectionId),
    roomNumber: classRoom.roomNumber || null,
    roomCapacity: classRoom.capacity ?? null,
    examCapacity: classRoom.examCapacity ?? classRoom.capacity ?? null,
    floorName: floor?.name || "",
    buildingName: building?.name || "",
    ...(seatRow
      ? {
          row: seatRow.row ?? null,
          column: seatRow.column ?? null,
        }
      : {}),
  };
}

function buildBundleDescriptor(bundleRow) {
  if (!bundleRow) return null;
  const plain = bundleRow.get ? bundleRow.get({ plain: true }) : bundleRow;
  const room = buildRoomDescriptor(plain.classRoom);
  const slot = plain.examinationSessionSlot || null;
  return {
    examRoomMaterialBundleId: Number(plain.examRoomMaterialBundleId),
    bundleCode: plain.bundleCode || null,
    qrUuid: plain.qrUuid || null,
    status: plain.status || null,
    examDate: formatDateKey(plain.examDate) || null,
    examinationSessionSlotId: plain.examinationSessionSlotId
      ? Number(plain.examinationSessionSlotId)
      : null,
    slot: slot
      ? {
          examinationSessionSlotId: Number(slot.examinationSessionSlotId),
          slotNumber: slot.slotNumber ?? null,
          startTime: slot.startTime ?? null,
          endTime: slot.endTime ?? null,
        }
      : null,
    classRoomSectionId: plain.classRoomSectionId
      ? Number(plain.classRoomSectionId)
      : null,
    roomNumber: room?.roomNumber || null,
    floorName: room?.floorName || "",
    buildingName: room?.buildingName || "",
  };
}

function isSheetEvaluated(sheet) {
  return Boolean(sheet?.evaluatedAt || sheet?.obtainedMarks != null);
}

function matchesMappedSheetSearch(sheet, rawSearch) {
  const q = String(rawSearch || "").trim().toLowerCase();
  if (!q) return true;

  const studentName = getStudentDisplayName(sheet.student) || "";
  const subject = sheet.examSchedule?.subjectSchedule;
  const fields = [
    sheet.qr,
    studentName,
    sheet.student?.enrollNumber,
    sheet.student?.scholarNumber,
    subject?.subjectName,
    subject?.subjectCode,
    sheet.assignedTeacher?.userName,
    sheet.assignedTeacher?.email,
    sheet.room?.roomNumber,
    sheet.room?.buildingName,
    sheet.room?.floorName,
    sheet.bundle?.bundleCode,
    sheet.bundle?.status,
  ];

  return fields.some((val) => val && String(val).toLowerCase().includes(q));
}

function buildGroupSubjectMeta(sheets) {
  const subjectMap = new Map();
  for (const s of sheets) {
    const sub = s.examSchedule?.subjectSchedule;
    if (!sub) continue;
    const key = Number(sub.subjectId || s.examSchedule?.subjectId);
    if (!subjectMap.has(key)) {
      subjectMap.set(key, {
        subjectId: key,
        subjectName: sub.subjectName || null,
        subjectCode: sub.subjectCode || null,
      });
    }
  }
  return Array.from(subjectMap.values());
}

function buildRoomGroupsFromSheets(sheets) {
  const groupMap = new Map();

  for (const sheet of sheets) {
    const roomId = sheet.room?.classRoomSectionId ?? null;
    const key = roomId != null ? `room-${roomId}` : "unassigned-room";

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        id: key,
        groupType: "room",
        classRoomSectionId: roomId,
        roomNumber: sheet.room?.roomNumber ?? "No Room Assigned",
        buildingName: sheet.room?.buildingName ?? "",
        floorName: sheet.room?.floorName ?? "",
        roomCapacity: sheet.room?.roomCapacity ?? null,
        examCapacity: sheet.room?.examCapacity ?? null,
        isUnassigned: roomId == null,
        bundlesMap: new Map(),
        sheets: [],
      });
    }

    const group = groupMap.get(key);
    group.sheets.push(sheet);

    if (sheet.bundle?.examRoomMaterialBundleId) {
      group.bundlesMap.set(sheet.bundle.examRoomMaterialBundleId, {
        examRoomMaterialBundleId: sheet.bundle.examRoomMaterialBundleId,
        bundleCode: sheet.bundle.bundleCode,
        status: sheet.bundle.status,
      });
    }
  }

  const groups = Array.from(groupMap.values()).map((g) => {
    const evaluatedCount = g.sheets.filter(isSheetEvaluated).length;
    const uniqueStudents = new Set(
      g.sheets.map((s) => s.studentId || s.student?.studentId).filter(Boolean),
    );
    return {
      id: g.id,
      groupType: g.groupType,
      classRoomSectionId: g.classRoomSectionId,
      roomNumber: g.roomNumber,
      buildingName: g.buildingName,
      floorName: g.floorName,
      roomCapacity: g.roomCapacity,
      examCapacity: g.examCapacity,
      isUnassigned: g.isUnassigned,
      bundles: Array.from(g.bundlesMap.values()),
      subjects: buildGroupSubjectMeta(g.sheets),
      totalSheets: g.sheets.length,
      evaluatedCount,
      pendingCount: g.sheets.length - evaluatedCount,
      uniqueStudentsCount: uniqueStudents.size,
      sheets: g.sheets,
    };
  });

  groups.sort((a, b) => {
    if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
    return String(a.roomNumber || "").localeCompare(String(b.roomNumber || ""), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });

  return groups;
}

function buildBundleGroupsFromSheets(sheets) {
  const groupMap = new Map();

  for (const sheet of sheets) {
    const bundleId = sheet.bundle?.examRoomMaterialBundleId ?? null;
    const key = bundleId != null ? `bundle-${bundleId}` : "unbundled";

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        id: key,
        groupType: "bundle",
        examRoomMaterialBundleId: bundleId,
        bundleCode: sheet.bundle?.bundleCode ?? "Unbundled Sheets",
        bundleStatus: sheet.bundle?.status ?? null,
        qrUuid: sheet.bundle?.qrUuid ?? null,
        examDate: sheet.bundle?.examDate ?? null,
        slot: sheet.bundle?.slot ?? null,
        classRoomSectionId:
          sheet.bundle?.classRoomSectionId ?? sheet.room?.classRoomSectionId ?? null,
        roomNumber: sheet.bundle?.roomNumber ?? sheet.room?.roomNumber ?? null,
        buildingName: sheet.bundle?.buildingName ?? sheet.room?.buildingName ?? "",
        floorName: sheet.bundle?.floorName ?? sheet.room?.floorName ?? "",
        isUnassigned: bundleId == null,
        sheets: [],
      });
    }

    groupMap.get(key).sheets.push(sheet);
  }

  const groups = Array.from(groupMap.values()).map((g) => {
    const evaluatedCount = g.sheets.filter(isSheetEvaluated).length;
    const uniqueStudents = new Set(
      g.sheets.map((s) => s.studentId || s.student?.studentId).filter(Boolean),
    );
    return {
      id: g.id,
      groupType: g.groupType,
      examRoomMaterialBundleId: g.examRoomMaterialBundleId,
      bundleCode: g.bundleCode,
      bundleStatus: g.bundleStatus,
      qrUuid: g.qrUuid,
      examDate: g.examDate,
      slot: g.slot,
      classRoomSectionId: g.classRoomSectionId,
      roomNumber: g.roomNumber,
      buildingName: g.buildingName,
      floorName: g.floorName,
      isUnassigned: g.isUnassigned,
      subjects: buildGroupSubjectMeta(g.sheets),
      totalSheets: g.sheets.length,
      evaluatedCount,
      pendingCount: g.sheets.length - evaluatedCount,
      uniqueStudentsCount: uniqueStudents.size,
      sheets: g.sheets,
    };
  });

  groups.sort((a, b) => {
    if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
    const dateCmp = String(a.examDate || "").localeCompare(String(b.examDate || ""));
    if (dateCmp !== 0) return dateCmp;
    const slotCmp = Number(a.slot?.slotNumber || 0) - Number(b.slot?.slotNumber || 0);
    if (slotCmp !== 0) return slotCmp;
    return String(a.bundleCode || "").localeCompare(String(b.bundleCode || ""), undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });

  return groups;
}

async function getGroupedMappedAnswerSheets({
  page,
  limit,
  filters,
  examScheduleWhere,
  qrWhere,
  search,
  groupBy,
}) {
  const rows = await answerSheetQrRepository.findAllMappedAnswerSheetsForGrouping(
    qrWhere,
    examScheduleWhere,
  );

  if (!rows.length) {
    return emptyMappedListResponse(filters, page, limit, groupBy);
  }

  const studentIdSet = new Set();
  const examScheduleIdSet = new Set();
  for (const row of rows) {
    if (row.studentId != null) studentIdSet.add(Number(row.studentId));
    if (row.examScheduleId != null) examScheduleIdSet.add(Number(row.examScheduleId));
  }

  const seatRows = await answerSheetQrRepository.findStudentSeatRoomsForSchedules(
    Array.from(studentIdSet),
    Array.from(examScheduleIdSet),
  );

  const roomByStudentSchedule = new Map();
  const classRoomSectionIdSet = new Set();
  for (const seatRow of seatRows) {
    const plain = seatRow.get ? seatRow.get({ plain: true }) : seatRow;
    const rc = plain.roomCapacity;
    if (!rc?.examScheduleId || !rc?.classRoom) continue;
    const key = `${Number(plain.studentId)}_${Number(rc.examScheduleId)}`;
    const roomDesc = buildRoomDescriptor(rc.classRoom, plain);
    roomByStudentSchedule.set(key, roomDesc);
    classRoomSectionIdSet.add(roomDesc.classRoomSectionId);
  }

  const examDateSet = new Set();
  const slotIdSet = new Set();
  for (const row of rows) {
    const sch = row.examSchedule;
    const dateKey = formatDateKey(sch?.examDate);
    if (dateKey) examDateSet.add(dateKey);
    if (sch?.examinationSessionSlotId != null) {
      slotIdSet.add(Number(sch.examinationSessionSlotId));
    }
  }

  const bundleRows =
    await answerSheetQrRepository.findMaterialBundlesForRoomSlots(
      Array.from(classRoomSectionIdSet),
      Array.from(examDateSet),
      Array.from(slotIdSet),
    );

  const bundleByRoomDateSlot = new Map();
  for (const bundleRow of bundleRows) {
    const bundleDesc = buildBundleDescriptor(bundleRow);
    if (
      !bundleDesc?.classRoomSectionId ||
      !bundleDesc?.examDate ||
      !bundleDesc?.examinationSessionSlotId
    ) {
      continue;
    }
    const key = `${bundleDesc.classRoomSectionId}_${bundleDesc.examDate}_${bundleDesc.examinationSessionSlotId}`;
    bundleByRoomDateSlot.set(key, bundleDesc);
  }

  const enrichedItems = [];
  for (const row of rows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    plain.markingStatus = plain.markingStatus ?? "pending";

    const seatKey = `${Number(plain.studentId)}_${Number(plain.examScheduleId)}`;
    const room = roomByStudentSchedule.get(seatKey) || null;

    const sch = plain.examSchedule;
    const dateKey = formatDateKey(sch?.examDate);
    const slotId = sch?.examinationSessionSlotId
      ? Number(sch.examinationSessionSlotId)
      : null;
    const bundle =
      room?.classRoomSectionId && dateKey && slotId
        ? bundleByRoomDateSlot.get(
            `${room.classRoomSectionId}_${dateKey}_${slotId}`,
          ) || null
        : null;

    plain.room = room;
    plain.bundle = bundle;

    if (matchesMappedSheetSearch(plain, search)) {
      enrichedItems.push(plain);
    }
  }

  if (!enrichedItems.length) {
    return emptyMappedListResponse(filters, page, limit, groupBy);
  }

  const allGroups =
    groupBy === "bundle"
      ? buildBundleGroupsFromSheets(enrichedItems)
      : buildRoomGroupsFromSheets(enrichedItems);

  const total = allGroups.length;
  const offset = (page - 1) * limit;
  const pagedGroups = allGroups.slice(offset, offset + limit);

  const urlJobs = [];
  for (const group of pagedGroups) {
    for (const sheet of group.sheets) {
      if (sheet.s3File && sheet.s3File.s3Key) {
        urlJobs.push(
          s3Helper.getDownloadSignedUrl(sheet.s3File.s3Key).then((url) => {
            sheet.s3File.url = url;
          }),
        );
      }
    }
  }
  await Promise.all(urlJobs);

  const evaluatedCount = enrichedItems.filter(isSheetEvaluated).length;
  const uniqueStudents = new Set(
    enrichedItems
      .map((s) => s.studentId || s.student?.studentId)
      .filter(Boolean),
  );

  return {
    data: {
      filters,
      groupBy,
      summary: {
        totalAnswerSheets: enrichedItems.length,
        totalStudents: uniqueStudents.size,
        evaluatedCount,
        pendingCount: enrichedItems.length - evaluatedCount,
        totalGroups: total,
      },
      groups: pagedGroups,
      items: pagedGroups,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 0,
    },
  };
}

export async function getMappedAnswerSheetsByExamSession(params) {
  const context = await resolveMappedListQueryContext(params);
  if (context.empty) {
    return context.response;
  }

  const { page, limit, filters, examScheduleWhere, qrWhere, search } = context;

  if (params.groupBy === "room" || params.groupBy === "bundle") {
    return getGroupedMappedAnswerSheets({
      page,
      limit,
      filters,
      examScheduleWhere,
      qrWhere,
      search,
      groupBy: params.groupBy,
    });
  }

  const offset = (page - 1) * limit;

  const { count, rows } = await answerSheetQrRepository.findAndCountMappedAnswerSheets(
    qrWhere,
    examScheduleWhere,
    limit,
    offset,
    { search },
  );

  const items = [];
  const urlJobs = [];
  for (const row of rows) {
    const plain = row.get({ plain: true });
    plain.markingStatus = plain.markingStatus ?? "pending";
    items.push(plain);
    if (plain.s3File && plain.s3File.s3Key) {
      urlJobs.push(
        s3Helper.getDownloadSignedUrl(plain.s3File.s3Key).then((url) => {
          plain.s3File.url = url;
        }),
      );
    }
  }
  await Promise.all(urlJobs);

  return {
    data: {
      filters,
      items,
    },
    pagination: {
      page,
      limit,
      total: count,
      totalPages: Math.ceil(count / limit) || 0,
    },
  };
}

export async function listEvaluationAssignmentsByExamSession(params) {
  const context = await resolveMappedListQueryContext({
    ...params,
    status: null,
  });
  if (context.empty) {
    return context.response;
  }

  const { page, limit, filters, examScheduleWhere, search } = context;
  const offset = (page - 1) * limit;

  const qrWhere = buildMappedAnswerSheetQrWhere(null);
  qrWhere.assignedToUser = { [Op.ne]: null };
  qrWhere.assignmentId = { [Op.ne]: null };

  const { count, rows } = await answerSheetQrRepository.findAndCountMappedAssignments(
    qrWhere,
    examScheduleWhere,
    limit,
    offset,
    { search },
  );

  const items = [];
  for (const row of rows) {
    const plain = row.get({ plain: true });
    const answerSheets = plain.answerSheetQrs || [];

    const examScheduleById = new Map();
    let total = 0;
    let graded = 0;
    let deadlineDate = null;
    let assignedAt = null;

    for (const sheet of answerSheets) {
      total += 1;

      if (sheet.markingStatus === "submit") {
        graded += 1;
      }

      if (
        sheet.deadlineDate &&
        (!deadlineDate || sheet.deadlineDate > deadlineDate)
      ) {
        deadlineDate = sheet.deadlineDate;
      }

      if (
        sheet.updatedAt &&
        (!assignedAt || sheet.updatedAt < assignedAt)
      ) {
        assignedAt = sheet.updatedAt;
      }

      const scheduleId = sheet.examScheduleId;
      let scheduleGroup = examScheduleById.get(scheduleId);
      if (!scheduleGroup) {
        const schedule = sheet.examSchedule;
        scheduleGroup = {
          examScheduleId: schedule.examScheduleId,
          examDate: schedule.examDate,
          examTime: schedule.examTime,
          term: schedule.term,
          type: schedule.type,
          subjectSchedule: schedule.subjectSchedule
            ? {
                subjectName: schedule.subjectSchedule.subjectName,
                subjectCode: schedule.subjectSchedule.subjectCode,
              }
            : null,
          totalScripts: 0,
          gradedScripts: 0,
        };
        examScheduleById.set(scheduleId, scheduleGroup);
      }

      scheduleGroup.totalScripts += 1;
      if (sheet.markingStatus === "submit") {
        scheduleGroup.gradedScripts += 1;
      }
    }

    const examSchedules = [];
    for (const scheduleGroup of examScheduleById.values()) {
      examSchedules.push({
        examScheduleId: scheduleGroup.examScheduleId,
        examDate: scheduleGroup.examDate,
        examTime: scheduleGroup.examTime,
        term: scheduleGroup.term,
        type: scheduleGroup.type,
        subjectSchedule: scheduleGroup.subjectSchedule,
        totalScripts: scheduleGroup.totalScripts,
        gradedScripts: scheduleGroup.gradedScripts,
        remainingScripts:
          scheduleGroup.totalScripts - scheduleGroup.gradedScripts,
      });
    }

    items.push({
      assignmentId: plain.assignmentId,
      deadlineDate,
      assignedAt,
      totalScripts: total,
      gradedScripts: graded,
      remainingScripts: total - graded,
      assignmentStatus: resolveAssignmentStatus({
        graded,
        totalAssigned: total,
      }),
      examSchedules,
      assignment: {
        assignmentId: plain.assignmentId,
        notes: plain.notes,
        timestamp: plain.timestamp,
        academicYearId: plain.academicYearId,
        createdBy: plain.createdBy,
        createdAt: plain.createdAt,
        updatedAt: plain.updatedAt,
        assignedEvaluator: plain.assignedEvaluator,
      },
    });
  }

  return {
    data: {
      filters: {
        ...filters,
        status: "withEvaluator",
      },
      items,
    },
    pagination: {
      page,
      limit,
      total: count,
      totalPages: Math.ceil(count / limit) || 0,
    },
  };
}

export async function getMySingleAssignedScript(id, assignedToUserId) {
  const row = await answerSheetQrRepository.getMySingleAssignedScript(id, assignedToUserId);
  if (!row) {
    {
      const err = new Error("Assigned script not found");
      err.statusCode = 404;
      throw err;
    }
  }

  const plain = row.get({ plain: true });
  if (plain.s3File && plain.s3File.s3Key) {
    plain.s3File.url = await s3Helper.getDownloadSignedUrl(plain.s3File.s3Key);
  }

  return {
    id: plain.id,
    qr: plain.qr,
    requestId: plain.requestId ?? null,
    examScheduleId: plain.examScheduleId,
    assignedToUser: plain.assignedToUser ?? null,
    deadlineDate: plain.deadlineDate ?? null,
    evaluatedAt: plain.evaluatedAt ?? null,
    obtainedMarks: plain.obtainedMarks ?? null,
    markingStatus: plain.markingStatus ?? "pending",
    fileUploadId: plain.fileUploadId,
    createdAt: plain.createdAt,
    ...buildExamContext(plain, { includeStudentIdentity: false }),
    s3File: plain.s3File ?? null,
  };
}

/**
 * Save or submit annotation JSON for one answer sheet (versioned row).
 * status must be "saved" (repeatable) or "submitted" (final).
 * When assignedToUserId is set, the sheet must belong to that evaluator.
 */
export async function saveAnswerSheetAnnotation({
  answerSheetQrId,
  annotationData,
  status,
  assignedToUserId,
  userId,
}) {
  return withAuditEvent(
    AUDIT_EVENTS.ANSWER_SHEET_ANNOTATION_SAVE,
    async ({ transaction }) => {
      const answerSheet =
        await answerSheetAnnotationRepository.findAnswerSheetWithOriginalPdf(
          answerSheetQrId,
          assignedToUserId,
          transaction,
        );

      if (!answerSheet) {
        const err = new Error(
          assignedToUserId != null
            ? "Assigned answer sheet not found."
            : "Answer sheet QR not found.",
        );
        err.statusCode = 404;
        throw err;
      }

      if (answerSheet.markingStatus === "submit") {
        const err = new Error(
          "Cannot update annotation after final submit.",
        );
        err.statusCode = 400;
        throw err;
      }

      const latestAnnotation =
        await answerSheetAnnotationRepository.getLatestAnnotationByAnswerSheetQrId(
          answerSheet.id,
          transaction,
        );

      if (latestAnnotation?.status === "submitted") {
        const err = new Error(
          "Annotation already submitted. Further changes are not allowed.",
        );
        err.statusCode = 400;
        throw err;
      }

      const latestVersion =
        await answerSheetAnnotationRepository.getLatestVersion(
          answerSheet.id,
          transaction,
        );

      const annotation = await answerSheetAnnotationRepository.createAnnotation(
        {
          answerSheetQrId: answerSheet.id,
          annotationData,
          version: latestVersion + 1,
          status,
          createdBy: userId,
          updatedBy: userId,
        },
        transaction,
      );

      return {
        answerSheetAnnotationId: annotation.answerSheetAnnotationId,
        answerSheetQrId: annotation.answerSheetQrId,
        annotationData: annotation.annotationData,
        version: annotation.version,
        status: annotation.status,
        createdAt: annotation.createdAt,
        updatedAt: annotation.updatedAt,
      };
    },
  );
}

/**
 * Latest annotation JSON + original answer sheet PDF for one QR.
 * When assignedToUserId is set, the sheet must belong to that evaluator.
 */
export async function getAnswerSheetAnnotation(
  answerSheetQrId,
  assignedToUserId,
) {
  const answerSheet =
    await answerSheetAnnotationRepository.findAnswerSheetWithOriginalPdf(
      answerSheetQrId,
      assignedToUserId,
    );

  if (!answerSheet) {
    const err = new Error(
      assignedToUserId != null
        ? "Assigned answer sheet not found."
        : "Answer sheet QR not found.",
    );
    err.statusCode = 404;
    throw err;
  }

  const annotation =
    await answerSheetAnnotationRepository.getLatestAnnotationByAnswerSheetQrId(
      answerSheet.id,
    );

  let originalS3File = null;
  if (answerSheet.s3File) {
    const file = answerSheet.s3File;
    originalS3File = {
      id: file.id,
      status: file.status,
      s3Key: file.s3Key,
      originalName: file.originalName,
      mime: file.mime,
      url: await s3Helper.getDownloadSignedUrl(file.s3Key),
    };
  }

  return {
    answerSheetQrId: answerSheet.id,
    qr: answerSheet.qr,
    markingStatus: answerSheet.markingStatus,
    originalS3File,
    annotation: annotation
      ? {
          answerSheetAnnotationId: annotation.answerSheetAnnotationId,
          annotationData: annotation.annotationData,
          version: annotation.version,
          status: annotation.status,
          createdBy: annotation.createdBy,
          updatedBy: annotation.updatedBy,
          createdAt: annotation.createdAt,
          updatedAt: annotation.updatedAt,
        }
      : null,
  };
}

/**
 * Approved question paper for an answer sheet's exam schedule.
 * When assignedToUserId is set, the sheet must belong to that evaluator.
 */
export async function getApprovedQuestionPaperByAnswerSheetId(
  answerSheetQrId,
  assignedToUserId,
) {
  const answerSheet =
    await answerSheetQrRepository.findAnswerSheetByIdForQuestionPaper(
      answerSheetQrId,
      assignedToUserId,
    );

  if (!answerSheet) {
    {
      const err = new Error(
        assignedToUserId != null
          ? "Assigned answer sheet not found."
          : "Answer sheet QR not found.",
      );
      err.statusCode = 404;
      throw err;
    }
  }

  if (answerSheet.examScheduleId == null) {
    {
      const err = new Error("Answer sheet is not mapped to an exam schedule.");
      err.statusCode = 404;
      throw err;
    }
  }

  const questionPaper =
    await answerSheetQrRepository.findApprovedQuestionPaperByExamScheduleId(
      answerSheet.examScheduleId,
    );

  if (!questionPaper) {
    {
      const err = new Error("Approved question paper not found for this answer sheet.");
      err.statusCode = 404;
      throw err;
    }
  }

  const plain = questionPaper.get({ plain: true });
  if (typeof plain.questionPaper === "string") {
    plain.questionPaper = JSON.parse(plain.questionPaper);
  }

  return plain;
}

function resolveAssignmentStatus(counts) {
  const graded = counts.graded;
  const total = counts.totalAssigned;
  if (graded === total && total > 0) {
    return "completed";
  }
  if (graded > 0) {
    return "inprogress";
  }
  return "pending";
}

export async function getEvaluationAssignmentDetail(assignmentId) {
  const assignment = await answerSheetQrRepository.getEvaluationAssignmentById(
    assignmentId,
  );
  if (!assignment) {
    {
      const err = new Error("Evaluation assignment not found");
      err.statusCode = 404;
      throw err;
    }
  }

  const [stats, answerSheetRows] = await Promise.all([
    answerSheetQrRepository.findAssignmentAnswerSheetStats(assignmentId),
    answerSheetQrRepository.findAnswerSheetsByAssignmentId(assignmentId),
  ]);

  const urlJobs = [];
  const answerSheets = [];
  for (const row of answerSheetRows) {
    const plain = row.get({ plain: true });
    answerSheets.push({
      id: plain.id,
      qr: plain.qr,
      requestId: plain.requestId ?? null,
      examScheduleId: plain.examScheduleId,
      assignedToUser: plain.assignedToUser ?? null,
      assignmentId: plain.assignmentId ?? null,
      deadlineDate: plain.deadlineDate ?? null,
      evaluatedAt: plain.evaluatedAt ?? null,
      obtainedMarks: plain.obtainedMarks ?? null,
      markingStatus: plain.markingStatus ?? "pending",
      fileUploadId: plain.fileUploadId,
      createdAt: plain.createdAt,
      updatedAt: plain.updatedAt,
      assignedTeacher: plain.assignedTeacher ?? null,
      examSchedule: plain.examSchedule ?? null,
      ...buildExamContext(plain, { includeStudentIdentity: false }),
      s3File: plain.s3File ?? null,
    });
    if (plain.s3File && plain.s3File.s3Key) {
      urlJobs.push(
        s3Helper.getDownloadSignedUrl(plain.s3File.s3Key).then((url) => {
          answerSheets[answerSheets.length - 1].s3File.url = url;
        }),
      );
    }
  }
  await Promise.all(urlJobs);

  const assignmentPlain = assignment.get({ plain: true });
  const counts = {
    ...stats,
    remaining: stats.notChecked,
    assignmentStatus: resolveAssignmentStatus(stats),
  };

  return {
    assignment: assignmentPlain,
    counts,
    deadlineDate: stats.deadlineDate,
    answerSheets,
  };
}

export async function getEvaluationAssignmentById(assignmentId) {
  const assignment = await answerSheetQrRepository.getEvaluationAssignmentById(assignmentId);
  if (!assignment) {
    const err = new Error("Assignment not found");
    err.statusCode = 404;
    throw err;
  }

  const stats = await answerSheetQrRepository.findAssignmentAnswerSheetStats(assignmentId);
  const answerSheets = await answerSheetQrRepository.findAnswerSheetsByAssignmentId(assignmentId);

  const plainAnswerSheets = answerSheets.map((row) => row.get({ plain: true }));
  const urlJobs = plainAnswerSheets.map((sheet) => {
    if (sheet.s3File && sheet.s3File.s3Key) {
      return s3Helper.getDownloadSignedUrl(sheet.s3File.s3Key).then((url) => {
        sheet.s3File.url = url;
      });
    }
    return Promise.resolve();
  });
  await Promise.all(urlJobs);

  return {
    assignment: assignment.get({ plain: true }),
    stats,
    answerSheets: plainAnswerSheets,
  };
}

/**
 * Reverse-populate examination sessions for the logged-in evaluator.
 * Shape is association-driven: session → terms + examSchedules → subject → course.
 * examinationSessionTerms are limited to terms present on assigned examSchedules
 * (same courseId / sessionId context as those schedules).
 */
export async function getMyEvaluationExaminationSessions(assignedToUserId) {
  const rows =
    await answerSheetQrRepository.findMyEvaluationExaminationSessions(
      assignedToUserId,
    );

  const items = [];
  for (const row of rows) {
    const plain = row.get({ plain: true });
    const examSchedules = plain.examSchedules || [];
    const scheduleTerms = new Set();

    for (const schedule of examSchedules) {
      const sheets = schedule.answerSheetQrs || [];
      let graded = 0;
      for (const sheet of sheets) {
        if (sheet.markingStatus === "submit") {
          graded += 1;
        }
      }
      schedule.totalAssigned = sheets.length;
      schedule.graded = graded;
      schedule.remaining = sheets.length - graded;
      delete schedule.answerSheetQrs;

      if (schedule.term != null) {
        scheduleTerms.add(Number(schedule.term));
      }
    }

    const examinationSessionTerms = [];
    for (const sessionTerm of plain.examinationSessionTerms || []) {
      if (scheduleTerms.has(Number(sessionTerm.term))) {
        examinationSessionTerms.push(sessionTerm);
      }
    }
    plain.examinationSessionTerms = examinationSessionTerms;

    items.push(plain);
  }

  return { items };
}
