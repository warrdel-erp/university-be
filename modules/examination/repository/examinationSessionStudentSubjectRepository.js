import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import {
  EXAM_SCHEDULE_ACTIVE_STATUSES,
  EXAM_SCHEDULE_STATUS,
} from "../../../constant.js";

function resolveTx(options = {}) {
  if (options && typeof options.commit === "function") return options;
  return options?.transaction || undefined;
}

function isModelReady(m, method = "findAll") {
  return Boolean(m && typeof m[method] === "function");
}

/**
 * Load session students, active/unscheduled schedules, session terms, and existing
 * student-subject mappings needed for idempotent sync.
 */
export async function findSessionStudentSubjectContext(
  examinationSessionId,
  options = {},
) {
  const tx = resolveTx(options);
  const sessId = Number(examinationSessionId);
  if (
    !sessId ||
    !isModelReady(model.examinationSessionStudentSubjectModel) ||
    !isModelReady(model.examinationSessionStudentModel) ||
    !isModelReady(model.examScheduleModel) ||
    !isModelReady(model.examinationSessionTermModel)
  ) {
    return null;
  }

  const essWhere = {
    examinationSessionId: sessId,
    isActive: true,
  };
  if (Array.isArray(options.studentIds) && options.studentIds.length > 0) {
    essWhere.studentId = { [Op.in]: options.studentIds.map(Number) };
  }

  const essInclude = [];
  if (isModelReady(model.studentModel, "findByPk")) {
    const studentInclude = {
      model: model.studentModel,
      as: "student",
      required: false,
      attributes: [
        "studentId",
        "universityId",
        "instituteId",
        "courseId",
        "sessionId",
        "batchId",
        "studyBatchId",
        "classSectionTermId",
      ],
      include: [],
    };
    if (isModelReady(model.classSectionTermModel)) {
      const cstInclude = {
        model: model.classSectionTermModel,
        as: "studentClassSectionTerm",
        required: false,
        attributes: ["classSectionTermId", "term", "classSectionsId"],
        include: [],
      };
      if (isModelReady(model.classSectionModel)) {
        cstInclude.include.push({
          model: model.classSectionModel,
          as: "classSection",
          required: false,
          attributes: ["classSectionsId", "batchId", "sessionId", "courseId"],
        });
      }
      studentInclude.include.push(cstInclude);
    }
    essInclude.push(studentInclude);
  }

  const scheduleInclude = [];
  if (isModelReady(model.subjectModel)) {
    scheduleInclude.push({
      model: model.subjectModel,
      as: "subjectSchedule",
      required: false,
      attributes: ["subjectId", "courseId", "subjectType", "subjectCode", "subjectCategory"],
    });
  }
  if (isModelReady(model.curriculumSubjectTermMappingModel)) {
    scheduleInclude.push({
      model: model.curriculumSubjectTermMappingModel,
      as: "curriculumSubjectTermMapping",
      required: false,
      attributes: ["curriculumSubjectTermMappingId", "term", "subjectId"],
    });
  }

  const [sessionStudents, examSchedules, sessionTerms] = await Promise.all([
    scoped(model.examinationSessionStudentModel).findAll({
      where: essWhere,
      attributes: [
        "examinationSessionStudentId",
        "universityId",
        "instituteId",
        "studentId",
        "examinationSessionId",
        "classSectionTermId",
        "examinationSessionTermId",
        "isActive",
        "isAddedAdditionally",
      ],
      include: essInclude,
      transaction: tx,
    }),
    scoped(model.examScheduleModel).findAll({
      where: {
        examinationSessionId: sessId,
        scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.CANCEL },
      },
      attributes: [
        "examScheduleId",
        "universityId",
        "instituteId",
        "examinationSessionId",
        "subjectId",
        "batchId",
        "curriculumSubjectTermMappingId",
        "term",
        "scheduledStatus",
      ],
      include: scheduleInclude,
      transaction: tx,
    }),
    scoped(model.examinationSessionTermModel).findAll({
      where: { examinationSessionId: sessId },
      attributes: [
        "examinationSessionTermId",
        "courseId",
        "sessionId",
        "batchId",
        "term",
        "includeElectives",
      ],
      raw: true,
      transaction: tx,
    }),
  ]);

  const essIds = (sessionStudents || [])
    .map((s) => Number(s.examinationSessionStudentId))
    .filter(Boolean);

  const existingMappings = essIds.length
    ? await scoped(model.examinationSessionStudentSubjectModel).findAll({
        where: { examinationSessionStudentId: { [Op.in]: essIds } },
        attributes: [
          "id",
          "examinationSessionStudentId",
          "examScheduleId",
          "isActive",
        ],
        raw: true,
        transaction: tx,
      })
    : [];

  return {
    sessionStudents: sessionStudents || [],
    examSchedules: examSchedules || [],
    sessionTerms: sessionTerms || [],
    existingMappings: existingMappings || [],
  };
}

