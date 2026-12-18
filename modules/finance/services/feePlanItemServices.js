import sequelize from '../../../database/sequelizeConfig.js';
import * as repo from '../repository/feePlanItemRepository.js';
import { resolveActiveAcademicYearContext } from '../../../utility/curriculumSubjectsByActiveYear.js';
import { buildTermName, resolveTotalTerms, termsForYear, yearFromTerm } from '../../../utility/courseTerms.js';
import {
  decimalAdd,
  decimalMultiply,
  toMoneyNumber,
} from '../../../utility/decimalMoney.js';
import { FEE_PLAN_PUBLISH_STATUS, isStudentStatusActive } from '../../../constant.js';
import { getTenantStore } from '../../../utility/requestContext.js';
import { withAuditEvent } from '../../../utility/audit/withAuditEvent.js';
import { AUDIT_EVENTS } from '../../../const/auditEvents.js';

function httpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  throw err;
}

function resolveStatus(items) {
  if (!items.length) return 'Setup Required';

  let published = 0;
  let draft = 0;
  for (const item of items) {
    if (item.publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
      published += 1;
    } else {
      draft += 1;
    }
  }
  if (published && !draft) return 'Published';
  if (published && draft) return 'In Review';
  return 'Draft';
}

function resolveYearConfigStatus(items) {
  if (!items.length) return 'Not Started';

  let published = 0;
  let draft = 0;
  for (const item of items) {
    if (item.publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
      published += 1;
    } else {
      draft += 1;
    }
  }
  if (published && !draft) return 'Approved';
  if (published && draft) return 'In Review';
  return 'Draft';
}

function sumSubItemsAmount(subItems) {
  let total = 0;
  for (const sub of subItems || []) {
    total = decimalAdd(total, toMoneyNumber(sub.amount));
  }
  return total;
}

function sumItemsAmount(items) {
  let total = 0;
  for (const item of items) {
    total = decimalAdd(total, sumSubItemsAmount(item.feePlanSubItems));
  }
  return total;
}

function countComponents(items) {
  let count = 0;
  for (const item of items) {
    count += (item.feePlanSubItems || []).length;
  }
  return count;
}

function groupItemsByTerm(items) {
  const byTerm = new Map();
  for (const item of items) {
    if (item.term != null) {
      byTerm.set(Number(item.term), item);
    }
  }
  return byTerm;
}

function buildCurrentTerms(course, yearNumber, items = []) {
  const byTerm = groupItemsByTerm(items);
  const terms = [];
  for (const term of termsForYear(yearNumber, course)) {
    const termItem = byTerm.get(term);
    const termConfigStatus = termItem
      ? (termItem.publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED ? 'Approved' : 'Draft')
      : 'Not Started';
    terms.push({
      term,
      termName: buildTermName(course.termType, term),
      feePlanItemId: termItem ? termItem.feePlanItemId : null,
      amount: termItem ? sumItemsAmount([termItem]) : null,
      configurationStatus: termConfigStatus,
      publishStatus: termItem ? termItem.publishStatus : null,
    });
  }
  return terms;
}

function academicPositionLabel(course, yearNumber) {
  const terms = buildCurrentTerms(course, yearNumber);
  if (!terms.length) return `Year ${yearNumber}`;
  if (terms.length === 1) return `${terms[0].termName}`;
  return `${terms[0].termName} â€“ ${terms[terms.length - 1].termName}`;
}

function groupItemsByYear(items, course) {
  const byYear = new Map();
  for (const item of items) {
    let year = item.year != null ? Number(item.year) : 0;
    if (!year && item.term != null && course) {
      year = yearFromTerm(item.term, course);
    }
    if (!byYear.has(year)) {
      byYear.set(year, []);
    }
    byYear.get(year).push(item);
  }
  return byYear;
}

function mapSubItem(sub) {
  return {
    feePlanSubitemId: sub.feePlanSubitemId,
    feeTypeId: sub.feeTypeId,
    name: sub.feeTypeCatalog ? sub.feeTypeCatalog.name : null,
    ledgerType: sub.feeTypeCatalog ? sub.feeTypeCatalog.ledgerType : null,
    refundable: sub.feeTypeCatalog ? sub.feeTypeCatalog.refundable : null,
    amount: toMoneyNumber(sub.amount),
    isMainSubItem: sub.isMainSubItem === true || sub.isMainSubItem === 1,
    createdAt: sub.createdAt,
    updatedAt: sub.updatedAt,
  };
}

function mapScheduleSubItem(sub) {
  const planSub = sub.feePlanSubItem || {};
  const catalog = planSub.feeTypeCatalog || {};
  return {
    billingScheduleSubItemId: sub.billingScheduleSubItemId,
    feePlanSubitemId: sub.feePlanSubItemId,
    feeTypeId: planSub.feeTypeId,
    name: catalog.name || null,
    ledgerType: catalog.ledgerType || null,
    refundable: catalog.refundable || null,
    amount: toMoneyNumber(sub.amount),
    isMainSubItem: planSub.isMainSubItem === true || planSub.isMainSubItem === 1,
    createdAt: sub.createdAt,
    updatedAt: sub.updatedAt,
  };
}

function resolveBillingStatus({
  createDate,
  raisedCount,
  expectedStudents,
  publishStatus,
}) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (expectedStudents > 0 && raisedCount >= expectedStudents) {
    return 'Done';
  }
  if (publishStatus !== FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
    return 'Draft';
  }
  if (createDate && createDate > today) {
    return 'Upcoming';
  }
  if (createDate && createDate < today) {
    return 'Due';
  }
  return 'Ready to Raise';
}

async function assertFeeTypeCatalogsExist(feeTypeCatalogIds, transaction) {
  const uniqueIds = Array.from(
    new Set((feeTypeCatalogIds || []).map((id) => Number(id)).filter((id) => !Number.isNaN(id) && id > 0))
  );
  if (!uniqueIds.length) {
    return;
  }
  const rows = await repo.findFeeTypeCatalogsByIds(uniqueIds, { transaction });
  if (rows.length !== uniqueIds.length) {
    const foundIds = new Set(rows.map((r) => Number(r.feeTypeCatalogId)));
    const missingIds = uniqueIds.filter((id) => !foundIds.has(id));
    httpError(
      `One or more feeTypeCatalogId values were not found: [${missingIds.join(', ')}]`,
      400,
    );
  }
}

async function loadFeePlanItemDetail(feePlanItemId, transaction) {
  const row = await repo.findFeePlanItemById(feePlanItemId, {
    withSubItems: true,
    transaction,
  });
  if (!row) {
    httpError(`Fee plan item (ID: ${feePlanItemId}) not found`, 404);
  }
  const plain = row.get({ plain: true });
  const feePlanSubItems = [];
  for (const sub of plain.feePlanSubItems || []) {
    feePlanSubItems.push(mapSubItem(sub));
  }
  return {
    feePlanItemId: plain.feePlanItemId,
    batchId: plain.batchId,
    year: plain.year,
    term: plain.term != null ? Number(plain.term) : null,
    name: plain.name,
    createDate: plain.createDate,
    publishStatus: plain.publishStatus,
    publishedAt: plain.publishedAt,
    publishedBy: plain.publishedBy,
    amount: sumSubItemsAmount(plain.feePlanSubItems),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    feePlanSubItems,
  };
}

