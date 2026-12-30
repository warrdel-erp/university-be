import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { EXAM_SCHEDULE_STATUS } from "../../../constant.js";
import {
  decimalAdd,
  decimalCompare,
  decimalDivide,
  decimalGreaterThan,
  decimalMultiply,
  decimalSubtract,
  toIntegerNumber,
} from "../../../utility/decimalMoney.js";

function resolveTermsForYearStatus(
  termMappings,
  activeBatchYear,
  yearStatus,
  batch,
) {
  const active = toIntegerNumber(activeBatchYear);
  if (!yearStatus || !decimalGreaterThan(active, 0)) {
    return null;
  }

  const terms = [];
  for (const termMapping of termMappings || []) {
    const rawYear =
      termMapping.year ||
      (batch && termMapping.yearNumber
        ? toIntegerNumber(
            decimalSubtract(decimalAdd(batch, termMapping.yearNumber), 1),
          )
        : null);

    const year = toIntegerNumber(rawYear);
    if (!decimalGreaterThan(year, 0)) continue;

    const cmp = decimalCompare(year, active);
    let mappedStatus = "current";
    if (cmp < 0) mappedStatus = "previous";
    if (cmp > 0) mappedStatus = "upcoming";
    if (mappedStatus !== yearStatus) continue;

    terms.push(Number(termMapping.term));
  }

  return terms;
}

function intersectTermFilters(existingTerms, nextTerms) {
  if (!existingTerms.length || !nextTerms.length) return [];

  const allowed = new Set(nextTerms.map(Number));
  const intersected = [];
  for (const term of existingTerms) {
    if (allowed.has(Number(term))) {
      intersected.push(Number(term));
    }
  }
  return intersected;
}

function resolvePositiveInt(val, fallback = 1) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function paginationMeta(totalRecords, page, limit) {
  return {
    totalRecords,
    totalPages: Math.ceil(totalRecords / limit),
    currentPage: page,
    pageSize: limit,
  };
}

export function resolveComponentAssessmentType(comp = {}) {
  const explicit =
    comp.assessmentType || comp.evaluationType || comp.assessmentScope;
  if (explicit && typeof explicit === "string") {
    const normalized = explicit.toUpperCase().trim();
    if (normalized === "INTERNAL" || normalized === "EXTERNAL") {
      return normalized;
    }
  }
  return null;
}

export async function createAssessmentPlan(planData, options = {}) {
  const { components, ...mainPlanData } = planData;
  const record = await scoped(model.assessmentPlanModel).create(
    mainPlanData,
    options,
  );

  if (Array.isArray(components) && components.length > 0) {
    const componentsToCreate = components.map((comp) => ({
      ...comp,
      assessmentPlanId: record.assessmentPlanId,
      assessmentType: resolveComponentAssessmentType(comp),
      universityId: mainPlanData.universityId,
      instituteId: mainPlanData.instituteId,
      createdBy: mainPlanData.createdBy,
      updatedBy: mainPlanData.updatedBy,
    }));

    await Promise.all(
      componentsToCreate.map((comp) =>
        scoped(model.assessmentPlanComponentModel).create(comp, {
          transaction: options.transaction,
        }),
      ),
    );
  }

  return await getAssessmentPlanById(record.assessmentPlanId, options);
}

export async function getAssessmentPlans(params = {}) {
  const {
    search,
    status,
    courseId,
    batchId,
    regulationId,
    gradingId,
    academicRegulationAssesmentSchemeId,
    assesmentSchemeId,
    assessmentSchemeId,
    page = 1,
    limit = 10,
  } = params;
  const pageNum = resolvePositiveInt(page, 1);
  const limitNum = resolvePositiveInt(limit, 10);
  const offset = decimalMultiply(decimalSubtract(pageNum, 1), limitNum);

  const where = { isActive: true };
  if (status) {
    where.status = status;
  }
  if (batchId) {
    where.batchId = Number(batchId);
  }
  if (regulationId) {
    where.regulationId = Number(regulationId);
  }
  const schemeFilterId =
    academicRegulationAssesmentSchemeId ||
    assesmentSchemeId ||
    assessmentSchemeId;
  if (schemeFilterId) {
    where.academicRegulationAssesmentSchemeId = Number(schemeFilterId);
  }
  if (gradingId) {
    where.gradingId = Number(gradingId);
  }
  if (search) {
    where[Op.or] = [
      { planName: { [Op.like]: `%${search}%` } },
      { planCode: { [Op.like]: `%${search}%` } },
    ];
  }

  const { count, rows } = await scoped(
    model.assessmentPlanModel,
  ).findAndCountAll({
    where,
    include: [
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch", "sessionId"],
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            where: courseId ? { courseId: Number(courseId) } : undefined,
            required: !!courseId,
            include: [
              {
                model: model.courseModel,
                as: "course",
                attributes: ["courseId", "courseName", "courseCode"],
                required: false,
              },
            ],
          },
        ],
        required: !!courseId,
      },
      {
        model: model.academicRegulationModel,
        as: "academicRegulation",
        attributes: [
          "academicRegulationId",
          "regulationCode",
          "regulationName",
          "evaluationPattern",
          "internalWeightage",
          "externalWeightage",
        ],
        required: false,
      },
      {
        model: model.academicRegulationAssesmentSchemeModel,
        as: "assessmentScheme",
        attributes: [
          "id",
          "name",
          "code",
          "evaluationPattern",
          "gradingSchemeId",
          "internalWeightage",
          "externalWeightage",
          "maximumInternalMarks",
          "maximumExternalMarks",
          "minimumInternalMarks",
          "minimumExternalMarks",
          "minimumOverallMarks",
          "minimumOverallPercentage",
        ],
        include: [
          {
            model: model.gradingModel,
            as: "gradingScheme",
            attributes: ["gradingId", "gradingName", "gradingCode", "gradingMethod"],
            required: false,
          },
        ],
        required: false,
      },
      {
        model: model.gradingModel,
        as: "gradingScheme",
        attributes: ["gradingId", "gradingName", "gradingCode"],
        required: false,
      },
      {
        model: model.assessmentPlanComponentModel,
        as: "components",
        include: [
          {
            model: model.examSetupTypeModel,
            as: "examSetupType",
            attributes: [
              "examSetupTypeId",
              "examName",
              "examCode",
              "examCategory",
              "managedBy",
            ],
            required: false,
          },
        ],
        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
        required: false,
      },
    ],
    distinct: true,
    order: [["assessmentPlanId", "DESC"]],
    limit: limitNum,
    offset,
  });

  const planIds = rows.map((row) => row.assessmentPlanId).filter(Boolean);
  const usageCountMap = new Map();

  if (planIds.length > 0) {
    const mappingWhere = {
      assessmentPlanId: { [Op.in]: planIds },
      ...(batchId ? { batchId: Number(batchId) } : {}),
    };
    const mappings = await scoped(model.assessmentPlanSubjectMappingModel).findAll({
      where: mappingWhere,
      attributes: ["assessmentPlanId"],
    });
    for (const m of mappings) {
      const pid = m.assessmentPlanId;
      usageCountMap.set(pid, decimalAdd(usageCountMap.get(pid) || 0, 1));
    }
  }

  const enrichedRows = rows.map((row) => {
    const plain = row.get ? row.get({ plain: true }) : row;
    return {
      ...plain,
      usageCount: usageCountMap.get(plain.assessmentPlanId) || 0,
    };
  });

  return {
    totalRecords: count,
    totalPages: Math.ceil(count / limitNum),
    currentPage: pageNum,
    pageSize: limitNum,
    data: enrichedRows,
  };
}

