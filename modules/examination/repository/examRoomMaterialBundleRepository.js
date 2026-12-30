import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import sequelize from "../../../database/sequelizeConfig.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { getSeatCountsByCapacityIds } from "../../../utility/roomCapacity.js";
import { findExamScheduleIdsBySelections } from "../../../utility/examScheduleSelection.js";
import { EXAM_SCHEDULE_ACTIVE_STATUSES } from "../../../constant.js";

/**
 * Selections → examScheduleIds, then filter capacities by those ids.
 * Returns false when selections match no schedules (caller should return empty).
 */
async function applyExamScheduleSelectionFilter(
  filters,
  scheduleWhere,
  options = {},
) {
  const matchingScheduleIds = await findExamScheduleIdsBySelections(
    {
      examinationSessionId: filters.examinationSessionId,
      examDate: filters.examDate,
      examinationSessionSlotId: filters.examinationSessionSlotId,
      selections: filters.selections,
    },
    options,
  );

  if (matchingScheduleIds === null) return true;
  if (!matchingScheduleIds.length) return false;

  scheduleWhere.examScheduleId = { [Op.in]: matchingScheduleIds };
  return true;
}

export async function getBundleList(filters, pagination) {
  const {
    examinationSessionId,
    examDate,
    examinationSessionSlotId,
    courseId,
    sessionId,
    term,
    status,
    search,
    selections,
  } = filters;

  const scheduleWhere = {
    examinationSessionId,
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (examDate) scheduleWhere.examDate = examDate;
  if (examinationSessionSlotId) {
    scheduleWhere.examinationSessionSlotId = examinationSessionSlotId;
  }

  const subjectWhere = {};
  if (courseId) subjectWhere.courseId = courseId;
  if (search) {
    subjectWhere[Op.or] = [
      { subjectName: { [Op.like]: `%${search}%` } },
      { subjectCode: { [Op.like]: `%${search}%` } },
    ];
  }

  if (selections && selections.length > 0) {
    const ok = await applyExamScheduleSelectionFilter(filters, scheduleWhere);
    if (!ok) {
      return { rows: [], count: 0 };
    }
  } else {
    if (sessionId) scheduleWhere.sessionId = sessionId;
    if (term) scheduleWhere.term = term;
  }

  const bundleWhere = {};
  if (status) bundleWhere.status = status;
  if (search) {
    bundleWhere.bundleCode = { [Op.like]: `%${search}%` };
  }

  // Fetch all matching capacity rows; room-level pagination happens in the service
  // so page size matches unique room+date+slot (same as examAttendance list).
  // Only show when exam scheduled + room assigned + seats allocated (no QP/hall-ticket gate).
  const rows = await scoped(model.examScheduleRoomCapacityModel).findAll({
    subQuery: false,
    attributes: [
      "examScheduleRoomCapacityId",
      "classRoomSectionId",
      "capacity",
    ],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        attributes: [
          "examScheduleId",
          "examDate",
          "examinationSessionSlotId",
          "sessionId",
          "term",
          "academicYearId",
          "curriculumBatchTermMappingId",
        ],
        where: scheduleWhere,
        required: true,
        include: [
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
            where:
              Object.keys(subjectWhere).length > 0 ? subjectWhere : undefined,
            required: true,
          },
          {
            model: model.curriculumBatchTermMappingModel,
            as: "curriculumBatchTermMapping",
            attributes: [
              "curriculumBatchTermMappingId",
              "term",
              "yearNumber",
              "year",
            ],
            required: false,
            include: [
              {
                model: model.curriculumBatchMappingModel,
                as: "batchMapping",
                attributes: [
                  "curriculumBatchMappingId",
                  "curriculumId",
                  "batchId",
                ],
                include: [
                  {
                    model: model.batchModel,
                    as: "batch",
                    attributes: ["batchId", "batch", "sessionId"],
                    required: false,
                  },
                ],
                required: true,
              },
            ],
          },
          {
            model: model.examinationSessionSlotModel,
            as: "examinationSessionSlot",
            attributes: [
              "examinationSessionSlotId",
              "slotNumber",
              "startTime",
              "endTime",
            ],
            required: true,
          },
        ],
      },
      {
        model: model.studentExamSeatModel,
        as: "seats",
        attributes: ["studentExamSeatId"],
        required: true,
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["classRoomSectionId", "roomNumber", "capacity", "examCapacity"],
        required: true,
        include: [
          {
            model: model.examInvigilatorAssignmentModel,
            as: "examInvigilatorAssignments",
            attributes: [
              "userId",
              "role",
              "examDate",
              "examinationSessionSlotId",
            ],
            required: false,
            where: sequelize.and(
              sequelize.where(
                sequelize.col("classRoom.examInvigilatorAssignments.exam_date"),
                "=",
                sequelize.col("examSchedule.exam_date"),
              ),
              sequelize.where(
                sequelize.col(
                  "classRoom.examInvigilatorAssignments.examination_session_slot_id",
                ),
                "=",
                sequelize.col("examSchedule.examination_session_slot_id"),
              ),
            ),
            include: [
              {
                model: model.users,
                as: "user",
                attributes: ["userId", "userName"],
                required: false,
              },
            ],
          },
          {
            model: model.examRoomMaterialBundleModel,
            as: "materialBundles",
            attributes: [
              "examRoomMaterialBundleId",
              "bundleCode",
              "qrUuid",
              "status",
              "issuedTo",
              "issuedBy",
              "issuedAt",
            ],
            required: false,
            where: sequelize.and(
              ...(Object.keys(bundleWhere).length ? [bundleWhere] : []),
              sequelize.where(
                sequelize.col("classRoom.materialBundles.exam_date"),
                "=",
                sequelize.col("examSchedule.exam_date"),
              ),
              sequelize.where(
                sequelize.col(
                  "classRoom.materialBundles.examination_session_slot_id",
                ),
                "=",
                sequelize.col("examSchedule.examination_session_slot_id"),
              ),
            ),
            include: [
              {
                model: model.examRoomMaterialItemModel,
                as: "items",
                attributes: [
                  "itemType",
                  "plannedQuantity",
                  "issuedQuantity",
                  "usedQuantity",
                  "unusedQuantity",
                  "returnedQuantity",
                  "damagedQuantity",
                ],
                required: false,
              },
              {
                model: model.users,
                as: "issuerUser",
                attributes: ["userId", "userName"],
                required: false,
              },
              {
                model: model.users,
                as: "recipientUser",
                attributes: ["userId", "userName"],
                required: false,
              },
            ],
          },
        ],
      },
    ],
    order: [
      [
        { model: model.examScheduleModel, as: "examSchedule" },
        "examDate",
        "ASC",
      ],
      [
        { model: model.examScheduleModel, as: "examSchedule" },
        {
          model: model.examinationSessionSlotModel,
          as: "examinationSessionSlot",
        },
        "startTime",
        "ASC",
      ],
      [{ model: model.classRoomModel, as: "classRoom" }, "roomNumber", "ASC"],
    ],
  });

  const uniqueRows = [];
  const seenCapacityIds = new Set();
  for (const row of rows) {
    const id = row.examScheduleRoomCapacityId;
    if (seenCapacityIds.has(id)) continue;
    seenCapacityIds.add(id);
    uniqueRows.push(row);
  }

  return { rows: uniqueRows };
}

