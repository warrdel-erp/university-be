import { createDefaultDepartmentsForInstitute, getSingleDepartmentDetails } from '../../../modules/organization/repository/departmentRepository.js';
import { createDefaultAssetCategoriesForInstitute } from "../../../modules/asset-management/repository/assetCategoryRepository.js";
import { syncSubjectComponents } from "../../../modules/academics/services/subjectComponentServices.js";
import { Op } from 'sequelize';
import { getCourseByCourseId, updateCourseById, changeCourseStatuss, assertCourseIsActive } from '../../../modules/academics/repository/courseRepository.js';
import * as mainRepository from '../repository/mainRepository.js';
import * as instituteRepository from '../../../modules/organization/repository/instituteRepository.js';
import * as batchRepository from '../../../modules/academics/repository/batchRepository.js';
import sequelize from "../../../database/sequelizeConfig.js";
import * as model from '../../../models/index.js';
import { scoped } from '../../../utility/scoped.js';
import { resolveActiveAcademicYearContext } from '../../../utility/curriculumSubjectsByActiveYear.js';
import * as studentRepository from '../../../modules/student/repository/studentRepository.js';
import { resolveProgramTerm, resolveStudentSection } from '../../../utility/classSectionIncludes.js';
import { buildTermName, termsForYear, resolveTotalTerms } from '../../../utility/courseTerms.js';
import { withAuditEvent } from '../../../utility/audit/withAuditEvent.js';
import { AUDIT_EVENTS } from '../../../const/auditEvents.js';

