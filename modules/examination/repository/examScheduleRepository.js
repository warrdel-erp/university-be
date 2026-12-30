import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { lookupStudentCount, buildTermCohortGroupKey } from "../../../utility/studentCount.js";
import * as studentCountRepository from "../../../modules/student/repository/studentCountRepository.js";
import * as examinationSessionStudentSubjectRepository from "./examinationSessionStudentSubjectRepository.js";
import { curriculumBatchTermScheduleInclude } from "../../../modules/academics/repository/curriculumBatchTermRepository.js";
import {
    EXAM_SCHEDULE_ACTIVE_STATUSES,
    EXAM_SCHEDULE_INACTIVE_STATUSES,
} from "../../../constant.js";

async function assertScopedRoomCapacity(examScheduleRoomCapacityId, transaction) {
    return model.examScheduleRoomCapacityModel.findOne({
        where: { examScheduleRoomCapacityId },
        attributes: ['examScheduleRoomCapacityId'],
        transaction,
        include: [{
            model: model.examScheduleModel,
            as: 'examSchedule',
            required: true,
            where: buildScope(model.examScheduleModel),
            attributes: ['examScheduleId'],
        }],
    });
}

export async function getExamSchedules(filters = {}) {
    try {
        const { subjectId, examSetupTypeTermId, examinationSessionId, courseId, term, sessionId, batchId, scheduledStatus, includeAll } = filters;

        const result = await scoped(model.examScheduleModel).findAll({
            where: {
                ...(subjectId && { subjectId }),
                ...(examinationSessionId != null && { examinationSessionId: Number(examinationSessionId) }),
                ...(term && { term: Number(term) }),
                ...(examSetupTypeTermId && { examSetupTypeTermId }),
                ...(batchId && { batchId: Number(batchId) }),
                ...(scheduledStatus
                    ? { scheduledStatus }
                    : !includeAll && {
                          scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
                      }),
            },
            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            include: [
                {
                    model: model.examScheduleRoomCapacityModel,
                    as: "roomCapacities",
                    include: [
                        {
                            model: model.classRoomModel,
                            as: "classRoom",
                            attributes: ["classRoomSectionId", "roomNumber", "capacity", "examCapacity"],
                        },
                    ],
                },
                {
                    model: model.teacherExamAssignmentModel,
                    as: "teacherAssignments",
                    include: [
                        {
                            model: model.employeeModel, as: "teacherEmployee",
                            attributes: ["employeeName", "employeeId", "userId"],
                        },
                    ],
                },
                {
                    model: model.subjectModel,
                    as: "subjectSchedule",
                    attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
                    where: {
                        ...(courseId && { courseId: Number(courseId) }),
                    },
                    required: !!courseId,
                },
                {
                    model: model.batchModel,
                    as: "batch",
                    attributes: ["batchId", "batch", "sessionId", "status"],
                    where: {
                        ...(sessionId && { sessionId: Number(sessionId) }),
                    },
                    required: !!sessionId,
                    include: [
                        {
                            model: model.sessionModel,
                            as: "session",
                            attributes: ["sessionId", "sessionName"],
                            required: false,
                        },
                    ],
                },
                {
                    model: model.curriculumSubjectTermMappingModel,
                    as: "curriculumSubjectTermMapping",
                    attributes: ["curriculumSubjectTermMappingId", "curriculumId", "term", "subjectId"],
                },
                {
                    model: model.examinationSessionModel,
                    as: "examinationSession",
                    attributes: ["examinationSessionId", "assessmentTypeId", "executionType", "executionProfile"],
                    include: [
                        {
                            model: model.examSetupTypeModel,
                            as: "assessmentType",
                            attributes: ["examSetupTypeId", "examName", "examCode", "examCategory", "managedBy"],
                        }
                    ]
                },
            ],
        });

        return result;
    } catch (error) {
        console.error("Error fetching exam schedules:", error);
        throw error;
    }
}

export async function getExamScheduleExists(examScheduleId) {
    return await scoped(model.examScheduleModel).findByPk(examScheduleId, {
        attributes: ["examScheduleId"],
    });
}

