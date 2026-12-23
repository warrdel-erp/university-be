import { Op } from 'sequelize';
import sequelize from '../../../database/sequelizeConfig.js';
import * as curriculumRepository from '../repository/curriculumRepository.js';
import * as models from '../../../models/index.js';
import { scoped, buildScope } from '../../../utility/scoped.js';
import { resolveBatchCurrentPosition, resolveTotalTerms } from '../../../utility/courseTerms.js';
import { resolveActiveAcademicYearContext } from '../../../utility/curriculumSubjectsByActiveYear.js';
import { withAuditEvent } from '../../../utility/audit/withAuditEvent.js';
import { AUDIT_EVENTS } from '../../../const/auditEvents.js';

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function assertDraft(curriculum, action) {
  if (curriculum.publishStatus === 'published') {
    httpError(`Cannot ${action} a published curriculum. Unpublish it first.`, 400);
  }
}

function resolveStructureStatus(configuredTerms, totalTerms) {
  if (configuredTerms <= 0) return 'Not Started';
  if (configuredTerms >= totalTerms) return 'Completed';
  return 'In Progress';
}

export async function getAll(filters) {
  const curriculums = await curriculumRepository.findAll(filters);

  for (const curriculum of curriculums) {
    const totalTerms = resolveTotalTerms(curriculum.course);
    const configuredTerms = Number(curriculum.getDataValue('configuredTerms')) || 0;
    curriculum.setDataValue('totalTerms', totalTerms);
    curriculum.setDataValue(
      'structure',
      `${configuredTerms} / ${totalTerms} terms`,
    );
    curriculum.setDataValue(
      'status',
      resolveStructureStatus(configuredTerms, totalTerms),
    );
  }

  return curriculums;
}

/**
 * Overview used by the Curriculum > Batch Configuration tab.
 * Groups by: session (with programme info) → published batches → curriculum mapping.
 *
 * Returns an array of session objects, each with:
 *   { sessionId, sessionName, course, batches: [{ batchId, batch, intakeCapacity,
 *     curriculumId?, curriculumName?, curriculumBatchMappingId?, isConfigured, students, ... }] }
 */
