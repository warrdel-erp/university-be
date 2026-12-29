import * as model from '../../../models/index.js';
import { Op, Sequelize, fn, col } from 'sequelize';
import { buildScope, scoped } from '../../../utility/scoped.js';
import {
    classSectionTermsInclude,
    resolveProgramTerm,
    studentClassSectionTermWithSectionInclude,
} from '../../../utility/classSectionIncludes.js';
import { buildCourseTermOptions, buildTermName, termsForYear } from '../../../utility/courseTerms.js';
import { toMoneyNumber } from '../../../utility/decimalMoney.js';

function omitAcademicYearScope(scopeWhere = {}) {
    const { academicYearId, ...rest } = scopeWhere;
    return rest;
}

/** Promotion reads use explicit academicYearId; scoped() would override it with request context. */
function promotionClassSectionWhere(filters = {}) {
    const { academicYearId, ...rest } = filters;
    return {
        ...omitAcademicYearScope(buildScope(model.classSectionModel)),
        ...rest,
        ...(academicYearId != null && { academicYearId }),
    };
}

async function assertScopedStudent(studentId, options = {}) {
    return scoped(model.studentModel).findOne({
        where: { studentId },
        attributes: ['studentId'],
        transaction: options.transaction,
    });
}

function toIdList(value) {
    if (value == null) {
        return null;
    }
    if (Array.isArray(value)) {
        const ids = [];
        for (const item of value) {
            const n = Number(item);
            if (Number.isFinite(n)) {
                ids.push(n);
            }
        }
        return ids.length > 0 ? ids : null;
    }
    const n = Number(value);
    return Number.isFinite(n) ? [n] : null;
}

function whereEqualOrIn(value) {
    const ids = toIdList(value);
    if (ids == null) {
        return undefined;
    }
    if (ids.length === 1) {
        return ids[0];
    }
    return { [Op.in]: ids };
}

function buildStudentListWhere(search, courseId, sessionId, batchId) {
    const where = {};

    const courseFilter = whereEqualOrIn(courseId);
    if (courseFilter !== undefined) {
        where.courseId = courseFilter;
    }

    const batchFilter = whereEqualOrIn(batchId);
    if (batchFilter !== undefined) {
        where.studyBatchId = batchFilter;
    } else {
        const sessionFilter = whereEqualOrIn(sessionId);
        if (sessionFilter !== undefined) {
            where.sessionId = sessionFilter;
        }
    }

    if (search) {
        const term = `%${search}%`;
        where[Op.or] = [
            { firstName: { [Op.like]: term } },
            { lastName: { [Op.like]: term } },
            { middleName: { [Op.like]: term } },
            { scholarNumber: { [Op.like]: term } },
            { enrollNumber: { [Op.like]: term } },
            { admissionNumber: { [Op.like]: term } },
            { rollNumber: { [Op.like]: term } },
            { fatherName: { [Op.like]: term } },
            { birthDate: { [Op.like]: term } },
            { '$course.course_name$': { [Op.like]: term } },
        ];
    }

    return where;
}

/**
 * Placement studentIds: history status=current when present, else classSectionTerm FK.
 * Returns null when no placement filters are set.
 * Filters accept a single id or id list.
 */
async function resolvePlacementStudentIds({ classSectionsId, year, term, batchId }) {
    if (classSectionsId == null && year == null && term == null && batchId == null) {
        return null;
    }

    const classSectionsIdFilter = whereEqualOrIn(classSectionsId);
    const yearFilter = whereEqualOrIn(year);
    const termFilter = whereEqualOrIn(term);
    const batchIdFilter = whereEqualOrIn(batchId);

    const historyWhere = { status: 'current' };
    if (classSectionsIdFilter !== undefined) {
        historyWhere.classSectionsId = classSectionsIdFilter;
    }

    const historyInclude = [];
    const classSectionWhere = {};
    if (yearFilter !== undefined) classSectionWhere.year = yearFilter;
    if (batchIdFilter !== undefined) classSectionWhere.batchId = batchIdFilter;
    if (Object.keys(classSectionWhere).length > 0) {
        historyInclude.push({
            model: model.classSectionModel,
            as: 'classSection',
            attributes: [],
            required: true,
            where: classSectionWhere,
        });
    }
    if (termFilter !== undefined) {
        historyInclude.push({
            model: model.classSectionTermModel,
            as: 'classSectionTerm',
            attributes: [],
            required: true,
            where: { term: termFilter },
        });
    }

    const historyMatchedRows = await model.studentClassSectionsHistoryModel.findAll({
        attributes: ['studentId'],
        where: historyWhere,
        include: historyInclude,
        raw: true,
    });

    const historyMatchedIds = [];
    for (const row of historyMatchedRows) {
        historyMatchedIds.push(Number(row.studentId));
    }

    const currentHistoryRows = await model.studentClassSectionsHistoryModel.findAll({
        attributes: ['studentId'],
        where: { status: 'current' },
        raw: true,
    });

    const studentsWithCurrentHistory = new Set();
    for (const row of currentHistoryRows) {
        studentsWithCurrentHistory.add(Number(row.studentId));
    }

    const fkRows = await scoped(model.studentModel).findAll({
        attributes: ['studentId'],
        include: [
            studentClassSectionTermWithSectionInclude({
                classSectionsId: classSectionsIdFilter !== undefined ? classSectionsId : undefined,
                term: termFilter !== undefined ? term : undefined,
                sectionWhere: yearFilter !== undefined ? { year: yearFilter } : undefined,
                termRequired: true,
                sectionRequired: yearFilter !== undefined,
                includeSectionTerms: false,
            }),
        ],
        raw: true,
    });

    const placementIds = [];
    const seen = new Set();

    for (const id of historyMatchedIds) {
        if (!seen.has(id)) {
            seen.add(id);
            placementIds.push(id);
        }
    }

    for (const row of fkRows) {
        const id = Number(row.studentId);
        if (studentsWithCurrentHistory.has(id) || seen.has(id)) {
            continue;
        }
        seen.add(id);
        placementIds.push(id);
    }

    return placementIds;
}

const studentSessionAttrs = ['sessionId', 'sessionName', 'academicYearId'];
const sessionYearAttrs = ['academicYearId', 'yearTitle', 'isActive'];

function studentSessionWithAcademicYearInclude() {
    const sessionScope = buildScope(model.sessionModel);
    const sessionWhere = {};
    if (sessionScope.universityId != null) {
        sessionWhere.universityId = sessionScope.universityId;
    }
    if (sessionScope.instituteId != null) {
        sessionWhere.instituteId = sessionScope.instituteId;
    }

    const include = {
        model: model.sessionModel,
        as: 'studentSession',
        attributes: studentSessionAttrs,
        required: false,
        include: [
            {
                model: model.acedmicYearModel,
                as: 'sessionAcedmic',
                attributes: sessionYearAttrs,
                required: false,
            },
        ],
    };

    if (Object.keys(sessionWhere).length > 0) {
        include.where = sessionWhere;
    }

    return include;
}

/** Scoped read: student must belong to the tenant scope. */
export async function assertStudentInRequestAcademicYear(studentId, options = {}) {
    return scoped(model.studentModel).findOne({
        where: { studentId },
        attributes: options.attributes ?? ['studentId'],
        include: [studentSessionWithAcademicYearInclude()],
        transaction: options.transaction,
    });
}

