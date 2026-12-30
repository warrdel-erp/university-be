import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { ELIGIBILITY_STATUS } from "../../../constant.js";
import {
  normalizeRollNumberValue,
  resolveStudentExamRollNumber,
} from "../../../utility/hallTicketEligibility.js";

function escapeSqlLikePattern(value) {
  return String(value).replace(/[\\%_]/g, "\\$&");
}

function buildHasRollNumberWhereClause() {
  return {
    [Op.or]: [
      {
        temporaryRollNumber: {
          [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }],
        },
      },
      {
        "$student.roll_number$": {
          [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }],
        },
      },
    ],
  };
}

/**
 * Resolve students missing both permanent rollNumber and session temporaryRollNumber.
 */
export async function getStudentsMissingRollNumbers(
  examinationSessionId,
  studentIds,
  options = {},
) {
  if (!studentIds || studentIds.length === 0) return [];

  const students = await scoped(model.studentModel).findAll({
    where: { studentId: { [Op.in]: studentIds } },
    attributes: ["studentId", "firstName", "lastName", "rollNumber"],
    include: [
      {
        model: model.examinationSessionStudentModel,
        as: "examinationSessionStudents",
        required: false,
        where: { examinationSessionId: Number(examinationSessionId) },
        attributes: ["temporaryRollNumber"],
      },
    ],
    transaction: options.transaction,
  });

  const missing = [];
  for (const student of students) {
    const eligibility =
      student.examinationSessionStudents &&
      student.examinationSessionStudents.length > 0
        ? student.examinationSessionStudents[0]
        : null;
    const rollInfo = resolveStudentExamRollNumber(student, eligibility);
    if (!rollInfo.hasRollNumber) {
      missing.push(student);
    }
  }
  return missing;
}

/**
 * Resolve studentIds that have either permanent rollNumber or session temporaryRollNumber.
 */
export async function getStudentIdsWithRollNumber(
  examinationSessionId,
  studentIds = null,
  options = {},
) {
  const studentWhere =
    studentIds && studentIds.length > 0
      ? { studentId: { [Op.in]: studentIds } }
      : {};

  const students = await scoped(model.studentModel).findAll({
    where: studentWhere,
    attributes: ["studentId", "rollNumber"],
    include: [
      {
        model: model.examinationSessionStudentModel,
        as: "examinationSessionStudents",
        required: false,
        where: { examinationSessionId: Number(examinationSessionId) },
        attributes: ["temporaryRollNumber"],
      },
    ],
    transaction: options.transaction,
  });

  const validIds = [];
  for (const student of students) {
    const eligibility =
      student.examinationSessionStudents &&
      student.examinationSessionStudents.length > 0
        ? student.examinationSessionStudents[0]
        : null;
    const rollInfo = resolveStudentExamRollNumber(student, eligibility);
    if (rollInfo.hasRollNumber) {
      validIds.push(student.studentId);
    }
  }
  return validIds;
}

/**
 * Bulk approve students whose current status is REVIEW and who have a permanent or temporary roll number.
 * Returns number of affected rows.
 */
export async function bulkApproveEligibility(
  examinationSessionId,
  studentIds,
  userId,
  options = {},
) {
  const eligibleRows = await scoped(
    model.examinationSessionStudentModel,
  ).findAll({
    where: {
      examinationSessionId,
      studentId: { [Op.in]: studentIds },
      status: ELIGIBILITY_STATUS.REVIEW,
      isActive: true,
      ...buildHasRollNumberWhereClause(),
    },
    attributes: ["examinationSessionStudentId"],
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["studentId", "rollNumber"],
        where: buildScope(model.studentModel),
        required: true,
      },
    ],
    subQuery: false,
    transaction: options.transaction,
    raw: true,
  });

  const validRecordIds = eligibleRows.map(
    (row) => row.examinationSessionStudentId,
  );
  if (!validRecordIds.length) return 0;

  const [affectedCount] = await scoped(
    model.examinationSessionStudentModel,
  ).update(
    {
      status: ELIGIBILITY_STATUS.APPROVED,
      approvedBy: userId,
      approvedAt: new Date(),
      updatedBy: userId,
    },
    {
      where: {
        examinationSessionStudentId: { [Op.in]: validRecordIds },
      },
      transaction: options.transaction,
    },
  );
  return affectedCount;
}

