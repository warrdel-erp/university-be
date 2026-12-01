import * as model from '../../../models/index.js';
import { Op, fn, col } from 'sequelize';
import { getTenantStore } from '../../../utility/requestContext.js';
import { buildScope, scoped } from '../../../utility/scoped.js';
import { classSectionTermsInclude } from '../../../utility/classSectionIncludes.js';
import { buildCourseTermOptions } from '../../../utility/courseTerms.js';

function omitAcademicYearScope(scopeWhere = {}) {
  const { academicYearId, ...rest } = scopeWhere;
  return rest;
}

export async function getCourseByCourseId(courseId) {
  try {
    const scopeWhere = buildScope(model.courseModel);
    const where = omitAcademicYearScope(scopeWhere);
    where.courseId = courseId;
    return await model.courseModel.findOne({
      attributes: ['courseId', 'courseName', 'courseCode', 'universityId', 'instituteId', 'courseDuration', 'isActive', 'termType', 'totalTerms'],
      where,
    });
  } catch (error) {
    console.error('Error in getting course details:', error);
    throw error;
  }
}

export async function updateCourseById(courseId, data, options = {}) {
  try {
    const existing = await scoped(model.courseModel).findOne({
      where: { courseId },
      attributes: ['courseId'],
      transaction: options.transaction,
    });
    if (!existing) {
      return null;
    }

    await scoped(model.courseModel).update(data, {
      where: { courseId },
      individualHooks: true,
      transaction: options.transaction,
    });

    return scoped(model.courseModel).findOne({
      where: { courseId },
      attributes: { exclude: ['createdAt', 'updatedAt', 'deletedAt'] },
      transaction: options.transaction,
    });
  } catch (error) {
    console.error(`Error updating course ${courseId}:`, error);
    throw error;
  }
}

export async function addBulkCourse(courseData, options = {}) {
  try {
    return await scoped(model.courseModel).bulkCreate(courseData, {
      individualHooks: true,
      transaction: options.transaction,
    });
  } catch (error) {
    console.error('Error in add course bulk:', error);
    throw error;
  }
}

export async function changeCourseStatuss(courseId, status, options = {}) {
  try {
    const existing = await scoped(model.courseModel).findOne({
      where: { courseId },
      attributes: ['courseId'],
      transaction: options.transaction,
    });
    if (!existing) {
      return [0];
    }

    return await scoped(model.courseModel).update(status, {
      where: { courseId },
      individualHooks: true,
      transaction: options.transaction,
    });
  } catch (error) {
    console.error(`Error change coursse status ${courseId}:`, error);
    throw error;
  }
}

export async function assertCourseIsActive(courseId, action = 'perform this action') {
  const course = await scoped(model.courseModel).findOne({
    where: { courseId },
    attributes: ['courseId', 'isActive', 'courseName'],
  });

  if (!course) {
    throw new Error('Course not found');
  }

  if (!course.isActive) {
    const label = course.courseName ? `"${course.courseName}"` : `ID ${courseId}`;
    throw new Error(`Course ${label} is inactive and cannot ${action}`);
  }

  return course;
}

export async function getCourseByAcedmicId(academicYearId) {
  try {
    return await scoped(model.courseModel).findAll({
      attributes: { exclude: ['createdAt', 'updatedAt', 'deletedAt', 'createdBy', 'updatedBy'] },
      where: { academicYearId },
    });
  } catch (error) {
    console.error('Error in getting course details By Acedmic Year:', error);
    throw error;
  }
}

export async function getAllCourseByInstituteId(instituteId) {
  try {
    const store = getTenantStore();
    if (!store?.universityId) {
      throw new Error('University scope required');
    }

    return await scoped(model.courseModel).findAll({
      where: {
        instituteId,
        universityId: store.universityId,
      },
      attributes: { exclude: ['createdAt', 'updatedAt', 'deletedAt', 'createdBy', 'updatedBy'] },
      order: [['courseName', 'ASC']],
    });
  } catch (error) {
    console.error('Error in getting course details By InstituteI:', error);
    throw error;
  }
}

