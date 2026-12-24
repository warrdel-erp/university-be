import * as financeDashboardRepo from "../repository/financeDashboardRepository.js";
import { formatQueryDate, parseLocalDateOnly } from "../../../utility/helper.js";
import { decimalAdd, decimalSubtract, toMoneyNumber } from "../../../utility/decimalMoney.js";
import {
  getMonthBucketsBetween,
  resolveAcademicYearWindow,
  resolveFinancialYearRange,
  roundPercent,
  toYearMonthKey,
} from "../../leadership-dashboard/utils/leadershipHelpers.js";

function addDays(dateStr, days) {
  const dt = parseLocalDateOnly(dateStr);
  dt.setDate(dt.getDate() + days);
  return formatQueryDate(dt);
}

function diffDays(laterDateStr, earlierDateStr) {
  const a = parseLocalDateOnly(laterDateStr);
  const b = parseLocalDateOnly(earlierDateStr);
  return Math.floor((a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24));
}

function aggregateInvoiceMetrics(invoices, referenceDate) {
  let totalBilled = 0;
  let totalCollected = 0;
  let totalOutstanding = 0;
  let totalOverdue = 0;
  let totalDueDemand = 0;
  let beyond90Amount = 0;

  const overdueStudentIds = new Set();
  const beyond90StudentIds = new Set();

  const ageing = {
    notYetDue: { label: "Not yet due", amount: 0, count: 0 },
    days1To30: { label: "1–30 days", amount: 0, count: 0 },
    days31To60: { label: "31–60 days", amount: 0, count: 0 },
    days61To90: { label: "61–90 days", amount: 0, count: 0 },
    days90Plus: { label: "90+ days", amount: 0, count: 0 },
  };

  for (const inv of invoices) {
    const billed = toMoneyNumber(inv.total ?? 0);
    const paid = toMoneyNumber(inv.paidAmount ?? 0);
    const pending = Math.max(0, decimalSubtract(billed, paid));
    const isOpen = inv.paymentStatus === "unpaid" || inv.paymentStatus === "partial";
    const isDue = inv.dueDate && inv.dueDate <= referenceDate;
    const isOverdue = isOpen && inv.dueDate && inv.dueDate < referenceDate;

    totalBilled = decimalAdd(totalBilled, billed);
    totalCollected = decimalAdd(totalCollected, paid);
    if (isDue || !inv.dueDate) {
      totalDueDemand = decimalAdd(totalDueDemand, billed);
    }

    if (!isOpen || pending <= 0) continue;

    totalOutstanding = decimalAdd(totalOutstanding, pending);

    if (!isOverdue) {
      ageing.notYetDue.amount = decimalAdd(ageing.notYetDue.amount, pending);
      ageing.notYetDue.count += 1;
      continue;
    }

    totalOverdue = decimalAdd(totalOverdue, pending);
    overdueStudentIds.add(inv.studentId);

    const daysPastDue = diffDays(referenceDate, inv.dueDate);
    if (daysPastDue <= 30) {
      ageing.days1To30.amount = decimalAdd(ageing.days1To30.amount, pending);
      ageing.days1To30.count += 1;
    } else if (daysPastDue <= 60) {
      ageing.days31To60.amount = decimalAdd(ageing.days31To60.amount, pending);
      ageing.days31To60.count += 1;
    } else if (daysPastDue <= 90) {
      ageing.days61To90.amount = decimalAdd(ageing.days61To90.amount, pending);
      ageing.days61To90.count += 1;
    } else {
      ageing.days90Plus.amount = decimalAdd(ageing.days90Plus.amount, pending);
      ageing.days90Plus.count += 1;
      beyond90Amount = decimalAdd(beyond90Amount, pending);
      beyond90StudentIds.add(inv.studentId);
    }
  }

  return {
    totalBilled,
    totalCollected,
    totalOutstanding,
    totalOverdue,
    notYetDue: Math.max(0, decimalSubtract(totalOutstanding, totalOverdue)),
    totalDueDemand,
    collectionRatePct: roundPercent(totalCollected, totalBilled) ?? 0,
    dueDemandCollectedPct: roundPercent(totalCollected, totalDueDemand) ?? 0,
    overdueStudentsCount: overdueStudentIds.size,
    beyond90Amount,
    beyond90StudentsCount: beyond90StudentIds.size,
    ageing,
  };
}