/**
 * Fetch eligible student entries (READY or APPROVED) with resolved roll number for hall-ticket generation.
 */
export async function getEligibleStudentsForGeneration(
  examinationSessionId,
  requestedStudentIds = null,
  options = {},
) {
  const whereClause = {
    examinationSessionId,
    isActive: true,
    status: {
      [Op.in]: [ELIGIBILITY_STATUS.READY, ELIGIBILITY_STATUS.APPROVED],
    },
    ...buildHasRollNumberWhereClause(),
  };

  if (requestedStudentIds && requestedStudentIds.length > 0) {
    whereClause.studentId = { [Op.in]: requestedStudentIds };
  }

  const records = await scoped(model.examinationSessionStudentModel).findAll({
    where: whereClause,
    attributes: ["studentId", "temporaryRollNumber"],
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["studentId", "rollNumber"],
        where: buildScope(model.studentModel),
        required: true,
      },
    ],
    subQuery: false,
    transaction: options.transaction,
  });

  const results = [];
  for (const row of records) {
    const rollInfo = resolveStudentExamRollNumber(row.student, row);
    if (!rollInfo.hasRollNumber) continue;
    results.push({
      studentId: row.studentId,
      rollNumber: rollInfo.rollNumber,
      isTemporaryRollNumber: rollInfo.isTemporaryRollNumber,
    });
  }
  return results;
}

/**
 * Fetch eligible student IDs (READY or APPROVED) for hall-ticket generation.
 */
export async function getEligibleStudentIdsForGeneration(
  examinationSessionId,
  requestedStudentIds = null,
  options = {},
) {
  const entries = await getEligibleStudentsForGeneration(
    examinationSessionId,
    requestedStudentIds,
    options,
  );
  const ids = [];
  for (const entry of entries) {
    ids.push(entry.studentId);
  }
  return ids;
}

/**
 * Collect roll numbers already in use for this exam session (or matching prefix in permanent students.roll_number)
 * so temporary roll number assignment can auto-skip collisions cleanly.
 */
export async function getUsedRollNumbersForSessionPrefix(
  examinationSessionId,
  prefix,
  options = {},
) {
  const escapedPrefix = escapeSqlLikePattern(prefix);
  const likePattern = `${escapedPrefix}%`;

  const [eligRows, hallTicketRows, studentRows] = await Promise.all([
    scoped(model.examinationSessionStudentModel).findAll({
      where: {
        examinationSessionId: Number(examinationSessionId),
        temporaryRollNumber: { [Op.like]: likePattern },
      },
      attributes: ["temporaryRollNumber"],
      transaction: options.transaction,
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findAll({
      where: {
        examinationSessionId: Number(examinationSessionId),
        rollNumber: { [Op.like]: likePattern },
      },
      attributes: ["rollNumber"],
      transaction: options.transaction,
      raw: true,
    }),
    model.studentModel.findAll({
      where: {
        rollNumber: { [Op.like]: likePattern },
      },
      attributes: ["rollNumber"],
      paranoid: false,
      transaction: options.transaction,
      raw: true,
    }),
  ]);

  const used = new Set();
  for (const row of eligRows) {
    const normalized = normalizeRollNumberValue(row.temporaryRollNumber);
    if (normalized) used.add(normalized);
  }
  for (const row of hallTicketRows) {
    const normalized = normalizeRollNumberValue(row.rollNumber);
    if (normalized) used.add(normalized);
  }
  for (const row of studentRows) {
    const normalized = normalizeRollNumberValue(row.rollNumber);
    if (normalized) used.add(normalized);
  }
  return used;
}

export async function getEligibilityInstancesBySessionAndStudents(
  examinationSessionId,
  studentIds,
  options = {},
) {
  if (!studentIds || studentIds.length === 0) return [];
  return scoped(model.examinationSessionStudentModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      studentId: { [Op.in]: studentIds.map(Number) },
    },
    transaction: options.transaction,
  });
}