export async function getCourseByName(courseName) {
  try {
    return await scoped(model.courseModel).findOne({
      attributes: ['courseId'],
      where: {
        courseName: {
          [Op.like]: `%${courseName}%`,
        },
      },
    });
  } catch (error) {
    console.error('Error in getting course details By Course Name:', error);
    throw error;
  }
}

export async function getClassByName(className, Section) {
  try {
    const parsedYear = Number(className);
    const where = Number.isInteger(parsedYear) && parsedYear > 0
      ? { year: parsedYear }
      : {};

    const results = await scoped(model.classSectionModel).findAll({
      where,
    });

    if (results.length === 0) {
      throw new Error('No class sections found for the given class name');
    }

    const matchedClassSectionsIds = [];

    for (const classSection of results) {
      if (classSection.section === Section) {
        matchedClassSectionsIds.push({
          classSectionsId: classSection.classSectionsId,
        });
      }
    }

    return matchedClassSectionsIds;
  } catch (error) {
    console.error('Error in getting course details by class name:', error);
    throw error;
  }
}

export async function getStudentBySectionId(classSectionId) {
  try {
    return await scoped(model.studentModel).findAll({
      attributes: ['studentId', 'scholarNumber', 'email', 'phoneNumber'],
      include: [
        {
          model: model.classSectionTermModel,
          as: 'studentClassSectionTerm',
          attributes: ['classSectionTermId', 'term', 'classSectionsId'],
          required: true,
          where: { classSectionsId: Number(classSectionId) },
        },
      ],
    });
  } catch (error) {
    console.error('Error in getting student by SectionId:', error);
    throw error;
  }
}

export async function getEmployeeByuserId(userId) {
  try {
    return await scoped(model.employeeModel).findAll({
      attributes: ['employeeName'],
      include: [
        {
          model: model.employeeAddressModel,
          as: 'address',
          attributes: ['mobileNumber', 'personal_email'],
        },
        {
          model: model.employeeOfficeModel,
          as: 'office',
          attributes: ['officialEmailId', 'officialMobileNumber'],
          required: false,
        },
      ],
      where: { userId },
    });
  } catch (error) {
    console.error('Error in getting employee details:', error);
    throw error;
  }
}

export async function getAllCourses({ campusId } = {}) {
  try {
    const instituteScope = buildScope(model.instituteModel);

    return await scoped(model.courseModel).findAll({
      include: [
        {
          model: model.instituteModel,
          as: 'instituted',
          attributes: ['instituteId', 'instituteName', 'instituteCode', 'campusId'],
          where: { ...instituteScope, ...(campusId && { campusId }) },
          required: true,
        },
        {
          model: model.affiliatedIniversityModel,
          as: 'affiliated',
          attributes: ['affiliatedUniversityId', 'affiliatedUniversityName'],
          required: false,
        },
        {
          model: model.employeeCodeMasterType,
          as: 'courseLevelCourses',
          attributes: ['employeeCodeMasterTypeId', 'code', 'description'],
          required: false,
        },
        {
          model: model.sessionModel,
          as: 'sessions',
          attributes: ['sessionId', 'sessionName', 'academicYearId'],
          where: buildScope(model.sessionModel),
          required: false,
        },
        {
          model: model.sessionCouseMappingModel,
          as: 'sessionCourseMappings',
          required: false,
          include: [
            {
              model: model.sessionModel,
              as: 'session',
              attributes: ['sessionId', 'sessionName', 'academicYearId'],
              required: false,
            },
          ],
        },
      ],
    });
  } catch (error) {
    console.error('Error in Course Repository (getAllCourses):', error);
    throw error;
  }
}

