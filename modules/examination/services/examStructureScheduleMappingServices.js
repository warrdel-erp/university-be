import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { scoped } from "../../../utility/scoped.js";
import * as examStructureScheduleRepository from "../repository/examStructureScheduleMappingRepository.js";
import * as examinationSessionRepository from "../repository/examinationSessionRepository.js";
import * as examinationSessionStudentSubjectRepository from "../repository/examinationSessionStudentSubjectRepository.js";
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
import {
  EXAM_SCHEDULE_STATUS,
  EXAM_SCHEDULE_ACTIVE_STATUSES,
  EXAM_SCHEDULE_INACTIVE_STATUSES,
} from "../../../constant.js";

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
  if (!examDetail.examinationSessionSlotId) {
    return { durationMinutes: null };
  }

  const slot = await scoped(model.examinationSessionSlotModel).findOne({
    where: {
      examinationSessionSlotId: Number(examDetail.examinationSessionSlotId),
    },
    attributes: ["startTime", "endTime", "durationMinutes", "examinationSessionId"],
    raw: true,
    transaction: options.transaction,
  });
  if (!slot) {
    return { durationMinutes: null };
  }

  if (!examDetail.examTime && slot.startTime) {
    examDetail.examTime = slot.startTime;
  }
  if (!examDetail.examinationSessionId && slot.examinationSessionId) {
    examDetail.examinationSessionId = slot.examinationSessionId;
  }

  let durationMinutes =
    slot.durationMinutes != null && Number(slot.durationMinutes) > 0
      ? Number(slot.durationMinutes)
      : null;
  if (durationMinutes == null && slot.startTime && slot.endTime) {
    const range = getTimeSlotRange({
      startTime: slot.startTime,
      endTime: slot.endTime,
    });
    if (range) {
      durationMinutes = range.endMinutes - range.startMinutes;
    }
  }

  return { durationMinutes };
}

async function findPlanMappings(where, options = {}) {
  const scopedMapping = scoped(model.assessmentPlanSubjectMappingModel);
  const query = {
    where,
    attributes: [
      "assessmentPlanSubjectMappingId",
      "assessmentPlanId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "subjectId",
    ],
    raw: true,
    transaction: options.transaction,
  };
  if (typeof scopedMapping.findAll === "function") {
    return scopedMapping.findAll(query);
  }
  const single = await scopedMapping.findOne(query);
  return single ? [single] : [];
}

