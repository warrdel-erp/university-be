import * as teacherExamAssignmentRepository from "../repository/teacherExamAssignmentRepository.js";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { EXAM_SCHEDULE_STATUS } from "../../../constant.js";

async function resolveEmployeeIdFromUserId(userId) {
  const parsedUserId = Number(userId);
  if (!Number.isFinite(parsedUserId) || parsedUserId <= 0) {
    const error = new Error("Valid userId is required");
    error.statusCode = 400;
    throw error;
  }
  const employee = await scoped(model.employeeModel).findOne({
    where: { userId: parsedUserId },
    attributes: ["employeeId", "userId"],
  });
  if (!employee) {
    const error = new Error("Employee not found for the given userId");
    error.statusCode = 404;
    throw error;
  }
  return Number(employee.employeeId);
}

export async function assignExam(data, options = {}) {
  const runner = async (transaction) => {
    const opts = { ...options, transaction };
    const employeeId = await resolveEmployeeIdFromUserId(data.userId);

    const rawScheduleId = data.examScheduleId != null ? Number(data.examScheduleId) : null;
    let examScheduleId = Number.isFinite(rawScheduleId) && rawScheduleId > 0 ? rawScheduleId : null;
    let schedule = null;

    if (examScheduleId) {
      schedule = await scoped(model.examScheduleModel).findByPk(examScheduleId, {
        attributes: ["examScheduleId", "examinationSessionId", "scheduledStatus"],
        transaction: opts.transaction,
      });

      if (!schedule) {
        const error = new Error("Exam schedule not found.");
        error.statusCode = 404;
        throw error;
      }

      if (
        schedule.scheduledStatus === EXAM_SCHEDULE_STATUS.CANCEL ||
        schedule.scheduledStatus === EXAM_SCHEDULE_STATUS.END
      ) {
        const error = new Error(
          `Cannot assign teacher to an exam schedule with status '${schedule.scheduledStatus}'.`,
        );
        error.statusCode = 400;
        throw error;
      }
    } else {
      const sessionId = Number(data.examinationSessionId);
      const subjectId = Number(data.subjectId);
      if (!Number.isFinite(sessionId) || sessionId <= 0 || !Number.isFinite(subjectId) || subjectId <= 0) {
        const error = new Error("Valid examinationSessionId and subjectId are required.");
        error.statusCode = 400;
        throw error;
      }
      const session = await scoped(model.examinationSessionModel).findByPk(sessionId, {
        attributes: ["examinationSessionId"],
        transaction: opts.transaction,
      });
      if (!session) {
        const error = new Error("Examination session not found.");
        error.statusCode = 404;
        throw error;
      }

      const cstmId =
        data.curriculumSubjectTermMappingId != null && Number.isFinite(Number(data.curriculumSubjectTermMappingId))
          ? Number(data.curriculumSubjectTermMappingId)
          : null;
      const batchId =
        data.batchId != null && Number.isFinite(Number(data.batchId))
          ? Number(data.batchId)
          : null;
      const term =
        data.term != null && Number.isFinite(Number(data.term))
          ? Number(data.term)
          : null;
      const subjectComponentMappingId =
        data.subjectComponentMappingId != null && Number.isFinite(Number(data.subjectComponentMappingId))
          ? Number(data.subjectComponentMappingId)
          : null;
      const assessmentPlanSubjectMappingId =
        data.assessmentPlanSubjectMappingId != null && Number.isFinite(Number(data.assessmentPlanSubjectMappingId))
          ? Number(data.assessmentPlanSubjectMappingId)
          : null;

      const placeholderWhere = {
        examinationSessionId: sessionId,
        subjectId,
        ...(cstmId != null ? { curriculumSubjectTermMappingId: cstmId } : {}),
        ...(batchId != null ? { batchId } : {}),
      };

      schedule = await scoped(model.examScheduleModel).findOne({
        where: placeholderWhere,
        attributes: ["examScheduleId", "examinationSessionId", "scheduledStatus"],
        transaction: opts.transaction,
      });

      if (!schedule && batchId != null) {
        schedule = await scoped(model.examScheduleModel).findOne({
          where: {
            examinationSessionId: sessionId,
            subjectId,
            ...(cstmId != null ? { curriculumSubjectTermMappingId: cstmId } : {}),
          },
          attributes: ["examScheduleId", "examinationSessionId", "scheduledStatus"],
          transaction: opts.transaction,
        });
      }

      if (
        schedule &&
        (schedule.scheduledStatus === EXAM_SCHEDULE_STATUS.CANCEL ||
          schedule.scheduledStatus === EXAM_SCHEDULE_STATUS.END)
      ) {
        const error = new Error(
          `Cannot assign teacher to an exam schedule with status '${schedule.scheduledStatus}'.`,
        );
        error.statusCode = 400;
        throw error;
      }

      if (!schedule) {
        schedule = await scoped(model.examScheduleModel).create(
          {
            examinationSessionId: sessionId,
            subjectId,
            batchId,
            term,
            curriculumSubjectTermMappingId: cstmId,
            assessmentPlanSubjectMappingId,
            subjectComponentMappingId,
            type: data.type || "Theory",
            examinationSessionSlotId: null,
            examDate: null,
            examTime: null,
            duration: null,
            scheduledStatus: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
            createdBy: data.createdBy,
            updatedBy: data.updatedBy,
          },
          { transaction: opts.transaction },
        );
      }

      examScheduleId = schedule.examScheduleId;
    }

    const existing = await teacherExamAssignmentRepository.findAssignment({
      examScheduleId,
      employeeId,
    }, opts);
    if (existing) {
      const error = new Error("This teacher is already assigned to the selected exam schedule.");
      error.statusCode = 409;
      throw error;
    }

    return await teacherExamAssignmentRepository.assignExam({
      examScheduleId,
      employeeId,
      deadline: data.deadline,
      createdBy: data.createdBy,
      updatedBy: data.updatedBy,
    }, opts);
  };

  if (options?.transaction) {
    return runner(options.transaction);
  }
  return withAuditEvent(AUDIT_EVENTS.TEACHER_EXAM_ASSIGNMENT_CREATE, async ({ transaction }) => {
    return runner(transaction);
  });
}