function coercePositiveInt(value) {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function resolveTermConfig(term) {
    switch (String(term ?? 'semester').toLowerCase()) {
        case 'semester':
            return { monthsPerTerm: 6, termLabel: 'Sem' };
        case 'trimester':
            return { monthsPerTerm: 4, termLabel: 'Tri' };
        case 'quarterly':
            return { monthsPerTerm: 3, termLabel: 'Quar' };
        case 'yearly':
            return { monthsPerTerm: 12, termLabel: 'Year' };
        default:
            return null;
    }
}

function resolveDepartmentIdFromInput(data) {
    return (
        coercePositiveInt(data.departmentId)
        ?? coercePositiveInt(data.subAccountId)
    );
}

function normalizeAddCoursePayload(data) {
    const rootTerm = data.term ?? 'semester';
    const rootDepartmentId = resolveDepartmentIdFromInput(data);
    const courses = Array.isArray(data.courses) ? data.courses : [];
    const rootInstituteId = coercePositiveInt(data.instituteId);

    return {
        course_levelId: coercePositiveInt(data.course_levelId),
        affiliatedUniversityId: coercePositiveInt(data.affiliatedUniversityId),
        academicYearId: coercePositiveInt(data.academicYearId),
        instituteId: rootInstituteId,
        departmentId: rootDepartmentId,
        term: rootTerm,
        courses: courses.map((course) => ({
            courseName: course.courseName,
            courseCode: course.courseCode,
            departmentId:
                coercePositiveInt(course.departmentId)
                ?? coercePositiveInt(course.subAccountId)
                ?? rootDepartmentId,
            courseDuration: course.courseDuration != null && course.courseDuration !== ''
                ? Number(course.courseDuration)
                : null,
            capacity: course.capacity != null ? String(course.capacity) : undefined,
            term: course.term ?? rootTerm,
        })),
    };
}

async function resolveDepartmentId(departmentId) {
    if (departmentId == null) {
        return null;
    }
    const department = await getSingleDepartmentDetails(departmentId);
    if (!department) {
        throw new Error('departmentId not found for this institute');
    }
    return departmentId;
}

export async function getAllCollegesAndCourses() {
    try {
        const [allUniversity, allCampus, allInstitute, allAffiliatedIniversity, allCourse, allSpecialization, allSubject] =
            await Promise.all([
                mainRepository.getAllUniversity(),
                mainRepository.getAllCampus(),
                mainRepository.getAllInstitute(),
                mainRepository.getAllAffiliatedUniversity(),
                mainRepository.getAllCourse(),
                mainRepository.getAllSpecialization(),
                mainRepository.getAllSubject(),
            ]);

        return {
            allUniversity,
            allCampus,
            allInstitute,
            allAffiliatedIniversity,
            allCourse,
            allSpecialization,
            allSubject,
        };
    } catch (error) {
        console.error('Error fetching all Course details:', error);
        throw error;
    }
}

export async function addCampus(data, createdBy) {
    const { campuses } = data;
    try {
        const createdCampuses = [];
        for (const campus of campuses) {
            const createdCampus = await mainRepository.addCampus({ ...campus, createdBy });
            createdCampuses.push(createdCampus);
        }
        return createdCampuses;
    } catch (error) {
        console.error('Add Campus Error in Service:', error);
        throw error;
    }
}

export async function addInstitute(data, createdBy) {
    const results = [];
    try {
        const { campusId, institutes } = data;
        for (const institute of institutes) {
            const result = await mainRepository.addInstitute({
                ...institute,
                campusId,
                createdBy,
            });
            await createDefaultDepartmentsForInstitute({
                instituteId: result.instituteId,
                universityId: result.universityId,
                createdBy,
            });
            await createDefaultAssetCategoriesForInstitute({
                instituteId: result.instituteId,
                universityId: result.universityId,
            });
            results.push(result);
        }
        return results;
    } catch (error) {
        console.error('Error adding institutes:', error);
        return { message: 'Error adding institutes', error };
    }
}

export async function addAffiliatedUniversity(data, createdBy) {
    const results = [];
    try {
        const { instituteId, affiliatedUniversities } = data;

        for (const affiliatedUniversity of affiliatedUniversities) {
            const result = await mainRepository.addAffiliatedUniversity({
                ...affiliatedUniversity,
                instituteId,
                createdBy
            });
            results.push(result);
        }
        return results;
    } catch (error) {
        console.error('Error adding affiliated universities:', error);
        return { message: 'Error adding affiliated universities', error };
    }
}

export async function addCourse(data, createdBy) {
    return await withAuditEvent(AUDIT_EVENTS.COURSE_CREATE, async ({ transaction }) => {
        const normalized = normalizeAddCoursePayload(data);

        if (!normalized.course_levelId) {
            throw new Error('course_levelId is required');
        }
        if (!normalized.courses.length) {
            throw new Error('courses array is required');
        }

        let affiliatedUniversityId = normalized.affiliatedUniversityId ?? null;
        if (affiliatedUniversityId) {
            const affiliated = await instituteRepository.getAffiliatedUniversityById(affiliatedUniversityId, { transaction });
            if (!affiliated) {
                throw new Error('affiliatedUniversityId not found for this institute');
            }
        } else {
            affiliatedUniversityId = await instituteRepository.findDefaultAffiliatedUniversityId({ transaction });
        }

        const results = [];
        for (const course of normalized.courses) {
            if (!course.courseName || !course.courseCode) {
                throw new Error('courseName and courseCode are required for each course');
            }

            const termConfig = resolveTermConfig(course.term);
            if (!termConfig) {
                throw new Error(`Unknown term type: ${course.term}`);
            }

            const payload = {
                courseName: course.courseName,
                courseCode: course.courseCode,
                course_levelId: normalized.course_levelId,
                affiliatedUniversityId,
                createdBy,
                termType: termConfig.termLabel,
            };

            if (normalized.instituteId != null) {
                payload.instituteId = normalized.instituteId;
            }

            if (course.capacity != null) {
                payload.capacity = course.capacity;
            }
            if (course.courseDuration != null) {
                payload.courseDuration = course.courseDuration;
                payload.totalTerms = Math.floor(
                    (course.courseDuration * 12) / termConfig.monthsPerTerm,
                );
            }
            const courseDepartmentId =
                coercePositiveInt(course.departmentId)
                ?? coercePositiveInt(course.subAccountId);
            if (!courseDepartmentId) {
                throw new Error('departmentId is required for each course');
            }
            payload.departmentId = await resolveDepartmentId(courseDepartmentId);

            const result = await mainRepository.addCourse(payload, transaction);
            results.push(result);
        }

        return results;
    });
}

export async function updateCourse(data) {
    return await withAuditEvent(AUDIT_EVENTS.COURSE_UPDATE, async ({ transaction }) => {
        const {
            courseId,
            courseName,
            courseCode,
            departmentId: departmentIdInput,
            subAccountId: subAccountIdInput,
            affiliatedUniversityId: affiliatedUniversityIdInput,
        } = data;

        const course = await getCourseByCourseId(courseId);
        if (!course) {
            throw new Error('Course not found');
        }

        const updateData = {};
        if (courseName != null) {
            updateData.courseName = courseName;
        }
        if (courseCode != null) {
            updateData.courseCode = courseCode;
        }

        const programId =
            departmentIdInput !== undefined
                ? departmentIdInput
                : subAccountIdInput;

        if (programId !== undefined) {
            if (programId == null) {
                throw new Error('departmentId cannot be null');
            }
            updateData.departmentId = await resolveDepartmentId(programId);
        }

        if (affiliatedUniversityIdInput !== undefined) {
            if (affiliatedUniversityIdInput == null) {
                updateData.affiliatedUniversityId = null;
            } else {
                const affiliated = await instituteRepository.getAffiliatedUniversityById(
                    affiliatedUniversityIdInput,
                    { transaction },
                );
                if (!affiliated) {
                    throw new Error('affiliatedUniversityId not found for this institute');
                }
                updateData.affiliatedUniversityId = affiliatedUniversityIdInput;
            }
        }

        const updated = await updateCourseById(courseId, updateData, { transaction });
        if (!updated) {
            throw new Error('Course not found');
        }

        return updated;
    });
}

export async function changeCourseStatus(courseId, isActive) {
    return await withAuditEvent(AUDIT_EVENTS.COURSE_STATUS_CHANGE, async ({ transaction }) => {
        const course = await getCourseByCourseId(courseId);
        if (!course) {
            throw new Error('Course not found');
        }

        await changeCourseStatuss(courseId, { isActive }, { transaction });

        return {
            courseId: Number(courseId),
            isActive,
            message: isActive ? 'Course activated successfully' : 'Course deactivated successfully',
        };
    });
}

export async function addSpecialization(data, createdBy) {
    const results = [];
    try {
        const { course_Id, specializations, academicYearId } = data;

        for (const specialization of specializations) {
            const result = await mainRepository.addSpecialization({
                ...specialization,
                course_Id,
                createdBy,
                academicYearId,
            });
            results.push(result);
        }
        return results;
    } catch (error) {
        console.error('Error adding specializations:', error);
        return { message: 'Error adding specializations', error };
    }
}

export async function addSubject(data, createdBy) {
    const { courseId, specializationId, componentIds, subjectComponentIds, ...subject } = data;
    await assertCourseIsActive(courseId, 'have new subjects added');

    return await withAuditEvent(AUDIT_EVENTS.SUBJECT_CREATE, async ({ transaction }) => {
        const created = await mainRepository.addSubject({
            ...subject,
            courseId,
            specializationId,
            createdBy,
            isActive: subject.isActive ?? true,
        }, { transaction });

        const targetComponentIds = componentIds || subjectComponentIds;
        let mappedComponents = [];
        if (Array.isArray(targetComponentIds) && targetComponentIds.length > 0) {
            await syncSubjectComponents(created.subjectId, targetComponentIds, { transaction });
            const mappings = await model.subjectComponentMappingModel.findAll({
                where: { subjectId: created.subjectId },
                include: [{ model: model.subjectComponentModel, as: 'component' }],
                transaction,
            });
            mappedComponents = mappings.map(m => m.component);
        } else if (subject.subjectCategory) {
            const comp = await model.subjectComponentModel.findOne({
                where: { componentName: subject.subjectCategory.trim() },
                transaction,
            });
            if (comp) {
                await syncSubjectComponents(created.subjectId, [comp.id], { transaction });
                mappedComponents = [comp];
            }
        }

        const plain = created.get ? created.get({ plain: true }) : { ...created };
        plain.components = mappedComponents;
        return plain;
    });
}

export async function updateSubject(data) {
    const { subjectId, componentIds, subjectComponentIds, ...payload } = data;

    if (payload.courseId != null) {
        await assertCourseIsActive(payload.courseId, 'receive subject updates');
    }

    return await withAuditEvent(AUDIT_EVENTS.SUBJECT_UPDATE, async ({ transaction }) => {
        const result = await mainRepository.updateSubject(subjectId, payload, { transaction });

        const targetComponentIds = componentIds || subjectComponentIds;
        if (Array.isArray(targetComponentIds)) {
            await syncSubjectComponents(subjectId, targetComponentIds, { transaction });
        }

        return result;
    });
}

export async function addClassSections(data, createdBy) {
    const items = Array.isArray(data) ? data : [data];
    const isBulk = Array.isArray(data);

    const seenKeys = new Set();
    for (const item of items) {
        const key = `${Number(item.batchId)}|${Number(item.year)}|${String(item.section).trim().toLowerCase()}`;
        if (seenKeys.has(key)) {
            throw new Error(
                `Duplicate section "${String(item.section).trim()}" for batch ${item.batchId} year ${item.year} in request`,
            );
        }
        seenKeys.add(key);
    }

    return await withAuditEvent(AUDIT_EVENTS.CLASS_SECTION_CREATE, async ({ transaction }) => {
        const results = [];
        for (const item of items) {
            results.push(await createOneClassSection(item, createdBy, transaction));
        }
        return isBulk ? results : results[0];
    });
}

async function createOneClassSection(data, createdBy, transaction) {
    const { batchId, section, year, expectedCapacity } = data;
    const yearNum = Number(year);
    const sectionName = String(section).trim();
    const resolvedBatchId = Number(batchId);
    const capacity = Number(expectedCapacity);

    const batchRow = await batchRepository.findById(resolvedBatchId, { transaction });
    if (!batchRow) {
        throw new Error(`Batch (ID: ${resolvedBatchId}) not found`);
    }

    const batchPlain = batchRow.get({ plain: true });
    if (!batchPlain.session || !batchPlain.session.course) {
        throw new Error(`Batch (ID: ${resolvedBatchId}) is missing session or course`);
    }

    const sessionId = Number(batchPlain.sessionId);
    const courseId = Number(batchPlain.session.course.courseId);
    const batchYear = Number(batchPlain.batch);

    const course = await getCourseByCourseId(courseId);
    if (!course) {
        throw new Error(`Course (ID: ${courseId}) not found for batch ${resolvedBatchId}`);
    }

    const totalTerms = resolveTotalTerms(course);
    if (totalTerms <= 0) {
        throw new Error('Course courseDuration and termType must be configured before creating class sections');
    }

    const courseDuration = Number(course.courseDuration) || 1;
    if (yearNum < 1 || yearNum > courseDuration) {
        throw new Error(
            `year must be between 1 and ${courseDuration} for course ${courseId}`,
        );
    }

    const activeYear = batchYear + (yearNum - 1);

    const termNumbers = termsForYear(yearNum, course);
    if (!termNumbers.length) {
        throw new Error(`No program terms found for year ${yearNum}`);
    }

    let classSectionRow = await mainRepository.findClassSectionForYear(
        {
            courseId,
            sessionId,
            batchId: resolvedBatchId,
            section: sectionName,
            year: yearNum,
        },
        { transaction },
    );

    if (classSectionRow) {
        throw new Error(`Section ${sectionName} already exists for Year ${yearNum} of Batch ${batchYear}.`);
    }

    classSectionRow = await mainRepository.createClassSectionRow({
        courseId,
        sessionId,
        batchId: resolvedBatchId,
        year: yearNum,
        activeYear,
        section: sectionName,
        expectedCapacity: capacity,
        instituteId: course.instituteId,
        createdBy,
    }, { transaction });

    const classSectionPlain = classSectionRow.get({ plain: true });
    const classSectionsId = classSectionPlain.classSectionsId;

    const terms = [];
    for (const termNum of termNumbers) {
        const classSectionTermRow = await mainRepository.findOrCreateClassSectionTerm(
            {
                classSectionsId,
                term: termNum,
                createdBy,
                universityId: course.universityId,
                instituteId: course.instituteId,
            },
            { transaction },
        );

        const termPlain = classSectionTermRow.get({ plain: true });
        terms.push({
            classSectionTermId: termPlain.classSectionTermId,
            term: termPlain.term,
        });
    }

    return {
        ...classSectionPlain,
        batchId: resolvedBatchId,
        batch: batchYear,
        sessionId,
        courseId,
        year: yearNum,
        expectedCapacity: capacity,
        terms,
        classSectionCreated: true,
    };
}

export async function updateClassSection(body) {
    const classSectionId = Number(body.classSectionId);
    const updates = {};

    if (body.section !== undefined) {
        updates.section = String(body.section).trim();
    }
    if (body.expectedCapacity !== undefined) {
        updates.expectedCapacity = Number(body.expectedCapacity);
    }

    const classSectionRow = await mainRepository.findClassSectionById(classSectionId);
    if (!classSectionRow) {
        throw new Error(`Class section (ID: ${classSectionId}) not found`);
    }

    const plain = classSectionRow.get({ plain: true });

    if (updates.section !== undefined && updates.section !== plain.section) {
        const duplicate = await mainRepository.findClassSectionForYear({
            courseId: plain.courseId,
            sessionId: plain.sessionId,
            batchId: plain.batchId,
            section: updates.section,
            year: plain.year,
        });
        if (duplicate && Number(duplicate.classSectionsId) !== classSectionId) {
            throw new Error(
                `Section ${updates.section} already exists for Year ${plain.year}`,
            );
        }
    }

    await mainRepository.updateClassSectionById(classSectionId, updates);

    const refreshed = await mainRepository.findClassSectionById(classSectionId);
    const updatedPlain = refreshed.get({ plain: true });

    return {
        classSectionId: Number(updatedPlain.classSectionsId),
        classSectionsId: updatedPlain.classSectionsId,
        section: updatedPlain.section,
        expectedCapacity: updatedPlain.expectedCapacity,
        year: updatedPlain.year,
        batchId: updatedPlain.batchId,
        courseId: updatedPlain.courseId,
        sessionId: updatedPlain.sessionId,
    };
}

export async function getClassSectionDetails(classSectionId, academicYearId) {
    return await mainRepository.getClassSectionDetails(classSectionId, academicYearId)
}

export async function getClassSectionSpecific(campusId, instituteId, academicYearId, courseId, sessionId) {
    return await mainRepository.getClassSectionSpecific(campusId, instituteId, academicYearId, courseId, sessionId);
}

export async function addSectionSubjectMapper(data, createdBy) {
    try {
        const { subjectIds } = data;

        const entries = [];

        for (const subjectId of subjectIds) {
            entries.push({
                subjectId,
                createdBy,
            });
        }

        const result = await mainRepository.addSectionSubjectMapper(entries);
        return result;
    } catch (error) {
        console.error('Error adding class subject mappings:', error);
        return { message: 'Error adding class subject mappings', error };
    }
}

export async function getSectionSubjectMapper(options, academicYearId) {
    return await mainRepository.getSectionSubjectMapper(options, academicYearId);
}

const SUBJECT_EXCEL_FIELD_ALIASES = new Map([
    ['subjectname', 'subjectName'],
    ['subjectcode', 'subjectCode'],
    ['subjecttype', 'subjectType'],
    ['subjectcategory', 'subjectCategory'],
    ['shortname', 'shortName'],
    ['description', 'description'],
    ['isactive', 'isActive'],
    ['subjectcomponents', 'subjectComponents'],
]);

const MAX_SUBJECT_EXCEL_ERRORS_IN_MESSAGE = 5;
const MAX_SUBJECT_EXCEL_ERRORS_LIST = 50;
const CLIENT_SQL_ERROR_CODES = new Set([
    'ER_DATA_TOO_LONG',
    'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD',
    'ER_BAD_NULL_ERROR',
    'ER_NO_DEFAULT_FOR_FIELD',
    'ER_WRONG_VALUE_FOR_TYPE_OF_ARGUMENT',
]);

function createSubjectExcelError(message, statusCode = 400, errors = null) {
    const err = new Error(message);
    err.statusCode = statusCode;
    if (errors) {
        err.errors = errors;
    }
    return err;
}

function isEmptySubjectCell(value) {
    return value === undefined || value === null || String(value).trim() === '';
}

function normalizeSubjectExcelRow(rawRow) {
    const normalized = {};
    if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
        return normalized;
    }
    for (const [rawKey, rawValue] of Object.entries(rawRow)) {
        const cleanKey = String(rawKey).replace(/^\uFEFF/, '').trim();
        if (!cleanKey || cleanKey.startsWith('__EMPTY')) {
            continue;
        }
        const canonicalKey =
            SUBJECT_EXCEL_FIELD_ALIASES.get(cleanKey.toLowerCase().replace(/[\s_-]+/g, ''))
            ?? cleanKey;
        if (!(canonicalKey in normalized) || isEmptySubjectCell(normalized[canonicalKey])) {
            normalized[canonicalKey] = rawValue;
        }
    }
    return normalized;
}

