import { Op, fn, col } from 'sequelize';
import { scoped } from '../../../utility/scoped.js';
import * as model from '../../../models/index.js';

const curriculumAttributes = [
  'curriculumId',
  'name',
  'courseId',
  'universityId',
  'instituteId',
  'publishStatus',
  'isActive',
  'createdAt',
  'updatedAt',
  'createdBy',
];

const courseAttributes = [
  'courseId',
  'courseName',
  'courseCode',
  'totalTerms',
  'departmentId',
];

const batchMappingAttributes = [
  'curriculumBatchMappingId',
  'curriculumId',
  'batchId',
];

export async function findConfiguredTermsByCurriculumIds(curriculumIds) {
  const configuredTermsMap = new Map();
  if (!curriculumIds.length) {
    return configuredTermsMap;
  }

  const termRows = await model.curriculumSubjectTermMappingModel.findAll({
    attributes: [
      'curriculumId',
      [fn('COUNT', fn('DISTINCT', col('term'))), 'configuredTerms'],
    ],
    where: { curriculumId: { [Op.in]: curriculumIds } },
    group: ['curriculumId'],
    raw: true,
  });

  for (const row of termRows) {
    configuredTermsMap.set(
      Number(row.curriculumId),
      Number(row.configuredTerms) || 0,
    );
  }

  return configuredTermsMap;
}

export async function findAll(filters = {}) {
  const curriculums = await scoped(model.curriculumModel).findAll({
    where: filters,
    attributes: curriculumAttributes,
    include: [
      {
        model: model.courseModel,
        as: 'course',
        attributes: [...courseAttributes, 'termType'],
      },
      {
        model: model.curriculumBatchMappingModel,
        as: 'batchMappings',
        attributes: batchMappingAttributes,
        required: false,
        include: [
          {
            model: model.batchModel,
            as: 'batch',
            attributes: ['batch']
          }
        ]
      },
    ],
    order: [['createdAt', 'DESC']],
  });

  const courseIds = [];
  const batchYears = [];
  const curriculumIds = [];
  for (const curriculum of curriculums) {
    curriculumIds.push(Number(curriculum.curriculumId));
    for (const mapping of curriculum.batchMappings) {
      courseIds.push(Number(curriculum.courseId));
      batchYears.push(Number(mapping.batch?.batch || 0));
    }
  }

  const countMap = new Map();
  if (courseIds.length > 0) {
    const countRows = await scoped(model.studentModel, {
      scopeConfig: { academicYear: false },
    }).findAll({
      attributes: [
        'courseId',
        'batchYear',
        [fn('COUNT', fn('DISTINCT', col('student_id'))), 'studentCount'],
      ],
      where: {
        courseId: { [Op.in]: courseIds },
        batchYear: { [Op.in]: batchYears },
      },
      group: ['courseId', 'batchYear'],
      raw: true,
    });

    for (const row of countRows) {
      countMap.set(
        `${Number(row.courseId)}_${Number(row.batchYear)}`,
        Number(row.studentCount) || 0,
      );
    }
  }

  const configuredTermsMap =
    await findConfiguredTermsByCurriculumIds(curriculumIds);

  for (const curriculum of curriculums) {
    for (const mapping of curriculum.batchMappings) {
      const key = `${Number(curriculum.courseId)}_${Number(mapping.batch?.batch || 0)}`;
      const batchStudentCount = countMap.get(key) || 0;
      mapping.setDataValue('studentCount', batchStudentCount);
    }

    const configuredTerms =
      configuredTermsMap.get(Number(curriculum.curriculumId)) || 0;
    curriculum.setDataValue('configuredTerms', configuredTerms);
  }

  return curriculums;
}

export async function findById(id) {
  return scoped(model.curriculumModel).findByPk(id, {
    attributes: curriculumAttributes,
    include: [
      {
        model: model.courseModel,
        as: 'course',
        attributes: courseAttributes,
      },
    ],
  });
}

export async function create(data, options = {}) {
  return scoped(model.curriculumModel).create(data, options);
}

export async function update(id, data, options = {}) {
  return scoped(model.curriculumModel).update(data, {
    where: { curriculumId: id },
    individualHooks: true,
    ...options,
  });
}