async function findComponentForPlans(planIds, examSetupTypeId, options = {}) {
  if (!planIds.length) return null;
  const scopedComponent = scoped(model.assessmentPlanComponentModel);
  const query = {
    where: {
      assessmentPlanId: planIds.length === 1 ? planIds[0] : { [Op.in]: planIds },
      examSetupTypeId,
    },
    attributes: [
      "assessmentPlanComponentId",
      "assessmentPlanId",
      "duration",
      "weightagePercentage",
    ],
    raw: true,
    transaction: options.transaction,
  };
  if (typeof scopedComponent.findAll === "function") {
    const rows = await scopedComponent.findAll(query);
    if (!rows || !rows.length) return null;
    return (
      rows.find((c) => c.duration != null && Number(c.duration) > 0) || rows[0]
    );
  }
  return scopedComponent.findOne(query);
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
  // Prefer explicit assessmentPlanSubjectMappingId if already available
  if (examDetail.assessmentPlanSubjectMappingId) {
    const directMappings = await findPlanMappings(
      {
        assessmentPlanSubjectMappingId: Number(
          examDetail.assessmentPlanSubjectMappingId,
        ),
      },
      options,
    );
    const directPlanIds = [
      ...new Set(
        directMappings
          .map((m) => (m.assessmentPlanId != null ? Number(m.assessmentPlanId) : null))
          .filter(Boolean),
      ),
    ];
    if (directPlanIds.length > 0) {
      component = await findComponentForPlans(
        directPlanIds,
        examSetupTypeId,
        options,
      );
    }
  }

  // Otherwise resolve via batchId + curriculumSubjectTermMappingId (or subjectId)
  if (!component) {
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
      const planMappings = await findPlanMappings(mappingWhere, options);
      const planIds = [
        ...new Set(
          planMappings
            .map((m) => (m.assessmentPlanId != null ? Number(m.assessmentPlanId) : null))
            .filter(Boolean),
        ),
      ];

      if (planIds.length > 0) {
        component = await findComponentForPlans(
          planIds,
          examSetupTypeId,
          options,
        );
      }

      if (!examDetail.assessmentPlanSubjectMappingId && planMappings.length > 0) {
        const matchedMapping =
          (component?.assessmentPlanId != null &&
            planMappings.find(
              (m) => Number(m.assessmentPlanId) === Number(component.assessmentPlanId),
            )) ||
          planMappings[0];
        if (matchedMapping?.assessmentPlanSubjectMappingId) {
          examDetail.assessmentPlanSubjectMappingId = Number(
            matchedMapping.assessmentPlanSubjectMappingId,
          );
        }
      }
    }
  }

  // Fallback: If not found by mapping, try directly by examSetupTypeId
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

  const componentDuration =
    component.duration != null && Number(component.duration) > 0
      ? Number(component.duration)
      : null;
  const slotDuration =
    options.slotDurationMinutes != null && Number(options.slotDurationMinutes) > 0
      ? Number(options.slotDurationMinutes)
      : null;
  const fallbackDuration =
    options.fallbackDuration != null && Number(options.fallbackDuration) > 0
      ? Number(options.fallbackDuration)
      : null;
  const resolvedDuration = componentDuration ?? slotDuration ?? fallbackDuration;

  if (resolvedDuration == null) {
    const err = new Error(
      "Duration is not configured in the assessment plan component.",
    );
    err.statusCode = 400;
    throw err;
  }

  // 3. Copy duration and maximumMarks as snapshot values
  examDetail.duration = String(resolvedDuration);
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
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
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
        where: {
          subjectId: { [Op.in]: [...new Set(subjectIds)] },
          scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
        },
        attributes: [
          "examScheduleId",
          "subjectId",
          "term",
          "batchId",
          "curriculumSubjectTermMappingId",
          "assessmentPlanSubjectMappingId",
          "examDate",
          "examTime",
          "duration",
          "type",
          "scheduledStatus",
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
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
        examDate: { [Op.ne]: null },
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
      const err = new Error(
        "An exam schedule is already scheduled for this subject.",
      );
      err.statusCode = 400;
      throw err;
    }
  }
}

function createScheduleStatusError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const ALLOWED_STATUS_TRANSITIONS = {
  [EXAM_SCHEDULE_STATUS.UNSCHEDULED]: new Set([
    EXAM_SCHEDULE_STATUS.SCHEDULED,
    EXAM_SCHEDULE_STATUS.CANCEL,
  ]),
  [EXAM_SCHEDULE_STATUS.SCHEDULED]: new Set([
    EXAM_SCHEDULE_STATUS.START,
    EXAM_SCHEDULE_STATUS.END,
    EXAM_SCHEDULE_STATUS.CANCEL,
    EXAM_SCHEDULE_STATUS.UNSCHEDULED,
  ]),
  [EXAM_SCHEDULE_STATUS.START]: new Set([
    EXAM_SCHEDULE_STATUS.END,
    EXAM_SCHEDULE_STATUS.CANCEL,
  ]),
  [EXAM_SCHEDULE_STATUS.END]: new Set([]),
  [EXAM_SCHEDULE_STATUS.CANCEL]: new Set([
    EXAM_SCHEDULE_STATUS.SCHEDULED,
    EXAM_SCHEDULE_STATUS.UNSCHEDULED,
  ]),
};