export async function getAssignments(filters) {
  const whereClause = {
    ...(filters.examScheduleId && { examScheduleId: filters.examScheduleId }),
  };

  if (filters.userId) {
    const employee = await scoped(model.employeeModel).findOne({
      where: { userId: Number(filters.userId) },
      attributes: ["employeeId"],
    });
    if (!employee) {
      return [];
    }
    whereClause.employeeId = Number(employee.employeeId);
  }

  const results = await teacherExamAssignmentRepository.getAssignments(whereClause);
  return results.map((row) => {
    const plain = row.toJSON ? row.toJSON() : row;
    const sched = plain.examSchedule || {};
    const actualTerm =
      sched.curriculumSubjectTermMapping?.term != null
        ? Number(sched.curriculumSubjectTermMapping.term)
        : (sched.term != null ? Number(sched.term) : null);

    const subjectSchedule = sched.subjectSchedule
      ? {
          ...sched.subjectSchedule,
          term: actualTerm != null ? actualTerm : sched.subjectSchedule.term,
        }
      : null;

    return {
      ...plain,
      duration: sched.duration != null ? Number(sched.duration) : null,
      maximumMarks: sched.maximumMarks != null ? Number(sched.maximumMarks) : null,
      examSchedule: {
        ...sched,
        term: actualTerm,
        subjectSchedule,
      },
    };
  });
}

export async function deleteAssignment(teacherExamAssignmentId, options = {}) {
  if (options?.transaction) {
    return await teacherExamAssignmentRepository.deleteAssignment(teacherExamAssignmentId, options);
  }
  return await withAuditEvent(AUDIT_EVENTS.TEACHER_EXAM_ASSIGNMENT_DELETE, async ({ transaction }) => {
    return await teacherExamAssignmentRepository.deleteAssignment(teacherExamAssignmentId, { ...options, transaction });
  });
}