export async function addStudent(data, transaction) {
    try {
        if (!data.departmentId && data.courseId) {
            const crs = await model.courseModel.findByPk(data.courseId, { attributes: ['departmentId'] });
            if (crs?.departmentId) data.departmentId = crs.departmentId;
        }
        const result = await scoped(model.studentModel).create(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in add Student:", error);
        throw error;
    }
};

export async function addStudentExcel(data, transaction) {
    try {
        if (!data.departmentId && data.courseId) {
            const crs = await model.courseModel.findByPk(data.courseId, { attributes: ['departmentId'] });
            if (crs?.departmentId) data.departmentId = crs.departmentId;
        }
        const result = await scoped(model.studentModel).create(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in add Student bluk  error:", error);
        throw error;
    }
};

export async function addStudentsEntranceDetail(data, transaction) {
    try {
        const result = await model.studentsEntranceDetail.bulkCreate(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in add students Entrance Detail:", error);
        throw error;
    }
};

export async function addStudentsAddress(data, transaction) {
    try {
        const result = await model.studentsAddress.create(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in add students Address:", error);
        throw error;
    }
};

export async function addStudentsCorsAddress(data, transaction) {
    try {
        const result = await model.studentCorsAddressModel.create(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in add students Cors Address:", error);
        throw error;
    }
};

export async function studentMetaData(data, transaction) {
    try {
        const result = await model.studentMetaData.bulkCreate(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in adding meta data student:", error);
        throw error;
    }
};

export async function getAllStudents({
    page,
    limit,
    search,
    courseId,
    sessionId,
    batchId,
    classSectionsId,
    year,
    term,
    excludeStudentIds,
    includeStudentIds,
}) {
    try {
        const baseInclude = [
            {
                model: model.userModel,
                as: "userStudent",
                attributes: ["universityId", "userId"],
            },
            {
                model: model.campusModel,
                as: "campus",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "campusId", "campusCode"] },
            },
            {
                model: model.instituteModel,
                as: "institute",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "instituteId", "campusId", "instituteCode"] },
            },
            {
                model: model.affiliatedIniversityModel,
                as: "affiliatedUniversity",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "affiliatedUniversityId", "instituteId", "affiliatedUniversityCode"] },
            },
            {
                model: model.courseModel,
                as: "course",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "courseId", "course_levelId", "courseCode"] },
            },
            studentClassSectionInclude,
            studentSessionWithAcademicYearInclude(),
            {
                model: model.batchModel,
                as: "batch",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            },
            {
                model: model.batchModel,
                as: "studyBatch",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            },
            {
                model: model.specializationModel,
                as: "specialization",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "specializationId", "course_Id", "specializationCode"] },
            },
            {
                model: model.studentsEntranceDetail,
                as: "entranceDetails",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            },
            {
                model: model.studentsAddress,
                as: "studentAddress",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            },
            {
                model: model.employeeCodeMasterType,
                as: "courseLevel",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "employeeCodeMasterTypeId", "employeeCodeMasterId", "employee_code_master_id"] },
                include: [
                    {
                        model: model.employeeCodeMaster,
                        as: "codes",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    },
                ],
            },
            {
                model: model.studentMetaData,
                as: "studentMetaData",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                include: [
                    {
                        model: model.employeeCodeMasterType,
                        as: "typs",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                        include: [
                            {
                                model: model.employeeCodeMaster,
                                as: "codes",
                                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                            },
                        ],
                    },
                ],
            },
        ];

        const whereCondition = buildStudentListWhere(search, courseId, sessionId, batchId);

        const classSectionTermWhere = {};
        if (term?.length) classSectionTermWhere.term = { [Op.in]: term.map(Number) };

        const classSectionWhere = {};
        if (classSectionsId?.length) classSectionWhere.classSectionsId = { [Op.in]: classSectionsId.map(Number) };
        if (year?.length) classSectionWhere.year = { [Op.in]: year.map(Number) };

        const hasTermFilter = Object.keys(classSectionTermWhere).length > 0;
        const hasSectionFilter = Object.keys(classSectionWhere).length > 0;

        const classSectionTermIncludeForFilter = {
            model: model.classSectionTermModel,
            as: "studentClassSectionTerm",
            attributes: [],
            required: hasTermFilter || hasSectionFilter,
            ...(hasTermFilter && { where: classSectionTermWhere }),
            include: [{
                model: model.classSectionModel,
                as: "classSection",
                attributes: [],
                required: hasSectionFilter,
                ...(hasSectionFilter && { where: classSectionWhere }),
            }],
        };

        if (excludeStudentIds != null && excludeStudentIds.length > 0) {
            const excludeSet = new Set();
            for (const id of excludeStudentIds) {
                excludeSet.add(Number(id));
            }

            if (whereCondition.studentId != null && whereCondition.studentId[Op.in]) {
                const nextIds = [];
                for (const id of whereCondition.studentId[Op.in]) {
                    if (!excludeSet.has(Number(id))) {
                        nextIds.push(id);
                    }
                }
                if (nextIds.length === 0) {
                    return {
                        result: [],
                        totalCount: 0,
                        page,
                        limit,
                        totalPages: 0,
                    };
                }
                whereCondition.studentId = { [Op.in]: nextIds };
            } else if (whereCondition.studentId != null) {
                if (excludeSet.has(Number(whereCondition.studentId))) {
                    return {
                        result: [],
                        totalCount: 0,
                        page,
                        limit,
                        totalPages: 0,
                    };
                }
            } else {
                const excluded = [];
                for (const id of excludeSet) {
                    excluded.push(id);
                }
                whereCondition.studentId = { [Op.notIn]: excluded };
            }
        }

        if (includeStudentIds != null) {
            if (includeStudentIds.length === 0) {
                return {
                    result: [],
                    totalCount: 0,
                    page,
                    limit,
                    totalPages: 0,
                };
            }

            const includeSet = new Set();
            for (const id of includeStudentIds) {
                includeSet.add(Number(id));
            }

            if (whereCondition.studentId != null && whereCondition.studentId[Op.in]) {
                const nextIds = [];
                for (const id of whereCondition.studentId[Op.in]) {
                    if (includeSet.has(Number(id))) {
                        nextIds.push(id);
                    }
                }
                if (nextIds.length === 0) {
                    return {
                        result: [],
                        totalCount: 0,
                        page,
                        limit,
                        totalPages: 0,
                    };
                }
                whereCondition.studentId = { [Op.in]: nextIds };
            } else if (whereCondition.studentId != null && whereCondition.studentId[Op.notIn]) {
                const nextIds = [];
                for (const id of includeSet) {
                    if (!whereCondition.studentId[Op.notIn].includes(id)) {
                        nextIds.push(id);
                    }
                }
                if (nextIds.length === 0) {
                    return {
                        result: [],
                        totalCount: 0,
                        page,
                        limit,
                        totalPages: 0,
                    };
                }
                whereCondition.studentId = { [Op.in]: nextIds };
            } else if (whereCondition.studentId != null) {
                if (!includeSet.has(Number(whereCondition.studentId))) {
                    return {
                        result: [],
                        totalCount: 0,
                        page,
                        limit,
                        totalPages: 0,
                    };
                }
            } else {
                const included = [];
                for (const id of includeSet) {
                    included.push(id);
                }
                whereCondition.studentId = { [Op.in]: included };
            }
        }

        // Filters needed for accurate ID pagination + count (not only hydrate).
        const filterInclude = [
            studentSessionWithAcademicYearInclude(),
        ];
        if (search) {
            filterInclude.push({ model: model.courseModel, as: "course", attributes: [] });
        }
        filterInclude.push(classSectionTermIncludeForFilter);

        const paginate = page != null && limit != null;

        // Step 1: page over distinct student IDs matching the filter.
        const idQuery = {
            attributes: ["studentId"],
            where: whereCondition,
            include: filterInclude,
            order: [["studentId", "DESC"]],
            subQuery: false,
            raw: true,
        };
        if (paginate) {
            idQuery.offset = (page - 1) * limit;
            idQuery.limit = limit;
        }

        const idRows = await scoped(model.studentModel).findAll(idQuery);
        const studentIds = [];
        for (const row of idRows) {
            studentIds.push(row.studentId);
        }

        // Step 2: hydrate full rows for the paged IDs (no row-collapsing from joins).
        let result = [];
        if (studentIds.length > 0) {
            const rows = await scoped(model.studentModel).findAll({
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                where: { studentId: { [Op.in]: studentIds } },
                include: baseInclude,
                order: [["studentId", "DESC"]],
            });
            for (const row of rows) {
                result.push(row.get({ plain: true }));
            }
        }

        // Step 3: total count of matching students for pagination.
        const totalCount = await scoped(model.studentModel).count({
            where: whereCondition,
            include: filterInclude,
            distinct: true,
            col: 'student_id',
        });

        return {
            result,
            totalCount,
            page: paginate ? page : 1,
            limit: paginate ? limit : totalCount,
            totalPages: paginate ? Math.ceil(totalCount / limit) : 1,
        };

    } catch (error) {
        console.error("Error in getting all students:", error);
        throw error;
    }
};

const studentClassSectionTermInclude = {
    model: model.classSectionTermModel,
    as: 'studentClassSectionTerm',
    attributes: ['classSectionTermId', 'term', 'classSectionsId'],
    required: false,
};

const studentClassSectionInclude = studentClassSectionTermWithSectionInclude();

function buildPromotionStudentIncludes({ term } = {}) {
    return [
        {
            model: model.courseModel,
            as: 'course',
            attributes: ['courseId', 'courseName', 'termType'],
        },
        {
            model: model.specializationModel,
            as: 'specialization',
            attributes: ['specializationId', 'specializationName'],
            required: false,
        },
        studentClassSectionTermWithSectionInclude({
            term,
            sectionRequired: term != null,
            termRequired: term != null,
            sectionAttributes: ['classSectionsId', 'section', 'year', 'academicYearId', 'sessionId'],
        }),
        {
            model: model.studentClassSectionsHistoryModel,
            as: 'sectionHistory',
            required: false,
            separate: true,
            order: [['createdAt', 'ASC']],
            include: [
                {
                    model: model.classSectionModel,
                    as: 'classSection',
                    attributes: ['classSectionsId', 'section', 'year', 'academicYearId', 'sessionId'],
                    include: [classSectionTermsInclude()],
                },
                {
                    model: model.classSectionTermModel,
                    as: 'classSectionTerm',
                    attributes: ['classSectionTermId', 'term', 'classSectionsId'],
                },
            ],
        },
    ];
}

export async function getAcademicYearTitlesByIds(yearIds = []) {
    const uniqueIds = [...new Set(yearIds.filter((id) => id != null))];
    if (!uniqueIds.length) {
        return new Map();
    }

    const rows = await scoped(model.acedmicYearModel).findAll({
        where: { academicYearId: { [Op.in]: uniqueIds } },
        attributes: ['academicYearId', 'yearTitle'],
        raw: true,
    });

    return new Map(rows.map((row) => [Number(row.academicYearId), row.yearTitle]));
}