export async function getExamScheduleById(examScheduleId, options = {}) {
    try {
        const result = await scoped(model.examScheduleModel).findByPk(examScheduleId, {
            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            transaction: options.transaction,
            include: [
                {
                    model: model.examScheduleRoomCapacityModel,
                    as: "roomCapacities",
                    include: [
                        {
                            model: model.classRoomModel,
                            as: "classRoom",
                            attributes: ["classRoomSectionId", "roomNumber", "capacity", "examCapacity"],
                        },
                        {
                            model: model.studentExamSeatModel,
                            as: "seats",
                            attributes: ["studentExamSeatId", "row", "column"],
                            include: [
                                {
                                    model: model.studentModel,
                                    as: "student",
                                    attributes: ["studentId", "firstName", "middleName", "lastName", "scholarNumber", "enrollNumber", "rollNumber", "admissionNumber"],
                                },
                            ],
                        },
                    ],
                },
                {
                    model: model.subjectModel,
                    as: "subjectSchedule",
                    attributes: ["subjectId", "subjectName", "subjectCode", "courseId"],
                },
                {
                    model: model.batchModel,
                    as: "batch",
                    attributes: ["batchId", "batch", "sessionId", "status"],
                    include: [
                        {
                            model: model.sessionModel,
                            as: "session",
                            attributes: ["sessionId", "sessionName"],
                            required: false,
                        },
                    ],
                },
                {
                    model: model.curriculumSubjectTermMappingModel,
                    as: "curriculumSubjectTermMapping",
                    attributes: ["curriculumSubjectTermMappingId", "curriculumId", "term", "subjectId"],
                },
            ],
        });

        return result;
    } catch (error) {
        console.error("Error fetching exam schedule by id:", error);
        throw error;
    }
}

export async function getStudentCountsByGroups(groups) {
    try {
        const countMap = new Map();
        const unique = [];
        const seen = new Set();
        for (const group of groups || []) {
            const key = buildTermCohortGroupKey(group);
            if (seen.has(key)) continue;
            seen.add(key);
            unique.push(group);
        }

        await Promise.all(
            unique.map(async (group) => {
                countMap.set(
                    buildTermCohortGroupKey(group),
                    await studentCountRepository.countTermCohortStudents(group),
                );
            }),
        );

        const counts = [];
        for (const group of groups || []) {
            counts.push({
                ...group,
                studentCount: lookupStudentCount(countMap, group),
            });
        }
        return counts;
    } catch (error) {
        console.error("Error fetching student counts by groups:", error);
        throw error;
    }
}

export async function getStudentCountByGroup(sessionId, courseId, term, academicYearId, options = {}) {
    try {
        return studentCountRepository.countTermCohortStudents(
            {
                sessionId,
                courseId,
                term,
                academicYearId,
                batchYear: options.batchYear,
                yearNumber: options.yearNumber,
            },
            options,
        );
    } catch (error) {
        console.error("Error fetching student count by group:", error);
        throw error;
    }
}

export async function getStudentsForSchedule(sessionId, courseId, term, academicYearId, options = {}) {
    try {
        return studentCountRepository.findTermCohortStudents(
            {
                sessionId: Number(sessionId),
                courseId: Number(courseId),
                term: Number(term),
                academicYearId: Number(academicYearId),
                batchYear: options.batchYear != null ? Number(options.batchYear) : null,
                yearNumber: options.yearNumber != null ? Number(options.yearNumber) : null,
            },
            options,
        );
    } catch (error) {
        console.error("Error fetching students for schedule:", error);
        throw error;
    }
}

export async function getStudentsForSchedulePaginated(
    sessionId,
    courseId,
    term,
    academicYearId,
    {
      page = 1,
      limit = 10,
      search,
      batchYear,
      yearNumber,
    } = {},
) {
    const { rows, totalCount } = await studentCountRepository.findTermCohortStudents(
        {
            sessionId: Number(sessionId),
            courseId: Number(courseId),
            term: Number(term),
            academicYearId: Number(academicYearId),
            batchYear: batchYear != null ? Number(batchYear) : null,
            yearNumber: yearNumber != null ? Number(yearNumber) : null,
        },
        { page, limit, search },
    );
    return {
        result: rows,
        totalCount,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(totalCount / Number(limit)) || 0,
    };
}