export async function getCourseWithSessionsData(courseId) {
  try {
    const classSectionScope = buildScope(model.classSectionModel);

    const course = await scoped(model.courseModel).findOne({
      where: { courseId },
      include: [
        {
          model: model.sessionModel,
          as: 'sessions',
          attributes: ['sessionId', 'sessionName', 'academicYearId', 'courseId'],
          where: buildScope(model.sessionModel),
          required: false,
          include: [
            {
              model: model.classSectionModel,
              as: 'classSession',
              attributes: ['classSectionsId', 'section'],
              required: false,
              where: { courseId, ...classSectionScope },
              include: [classSectionTermsInclude()],
            },
          ],
        },
      ],
    });
    if (!course) return null;

    const coursePayload = course.get({ plain: true });

    // Deduplicate sessions if any
    const dedupedSessions = [];
    const seenSessionIds = new Set();
    for (const session of coursePayload.sessions || []) {
      if (session.sessionId != null && !seenSessionIds.has(session.sessionId)) {
        seenSessionIds.add(session.sessionId);
        dedupedSessions.push(session);
      }
    }
    coursePayload.sessions = dedupedSessions;

    // Synthesize sessionCourseMappings array for backwards compatibility with existing consumers
    coursePayload.sessionCourseMappings = coursePayload.sessions.map((session) => ({
      sessionCourseMappingId: session.sessionId,
      courseId: coursePayload.courseId,
      sessionId: session.sessionId,
      session,
    }));

    const totalTerms = coursePayload.totalTerms || 0;
    const termTypePrefix = `${coursePayload.termType ?? ''} `;

    for (const session of coursePayload.sessions) {
      const termNumbersHavingClasses = new Set();
      for (const classSectionRow of session.classSession || []) {
        for (const termRow of classSectionRow.classSectionTerms || []) {
          if (termRow.term) {
            termNumbersHavingClasses.add(termRow.term);
          }
        }
      }
      session.missingTerms = Array.from({ length: totalTerms }, (_, index) => index + 1)
        .filter((termNumber) => !termNumbersHavingClasses.has(termNumber))
        .map((termNumber) => termTypePrefix + termNumber);

      const dedupedClassSectionIds = new Set();
      session.classSession = (session.classSession || [])
        .filter(
          (classSectionRow) =>
            classSectionRow?.classSectionsId &&
            !dedupedClassSectionIds.has(classSectionRow.classSectionsId) &&
            dedupedClassSectionIds.add(classSectionRow.classSectionsId)
        )
        .map((classSectionRow) => ({
          classSectionsId: classSectionRow.classSectionsId,
          section: classSectionRow.section,
        }));
    }

    return coursePayload;
  } catch (error) {
    console.error('Error in Course Repository (getCourseWithSessionsData):', error);
    throw error;
  }
}

export async function findTermsWithClassSectionsByBatchId(batchId, filters = {}) {
  const classSectionWhere = {
    ...buildScope(model.classSectionModel),
  };

  const termInclude = classSectionTermsInclude({
    term: filters.term,
    required: filters.term != null,
  });

  return model.batchModel.findByPk(Number(batchId), {
    attributes: ['batchId', 'sessionId', 'batch', 'status', 'intakeCapacity'],
    include: [
      {
        model: model.sessionModel,
        as: 'session',
        attributes: ['sessionId', 'sessionName', 'academicYearId', 'courseId'],
        required: true,
        where: buildScope(model.sessionModel),
        include: [
          {
            model: model.courseModel,
            as: 'course',
            attributes: [
              'courseId',
              'courseName',
              'courseCode',
              'courseDuration',
              'totalTerms',
              'termType',
              'universityId',
              'instituteId',
              'isActive',
            ],
            required: true,
            where: buildScope(model.courseModel),
          },
        ],
      },
      {
        model: model.academicRegulationCourseMappingModel,
        as: 'regulationBatchMappings',
        attributes: [
          'academicRegulationCourseMappingId',
          'academicRegulationId',
          'batchId',
        ],
        required: false,
        where: buildScope(model.academicRegulationCourseMappingModel),
        include: [
          {
            model: model.academicRegulationModel,
            as: 'academicRegulation',
            attributes: [
              'academicRegulationId',
              'regulationCode',
              'regulationName',
              'description',
              'academicYearRange',
              'applicableBatch',
              'effectiveFrom',
              'effectiveUntil',
              'gradingSchemeId',
              'status',
              'isActive',
            ],
            required: true,
          },
        ],
      },
      {
        model: model.classSectionModel,
        as: 'classSections',
        attributes: [
          'classSectionsId',
          'section',
          'expectedCapacity',
          'year',
          'activeYear',
          'batchId',
          'courseId',
          'sessionId',
        ],
        required: false,
        where: classSectionWhere,
        include: [termInclude],
      },
      {
        model: model.curriculumBatchMappingModel,
        as: 'curriculumMappings',
        attributes: ['curriculumBatchMappingId', 'curriculumId', 'batchId'],
        required: false,
        include: [
          {
            model: model.curriculumModel,
            as: 'curriculum',
            attributes: [
              'curriculumId',
              'name',
              'courseId',
              'publishStatus',
              'isActive',
            ],
            required: true,
            where: {
              ...buildScope(model.curriculumModel),
              isActive: true,
            },
            include: [
              {
                model: model.curriculumSubjectTermMappingModel,
                as: 'subjectTermMappings',
                attributes: ['curriculumSubjectTermMappingId', 'term'],
                required: false,
              },
            ],
          },
        ],
      },
    ],
  });
}