export async function getProgrammeOverview() {
  // Load all published batches with their sessions and any curriculum mappings alongside active AY
  const [batchRows, academicCtx] = await Promise.all([
    models.batchModel.findAll({
      where: { status: 'published' },
      attributes: [
        'batchId',
        'sessionId',
        'batch',
        'intakeCapacity',
      ],
    include: [
      {
        model: models.sessionModel,
        as: 'session',
        required: true,
        attributes: ['sessionId', 'sessionName'],
        where: buildScope(models.sessionModel),
        include: [
          {
            model: models.courseModel,
            as: 'course',
            required: true,
            where: buildScope(models.courseModel),
            attributes: [
              'courseId',
              'courseName',
              'courseCode',
              'courseDuration',
              'totalTerms',
              'termType',
              'capacity',
            ],
          },
        ],
      },
      {
        model: models.curriculumBatchMappingModel,
        as: 'curriculumMappings',
        required: false,
        attributes: ['curriculumBatchMappingId', 'curriculumId'],
        include: [
          {
            model: models.curriculumModel,
            as: 'curriculum',
            required: false,
            attributes: ['curriculumId', 'name', 'publishStatus', 'isActive'],
            where: { isActive: true },
          },
        ],
      },
    ],
    order: [
      [{ model: models.sessionModel, as: 'session' }, 'sessionId', 'ASC'],
      ['batch', 'ASC'],
    ],
  }),
  resolveActiveAcademicYearContext(),
]);

const activeCalendarYear = Number(academicCtx?.activeBatchYear);

  // Collect all curriculum IDs to bulk-fetch configuredTerms
  const curriculumIds = [];
  for (const row of batchRows) {
    for (const cm of row.curriculumMappings || []) {
      if (cm.curriculumId) curriculumIds.push(Number(cm.curriculumId));
    }
  }

  const configuredTermsMap = curriculumIds.length
    ? await curriculumRepository.findConfiguredTermsByCurriculumIds(curriculumIds)
    : new Map();

  // Collect batch IDs to bulk count students via batchId FK
  const batchIds = batchRows.map((r) => Number(r.batchId));
  const studentCountMap = new Map();
  if (batchIds.length) {
    const countRows = await scoped(models.studentModel).findAll({
      attributes: [
        'studyBatchId',
        [sequelize.fn('COUNT', sequelize.fn('DISTINCT', sequelize.col('student_id'))), 'studentCount'],
      ],
      where: { studyBatchId: { [Op.in]: batchIds } },
      group: ['studyBatchId'],
      raw: true,
    });
    for (const row of countRows) {
      studentCountMap.set(Number(row.studyBatchId), Number(row.studentCount) || 0);
    }
  }

  // Group by session
  const sessionMap = new Map();
  for (const row of batchRows) {
    const plain = row.get({ plain: true });
    const session = plain.session;
    const course = session.course;
    const sid = Number(session.sessionId);
    const totalTerms = resolveTotalTerms(course);

    if (!sessionMap.has(sid)) {
      sessionMap.set(sid, {
        sessionId: sid,
        sessionName: session.sessionName,
        course,
        totalTerms,
        batches: [],
      });
    }

    const sbmId = Number(plain.batchId);
    const students = studentCountMap.get(sbmId) || 0;

    // A batch may have 0 or 1 curriculum mappings (one per programme enforced)
    const curriculumMapping = (plain.curriculumMappings || [])[0] || null;
    const curriculum = curriculumMapping?.curriculum || null;
    const configuredTerms = curriculum
      ? configuredTermsMap.get(Number(curriculum.curriculumId)) || 0
      : 0;
    const structureStatus = resolveStructureStatus(configuredTerms, totalTerms);

    const sessionInfo = sessionMap.get(sid);
    const courseCapacity = sessionInfo?.course?.capacity;

    const position = resolveBatchCurrentPosition({
      batchYear: plain.batch,
      course,
      activeCalendarYear,
    });

    sessionInfo.batches.push({
      batchId: sbmId,
      batch: Number(plain.batch),
      intakeCapacity: plain.intakeCapacity != null ? Number(plain.intakeCapacity) : null,
      capacity: courseCapacity != null && !isNaN(Number(courseCapacity)) ? Number(courseCapacity) : (courseCapacity ?? null),
      students,
      isConfigured: Boolean(curriculum),
      curriculumBatchMappingId: curriculumMapping
        ? Number(curriculumMapping.curriculumBatchMappingId)
        : null,
      curriculumId: curriculum ? Number(curriculum.curriculumId) : null,
      curriculumName: curriculum?.name || null,
      curriculumPublishStatus: curriculum?.publishStatus || null,
      configuredTerms,
      totalTerms,
      structure: `${configuredTerms} / ${totalTerms} terms`,
      status: structureStatus,
      currentYear: position.currentYear,
      currentYearLabel: position.currentYearLabel,
      currentTerms: position.currentTerms,
      currentTermsLabel: position.currentTermsLabel,
      currentPositionLabel: position.currentPositionLabel,
    });
  }

  const sessions = [];
  for (const session of sessionMap.values()) {
    sessions.push(session);
  }
  return sessions;
}


