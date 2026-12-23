import * as feePolicyRepo from "../repository/feePolicyRepository.js";
import {
  decimalAdd,
  decimalMultiply,
  decimalSubtract,
  decimalSum,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";

function toPlain(row) {
  if (!row) return null;
  return typeof row.get === "function" ? row.get({ plain: true }) : row;
}

/**
 * Identifies caution money / security deposit fee catalog items that follow separate deposit policy.
 */
export function isCatalogItemRefundable(feeTypeCatalog) {
  if (!feeTypeCatalog) return false;
  if (feeTypeCatalog.refundable === true || feeTypeCatalog.refundable === 1) {
    return true;
  }
  if (feeTypeCatalog.refundable === false || feeTypeCatalog.refundable === 0) {
    return false;
  }
  const name = String(feeTypeCatalog.name || "").toLowerCase();
  return (
    feeTypeCatalog.ledgerType === "Account Payable" &&
    (name.includes("caution") || name.includes("security deposit"))
  );
}

function diffDays(fromDateStr, toDateStr) {
  if (!fromDateStr || !toDateStr) return 0;
  const from = new Date(`${String(fromDateStr).slice(0, 10)}T00:00:00Z`);
  const to = new Date(`${String(toDateStr).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

function resolveSlabRate(policy, effectiveDate, referenceDate) {
  const slabs = Array.isArray(policy.policySlabs) ? policy.policySlabs : [];
  if (!slabs.length) return 0;

  const anchorDate = referenceDate || effectiveDate;
  const delta = diffDays(anchorDate, effectiveDate);
  const absDays = Math.abs(delta);
  const period = delta < 0 ? "before" : "after";

  const matched =
    slabs.find((s) => {
      if (s.relativePeriod && s.relativePeriod !== period) return false;
      const from = Number(s.fromUnit ?? 0);
      const to = s.toUnit == null ? Infinity : Number(s.toUnit);
      return absDays >= from && absDays <= to;
    }) || slabs[0];

  return toMoneyNumber(matched?.slabValue ?? 0);
}

function pickApplicableRefundPolicy(studentPolicies = [], batchPolicies = [], student = {}) {
  if (studentPolicies.length > 0) {
    return toPlain(studentPolicies[0]);
  }
  if (!batchPolicies.length) return null;

  const plainBatches = batchPolicies.map(toPlain);
  const activeStudyBatchId = student.studyBatchId ?? student.batchId;
  const exactBatch = plainBatches.find((p) =>
    (p.policyBatches || []).some(
      (pb) => activeStudyBatchId && Number(pb.batchId) === Number(activeStudyBatchId)
    )
  );
  return exactBatch || plainBatches[0];
}

function buildRuleDescription(policy, rate) {
  if (!policy) return "No refund policy";
  if (policy.calculationType === "fixed_amount") {
    return `Fixed ${toMoneyNumber(policy.fixedAmount ?? 0)}`;
  }
  if (policy.calculationType === "slab_based") {
    return `${rate}% (Slab policy)`;
  }
  if (policy.calculationType === "percentage_of_outstanding") {
    return `${rate}% of outstanding`;
  }
  return `${rate}%`;
}

/**
 * Centralized read-only evaluation of `fee_policy` (`effect = 'refund'`) across a student's generated invoices.
 * Refundable security/caution deposits are excluded here because deposit release is handled separately.
 */
export async function evaluateStudentRefundPolicyAdjustments({
  student,
  invoices = [],
  effectiveDate = null,
  referenceDate = null,
  transaction = undefined,
}) {
  const { studentPolicies, batchPolicies } =
    await feePolicyRepo.findPublishedRefundPoliciesForStudent(student, { transaction });

  const appliedPolicy = pickApplicableRefundPolicy(studentPolicies, batchPolicies, student);
  const eligibleCatalogIds = new Set(
    (appliedPolicy?.policyComponents || []).map((pc) => Number(pc.feeTypeCatalogId))
  );

  const lines = [];
  let remainingFixedBudget =
    appliedPolicy?.calculationType === "fixed_amount"
      ? toMoneyNumber(appliedPolicy.fixedAmount ?? 0)
      : null;

  for (const invRow of invoices) {
    const inv = toPlain(invRow);
    const invTotal = toMoneyNumber(inv.total ?? 0);
    const invPaid = toMoneyNumber(inv.paidAmount ?? 0);
    const outstandingRatio =
      invTotal > 0 ? Math.max(0, decimalSubtract(invTotal, invPaid)) / invTotal : 0;
    const termLabel = inv.feePlanItem?.term
      ? `Year ${inv.feePlanItem.year || "-"} · Term ${inv.feePlanItem.term}`
      : inv.feePlanItem?.name || null;

    for (const item of inv.feeInvoiceItems || []) {
      if (isCatalogItemRefundable(item.feeTypeCatalog)) {
        continue;
      }

      const originalAmount = Math.max(
        0,
        decimalSubtract(toMoneyNumber(item.amount ?? 0), toMoneyNumber(item.waiver ?? 0))
      );
      if (originalAmount <= 0) continue;

      const isEligible = Boolean(
        appliedPolicy &&
          (appliedPolicy.appliesTo === "all_components" ||
            eligibleCatalogIds.has(Number(item.feeTypeId)))
      );

      let adjustmentRate = 0;
      let adjustmentAmount = 0;
      let policyRuleLabel = "Not eligible";

      if (isEligible) {
        if (appliedPolicy.calculationType === "percentage") {
          adjustmentRate = toMoneyNumber(appliedPolicy.percentageRate ?? 0);
          adjustmentAmount = toMoneyNumber(decimalMultiply(originalAmount, adjustmentRate / 100));
          policyRuleLabel = buildRuleDescription(appliedPolicy, adjustmentRate);
        } else if (appliedPolicy.calculationType === "percentage_of_outstanding") {
          adjustmentRate = toMoneyNumber(appliedPolicy.percentageRate ?? 0);
          const itemOutstanding = toMoneyNumber(decimalMultiply(originalAmount, outstandingRatio));
          adjustmentAmount = toMoneyNumber(
            decimalMultiply(itemOutstanding, adjustmentRate / 100)
          );
          policyRuleLabel = buildRuleDescription(appliedPolicy, adjustmentRate);
        } else if (appliedPolicy.calculationType === "slab_based") {
          adjustmentRate = resolveSlabRate(
            appliedPolicy,
            effectiveDate,
            referenceDate || inv.createDate
          );
          adjustmentAmount = toMoneyNumber(decimalMultiply(originalAmount, adjustmentRate / 100));
          policyRuleLabel = buildRuleDescription(appliedPolicy, adjustmentRate);
        } else if (appliedPolicy.calculationType === "fixed_amount") {
          adjustmentAmount = Math.min(originalAmount, remainingFixedBudget ?? 0);
          remainingFixedBudget = Math.max(
            0,
            decimalSubtract(remainingFixedBudget ?? 0, adjustmentAmount)
          );
          adjustmentRate =
            originalAmount > 0
              ? toMoneyNumber((adjustmentAmount / originalAmount) * 100)
              : 0;
          policyRuleLabel = buildRuleDescription(appliedPolicy, adjustmentRate);
        }

        if (adjustmentAmount > originalAmount) {
          adjustmentAmount = originalAmount;
        }
      }

      lines.push({
        studentFeeInvoiceId: inv.studentFeeInvoiceId,
        studentFeeInvoiceItemId: item.studentFeeInvoiceItemsId ?? null,
        feeTypeCatalogId: item.feeTypeId ?? null,
        feePolicyId: isEligible ? appliedPolicy.feePolicyId : null,
        componentName: item.feeTypeCatalog?.name || "Fee Component",
        termLabel,
        isEligible,
        originalAmount,
        policyRuleLabel,
        adjustmentRate,
        adjustmentAmount,
        revisedAmount: Math.max(0, decimalSubtract(originalAmount, adjustmentAmount)),
      });
    }
  }

  let totalAdjustment = decimalSum(lines.map((l) => l.adjustmentAmount));

  if (
    appliedPolicy?.maxCapAmount != null &&
    toMoneyNumber(appliedPolicy.maxCapAmount) > 0 &&
    totalAdjustment > toMoneyNumber(appliedPolicy.maxCapAmount)
  ) {
    const cap = toMoneyNumber(appliedPolicy.maxCapAmount);
    const scale = totalAdjustment > 0 ? cap / totalAdjustment : 0;
    let allocated = 0;
    const eligibleLines = lines.filter((l) => l.adjustmentAmount > 0);
    for (let i = 0; i < eligibleLines.length; i++) {
      const line = eligibleLines[i];
      if (i === eligibleLines.length - 1) {
        line.adjustmentAmount = Math.max(0, decimalSubtract(cap, allocated));
      } else {
        line.adjustmentAmount = toMoneyNumber(decimalMultiply(line.adjustmentAmount, scale));
        allocated = decimalAdd(allocated, line.adjustmentAmount);
      }
      line.revisedAmount = Math.max(0, decimalSubtract(line.originalAmount, line.adjustmentAmount));
    }
    totalAdjustment = cap;
  }

  return {
    appliedPolicy: appliedPolicy
      ? {
          feePolicyId: appliedPolicy.feePolicyId,
          policyName: appliedPolicy.policyName,
          description: appliedPolicy.description ?? null,
          effect: appliedPolicy.effect,
          appliesTo: appliedPolicy.appliesTo,
          calculationType: appliedPolicy.calculationType,
          percentageRate:
            appliedPolicy.percentageRate != null
              ? toMoneyNumber(appliedPolicy.percentageRate)
              : null,
          fixedAmount:
            appliedPolicy.fixedAmount != null ? toMoneyNumber(appliedPolicy.fixedAmount) : null,
          maxCapAmount:
            appliedPolicy.maxCapAmount != null ? toMoneyNumber(appliedPolicy.maxCapAmount) : null,
        }
      : null,
    lines,
    totalAdjustment,
  };
}
