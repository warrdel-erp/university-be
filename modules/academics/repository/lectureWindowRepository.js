import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { scoped } from "../../../utility/scoped.js";

const excludeMeta = ["createdAt", "updatedAt", "createdBy", "updatedBy"];

function s3FileInclude() {
  return {
    model: model.s3FileModel,
    as: "s3File",
    attributes: ["id", "entityType", "entityId", "size", "mime", "status", "s3Key", "originalName"],
    required: false,
  };
}

function buildLectureWindowIncludes(filters = {}, { includeS3 = false } = {}) {
  const lessonWhere = filters.lessonId != null
    ? { lessonId: Number(filters.lessonId) }
    : undefined;

  return [
    ...(includeS3 ? [s3FileInclude()] : []),
    {
      model: model.subjectModel,
      as: "lectureWindowSubject",
      attributes: ["subjectId", "subjectName", "courseId"],
    },
    {
      model: model.employeeModel,
      as: "lectureWindowEmployee",
      attributes: ["userId", "employeeId", "employeeName", "employeeCode", "pickColor"],
      required: false,
    },
    {
      model: model.sessionModel,
      as: "lectureWindowSession",
      attributes: ["sessionId", "sessionName"],
    },
    {
      model: model.lessonModel,
      as: "lessons",
      attributes: { exclude: excludeMeta },
      required: filters.lessonId != null,
      where: lessonWhere,
      include: [
        ...(includeS3 ? [s3FileInclude()] : []),
        {
          model: model.topicModel,
          as: "topicSession",
          attributes: {
            exclude: [...excludeMeta, "specialization_id", "course_id"],
          },
          required: false,
        },
      ],
    },
  ];
}

export async function addLectureWindow(data, options = {}) {
  const transaction = options.transaction || (options && options.commit ? options : undefined);
  return scoped(model.lectureWindowModel).create(data, { transaction });
}

export async function getLectureWindows(filters = {}) {
  const where = {
    academicYearId: Number(filters.academicYearId),
  };

  if (filters.subjectId != null) {
    where.subjectId = Number(filters.subjectId);
  }
  if (filters.userId != null) {
    where.userId = Number(filters.userId);
  }
  if (filters.sessionId != null) {
    where.sessionId = Number(filters.sessionId);
  }

  return scoped(model.lectureWindowModel).findAll({
    attributes: { exclude: excludeMeta },
    where,
    include: buildLectureWindowIncludes(filters, { includeS3: true }),
    order: [
      ["startDate", "DESC"],
      ["lectureWindowId", "DESC"],
      [{ model: model.lessonModel, as: "lessons" }, "lessonId", "ASC"],
    ],
  });
}

function parsePositiveInt(value) {
  if (value == null || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function extractTransaction(options = {}) {
  return options?.transaction ?? (options && options.commit ? options : undefined);
}

export async function getLectureWindowById(lectureWindowId, academicYearId, userId, options = {}) {
  let resolvedUserId = userId;
  let resolvedOptions = options;
  if (userId != null && typeof userId === "object") {
    resolvedOptions = userId;
    resolvedUserId = null;
  }

  const parsedWindowId = parsePositiveInt(lectureWindowId);
  if (parsedWindowId == null) {
    return null;
  }

  const where = {
    lectureWindowId: parsedWindowId,
  };

  if (academicYearId != null && academicYearId !== "") {
    const parsedAcademicYearId = parsePositiveInt(academicYearId);
    if (parsedAcademicYearId == null) {
      return null;
    }
    where.academicYearId = parsedAcademicYearId;
  }

  if (resolvedUserId != null && resolvedUserId !== "") {
    const parsedUserId = parsePositiveInt(resolvedUserId);
    if (parsedUserId == null) {
      return null;
    }
    where.userId = parsedUserId;
  }

  const transaction = extractTransaction(resolvedOptions);

  return scoped(model.lectureWindowModel).findOne({
    attributes: { exclude: excludeMeta },
    where,
    include: buildLectureWindowIncludes(),
    order: [[{ model: model.lessonModel, as: "lessons" }, "lessonId", "ASC"]],
    transaction,
  });
}

export async function updateLectureWindow(lectureWindowId, data, academicYearId, userId, options = {}) {
  const transaction = options.transaction || (options && options.commit ? options : undefined);
  const where = {
    lectureWindowId: Number(lectureWindowId),
    academicYearId: Number(academicYearId),
  };
  if (userId != null) {
    where.userId = Number(userId);
  }

  const existing = await scoped(model.lectureWindowModel).findOne({
    where,
    attributes: ["lectureWindowId"],
    transaction,
  });
  if (!existing) {
    return null;
  }

  await scoped(model.lectureWindowModel).update(data, {
    where,
    transaction,
    individualHooks: true,
  });

  return getLectureWindowById(lectureWindowId, academicYearId, userId, { transaction });
}

export async function deleteLectureWindow(lectureWindowId, academicYearId, userId, options = {}) {
  const transaction = options.transaction || (options && options.commit ? options : undefined);
  const where = {
    lectureWindowId: Number(lectureWindowId),
    academicYearId: Number(academicYearId),
  };
  if (userId != null) {
    where.userId = Number(userId);
  }
  const deleted = await scoped(model.lectureWindowModel).destroy({
    where,
    transaction,
    individualHooks: true,
  });
  return deleted > 0;
}

export async function linkLessonsToWindow(lectureWindowId, lessonIds, updatedBy, options = {}) {
  const transaction = options.transaction || (options && options.commit ? options : undefined);
  const [updatedCount] = await scoped(model.lessonModel).update(
    { lectureWindowId: Number(lectureWindowId), updatedBy },
    {
      where: {
        lessonId: { [Op.in]: lessonIds.map(Number) },
      },
      transaction,
      individualHooks: true,
    },
  );
  return updatedCount;
}

export async function unlinkLessonsFromWindow(lessonIds, updatedBy, options = {}) {
  const transaction = options.transaction || (options && options.commit ? options : undefined);
  const [updatedCount] = await scoped(model.lessonModel).update(
    { lectureWindowId: null, updatedBy },
    {
      where: {
        lessonId: { [Op.in]: lessonIds.map(Number) },
      },
      transaction,
      individualHooks: true,
    },
  );
  return updatedCount;
}
