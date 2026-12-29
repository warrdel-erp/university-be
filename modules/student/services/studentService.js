import {
  getCourseCode,
  getInstituteCode,
} from "../../shared/repository/collegeRepository.js";
import * as studentRepository from "../repository/studentRepository.js";
import * as historyRepository from "../repository/studentClassSectionsHistoryRepository.js";
import * as fileHandler from "../../../utility/fileHandler.js";
import moment from "moment";
import { uploadFile } from "../../../utility/awsServices.js";
import sequelize from "../../../database/sequelizeConfig.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { getSettingValue } from "../../shared/repository/settingRepository.js";
import { getEmployeeCodesTypesForStudentImport } from "../../shared/repository/codeMasterRepository.js";
import {
  getCourseByName,
  getClassByName,
  getCourseByCourseId,
} from "../../academics/repository/courseRepository.js";
import { findClassSectionTermById } from "../repository/classSectionTermRepository.js";
import { buildTermName } from "../../../utility/courseTerms.js";
import { studentRegister } from "../../iam/services/userServices.js";
import * as acedmicYearCreationService from "../../academics/repository/acedmicYearRepository.js";
import * as sessionRepository from "../../academics/repository/sessionRepository.js";
import * as roleRepository from "../../iam/repository/roleRepository.js";
import * as studentFeeInvoiceRepo from "../../finance/repository/studentFeeInvoiceRepository.js";
import * as libraryRepository from "../../library/repository/libraryCreationRepository.js";
import * as timeTableCreateRepository from "../../timetable/repository/timeTablecreateRepository.js";
import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { syncPermanentRollNumberForStudent } from "../../examination/repository/examinationSessionEligibilityRepository.js";
import { normalizeRollNumberValue } from "../../../utility/hallTicketEligibility.js";
import {
  classSectionTermsInclude,
  resolveProgramTerm,
  resolveProgramYear,
  resolveClassSectionTermId,
  resolveStudentSection,
  resolveStudentClassSectionsId,
  timeTableRoutineClassSectionInclude,
  resolveTimeTableRoutineSection,
  studentClassSectionTermWithSectionInclude,
} from "../../../utility/classSectionIncludes.js";
import {
  resolveSourcePeriodByDateWiseId,
  resolveSourcePeriodsByDateWiseIds,
} from "../../../utility/attendancePlacement.js";
import { parseCustomDate } from "../../../utility/dateFormat.js";
import { scoped } from "../../../utility/scoped.js";
import { STUDENT_STATUS_OPTIONS, studentStatus } from "../../../constant.js";

const DEFAULT_IMPORT_STUDENT_STATUS = "active";

const normalizeStatusHeaderKey = (key) =>
  String(key).trim().toLowerCase().replace(/[\s_-]+/g, "");

const normalizeStatusToken = (value) =>
  String(value).trim().toLowerCase().replace(/[\s_-]+/g, " ");

const STUDENT_STATUS_LOOKUP = (() => {
  const map = new Map();
  for (const option of STUDENT_STATUS_OPTIONS) {
    map.set(normalizeStatusToken(option.value), option.value);
    map.set(normalizeStatusToken(option.label), option.value);
  }
  map.set("inactive", "deactive");
  map.set("in active", "deactive");
  map.set("deactivated", "deactive");
  return map;
})();

/**
 * Normalizes a studentStatus cell value from an Excel import row to the DB ENUM value.
 * Blank/missing values default to "active"; "inactive" aliases map to "deactive".
 */
export function normalizeImportedStudentStatus(rawValue, rowNumber = 1) {
  if (rawValue === undefined || rawValue === null) {
    return DEFAULT_IMPORT_STUDENT_STATUS;
  }
  const trimmed = String(rawValue).trim();
  if (trimmed === "") {
    return DEFAULT_IMPORT_STUDENT_STATUS;
  }

  if (/^\d+$/.test(trimmed)) {
    const index = Number(trimmed);
    if (index >= 1 && index <= studentStatus.length) {
      return studentStatus[index - 1];
    }
  }

  const normalized = STUDENT_STATUS_LOOKUP.get(normalizeStatusToken(trimmed));
  if (normalized) {
    return normalized;
  }

  const error = new Error(
    `Row ${rowNumber}: Invalid studentStatus "${trimmed}". Allowed values: ${studentStatus.join(", ")}, inactive`,
  );
  error.statusCode = 400;
  throw error;
}

/**
 * Extracts student status from Excel row header variants (`studentStatus`, `status`, etc.),
 * removes raw alias keys, and sets the normalized `studentStatus` field on `row`.
 */
export function applyImportedStudentStatus(row, rowNumber = 1) {
  const statusKeys = [];
  const genericStatusKeys = [];

  for (const key of Object.keys(row)) {
    const normalizedKey = normalizeStatusHeaderKey(key);
    if (normalizedKey === "studentstatus") {
      statusKeys.push(key);
    } else if (normalizedKey === "status") {
      genericStatusKeys.push(key);
    }
  }

  const candidateKeys = [...statusKeys, ...genericStatusKeys];
  let selectedValue;
  for (const key of candidateKeys) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      selectedValue = val;
      break;
    }
  }

  for (const key of candidateKeys) {
    delete row[key];
  }

  row.studentStatus = normalizeImportedStudentStatus(selectedValue, rowNumber);
  return row.studentStatus;
}