async function validateStatusTransitionAndEffects({
  existing,
  targetStatus,
  effectiveDate,
  effectiveTime,
  effectiveSlotId,
  transaction,
}) {
  const currentStatus =
    existing.scheduledStatus ||
    (existing.examDate ? EXAM_SCHEDULE_STATUS.SCHEDULED : EXAM_SCHEDULE_STATUS.UNSCHEDULED);

  if (targetStatus === currentStatus) {
    return {};
  }

  const allowedTargets = ALLOWED_STATUS_TRANSITIONS[currentStatus];
  if (!allowedTargets || !allowedTargets.has(targetStatus)) {
    throw createScheduleStatusError(
      `Invalid scheduled_status transition from '${currentStatus}' to '${targetStatus}'.`,
      400,
    );
  }

  const id = Number(existing.examScheduleId);

  if (targetStatus === EXAM_SCHEDULE_STATUS.SCHEDULED) {
    if (!effectiveDate || !effectiveTime || !effectiveSlotId) {
      throw createScheduleStatusError(
        "examDate, examTime, and examinationSessionSlotId are required to set status to 'scheduled'.",
        400,
      );
    }
    return {};
  }

  if (
    targetStatus === EXAM_SCHEDULE_STATUS.START ||
    targetStatus === EXAM_SCHEDULE_STATUS.END
  ) {
    if (!effectiveDate || !effectiveTime || !effectiveSlotId) {
      throw createScheduleStatusError(
        `Cannot mark exam schedule as '${targetStatus}' before date, time, and slot are assigned.`,
        400,
      );
    }
    return {};
  }

  if (targetStatus === EXAM_SCHEDULE_STATUS.CANCEL) {
    const hasOps =
      await examStructureScheduleRepository.hasOperationalActivityForSchedule(
        id,
        { transaction },
      );
    if (hasOps) {
      throw createScheduleStatusError(
        "Cannot cancel exam schedule because attendance or answer sheet evaluation has already been recorded.",
        400,
      );
    }
    await examStructureScheduleRepository.clearRoomsAndSeatsForSchedule(id, {
      transaction,
    });
    return { published: false };
  }

  if (targetStatus === EXAM_SCHEDULE_STATUS.UNSCHEDULED) {
    const hasOps =
      await examStructureScheduleRepository.hasOperationalActivityForSchedule(
        id,
        { transaction },
      );
    if (hasOps) {
      throw createScheduleStatusError(
        "Cannot reset exam schedule to 'unscheduled' because attendance or answer sheet evaluation has already been recorded.",
        400,
      );
    }
    const [roomCount, seatCount] = await Promise.all([
      examStructureScheduleRepository.countRoomAssignmentsByExamScheduleId(id, {
        transaction,
      }),
      examStructureScheduleRepository.countAllocatedSeatsByExamScheduleId(id, {
        transaction,
      }),
    ]);
    if (roomCount > 0 || seatCount > 0) {
      throw createScheduleStatusError(
        "Cannot reset exam schedule to 'unscheduled' until room allocations and seats are removed.",
        400,
      );
    }
    return {
      examDate: null,
      examTime: null,
      examinationSessionSlotId: null,
      published: false,
    };
  }

  return {};
}

