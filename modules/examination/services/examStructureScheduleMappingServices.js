import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { scoped } from "../../../utility/scoped.js";
import * as examStructureScheduleRepository from "../repository/examStructureScheduleMappingRepository.js";
import * as examinationSessionRepository from "../repository/examinationSessionRepository.js";
import {
  getTimeSlotRange,
  minutesToTime,
  doTimeSlotsOverlap,
} from "../../../utility/timeSlot.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import {
  applyCurriculumBatchTermToExamDetail,
} from "../../../modules/academics/services/curriculumBatchTermServices.js";
import {
  buildStudentGroupFromSchedule,
  lookupStudentCount,
} from "../../../utility/studentCount.js";
import { getStudentCountMapByGroups, countStudentsForExamGroup } from "../../../modules/student/services/studentCountServices.js";

const studentListFields = [
  "studentId",
  "name",
  "enrollNumber",
  "scholarNumber",
  "fatherName",
  "email",
  "phoneNumber",
  "mobileNumber",
  "courseName",
  "termName",
];

async function resolveSlotDetails(examDetail, options = {}) {
  if (examDetail.examinationSessionSlotId) {
    const slot = await scoped(model.examinationSessionSlotModel).findOne({
      where: {
        examinationSessionSlotId: Number(examDetail.examinationSessionSlotId),
      },
      attributes: ["startTime", "durationMinutes", "examinationSessionId"],
      raw: true,
      transaction: options.transaction,
    });
    if (slot) {
      if (!examDetail.examTime && slot.startTime) {
        examDetail.examTime = slot.startTime;
      }
      if (!examDetail.examinationSessionId && slot.examinationSessionId) {
        examDetail.examinationSessionId = slot.examinationSessionId;
      }
    }
  }
}

async function resolveDurationFromAssessmentPlan(examDetail, options = {}) {
  if (!examDetail.examinationSessionId) return;

  // 1. Fetch examinationSession → get examSetupTypeId (assessmentTypeId)
  const session =
    await examinationSessionRepository.findExaminationSessionAssessmentTypeById(
      examDetail.examinationSessionId,
      options,
    );

  if (!session) {
    const err = new Error("Examination session not found.");
    err.statusCode = 404;
    throw err;
  }

  if (!session.assessmentTypeId) {
    const err = new Error(
      "Assessment plan is not configured for this examination session.",
    );
    err.statusCode = 400;
    throw err;
  }

  const examSetupTypeId = Number(session.assessmentTypeId);
  let component = null;

  // 2. Fetch assessment plan component via assessmentPlanSubjectMappingModel
  // Using subject batchId + curriculumSubjectTermMappingId
  const mappingWhere = {};
  if (examDetail.batchId) {
    mappingWhere.batchId = Number(examDetail.batchId);
  }
  if (examDetail.curriculumSubjectTermMappingId) {
    mappingWhere.curriculumSubjectTermMappingId = Number(
      examDetail.curriculumSubjectTermMappingId,
    );
  } else if (examDetail.subjectId) {
    mappingWhere.subjectId = Number(examDetail.subjectId);
  }

  if (Object.keys(mappingWhere).length > 0) {
    const planMapping = await scoped(
      model.assessmentPlanSubjectMappingModel,
    ).findOne({
      where: mappingWhere,
      attributes: [
        "assessmentPlanSubjectMappingId",
        "assessmentPlanId",
        "batchId",
        "curriculumSubjectTermMappingId",
        "subjectId",
      ],
      transaction: options.transaction,
    });

    if (planMapping?.assessmentPlanId) {
      component = await scoped(model.assessmentPlanComponentModel).findOne({
        where: {
          assessmentPlanId: Number(planMapping.assessmentPlanId),
          examSetupTypeId,
        },
        attributes: [
          "assessmentPlanComponentId",
          "duration",
          "weightagePercentage",
        ],
        raw: true,
        transaction: options.transaction,
      });
    }
  }

  // Fallback: If not found by batch + CSTM mapping, try directly by examSetupTypeId
  if (!component) {
    component =
      await examinationSessionRepository.findAssessmentPlanComponentDurationBySetupTypeId(
        examSetupTypeId,
        options,
      );
  }

  if (!component) {
    const err = new Error(
      "Assessment plan component not found for this examination session type.",
    );
    err.statusCode = 400;
    throw err;
  }

  if (component.duration == null) {
    const err = new Error(
      "Duration is not configured in the assessment plan component.",
    );
    err.statusCode = 400;
    throw err;
  }

  // 3. Copy duration and maximumMarks as snapshot values
  examDetail.duration = String(component.duration);
  if (
    component.weightagePercentage !== undefined &&
    component.weightagePercentage !== null
  ) {
    examDetail.maximumMarks = Number(component.weightagePercentage);
  }
}