export async function getFeePlanBatches(filters = {}) {
  const [batchRows, academicCtx] = await Promise.all([
    repo.findFeePlanBatchesOverview(filters),
    resolveActiveAcademicYearContext(),
  ]);

  const activeCalendarYear = Number(academicCtx.activeBatchYear);
  const academicYearPlain = academicCtx.academicYear.get
    ? academicCtx.academicYear.get({ plain: true })
    : academicCtx.academicYear;

  const batchIds = [];
  for (const row of batchRows) {
    batchIds.push(Number(row.batchId));
  }
  const studentCountMap = await repo.countStudentsByBatchIds(batchIds);

  const search = filters.search ? String(filters.search).trim().toLowerCase() : '';
  const statusFilter = filters.status;
  const summary = {
    totalBatches: 0,
    published: 0,
    inReview: 0,
    draft: 0,
    setupRequired: 0,
  };
  const groupMap = new Map();

  for (const row of batchRows) {
    const plain = row.get({ plain: true });
    const session = plain.session;
    const course = session.course;
    const batchYear = Number(plain.batch);
    const duration = Number(course.courseDuration) || 0;
    const currentYear = activeCalendarYear - batchYear + 1;
    const endYear = batchYear + duration;
    const items = plain.feePlanItems || [];

    if (search) {
      const text = `${course.courseName} ${course.courseCode} ${session.sessionName} ${batchYear}`.toLowerCase();
      if (!text.includes(search)) continue;
    }

    const status = resolveStatus(items);
    if (statusFilter && status !== statusFilter) continue;

    const inRange = currentYear >= 1 && currentYear <= duration;
    const currentTerms = inRange ? buildCurrentTerms(course, currentYear) : [];
    let currentPositionLabel = null;
    if (inRange && currentTerms.length) {
      currentPositionLabel = `${academicPositionLabel(course, currentYear)} Â· Year ${currentYear}`;
    } else if (inRange) {
      currentPositionLabel = `Year ${currentYear}`;
    }

    summary.totalBatches += 1;
    if (status === 'Published') summary.published += 1;
    else if (status === 'In Review') summary.inReview += 1;
    else if (status === 'Draft') summary.draft += 1;
    else summary.setupRequired += 1;

    const groupKey = `${course.courseId}_${session.sessionId}`;
    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        courseId: course.courseId,
        courseName: course.courseName,
        courseCode: course.courseCode,
        sessionId: session.sessionId,
        sessionName: session.sessionName,
        batches: [],
      });
    }

    groupMap.get(groupKey).batches.push({
      batchId: Number(plain.batchId),
      batch: batchYear,
      admissionBatch: `${batchYear}-${String(endYear).slice(-2)}`,
      academicYears: `${batchYear} - ${endYear}`,
      currentYear: inRange ? currentYear : null,
      currentTerms,
      currentPositionLabel,
      feePlan: {
        feePlanItemCount: items.length,
      },
      studentCount: studentCountMap.get(Number(plain.batchId)) || 0,
      currentYearStatus: status,
    });
  }

  const groups = [];
  for (const group of groupMap.values()) {
    groups.push(group);
  }

  return {
    activeCalendarYear,
    academicYear: `${activeCalendarYear}-${String(activeCalendarYear + 1).slice(-2)}`,
    academicYearId: academicCtx.academicYearId,
    yearTitle: academicYearPlain.yearTitle,
    summary,
    groups,
  };
}

export async function getBatchFeePlanOverview(batchId) {
  const resolvedBatchId = Number(batchId);

  const [batchRow, academicCtx, studentCountMap] = await Promise.all([
    repo.findBatchWithFeePlanItems(resolvedBatchId, { withSubItems: true }),
    resolveActiveAcademicYearContext(),
    repo.countStudentsByBatchIds([resolvedBatchId]),
  ]);

  if (!batchRow) {
    httpError(`Batch (ID: ${resolvedBatchId}) not found`, 404);
  }

  const batch = batchRow.get({ plain: true });
  const session = batch.session;
  if (!session || !session.course) {
    httpError(`Batch (ID: ${resolvedBatchId}) is missing session or course`, 400);
  }
  const course = session.course;
  const batchYear = Number(batch.batch);
  const duration = Number(course.courseDuration) || 0;
  const totalTerms = resolveTotalTerms(course);
  const activeCalendarYear = Number(academicCtx.activeBatchYear);
  const currentYear = activeCalendarYear - batchYear + 1;
  const endYear = batchYear + duration;
  const items = batch.feePlanItems || [];
  const itemsByYear = groupItemsByYear(items);

  const feeYears = [];
  let plannedAmount = 0;
  let currentYearAmount = 0;
  let futurePlannedAmount = 0;
  let plannedYearsCount = 0;
  let latestBatchUpdate = null;

  for (let year = 1; year <= duration; year++) {
    const yearItems = itemsByYear.get(year) || [];
    const amount = sumItemsAmount(yearItems);
    const status = resolveYearConfigStatus(yearItems);
    const academicCalendarYear = batchYear + (year - 1);
    const isCurrent = year === currentYear;

    let latestYearUpdate = null;
    for (const item of yearItems) {
      const itemUpdate = item.updatedAt || item.createdAt;
      if (itemUpdate) {
        const itemDate = new Date(itemUpdate);
        if (!latestYearUpdate || itemDate > new Date(latestYearUpdate)) {
          latestYearUpdate = itemUpdate;
        }
      }
      for (const sub of item.feePlanSubItems || []) {
        const subUpdate = sub.updatedAt || sub.createdAt;
        if (subUpdate) {
          const subDate = new Date(subUpdate);
          if (!latestYearUpdate || subDate > new Date(latestYearUpdate)) {
            latestYearUpdate = subUpdate;
          }
        }
      }
    }

    if (latestYearUpdate) {
      const yearDate = new Date(latestYearUpdate);
      if (!latestBatchUpdate || yearDate > new Date(latestBatchUpdate)) {
        latestBatchUpdate = latestYearUpdate;
      }
    }

    let yearRole = 'Planned';
    if (currentYear >= 1 && currentYear <= duration) {
      if (year < currentYear) yearRole = 'Completed';
      else if (year === currentYear) yearRole = 'Current';
    }

    if (yearItems.length) {
      plannedYearsCount += 1;
      plannedAmount = decimalAdd(plannedAmount, amount);
      if (isCurrent) {
        currentYearAmount = amount;
      } else if (year > currentYear) {
        futurePlannedAmount = decimalAdd(futurePlannedAmount, amount);
      }
    }

    feeYears.push({
      year,
      yearLabel: `Year ${year}`,
      yearRole,
      isCurrent,
      academicYear: `${academicCalendarYear}-${String(academicCalendarYear + 1).slice(-2)}`,
      academicCalendarYear,
      academicPosition: academicPositionLabel(course, year),
      terms: buildCurrentTerms(course, year, yearItems),
      configurationStatus: status,
      feeReceiptCount: yearItems.length,
      componentCount: countComponents(yearItems),
      amount,
      lastUpdate: latestYearUpdate,
      lastUpdated: latestYearUpdate,
      updatedAt: latestYearUpdate,
    });
  }

  const inRange = currentYear >= 1 && currentYear <= duration;

  return {
    batch: {
      batchId: Number(batch.batchId),
      batch: batchYear,
      admissionBatch: `${batchYear}-${String(endYear).slice(-2)}`,
      status: batch.status,
    },
    session: {
      sessionId: session.sessionId,
      sessionName: session.sessionName,
    },
    course: {
      courseId: course.courseId,
      courseName: course.courseName,
      courseCode: course.courseCode,
      duration,
      totalTerms,
      termType: course.termType,
      termRange: {
        from: totalTerms > 0 ? buildTermName(course.termType, 1) : null,
        to: totalTerms > 0 ? buildTermName(course.termType, totalTerms) : null,
      },
    },
    currentAcademicYear: `${activeCalendarYear}-${String(activeCalendarYear + 1).slice(-2)}`,
    currentYear: inRange ? currentYear : null,
    currentPositionLabel: inRange
      ? `${academicPositionLabel(course, currentYear)} Â· Year ${currentYear}`
      : null,
    studentCount: studentCountMap.get(resolvedBatchId) || 0,
    lastUpdate: latestBatchUpdate,
    lastUpdated: latestBatchUpdate,
    updatedAt: latestBatchUpdate,
    summary: {
      totalCurrentlyPlanned: plannedAmount,
      plannedYears: plannedYearsCount,
      totalYears: duration,
      currentYearAmount,
      futurePlannedAmount,
      lastUpdate: latestBatchUpdate,
      lastUpdated: latestBatchUpdate,
      updatedAt: latestBatchUpdate,
    },
    feeYears,
  };
}