export async function getClassSectionsByCourseAndSession(courseId, sessionId, filters = {}) {
  try {
    const where = {
      courseId: Number(courseId),
      sessionId: Number(sessionId),
    };
    if (filters.batchId != null) {
      where.batchId = Number(filters.batchId);
    }
    if (filters.year != null) {
      where.year = Number(filters.year);
    }

    return await scoped(model.classSectionModel).findAll({
      where,
      attributes: [
        'classSectionsId',
        'section',
        'expectedCapacity',
        'year',
        'activeYear',
        'batchId',
        'courseId',
        'sessionId',
      ],
      include: [
        classSectionTermsInclude({
          term: filters.term,
          required: filters.term != null,
        }),
      ],
      order: [['year', 'ASC'], ['section', 'ASC']],
    });
  } catch (error) {
    console.error('Error in Course Repository (getClassSectionsByCourseAndSession):', error);
    throw error;
  }
}

export async function getSessionSummaryById(sessionId) {
  try {
    const scopeWhere = buildScope(model.sessionModel);
    const where = omitAcademicYearScope(scopeWhere);
    where.sessionId = sessionId;
    return await model.sessionModel.findOne({
      where,
      attributes: ['sessionId', 'sessionName', 'academicYearId', 'courseId'],
      raw: true,
    });
  } catch (error) {
    console.error('Error in Course Repository (getSessionSummaryById):', error);
    throw error;
  }
}

export async function getSessionBatchesMapping(sessionId) {
  try {
    const rows = await model.batchModel.findAll({
      where: { sessionId: Number(sessionId) },
      attributes: ['batchId', 'batch'],
      include: [
        {
          model: model.sessionModel,
          as: 'session',
          attributes: [],
          required: true,
          where: buildScope(model.sessionModel),
        },
      ],
      order: [['batch', 'DESC']],
      raw: true,
    });
    const mapped = [];
    for (const row of rows) {
      mapped.push({
        batch_id: row.batchId,
        batch: row.batch,
      });
    }
    return mapped;
  } catch (error) {
    console.error('Error in getSessionBatchesMapping:', error);
    return [];
  }
}