async function assertNoSlotTimeOverlap(
  examDetail,
  excludeExamScheduleId,
  options = {},
) {
  const {
    examinationSessionId,
    examDate,
    examinationSessionSlotId,
    examTime,
    duration,
  } = examDetail;
  if (
    !examinationSessionId ||
    !examDate ||
    !examinationSessionSlotId ||
    !examTime ||
    !duration
  ) {
    return;
  }

  const currentSlotRange = getTimeSlotRange({
    startTime: examTime,
    duration: Number(duration),
  });
  if (!currentSlotRange) return;

  const { startMinutes: examStartMin, endMinutes: examEndMin } =
    currentSlotRange;

  // 1. Fetch current slot and all slots in this session
  const slots = await scoped(model.examinationSessionSlotModel).findAll({
    where: { examinationSessionId: Number(examinationSessionId) },
    order: [["slotNumber", "ASC"]],
    raw: true,
    transaction: options.transaction,
  });

  const currentSlot = slots.find(
    (s) =>
      Number(s.examinationSessionSlotId) === Number(examinationSessionSlotId),
  );
  const currentSlotLabel = currentSlot?.slotNumber
    ? `Slot ${currentSlot.slotNumber}`
    : `this slot`;

  // 2. Fetch all other existing exam schedules on the same examDate for this examinationSession
  const existingSchedules = await scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      examDate,
      ...(excludeExamScheduleId && {
        examScheduleId: { [Op.ne]: Number(excludeExamScheduleId) },
      }),
    },
    include: [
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
      },
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectName"],
      },
    ],
    transaction: options.transaction,
  });

  for (const existing of existingSchedules) {
    // Overlap conflict across DIFFERENT slots on the same date
    if (
      Number(existing.examinationSessionSlotId) !==
      Number(examinationSessionSlotId)
    ) {
      const existingSlot =
        existing.examinationSessionSlot ||
        slots.find(
          (s) =>
            Number(s.examinationSessionSlotId) ===
            Number(existing.examinationSessionSlotId),
        );

      const existingSlotLabel = existingSlot?.slotNumber
        ? `Slot ${existingSlot.slotNumber}`
        : `another slot`;

      const existingStartTime =
        existing.examTime || existingSlot?.startTime;
      const existingDuration =
        existing.duration || existingSlot?.durationMinutes;

      const existingRange = getTimeSlotRange({
        startTime: existingStartTime,
        duration: Number(existingDuration),
      });

      if (!existingRange) continue;

      const { startMinutes: existStartMin, endMinutes: existEndMin } =
        existingRange;

      if (doTimeSlotsOverlap(currentSlotRange, existingRange)) {
        const existingSubject =
          existing.subjectSchedule?.subjectName || "an exam";

        if (examStartMin < existStartMin) {
          const err = new Error(
            `Cannot schedule exam in ${currentSlotLabel}: Exam duration (${duration} mins) ends at ${minutesToTime(examEndMin)} and overlaps with ${existingSlotLabel} (${existingSubject} scheduled at ${minutesToTime(existStartMin)}) on ${examDate}.`,
          );
          err.statusCode = 400;
          throw err;
        } else {
          const err = new Error(
            `Cannot schedule exam in ${currentSlotLabel}: Existing exam (${existingSubject}) in ${existingSlotLabel} on ${examDate} extends until ${minutesToTime(existEndMin)} and overlaps with this slot (starts at ${minutesToTime(examStartMin)}).`,
          );
          err.statusCode = 400;
          throw err;
        }
      }
    }
  }
}