function buildCollectionOverview(invoices, incomingPayments, months, period = "monthly", summaryStats) {
  const billedByMonth = new Map();
  const collectedByMonth = new Map();

  for (const inv of invoices) {
    const key = toYearMonthKey(inv.createDate);
    if (!key) continue;
    billedByMonth.set(key, decimalAdd(billedByMonth.get(key) || 0, toMoneyNumber(inv.total ?? 0)));
  }

  for (const pay of incomingPayments) {
    const key = toYearMonthKey(pay.paymentDate || pay.created_at);
    if (!key) continue;
    collectedByMonth.set(key, decimalAdd(collectedByMonth.get(key) || 0, toMoneyNumber(pay.amount ?? 0)));
  }

  const monthlySeries = months.map((m) => ({
    key: m.key,
    label: m.label,
    billed: billedByMonth.get(m.key) || 0,
    collected: collectedByMonth.get(m.key) || 0,
  }));

  let series = monthlySeries;
  if (period === "quarterly") {
    series = [];
    for (let i = 0; i < monthlySeries.length; i += 3) {
      const chunk = monthlySeries.slice(i, i + 3);
      if (!chunk.length) continue;
      series.push({
        key: `${chunk[0].key}_${chunk[chunk.length - 1].key}`,
        label: chunk.length > 1 ? `${chunk[0].label}–${chunk[chunk.length - 1].label}` : chunk[0].label,
        billed: chunk.reduce((s, r) => decimalAdd(s, r.billed), 0),
        collected: chunk.reduce((s, r) => decimalAdd(s, r.collected), 0),
      });
    }
  }

  const totalForStack = summaryStats.totalBilled || 1;
  return {
    period,
    overallDemandCollectedPct: summaryStats.collectionRatePct,
    dueDemandCollectedPct: summaryStats.dueDemandCollectedPct,
    series,
    breakdownBar: {
      collected: {
        amount: summaryStats.totalCollected,
        pct: roundPercent(summaryStats.totalCollected, totalForStack) ?? 0,
      },
      notDue: {
        amount: summaryStats.notYetDue,
        pct: roundPercent(summaryStats.notYetDue, totalForStack) ?? 0,
      },
      overdue: {
        amount: summaryStats.totalOverdue,
        pct: roundPercent(summaryStats.totalOverdue, totalForStack) ?? 0,
      },
    },
  };
}

function buildBreakdownRows(invoices, referenceDate, groupBy = "programme") {
  const groups = new Map();

  for (const inv of invoices) {
    const student = inv.studentFeeInvoiceStudent || {};
    const activeBatchId = student.studyBatchId ?? student.batchId;
    const activeBatchObj = student.studyBatch || student.batch;
    const key =
      groupBy === "batch"
        ? `batch_${activeBatchId ?? "unassigned"}`
        : `course_${student.courseId ?? "unassigned"}`;

    const name =
      groupBy === "batch"
        ? activeBatchObj?.batch != null
          ? String(activeBatchObj.batch)
          : student.studentSession?.sessionName || "Unassigned Batch"
        : student.course?.courseName || "Unassigned Programme";

    if (!groups.has(key)) {
      groups.set(key, {
        id: groupBy === "batch" ? activeBatchId ?? null : student.courseId ?? null,
        name,
        code: groupBy === "programme" ? student.course?.courseCode || null : null,
        billed: 0,
        collected: 0,
        outstanding: 0,
        overdue: 0,
      });
    }

    const row = groups.get(key);
    const billed = toMoneyNumber(inv.total ?? 0);
    const paid = toMoneyNumber(inv.paidAmount ?? 0);
    const pending = Math.max(0, decimalSubtract(billed, paid));
    const isOpen = inv.paymentStatus === "unpaid" || inv.paymentStatus === "partial";
    const isOverdue = isOpen && inv.dueDate && inv.dueDate < referenceDate;

    row.billed = decimalAdd(row.billed, billed);
    row.collected = decimalAdd(row.collected, paid);
    if (isOpen) row.outstanding = decimalAdd(row.outstanding, pending);
    if (isOverdue) row.overdue = decimalAdd(row.overdue, pending);
  }

  const rows = Array.from(groups.values())
    .map((r) => ({ ...r, collectionRatePct: roundPercent(r.collected, r.billed) ?? 0 }))
    .sort((a, b) => b.billed - a.billed);

  const totals = rows.reduce(
    (acc, r) => ({
      billed: decimalAdd(acc.billed, r.billed),
      collected: decimalAdd(acc.collected, r.collected),
      outstanding: decimalAdd(acc.outstanding, r.outstanding),
      overdue: decimalAdd(acc.overdue, r.overdue),
    }),
    { billed: 0, collected: 0, outstanding: 0, overdue: 0 },
  );

  return {
    groupBy,
    rows,
    total: { ...totals, collectionRatePct: roundPercent(totals.collected, totals.billed) ?? 0 },
  };
}