export async function allocateSeats(allocations, transaction) {
    try {
        const capacityIds = [...new Set(allocations.map(a => a.examScheduleRoomCapacityId))];
        if (capacityIds.length > 0) {
            const count = await model.examScheduleRoomCapacityModel.count({
                where: {
                    examScheduleRoomCapacityId: { [Op.in]: capacityIds },
                    ...buildScope(model.examScheduleRoomCapacityModel)
                },
                include: [{
                    model: model.examScheduleModel,
                    as: 'examSchedule',
                    required: true,
                    where: buildScope(model.examScheduleModel)
                }],
                transaction
            });
            if (count !== capacityIds.length) {
                throw new Error('Exam schedule room capacity not found');
            }
        }
        return await model.studentExamSeatModel.bulkCreate(allocations, { transaction, individualHooks: true });
    } catch (error) {
        console.error("Error allocating seats:", error);
        throw error;
    }
}

export async function clearExistingAllocations(examScheduleRoomCapacityIds, transaction) {
    try {
        if (examScheduleRoomCapacityIds.length > 0) {
            const count = await model.examScheduleRoomCapacityModel.count({
                where: {
                    examScheduleRoomCapacityId: { [Op.in]: examScheduleRoomCapacityIds },
                    ...buildScope(model.examScheduleRoomCapacityModel)
                },
                include: [{
                    model: model.examScheduleModel,
                    as: 'examSchedule',
                    required: true,
                    where: buildScope(model.examScheduleModel)
                }],
                transaction
            });
            if (count !== examScheduleRoomCapacityIds.length) {
                throw new Error('Exam schedule room capacity not found');
            }
        }
        return await model.studentExamSeatModel.destroy({
            where: {
                examScheduleRoomCapacityId: { [Op.in]: examScheduleRoomCapacityIds },
            },
            transaction,
            individualHooks: true,
        });
    } catch (error) {
        console.error("Error clearing existing allocations:", error);
        throw error;
    }
}

export async function getExamScheduleIdBySubject(subjectId, sessionId, batchId) {
    const schedule = await scoped(model.examScheduleModel).findOne({
        where: {
            subjectId,
            scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
            ...(batchId && { batchId }),
        },
        include: sessionId ? [
            {
                model: model.batchModel,
                as: "batch",
                where: { sessionId: Number(sessionId) },
                required: true,
                attributes: [],
            }
        ] : [],
        attributes: ["examScheduleId"],
        raw: true,
    });
    return schedule?.examScheduleId || null;
}

export async function getStudentSeatAllocationsBySchedule(examScheduleId) {
    return await model.studentExamSeatModel.findAll({
        include: [
            {
                model: model.examScheduleRoomCapacityModel,
                as: "roomCapacity",
                where: { examScheduleId },
                include: [
                    {
                        model: model.classRoomModel,
                        as: "classRoom",
                        attributes: ["roomNumber"],
                    }
                ]
            }
        ]
    });
}