export async function getPromotionStudentList({
    page = 1,
    limit = 20,
    search,
    courseId,
    term,
    batchId,
}) {
    try {
        const whereCondition = buildStudentListWhere(search, courseId, null, batchId);

        const baseInclude = buildPromotionStudentIncludes({ term });

        const offset = (page - 1) * limit;
        const queryOptions = {
            attributes: promotionStudentAttributes,
            where: whereCondition,
            include: baseInclude,
            offset,
            limit,
            order: [['studentId', 'DESC']],
            distinct: true,
            ...(search && { subQuery: false }),
        };

        const { count, rows } = await scoped(model.studentModel).findAndCountAll({
            ...queryOptions,
            ...(search && { subQuery: false }),
        });

        return {
            rows,
            totalCount: count,
            page,
            limit,
            totalPages: Math.ceil(count / limit),
        };
    } catch (error) {
        console.error('Error in getPromotionStudentList:', error);
        throw error;
    }
}

const promotionStudentAttributes = [
    'studentId',
    'scholarNumber',
    'enrollNumber',
    'admissionNumber',
    'firstName',
    'middleName',
    'lastName',
    'courseId',
    'specializationId',
    'classSectionTermId',
    'sessionId',
    'batchId',
    'studyBatchId',
    'admisssionDate',
];

export async function getPromotionStudentByStudentId(studentId) {
    try {
        return scoped(model.studentModel).findOne({
            attributes: promotionStudentAttributes,
            where: { studentId },
            include: buildPromotionStudentIncludes(),
        });
    } catch (error) {
        console.error('Error in getPromotionStudentByStudentId:', error);
        throw error;
    }
}

export async function getSingleStudentDetail(studentId) {
    try {
        const inAcademicYear = await assertStudentInRequestAcademicYear(studentId);
        if (!inAcademicYear) {
            return null;
        }

        const result = await scoped(model.studentModel).findOne({
            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            include: [
                {
                    model: model.userModel,
                    as: "userStudent",
                    attributes: ["universityId", "userId"],
                },
                {
                    model: model.campusModel,
                    as: "campus",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "campusId", "campusCode"] },
                },
                {
                    model: model.instituteModel,
                    as: "institute",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "instituteId", "campusId", "instituteCode"] },
                },
                {
                    model: model.affiliatedIniversityModel,
                    as: "affiliatedUniversity",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "affiliatedUniversityId", "instituteId", "affiliatedUniversityCode"] },
                },
                {
                    model: model.employeeCodeMasterType,
                    as: "courseLevel",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "employeeCodeMasterTypeId", "employeeCodeMasterId", "employee_code_master_id"] },
                    include: [
                        {
                            model: model.employeeCodeMaster,
                            as: "codes",
                            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                        },
                    ],
                },
                {
                    model: model.studentMetaData,
                    as: "studentMetaData",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    include: [
                        {
                            model: model.employeeCodeMasterType,
                            as: "typs",
                            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                            include: [
                                {
                                    model: model.employeeCodeMaster,
                                    as: "codes",
                                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                                },
                            ],
                        },
                    ],
                },
                {
                    model: model.courseModel,
                    as: "course",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "courseId", "course_levelId", "courseCode"] },
                },
                {
                    model: model.specializationModel,
                    as: "specialization",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "specializationId", "course_Id", "specializationCode"] },
                },
                studentClassSectionInclude,
                {
                    model: model.sessionModel,
                    as: "studentSession",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    include: [
                        {
                            model: model.acedmicYearModel,
                            as: "sessionAcedmic",
                            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                        },
                    ],
                },
                {
                    model: model.studentsEntranceDetail,
                    as: "entranceDetails",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                },
                {
                    model: model.studentsAddress,
                    as: "studentAddress",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                },
                {
                    model: model.studentCorsAddressModel,
                    as: 'CorsAddressStudent',
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    include: [
                        {
                            model: model.employeeCodeMasterType,
                            as: "codeMasterCountryStudent",
                            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "employeeCodeMasterTypeId", "employeeCodeMasterId", "employee_code_master_id", "createdBy"] },
                            include: [
                                {
                                    model: model.employeeCodeMaster,
                                    as: "codes",
                                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                                },
                            ],
                        },
                        {
                            model: model.employeeCodeMasterType,
                            as: "codeMasterStateStudent",
                            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "employeeCodeMasterTypeId", "employeeCodeMasterId", "employee_code_master_id", "createdBy"] },
                            include: [
                                {
                                    model: model.employeeCodeMaster,
                                    as: "codes",
                                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                                },
                            ],
                        },
                        {
                            model: model.employeeCodeMasterType,
                            as: "codeMasterCityStudent",
                            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "employeeCodeMasterTypeId", "employeeCodeMasterId", "employee_code_master_id", "createdBy"] },
                            include: [
                                {
                                    model: model.employeeCodeMaster,
                                    as: "codes",
                                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                                },
                            ],
                        },
                    ],
                },
            ],
            where: {
                studentId,
            },
        });
        return result;
    } catch (error) {
        console.error(`Error in ${studentId}:`, error);
        throw error;
    };
};

export async function getPreviousScholarNumber(scholarNumberPrefix, options = {}) {
    try {
        const result = await scoped(model.studentModel).findOne({
            attributes: ['scholarNumber'],
            where: {
                scholarNumber: {
                    [Op.like]: `${scholarNumberPrefix}/%`,
                },
            },
            order: [['scholarNumber', 'DESC']],
            ...(options.transaction && { transaction: options.transaction }),
        });
        return result;
    } catch (error) {
        console.error(`Error in getPreviousScholarNumber for prefix ${scholarNumberPrefix}:`, error);
        throw error;
    }
};

export async function findStudentByIdForInstitute(studentId, options = {}) {
    const { transaction, attributes } = options;
    return scoped(model.studentModel).findOne({
        where: { studentId },
        attributes: attributes ?? [
            "studentId",
            "instituteId",
            "batchId",
            "studyBatchId",
            "firstName",
            "lastName",
            "scholarNumber",
        ],
        transaction,
    });
}

export async function updateStudentDetails(studentId, data, transaction) {
    try {
        const existing = await assertScopedStudent(studentId, { transaction });
        if (!existing) {
            return [0];
        }

        const result = await scoped(model.studentModel).update(data, {
            where: {
                studentId: studentId
            },
            individualHooks: true,
            transaction
        });
        return result;
    } catch (error) {
        console.error(`Error updating student details ${studentId} :`, error);
        throw error;
    }
};

export async function updateStudentEntranceDetails(studentsEntranceDetailId, data, transaction) {
    try {
        const entrance = await model.studentsEntranceDetail.findOne({
            where: { studentsEntranceDetailId },
            attributes: ['studentId'],
            transaction,
        });
        if (!entrance) {
            return [0];
        }
        const student = await assertScopedStudent(entrance.studentId, { transaction });
        if (!student) {
            return [0];
        }

        const result = await model.studentsEntranceDetail.update(data, {
            where: {
                studentsEntranceDetailId: studentsEntranceDetailId
            },
            individualHooks: true,
            transaction
        });
        return result;
    } catch (error) {
        console.error(`Error updating student entrance details ${studentsEntranceDetailId} :`, error);
        throw error;
    }
};

export async function updateStudentAddressDetails(studentsAddressId, data, transaction) {
    try {
        const address = await model.studentsAddress.findOne({
            where: { studentsAddressId },
            attributes: ['studentId'],
            transaction,
        });
        if (!address) {
            return [0];
        }
        const student = await assertScopedStudent(address.studentId, { transaction });
        if (!student) {
            return [0];
        }

        const result = await model.studentsAddress.update(data, {
            where: {
                studentsAddressId: studentsAddressId
            },
            individualHooks: true,
            transaction
        });
        return result;
    } catch (error) {
        console.error(`Error updating student address details ${studentsAddressId} :`, error);
        throw error;
    }
};

export async function updateStudentCorsAddressDetails(studentCorAddressId, data, transaction) {
    try {
        const corsAddress = await model.studentCorsAddressModel.findOne({
            where: { studentCorAddressId },
            attributes: ['studentId'],
            transaction,
        });
        if (!corsAddress) {
            return [0];
        }
        const student = await assertScopedStudent(corsAddress.studentId, { transaction });
        if (!student) {
            return [0];
        }

        const result = await model.studentCorsAddressModel.update(data, {
            where: {
                studentCorAddressId: studentCorAddressId
            },
            individualHooks: true,
            transaction
        });
        return result;
    } catch (error) {
        console.error(`Error updating student cors address details ${studentCorAddressId} :`, error);
        throw error;
    }
};

export async function updateStudentMetaData(studentId, type, code, transaction) {
    // code gender
    // type male,female
    try {
        const student = await assertScopedStudent(studentId, { transaction });
        if (!student) {
            return [0];
        }

        const result = await model.studentMetaData.update(
            {
                types: type
            },
            {
                where: {
                    studentId: studentId,
                    codes: code
                },
                transaction
            }
        );
        return result;
    } catch (error) {
        console.error(`Error updating student metadata for studentId ${studentId} and type ${type}:`, error);
        throw error;
    }
};