/**
 * Resolve per-student assigned elective subjectIds from both curriculum elective
 * assignments and legacy student_elective_subject records.
 */
export async function findElectiveAssignmentsContext(
  studentIds,
  electiveSubjects = [],
  options = {},
) {
  const tx = resolveTx(options);
  const assignedByStudentId = new Map();
  const configuredSubjectIds = new Set();
  const studentsWithElectives = new Set();

  const cleanStudentIds = [
    ...new Set((studentIds || []).map(Number).filter((id) => id > 0)),
  ];
  const cleanSubjectIds = [
    ...new Set(
      (electiveSubjects || [])
        .map((s) => Number(s.subjectId))
        .filter((id) => id > 0),
    ),
  ];

  if (!cleanStudentIds.length || !cleanSubjectIds.length) {
    return {
      assignedByStudentId,
      configuredSubjectIds,
      studentsWithElectives,
    };
  }

  const addAssignment = (studentId, subjectId) => {
    const sid = Number(studentId);
    const subjId = Number(subjectId);
    if (!sid || !subjId) return;
    studentsWithElectives.add(sid);
    configuredSubjectIds.add(subjId);
    let set = assignedByStudentId.get(sid);
    if (!set) {
      set = new Set();
      assignedByStudentId.set(sid, set);
    }
    set.add(subjId);
  };

  if (isModelReady(model.curriculumElectiveAssignmentModel)) {
    const [studentAssignments, poolMappings, subjectAssignments] =
      await Promise.all([
        scoped(model.curriculumElectiveAssignmentModel).findAll({
          where: {
            studentId: { [Op.in]: cleanStudentIds },
            status: "Assigned",
          },
          attributes: ["studentId", "subjectId"],
          raw: true,
          transaction: tx,
        }),
        isModelReady(model.electivePoolSubjectMappingModel)
          ? model.electivePoolSubjectMappingModel.findAll({
              where: { subjectId: { [Op.in]: cleanSubjectIds } },
              attributes: ["subjectId"],
              raw: true,
              transaction: tx,
            })
          : [],
        scoped(model.curriculumElectiveAssignmentModel).findAll({
          where: {
            subjectId: { [Op.in]: cleanSubjectIds },
            status: "Assigned",
          },
          attributes: ["subjectId"],
          group: ["subject_id"],
          raw: true,
          transaction: tx,
        }),
      ]);

    for (const row of studentAssignments || []) {
      addAssignment(row.studentId, row.subjectId);
    }
    for (const row of poolMappings || []) {
      configuredSubjectIds.add(Number(row.subjectId));
    }
    for (const row of subjectAssignments || []) {
      configuredSubjectIds.add(Number(row.subjectId));
    }
  }

  if (
    isModelReady(model.studentElectiveSubjectModel) &&
    isModelReady(model.electiveSubjectModel)
  ) {
    const subjectIdsByCode = new Map();
    for (const s of electiveSubjects || []) {
      const code = String(s.subjectCode || "")
        .trim()
        .toLowerCase();
      if (!code || !s.subjectId) continue;
      const list = subjectIdsByCode.get(code) || [];
      list.push(Number(s.subjectId));
      subjectIdsByCode.set(code, list);
    }

    if (subjectIdsByCode.size > 0) {
      const legacyRows = await scoped(model.studentElectiveSubjectModel).findAll({
        where: { studentId: { [Op.in]: cleanStudentIds } },
        attributes: ["studentId"],
        include: [
          {
            model: model.electiveSubjectModel,
            as: "electiveSubject",
            required: true,
            attributes: ["electiveSubjectCode"],
          },
        ],
        transaction: tx,
      });

      for (const row of legacyRows || []) {
        const code = String(row.electiveSubject?.electiveSubjectCode || "")
          .trim()
          .toLowerCase();
        const matchedSubjectIds = subjectIdsByCode.get(code) || [];
        for (const subjId of matchedSubjectIds) {
          addAssignment(row.studentId, subjId);
        }
      }
    }
  }

  return {
    assignedByStudentId,
    configuredSubjectIds,
    studentsWithElectives,
  };
}