export async function getBatchFeePlanYear(batchId, year, term) {
  const resolvedBatchId = Number(batchId);
  const [batchRow, academicCtx] = await Promise.all([
    repo.findBatchWithFeePlanItems(resolvedBatchId, {
      withSubItems: true,
    }),
    resolveActiveAcademicYearContext(),
  ]);

  if (!batchRow) {
    httpError(`Batch (ID: ${resolvedBatchId}) not found`, 404);
  }

  const batch = batchRow.get({ plain: true });
  const session = batch.session;
  if (!session || !session.course) {
    httpError(`Batch (ID: ${resolvedBatchId}) is missing session or course`, 400);
  }
  const course = session.course;
  const duration = Number(course.courseDuration) || 0;
  const totalTerms = resolveTotalTerms(course);

  let termNum = term != null ? Number(term) : null;
  let yearNum = year != null ? Number(year) : null;

  if (termNum != null) {
    if (termNum < 1 || (totalTerms && termNum > totalTerms)) {
      httpError(`term must be between 1 and ${totalTerms || duration * 2}`, 400);
    }
    if (yearNum == null) {
      yearNum = yearFromTerm(termNum, course);
    }
  }

  if (yearNum != null) {
    if (yearNum < 1 || (duration && yearNum > duration)) {
      httpError(`year must be between 1 and ${duration}`, 400);
    }
  } else {
    yearNum = 1;
  }

  const batchYear = Number(batch.batch);
  const activeCalendarYear = Number(academicCtx.activeBatchYear);
  const currentYear = activeCalendarYear - batchYear + 1;
  const academicCalendarYear = batchYear + (yearNum - 1);
  let items = batch.feePlanItems || [];

  items = items.filter((item) => {
    const itemYear = item.year != null ? Number(item.year) : (item.term != null ? yearFromTerm(item.term, course) : null);
    if (termNum != null) {
      return item.term != null && Number(item.term) === termNum;
    }
    return itemYear === yearNum;
  });

  let latestYearUpdate = null;
  const feeReceipts = [];
  for (const item of items) {
    const itemUpdate = item.updatedAt || item.createdAt;
    if (itemUpdate) {
      const itemDate = new Date(itemUpdate);
      if (!latestYearUpdate || itemDate > new Date(latestYearUpdate)) {
        latestYearUpdate = itemUpdate;
      }
    }
    const subItems = [];
    for (const sub of item.feePlanSubItems || []) {
      const subUpdate = sub.updatedAt || sub.createdAt;
      if (subUpdate) {
        const subDate = new Date(subUpdate);
        if (!latestYearUpdate || subDate > new Date(latestYearUpdate)) {
          latestYearUpdate = subUpdate;
        }
      }
      subItems.push(mapSubItem(sub));
    }

    feeReceipts.push({
      feePlanItemId: item.feePlanItemId,
      year: item.year != null ? Number(item.year) : yearNum,
      term: item.term != null ? Number(item.term) : null,
      termName: item.term != null ? buildTermName(course.termType, item.term) : null,
      name: item.name,
      createDate: item.createDate,
      publishStatus: item.publishStatus,
      publishedAt: item.publishedAt,
      amount: sumItemsAmount([item]),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      feePlanSubItems: subItems,
    });
  }

  return {
    batchId: resolvedBatchId,
    batch: batchYear,
    year: yearNum,
    yearLabel: `Year ${yearNum}`,
    term: termNum,
    termName: termNum ? buildTermName(course.termType, termNum) : null,
    isCurrent: yearNum === currentYear,
    academicYear: `${academicCalendarYear}-${String(academicCalendarYear + 1).slice(-2)}`,
    academicPosition: academicPositionLabel(course, yearNum),
    terms: buildCurrentTerms(course, yearNum, items),
    configurationStatus: resolveYearConfigStatus(items),
    feeReceiptCount: feeReceipts.length,
    componentCount: countComponents(items),
    amount: sumItemsAmount(items),
    lastUpdate: latestYearUpdate,
    lastUpdated: latestYearUpdate,
    updatedAt: latestYearUpdate,
    feeReceipts,
  };
}