function parseSubjectIsActive(rawValue, rowNumber) {
    if (isEmptySubjectCell(rawValue)) {
        return { ok: true, value: true };
    }
    if (typeof rawValue === 'boolean') {
        return { ok: true, value: rawValue };
    }
    if (typeof rawValue === 'number') {
        if (rawValue === 1) return { ok: true, value: true };
        if (rawValue === 0) return { ok: true, value: false };
        return {
            ok: false,
            error: `Row ${rowNumber}: Invalid isActive value "${rawValue}". Expected true or false`,
        };
    }
    const token = String(rawValue).trim().toLowerCase();
    if (token === 'true' || token === '1' || token === 'yes' || token === 'active') {
        return { ok: true, value: true };
    }
    if (token === 'false' || token === '0' || token === 'no' || token === 'inactive') {
        return { ok: true, value: false };
    }
    return {
        ok: false,
        error: `Row ${rowNumber}: Invalid isActive value "${String(rawValue).trim()}". Expected true or false`,
    };
}

function formatSubjectValidationSummary(validationErrors) {
    const shown = validationErrors.slice(0, MAX_SUBJECT_EXCEL_ERRORS_IN_MESSAGE);
    let summary = shown.join('; ');
    if (validationErrors.length > MAX_SUBJECT_EXCEL_ERRORS_IN_MESSAGE) {
        summary += `; ... and ${validationErrors.length - MAX_SUBJECT_EXCEL_ERRORS_IN_MESSAGE} more error(s)`;
    }
    return summary;
}

