import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";
import { formatQueryDate, parseLocalDateOnly } from "../../../utility/helper.js";
import { decimalAdd, decimalSubtract, toMoneyNumber } from "../../../utility/decimalMoney.js";
import {
  resolveFinancialYearRange,
  roundPercent,
  toYearMonthKey,
} from "../utils/leadershipHelpers.js";

/**
 * Fetches Fee Collection & Receivables analytics; marks accrual Income/Expenditure as unavailable.
 */
export async function getFinancePerformanceData({
  campusId,
  academicYearId,
  fy,
  cumulative = false,
  date,
} = {}) {
  const referenceDate = formatQueryDate(date);
  const cutoff90DateObj = parseLocalDateOnly(referenceDate);
  cutoff90DateObj.setDate(cutoff90DateObj.getDate() - 90);
  const cutoff90Date = formatQueryDate(cutoff90DateObj);

  const fyRange = resolveFinancialYearRange(fy, parseLocalDateOnly(referenceDate));

  const studentInclude = {
    model: model.studentModel,
    as: "studentFeeInvoiceStudent",
    attributes: ["studentId", "campusId", "sessionId"],
    required: campusId != null || academicYearId != null,
    ...(campusId != null ? { where: { campusId } } : {}),
    ...(academicYearId != null
      ? {
          include: [
            {
              model: model.sessionModel,
              as: "studentSession",
              attributes: ["sessionId", "academicYearId"],
              required: true,
              where: { academicYearId },
            },
          ],
        }
      : {}),
  };

  const paymentStudentInclude =
    campusId != null || academicYearId != null
      ? [
          {
            model: model.studentModel,
            as: "studentPayee",
            attributes: ["studentId", "campusId"],
            required: true,
            ...(campusId != null ? { where: { campusId } } : {}),
            ...(academicYearId != null
              ? {
                  include: [
                    {
                      model: model.sessionModel,
                      as: "studentSession",
                      attributes: ["sessionId", "academicYearId"],
                      required: true,
                      where: { academicYearId },
                    },
                  ],
                }
              : {}),
          },
        ]
      : [];

  const [invoices, incomingPayments] = await Promise.all([
    scoped(model.studentFeeInvoiceModel).findAll({
      where: { status: "generated" },
      attributes: [
        "studentFeeInvoiceId",
        "total",
        "paidAmount",
        "dueDate",
        "createDate",
        "paymentStatus",
      ],
      include: [studentInclude],
      raw: true,
    }),
    scoped(model.studentFeePaymentModel).findAll({
      where: {
        paymentType: "INCOMING",
        paymentDate: { [Op.between]: [fyRange.startDate, fyRange.endDate] },
      },
      attributes: ["studentFeePaymentId", "amount", "paymentDate"],
      include: paymentStudentInclude,
      raw: true,
    }),
  ]);

  let dueDemand = 0;
  let collected = 0;
  let overdue = 0;
  let beyond90Days = 0;

  for (const inv of invoices) {
    const total = toMoneyNumber(inv.total ?? 0);
    const paid = toMoneyNumber(inv.paidAmount ?? 0);
    dueDemand = decimalAdd(dueDemand, total);
    collected = decimalAdd(collected, paid);

    if (inv.paymentStatus === "unpaid" || inv.paymentStatus === "partial") {
      const pending = Math.max(0, decimalSubtract(total, paid));
      if (inv.dueDate && inv.dueDate < referenceDate) {
        overdue = decimalAdd(overdue, pending);
      }
      if (inv.dueDate && inv.dueDate < cutoff90Date) {
        beyond90Days = decimalAdd(beyond90Days, pending);
      }
    }
  }

  const monthlyTotals = new Map();
  for (const pay of incomingPayments) {
    const monthKey = toYearMonthKey(pay.paymentDate);
    if (!monthKey) continue;
    const prev = monthlyTotals.get(monthKey) || 0;
    monthlyTotals.set(monthKey, decimalAdd(prev, toMoneyNumber(pay.amount ?? 0)));
  }

  let runningTotal = 0;
  const monthlyCollectionGraph = fyRange.months.map((m) => {
    const monthAmount = monthlyTotals.get(m.key) || 0;
    runningTotal = decimalAdd(runningTotal, monthAmount);
    return {
      monthKey: m.key,
      label: m.label,
      amount: cumulative ? runningTotal : monthAmount,
    };
  });

  return {
    financialYear: fyRange.fyLabel,
    cumulative: Boolean(cumulative),
    incomeExpenditure: {
      available: false,
      totalIncome: null,
      totalExpenditure: null,
      netSurplus: null,
      marginPct: null,
      monthlySeries: [],
      reason:
        "Institutional expenditure, payroll, and general ledger accounting tables are not present in DB",
    },
    feeCollection: {
      available: true,
      dueDemand,
      collected,
      overdue,
      beyond90Days,
      collectionPct: roundPercent(collected, dueDemand),
      collectionTargetPct: null,
      shortfall: null,
      monthlyGraph: monthlyCollectionGraph,
    },
  };
}
