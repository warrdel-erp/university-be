import sequelize from "../../../database/sequelizeConfig.js";
import * as paymentRepo from "../repository/studentFeePaymentRepository.js";
import {
  decimalAdd,
  decimalCompare,
  decimalSubtract,
  decimalSum,
  toMoneyNumber,
} from "../../../utility/decimalMoney.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function executeWithDeadlockRetry(fn, maxRetries = 3) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      const isDeadlock =
        err?.original?.code === "ER_LOCK_DEADLOCK" ||
        err?.parent?.code === "ER_LOCK_DEADLOCK" ||
        err?.original?.errno === 1213 ||
        err?.message?.includes("Deadlock");

      if (isDeadlock && attempt < maxRetries) {
        const delay = Math.floor(Math.random() * 100) + 50; // 50-150ms backoff
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      throw err;
    }
  }
}

function toPlain(row) {
  if (!row) return null;
  return typeof row.get === "function" ? row.get({ plain: true }) : row;
}

function formatStudentDisplayName(student) {
  if (!student) return "";
  return [student.firstName, student.middleName, student.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
}

function formatPaymentListStudent(student) {
  const s = toPlain(student);
  if (!s?.studentId) return null;

  const course = s.course ?? {};
  const session = s.studentSession ?? {};

  return {
    studentId: s.studentId,
    firstName: s.firstName ?? null,
    middleName: s.middleName ?? null,
    lastName: s.lastName ?? null,
    studentName: formatStudentDisplayName(s) || null,
    scholarNumber: s.scholarNumber ?? null,
    email: s.email ?? null,
    mobileNumber: s.mobileNumber ?? null,
    enrollNumber: s.enrollNumber ?? null,
    batchId: s.studyBatchId ?? s.batchId ?? null,
    admissionBatchId: s.batchId ?? null,
    studyBatchId: s.studyBatchId ?? s.batchId ?? null,
    courseId: course.courseId ?? s.courseId ?? null,
    courseName: course.courseName ?? null,
    sessionId: session.sessionId ?? s.sessionId ?? null,
    sessionName: session.sessionName ?? null,
  };
}

function formatPaymentItem(row) {
  const item = toPlain(row);
  if (!item) return null;
  return {
    paymentItemId: item.paymentItemId,
    paymentId: item.paymentId,
    referenceId: item.referenceId,
    referenceType: item.referenceType,
    amount: toMoneyNumber(item.amount),
    createdAt: item.createdAt ?? item.created_at ?? null,
    updatedAt: item.updatedAt ?? item.updated_at ?? null,
  };
}

function resolvePayeeForPaymentList(payeeType, payeeId, studentById) {
  if (payeeType !== "STUDENT") {
    return { payeeId, payeeType };
  }
  return formatPaymentListStudent(studentById.get(payeeId)) ?? { payeeId, payeeType };
}

export function formatStudentFeePaymentRecord(row, payee = null) {
  const p = toPlain(row);
  if (!p) return null;

  const rawPaymentDate = p.paymentDate ?? p.payment_date;
  const paymentDate = rawPaymentDate
    ? (typeof rawPaymentDate === "string" ? rawPaymentDate.slice(0, 10) : new Date(rawPaymentDate).toISOString().slice(0, 10))
    : (p.createdAt ?? p.created_at ? new Date(p.createdAt ?? p.created_at).toISOString().slice(0, 10) : null);

  return {
    studentFeePaymentId: p.studentFeePaymentId,
    paymentType: p.paymentType,
    payeeId: p.payeeId,
    payeeType: p.payeeType,
    payee,
    amount: toMoneyNumber(p.amount),
    paymentMethod: p.paymentMethod,
    paymentDate,
    referenceNumber: p.referenceNumber ?? null,
    transactionId: p.transactionId ?? null,
    receivedBy: p.receivedBy ?? null,
    remark: p.remark ?? null,
    instituteId: p.instituteId,
    createdBy: p.createdBy,
    createdAt: p.createdAt ?? p.created_at ?? null,
    updatedAt: p.updatedAt ?? p.updated_at ?? null,
  };
}

export function formatStudentFeePayment(row) {
  const p = toPlain(row);
  if (!p) return null;

  const paymentItems = [];
  for (const item of p.paymentItems ?? []) {
    paymentItems.push(formatPaymentItem(item));
  }

  return {
    ...formatStudentFeePaymentRecord(row),
    paymentItems,
  };
}

/**
 * Executes a validated student fee payment inside an active Sequelize transaction.
 * Shared by `/studentFeePayment/payment/details` and the deactivation demand-payment flow.
 */
export async function executeStudentFeePaymentInTx({
  body,
  createdBy,
  transaction,
  requireFullDemandPayment = false,
}) {
  const paymentType = body.paymentType ?? "INCOMING";
  if (paymentType !== "INCOMING") {
    throw httpError("Only INCOMING payments are supported for student fee invoices");
  }

  const referenceKeys = body.paymentItems.map(
    (line) => `${line.referenceType}:${line.referenceId}`
  );
  if (new Set(referenceKeys).size !== referenceKeys.length) {
    throw httpError("Duplicate referenceId and referenceType in paymentItems", 400);
  }

  const paymentTotal = toMoneyNumber(body.amount);
  const itemsTotal = decimalSum(
    body.paymentItems.map((item) => toMoneyNumber(item.amount))
  );

  if (decimalCompare(paymentTotal, 0) <= 0) {
    throw httpError("amount must be greater than 0");
  }

  if (decimalCompare(paymentTotal, itemsTotal) !== 0) {
    throw httpError(
      `amount must equal the sum of paymentItems amounts (${itemsTotal})`
    );
  }

  if (body.transactionId) {
    const existingPayment = await paymentRepo.findPaymentByTransactionId(body.transactionId, {
      transaction,
    });
    if (existingPayment) {
      throw httpError(`A payment with transactionId '${body.transactionId}' already exists`, 409);
    }
  }

  // 1. Resolve true referenceId for all items prior to locking
  const preparedItems = [];
  for (const line of body.paymentItems) {
    let referenceId = line.referenceId || line.studentFeeInvoiceId;
    const billingScheduleItemId = line.billingScheduleItemId || line.billing_schedule_item_id;
    const referenceType =
      line.referenceType ||
      (billingScheduleItemId || line.studentFeeInvoiceId ? "STUDENT_FEE_INVOICE" : "STUDENT_FEE_INVOICE");
    const amount = toMoneyNumber(line.amount);

    if (decimalCompare(amount, 0) <= 0) {
      throw httpError("Each payment item amount must be greater than 0");
    }

    if (referenceType === "STUDENT_FEE_INVOICE") {
      if (body.payeeType !== "STUDENT") {
        throw httpError("payeeType must be STUDENT for student fee invoice payment items", 400);
      }

      if (!referenceId && billingScheduleItemId) {
        const inv = await paymentRepo.findInvoiceByBillingScheduleItemAndStudent(
          billingScheduleItemId,
          body.payeeId,
          { transaction }
        );
        if (!inv) {
          throw httpError(
            `No generated invoice found for billingScheduleItemId ${billingScheduleItemId} and student ${body.payeeId}`,
            404
          );
        }
        referenceId = inv.studentFeeInvoiceId;
      }

      if (!referenceId) {
        throw httpError("Either referenceId or billingScheduleItemId is required for each payment item", 400);
      }
    }

    preparedItems.push({
      ...line,
      referenceId: Number(referenceId),
      referenceType,
      amount,
    });
  }

  // 2. Sort items strictly in ascending order by referenceId to ensure locks are ALWAYS requested in the exact same sequence (prevents deadlocks)
  preparedItems.sort((a, b) => Number(a.referenceId) - Number(b.referenceId));

  const lines = [];

  // 3. Acquire row locks and validate payment totals in sorted order
  for (const line of preparedItems) {
    const { referenceId, referenceType, amount } = line;

    if (referenceType === "STUDENT_FEE_INVOICE") {
      const invoiceTotals = await paymentRepo.getInvoicePaymentTotals(referenceId, {
        transaction,
      });
      if (!invoiceTotals) {
        throw httpError(`Student fee invoice not found: ${referenceId}`, 404);
      }

      const invoicePlain = toPlain(invoiceTotals.invoice);
      const invoiceTotal = invoiceTotals.total;
      const previousPaidAmount = invoiceTotals.paidAmount;
      const dueAmount = Math.max(0, decimalSubtract(invoiceTotal, previousPaidAmount));

      if (Number(body.payeeId) !== Number(invoicePlain.studentId)) {
        throw httpError("payeeId does not match the invoice student", 400);
      }

      if (invoicePlain.status !== "generated") {
        throw httpError(`Invoice must be generated before recording payment: ${referenceId}`);
      }

      if (invoicePlain.paymentStatus === "settled") {
        throw httpError(`Invoice ${referenceId} is already settled and closed`, 400);
      }

      if (decimalCompare(previousPaidAmount, invoiceTotal) >= 0) {
        throw httpError("Invoice is already fully paid", 400);
      }
      if (decimalCompare(amount, dueAmount) > 0) {
        throw httpError(
          `Payment amount exceeds due amount (total - paidAmount). Maximum payable: ${dueAmount}`,
          400
        );
      }
      if (requireFullDemandPayment && decimalCompare(amount, dueAmount) !== 0) {
        throw httpError(
          `Full demand amount (${dueAmount}) is required for settlement demand payment`,
          400
        );
      }

      lines.push({
        referenceId,
        referenceType,
        amount,
        total: invoiceTotal,
        previousPaidAmount,
        newPaidAmount: decimalAdd(previousPaidAmount, amount),
        isDemand: Boolean(invoicePlain.isDemand),
        studentDeactiveRequestId: invoicePlain.studentDeactiveRequestId ?? null,
      });
      continue;
    }

    if (referenceType === "STUDENT_LIBRARY_INVOICE") {
      throw httpError("STUDENT_LIBRARY_INVOICE payment items are not supported yet", 400);
    }

    lines.push({ referenceId, referenceType, amount });
  }

  const paymentDate =
    body.paymentDate || new Date().toISOString().slice(0, 10);

  const payment = await paymentRepo.createStudentFeePayment(
    {
      ...(body.universityId != null ? { universityId: body.universityId } : {}),
      ...(body.instituteId != null ? { instituteId: body.instituteId } : {}),
      ...(body.campusId != null ? { campusId: body.campusId } : {}),
      paymentType,
      payeeId: body.payeeId,
      payeeType: body.payeeType,
      amount: paymentTotal,
      paymentMethod: body.paymentMethod,
      paymentDate,
      referenceNumber: body.referenceNumber,
      transactionId: body.transactionId,
      receivedBy: body.receivedBy ?? null,
      remark: body.remark ?? null,
      createdBy,
    },
    { transaction }
  );

  for (const line of lines) {
    await paymentRepo.createPaymentItem(
      {
        paymentId: payment.studentFeePaymentId,
        referenceId: line.referenceId,
        referenceType: line.referenceType,
        amount: line.amount,
      },
      { transaction }
    );

    if (line.referenceType === "STUDENT_FEE_INVOICE") {
      const totalsAfter = await paymentRepo.getInvoicePaymentTotals(line.referenceId, {
        transaction,
      });
      const paidAfter = toMoneyNumber(totalsAfter.paidAmount);
      let paymentStatus = "unpaid";
      if (decimalCompare(paidAfter, 0) > 0) {
        paymentStatus =
          decimalCompare(paidAfter, totalsAfter.total) < 0 ? "partial" : "paid";
      }

      line.amountsAfterPayment = {
        total: totalsAfter.total,
        paidAmount: paidAfter,
        dueAmount: decimalSubtract(totalsAfter.total, paidAfter),
        paymentStatus,
      };

      await paymentRepo.updateInvoicePaymentStatus(
        line.referenceId,
        paymentStatus,
        paidAfter,
        { transaction }
      );

      if (line.isDemand && line.studentDeactiveRequestId && paymentStatus === "paid") {
        const paymentRef =
          body.referenceNumber ||
          body.transactionId ||
          `PAY-${payment.studentFeePaymentId}`;
        await paymentRepo.syncSettlementOnDemandPayment(
          line.studentDeactiveRequestId,
          line.referenceId,
          paymentRef,
          createdBy,
          { transaction }
        );
      }
    }
  }

  return {
    studentFeePaymentId: payment.studentFeePaymentId,
    paymentTotal,
    resolvedLines: lines,
  };
}

export async function recordStudentFeePaymentFromDetails(body, createdBy) {
  const { studentFeePaymentId, paymentTotal, resolvedLines } =
    await executeWithDeadlockRetry(async () => {
      return withAuditEvent(
        AUDIT_EVENTS.STUDENT_FEE_PAYMENT_RECORD,
        async ({ transaction }) =>
          executeStudentFeePaymentInTx({ body, createdBy, transaction })
      );
    });

  const payment = await paymentRepo.findStudentFeePaymentById(studentFeePaymentId);

  const verifiedPaymentItems = [];
  for (const line of resolvedLines) {
    const verified = {
      referenceId: line.referenceId,
      referenceType: line.referenceType,
      amount: toMoneyNumber(line.amount),
    };
    if (line.amountsAfterPayment) {
      verified.total = line.amountsAfterPayment.total;
      verified.paidAmount = line.amountsAfterPayment.paidAmount;
      verified.dueAmount = line.amountsAfterPayment.dueAmount;
      verified.paymentStatus = line.amountsAfterPayment.paymentStatus;
    }
    verifiedPaymentItems.push(verified);
  }

  return {
    payment: formatStudentFeePayment(payment),
    verified: {
      payeeId: body.payeeId,
      total: paymentTotal,
      paymentItems: verifiedPaymentItems,
    },
  };
}

function formatPaymentWithPayee(payment, studentById) {
  const plain = toPlain(payment);
  const payee = resolvePayeeForPaymentList(plain.payeeType, plain.payeeId, studentById);
  const paymentItems = (plain.paymentItems || []).map((item) => formatPaymentItem(item));

  return {
    ...formatStudentFeePaymentRecord(payment, payee),
    paymentItems,
  };
}

async function loadStudentByIdMapForPayments(payments) {
  const studentIds = paymentRepo.collectStudentPayeeIdsFromPayments(payments);
  const studentRows = await paymentRepo.findStudentsByIdsForPaymentList(studentIds);
  const studentById = new Map();
  for (const row of studentRows) {
    const plain = toPlain(row);
    studentById.set(plain.studentId, row);
  }
  return studentById;
}

export async function getStudentFeePaymentById(studentFeePaymentId) {
  const payment = await paymentRepo.findStudentFeePaymentById(studentFeePaymentId);
  if (!payment) {
    throw httpError("Student fee payment not found", 404);
  }

  const studentById = await loadStudentByIdMapForPayments([payment]);
  return formatPaymentWithPayee(payment, studentById);
}

export async function getStudentFeePaymentsByInvoiceId(studentFeeInvoiceId, { paymentDate } = {}) {
  const invoice = await paymentRepo.findStudentFeeInvoiceForPayment(studentFeeInvoiceId);
  if (!invoice) {
    throw httpError("Student fee invoice not found", 404);
  }

  const payments = await paymentRepo.findStudentFeePaymentsByInvoiceId(studentFeeInvoiceId, { paymentDate });
  if (!payments.length) {
    throw httpError("No payment found for this invoice", 404);
  }

  const studentById = await loadStudentByIdMapForPayments(payments);

  return {
    studentFeeInvoiceId: Number(studentFeeInvoiceId),
    payments: payments.map((payment) => formatPaymentWithPayee(payment, studentById)),
  };
}

export async function listStudentFeePayments(query) {
  const { rows, total, page, limit } = await paymentRepo.findAllPaymentsPaginated(
    { payeeId: query.payeeId, search: query.search, paymentDate: query.paymentDate },
    { page: query.page, limit: query.limit }
  );

  const studentIds = paymentRepo.collectStudentPayeeIdsFromPayments(rows);
  const studentRows = await paymentRepo.findStudentsByIdsForPaymentList(studentIds);
  const studentById = new Map();
  for (const row of studentRows) {
    const plain = toPlain(row);
    studentById.set(plain.studentId, row);
  }

  const payments = [];
  for (const row of rows) {
    const plain = toPlain(row);
    const payee = resolvePayeeForPaymentList(plain.payeeType, plain.payeeId, studentById);
    payments.push(formatStudentFeePaymentRecord(row, payee));
  }

  return {
    data: { payments },
    pagination: { page, limit, total },
  };
}

export async function getPaymentDetails(studentId, { billingScheduleItemId } = {}) {
  const [studentRow, invoiceRows, lastPaymentRow] = await Promise.all([
    paymentRepo.findStudentForPaymentDetails(studentId),
    paymentRepo.findGeneratedInvoicesForPaymentDetails(studentId, { billingScheduleItemId }),
    paymentRepo.findLastIncomingPaymentForStudentPayee(studentId),
  ]);

  if (!studentRow) {
    throw httpError("Student not found", 404);
  }

  const invoices = [];
  const invoiceIds = [];
  for (const row of invoiceRows) {
    const invoice = toPlain(row);
    invoices.push(invoice);
    invoiceIds.push(invoice.studentFeeInvoiceId);
  }

  const paidByReferenceId = await paymentRepo.sumPaidAmountByReferenceIds(
    invoiceIds,
    "STUDENT_FEE_INVOICE"
  );

  const outstandingInvoices = [];
  const balanceDueAmounts = [];

  for (const invoice of invoices) {
    if (invoice.paymentStatus === "settled") continue;
    const baseAmount = toMoneyNumber(
      invoice.baseAmount != null
        ? invoice.baseAmount
        : Number(invoice.total || 0) + Number(invoice.discountAmount || 0)
    );
    const discountAmount = toMoneyNumber(
      invoice.discountAmount != null ? invoice.discountAmount : 0
    );
    // baseAmount - discountAmount is the truth
    const total = Math.max(0, decimalSubtract(baseAmount, discountAmount));
    const paidAmount = toMoneyNumber(
      paidByReferenceId.get(invoice.studentFeeInvoiceId) ?? invoice.paidAmount ?? 0
    );
    const balanceDue = Math.max(0, decimalSubtract(total, paidAmount));

    if (decimalCompare(paidAmount, total) >= 0) continue;

    let paymentStatus = "unpaid";
    if (decimalCompare(paidAmount, 0) > 0) {
      paymentStatus = decimalCompare(paidAmount, total) < 0 ? "partial" : "paid";
    }

    outstandingInvoices.push({
      studentFeeInvoiceId: invoice.studentFeeInvoiceId,
      studentId: invoice.studentId,
      billing_schedule_item_id: invoice.billingScheduleItemId ?? null,
      billingScheduleItem: invoice.billingScheduleItem
        ? {
            billing_schedule_item_id: invoice.billingScheduleItem.billingScheduleItemId,
            amount: toMoneyNumber(invoice.billingScheduleItem.amount),
            plannedDate: invoice.billingScheduleItem.plannedDate,
            status: invoice.billingScheduleItem.status,
          }
        : null,
      baseAmount,
      discountAmount,
      total,
      paidAmount,
      balanceDue,
      status: invoice.status,
      isDemand: Boolean(invoice.isDemand),
      studentDeactiveRequestId: invoice.studentDeactiveRequestId ?? null,
      paymentStatus,
      createDate: invoice.createDate,
      dueDate: invoice.dueDate ?? null,
    });
    balanceDueAmounts.push(balanceDue);
  }

  const lastPayment = toPlain(lastPaymentRow);

  return {
    student: formatPaymentListStudent(studentRow),
    totalInvoices: invoices.length,
    lastPayment: lastPayment
      ? {
          studentFeePaymentId: lastPayment.studentFeePaymentId,
          amount: toMoneyNumber(lastPayment.amount),
          paymentMethod: lastPayment.paymentMethod ?? null,
          paymentDate:
            lastPayment.paymentDate ??
            lastPayment.payment_date ??
            (lastPayment.createdAt ?? lastPayment.created_at
              ? new Date(lastPayment.createdAt ?? lastPayment.created_at).toISOString().slice(0, 10)
              : null),
        }
      : null,
    outstandingAmount: decimalSum(balanceDueAmounts),
    totalPaymentReceived: decimalSum([...paidByReferenceId.values()]),
    invoices: outstandingInvoices,
  };
}