function normalizeSubjectPersistenceError(error, rowNumber, subjectCode) {
    if (error?.statusCode) {
        return error;
    }
    const prefix = `Row ${rowNumber}: `;
    if (error?.name === 'SequelizeUniqueConstraintError') {
        return createSubjectExcelError(
            `${prefix}Subject code "${subjectCode}" already exists in this institute`,
            400,
        );
    }
    if (error?.name === 'SequelizeValidationError') {
        const detail = error.errors?.map((item) => item.message).filter(Boolean).join('; ') || error.message;
        return createSubjectExcelError(`${prefix}${detail}`, 400);
    }
    if (error?.name === 'SequelizeForeignKeyConstraintError') {
        const detail = error.parent?.sqlMessage || error.original?.sqlMessage || error.message;
        return createSubjectExcelError(`${prefix}Invalid reference: ${detail}`, 400);
    }
    if (error?.name === 'SequelizeDatabaseError') {
        const sqlCode = error.parent?.code || error.original?.code;
        if (CLIENT_SQL_ERROR_CODES.has(sqlCode)) {
            const detail = error.parent?.sqlMessage || error.original?.sqlMessage || error.message;
            return createSubjectExcelError(`${prefix}${detail}`, 400);
        }
    }
    if (/already exists|required|not found|inactive|scope/i.test(error?.message || '')) {
        return createSubjectExcelError(`${prefix}${error.message}`, 400);
    }
    return error;
}