export async function getAssessmentPlanById(assessmentPlanId, options = {}) {
  const parsedId = Number(assessmentPlanId);
  if (isNaN(parsedId)) {
    return null;
  }
  return await scoped(model.assessmentPlanModel).findOne({
    where: { assessmentPlanId: parsedId },
    include: [
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch", "sessionId"],
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            include: [
              {
                model: model.courseModel,
                as: "course",
                attributes: ["courseId", "courseName", "courseCode"],
                required: false,
              },
            ],
            required: false,
          },
        ],
        required: false,
      },
      {
        model: model.academicRegulationModel,
        as: "academicRegulation",
        attributes: [
          "academicRegulationId",
          "regulationCode",
          "regulationName",
          "evaluationPattern",
          "internalWeightage",
          "externalWeightage",
        ],
        required: false,
      },
      {
        model: model.academicRegulationAssesmentSchemeModel,
        as: "assessmentScheme",
        attributes: [
          "id",
          "name",
          "code",
          "evaluationPattern",
          "gradingSchemeId",
          "internalWeightage",
          "externalWeightage",
          "maximumInternalMarks",
          "maximumExternalMarks",
          "minimumInternalMarks",
          "minimumExternalMarks",
          "minimumOverallMarks",
          "minimumOverallPercentage",
        ],
        include: [
          {
            model: model.gradingModel,
            as: "gradingScheme",
            attributes: ["gradingId", "gradingName", "gradingCode", "gradingMethod"],
            required: false,
          },
        ],
        required: false,
      },
      {
        model: model.assessmentPlanComponentModel,
        as: "components",
        include: [
          {
            model: model.examSetupTypeModel,
            as: "examSetupType",
            attributes: [
              "examSetupTypeId",
              "examName",
              "examCode",
              "examCategory",
              "managedBy",
            ],
            required: false,
          },
        ],
        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
        required: false,
      },
    ],
    transaction: options.transaction,
  });
}

export async function updateAssessmentPlan(
  assessmentPlanId,
  updateData = {},
  options = {},
) {
  const planId =
    typeof assessmentPlanId === "object"
      ? Number(assessmentPlanId.assessmentPlanId)
      : Number(assessmentPlanId);
  const dataPayload =
    typeof assessmentPlanId === "object"
      ? assessmentPlanId.payload || {}
      : updateData || {};
  const opts =
    typeof assessmentPlanId === "object" ? updateData || {} : options;

  const { components, ...mainUpdateData } = dataPayload;

  if (Object.keys(mainUpdateData).length > 0) {
    await scoped(model.assessmentPlanModel).update(mainUpdateData, {
      where: { assessmentPlanId: planId },
      transaction: opts.transaction,
      individualHooks: true,
    });
  }

  if (Array.isArray(components)) {
    await scoped(model.assessmentPlanComponentModel).destroy({
      where: { assessmentPlanId: planId },
      transaction: opts.transaction,
      individualHooks: true,
    });

    if (components.length > 0) {
      const existingPlan = await getAssessmentPlanById(planId, opts);
      const componentsToCreate = components.map((comp) => ({
        ...comp,
        assessmentPlanId: planId,
        assessmentType: resolveComponentAssessmentType(comp),
        universityId: existingPlan?.universityId,
        instituteId: existingPlan?.instituteId,
        createdBy: mainUpdateData.updatedBy || null,
        updatedBy: mainUpdateData.updatedBy || null,
      }));

      await scoped(model.assessmentPlanComponentModel).bulkCreate(
        componentsToCreate,
        {
          transaction: opts.transaction,
          individualHooks: true,
        },
      );
    }
  }

  return await getAssessmentPlanById(planId, opts);
}

export async function deleteAssessmentPlan(assessmentPlanId, options = {}) {
  const existing = await scoped(model.assessmentPlanModel).findOne({
    where: { assessmentPlanId: Number(assessmentPlanId) },
    transaction: options.transaction,
  });

  if (!existing) {
    return null;
  }

  const newIsActive = !existing.isActive;

  await scoped(model.assessmentPlanModel).update(
    { isActive: newIsActive },
    {
      where: { assessmentPlanId: Number(assessmentPlanId) },
      transaction: options.transaction,
      individualHooks: true,
    },
  );

  return {
    assessmentPlanId: Number(assessmentPlanId),
    isActive: newIsActive,
    message: `Assessment plan marked as ${newIsActive ? "active" : "inactive"} successfully`,
  };
}