export async function getById(id) {
  const curriculum = await curriculumRepository.findById(id);
  if (!curriculum) return null;

  const mappings =
    await curriculumRepository.findSubjectTermMappingsByCurriculumId(id);

  // Fetch elective requirements with elective pool courses and components
  let formattedElectiveRequirements = [];
  try {
    const electiveRequirements = await models.curriculumElectiveRequirementModel.findAll({
      where: { curriculumId: id },
      include: [
        {
          model: models.curriculumCategoryModel,
          as: 'curriculumCategory',
          attributes: ['id', 'categoryName', 'code'],
          required: false,
        },
        {
          model: models.electivePoolModel,
          as: 'electivePool',
          attributes: ['id', 'name', 'code', 'description', 'scope', 'isActive'],
          include: [
            {
              model: models.electivePoolSubjectMappingModel,
              as: 'poolSubjectMappings',
              attributes: ['id', 'subjectId'],
              include: [
                {
                  model: models.subjectModel,
                  as: 'subject',
                  attributes: [
                    'subjectId',
                    'subjectCode',
                    'subjectName',
                    'subjectType',
                    'subjectCategory',
                  ],
                  include: [
                    {
                      model: models.subjectComponentMappingModel,
                      as: 'subjectComponentMappings',
                      attributes: ['id', 'subjectId', 'subjectComponentId'],
                      include: [
                        {
                          model: models.subjectComponentModel,
                          as: 'component',
                          attributes: ['id', 'componentName', 'code', 'description'],
                        },
                      ],
                      required: false,
                    },
                  ],
                  required: false,
                },
              ],
              required: false,
            },
          ],
          required: false,
        },
      ],
      order: [
        ['term', 'ASC'],
        ['id', 'ASC'],
      ],
    });

    formattedElectiveRequirements = electiveRequirements.map((r) => {
      const raw = r.toJSON();
      const pool = raw.electivePool || {};
      const poolMappings = pool.poolSubjectMappings || [];

      const courses = poolMappings.map((pm) => {
        const subj = pm.subject || {};
        const scmMappings = subj.subjectComponentMappings || [];
        const components = scmMappings.map((scm) => ({
          subjectComponentMappingId: scm.id,
          componentId: scm.component?.id || scm.subjectComponentId,
          componentName: scm.component?.componentName || null,
          code: scm.component?.code || null,
          description: scm.component?.description || null,
        }));

        return {
          id: subj.subjectId,
          subjectId: subj.subjectId,
          mappingId: pm.id,
          code: subj.subjectCode,
          name: subj.subjectName,
          type: subj.subjectType,
          category: subj.subjectCategory,
          components,
        };
      });

      return {
        id: raw.id,
        curriculumId: raw.curriculumId,
        term: raw.term,
        requirementCode: raw.requirementCode,
        requirementName: raw.requirementName,
        curriculumCategoryId: raw.curriculumCategoryId,
        curriculumCategory: raw.curriculumCategory || null,
        courseCount: raw.courseCount,
        coursesRequired: raw.coursesRequired,
        minCredits: raw.minCredits,
        electivePoolId: raw.electivePoolId,
        isActive: raw.isActive,
        electivePool: {
          id: pool.id,
          name: pool.name,
          code: pool.code,
          description: pool.description,
          scope: pool.scope,
          isActive: pool.isActive,
          eligibleCoursesCount: courses.length,
        },
        courses,
      };
    });
  } catch (error) {
    console.error('Error fetching elective requirements for curriculum:', error);
  }

  const course = curriculum.course;
  const totalTerms = course?.totalTerms || 8;

  const terms = [];
  for (let i = 1; i <= totalTerms; i++) {
    const termMappings = mappings.filter((m) => m.term === i);
    const subjectMap = new Map();

    for (const mapping of termMappings) {
      const sId = mapping.subject?.subjectId || mapping.subjectId;
      if (!sId) continue;

      const comp = mapping.subjectComponentMapping?.component;
      const componentItem = mapping.subjectComponentMappingId
        ? {
            curriculumSubjectTermMappingId: mapping.curriculumSubjectTermMappingId,
            subjectComponentMappingId: mapping.subjectComponentMappingId,
            componentId:
              comp?.id ||
              mapping.subjectComponentMapping?.subjectComponentId ||
              null,
            componentName: comp?.componentName || null,
            code: comp?.code || null,
            credit: mapping.credit,
          }
        : null;

      if (!subjectMap.has(sId)) {
        subjectMap.set(sId, {
          id: sId,
          subjectId: sId,
          curriculumSubjectTermMappingId: mapping.curriculumSubjectTermMappingId,
          code: mapping.subject?.subjectCode,
          name: mapping.subject?.subjectName,
          type: mapping.subject?.subjectType,
          category: mapping.subject?.subjectCategory,
          credit: mapping.credit,
          syllabus: 'Configured',
          curriculumCategoryId: mapping.curriculumCategoryId || null,
          curriculumCategory: mapping.curriculumCategory || null,
          subjectComponentMappingId: mapping.subjectComponentMappingId || null,
          component: comp
            ? {
                id: comp.id,
                componentName: comp.componentName,
                code: comp.code,
              }
            : null,
          components: componentItem ? [componentItem] : [],
          isElective: false,
        });
      } else {
        const existing = subjectMap.get(sId);
        if (componentItem) {
          existing.components.push(componentItem);
        }
      }
    }

    const termElectiveRequirements = formattedElectiveRequirements.filter(
      (r) => r.term === i,
    );

    for (const req of termElectiveRequirements) {
      for (const elCourse of req.courses || []) {
        const sId = elCourse.subjectId || elCourse.id;
        if (!sId) continue;

        if (!subjectMap.has(sId)) {
          const firstComp = elCourse.components?.[0] || null;
          subjectMap.set(sId, {
            id: sId,
            subjectId: sId,
            curriculumSubjectTermMappingId: null,
            code: elCourse.code,
            name: elCourse.name,
            type: elCourse.type,
            category: elCourse.category,
            credit: req.minCredits ?? null,
            syllabus: 'Configured',
            curriculumCategoryId: req.curriculumCategoryId || null,
            curriculumCategory: req.curriculumCategory || null,
            subjectComponentMappingId: firstComp?.subjectComponentMappingId || null,
            component: firstComp
              ? {
                  id: firstComp.componentId,
                  componentName: firstComp.componentName,
                  code: firstComp.code,
                }
              : null,
            components: elCourse.components || [],
            isElective: true,
            electiveRequirementId: req.id,
            electiveRequirementCode: req.requirementCode,
            electiveRequirementName: req.requirementName,
            electivePoolId: req.electivePoolId,
            electivePoolName: req.electivePool?.name || null,
          });
        } else {
          const existing = subjectMap.get(sId);
          existing.isElective = true;
          existing.electiveRequirementId = req.id;
          existing.electiveRequirementCode = req.requirementCode;
          existing.electiveRequirementName = req.requirementName;
          existing.electivePoolId = req.electivePoolId;
          existing.electivePoolName = req.electivePool?.name || null;
          if (!existing.curriculumCategoryId && req.curriculumCategoryId) {
            existing.curriculumCategoryId = req.curriculumCategoryId;
            existing.curriculumCategory = req.curriculumCategory;
          }
          if ((existing.credit === null || existing.credit === undefined) && req.minCredits) {
            existing.credit = req.minCredits;
          }
        }
      }
    }

    const courses = Array.from(subjectMap.values());

    terms.push({
      id: i,
      term_number: i,
      courses,
      electiveRequirements: termElectiveRequirements,
    });
  }

  return {
    ...curriculum.toJSON(),
    terms,
    electiveRequirements: formattedElectiveRequirements,
  };
}