function readTrimmedCell(value, emptyValue = '') {
    return isEmptySubjectCell(value) ? emptyValue : String(value).trim();
}

function parseSubjectComponentCodes(rawValue) {
    if (isEmptySubjectCell(rawValue)) {
        return [];
    }

    const tokens = [];
    const seenUpper = new Set();

    for (const part of String(rawValue).split(',')) {
        const trimmed = part.trim();
        if (!trimmed) {
            continue;
        }
        const upper = trimmed.toUpperCase();
        if (!seenUpper.has(upper)) {
            seenUpper.add(upper);
            tokens.push({ raw: trimmed, upper });
        }
    }

    return tokens;
}

function parseSubjectExcelRows(excelData) {
    const parsedEntries = [];
    const seenCodes = new Map();

    for (let index = 0; index < excelData.length; index++) {
        const row = normalizeSubjectExcelRow(excelData[index]);
        if (Object.keys(row).length === 0 || Object.values(row).every(isEmptySubjectCell)) {
            continue;
        }

        const rowNumber = index + 2;
        const rowErrors = [];

        const subjectName = readTrimmedCell(row.subjectName, '');
        const subjectCode = readTrimmedCell(row.subjectCode, '');
        const subjectType = readTrimmedCell(row.subjectType, '');
        const subjectCategory = readTrimmedCell(row.subjectCategory, null);
        const shortName = readTrimmedCell(row.shortName, null);
        const description = readTrimmedCell(row.description, null);
        const componentTokens = parseSubjectComponentCodes(row.subjectComponents);

        if (!subjectName) rowErrors.push(`Row ${rowNumber}: subjectName is required`);
        if (!subjectCode) rowErrors.push(`Row ${rowNumber}: subjectCode is required`);
        if (!subjectType) rowErrors.push(`Row ${rowNumber}: subjectType is required`);
        if (componentTokens.length === 0) rowErrors.push(`Row ${rowNumber}: subjectComponents is required`);

        const activeParsed = parseSubjectIsActive(row.isActive, rowNumber);
        if (!activeParsed.ok) {
            rowErrors.push(activeParsed.error);
        }

        if (subjectCode) {
            const codeKey = subjectCode.toLowerCase();
            if (seenCodes.has(codeKey)) {
                rowErrors.push(
                    `Row ${rowNumber}: Duplicate subjectCode "${subjectCode}" (already present at Row ${seenCodes.get(codeKey)})`,
                );
            } else {
                seenCodes.set(codeKey, rowNumber);
            }
        }

        parsedEntries.push({
            rowNumber,
            rowErrors,
            subjectCode,
            componentTokens,
            payload: {
                subjectName,
                subjectCode,
                subjectType,
                subjectCategory,
                shortName,
                description,
                isActive: activeParsed.ok ? activeParsed.value : true,
            },
        });
    }

    return parsedEntries;
}