/** Billing screen: planned fee receipts for a batch year with raise status. */
export async function getBatchBillingDetails(batchId, year, term) {
  const resolvedBatchId = Number(batchId);
  const [batchRow, academicCtx, studentCountMap] = await Promise.all([
    repo.findBatchWithFeePlanItems(resolvedBatchId, {
      withSubItems: true,
    }),
    resolveActiveAcademicYearContext(),
    repo.countStudentsByBatchIds([resolvedBatchId]),
  ]);

  if (!batchRow) {
    httpError(`Batch (ID: ${resolvedBatchId}) not found`, 404);
  }

  const batch = batchRow.get({ plain: true });
  const session = batch.session;
  if (!session || !session.course) {
    httpError(`Batch (ID: ${resolvedBatchId}) is missing session or course`, 400);
  }
  const course = session.course;
  const duration = Number(course.courseDuration) || 0;
  const totalTerms = resolveTotalTerms(course);

  let termNum = term != null ? Number(term) : null;
  let yearNum = year != null ? Number(year) : null;

  if (termNum != null) {
    if (termNum < 1 || (totalTerms && termNum > totalTerms)) {
      httpError(`term must be between 1 and ${totalTerms || duration * 2}`, 400);
    }
    if (yearNum == null) {
      yearNum = yearFromTerm(termNum, course);
    }
  }

  if (yearNum != null) {
    if (yearNum < 1 || (duration && yearNum > duration)) {
      httpError(`year must be between 1 and ${duration}`, 400);
    }
  } else {
    yearNum = 1;
  }

  const batchYear = Number(batch.batch);
  const endYear = batchYear + duration;
  const activeCalendarYear = Number(academicCtx.activeBatchYear);
  const currentYear = activeCalendarYear - batchYear + 1;
  const expectedStudents = studentCountMap.get(resolvedBatchId) || 0;
  let items = batch.feePlanItems || [];

  items = items.filter((item) => {
    const itemYear = item.year != null ? Number(item.year) : (item.term != null ? yearFromTerm(item.term, course) : null);
    if (termNum != null) {
      return item.term != null && Number(item.term) === termNum;
    }
    return itemYear === yearNum;
  });

  const feePlanItemIds = [];
  for (const item of items) {
    feePlanItemIds.push(Number(item.feePlanItemId));
  }
  const raisedMap = await repo.countRaisedInvoicesByFeePlanItemIds(feePlanItemIds);

  const plannedFeeReceipts = [];
  for (const item of items) {
    const amountPerStudent = sumSubItemsAmount(item.feePlanSubItems);
    const raisedCount = raisedMap.get(Number(item.feePlanItemId)) || 0;
    const status = resolveBillingStatus({
      createDate: item.createDate,
      raisedCount,
      expectedStudents,
      publishStatus: item.publishStatus,
    });

    const subLines = [];
    for (const sub of item.feePlanSubItems || []) {
      subLines.push(mapSubItem(sub));
    }

    plannedFeeReceipts.push({
      feePlanItemId: item.feePlanItemId,
      name: item.name,
      year: item.year != null ? Number(item.year) : yearNum,
      term: item.term != null ? Number(item.term) : null,
      termName: item.term != null ? buildTermName(course.termType, item.term) : null,
      plannedRaiseDate: item.createDate,
      publishStatus: item.publishStatus,
      amountPerStudent,
      expectedStudents,
      expectedBatchAmount: decimalMultiply(amountPerStudent, expectedStudents),
      raisedInvoiceCount: raisedCount,
      status,
      feePlanSubItems: subLines,
    });
  }

  const inRange = currentYear >= 1 && currentYear <= duration;

  return {
    batch: {
      batchId: resolvedBatchId,
      batch: batchYear,
      admissionBatch: `${batchYear}-${String(endYear).slice(-2)}`,
      status: batch.status,
    },
    session: {
      sessionId: session.sessionId,
      sessionName: session.sessionName,
    },
    course: {
      courseId: course.courseId,
      courseName: course.courseName,
      courseCode: course.courseCode,
    },
    academicYear: `${activeCalendarYear}-${String(activeCalendarYear + 1).slice(-2)}`,
    currentYear: inRange ? currentYear : null,
    currentPositionLabel: inRange
      ? `${academicPositionLabel(course, currentYear)} Â· Year ${currentYear}`
      : null,
    studentCount: expectedStudents,
    feeYear: {
      year: yearNum,
      yearLabel: `Year ${yearNum}`,
      term: termNum,
      termName: termNum ? buildTermName(course.termType, termNum) : null,
      configurationStatus: resolveYearConfigStatus(items),
    },
    plannedFeeReceipts,
  };
}

export async function createFeePlanItemWithSubItems(body) {
  const isBulk = Array.isArray(body.items) && body.items.length > 0;
  const itemsToCreate = isBulk
    ? body.items.map((item) => ({
        batchId: body.batchId,
        year: item.year != null ? item.year : body.year,
        term: item.term,
        name: item.name,
        createDate: item.createDate,
        feePlanSubItems: item.feePlanSubItems || [],
      }))
    : [
        {
          batchId: body.batchId,
          year: body.year,
          term: body.term,
          name: body.name,
          createDate: body.createDate,
          feePlanSubItems: body.feePlanSubItems || [],
        },
      ];

  const allFeeTypeCatalogIds = [];
  for (const item of itemsToCreate) {
    for (const line of item.feePlanSubItems) {
      allFeeTypeCatalogIds.push(line.feeTypeCatalogId);
    }
  }

  const createdItemIds = await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_ITEM_CREATE, async ({ transaction }) => {
    const batchId = Number(body.batchId);
    const batch = await repo.findBatchBasics(batchId, { transaction });
    if (!batch) {
      httpError(`Batch (ID: ${batchId}) not found`, 404);
    }
    const batchPlain = batch.get({ plain: true });
    const course = batchPlain.session.course;
    const duration = Number(course.courseDuration) || 0;
    const totalTerms = resolveTotalTerms(course);

    // Check duplicate terms within the request payload
    const termsInPayload = itemsToCreate
      .map((it) => (it.term != null ? Number(it.term) : null))
      .filter((t) => t != null);
    if (new Set(termsInPayload).size !== termsInPayload.length) {
      httpError('Duplicate terms found in request items', 400);
    }

    // Validate each item and check existing items in database
    for (const item of itemsToCreate) {
      let resolvedTerm = item.term != null ? Number(item.term) : null;
      let resolvedYear = item.year != null ? Number(item.year) : null;

      if (resolvedTerm != null) {
        if (resolvedTerm < 1 || (totalTerms && resolvedTerm > totalTerms)) {
          httpError(`term must be between 1 and ${totalTerms || duration * 2}`, 400);
        }
        if (resolvedYear == null) {
          resolvedYear = yearFromTerm(resolvedTerm, course);
        }
      }

      if (resolvedYear != null) {
        if (resolvedYear < 1 || (duration && resolvedYear > duration)) {
          httpError(`year must be between 1 and ${duration}`, 400);
        }
      }

      item.resolvedTerm = resolvedTerm;
      item.resolvedYear = resolvedYear;

      if (resolvedTerm != null) {
        const existingForTerm = await repo.findFeePlanItemByBatchAndTerm(
          batchId,
          resolvedTerm,
          { transaction },
        );
        if (existingForTerm) {
          httpError(
            `A fee plan item already exists for this batch (ID: ${batchId}) and term ${resolvedTerm}`,
            400,
          );
        }
      } else if (resolvedYear != null) {
        const existingForYear = await repo.findFeePlanItemByBatchAndYear(
          batchId,
          resolvedYear,
          { transaction },
        );
        if (existingForYear) {
          httpError(
            `A fee plan item already exists for this batch (ID: ${batchId}) and year ${resolvedYear}`,
            400,
          );
        }
      }
    }

    await assertFeeTypeCatalogsExist(allFeeTypeCatalogIds, transaction);

    const resultIds = [];
    for (const item of itemsToCreate) {
      const createdItem = await repo.createFeePlanItem(
        {
          batchId,
          year: item.resolvedYear,
          term: item.resolvedTerm,
          name: item.name,
          createDate: item.createDate,
          publishStatus: FEE_PLAN_PUBLISH_STATUS.DRAFT,
        },
        { transaction },
      );

      for (const line of item.feePlanSubItems) {
        await repo.createFeePlanSubItem(
          {
            feePlanItemId: createdItem.feePlanItemId,
            feeTypeId: line.feeTypeCatalogId,
            amount: toMoneyNumber(line.amount),
            isMainSubItem: line.isMainSubItem === true,
          },
          { transaction },
        );
      }

      resultIds.push(createdItem.feePlanItemId);
    }

    return resultIds;
  });

  const details = await Promise.all(
    createdItemIds.map((id) => loadFeePlanItemDetail(id)),
  );

  return isBulk ? details : details[0];
}