export async function getBatches(curriculumId) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  const batchMappings = await curriculumRepository.findBatchMappingsByCurriculumId(curriculumId);

  const result = [];
  for (const mapping of batchMappings) {
    const m = mapping.toJSON();

    // Count students via batchId FK if available, fall back to legacy batchYear
    let studentCount = 0;
    if (m.batchId) {
      studentCount = await models.studentModel.count({
        where: { studyBatchId: m.batchId },
      });
    } else if (m.batch) {
      studentCount = await curriculumRepository.countStudentsForCourseBatch(
        curriculum.courseId,
        m.batch,
      );
    }

    // Include session info if batch association is loaded
    const batch = m.batch || null;

    result.push({
      ...m,
      studentCount,
      batch,
    });
  }

  return {
    curriculumId: Number(curriculumId),
    courseId: curriculum.courseId,
    publishStatus: curriculum.publishStatus,
    batches: result,
  };
}


export async function create(data) {
  const existing = await curriculumRepository.findByNameAndCourse(
    data.name,
    data.courseId,
  );
  if (existing) {
    httpError(
      'Curriculum with this name already exists for the selected programme',
      409,
    );
  }
  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_CREATE, async ({ transaction }) => {
    return await curriculumRepository.create(data, { transaction });
  });
}

export async function update(curriculumId, data) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  const updates = {};

  if (data.name !== undefined) {
    if (curriculum.publishStatus === 'published') {
      httpError('Cannot rename a published curriculum. Unpublish it first.', 400);
    }
    const duplicate = await curriculumRepository.findByNameAndCourse(
      data.name,
      curriculum.courseId,
      curriculumId,
    );
    if (duplicate) {
      httpError(
        'Curriculum with this name already exists for the selected programme',
        409,
      );
    }
    updates.name = data.name;
  }

  if (data.isActive !== undefined) {
    updates.isActive = data.isActive;
  }

  if (Object.keys(updates).length === 0) {
    httpError('No valid fields to update', 400);
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_UPDATE, async ({ transaction }) => {
    await curriculumRepository.update(curriculumId, updates, { transaction });
    return await curriculumRepository.findById(curriculumId, { transaction });
  });
}