/**
 * Idempotently sync default subject mappings in `examination_session_student_subject`
 * for active regular (`isAddedAdditionally = false`) session students.
 * Preserves existing mappings (including `is_active = false` opt-outs) and never
 * auto-maps additional/backlog students across full-term cohorts.
 */
export async function syncStudentSubjectsForSession(
  examinationSessionId,
  options = {},
) {
  const ctx = await findSessionStudentSubjectContext(
    examinationSessionId,
    options,
  );
  if (
    !ctx ||
    !Array.isArray(ctx.sessionStudents) ||
    !ctx.sessionStudents.length ||
    !Array.isArray(ctx.examSchedules) ||
    !ctx.examSchedules.length
  ) {
    return { createdCount: 0 };
  }

  const estById = new Map();
  for (const est of ctx.sessionTerms || []) {
    if (est?.examinationSessionTermId != null) {
      estById.set(Number(est.examinationSessionTermId), est);
    }
  }

  const existingPairSet = new Set();
  for (const m of ctx.existingMappings || []) {
    existingPairSet.add(
      `${Number(m.examinationSessionStudentId)}_${Number(m.examScheduleId)}`,
    );
  }

  const electiveSubjects = [];
  const electiveSubjectSeen = new Set();
  for (const es of ctx.examSchedules) {
    const subj = es.subjectSchedule;
    const isElective = String(subj?.subjectType || "")
      .toLowerCase()
      .includes("elective");
    if (
      isElective &&
      subj?.subjectId &&
      !electiveSubjectSeen.has(Number(subj.subjectId))
    ) {
      electiveSubjectSeen.add(Number(subj.subjectId));
      electiveSubjects.push(subj);
    }
  }

  const regularStudentIds = [];
  for (const ess of ctx.sessionStudents) {
    if (ess.isAddedAdditionally === true || ess.isActive === false) continue;
    if (ess.studentId != null) regularStudentIds.push(Number(ess.studentId));
  }

  const electiveContext =
    electiveSubjects.length > 0 && regularStudentIds.length > 0
      ? await findElectiveAssignmentsContext(
          regularStudentIds,
          electiveSubjects,
          options,
        )
      : {
          assignedByStudentId: new Map(),
          configuredSubjectIds: new Set(),
          studentsWithElectives: new Set(),
        };

  const actorUserId =
    options.userId != null ? Number(options.userId) : null;
  const recordsToCreate = [];

  for (const ess of ctx.sessionStudents) {
    if (ess.isAddedAdditionally === true || ess.isActive === false) continue;

    const essId = Number(ess.examinationSessionStudentId);
    const sid = Number(ess.studentId);
    if (!essId || !sid) continue;

    const est =
      ess.examinationSessionTermId != null
        ? estById.get(Number(ess.examinationSessionTermId)) || null
        : null;
    const student = ess.student || null;
    const studentTerm =
      est?.term ?? student?.studentClassSectionTerm?.term ?? null;
    const studentBatchId =
      est?.batchId ??
      student?.studyBatchId ??
      student?.batchId ??
      student?.studentClassSectionTerm?.classSection?.batchId ??
      null;
    const studentCourseId =
      est?.courseId ??
      student?.courseId ??
      student?.studentClassSectionTerm?.classSection?.courseId ??
      null;

    if (studentTerm == null && studentBatchId == null) continue;

    for (const es of ctx.examSchedules) {
      const schedId = Number(es.examScheduleId);
      if (!schedId) continue;

      const esTerm =
        es.term ?? es.curriculumSubjectTermMapping?.term ?? null;
      if (studentTerm != null) {
        if (esTerm == null || Number(esTerm) !== Number(studentTerm)) {
          continue;
        }
      }

      if (es.batchId != null && studentBatchId != null) {
        if (Number(es.batchId) !== Number(studentBatchId)) continue;
      }

      const esCourseId = es.subjectSchedule?.courseId ?? null;
      if (esCourseId != null && studentCourseId != null) {
        if (Number(esCourseId) !== Number(studentCourseId)) continue;
      }

      const isElective = String(es.subjectSchedule?.subjectType || "")
        .toLowerCase()
        .includes("elective");
      if (isElective) {
        if (est && est.includeElectives === false) continue;

        const subjId = Number(es.subjectId);
        const isElectiveConfigured =
          electiveContext.configuredSubjectIds.has(subjId) ||
          electiveContext.studentsWithElectives.has(sid);
        if (
          isElectiveConfigured &&
          !electiveContext.assignedByStudentId.get(sid)?.has(subjId)
        ) {
          continue;
        }
      }

      const pairKey = `${essId}_${schedId}`;
      if (existingPairSet.has(pairKey)) continue;
      existingPairSet.add(pairKey);

      const rec = {
        examinationSessionStudentId: essId,
        examScheduleId: schedId,
        isActive: true,
        universityId: ess.universityId ?? es.universityId,
        instituteId: ess.instituteId ?? es.instituteId,
      };
      if (actorUserId != null) {
        rec.createdBy = actorUserId;
        rec.updatedBy = actorUserId;
      }
      recordsToCreate.push(rec);
    }
  }

  if (recordsToCreate.length > 0) {
    await bulkCreateMappings(recordsToCreate, options);
  }

  return { createdCount: recordsToCreate.length };
}