export async function countStudentsByClassSectionIds(classSectionsIds) {
  const ids = [];
  for (const classSectionsId of classSectionsIds) {
    ids.push(Number(classSectionsId));
  }

  const countMap = new Map();
  for (const id of ids) {
    countMap.set(id, 0);
  }
  if (!ids.length) {
    return countMap;
  }

  const termWhere = { classSectionsId: { [Op.in]: ids } };

  const scopeWhere = buildScope(model.studentModel);
  const where = omitAcademicYearScope(scopeWhere);

  const studentRows = await model.studentModel.findAll({
    where,
    attributes: [
      [col('studentClassSectionTerm.class_sections_id'), 'classSectionsId'],
      [fn('COUNT', fn('DISTINCT', col('students.student_id'))), 'studentCount'],
    ],
    include: [{
      model: model.classSectionTermModel,
      as: 'studentClassSectionTerm',
      attributes: [],
      required: true,
      where: termWhere,
    }],
    group: [col('studentClassSectionTerm.class_sections_id')],
    raw: true,
    subQuery: false,
  });

  for (const row of studentRows) {
    countMap.set(Number(row.classSectionsId), Number(row.studentCount) || 0);
  }

  return countMap;
}

export async function getCourseListWithSubjects() {
  try {
    return await scoped(model.courseModel).findAll({
      include: [
        {
          model: model.subjectModel,
          as: 'subjectInfo',
          attributes: ['subjectId', 'subjectCode'],
          where: buildScope(model.subjectModel),
          required: false,
        },
        {
          model: model.affiliatedIniversityModel,
          as: 'affiliated',
          attributes: ['affiliatedUniversityId', 'affiliatedUniversityName'],
          required: false,
        },
        {
          model: model.employeeCodeMasterType,
          as: 'courseLevelCourses',
          attributes: ['employeeCodeMasterTypeId', 'code', 'description'],
          required: false,
        },
      ],
    });
  } catch (error) {
    console.error('Error in Course Repository (getCourseListWithSubjects):', error);
    throw error;
  }
}

export async function getSessionAcademicYearId(sessionId) {
  try {
    const session = await scoped(model.sessionModel).findOne({
      where: { sessionId },
      attributes: ['academicYearId'],
      raw: true,
    });
    return session?.academicYearId ?? null;
  } catch (error) {
    console.error('Error in Course Repository (getSessionAcademicYearId):', error);
    throw error;
  }
}

export async function getSemestersByCourseId(courseId) {
  try {
    const course = await scoped(model.courseModel).findOne({
      where: { courseId: Number(courseId) },
      attributes: ['courseId', 'termType', 'totalTerms', 'courseDuration'],
      raw: true,
    });
    if (!course) return [];
    return buildCourseTermOptions(course);
  } catch (error) {
    console.error('Error in Course Repository (getSemestersByCourseId):', error);
    throw error;
  }
}

/** Explicit academic year — scoped() would override with request context year. */
export async function getSemestersByCourseAndYear(courseId, academicYearId) {
  try {
    const options = await getSemestersByCourseId(courseId);
    const yearId = Number(academicYearId);
    return options.map((opt) => ({ ...opt, academicYearId: yearId }));
  } catch (error) {
    console.error('Error in Course Repository (getSemestersByCourseAndYear):', error);
    throw error;
  }
}

export async function deleteCourseById(courseId, options = {}) {
  try {
    const numericCourseId = Number(courseId);

    const course = await scoped(model.courseModel).findOne({
      where: { courseId: numericCourseId },
      attributes: ['courseId', 'courseName'],
      transaction: options.transaction,
    });

    if (!course) {
      return null;
    }

    const sessionCount = await model.sessionModel.count({
      where: { courseId: numericCourseId },
      transaction: options.transaction,
    });

    if (sessionCount > 0) {
      throw new Error('Cannot delete course: it has active session(s) associated with it');
    }

    await scoped(model.courseModel).destroy({
      where: { courseId: numericCourseId },
      individualHooks: true,
      transaction: options.transaction,
    });

    return {
      courseId: numericCourseId,
      courseName: course.courseName ?? course.dataValues?.courseName,
      message: 'Course deleted successfully',
    };
  } catch (error) {
    console.error(`Error deleting course ${courseId}:`, error);
    throw error;
  }
}