export async function remove(id, options = {}) {
  return scoped(model.curriculumModel).destroy({
    where: { curriculumId: id },
    individualHooks: true,
    ...options,
  });
}

export async function findByNameAndCourse(name, courseId, excludeCurriculumId = null) {
  const where = { name, courseId };
  if (excludeCurriculumId) {
    where.curriculumId = { [Op.ne]: excludeCurriculumId };
  }
  return scoped(model.curriculumModel).findOne({
    where,
    attributes: curriculumAttributes,
  });
}

const subjectTermMappingAttributes = [
  'curriculumSubjectTermMappingId',
  'curriculumId',
  'subjectId',
  'subjectComponentMappingId',
  'curriculumCategoryId',
  'term',
  'credit',
  'createdAt',
  'updatedAt',
  'createdBy',
];

export async function findSubjectTermMappingsByCurriculumId(curriculumId) {
  return model.curriculumSubjectTermMappingModel.findAll({
    where: { curriculumId },
    attributes: subjectTermMappingAttributes,
    include: [
      {
        model: model.subjectModel,
        as: 'subject',
        attributes: [
          'subjectId',
          'subjectCode',
          'subjectName',
          'subjectType',
          'subjectCategory',
        ],
      },
      {
        model: model.subjectComponentMappingModel,
        as: 'subjectComponentMapping',
        attributes: ['id', 'subjectId', 'subjectComponentId'],
        include: [
          {
            model: model.subjectComponentModel,
            as: 'component',
            attributes: ['id', 'componentName', 'code'],
          },
        ],
        required: false,
      },
      {
        model: model.curriculumCategoryModel,
        as: 'curriculumCategory',
        attributes: ['id', 'categoryName', 'code'],
        required: false,
      },
    ],
    order: [
      ['term', 'ASC'],
      ['curriculumSubjectTermMappingId', 'ASC'],
    ],
  });
}

export async function countSubjectTermMappings(curriculumId, options = {}) {
  return model.curriculumSubjectTermMappingModel.count({
    where: { curriculumId },
    ...options,
  });
}

export async function findSubjectTermMappingById(curriculumSubjectTermMappingId) {
  return model.curriculumSubjectTermMappingModel.findByPk(
    curriculumSubjectTermMappingId,
    {
      attributes: subjectTermMappingAttributes,
      include: [
        {
          model: model.subjectModel,
          as: 'subject',
          attributes: [
            'subjectId',
            'subjectCode',
            'subjectName',
            'subjectType',
            'subjectCategory',
          ],
        },
        {
          model: model.subjectComponentMappingModel,
          as: 'subjectComponentMapping',
          attributes: ['id', 'subjectId', 'subjectComponentId'],
          include: [
            {
              model: model.subjectComponentModel,
              as: 'component',
              attributes: ['id', 'componentName', 'code'],
            },
          ],
          required: false,
        },
      {
        model: model.curriculumCategoryModel,
        as: 'curriculumCategory',
        attributes: ['id', 'categoryName', 'code'],
        required: false,
      },
      ],
    },
  );
}

export async function updateSubjectTermMapping(
  curriculumSubjectTermMappingId,
  data,
  options = {},
) {
  await model.curriculumSubjectTermMappingModel.update(data, {
    where: { curriculumSubjectTermMappingId },
    individualHooks: true,
    ...options,
  });

  return findSubjectTermMappingById(curriculumSubjectTermMappingId);
}

export async function deleteSubjectTermMapping(
  curriculumSubjectTermMappingId,
  options = {},
) {
  return model.curriculumSubjectTermMappingModel.destroy({
    where: { curriculumSubjectTermMappingId },
    individualHooks: true,
    ...options,
  });
}

export async function deleteSubjectTermMappingsByCurriculumId(
  curriculumId,
  options = {},
) {
  return model.curriculumSubjectTermMappingModel.destroy({
    where: { curriculumId },
    individualHooks: true,
    ...options,
  });
}

const termMappingAttributes = [
  'curriculumBatchTermMappingId',
  'curriculumBatchMappingId',
  'term',
  'yearNumber',
  'year',
];