export async function publish(curriculumId, publishStatus) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  if (curriculum.publishStatus === publishStatus) {
    httpError(`Curriculum is already ${publishStatus}`, 400);
  }

  if (publishStatus === 'published') {
    const subjectCount = await curriculumRepository.countSubjectTermMappings(
      curriculumId,
    );
    if (subjectCount === 0) {
      httpError(
        'Cannot publish curriculum without at least one subject mapped',
        400,
      );
    }
  }

  if (publishStatus === 'draft') {
    const batchCount = await curriculumRepository.countBatchMappings(curriculumId);
    if (batchCount > 0) {
      httpError(
        'Cannot unpublish curriculum while batches are mapped. Remove batch mappings first.',
        400,
      );
    }
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_PUBLISH_STATUS_CHANGE, async ({ transaction }) => {
    await curriculumRepository.update(curriculumId, { publishStatus }, { transaction });
    return await curriculumRepository.findById(curriculumId, { transaction });
  });
}

export async function remove(curriculumId) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  if (curriculum.publishStatus === 'published') {
    httpError('Cannot delete a published curriculum. Unpublish it first.', 400);
  }

  const batchCount = await curriculumRepository.countBatchMappings(curriculumId);
  if (batchCount > 0) {
    httpError(
      'Cannot delete curriculum while batches are mapped. Remove batch mappings first.',
      400,
    );
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_DELETE, async ({ transaction }) => {
    await curriculumRepository.deleteSubjectTermMappingsByCurriculumId(
      curriculumId,
      { transaction },
    );
    await curriculumRepository.remove(curriculumId, { transaction });
    return { curriculumId: Number(curriculumId), deleted: true };
  });
}

export async function getAvailableSubjects(curriculumId, query = {}) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  const mappedRows = await models.curriculumSubjectTermMappingModel.findAll({
    where: { curriculumId },
    attributes: ['subjectId', 'subjectComponentMappingId', 'term'],
  });

  const mappedScmIds = new Set();
  const scmTermMap = new Map();
  const mappedSubjectIdsWithoutComponent = new Set();

  for (const r of mappedRows) {
    if (r.subjectComponentMappingId) {
      mappedScmIds.add(r.subjectComponentMappingId);
      scmTermMap.set(r.subjectComponentMappingId, r.term);
    } else {
      mappedSubjectIdsWithoutComponent.add(r.subjectId);
    }
  }

  const where = { courseId: curriculum.courseId, isActive: true };
  if (query.search) {
    const s = `%${query.search.trim()}%`;
    where[Op.or] = [
      { subjectCode: { [Op.like]: s } },
      { subjectName: { [Op.like]: s } },
    ];
  }

  const subjects = await scoped(models.subjectModel).findAll({
    where,
    order: [['subjectCode', 'ASC']],
    attributes: [
      'subjectId',
      'subjectCode',
      'subjectName',
      'subjectType',
      'subjectCategory',
    ],
    include: [
      {
        model: models.subjectComponentMappingModel,
        as: 'subjectComponentMappings',
        attributes: ['id', 'subjectId', 'subjectComponentId'],
        include: [
          {
            model: models.subjectComponentModel,
            as: 'component',
            attributes: ['id', 'componentName', 'code'],
          },
        ],
        required: false,
      },
    ],
  });

  return subjects.map((subj) => {
    const json = subj.toJSON();
    const mappings = Array.isArray(json.subjectComponentMappings)
      ? json.subjectComponentMappings
      : [];

    const components = mappings.map((m) => {
      const isMapped = mappedScmIds.has(m.id);
      return {
        subjectComponentMappingId: m.id,
        componentId: m.component ? m.component.id : m.subjectComponentId,
        componentName: m.component ? m.component.componentName : null,
        code: m.component ? m.component.code : null,
        isMapped,
        mappedTerm: isMapped ? scmTermMap.get(m.id) : null,
      };
    });

    const isSubjectMappedWithoutComponent = mappedSubjectIdsWithoutComponent.has(json.subjectId);
    const hasUnmappedComponent = components.length > 0
      ? components.some((c) => !c.isMapped)
      : !isSubjectMappedWithoutComponent;

    delete json.subjectComponentMappings;

    return {
      ...json,
      isMapped: components.length > 0 ? !hasUnmappedComponent : isSubjectMappedWithoutComponent,
      hasAvailableComponents: hasUnmappedComponent,
      components,
    };
  });
}