async function resolveBatchAndCurriculumSubjectTerm(examDetail, options = {}) {
  // 1. If curriculumSubjectTermMappingId provided, resolve CSTM details
  if (examDetail.curriculumSubjectTermMappingId) {
    const cstm = await scoped(model.curriculumSubjectTermMappingModel).findOne({
      where: { curriculumSubjectTermMappingId: Number(examDetail.curriculumSubjectTermMappingId) },
      include: [
        {
          model: model.curriculumModel,
          as: "curriculum",
          attributes: ["curriculumId", "courseId"],
        },
      ],
      transaction: options.transaction,
    });

    if (!cstm) {
      const err = new Error(
        `Curriculum Subject Term Mapping (ID: ${Number(examDetail.curriculumSubjectTermMappingId)}) does not exist`,
      );
      err.statusCode = 404;
      throw err;
    }

    examDetail.term = cstm.term;
    examDetail.subjectId = examDetail.subjectId || cstm.subjectId;
    if (cstm.curriculum?.courseId) {
      examDetail.courseId = cstm.curriculum.courseId;
    }
  }

  // 2. If batchId provided, resolve Batch details
  if (examDetail.batchId) {
    const batch = await scoped(model.batchModel).findOne({
      where: { batchId: Number(examDetail.batchId) },
      include: [
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "courseId"],
        },
      ],
      transaction: options.transaction,
    });

    if (!batch) {
      const err = new Error(`Batch (ID: ${Number(examDetail.batchId)}) does not exist`);
      err.statusCode = 404;
      throw err;
    }

    examDetail.sessionId = batch.sessionId;
    if (!examDetail.courseId && batch.session?.courseId) {
      examDetail.courseId = batch.session.courseId;
    }
  }

  // 3. Fallback if legacy curriculumBatchTermMappingId is provided
  if (
    examDetail.curriculumBatchTermMappingId &&
    (!examDetail.batchId || !examDetail.curriculumSubjectTermMappingId)
  ) {
    const context = await applyCurriculumBatchTermToExamDetail(examDetail, options);
    if (!examDetail.batchId && context.batchId) {
      examDetail.batchId = context.batchId;
    }
    if (!examDetail.curriculumSubjectTermMappingId && context.curriculumId && examDetail.subjectId) {
      const cstm = await scoped(model.curriculumSubjectTermMappingModel).findOne({
        where: {
          curriculumId: context.curriculumId,
          term: context.term,
          subjectId: Number(examDetail.subjectId),
        },
        attributes: ["curriculumSubjectTermMappingId"],
        transaction: options.transaction,
      });
      if (cstm) {
        examDetail.curriculumSubjectTermMappingId = cstm.curriculumSubjectTermMappingId;
      }
    }
  }
}

function subjectsToPlain(rows) {
  const subjects = [];
  for (const row of rows) {
    subjects.push(row.get({ plain: true }));
  }
  return subjects;
}

function buildRoomsByScheduleId(rows) {
  const roomsByScheduleId = new Map();

  for (const row of rows) {
    const scheduleId = row.examScheduleId;
    if (!roomsByScheduleId.has(scheduleId)) {
      roomsByScheduleId.set(scheduleId, []);
    }
    roomsByScheduleId.get(scheduleId).push({
      examScheduleRoomCapacityId: row.examScheduleRoomCapacityId,
      classRoomSectionId: row.classRoomSectionId,
      roomNumber: row.classRoom?.roomNumber ?? null,
      capacity: row.capacity,
      columns: row.columns,
      orderKey: row.orderKey,
    });
  }

  return roomsByScheduleId;
}