export async function updateFeePlanItem(body) {
  const feePlanItemId = Number(body.feePlanItemId);

  await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_ITEM_UPDATE, async ({ transaction }) => {
    const existing = await repo.findFeePlanItemById(feePlanItemId, { transaction });
    if (!existing) {
      httpError(`Fee plan item (ID: ${feePlanItemId}) not found`, 404);
    }
    const plainExisting = existing.get({ plain: true });
    if (plainExisting.publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
      httpError(
        'Published fee plan items cannot be edited. Unpublish the year first (blocked if invoices exist).',
        400,
      );
    }

    const batch = await repo.findBatchBasics(plainExisting.batchId, { transaction });
    const course = batch?.get({ plain: true })?.session?.course;

    const updates = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.createDate !== undefined) updates.createDate = body.createDate;
    if (body.term !== undefined) {
      const newTerm = Number(body.term);
      if (course) {
        const totalTerms = resolveTotalTerms(course);
        if (newTerm < 1 || (totalTerms && newTerm > totalTerms)) {
          httpError(`term must be between 1 and ${totalTerms}`, 400);
        }
      }
      if (newTerm !== Number(plainExisting.term)) {
        const existingForTerm = await repo.findFeePlanItemByBatchAndTerm(
          plainExisting.batchId,
          newTerm,
          { excludeItemId: feePlanItemId, transaction },
        );
        if (existingForTerm) {
          httpError(
            `A fee plan item already exists for this batch and term ${newTerm}`,
            400,
          );
        }
      }
      updates.term = newTerm;
      if (body.year === undefined && course) {
        updates.year = yearFromTerm(newTerm, course);
      }
    }
    if (body.year !== undefined) {
      if (course) {
        const duration = Number(course.courseDuration) || 0;
        if (Number(body.year) < 1 || (duration && Number(body.year) > duration)) {
          httpError(`year must be between 1 and ${duration}`, 400);
        }
      }
      if (Number(body.year) !== Number(plainExisting.year) && updates.term === undefined) {
        const existingForYear = await repo.findFeePlanItemByBatchAndYear(
          plainExisting.batchId,
          body.year,
          { excludeItemId: feePlanItemId, transaction },
        );
        if (existingForYear) {
          httpError(
            `A fee plan item already exists for this batch and year ${body.year}`,
            400,
          );
        }
      }
      updates.year = body.year;
    }

    if (Object.keys(updates).length) {
      await repo.updateFeePlanItemById(feePlanItemId, updates, { transaction });
    }

    if (body.feePlanSubItems !== undefined) {
      const feeTypeCatalogIds = [];
      for (const line of body.feePlanSubItems) {
        feeTypeCatalogIds.push(line.feeTypeCatalogId);
      }
      await assertFeeTypeCatalogsExist(feeTypeCatalogIds, transaction);

      await repo.deleteFeePlanSubItemsByItemId(feePlanItemId, { transaction });
      for (const line of body.feePlanSubItems) {
        await repo.createFeePlanSubItem(
          {
            feePlanItemId,
            feeTypeId: line.feeTypeCatalogId,
            amount: toMoneyNumber(line.amount),
            isMainSubItem: line.isMainSubItem === true,
          },
          { transaction },
        );
      }
    }
  });

  return loadFeePlanItemDetail(feePlanItemId);
}

export async function deleteFeePlanItem(feePlanItemId) {
  const resolvedId = Number(feePlanItemId);

  await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_ITEM_DELETE, async ({ transaction }) => {
    const existing = await repo.findFeePlanItemById(resolvedId, { transaction });
    if (!existing) {
      httpError(`Fee plan item (ID: ${resolvedId}) not found`, 404);
    }
    if (existing.get({ plain: true }).publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
      httpError(
        'Published fee plan items cannot be edited. Unpublish the year first (blocked if invoices exist).',
        400,
      );
    }

    const raised = await repo.countRaisedInvoicesForFeePlanItemIds([resolvedId], {
      transaction,
    });
    if (raised > 0) {
      httpError('Cannot delete fee plan item with generated student invoices', 400);
    }

    await repo.deleteFeePlanSubItemsByItemId(resolvedId, { transaction });
    await repo.deleteFeePlanItemById(resolvedId, { transaction });
  });

  return { feePlanItemId: resolvedId };
}

export async function addFeePlanSubItem(body) {
  const feePlanItemId = body.feePlanItemId;

  const feePlanSubitemId = await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_SUB_ITEM_CREATE, async ({ transaction }) => {
    const item = await repo.findFeePlanItemById(feePlanItemId, { transaction });
    if (!item) {
      httpError(`Fee plan item (ID: ${feePlanItemId}) not found`, 404);
    }
    if (item.get({ plain: true }).publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
      httpError(
        'Published fee plan items cannot be edited. Unpublish the year first (blocked if invoices exist).',
        400,
      );
    }

    await assertFeeTypeCatalogsExist([body.feeTypeCatalogId], transaction);

    const created = await repo.createFeePlanSubItem(
      {
        feePlanItemId,
        feeTypeId: body.feeTypeCatalogId,
        amount: toMoneyNumber(body.amount),
        isMainSubItem: body.isMainSubItem === true,
      },
      { transaction },
    );

    return created.feePlanSubitemId;
  });

  const detail = await loadFeePlanItemDetail(feePlanItemId);
  let added = null;
  for (const sub of detail.feePlanSubItems) {
    if (sub.feePlanSubitemId === feePlanSubitemId) {
      added = sub;
      break;
    }
  }

  return {
    feePlanItemId,
    feePlanSubItem: added,
    feePlanItem: detail,
  };
}

export async function deleteFeePlanSubItem(feePlanSubitemId) {
  const resolvedId = Number(feePlanSubitemId);

  const feePlanItemId = await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_SUB_ITEM_DELETE, async ({ transaction }) => {
    const sub = await repo.findFeePlanSubItemById(resolvedId, { transaction });
    if (!sub) {
      httpError(`Fee plan sub-item (ID: ${resolvedId}) not found`, 404);
    }

    const plain = sub.get({ plain: true });
    const item = await repo.findFeePlanItemById(plain.feePlanItemId, { transaction });
    if (!item) {
      httpError(`Fee plan item (ID: ${plain.feePlanItemId}) not found`, 404);
    }
    if (item.get({ plain: true }).publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
      httpError(
        'Published fee plan items cannot be edited. Unpublish the year first (blocked if invoices exist).',
        400,
      );
    }

    await repo.deleteFeePlanSubItemById(resolvedId, { transaction });
    return plain.feePlanItemId;
  });

  return {
    feePlanSubitemId: resolvedId,
    feePlanItemId,
  };
}