export async function bulkCreateMappings(records, options = {}) {
  if (!records?.length || !isModelReady(model.examinationSessionStudentSubjectModel, "bulkCreate")) {
    return [];
  }
  return scoped(model.examinationSessionStudentSubjectModel).bulkCreate(records, {
    ignoreDuplicates: true,
    transaction: resolveTx(options),
  });
}

/**
 * Determine which examinationSessionIds already use `examination_session_student_subject`.
 */
export async function getMappedSessionIds(
  examinationSessionIds = [],
  options = {},
) {
  const result = new Set();
  const cleanIds = [
    ...new Set((examinationSessionIds || []).map(Number).filter((id) => id > 0)),
  ];
  if (
    !cleanIds.length ||
    !isModelReady(model.examinationSessionStudentSubjectModel) ||
    !isModelReady(model.examinationSessionStudentModel)
  ) {
    return result;
  }

  const rows = await scoped(model.examinationSessionStudentSubjectModel).findAll({
    attributes: [
      [col("examinationSessionStudent.examination_session_id"), "examinationSessionId"],
    ],
    include: [
      {
        model: model.examinationSessionStudentModel,
        as: "examinationSessionStudent",
        required: true,
        attributes: [],
        where: { examinationSessionId: { [Op.in]: cleanIds } },
      },
    ],
    group: ["examinationSessionStudent.examination_session_id"],
    raw: true,
    transaction: resolveTx(options),
  });

  for (const row of rows || []) {
    if (row.examinationSessionId != null) {
      result.add(Number(row.examinationSessionId));
    }
  }
  return result;
}

export async function hasMappingsForExaminationSession(
  examinationSessionId,
  options = {},
) {
  const sessId = Number(examinationSessionId);
  if (!sessId) return false;
  const set = await getMappedSessionIds([sessId], options);
  return set.has(sessId);
}

export async function hasMappingsForExamSchedule(
  examScheduleId,
  examinationSessionId = null,
  options = {},
) {
  if (examinationSessionId != null) {
    const sessHas = await hasMappingsForExaminationSession(
      examinationSessionId,
      options,
    );
    if (sessHas) return true;
  }
  const schedId = Number(examScheduleId);
  if (!schedId || !isModelReady(model.examinationSessionStudentSubjectModel, "count")) {
    return false;
  }
  const count = await scoped(model.examinationSessionStudentSubjectModel).count({
    where: { examScheduleId: schedId },
    transaction: resolveTx(options),
  });
  return Number(count) > 0;
}

/**
 * Count active mapped students per `examScheduleId` (`esss.is_active = 1` AND `ess.is_active = 1`).
 */
export async function countActiveMappedStudentsByExamScheduleIds(
  examScheduleIds = [],
  options = {},
) {
  const counts = new Map();
  const cleanIds = [
    ...new Set((examScheduleIds || []).map(Number).filter((id) => id > 0)),
  ];
  if (
    !cleanIds.length ||
    !isModelReady(model.examinationSessionStudentSubjectModel) ||
    !isModelReady(model.examinationSessionStudentModel)
  ) {
    return counts;
  }

  const rows = await scoped(model.examinationSessionStudentSubjectModel).findAll({
    where: {
      examScheduleId: { [Op.in]: cleanIds },
      isActive: true,
    },
    attributes: [
      "examScheduleId",
      [fn("COUNT", fn("DISTINCT", col("examinationSessionStudent.student_id"))), "studentCount"],
    ],
    include: [
      {
        model: model.examinationSessionStudentModel,
        as: "examinationSessionStudent",
        required: true,
        attributes: [],
        where: { isActive: true },
      },
    ],
    group: ["exam_schedule_id"],
    raw: true,
    transaction: resolveTx(options),
  });

  for (const row of rows || []) {
    counts.set(Number(row.examScheduleId), Number(row.studentCount) || 0);
  }
  return counts;
}