function buildAgeingResponse(stats) {
  const buckets = Object.entries(stats.ageing).map(([key, bucket]) => ({
    key,
    label: bucket.label,
    amount: bucket.amount,
    invoiceCount: bucket.count,
    pct: roundPercent(bucket.amount, stats.totalOutstanding) ?? 0,
  }));

  return {
    totalOutstanding: stats.totalOutstanding,
    totalOverdue: stats.totalOverdue,
    overdueStudentsCount: stats.overdueStudentsCount,
    buckets,
  };
}

function buildActionItems({ stats, unreconciled, pendingPolicies }) {
  const concessionPolicies = pendingPolicies.filter((p) => p.effect === "reduce_fee");
  const refundPolicies = pendingPolicies.filter((p) => p.effect === "refund");

  const immediateIntervention = [
    {
      key: "FEES_OVERDUE_90_PLUS",
      title: "Fees overdue beyond 90 days",
      count: stats.beyond90StudentsCount,
      subtitle: `${stats.beyond90StudentsCount} student(s)`,
      amount: stats.beyond90Amount,
      severity: stats.beyond90Amount > 0 ? "critical" : "normal",
      responsibleTeam: "Student Fees",
    },
    {
      key: "UNRECONCILED_FEE_PAYMENTS",
      title: "Unreconciled fee payments",
      count: unreconciled.count,
      subtitle: `${unreconciled.count} unlinked transaction(s)`,
      amount: toMoneyNumber(unreconciled.amount),
      severity: unreconciled.count > 0 ? "critical" : "normal",
      responsibleTeam: "Student Fees",
    },
  ];

  const pendingApprovals = [
    {
      key: "FEE_CONCESSIONS",
      title: "Fee concessions",
      count: concessionPolicies.length,
      subtitle: `${concessionPolicies.length} draft policy request(s)`,
      amount: concessionPolicies.reduce((s, p) => decimalAdd(s, toMoneyNumber(p.fixedAmount ?? 0)), 0),
      severity: concessionPolicies.length > 0 ? "warning" : "normal",
      responsibleTeam: "Student Fees",
    },
    {
      key: "STUDENT_REFUNDS",
      title: "Student refunds",
      count: refundPolicies.length,
      subtitle: `${refundPolicies.length} draft refund policy request(s)`,
      amount: refundPolicies.reduce((s, p) => decimalAdd(s, toMoneyNumber(p.fixedAmount ?? 0)), 0),
      severity: refundPolicies.length > 0 ? "warning" : "normal",
      responsibleTeam: "Student Fees",
    },
  ];

  return { immediateIntervention, pendingApprovals };
}