export async function findBlockingExamScheduleForAssessmentPlan(
  assessmentPlanId,
  options = {},
) {
  const planId = Number(assessmentPlanId);

  const components = await model.assessmentPlanComponentModel.findAll({
    where: {
      assessmentPlanId: planId,
      examSetupTypeId: { [Op.ne]: null },
    },
    attributes: ["examSetupTypeId"],
    raw: true,
    transaction: options.transaction,
  });

  const setupTypeIds = [];
  const seenSetupTypeIds = new Set();
  for (const component of components) {
    const setupTypeId = Number(component.examSetupTypeId);
    if (!setupTypeId || seenSetupTypeIds.has(setupTypeId)) continue;
    seenSetupTypeIds.add(setupTypeId);
    setupTypeIds.push(setupTypeId);
  }
  if (!setupTypeIds.length) {
    return null;
  }

  const mappings = await scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where: { assessmentPlanId: planId },
    attributes: ["subjectId"],
    raw: true,
    transaction: options.transaction,
  });

  const subjectIds = [];
  const seenSubjectIds = new Set();
  for (const mapping of mappings) {
    const subjectId = Number(mapping.subjectId);
    if (!subjectId || seenSubjectIds.has(subjectId)) continue;
    seenSubjectIds.add(subjectId);
    subjectIds.push(subjectId);
  }
  if (!subjectIds.length) {
    return null;
  }

  return scoped(model.examScheduleModel).findOne({
    where: {
      subjectId: { [Op.in]: subjectIds },
      [Op.or]: [
        { scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.UNSCHEDULED } },
        { examDate: { [Op.ne]: null } },
      ],
    },
    attributes: ["examScheduleId", "subjectId", "examinationSessionId"],
    include: [
      {
        model: model.examinationSessionModel,
        as: "examinationSession",
        required: true,
        where: {
          assessmentTypeId: { [Op.in]: setupTypeIds },
          ...buildScope(model.examinationSessionModel),
        },
        attributes: ["examinationSessionId", "assessmentTypeId", "sessionName"],
      },
    ],
    transaction: options.transaction,
  });
}

export async function findAssessmentPlanSubjectMappingById(
  mappingId,
  options = {},
) {
  return scoped(model.assessmentPlanSubjectMappingModel).findOne({
    where: { assessmentPlanSubjectMappingId: Number(mappingId) },
    attributes: [
      "assessmentPlanSubjectMappingId",
      "assessmentPlanId",
      "subjectId",
      "batchId",
      "curriculumSubjectTermMappingId",
    ],
    transaction: options.transaction,
  });
}

export async function findBlockingExamScheduleForSubjectMapping(
  mapping,
  options = {},
) {
  const planId = Number(mapping.assessmentPlanId);
  const subjectId = Number(mapping.subjectId);

  const components = await model.assessmentPlanComponentModel.findAll({
    where: {
      assessmentPlanId: planId,
      examSetupTypeId: { [Op.ne]: null },
    },
    attributes: ["examSetupTypeId"],
    raw: true,
    transaction: options.transaction,
  });

  const setupTypeIds = [];
  const seenSetupTypeIds = new Set();
  for (const component of components) {
    const setupTypeId = Number(component.examSetupTypeId);
    if (!setupTypeId || seenSetupTypeIds.has(setupTypeId)) continue;
    seenSetupTypeIds.add(setupTypeId);
    setupTypeIds.push(setupTypeId);
  }
  if (!setupTypeIds.length) {
    return null;
  }

  const scheduleWhere = {
    subjectId,
    [Op.or]: [
      { scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.UNSCHEDULED } },
      { examDate: { [Op.ne]: null } },
    ],
  };
  if (mapping.curriculumSubjectTermMappingId != null) {
    scheduleWhere.curriculumSubjectTermMappingId = Number(
      mapping.curriculumSubjectTermMappingId,
    );
  }
  if (mapping.batchId != null) {
    scheduleWhere.batchId = Number(mapping.batchId);
  }

  return scoped(model.examScheduleModel).findOne({
    where: scheduleWhere,
    attributes: [
      "examScheduleId",
      "subjectId",
      "curriculumSubjectTermMappingId",
      "batchId",
      "examinationSessionId",
    ],
    include: [
      {
        model: model.examinationSessionModel,
        as: "examinationSession",
        required: true,
        where: {
          assessmentTypeId: { [Op.in]: setupTypeIds },
          ...buildScope(model.examinationSessionModel),
        },
        attributes: ["examinationSessionId", "assessmentTypeId", "sessionName"],
      },
    ],
    transaction: options.transaction,
  });
}

export async function createAssessmentPlanComponent(
  componentData,
  options = {},
) {
  const assessmentType = resolveComponentAssessmentType(componentData);
  const record = await scoped(model.assessmentPlanComponentModel).create(
    { ...componentData, assessmentType },
    options,
  );
  return await scoped(model.assessmentPlanComponentModel).findOne({
    where: { assessmentPlanComponentId: record.assessmentPlanComponentId },
    transaction: options.transaction,
  });
}

export async function updateAssessmentPlanComponent(
  assessmentPlanComponentId,
  updateData = {},
  options = {},
) {
  const compId =
    typeof assessmentPlanComponentId === "object"
      ? Number(assessmentPlanComponentId.assessmentPlanComponentId)
      : Number(assessmentPlanComponentId);
  const dataPayload =
    typeof assessmentPlanComponentId === "object"
      ? assessmentPlanComponentId.payload || {}
      : updateData || {};
  const opts =
    typeof assessmentPlanComponentId === "object" ? updateData || {} : options;

  const payloadToUpdate = { ...dataPayload };
  if (
    payloadToUpdate.assessmentType === undefined &&
    payloadToUpdate.examSetupTypeId
  ) {
    payloadToUpdate.assessmentType = await resolveComponentAssessmentType(
      payloadToUpdate,
      opts,
    );
  }

  await scoped(model.assessmentPlanComponentModel).update(payloadToUpdate, {
    where: { assessmentPlanComponentId: compId },
    transaction: opts.transaction,
    individualHooks: true,
  });

  return await scoped(model.assessmentPlanComponentModel).findOne({
    where: { assessmentPlanComponentId: compId },
    transaction: opts.transaction,
  });
}