function buildBundleDetailIncludes() {
  return [
    {
      model: model.examRoomMaterialItemModel,
      as: "items",
    },
    {
      model: model.classRoomModel,
      as: "classRoom",
      attributes: ["classRoomSectionId", "roomNumber"],
    },
    {
      model: model.examinationSessionSlotModel,
      as: "examinationSessionSlot",
      attributes: [
        "examinationSessionSlotId",
        "examinationSessionId",
        "slotNumber",
        "startTime",
        "endTime",
      ],
    },
    {
      model: model.userModel,
      as: "recipientUser",
      attributes: ["userId", "userName"],
    },
    {
      model: model.userModel,
      as: "issuerUser",
      attributes: ["userId", "userName"],
    },
    {
      model: model.userModel,
      as: "receiverUser",
      attributes: ["userId", "userName"],
    },
    {
      model: model.userModel,
      as: "verifierUser",
      attributes: ["userId", "userName"],
    },
  ];
}

export async function getBundleById(examRoomMaterialBundleId, options = {}) {
  return scoped(model.examRoomMaterialBundleModel).findOne({
    where: { examRoomMaterialBundleId },
    include: buildBundleDetailIncludes(),
    transaction: options.transaction,
  });
}

export async function getBundleByQrUuid(qrUuid, options = {}) {
  return scoped(model.examRoomMaterialBundleModel).findOne({
    where: { qrUuid },
    include: buildBundleDetailIncludes(),
    transaction: options.transaction,
  });
}