async function validateSubjectImportScope(courseId, specializationId) {
    try {
        await assertCourseIsActive(courseId, 'have new subjects added');
    } catch (error) {
        if (!error.statusCode && /not found|inactive|scope/i.test(error.message || '')) {
            error.statusCode = 400;
        }
        throw error;
    }

    if (specializationId == null) {
        return;
    }

    const specialization = await mainRepository.findSpecializationById(specializationId);
    if (!specialization) {
        throw createSubjectExcelError(`Specialization (ID: ${specializationId}) not found`, 400);
    }
    if (Number(specialization.course_Id) !== Number(courseId)) {
        throw createSubjectExcelError(
            `Specialization (ID: ${specializationId}) does not belong to the selected course`,
            400,
        );
    }
}

async function collectSubjectValidationErrors(parsedEntries) {
    const candidateCodes = [...new Set(parsedEntries.map((entry) => entry.subjectCode).filter(Boolean))];
    const [existingSubjects, availableComponents] = await Promise.all([
        mainRepository.findExistingSubjectsByCodes(candidateCodes),
        mainRepository.findAllSubjectComponents(),
    ]);

    const existingByCode = new Map(
        (existingSubjects ?? []).map((subject) => [String(subject.subjectCode).trim().toLowerCase(), subject]),
    );

    const componentsByUpperCode = new Map();
    for (const comp of availableComponents ?? []) {
        const plainComp = comp?.get ? comp.get({ plain: true }) : { ...comp };
        const upperCode = String(plainComp.code ?? '').trim().toUpperCase();
        if (upperCode && !componentsByUpperCode.has(upperCode)) {
            componentsByUpperCode.set(upperCode, plainComp);
        }
    }

    const validationErrors = [];
    for (const entry of parsedEntries) {
        validationErrors.push(...entry.rowErrors);

        if (entry.componentTokens.length > 0) {
            const unknownCodes = entry.componentTokens
                .filter((token) => !componentsByUpperCode.has(token.upper))
                .map((token) => `"${token.raw}"`);
            if (unknownCodes.length > 0) {
                validationErrors.push(
                    `Row ${entry.rowNumber}: Unknown subjectComponents code(s): ${unknownCodes.join(', ')}`,
                );
            }
        }

        if (!entry.subjectCode) continue;

        const existing = existingByCode.get(entry.subjectCode.toLowerCase());
        if (existing) {
            const suffix = existing.deletedAt ? ' (conflicts with a deleted subject record)' : '';
            validationErrors.push(
                `Row ${entry.rowNumber}: Subject code "${entry.subjectCode}" already exists in this institute${suffix}`,
            );
        }
    }

    return { validationErrors, componentsByUpperCode };
}

