import { Op } from "sequelize";
import sequelize from "../../../database/sequelizeConfig.js";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";

function getBillingScheduleIncludes() {
  return [
    {
      model: model.feePlanItemModel,
      as: "feePlanItem",
      required: false,
      where: buildScope(model.feePlanItemModel),
      attributes: [
        "feePlanItemId",
        "name",
        "createDate",
        "batchId",
        "year",
        "publishStatus",
      ],
      include: [
        {
          model: model.batchModel,
          as: "batch",
          required: false,
          attributes: ["batchId", "batch", "sessionId", "status"],
          include: [
            {
              model: model.sessionModel,
              as: "session",
              required: false,
              attributes: ["sessionId", "sessionName"],
              include: [
                {
                  model: model.courseModel,
                  as: "course",
                  required: false,
                  attributes: [
                    "courseId",
                    "courseName",
                    "courseCode",
                    "courseDuration",
                    "termType",
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      model: model.billingScheduleSubItemsModel,
      as: "subItems",
      required: false,
      where: buildScope(model.billingScheduleSubItemsModel),
      include: [
        {
          model: model.feePlanSubItemsModel,
          as: "feePlanSubItem",
          required: false,
          where: buildScope(model.feePlanSubItemsModel),
          attributes: [
            "feePlanSubitemId",
            "feeTypeId",
            "amount",
            "isMainSubItem",
          ],
          include: [
            {
              model: model.feeTypeCatalogModel,
              as: "feeTypeCatalog",
              required: false,
              attributes: [
                "feeTypeCatalogId",
                "name",
                "description",
                "ledgerType",
                "refundable",
              ],
            },
          ],
        },
      ],
    },
    {
      model: model.billingSchedulePaymentTermsModel,
      as: "paymentTerms",
      required: false,
      attributes: [
        "billingSchedulePaymentTermsId",
        "billingScheduleItemId",
        "installment",
        "isDefault",
        "createdAt",
        "updatedAt",
      ],
    },
  ];
}

export async function createBillingScheduleItem(data, options = {}) {
  return scoped(model.billingScheduleItemsModel).create(data, {
    transaction: options.transaction,
  });
}

export async function bulkCreateBillingScheduleSubItems(records, options = {}) {
  if (!records || records.length === 0) return [];
  return scoped(model.billingScheduleSubItemsModel).bulkCreate(records, {
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function findBillingScheduleItemById(billingScheduleItemId, options = {}) {
  return scoped(model.billingScheduleItemsModel).findOne({
    where: { billingScheduleItemId },
    include: getBillingScheduleIncludes(),
    transaction: options.transaction,
  });
}

export async function findBillingScheduleItems(filters = {}, pagination = {}, options = {}) {
  const where = {};

  if (filters.feePlanItemId) {
    where.feePlanItemId = filters.feePlanItemId;
  }

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.fromDate && filters.toDate) {
    where.plannedDate = {
      [Op.between]: [filters.fromDate, filters.toDate],
    };
  } else if (filters.fromDate) {
    where.plannedDate = {
      [Op.gte]: filters.fromDate,
    };
  } else if (filters.toDate) {
    where.plannedDate = {
      [Op.lte]: filters.toDate,
    };
  }

  const page = Math.max(1, Number(pagination.page) || 1);
  const limit = Math.max(1, Number(pagination.limit) || 10);
  const offset = (page - 1) * limit;

  const { count: total, rows } = await scoped(
    model.billingScheduleItemsModel
  ).findAndCountAll({
    where,
    include: getBillingScheduleIncludes(),
    distinct: true,
    order: [
      ["plannedDate", "ASC"],
      ["billingScheduleItemId", "ASC"],
    ],
    limit,
    offset,
    transaction: options.transaction,
  });

  return { total, page, limit, rows };
}

export async function findBillingScheduleItemsByIds(billingScheduleItemIds = [], options = {}) {
  if (!billingScheduleItemIds.length) return [];
  return scoped(model.billingScheduleItemsModel).findAll({
    where: { billingScheduleItemId: { [Op.in]: billingScheduleItemIds } },
    include: getBillingScheduleIncludes(),
    transaction: options.transaction,
  });
}

export async function findBillingScheduleItemsByBatchYear(batchId, year, options = {}) {
  return scoped(model.billingScheduleItemsModel).findAll({
    include: [
      {
        model: model.feePlanItemModel,
        as: "feePlanItem",
        required: true,
        where: {
          ...buildScope(model.feePlanItemModel),
          batchId: Number(batchId),
          year: Number(year),
        },
        attributes: ["feePlanItemId", "name", "batchId", "year", "publishStatus"],
      },
      {
        model: model.billingScheduleSubItemsModel,
        as: "subItems",
        required: false,
      },
      {
        model: model.billingSchedulePaymentTermsModel,
        as: "paymentTerms",
        required: false,
      },
    ],
    transaction: options.transaction,
  });
}

export async function bulkPublishBillingScheduleItems(billingScheduleItemIds = [], options = {}) {
  if (!billingScheduleItemIds.length) return [0];
  return scoped(model.billingScheduleItemsModel).update(
    { status: "published" },
    {
      where: { billingScheduleItemId: { [Op.in]: billingScheduleItemIds } },
      transaction: options.transaction,
      individualHooks: true,
    }
  );
}

export async function updateBillingScheduleItem(billingScheduleItemId, data, options = {}) {
  return scoped(model.billingScheduleItemsModel).update(data, {
    where: { billingScheduleItemId },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function deleteBillingScheduleItem(billingScheduleItemId, options = {}) {
  return scoped(model.billingScheduleItemsModel).destroy({
    where: { billingScheduleItemId },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function deleteBillingScheduleSubItemsByItemId(billingScheduleItemId, options = {}) {
  return scoped(model.billingScheduleSubItemsModel).destroy({
    where: { billingScheduleItemId },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function createBillingScheduleSubItem(data, options = {}) {
  return scoped(model.billingScheduleSubItemsModel).create(data, {
    transaction: options.transaction,
  });
}

export async function findBillingScheduleSubItemById(billingScheduleSubItemId, options = {}) {
  return scoped(model.billingScheduleSubItemsModel).findOne({
    where: { billingScheduleSubItemId },
    transaction: options.transaction,
  });
}

export async function deleteBillingScheduleSubItemById(billingScheduleSubItemId, options = {}) {
  return scoped(model.billingScheduleSubItemsModel).destroy({
    where: { billingScheduleSubItemId },
    transaction: options.transaction,
    individualHooks: true,
  });
}

export async function findFeePlanItemById(feePlanItemId, options = {}) {
  return scoped(model.feePlanItemModel).findOne({
    where: { feePlanItemId },
    transaction: options.transaction,
  });
}

export async function findFeePlanSubItemsByPlanItemId(feePlanItemId, options = {}) {
  return scoped(model.feePlanSubItemsModel).findAll({
    where: { feePlanItemId },
    transaction: options.transaction,
  });
}

export async function findBillingScheduleBatchesOverview(filters = {}) {
  const sessionWhere = { ...buildScope(model.sessionModel) };
  if (filters.sessionId != null) sessionWhere.sessionId = Number(filters.sessionId);

  const courseWhere = { ...buildScope(model.courseModel) };
  if (filters.courseId != null) courseWhere.courseId = Number(filters.courseId);

  const batchWhere = { status: filters.batchStatus || "published" };
  if (filters.batchId != null) batchWhere.batchId = Number(filters.batchId);

  return model.batchModel.findAll({
    where: batchWhere,
    attributes: [
      "batchId",
      "sessionId",
      "batch",
      "status",
      [
        sequelize.literal(
          "(SELECT COUNT(DISTINCT s.student_id) FROM students s WHERE COALESCE(s.study_batch_id, s.batch_id) = `batch`.`batch_id` AND s.deleted_at IS NULL AND (s.student_status IS NULL OR s.student_status = 'active'))"
        ),
        "studentCount",
      ],
    ],
    include: [
      {
        model: model.sessionModel,
        as: "session",
        attributes: ["sessionId", "sessionName", "courseId"],
        required: true,
        where: sessionWhere,
        include: [
          {
            model: model.courseModel,
            as: "course",
            attributes: [
              "courseId",
              "courseName",
              "courseCode",
              "courseDuration",
              "totalTerms",
              "termType",
            ],
            required: true,
            where: courseWhere,
          },
        ],
      },
      {
        model: model.feePlanItemModel,
        as: "feePlanItems",
        required: false,
        where: buildScope(model.feePlanItemModel),
        attributes: ["feePlanItemId", "name", "year", "batchId"],
        include: [
          {
            model: model.billingScheduleItemsModel,
            as: "billingScheduleItems",
            required: false,
            where: buildScope(model.billingScheduleItemsModel),
            attributes: [
              "billingScheduleItemId",
              "feePlanItemId",
              "amount",
              "plannedDate",
              "status",
            ],
          },
        ],
      },
    ],
    order: [
      [{ model: model.sessionModel, as: "session" }, { model: model.courseModel, as: "course" }, "courseName", "ASC"],
      [{ model: model.sessionModel, as: "session" }, "sessionName", "ASC"],
      ["batch", "ASC"],
    ],
  });
}

export async function findBatchReviewData(batchId, year, term) {
  const feePlanWhere = { batchId: Number(batchId), year: Number(year) };
  if (term != null && term !== "") {
    feePlanWhere.term = Number(term);
  }

  const [batch, feePlanItems] = await Promise.all([
    model.batchModel.findByPk(Number(batchId), {
      attributes: ["batchId", "batch"],
      include: [
        {
          model: model.sessionModel,
          as: "session",
          attributes: ["sessionId", "sessionName"],
          include: [
            {
              model: model.courseModel,
              as: "course",
              attributes: ["courseId", "courseName", "courseCode"],
            },
          ],
        },
      ],
    }),
    scoped(model.feePlanItemModel).findAll({
      where: feePlanWhere,
      include: [
        {
          model: model.billingScheduleItemsModel,
          as: "billingScheduleItems",
          required: false,
          where: buildScope(model.billingScheduleItemsModel),
          include: [
            {
              model: model.billingScheduleSubItemsModel,
              as: "subItems",
              required: false,
              where: buildScope(model.billingScheduleSubItemsModel),
            },
            {
              model: model.billingSchedulePaymentTermsModel,
              as: "paymentTerms",
              required: false,
              attributes: [
                "billingSchedulePaymentTermsId",
                "billingScheduleItemId",
                "installment",
                "isDefault",
                "createdAt",
                "updatedAt",
              ],
            },
          ],
        },
        {
          model: model.feePlanSubItemsModel,
          as: "feePlanSubItems",
          required: false,
          where: buildScope(model.feePlanSubItemsModel),
          include: [{ model: model.feeTypeCatalogModel, as: "feeTypeCatalog" }],
        },
      ],
      order: [
        ["term", "ASC"],
        ["feePlanItemId", "ASC"],
        [{ model: model.billingScheduleItemsModel, as: "billingScheduleItems" }, "billingScheduleItemId", "ASC"],
      ],
    }),
  ]);

  return { batch, feePlanItems };
}

export async function findBillingScheduleReviewData(
  { feePlanItemId, billingScheduleItemId, batchId, year },
  options = {}
) {
  let targetBatchId = batchId ? Number(batchId) : null;
  let targetYear = year != null ? Number(year) : null;
  let targetFeePlanItemId = feePlanItemId ? Number(feePlanItemId) : null;
  let targetBillingScheduleItemId = billingScheduleItemId ? Number(billingScheduleItemId) : null;

  // 1. If billingScheduleItemId provided, find its feePlanItemId
  if (targetBillingScheduleItemId && !targetFeePlanItemId) {
    const schedule = await scoped(model.billingScheduleItemsModel).findByPk(
      targetBillingScheduleItemId,
      {
        attributes: ["billingScheduleItemId", "feePlanItemId"],
        transaction: options.transaction,
      }
    );
    if (schedule) {
      targetFeePlanItemId = schedule.feePlanItemId;
    }
  }

  // 2. If targetFeePlanItemId provided, resolve batchId and year
  if (targetFeePlanItemId && (!targetBatchId || targetYear == null)) {
    const singleFeePlanItem = await scoped(model.feePlanItemModel).findByPk(
      targetFeePlanItemId,
      {
        attributes: ["feePlanItemId", "batchId", "year", "academicPeriod", "name"],
        transaction: options.transaction,
      }
    );
    if (singleFeePlanItem) {
      targetBatchId = targetBatchId || singleFeePlanItem.batchId;
      targetYear = targetYear != null ? targetYear : singleFeePlanItem.year;
    }
  }

  // Common FeePlanItem Includes
  const feePlanItemIncludes = [
    {
      model: model.batchModel,
      as: "batch",
      required: false,
      attributes: ["batchId", "batch", "sessionId", "status"],
      include: [
        {
          model: model.sessionModel,
          as: "session",
          required: false,
          attributes: ["sessionId", "sessionName"],
          include: [
            {
              model: model.courseModel,
              as: "course",
              required: false,
              attributes: [
                "courseId",
                "courseName",
                "courseCode",
                "courseDuration",
                "termType",
              ],
            },
          ],
        },
      ],
    },
    {
      model: model.feePlanSubItemsModel,
      as: "feePlanSubItems",
      required: false,
      where: buildScope(model.feePlanSubItemsModel),
      include: [
        {
          model: model.feeTypeCatalogModel,
          as: "feeTypeCatalog",
          required: false,
          attributes: [
            "feeTypeCatalogId",
            "name",
            "description",
            "ledgerType",
            "refundable",
          ],
        },
      ],
    },
    {
      model: model.billingScheduleItemsModel,
      as: "billingScheduleItems",
      required: false,
      where: buildScope(model.billingScheduleItemsModel),
      include: [
        {
          model: model.billingScheduleSubItemsModel,
          as: "subItems",
          required: false,
          where: buildScope(model.billingScheduleSubItemsModel),
          include: [
            {
              model: model.feePlanSubItemsModel,
              as: "feePlanSubItem",
              required: false,
              where: buildScope(model.feePlanSubItemsModel),
              include: [
                {
                  model: model.feeTypeCatalogModel,
                  as: "feeTypeCatalog",
                  required: false,
                  attributes: [
                    "feeTypeCatalogId",
                    "name",
                    "description",
                    "ledgerType",
                    "refundable",
                  ],
                },
              ],
            },
          ],
        },
        {
          model: model.billingSchedulePaymentTermsModel,
          as: "paymentTerms",
          required: false,
          attributes: [
            "billingSchedulePaymentTermsId",
            "billingScheduleItemId",
            "installment",
            "isDefault",
            "createdAt",
            "updatedAt",
          ],
        },
      ],
    },
  ];

  // 3. Query all fee plan items for batchId and year (if available)
  if (targetBatchId) {
    const where = { batchId: targetBatchId };
    if (targetYear != null) {
      where.year = targetYear;
    }
    const feePlanItems = await scoped(model.feePlanItemModel).findAll({
      where,
      include: feePlanItemIncludes,
      order: [
        ["createDate", "ASC"],
        ["feePlanItemId", "ASC"],
      ],
      transaction: options.transaction,
    });
    return {
      feePlanItems,
      targetBatchId,
      targetYear,
      targetFeePlanItemId,
      targetBillingScheduleItemId,
    };
  }

  // 4. Fallback if no batchId: Query by targetFeePlanItemId alone
  if (targetFeePlanItemId) {
    const item = await scoped(model.feePlanItemModel).findByPk(targetFeePlanItemId, {
      include: feePlanItemIncludes,
      transaction: options.transaction,
    });
    return {
      feePlanItems: item ? [item] : [],
      targetBatchId: item?.batchId || null,
      targetYear: item?.year || null,
      targetFeePlanItemId,
      targetBillingScheduleItemId,
    };
  }

  return {
    feePlanItems: [],
    targetBatchId: null,
    targetYear: null,
    targetFeePlanItemId: null,
    targetBillingScheduleItemId: null,
  };
}