export async function findBundleByMapping(
  examDate,
  examinationSessionSlotId,
  classRoomSectionId,
  transaction = null,
) {
  return scoped(model.examRoomMaterialBundleModel).findOne({
    where: { examDate, examinationSessionSlotId, classRoomSectionId },
    transaction,
  });
}

export async function findRoomCapacityByRoomDateSlot(
  classRoomSectionId,
  examDate,
  examinationSessionSlotId,
  options = {},
) {
  return scoped(model.examScheduleRoomCapacityModel).findOne({
    where: { classRoomSectionId: Number(classRoomSectionId) },
    attributes: ["examScheduleRoomCapacityId", "classRoomSectionId", "capacity"],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        where: {
          examDate,
          examinationSessionSlotId: Number(examinationSessionSlotId),
          scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
        },
        required: true,
        attributes: ["examScheduleId", "examDate", "examinationSessionSlotId"],
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["classRoomSectionId", "roomNumber"],
        required: true,
      },
    ],
    transaction: options.transaction,
  });
}

export async function countBundlesByRoom(classRoomSectionId, options = {}) {
  return scoped(model.examRoomMaterialBundleModel).count({
    where: { classRoomSectionId: Number(classRoomSectionId) },
    transaction: options.transaction,
    paranoid: false,
  });
}

export async function updateBundle(
  examRoomMaterialBundleId,
  updateData,
  options = {},
) {
  await scoped(model.examRoomMaterialBundleModel).update(updateData, {
    where: { examRoomMaterialBundleId: Number(examRoomMaterialBundleId) },
    transaction: options.transaction,
    individualHooks: true,
  });
  return getBundleById(examRoomMaterialBundleId, options);
}

export async function createBundle(bundleData, itemsData, transaction) {
  const bundle = await scoped(model.examRoomMaterialBundleModel).create(
    bundleData,
    { transaction },
  );

  const items = [];
  for (const item of itemsData) {
    items.push({
      ...item,
      examRoomMaterialBundleId: bundle.examRoomMaterialBundleId,
      createdBy: bundleData.createdBy,
      updatedBy: bundleData.updatedBy,
    });
  }

  const createdItems = await model.examRoomMaterialItemModel.bulkCreate(items, {
    transaction,
    individualHooks: true,
  });

  const plainItems = [];
  for (const row of createdItems) {
    plainItems.push(row.get({ plain: true }));
  }

  return {
    ...bundle.get({ plain: true }),
    items: plainItems,
  };
}

const MATERIAL_ITEM_UPDATE_FIELDS = [
  "plannedQuantity",
  "issuedQuantity",
  "usedQuantity",
  "unusedQuantity",
  "returnedQuantity",
  "damagedQuantity",
  "remarks",
  "updatedBy",
  "updatedAt",
];

function buildMaterialItemUpdatePayload(item) {
  const payload = {};
  for (const field of MATERIAL_ITEM_UPDATE_FIELDS) {
    if (item[field] !== undefined) {
      payload[field] = item[field];
    }
  }
  return payload;
}