/** Validate and atomically import subject rows from an uploaded Excel sheet. */
export async function subjectExcel(excelData, courseId, academicYearId, specializationId, createdBy) {
    if (!courseId) {
        throw createSubjectExcelError('courseId is required', 400);
    }
    if (!createdBy) {
        throw createSubjectExcelError('createdBy is required', 400);
    }
    if (!Array.isArray(excelData) || excelData.length === 0) {
        throw createSubjectExcelError('Excel file has no data rows', 400);
    }

    const parsedEntries = parseSubjectExcelRows(excelData);
    if (parsedEntries.length === 0) {
        throw createSubjectExcelError('Excel file has no data rows', 400);
    }

    await validateSubjectImportScope(courseId, specializationId);

    const { validationErrors, componentsByUpperCode } = await collectSubjectValidationErrors(parsedEntries);
    if (validationErrors.length > 0) {
        throw createSubjectExcelError(
            formatSubjectValidationSummary(validationErrors),
            400,
            validationErrors.slice(0, MAX_SUBJECT_EXCEL_ERRORS_LIST),
        );
    }

    return await withAuditEvent(AUDIT_EVENTS.SUBJECT_CREATE, async ({ transaction }) => {
        const createdSubjects = [];
        for (const entry of parsedEntries) {
            try {
                const created = await mainRepository.addSubject(
                    {
                        courseId,
                        academicYearId,
                        specializationId: specializationId ?? null,
                        ...entry.payload,
                        createdBy,
                    },
                    { transaction },
                );

                const mappedComponents = entry.componentTokens.map((token) =>
                    componentsByUpperCode.get(token.upper),
                );
                const componentIds = mappedComponents.map((comp) => comp.id);
                await syncSubjectComponents(created.subjectId, componentIds, { transaction });

                const plain = created?.get ? created.get({ plain: true }) : { ...created };
                plain.components = mappedComponents;
                createdSubjects.push(plain);
            } catch (rowError) {
                throw normalizeSubjectPersistenceError(rowError, entry.rowNumber, entry.subjectCode);
            }
        }
        return createdSubjects;
    });
}

export async function getClassSectionRecord(courseId, classSectionId, batchId, page, limit, options = {}) {
    const result = await studentRepository.getClassSectionRecord(courseId, classSectionId, batchId, { page, limit, ...options });
    const section = result.classSection ? (result.classSection.get ? result.classSection.get({ plain: true }) : result.classSection) : null;
    const resolvedCourseId = Number(courseId || section?.courseId);
    const course = resolvedCourseId ? await getCourseByCourseId(resolvedCourseId) : null;
    const termType = course?.termType ?? null;

    const terms = (result.termRows ?? []).map((row) => {
        const termNum = row.term != null ? Number(row.term) : null;
        return {
            classSectionTermId: row.classSectionTermId,
            term: termNum,
            termName: termNum != null && termType ? buildTermName(termType, termNum) : null,
        };
    });

    const dataPayload = {
        classSection: section
            ? {
                classSectionsId: section.classSectionsId,
                batchId: section.batchId ?? null,
                batchYear: section.batch?.batch != null ? Number(section.batch.batch) : null,
                academicYearId: section.academicYearId ?? null,
                sectionName: section.section ?? null,
                className: section.year != null ? String(section.year) : null,
                terms,
            }
            : null,
        student: result.student.map((s) => {
            const plain = s.get ? s.get({ plain: true }) : s;
            const sec = resolveStudentSection(plain);
            const term = plain.studentClassSectionTerm?.term ?? resolveProgramTerm(sec);
            const termNum = term != null ? Number(term) : null;

            return {
                studentId: plain.studentId,
                firstName: plain.firstName,
                lastName: plain.lastName,
                scholarNumber: plain.scholarNumber,
                email: plain.email,
                phoneNumber: plain.phoneNumber,
                classSectionTermId: plain.classSectionTermId ?? null,
                term: termNum,
                termName: termNum != null && termType ? buildTermName(termType, termNum) : null,
                className: sec?.year != null ? String(sec.year) : null,
                sectionName: sec?.section ?? null,
            };
        }),
        teacher: result.teacher.map((t) => ({
            userId: t.employeeData?.userId,
            employeeName: t.employeeData?.employeeName,
            employeeCode: t.employeeData?.employeeCode,
            departmentId: t.employeeData?.departmentId ?? null,
            dateOfBirth: t.employeeData?.dateOfBirth,
            subjects: (t.employeeData?.teacherEmployeeData ?? [])
                .map((sub) => sub.employeeSubject)
                .filter(Boolean)
                .map((sub) => ({
                    subjectId: sub.subjectId,
                    subjectName: sub.subjectName,
                    subjectCode: sub.subjectCode,
                    subjectType: sub.subjectType,
                })),
        })),
    };

    if (result.page && result.limit) {
        return {
            data: dataPayload,
            paginationData: {
                total: result.totalStudentCount,
                page: result.page,
                limit: result.limit,
            },
        };
    }

    return dataPayload;
}