export async function findStudentByEmail(email) {
    try {
        return await scoped(model.studentModel).findOne({
            attributes: ["email"],
            where: {
                email,
                deleted_at: null,
            },
        });
    } catch (error) {
        console.error(`Error finding student by email ${email}:`, error);
        throw error;
    }
}

export async function findStudentByEnrollNumber(enrollNumber) {
    try {
        return await scoped(model.studentModel).findOne({
            attributes: ["enrollNumber"],
            where: { enrollNumber },
        });
    } catch (error) {
        console.error(`Error finding student by enroll number ${enrollNumber}:`, error);
        throw error;
    }
}

export async function findStudentByRollNumber(rollNumber, excludeStudentId = null, transaction = null) {
    try {
        const where = { rollNumber };
        if (excludeStudentId != null) {
            where.studentId = { [Op.ne]: Number(excludeStudentId) };
        }
        return await model.studentModel.findOne({
            attributes: ["studentId", "rollNumber"],
            where,
            paranoid: false,
            transaction,
        });
    } catch (error) {
        console.error(`Error finding student by roll number ${rollNumber}:`, error);
        throw error;
    }
}

/** @deprecated Use findStudentByEmail */
export async function checkEmail(email) {
    return findStudentByEmail(email);
}

/** @deprecated Use findStudentByEnrollNumber */
export async function checkEnroll(enrollNumber) {
    return findStudentByEnrollNumber(enrollNumber);
}

export async function getEmptyEnrollNumber({ page = 1, limit = 10, search, batchId, courseId, sessionId } = {}) {
    try {
        const whereCondition = {
            enrollNumber: {
                [Op.or]: [null, ''],
            },
            ...buildStudentListWhere(search, courseId, sessionId, batchId),
        };

        const sessionInclude = {
            model: model.sessionModel,
            as: 'studentSession',
            attributes: studentSessionAttrs,
            required: false,
            include: [
                {
                    model: model.acedmicYearModel,
                    as: 'sessionAcedmic',
                    attributes: sessionYearAttrs,
                    required: false,
                },
            ],
        };

        const baseInclude = [
            studentClassSectionInclude,
            sessionInclude,
            {
                model: model.userModel,
                as: "userStudent",
                attributes: ["universityId", "userId"],
                required: false,
            },
        ];

        const filterInclude = search
            ? [{ model: model.courseModel, as: "course", attributes: [] }]
            : [];

        const offset = (page - 1) * limit;

        const idRows = await scoped(model.studentModel).findAll({
            attributes: ["studentId"],
            where: whereCondition,
            include: filterInclude,
            offset,
            limit,
            order: [["studentId", "DESC"]],
            subQuery: false,
            raw: true,
        });
        const studentIds = idRows.map((row) => row.studentId);

        let result = [];
        if (studentIds.length > 0) {
            const rows = await scoped(model.studentModel).findAll({
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                where: { studentId: { [Op.in]: studentIds } },
                include: baseInclude,
                order: [["studentId", "DESC"]],
            });
            result = rows.map((row) => row.get({ plain: true }));
        }

        const totalCount = await scoped(model.studentModel).count({
            where: whereCondition,
            include: filterInclude,
            distinct: true,
            col: 'student_id',
        });

        return {
            result,
            totalCount,
            page,
            limit,
            totalPages: Math.ceil(totalCount / limit),
        };
    } catch (error) {
        console.error('Error in checkEnroll Empty:', error);
        throw error;
    }
};

export async function deleteStudentDetail(studentId, options = {}) {
    const opts = options?.transaction ? options : (options?.commit ? { transaction: options } : options);
    try {
        const existing = await assertScopedStudent(studentId, opts);
        if (!existing) {
            throw new Error('Student not found');
        }

        await scoped(model.studentModel).destroy({
            where: { studentId },
            individualHooks: true,
            ...(opts?.transaction ? { transaction: opts.transaction } : {}),
        });
        return { message: 'Student deleted successfully' };
    } catch (error) {
        console.error('Error during soft delete:', error);
        throw new Error('Unable to soft delete account');
    }
};

export async function deleteStudentEntranceDetail(studentsEntranceDetailId, options = {}) {
    const opts = options?.transaction ? options : (options?.commit ? { transaction: options } : options);
    try {
        const entrance = await model.studentsEntranceDetail.findOne({
            where: { studentsEntranceDetailId },
            attributes: ['studentId'],
            ...(opts?.transaction ? { transaction: opts.transaction } : {}),
        });
        if (!entrance) {
            throw new Error('Entrance detail not found');
        }
        const student = await assertScopedStudent(entrance.studentId, opts);
        if (!student) {
            throw new Error('Student not found');
        }

        await model.studentsEntranceDetail.destroy({
            where: { studentsEntranceDetailId },
            individualHooks: true,
            ...(opts?.transaction ? { transaction: opts.transaction } : {}),
        });
        return { message: 'Student entrance details deleted successfully' };
    } catch (error) {
        console.error('Error during soft delete:', error);
        throw new Error('Unable to soft delete account');
    }
};

export async function deleteStudentAddressDetail(studentsAddressId, options = {}) {
    const opts = options?.transaction ? options : (options?.commit ? { transaction: options } : options);
    try {
        const address = await model.studentsAddress.findOne({
            where: { studentsAddressId },
            attributes: ['studentId'],
            ...(opts?.transaction ? { transaction: opts.transaction } : {}),
        });
        if (!address) {
            throw new Error('Address not found');
        }
        const student = await assertScopedStudent(address.studentId, opts);
        if (!student) {
            throw new Error('Student not found');
        }

        await model.studentsAddress.destroy({
            where: { studentsAddressId },
            individualHooks: true,
            ...(opts?.transaction ? { transaction: opts.transaction } : {}),
        });
        return { message: 'Student address deleted successfully' };
    } catch (error) {
        console.error('Error during soft delete:', error);
        throw new Error('Unable to soft delete account');
    }
};

export async function findEntranceDetailsByStudentId(studentId) {
    try {
        const student = await assertScopedStudent(studentId);
        if (!student) {
            return [];
        }

        const attribute = ["students_entrance_detail_id"];
        const result = await model.studentsEntranceDetail.findAll({
            attributes: attribute,
            where: {
                studentId: studentId,
                deleted_at: null
            }
        });
        return result;
    } catch (error) {
        console.error(`Error in Entrance Details by student Id for${studentId}:`, error);
        throw error;
    }
};

export async function findStudentAddressByStudentId(StudentId) {
    try {
        const student = await assertScopedStudent(StudentId);
        if (!student) {
            return null;
        }

        const attribute = ["students_address_id"];
        const result = await model.studentsAddress.findOne({
            attributes: attribute,
            where: {
                studentId: StudentId,
                deletedAt: null,
            }
        });
        return result;
    } catch (error) {
        console.error(`Error in student address by student Id for ${StudentId}:`, error);
        throw error;
    }
};

export async function studentCourseMapping(data, transaction) {
    try {
        let classSectionTermId =
            data.classSectionTermId != null ? Number(data.classSectionTermId) : null;

        if (!classSectionTermId) {
            const student = await scoped(model.studentModel).findOne({
                where: { studentId: data.studentId },
                attributes: ['classSectionTermId'],
                transaction,
            });
            classSectionTermId = student?.classSectionTermId ?? null;
        }

        if (!classSectionTermId) {
            throw new Error('classSectionTermId could not be resolved');
        }

        const payload = {
            subjectId: data.subjectId,
            studentId: data.studentId,
            courseId: data.courseId,
            specializationId: data.specializationId ?? null,
            classSectionTermId,
            createdBy: data.createdBy,
        };
        const result = await model.subjectMapperModel.create(payload, { transaction });
        return result;
    } catch (error) {
        console.error("Error in student mapping course:", error);
        throw error;
    }
};

export async function buildClassStudentMapperCreatePayload(
    { studentId, createdBy, classSectionTermId },
    transaction,
) {
    if (!classSectionTermId) {
        const error = new Error('classSectionTermId is required');
        error.statusCode = 400;
        throw error;
    }

    const student = await scoped(model.studentModel).findOne({
        where: { studentId },
        attributes: ['studentId'],
        transaction,
    });
    if (!student) {
        const error = new Error('Student not found');
        error.statusCode = 404;
        throw error;
    }

    const termRow = await scoped(model.classSectionTermModel).findOne({
        where: { classSectionTermId: Number(classSectionTermId) },
        attributes: ['classSectionTermId', 'term'],
        include: [{
            model: model.classSectionModel,
            as: 'classSection',
            attributes: ['classSectionsId', 'batchId', 'sessionId', 'academicYearId'],
            required: true,
            include: [{
                model: model.batchModel,
                as: 'batch',
                attributes: ['batchId', 'sessionId'],
                required: false,
                include: [{
                    model: model.sessionModel,
                    as: 'session',
                    attributes: ['sessionId', 'courseId', 'academicYearId'],
                    required: false,
                }],
            }],
        }],
        transaction,
    });
    if (!termRow) {
        const error = new Error('classSectionTermId not found');
        error.statusCode = 404;
        throw error;
    }

    const classSec = termRow.classSection;
    const batch = classSec?.batch;
    const session = batch?.session;

    const resolvedSessionId = classSec?.sessionId || batch?.sessionId || session?.sessionId;

    if (!resolvedSessionId) {
        const error = new Error('class section sessionId is required');
        error.statusCode = 400;
        throw error;
    }

    return {
        studentId,
        classSectionTermId: Number(classSectionTermId),
        term: Number(termRow.term),
        sessionId: Number(resolvedSessionId),
        createdBy,
    };
}