function normalizeAffiliatedUniversityId(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function buildStudentRowPayload(info) {
  const {
    entranceDetails,
    addressDetails,
    corsAddress,
    allDropDownData,
    roleId,
    admissionDate,
    additionalNotes,
    gender,
    caste,
    religion,
    bloodGroup,
    academicYearId,
    term,
    semesterId,
    classSectionsId,
    classSectionId,
    ...studentRow
  } = info;
  return studentRow;
}

async function resolveAcademicYearIdForClassMapping({
  academicYearId,
  sessionId,
}) {
  if (academicYearId != null) return academicYearId;
  if (!sessionId) return null;
  const session = await model.sessionModel.findByPk(sessionId, {
    attributes: ["academicYearId"],
  });
  return session?.academicYearId ?? null;
}

function toEntranceDetailRow(detail = {}) {
  return {
    ...detail,
    categoryRank:
      detail.categoryRank != null && detail.categoryRank !== ""
        ? Number(detail.categoryRank)
        : detail.categoryRank,
    marks:
      detail.marks != null && detail.marks !== ""
        ? Number(detail.marks)
        : detail.marks,
    percentile:
      detail.percentile != null && detail.percentile !== ""
        ? Number(detail.percentile)
        : detail.percentile,
  };
}

async function resolveClassSectionPlacementFromTermId(
  classSectionTermId,
  options = {},
) {
  const termRow = await findClassSectionTermById(
    Number(classSectionTermId),
    options,
  );
  if (!termRow) return null;

  const plain = termRow.get ? termRow.get({ plain: true }) : termRow;
  const classSectionsId =
    plain.classSectionsId ?? plain.classSection?.classSectionsId ?? null;
  if (!classSectionsId) return null;

  return {
    classSectionTermId: Number(classSectionTermId),
    classSectionsId: Number(classSectionsId),
    term: plain.term ?? null,
    classSection: plain.classSection ?? null,
  };
}

async function resolveClassSectionTermIdForStudent(info, options = {}) {
  if (info.classSectionTermId == null || info.classSectionTermId === "") {
    return null;
  }

  const placement = await resolveClassSectionPlacementFromTermId(
    info.classSectionTermId,
    options,
  );
  if (!placement) {
    throw new Error("classSectionTermId not found");
  }
  return placement.classSectionTermId;
}

export async function addStudent(
  info,
  files,
  createdBy,
  universityId,
  roleId,
  academicYearId,
  sessionId,
) {
  return withAuditEvent(AUDIT_EVENTS.STUDENT_CREATE, async ({ transaction }) => {
    // Upload files and update info object
    if (files && Object.keys(files).length > 0) {
      const uploadPromises = Object.keys(files).map(async (key) => {
        const file = files[key];
        const s3Response = await uploadFile(file);
        info[key] = s3Response.Location;
      });

      await Promise.all(uploadPromises);
    }

    // Documents status
    const settingKey = "studentDocument";
    const getstudentDocuments = await getSettingValue(settingKey);
    const studentRequiredDocuments =
      getstudentDocuments?.dataValues?.setting_value;
    let allFilesUploaded = true;
    for (let i = 0; i < studentRequiredDocuments?.length; i++) {
      const key = studentRequiredDocuments[i];
      if (!info[key]) {
        allFilesUploaded = false;
        break;
      }
    }

    if (allFilesUploaded) {
      info.documentStatus = "Complete Documents";
    }

    // Scholar number
    const classSectionTermId = Number(info.classSectionTermId);
    if (!classSectionTermId) {
      throw new Error("classSectionTermId is required");
    }
    const termRow = await findClassSectionTermById(classSectionTermId, {
      transaction,
    });
    if (!termRow) {
      throw new Error("classSectionTermId not found");
    }
    info.classSectionTermId = classSectionTermId;

    const termPlain = termRow.get ? termRow.get({ plain: true }) : termRow;
    const classSection = termPlain.classSection;
    const historyClassSectionsId =
      termPlain.classSectionsId ?? classSection?.classSectionsId ?? null;

    if (termPlain.term != null && info.term == null) {
      info.term = Number(termPlain.term);
    }
    if (historyClassSectionsId != null) {
      if (info.classSectionsId == null)
        info.classSectionsId = historyClassSectionsId;
      if (info.classSectionId == null)
        info.classSectionId = historyClassSectionsId;
    }

    if (classSection) {
      const batch = classSection.batch;
      const session = batch?.session;

      const resolvedBatchId = batch?.batchId;
      const resolvedSessionId = batch?.sessionId;
      const resolvedCourseId = session?.courseId;
      const resolvedAcademicYearId = session?.academicYearId;

      if (!info.batchId && resolvedBatchId) {
        info.batchId = Number(resolvedBatchId);
      }
      if (!info.studyBatchId && (info.batchId || resolvedBatchId)) {
        info.studyBatchId = Number(info.batchId ?? resolvedBatchId);
      }
      if (!info.sessionId && resolvedSessionId) {
        info.sessionId = Number(resolvedSessionId);
      }
      if (!info.courseId && resolvedCourseId) {
        info.courseId = Number(resolvedCourseId);
      }
      if (!info.academicYearId && resolvedAcademicYearId) {
        info.academicYearId = Number(resolvedAcademicYearId);
      }
    }

    if (info.courseId && !info.courseLevelId) {
      const courseRecord = await model.courseModel.findByPk(info.courseId, {
        attributes: ["course_levelId"],
        transaction,
      });
      if (courseRecord?.course_levelId) {
        info.courseLevelId = Number(courseRecord.course_levelId);
      }
    }

    if (!info.academicYearId && (sessionId || info.sessionId)) {
      info.academicYearId = await resolveAcademicYearIdForClassMapping({
        academicYearId,
        sessionId: sessionId ?? info.sessionId,
      });
    }

    if (!info.scholarNumber) {
      info.scholarNumber = await generateScholarNumber(
        info.courseId,
        info.instituteId,
        sessionId ?? info.sessionId,
        info.admisssionDate ?? info.admissionDate,
        { transaction },
      );
    }
    info.email = info.email.toLowerCase();
    info.createdBy = createdBy;

    info.affiliatedUniversityId = normalizeAffiliatedUniversityId(
      info.affiliatedUniversityId,
    );

    const studentPayload = buildStudentRowPayload(info);

    // Save student information
    const student = await studentRepository.addStudent(
      studentPayload,
      transaction,
    );
    const studentId = student.dataValues.studentId;

    const { email, phoneNumber, mobileNumber, scholarNumber, instituteId } =
      student.dataValues;
    const role = "Student";
    const registerStudentData = {
      studentId,
      email,
      phoneNumber,
      mobileNumber,
      scholarNumber,
      role,
      universityId,
      instituteId: instituteId ?? info.instituteId,
      roleId,
    };

    const mapperPayload =
      await studentRepository.buildClassStudentMapperCreatePayload(
        {
          studentId,
          createdBy,
          classSectionTermId: studentPayload.classSectionTermId,
        },
        transaction,
      );
    const mapperAcademicYearId = mapperPayload.academicYearId;
    const result = await studentRepository.sectionStudentMapping(
      mapperPayload,
      transaction,
    );

    // Record in history
    if (historyClassSectionsId) {
      await historyRepository.createHistory(
        {
          studentId,
          universityId: student.dataValues.universityId ?? universityId,
          instituteId: student.dataValues.instituteId ?? info.instituteId,
          campusId: student.dataValues.campusId ?? info.campusId ?? null,
          batchId: student.dataValues.batchId ?? info.batchId ?? null,
          studyBatchId:
            student.dataValues.studyBatchId ??
            info.studyBatchId ??
            student.dataValues.batchId ??
            info.batchId ??
            null,
          classSectionsId: historyClassSectionsId,
          classSectionTermId: studentPayload.classSectionTermId,
          currentTerm: info.term ?? termPlain.term ?? null,
          status: "current",
          createdBy,
        },
        transaction,
      );
    }
    //  entranceDetails — shape validated in route Zod schema
    let entranceDetails = [];
    if (
      Array.isArray(info.entranceDetails) &&
      info.entranceDetails.length > 0
    ) {
      entranceDetails = info.entranceDetails.map((detail) => ({
        ...toEntranceDetailRow(detail),
        studentId,
        createdBy,
      }));
      await studentRepository.addStudentsEntranceDetail(
        entranceDetails,
        transaction,
      );
    }

    //  addressDetails
    let addressDetails = null;
    if (
      info.addressDetails &&
      typeof info.addressDetails === "object" &&
      !Array.isArray(info.addressDetails)
    ) {
      addressDetails = await studentRepository.addStudentsAddress(
        { ...info.addressDetails, studentId, createdBy },
        transaction,
      );
    }

    // cors AddressDetails
    let CorsAddressDetails = null;
    if (
      info.corsAddress &&
      typeof info.corsAddress === "object" &&
      !Array.isArray(info.corsAddress)
    ) {
      CorsAddressDetails = await studentRepository.addStudentsCorsAddress(
        { ...info.corsAddress, studentId, createdBy },
        transaction,
      );
    }

    //  allDropDownData — type/code length validated in route Zod schema
    let allDropDownData = null;
    if (info.allDropDownData?.type?.length) {
      const { type, code } = info.allDropDownData;
      const entries = type.map((types, index) => ({
        studentId,
        createdBy,
        types,
        codes: code[index],
      }));
      allDropDownData = await studentRepository.studentMetaData(
        entries,
        transaction,
      );
    }

    //student register
    const userId = await studentRegister(registerStudentData, transaction);

    // Update student with userId
    await studentRepository.updateStudentDetails(
      studentId,
      { userId },
      transaction,
    );

    const plainStudent =
      typeof student.get === "function"
        ? student.get({ plain: true })
        : student;

    return {
      studentId: plainStudent.studentId,
      scholarNumber: plainStudent.scholarNumber,
      enrollNumber: plainStudent.enrollNumber,
      admissionNumber: plainStudent.admissionNumber,
      rollNumber: plainStudent.rollNumber ?? null,
      email: plainStudent.email,
      firstName: plainStudent.firstName,
      lastName: plainStudent.lastName,
      classSectionTermId: plainStudent.classSectionTermId,
      courseId: plainStudent.courseId,
      sessionId: plainStudent.sessionId,
      batchId: plainStudent.batchId,
      studyBatchId: plainStudent.studyBatchId ?? plainStudent.batchId ?? null,
      academicYearId: mapperAcademicYearId,
      userId,
      student: plainStudent,
      entranceDetails,
      addressDetails,
      corsAddressDetails: CorsAddressDetails,
      allDropDownData,
    };
  });
}

async function assertStudentEnrollNumberAvailable(enrollNumber) {
  if (!enrollNumber) return;
  const existing =
    await studentRepository.findStudentByEnrollNumber(enrollNumber);
  const existingVal = existing?.enrollNumber || existing?.dataValues?.enrollNumber;
  if (
    existingVal &&
    enrollNumber.toLowerCase() === existingVal.toLowerCase()
  ) {
    throw new Error("Enrollment number is already existing");
  }
}

async function assertStudentRollNumberAvailable(
  rollNumber,
  excludeStudentId = null,
  transaction = null,
) {
  const normalized = normalizeRollNumberValue(rollNumber);
  if (!normalized) return;
  const existing = await studentRepository.findStudentByRollNumber(
    normalized,
    excludeStudentId,
    transaction,
  );
  if (existing) {
    const err = new Error(`Roll number "${normalized}" already exists`);
    err.statusCode = 409;
    throw err;
  }
}

async function assertStudentEmailAvailable(email) {
  if (!email) return;
  const existing = await model.userModel.findOne({
    where: { email: email.trim().toLowerCase() },
    paranoid: false,
  });
  if (existing) {
    const err = new Error(`Email "${email}" already exists`);
    err.statusCode = 409;
    throw err;
  }
}

async function resolveStudentRoleId() {
  const roleId = await roleRepository.findStudentRoleId();
  return roleId || null;
}

export async function addStudentWithFeePlanProfile({ info, files, createdBy }) {
  await assertStudentEmailAvailable(info.email);
  await assertStudentEnrollNumberAvailable(info.enrollNumber);
  await assertStudentRollNumberAvailable(info.rollNumber);

  const { universityId, sessionId } = info;

  // Roles are dynamic — skip role table lookup; studentRegister falls back to
  // the hardcoded "Student" role string when roleId is null.
  const roleId = null;

  return addStudent(
    info,
    files,
    createdBy,
    universityId,
    roleId,
    info.academicYearId,
    sessionId,
  );
}

async function generateScholarNumber(
  courseId,
  instituteId,
  sessionId,
  admissionDate,
  options = {},
) {
  const { transaction, scholarNumberCache, usedScholarNumbers } = options;
  const getCourseCodeDetail = await getCourseCode(courseId);
  const getInstitueCodeDetail = await getInstituteCode(instituteId);
  const courseCode = getCourseCodeDetail?.get("courseCode");
  const institueCode = getInstitueCodeDetail?.get("instituteCode");

  if (!courseCode || !institueCode) {
    throw new Error(
      `Cannot generate scholar number: missing course or institute code (courseId=${courseId}, instituteId=${instituteId})`,
    );
  }

  let admissionYear = null;
  if (admissionDate) {
    const parsedAdmissionDate = new Date(admissionDate);
    if (!Number.isNaN(parsedAdmissionDate.getTime())) {
      admissionYear = String(parsedAdmissionDate.getFullYear());
    } else {
      const yearFromString = String(admissionDate).slice(0, 4);
      if (/^\d{4}$/.test(yearFromString)) {
        admissionYear = yearFromString;
      }
    }
  }
  if (!admissionYear && sessionId != null) {
    const sessionYearSuffix =
      await sessionRepository.getSessionYearSuffix(sessionId);
    if (sessionYearSuffix) {
      admissionYear = `20${sessionYearSuffix}`;
    }
  }
  if (!admissionYear) {
    admissionYear = moment().format("YYYY");
  }

  const scholarNumberPrefix = `${institueCode}/${courseCode}/${admissionYear}`;
  let previousScholarNumber = scholarNumberCache?.get(scholarNumberPrefix) ?? null;

  if (!previousScholarNumber) {
    const getPreviousScholarNumber =
      await studentRepository.getPreviousScholarNumber(
        scholarNumberPrefix,
        transaction ? { transaction } : undefined,
      );
    previousScholarNumber = getPreviousScholarNumber
      ? getPreviousScholarNumber.get("scholarNumber")
      : null;
  }

  let nextScholarNumber;
  if (previousScholarNumber) {
    const scholarNumberParts = previousScholarNumber.split("/");
    const lastPart = scholarNumberParts[scholarNumberParts.length - 1];
    const parsedCounter = parseInt(lastPart, 10);
    const nextCounter = Number.isFinite(parsedCounter) ? parsedCounter + 1 : 100001;
    nextScholarNumber = `${scholarNumberPrefix}/${String(nextCounter).padStart(lastPart.length, "0")}`;
  } else {
    nextScholarNumber = `${scholarNumberPrefix}/100001`;
  }

  while (usedScholarNumbers?.has(nextScholarNumber)) {
    const parts = nextScholarNumber.split("/");
    const lastPart = parts[parts.length - 1];
    const nextCounter = parseInt(lastPart, 10) + 1;
    nextScholarNumber = `${scholarNumberPrefix}/${String(nextCounter).padStart(lastPart.length, "0")}`;
  }

  if (scholarNumberCache) {
    scholarNumberCache.set(scholarNumberPrefix, nextScholarNumber);
  }

  return nextScholarNumber;
}

export async function getAllStudents(payload) {
  try {
    return await studentRepository.getAllStudents(payload);
  } catch (error) {
    console.error("Error in studentService.getAllStudents:", error);
    throw error;
  }
}

export async function getSingleStudentDetail(studentId) {
  const row = await studentRepository.getSingleStudentDetail(studentId);
  return toPlainRow(row);
}

// export async function importStudentData(excelData, data) {
//   try {
//     const transaction = await sequelize.transaction();

//     const studentMapping = [];

//     // Fetch all employee code master data
//     const codeAndType = await getEmployeeCodesTypesForStudentImport();

//     // Create a lookup map for faster access using lowercase type keys
//     const codeMasterLookup = codeAndType.reduce((acc, item) => {
//       acc[item.codeMasterType.toLowerCase()] = item;
//       return acc;
//     }, {});

//     // Process each student entry
//     const allData = await Promise.all(excelData.map(async (student) => {
//       const convertedData = { ...student, ...data };

//       // Track matched codes for current student
//       const matchedPairs = [];
//       const metaDataEntries = [];

//       // Match each field in the student data with corresponding code master
//       for (const key in convertedData) {
//         const matchedCodeMaster = codeMasterLookup[key.toLowerCase()];
//         if (matchedCodeMaster) {
//           const matchingCodes = matchedCodeMaster.codes.filter(codeObj =>
//             codeObj.code.toLowerCase() === convertedData[key].toLowerCase()
//           );

//           matchingCodes.forEach(matchedCode => {
//             matchedPairs.push({
//               dataId: matchedCodeMaster.employeeCodeMasterId,
//               codeId: matchedCode.employeeCodeMasterTypeId
//             });

//             // Special handling for course level
//             if (key.toLowerCase() === 'courselevel') {
//               convertedData['courseLevelId'] = matchedCode.employeeCodeMasterTypeId;
//               delete convertedData['CourseLevel'];
//             }
//           });
//         }
//       }

//       // Set default income if not provided
//       convertedData.annualIncome = 0;

//       // Save student entry
//       const result = await studentRepository.addStudentExcel(convertedData, transaction);

//       // Prepare meta data entries
//       matchedPairs.forEach(pair => {
//         metaDataEntries.push({
//           studentId: result.dataValues.studentId,
//           codes: pair.dataId,
//           types: pair.codeId,
//           createdBy: result.dataValues.createdBy
//         });
//       });

//       // Prepare student-class mapping
//       studentMapping.push({
//         studentId: result.dataValues.studentId,
//         // Uncomment and populate if class detail is available
//         // classSectionId: classDetail?.classSectionsId,
//         createdBy: result.dataValues.createdBy,
//         academicYearId: result.dataValues.academicYearId,
//         semesterId: result.dataValues.semesterId,
//         sessionId: result.dataValues.sessionId
//       });

//       // Save metadata if needed
//       // if (metaDataEntries.length > 0) {
//       //   await studentRepository.studentMetaData(metaDataEntries, transaction);
//       // }

//       return convertedData;
//     }));

//     // Insert all student-class mappings in bulk
//     if (studentMapping.length > 0) {
//       await studentRepository.sectionStudentMappingExcel(studentMapping, transaction);
//     }

//     return { allData };
//   } catch (error) {
//     console.error('Error in importing student data:', error);
//     throw error;
//   }
// };

async function resolveImportRoleId(roleId) {
  if (
    roleId == null ||
    roleId === "" ||
    roleId === "STUDENT" ||
    roleId === "Student" ||
    roleId === "student"
  ) {
    return resolveStudentRoleId();
  }
  const num = Number(roleId);
  if (Number.isInteger(num) && num > 0) {
    return num;
  }
  return resolveStudentRoleId();
}

const PROGRAM_LEVEL_EXCEL_KEYS = new Set([
  "courselevel",
  "courselevelid",
  "programlevel",
  "programlevelid",
]);

const PROTECTED_IMPORT_EXCEL_KEYS = new Set([
  "studentid",
  "uuid",
  "userid",
  "createdat",
  "updatedat",
  "deletedat",
  "createdby",
]);

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function isEmptyImportRow(row) {
  if (!row || typeof row !== "object") return true;
  for (const val of Object.values(row)) {
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return false;
    }
  }
  return true;
}