export async function updateBundleItems(
  examRoomMaterialBundleId,
  items,
  transaction,
) {
  if (items && items.length > 0) {
    // Query existing items and update/create individually so Sequelize triggers
    // per-row audit hooks without falling into bulkCreate's updateOnDuplicate +
    // individualHooks camelCase column bug.
    const existingItems = await model.examRoomMaterialItemModel.findAll({
      where: { examRoomMaterialBundleId },
      transaction,
    });

    const existingById = new Map();
    const existingByType = new Map();
    for (const existing of existingItems) {
      existingById.set(existing.examRoomMaterialItemId, existing);
      existingByType.set(existing.itemType, existing);
    }

    for (const item of items) {
      const existingItem =
        (item.examRoomMaterialItemId != null &&
          existingById.get(item.examRoomMaterialItemId)) ||
        existingByType.get(item.itemType);

      if (existingItem) {
        const updatePayload = buildMaterialItemUpdatePayload(item);
        if (Object.keys(updatePayload).length > 0) {
          await existingItem.update(updatePayload, { transaction });
        }
      } else {
        const createPayload = {
          ...item,
          examRoomMaterialBundleId,
        };
        delete createPayload.examRoomMaterialItemId;
        await model.examRoomMaterialItemModel.create(createPayload, {
          transaction,
        });
      }
    }
  }

  // Return the updated items
  return model.examRoomMaterialItemModel.findAll({
    where: { examRoomMaterialBundleId },
    transaction,
  });
}

export async function getBundleItemsByBundleId(
  examRoomMaterialBundleId,
  options = {},
) {
  return model.examRoomMaterialItemModel.findAll({
    where: { examRoomMaterialBundleId },
    transaction: options.transaction,
  });
}

export async function getStudentCountForRoomCapacity(
  examScheduleRoomCapacityId,
) {
  const result = await model.studentExamSeatModel.findOne({
    where: { examScheduleRoomCapacityId },
    attributes: [
      [sequelize.fn("COUNT", sequelize.col("student_id")), "studentCount"],
    ],
    raw: true,
  });
  return parseInt(result.studentCount, 10) || 0;
}

export async function getSummaryCapacities(scheduleWhere) {
  return await scoped(model.examScheduleRoomCapacityModel).findAll({
    attributes: ["classRoomSectionId", "examScheduleRoomCapacityId"],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        attributes: ["examDate", "examinationSessionSlotId"],
        where: scheduleWhere,
        required: true,
      },
      {
        model: model.studentExamSeatModel,
        as: "seats",
        attributes: ["studentExamSeatId"],
        required: true,
      },
    ],
  }).then((rows) => {
    const unique = new Map();
    for (const row of rows) {
      const plain = row.get ? row.get({ plain: true }) : row;
      const key = `${plain.classRoomSectionId}_${plain.examSchedule?.examDate}_${plain.examSchedule?.examinationSessionSlotId}`;
      if (!unique.has(key)) {
        unique.set(key, {
          classRoomSectionId: plain.classRoomSectionId,
          "examSchedule.examDate": plain.examSchedule?.examDate,
          "examSchedule.examinationSessionSlotId":
            plain.examSchedule?.examinationSessionSlotId,
        });
      }
    }
    return Array.from(unique.values());
  });
}

export async function getSummaryBundles(
  classRoomSectionIds,
  examDates,
  slotIds,
) {
  return await scoped(model.examRoomMaterialBundleModel).findAll({
    where: {
      classRoomSectionId: { [Op.in]: classRoomSectionIds },
      examDate: { [Op.in]: examDates },
      examinationSessionSlotId: { [Op.in]: slotIds },
    },
    raw: true,
  });
}

export async function getSeatCounts(capacityIds, options = {}) {
  return getSeatCountsByCapacityIds(capacityIds, options);
}

export async function getActiveInvigilatorsForRoomSlot(
  classRoomSectionId,
  examDate,
  examinationSessionSlotId,
  transaction,
) {
  return scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      classRoomSectionId,
      examDate,
      examinationSessionSlotId,
    },
    attributes: ["userId"],
    transaction,
  });
}

export async function getInvigilators(
  examinationSessionSlotId,
  examDate,
  classRoomSectionId,
) {
  return scoped(model.examInvigilatorAssignmentModel).findAll({
    where: {
      examinationSessionSlotId,
      examDate,
      classRoomSectionId,
      role: "INVIGILATOR",
    },
    include: [
      {
        model: model.userModel,
        as: "user",
        attributes: ["userId", "userName"],
      },
    ],
  });
}