/**
 * Fetch active mapped students for an exam schedule (unpaginated or paginated + searchable).
 */
export async function findActiveMappedStudentsByExamScheduleId(
  examScheduleId,
  options = {},
) {
  const tx = resolveTx(options);
  const schedId = Number(examScheduleId);
  const isPaginated = options.paginated === true;

  if (
    !schedId ||
    !isModelReady(model.studentModel, isPaginated ? "findAndCountAll" : "findAll") ||
    !isModelReady(model.examinationSessionStudentModel) ||
    !isModelReady(model.examinationSessionStudentSubjectModel)
  ) {
    return isPaginated ? { rows: [], totalCount: 0 } : [];
  }

  const studentWhere = {
    ...buildScope(model.studentModel),
  };

  if (options.search && String(options.search).trim()) {
    const query = `%${String(options.search).trim()}%`;
    studentWhere[Op.or] = [
      { scholarNumber: { [Op.like]: query } },
      { enrollNumber: { [Op.like]: query } },
      { firstName: { [Op.like]: query } },
      { lastName: { [Op.like]: query } },
      { fatherName: { [Op.like]: query } },
    ];
  }

  const include = [
    {
      model: model.examinationSessionStudentModel,
      as: "examinationSessionStudents",
      required: true,
      attributes: [],
      where: { isActive: true },
      include: [
        {
          model: model.examinationSessionStudentSubjectModel,
          as: "subjectMappings",
          required: true,
          attributes: [],
          where: {
            examScheduleId: schedId,
            isActive: true,
          },
        },
      ],
    },
  ];

  if (isPaginated && isModelReady(model.courseModel)) {
    include.push({
      model: model.courseModel,
      as: "course",
      attributes: ["courseId", "courseName"],
    });
  }

  const baseAttributes = [
    "studentId",
    "scholarNumber",
    "enrollNumber",
    "firstName",
    "middleName",
    "lastName",
    "batchId",
    "studyBatchId",
    "classSectionTermId",
  ];
  if (isPaginated) {
    baseAttributes.push("fatherName", "courseId");
  }

  const queryOpts = {
    where: studentWhere,
    attributes: baseAttributes,
    include,
    order: [
      ["scholarNumber", "ASC"],
      ["firstName", "ASC"],
      ["lastName", "ASC"],
      ["studentId", "ASC"],
    ],
    distinct: true,
    subQuery: false,
    transaction: tx,
  };

  if (isPaginated) {
    const pageNum = Math.max(1, Number(options.page) || 1);
    const limitNum = Math.max(1, Number(options.limit) || 10);
    queryOpts.limit = limitNum;
    queryOpts.offset = (pageNum - 1) * limitNum;
    const { count, rows } = await scoped(model.studentModel).findAndCountAll(queryOpts);
    return {
      rows: rows || [],
      totalCount: Number(count) || 0,
    };
  }

  return scoped(model.studentModel).findAll(queryOpts);
}

/**
 * Resolve active mapped `examScheduleId`s per student in a session.
 */
export async function findActiveMappedExamScheduleIdsForStudents(
  examinationSessionId,
  studentIds = [],
  options = {},
) {
  const tx = resolveTx(options);
  const sessId = Number(examinationSessionId);
  const cleanStudentIds = [
    ...new Set((studentIds || []).map(Number).filter((id) => id > 0)),
  ];
  const scheduleIdsByStudentId = new Map();

  if (
    !sessId ||
    !cleanStudentIds.length ||
    !isModelReady(model.examinationSessionStudentSubjectModel) ||
    !isModelReady(model.examinationSessionStudentModel)
  ) {
    return { hasSessionMappings: false, scheduleIdsByStudentId };
  }

  const hasSessionMappings = await hasMappingsForExaminationSession(sessId, options);
  if (!hasSessionMappings) {
    return { hasSessionMappings: false, scheduleIdsByStudentId };
  }

  const rows = await scoped(model.examinationSessionStudentSubjectModel).findAll({
    where: { isActive: true },
    attributes: ["examScheduleId"],
    include: [
      {
        model: model.examinationSessionStudentModel,
        as: "examinationSessionStudent",
        required: true,
        attributes: ["studentId"],
        where: {
          examinationSessionId: sessId,
          studentId: { [Op.in]: cleanStudentIds },
          isActive: true,
        },
      },
    ],
    raw: true,
    nest: true,
    transaction: tx,
  });

  for (const row of rows || []) {
    const sid = Number(row.examinationSessionStudent?.studentId);
    const schedId = Number(row.examScheduleId);
    if (!sid || !schedId) continue;
    let set = scheduleIdsByStudentId.get(sid);
    if (!set) {
      set = new Set();
      scheduleIdsByStudentId.set(sid, set);
    }
    set.add(schedId);
  }

  return { hasSessionMappings: true, scheduleIdsByStudentId };
}