/**
 * Strips redundant program/course-level headers, system-managed fields, and blank cells
 * so empty Excel cells do not trigger strict SQL errors on nullable INT/DATE/ENUM columns.
 */
function stripProgramLevelKeys(rawRow = {}) {
  const cleaned = {};
  for (const key of Object.keys(rawRow)) {
    const normalizedKey = normalizeStatusHeaderKey(key);
    if (
      PROGRAM_LEVEL_EXCEL_KEYS.has(normalizedKey) ||
      PROTECTED_IMPORT_EXCEL_KEYS.has(normalizedKey)
    ) {
      continue;
    }
    const val = rawRow[key];
    if (val === undefined || val === null || String(val).trim() === "") {
      continue;
    }
    cleaned[key] = val;
  }
  return cleaned;
}

/** Uses the selected `courseLevelId` from the request, or falls back to the course's level. */
async function resolveImportCourseLevelId(data, transaction) {
  if (data.courseLevelId != null && data.courseLevelId !== "") {
    const parsed = Number(data.courseLevelId);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }

  if (data.courseId && model.courseModel?.findOne) {
    const courseRecord = await scoped(model.courseModel).findOne({
      where: { courseId: Number(data.courseId) },
      attributes: ["course_levelId"],
      transaction,
    });
    if (courseRecord?.course_levelId) {
      return Number(courseRecord.course_levelId);
    }
  }

  throw createHttpError("courseLevelId is required for import", 400);
}

function matchStudentCodeMasterEntries(studentRow, codeMasterLookup) {
  const matchedPairs = [];

  for (const key of Object.keys(studentRow)) {
    const normalizedKey = normalizeStatusHeaderKey(key);
    if (
      normalizedKey === "studentstatus" ||
      normalizedKey === "status" ||
      PROGRAM_LEVEL_EXCEL_KEYS.has(normalizedKey)
    ) {
      continue;
    }

    const matchedCodeMaster = codeMasterLookup[key.trim().toLowerCase()];
    if (!matchedCodeMaster) continue;

    const rawValue = studentRow[key];
    if (rawValue === undefined || rawValue === null) continue;
    const cellToken = String(rawValue).trim().toLowerCase();
    if (!cellToken) continue;

    for (const codeObj of matchedCodeMaster.codes || []) {
      const codeToken = String(codeObj?.code ?? "").trim().toLowerCase();
      if (codeToken && codeToken === cellToken) {
        matchedPairs.push({
          dataId: matchedCodeMaster.employeeCodeMasterId,
          codeId: codeObj.employeeCodeMasterTypeId,
        });
      }
    }
  }

  return matchedPairs;
}