function normalizeSubjectMappings(input) {
  let list = [];
  if (Array.isArray(input)) {
    list = input;
  } else if (input && Array.isArray(input.subjects)) {
    list = input.subjects;
  } else if (input && typeof input === 'object') {
    list = [input];
  }

  const flattened = [];
  for (const item of list) {
    if (!item) continue;
    const {
      subjectId,
      subjectComponentMappingId,
      subjectComponentMappingIds,
      curriculumCategoryId,
      term,
      termNumber,
      credit,
      credits,
    } = item;

    const resolvedTerm = term ?? termNumber;

    const componentIds =
      Array.isArray(subjectComponentMappingIds) && subjectComponentMappingIds.length > 0
        ? subjectComponentMappingIds
        : Array.isArray(subjectComponentMappingId) && subjectComponentMappingId.length > 0
        ? subjectComponentMappingId
        : null;

    if (componentIds) {
      for (const scmId of componentIds) {
        const itemCredit =
          credits && scmId != null && credits[scmId] !== undefined
            ? credits[scmId]
            : (credit ?? null);
        flattened.push({
          subjectId,
          subjectComponentMappingId: scmId,
          curriculumCategoryId: curriculumCategoryId ?? null,
          term: resolvedTerm,
          credit: itemCredit,
        });
      }
    } else {
      flattened.push({
        subjectId,
        subjectComponentMappingId:
          typeof subjectComponentMappingId === 'number' ? subjectComponentMappingId : null,
        curriculumCategoryId: curriculumCategoryId ?? null,
        term: resolvedTerm,
        credit: credit ?? null,
      });
    }
  }

  return flattened;
}

export async function mapSubjects(curriculumId, payload) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  const subjects = normalizeSubjectMappings(payload);

  if (!subjects.length) {
    httpError('At least one subject is required', 400);
  }

  // Duplicate check: Allow same subjectId if subjectComponentMappingId is different
  const requestKeys = subjects.map(
    (s) => `${s.subjectId}_${s.subjectComponentMappingId ?? 'none'}`
  );
  if (new Set(requestKeys).size !== requestKeys.length) {
    httpError('Duplicate subject component mappings are not allowed in the same request', 400);
  }

  const terms = subjects.map((s) => s.term ?? s.termNumber);
  if (terms.some((t) => t == null || t < 1)) {
    httpError('Valid term is required for each subject', 400);
  }

  const totalTerms = curriculum.course?.totalTerms;
  if (totalTerms) {
    for (const term of terms) {
      if (term > totalTerms) {
        httpError(
          `Term ${term} exceeds programme total terms (${totalTerms})`,
          400,
        );
      }
    }
  }

  // Check if any subject + component mapping is already mapped to this curriculum
  const existingConditions = subjects.map((s) => ({
    subjectId: s.subjectId,
    subjectComponentMappingId: s.subjectComponentMappingId ?? null,
  }));

  const existingMappings = await models.curriculumSubjectTermMappingModel.findAll({
    where: {
      curriculumId,
      [Op.or]: existingConditions,
    },
    attributes: ['subjectId', 'subjectComponentMappingId'],
  });
  if (existingMappings.length > 0) {
    httpError('One or more subject component mappings are already mapped to this curriculum', 409);
  }

  const uniqueSubjectIds = [...new Set(subjects.map((s) => s.subjectId))];
  const subjectRecords = await scoped(models.subjectModel).findAll({
    where: { subjectId: { [Op.in]: uniqueSubjectIds } },
    attributes: ['subjectId', 'subjectCode', 'courseId'],
  });

  if (subjectRecords.length !== uniqueSubjectIds.length) {
    httpError('One or more subjects were not found', 404);
  }

  const invalidSubjects = subjectRecords.filter(
    (s) => s.courseId !== curriculum.courseId,
  );
  if (invalidSubjects.length > 0) {
    const codes = invalidSubjects.map((s) => s.subjectCode).join(', ');
    httpError(
      `Subjects must belong to the curriculum programme. Invalid: ${codes}`,
      400,
    );
  }

  // Validate subjectComponentMappingId belongs to subjectId
  const scmIds = subjects
    .map((s) => s.subjectComponentMappingId)
    .filter((id) => id != null);

  if (scmIds.length > 0) {
    const scmMappings = await models.subjectComponentMappingModel.findAll({
      where: { id: { [Op.in]: scmIds } },
      attributes: ['id', 'subjectId'],
    });
    const scmMap = new Map(scmMappings.map((m) => [m.id, m.subjectId]));

    for (const s of subjects) {
      if (s.subjectComponentMappingId != null) {
        if (!scmMap.has(s.subjectComponentMappingId)) {
          httpError(`Subject component mapping id ${s.subjectComponentMappingId} not found`, 404);
        }
        if (scmMap.get(s.subjectComponentMappingId) !== s.subjectId) {
          httpError(
            `Subject component mapping id ${s.subjectComponentMappingId} does not belong to subject ${s.subjectId}`,
            400,
          );
        }
      }
    }
  }

  // Validate curriculumCategoryId exists if provided
  const categoryIds = subjects
    .map((s) => s.curriculumCategoryId)
    .filter((id) => id != null);

  if (categoryIds.length > 0) {
    const categories = await models.curriculumCategoryModel.findAll({
      where: { id: { [Op.in]: categoryIds } },
      attributes: ['id'],
    });
    const catSet = new Set(categories.map((c) => c.id));
    for (const s of subjects) {
      if (s.curriculumCategoryId != null && !catSet.has(s.curriculumCategoryId)) {
        httpError(`Curriculum category with id ${s.curriculumCategoryId} not found`, 404);
      }
    }
  }

  const mappings = subjects.map((s) => ({
    curriculumId,
    subjectId: s.subjectId,
    subjectComponentMappingId: s.subjectComponentMappingId ?? null,
    curriculumCategoryId: s.curriculumCategoryId ?? null,
    term: s.term ?? s.termNumber,
    credit: s.credit,
  }));

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_SUBJECT_MAP, async ({ transaction }) => {
    return await models.curriculumSubjectTermMappingModel.bulkCreate(mappings, {
      transaction,
      individualHooks: true,
    });
  });
}