export async function findRollNumberConflictForSession(
  examinationSessionId,
  rollNumber,
  excludeStudentId,
  options = {},
) {
  const sessionId = Number(examinationSessionId);
  const studentId = Number(excludeStudentId);

  const [eligConflict, ticketConflict, studentConflict] = await Promise.all([
    scoped(model.examinationSessionStudentModel).findOne({
      where: {
        examinationSessionId: sessionId,
        temporaryRollNumber: rollNumber,
        studentId: { [Op.ne]: studentId },
      },
      attributes: ["studentId", "temporaryRollNumber"],
      transaction: options.transaction,
      raw: true,
    }),
    scoped(model.studentHallTicketModel).findOne({
      where: {
        examinationSessionId: sessionId,
        rollNumber,
        [Op.not]: {
          studentId,
          isTemporaryRollNumber: true,
        },
      },
      attributes: ["studentId", "rollNumber"],
      transaction: options.transaction,
      raw: true,
    }),
    model.studentModel.findOne({
      where: { rollNumber },
      attributes: ["studentId", "rollNumber"],
      paranoid: false,
      transaction: options.transaction,
      raw: true,
    }),
  ]);

  return Boolean(eligConflict || ticketConflict || studentConflict);
}

export async function getTemporaryHallTicketsBySessionAndStudents(
  examinationSessionId,
  studentIds,
  options = {},
) {
  if (!studentIds || studentIds.length === 0) return [];
  return scoped(model.studentHallTicketModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      studentId: { [Op.in]: studentIds.map(Number) },
      isTemporaryRollNumber: true,
      isBlocked: false,
    },
    transaction: options.transaction,
  });
}

export async function createEligibilityRecordsWithAudit(records, options = {}) {
  if (!records || records.length === 0) return [];
  return scoped(model.examinationSessionStudentModel).bulkCreate(records, {
    transaction: options.transaction,
  });
}

/**
 * Option A sync: when a permanent `students.roll_number` is set for a student,
 * immediately update any generated hall tickets still using a temporary (or outdated) roll number
 * and retire session temporary roll numbers while unblocking missing-roll eligibility blocks.
 * Runs inside the caller's audit transaction so event_log captures every diff.
 */
export async function syncPermanentRollNumberForStudent(
  studentId,
  permanentRollNumber,
  updatedBy = null,
  options = {},
) {
  const cleanRoll = normalizeRollNumberValue(permanentRollNumber);
  if (!cleanRoll) return { updatedTickets: 0, updatedEligibilities: 0 };

  const numericStudentId = Number(studentId);
  const transaction = options.transaction;

  const tickets = await scoped(model.studentHallTicketModel).findAll({
    where: { studentId: numericStudentId },
    transaction,
  });

  let updatedTickets = 0;
  for (const ticket of tickets) {
    const needsUpdate =
      ticket.isTemporaryRollNumber ||
      (!ticket.isBlocked && ticket.rollNumber !== cleanRoll);
    if (!needsUpdate) continue;

    await ticket.update(
      {
        rollNumber: cleanRoll,
        isTemporaryRollNumber: false,
      },
      { transaction },
    );
    updatedTickets++;
  }

  const eligRows = await scoped(model.examinationSessionStudentModel).findAll({
    where: { studentId: numericStudentId },
    transaction,
  });

  let updatedEligibilities = 0;
  for (const elig of eligRows) {
    const hasTemp = Boolean(normalizeRollNumberValue(elig.temporaryRollNumber));
    const lowerReason = String(elig.reviewReason || "").toLowerCase();
    const isMissingRollBlock =
      elig.status === ELIGIBILITY_STATUS.BLOCKED &&
      (lowerReason.includes("roll number") ||
        lowerReason.includes("enrollment number"));

    if (!hasTemp && !isMissingRollBlock) continue;

    const patch = {
      updatedBy: updatedBy ?? elig.updatedBy ?? null,
    };
    if (hasTemp) {
      patch.temporaryRollNumber = null;
    }
    if (isMissingRollBlock) {
      patch.status = ELIGIBILITY_STATUS.REVIEW;
      patch.reviewReason = null;
    }

    await elig.update(patch, { transaction });
    updatedEligibilities++;
  }

  return { updatedTickets, updatedEligibilities };
}