export async function getReadyBundleList(filters, pagination) {
  const {
    examinationSessionId,
    examDate,
    examinationSessionSlotId,
    search,
    selections,
  } = filters;

  const { limit, page } = pagination;
  const offset = (page - 1) * limit;

  // Created bundles in PREPARING or READY
  const bundleWhere = { status: { [Op.in]: ["PREPARING", "READY"] } };
  if (examDate) bundleWhere.examDate = examDate;
  if (examinationSessionSlotId) {
    bundleWhere.examinationSessionSlotId = examinationSessionSlotId;
  }
  if (search) {
    bundleWhere.bundleCode = { [Op.like]: `%${search}%` };
  }

  // Exams first (session + optional selections) → rooms linked via capacities
  const scheduleWhere = {
    examinationSessionId: Number(examinationSessionId),
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (examDate) scheduleWhere.examDate = examDate;
  if (examinationSessionSlotId) {
    scheduleWhere.examinationSessionSlotId = Number(examinationSessionSlotId);
  }

  const ok = await applyExamScheduleSelectionFilter(filters, scheduleWhere);
  if (!ok) {
    return { rows: [], count: 0 };
  }

  const { count, rows } = await scoped(
    model.examRoomMaterialBundleModel,
  ).findAndCountAll({
    where: bundleWhere,
    include: [
      {
        model: model.examinationSessionSlotModel,
        as: "examinationSessionSlot",
        where: { examinationSessionId: Number(examinationSessionId) },
        required: true,
        attributes: [
          "examinationSessionSlotId",
          "slotNumber",
          "startTime",
          "endTime",
        ],
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: [
          "classRoomSectionId",
          "roomNumber",
          "capacity",
          "examCapacity",
        ],
        required: true,
        include: [
          {
            // At least one invigilator for this room + date + slot
            model: model.examInvigilatorAssignmentModel,
            as: "examInvigilatorAssignments",
            attributes: ["examInvigilatorAssignmentId", "userId", "role"],
            required: true,
            where: sequelize.and(
              sequelize.where(
                sequelize.col("classRoom.examInvigilatorAssignments.exam_date"),
                "=",
                sequelize.col("exam_room_material_bundle.exam_date"),
              ),
              sequelize.where(
                sequelize.col(
                  "classRoom.examInvigilatorAssignments.examination_session_slot_id",
                ),
                "=",
                sequelize.col(
                  "exam_room_material_bundle.examination_session_slot_id",
                ),
              ),
            ),
            include: [
              {
                model: model.users,
                as: "user",
                attributes: ["userId", "userName"],
                required: false,
              },
            ],
          },
        ],
      },
      {
        // Bundle room must have exam schedule capacity for this session/selections
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacities",
        attributes: ["examScheduleRoomCapacityId", "examScheduleId"],
        required: true,
        include: [
          {
            model: model.examScheduleModel,
            as: "examSchedule",
            attributes: [
              "examScheduleId",
              "examDate",
              "examinationSessionSlotId",
            ],
            required: true,
            where: {
              ...scheduleWhere,
              examDate: {
                [Op.eq]: sequelize.col("exam_room_material_bundle.exam_date"),
              },
              examinationSessionSlotId: {
                [Op.eq]: sequelize.col(
                  "exam_room_material_bundle.examination_session_slot_id",
                ),
              },
            },
          },
        ],
      },
      {
        model: model.examRoomMaterialItemModel,
        as: "items",
        attributes: [
          "itemType",
          "plannedQuantity",
          "issuedQuantity",
          "usedQuantity",
          "unusedQuantity",
          "returnedQuantity",
          "damagedQuantity",
        ],
        required: false,
      },
      {
        model: model.users,
        as: "issuerUser",
        attributes: ["userId", "userName"],
        required: false,
      },
      {
        model: model.users,
        as: "recipientUser",
        attributes: ["userId", "userName"],
        required: false,
      },
    ],
    limit,
    offset,
    distinct: true,
    subQuery: false,
    order: [
      ["examDate", "ASC"],
      ["bundleCode", "ASC"],
    ],
  });

  return {
    rows,
    count,
  };
}

export async function getReceivedRoomsQuery(filters, options = {}) {
  const {
    examinationSessionId,
    examDate,
    examinationSessionSlotId,
    selections,
  } = filters;

  const scheduleWhere = {
    examinationSessionId,
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (examDate) scheduleWhere.examDate = examDate;
  if (examinationSessionSlotId) {
    scheduleWhere.examinationSessionSlotId = examinationSessionSlotId;
  }

  const ok = await applyExamScheduleSelectionFilter(
    filters,
    scheduleWhere,
    options,
  );
  if (!ok) return [];

  return scoped(model.examScheduleRoomCapacityModel).findAll({
    attributes: [
      "examScheduleRoomCapacityId",
      "examScheduleId",
      "classRoomSectionId",
      "capacity",
    ],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        where: scheduleWhere,
        required: true,
        attributes: [
          "examScheduleId",
          "examDate",
          "examinationSessionSlotId",
          "sessionId",
          "term",
        ],
        include: [
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
            required: true,
          },
          {
            model: model.examinationSessionSlotModel,
            as: "examinationSessionSlot",
            attributes: [
              "examinationSessionSlotId",
              "slotNumber",
              "startTime",
              "endTime",
            ],
            required: false,
          },
        ],
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["classRoomSectionId", "roomNumber"],
        required: true,
        where: buildScope(model.classRoomModel),
        include: [
          {
            model: model.examRoomMaterialBundleModel,
            as: "materialBundles",
            required: true,
            where: sequelize.and(
              { status: "RECEIVED" },
              sequelize.where(
                sequelize.col("classRoom.materialBundles.exam_date"),
                "=",
                sequelize.col("examSchedule.exam_date"),
              ),
              sequelize.where(
                sequelize.col(
                  "classRoom.materialBundles.examination_session_slot_id",
                ),
                "=",
                sequelize.col("examSchedule.examination_session_slot_id"),
              ),
            ),
            include: [
              {
                model: model.examRoomMaterialItemModel,
                as: "items",
                required: false,
              },
            ],
          },
        ],
      },
      {
        model: model.studentExamSeatModel,
        as: "seats",
        attributes: ["studentId"],
        required: false,
      },
    ],
    transaction: options.transaction,
  });
}