export async function sectionStudentMapping(data, transaction) {
    try {
        if (!data?.classSectionTermId) {
            const error = new Error('classSectionTermId is required');
            error.statusCode = 400;
            throw error;
        }
        const student = await assertScopedStudent(data.studentId, { transaction });
        if (!student) {
            throw new Error('Student not found');
        }

        const updatePayload = {
            classSectionTermId: Number(data.classSectionTermId),
        };
        if (data.sessionId != null) {
            updatePayload.sessionId = Number(data.sessionId);
        }

        await scoped(model.studentModel).update(updatePayload, {
            where: { studentId: Number(data.studentId) },
            individualHooks: true,
            transaction,
        });

        return scoped(model.studentModel).findOne({
            where: { studentId: Number(data.studentId) },
            attributes: [
                'studentId',
                'classSectionTermId',
                'sessionId',
            ],
            include: [
                studentClassSectionTermWithSectionInclude({
                    termRequired: true,
                    sectionRequired: true,
                    termAttributes: ['classSectionTermId', 'term', 'classSectionsId'],
                    sectionAttributes: ['classSectionsId', 'section', 'year', 'sessionId', 'academicYearId'],
                    includeSectionTerms: false,
                }),
            ],
            transaction,
        });
    } catch (error) {
        console.error("Error in student mapping course:", error);
        throw error;
    }
};

export async function sectionStudentMappingExcel(data, transaction) {
    try {
        const results = [];
        for (const row of data) {
            const student = await assertScopedStudent(row.studentId, { transaction });
            if (!student) {
                throw new Error(`Student not found: ${row.studentId}`);
            }
            if (!row.classSectionTermId) {
                const error = new Error(`classSectionTermId is required (student ${row.studentId})`);
                error.statusCode = 400;
                throw error;
            }

            const updatePayload = {
                classSectionTermId: Number(row.classSectionTermId),
            };
            if (row.sessionId != null) {
                updatePayload.sessionId = Number(row.sessionId);
            }

            await scoped(model.studentModel).update(updatePayload, {
                where: { studentId: Number(row.studentId) },
                individualHooks: true,
                transaction,
            });
            results.push({
                studentId: Number(row.studentId),
                classSectionTermId: Number(row.classSectionTermId),
                sessionId: row.sessionId != null ? Number(row.sessionId) : null,
            });
        }
        return results;
    } catch (error) {
        console.error("Error in student mapping course excel:", error);
        throw error;
    }
};

export async function getSectionStudentMapping(classSectionTermId, academicYearId, term, { page = 1, limit = 10, search, batchId } = {}) {
    try {
        const whereConditions = {
            ...buildScope(model.studentModel),
        };
        if (classSectionTermId !== 0 && classSectionTermId != null) {
            whereConditions.classSectionTermId = Number(classSectionTermId);
        }
        const batchFilter = whereEqualOrIn(batchId);
        if (batchFilter !== undefined) {
            whereConditions.studyBatchId = batchFilter;
        }

        const searchWhere = {};
        if (search) {
            const like = `%${search}%`;
            searchWhere[Op.or] = [
                { firstName: { [Op.like]: like } },
                { lastName: { [Op.like]: like } },
                { middleName: { [Op.like]: like } },
                { scholarNumber: { [Op.like]: like } },
                { enrollNumber: { [Op.like]: like } },
                { admissionNumber: { [Op.like]: like } },
                { fatherName: { [Op.like]: like } },
            ];
        }

        const termPlacementInclude = studentClassSectionTermWithSectionInclude({
            term: term != null && term !== 0 ? Number(term) : undefined,
            termRequired: term != null && term !== 0,
            sectionRequired: false,
            termAttributes: ['classSectionTermId', 'term', 'classSectionsId'],
            sectionAttributes: ['classSectionsId', 'section', 'year', 'sessionId'],
            includeSectionTerms: false,
        });

        const offset = (page - 1) * limit;

        const idRows = await scoped(model.studentModel).findAll({
            attributes: ["studentId"],
            where: { ...whereConditions, ...searchWhere },
            include: [termPlacementInclude],
            offset,
            limit,
            order: [["studentId", "DESC"]],
            subQuery: false,
            raw: true,
        });
        const studentIds = idRows.map((row) => row.studentId);

        let result = [];
        if (studentIds.length > 0) {
            result = await scoped(model.studentModel).findAll({
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                where: { studentId: { [Op.in]: studentIds } },
                include: [
                    studentSessionWithAcademicYearInclude(),
                    {
                        model: model.campusModel,
                        as: "campus",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "campusId", "campusCode"] },
                    },
                    {
                        model: model.instituteModel,
                        as: "institute",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "instituteId", "campusId", "instituteCode"] },
                    },
                    {
                        model: model.affiliatedIniversityModel,
                        as: "affiliatedUniversity",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "affiliatedUniversityId", "instituteId", "affiliatedUniversityCode"] },
                    },
                    {
                        model: model.employeeCodeMasterType,
                        as: "courseLevel",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "employeeCodeMasterTypeId", "employeeCodeMasterId", "employee_code_master_id"] },
                        include: [
                            {
                                model: model.employeeCodeMaster,
                                as: "codes",
                                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                            },
                        ],
                    },
                    {
                        model: model.courseModel,
                        as: "course",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "courseId", "course_levelId", "courseCode"] },
                    },
                    {
                        model: model.specializationModel,
                        as: "specialization",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "universityId", "specializationId", "course_Id", "specializationCode"] },
                    },
                    termPlacementInclude,
                    {
                        model: model.studentsEntranceDetail,
                        as: "entranceDetails",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    },
                    {
                        model: model.studentsAddress,
                        as: "studentAddress",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    },
                ],
                order: [["studentId", "DESC"]],
            });
        }

        const totalCount = await scoped(model.studentModel).count({
            where: { ...whereConditions, ...searchWhere },
            include: [termPlacementInclude],
            distinct: true,
            col: 'student_id',
        });

        return {
            result,
            totalCount,
            page,
            limit,
            totalPages: Math.ceil(totalCount / limit),
        };
    } catch (error) {
        console.error(`Error in getting mapped student ${classSectionTermId}:`, error);
        throw error;
    }
};

export async function addElectiveSubject(data, transaction) {
    try {
        const result = await model.studentElectiveSubjectModel.create(data, { transaction });
        return result;
    } catch (error) {
        console.error("Error in student  Elective Subject Model:", error);
        throw error;
    }
};

export async function promoteStudent(studentId, data, transaction) {
    try {
        const existing = await assertScopedStudent(studentId, { transaction });
        if (!existing) {
            return { result1: [0] };
        }

        const {
            classSectionTermId,
            sessionId,
            ...rest
        } = data;

        if (classSectionTermId == null) {
            const error = new Error('classSectionTermId is required when promoting student');
            error.statusCode = 400;
            throw error;
        }

        const studentUpdate = {
            classSectionTermId: Number(classSectionTermId),
            ...(sessionId != null && { sessionId: Number(sessionId) }),
            ...rest,
        };
        delete studentUpdate.academicYearId;
        delete studentUpdate.classStudentMapperId;

        const result1 = await scoped(model.studentModel).update(studentUpdate, {
            where: { studentId },
            individualHooks: true,
            transaction,
        });

        return { result1 };
    } catch (error) {
        console.error(`Error updating student promote ${studentId} :`, error);
        throw error;
    }
};

export async function getSectionStudentMapperByStudentId(studentId) {
    try {
        const student = await assertScopedStudent(studentId);
        if (!student) {
            return null;
        }

        return scoped(model.studentModel).findOne({
            where: { studentId },
            attributes: ["studentId", "classSectionTermId", "sessionId"],
            include: [
                studentClassSectionTermWithSectionInclude({
                    termRequired: false,
                    sectionRequired: false,
                    termAttributes: ['classSectionTermId', 'term', 'classSectionsId'],
                    sectionAttributes: ['classSectionsId', 'academicYearId', 'sessionId'],
                    includeSectionTerms: false,
                }),
            ],
        });
    } catch (error) {
        console.error(`Error fetching student placement for ${studentId}:`, error);
        throw error;
    }
}

export async function getStudentForPromate(studentId) {
    try {
        const result = await scoped(model.studentModel).findOne({
            where: {
                studentId: studentId
            },
            include: [
                {
                    model: model.sessionModel,
                    as: "studentSession",
                    attributes: ["sessionId", "academicYearId"],
                    include: [
                        {
                            model: model.acedmicYearModel,
                            as: "sessionAcedmic",
                            attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate"],
                        },
                    ],
                },
                studentClassSectionTermWithSectionInclude({
                    sectionAttributes: ['classSectionsId', 'batchId', 'academicYearId', 'sessionId'],
                    includeSectionTerms: false,
                }),
            ],
        });
        return result;
    } catch (error) {
        console.error(`Error get student for promote ${studentId} :`, error);
        throw error;
    }
};