/**
 * Fetch exam schedules by IDs with subject, batch, slot, and curriculum mapping info.
 */
export async function findSchedulesByIdsWithSubjects(
  examScheduleIds = [],
  options = {},
) {
  const cleanIds = [
    ...new Set((examScheduleIds || []).map(Number).filter((id) => id > 0)),
  ];
  if (!cleanIds.length || !isModelReady(model.examScheduleModel)) {
    return [];
  }

  const where = {
    examScheduleId: { [Op.in]: cleanIds },
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (options.requireExamDate !== false) {
    where.examDate = { [Op.ne]: null };
  }
  if (options.examinationSessionId != null) {
    where.examinationSessionId = Number(options.examinationSessionId);
  }

  const include = [];
  if (isModelReady(model.subjectModel)) {
    include.push({
      model: model.subjectModel,
      as: "subjectSchedule",
      required: false,
      attributes: [
        "subjectId",
        "subjectName",
        "subjectCode",
        "shortName",
        "subjectType",
        "subjectCategory",
        "courseId",
      ],
      where: buildScope(model.subjectModel),
    });
  }
  if (isModelReady(model.batchModel)) {
    include.push({
      model: model.batchModel,
      as: "batch",
      required: false,
      attributes: ["batchId", "batch", "sessionId"],
    });
  }
  if (isModelReady(model.examinationSessionSlotModel)) {
    include.push({
      model: model.examinationSessionSlotModel,
      as: "examinationSessionSlot",
      required: false,
      attributes: [
        "examinationSessionSlotId",
        "slotNumber",
        "startTime",
        "endTime",
        "durationMinutes",
      ],
    });
  }
  if (isModelReady(model.curriculumSubjectTermMappingModel)) {
    include.push({
      model: model.curriculumSubjectTermMappingModel,
      as: "curriculumSubjectTermMapping",
      required: false,
      attributes: ["curriculumSubjectTermMappingId", "term"],
    });
  }

  return scoped(model.examScheduleModel).findAll({
    where,
    attributes: [
      "examScheduleId",
      "subjectId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "term",
      "examDate",
      "examTime",
      "duration",
      "maximumMarks",
      "type",
      "examinationSessionSlotId",
      "scheduledStatus",
    ],
    include,
    order: [
      ["examDate", "ASC"],
      ["examTime", "ASC"],
      ["examScheduleId", "ASC"],
    ],
    transaction: resolveTx(options),
  });
}

/**
 * Fetch an examination session student's subject mappings + available session schedules.
 */
export async function findStudentSubjectMappingsWithDetails(
  examinationSessionId,
  studentId,
  options = {},
) {
  const tx = resolveTx(options);
  const sessId = Number(examinationSessionId);
  const sid = Number(studentId);
  if (
    !sessId ||
    !sid ||
    !isModelReady(model.examinationSessionStudentModel, "findOne") ||
    !isModelReady(model.examinationSessionStudentSubjectModel)
  ) {
    return null;
  }

  const sessionStudent = await scoped(model.examinationSessionStudentModel).findOne({
    where: {
      examinationSessionId: sessId,
      studentId: sid,
    },
    attributes: [
      "examinationSessionStudentId",
      "universityId",
      "instituteId",
      "studentId",
      "examinationSessionId",
      "examinationSessionTermId",
      "classSectionTermId",
      "status",
      "isActive",
      "isAddedAdditionally",
    ],
    include: [
      ...(isModelReady(model.studentModel)
        ? [
            {
              model: model.studentModel,
              as: "student",
              required: false,
              attributes: [
                "studentId",
                "scholarNumber",
                "enrollNumber",
                "firstName",
                "middleName",
                "lastName",
                "courseId",
                "sessionId",
                "batchId",
                "studyBatchId",
              ],
            },
          ]
        : []),
    ],
    transaction: tx,
  });

  if (!sessionStudent) return null;

  const scheduleInclude = [
    ...(isModelReady(model.subjectModel)
      ? [
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            required: false,
            attributes: [
              "subjectId",
              "subjectName",
              "subjectCode",
              "shortName",
              "subjectType",
              "subjectCategory",
              "courseId",
            ],
          },
        ]
      : []),
    ...(isModelReady(model.batchModel)
      ? [
          {
            model: model.batchModel,
            as: "batch",
            required: false,
            attributes: ["batchId", "batch", "sessionId"],
          },
        ]
      : []),
    ...(isModelReady(model.examinationSessionSlotModel)
      ? [
          {
            model: model.examinationSessionSlotModel,
            as: "examinationSessionSlot",
            required: false,
            attributes: ["examinationSessionSlotId", "slotNumber", "startTime", "endTime"],
          },
        ]
      : []),
  ];

  const mappings = await scoped(model.examinationSessionStudentSubjectModel).findAll({
    where: {
      examinationSessionStudentId: sessionStudent.examinationSessionStudentId,
    },
    attributes: [
      "id",
      "examinationSessionStudentId",
      "examScheduleId",
      "isActive",
      "createdAt",
      "updatedAt",
    ],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: false,
        attributes: [
          "examScheduleId",
          "subjectId",
          "batchId",
          "term",
          "curriculumSubjectTermMappingId",
          "assessmentPlanSubjectMappingId",
          "examDate",
          "examTime",
          "duration",
          "maximumMarks",
          "type",
          "scheduledStatus",
        ],
        include: scheduleInclude,
      },
    ],
    order: [["id", "ASC"]],
    transaction: tx,
  });

  return { sessionStudent, mappings };
}

