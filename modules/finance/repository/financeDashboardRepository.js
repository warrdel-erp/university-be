import { Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";

export async function resolveAcademicYear() {
  const row = await scoped(model.acedmicYearModel).findOne({
    where: { isActive: true },
    attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate", "isActive"],
    order: [["academicYearId", "DESC"]],
    raw: true,
  });
  return row || null;
}

export async function fetchGeneratedInvoices() {
  const rows = await scoped(model.studentFeeInvoiceModel).findAll({
    where: { status: "generated" },
    attributes: [
      "studentFeeInvoiceId",
      "studentId",
      "baseAmount",
      "discountAmount",
      "total",
      "paidAmount",
      "createDate",
      "dueDate",
      "paymentStatus",
      "campusId",
    ],
    include: [
      {
        model: model.studentModel,
        as: "studentFeeInvoiceStudent",
        attributes: ["studentId", "campusId", "courseId", "batchId", "studyBatchId", "sessionId"],
        required: true,
        include: [
          {
            model: model.sessionModel,
            as: "studentSession",
            attributes: ["sessionId", "sessionName", "academicYearId"],
            required: false,
          },
          {
            model: model.courseModel,
            as: "course",
            attributes: ["courseId", "courseName", "courseCode"],
            required: false,
          },
          {
            model: model.batchModel,
            as: "batch",
            attributes: ["batchId", "batch"],
            required: false,
          },
          {
            model: model.batchModel,
            as: "studyBatch",
            attributes: ["batchId", "batch"],
            required: false,
          },
        ],
      },
    ],
    order: [["createDate", "ASC"]],
  });

  return rows.map((row) => (row.get ? row.get({ plain: true }) : row));
}

export async function fetchPaymentsInRange({ startDate, endDate, paymentType } = {}) {
  const where = {};
  if (paymentType) where.paymentType = paymentType;
  if (startDate && endDate) {
    where[Op.or] = [
      { paymentDate: { [Op.between]: [startDate, endDate] } },
      { paymentDate: null, created_at: { [Op.between]: [`${startDate} 00:00:00`, `${endDate} 23:59:59`] } },
    ];
  }

  return scoped(model.studentFeePaymentModel).findAll({
    where,
    attributes: ["studentFeePaymentId", "paymentType", "payeeType", "payeeId", "amount", "paymentDate", "created_at"],
    raw: true,
  });
}

export async function getUnreconciledPaymentStats() {
  const rows = await scoped(model.studentFeePaymentModel).findAll({
    where: { paymentType: "INCOMING", payeeType: "STUDENT" },
    attributes: [
      "studentFeePaymentId",
      "amount",
      [fn("COUNT", col("paymentItems.payment_item_id")), "itemCount"],
    ],
    include: [
      {
        model: model.paymentItemModel,
        as: "paymentItems",
        attributes: [],
        required: false,
      },
    ],
    group: ["student_fee_payment.student_fee_payment_id", "student_fee_payment.amount"],
    having: model.sequelize.literal("COUNT(`paymentItems`.`payment_item_id`) = 0"),
    raw: true,
  });

  let amount = 0;
  for (const r of rows) {
    amount += Number(r.amount) || 0;
  }
  return { count: rows.length, amount };
}

export async function fetchPendingFeePolicies() {
  return scoped(model.feePolicyModel).findAll({
    where: {
      publishStatus: "draft",
      isActive: true,
      effect: { [Op.in]: ["reduce_fee", "refund"] },
    },
    attributes: ["feePolicyId", "policyName", "effect", "calculationType", "fixedAmount", "percentageRate"],
    raw: true,
  });
}

export async function fetchUpcomingBillingObligations({ today, horizonEnd } = {}) {
  return scoped(model.billingScheduleItemsModel).findAll({
    where: {
      status: { [Op.in]: ["pending", "scheduled"] },
      plannedDate: { [Op.between]: [today, horizonEnd] },
    },
    attributes: ["billingScheduleItemId", "feePlanItemId", "name", "amount", "plannedDate", "status"],
    order: [["plannedDate", "ASC"]],
    raw: true,
  });
}
