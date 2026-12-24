"use strict";

const Decimal = require("decimal.js");

const ROMAN_TERM_VALUES = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
};

function toMoneyNumber(value) {
  if (value == null || value === "") return 0;
  try {
    const d = new Decimal(value);
    if (!d.isFinite()) return 0;
    return d.toDP(2).toNumber();
  } catch {
    return 0;
  }
}

function decimalAdd(a, b) {
  return new Decimal(a).plus(b).toDP(2).toNumber();
}

function decimalSubtract(a, b) {
  return new Decimal(a).minus(b).toDP(2).toNumber();
}

function decimalSum(numbers) {
  return numbers.reduce((sum, num) => decimalAdd(sum, num), 0);
}

function parseTermFromName(name) {
  if (!name) return null;
  const text = String(name).trim();
  if (!text) return null;

  const numericMatch = text.match(
    /\b(?:sem(?:ester)?|term|tri(?:mester)?|quar(?:ter)?)\s*[-:#]?\s*(\d+)\b/i
  );
  if (numericMatch) {
    const val = Number(numericMatch[1]);
    return Number.isInteger(val) && val > 0 ? val : null;
  }

  const ordinalMatch = text.match(
    /\b(\d+)\s*(?:st|nd|rd|th)?\s*(?:sem(?:ester)?|term|tri(?:mester)?|quar(?:ter)?)\b/i
  );
  if (ordinalMatch) {
    const val = Number(ordinalMatch[1]);
    return Number.isInteger(val) && val > 0 ? val : null;
  }

  const romanMatch = text.match(
    /\b(?:sem(?:ester)?|term|tri(?:mester)?|quar(?:ter)?)\s*[-:#]?\s*(XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I)\b/i
  );
  if (romanMatch) {
    return ROMAN_TERM_VALUES[romanMatch[1].toUpperCase()] ?? null;
  }

  return null;
}

function doesPolicyMatchScope(policyBatches, { courseId, batchId, year, term }) {
  if (!Array.isArray(policyBatches) || policyBatches.length === 0) {
    return true;
  }

  const targetCourseId = courseId != null ? Number(courseId) : null;
  const targetBatchId = batchId != null ? Number(batchId) : null;
  const targetYear = year != null ? Number(year) : null;
  const targetTerm = term != null ? Number(term) : null;

  return policyBatches.some((pb) => {
    if (!pb) return false;

    if (pb.batch_id != null) {
      if (targetBatchId == null || Number(pb.batch_id) !== targetBatchId) {
        return false;
      }
      if (
        pb.course_id != null &&
        targetCourseId != null &&
        Number(pb.course_id) !== targetCourseId
      ) {
        return false;
      }
    } else if (pb.course_id != null) {
      if (targetCourseId == null || Number(pb.course_id) !== targetCourseId) {
        return false;
      }
    }

    if (pb.year != null && (targetYear == null || Number(pb.year) !== targetYear)) {
      return false;
    }

    if (pb.term != null && (targetTerm == null || Number(pb.term) !== targetTerm)) {
      return false;
    }

    return true;
  });
}

function computePolicyAdjustmentsForInvoice({
  baseComponents,
  mappedPolicies,
  batchesByPolicyId,
  componentsByPolicyId,
  scope,
}) {
  let totalDiscount = 0;
  let totalAddCharge = 0;
  const seenKeys = new Set();

  for (const policy of mappedPolicies) {
    if (!policy || !policy.fee_policy_id) continue;
    const effect = policy.resolved_effect || policy.effect;
    if (effect !== "reduce_fee" && effect !== "add_charge") continue;

    const dedupeKey = `${policy.fee_policy_id}_${effect}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const policyBatches = batchesByPolicyId.get(Number(policy.fee_policy_id)) || [];
    if (!doesPolicyMatchScope(policyBatches, scope)) {
      continue;
    }

    let targetComponents = baseComponents;
    if (policy.applies_to === "selected_components") {
      const allowedCatalogIds =
        componentsByPolicyId.get(Number(policy.fee_policy_id)) || new Set();
      targetComponents = baseComponents.filter((c) =>
        allowedCatalogIds.has(Number(c.fee_type_catalog_id))
      );
      if (!targetComponents.length) {
        continue;
      }
    }

    const targetTotalAmount = decimalSum(
      targetComponents.map((c) => toMoneyNumber(c.amount))
    );

    let policyAmount = 0;
    if (policy.calculation_type === "percentage") {
      const rate = Number(policy.percentage_rate) || 0;
      policyAmount = toMoneyNumber((targetTotalAmount * rate) / 100);
    } else if (policy.calculation_type === "fixed_amount") {
      policyAmount = toMoneyNumber(policy.fixed_amount || 0);
    }

    if (policy.max_cap_amount != null && Number(policy.max_cap_amount) > 0) {
      const cap = toMoneyNumber(policy.max_cap_amount);
      if (policyAmount > cap) {
        policyAmount = cap;
      }
    }

    if (policyAmount > 0) {
      if (effect === "reduce_fee") {
        totalDiscount = decimalAdd(totalDiscount, policyAmount);
      } else if (effect === "add_charge") {
        totalAddCharge = decimalAdd(totalAddCharge, policyAmount);
      }
    }
  }

  return { totalDiscount, totalAddCharge };
}

function resolvePaymentStatus(paidAmount, totalAmount) {
  const paid = new Decimal(toMoneyNumber(paidAmount));
  const total = new Decimal(toMoneyNumber(totalAmount));
  if (paid.lte(0)) return "unpaid";
  if (paid.lt(total)) return "partial";
  return "paid";
}

function groupRowsByNumberKey(rows, keyField) {
  const map = new Map();
  for (const row of rows || []) {
    const key = Number(row[keyField]);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  return map;
}

/**
 * Reconciles generated scheduled student invoices whose `discount_amount` and `total`
 * were computed before term/scope checks were enforced on `fee_policy_students`.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const tableRows = await queryInterface.sequelize.query(
        `SELECT table_name AS tableName
         FROM information_schema.tables
         WHERE table_schema = DATABASE()`,
        { type: queryInterface.sequelize.QueryTypes.SELECT, transaction }
      );
      const existingTables = new Set(
        tableRows.map((r) => String(r.tableName || r.TABLE_NAME || "").toLowerCase())
      );

      const requiredTables = [
        "student_fee_invoice",
        "student_fee_invoice_items",
        "fee_plan_item",
        "students",
        "fee_policy",
        "fee_policy_students",
        "fee_policy_batches",
        "fee_policy_components",
      ];
      if (requiredTables.some((t) => !existingTables.has(t))) {
        return;
      }

      const invoiceColumns = await queryInterface.describeTable("student_fee_invoice", {
        transaction,
      });
      if (!invoiceColumns.base_amount || !invoiceColumns.discount_amount) {
        return;
      }

      const feePlanColumns = await queryInterface.describeTable("fee_plan_item", {
        transaction,
      });
      const policyBatchColumns = await queryInterface.describeTable("fee_policy_batches", {
        transaction,
      });
      const policyStudentColumns = await queryInterface.describeTable("fee_policy_students", {
        transaction,
      });

      const hasDemandCol = Boolean(invoiceColumns.is_demand);
      const hasScheduleCol = Boolean(invoiceColumns.billing_schedule_item_id);
      const hasFeePlanTermCol = Boolean(feePlanColumns.term);
      const hasPolicyBatchCourseCol = Boolean(policyBatchColumns.course_id);
      const hasPolicyBatchTermCol = Boolean(policyBatchColumns.term);
      const hasPolicyStudentEffectCol = Boolean(policyStudentColumns.effect);

      const selectFpiTerm = hasFeePlanTermCol ? "fpi.term AS fpi_term," : "NULL AS fpi_term,";
      const joinBsi =
        hasScheduleCol && existingTables.has("billing_schedule_items")
          ? "LEFT JOIN billing_schedule_items bsi ON bsi.billing_schedule_item_id = sfi.billing_schedule_item_id"
          : "";
      const selectBsiName =
        hasScheduleCol && existingTables.has("billing_schedule_items")
          ? "bsi.name AS bsi_name,"
          : "NULL AS bsi_name,";
      const demandFilter = hasDemandCol ? "AND COALESCE(sfi.is_demand, 0) = 0" : "";

      const candidateInvoices = await queryInterface.sequelize.query(
        `SELECT
           sfi.student_fee_invoice_id,
           sfi.student_id,
           sfi.fee_plan_item_id,
           sfi.base_amount,
           sfi.discount_amount,
           sfi.total,
           sfi.paid_amount,
           sfi.payment_status,
           fpi.batch_id AS fpi_batch_id,
           fpi.year AS fpi_year,
           ${selectFpiTerm}
           fpi.name AS fpi_name,
           ${selectBsiName}
           st.course_id AS student_course_id,
           st.batch_id AS student_batch_id,
           ses.course_id AS batch_course_id
         FROM student_fee_invoice sfi
         INNER JOIN fee_plan_item fpi ON fpi.fee_plan_item_id = sfi.fee_plan_item_id
         ${joinBsi}
         INNER JOIN students st ON st.student_id = sfi.student_id
         LEFT JOIN batch b ON b.batch_id = COALESCE(st.batch_id, fpi.batch_id)
         LEFT JOIN session ses ON ses.session_id = b.session_id
         WHERE sfi.status = 'generated'
           AND sfi.fee_plan_item_id IS NOT NULL
           AND sfi.payment_status <> 'settled'
           AND COALESCE(sfi.discount_amount, 0) > 0
           ${demandFilter}
           AND NOT EXISTS (
             SELECT 1
             FROM student_fee_invoice_items sfii
             WHERE sfii.student_fee_invoice_id = sfi.student_fee_invoice_id
               AND COALESCE(sfii.waiver, 0) > 0
           )`,
        { type: queryInterface.sequelize.QueryTypes.SELECT, transaction }
      );

      if (!candidateInvoices.length) {
        return;
      }

      const invoiceIds = candidateInvoices.map((inv) =>
        Number(inv.student_fee_invoice_id)
      );
      const studentIds = [
        ...new Set(candidateInvoices.map((inv) => Number(inv.student_id))),
      ];

      const invoiceItems = await queryInterface.sequelize.query(
        `SELECT
           student_fee_invoice_id,
           fee_type_catalog_id,
           amount
         FROM student_fee_invoice_items
         WHERE student_fee_invoice_id IN (:invoiceIds)`,
        {
          replacements: { invoiceIds },
          type: queryInterface.sequelize.QueryTypes.SELECT,
          transaction,
        }
      );
      const itemsByInvoiceId = groupRowsByNumberKey(
        invoiceItems,
        "student_fee_invoice_id"
      );

      const paidByInvoiceId = new Map();
      if (existingTables.has("payment_item") && existingTables.has("student_fee_payment")) {
        const paymentSums = await queryInterface.sequelize.query(
          `SELECT
             pi.reference_id AS student_fee_invoice_id,
             COALESCE(SUM(pi.amount), 0) AS paid_sum
           FROM payment_item pi
           INNER JOIN student_fee_payment sfp ON sfp.student_fee_payment_id = pi.payment_id
           WHERE pi.reference_type = 'STUDENT_FEE_INVOICE'
             AND pi.reference_id IN (:invoiceIds)
             AND sfp.payment_type = 'INCOMING'
           GROUP BY pi.reference_id`,
          {
            replacements: { invoiceIds },
            type: queryInterface.sequelize.QueryTypes.SELECT,
            transaction,
          }
        );
        for (const row of paymentSums) {
          paidByInvoiceId.set(
            Number(row.student_fee_invoice_id),
            toMoneyNumber(row.paid_sum)
          );
        }
      }

      const selectMappedEffect = hasPolicyStudentEffectCol
        ? "fps.effect AS resolved_effect,"
        : "fp.effect AS resolved_effect,";
      const mappedPolicyRows = await queryInterface.sequelize.query(
        `SELECT
           fps.student_id,
           ${selectMappedEffect}
           fp.fee_policy_id,
           fp.applies_to,
           fp.effect,
           fp.calculation_type,
           fp.percentage_rate,
           fp.fixed_amount,
           fp.max_cap_amount
         FROM fee_policy_students fps
         INNER JOIN fee_policy fp ON fp.fee_policy_id = fps.fee_policy_id
         WHERE fps.student_id IN (:studentIds)
           AND fp.publish_status = 'published'
           AND fp.is_active = 1`,
        {
          replacements: { studentIds },
          type: queryInterface.sequelize.QueryTypes.SELECT,
          transaction,
        }
      );

      const policiesByStudentId = groupRowsByNumberKey(mappedPolicyRows, "student_id");
      const policyIds = [
        ...new Set(mappedPolicyRows.map((p) => Number(p.fee_policy_id))),
      ];

      let batchesByPolicyId = new Map();
      let componentsByPolicyId = new Map();

      if (policyIds.length) {
        const selectCourseId = hasPolicyBatchCourseCol
          ? "course_id,"
          : "NULL AS course_id,";
        const selectTerm = hasPolicyBatchTermCol ? "term" : "NULL AS term";

        const [policyBatches, policyComponents] = await Promise.all([
          queryInterface.sequelize.query(
            `SELECT
               fee_policy_id,
               ${selectCourseId}
               batch_id,
               year,
               ${selectTerm}
             FROM fee_policy_batches
             WHERE fee_policy_id IN (:policyIds)`,
            {
              replacements: { policyIds },
              type: queryInterface.sequelize.QueryTypes.SELECT,
              transaction,
            }
          ),
          queryInterface.sequelize.query(
            `SELECT
               fee_policy_id,
               fee_type_catalog_id
             FROM fee_policy_components
             WHERE fee_policy_id IN (:policyIds)`,
            {
              replacements: { policyIds },
              type: queryInterface.sequelize.QueryTypes.SELECT,
              transaction,
            }
          ),
        ]);

        batchesByPolicyId = groupRowsByNumberKey(policyBatches, "fee_policy_id");
        componentsByPolicyId = new Map();
        for (const pc of policyComponents) {
          const pid = Number(pc.fee_policy_id);
          if (!componentsByPolicyId.has(pid)) {
            componentsByPolicyId.set(pid, new Set());
          }
          componentsByPolicyId.get(pid).add(Number(pc.fee_type_catalog_id));
        }
      }

      for (const inv of candidateInvoices) {
        const invoiceId = Number(inv.student_fee_invoice_id);
        const baseComponents = itemsByInvoiceId.get(invoiceId) || [];
        const itemsBaseAmount = decimalSum(
          baseComponents.map((c) => toMoneyNumber(c.amount))
        );
        const storedBaseAmount = toMoneyNumber(inv.base_amount);
        const baseAmount = storedBaseAmount > 0 ? storedBaseAmount : itemsBaseAmount;

        const targetCourseId =
          inv.student_course_id != null
            ? Number(inv.student_course_id)
            : inv.batch_course_id != null
              ? Number(inv.batch_course_id)
              : null;
        const targetBatchId =
          inv.student_batch_id != null
            ? Number(inv.student_batch_id)
            : inv.fpi_batch_id != null
              ? Number(inv.fpi_batch_id)
              : null;
        const targetYear = inv.fpi_year != null ? Number(inv.fpi_year) : null;
        const targetTerm =
          inv.fpi_term != null
            ? Number(inv.fpi_term)
            : parseTermFromName(inv.bsi_name) ?? parseTermFromName(inv.fpi_name);

        const mappedPolicies = policiesByStudentId.get(Number(inv.student_id)) || [];
        const { totalDiscount, totalAddCharge } = computePolicyAdjustmentsForInvoice({
          baseComponents,
          mappedPolicies,
          batchesByPolicyId,
          componentsByPolicyId,
          scope: {
            courseId: targetCourseId,
            batchId: targetBatchId,
            year: targetYear,
            term: targetTerm,
          },
        });

        let newTotal = decimalSubtract(baseAmount, totalDiscount);
        if (totalAddCharge > 0) {
          newTotal = decimalAdd(newTotal, totalAddCharge);
        }
        if (newTotal < 0) {
          newTotal = 0;
        }

        const oldDiscount = toMoneyNumber(inv.discount_amount);
        const oldTotal = toMoneyNumber(inv.total);
        const effectivePaidAmount = Math.max(
          toMoneyNumber(inv.paid_amount),
          paidByInvoiceId.get(invoiceId) || 0
        );
        const newPaymentStatus = resolvePaymentStatus(effectivePaidAmount, newTotal);

        const needsUpdate =
          new Decimal(totalDiscount).cmp(oldDiscount) !== 0 ||
          new Decimal(newTotal).cmp(oldTotal) !== 0 ||
          String(inv.payment_status) !== newPaymentStatus;

        if (!needsUpdate) {
          continue;
        }

        await queryInterface.sequelize.query(
          `UPDATE student_fee_invoice
           SET base_amount = :baseAmount,
               discount_amount = :discountAmount,
               total = :total,
               payment_status = :paymentStatus,
               updated_at = NOW()
           WHERE student_fee_invoice_id = :invoiceId`,
          {
            replacements: {
              baseAmount,
              discountAmount: totalDiscount,
              total: newTotal,
              paymentStatus: newPaymentStatus,
              invoiceId,
            },
            transaction,
          }
        );
      }
    });
  },

  async down() {
    // Data reconciliation migration: intentionally left as a no-op so out-of-scope
    // scholarship discounts removed by `up()` are not re-applied on rollback.
  },
};