export async function findValidExamSchedulesInSession(
  examinationSessionId,
  examScheduleIds = [],
  options = {},
) {
  const cleanIds = [
    ...new Set((examScheduleIds || []).map(Number).filter((id) => id > 0)),
  ];
  if (!cleanIds.length || !isModelReady(model.examScheduleModel)) return [];
  return scoped(model.examScheduleModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      examScheduleId: { [Op.in]: cleanIds },
      scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.CANCEL },
    },
    attributes: ["examScheduleId", "universityId", "instituteId", "subjectId", "term", "batchId"],
    raw: true,
    transaction: resolveTx(options),
  });
}

export async function findExistingMappingsByStudentAndSchedules(
  examinationSessionStudentId,
  examScheduleIds = [],
  options = {},
) {
  if (
    !examinationSessionStudentId ||
    !examScheduleIds?.length ||
    !isModelReady(model.examinationSessionStudentSubjectModel)
  ) {
    return [];
  }
  return scoped(model.examinationSessionStudentSubjectModel).findAll({
    where: {
      examinationSessionStudentId: Number(examinationSessionStudentId),
      examScheduleId: { [Op.in]: examScheduleIds.map(Number) },
    },
    attributes: ["id", "examinationSessionStudentId", "examScheduleId", "isActive"],
    raw: true,
    transaction: resolveTx(options),
  });
}

export async function updateMappingsActiveByIds(
  ids = [],
  isActive,
  actorUserId = null,
  options = {},
) {
  if (!ids?.length || !isModelReady(model.examinationSessionStudentSubjectModel, "update")) {
    return [0];
  }
  const patch = { isActive: Boolean(isActive) };
  if (actorUserId != null) patch.updatedBy = Number(actorUserId);
  return scoped(model.examinationSessionStudentSubjectModel).update(patch, {
    where: { id: { [Op.in]: ids.map(Number) } },
    transaction: resolveTx(options),
  });
}