export async function getSemesterByCourseId(courseId) {
    try {
        return await getSemesterProgressionByCourseId(courseId);
    } catch (error) {
        console.error(`Error get semester By course Id ${courseId} :`, error);
        throw error;
    }
}

export async function getSemesterProgressionByCourseId(courseId) {
    const course = await scoped(model.courseModel).findOne({
        where: { courseId: Number(courseId) },
        attributes: ['courseId', 'termType', 'totalTerms', 'courseDuration'],
        raw: true,
    });
    if (!course) return [];
    return buildCourseTermOptions(course).map((opt) => ({
        term: opt.term,
        name: opt.name,
        termName: opt.termName,
        courseId: opt.courseId,
    }));
}

export async function getTargetClassSectionForPromotion(classSectionsId) {
    return model.classSectionModel.findOne({
        where: promotionClassSectionWhere({ classSectionsId }),
        attributes: [
            "classSectionsId",
            "courseId",
            "instituteId",
            "sessionId",
            "academicYearId",
            "specializationId",
        ],
        include: [classSectionTermsInclude()],
    });
}

export async function getNextAcedmicYearAfter(currentacademicYearId) {
    const current = await model.acedmicYearModel.findOne({
        where: { academicYearId: currentacademicYearId },
        attributes: ['academicYearId', 'universityId', 'startingDate', 'yearTitle'],
    });

    if (!current) {
        return null;
    }

    // Academic years are university-scoped; institute_id on the row reflects who created it
    // and can differ between consecutive years (see acedmic year backfill migration).
    const nextById = await model.acedmicYearModel.findOne({
        where: {
            universityId: current.universityId,
            academicYearId: { [Op.gt]: current.academicYearId },
        },
        attributes: ['academicYearId', 'yearTitle'],
        order: [['academicYearId', 'ASC']],
    });

    if (nextById) {
        return nextById;
    }

    // Fallback when ids are not sequential (legacy data)
    return model.acedmicYearModel.findOne({
        where: {
            universityId: current.universityId,
            startingDate: { [Op.gt]: current.startingDate },
        },
        attributes: ['academicYearId', 'yearTitle'],
        order: [['startingDate', 'ASC']],
    });
}

export async function getPromotionClassSections({
    courseId,
    batchId,
    term,
    specializationId,
    instituteId,
}) {
    const sectionWhere = {
        courseId: Number(courseId),
        ...(batchId != null && { batchId: Number(batchId) }),
        ...(instituteId != null && { instituteId: Number(instituteId) }),
    };

    if (specializationId != null) {
        sectionWhere[Op.or] = [{ specializationId }, { specializationId: null }];
    }

    return scoped(model.classSectionTermModel).findAll({
        where: { term: Number(term) },
        attributes: ['classSectionTermId', 'term', 'classSectionsId'],
        include: [{
            model: model.classSectionModel,
            as: 'classSection',
            where: sectionWhere,
            required: true,
            attributes: [
                'classSectionsId',
                'section',
                'sessionId',
                'batchId',
                'academicYearId',
                'specializationId',
                'year',
                'activeYear',
                'courseId',
                'instituteId',
            ],
        }],
        order: [[{ model: model.classSectionModel, as: 'classSection' }, 'section', 'ASC']],
    });
}

export async function updateStudentfeeStatus(studentId, data) {
    try {
        const existing = await assertScopedStudent(studentId);
        if (!existing) {
            return [0];
        }

        const result = await scoped(model.studentModel).update(data, {
            where: {
                studentId: studentId
            },
            individualHooks: true
        });
        return result;
    } catch (error) {
        console.error(`Error updating student details ${studentId} :`, error);
        throw error;
    }
};

export async function findInvoicesByStudentIds(studentIds, options = {}) {
    try {
        const { transaction } = options;
        if (!studentIds.length) return [];

        return await scoped(model.studentFeeInvoiceModel).findAll({
            where: {
                studentId: { [Op.in]: studentIds },
            },
            attributes: [
                "studentFeeInvoiceId",
                "studentId",
                "feePlanItemId",
                "paymentStatus",
                "status",
                "paidAmount",
            ],
            transaction,
        });
    } catch (error) {
        console.error("Error in findInvoicesByStudentIds:", error);
        throw error;
    }
}

// Build the WHERE and includes for the fee plan student list. All filters are optional.
function buildFeePlanStudentListQuery(filters = {}) {
    const { courseId, year, term, batchId, academicYearId } = filters;

    const where = {};
    if (courseId != null) {
        where.courseId = Number(courseId);
    }
    if (batchId != null) {
        where.studyBatchId = Number(batchId);
    }

    // Inner join the placement only when filtering by year/term.
    const filterByPlacement = year != null || term != null;

    const include = [
        {
            model: model.courseModel,
            as: 'course',
            attributes: ['courseId', 'courseName', 'termType'],
        },
        studentClassSectionTermWithSectionInclude({
            term: term != null ? Number(term) : undefined,
            sectionWhere: year != null ? { year: Number(year) } : undefined,
            sectionRequired: year != null,
            termRequired: filterByPlacement,
            sectionAttributes: ['classSectionsId', 'year', 'section'],
            includeSectionTerms: false,
        }),
        studentSessionWithAcademicYearInclude(),
    ];

    return { where, include };
}

// Total course fee per batch, summed in SQL: batchId -> totalFee.
async function getTotalFeeByBatch(batchIds) {
    if (!batchIds.length) {
        return {};
    }

    const rows = await scoped(model.feePlanItemModel).findAll({
        attributes: [
            'batchId',
            [fn('SUM', col('feePlanSubItems.amount')), 'totalFee'],
        ],
        where: { batchId: { [Op.in]: batchIds } },
        include: [{
            model: model.feePlanSubItemsModel,
            as: 'feePlanSubItems',
            attributes: [],
        }],
        group: ['batchId'],
        raw: true,
    });

    const totalFeeByBatch = {};
    for (const row of rows) {
        totalFeeByBatch[row.batchId] = toMoneyNumber(row.totalFee);
    }
    return totalFeeByBatch;
}

// Invoice count, paid count and paid amount per student, aggregated in SQL: studentId -> summary.
async function getInvoiceSummaryByStudent(studentIds) {
    if (!studentIds.length) {
        return {};
    }

    const totals = await scoped(model.studentFeeInvoiceModel).findAll({
        attributes: [
            'studentId',
            [fn('COUNT', col('student_fee_invoice_id')), 'total'],
            [fn('SUM', col('paid_amount')), 'paidAmount'],
        ],
        where: { studentId: { [Op.in]: studentIds } },
        group: ['studentId'],
        raw: true,
    });

    const paidCounts = await scoped(model.studentFeeInvoiceModel).findAll({
        attributes: [
            'studentId',
            [fn('COUNT', col('student_fee_invoice_id')), 'paid'],
        ],
        where: { studentId: { [Op.in]: studentIds }, paymentStatus: 'paid' },
        group: ['studentId'],
        raw: true,
    });

    const summaryByStudent = {};
    for (const row of totals) {
        summaryByStudent[row.studentId] = {
            total: Number(row.total),
            paid: 0,
            paidAmount: toMoneyNumber(row.paidAmount),
        };
    }
    for (const row of paidCounts) {
        if (summaryByStudent[row.studentId]) {
            summaryByStudent[row.studentId].paid = Number(row.paid);
        }
    }
    return summaryByStudent;
}

export async function getStudentsByFeePlanList(filters = {}) {
    try {
        const { page = 1, limit = 10 } = filters;

        const { where, include } = buildFeePlanStudentListQuery(filters);

        // All includes are to-one relations, so limit/offset pagination is safe in a single query.
        const { rows, count } = await scoped(model.studentModel).findAndCountAll({
            where,
            include,
            attributes: [
                'studentId',
                'firstName',
                'middleName',
                'lastName',
                'scholarNumber',
                'admissionNumber',
                'batchId',
                'studyBatchId',
                'courseId',
            ],
            order: [['scholarNumber', 'ASC'], ['studentId', 'ASC']],
            offset: (page - 1) * limit,
            limit,
            distinct: true,
            subQuery: false,
        });

        const studentIds = [];
        const batchIds = [];
        for (const row of rows) {
            studentIds.push(row.studentId);
            const activeBatchId = row.studyBatchId ?? row.batchId;
            if (activeBatchId != null && !batchIds.includes(activeBatchId)) {
                batchIds.push(activeBatchId);
            }
        }

        // Fee and invoice totals are aggregated in SQL, then keyed for O(1) lookup.
        const [totalFeeByBatch, invoiceSummaryByStudent] = await Promise.all([
            getTotalFeeByBatch(batchIds),
            getInvoiceSummaryByStudent(studentIds),
        ]);

        const students = [];
        for (const row of rows) {
            const student = row.get({ plain: true });
            const activeBatchId = student.studyBatchId ?? student.batchId;
            const summary = invoiceSummaryByStudent[student.studentId] ?? { total: 0, paid: 0, paidAmount: 0 };
            student.totalFee = totalFeeByBatch[activeBatchId] ?? 0;
            student.invoices = { total: summary.total, paid: summary.paid };
            student.paidAmount = summary.paidAmount;
            students.push(student);
        }

        return {
            students,
            totalCount: count,
            page,
            limit,
            totalPages: Math.ceil(count / limit),
        };
    } catch (error) {
        console.error('Error in getStudentsByFeePlanList:', error);
        throw error;
    }
}