function attachRoomsToSubjects(subjects, roomsByScheduleId) {
  const result = [];

  for (const subject of subjects) {
    const schedules = [];
    for (const schedule of subject.scheduleSubject ?? []) {
      const rooms = roomsByScheduleId.get(schedule.examScheduleId) ?? [];
      const roomNames = [];
      for (const room of rooms) {
        if (room.roomNumber) {
          roomNames.push(room.roomNumber);
        }
      }
      schedules.push({
        ...schedule,
        isRoomAllocated: rooms.length > 0,
        roomNames,
        rooms,
      });
    }

    const mappings = subject.curriculumTermMappings || [];
    const curriculumTerm =
      mappings.length > 0 && mappings[0].term != null
        ? Number(mappings[0].term)
        : null;

    result.push({
      ...subject,
      term: curriculumTerm,
      scheduleSubject: schedules,
    });
  }

  return result;
}

function collectExamScheduleIds(subjects) {
  const examScheduleIds = [];
  for (const subject of subjects) {
    for (const schedule of subject.scheduleSubject ?? []) {
      if (schedule.examScheduleId) {
        examScheduleIds.push(schedule.examScheduleId);
      }
    }
  }
  return examScheduleIds;
}

function formatStudentList(rows) {
  const studentList = [];
  for (const row of rows) {
    const student = {};
    for (const field of studentListFields) {
      student[field] = row[field] ?? null;
    }
    studentList.push(student);
  }
  return studentList;
}

export async function addExamStructureSchedule(
  examScheduleDetail,
  createdBy,
  updatedBy,
) {
  examScheduleDetail.createdBy = createdBy;
  examScheduleDetail.updatedBy = updatedBy;
  return withAuditEvent(
    AUDIT_EVENTS.EXAM_SCHEDULE_CREATE,
    async ({ transaction }) => {
      return examStructureScheduleRepository.addExamStructureSchedule(
        examScheduleDetail,
        { transaction },
      );
    },
  );
}

export async function getExamStructureSchedule(examSetupTypeId) {
  const schedules =
    await examStructureScheduleRepository.getExamStructureSchedule(
      examSetupTypeId,
    );

  const subjectIds = [];
  for (const row of schedules) {
    for (const subDetail of row.syllabusDetailsExam || []) {
      const subjectId = subDetail.syllabusSubject?.subjectId;
      if (subjectId != null) subjectIds.push(Number(subjectId));
    }
  }

  const examScheduleRows = subjectIds.length
    ? await scoped(model.examScheduleModel).findAll({
        where: { subjectId: { [Op.in]: [...new Set(subjectIds)] } },
        attributes: [
          "examScheduleId",
          "subjectId",
          "term",
          "batchId",
          "curriculumSubjectTermMappingId",
          "examDate",
          "examTime",
          "duration",
          "type",
        ],
        include: [
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            attributes: ["subjectId", "courseId"],
            required: true,
          },
          {
            model: model.batchModel,
            as: "batch",
            attributes: ["batchId", "batch", "sessionId", "status"],
            required: false,
            include: [
              {
                model: model.sessionModel,
                as: "session",
                attributes: ["sessionId", "sessionName"],
                required: false,
              },
            ],
          },
          {
            model: model.curriculumSubjectTermMappingModel,
            as: "curriculumSubjectTermMapping",
            attributes: [
              "curriculumSubjectTermMappingId",
              "curriculumId",
              "term",
              "subjectId",
            ],
            required: false,
          },
        ],
      })
    : [];

  const examsBySubjectTerm = new Map();
  for (const exam of examScheduleRows) {
    const plain = exam.get ? exam.get({ plain: true }) : exam;
    const key = `${plain.subjectId}_${plain.term}`;
    if (!examsBySubjectTerm.has(key)) {
      examsBySubjectTerm.set(key, plain);
    }
  }

  const secondScreenData = [];
  const studentGroups = [];

  for (const row of schedules) {
    const subjects = row.syllabusDetailsExam || [];

    for (const subDetail of subjects) {
      const subjectName = subDetail.syllabusSubject?.subjectName;
      const subjectId = subDetail.syllabusSubject?.subjectId;
      const subjectType = subDetail.subjectType;

      for (const sub of subDetail.syllabusSubject?.subjects || []) {
        const programTerm = subDetail.syllabusSubject?.term ?? null;
        const termName = programTerm != null ? `Term ${programTerm}` : null;

        const teachers = (sub.employeeSubject || []).map((ts) => ({
          teacherSubjectMappingId: ts.teacherSubjectMappingId,
          userId: ts.userId,
          employee: {
            userId: ts.teacherEmployeeData?.userId || null,
            employeeName: ts.teacherEmployeeData?.employeeName || null,
            employeeCode: ts.teacherEmployeeData?.employeeCode || null,
            departmentId: ts.teacherEmployeeData?.departmentId || null,
            employmentType: ts.teacherEmployeeData?.employmentType || null,
          },
        }));

        const exam =
          subjectId != null && programTerm != null
            ? examsBySubjectTerm.get(`${subjectId}_${programTerm}`) || null
            : null;

        if (exam) {
          const group = buildStudentGroupFromSchedule(exam);
          if (group) studentGroups.push(group);
        }

        secondScreenData.push({
          examSetupTypeId: row.examSetupTypeId,
          subjectName,
          subjectId,
          subjectType,
          term: programTerm,
          termName,
          studentCount: 0,
          examScheduleId: exam?.examScheduleId || null,
          examDate: exam?.examDate || null,
          examTime: exam?.examTime || null,
          duration: exam?.duration || null,
          type: exam?.type || null,
          teachers,
          _exam: exam || null,
        });
      }
    }
  }

  const studentCountMap = studentGroups.length
    ? await getStudentCountMapByGroups(studentGroups)
    : new Map();

  for (const row of secondScreenData) {
    if (row._exam) {
      row.studentCount = lookupStudentCount(
        studentCountMap,
        buildStudentGroupFromSchedule(row._exam),
      );
    }
    delete row._exam;
  }

  return secondScreenData;
}