export async function findProtectedStudentSchedulePairs(
  studentId,
  examScheduleIds = [],
  options = {},
) {
  const tx = resolveTx(options);
  const sid = Number(studentId);
  const cleanScheduleIds = [
    ...new Set((examScheduleIds || []).map(Number).filter((id) => id > 0)),
  ];
  if (!sid || !cleanScheduleIds.length) {
    return new Set();
  }

  const blockedScheduleIds = new Set();

  if (
    isModelReady(model.studentExamSeatModel) &&
    isModelReady(model.examScheduleRoomCapacityModel)
  ) {
    const seats = await scoped(model.studentExamSeatModel).findAll({
      where: { studentId: sid },
      attributes: ["studentExamSeatId"],
      include: [
        {
          model: model.examScheduleRoomCapacityModel,
          as: "roomCapacity",
          required: true,
          attributes: ["examScheduleId"],
          where: { examScheduleId: { [Op.in]: cleanScheduleIds } },
        },
      ],
      transaction: tx,
    });
    for (const row of seats || []) {
      if (row.roomCapacity?.examScheduleId != null) {
        blockedScheduleIds.add(Number(row.roomCapacity.examScheduleId));
      }
    }
  }

  if (isModelReady(model.examAttendanceModel)) {
    const attendances = await scoped(model.examAttendanceModel).findAll({
      where: {
        studentId: sid,
        examScheduleId: { [Op.in]: cleanScheduleIds },
      },
      attributes: ["examScheduleId"],
      raw: true,
      transaction: tx,
    });
    for (const row of attendances || []) {
      blockedScheduleIds.add(Number(row.examScheduleId));
    }
  }

  if (isModelReady(model.answerSheetQrModel)) {
    const qrs = await scoped(model.answerSheetQrModel).findAll({
      where: {
        studentId: sid,
        examScheduleId: { [Op.in]: cleanScheduleIds },
      },
      attributes: ["examScheduleId"],
      raw: true,
      transaction: tx,
    });
    for (const row of qrs || []) {
      blockedScheduleIds.add(Number(row.examScheduleId));
    }
  }

  return blockedScheduleIds;
}

export async function deleteMappingsBySessionStudentIdAndScheduleIds(
  examinationSessionStudentId,
  examScheduleIds = [],
  options = {},
) {
  if (
    !examinationSessionStudentId ||
    !examScheduleIds?.length ||
    !isModelReady(model.examinationSessionStudentSubjectModel, "destroy")
  ) {
    return 0;
  }
  return scoped(model.examinationSessionStudentSubjectModel).destroy({
    where: {
      examinationSessionStudentId: Number(examinationSessionStudentId),
      examScheduleId: { [Op.in]: examScheduleIds.map(Number) },
    },
    transaction: resolveTx(options),
    individualHooks: true,
  });
}

export async function deleteMappingsByExamScheduleIds(
  examScheduleIds = [],
  options = {},
) {
  const cleanIds = [
    ...new Set((examScheduleIds || []).map(Number).filter((id) => id > 0)),
  ];
  if (
    !cleanIds.length ||
    !isModelReady(model.examinationSessionStudentSubjectModel, "destroy")
  ) {
    return 0;
  }
  return scoped(model.examinationSessionStudentSubjectModel).destroy({
    where: { examScheduleId: { [Op.in]: cleanIds } },
    transaction: resolveTx(options),
    individualHooks: true,
  });
}

export async function findMappedSubjectStudentIds(
  examinationSessionId,
  subjectId,
  options = {},
) {
  const tx = resolveTx(options);
  const sessId = Number(examinationSessionId);
  const subjId = Number(subjectId);
  if (
    !sessId ||
    !subjId ||
    !isModelReady(model.examinationSessionStudentSubjectModel) ||
    !isModelReady(model.examinationSessionStudentModel) ||
    !isModelReady(model.examScheduleModel)
  ) {
    return { hasSessionMappings: false, studentIds: [] };
  }

  const hasSessionMappings = await hasMappingsForExaminationSession(sessId, options);
  if (!hasSessionMappings) {
    return { hasSessionMappings: false, studentIds: [] };
  }

  const scheduleWhere = {
    examinationSessionId: sessId,
    subjectId: subjId,
    scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.CANCEL },
  };
  if (options.batchId != null) {
    scheduleWhere.batchId = Number(options.batchId);
  }
  if (options.term != null) {
    scheduleWhere.term = Number(options.term);
  }
  if (options.curriculumSubjectTermMappingId != null) {
    scheduleWhere.curriculumSubjectTermMappingId = Number(
      options.curriculumSubjectTermMappingId,
    );
  }

  const rows = await scoped(model.examinationSessionStudentSubjectModel).findAll({
    where: { isActive: true },
    attributes: [],
    include: [
      {
        model: model.examinationSessionStudentModel,
        as: "examinationSessionStudent",
        required: true,
        attributes: ["studentId"],
        where: {
          examinationSessionId: sessId,
          isActive: true,
        },
      },
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        required: true,
        attributes: [],
        where: scheduleWhere,
      },
    ],
    raw: true,
    nest: true,
    transaction: tx,
  });

  const studentIds = [
    ...new Set(
      (rows || [])
        .map((r) => Number(r.examinationSessionStudent?.studentId))
        .filter((id) => id > 0),
    ),
  ];

  return { hasSessionMappings: true, studentIds };
}