export async function getEmptyFeeDetails(filters = {}) {
    try {
        const { courseId, sessionId, year, search, batchId, page = 1, limit = 10 } = filters;

        const batchFilter = whereEqualOrIn(batchId);
        const where = {
            studyBatchId: batchFilter !== undefined ? batchFilter : { [Op.is]: null },
            ...(courseId != null && { courseId }),
            ...(sessionId != null && { sessionId }),
        };

        if (search) {
            const like = `%${search}%`;
            where[Op.or] = [
                { firstName: { [Op.like]: like } },
                { lastName: { [Op.like]: like } },
                { middleName: { [Op.like]: like } },
                { scholarNumber: { [Op.like]: like } },
                { enrollNumber: { [Op.like]: like } },
                { admissionNumber: { [Op.like]: like } },
            ];
        }

        const classSectionInclude = year != null
            ? studentClassSectionTermWithSectionInclude({
                sectionWhere: { year: Number(year) },
                sectionRequired: true,
                termRequired: true,
            })
            : studentClassSectionTermWithSectionInclude();

        const sessionInclude = studentSessionWithAcademicYearInclude();

        const include = [
            {
                model: model.courseModel,
                as: "course",
                attributes: ["courseName", "courseCode"],
            },
            classSectionInclude,
            sessionInclude,
        ];

        // Filtering joins (year class section + session) drive which students match.
        const filterInclude = [classSectionInclude, sessionInclude];

        const offset = (page - 1) * limit;

        // Step 1: page over distinct student IDs matching the filter.
        const idRows = await scoped(model.studentModel).findAll({
            attributes: ["studentId"],
            where,
            include: filterInclude,
            offset,
            limit,
            order: [["studentId", "DESC"]],
            subQuery: false,
            raw: true,
        });
        const studentIds = idRows.map((row) => row.studentId);

        // Step 2: hydrate full rows for the paged IDs.
        let result = [];
        if (studentIds.length > 0) {
            const rows = await scoped(model.studentModel).findAll({
                where: { studentId: { [Op.in]: studentIds } },
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt", "createdBy"] },
                include,
                order: [["studentId", "DESC"]],
            });
            result = rows.map((row) => row.get({ plain: true }));
        }

        // Step 3: total count of matching students for pagination.
        const totalCount = await scoped(model.studentModel).count({
            where,
            include: filterInclude,
            distinct: true,
            col: 'student_id',
        });

        return {
            result,
            totalCount,
            page,
            limit,
            totalPages: Math.ceil(totalCount / limit),
        };
    } catch (error) {
        console.error('Error in getting feeplan details:', error);
        throw error;
    }
};

export async function getStudentSubject(studentId) {
    try {
        if (!(await assertStudentInRequestAcademicYear(studentId))) {
            return [];
        }

        return await scoped(model.studentModel).findAll({
            where: {
                studentId,
            },
            attributes: ["studentId", "firstName", "middleName", "lastName", "classSectionTermId", "courseId"],
            include: [
                studentClassSectionTermInclude,
                {
                    model: model.courseModel,
                    as: 'course',
                    attributes: ['courseId', 'termType', 'totalTerms'],
                },
            ],
        });
    } catch (error) {
        console.error('Error in getting feeplan details:', error);
        throw error;
    }
};

export async function getClassSectionRecord(courseId, classSectionId, batchId, options = {}) {
    try {
        const classSectionsId = Number(classSectionId);
        const classSectionWhere = { classSectionsId };
        if (courseId != null) {
            classSectionWhere.courseId = Number(courseId);
        }
        if (batchId != null) {
            classSectionWhere.batchId = Number(batchId);
        }
        if (options.year != null) {
            classSectionWhere.year = Number(options.year);
        }

        const classSection = await scoped(model.classSectionModel).findOne({
            where: classSectionWhere,
            attributes: [
                'classSectionsId',
                'courseId',
                'academicYearId',
                'batchId',
                'section',
                'expectedCapacity',
                'year',
            ],
            include: [
                classSectionTermsInclude(),
                {
                    model: model.batchModel,
                    as: 'batch',
                    attributes: ['batchId', 'batch'],
                },
            ],
        });

        if (!classSection) {
            const error = new Error('Class section not found for this course');
            error.statusCode = 404;
            throw error;
        }

        const plainSection = classSection.get ? classSection.get({ plain: true }) : classSection;
        const resolvedCourseId = Number(courseId || plainSection.courseId);
        const termRows = plainSection.classSectionTerms ?? [];
        const termIds = [];

        for (const row of termRows) {
            if (row.classSectionTermId != null) {
                termIds.push(row.classSectionTermId);
            }
        }

        let student = [];
        let totalStudentCount = 0;

        const pageNum = options.page ? Number(options.page) : null;
        const limitNum = options.limit ? Number(options.limit) : null;

        if (termIds.length) {
            const studentWhere = {
                classSectionTermId: { [Op.in]: termIds },
            };
            if (resolvedCourseId) {
                studentWhere.courseId = resolvedCourseId;
            }

            const queryOpts = {
                where: studentWhere,
                attributes: [
                    'studentId',
                    'firstName',
                    'middleName',
                    'lastName',
                    'scholarNumber',
                    'email',
                    'mobileNumber',
                    'phoneNumber',
                    'courseId',
                    'classSectionTermId',
                ],
                include: [
                    studentClassSectionTermWithSectionInclude({
                        includeSectionTerms: false,
                        termRequired: true,
                        sectionRequired: true,
                        sectionWhere: { classSectionsId },
                    }),
                ],
                order: [['studentId', 'ASC']],
            };

            if (pageNum && limitNum) {
                totalStudentCount = await scoped(model.studentModel).count({
                    where: studentWhere,
                    include: queryOpts.include,
                    distinct: true,
                });
                queryOpts.limit = limitNum;
                queryOpts.offset = (pageNum - 1) * limitNum;
            }

            student = await scoped(model.studentModel).findAll(queryOpts);
            if (!pageNum || !limitNum) {
                totalStudentCount = student.length;
            }
        }

        const teacher = await model.teacherSectionMappingModel.findAll({
            where: {
                classSectionsId,
            },
            attributes: ['teacherSectionMappingId', 'classSectionsId', 'userId', 'isCordinatory'],
            include: [
                {
                    model: model.employeeModel,
                    as: 'employeeData',
                    attributes: ['userId', 'employeeId', 'employeeName', 'fatherName', 'motherName', 'employeeCode', 'departmentId', 'employmentType', 'dateOfBirth', 'pickColor'],
                    where: buildScope(model.employeeModel),
                    required: true,
                    include: [
                        {
                            model: model.teacherSubjectMappingModel,
                            as: 'teacherEmployeeData',
                            attributes: ['teacherSubjectMappingId', 'subjectId'],
                            include: [
                                {
                                    model: model.subjectModel,
                                    as: 'employeeSubject',
                                    attributes: ['subjectId', 'subjectName', 'subjectCode', 'subjectType'],
                                    where: buildScope(model.subjectModel),
                                },
                            ],
                        },
                    ],
                },
            ],
        });

        return {
            classSection,
            student,
            teacher,
            termRows,
            totalStudentCount,
            page: pageNum,
            limit: limitNum,
        };
    } catch (error) {
        console.error('Error in getting class record details:', error);
        throw error;
    }
};

/**
 * classSectionsId → class term + courseId → subjectIds via curriculum_subject_term_mapping
 */
export async function getSubjectIdsByClassSection(classSectionsId) {
    try {
        const section = await scoped(model.classSectionModel).findOne({
            where: { classSectionsId: Number(classSectionsId) },
            attributes: ['classSectionsId', 'courseId', 'year'],
            include: [classSectionTermsInclude()],
        });
        if (!section) return [];

        const plain = section.get ? section.get({ plain: true }) : section;
        const term = resolveProgramTerm(plain);
        if (term == null || !plain.courseId) return [];

        const rows = await model.curriculumSubjectTermMappingModel.findAll({
            where: { term: Number(term) },
            attributes: ['subjectId'],
            include: [
                {
                    model: model.curriculumModel,
                    as: 'curriculum',
                    attributes: [],
                    required: true,
                    where: {
                        ...buildScope(model.curriculumModel),
                        courseId: Number(plain.courseId),
                    },
                },
            ],
            raw: true,
        });

        const subjectIds = [];
        const seen = new Set();
        for (const row of rows) {
            const subjectId = Number(row.subjectId);
            if (seen.has(subjectId)) continue;
            seen.add(subjectId);
            subjectIds.push(subjectId);
        }
        return subjectIds;
    } catch (error) {
        console.error('Error in getSubjectIdsByClassSection:', error);
        throw error;
    }
}