export async function deleteAssessmentPlanComponent(
  assessmentPlanComponentId,
  options = {},
) {
  const existing = await scoped(model.assessmentPlanComponentModel).findOne({
    where: { assessmentPlanComponentId: Number(assessmentPlanComponentId) },
    transaction: options.transaction,
  });

  if (!existing) {
    return null;
  }

  await scoped(model.assessmentPlanComponentModel).destroy({
    where: { assessmentPlanComponentId: Number(assessmentPlanComponentId) },
    transaction: options.transaction,
    individualHooks: true,
  });

  return { message: "Assessment plan component deleted successfully" };
}

/**
 * Subjects for curricula linked to the given batches, limited to terms whose
 * curriculum_batch_term_mapping.year matches the active academic calendar year
 * (from tenant academicYear.startingDate, e.g. 2025-07-01 → 2025).
 */
/**
 * Overview for one curriculum batch:
 * curriculum_batch_mapping → term mappings + curriculum subjects + plan mappings.
 */
export async function findOverviewByCurriculumBatchMappingId({
  curriculumBatchMappingId,
  batchId,
  subjectTermWhere = {},
  subjectWhere = {},
  mappingWhere = {},
  planWhere = {},
  mappingRequired = false,
  yearStatus,
  activeBatchYear,
  page = 1,
  limit = 10,
} = {}) {
  const pageNum = resolvePositiveInt(page, 1);
  const limitNum = resolvePositiveInt(limit, 10);
  const offset = decimalMultiply(decimalSubtract(pageNum, 1), limitNum);

  const whereMapping = {};
  if (curriculumBatchMappingId) {
    whereMapping.curriculumBatchMappingId = Number(curriculumBatchMappingId);
  } else if (batchId) {
    whereMapping.batchId = Number(batchId);
  }

  const batchMapping = await model.curriculumBatchMappingModel.findOne({
    where: whereMapping,
    subQuery: false,
    attributes: ["curriculumBatchMappingId", "curriculumId", "batchId"],
    include: [
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch", "status", "sessionId"],
        required: true,
        where: buildScope(model.batchModel),
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            required: false,
          },
          {
            model: model.academicRegulationCourseMappingModel,
            as: "regulationBatchMappings",
            attributes: [
              "academicRegulationCourseMappingId",
              "academicRegulationId",
              "batchId",
            ],
            required: false,
            separate: true,
            order: [["academicRegulationCourseMappingId", "DESC"]],
            include: [
              {
                model: model.academicRegulationModel,
                as: "academicRegulation",
                attributes: {
                  exclude: [
                    "createdAt",
                    "updatedAt",
                    "deletedAt",
                    "createdBy",
                    "updatedBy",
                  ],
                },
                required: false,
                include: [
                  {
                    model: model.gradingModel,
                    as: "gradingScheme",
                    attributes: [
                      "gradingId",
                      "gradingName",
                      "gradingCode",
                      "gradingMethod",
                    ],
                    required: false,
                  },
                  {
                    model: model.academicRegulationAssesmentSchemeModel,
                    as: "assessmentSchemes",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    include: [
                      {
                        model: model.gradingModel,
                        as: "gradingScheme",
                        attributes: [
                          "gradingId",
                          "gradingName",
                          "gradingCode",
                          "gradingMethod",
                        ],
                        required: false,
                      },
                    ],
                    required: false,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        model: model.curriculumBatchTermMappingModel,
        as: "termMappings",
        attributes: [
          "curriculumBatchTermMappingId",
          "term",
          "yearNumber",
          "year",
        ],
        required: false,
        separate: true,
        order: [["term", "ASC"]],
      },
      {
        model: model.curriculumModel,
        as: "curriculum",
        attributes: ["curriculumId", "name", "courseId"],
        required: true,
        where: buildScope(model.curriculumModel),
        include: [
          {
            model: model.courseModel,
            as: "course",
            attributes: [
              "courseId",
              "courseName",
              "courseCode",
              "termType",
              "totalTerms",
              "courseDuration",
            ],
            required: true,
          },
        ],
      },
    ],
  });

  if (!batchMapping) {
    return null;
  }

  const plainBatch = batchMapping.get({ plain: true });
  const batchTerms = [];
  for (const termMapping of plainBatch.termMappings || []) {
    batchTerms.push(Number(termMapping.term));
  }

  const where = {
    curriculumId: plainBatch.curriculumId,
    ...subjectTermWhere,
  };

  let termFilter = [];
  if (subjectTermWhere.term !== undefined) {
    termFilter.push(Number(subjectTermWhere.term));
  } else if (batchTerms.length > 0) {
    termFilter = batchTerms;
  }

  const statusTerms = resolveTermsForYearStatus(
    plainBatch.termMappings,
    activeBatchYear,
    yearStatus,
    plainBatch.batch.batch,
  );
  if (statusTerms) {
    termFilter = intersectTermFilters(termFilter, statusTerms);
    if (!termFilter.length) {
      return {
        batchMapping: plainBatch,
        rows: [],
        ...paginationMeta(0, pageNum, limitNum),
      };
    }
  }

  if (termFilter.length > 0) {
    where.term =
      termFilter.length === 1 ? termFilter[0] : { [Op.in]: termFilter };
  }

  const queryOptions = {
    where,
    attributes: [
      "curriculumSubjectTermMappingId",
      "curriculumId",
      "subjectId",
      "term",
      "credit",
    ],
    include: [
      {
        model: model.subjectModel,
        as: "subject",
        attributes: [
          "subjectId",
          "subjectName",
          "subjectCode",
          "subjectType",
          "subjectCategory",
          "shortName",
          "description",
          "isActive",
          "term",
          "courseId",
        ],
        required: true,
        where: {
          ...buildScope(model.subjectModel),
          ...subjectWhere,
        },
        include: [
          {
            model: model.assessmentPlanSubjectMappingModel,
            as: "assessmentPlanMappings",
            attributes: [
              "assessmentPlanSubjectMappingId",
              "assessmentPlanId",
              "batchId",
              "curriculumSubjectTermMappingId",
              "subjectId",
              "isFrozen",
              "universityId",
              "instituteId",
              "createdAt",
              "updatedAt",
            ],
            where: {
              batchId: plainBatch.batchId,
              ...mappingWhere,
            },
            required: mappingRequired,
            include: [
              {
                model: model.assessmentPlanModel,
                as: "assessmentPlan",
                attributes: [
                  "assessmentPlanId",
                  "planName",
                  "regulationId",
                  "academicRegulationAssesmentSchemeId",
                  "status",
                ],
                where:
                  Object.keys(planWhere).length > 0 ? planWhere : undefined,
                required: Object.keys(planWhere).length > 0,
                include: [
                  {
                    model: model.academicRegulationAssesmentSchemeModel,
                    as: "assessmentScheme",
                    required: false,
                    include: [
                      {
                        model: model.gradingModel,
                        as: "gradingScheme",
                        attributes: [
                          "gradingId",
                          "gradingName",
                          "gradingCode",
                          "gradingMethod",
                        ],
                        required: false,
                      },
                    ],
                  },
                  {
                    model: model.academicRegulationModel,
                    as: "academicRegulation",
                    attributes: {
                      exclude: [
                        "createdAt",
                        "updatedAt",
                        "deletedAt",
                        "createdBy",
                        "updatedBy",
                      ],
                    },
                    required: false,
                    include: [
                      {
                        model: model.gradingModel,
                        as: "gradingScheme",
                        attributes: [
                          "gradingId",
                          "gradingName",
                          "gradingCode",
                          "gradingMethod",
                        ],
                        required: false,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    distinct: true,
    order: [
      ["term", "ASC"],
      ["curriculumSubjectTermMappingId", "ASC"],
    ],
    limit: limitNum,
    offset,
  };

  const { count, rows } =
    await model.curriculumSubjectTermMappingModel.findAndCountAll(queryOptions);

  return {
    batchMapping: plainBatch,
    rows,
    totalRecords: count,
    totalPages: Math.ceil(count / limitNum),
    currentPage: pageNum,
    pageSize: limitNum,
  };
}

export async function getAssessmentPlanStatsData() {
  const subjects = await scoped(model.subjectModel).findAll({
    attributes: ["subjectId"],
  });

  const subjectIds = [];
  for (const subject of subjects) {
    subjectIds.push(subject.subjectId);
  }

  const mappings = await scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where: subjectIds.length > 0 ? { subjectId: { [Op.in]: subjectIds } } : {},
    attributes: ["subjectId", "assessmentPlanId"],
  });

  const plans = await scoped(model.assessmentPlanModel).findAll({
    attributes: ["assessmentPlanId", "status", "isActive"],
  });

  return { subjects, mappings, plans };
}


export async function findPlanForMapping(assessmentPlanId, options = {}) {
  return await model.assessmentPlanModel.findByPk(Number(assessmentPlanId), {
    transaction: options.transaction,
  });
}

export async function findBatchForMapping(batchId, options = {}) {
  return await model.batchModel.findByPk(Number(batchId), {
    attributes: ["batchId", "batch", "status", "sessionId"],
    include: [
      {
        model: model.sessionModel,
        as: "session",
        attributes: ["sessionId", "sessionName", "courseId"],
        required: false,
      },
    ],
    transaction: options.transaction,
  });
}

export async function findCurriculumSubjectTermMappingForMapping(
  curriculumSubjectTermMappingId,
  options = {},
) {
  return await model.curriculumSubjectTermMappingModel.findByPk(
    Number(curriculumSubjectTermMappingId),
    {
      include: [
        {
          model: model.curriculumModel,
          as: "curriculum",
          attributes: ["curriculumId", "name", "courseId"],
          required: false,
        },
        {
          model: model.subjectModel,
          as: "subject",
          attributes: ["subjectId", "subjectName", "subjectCode"],
          required: false,
        },
      ],
      transaction: options.transaction,
    },
  );
}

export async function checkBatchCurriculumMapping(batchId, curriculumId, options = {}) {
  return await model.curriculumBatchMappingModel.findOne({
    where: {
      batchId: Number(batchId),
      curriculumId: Number(curriculumId),
    },
    transaction: options.transaction,
  });
}

export async function findExistingSubjectMapping(
  { batchId, curriculumSubjectTermMappingId, assessmentPlanId, universityId, instituteId },
  options = {},
) {
  const where = {};
  if (batchId) where.batchId = Number(batchId);
  if (curriculumSubjectTermMappingId)
    where.curriculumSubjectTermMappingId = Number(curriculumSubjectTermMappingId);
  if (assessmentPlanId) where.assessmentPlanId = Number(assessmentPlanId);
  if (universityId) where.universityId = Number(universityId);
  if (instituteId) where.instituteId = Number(instituteId);

  return await model.assessmentPlanSubjectMappingModel.findOne({
    where,
    paranoid: false,
    transaction: options.transaction,
  });
}

export async function findSubjectForMapping(subjectId, courseId, options = {}) {
  const where = { subjectId: Number(subjectId) };
  if (courseId) {
    where.courseId = Number(courseId);
  }
  return await model.subjectModel.findOne({
    where,
    attributes: ["subjectId", "courseId"],
    transaction: options.transaction,
  });
}

export async function findSessionCourseMapping(sessionId, courseId, options = {}) {
  return await model.sessionModel.findOne({
    where: {
      sessionId: Number(sessionId),
      courseId: Number(courseId),
    },
    transaction: options.transaction,
  });
}

export async function findSessionForMapping(sessionId, options = {}) {
  return await model.sessionModel.findByPk(Number(sessionId), {
    attributes: ["sessionId", "courseId"],
    transaction: options.transaction,
  });
}

export async function findCurriculumBatchTermMappingById(curriculumBatchTermMappingId, options = {}) {
  return await model.curriculumBatchTermMappingModel.findByPk(
    Number(curriculumBatchTermMappingId),
    { transaction: options.transaction },
  );
}

export async function findPlanComponentSetupType(assessmentPlanId, options = {}) {
  const component = await model.assessmentPlanComponentModel.findOne({
    where: { assessmentPlanId: Number(assessmentPlanId) },
    attributes: ["examSetupTypeId"],
    raw: true,
    transaction: options.transaction,
  });
  if (!component || !component.examSetupTypeId) {
    return null;
  }
  const examSetupTypeId = Number(component.examSetupTypeId);
  const setupTypeRecord = await model.examSetupTypeModel.findByPk(examSetupTypeId, {
    transaction: options.transaction,
  });
  return setupTypeRecord ? examSetupTypeId : null;
}

export async function createAssessmentPlanSubjectMapping(data, options = {}) {
  const created = await scoped(model.assessmentPlanSubjectMappingModel).create(data, {
    transaction: options.transaction,
  });

  const reloaded = await scoped(model.assessmentPlanSubjectMappingModel).findByPk(
    created.assessmentPlanSubjectMappingId,
    {
      include: [
        {
          model: model.assessmentPlanModel,
          as: "assessmentPlan",
          attributes: [
            "assessmentPlanId",
            "planName",
            "planCode",
            "batchId",
            "status",
            "isActive",
          ],
          required: false,
        },
        {
          model: model.subjectModel,
          as: "subject",
          attributes: ["subjectId", "subjectName", "subjectCode"],
          required: false,
        },
        {
          model: model.batchModel,
          as: "batch",
          attributes: ["batchId", "batch", "status", "sessionId"],
          required: false,
          include: [
            {
              model: model.sessionModel,
              as: "session",
              attributes: ["sessionId", "sessionName", "courseId"],
              required: false,
              include: [
                {
                  model: model.courseModel,
                  as: "course",
                  attributes: ["courseId", "courseName", "courseCode"],
                  required: false,
                },
              ],
            },
          ],
        },
        {
          model: model.curriculumSubjectTermMappingModel,
          as: "curriculumSubjectTermMapping",
          attributes: [
            "curriculumSubjectTermMappingId",
            "curriculumId",
            "subjectId",
            "term",
            "credit",
          ],
          required: false,
          include: [
            {
              model: model.curriculumModel,
              as: "curriculum",
              attributes: ["curriculumId", "name", "courseId"],
              required: false,
            },
          ],
        },
      ],
      transaction: options.transaction,
    }
  );

  return reloaded || created;
}

export async function getAssessmentPlanSubjectMappings({
  assessmentPlanId,
  subjectId,
  batchId,
  curriculumSubjectTermMappingId,
  page = 1,
  limit = 10,
} = {}) {
  const pageNum = resolvePositiveInt(page, 1);
  const limitNum = resolvePositiveInt(limit, 10);
  const offset = decimalMultiply(decimalSubtract(pageNum, 1), limitNum);

  const where = {};
  if (assessmentPlanId) {
    where.assessmentPlanId = Number(assessmentPlanId);
  }
  if (subjectId) {
    where.subjectId = Number(subjectId);
  }
  if (batchId) {
    where.batchId = Number(batchId);
  }
  if (curriculumSubjectTermMappingId) {
    where.curriculumSubjectTermMappingId = Number(curriculumSubjectTermMappingId);
  }

  const { count, rows } = await scoped(
    model.assessmentPlanSubjectMappingModel,
  ).findAndCountAll({
    where,
    attributes: [
      "assessmentPlanSubjectMappingId",
      "assessmentPlanId",
      "subjectId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "createdAt",
      "updatedAt",
    ],
    include: [
      {
        model: model.assessmentPlanModel,
        as: "assessmentPlan",
        attributes: [
          "assessmentPlanId",
          "planName",
          "planCode",
          "batchId",
          "status",
          "isActive",
        ],
        required: false,
      },
      {
        model: model.subjectModel,
        as: "subject",
        attributes: ["subjectId", "subjectName", "subjectCode"],
        required: false,
      },
      {
        model: model.batchModel,
        as: "batch",
        attributes: ["batchId", "batch", "status", "sessionId"],
        required: false,
        include: [
          {
            model: model.sessionModel,
            as: "session",
            attributes: ["sessionId", "sessionName", "courseId"],
            required: false,
            include: [
              {
                model: model.courseModel,
                as: "course",
                attributes: ["courseId", "courseName", "courseCode"],
                required: false,
              },
            ],
          },
        ],
      },
      {
        model: model.curriculumSubjectTermMappingModel,
        as: "curriculumSubjectTermMapping",
        attributes: [
          "curriculumSubjectTermMappingId",
          "curriculumId",
          "subjectId",
          "term",
          "credit",
        ],
        required: false,
        include: [
          {
            model: model.curriculumModel,
            as: "curriculum",
            attributes: ["curriculumId", "name", "courseId"],
            required: false,
          },
        ],
      },
    ],
    distinct: true,
    limit: limitNum,
    offset,
    order: [["assessmentPlanSubjectMappingId", "DESC"]],
  });

  return {
    ...paginationMeta(count, pageNum, limitNum),
    data: rows,
  };
}

export async function deleteAssessmentPlanSubjectMapping(
  mappingId,
  options = {},
) {
  const existing = await scoped(
    model.assessmentPlanSubjectMappingModel,
  ).findOne({
    where: { assessmentPlanSubjectMappingId: Number(mappingId) },
    transaction: options.transaction,
  });

  if (!existing) {
    return null;
  }

  if (model.examScheduleModel?.destroy) {
    await scoped(model.examScheduleModel).destroy({
      where: {
        assessmentPlanSubjectMappingId: Number(mappingId),
        scheduledStatus: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
        examDate: null,
      },
      transaction: options.transaction,
      individualHooks: true,
    });
  }

  await scoped(model.assessmentPlanSubjectMappingModel).destroy({
    where: { assessmentPlanSubjectMappingId: Number(mappingId) },
    transaction: options.transaction,
    individualHooks: true,
  });

  return { message: "Subject assessment plan mapping deleted successfully" };
}

/**
 * Curriculum batches (current + previous) with course sessions for one academicYearId.
 * Path: curriculum_batch_mapping → batch + curriculum → course → sessionCourseMappings → session
 */
export async function findCurriculumBatchCoursesWithSessions({
  batchWhere = {},
  courseWhere = {},
} = {}) {
  const sessionWhere = buildScope(model.sessionModel, {
    scopeConfig: { academicYear: false },
  });

  return scoped(model.sessionModel, { scopeConfig: { academicYear: false } }).findAll({
    where: sessionWhere,
    attributes: ["sessionId", "sessionName", "courseId"],
    include: [
      {
        model: model.courseModel,
        as: "course",
        required: true,
        where: {
          ...buildScope(model.courseModel),
          ...courseWhere,
        },
        attributes: [
          "courseId",
          "courseName",
          "courseCode",
          "termType",
          "totalTerms",
          "courseDuration",
        ],
      },
      {
        model: model.batchModel,
        as: "batches",
        required: false,
        where: {
          ...buildScope(model.batchModel),
          ...batchWhere,
        },
        attributes: ["batchId", "batch", "status", "sessionId", "intakeCapacity"],
        include: [
          {
            model: model.classSectionModel,
            as: "classSections",
            attributes: [
              "classSectionsId",
              "section",
              "year",
              "specializationId",
              "expectedCapacity",
            ],
            required: false,
          },
          {
            model: model.curriculumBatchMappingModel,
            as: "curriculumMappings",
            attributes: ["curriculumBatchMappingId", "curriculumId", "batchId"],
            required: false,
            include: [
              {
                model: model.curriculumModel,
                as: "curriculum",
                attributes: ["curriculumId", "name", "courseId"],
                required: false,
                include: [
                  {
                    model: model.curriculumSubjectTermMappingModel,
                    as: "subjectTermMappings",
                    attributes: [
                      "curriculumSubjectTermMappingId",
                      "subjectId",
                      "term",
                      "credit",
                    ],
                    required: false,
                  },
                ],
              },
              {
                model: model.curriculumBatchTermMappingModel,
                as: "termMappings",
                attributes: [
                  "curriculumBatchTermMappingId",
                  "term",
                  "yearNumber",
                  "year",
                ],
                required: false,
              },
            ],
          },
          {
            model: model.academicRegulationCourseMappingModel,
            as: "regulationBatchMappings",
            attributes: [
              "academicRegulationCourseMappingId",
              "academicRegulationId",
              "batchId",
            ],
            required: false,
            include: [
              {
                model: model.academicRegulationModel,
                as: "academicRegulation",
                attributes: [
                  "academicRegulationId",
                  "regulationCode",
                  "regulationName",
                ],
                required: false,
                include: [
                  {
                    model: model.academicRegulationAssesmentSchemeModel,
                    as: "assessmentSchemes",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    include: [
                      {
                        model: model.gradingModel,
                        as: "gradingScheme",
                        attributes: [
                          "gradingId",
                          "gradingName",
                          "gradingCode",
                          "gradingMethod",
                        ],
                        required: false,
                      },
                    ],
                    required: false,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    order: [
      [{ model: model.courseModel, as: "course" }, "courseName", "ASC"],
      ["sessionId", "ASC"],
      [{ model: model.batchModel, as: "batches" }, "batch", "DESC"],
    ],
  });
}

export async function findAssignedSubjectMappings(batchIds = []) {
  if (!batchIds.length) {
    return [];
  }

  return scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where: {
      batchId: { [Op.in]: batchIds },
    },
    attributes: ["batchId", "subjectId", "assessmentPlanId", "isFrozen"],
    include: [
      {
        model: model.assessmentPlanModel,
        as: "assessmentPlan",
        attributes: ["assessmentPlanId", "status"],
        required: false,
      },
    ],
  });
}

export async function getMappedAssessmentTypes({
  assessmentType,
  batchId,
  courseId,
  term,
  subjectId,
  search,
  options = {},
} = {}) {
  const whereExamSetup = {};
  if (search) {
    whereExamSetup[Op.or] = [
      { examName: { [Op.like]: `%${search}%` } },
      { examCode: { [Op.like]: `%${search}%` } },
    ];
  }

  const whereComponent = {};
  if (assessmentType) {
    const normalizedType = String(assessmentType).toUpperCase().trim();
    if (normalizedType === "INTERNAL" || normalizedType === "EXTERNAL") {
      whereComponent.assessmentType = normalizedType;
    }
  }

  const whereMapping = {};
  if (batchId) {
    whereMapping.batchId = Number(batchId);
  }
  if (subjectId) {
    whereMapping.subjectId = Number(subjectId);
  }

  const mappingInclude = [];
  if (courseId || term) {
    const cstmInclude = [];
    if (courseId) {
      cstmInclude.push({
        model: model.curriculumModel,
        as: "curriculum",
        where: { courseId: Number(courseId) },
        required: true,
        attributes: ["curriculumId", "courseId"],
      });
    }
    mappingInclude.push({
      model: model.curriculumSubjectTermMappingModel,
      as: "curriculumSubjectTermMapping",
      where: term ? { term: Number(term) } : undefined,
      required: true,
      attributes: ["curriculumSubjectTermMappingId", "term", "curriculumId"],
      include: cstmInclude,
    });
  }

  const rows = await scoped(model.examSetupTypeModel).findAll({
    attributes: [
      "examSetupTypeId",
      "examName",
      "examCode",
      "examCategory",
      "managedBy",
      "examDescription",
    ],
    where: whereExamSetup,
    include: [
      {
        model: model.assessmentPlanComponentModel,
        as: "assessmentPlanComponents",
        attributes: [
          "assessmentPlanComponentId",
          "assessmentPlanId",
          "assessmentType",
          "weightagePercentage",
        ],
        where: whereComponent,
        required: true,
        include: [
          {
            model: model.assessmentPlanModel,
            as: "assessmentPlan",
            attributes: [
              "assessmentPlanId",
              "planName",
              "planCode",
              "batchId",
              "isActive",
            ],
            where: { isActive: true },
            required: true,
            include: [
              {
                model: model.assessmentPlanSubjectMappingModel,
                as: "subjectMappings",
                attributes: [
                  "assessmentPlanSubjectMappingId",
                  "subjectId",
                  "batchId",
                  "curriculumSubjectTermMappingId",
                ],
                where: whereMapping,
                required: true,
                include: mappingInclude,
              },
            ],
          },
        ],
      },
    ],
    order: [["examName", "ASC"]],
    transaction: options.transaction,
  });

  return rows.map((type) => {
    const plain = type.get ? type.get({ plain: true }) : type;
    const comps = plain.assessmentPlanComponents || [];
    const mappedTypes = [
      ...new Set(comps.map((c) => c.assessmentType).filter(Boolean)),
    ];
    const resolvedAssessmentType =
      mappedTypes.length === 1
        ? mappedTypes[0]
        : mappedTypes.length > 1
          ? "BOTH"
          : null;

    return {
      examSetupTypeId: plain.examSetupTypeId,
      examName: plain.examName,
      examCode: plain.examCode,
      examCategory: plain.examCategory,
      managedBy: plain.managedBy,
      examDescription: plain.examDescription,
      assessmentType: resolvedAssessmentType,
      mappedPlansCount: new Set(comps.map((c) => c.assessmentPlanId)).size,
    };
  });
}

export async function reloadSubjectMapping(mappingId, options = {}) {
  return await scoped(model.assessmentPlanSubjectMappingModel).findByPk(
    Number(mappingId),
    {
      include: [
        {
          model: model.assessmentPlanModel,
          as: "assessmentPlan",
          attributes: [
            "assessmentPlanId",
            "planName",
            "planCode",
            "batchId",
            "status",
            "isActive",
          ],
          required: false,
        },
        {
          model: model.subjectModel,
          as: "subject",
          attributes: ["subjectId", "subjectName", "subjectCode"],
          required: false,
        },
        {
          model: model.batchModel,
          as: "batch",
          attributes: ["batchId", "batch", "status", "sessionId"],
          required: false,
          include: [
            {
              model: model.sessionModel,
              as: "session",
              attributes: ["sessionId", "sessionName", "courseId"],
              required: false,
              include: [
                {
                  model: model.courseModel,
                  as: "course",
                  attributes: ["courseId", "courseName", "courseCode"],
                  required: false,
                },
              ],
            },
          ],
        },
        {
          model: model.curriculumSubjectTermMappingModel,
          as: "curriculumSubjectTermMapping",
          attributes: [
            "curriculumSubjectTermMappingId",
            "curriculumId",
            "subjectId",
            "term",
            "credit",
          ],
          required: false,
        },
      ],
      transaction: options.transaction,
    },
  );
}

export async function findBatchSubjectMappingsWithPlans(batchId, options = {}) {
  return await scoped(model.assessmentPlanSubjectMappingModel).findAll({
    where: { batchId: Number(batchId) },
    include: [
      {
        model: model.assessmentPlanModel,
        as: "assessmentPlan",
        required: false,
        include: [
          {
            model: model.assessmentPlanComponentModel,
            as: "components",
            required: false,
          },
        ],
      },
    ],
    transaction: options.transaction,
  });
}

export async function publishAssessmentPlansByIds(planIds, userId, options = {}) {
  if (!planIds || !planIds.length) return [0];
  return await scoped(model.assessmentPlanModel).update(
    {
      status: "Published",
      updatedBy: userId || null,
    },
    {
      where: {
        assessmentPlanId: { [Op.in]: planIds },
      },
      transaction: options.transaction,
      individualHooks: true,
    },
  );
}

export async function unfreezeAssessmentPlansByIds(planIds, userId, options = {}) {
  if (!planIds || !planIds.length) return [0];
  return await scoped(model.assessmentPlanModel).update(
    {
      status: "Draft",
      updatedBy: userId || null,
    },
    {
      where: {
        assessmentPlanId: { [Op.in]: planIds },
      },
      transaction: options.transaction,
      individualHooks: true,
    },
  );
}

export async function findBlockingExamScheduleForBatch(batchId, options = {}) {
  return await scoped(model.examScheduleModel).findOne({
    where: {
      batchId: Number(batchId),
      [Op.or]: [
        { scheduledStatus: { [Op.ne]: EXAM_SCHEDULE_STATUS.UNSCHEDULED } },
        { examDate: { [Op.ne]: null } },
      ],
    },
    attributes: ["examScheduleId", "subjectId", "batchId", "examinationSessionId"],
    transaction: options.transaction,
  });
}

export async function freezeSubjectMappingsByBatchId(batchId, userId, options = {}) {
  return await scoped(model.assessmentPlanSubjectMappingModel).update(
    {
      isFrozen: true,
      updatedBy: userId || null,
    },
    {
      where: { batchId: Number(batchId) },
      transaction: options.transaction,
      individualHooks: true,
    },
  );
}

export async function unfreezeSubjectMappingsByBatchId(batchId, userId, options = {}) {
  return await scoped(model.assessmentPlanSubjectMappingModel).update(
    {
      isFrozen: false,
      updatedBy: userId || null,
    },
    {
      where: { batchId: Number(batchId) },
      transaction: options.transaction,
      individualHooks: true,
    },
  );
}