function buildIncomeExpenditureSection(payments, fyRange, incomeView = "trend") {
  const byMonth = new Map();
  const outgoingByPayeeType = new Map();
  let totalIncoming = 0;
  let totalOutgoing = 0;

  for (const pay of payments) {
    const amt = toMoneyNumber(pay.amount ?? 0);
    const key = toYearMonthKey(pay.paymentDate || pay.created_at);
    if (key && !byMonth.has(key)) byMonth.set(key, { income: 0, expenditure: 0 });
    const entry = key ? byMonth.get(key) : null;

    if (pay.paymentType === "INCOMING") {
      totalIncoming = decimalAdd(totalIncoming, amt);
      if (entry) entry.income = decimalAdd(entry.income, amt);
    } else {
      totalOutgoing = decimalAdd(totalOutgoing, amt);
      if (entry) entry.expenditure = decimalAdd(entry.expenditure, amt);
      const category = pay.payeeType || "OTHER";
      outgoingByPayeeType.set(category, decimalAdd(outgoingByPayeeType.get(category) || 0, amt));
    }
  }

  const net = decimalSubtract(totalIncoming, totalOutgoing);
  const categories = Array.from(outgoingByPayeeType.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      pct: roundPercent(amount, totalOutgoing) ?? 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    financialYear: fyRange.fyLabel,
    incomeView,
    summary: {
      income: totalIncoming,
      expenditure: totalOutgoing,
      surplus: net,
      surplusMarginPct: roundPercent(net, totalIncoming) ?? 0,
    },
    monthlySeries: fyRange.months.map((m) => ({
      key: m.key,
      label: m.label,
      income: byMonth.get(m.key)?.income || 0,
      expenditure: byMonth.get(m.key)?.expenditure || 0,
    })),
    expenseBreakdown: {
      total: totalOutgoing,
      categories,
    },
  };
}

function buildUpcomingObligationsSection(billingItems, horizon) {
  const items = billingItems.map((b) => ({
    id: `BILLING_SCHEDULE_${b.billingScheduleItemId}`,
    title: b.name || `Billing Schedule #${b.billingScheduleItemId}`,
    owner: "Student Fees",
    status: b.status === "pending" ? "Approval pending" : "Scheduled",
    dueDate: b.plannedDate,
    amount: toMoneyNumber(b.amount ?? 0),
  }));

  const totalAmount = items.reduce((s, item) => decimalAdd(s, item.amount), 0);
  return { horizonDays: horizon, totalAmount, items };
}

async function resolveContextWindow(query) {
  const referenceDate = formatQueryDate(query.date);
  const ayRow = await financeDashboardRepo.resolveAcademicYear();
  const ayWindow = resolveAcademicYearWindow(ayRow);
  const fyRange = resolveFinancialYearRange(query.fy, parseLocalDateOnly(referenceDate));
  const months = ayWindow
    ? getMonthBucketsBetween(ayWindow.startDate, ayWindow.endDate)
    : fyRange.months;

  return {
    referenceDate,
    ayRow,
    fyRange,
    months,
  };
}

export async function getDashboard(query = {}) {
  const role = String(query.role || "head").toLowerCase() === "fees" ? "fees" : "head";
  const isHead = role === "head";
  const period = query.period === "quarterly" ? "quarterly" : "monthly";
  const groupBy = query.groupBy === "batch" ? "batch" : "programme";
  const incomeView = (query.incomeView || query.view) === "expense" ? "expense" : "trend";
  const horizon = [7, 15, 30].includes(Number(query.horizon)) ? Number(query.horizon) : 15;

  const ctx = await resolveContextWindow(query);
  const horizonEnd = addDays(ctx.referenceDate, horizon);

  const [invoices, fyPayments, unreconciled, pendingPolicies, billingObligations] =
    await Promise.all([
      financeDashboardRepo.fetchGeneratedInvoices(),
      financeDashboardRepo.fetchPaymentsInRange({
        startDate: ctx.fyRange.startDate,
        endDate: ctx.fyRange.endDate,
      }),
      financeDashboardRepo.getUnreconciledPaymentStats(),
      financeDashboardRepo.fetchPendingFeePolicies(),
      isHead ? financeDashboardRepo.fetchUpcomingBillingObligations({ today: ctx.referenceDate, horizonEnd }) : [],
    ]);

  const stats = aggregateInvoiceMetrics(invoices, ctx.referenceDate);
  const incomingPayments = fyPayments.filter((p) => p.paymentType === "INCOMING");
  const incomeExpenditure = isHead ? buildIncomeExpenditureSection(fyPayments, ctx.fyRange, incomeView) : null;

  const kpis = {
    totalFeesBilled: {
      amount: stats.totalBilled,
      subtitle: `Net demand · ${ctx.ayRow?.yearTitle || "All sessions"}`,
    },
    feesCollected: {
      amount: stats.totalCollected,
      collectionRatePct: stats.collectionRatePct,
      subtitle: `${stats.collectionRatePct}% of net demand`,
    },
    outstandingFees: {
      amount: stats.totalOutstanding,
      overdueAmount: stats.totalOverdue,
      overdueStudentsCount: stats.overdueStudentsCount,
      subtitle: `${stats.overdueStudentsCount} student(s) overdue`,
    },
    ...(isHead
      ? {
          netSurplusDeficit: {
            amount: incomeExpenditure.summary.surplus,
            subtitle: `${ctx.fyRange.fyLabel}`,
          },
        }
      : {}),
  };

  return {
    asOfDate: ctx.referenceDate,
    role,
    kpis,
    feeCollectionOverview: buildCollectionOverview(invoices, incomingPayments, ctx.months, period, stats),
    requiringAction: buildActionItems({ stats, unreconciled, pendingPolicies }),
    ...(isHead ? { incomeAndExpenditure: incomeExpenditure } : {}),
    ...(isHead ? { upcomingObligations: buildUpcomingObligationsSection(billingObligations, horizon) } : {}),
    feeCollectionBreakdown: buildBreakdownRows(invoices, ctx.referenceDate, groupBy),
    receivablesAndAgeing: buildAgeingResponse(stats),
  };
}