export async function getSubjectsByTeacherUserId(userId, searchKey, options = {}) {
  try {
    const { batchId, courseId, sessionId, year } = options;

    const searchFilter = searchKey
      ? {
          [Op.or]: [
            { subjectName: { [Op.like]: `%${searchKey}%` } },
            { subjectCode: { [Op.like]: `%${searchKey}%` } },
          ],
        }
      : {};

    const subjectWhere = {};
    if (courseId != null) {
      subjectWhere.courseId = Number(courseId);
    }

    const teacherSubjectWhere = { userId };
    const teacherCellWhere = { userId };

    const includes = [
      {
        model: model.teacherSubjectMappingModel,
        as: "employeeSubject",
        attributes: [],
        required: false,
        where: teacherSubjectWhere,
      },
      {
        model: model.timeTableCellModel,
        as: "timeTableCells",
        attributes: [],
        required: false,
        include: [
          {
            model: model.timeTableCellTeachersModel,
            as: "timeTableCellTeachers",
            attributes: [],
            required: false,
            where: teacherCellWhere,
          },
        ],
      },
    ];

    if (batchId != null) {
      includes.push({
        model: model.curriculumSubjectTermMappingModel,
        as: "curriculumTermMappings",
        attributes: [],
        required: true,
        include: [
          {
            model: model.curriculumModel,
            as: "curriculum",
            attributes: [],
            required: true,
            include: [
              {
                model: model.curriculumBatchMappingModel,
                as: "batchMappings",
                attributes: [],
                required: true,
                where: { batchId: Number(batchId) },
              },
            ],
          },
        ],
      });
    }

    const subjects = await scoped(model.subjectModel).findAll({
      attributes: [
        "subjectId",
        "subjectName",
        "subjectCode",
      ],
      include: includes,
      where: {
        ...subjectWhere,
        [Op.and]: [
          {
            [Op.or]: [
              {
                "$employeeSubject.user_id$": userId,
              },
              {
                "$timeTableCells->timeTableCellTeachers.user_id$": userId,
              },
            ],
          },
          searchFilter,
        ],
      },
      group: [
        "subject.subject_id",
        "subject.subject_name",
        "subject.subject_code",
      ],
      raw: true,
    });

    return subjects;
  } catch (error) {
    console.error("Error fetching subjects by teacher userId:", error);
    throw error;
  }
}

export async function getSubjectByTeacherUserIdAndSubjectId(userId, subjectId) {
  try {
    const subject = await scoped(model.subjectModel).findOne({
      attributes: [
        "subjectId",
        "subjectName",
        "subjectCode",
      ],
      include: [
        {
          model: model.teacherSubjectMappingModel,
          as: "employeeSubject",
          attributes: [],
          required: false,
          where: {
            userId,
          },
        },
        {
          model: model.timeTableCellModel,
          as: "timeTableCells",
          attributes: [],
          required: false,
          include: [
            {
              model: model.timeTableCellTeachersModel,
              as: "timeTableCellTeachers",
              attributes: [],
              required: false,
              where: {
                userId,
              },
            },
          ],
        },
      ],
      where: {
        subjectId,
        [Op.or]: [
          {
            "$employeeSubject.user_id$": userId,
          },
          {
            "$timeTableCells->timeTableCellTeachers.user_id$": userId,
          },
        ],
      },
      group: [
        "subject.subject_id",
        "subject.subject_name",
        "subject.subject_code",
      ],
      raw: true,
    });

    return subject;
  } catch (error) {
    console.error("Error fetching subject by teacher userId and subjectId:", error);
    throw error;
  }
}

export async function getCoursesWithDurationYears({ search } = {}) {
  try {
    const where = { isActive: true };
    if (search) {
      where[Op.or] = [
        { courseName: { [Op.like]: `%${search}%` } },
        { courseCode: { [Op.like]: `%${search}%` } },
      ];
    }

    return await scoped(model.courseModel).findAll({
      where,
      attributes: ['courseId', 'courseName', 'courseCode', 'courseDuration', 'totalTerms', 'termType'],
      order: [['courseName', 'ASC']],
    });
  } catch (error) {
    console.error('Error in Course Repository (getCoursesWithDurationYears):', error);
    throw error;
  }
}