export async function getSingleEligibilityRecord(
  examinationSessionId,
  studentId,
  options = {},
) {
  return scoped(model.examinationSessionStudentModel).findOne({
    where: {
      examinationSessionId,
      studentId,
    },
    attributes: [
      "examinationSessionStudentId",
      "studentId",
      "examinationSessionId",
      "classSectionTermId",
      "examinationSessionTermId",
      "status",
      "isActive",
      "isAddedAdditionally",
      "reviewReason",
      "approvedBy",
      "approvedAt",
    ],
    transaction: options.transaction,
  });
}

export async function getExistingEligibilityMapForSync(
  examinationSessionId,
  options = {},
) {
  const existingRecords = await scoped(
    model.examinationSessionStudentModel,
  ).findAll({
    where: { examinationSessionId: Number(examinationSessionId) },
    attributes: [
      "examinationSessionStudentId",
      "studentId",
      "classSectionTermId",
      "examinationSessionTermId",
      "status",
      "isActive",
      "isAddedAdditionally",
    ],
    transaction: options.transaction,
    raw: true,
  });

  const existingMap = new Map();
  for (const row of existingRecords) {
    existingMap.set(Number(row.studentId), {
      examinationSessionStudentId: Number(row.examinationSessionStudentId),
      studentId: Number(row.studentId),
      classSectionTermId:
        row.classSectionTermId != null ? Number(row.classSectionTermId) : null,
      examinationSessionTermId:
        row.examinationSessionTermId != null
          ? Number(row.examinationSessionTermId)
          : null,
      status: row.status,
      isActive: row.isActive !== false,
      isAddedAdditionally: row.isAddedAdditionally === true,
    });
  }
  return existingMap;
}

export async function updateEligibilityFieldsById(
  examinationSessionStudentId,
  patch,
  options = {},
) {
  return scoped(model.examinationSessionStudentModel).update(patch, {
    where: {
      examinationSessionStudentId: Number(examinationSessionStudentId),
    },
    transaction: options.transaction,
    individualHooks: Boolean(options.individualHooks),
  });
}

export async function findStudentsWithHallTicketOrSeatInSession(
  examinationSessionId,
  studentIds,
  options = {},
) {
  if (!studentIds || studentIds.length === 0) return [];
  const numericSessionId = Number(examinationSessionId);
  const numericStudentIds = studentIds.map(Number);

  const [tickets, seats] = await Promise.all([
    scoped(model.studentHallTicketModel).findAll({
      where: {
        examinationSessionId: numericSessionId,
        studentId: { [Op.in]: numericStudentIds },
        isBlocked: false,
      },
      attributes: ["studentId"],
      raw: true,
      transaction: options.transaction,
    }),
    model.studentExamSeatModel.findAll({
      where: {
        studentId: { [Op.in]: numericStudentIds },
      },
      attributes: ["studentId"],
      include: [
        {
          model: model.examScheduleRoomCapacityModel,
          as: "roomCapacity",
          required: true,
          attributes: [],
          include: [
            {
              model: model.examScheduleModel,
              as: "examSchedule",
              required: true,
              attributes: [],
              where: {
                examinationSessionId: numericSessionId,
                ...buildScope(model.examScheduleModel),
              },
            },
          ],
        },
      ],
      raw: true,
      transaction: options.transaction,
    }),
  ]);

  const blockedSet = new Set();
  for (const t of tickets) {
    blockedSet.add(Number(t.studentId));
  }
  for (const s of seats) {
    blockedSet.add(Number(s.studentId));
  }
  return Array.from(blockedSet);
}

async function cleanupStudentSubjectMappingsForStudents(
  whereClause,
  options = {},
) {
  if (
    !model.examinationSessionStudentSubjectModel?.destroy ||
    !model.examinationSessionStudentModel?.findAll
  ) {
    return;
  }
  const essRows = await scoped(model.examinationSessionStudentModel).findAll({
    where: whereClause,
    attributes: ["examinationSessionStudentId"],
    raw: true,
    transaction: options.transaction,
  });
  const essIds = (essRows || [])
    .map((r) => Number(r.examinationSessionStudentId))
    .filter(Boolean);
  if (essIds.length > 0) {
    await scoped(model.examinationSessionStudentSubjectModel).destroy({
      where: { examinationSessionStudentId: { [Op.in]: essIds } },
      transaction: options.transaction,
      individualHooks: true,
    });
  }
}