export async function publishExamSchedule(publishExamStructureSchedule) {
  const { examSetupTypeId } = publishExamStructureSchedule;
  const data = { isPublish: true };
  return withAuditEvent(
    AUDIT_EVENTS.EXAM_SCHEDULE_PUBLISH,
    async ({ transaction }) => {
      return await examStructureScheduleRepository.publishExamSchedule(
        examSetupTypeId,
        data,
        { transaction },
      );
    },
  );
}
function getExamSlotMinutes(examTime, duration) {
  const range = getTimeSlotRange({ startTime: examTime, duration });
  if (!range) {
    throw new Error("Invalid exam duration");
  }
  return range;
}

async function assertNoStudentExamTimeConflict(
  examDetail,
  excludeExamScheduleId,
) {
  if (!examDetail.examTime || !examDetail.duration) {
    return;
  }

  const courseId = Number(examDetail.courseId);
  const term = Number(examDetail.term);

  const { startMinutes, endMinutes } = getExamSlotMinutes(
    examDetail.examTime,
    examDetail.duration,
  );

  const conflict =
    await examStructureScheduleRepository.findConflictingExamForStudentCohort({
      examDate: examDetail.examDate,
      startMinutes,
      endMinutes,
      sessionId: examDetail.sessionId,
      batchId: examDetail.batchId,
      courseId,
      term,
      excludeExamScheduleId,
    });

  if (conflict) {
    throw new Error(
      `Cannot schedule exam: ${conflict.subjectSchedule?.subjectName || "Another subject"} is already scheduled at the same time for the same students`,
    );
  }
}