/** Publish all fee_plan_item rows for a batch year or term. */
export async function publishBatchFeePlanYear({ batchId, year, term }) {
  const resolvedBatchId = Number(batchId);
  const store = getTenantStore();
  const publishedBy = store.userId != null ? Number(store.userId) : null;
  const publishedAt = new Date();

  let yearNum = year != null ? Number(year) : null;
  let termNum = term != null ? Number(term) : null;

  const result = await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_PUBLISH, async ({ transaction }) => {
    const batch = await repo.findBatchBasics(resolvedBatchId, { transaction });
    if (!batch) {
      httpError(`Batch (ID: ${resolvedBatchId}) not found`, 404);
    }
    const batchPlain = batch.get({ plain: true });
    const course = batchPlain.session.course;
    const duration = Number(course.courseDuration) || 0;
    const totalTerms = resolveTotalTerms(course);

    if (termNum != null) {
      if (termNum < 1 || (totalTerms && termNum > totalTerms)) {
        httpError(`term must be between 1 and ${totalTerms || duration * 2}`, 400);
      }
      if (yearNum == null) {
        yearNum = yearFromTerm(termNum, course);
      }
    }

    if (yearNum != null) {
      if (yearNum < 1 || (duration && yearNum > duration)) {
        httpError(`year must be between 1 and ${duration}`, 400);
      }
    }

    let items = [];
    if (termNum != null) {
      items = await repo.findFeePlanItemsByBatchAndTerm(resolvedBatchId, termNum, {
        withSubItems: true,
        transaction,
      });
      if (!items.length) {
        httpError(`No fee plan items found for this batch term ${termNum}`, 400);
      }
    } else {
      items = await repo.findFeePlanItemsByBatchAndYear(resolvedBatchId, yearNum, {
        withSubItems: true,
        transaction,
      });
      if (!items.length) {
        httpError('No fee plan items found for this batch year', 400);
      }
    }

    const feePlanItemIds = [];
    for (const row of items) {
      const plain = row.get({ plain: true });
      if (!(plain.feePlanSubItems || []).length) {
        httpError(
          `Fee plan item (ID: ${plain.feePlanItemId}) must have at least one fee component before publishing`,
          400,
        );
      }
      feePlanItemIds.push(Number(plain.feePlanItemId));
    }

    let alreadyPublished = 0;
    for (const row of items) {
      if (row.get({ plain: true }).publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
        alreadyPublished += 1;
      }
    }
    if (alreadyPublished === items.length) {
      httpError('Fee plan is already published', 400);
    }

    await repo.updateFeePlanItemsPublishByIds(
      feePlanItemIds,
      {
        publishStatus: FEE_PLAN_PUBLISH_STATUS.PUBLISHED,
        publishedAt,
        publishedBy,
      },
      { transaction },
    );

    const history = await repo.createFeePlanPublishHistory(
      {
        batchId: resolvedBatchId,
        year: yearNum,
        term: termNum,
        action: 'publish',
        publishedAt,
        publishedBy,
      },
      { transaction },
    );

    return {
      historyId: history.feePlanPublishHistoryId,
      year: yearNum,
      term: termNum,
    };
  });

  return {
    batchId: resolvedBatchId,
    year: result.year,
    term: result.term,
    feePlanPublishHistoryId: result.historyId,
    publishStatus: FEE_PLAN_PUBLISH_STATUS.PUBLISHED,
    publishedAt,
    publishedBy,
  };
}

/** Unpublish a batch year or term (blocked if any student invoices were generated). */
export async function unpublishBatchFeePlanYear({ batchId, year, term }) {
  const resolvedBatchId = Number(batchId);
  const store = getTenantStore();
  const publishedBy = store.userId != null ? Number(store.userId) : null;
  const publishedAt = new Date();

  let yearNum = year != null ? Number(year) : null;
  let termNum = term != null ? Number(term) : null;

  const result = await withAuditEvent(AUDIT_EVENTS.FEE_PLAN_UNPUBLISH, async ({ transaction }) => {
    let items = [];
    if (termNum != null) {
      items = await repo.findFeePlanItemsByBatchAndTerm(resolvedBatchId, termNum, {
        withSubItems: true,
        transaction,
      });
      if (!items.length) {
        httpError(`No fee plan items found for this batch term ${termNum}`, 400);
      }
      if (yearNum == null && items.length > 0) {
        yearNum = items[0].get({ plain: true }).year;
      }
    } else {
      items = await repo.findFeePlanItemsByBatchAndYear(resolvedBatchId, yearNum, {
        withSubItems: true,
        transaction,
      });
      if (!items.length) {
        httpError('No fee plan items found for this batch year', 400);
      }
    }

    const feePlanItemIds = [];
    let publishedCount = 0;
    for (const row of items) {
      const plain = row.get({ plain: true });
      feePlanItemIds.push(Number(plain.feePlanItemId));
      if (plain.publishStatus === FEE_PLAN_PUBLISH_STATUS.PUBLISHED) {
        publishedCount += 1;
      }
    }
    if (!publishedCount) {
      httpError('Fee plan is not published', 400);
    }

    const raised = await repo.countRaisedInvoicesForFeePlanItemIds(feePlanItemIds, {
      transaction,
    });
    if (raised > 0) {
      httpError(
        'Cannot unpublish: student invoices have already been generated for this plan',
        400,
      );
    }

    await repo.updateFeePlanItemsPublishByIds(
      feePlanItemIds,
      {
        publishStatus: FEE_PLAN_PUBLISH_STATUS.DRAFT,
        publishedAt: null,
        publishedBy: null,
      },
      { transaction },
    );

    const history = await repo.createFeePlanPublishHistory(
      {
        batchId: resolvedBatchId,
        year: yearNum,
        term: termNum,
        action: 'unpublish',
        publishedAt,
        publishedBy,
      },
      { transaction },
    );

    return {
      historyId: history.feePlanPublishHistoryId,
      year: yearNum,
      term: termNum,
    };
  });

  return {
    batchId: resolvedBatchId,
    year: result.year,
    term: result.term,
    feePlanPublishHistoryId: result.historyId,
    publishStatus: FEE_PLAN_PUBLISH_STATUS.DRAFT,
    publishedAt,
    publishedBy,
  };
}

export async function getFeePlanPublishHistory({ batchId, year, term }) {
  const rows = await repo.findFeePlanPublishHistory({
    batchId: Number(batchId),
    year: year != null ? Number(year) : undefined,
    term: term != null ? Number(term) : undefined,
  });

  const history = [];
  for (const row of rows) {
    const plain = row.get({ plain: true });
    history.push({
      feePlanPublishHistoryId: plain.feePlanPublishHistoryId,
      batchId: plain.batchId,
      year: plain.year,
      term: plain.term != null ? Number(plain.term) : null,
      action: plain.action,
      publishedAt: plain.publishedAt,
      publishedBy: plain.publishedBy,
    });
  }

  return {
    batchId: Number(batchId),
    year: year != null ? Number(year) : null,
    term: term != null ? Number(term) : null,
    history,
  };
}