export async function deleteEligibilityRecordsBySessionAndTerm(
  examinationSessionId,
  examinationSessionTermId,
  options = {},
) {
  const whereClause = {
    examinationSessionId: Number(examinationSessionId),
    examinationSessionTermId: Number(examinationSessionTermId),
  };
  await cleanupStudentSubjectMappingsForStudents(whereClause, options);
  return scoped(model.examinationSessionStudentModel).destroy({
    where: whereClause,
    transaction: options.transaction,
  });
}

export async function getEligibilityIdsBySessionAndTerm(
  examinationSessionId,
  examinationSessionTermId,
  options = {},
) {
  const rows = await scoped(model.examinationSessionStudentModel).findAll({
    where: {
      examinationSessionId: Number(examinationSessionId),
      examinationSessionTermId: Number(examinationSessionTermId),
    },
    attributes: ["studentId"],
    raw: true,
    transaction: options.transaction,
  });
  const ids = [];
  for (const row of rows) {
    ids.push(Number(row.studentId));
  }
  return ids;
}

export async function getEligibilityStatusesMap(
  examinationSessionId,
  options = {},
) {
  const existingRecords = await scoped(
    model.examinationSessionStudentModel,
  ).findAll({
    where: { examinationSessionId },
    attributes: ["studentId", "status"],
    transaction: options.transaction,
    raw: true,
  });

  const existingMap = new Map();
  for (const row of existingRecords) {
    existingMap.set(row.studentId, row.status);
  }
  return existingMap;
}

export async function syncEligibilityRecords(
  examinationSessionId,
  studentsData,
  options = {},
) {
  const existingMap = await getEligibilityStatusesMap(
    examinationSessionId,
    options,
  );

  const recordsToCreate = [];
  for (const student of studentsData) {
    if (existingMap.has(student.studentId)) continue;

    const isReady = student.calculatedStatus === "Ready";
    recordsToCreate.push({
      universityId: student.universityId,
      instituteId: student.instituteId,
      academicYearId: student.academicYearId,
      studentId: student.studentId,
      examinationSessionId: Number(examinationSessionId),
      classSectionTermId: student.classSectionTermId ?? null,
      examinationSessionTermId: student.examinationSessionTermId ?? null,
      status: isReady ? ELIGIBILITY_STATUS.READY : ELIGIBILITY_STATUS.REVIEW,
      isActive: student.isActive !== undefined ? Boolean(student.isActive) : true,
      isAddedAdditionally: Boolean(student.isAddedAdditionally),
      reviewReason: isReady ? null : student.reviewReason,
    });
    existingMap.set(
      student.studentId,
      isReady ? ELIGIBILITY_STATUS.READY : ELIGIBILITY_STATUS.REVIEW,
    );
  }

  if (recordsToCreate.length > 0) {
    await bulkCreateRecords(recordsToCreate, options);
  }

  return existingMap;
}

export async function bulkCreateRecords(records, options = {}) {
  if (!records.length) return [];
  return scoped(model.examinationSessionStudentModel).bulkCreate(records, {
    ignoreDuplicates: true,
    transaction: options.transaction,
  });
}

export async function deleteEligibilityRecordsBySessionAndStudents(
  examinationSessionId,
  studentIds = null,
  options = {},
) {
  const whereClause = {
    examinationSessionId: Number(examinationSessionId),
  };
  if (!options.includeAdditional) {
    whereClause.isAddedAdditionally = false;
  }
  if (studentIds && studentIds.length > 0) {
    whereClause.studentId = { [Op.in]: studentIds.map(Number) };
  }
  await cleanupStudentSubjectMappingsForStudents(whereClause, options);
  return scoped(model.examinationSessionStudentModel).destroy({
    where: whereClause,
    transaction: options.transaction,
  });
}

