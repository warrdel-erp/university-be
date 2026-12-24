import * as repo from "../repository/studentBillingBreakdownRepository.js";
import {
  decimalAdd,
  decimalMultiply,
  decimalSubtract,
  decimalSum,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";
import { resolveBatchCurrentPosition, buildCurrentTermsLabel } from "../../../utility/courseTerms.js";
import { resolveActiveAcademicYearContext } from "../../../utility/curriculumSubjectsByActiveYear.js";
import { isStudentStatusActive } from "../../../constant.js";

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function toPlain(row) {
  if (!row) return null;
  return typeof row.get === "function" ? row.get({ plain: true }) : row;
}

function formatStudentFullName(student) {
  if (!student) return "";
  return [student.firstName, student.middleName, student.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
}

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

/**
 * Extracts a numeric term/semester from labels like "Semester 1", "Sem-2", "Semester II", or "2nd Sem".
 */
export function parseTermFromName(name) {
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

/**
 * Resolves the target numeric term from query params, feePlanItem.term, or schedule/plan name fallback.
 */
export function resolveTargetTerm({ queryParams = {}, feePlanItem = null, schedule = null } = {}) {
  if (queryParams.term != null && queryParams.term !== "") {
    const parsed = Number(queryParams.term);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  if (feePlanItem?.term != null && feePlanItem.term !== "") {
    const parsed = Number(feePlanItem.term);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return (
    parseTermFromName(schedule?.name) ??
    parseTermFromName(feePlanItem?.name) ??
    parseTermFromName(queryParams.currentTerm) ??
    null
  );
}

/**
 * Checks whether a fee policy's fee_policy_batches scope matches the target course, batch, year, and term.
 * Policies with no policyBatches rows apply to any explicitly mapped student.
 */
export function doesPolicyMatchScope(
  policy,
  { courseId = null, batchId = null, year = null, term = null } = {}
) {
  const policyBatches = policy?.policyBatches;
  if (!Array.isArray(policyBatches) || policyBatches.length === 0) {
    return true;
  }

  const targetCourseId = courseId != null ? Number(courseId) : null;
  const targetBatchId = batchId != null ? Number(batchId) : null;
  const targetYear = year != null ? Number(year) : null;
  const targetTerm = term != null ? Number(term) : null;

  return policyBatches.some((pb) => {
    if (!pb) return false;

    if (pb.batchId != null) {
      if (targetBatchId == null || Number(pb.batchId) !== targetBatchId) {
        return false;
      }
      if (pb.courseId != null && targetCourseId != null && Number(pb.courseId) !== targetCourseId) {
        return false;
      }
    } else if (pb.courseId != null) {
      if (targetCourseId == null || Number(pb.courseId) !== targetCourseId) {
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

/**
 * Calculate applied discounts / additional charges for a student based on:
 * 1. Existing invoice waivers (if invoice exists)
 * 2. Active batch policies (from feePolicyBatchesModel)
 * 3. Student-specific policies (from feePolicyStudentsModel), filtered by policyBatches scope
 */
export function calculateTreatmentsForStudent(
  student,
  {
    baseComponents,
    batchPolicies = [],
    studentPoliciesMap,
    existingInvoice,
    targetCourseId = null,
    targetBatchId = null,
    targetYear = null,
    targetTerm = null,
  } = {}
) {
  const treatments = [];
  let totalDiscount = 0;
  let totalAddCharge = 0;

  // 1. If invoice already exists with invoice items and explicit waivers
  const invoiceItems =
    existingInvoice?.feeInvoiceItems || existingInvoice?.studentFeeInvoiceItems || [];
  if (Array.isArray(invoiceItems) && invoiceItems.length > 0) {
    for (const item of invoiceItems) {
      const waiver = toMoneyNumber(item.waiver || 0);
      if (waiver > 0) {
        const catName = item.feeTypeCatalog?.name || "Fee Component";
        treatments.push({
          policyId: null,
          name: `Waiver (${catName})`,
          rule: null,
          effect: "reduce_fee",
          amount: -waiver,
        });
        totalDiscount = decimalAdd(totalDiscount, waiver);
      }
    }
  }

  // 2. Combine batch policies and student-specific policies
  if (!treatments.length) {
    const resolvedCourseId =
      targetCourseId != null ? Number(targetCourseId) : (student?.courseId != null ? Number(student.courseId) : null);
    const fallbackBatchId = student?.studyBatchId ?? student?.batchId ?? null;
    const resolvedBatchId =
      targetBatchId != null ? Number(targetBatchId) : (fallbackBatchId != null ? Number(fallbackBatchId) : null);
    const studentPolicies = studentPoliciesMap?.get(Number(student.studentId)) || [];
    const policyMap = new Map();

    // Batch policies temporarily commented out: policy discount should only come from fee_policy_students
    /*
    for (const p of batchPolicies) {
      if (p && p.feePolicyId) {
        const key = `${p.feePolicyId}_${p.effect || ""}`;
        policyMap.set(key, p);
      }
    }
    */
    for (const p of studentPolicies) {
      if (
        p &&
        p.feePolicyId &&
        doesPolicyMatchScope(p, {
          courseId: resolvedCourseId,
          batchId: resolvedBatchId,
          year: targetYear,
          term: targetTerm,
        })
      ) {
        const key = `${p.feePolicyId}_${p.effect || ""}`;
        policyMap.set(key, p);
      }
    }

    for (const policy of policyMap.values()) {
      const effect = policy.effect; // "reduce_fee" | "add_charge" | "refund"
      if (effect !== "reduce_fee" && effect !== "add_charge") continue;

      let policyAmount = 0;
      let ruleDesc = policy.description || null;

      // Identify target components
      let targetComponents = [];
      if (policy.appliesTo === "selected_components") {
        const catalogIds = (policy.policyComponents || []).map((pc) =>
          Number(pc.feeTypeCatalogId)
        );
        targetComponents = baseComponents.filter((c) =>
          catalogIds.includes(Number(c.feeTypeCatalogId))
        );
      } else {
        targetComponents = baseComponents;
      }

      if (!targetComponents.length && policy.appliesTo === "selected_components") {
        continue;
      }

      const targetTotalAmount = decimalSum(targetComponents.map((c) => c.amount));

      if (policy.calculationType === "percentage") {
        const rate = Number(policy.percentageRate) || 0;
        policyAmount = toMoneyNumber((targetTotalAmount * rate) / 100);
        const compNames = targetComponents.map((c) => c.name).join(", ");
        ruleDesc = `${rate}% of ${compNames || "Components"}`;
      } else if (policy.calculationType === "fixed_amount") {
        policyAmount = toMoneyNumber(policy.fixedAmount || 0);
      }

      // Check max cap if defined
      if (policy.maxCapAmount != null && policy.maxCapAmount > 0) {
        const cap = toMoneyNumber(policy.maxCapAmount);
        if (policyAmount > cap) {
          policyAmount = cap;
        }
      }

      if (policyAmount > 0) {
        if (effect === "reduce_fee") {
          treatments.push({
            policyId: policy.feePolicyId,
            name: policy.policyName,
            rule: ruleDesc,
            effect: "reduce_fee",
            amount: -policyAmount,
          });
          totalDiscount = decimalAdd(totalDiscount, policyAmount);
        } else if (effect === "add_charge") {
          treatments.push({
            policyId: policy.feePolicyId,
            name: policy.policyName,
            rule: ruleDesc,
            effect: "add_charge",
            amount: policyAmount,
          });
          totalAddCharge = decimalAdd(totalAddCharge, policyAmount);
        }
      }
    }
  }

  return {
    treatments,
    totalDiscount,
    totalAddCharge,
  };
}

/**
 * Service to calculate and return student fee breakdown and billing preview.
 * Anchored on billingScheduleItemsModel / billingScheduleSubItemsModel,
 * returning all students in the batch with applied policies from feePolicyBatchesModel & feePolicyStudentsModel.
 */
export async function getStudentBillingBreakdown(queryParams = {}, authUser = {}) {
  const {
    studentId,
    batchId,
    billingScheduleItemId,
    search,
    page: rawPage,
    limit: rawLimit,
  } = queryParams;

  const page = rawPage ? Math.max(1, Number(rawPage)) : 1;
  const limit = rawLimit ? Math.max(1, Number(rawLimit)) : null;

  let effectiveBillingScheduleItemId = billingScheduleItemId
    ? Number(billingScheduleItemId)
    : null;
  let effectiveFeePlanItemId = queryParams.feePlanItemId ? Number(queryParams.feePlanItemId) : null;

  if (!effectiveBillingScheduleItemId && !effectiveFeePlanItemId && !batchId && !studentId) {
    throw httpError("Either billingScheduleItemId or batchId is required", 400);
  }

  // 1. Fetch billing schedule item (primary) or fee plan item
  let schedule = null;
  let feePlanItem = null;
  if (effectiveBillingScheduleItemId) {
    const scheduleRow = await repo.findBillingScheduleItemWithDetails(
      effectiveBillingScheduleItemId
    );
    if (!scheduleRow) {
      throw httpError(
        `Billing schedule item with ID ${effectiveBillingScheduleItemId} not found`,
        404
      );
    }
    schedule = toPlain(scheduleRow);
    feePlanItem = schedule.feePlanItem || null;
    effectiveFeePlanItemId = schedule.feePlanItemId || effectiveFeePlanItemId;
  } else if (effectiveFeePlanItemId) {
    const feePlanItemRow = await repo.findFeePlanItemWithSubItems(effectiveFeePlanItemId);
    if (!feePlanItemRow) {
      throw httpError(`Fee plan item with ID ${effectiveFeePlanItemId} not found`, 404);
    }
    feePlanItem = toPlain(feePlanItemRow);
    const schedules = feePlanItem.billingScheduleItems || [];
    if (schedules.length > 0) {
      schedule = schedules[0];
      effectiveBillingScheduleItemId = schedule.billingScheduleItemId;
    }
  }

  // 2. Resolve target batch, year, and term
  let targetBatchId = batchId ? Number(batchId) : feePlanItem?.batchId || null;
  const targetYear =
    queryParams.year != null
      ? Number(queryParams.year)
      : feePlanItem?.year != null
        ? Number(feePlanItem.year)
        : null;
  const targetTerm = resolveTargetTerm({ queryParams, feePlanItem, schedule });

  // If batchId is not known yet and studentId is provided, look up student's batch
  let singleStudentPrefetch = null;
  if (!targetBatchId && studentId) {
    const studentRow = await repo.findStudentById(studentId);
    if (!studentRow) {
      throw httpError(`Student with ID ${studentId} not found`, 404);
    }
    singleStudentPrefetch = toPlain(studentRow);
    targetBatchId = singleStudentPrefetch.studyBatchId ?? singleStudentPrefetch.batchId;
  }

  if (!targetBatchId) {
    throw httpError("Unable to determine batch for billing breakdown", 400);
  }

  // 3. Resolve Batch details
  let batch = feePlanItem?.batch || null;
  if (!batch && targetBatchId) {
    const batchRow = await repo.findBatchById(targetBatchId);
    batch = toPlain(batchRow);
  }

  // 4. Calculate Base Charges from billing schedule item (primary) or fee plan item
  let baseComponents = [];
  let standardFee = 0;

  if (schedule && Array.isArray(schedule.subItems) && schedule.subItems.length > 0) {
    baseComponents = schedule.subItems.map((sub) => {
      const planSub = sub.feePlanSubItem || {};
      const catalog = planSub.feeTypeCatalog || {};
      return {
        billingScheduleSubItemId: sub.billingScheduleSubItemId,
        feePlanSubItemId: sub.feePlanSubItemId,
        feeTypeCatalogId: catalog.feeTypeCatalogId || planSub.feeTypeId,
        name: catalog.name || "Fee Component",
        amount: toMoneyNumber(sub.amount),
        refundable: catalog.refundable === true || catalog.refundable === 1,
        isMainSubItem: planSub.isMainSubItem === true || planSub.isMainSubItem === 1,
      };
    });
    standardFee = toMoneyNumber(schedule.amount);
    if (!standardFee && baseComponents.length > 0) {
      standardFee = decimalSum(baseComponents.map((c) => c.amount));
    }
  } else if (schedule) {
    standardFee = toMoneyNumber(schedule.amount);
    const subItems = feePlanItem?.feePlanSubItems || [];
    baseComponents = subItems.map((sub) => {
      const catalog = sub.feeTypeCatalog || {};
      return {
        billingScheduleSubItemId: null,
        feePlanSubItemId: sub.feePlanSubitemId,
        feeTypeCatalogId: catalog.feeTypeCatalogId || sub.feeTypeId,
        name: catalog.name || "Fee Component",
        amount: toMoneyNumber(sub.amount),
        refundable: catalog.refundable === true || catalog.refundable === 1,
        isMainSubItem: sub.isMainSubItem === true || sub.isMainSubItem === 1,
      };
    });
    if (!standardFee && baseComponents.length > 0) {
      standardFee = decimalSum(baseComponents.map((c) => c.amount));
    }
  } else if (feePlanItem) {
    const subItems = feePlanItem?.feePlanSubItems || [];
    baseComponents = subItems.map((sub) => {
      const catalog = sub.feeTypeCatalog || {};
      return {
        billingScheduleSubItemId: null,
        feePlanSubItemId: sub.feePlanSubitemId,
        feeTypeCatalogId: catalog.feeTypeCatalogId || sub.feeTypeId,
        name: catalog.name || "Fee Component",
        amount: toMoneyNumber(sub.amount),
        refundable: catalog.refundable === true || catalog.refundable === 1,
        isMainSubItem: sub.isMainSubItem === true || sub.isMainSubItem === 1,
      };
    });
    standardFee = decimalSum(baseComponents.map((c) => c.amount));
  }

  // 4.5. Pre-calculate Payment Arrangement once for the batch
  let paymentArrangement = {
    title: "Payment Arrangement",
    terms: [],
  };

  if (schedule && Array.isArray(schedule.paymentTerms) && schedule.paymentTerms.length > 0) {
    const sortedTerms = [...schedule.paymentTerms].sort((a, b) => a.installment - b.installment);
    const n = sortedTerms.length;
    const structurePercent = Math.floor(100 / n);
    const structureArr = Array(n).fill(`${structurePercent}%`);
    if (n * structurePercent < 100) {
      structureArr[n - 1] = `${100 - (n - 1) * structurePercent}%`;
    }
    const structure = structureArr.join(" \u00b7 ");
    const dueSchedule = sortedTerms.map((t, idx) => `+${15 + idx * 30} days`);

    paymentArrangement.terms.push({
      paymentTerm: `${n} Instalments`,
      structure,
      dueSchedule,
    });
  } else {
    paymentArrangement.terms.push({
      paymentTerm: `1 Instalment`,
      structure: `100%`,
      dueSchedule: [],
    });
  }

  // 5. Fetch students in the batch
  const studentRows = await repo.findStudentsByBatch({
    batchId: targetBatchId,
    studentId: studentId ? Number(studentId) : null,
    search,
  });
  const students = studentRows.map(toPlain);

  // If specific studentId was requested and not found in batch
  if (studentId && !students.length) {
    if (singleStudentPrefetch) {
      students.push(singleStudentPrefetch);
    } else {
      const sRow = await repo.findStudentById(studentId);
      if (sRow) {
        students.push(toPlain(sRow));
      } else {
        throw httpError(`Student with ID ${studentId} not found`, 404);
      }
    }
  }

  const studentIds = students.map((s) => Number(s.studentId));

  // 6. Fetch batch-level fee policies (feePolicyBatchesModel) - Temporarily commented out
  /*
  const primaryCourseId = students[0]?.courseId || batch?.session?.courseId || null;
  const batchPoliciesRows = await repo.findFeePoliciesForBatchAndYear({
    batchId: targetBatchId,
    courseId: primaryCourseId,
    year: targetYear,
    instituteId: schedule?.instituteId || feePlanItem?.instituteId || authUser?.instituteId,
  });
  const batchPolicies = batchPoliciesRows.map(toPlain);
  */
  const batchPolicies = [];

  // 7. Fetch student-specific fee policies (feePolicyStudentsModel)
  const studentPolicyRows = await repo.findFeePoliciesForStudents(studentIds);
  const studentPoliciesMap = new Map();
  for (const row of studentPolicyRows) {
    const item = toPlain(row);
    const sid = Number(item.studentId);
    if (!studentPoliciesMap.has(sid)) {
      studentPoliciesMap.set(sid, []);
    }
    if (item.policy) {
      const policyObj = item.effect ? { ...item.policy, effect: item.effect } : item.policy;
      studentPoliciesMap.get(sid).push(policyObj);
    }
  }

  // 8. Fetch existing invoices for these students
  const invoiceRows = effectiveFeePlanItemId
    ? await repo.findInvoicesForPlanAndStudents({
      feePlanItemId: effectiveFeePlanItemId,
      studentIds,
    })
    : [];
  const invoiceByStudentId = new Map();
  for (const inv of invoiceRows) {
    const plainInv = toPlain(inv);
    if (
      effectiveBillingScheduleItemId &&
      plainInv.billingScheduleItemId != null &&
      Number(plainInv.billingScheduleItemId) !== Number(effectiveBillingScheduleItemId)
    ) {
      continue;
    }
    invoiceByStudentId.set(Number(plainInv.studentId), plainInv);
  }

  // Exclude non-active (under_deactive, deactive, etc.) students unless an invoice was already raised for them
  const billableStudents = students.filter(
    (s) =>
      isStudentStatusActive(s.studentStatus) ||
      invoiceByStudentId.has(Number(s.studentId))
  );

  // 9. Map and calculate breakdown for each student
  let totalRunDiscounts = 0;
  let totalRunAddCharges = 0;
  let totalRunNetBillable = 0;
  let billedCount = 0;
  const batchCourseId = batch?.session?.courseId ?? batch?.session?.course?.courseId ?? null;

  const studentsList = billableStudents.map((student) => {
    const existingInvoice = invoiceByStudentId.get(Number(student.studentId)) || null;

    const { treatments, totalDiscount, totalAddCharge } = calculateTreatmentsForStudent(
      student,
      {
        baseComponents,
        batchPolicies,
        studentPoliciesMap,
        existingInvoice,
        targetCourseId: student.courseId ?? batchCourseId,
        targetBatchId: student.studyBatchId ?? targetBatchId ?? student.batchId,
        targetYear,
        targetTerm,
      }
    );

    let finalBillableAmount = decimalSubtract(standardFee, totalDiscount);
    if (totalAddCharge > 0) {
      finalBillableAmount = decimalAdd(finalBillableAmount, totalAddCharge);
    }
    if (finalBillableAmount < 0) {
      finalBillableAmount = 0;
    }

    let status = "Ready";
    let statusColor = "green";
    let isInvoiceRaised = false;

    if (existingInvoice) {
      isInvoiceRaised = true;
      billedCount += 1;
      status =
        existingInvoice.paymentStatus === "settled"
          ? "Settled"
          : existingInvoice.paymentStatus === "paid"
            ? "Paid"
            : "Billed";
      statusColor =
        existingInvoice.paymentStatus === "paid" || existingInvoice.paymentStatus === "settled"
          ? "green"
          : "blue";
    }

    totalRunDiscounts = decimalAdd(totalRunDiscounts, totalDiscount);
    totalRunAddCharges = decimalAdd(totalRunAddCharges, totalAddCharge);
    totalRunNetBillable = decimalAdd(totalRunNetBillable, finalBillableAmount);

    const course = student.course || {};
    const batchYear = batch?.batch ? Number(batch.batch) : null;
    const courseDuration = Number(course.courseDuration) || 0;
    const endYear = batchYear && courseDuration ? batchYear + courseDuration : null;
    const admissionBatch = batchYear
      ? endYear
        ? `${batchYear}â€“${String(endYear).slice(-2)}`
        : `${batchYear}`
      : "";

    const scholarNumber =
      student.scholarNumber || student.enrollNumber || student.admissionNumber || "";
    const studentName = formatStudentFullName(student);
    const courseName = course.courseName || "";
    const studentContext = [
      scholarNumber,
      [courseName, admissionBatch].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(" Â· ");

    return {
      studentId: student.studentId,
      name: studentName,
      firstName: student.firstName,
      middleName: student.middleName,
      lastName: student.lastName,
      scholarNumber,
      enrollNumber: student.enrollNumber || null,
      admissionNumber: student.admissionNumber || null,
      batchId: student.studyBatchId ?? student.batchId,
      studyBatchId: student.studyBatchId ?? student.batchId,
      admissionBatchId: student.batchId,
      courseId: student.courseId,
      courseName,
      batch: admissionBatch,
      context: studentContext,
      status,
      statusColor,
      isInvoiceRaised,
      standardFee,
      appliedTreatments: {
        title: "Applied Treatments",
        treatments,
        totalDiscount,
        totalAddCharge,
      },
      paymentArrangement,
      finalBillableAmount,
    };
  });

  // Batch header info
  const primaryCourse = billableStudents[0]?.course || students[0]?.course || batch?.session?.course || {};
  const batchYear = batch?.batch ? Number(batch.batch) : null;
  const courseDuration = Number(primaryCourse.courseDuration) || 0;
  const endYear = batchYear && courseDuration ? batchYear + courseDuration : null;
  const admissionBatch = batchYear
    ? endYear
      ? `${batchYear}â€“${String(endYear).slice(-2)}`
      : `${batchYear}`
    : "";
  const courseName = primaryCourse.courseName || "";
  const batchContext = [
    courseName,
    admissionBatch,
    targetYear ? `Year ${targetYear}` : null,
  ]
    .filter(Boolean)
    .join(" Â· ");

  const targetStudent = studentId
    ? studentsList.find((s) => Number(s.studentId) === Number(studentId)) ||
    studentsList[0] ||
    null
    : null;

  // 10. Aggregate treatments across all batch students
  const treatmentAggMap = new Map();

  for (const student of studentsList) {
    const studentTreatments = student.appliedTreatments?.treatments || [];
    for (const t of studentTreatments) {
      const key = t.policyId != null ? `policy_${t.policyId}` : `name_${t.name}`;
      if (!treatmentAggMap.has(key)) {
        treatmentAggMap.set(key, {
          feePolicyId: t.policyId || null,
          name: t.name || "Treatment",
          treatment: t.name || "Treatment",
          effect: t.effect || "reduce_fee",
          rule: t.rule || null,
          studentIds: new Set(),
          totalAdjustment: 0,
          totalDiscount: 0,
          totalAddCharge: 0,
        });
      }
      const agg = treatmentAggMap.get(key);
      agg.studentIds.add(student.studentId);
      agg.totalAdjustment = decimalAdd(agg.totalAdjustment, t.amount);
      if (t.effect === "reduce_fee") {
        agg.totalDiscount = decimalAdd(agg.totalDiscount, Math.abs(t.amount));
      } else if (t.effect === "add_charge") {
        agg.totalAddCharge = decimalAdd(agg.totalAddCharge, Math.abs(t.amount));
      }
    }
  }

  const treatmentsSummary = Array.from(treatmentAggMap.values()).map((agg) => {
    const count = agg.studentIds.size;
    return {
      feePolicyId: agg.feePolicyId,
      treatment: agg.treatment,
      name: agg.name,
      appliedStudentCount: count,
      totalAdjustment: agg.totalAdjustment,
      totalDiscount: agg.totalDiscount,
      totalAddCharge: agg.totalAddCharge,
      effect: agg.effect,
      rule: agg.rule,
    };
  });

  const total = studentsList.length;
  const effectiveLimit = limit && limit > 0 ? limit : total;
  const totalPages = effectiveLimit > 0 ? Math.ceil(total / effectiveLimit) : 1;
  const offset = (page - 1) * effectiveLimit;
  const paginatedStudents = limit ? studentsList.slice(offset, offset + limit) : studentsList;

  const paginationData = {
    total,
    page,
    limit: limit || total,
    totalPages,
  };

  // If all students in this run have been billed, mark the schedule item as billed
  if (effectiveBillingScheduleItemId && total > 0 && billedCount === total) {
    if (schedule && schedule.status !== "billed") {
      try {
        await repo.updateBillingScheduleItemStatus(effectiveBillingScheduleItemId, "billed");
      } catch (e) {
        // ignore update errors and proceed
      }
      schedule.status = "billed";
    }
  }

  let finalCurrentTerm = schedule?.name || feePlanItem?.name || queryParams.currentTerm || null;
  if (!finalCurrentTerm && batchYear && primaryCourse?.termType) {
    try {
      const academicCtx = await resolveActiveAcademicYearContext();
      if (academicCtx?.activeBatchYear) {
        const activeCalendarYear = Number(academicCtx.activeBatchYear);
        const { currentTermsLabel } = resolveBatchCurrentPosition({
          batchYear,
          course: primaryCourse,
          activeCalendarYear,
        });
        if (currentTermsLabel) finalCurrentTerm = currentTermsLabel;
      }
    } catch (err) {
      // ignore
    }
  }

  return {
    data: {
      billingSchedule: schedule
        ? {
          billingScheduleItemId: effectiveBillingScheduleItemId,
          feePlanItemId: effectiveFeePlanItemId,
          plannedDate: schedule.plannedDate || null,
          status: schedule.status || "pending",
          amount: standardFee,
        }
        : null,
      batch: {
        batchId: targetBatchId,
        batch: batch?.batch || null,
        courseName,
        admissionBatch,
        context: batchContext,
        year: targetYear,
        term: targetTerm,
        currentTerm: finalCurrentTerm,
        termType: primaryCourse?.termType || queryParams.termType || null,
      },
      baseCharges: {
        title: schedule
          ? "Base Charges (from billing schedule)"
          : "Base Charges (from fee plan)",
        components: baseComponents,
        standardFee,
      },
      summary: {
        totalStudents: total,
        standardFeePerStudent: standardFee,
        totalRunAmount: decimalMultiply(standardFee, total),
        totalDiscounts: totalRunDiscounts,
        totalAddCharges: totalRunAddCharges,
        totalAdjustments: decimalSubtract(totalRunAddCharges, totalRunDiscounts),
        totalNetBillableAmount: totalRunNetBillable,
        billedStudentsCount: billedCount,
        pendingStudentsCount: total - billedCount,
      },
      treatmentsSummary,
      ...(targetStudent
        ? {
          student: {
            studentId: targetStudent.studentId,
            name: targetStudent.name,
            scholarNumber: targetStudent.scholarNumber,
            enrollNumber: targetStudent.enrollNumber,
            courseName: targetStudent.courseName,
            batch: targetStudent.batch,
            context: targetStudent.context,
            status: targetStudent.status,
            statusColor: targetStudent.statusColor,
            isInvoiceRaised: targetStudent.isInvoiceRaised,
          },
          appliedTreatments: targetStudent.appliedTreatments,
          paymentArrangement: targetStudent.paymentArrangement,
          finalBillableAmount: targetStudent.finalBillableAmount,
        }
        : {}),
      students: paginatedStudents,
    },
    paginationData,
  };
}

export async function getSingleStudentBillingBreakdown(queryParams = {}, authUser = {}) {
  const { studentId, billingScheduleItemId } = queryParams;

  if (!studentId || !billingScheduleItemId) {
    throw httpError("Both studentId and billingScheduleItemId are required", 400);
  }

  const effectiveBillingScheduleItemId = Number(billingScheduleItemId);

  // 1. Fetch Student Details
  const studentRow = await repo.findStudentById(studentId);
  if (!studentRow) {
    throw httpError(`Student with ID ${studentId} not found`, 404);
  }
  const student = toPlain(studentRow);

  // 2. Fetch Billing Schedule
  const scheduleRow = await repo.findBillingScheduleItemWithDetails(effectiveBillingScheduleItemId);
  if (!scheduleRow) {
    throw httpError(`Billing schedule item with ID ${effectiveBillingScheduleItemId} not found`, 404);
  }
  const schedule = toPlain(scheduleRow);
  const feePlanItem = schedule.feePlanItem || null;
  const targetYear = feePlanItem?.year != null ? Number(feePlanItem.year) : null;
  const targetTerm = resolveTargetTerm({ queryParams, feePlanItem, schedule });

  // 3. Resolve Batch details
  const targetBatchId = student.studyBatchId ?? student.batchId ?? feePlanItem?.batchId ?? null;
  let batch = feePlanItem?.batch || null;
  if (!batch && targetBatchId) {
    const batchRow = await repo.findBatchById(targetBatchId);
    batch = toPlain(batchRow);
  }

  // 4. Calculate Base Charges
  let baseComponents = [];
  let standardFee = 0;

  if (schedule && Array.isArray(schedule.subItems) && schedule.subItems.length > 0) {
    baseComponents = schedule.subItems.map((sub) => {
      const planSub = sub.feePlanSubItem || {};
      const catalog = planSub.feeTypeCatalog || {};
      return {
        billingScheduleSubItemId: sub.billingScheduleSubItemId,
        feePlanSubItemId: sub.feePlanSubItemId,
        feeTypeCatalogId: catalog.feeTypeCatalogId || planSub.feeTypeId,
        name: catalog.name || "Fee Component",
        amount: toMoneyNumber(sub.amount),
        refundable: catalog.refundable === true || catalog.refundable === 1,
        isMainSubItem: planSub.isMainSubItem === true || planSub.isMainSubItem === 1,
      };
    });
    standardFee = toMoneyNumber(schedule.amount);
    if (!standardFee && baseComponents.length > 0) {
      standardFee = decimalSum(baseComponents.map((c) => c.amount));
    }
  }

  // 5. Fetch Policies (Batch level + Student specific) - Batch level temporarily commented out
  /*
  const batchPoliciesRows = await repo.findFeePoliciesForBatchAndYear({
    batchId: targetBatchId,
    courseId: student.courseId,
    year: targetYear,
    instituteId: schedule.instituteId || authUser?.instituteId,
  });
  const batchPolicies = batchPoliciesRows.map(toPlain);
  */
  const batchPolicies = [];

  const studentPolicyRows = await repo.findFeePoliciesForStudents([Number(studentId)]);
  const studentPoliciesMap = new Map();
  for (const row of studentPolicyRows) {
    const item = toPlain(row);
    const sid = Number(item.studentId);
    if (!studentPoliciesMap.has(sid)) {
      studentPoliciesMap.set(sid, []);
    }
    if (item.policy) {
      const policyObj = item.effect ? { ...item.policy, effect: item.effect } : item.policy;
      studentPoliciesMap.get(sid).push(policyObj);
    }
  }

  // 6. Fetch Existing Invoice
  const invoiceRows = feePlanItem?.feePlanItemId ? await repo.findInvoicesForPlanAndStudents({
    feePlanItemId: feePlanItem.feePlanItemId,
    studentIds: [Number(studentId)],
  }) : [];
  const matchedInvoiceRow = invoiceRows.find((row) => {
    const inv = toPlain(row);
    return (
      !effectiveBillingScheduleItemId ||
      inv.billingScheduleItemId == null ||
      Number(inv.billingScheduleItemId) === effectiveBillingScheduleItemId
    );
  });
  const existingInvoice = matchedInvoiceRow ? toPlain(matchedInvoiceRow) : null;

  // 7. Calculate Treatments using existing helper
  const batchCourseId = batch?.session?.courseId ?? batch?.session?.course?.courseId ?? null;
  const { treatments, totalDiscount, totalAddCharge } = calculateTreatmentsForStudent(
    student,
    {
      baseComponents,
      batchPolicies,
      studentPoliciesMap,
      existingInvoice,
      targetCourseId: student.courseId ?? batchCourseId,
      targetBatchId,
      targetYear,
      targetTerm,
    }
  );

  let finalBillableAmount = decimalSubtract(standardFee, totalDiscount);
  if (totalAddCharge > 0) {
    finalBillableAmount = decimalAdd(finalBillableAmount, totalAddCharge);
  }
  if (finalBillableAmount < 0) {
    finalBillableAmount = 0;
  }

  // 8. Format Student Status
  let status = "Ready";
  let statusColor = "green";
  if (existingInvoice) {
    status =
      existingInvoice.paymentStatus === "settled"
        ? "Settled"
        : existingInvoice.paymentStatus === "paid"
          ? "Paid"
          : "Billed";
    statusColor =
      existingInvoice.paymentStatus === "paid" || existingInvoice.paymentStatus === "settled"
        ? "green"
        : "blue";
  }

  const course = student.course || {};
  const batchYear = batch?.batch ? Number(batch.batch) : null;
  const courseDuration = Number(course.courseDuration) || 0;
  const endYear = batchYear && courseDuration ? batchYear + courseDuration : null;
  const admissionBatch = batchYear
    ? endYear
      ? `${batchYear}â€“${String(endYear).slice(-2)}`
      : `${batchYear}`
    : "";

  const scholarNumber = student.scholarNumber || student.enrollNumber || student.admissionNumber || "";
  const studentName = formatStudentFullName(student);
  const courseName = course.courseName || "";
  const studentContext = [
    scholarNumber,
    [courseName, admissionBatch].filter(Boolean).join(" "),
  ].filter(Boolean).join(" Â· ");

  // 9. Payment Arrangement
  let paymentArrangement = {
    title: "Payment Arrangement",
    terms: [],
  };

  if (schedule && Array.isArray(schedule.paymentTerms) && schedule.paymentTerms.length > 0) {
    const sortedTerms = [...schedule.paymentTerms].sort((a, b) => a.installment - b.installment);
    const n = sortedTerms.length;
    const structurePercent = Math.floor(100 / n);
    const structureArr = Array(n).fill(`${structurePercent}%`);
    if (n * structurePercent < 100) {
      structureArr[n - 1] = `${100 - (n - 1) * structurePercent}%`;
    }
    const structure = structureArr.join(" \u00b7 ");
    const dueSchedule = sortedTerms.map((t, idx) => `+${15 + idx * 30} days`);

    paymentArrangement.terms.push({
      paymentTerm: `${n} Instalments`,
      structure,
      dueSchedule,
    });
  } else {
    paymentArrangement.terms.push({
      paymentTerm: `1 Instalment`,
      structure: `100%`,
      dueSchedule: [],
    });
  }

  // 10. Return final structure
  return {
    student: {
      name: studentName,
      context: studentContext,
      status,
      statusColor,
    },
    baseCharges: {
      title: "Base Charges (from billing schedule)",
      components: baseComponents.map(c => ({
        feeComponent: c.name,
        amount: c.amount
      })),
      standardFee,
    },
    appliedTreatments: {
      title: "Applied Treatments",
      treatments: treatments.map(t => ({
        name: t.name,
        rule: t.rule,
        amount: t.amount
      }))
    },
    paymentArrangement,
    finalBillableAmount
  };
}