async function assertUniqueExamScheduleMapping(
  examDetail,
  excludeExamScheduleId,
) {
  let examinationSessionId = examDetail.examinationSessionId;
  if (
    !examinationSessionId &&
    examDetail.examSetupTypeId &&
    examDetail.examDate
  ) {
    const examinationSession = await scoped(
      model.examinationSessionModel,
    ).findOne({
      where: {
        assessmentTypeId: Number(examDetail.examSetupTypeId),
        examStartDate: { [Op.lte]: examDetail.examDate },
        examEndDate: { [Op.gte]: examDetail.examDate },
      },
      attributes: ["examinationSessionId"],
    });
    if (examinationSession) {
      examinationSessionId = examinationSession.examinationSessionId;
      examDetail.examinationSessionId = examinationSession.examinationSessionId;
    }
  }

  if (examinationSessionId) {
    const directConflict = await scoped(model.examScheduleModel).findOne({
      where: {
        examinationSessionId: Number(examinationSessionId),
        subjectId: Number(examDetail.subjectId),
        ...(examDetail.batchId && { batchId: Number(examDetail.batchId) }),
        ...(examDetail.curriculumSubjectTermMappingId && {
          curriculumSubjectTermMappingId: Number(
            examDetail.curriculumSubjectTermMappingId,
          ),
        }),
        ...(excludeExamScheduleId && {
          examScheduleId: { [Op.ne]: excludeExamScheduleId },
        }),
      },
      attributes: ["examScheduleId"],
      raw: true,
    });
    if (directConflict) {
      throw new Error(
        "An exam schedule is already scheduled for this subject.",
      );
    }
  }
}

export async function addExamSchedule(examDetail, createdBy, updatedBy) {
  return withAuditEvent(AUDIT_EVENTS.EXAM_SCHEDULE_CREATE, async ({ transaction }) => {
    examDetail.createdBy = createdBy;
    examDetail.updatedBy = updatedBy;

    // Do NOT accept duration from frontend — always resolve from assessment plan
    delete examDetail.duration;

    // Set examSetupTypeTermId to null explicitly
    examDetail.examSetupTypeTermId = null;

    await resolveBatchAndCurriculumSubjectTerm(examDetail, { transaction });
    await resolveSlotDetails(examDetail, { transaction });

    // Resolve duration and maximumMarks from assessment plan
    await resolveDurationFromAssessmentPlan(examDetail, { transaction });

    delete examDetail.semesterId;

    await assertNoSlotTimeOverlap(examDetail, null, { transaction });
    await assertNoStudentExamTimeConflict(examDetail);
    await assertUniqueExamScheduleMapping(examDetail);

    const payload = {
      subjectId: Number(examDetail.subjectId),
      batchId: examDetail.batchId ? Number(examDetail.batchId) : null,
      curriculumSubjectTermMappingId: examDetail.curriculumSubjectTermMappingId
        ? Number(examDetail.curriculumSubjectTermMappingId)
        : null,
      term: examDetail.term != null ? Number(examDetail.term) : null,
      examDate: examDetail.examDate,
      examTime: examDetail.examTime,
      type: examDetail.type,
      duration: examDetail.duration,
      maximumMarks: examDetail.maximumMarks || null,
      examinationSessionSlotId: examDetail.examinationSessionSlotId
        ? Number(examDetail.examinationSessionSlotId)
        : null,
      examinationSessionId: examDetail.examinationSessionId
        ? Number(examDetail.examinationSessionId)
        : null,
      createdBy: examDetail.createdBy,
      updatedBy: examDetail.updatedBy,
    };

    return await examStructureScheduleRepository.addExamSchedule(payload, {
      transaction,
    });
  });
}