function validateAndNormalizeImportRow(convertedData, rowNumber, seenEmails) {
  const firstName = String(convertedData.firstName ?? "").trim();
  if (!firstName) {
    throw createHttpError(`Row ${rowNumber}: Missing required field: firstName`, 400);
  }

  const fatherName = String(convertedData.fatherName ?? "").trim();
  if (!fatherName) {
    throw createHttpError(`Row ${rowNumber}: Missing required field: fatherName`, 400);
  }

  const email = String(convertedData.email ?? "").trim().toLowerCase();
  if (!email) {
    throw createHttpError(`Row ${rowNumber}: Missing required field: email`, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw createHttpError(`Row ${rowNumber}: Invalid email "${email}"`, 400);
  }
  if (seenEmails.has(email)) {
    throw createHttpError(
      `Row ${rowNumber}: Duplicate email "${email}" (already present in row ${seenEmails.get(email)})`,
      409,
    );
  }
  seenEmails.set(email, rowNumber);

  const phoneNumber = String(convertedData.phoneNumber ?? "").trim();
  if (!phoneNumber) {
    throw createHttpError(`Row ${rowNumber}: Missing required field: phoneNumber`, 400);
  }

  const birthDate = parseCustomDate(convertedData.birthDate);
  if (!birthDate) {
    throw createHttpError(`Row ${rowNumber}: Invalid or missing birthDate`, 400);
  }

  const enrollDate = parseCustomDate(convertedData.enrollDate);
  const admissionDate = parseCustomDate(
    convertedData.admissionDate ?? convertedData.admisssionDate,
  );

  convertedData.firstName = firstName;
  convertedData.fatherName = fatherName;
  convertedData.email = email;
  convertedData.phoneNumber = phoneNumber;
  convertedData.birthDate = birthDate;
  convertedData.enrollDate = enrollDate;
  convertedData.admisssionDate = admissionDate;
}

export async function importStudentData(excelData, data = {}) {
  if (!Array.isArray(excelData) || excelData.length === 0) {
    throw createHttpError("Excel file contains no student records", 400);
  }

  const nonEmptyRows = [];
  for (const [index, student] of excelData.entries()) {
    if (!isEmptyImportRow(student)) {
      nonEmptyRows.push({ rowNumber: index + 1, student });
    }
  }
  if (nonEmptyRows.length === 0) {
    throw createHttpError("Excel file contains no student records", 400);
  }

  return withAuditEvent(AUDIT_EVENTS.STUDENT_IMPORT, async ({ transaction }) => {
    const studentMapping = [];
    const results = [];
    const importRoleId = await resolveImportRoleId(data.roleId);
    const resolvedCourseLevelId = await resolveImportCourseLevelId(data, transaction);

    const classSectionTermId = Number(data.classSectionTermId);
    if (!classSectionTermId) {
      throw createHttpError("classSectionTermId is required for import", 400);
    }
    const placement = await resolveClassSectionPlacementFromTermId(
      classSectionTermId,
      { transaction },
    );
    if (!placement) {
      throw createHttpError("classSectionTermId not found", 404);
    }

    const mapperAcademicYearId = await resolveAcademicYearIdForClassMapping({
      academicYearId: data.academicYearId,
      sessionId: data.sessionId,
    });

    // Step 1: Fetch all employee code master data
    const codeAndType = await getEmployeeCodesTypesForStudentImport();

    // Step 2: Create a lookup map for quick access
    const codeMasterLookup = {};
    for (const item of codeAndType) {
      codeMasterLookup[item.codeMasterType.toLowerCase()] = item;
    }

    const seenEmails = new Map();
    const scholarNumberCache = new Map();
    const usedScholarNumbers = new Set();

    for (const { rowNumber, student } of nonEmptyRows) {
      const cleanedExcelRow = stripProgramLevelKeys(student);
      // Step 3: Merge excel row with selected payload; form courseLevelId always takes precedence
      const convertedData = {
        ...cleanedExcelRow,
        ...data,
        courseLevelId: resolvedCourseLevelId,
        classSectionTermId: placement.classSectionTermId,
      };
      delete convertedData.academicYearId;

      applyImportedStudentStatus(convertedData, rowNumber);
      validateAndNormalizeImportRow(convertedData, rowNumber, seenEmails);

      // Step 4: Match Excel dropdown columns (excluding status/program level) to code master entries
      const matchedPairs = matchStudentCodeMasterEntries(
        cleanedExcelRow,
        codeMasterLookup,
      );

      // Step 5: Add default annual income
      const rawIncome = convertedData.annualIncome;
      convertedData.annualIncome =
        rawIncome !== undefined && rawIncome !== "" && Number.isFinite(Number(rawIncome))
          ? Number(rawIncome)
          : 0;

      // Step 6: Preserve manual scholar number or generate sequentially inside transaction
      const manualScholarNumber = String(convertedData.scholarNumber ?? "").trim();
      if (manualScholarNumber) {
        convertedData.scholarNumber = manualScholarNumber;
      } else {
        convertedData.scholarNumber = await generateScholarNumber(
          convertedData.courseId,
          convertedData.instituteId,
          convertedData.sessionId,
          convertedData.admisssionDate,
          { transaction, scholarNumberCache, usedScholarNumbers },
        );
      }
      usedScholarNumbers.add(convertedData.scholarNumber);

      if (!convertedData.batchId) {
        const resolvedBatchId =
          placement.classSection?.batchId ??
          placement.classSection?.batch?.batchId ??
          null;
        if (resolvedBatchId) {
          convertedData.batchId = Number(resolvedBatchId);
        }
      }
      if (!convertedData.studyBatchId && convertedData.batchId) {
        convertedData.studyBatchId = Number(convertedData.batchId);
      }

      convertedData.affiliatedUniversityId = normalizeAffiliatedUniversityId(
        convertedData.affiliatedUniversityId,
      );

      const studentPayload = buildStudentRowPayload({
        ...convertedData,
        classSectionTermId: placement.classSectionTermId,
        universityId: convertedData.universityId ?? data.universityId,
      });

      const result = await studentRepository.addStudent(
        studentPayload,
        transaction,
      );
      const role = "Student";
      const {
        studentId,
        email,
        phoneNumber,
        mobileNumber,
        scholarNumber,
        universityId,
        instituteId,
      } = result.dataValues;
      const registerStudentData = {
        studentId,
        email,
        phoneNumber,
        mobileNumber,
        scholarNumber,
        universityId,
        instituteId: instituteId ?? convertedData.instituteId,
        role,
        roleId: importRoleId,
      };
      const userId = await studentRegister(registerStudentData, transaction);

      // Update student with userId
      await studentRepository.updateStudentDetails(
        studentId,
        { userId },
        transaction,
      );

      // Step 8: Prepare student-class mapping
      studentMapping.push({
        studentId: result.dataValues.studentId,
        universityId: result.dataValues.universityId,
        instituteId: result.dataValues.instituteId,
        campusId: result.dataValues.campusId ?? convertedData.campusId ?? null,
        batchId: result.dataValues.batchId ?? convertedData.batchId ?? null,
        studyBatchId:
          result.dataValues.studyBatchId ??
          convertedData.studyBatchId ??
          result.dataValues.batchId ??
          convertedData.batchId ??
          null,
        createdBy: result.dataValues.createdBy,
        academicYearId: mapperAcademicYearId,
        classSectionTermId: result.dataValues.classSectionTermId,
        classSectionsId: placement.classSectionsId,
        currentTerm: placement.term ?? null,
        sessionId: result.dataValues.sessionId,
      });

      const metaDataEntries = [];
      for (const pair of matchedPairs) {
        metaDataEntries.push({
          studentId: result.dataValues.studentId,
          codes: pair.dataId,
          types: pair.codeId,
          createdBy: result.dataValues.createdBy,
        });
      }
      if (metaDataEntries.length > 0) {
        await studentRepository.studentMetaData(metaDataEntries, transaction);
      }

      // Step 9: Store result
      results.push(result);
    }

    // Step 10: Bulk insert student-class mappings
    if (studentMapping.length > 0) {
      await studentRepository.sectionStudentMappingExcel(
        studentMapping,
        transaction,
      );

      // Bulk record in history
      const historyEntries = [];
      for (const mapping of studentMapping) {
        historyEntries.push({
          studentId: mapping.studentId,
          universityId: mapping.universityId,
          instituteId: mapping.instituteId,
          campusId: mapping.campusId ?? null,
          batchId: mapping.batchId ?? null,
          studyBatchId: mapping.studyBatchId ?? mapping.batchId ?? null,
          classSectionsId: mapping.classSectionsId,
          classSectionTermId: mapping.classSectionTermId,
          currentTerm: mapping.currentTerm ?? null,
          status: "current",
          createdBy: mapping.createdBy,
        });
      }
      await historyRepository.bulkCreateHistory(historyEntries, transaction);
    }

    const importedStudents = [];
    for (const student of results) {
      importedStudents.push({
        studentId: student.dataValues.studentId,
        scholarNumber: student.dataValues.scholarNumber,
        name: student.dataValues.firstName,
        courseId: student.dataValues.courseId,
        studentStatus: student.dataValues.studentStatus,
      });
    }

    return {
      insertedCount: results.length,
      students: importedStudents,
    };
  });
}

// this correct final
// export async function importStudentData(excelData, data) {
//   try {
//     const transaction = await sequelize.transaction();

//     const studentMapping = [];

//     // Fetch all employee code master data
//     const codeAndType = await getEmployeeCodesTypesForStudentImport();

//     // Create a lookup map for quick access
//     const codeMasterLookup = codeAndType.reduce((acc, item) => {
//       acc[item.codeMasterType.toLowerCase()] = item;
//       return acc;
//     }, {});

//     // Array to collect student data to be inserted
//     const studentsToInsert = [];
//     const allMatchedPairs = [];

//     // Prepare student data and matched codes
//     for (const student of excelData) {
//       const convertedData = { ...student, ...data };
//       const matchedPairs = [];

//       // Match student data to code master entries
//       for (const key in convertedData) {
//         const matchedCodeMaster = codeMasterLookup[key.toLowerCase()];
//         if (matchedCodeMaster) {
//           const matchingCodes = matchedCodeMaster.codes.filter(codeObj =>
//             codeObj.code.toLowerCase() === convertedData[key].toLowerCase()
//           );

//           for (const matchedCode of matchingCodes) {
//             matchedPairs.push({
//               dataId: matchedCodeMaster.employeeCodeMasterId,
//               codeId: matchedCode.employeeCodeMasterTypeId
//             });

//             if (key.toLowerCase() === 'courselevel') {
//               convertedData['courseLevelId'] = matchedCode.employeeCodeMasterTypeId;
//               delete convertedData['CourseLevel'];
//             }
//           }
//         }
//       }

//       // Default value
//       convertedData.annualIncome = 0;

//       // Generate scholar number
//       let scholarNumber = await generateScholarNumber(convertedData.courseId, convertedData.instituteId);
//       convertedData.scholarNumber = scholarNumber;

//       studentsToInsert.push(convertedData);
//       allMatchedPairs.push(matchedPairs);
//     }

//     const results = [];

//     // Insert each student record and map metadata
//     for (let i = 0; i < studentsToInsert.length; i++) {
//       const studentData = studentsToInsert[i];
//       const matchedPairs = allMatchedPairs[i];

//       const result = await studentRepository.addStudent(studentData, transaction);

//       // Student-Class mapping preparation
//       studentMapping.push({
//         studentId: result.dataValues.studentId,
//         createdBy: result.dataValues.createdBy,
//         academicYearId: result.dataValues.academicYearId,
//         semesterId: result.dataValues.semesterId,
//         sessionId: result.dataValues.sessionId
//       });

//       // Meta data (commented out but ready to be used)
//       // const metaDataEntries = matchedPairs.map(pair => ({
//       //   studentId: result.dataValues.studentId,
//       //   codes: pair.dataId,
//       //   types: pair.codeId,
//       //   createdBy: result.dataValues.createdBy
//       // }));
//       // if (metaDataEntries.length > 0) {
//       //   await studentRepository.studentMetaData(metaDataEntries, transaction);
//       // }

//       results.push(result);
//     }

//     // Bulk insert student-class mappings
//     if (studentMapping.length > 0) {
//       await studentRepository.sectionStudentMappingExcel(studentMapping, transaction);
//     }

//     await transaction.commit();
//     return { insertedCount: results.length, students: results };

//   } catch (error) {
//     console.error('Error in importing student data:', error);
//     throw error;
//   }
// };

export async function addAdmissionNoForBulkImport(data, matchedPairs) {
  const transaction = await sequelize.transaction();
  try {
    const results = [];
    const metaDataEntries = [];
    let createdBy = "";

    for (const bulk of data) {
      const scholarNumber = await generateScholarNumber(
        bulk.courseId,
        bulk.instituteId,
        bulk.sessionId,
        bulk.admisssionDate ?? bulk.admissionDate,
      );
      createdBy = bulk.createdBy;
      const studentData = { ...bulk, scholarNumber };

      const result = await studentRepository.addStudent(
        studentData,
        transaction,
      );

      for (const pair of matchedPairs) {
        const entries = {
          studentId: result.dataValues.studentId,
          codes: pair.dataId,
          types: pair.codeId,
          createdBy,
        };

        metaDataEntries.push(entries);
      }

      results.push(result);
    }

    if (metaDataEntries.length > 0) {
      // await studentRepository.studentMetaData(metaDataEntries, transaction);
    }

    // Commit the transaction after all operations
    await transaction.commit();
    return results;
  } catch (error) {
    // If there's an error, roll back the transaction
    await transaction.rollback();
    console.error(
      "Error in Adding AdmissionNumber in bulk Import:",
      error.message,
    );
    throw error;
  }
}

/** Scalar columns allowed on PATCH — fee v2 does not use classSectionTermId / feePlanId on update unless explicitly sent. */
const STUDENT_SCALAR_UPDATE_FIELDS = new Set([
  "universityId",
  "campusId",
  "instituteId",
  "affiliatedUniversityId",
  "courseLevelId",
  "courseId",
  "specializationId",
  "sessionId",
  "classSectionTermId",
  "batchId",
  "studyBatchId",
  "scholarNumber",
  "enrollNumber",
  "admissionNumber",
  "rollNumber",
  "firstName",
  "middleName",
  "lastName",
  "fatherName",
  "motherName",
  "annualIncome",
  "birthDate",
  "admisssionDate",
  "enrollDate",
  "studentAdmissionStatus",
  "currentClass",
  "studentPhoto",
  "signature",
  "phoneNumber",
  "mobileNumber",
  "email",
  "parentEmail",
  "parentNumber",
  "aadharNumber",
  "panNumber",
  "abcId",
  "AdditionalNotes",
  "bankName",
  "accountNumber",
  "ifscCode",
  "placeOfBirth",
  "studentStatus",
  "cancelDate",
  "cancelReason",
  "generalRemark",
  "preference",
  "documentStatus",
  "feeStatus",
  "pAddress",
  "pPincode",
  "pCountry",
  "pState",
  "pCity",
  "contact",
  "cAddress",
  "cPincode",
  "cCountry",
  "cState",
  "cCity",
]);

const STUDENT_UPDATE_OPTIONAL_FK_KEYS = new Set([
  "specializationId",
  "batchId",
  "studyBatchId",
]);

const STUDENT_UPDATE_NUMERIC_FIELDS = new Set([
  "pPincode",
  "cPincode",
  "annualIncome",
]);

function pickStudentUpdatePayload(info) {
  const payload = {};
  for (const key of STUDENT_SCALAR_UPDATE_FIELDS) {
    if (!(key in info)) continue;
    let value = info[key];
    if (key === "affiliatedUniversityId") {
      payload.affiliatedUniversityId = normalizeAffiliatedUniversityId(value);
      continue;
    }
    if (value === undefined) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    if (
      STUDENT_UPDATE_OPTIONAL_FK_KEYS.has(key) &&
      (value === null || value === 0)
    ) {
      continue;
    }
    const shouldCoerceNumber =
      ((key.endsWith("Id") && key !== "abcId") ||
        STUDENT_UPDATE_NUMERIC_FIELDS.has(key)) &&
      value !== null &&
      typeof value === "string" &&
      /^\d+$/.test(value);
    if (shouldCoerceNumber) {
      value = Number(value);
    }
    payload[key] = value;
  }
  return payload;
}

async function applyStudentMetaDataUpdates(studentId, info, transaction) {
  if (
    !info.allDropDownData ||
    info.allDropDownData === "" ||
    info.allDropDownData === "{}"
  ) {
    return;
  }

  try {
    const data =
      typeof info.allDropDownData === "string"
        ? JSON.parse(info.allDropDownData)
        : info.allDropDownData;
    const type = data?.type;
    const code = data?.code;
    if (!Array.isArray(type) || !Array.isArray(code)) return;

    const len = Math.min(type.length, code.length);
    for (let i = 0; i < len; i++) {
      try {
        await studentRepository.updateStudentMetaData(
          studentId,
          type[i],
          code[i],
          transaction,
        );
      } catch (metaErr) {
        console.error("Student metaData update skipped:", metaErr.message);
      }
    }
  } catch (parseErr) {
    console.error("allDropDownData parse skipped:", parseErr.message);
  }
}

export async function updateStudentDetails(StudentId, info, files, createdBy) {
  return withAuditEvent(AUDIT_EVENTS.STUDENT_UPDATE, async ({ transaction }) => {
    // Upload files if present
    if (files && typeof files === "object") {
      for (const key of Object.keys(files)) {
        const file = files[key];
        if (file) {
          const s3Response = await uploadFile(file);
          info[key] = s3Response.Location;
        }
      }
    }

    if ("classSectionTermId" in info) {
      if (info.classSectionTermId == null || info.classSectionTermId === "") {
        delete info.classSectionTermId;
      } else {
        const resolvedClassSectionTermId =
          await resolveClassSectionTermIdForStudent(info, { transaction });
        info.classSectionTermId = resolvedClassSectionTermId;
      }
    }

    const studentPayload = pickStudentUpdatePayload(info);

    if (studentPayload.rollNumber) {
      studentPayload.rollNumber = normalizeRollNumberValue(studentPayload.rollNumber);
      await assertStudentRollNumberAvailable(
        studentPayload.rollNumber,
        StudentId,
        transaction,
      );
    }

    let rowsUpdated = 0;
    if (Object.keys(studentPayload).length > 0) {
      [rowsUpdated] = await studentRepository.updateStudentDetails(
        StudentId,
        studentPayload,
        transaction,
      );
    }

    if (studentPayload.rollNumber) {
      await syncPermanentRollNumberForStudent(
        StudentId,
        studentPayload.rollNumber,
        createdBy,
        { transaction },
      );
    }

    // Update entranceDetails
    let entranceDetails = [];
    if (
      info.entranceDetails !== undefined &&
      info.entranceDetails !== null &&
      info.entranceDetails !== "" &&
      info.entranceDetails !== "[]"
    ) {
      const entranceDetailsArray =
        typeof info.entranceDetails === "string"
          ? JSON.parse(info.entranceDetails)
          : info.entranceDetails;

      if (Array.isArray(entranceDetailsArray)) {
        for (const detail of entranceDetailsArray) {
          const { studentsEntranceDetailId, ...allDetails } =
            toEntranceDetailRow(detail);
          if (studentsEntranceDetailId) {
            entranceDetails =
              await studentRepository.updateStudentEntranceDetails(
                studentsEntranceDetailId,
                allDetails,
                transaction,
              );
          } else if (createdBy) {
            const created = await studentRepository.addStudentsEntranceDetail(
              [{ ...allDetails, studentId: StudentId, createdBy }],
              transaction,
            );
            entranceDetails = created;
          }
        }
      }
    }

    // Update addressDetails
    let addressDetails = null;
    if (info.addressDetails) {
      const addressDetailsObject =
        typeof info.addressDetails === "string"
          ? JSON.parse(info.addressDetails)
          : info.addressDetails;

      if (
        typeof addressDetailsObject === "object" &&
        !Array.isArray(addressDetailsObject)
      ) {
        const { studentsAddressId, ...allDetails } = addressDetailsObject;
        if (studentsAddressId) {
          addressDetails = await studentRepository.updateStudentAddressDetails(
            studentsAddressId,
            allDetails,
            transaction,
          );
        }
      }
    }

    // Update Cors AddressDetails (optional)
    let corsAddressDetails = null;
    if (info.corsAddress) {
      try {
        const addressDetailsObject =
          typeof info.corsAddress === "string"
            ? JSON.parse(info.corsAddress)
            : info.corsAddress;

        if (
          typeof addressDetailsObject === "object" &&
          !Array.isArray(addressDetailsObject)
        ) {
          const { studentCorAddressId, ...allDetails } = addressDetailsObject;
          if (studentCorAddressId) {
            corsAddressDetails =
              await studentRepository.updateStudentCorsAddressDetails(
                studentCorAddressId,
                allDetails,
                transaction,
              );
          }
        }
      } catch (corsErr) {
        console.error("Cors address update skipped:", corsErr.message);
      }
    }

    await applyStudentMetaDataUpdates(StudentId, info, transaction);

    const studentRow = await getSingleStudentDetail(StudentId);
    if (!studentRow) {
      throw new Error("Student not found");
    }

    const plainStudent = toPlainRow(studentRow);

    return {
      studentId: StudentId,
      rowsUpdated,
      student: plainStudent,
    };
  });
}

export async function deleteStudentDetail(studentId) {
  return withAuditEvent(AUDIT_EVENTS.STUDENT_DELETE, async ({ transaction }) => {
    try {
      // Fetch entrance and address details in parallel
      const [entranceDetails, addressDetails] = await Promise.all([
        studentRepository.findEntranceDetailsByStudentId(studentId),
        studentRepository.findStudentAddressByStudentId(studentId),
      ]);

      // Extract IDs
      const entranceIds = entranceDetails.map(
        (detail) => detail.dataValues.students_entrance_detail_id,
      );
      const addressId = addressDetails?.dataValues?.students_address_id;

      // Perform deletions in parallel
      const [deleteEntranceResult, deleteAddressResult, deleteStudentResult] =
        await Promise.all([
          studentRepository.deleteStudentEntranceDetail(entranceIds, { transaction }),
          studentRepository.deleteStudentAddressDetail(addressId, { transaction }),
          studentRepository.deleteStudentDetail(studentId, { transaction }),
        ]);

      // Check if all deletions successful
      if (deleteEntranceResult && deleteAddressResult && deleteStudentResult) {
        return { message: "Student and related records deleted successfully" };
      } else {
        return { message: "Some records were not found or not deleted" };
      }
    } catch (error) {
      console.error("Error deleting student:", error);
      throw error;
    }
  });
}

export async function getEmptyEnrollNumber({
  page = 1,
  limit = 10,
  search,
  batchId,
  courseId,
  sessionId,
} = {}) {
  return await studentRepository.getEmptyEnrollNumber({
    page,
    limit,
    search,
    batchId,
    courseId,
    sessionId,
  });
}

export async function studentCourseMapping(data) {
  return withAuditEvent(AUDIT_EVENTS.STUDENT_COURSE_MAP, async ({ transaction }) => {
    return await studentRepository.studentCourseMapping(data, transaction);
  });
}

export async function sectionStudentMapping(data, createdBy) {
  return withAuditEvent(AUDIT_EVENTS.STUDENT_SECTION_MAP, async ({ transaction }) => {
    const classSectionTermId = Number(data.classSectionTermId);
    if (!classSectionTermId) {
      const error = new Error("classSectionTermId is required");
      error.statusCode = 400;
      throw error;
    }

    const { studentId } = data;
    const studentIds = Array.isArray(studentId) ? studentId : [studentId];
    const results = [];

    for (const id of studentIds) {
      const entryData =
        await studentRepository.buildClassStudentMapperCreatePayload({
          studentId: id,
          classSectionTermId,
          createdBy,
        }, transaction);
      const result = await studentRepository.sectionStudentMapping(entryData, transaction);

      const placement = await resolveClassSectionPlacementFromTermId(
        entryData.classSectionTermId,
        { transaction },
      );
      if (placement?.classSectionsId) {
        const sectionBatchId = placement.classSection?.batchId;
        await historyRepository.createHistory({
          studentId: id,
          classSectionsId: placement.classSectionsId,
          classSectionTermId: entryData.classSectionTermId,
          currentTerm: placement.term ?? null,
          ...(sectionBatchId != null ? { studyBatchId: Number(sectionBatchId) } : {}),
          status: "current",
          createdBy,
        }, transaction);
      }

      await studentRepository.updateStudentDetails(id, {
        classSectionTermId: entryData.classSectionTermId,
        ...(placement?.classSection?.batchId != null
          ? { studyBatchId: Number(placement.classSection.batchId) }
          : {}),
      }, transaction);

      results.push(result);
    }

    return results;
  });
}

export async function getSectionStudentMapping(
  classSectionTermId,
  academicYearId,
  term,
  { page = 1, limit = 10, search, batchId } = {},
) {
  const data = await studentRepository.getSectionStudentMapping(
    classSectionTermId,
    academicYearId,
    term,
    { page, limit, search, batchId },
  );
  return {
    ...data,
    result: toPlainRows(data.result),
  };
}

export async function addElectiveSubject(data, createdBy) {
  return withAuditEvent(AUDIT_EVENTS.STUDENT_ELECTIVE_MAP, async ({ transaction }) => {
    data.createdBy = createdBy;
    return await studentRepository.addElectiveSubject(data, transaction);
  });
}

function asPlain(record) {
  if (!record) return null;
  return record.get ? record.get({ plain: true }) : record;
}

async function getNextPromotionContext({
  course,
  currentTerm,
  sourceacademicYearId,
}) {
  const termsPerYear = resolveTermsPerYear(course);
  if (!termsPerYear) {
    throw new Error(
      `Unsupported or missing term type: ${course.termType || "unknown"}`,
    );
  }

  const totalTerms = resolveTotalTerms(course);
  const promotionStep = calculateNextPromotionTerm(
    currentTerm,
    termsPerYear,
    totalTerms,
  );

  if (!promotionStep) {
    return {
      finalTerm: true,
      promotionStep: null,
      targetacademicYearId: sourceacademicYearId,
      termsPerYear,
      totalTerms,
    };
  }

  let targetacademicYearId = sourceacademicYearId;
  if (promotionStep.crossYear) {
    const nextYear =
      await studentRepository.getNextAcedmicYearAfter(sourceacademicYearId);
    if (!nextYear) {
      throw new Error("Next academic year not found");
    }
    targetacademicYearId = nextYear.academicYearId;
  }

  return {
    finalTerm: false,
    promotionStep,
    targetacademicYearId,
    termsPerYear,
    totalTerms,
  };
}

const TERMS_PER_YEAR_BY_TYPE = {
  SEMESTER: 2,
  QUARTERLY: 4,
  TRIMESTER: 3,
};

function resolveTermsPerYear(course) {
  if (!course) return null;

  const duration = Number(course.courseDuration);
  const totalTerms = Number(course.totalTerms);
  if (duration > 0 && totalTerms > 0 && totalTerms % duration === 0) {
    return totalTerms / duration;
  }

  const normalized = String(course.termType || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

  if (normalized.includes("QUARTER")) return 4;
  if (normalized.includes("TRIMEST")) return 3;
  if (normalized.includes("SEMEST")) return 2;

  for (const [key, value] of Object.entries(TERMS_PER_YEAR_BY_TYPE)) {
    if (normalized.includes(key)) return value;
  }

  return null;
}

function resolveTotalTerms(course) {
  const totalTerms = Number(course?.totalTerms);
  if (totalTerms > 0) return totalTerms;

  const duration = Number(course?.courseDuration);
  const termsPerYear = resolveTermsPerYear(course);
  if (duration > 0 && termsPerYear) {
    return duration * termsPerYear;
  }

  return 0;
}

function calculateNextPromotionTerm(currentTerm, termsPerYear, totalTerms) {
  const term = Number(currentTerm);
  if (!Number.isInteger(term) || term <= 0) {
    throw new Error("term must be a positive integer");
  }
  if (!termsPerYear || termsPerYear <= 0) {
    throw new Error("Unable to determine terms per year for this course");
  }

  const maxTerms = Number(totalTerms);
  if (!maxTerms || term >= maxTerms) {
    return null;
  }

  const nextTerm = term + 1;
  const currentYearGroup = Math.ceil(term / termsPerYear);
  const nextYearGroup = Math.ceil(nextTerm / termsPerYear);

  return {
    nextTerm,
    crossYear: nextYearGroup > currentYearGroup,
    repeatFirstTerm: (currentYearGroup - 1) * termsPerYear + 1,
  };
}

async function mapPromotionClassSectionRow(row) {
  const plain = row.get ? row.get({ plain: true }) : row;
  const term = resolveProgramTerm(plain);
  return {
    classSectionsId: plain.classSectionsId,
    name: plain.section,
    term,
    classSectionTermId: resolveClassSectionTermId(plain, term),
    sessionId: plain.sessionId,
    academicYearId: plain.academicYearId,
    specializationId: plain.specializationId,
  };
}

function buildStudentName({ firstName, middleName, lastName }) {
  return [firstName, middleName, lastName].filter(Boolean).join(" ").trim();
}

function acedmicYearRef(academicYearId) {
  return academicYearId != null ? { academicYearId, yearTitle: null } : null;
}

function mapPromotionClassSection(section) {
  const plain = asPlain(section);
  if (!plain) {
    return null;
  }

  const term = resolveProgramTerm(plain);
  const programYear = resolveProgramYear(plain);
  return {
    classSectionsId: plain.classSectionsId,
    section: plain.section,
    class: programYear != null ? `Year ${programYear}` : null,
    term,
    sessionId: plain.sessionId,
    acedmicYear: acedmicYearRef(plain.academicYearId),
  };
}

function buildPromotionHistory(student) {
  const plain = asPlain(student);
  const entries = new Map();

  for (const row of plain.sectionHistory ?? []) {
    const classSection = mapPromotionClassSection(row.classSection);
    const termId =
      row.classSectionTermId ??
      row.classSectionTerm?.classSectionTermId ??
      null;
    if (!classSection?.classSectionsId && !termId) {
      continue;
    }
    const historyTerm =
      row.classSectionTerm?.term ?? classSection?.term ?? null;
    const key =
      termId != null
        ? `${termId}:${row.status}`
        : `${classSection.classSectionsId}:${historyTerm}:${row.status}`;
    entries.set(key, {
      promotionHistoryId: row.id,
      status: row.status,
      classSectionTermId: termId,
      term: historyTerm,
      classSection,
    });
  }

  const currentSection = mapPromotionClassSection(resolveStudentSection(plain));
  const currentTermId =
    plain.classSectionTermId ??
    plain.studentClassSectionTerm?.classSectionTermId ??
    null;
  if (currentSection?.classSectionsId || currentTermId) {
    const key =
      currentTermId != null
        ? `${currentTermId}:current`
        : `${currentSection.classSectionsId}:${currentSection?.term ?? ""}:current`;
    if (!entries.has(key)) {
      entries.set(key, {
        promotionHistoryId: null,
        status: "current",
        classSectionTermId: currentTermId,
        term:
          plain.studentClassSectionTerm?.term ?? currentSection?.term ?? null,
        classSection: currentSection,
      });
    }
  }

  return [...entries.values()].sort((a, b) => {
    const termA = a.classSection?.term ?? Number.MAX_SAFE_INTEGER;
    const termB = b.classSection?.term ?? Number.MAX_SAFE_INTEGER;
    if (termA !== termB) {
      return termA - termB;
    }
    return String(a.status).localeCompare(String(b.status));
  });
}

function mapPromotionHistoryStudent(student) {
  const plain = asPlain(student);
  const promotionHistory = buildPromotionHistory(student);
  const admissionEntry = promotionHistory[0];

  return {
    studentId: plain.studentId,
    name: buildStudentName(plain),
    scholarNumber: plain.scholarNumber,
    enrollNumber: plain.enrollNumber ?? null,
    admissionNumber: plain.admissionNumber ?? null,
    admissionDate: plain.admisssionDate ?? null,
    course: plain.course
      ? {
        courseId: plain.course.courseId,
        courseName: plain.course.courseName,
        termType: plain.course.termType,
      }
      : null,
    specialization: plain.specialization
      ? {
        specializationId: plain.specialization.specializationId,
        specializationName: plain.specialization.specializationName,
      }
      : null,
    programTerm: plain.studentClassSectionTerm
      ? {
        classSectionTermId: plain.studentClassSectionTerm.classSectionTermId,
        term: plain.studentClassSectionTerm.term,
        termName: plain.course?.termType
          ? buildTermName(
            plain.course.termType,
            plain.studentClassSectionTerm.term,
          )
          : null,
      }
      : null,
    admissionYear: admissionEntry?.classSection?.acedmicYear ?? null,
    studentSections: mapPromotionClassSection(resolveStudentSection(plain)),
    promotionHistory,
  };
}

function collectPromotionYearIds(studentRow) {
  const ids = [];
  const push = (year) => {
    if (year?.academicYearId != null) {
      ids.push(year.academicYearId);
    }
  };

  push(studentRow.admissionYear);
  push(studentRow.studentSections?.acedmicYear);
  for (const entry of studentRow.promotionHistory ?? []) {
    push(entry.classSection?.acedmicYear);
  }
  return ids;
}

function applyPromotionYearTitles(studentRow, titleMap) {
  const fill = (year) => {
    if (year?.academicYearId != null) {
      year.yearTitle = titleMap.get(Number(year.academicYearId)) ?? null;
    }
  };

  fill(studentRow.admissionYear);
  fill(studentRow.studentSections?.acedmicYear);
  for (const entry of studentRow.promotionHistory ?? []) {
    fill(entry.classSection?.acedmicYear);
  }

  return studentRow;
}

async function mapPromotionHistoryStudents(rows) {
  const mapped = rows.map(mapPromotionHistoryStudent);
  const yearIds = mapped.flatMap(collectPromotionYearIds);
  const titleMap = await studentRepository.getAcademicYearTitlesByIds(yearIds);
  return mapped.map((row) => applyPromotionYearTitles(row, titleMap));
}

export async function getPromotionHistory(payload = {}) {
  const studentId =
    payload.studentId != null ? Number(payload.studentId) : null;

  if (studentId) {
    const student =
      await studentRepository.getPromotionStudentByStudentId(studentId);
    if (!student) {
      const error = new Error("Student not found");
      error.statusCode = 404;
      throw error;
    }
    return { data: toPlainRow(student) };
  }

  const page = Number(payload.page) || 1;
  const limit = Number(payload.limit) || 20;
  const { rows, totalCount, totalPages } =
    await studentRepository.getPromotionStudentList({
      page,
      limit,
      search: payload.search ?? payload.studentSearch,
      courseId: payload.courseId ?? payload.programCourseId,
      batchId: payload.batchId,
      term:
        payload.term != null
          ? Number(payload.term)
          : payload.promotionTerm != null
            ? Number(payload.promotionTerm)
            : undefined,
    });

  const students = toPlainRows(rows);
  return {
    data: { students },
    pagination: { page, limit, total: totalCount, totalPages },
  };
}

export async function getPromotionStudentList(payload) {
  const result = await getPromotionHistory({
    ...payload,
    courseId: payload.courseId,
    search: payload.search,
    term: payload.term,
    batchId: payload.batchId,
  });
  return {
    promotionStudents: result.data.students,
    pagination: result.pagination,
  };
}

export async function getAvailablePromotionSections({
  classSectionTermId,
}) {
  if (classSectionTermId == null) {
    throw new Error("classSectionTermId is required");
  }

  const termRow = await findClassSectionTermById(Number(classSectionTermId));
  if (!termRow) {
    throw new Error("classSectionTermId not found");
  }

  const termPlain = termRow.get ? termRow.get({ plain: true }) : termRow;
  const section = termPlain.classSection;
  if (!section) {
    throw new Error("classSectionTermId has no linked class section");
  }

  const currentTerm = Number(termPlain.term);
  if (!currentTerm) {
    throw new Error("classSectionTermId has no term");
  }

  const courseId = Number(section.courseId);
  if (!courseId) {
    throw new Error("Course ID not found on class section");
  }

  const course = await getCourseByCourseId(courseId);
  if (!course) {
    throw new Error("Course not found");
  }

  const totalTerms = resolveTotalTerms(course);
  const termsPerYear = resolveTermsPerYear(course);
  const promotionStep = calculateNextPromotionTerm(
    currentTerm,
    termsPerYear,
    totalTerms,
  );

  const finalTerm = !promotionStep || currentTerm >= totalTerms;

  if (finalTerm) {
    return {
      finalTerm: true,
      currentTerm,
      promotedTerm: null,
      batchId: section.batchId || null,
      courseId,
      crossYear: false,
      classSections: [],
    };
  }

  const sectionsTerm = promotionStep.nextTerm;

  const rows = await studentRepository.getPromotionClassSections({
    courseId,
    batchId: section.batchId,
    term: sectionsTerm,
    specializationId: section.specializationId ?? null,
    instituteId: section.instituteId,
  });

  return {
    finalTerm: false,
    currentTerm,
    promotedTerm: sectionsTerm,
    batchId: section.batchId || null,
    courseId,
    crossYear: promotionStep?.crossYear || false,
    termsPerYear,
    totalTerms,
    classSections: toPlainRows(rows),
  };
}

export async function promoteStudent(data) {
  if (!data?.studentId) {
    throw new Error("studentId is required");
  }
  if (!data?.classSectionTermId) {
    throw new Error("classSectionTermId is required");
  }

  const targetClassSectionTermId = Number(data.classSectionTermId);

  const studentDetail = await studentRepository.getStudentForPromate(
    data.studentId,
  );
  if (!studentDetail) {
    throw new Error("Student not found");
  }

  const targetTermRow = await findClassSectionTermById(
    targetClassSectionTermId,
  );
  if (!targetTermRow) {
    throw new Error("Target classSectionTermId not found");
  }

  const studentPlain = asPlain(studentDetail);
  const targetTermPlain = asPlain(targetTermRow);
  const targetSection = targetTermPlain.classSection;
  if (!targetSection) {
    throw new Error("Target class section not found for classSectionTermId");
  }

  const currentTermRow = studentPlain.studentClassSectionTerm;
  if (!currentTermRow?.term) {
    throw new Error("Student current term could not be determined");
  }
  const currentTerm = Number(currentTermRow.term);
  const currentSection =
    currentTermRow.classSection ?? resolveStudentSection(studentPlain);

  if (targetSection.instituteId !== studentPlain.instituteId) {
    throw new Error("Class section does not belong to the student's institute");
  }
  if (targetSection.courseId !== studentPlain.courseId) {
    throw new Error("Class section does not belong to the student's course");
  }
  if (
    studentPlain.specializationId &&
    targetSection.specializationId &&
    targetSection.specializationId !== studentPlain.specializationId
  ) {
    throw new Error("Class section specialization does not match the student");
  }

  const course = await getCourseByCourseId(studentPlain.courseId);
  if (!course) {
    throw new Error("Course not found");
  }

  const totalTerms = resolveTotalTerms(course);
  const termsPerYear = resolveTermsPerYear(course);
  const promotionStep = calculateNextPromotionTerm(
    currentTerm,
    termsPerYear,
    totalTerms,
  );

  const targetTerm = Number(targetTermPlain.term);
  const currentYearGroup = termsPerYear > 0 ? Math.ceil(currentTerm / termsPerYear) : 1;
  const finalTermRepeatFirstTerm = (currentYearGroup - 1) * (termsPerYear || 1) + 1;
  const isYearRepeatTarget =
    (promotionStep?.crossYear && targetTerm === promotionStep.repeatFirstTerm) ||
    (Boolean(data.isYearRepeat) && targetTerm === finalTermRepeatFirstTerm);

  if ((!promotionStep || currentTerm >= totalTerms) && !isYearRepeatTarget) {
    throw new Error("Student has already reached the final term");
  }

  if (
    !isYearRepeatTarget &&
    (!promotionStep || targetTerm !== promotionStep.nextTerm)
  ) {
    throw new Error(
      "Target classSectionTermId must be the next term after the student's current term",
    );
  }
  if (isYearRepeatTarget) {
    const curAyId = currentSection?.academicYearId ?? null;
    const tgtAyId = targetSection.academicYearId ?? null;
    const sameBatch =
      currentSection?.batchId == null ||
      targetSection.batchId == null ||
      Number(targetSection.batchId) === Number(currentSection.batchId);
    if (sameBatch && curAyId && tgtAyId && Number(tgtAyId) === Number(curAyId)) {
      throw new Error("Repeat first-term section must belong to the next academic year");
    }
  }

  const currentClassSectionTermId = Number(studentPlain.classSectionTermId);
  const nextSessionId = targetSection.sessionId;
  const targetClassSectionsId = targetSection.classSectionsId;
  const oldClassSectionId =
    currentSection?.classSectionsId ?? currentTermRow.classSectionsId ?? null;
  const createdBy = data.createdBy ?? null;
  const historyStatus = data.previousHistoryStatus === "failed" ? "failed" : "passed";

  const runPromotion = async (transaction) => {
    const resolvedNextStudyBatchId =
      targetSection.batchId != null
        ? Number(targetSection.batchId)
        : (studentPlain.studyBatchId ?? studentPlain.batchId ?? null);

    const result = await studentRepository.promoteStudent(
      data.studentId,
      {
        classSectionTermId: targetClassSectionTermId,
        sessionId: nextSessionId,
        ...(resolvedNextStudyBatchId != null && { studyBatchId: Number(resolvedNextStudyBatchId) }),
      },
      transaction,
    );

    await historyRepository.transitionCurrentHistory(
      {
        studentId: data.studentId,
        previousClassSectionsId: oldClassSectionId,
        previousClassSectionTermId: currentClassSectionTermId,
        previousCurrentTerm: currentTerm,
        previousStatus: historyStatus,
        nextClassSectionsId: targetClassSectionsId,
        nextClassSectionTermId: targetClassSectionTermId,
        nextCurrentTerm: targetTerm,
        nextBatchId: studentPlain.batchId,
        nextStudyBatchId: resolvedNextStudyBatchId,
        createdBy,
        decision: data.decision ?? null,
      },
      transaction,
    );

    return {
      message: "Student promoted",
      result,
      promotion: {
        previous: {
          classSectionTermId: currentClassSectionTermId,
          classSectionsId: oldClassSectionId,
          sessionId: studentPlain.sessionId,
          batchId: studentPlain.batchId,
          studyBatchId: studentPlain.studyBatchId ?? studentPlain.batchId ?? null,
        },
        current: {
          classSectionTermId: targetClassSectionTermId,
          classSectionsId: targetClassSectionsId,
          sessionId: nextSessionId,
          batchId: studentPlain.batchId,
          studyBatchId: resolvedNextStudyBatchId,
          year: targetSection.year,
          activeYear: targetSection.activeYear,
        },
      },
    };
  };

  if (data.transaction) {
    return runPromotion(data.transaction);
  }

  return withAuditEvent(AUDIT_EVENTS.STUDENT_PROMOTE, async ({ transaction }) => {
    return runPromotion(transaction);
  });
}

function incrementScholarNumber(scholarNumber) {
  const parts = scholarNumber.split("/");
  const lastPart = parts[parts.length - 1];

  const incremented = String(parseInt(lastPart, 10) + 1).padStart(
    lastPart.length,
    "0",
  );

  parts[parts.length - 1] = incremented;
  return parts.join("/");
}

function toPlainRow(row) {
  if (!row) return null;
  return typeof row.get === "function" ? row.get({ plain: true }) : row;
}

function toPlainRows(rows) {
  if (!Array.isArray(rows)) return rows;
  const result = [];
  for (const row of rows) {
    result.push(toPlainRow(row));
  }
  return result;
}

/** GET /student/feePlanStudents — students list with fee plan data; all filters are optional. */
export async function getStudentsByFeePlanList(filters = {}) {
  const result = await studentRepository.getStudentsByFeePlanList({
    courseId: filters.courseId,
    year: filters.year,
    term: filters.term,
    batchId: filters.batchId,
    academicYearId: filters.academicYearId,
    page: Number(filters.page) || 1,
    limit: Number(filters.limit) || 10,
  });

  return {
    students: result.students,
    pagination: {
      page: result.page,
      limit: result.limit,
      total: result.totalCount,
    },
  };
}

export async function getEmptyFeeDetails(filters) {
  return await studentRepository.getEmptyFeeDetails(filters);
}

export async function getStudentSubject(studentId) {
  return await studentRepository.getStudentSubject(studentId);
}

// latest

// export async function getFeeDetailsByStudentId(studentId) {
//     try {
//         const invoices = await feeInvoiceRepository.getFeeDetailsByStudentId(studentId);

//         // --- Filter only invoiceStatus = true ---
//         const filtered = invoices.filter(inv => inv.invoiceStatus === true);

//         if (filtered.length === 0) {
//             return {
//                 studentInfo: {},
//                 personalInfo: {},
//                 parentInfo: {},
//                 invoices: [],
//                 summary: {}
//             };
//         }

//         // -------- STUDENT INFO ---------
//         const student = filtered[0].studentinvoice || {};

//         const studentInfo = {
//             studentName: `${student.firstName || ""} ${student.middleName || ""} ${student.lastName || ""}`.trim(),
//             course: student.course?.courseName || "",
//             scholarNumber: student.scholarNumber || "",
//             classSection: student.studentSemester?.classSections?.[0]?.section || "",
//             semester: student.studentSemester?.name || "",
//             academicYear: student.acdemicYear?.yearTitle || ""
//         };

//         const personalInfo = {
//             contactNo: student.phoneNumber || "",
//             email: student.email || ""
//         };

//         const parentInfo = {
//             fatherName: student.fatherName || "",
//             contactNo: student.parentNumber || "",
//             email: student.parentEmail || "",
//             address: student.pAddress || ""
//         };

//         // -------- INVOICE LOOP ---------
//         const formattedInvoices = filtered.map(inv => {
//             // Flags
//             const hasPlan = inv.feeInvoicedata && typeof inv.feeInvoicedata === "object";
//             const hasFeeType = !hasPlan && inv.studentinvoiceFeeType;

//             let invoiceNo = inv.invoiceNumber || "";
//             let dueDate = inv.dueDate || "";
//             let title = "";
//             let total = 0;
//             let feeItems = [];

//             // -------- CASE 1: PLAN INVOICE ---------
//             if (hasPlan) {
//                 const fee = inv.feeInvoicedata;

//                 const semesters = Array.isArray(fee.semesters) ? fee.semesters : [];
//                 const additionalFees = Array.isArray(fee.additionalFees) ? fee.additionalFees : [];

//                 semesters.forEach(s => {
//                     feeItems.push({
//                         name: s.name || "",
//                         dueDate: fee.EndDate || dueDate,
//                         amount: s.fee || 0,
//                         subTotal: s.fee || 0
//                     });
//                 });

//                 additionalFees.forEach(a => {
//                     feeItems.push({
//                         name: a.name || "",
//                         dueDate: fee.EndDate || dueDate,
//                         amount: a.fee || 0,
//                         subTotal: a.fee || 0
//                     });
//                 });

//                 total = fee.total || feeItems.reduce((sum, i) => sum + Number(i.amount), 0);
//                 invoiceNo = fee.InvoiceNumber || invoiceNo;
//                 title = semesters[0]?.name || fee.name || "";
//                 dueDate = fee.EndDate || dueDate;
//             }

//             // -------- CASE 2: FEE TYPE INVOICE ---------
//             else if (hasFeeType) {
//                 const ft = inv.studentinvoiceFeeType;

//                 const amount = Number(ft.feeValue || 0);

//                 feeItems.push({
//                     name: ft.name || "",
//                     dueDate: dueDate,
//                     amount,
//                     subTotal: amount
//                 });

//                 total = amount;
//                 title = ft.name || "";
//             }

//             // -------- PAYMENTS FOR THIS INVOICE ---------
//             const payments = Array.isArray(inv.studentMakePayment) ? inv.studentMakePayment : [];

//             const isApplied = payments.some(p => p.isApplyed === true);

//             return {
//                 studentInvoiceMapperId: inv.studentInvoiceMapperId,
//                 invoiceNo,
//                 title,
//                 dueDate,
//                 isApplied : false,
//                 total,
//                 subTotal: total,
//                 feeItems,
//                 payments
//             };
//         });

//         // -------- SUMMARY ---------
//         let appliedPayments = 0;
//         let unappliedPayments = 0;

//         filtered.forEach(inv => {
//             const payments = inv.studentMakePayment || [];
//             payments.forEach(p => {
//                 const amt = Number(p.paidAmount || 0);
//                 if (p.isApplyed) appliedPayments += amt;
//                 else unappliedPayments += amt;
//             });
//         });

//         const totalDue = formattedInvoices.reduce((sum, f) => sum + (f.total || 0), 0);

//         const remainingAmount = totalDue - appliedPayments;

//         const summary = {
//             appliedPayments:'',
//             unappliedPayments:'',
//             remainingAmount:'',
//             totalDue:''
//         };

//         return {
//             studentInfo,
//             personalInfo,
//             parentInfo,
//             invoices: formattedInvoices,
//             summary
//         };

//     } catch (error) {
//         console.error("Error formatting Fee Invoice Details:", error);
//         throw error;
//     }
// };

export async function getFeeDetailsByStudentId(studentId) {
  try {
    if (
      !(await studentRepository.assertStudentInRequestAcademicYear(studentId))
    ) {
      return {
        studentInfo: {},
        personalInfo: {},
        parentInfo: {},
        invoices: [],
        summary: {},
      };
    }

    const student = await studentRepository.getSingleStudentDetail(studentId);
    if (!student) {
      return {
        studentInfo: {},
        personalInfo: {},
        parentInfo: {},
        invoices: [],
        summary: {},
      };
    }

    const plainStudent = typeof student.get === "function" ? student.get({ plain: true }) : student;

    const studentInfo = {
      studentName:
        `${plainStudent.firstName || ""} ${plainStudent.middleName || ""} ${plainStudent.lastName || ""}`.trim(),
      course: plainStudent.course?.courseName || "",
      scholarNumber: plainStudent.scholarNumber || "",
      classSection: resolveStudentSection(plainStudent)?.section || "",
      term:
        plainStudent.studentClassSectionTerm?.term ??
        resolveProgramTerm(resolveStudentSection(plainStudent)) ??
        null,
      academicYear: plainStudent.studentSession?.sessionAcedmic?.yearTitle || "",
    };

    const personalInfo = {
      contactNo: plainStudent.phoneNumber || "",
      email: plainStudent.email || "",
    };

    const parentInfo = {
      fatherName: plainStudent.fatherName || "",
      contactNo: plainStudent.parentNumber || "",
      email: plainStudent.parentEmail || "",
      address: plainStudent.pAddress || "",
    };

    const invoiceRows =
      await studentFeeInvoiceRepo.findStudentFeeInvoicesByStudentId(studentId);

    const formattedInvoices = (invoiceRows || []).map((inv) => {
      const p = typeof inv.get === "function" ? inv.get({ plain: true }) : inv;
      const items = (p.feeInvoiceItems || []).map((item) => ({
        name: item.feeTypeCatalog?.name || item.name || "Fee Item",
        refundable: item.feeTypeCatalog?.refundable ?? null,
        dueDate: p.dueDate,
        amount: Number(item.amount || 0),
        subTotal: Number(item.amount || 0),
        waiver: Number(item.waiver || 0),
      }));

      const total = Number(p.total || 0);
      const paidAmount = Number(p.paidAmount || 0);

      return {
        studentFeeInvoiceId: p.studentFeeInvoiceId,
        invoiceNo: String(p.studentFeeInvoiceId),
        title: p.feePlanItem?.name || items[0]?.name || "Fee Invoice",
        dueDate: p.dueDate || "",
        isApplied: p.paymentStatus === "paid",
        total,
        subTotal: total,
        paidAmount,
        balanceDue: Math.max(0, total - paidAmount),
        paymentStatus: p.paymentStatus,
        feeItems: items,
        payments: [],
      };
    });

    const totalDue = formattedInvoices.reduce(
      (sum, f) => sum + (f.total || 0),
      0,
    );
    const appliedPayments = formattedInvoices.reduce(
      (sum, f) => sum + (f.paidAmount || 0),
      0,
    );
    const remainingAmount = Math.max(0, totalDue - appliedPayments);

    const summary = {
      appliedPayments: appliedPayments,
      unappliedPayments: 0,
      remainingAmount: remainingAmount,
      totalDue: totalDue,
    };

    return {
      studentInfo,
      personalInfo,
      parentInfo,
      invoices: formattedInvoices,
      summary,
    };
  } catch (error) {
    console.error("Error formatting Fee Invoice Details:", error);
    throw error;
  }
}

export async function getBooksIssuedToStudent(studentId) {
  if (!(await isStudentInAcademicYear(studentId))) {
    return { message: "No issued books found", books: [] };
  }

  const rawData = await libraryRepository.getBooksIssuedToStudent(studentId);

  if (!rawData || rawData.length === 0) {
    return { message: "No issued books found", books: [] };
  }

  const studentDetails = rawData[0].studentDetailsBook;

  const groupedBooks = {};

  rawData.forEach((item) => {
    const bookId = item.bookDetails.libraryBookId;

    if (!groupedBooks[bookId]) {
      groupedBooks[bookId] = {
        bookDetails: item.bookDetails,
        inventory: [],
      };
    }

    groupedBooks[bookId].inventory.push({
      inventoryId: item.inventoryId,
      barcode: item.barcode,
      issueDate: item.issueDate,
      dueDate: item.dueDate,
      status: item.status,
      createdAt: item.createdAt,
    });
  });

  const booksArray = Object.values(groupedBooks);

  return {
    studentDetails,
    books: booksArray,
  };
}

export async function getStudentTimeTable(studentId) {
  const student =
    await studentRepository.getStudentDetailsRepository(studentId);

  if (!student) return { formatted: [] };

  const classSectionTermId =
    student.classSectionTermId ??
    (typeof student.get === "function" ? student.get({ plain: true }) : student)
      .classSectionTermId;

  if (!classSectionTermId) {
    return { formatted: [] };
  }

  const classSectionsId = resolveStudentClassSectionsId(
    typeof student.get === "function" ? student.get({ plain: true }) : student,
  );

  const subjectIds = classSectionsId
    ? await studentRepository.getSubjectIdsByClassSection(classSectionsId)
    : [];

  if (subjectIds.length === 0) return { formatted: [] };

  const timetable =
    await timeTableCreateRepository.getStudentTimeTableRepository(
      classSectionTermId,
      subjectIds,
    );

  return formatStudentTimetable(timetable);
}

function formatStudentTimetable(allData) {
  const allMappings = [];

  for (const item of allData) {
    const course = item.timeTableCourse || {};
    const classSection = resolveTimeTableRoutineSection(item) || {};

    for (const period of item.timeTableCells || []) {
      const {
        day,
        timeTableCellId,
        isSameTeacher,
        timeTableCreationId,
        timeTablecreation,
        timeTableSubject,
        timeTableTeacherSubject,
        timeTableCellTeachers,
      } = period;

      const subjectData = isSameTeacher
        ? (timeTableTeacherSubject?.employeeSubject?.subjects ??
          timeTableTeacherSubject?.employeeSubject)
        : timeTableSubject;

      const teacherRow = timeTableCellTeachers?.[0];
      const teacherData = isSameTeacher
        ? timeTableTeacherSubject?.teacherEmployeeData
        : teacherRow?.employeeDetails;

      const mappingEntry = {
        timeTableCellId,
        userId: teacherData?.userId ?? teacherRow?.userId,
        employeeName: teacherData?.employeeName,
        employeeCode: teacherData?.employeeCode,
        pickColor: teacherData?.pickColor,
        subject: {
          subjectId: subjectData?.subjectId,
          Name: subjectData?.subjectName,
          Code: subjectData?.subjectCode,
        },
      };

      allMappings.push({
        day,
        timeTableCreationId,
        periodDetails: timeTablecreation,
        mappingEntry,
        baseMetadata: {
          courseName: course.courseName,
          courseCode: course.courseCode,
          courseId: item.courseId,
          class: classSection.year != null ? String(classSection.year) : "",
          section: classSection.section,
          classSectionsId: classSection.classSectionsId ?? null,
          classSectionTermId: item.classSectionTermId ?? null,
        },
      });
    }
  }

  const formatted = [];

  allMappings.forEach((curr) => {
    let rec = formatted.find((r) => r.courseId === curr.baseMetadata.courseId);

    if (!rec) {
      rec = {
        courseName: curr.baseMetadata.courseName,
        courseCode: curr.baseMetadata.courseCode,
        courseId: curr.baseMetadata.courseId,
        class: curr.baseMetadata.class,
        section: curr.baseMetadata.section,
        classSectionsId: curr.baseMetadata.classSectionsId,
        sectionRoutine: [],
      };
      formatted.push(rec);
    }

    let dayObj = rec.sectionRoutine.find((d) => d.day === curr.day);
    if (!dayObj) {
      dayObj = { day: curr.day, period: [] };
      rec.sectionRoutine.push(dayObj);
    }

    let periodObj = dayObj.period.find(
      (p) => p.timeTableCreationId === curr.timeTableCreationId,
    );
    if (!periodObj) {
      dayObj.period.push({
        timeTableCreationId: curr.timeTableCreationId,
        periodName: curr.periodDetails.periodName,
        isBreak: curr.periodDetails.isBreak,
        startTime: curr.periodDetails.startTime,
        endTime: curr.periodDetails.endTime,
        mappingData: [curr.mappingEntry],
      });
    } else {
      periodObj.mappingData.push(curr.mappingEntry);
    }
  });

  return { formatted };
}

function isGroupPeriodsEnabled(groupPeriods) {
  return (
    groupPeriods === true || groupPeriods === "true" || groupPeriods === "1"
  );
}

function buildProgramDetails(period, students = []) {
  const studentWithCourse = students.find(
    (s) => s.course && (s.course.courseName || s.course.courseId),
  );
  const studentWithTerm = students.find((s) => s.studentClassSectionTerm);

  const termRow = studentWithTerm?.studentClassSectionTerm || {};
  const section = termRow.classSection || {};

  const cell = period.timeTableCell || {};
  const routine = period.timeTableRoutine || cell.timeTableRoutine || {};
  const academicGroupScope =
    period.academicGroup?.scope || routine.academicGroup?.scope || {};

  const course =
    studentWithCourse?.course ||
    routine.timeTableCourse ||
    academicGroupScope.course ||
    period.timeTableCourse ||
    period.course ||
    {};

  const subject = period.timeTableSubject || cell.timeTableSubject || {};

  const scopeClassSectionTerm = academicGroupScope.classSectionTerm || {};
  const scopeSection = scopeClassSectionTerm.classSection || {};
  const routineTermRow = routine.timeTableClassSectionTerm || {};
  const routineSection = routineTermRow.classSection || {};

  return {
    classSectionsId:
      period.classSectionsId ??
      termRow.classSectionsId ??
      section.classSectionsId ??
      scopeClassSectionTerm.classSectionsId ??
      scopeSection.classSectionsId ??
      routineTermRow.classSectionsId ??
      routineSection.classSectionsId ??
      null,
    year:
      period.year ??
      section.year ??
      scopeSection.year ??
      routineSection.year ??
      null,
    section:
      period.section ??
      section.section ??
      scopeSection.section ??
      routineSection.section ??
      null,
    term:
      period.term ??
      termRow.term ??
      academicGroupScope.term ??
      scopeClassSectionTerm.term ??
      routineTermRow.term ??
      null,
    termType: course.termType ?? null,
    subjectId: subject.subjectId ?? null,
    subjectName: subject.subjectName ?? null,
    courseId: course.courseId ?? null,
    courseName: course.courseName ?? null,
    courseCode: course.courseCode ?? null,
  };
}

function buildPeriodMeta(period) {
  const cell = period.timeTableCell || {};
  return {
    timeTableCellDateWiseId: period.timeTableCellDateWiseId,
    timeTableCellId: period.timeTableCellId,
    date: period.date,
    day: cell.day ?? period.day,
    period: cell.period ?? period.period,
    timeTableType: cell.timeTableType,
    timeTableSubject: cell.timeTableSubject || period.timeTableSubject || null,
  };
}

export function parseAttendanceStatus(val) {
  if (!val) return null;
  let items = [];
  if (Array.isArray(val)) {
    items = val.flatMap((v) => (typeof v === "string" ? v.split(",") : [v]));
  } else if (typeof val === "string") {
    items = val.split(",");
  }

  const allowedStatuses = [
    "Present",
    "Absent",
    "Medical Leave",
    "Duty Leave",
    "Sports Leave",
    "NCC Leave",
    "Approved Leave",
    "Holiday",
  ];

  const allowedMap = {};
  for (const status of allowedStatuses) {
    allowedMap[status.toLowerCase()] = status;
  }

  const cleaned = items
    .map((v) => (v != null ? String(v).trim().toLowerCase() : ""))
    .filter((v) => allowedMap[v])
    .map((v) => allowedMap[v]);

  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : null;
}

async function buildClassSectionStudentsBlockFromPeriod(period, options = {}) {
  const classSectionTermId = period.classSectionTermId;
  const academicGroupId = period.academicGroupId;
  if (!classSectionTermId && !academicGroupId) {
    const error = new Error(
      "classSectionTermId or academicGroupId could not be resolved from timeTableCellDateWiseId",
    );
    error.statusCode = 400;
    throw error;
  }

  const students = toPlainRows(
    await studentRepository.getStudentsByPlacement(
      period,
      period.timeTableCellDateWiseId,
      options,
    ),
  );

  const programDetails = buildProgramDetails(period, students);

  return {
    classSectionTermId: classSectionTermId ? Number(classSectionTermId) : null,
    academicGroupId: academicGroupId ? Number(academicGroupId) : null,
    academicGroup: period.academicGroup ?? null,
    timeTableCellDateWiseId: period.timeTableCellDateWiseId,
    timeTableCellId: period.timeTableCellId,
    date: period.date,
    ...programDetails,
    programDetails,
    students,
    period: buildPeriodMeta(period),
  };
}

async function buildClassSectionStudentsBlock(dateWiseId, options = {}) {
  const period = await resolveSourcePeriodByDateWiseId(Number(dateWiseId));
  return buildClassSectionStudentsBlockFromPeriod(period, options);
}

export async function getStudentsByClassSection({
  timeTableCellDateWiseId,
  groupPeriods,
  attendanceStatus,
}) {
  try {
    const normalizedAttendanceStatus = parseAttendanceStatus(attendanceStatus);
    const options = { attendanceStatus: normalizedAttendanceStatus };

    const rawIds = Array.isArray(timeTableCellDateWiseId)
      ? timeTableCellDateWiseId
      : [timeTableCellDateWiseId];

    const uniqueIds = [];
    for (const id of rawIds) {
      const num = Number(id);
      if (num && !uniqueIds.includes(num)) {
        uniqueIds.push(num);
      }
    }

    if (!uniqueIds.length) {
      const error = new Error("timeTableCellDateWiseId is required");
      error.statusCode = 400;
      throw error;
    }

    const group = isGroupPeriodsEnabled(groupPeriods);
    const resolvedPeriods = await resolveSourcePeriodsByDateWiseIds(uniqueIds);

    if (uniqueIds.length === 1 || !group) {
      const periods = [];
      for (const period of resolvedPeriods) {
        periods.push(
          await buildClassSectionStudentsBlockFromPeriod(period, options),
        );
      }

      if (periods.length === 1) {
        return periods[0];
      }

      return { periods };
    }

    const classSectionTermId = resolvedPeriods[0].classSectionTermId;
    const academicGroupId = resolvedPeriods[0].academicGroupId;
    if (!classSectionTermId && !academicGroupId) {
      const error = new Error(
        "classSectionTermId or academicGroupId could not be resolved from timeTableCellDateWiseId",
      );
      error.statusCode = 400;
      throw error;
    }

    for (const period of resolvedPeriods) {
      if (
        classSectionTermId &&
        Number(period.classSectionTermId) !== Number(classSectionTermId)
      ) {
        const error = new Error(
          "All timeTableCellDateWiseId values must belong to the same classSectionTermId when groupPeriods=true",
        );
        error.statusCode = 400;
        throw error;
      }
      if (
        academicGroupId &&
        Number(period.academicGroupId) !== Number(academicGroupId)
      ) {
        const error = new Error(
          "All timeTableCellDateWiseId values must belong to the same academicGroupId when groupPeriods=true",
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const dateWiseIds = [];
    for (const period of resolvedPeriods) {
      dateWiseIds.push(period.timeTableCellDateWiseId);
    }

    const students = toPlainRows(
      await studentRepository.getStudentsByPlacement(
        resolvedPeriods[0],
        dateWiseIds,
        options,
      ),
    );

    const programDetails = buildProgramDetails(resolvedPeriods[0], students);
    const periodMetas = [];
    for (const period of resolvedPeriods) {
      periodMetas.push(buildPeriodMeta(period));
    }

    return {
      classSectionTermId: classSectionTermId
        ? Number(classSectionTermId)
        : null,
      academicGroupId: academicGroupId ? Number(academicGroupId) : null,
      academicGroup: resolvedPeriods[0].academicGroup ?? null,
      timeTableCellDateWiseId: dateWiseIds,
      timeTableCellDateWiseIds: dateWiseIds,
      date: resolvedPeriods[0].date,
      groupPeriods: true,
      ...programDetails,
      programDetails,
      periods: periodMetas,
      students,
    };
  } catch (error) {
    console.error("Service Error:", error);
    throw error;
  }
}

export async function getAllAnswerSheets(filters) {
  const { examScheduleId } = filters;

  let schedule;
  try {
    schedule =
      await studentRepository.getScopedExamScheduleForEvaluation(
        examScheduleId,
      );
  } catch (error) {
    const message = error.message || "Unable to load exam schedule";
    const scopedError = new Error(
      /academic year scope|institute scope|university scope/i.test(message)
        ? "Academic year or institute context is required"
        : message,
    );
    scopedError.statusCode = 400;
    throw scopedError;
  }

  if (!schedule) {
    const error = new Error(
      "Exam schedule not found for the selected institute/university",
    );
    error.statusCode = 404;
    throw error;
  }

  const sessionId =
    schedule.batch?.sessionId;
  const courseId =
    schedule.batch?.courseId;
  const term = schedule.term;

  if (sessionId == null || courseId == null || term == null) {
    return [];
  }

  const studentsdata = await studentRepository.getStudentsWithAnswerSheetStatus(
    sessionId,
    courseId,
    term,
    examScheduleId,
  );

  return studentsdata.map((student) => toPlainRow(student));
}

export async function getStudentsByElectiveSubject({
  timeTableCellDateWiseId,
  groupPeriods,
  attendanceStatus,
}) {
  const normalizedAttendanceStatus = parseAttendanceStatus(attendanceStatus);

  const rawIds = Array.isArray(timeTableCellDateWiseId)
    ? timeTableCellDateWiseId
    : [timeTableCellDateWiseId];

  const uniqueIds = [];
  for (const id of rawIds) {
    const num = Number(id);
    if (num && !uniqueIds.includes(num)) {
      uniqueIds.push(num);
    }
  }

  if (!uniqueIds.length) {
    const error = new Error("timeTableCellDateWiseId is required");
    error.statusCode = 400;
    throw error;
  }

  const cellDateWiseRows = await model.timeTableCellDateWiseModel.findAll({
    where: { timeTableCellDateWiseId: { [Op.in]: uniqueIds } },
    include: [
      {
        model: model.timeTableCellModel,
        as: "timeTableCell",
        include: [
          {
            model: model.electiveSubjectModel,
            as: "timeTableElective",
            attributes: [
              "electiveSubjectId",
              "electiveSubjectName",
              "electiveSubjectCode",
            ],
          },
          {
            model: model.subjectModel,
            as: "timeTableSubject",
            attributes: ["subjectId", "subjectName", "subjectCode"],
          },
          {
            model: model.timeTableRoutineModel,
            as: "timeTableRoutine",
            include: [
              {
                model: model.courseModel,
                as: "timeTableCourse",
                attributes: ["courseId", "courseName", "courseCode"],
              },
            ],
          },
          {
            model: model.timeTableStructurePeriodsModel,
            as: "timeTablecreation",
            attributes: ["periodName", "startTime", "endTime"],
          },
        ],
      },
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["roomNumber"],
      },
    ],
  });

  if (!cellDateWiseRows.length) {
    const error = new Error("timeTableCellDateWiseId not found");
    error.statusCode = 404;
    throw error;
  }

  const firstRow = cellDateWiseRows[0];
  const plainFirst = firstRow.get({ plain: true });
  const cell = plainFirst.timeTableCell || {};
  const electiveSubjectId =
    plainFirst.electiveSubjectId || cell.electiveSubjectId;

  if (!electiveSubjectId) {
    const error = new Error(
      "This class schedule is not for an elective subject",
    );
    error.statusCode = 400;
    throw error;
  }

  const electiveSubject = cell.timeTableElective || {};
  const dateWiseIds = cellDateWiseRows.map((r) => r.timeTableCellDateWiseId);

  const attendanceWhere = { timeTableCellDateWiseId: { [Op.in]: dateWiseIds } };
  if (normalizedAttendanceStatus && normalizedAttendanceStatus.length > 0) {
    attendanceWhere.attendanceStatus = { [Op.in]: normalizedAttendanceStatus };
  }

  const mappings = await model.studentElectiveSubjectModel.findAll({
    where: { electiveSubjectId: Number(electiveSubjectId) },
    include: [
      {
        model: model.studentModel,
        as: "student",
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
          studentClassSectionTermWithSectionInclude({
            termRequired: false,
            sectionRequired: false,
            sectionAttributes: ["classSectionsId", "section", "year"],
          }),
          {
            model: model.courseModel,
            as: "course",
            attributes: ["courseId", "courseName", "courseCode"],
          },
          {
            model: model.attendanceModel,
            as: "studentAttendance",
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
            required:
              normalizedAttendanceStatus &&
                normalizedAttendanceStatus.length > 0
                ? true
                : false,
          },
        ],
      },
    ],
  });

  const students = mappings
    .map((m) => (m.student ? m.student.get({ plain: true }) : null))
    .filter(Boolean);

  const course =
    students[0]?.course || cell.timeTableRoutine?.timeTableCourse || {};

  return {
    classSectionTermId: null,
    timeTableCellDateWiseId: dateWiseIds,
    timeTableCellDateWiseIds: dateWiseIds,
    date: plainFirst.date,
    day: cell.day,
    period: cellDateWiseRows
      .map((r) => r.timeTableCell?.period)
      .filter(Boolean)
      .join(", "),
    groupPeriods: isGroupPeriodsEnabled(groupPeriods),
    isElective: true,
    subjectName: electiveSubject.electiveSubjectName || "Elective Subject",
    courseName: course.courseName || "-",
    courseCode: course.courseCode || "-",
    section: "-",
    classScheduleItem: {
      day: cell.day,
      timeTableType: "elective",
      electiveSubjectId: Number(electiveSubjectId),
    },
    periods: cellDateWiseRows.map((r) => ({
      timeTableCellDateWiseId: r.timeTableCellDateWiseId,
      timeTableCellId: r.timeTableCellId,
      date: r.date,
      day: r.timeTableCell?.day,
      period: r.timeTableCell?.period,
      timeTableType: "elective",
    })),
    students,
  };
}