export async function getFeePlanPublishHistoryById(feePlanPublishHistoryId) {
  const row = await repo.findFeePlanPublishHistoryById(feePlanPublishHistoryId);
  if (!row) {
    httpError(
      `Publish history (ID: ${feePlanPublishHistoryId}) not found`,
      404,
    );
  }
  const plain = row.get({ plain: true });
  return {
    feePlanPublishHistoryId: plain.feePlanPublishHistoryId,
    batchId: plain.batchId,
    year: plain.year,
    term: plain.term != null ? Number(plain.term) : null,
    action: plain.action,
    publishedAt: plain.publishedAt,
    publishedBy: plain.publishedBy,
  };
}

export async function getSingleFeePlanItemDetails(feePlanItemId, options = {}) {
  const row = await repo.findFeePlanItemById(feePlanItemId, { withSubItems: true });
  if (!row) {
    httpError(`Fee plan item (ID: ${feePlanItemId}) not found`, 404);
  }
  const plainItem = row.get({ plain: true });

  const [batchRow, academicCtx, studentRows, raisedInvoices] = await Promise.all([
    repo.findBatchBasics(plainItem.batchId),
    resolveActiveAcademicYearContext(),
    repo.findStudentsByBatchId(plainItem.batchId),
    repo.findRaisedInvoicesByFeePlanItemId(feePlanItemId),
  ]);

  if (!batchRow) {
    httpError(`Batch (ID: ${plainItem.batchId}) not found for fee plan item`, 404);
  }

  const plainBatch = batchRow.get({ plain: true });
  const { session } = plainBatch;
  const course = session?.course || {};

  const activeCalendarYear = Number(academicCtx.activeBatchYear);
  const plainAcademicYear = academicCtx.academicYear?.get
    ? academicCtx.academicYear.get({ plain: true })
    : academicCtx.academicYear || {};

  const academicYearLabel = `${activeCalendarYear}-${String(activeCalendarYear + 1).slice(-2)}`;
  const academicYearTitle = plainAcademicYear.yearTitle || academicYearLabel;

  const batchYear = Number(plainBatch.batch);
  const courseDuration = Number(course.courseDuration) || 0;
  const totalTerms = resolveTotalTerms(course);
  const batchEndYear = batchYear + courseDuration;
  const admissionBatchLabel = `${batchYear}-${String(batchEndYear).slice(-2)}`;
  const batchAcademicYearsLabel = `${batchYear} - ${batchEndYear}`;

  const currentStudyYear = activeCalendarYear - batchYear + 1;
  const isYearWithinCourseDuration = currentStudyYear >= 1 && currentStudyYear <= courseDuration;
  const currentTermsNumbers = isYearWithinCourseDuration ? termsForYear(currentStudyYear, course) : [];
  const currentTerm = currentTermsNumbers[0] || null;
  const currentTermName = currentTerm ? buildTermName(course.termType, currentTerm) : null;

  const receiptAmount = sumSubItemsAmount(plainItem.feePlanSubItems);

  const raisedInvoiceMap = new Map();
  for (const invoice of raisedInvoices) {
    const plainInv = invoice.get ? invoice.get({ plain: true }) : invoice;
    raisedInvoiceMap.set(Number(plainInv.studentId), plainInv);
  }

  const eligibleStudentRows = studentRows.filter((st) => {
    const plainSt = st.get ? st.get({ plain: true }) : st;
    return (
      isStudentStatusActive(plainSt.studentStatus) ||
      raisedInvoiceMap.has(Number(plainSt.studentId))
    );
  });

  const studentCount = eligibleStudentRows.length;
  const raisedInvoiceCount = raisedInvoices.length;

  const todayDateStr = new Date().toISOString().slice(0, 10);
  let status = "Not Configured";
  if (studentCount > 0 && raisedInvoiceCount >= studentCount) {
    status = "Raised";
  } else if (!plainItem.createDate || plainItem.createDate <= todayDateStr) {
    status = "Ready to Raise";
  } else {
    status = "Upcoming";
  }

  const isPaginated = options.page != null || options.limit != null;
  const totalRecords = eligibleStudentRows.length;
  let page = 1;
  let limit = totalRecords;
  let totalPages = 1;
  let paginatedStudentRows = eligibleStudentRows;

  if (isPaginated) {
    page = Math.max(1, Number(options.page) || 1);
    limit = Math.max(1, Number(options.limit) || 10);
    totalPages = Math.ceil(totalRecords / limit) || 1;
    const offset = (page - 1) * limit;
    paginatedStudentRows = eligibleStudentRows.slice(offset, offset + limit);
  }

  const studentsList = paginatedStudentRows.map((st) => {
    const plainSt = st.get ? st.get({ plain: true }) : st;
    const fullName = [plainSt.firstName, plainSt.middleName, plainSt.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    const raisedInvoice = raisedInvoiceMap.get(Number(plainSt.studentId));

    return {
      studentId: plainSt.studentId,
      firstName: plainSt.firstName,
      middleName: plainSt.middleName || null,
      lastName: plainSt.lastName || null,
      fullName,
      enrollNumber: plainSt.enrollNumber || null,
      scholarNumber: plainSt.scholarNumber,
      batchId: Number(plainSt.batchId),
      batchYear,
      currentStudyYear: isYearWithinCourseDuration ? currentStudyYear : null,
      currentTerm,
      currentTermName,
      invoiceAmount: raisedInvoice ? toMoneyNumber(raisedInvoice.total) : receiptAmount,
      isInvoiceRaised: !!raisedInvoice,
      studentFeeInvoiceId: raisedInvoice ? raisedInvoice.studentFeeInvoiceId : null,
      invoiceStatus: raisedInvoice ? "Raised" : "Pending",
    };
  });

  const subItems = (plainItem.feePlanSubItems || []).map(mapSubItem);

  return {
    feePlanItemId: plainItem.feePlanItemId,
    invoiceName: plainItem.name || "Fee Receipt",
    createDate: plainItem.createDate,
    year: plainItem.year,
    term: plainItem.term != null ? Number(plainItem.term) : null,
    termName: plainItem.term != null ? buildTermName(course.termType, plainItem.term) : null,
    publishStatus: plainItem.publishStatus,
    amount: receiptAmount,
    status,
    studentCount,
    raisedInvoiceCount,
    course: {
      courseId: course.courseId,
      courseName: course.courseName,
      courseCode: course.courseCode,
      courseDuration,
      totalTerms,
      termType: course.termType,
    },
    session: {
      sessionId: session?.sessionId,
      sessionName: session?.sessionName,
    },
    batch: {
      batchId: Number(plainBatch.batchId),
      batchYear,
      admissionBatch: admissionBatchLabel,
      academicYears: batchAcademicYearsLabel,
    },
    activeAcademicYear: {
      academicYearId: academicCtx.academicYearId,
      academicYearLabel,
      academicYearTitle,
      activeCalendarYear,
    },
    subItems,
    pagination: {
      totalRecords,
      totalPages,
      currentPage: page,
      pageSize: limit,
    },
    students: studentsList,
  };
}

function formatRunDate(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = parts[2];
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${day} ${monthNames[monthIdx] || parts[1]} ${year}`;
}

export async function getBillingRuns(filters = {}) {
  const [items, academicCtx] = await Promise.all([
    repo.findFeePlanItemsWithHierarchy(filters),
    resolveActiveAcademicYearContext().catch(() => null),
  ]);

  const activeBatchYear = academicCtx?.activeBatchYear
    ? Number(academicCtx.activeBatchYear)
    : new Date().getFullYear();
  const activeAcademicYear = academicCtx?.academicYear;
  const activeAcademicYearText = activeAcademicYear?.academicYear || `${activeBatchYear}-${String(activeBatchYear + 1).slice(-2)}`;

  const batchIds = Array.from(new Set(items.map((it) => Number(it.batchId)).filter(Boolean)));
  const billingScheduleItemIds = [];
  for (const rawItem of items) {
    const plain = rawItem.get ? rawItem.get({ plain: true }) : rawItem;
    for (const schedule of plain.billingScheduleItems || []) {
      if (schedule.billingScheduleItemId) {
        billingScheduleItemIds.push(Number(schedule.billingScheduleItemId));
      }
    }
  }

  const uniqueScheduleItemIds = Array.from(new Set(billingScheduleItemIds));

  const [raisedByScheduleMap, studentCountMap] = await Promise.all([
    repo.countRaisedInvoicesByBillingScheduleItemIds(uniqueScheduleItemIds),
    repo.countStudentsByBatchIds(batchIds),
  ]);

  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const actionRequired = [];
  const activeBillingRuns = [];
  const upcomingRuns = [];

  const search = filters.search ? String(filters.search).trim().toLowerCase() : '';

  for (const rawItem of items) {
    const plain = rawItem.get ? rawItem.get({ plain: true }) : rawItem;
    const batch = plain.batch;
    const session = batch?.session;
    const course = session?.course;

    if (!batch || !session || !course) continue;

    const schedules = plain.billingScheduleItems || [];
    if (!schedules.length) continue;

    const batchYear = Number(batch.batch);
    const duration = Number(course.courseDuration) || 0;
    const endYear = batchYear + duration;
    const yearNum = plain.year != null ? Number(plain.year) : 1;

    // Current active position of this batch based on calendar/academic year
    // e.g. 2025 batch in active calendar year 2026 -> activeYear = 2026 - 2025 + 1 = 2
    const currentActiveYear = activeBatchYear - batchYear + 1;
    const isCurrentPosition = yearNum === currentActiveYear;

    // Filter by year ONLY if explicitly provided in query filters
    if (filters.year != null && yearNum !== Number(filters.year)) {
      continue;
    }

    const termNum = plain.term != null ? Number(plain.term) : null;
    if (filters.term != null && termNum !== Number(filters.term)) {
      continue;
    }

    const billingRun = plain.name || `Year ${yearNum} Fee`;
    const context = `${course.courseName} ${batchYear}-${String(endYear).slice(-2)} Â· Year ${yearNum}`;
    const feePlanLabel = `Fee Plan ${activeAcademicYearText}`;

    if (search) {
      const matchText = `${billingRun} ${course.courseName} ${course.courseCode} ${session.sessionName} ${batchYear}`.toLowerCase();
      if (!matchText.includes(search)) continue;
    }

    const students = studentCountMap.get(Number(batch.batchId)) || 0;

    for (const schedule of schedules) {
      if (!schedule.billingScheduleItemId) continue;

      const scheduleId = Number(schedule.billingScheduleItemId);
      const scheduleRaisedInvoiceCount = raisedByScheduleMap.get(scheduleId) || 0;

      const scheduleBillingRun = schedules.length > 1
        ? `${billingRun} - Schedule #${schedule.billingScheduleItemId}`
        : billingRun;

      const scheduleSubItems = schedule.subItems || [];
      let perStudent = toMoneyNumber(schedule.amount);
      if (!perStudent && scheduleSubItems.length > 0) {
        perStudent = scheduleSubItems.reduce(
          (sum, sub) => decimalAdd(sum, toMoneyNumber(sub.amount)),
          0
        );
      }
      const runTotal = decimalMultiply(perStudent, students);
      const subLines = scheduleSubItems.map(mapScheduleSubItem);
      const runPlannedDate = schedule.plannedDate || plain.createDate;

      const baseItemData = {
        billingScheduleItemId: schedule.billingScheduleItemId,
        feePlanItemId: plain.feePlanItemId,
        billingRun: scheduleBillingRun,
        name: schedule.name || plain.name,
        domain: 'Academic',
        context,
        feePlanLabel,
        batchId: Number(batch.batchId),
        year: yearNum,
        term: termNum,
        termName: termNum ? buildTermName(course.termType, termNum) : null,
        currentPosition: currentActiveYear,
        isCurrentPosition,
        students,
        perStudent,
        runTotal,
        raisedInvoiceCount: scheduleRaisedInvoiceCount,
        createDate: plain.createDate,
        plannedDate: runPlannedDate,
        status: schedule.status || 'pending',
        publishStatus: plain.publishStatus,
        lastUpdated: schedule.updatedAt || plain.updatedAt,
        createdAt: schedule.createdAt || plain.createdAt,
        subLines,
        course: {
          courseId: course.courseId,
          courseName: course.courseName,
          courseCode: course.courseCode,
        },
        session: {
          sessionId: session.sessionId,
          sessionName: session.sessionName,
        },
        batch: {
          batchId: Number(batch.batchId),
          batch: batchYear,
          admissionBatch: `${batchYear}-${String(endYear).slice(-2)}`,
          status: batch.status,
        },
      };

      if (schedule.status === 'billed' || scheduleRaisedInvoiceCount > 0) {
        const stage =
          students > 0 && scheduleRaisedInvoiceCount >= students
            ? 'Completed'
            : scheduleRaisedInvoiceCount > 0
              ? 'Partially Completed'
              : schedule.status === 'billed'
                ? 'Billed'
                : plain.publishStatus === 'published'
                  ? 'Ready'
                  : 'Draft';

        activeBillingRuns.push({
          ...baseItemData,
          stage,
        });
      } else if (runPlannedDate && runPlannedDate > today) {
        upcomingRuns.push({
          ...baseItemData,
          stage: 'Upcoming',
        });
      } else {
        const isPast = runPlannedDate && runPlannedDate < today;
        const stage = isPast ? 'Due for billing' : 'Ready to raise';

        actionRequired.push({
          ...baseItemData,
          stage,
        });
      }
    }
  }

  return {
    summary: {
      actionRequiredCount: actionRequired.length,
      activeBillingRunsCount: activeBillingRuns.length,
      upcomingRunsCount: upcomingRuns.length,
      totalRuns: actionRequired.length + activeBillingRuns.length + upcomingRuns.length,
    },
    actionRequired,
    activeBillingRuns,
    upcomingRuns,
  };
}