export async function findRoomCapacitiesForBundleRoom(
  classRoomSectionId,
  examDate,
  examinationSessionSlotId,
  options = {},
) {
  const scheduleWhere = {
    ...buildScope(model.examScheduleModel),
    examDate,
    examinationSessionSlotId: Number(examinationSessionSlotId),
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  if (options.examinationSessionId != null) {
    scheduleWhere.examinationSessionId = Number(options.examinationSessionId);
  }

  return scoped(model.examScheduleRoomCapacityModel).findAll({
    where: { classRoomSectionId: Number(classRoomSectionId) },
    attributes: [
      "examScheduleRoomCapacityId",
      "examScheduleId",
      "classRoomSectionId",
      "capacity",
    ],
    include: [
      {
        model: model.examScheduleModel,
        as: "examSchedule",
        where: scheduleWhere,
        required: true,
        attributes: [
          "examScheduleId",
          "examDate",
          "examinationSessionSlotId",
          "examinationSessionId",
          "batchId",
          "curriculumSubjectTermMappingId",
          "term",
        ],
        include: [
          {
            model: model.subjectModel,
            as: "subjectSchedule",
            attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
          },
          {
            model: model.batchModel,
            as: "batch",
            attributes: ["batchId", "batch", "sessionId"],
            required: false,
          },
          {
            model: model.curriculumSubjectTermMappingModel,
            as: "curriculumSubjectTermMapping",
            attributes: ["curriculumSubjectTermMappingId", "term"],
            required: false,
          },
          {
            model: model.examinationSessionSlotModel,
            as: "examinationSessionSlot",
            attributes: [
              "examinationSessionSlotId",
              "slotNumber",
              "startTime",
              "endTime",
            ],
          },
        ],
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: [
          "classRoomSectionId",
          "roomNumber",
          "capacity",
          "examCapacity",
        ],
      },
      {
        model: model.studentExamSeatModel,
        as: "seats",
        attributes: ["studentId"],
      },
    ],
    transaction: options.transaction,
  });
}