export async function getMonthlyIncomeService() {
    try {
        const rows = await mainRepository.getMonthlyIncomeRepository();

        const labels = [];
        const incomeData = [];

        rows.forEach((row) => {
            labels.push(row.dataValues.month);
            incomeData.push(parseFloat(row.dataValues.totalIncome) || 0);
        });

        return {
            labels,
            datasets: [
                {
                    type: "bar",
                    label: "Income",
                    data: incomeData,
                    backgroundColor: "rgba(75, 192, 192, 0.5)",
                    borderColor: "rgb(75, 192, 192)"
                }
            ]
        };

    } catch (error) {
        console.error("Error in getMonthlyIncomeService:", error);
        throw error;
    }
}

export async function getClassSectionsByFilter(sessionId, courseId, academicYearId) {
    return await mainRepository.getClassSectionsByFilter(sessionId, courseId, academicYearId);
}

export async function getClassSectionRecordBatches(filters = {}) {
    const [batchRows, academicCtx] = await Promise.all([
        batchRepository.findClassSectionBatchesOverview(filters),
        resolveActiveAcademicYearContext(),
    ]);

    const activeCalendarYear = Number(academicCtx.activeBatchYear);

    const allBatchIds = batchRows.map((r) => r.batchId).filter(Boolean);
    const studentCountByBatchMap = await studentRepository.countStudentCountsByBatches(allBatchIds);

    const groupMap = new Map();

    for (const row of batchRows) {
        const plain = row.get ? row.get({ plain: true }) : row;
        const session = plain.session;
        const course = session?.course;
        if (!course) continue;

        const batchYear = Number(plain.batch);
        const duration = Number(course.courseDuration) || 0;
        const currentYearNumber = activeCalendarYear - batchYear + 1;
        const endBatchYear = duration > 0 ? batchYear + duration : batchYear;

        const expectedTermsInCurrentYear =
            currentYearNumber >= 1 && currentYearNumber <= duration
                ? termsForYear(currentYearNumber, course)
                : [];

        const currentTerms = [];
        for (const termNumber of expectedTermsInCurrentYear) {
            currentTerms.push({
                term: termNumber,
                termName: buildTermName(course.termType, termNumber),
            });
        }

        let currentTermsLabel = null;
        if (currentTerms.length === 1) {
            currentTermsLabel = currentTerms[0].termName;
        } else if (currentTerms.length > 1) {
            currentTermsLabel = `${currentTerms[0].termName} - ${currentTerms[currentTerms.length - 1].termName}`;
        }

        const classSectionIdsInCurrentYear = [];
        let currentYearSectionCount = 0;
        for (const section of plain.classSections || []) {
            if (Number(section.year) === currentYearNumber) {
                currentYearSectionCount++;
                classSectionIdsInCurrentYear.push(Number(section.classSectionsId));
            }
        }

        const studentsInActiveYear = await studentRepository.countStudentsInActiveYearClassSections(
            plain.batchId,
            classSectionIdsInCurrentYear,
        );

        let status = 'Setup required';
        if (currentYearNumber >= 1 && currentYearNumber <= duration) {
            if (currentYearSectionCount > 0) {
                status = 'Configured';
            } else {
                status = 'Setup required';
            }
        }

        const courseCapacity = course.capacity != null ? Number(course.capacity) : null;

        const groupKey = `${course.courseId}_${session.sessionId}`;
        if (!groupMap.has(groupKey)) {
            groupMap.set(groupKey, {
                courseId: course.courseId,
                courseName: course.courseName,
                courseCode: course.courseCode,
                courseCapacity,
                sessionId: session.sessionId,
                sessionName: session.sessionName,
                termType: course.termType,
                duration,
                activeBatchCount: 0,
                activeSectionCount: 0,
                batches: [],
            });
        }

        const totalStudentCount = studentCountByBatchMap.get(Number(plain.batchId)) || 0;

        const group = groupMap.get(groupKey);
        group.activeBatchCount += 1;
        group.activeSectionCount += currentYearSectionCount;
        group.batches.push({
            batchId: Number(plain.batchId),
            batch: batchYear,
            status: plain.status,
            courseCapacity,
            totalStudentCount,
            totalStudentCountInActiveYear: studentsInActiveYear,
            academicYears: `${batchYear} - ${endBatchYear}`,
            academicYearFrom: batchYear,
            academicYearTo: endBatchYear,
            currentYear: currentYearNumber > 0 && currentYearNumber <= duration ? currentYearNumber : null,
            currentYearLabel:
                currentYearNumber > 0 && currentYearNumber <= duration
                    ? `Year ${currentYearNumber}`
                    : null,
            currentTerms,
            currentTermsLabel,
            classSectionCount: currentYearSectionCount,
            studentCount: studentsInActiveYear,
            sectionStatus: status,
        });
    }

    const groups = [];
    for (const group of groupMap.values()) {
        groups.push(group);
    }
    return groups;
}