export async function addExamSchedule(examDetail, createdBy, updatedBy) {
  return withAuditEvent(AUDIT_EVENTS.EXAM_SCHEDULE_CREATE, async ({ transaction }) => {
    examDetail.createdBy = createdBy;
    examDetail.updatedBy = updatedBy;

    if (examDetail.examScheduleId) {
      const preExisting =
        await examStructureScheduleRepository.findScopedExamScheduleById(
          Number(examDetail.examScheduleId),
          { transaction },
        );
      if (!preExisting) {
        throw createScheduleStatusError("Exam schedule not found", 404);
      }
      if (
        preExisting.scheduledStatus &&
        !EXAM_SCHEDULE_INACTIVE_STATUSES.includes(preExisting.scheduledStatus)
      ) {
        throw createScheduleStatusError(
          "An exam schedule is already scheduled for this subject.",
          400,
        );
      }
      examDetail.subjectId = examDetail.subjectId || preExisting.subjectId;
      examDetail.batchId = examDetail.batchId ?? preExisting.batchId;
      examDetail.curriculumSubjectTermMappingId =
        examDetail.curriculumSubjectTermMappingId ??
        preExisting.curriculumSubjectTermMappingId;
      examDetail.assessmentPlanSubjectMappingId =
        examDetail.assessmentPlanSubjectMappingId ??
        preExisting.assessmentPlanSubjectMappingId;
      examDetail.term = examDetail.term ?? preExisting.term;
      examDetail.examinationSessionId =
        examDetail.examinationSessionId ?? preExisting.examinationSessionId;
      examDetail.type = examDetail.type || preExisting.type || "Theory";
    }

    // Do NOT accept duration from frontend — always resolve from assessment plan
    delete examDetail.duration;

    // Set examSetupTypeTermId to null explicitly
    examDetail.examSetupTypeTermId = null;

    await resolveBatchAndCurriculumSubjectTerm(examDetail, { transaction });
    const slotDetails = await resolveSlotDetails(examDetail, { transaction });

    // Resolve duration and maximumMarks from assessment plan (with slot duration fallback)
    await resolveDurationFromAssessmentPlan(examDetail, {
      transaction,
      slotDurationMinutes: slotDetails.durationMinutes,
    });

    delete examDetail.semesterId;

    await assertNoSlotTimeOverlap(examDetail, examDetail.examScheduleId || null, { transaction });
    await assertNoStudentExamTimeConflict(examDetail, examDetail.examScheduleId || null);
    await assertUniqueExamScheduleMapping(examDetail, examDetail.examScheduleId || null);

    const payload = {
      ...(examDetail.examScheduleId
        ? { examScheduleId: Number(examDetail.examScheduleId) }
        : {}),
      subjectId: Number(examDetail.subjectId),
      batchId: examDetail.batchId ? Number(examDetail.batchId) : null,
      curriculumSubjectTermMappingId: examDetail.curriculumSubjectTermMappingId
        ? Number(examDetail.curriculumSubjectTermMappingId)
        : null,
      assessmentPlanSubjectMappingId: examDetail.assessmentPlanSubjectMappingId
        ? Number(examDetail.assessmentPlanSubjectMappingId)
        : null,
      term: examDetail.term != null ? Number(examDetail.term) : null,
      examDate: examDetail.examDate,
      examTime: examDetail.examTime,
      type: examDetail.type || "Theory",
      duration: examDetail.duration,
      maximumMarks: examDetail.maximumMarks || null,
      examinationSessionSlotId: examDetail.examinationSessionSlotId
        ? Number(examDetail.examinationSessionSlotId)
        : null,
      examinationSessionId: examDetail.examinationSessionId
        ? Number(examDetail.examinationSessionId)
        : null,
      scheduledStatus: EXAM_SCHEDULE_STATUS.SCHEDULED,
      createdBy: examDetail.createdBy,
      updatedBy: examDetail.updatedBy,
    };

    const savedSchedule = await examStructureScheduleRepository.addExamSchedule(
      payload,
      { transaction },
    );

    if (
      payload.examinationSessionId &&
      typeof examinationSessionStudentSubjectRepository.syncStudentSubjectsForSession ===
        "function"
    ) {
      await examinationSessionStudentSubjectRepository.syncStudentSubjectsForSession(
        payload.examinationSessionId,
        { transaction, userId: updatedBy ?? createdBy ?? null },
      );
    }

    return savedSchedule;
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
      throw createScheduleStatusError("Exam schedule not found", 404);
    }

    const currentStatus =
      existing.scheduledStatus ||
      (existing.examDate
        ? EXAM_SCHEDULE_STATUS.SCHEDULED
        : EXAM_SCHEDULE_STATUS.UNSCHEDULED);

    if (currentStatus === EXAM_SCHEDULE_STATUS.END) {
      throw createScheduleStatusError(
        "Cannot update exam schedule because it has already ended.",
        400,
      );
    }

    const requestedStatus = examDetail.scheduledStatus;
    if (
      currentStatus === EXAM_SCHEDULE_STATUS.CANCEL &&
      requestedStatus !== EXAM_SCHEDULE_STATUS.SCHEDULED &&
      requestedStatus !== EXAM_SCHEDULE_STATUS.UNSCHEDULED
    ) {
      throw createScheduleStatusError(
        "Cancelled exam schedule cannot be updated unless rescheduling its status to 'scheduled' or 'unscheduled'.",
        400,
      );
    }

    if (
      currentStatus === EXAM_SCHEDULE_STATUS.START &&
      (requestedDate !== undefined ||
        requestedSlotId !== undefined ||
        examDetail.examTime !== undefined ||
        examDetail.subjectId !== undefined ||
        examDetail.batchId !== undefined)
    ) {
      throw createScheduleStatusError(
        "Cannot modify schedule date, slot, or subject while exam is in 'start' status.",
        400,
      );
    }

    if (existing.published && requestedStatus !== EXAM_SCHEDULE_STATUS.CANCEL && requestedStatus !== EXAM_SCHEDULE_STATUS.START && requestedStatus !== EXAM_SCHEDULE_STATUS.END) {
      throw createScheduleStatusError(
        "Cannot edit exam schedule because it is already published.",
        400,
      );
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
        throw createScheduleStatusError(
          "Cannot change exam date or slot until room allocation is removed and all allocated seats are deleted.",
          400,
        );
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
    if (!examDetail.assessmentPlanSubjectMappingId && existing.assessmentPlanSubjectMappingId) {
      examDetail.assessmentPlanSubjectMappingId = existing.assessmentPlanSubjectMappingId;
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
    const slotDetails = await resolveSlotDetails(examDetail, { transaction });
    await resolveDurationFromAssessmentPlan(examDetail, {
      transaction,
      slotDurationMinutes: slotDetails.durationMinutes,
      fallbackDuration: existing.duration ?? null,
    });

    delete examDetail.semesterId;

    let targetStatus = requestedStatus || currentStatus;
    if (
      !requestedStatus &&
      currentStatus === EXAM_SCHEDULE_STATUS.UNSCHEDULED &&
      examDetail.examDate &&
      examDetail.examTime &&
      examDetail.examinationSessionSlotId
    ) {
      targetStatus = EXAM_SCHEDULE_STATUS.SCHEDULED;
    }

    const statusEffects = await validateStatusTransitionAndEffects({
      existing,
      targetStatus,
      effectiveDate: examDetail.examDate,
      effectiveTime: examDetail.examTime,
      effectiveSlotId: examDetail.examinationSessionSlotId,
      transaction,
    });

    if (!EXAM_SCHEDULE_INACTIVE_STATUSES.includes(targetStatus)) {
      await assertNoSlotTimeOverlap(examDetail, id, { transaction });
      await assertNoStudentExamTimeConflict(examDetail, id);
      await assertUniqueExamScheduleMapping(examDetail, id);
    }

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
      ...(examDetail.assessmentPlanSubjectMappingId !== undefined && {
        assessmentPlanSubjectMappingId: examDetail.assessmentPlanSubjectMappingId
          ? Number(examDetail.assessmentPlanSubjectMappingId)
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
      scheduledStatus: targetStatus,
      ...statusEffects,
      updatedBy: examDetail.updatedBy,
    };

    await examStructureScheduleRepository.updateExamSchedule(id, updatePayload, {
      transaction,
    });
  });
}

export async function updateExamScheduleStatus({
  examScheduleId,
  scheduledStatus,
  updatedBy,
}) {
  return withAuditEvent(
    AUDIT_EVENTS.EXAM_SCHEDULE_STATUS_UPDATE,
    async ({ transaction }) => {
      const id = Number(examScheduleId);
      const existing =
        await examStructureScheduleRepository.findScopedExamScheduleById(id, {
          transaction,
        });
      if (!existing) {
        throw createScheduleStatusError("Exam schedule not found", 404);
      }

      const statusEffects = await validateStatusTransitionAndEffects({
        existing,
        targetStatus: scheduledStatus,
        effectiveDate: existing.examDate,
        effectiveTime: existing.examTime,
        effectiveSlotId: existing.examinationSessionSlotId,
        transaction,
      });

      if (scheduledStatus === EXAM_SCHEDULE_STATUS.SCHEDULED) {
        const detail = {
          subjectId: existing.subjectId,
          batchId: existing.batchId,
          curriculumSubjectTermMappingId: existing.curriculumSubjectTermMappingId,
          term: existing.term,
          examinationSessionId: existing.examinationSessionId,
          examinationSessionSlotId: existing.examinationSessionSlotId,
          examDate: existing.examDate,
          examTime: existing.examTime,
          duration: existing.duration,
        };
        await resolveBatchAndCurriculumSubjectTerm(detail, { transaction });
        await assertNoSlotTimeOverlap(detail, id, { transaction });
        await assertNoStudentExamTimeConflict(detail, id);
        await assertUniqueExamScheduleMapping(detail, id);
      }

      const patch = {
        scheduledStatus,
        ...statusEffects,
        updatedBy,
      };

      await examStructureScheduleRepository.updateExamSchedule(id, patch, {
        transaction,
      });

      return examStructureScheduleRepository.findScopedExamScheduleById(id, {
        transaction,
      });
    },
  );
}

export async function deleteExamSchedule(examScheduleId, updatedBy = null) {
  return withAuditEvent(AUDIT_EVENTS.EXAM_SCHEDULE_DELETE, async ({ transaction }) => {
    const id = Number(examScheduleId);

    const existing = await examStructureScheduleRepository.findScopedExamScheduleById(
      id,
      { transaction },
    );
    if (!existing) {
      throw createScheduleStatusError("Exam schedule not found", 404);
    }

    if (
      existing.scheduledStatus === EXAM_SCHEDULE_STATUS.START ||
      existing.scheduledStatus === EXAM_SCHEDULE_STATUS.END
    ) {
      throw createScheduleStatusError(
        `Cannot delete exam schedule because its status is '${existing.scheduledStatus}'.`,
        400,
      );
    }

    const allocatedSeatCount =
      await examStructureScheduleRepository.countAllocatedSeatsByExamScheduleId(
        id,
        { transaction },
      );
    if (allocatedSeatCount > 0) {
      throw createScheduleStatusError(
        "Cannot delete exam schedule because seats have already been allocated.",
        400,
      );
    }

    const roomAssignmentCount =
      await examStructureScheduleRepository.countRoomAssignmentsByExamScheduleId(
        id,
        { transaction },
      );
    if (roomAssignmentCount > 0) {
      throw createScheduleStatusError(
        "Cannot delete exam schedule because room assignment has already been done.",
        400,
      );
    }

    const hasOps =
      await examStructureScheduleRepository.hasOperationalActivityForSchedule(
        id,
        { transaction },
      );
    if (hasOps) {
      throw createScheduleStatusError(
        "Cannot delete exam schedule because attendance or answer sheet evaluation already exists.",
        400,
      );
    }

    const hasLinks =
      await examStructureScheduleRepository.hasTeacherOrQuestionPaperForSchedule(
        id,
        { transaction },
      );
    if (existing.assessmentPlanSubjectMappingId != null || hasLinks) {
      await examStructureScheduleRepository.updateExamSchedule(
        id,
        {
          examDate: null,
          examTime: null,
          examinationSessionSlotId: null,
          published: false,
          scheduledStatus: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
          ...(updatedBy != null ? { updatedBy } : {}),
        },
        { transaction },
      );
      return true;
    }

    if (
      typeof examinationSessionStudentSubjectRepository.deleteMappingsByExamScheduleIds ===
      "function"
    ) {
      await examinationSessionStudentSubjectRepository.deleteMappingsByExamScheduleIds(
        [id],
        { transaction },
      );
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
      examScheduleId: exam.examScheduleId ?? null,
      examinationSessionId: exam.examinationSessionId ?? null,
      subjectId: exam.subjectId,
      subjectName: exam.subjectSchedule?.subjectName,
      subjectCode: exam.subjectSchedule?.subjectCode,
      subjectType: exam.subjectSchedule?.subjectType,
      type: exam.type,
      examDate: exam.examDate,
      examTime: exam.examTime,
      duration: exam.duration,
      scheduledStatus: exam.scheduledStatus || null,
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