export async function updateExamSchedule(
  examScheduleId,
  examDetail,
  updatedBy,
) {
  return withAuditEvent(AUDIT_EVENTS.EXAM_SCHEDULE_UPDATE, async ({ transaction }) => {
    const id = Number(examScheduleId);
    const requestedDate = examDetail.examDate;
    const requestedSlotId = examDetail.examinationSessionSlotId;

    const existing =
      await examStructureScheduleRepository.findScopedExamScheduleById(id, {
        transaction,
      });
    if (!existing) {
      const error = new Error("Exam schedule not found");
      error.statusCode = 404;
      throw error;
    }

    if (existing.published) {
      const error = new Error(
        "Cannot edit exam schedule because it is already published.",
      );
      error.statusCode = 400;
      throw error;
    }

    const isDateChanging =
      requestedDate !== undefined &&
      requestedDate !== null &&
      String(requestedDate) !== String(existing.examDate);
    const isSlotChanging =
      requestedSlotId !== undefined &&
      requestedSlotId !== null &&
      Number(requestedSlotId) !== Number(existing.examinationSessionSlotId);

    if (isDateChanging || isSlotChanging) {
      const roomAssignmentCount =
        await examStructureScheduleRepository.countRoomAssignmentsByExamScheduleId(
          id,
          { transaction },
        );
      const allocatedSeatCount =
        await examStructureScheduleRepository.countAllocatedSeatsByExamScheduleId(
          id,
          { transaction },
        );

      if (roomAssignmentCount > 0 || allocatedSeatCount > 0) {
        const error = new Error(
          "Cannot change exam date or slot until room allocation is removed and all allocated seats are deleted.",
        );
        error.statusCode = 400;
        throw error;
      }
    }

    examDetail.updatedBy = updatedBy;

    if (!examDetail.subjectId && existing.subjectId) {
      examDetail.subjectId = existing.subjectId;
    }
    if (!examDetail.batchId && existing.batchId) {
      examDetail.batchId = existing.batchId;
    }
    if (!examDetail.curriculumSubjectTermMappingId && existing.curriculumSubjectTermMappingId) {
      examDetail.curriculumSubjectTermMappingId = existing.curriculumSubjectTermMappingId;
    }
    if (!examDetail.examinationSessionId && existing.examinationSessionId) {
      examDetail.examinationSessionId = existing.examinationSessionId;
    }
    if (!examDetail.examinationSessionSlotId && existing.examinationSessionSlotId) {
      examDetail.examinationSessionSlotId = existing.examinationSessionSlotId;
    }
    if (!examDetail.examDate && existing.examDate) {
      examDetail.examDate = existing.examDate;
    }
    if (!examDetail.examTime && existing.examTime) {
      examDetail.examTime = existing.examTime;
    }

    // Do NOT accept duration from frontend — always resolve from assessment plan
    delete examDetail.duration;

    await resolveBatchAndCurriculumSubjectTerm(examDetail, { transaction });
    await resolveSlotDetails(examDetail, { transaction });
    await resolveDurationFromAssessmentPlan(examDetail, { transaction });

    delete examDetail.semesterId;

    await assertNoSlotTimeOverlap(examDetail, id, { transaction });
    await assertNoStudentExamTimeConflict(examDetail, id);
    await assertUniqueExamScheduleMapping(examDetail, id);

    const updatePayload = {
      ...(examDetail.subjectId && { subjectId: Number(examDetail.subjectId) }),
      ...(examDetail.batchId !== undefined && {
        batchId: examDetail.batchId ? Number(examDetail.batchId) : null,
      }),
      ...(examDetail.curriculumSubjectTermMappingId !== undefined && {
        curriculumSubjectTermMappingId: examDetail.curriculumSubjectTermMappingId
          ? Number(examDetail.curriculumSubjectTermMappingId)
          : null,
      }),
      ...(examDetail.term !== undefined && {
        term: examDetail.term != null ? Number(examDetail.term) : null,
      }),
      ...(examDetail.examDate && { examDate: examDetail.examDate }),
      ...(examDetail.examTime !== undefined && { examTime: examDetail.examTime }),
      ...(examDetail.type && { type: examDetail.type }),
      duration: examDetail.duration,
      ...(examDetail.maximumMarks !== undefined && { maximumMarks: examDetail.maximumMarks }),
      ...(examDetail.examinationSessionSlotId !== undefined && {
        examinationSessionSlotId: examDetail.examinationSessionSlotId
          ? Number(examDetail.examinationSessionSlotId)
          : null,
      }),
      ...(examDetail.examinationSessionId !== undefined && {
        examinationSessionId: examDetail.examinationSessionId
          ? Number(examDetail.examinationSessionId)
          : null,
      }),
      updatedBy: examDetail.updatedBy,
    };

    await examStructureScheduleRepository.updateExamSchedule(id, updatePayload, {
      transaction,
    });
  });
}