export async function getCollectionOverview(query = {}) {
  const period = query.period === "quarterly" ? "quarterly" : "monthly";
  const ctx = await resolveContextWindow(query);
  const [invoices, incomingPayments] = await Promise.all([
    financeDashboardRepo.fetchGeneratedInvoices(),
    financeDashboardRepo.fetchPaymentsInRange({
      startDate: ctx.months[0]?.key ? `${ctx.months[0].key}-01` : ctx.fyRange.startDate,
      endDate: ctx.fyRange.endDate,
      paymentType: "INCOMING",
    }),
  ]);

  const stats = aggregateInvoiceMetrics(invoices, ctx.referenceDate);
  return buildCollectionOverview(invoices, incomingPayments, ctx.months, period, stats);
}

export async function getBreakdown(query = {}) {
  const groupBy = query.groupBy === "batch" ? "batch" : "programme";
  const ctx = await resolveContextWindow(query);
  const invoices = await financeDashboardRepo.fetchGeneratedInvoices();
  return buildBreakdownRows(invoices, ctx.referenceDate, groupBy);
}

export async function getAgeing(query = {}) {
  const ctx = await resolveContextWindow(query);
  const invoices = await financeDashboardRepo.fetchGeneratedInvoices();
  return buildAgeingResponse(aggregateInvoiceMetrics(invoices, ctx.referenceDate));
}

export async function getRequiringAction(query = {}) {
  const ctx = await resolveContextWindow(query);
  const [invoices, unreconciled, pendingPolicies] = await Promise.all([
    financeDashboardRepo.fetchGeneratedInvoices(),
    financeDashboardRepo.getUnreconciledPaymentStats(),
    financeDashboardRepo.fetchPendingFeePolicies(),
  ]);
  const stats = aggregateInvoiceMetrics(invoices, ctx.referenceDate);
  return buildActionItems({ stats, unreconciled, pendingPolicies });
}

export async function getIncomeExpenditure(query = {}) {
  const incomeView = (query.incomeView || query.view) === "expense" ? "expense" : "trend";
  const ctx = await resolveContextWindow(query);
  const fyPayments = await financeDashboardRepo.fetchPaymentsInRange({
    startDate: ctx.fyRange.startDate,
    endDate: ctx.fyRange.endDate,
  });
  return buildIncomeExpenditureSection(fyPayments, ctx.fyRange, incomeView);
}

export async function getUpcomingObligations(query = {}) {
  const horizon = [7, 15, 30].includes(Number(query.horizon)) ? Number(query.horizon) : 15;
  const referenceDate = formatQueryDate(query.date);
  const items = await financeDashboardRepo.fetchUpcomingBillingObligations({
    today: referenceDate,
    horizonEnd: addDays(referenceDate, horizon),
  });
  return buildUpcomingObligationsSection(items, horizon);
}