export async function findAndCountAllocatedSeatsByFilters(filters = {}, options = {}) {
    const {
        examScheduleId,
        examScheduleRoomCapacityId,
        classRoomSectionId,
        search,
        page = 1,
        limit = 10,
    } = filters;

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 10);
    const offset = (pageNum - 1) * limitNum;

    const seatWhere = {};
    if (examScheduleRoomCapacityId) {
        seatWhere.examScheduleRoomCapacityId = Number(examScheduleRoomCapacityId);
    }

    const roomCapacityWhere = {};
    if (examScheduleId) {
        roomCapacityWhere.examScheduleId = Number(examScheduleId);
    }
    if (classRoomSectionId) {
        roomCapacityWhere.classRoomSectionId = Number(classRoomSectionId);
    }

    const studentWhere = {};
    if (search && String(search).trim()) {
        const query = `%${String(search).trim()}%`;
        studentWhere[Op.or] = [
            { scholarNumber: { [Op.like]: query } },
            { enrollNumber: { [Op.like]: query } },
            { firstName: { [Op.like]: query } },
            { lastName: { [Op.like]: query } },
            { fatherName: { [Op.like]: query } },
        ];
    }

    const { count, rows } = await model.studentExamSeatModel.findAndCountAll({
        where: seatWhere,
        include: [
            {
                model: model.examScheduleRoomCapacityModel,
                as: "roomCapacity",
                where: Object.keys(roomCapacityWhere).length > 0 ? roomCapacityWhere : undefined,
                required: true,
                include: [
                    {
                        model: model.classRoomModel,
                        as: "classRoom",
                        attributes: [
                            "classRoomSectionId",
                            "roomNumber",
                            "capacity",
                            "examCapacity",
                            "examCapacityColumns",
                        ],
                        required: false,
                    },
                ],
            },
            {
                model: model.studentModel,
                as: "student",
                where: Object.keys(studentWhere).length > 0 ? studentWhere : undefined,
                required: true,
                include: [
                    {
                        model: model.courseModel,
                        as: "course",
                        attributes: ["courseId", "courseName", "courseCode"],
                        required: false,
                    },
                    {
                        model: model.batchModel,
                        as: "batch",
                        attributes: ["batchId", "batch"],
                        required: false,
                    },
                ],
            },
        ],
        order: [
            [{ model: model.examScheduleRoomCapacityModel, as: "roomCapacity" }, "orderKey", "ASC"],
            ["row", "ASC"],
            ["column", "ASC"],
        ],
        limit: limitNum,
        offset,
        distinct: true,
        transaction: options.transaction,
    });

    return { count, rows, page: pageNum, limit: limitNum };
}

/**
 * Fetch students for exam schedule using batchId + term:
 * 1. Find classSectionTermIds for batchId and term
 * 2. Find students where batchId = batchId and classSectionTermId IN (classSectionTermIds)
 */
export async function findStudentsByBatchAndTerm(batchId, term, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    const bId = Number(batchId);
    const tNum = Number(term);
    if (!bId || !tNum) return [];

    const cstRows = await model.classSectionTermModel.findAll({
        attributes: ["classSectionTermId"],
        where: { term: tNum },
        include: [
            {
                model: model.classSectionModel,
                as: "classSection",
                attributes: ["classSectionsId", "batchId"],
                required: true,
                where: {
                    batchId: bId,
                    ...buildScope(model.classSectionModel),
                },
            },
        ],
        raw: true,
        transaction: tx,
    });

    const classSectionTermIds = cstRows.map((r) => Number(r.classSectionTermId)).filter(Boolean);
    if (!classSectionTermIds.length) {
        return [];
    }

    return await model.studentModel.findAll({
        where: {
            studyBatchId: bId,
            classSectionTermId: { [Op.in]: classSectionTermIds },
            ...buildScope(model.studentModel),
        },
        attributes: [
            "studentId",
            "scholarNumber",
            "enrollNumber",
            "firstName",
            "middleName",
            "lastName",
            "batchId",
            "studyBatchId",
            "classSectionTermId",
        ],
        order: [
            ["scholarNumber", "ASC"],
            ["firstName", "ASC"],
            ["lastName", "ASC"],
            ["studentId", "ASC"],
        ],
        transaction: tx,
    });
}

/**
 * Fetch additionally added (copied) students mapped to an examination session
 * and optional term from `examination_session_student`.
 */
export async function findAdditionalStudentsBySessionAndTerm(
    examinationSessionId,
    term = null,
    options = {},
) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    const essId = Number(examinationSessionId);
    if (!essId) return [];

    const essWhere = {
        examinationSessionId: essId,
        isAddedAdditionally: true,
        isActive: true,
    };

    const tNum = term != null ? Number(term) : null;
    if (tNum) {
        const estRows = await scoped(model.examinationSessionTermModel).findAll({
            where: {
                examinationSessionId: essId,
                term: tNum,
            },
            attributes: ["examinationSessionTermId"],
            raw: true,
            transaction: tx,
        });
        const estIds = estRows
            .map((r) => Number(r.examinationSessionTermId))
            .filter(Boolean);
        if (!estIds.length) {
            return [];
        }
        essWhere.examinationSessionTermId = { [Op.in]: estIds };
    }

    const rows = await scoped(model.examinationSessionStudentModel).findAll({
        where: essWhere,
        attributes: ["studentId"],
        include: [
            {
                model: model.studentModel,
                as: "student",
                required: true,
                where: buildScope(model.studentModel),
                attributes: [
                    "studentId",
                    "scholarNumber",
                    "enrollNumber",
                    "firstName",
                    "middleName",
                    "lastName",
                    "batchId",
                    "studyBatchId",
                    "classSectionTermId",
                ],
            },
        ],
        transaction: tx,
    });

    const students = [];
    for (const row of rows) {
        if (row.student) {
            students.push(row.student);
        }
    }
    return students;
}