export async function deleteExamSchedule(examScheduleId) {
  return withAuditEvent(AUDIT_EVENTS.EXAM_SCHEDULE_DELETE, async ({ transaction }) => {
    const id = Number(examScheduleId);

    const existing = await examStructureScheduleRepository.findScopedExamScheduleById(
      id,
      { transaction },
    );
    if (!existing) {
      const error = new Error("Exam schedule not found");
      error.statusCode = 404;
      throw error;
    }

    const allocatedSeatCount =
      await examStructureScheduleRepository.countAllocatedSeatsByExamScheduleId(
        id,
        { transaction },
      );
    if (allocatedSeatCount > 0) {
      const error = new Error(
        "Cannot delete exam schedule because seats have already been allocated.",
      );
      error.statusCode = 400;
      throw error;
    }

    const roomAssignmentCount =
      await examStructureScheduleRepository.countRoomAssignmentsByExamScheduleId(
        id,
        { transaction },
      );
    if (roomAssignmentCount > 0) {
      const error = new Error(
        "Cannot delete exam schedule because room assignment has already been done.",
      );
      error.statusCode = 400;
      throw error;
    }

    await examStructureScheduleRepository.deleteExamSchedule(id, { transaction });
    return true;
  });
}

export async function getDetailByExamType(examSetupTypeId) {
  return examStructureScheduleRepository.getDetailByExamType(examSetupTypeId);
}

export async function getExamDetailByStudentId(studentId) {
  const data =
    await examStructureScheduleRepository.getExamDetailByStudentId(studentId);

  if (!data || !data.studentClassSectionTerm) {
    return null;
  }

  const termRow = data.studentClassSectionTerm;
  return {
    studentId: data.studentId,
    studentName: data.firstName,
    term: termRow.term,
    termName: termRow.term != null ? `Term ${termRow.term}` : null,
    classSectionTermId: termRow.classSectionTermId,
    exams: (termRow.examSchedules || []).map((exam) => ({
      subjectId: exam.subjectId,
      subjectName: exam.subjectSchedule?.subjectName,
      subjectCode: exam.subjectSchedule?.subjectCode,
      subjectType: exam.subjectSchedule?.subjectType,
      type: exam.type,
      examDate: exam.examDate,
      examTime: exam.examTime,
      duration: exam.duration,
    })),
  };
}

export async function getExamScheduleById(examScheduleId) {
  return examStructureScheduleRepository.getExamScheduleById(examScheduleId);
}

export async function getSubjectsWithExamSchedule(
  examSetupTypeTermId,
  academicYearId,
  sessionId,
) {
  const termDetail =
    await examStructureScheduleRepository.getExamSetupTypeTermById(
      examSetupTypeTermId,
    );
  if (!termDetail) {
    throw new Error("Exam setup type term not found");
  }

  const courseId = termDetail.courseId;
  const term = termDetail.term;
  const parsedExamSetupTypeTermId = parseInt(examSetupTypeTermId);
  const parsedacademicYearId = academicYearId ? parseInt(academicYearId) : null;
  const parsedSessionId = sessionId ? parseInt(sessionId) : null;

  const subjectRows =
    await examStructureScheduleRepository.findSubjectsWithSchedules(
      courseId,
      parsedacademicYearId,
      term,
      parsedExamSetupTypeTermId,
      parsedSessionId,
    );

  const subjectsRaw = subjectsToPlain(subjectRows);
  const examScheduleIds = collectExamScheduleIds(subjectsRaw);

  const [roomRows, studentCount] = await Promise.all([
    examStructureScheduleRepository.findRoomsByExamScheduleIds(examScheduleIds),
    parsedSessionId != null && parsedacademicYearId != null
      ? countStudentsForExamGroup(
          parsedSessionId,
          courseId,
          term,
          parsedacademicYearId,
        )
      : Promise.resolve(0),
  ]);

  const studentRows =
    await examStructureScheduleRepository.findStudentsForTerm(
      courseId,
      parsedacademicYearId,
      term,
      parsedSessionId,
    );

  const studentList = formatStudentList(studentRows);
  const roomsByScheduleId = buildRoomsByScheduleId(roomRows);
  const subjects = attachRoomsToSubjects(subjectsRaw, roomsByScheduleId);

  return {
    studentCount: studentCount || studentList.length,
    studentList,
    subjects,
  };
}