export async function findBatchMappingsByCurriculumId(curriculumId) {
  return model.curriculumBatchMappingModel.findAll({
    where: { curriculumId },
    attributes: batchMappingAttributes,
    include: [
      {
        model: model.batchModel,
        as: 'batch',
        attributes: ['batchId', 'batch', 'status', 'sessionId'],
        include: [
          {
            model: model.sessionModel,
            as: 'session',
            attributes: ['sessionId', 'sessionName'],
            paranoid: false,
          }
        ]
      }
    ],
    order: [[{ model: model.batchModel, as: 'batch' }, 'batch', 'ASC']],
  });
}

export async function countBatchMappings(curriculumId, options = {}) {
  return model.curriculumBatchMappingModel.count({
    where: { curriculumId },
    ...options,
  });
}

export async function findBatchMappingById(curriculumBatchMappingId) {
  return model.curriculumBatchMappingModel.findByPk(curriculumBatchMappingId, {
    attributes: [...batchMappingAttributes, 'createdAt', 'createdBy'],
    include: [
      {
        model: model.curriculumModel,
        as: 'curriculum',
        attributes: curriculumAttributes,
      },
      {
        model: model.curriculumBatchTermMappingModel,
        as: 'termMappings',
        attributes: termMappingAttributes,
        required: false,
      },
    ],
  });
}

export async function deleteBatchMapping(curriculumBatchMappingId, options = {}) {
  const mapping = await model.curriculumBatchMappingModel.findByPk(
    curriculumBatchMappingId,
    {
      attributes: ['curriculumBatchMappingId'],
      transaction: options.transaction,
    },
  );
  if (!mapping) return 0;
  await mapping.destroy({ transaction: options.transaction });
  return 1;
}

export async function countStudentsForCourseBatch(courseId, batch, options = {}) {
  return scoped(model.studentModel, {
    scopeConfig: { academicYear: false },
  }).count({
    where: {
      courseId,
      batchYear: batch,
    },
    ...options,
  });
}

export async function findProgrammeBatchOverview() {
  const curriculums = await scoped(model.curriculumModel).findAll({
    attributes: curriculumAttributes,
    include: [
      {
        model: model.courseModel,
        as: 'course',
        attributes: [...courseAttributes, 'termType'],
        required: true,
      },
      {
        model: model.curriculumBatchMappingModel,
        as: 'batchMappings',
        attributes: batchMappingAttributes,
        required: true,
        include: [
          {
            model: model.batchModel,
            as: 'batch',
            attributes: ['batch']
          }
        ]
      },
    ],
    order: [
      [{ model: model.courseModel, as: 'course' }, 'courseName', 'ASC'],
      [{ model: model.curriculumBatchMappingModel, as: 'batchMappings' }, { model: model.batchModel, as: 'batch' }, 'batch', 'DESC'],
    ],
  });

  const courseIds = [];
  const batchYears = [];
  const curriculumIds = [];
  for (const curriculum of curriculums) {
    curriculumIds.push(Number(curriculum.curriculumId));
    for (const mapping of curriculum.batchMappings) {
      courseIds.push(Number(curriculum.courseId));
      batchYears.push(Number(mapping.batch?.batch || 0));
    }
  }

  const studentCountMap = new Map();
  if (courseIds.length > 0) {
    const countRows = await scoped(model.studentModel, {
      scopeConfig: { academicYear: false },
    }).findAll({
      attributes: [
        'courseId',
        'batchYear',
        [fn('COUNT', fn('DISTINCT', col('student_id'))), 'studentCount'],
      ],
      where: {
        courseId: { [Op.in]: courseIds },
        batchYear: { [Op.in]: batchYears },
      },
      group: ['courseId', 'batchYear'],
      raw: true,
    });

    for (const row of countRows) {
      studentCountMap.set(
        `${Number(row.courseId)}_${Number(row.batchYear)}`,
        Number(row.studentCount) || 0,
      );
    }
  }

  const configuredTermsMap =
    await findConfiguredTermsByCurriculumIds(curriculumIds);

  return { curriculums, studentCountMap, configuredTermsMap };
}