export async function findStudentsByBatchAndTermPaginated(batchId, term, {
    page = 1,
    limit = 10,
    search,
    transaction,
} = {}) {
    const tx = transaction || undefined;
    const bId = Number(batchId);
    const tNum = Number(term);
    if (!bId || !tNum) return { rows: [], totalCount: 0 };

    const cstRows = await model.classSectionTermModel.findAll({
        attributes: ["classSectionTermId"],
        where: { term: tNum },
        include: [
            {
                model: model.classSectionModel,
                as: "classSection",
                attributes: ["classSectionsId", "batchId"],
                required: true,
                where: {
                    batchId: bId,
                    ...buildScope(model.classSectionModel),
                },
            },
        ],
        raw: true,
        transaction: tx,
    });

    const classSectionTermIds = cstRows.map((r) => Number(r.classSectionTermId)).filter(Boolean);
    if (!classSectionTermIds.length) {
        return { rows: [], totalCount: 0 };
    }

    const where = {
        studyBatchId: bId,
        classSectionTermId: { [Op.in]: classSectionTermIds },
        ...buildScope(model.studentModel),
    };

    if (search && String(search).trim()) {
        const query = `%${String(search).trim()}%`;
        where[Op.or] = [
            { scholarNumber: { [Op.like]: query } },
            { enrollNumber: { [Op.like]: query } },
            { firstName: { [Op.like]: query } },
            { lastName: { [Op.like]: query } },
            { fatherName: { [Op.like]: query } },
        ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Number(limit) || 10);
    const offset = (pageNum - 1) * limitNum;

    const { count, rows } = await model.studentModel.findAndCountAll({
        where,
        attributes: [
            "studentId",
            "scholarNumber",
            "enrollNumber",
            "firstName",
            "middleName",
            "lastName",
            "fatherName",
            "batchId",
            "studyBatchId",
            "classSectionTermId",
            "courseId",
        ],
        include: [
            {
                model: model.courseModel,
                as: "course",
                attributes: ["courseId", "courseName", "courseCode"],
                required: false,
            },
        ],
        order: [
            ["scholarNumber", "ASC"],
            ["firstName", "ASC"],
            ["lastName", "ASC"],
            ["studentId", "ASC"],
        ],
        limit: limitNum,
        offset,
        distinct: true,
        transaction: tx,
    });

    return { rows, totalCount: count };
}

export async function getExamScheduleForRoomAssignment(examScheduleId, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    return await scoped(model.examScheduleModel).findByPk(examScheduleId, {
        attributes: [
            "examScheduleId",
            "universityId",
            "instituteId",
            "examDate",
            "examTime",
            "duration",
            "examinationSessionSlotId",
            "batchId",
            "curriculumSubjectTermMappingId",
            "subjectId",
            "term",
            "examinationSessionId",
            "assessmentPlanSubjectMappingId",
            "published",
            "scheduledStatus",
        ],
        include: [
            {
                model: model.examinationSessionSlotModel,
                as: "examinationSessionSlot",
                attributes: ["examinationSessionSlotId", "startTime", "endTime", "durationMinutes"],
                required: false,
                paranoid: true,
            },
            {
                model: model.batchModel,
                as: "batch",
                attributes: ["batchId", "batch", "sessionId"],
                required: false,
                include: [
                    {
                        model: model.sessionModel,
                        as: "session",
                        attributes: ["sessionId", "sessionName", "courseId"],
                        required: false,
                    },
                ],
            },
            {
                model: model.curriculumSubjectTermMappingModel,
                as: "curriculumSubjectTermMapping",
                attributes: ["curriculumSubjectTermMappingId", "curriculumId", "term", "subjectId"],
                required: false,
            },
        ],
        transaction: tx,
    });
}

export async function getRoomsForAssignmentLookup(roomIds, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    const rows = await scoped(model.classRoomModel).findAll({
        where: { classRoomSectionId: { [Op.in]: roomIds } },
        attributes: [
            "classRoomSectionId",
            "roomNumber",
            "capacity",
            "examCapacity",
            "examCapacityColumns",
        ],
        transaction: tx,
    });
    const map = new Map();
    for (const r of rows) {
        map.set(r.classRoomSectionId, r.get({ plain: true }));
    }
    return map;
}

export async function getAlreadyAssignedRoomCapacity(examScheduleId, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    const result = await model.examScheduleRoomCapacityModel.sum("capacity", {
        where: { examScheduleId },
        transaction: tx,
    });
    return result || 0;
}

export async function getOccupiedRoomSlotCapacity(classRoomSectionId, examDate, examinationSessionSlotId, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    const excludeExamScheduleId = options?.excludeExamScheduleId;
    const where = {
        classRoomSectionId,
    };
    const scheduleWhere = {
        examDate,
        scheduledStatus: { [Op.notIn]: EXAM_SCHEDULE_INACTIVE_STATUSES },
    };
    if (examinationSessionSlotId != null) {
        scheduleWhere.examinationSessionSlotId = examinationSessionSlotId;
    }
    if (excludeExamScheduleId != null) {
        scheduleWhere.examScheduleId = { [Op.ne]: Number(excludeExamScheduleId) };
    }
    const result = await model.examScheduleRoomCapacityModel.sum("capacity", {
        where,
        include: [
            {
                model: model.examScheduleModel,
                as: "examSchedule",
                attributes: [],
                where: scheduleWhere,
                required: true,
            },
        ],
        transaction: tx,
    });
    return result || 0;
}

export async function bulkCreateRoomAssignments(assignments, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    return await model.examScheduleRoomCapacityModel.bulkCreate(assignments, {
        transaction: tx,
        individualHooks: true,
    });
}

export async function getExistingSeatPositionsBySchedule(examScheduleId, transaction = null) {
    const seats = await model.studentExamSeatModel.findAll({
        attributes: ["studentId", "row", "column"],
        include: [
            {
                model: model.examScheduleRoomCapacityModel,
                as: "roomCapacity",
                attributes: ["classRoomSectionId"],
                where: { examScheduleId: Number(examScheduleId) },
                required: true,
            },
        ],
        transaction,
    });

    const seatMap = new Map();
    for (const seat of seats) {
        seatMap.set(Number(seat.studentId), {
            classRoomSectionId: Number(seat.roomCapacity?.classRoomSectionId),
            row: Number(seat.row),
            column: Number(seat.column),
        });
    }
    return seatMap;
}

export async function getRoomsByExamScheduleId(examScheduleId, options = {}) {
    const tx = options?.transaction || (options && options.commit ? options : undefined);
    return await model.examScheduleRoomCapacityModel.findAll({
        where: { examScheduleId },
        include: [
            {
                model: model.classRoomModel,
                as: "classRoom",
            },
        ],
        order: [["orderKey", "ASC"]],
        transaction: tx,
    });
}

export async function hasStudentSubjectMappings(
    examScheduleId,
    examinationSessionId = null,
    options = {},
) {
    return examinationSessionStudentSubjectRepository.hasMappingsForExamSchedule(
        examScheduleId,
        examinationSessionId,
        options,
    );
}

export async function getMappedSessionIds(examinationSessionIds = [], options = {}) {
    return examinationSessionStudentSubjectRepository.getMappedSessionIds(
        examinationSessionIds,
        options,
    );
}

export async function countActiveMappedStudentsByExamScheduleIds(
    examScheduleIds = [],
    options = {},
) {
    return examinationSessionStudentSubjectRepository.countActiveMappedStudentsByExamScheduleIds(
        examScheduleIds,
        options,
    );
}

export async function findMappedStudentsByExamScheduleId(examScheduleId, options = {}) {
    return examinationSessionStudentSubjectRepository.findActiveMappedStudentsByExamScheduleId(
        examScheduleId,
        options,
    );
}