export async function getStudentDetailsRepository(studentId) {
    try {
        if (!(await assertStudentInRequestAcademicYear(studentId))) {
            return null;
        }

        return await scoped(model.studentModel).findOne({
            where: { studentId },
            attributes: ['studentId', 'courseId', 'classSectionTermId'],
            include: [
                studentClassSectionTermWithSectionInclude(),
            ],
        });

    } catch (error) {
        console.error("Error in getStudentDetailsRepository:", error);
        throw error;
    }
}

export async function getStudentsByPlacement(placement, timeTableCellDateWiseId, options = {}) {
    try {
        const classSectionTermId = placement.classSectionTermId;
        const academicGroupId = placement.academicGroupId;

        let whereClause = {};
        let extraIncludes = [];

        if (academicGroupId) {
            extraIncludes.push({
                model: model.academicGroupStudentModel,
                as: 'academicGroupStudents',
                where: { academicGroupId: Number(academicGroupId) },
                required: true,
            });
        } else if (classSectionTermId) {
            whereClause.classSectionTermId = Number(classSectionTermId);
        } else {
            return [];
        }

        const attendanceStatus = options?.attendanceStatus && options.attendanceStatus.length > 0
            ? options.attendanceStatus
            : null;

        const attendanceWhere = Array.isArray(timeTableCellDateWiseId)
            ? { timeTableCellDateWiseId: { [Op.in]: timeTableCellDateWiseId.map(Number) } }
            : { timeTableCellDateWiseId: Number(timeTableCellDateWiseId) };

        if (attendanceStatus) {
            attendanceWhere.attendanceStatus = { [Op.in]: attendanceStatus };
        }

        const students = await scoped(model.studentModel).findAll({
            where: whereClause,
            attributes: [
                "studentId",
                "scholarNumber",
                "enrollNumber",
                "admissionNumber",
                "firstName",
                "lastName",
                "classSectionTermId",
            ],
            include: [
                ...extraIncludes,
                studentSessionWithAcademicYearInclude(),
                studentClassSectionTermWithSectionInclude({
                    classSectionTermId: classSectionTermId ? Number(classSectionTermId) : undefined,
                    termRequired: false,
                    sectionRequired: false,
                    sectionWhere: buildScope(model.classSectionModel),
                    sectionAttributes: ["classSectionsId", "section", "year"],
                }),
                {
                    model: model.courseModel,
                    as: "course",
                    attributes: ["courseId", "courseName", "courseCode", "termType"],
                },
                {
                    model: model.attendanceModel,
                    as: "studentAttendance",
                    separate: true,
                    attributes: [
                        "attendanceId",
                        "attendanceStatus",
                        "notes",
                        "description",
                        "date",
                        "timeTableCellDateWiseId",
                        "timeTableCellId",
                    ],
                    where: attendanceWhere,
                    required: attendanceStatus ? true : false,
                },
            ],
        });

        return students;

    } catch (error) {
        console.error("Repository Error:", error);
        throw error;
    }
}

export async function getScopedExamScheduleForEvaluation(examScheduleId) {
    return scoped(model.examScheduleModel).findOne({
        where: { examScheduleId },
        attributes: ["examScheduleId", "term", "batchId", "curriculumSubjectTermMappingId", "examinationSessionId"],
        include: [
            {
                model: model.batchModel,
                as: "batch",
                attributes: ["batchId", "sessionId", "courseId"],
                required: false,
            },
            {
                model: model.examinationSessionModel,
                as: "examinationSession",
                attributes: ["examinationSessionId", "sessionId", "courseId"],
                required: false,
            },
        ],
    });
}

export async function getStudentsWithAnswerSheetStatus(sessionId, courseId, term, examScheduleId) {
    const sessionFilter = Number(sessionId);
    const courseFilter = Number(courseId);
    const termFilter = Number(term);

    if (!Number.isFinite(sessionFilter) || !Number.isFinite(courseFilter) || !Number.isFinite(termFilter)) {
        return [];
    }

    const sectionWhere = {
        sessionId: sessionFilter,
        courseId: courseFilter,
        ...buildScope(model.classSectionModel),
    };
    const answerSheetWhere = {
        examScheduleId: Number(examScheduleId),
        ...buildScope(model.answerSheetQrModel),
    };

    return scoped(model.studentModel).findAll({
        attributes: [
            "studentId",
            "firstName",
            "middleName",
            "lastName",
            "enrollNumber",
            "scholarNumber",
            "admissionNumber",
            "classSectionTermId",
        ],
        include: [
            studentSessionWithAcademicYearInclude(),
            studentClassSectionTermWithSectionInclude({
                term: termFilter,
                termRequired: true,
                sectionRequired: true,
                sectionWhere,
                includeSectionTerms: false,
                termAttributes: ["classSectionTermId", "term", "classSectionsId"],
                sectionAttributes: ["classSectionsId", "year", "section", "sessionId", "courseId"],
            }),
            {
                model: model.answerSheetQrModel,
                as: "answerSheetQrs",
                attributes: ["id", "studentId", "examScheduleId"],
                where: answerSheetWhere,
                required: false,
            },
        ],
        order: [["firstName", "ASC"], ["studentId", "ASC"]],
    });
}

export async function countStudentCountsByBatches(allBatchIds) {
    if (!allBatchIds || allBatchIds.length === 0) return new Map();
    const counts = await scoped(model.studentModel).findAll({
        where: { studyBatchId: { [Op.in]: allBatchIds } },
        attributes: ['studyBatchId', [Sequelize.fn('COUNT', Sequelize.col('student_id')), 'total']],
        group: ['studyBatchId'],
        raw: true,
    });
    const map = new Map();
    for (const c of counts) {
        map.set(Number(c.studyBatchId), Number(c.total || 0));
    }
    return map;
}

export async function countStudentsInActiveYearClassSections(batchId, classSectionIdsInCurrentYear) {
    if (!classSectionIdsInCurrentYear || classSectionIdsInCurrentYear.length === 0) return 0;
    return await scoped(model.studentModel).count({
        where: { studyBatchId: batchId },
        include: [
            {
                model: model.classSectionTermModel,
                as: 'studentClassSectionTerm',
                required: true,
                where: { classSectionsId: { [Op.in]: classSectionIdsInCurrentYear } },
            },
        ],
    });
}

export async function getStudentsForQrPdf(filters = {}) {
    const where = {};

    if (filters.studentId) {
        where.studentId = Number(filters.studentId);
    } else if (filters.studentIds) {
        const ids = Array.isArray(filters.studentIds)
            ? filters.studentIds.map(Number).filter(Number.isFinite)
            : String(filters.studentIds).split(',').map((s) => Number(s.trim())).filter(Number.isFinite);
        if (ids.length > 0) {
            where.studentId = { [Op.in]: ids };
        }
    }

    if (filters.courseId) {
        where.courseId = Number(filters.courseId);
    }
    if (filters.batchId) {
        where.studyBatchId = Number(filters.batchId);
    }
    if (filters.classSectionTermId) {
        where.classSectionTermId = Number(filters.classSectionTermId);
    }

    const limit = filters.limit ? Math.min(Number(filters.limit), 2000) : 500;

    const rows = await scoped(model.studentModel).findAll({
        where,
        attributes: [
            'studentId',
            'uuid',
            'scholarNumber',
            'enrollNumber',
            'firstName',
            'middleName',
            'lastName',
            'courseId',
            'batchId',
            'studyBatchId',
            'classSectionTermId',
        ],
        include: [
            {
                model: model.courseModel,
                as: 'course',
                attributes: ['courseId', 'courseName'],
            },
            {
                model: model.batchModel,
                as: 'batch',
                attributes: ['batchId', 'batch'],
            },
            {
                model: model.batchModel,
                as: 'studyBatch',
                attributes: ['batchId', 'batch'],
            },
            studentClassSectionTermWithSectionInclude({
                includeSectionTerms: false,
                sectionAttributes: ['classSectionsId', 'section', 'year'],
            }),
        ],
        order: [['studentId', 'ASC']],
        limit,
    });

    return rows.map((r) => r.get({ plain: true }));
}

export async function getStudentByUuid(uuid) {
    if (!uuid) return null;

    const student = await scoped(model.studentModel).findOne({
        where: { uuid },
        attributes: {
            exclude: ['createdAt', 'updatedAt', 'deletedAt'],
        },
        include: [
            {
                model: model.courseModel,
                as: 'course',
                attributes: ['courseId', 'courseName', 'courseCode'],
            },
            {
                model: model.batchModel,
                as: 'batch',
                attributes: ['batchId', 'batch'],
            },
            {
                model: model.batchModel,
                as: 'studyBatch',
                attributes: ['batchId', 'batch'],
            },
            {
                model: model.instituteModel,
                as: 'institute',
                attributes: ['instituteId', 'instituteName'],
            },
            {
                model: model.campusModel,
                as: 'campus',
                attributes: ['campusId', 'campusName'],
            },
            studentClassSectionTermWithSectionInclude({
                includeSectionTerms: false,
                sectionAttributes: ['classSectionsId', 'section', 'year'],
            }),
        ],
    });

    if (!student) return null;
    return student.get({ plain: true });
}