export async function updateSubjectTermMapping(
  curriculumSubjectTermMappingId,
  data,
) {
  const mapping = await curriculumRepository.findSubjectTermMappingById(
    curriculumSubjectTermMappingId,
  );
  if (!mapping) {
    httpError('Curriculum subject mapping not found', 404);
  }

  const curriculum = await curriculumRepository.findById(mapping.curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  if (data.term !== undefined && curriculum.course?.totalTerms) {
    if (data.term > curriculum.course.totalTerms) {
      httpError(
        `Term ${data.term} exceeds programme total terms (${curriculum.course.totalTerms})`,
        400,
      );
    }
  }

  if (data.subjectComponentMappingId !== undefined && data.subjectComponentMappingId !== null) {
    const scm = await models.subjectComponentMappingModel.findByPk(data.subjectComponentMappingId);
    if (!scm) {
      httpError(`Subject component mapping id ${data.subjectComponentMappingId} not found`, 404);
    }
    if (scm.subjectId !== mapping.subjectId) {
      httpError(
        `Subject component mapping id ${data.subjectComponentMappingId} does not belong to subject ${mapping.subjectId}`,
        400,
      );
    }
  }

  if (data.curriculumCategoryId !== undefined && data.curriculumCategoryId !== null) {
    const cat = await models.curriculumCategoryModel.findByPk(data.curriculumCategoryId);
    if (!cat) {
      httpError(`Curriculum category with id ${data.curriculumCategoryId} not found`, 404);
    }
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_SUBJECT_MAPPING_UPDATE, async ({ transaction }) => {
    return await curriculumRepository.updateSubjectTermMapping(
      curriculumSubjectTermMappingId,
      data,
      { transaction },
    );
  });
}

export async function unmapSubject(curriculumSubjectTermMappingId) {
  const mapping = await curriculumRepository.findSubjectTermMappingById(
    curriculumSubjectTermMappingId,
  );
  if (!mapping) {
    httpError('Curriculum subject mapping not found', 404);
  }

  const curriculum = await curriculumRepository.findById(mapping.curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_SUBJECT_UNMAP, async ({ transaction }) => {
    await curriculumRepository.deleteSubjectTermMapping(
      curriculumSubjectTermMappingId,
      { transaction },
    );

    return {
      curriculumSubjectTermMappingId: Number(curriculumSubjectTermMappingId),
      curriculumId: mapping.curriculumId,
      deleted: true,
    };
  });
}

/**
 * Map a curriculum to a published batch (batch).
 *
 * @param {number} curriculumId
 * @param {number} batchId - FK to batch
 * @param {number} userId
 */
export async function mapBatch(curriculumId, batchId, userId) {
  const curriculum = await curriculumRepository.findById(curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  if (curriculum.publishStatus !== 'published') {
    httpError('Only published curriculums can be mapped to a batch', 400);
  }

  if (!curriculum.isActive) {
    httpError('Cannot map batch to an inactive curriculum', 400);
  }

  if (!batchId) {
    httpError('batchId is required', 400);
  }

  // Validate the target batch exists and is published
  const batch = await models.batchModel.findByPk(
    Number(batchId),
    {
      attributes: ['batchId', 'batch', 'status'],
      include: [
        {
          model: models.sessionModel,
          as: 'session',
          required: true,
          where: buildScope(models.sessionModel),
          attributes: ['sessionId', 'courseId'],
          include: [
            {
              model: models.courseModel,
              as: 'course',
              required: true,
              where: buildScope(models.courseModel),
              attributes: ['courseId'],
            },
          ],
        },
      ],
    },
  );
  if (!batch) {
    httpError(`Batch (ID ${batchId}) not found`, 404);
  }
  if (batch.status !== 'published') {
    httpError('Only published batches can be mapped to a curriculum', 400);
  }

  // Uniqueness check handled by model beforeCreate hook (validateSingleCurriculumPerBatchAndProgramme)
  // but we also do a quick service-level check for a clearer error message
  const siblingCurriculums = await scoped(models.curriculumModel).findAll({
    where: { courseId: curriculum.courseId },
    attributes: ['curriculumId', 'name'],
  });
  const siblingCurriculumIds = siblingCurriculums.map((c) => c.curriculumId);

  const existingMapping = await models.curriculumBatchMappingModel.findOne({
    where: {
      batchId: Number(batchId),
      curriculumId: { [Op.in]: siblingCurriculumIds },
    },
    include: [
      {
        model: models.curriculumModel,
        as: 'curriculum',
        attributes: ['curriculumId', 'name'],
      },
    ],
  });

  if (existingMapping) {
    const mappedName =
      existingMapping.curriculum?.name || `ID ${existingMapping.curriculumId}`;
    httpError(
      `Curriculum '${mappedName}' is already mapped to this batch for this programme. Only one curriculum per programme can be mapped to a batch.`,
      409,
    );
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_BATCH_MAP, async ({ transaction }) => {
    return await models.curriculumBatchMappingModel.create({
      curriculumId,
      batchId: Number(batchId),
      createdBy: userId,
    }, { transaction });
  });
}

export async function unmapBatch(curriculumBatchMappingId) {
  const mapping = await curriculumRepository.findBatchMappingById(
    curriculumBatchMappingId,
  );
  if (!mapping) {
    httpError('Batch mapping not found', 404);
  }

  const curriculum = await curriculumRepository.findById(mapping.curriculumId);
  if (!curriculum) {
    httpError('Curriculum not found', 404);
  }

  // Count students — use batchId FK if available, fall back to legacy batchYear
  let studentCount = 0;
  if (mapping.batchId) {
    studentCount = await models.studentModel.count({
      where: {
        [Op.or]: [{ batchId: mapping.batchId }, { studyBatchId: mapping.batchId }],
      },
    });
  } else if (mapping.batch) {
    studentCount = await curriculumRepository.countStudentsForCourseBatch(
      curriculum.courseId,
      mapping.batch,
    );
  }

  if (studentCount > 0) {
    httpError(
      `Cannot unmap this batch: ${studentCount} student(s) are enrolled. Remove student enrollments first.`,
      400,
    );
  }

  return await withAuditEvent(AUDIT_EVENTS.CURRICULUM_BATCH_UNMAP, async ({ transaction }) => {
    await curriculumRepository.deleteBatchMapping(curriculumBatchMappingId, {
      transaction,
    });
    return {
      curriculumBatchMappingId: Number(curriculumBatchMappingId),
      curriculumId: mapping.curriculumId,
      batchId: mapping.batchId,
      deleted: true,
    };
  });
}

