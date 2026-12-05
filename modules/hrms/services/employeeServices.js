import { Op } from "sequelize";
import sequelize from "../../../database/sequelizeConfig.js";
import * as model from "../../../models/index.js";
import * as employeeRepository from "../repository/employeeRepository.js";
import * as employeeAddressRepository from "../repository/employeeAddressRepository.js";
import * as employeeOfficeRepository from "../repository/employeeOfficeRepository.js";
import * as employeeRoleRepository from "../repository/employeeRoleRepository.js";
import * as employeeSkillRepository from "../repository/employeeSkillRepository.js";
import * as employeeDocumentRepository from "../repository/employeeDocumentRepository.js";
import * as employeeQualificationRepository from "../repository/employeeQualificationRepository.js";
import * as employeeExperianceRepository from "../repository/employeeExperianceRepository.js";
import * as employeeAchivementRepository from "../repository/employeeAchivementRepository.js";
import * as employeeWardRepository from "../repository/employeeWardRepository.js";
import * as employeeActivityRepository from "../repository/employeeActivityRepository.js";
import * as employeeReferenceRepository from "../repository/employeeReferenceRepository.js";
import * as employeeResearchRepository from "../repository/employeeResearchRepository.js";
import * as employeeLongLeaveRepository from "../repository/employeeLongLeaveRepository.js";
import * as employeeMetaDataRepository from "../repository/employeeMetaDataRepository.js";
import * as employeeFilesRepository from "../repository/employeeFilesRepository.js";
import { uploadFile } from "../../../utility/awsServices.js";
import { employeeRegister } from "../../iam/services/userServices.js";
import * as registerRepository from "../../iam/repository/userRepository.js";
import * as userRoleService from "../../iam/services/userRoleService.js";
import {
  getCampusCode,
  getInstituteCode,
} from "../../shared/repository/collegeRepository.js";
import * as libraryRepository from "../../../modules/library/repository/libraryCreationRepository.js";
import * as timeTableCreateRepository from "../../timetable/repository/timeTablecreateRepository.js";
import * as employeeScheduleRepository from "../repository/employeeScheduleRepository.js";
import * as attendanceRepository from "../../timetable/repository/attendanceRepository.js";
import * as classSectionTermRepository from "../../student/repository/classSectionTermRepository.js";
import * as evaluationRepository from "../../examination/repository/evalutionRepository.js";
import { getSingleRoleDetails } from "../../iam/repository/roleRepository.js";
import { addHead } from "../../../modules/organization/repository/headRepository.js";
import {
  countWeekdayInRange,
  formatQueryDate,
  parseLocalDateOnly,
} from "../../../utility/helper.js";
import { resolveTimeTableRoutineSection } from "../../../utility/classSectionIncludes.js";
import { ROLES } from "../../../const/roles.js";
import moment from "moment";
import { getTenantStore, getAcademicYearId } from "../../../utility/requestContext.js";
import { decimalAdd } from "../../../utility/decimalMoney.js";
import { getDownloadSignedUrl } from "../../../utility/s3Helper.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { parseCustomDate } from "../../../utility/dateFormat.js";
import { getEmployeeCodesTypesForStudentImport } from "../../shared/repository/codeMasterRepository.js";
import { scoped } from "../../../utility/scoped.js";

function createHttpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function generateEmployeeNumber(campusId, instituteId, transaction = null) {
  const getCampusCodeDetail = await getCampusCode(campusId);
  const getInstitueCodeDetail = await getInstituteCode(instituteId);
  const campusCode = getCampusCodeDetail?.get("campusCode");
  const institueCode = getInstitueCodeDetail?.get("instituteCode");

  if (!campusCode || !institueCode) {
    throw createHttpError(
      `Cannot generate employee code: invalid campusId (${campusId}) or instituteId (${instituteId})`,
      400,
    );
  }

  const getPreviousEnrollNumber =
    await employeeRepository.getPreviousEnrollNumber(
      campusCode,
      institueCode,
      transaction,
    );
  const previousEnrollNumber = getPreviousEnrollNumber
    ? getPreviousEnrollNumber.get("employee_Code")
    : null;
  let enrollNumber;
  if (previousEnrollNumber) {
    const enrollNumberParts = previousEnrollNumber.split("/");
    const enrollNumberPrefix = enrollNumberParts.slice(0, 3).join("/");
    const parsedSuffix = parseInt(enrollNumberParts[3], 10);
    if (enrollNumberParts.length >= 4 && !Number.isNaN(parsedSuffix)) {
      const enrollNumberSuffix = parsedSuffix + 1;
      enrollNumber = `${enrollNumberPrefix}/${enrollNumberSuffix.toString().padStart(6, "0")}`;
    } else {
      const yearLastTwoDigits = moment().format("YY");
      enrollNumber = `${campusCode}/${institueCode}/${yearLastTwoDigits}/100001`;
    }
  } else {
    const yearLastTwoDigits = moment().format("YY");
    enrollNumber = `${campusCode}/${institueCode}/${yearLastTwoDigits}/100001`;
  }
  return enrollNumber;
}

function normalizeLongLeaves(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      ...row,
      leaveType: row?.leaveType ?? row?.leave_type ?? null,
      DateOfLeaving:
        row?.DateOfLeaving ?? row?.dateOfLeaving ?? row?.fromDate ?? null,
      DateOfRejoining:
        row?.DateOfRejoining ?? row?.dateOfRejoining ?? row?.toDate ?? null,
      remark: row?.remark ?? row?.reason ?? null,
    }))
    .filter((row) => Number.isInteger(Number(row?.leaveType)))
    .map((row) => ({
      leaveType: Number(row.leaveType),
      DateOfLeaving: row.DateOfLeaving,
      DateOfRejoining: row.DateOfRejoining,
      remark: row.remark,
    }));
}

function normalizeActivities(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      activity: row?.activity ?? row?.activityName ?? null,
      monthYear: row?.monthYear ?? row?.date ?? null,
      remarks: row?.remarks ?? row?.description ?? row?.category ?? null,
    }))
    .filter((row) => row.activity);
}

function normalizeAchievements(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      ...row,
      achievementCategory:
        row?.achievementCategory ?? row?.achievement_category ?? null,
      title: row?.title ?? row?.achievementName ?? null,
    }))
    .filter((row) => Number.isInteger(Number(row?.achievementCategory)))
    .map((row) => ({
      ...row,
      achievementCategory: Number(row.achievementCategory),
    }));
}

function extractS3FileId(val) {
  if (val == null || val === "" || val === "null" || val === 0 || val === "0")
    return null;
  if (typeof val === "object") {
    if (val.id != null) return extractS3FileId(val.id);
    if (val.fileUploadId != null) return extractS3FileId(val.fileUploadId);
    return null;
  }
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
}

async function linkEmployeeS3Files(
  fileIds = [],
  employeeId,
  companyId,
  transaction,
) {
  const validIds = [
    ...new Set(
      fileIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  if (validIds.length === 0) return;

  await model.s3FileModel.update(
    {
      status: "active",
      entityType: "employee_document",
      entityId: String(employeeId),
      ...(companyId ? { companyId: Number(companyId) } : {}),
    },
    {
      where: { id: validIds },
      transaction,
    },
  );
}

async function enrichS3FileRecord(fileRecord) {
  if (!fileRecord || typeof fileRecord !== "object") return fileRecord || null;
  const plain = toPlain(fileRecord);
  if (plain?.s3Key && !plain?.url) {
    try {
      plain.url = await getDownloadSignedUrl(plain.s3Key);
    } catch (err) {
      console.warn(
        "Failed to generate download url for s3Key:",
        plain.s3Key,
        err.message,
      );
    }
  }
  return plain;
}

function normalizeDocumentAttachments(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      ...row,
      document: row?.document ?? row?.documentType ?? null,
      attachment: extractS3FileId(row?.attachment),
    }))
    .filter((row) => Number.isInteger(Number(row?.document)));
}

function toPlain(value) {
  return typeof value?.toJSON === "function" ? value.toJSON() : value;
}

function mapRoleData(authUser = {}) {
  const defaultRole = authUser?.defaultRoleRef;
  if (defaultRole?.roleId != null || defaultRole?.role) {
    return {
      roleId:
        defaultRole.roleId != null
          ? Number(defaultRole.roleId)
          : authUser.defaultRoleId != null
            ? Number(authUser.defaultRoleId)
            : null,
      role: defaultRole.role || "",
    };
  }

  const userRolePermissions = authUser?.userRolePermissions || [];
  const withRole = userRolePermissions.find(
    (urp) => urp?.userRole?.role || urp?.roleId,
  );
  const roleId = authUser?.defaultRoleId ?? withRole?.roleId ?? null;
  return {
    roleId: roleId != null ? Number(roleId) : null,
    role: withRole?.userRole?.role || "",
  };
}

function mapEmployment(item = {}, officeEntry = {}) {
  const officialMail =
    officeEntry?.officialEmailId ||
    officeEntry?.officalEmailId ||
    officeEntry?.officeMailId ||
    "";
  const officialMob =
    officeEntry?.officialMobileNumber || officeEntry?.officalMobileNumber || "";
  const codeMasterDesig = officeEntry?.codeMasterDesignation;
  const designationText =
    codeMasterDesig?.code ||
    codeMasterDesig?.description ||
    (typeof officeEntry?.designation === "string"
      ? officeEntry.designation
      : "");
  return {
    departmentId: item?.departmentId ?? null,
    departmentName: item?.employeeDepartment?.departmentName || "",
    employmentType: item?.employmentType || "",
    joiningDate: officeEntry?.joiningDate || "",
    noticePeriod: officeEntry?.noticePeriod ?? "",
    employeeFileNumber: officeEntry?.employeeFileNumber || "",
    officialEmailId: officialMail,
    officialMobileNumber: officialMob,
    officeExtensionNumber: officeEntry?.officeExtensionNumber || "",
    designationId: officeEntry?.designation ?? null,
    designation: designationText,
    salutation: officeEntry?.salutation || "",
  };
}

5;
function getMetaCode(item = {}, type) {
  return (
    item?.employeeMetaData?.find(
      (metaItem) =>
        String(metaItem?.typess?.codes?.codeMasterType || "")
          .trim()
          .toLowerCase() === type,
    )?.typess?.code || ""
  );
}

function safeParseJsonField(val, fallback = null) {
  if (val == null) return fallback;
  if (typeof val === "object") return val;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function addEmployee(data, files, createdBy, roleId) {
  const store = getTenantStore();
  let instituteId = data.instituteId || store.instituteId;
  let campusId = data.campusId || store.campusId;
  let universityId = data.universityId || store.universityId;

  if ((!campusId || !universityId) && instituteId) {
    const instRecord = await model.instituteModel.findByPk(instituteId, {
      attributes: ["campusId", "universityId"],
    });
    if (instRecord) {
      campusId = campusId || (instRecord.campusId ?? instRecord.get?.("campusId"));
      universityId = universityId || (instRecord.universityId ?? instRecord.get?.("universityId"));
    }
  }

  data.instituteId = instituteId;
  data.campusId = campusId;
  data.universityId = universityId;

  return withAuditEvent(AUDIT_EVENTS.EMPLOYEE_CREATE, async ({ transaction }) => {
    const address = safeParseJsonField(data.address, null);
    const corsAddress = safeParseJsonField(data.corsAddress, null);
    const office = safeParseJsonField(data.office, null) || {};
    const officialEmail =
      data.officialEmailId ?? office.officialEmailId ?? null;
    const officialMobile =
      data.officialMobileNumber ?? office.officialMobileNumber ?? null;
    const rawDesignation = office.designation ?? data.designation ?? null;
    const designation =
      rawDesignation != null && rawDesignation !== ""
        ? !Number.isNaN(Number(rawDesignation))
          ? Number(rawDesignation)
          : rawDesignation
        : null;
    const salutation = office.salutation ?? data.salutation ?? null;
    const normalizedOffice = {
      ...office,
      designation,
      salutation,
      officialEmailId: officialEmail,
      officialMobileNumber: officialMobile,
    };

    const skills = safeParseJsonField(data.skill, []);
    const documents = safeParseJsonField(data.documents, []);
    const qualifications = safeParseJsonField(data.qualification, []);
    const experiences = safeParseJsonField(data.experience, []);
    const achievementsRaw = safeParseJsonField(data.achievements, []);
    const achievements = normalizeAchievements(achievementsRaw);
    const wards = safeParseJsonField(data.ward, []);
    const activitiesRaw = safeParseJsonField(data.activity, []);
    const activities = normalizeActivities(activitiesRaw);
    const references = safeParseJsonField(data.reference, []);
    const research = safeParseJsonField(data.research, []);
    const longLeavesRaw = safeParseJsonField(data.longLeave, []);
    const longLeaves = normalizeLongLeaves(longLeavesRaw);

    const employeePersonalDetail = {
      personalEmail: officialEmail || address?.personalEmail || null,
      mobileNumber: address?.mobileNumber || officialMobile || null,
    };

    const employeeRegisterData = {
      universityId,
      employeeName: data.employeeName,
      userId: null,
      instituteId,
      roleId: null,
    };

    const userId = await employeeRegister(
      employeePersonalDetail,
      employeeRegisterData,
      transaction,
    );

    // Assign role → copies role_permissions into user_role_permission_scope
    const assignedRoleId = Number(roleId);
    await userRoleService.assignRoleToUser(
      userId,
      assignedRoleId,
      [],
      transaction,
    );
    await registerRepository.updateUser(
      userId,
      { defaultRoleId: assignedRoleId },
      transaction,
    );

    // Add employee
    data.createdBy = createdBy;
    data.userId = userId;
    data.roleId = null;
    data.employeePhoto = extractS3FileId(data.employeePhoto);
    data.employeeSignature = extractS3FileId(data.employeeSignature);
    data.employeeCode = await generateEmployeeNumber(
      data.campusId,
      data.instituteId,
    );
    delete data.department;
    data.departmentId = data.departmentId ? Number(data.departmentId) : null;

    const employee = await employeeRepository.addEmployee(data, transaction);
    const employeeId = employee.dataValues.employeeId;

    // Associate user and employee
    await registerRepository.adminUser({ userId, employeeId }, transaction);

    const { campusId, employeeName } = employee.dataValues;

    // image / files upload and AWS S3 JSON URLs handling
    if (files && typeof files === "object" && Object.keys(files).length > 0) {
      const uploadPromises = Object.keys(files).map(async (key) => {
        const file = files[key];
        const s3Response = await uploadFile(file);
        const url = s3Response.Location;
        const fileData = { key, url, userId, createdBy };
        await employeeFilesRepository.addEmployeeFiles(fileData, transaction);
      });

      await Promise.all(uploadPromises);
    }

    const jsonFiles = safeParseJsonField(
      data.files ?? data.employeeFiles,
      null,
    );
    if (jsonFiles) {
      if (Array.isArray(jsonFiles)) {
        for (const fileItem of jsonFiles) {
          if (fileItem?.url) {
            await employeeFilesRepository.addEmployeeFiles(
              {
                key: fileItem.key || fileItem.fieldName || "document",
                url: fileItem.url,
                userId,
                createdBy,
              },
              transaction,
            );
          }
        }
      } else if (typeof jsonFiles === "object") {
        for (const [key, url] of Object.entries(jsonFiles)) {
          if (url) {
            await employeeFilesRepository.addEmployeeFiles(
              {
                key,
                url: typeof url === "string" ? url : url?.url,
                userId,
                createdBy,
              },
              transaction,
            );
          }
        }
      }
    }

    // Add employee address
    if (address) {
      await employeeAddressRepository.addAddress(
        {
          userId,
          employeeId,
          createdBy,
          pAddress: address.pAddress || null,
          pPincode: address.pPincode || null,
          pCountry: address.pCountry || null,
          pState: address.pState || null,
          pCity: address.pCity || null,
          mobileNumber: address.mobileNumber || null,
          personalEmail: address.personalEmail || null,
        },
        transaction,
      );
    }

    // Add employee cor-address (employee_cor_address: address, pincode, cCity, cState, cCountry)
    if (corsAddress) {
      await employeeAddressRepository.addCorsAddress(
        {
          userId,
          employeeId,
          createdBy,
          address: corsAddress.address ?? corsAddress.cAddress ?? null,
          pincode: corsAddress.pincode ?? corsAddress.cPincode ?? null,
          cCity: corsAddress.cCity || null,
          cState: corsAddress.cState || null,
          cCountry: corsAddress.cCountry || null,
        },
        transaction,
      );
    }

    // Add employee office details
    await employeeOfficeRepository.addOfficeDetails(
      {
        userId,
        employeeId,
        createdBy,
        ...normalizedOffice,
      },
      transaction,
    );

    // Add employee skills
    for (const skill of skills) {
      await employeeSkillRepository.addEmployeeSkill(
        {
          employeeId,
          userId,
          createdBy,
          ...skill,
          name: skill.name ?? skill.skill,
          proficiencyLevel: skill.proficiencyLevel ?? skill.proficiency,
        },
        transaction,
      );
    }

    // Add employee documents (frontend "documents" tab) -> employee_qualification table
    const validDocsForQualification = normalizeDocumentAttachments(
      documents || [],
    ).filter((doc) => doc?.receivedDate);
    for (const document of validDocsForQualification) {
      await employeeQualificationRepository.addEmployeeQualification(
        {
          employeeId,
          userId,
          createdBy,
          ...document,
        },
        transaction,
      );
    }

    // Link and activate S3 files for employeePhoto, employeeSignature, and document attachments
    const employeeS3FileIds = [
      data.employeePhoto,
      data.employeeSignature,
      ...validDocsForQualification.map((d) => d?.attachment),
    ].filter(Boolean);
    await linkEmployeeS3Files(
      employeeS3FileIds,
      employeeId,
      data.campusId || data.instituteId,
      transaction,
    );

    // Add employee qualifications (frontend "qualification" tab) -> employee_documents table
    const validQualificationsForDocuments = (qualifications || [])
      .filter((q) => q?.qualifications && q?.degreeLevel)
      .map((q) => ({
        ...q,
        // Backward-compatible fallback for non-null stream column in some DBs
        stream: q?.stream ?? q?.degreeLevel,
      }));
    for (const qualification of validQualificationsForDocuments) {
      await employeeDocumentRepository.addEmployeeDocuments(
        {
          employeeId,
          userId,
          createdBy,
          ...qualification,
        },
        transaction,
      );
    }

    // Add employee experiences
    for (const experience of experiences) {
      await employeeExperianceRepository.addEmployeeExperiance(
        {
          employeeId,
          userId,
          createdBy,
          ...experience,
        },
        transaction,
      );
    }

    // Add employee achievements
    for (const achievement of achievements) {
      await employeeAchivementRepository.addEmployeeAchievement(
        {
          employeeId,
          userId,
          createdBy,
          ...achievement,
        },
        transaction,
      );
    }

    // Add employee wards
    for (const ward of wards) {
      await employeeWardRepository.addEmployeeWard(
        {
          employeeId,
          userId,
          createdBy,
          ...ward,
        },
        transaction,
      );
    }

    // Add employee activities
    for (const activity of activities) {
      await employeeActivityRepository.addEmployeeActivity(
        {
          employeeId,
          userId,
          createdBy,
          ...activity,
        },
        transaction,
      );
    }

    // Add employee references
    for (const reference of references) {
      await employeeReferenceRepository.addEmployeeReference(
        {
          employeeId,
          userId,
          createdBy,
          ...reference,
        },
        transaction,
      );
    }

    // Add employee research
    for (const researchItem of research) {
      await employeeResearchRepository.addEmployeeResearch(
        {
          employeeId,
          userId,
          createdBy,
          ...researchItem,
        },
        transaction,
      );
    }

    // Add employee long leaves
    for (const longLeave of longLeaves) {
      await employeeLongLeaveRepository.addEmployeeLongLeave(
        {
          employeeId,
          userId,
          createdBy,
          ...longLeave,
        },
        transaction,
      );
    }

    //  allDropDownData
    if (data.allDropDownData) {
      const allDropDownDataObject = safeParseJsonField(
        data.allDropDownData,
        null,
      );

      if (
        typeof allDropDownDataObject === "object" &&
        allDropDownDataObject !== null &&
        Array.isArray(allDropDownDataObject.type) &&
        Array.isArray(allDropDownDataObject.code)
      ) {
        const type = allDropDownDataObject.type;
        const code = allDropDownDataObject.code;

        if (type.length !== code.length) {
          throw new Error("Types and codes arrays must be of the same length.");
        }

        // DB: types → employee_code_master_type_id, codes → employee_code_master_id
        // Payload: type[] = master ids, code[] = type option ids
        const entries = type.map((masterId, index) => ({
          userId,
          employeeId,
          createdBy,
          types: code[index],
          codes: masterId,
        }));

        await employeeMetaDataRepository.employeeMetaData(entries, transaction);
      } else {
        throw new Error("Invalid format for allDropDownData.");
      }
    }

    if (data.isAdmin === true) {
      const headData = {
        campusId,
        instituteId,
        universityId,
        createdBy,
        updatedBy: createdBy,
        headName: employeeName,
        mobileNumber: mobileNumber || officialMobile,
        alternateNumber: officialMobile || mobileNumber,
        registerEmail: officialEmail || personalEmail,
        alternateEmail: personalEmail,
        isAdmin: true,
        designation: "Admin",
      };
      await addHead(headData, transaction);
    }
    return { message: "Employee data successfully added" };
  });
}

export async function updateEmployee(
  identifier,
  data,
  files,
  updatedBy,
  createdBy,
) {
  return withAuditEvent(AUDIT_EVENTS.EMPLOYEE_UPDATE, async ({ transaction }) => {
    const existingEmployee = await employeeRepository.assertScopedEmployee(
      identifier,
      { transaction },
    );
    if (!existingEmployee) {
      throw new Error(`Employee not found for id: ${identifier}`);
    }
    const employeeId = existingEmployee.employeeId;
    const userId = existingEmployee.userId;

    const address = safeParseJsonField(data.address, null);
    const corsAddress = safeParseJsonField(data.corsAddress, null);
    const office = safeParseJsonField(data.office, null);
    const officialEmail = data.officialEmailId ?? office?.officialEmailId;
    const officialMobile =
      data.officialMobileNumber ?? office?.officialMobileNumber;
    const rawDesignation = office?.designation ?? data.designation;
    const designation =
      rawDesignation !== undefined
        ? rawDesignation != null && rawDesignation !== ""
          ? !Number.isNaN(Number(rawDesignation))
            ? Number(rawDesignation)
            : rawDesignation
          : null
        : undefined;
    const salutation = office?.salutation ?? data.salutation;
    const normalizedOffice =
      office ||
      officialEmail !== undefined ||
      officialMobile !== undefined ||
      designation !== undefined ||
      salutation !== undefined
        ? {
            ...(office || {}),
            ...(designation !== undefined ? { designation } : {}),
            ...(salutation !== undefined ? { salutation } : {}),
            ...(officialEmail !== undefined
              ? { officialEmailId: officialEmail }
              : {}),
            ...(officialMobile !== undefined
              ? { officialMobileNumber: officialMobile }
              : {}),
          }
        : null;

    // array
    const skills = safeParseJsonField(data.skill, []);
    const documents = safeParseJsonField(data.documents, []);
    const qualifications = safeParseJsonField(data.qualification, []);
    const experiences = safeParseJsonField(data.experience, []);
    const achievementsRaw = safeParseJsonField(data.achievements, []);
    const achievements = normalizeAchievements(achievementsRaw);
    const wards = safeParseJsonField(data.ward, []);
    const activitiesRaw = safeParseJsonField(data.activity, []);
    const activities = normalizeActivities(activitiesRaw);
    const references = safeParseJsonField(data.reference, []);
    const research = safeParseJsonField(data.research, []);
    const longLeavesRaw = safeParseJsonField(data.longLeave, []);
    const longLeaves = normalizeLongLeaves(longLeavesRaw);
    const allDropDownData = safeParseJsonField(data.allDropDownData, {
      type: [],
      code: [],
    });

    //  Update main employee table
    const {
      roleId: incomingRoleId,
      campusId: _excludedCampusId,
      instituteId: _excludedInstituteId,
      department: _legacyDepartment,
      ...employeeUpdateData
    } = data;
    if (employeeUpdateData.employeePhoto !== undefined) {
      employeeUpdateData.employeePhoto = extractS3FileId(
        employeeUpdateData.employeePhoto,
      );
    }
    if (employeeUpdateData.employeeSignature !== undefined) {
      employeeUpdateData.employeeSignature = extractS3FileId(
        employeeUpdateData.employeeSignature,
      );
    }
    if (employeeUpdateData.departmentId !== undefined) {
      employeeUpdateData.departmentId = employeeUpdateData.departmentId
        ? Number(employeeUpdateData.departmentId)
        : null;
    }
    await employeeRepository.updateEmployee(
      employeeId,
      {
        ...employeeUpdateData,
        roleId: null, // role_id in employee table is always null; role is managed via user_role_permission_scope
        updatedBy,
      },
      transaction,
    );

    // Sync role → user_role_permission_scope + users.defaultRoleId
    const assignedRoleId = Number(incomingRoleId);
    const roleExists = await userRoleService.getUserRoles(userId);
    let hasRole = false;
    for (const role of roleExists) {
      if (Number(role.roleId) === assignedRoleId) {
        hasRole = true;
        break;
      }
    }
    if (!hasRole) {
      await userRoleService.assignRoleToUser(
        userId,
        assignedRoleId,
        [],
        transaction,
      );
    }
    await registerRepository.updateUser(
      userId,
      { defaultRoleId: assignedRoleId },
      transaction,
    );

    // Sync officialEmailId with user table email
    const updatedEmail = data.officialEmailId ?? office?.officialEmailId;
    if (updatedEmail && userId) {
      await registerRepository.updateUser(
        userId,
        { email: updatedEmail },
        transaction,
      );
    }

    //  Upload/update files (supports both binary uploads and AWS S3 JSON URLs)
    if (files && typeof files === "object" && Object.keys(files).length > 0) {
      const uploadPromises = Object.keys(files).map(async (key) => {
        const file = files[key];
        const s3Response = await uploadFile(file);
        const url = s3Response.Location;
        const fileData = { key, url, employeeId, userId, updatedBy };
        await employeeFilesRepository.updateEmployee(
          employeeId,
          fileData,
          transaction,
        );
      });
      await Promise.all(uploadPromises);
    }

    const jsonFiles = safeParseJsonField(
      data.files ?? data.employeeFiles,
      null,
    );
    if (jsonFiles) {
      if (Array.isArray(jsonFiles)) {
        for (const fileItem of jsonFiles) {
          if (fileItem?.url) {
            await employeeFilesRepository.updateEmployee(
              employeeId,
              {
                key: fileItem.key || fileItem.fieldName || "document",
                url: fileItem.url,
                employeeId,
                userId,
                updatedBy,
              },
              transaction,
            );
          }
        }
      } else if (typeof jsonFiles === "object") {
        for (const [key, url] of Object.entries(jsonFiles)) {
          if (url) {
            await employeeFilesRepository.updateEmployee(
              employeeId,
              {
                key,
                url: typeof url === "string" ? url : url?.url,
                employeeId,
                userId,
                updatedBy,
              },
              transaction,
            );
          }
        }
      }
    }

    //  Update Address
    if (address) {
      const addressPayload = {
        updatedBy,
        pAddress: address.pAddress || null,
        pPincode: address.pPincode || null,
        pCountry: address.pCountry || null,
        pState: address.pState || null,
        pCity: address.pCity || null,
        mobileNumber: address.mobileNumber || null,
        personalEmail: address.personalEmail || null,
      };

      const addressUpdateResult = await employeeAddressRepository.updateAddress(
        employeeId,
        addressPayload,
        transaction,
      );
      const updatedAddressCount = Array.isArray(addressUpdateResult)
        ? addressUpdateResult[0] || 0
        : 0;
      if (updatedAddressCount === 0) {
        await employeeAddressRepository.addAddress(
          {
            employeeId,
            userId,
            createdBy,
            ...addressPayload,
          },
          transaction,
        );
      }
    }

    if (corsAddress) {
      const corsAddressPayload = {
        updatedBy,
        address: corsAddress.address ?? corsAddress.cAddress ?? null,
        pincode: corsAddress.pincode ?? corsAddress.cPincode ?? null,
        cCity: corsAddress.cCity || null,
        cState: corsAddress.cState || null,
        cCountry: corsAddress.cCountry || null,
      };
      const corsUpdateResult =
        await employeeAddressRepository.updateCorsAddress(
          employeeId,
          corsAddressPayload,
          transaction,
        );
      const updatedCorsCount = Array.isArray(corsUpdateResult)
        ? corsUpdateResult[0] || 0
        : 0;
      if (updatedCorsCount === 0) {
        await employeeAddressRepository.addCorsAddress(
          {
            employeeId,
            userId,
            createdBy,
            ...corsAddressPayload,
          },
          transaction,
        );
      }
    }

    //  Update Office details
    if (normalizedOffice) {
      const officePayload = {
        updatedBy,
        ...normalizedOffice,
      };

      const existingOffice =
        await employeeOfficeRepository.getEmployeeOfficeByEmployeeId(
          employeeId,
        );

      if (existingOffice?.employeeOfficeId) {
        await employeeOfficeRepository.updateOfficeDetailsById(
          existingOffice.employeeOfficeId,
          officePayload,
          transaction,
        );
      } else {
        await employeeOfficeRepository.addOfficeDetails(
          {
            employeeId,
            userId,
            createdBy,
            ...normalizedOffice,
          },
          transaction,
        );
      }
    }

    // Update Skills:
    // If FE sends skill key (including []), treat it as source of truth and refresh.
    const hasSkillField = Object.prototype.hasOwnProperty.call(data, "skill");
    const hasDocumentsField = Object.prototype.hasOwnProperty.call(
      data,
      "documents",
    );
    const hasQualificationField = Object.prototype.hasOwnProperty.call(
      data,
      "qualification",
    );
    const hasExperienceField = Object.prototype.hasOwnProperty.call(
      data,
      "experience",
    );
    const hasAchievementsField = Object.prototype.hasOwnProperty.call(
      data,
      "achievements",
    );
    const hasWardField = Object.prototype.hasOwnProperty.call(data, "ward");
    const hasActivityField = Object.prototype.hasOwnProperty.call(
      data,
      "activity",
    );
    const hasReferenceField = Object.prototype.hasOwnProperty.call(
      data,
      "reference",
    );
    const hasResearchField = Object.prototype.hasOwnProperty.call(
      data,
      "research",
    );
    const hasLongLeaveField = Object.prototype.hasOwnProperty.call(
      data,
      "longLeave",
    );
    if (hasSkillField) {
      await employeeSkillRepository.refreshEmployeeSkills(
        employeeId,
        skills,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update Documents (frontend "documents" tab) -> employee_qualification table
    const validDocsForQualification = normalizeDocumentAttachments(
      documents || [],
    ).filter((doc) => doc?.receivedDate);
    if (hasDocumentsField) {
      await employeeQualificationRepository.refreshEmployeeQualifications(
        employeeId,
        validDocsForQualification,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Link and activate S3 files for employeePhoto, employeeSignature, and document attachments
    const employeeUpdateS3FileIds = [
      employeeUpdateData.employeePhoto,
      employeeUpdateData.employeeSignature,
      ...(hasDocumentsField
        ? validDocsForQualification.map((d) => d?.attachment)
        : []),
    ].filter(Boolean);
    await linkEmployeeS3Files(
      employeeUpdateS3FileIds,
      employeeId,
      data.campusId || data.instituteId,
      transaction,
    );

    // Update Qualifications (frontend "qualification" tab) -> employee_documents table
    const validQualificationsForDocuments = (qualifications || [])
      .filter((q) => q?.qualifications && q?.degreeLevel)
      .map((q) => ({
        ...q,
        stream: q?.stream ?? q?.degreeLevel,
      }));
    if (hasQualificationField) {
      await employeeDocumentRepository.refreshEmployeeDocuments(
        employeeId,
        validQualificationsForDocuments,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update Experiences
    if (hasExperienceField) {
      await employeeExperianceRepository.refreshEmployeeExperiences(
        employeeId,
        experiences,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update Achievements
    if (hasAchievementsField) {
      await employeeAchivementRepository.refreshEmployeeAchievements(
        employeeId,
        achievements,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update Wards
    if (hasWardField) {
      await employeeWardRepository.refreshEmployeeWards(
        employeeId,
        wards,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update Activities
    if (hasActivityField) {
      await employeeActivityRepository.refreshEmployeeActivities(
        employeeId,
        activities,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update References
    if (hasReferenceField) {
      await employeeReferenceRepository.refreshEmployeeReferences(
        employeeId,
        references,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    // Update Research
    if (hasResearchField) {
      await employeeResearchRepository.refreshEmployeeResearch(
        employeeId,
        research,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    //  Update Long Leaves
    if (hasLongLeaveField) {
      await employeeLongLeaveRepository.refreshEmployeeLongLeaves(
        employeeId,
        longLeaves,
        createdBy,
        updatedBy,
        transaction,
      );
    }

    //  Dropdown data
    if (data.allDropDownData) {
      const allDropDownDataObject = safeParseJsonField(
        data.allDropDownData,
        null,
      );

      if (
        allDropDownDataObject &&
        Array.isArray(allDropDownDataObject.type) &&
        Array.isArray(allDropDownDataObject.code)
      ) {
        const type = allDropDownDataObject.type;
        const code = allDropDownDataObject.code;

        if (type.length !== code.length) {
          throw new Error("Types and codes arrays must be of the same length.");
        }

        // DB: types → employee_code_master_type_id, codes → employee_code_master_id
        // Payload: type[] = master ids, code[] = type option ids
        const entries = type.map((masterId, index) => ({
          employeeId,
          userId,
          createdBy,
          updatedBy,
          types: code[index],
          codes: masterId,
        }));

        await employeeMetaDataRepository.updateEmployeeMetaData(
          entries,
          transaction,
        );
      }
    }

    return { message: "Employee data successfully updated" };
  });
}
// addEmployee(data,1)

function isTeacherRole(role) {
  return String(role ?? "").toUpperCase() === ROLES.TEACHER;
}

function formatTeacherSubjectMappings(rows) {
  return (rows || []).map((row) => {
    const plain = toPlain(row) || {};
    const subject = plain.employeeSubject || {};
    const course = subject.courseInfo || {};
    return {
      teacherSubjectMappingId: plain.teacherSubjectMappingId,
      subjectId: plain.subjectId ?? subject.subjectId,
      subjectName: subject.subjectName ?? null,
      subjectCode: subject.subjectCode ?? null,
      subjectType: subject.subjectType ?? null,
      subjectCategory: subject.subjectCategory ?? null,
      courseId: subject.courseId ?? null,
      courseName: course.courseName ?? null,
      courseCode: course.courseCode ?? null,
    };
  });
}

async function formatEmployeeListItem(row) {
  const item = toPlain(row) || {};
  const authUser = item?.user || item?.userEmployee || {};
  const mappedRoleData = mapRoleData(authUser);
  const officeEntry = Array.isArray(item?.office)
    ? item.office[0] || {}
    : item?.office || {};
  const addressEntry = Array.isArray(item?.address)
    ? item.address[0] || {}
    : item?.address || {};
  const employment = mapEmployment(item, officeEntry, addressEntry);

  const photoFile = await enrichS3FileRecord(item?.photoFile);
  const signatureFile = await enrichS3FileRecord(item?.signatureFile);

  return {
    ...item,
    photoFile,
    signatureFile,
    employeePhotoUrl: photoFile?.url || null,
    employeeSignatureUrl: signatureFile?.url || null,
    departmentName: item?.employeeDepartment?.departmentName || "",
    roleId: mappedRoleData.roleId,
    role: mappedRoleData.role ? [mappedRoleData.role] : [],
    joiningDate: employment.joiningDate,
    designationId: employment.designationId,
    designation: employment.designation,
    salutation: employment.salutation,
    gender: getMetaCode(item, "gender"),
    religion: getMetaCode(item, "religion"),
    nationality: getMetaCode(item, "nationality"),
    employment,
  };
}

export async function getAllEmployee(params = {}) {
  const { userId, role, employeeId: authEmployeeId} = params;

  if (isTeacherRole(role)) {
    const resolvedEmployeeId =
      await employeeRepository.resolveEmployeeIdForAuth({
        userId,
        employeeId: authEmployeeId,
      });
    if (!resolvedEmployeeId) {
      throw new Error("Employee not found for user");
    }

    const [employees, subjectMappings] = await Promise.all([
      employeeRepository.getAllEmployee(undefined, undefined, {
        employeeId: resolvedEmployeeId,
      }),
      employeeRepository.getTeacherSubject(resolvedEmployeeId, {}),
    ]);

    const formatted = await Promise.all(
      (employees || []).map(formatEmployeeListItem),
    );
    if (!formatted.length) {
      return [];
    }

    return [
      {
        ...formatted[0],
        subjects: formatTeacherSubjectMappings(subjectMappings),
      },
    ];
  }

  const result = await employeeRepository.getAllEmployee(params);
  const formatted = await Promise.all((result.data || []).map(formatEmployeeListItem));

  return { pagination: result?.pagination, data: formatted };
}

export async function getSingleEmployeeDetails(userId) {
  const result = await employeeRepository.getSingleEmployeeDetails(userId);
  return Promise.all(
    (result || []).map(async (row) => {
      const item = toPlain(row) || {};
      const user = item.userEmployee || {};
      const defaultRole = user.defaultRoleRef || {};

      item.photoFile = await enrichS3FileRecord(item.photoFile);
      item.signatureFile = await enrichS3FileRecord(item.signatureFile);
      item.employeePhotoUrl = item.photoFile?.url || null;
      item.employeeSignatureUrl = item.signatureFile?.url || null;

      if (Array.isArray(item.documents)) {
        for (const doc of item.documents) {
          if (doc.attachmentFile) {
            doc.attachmentFile = await enrichS3FileRecord(doc.attachmentFile);
          }
        }
      }

      item.roleId =
        defaultRole.roleId != null
          ? Number(defaultRole.roleId)
          : user.defaultRoleId != null
            ? Number(user.defaultRoleId)
            : null;
      item.role = defaultRole.role || null;
      delete item.userEmployee;

      const officeEntry = Array.isArray(item.office)
        ? item.office[0]
        : item.office;
      if (officeEntry) {
        const codeMasterDesig = officeEntry?.codeMasterDesignation;
        const designationText =
          codeMasterDesig?.code ||
          codeMasterDesig?.description ||
          (typeof officeEntry?.designation === "string"
            ? officeEntry.designation
            : "");
        item.designationId = officeEntry.designation ?? null;
        item.designation = designationText;
        item.salutation = officeEntry.salutation || "";
      }

      return item;
    }),
  );
}

export async function deleteEmployeeDetail(userId) {
  return withAuditEvent(AUDIT_EVENTS.EMPLOYEE_DELETE, async ({ transaction }) => {
    try {
      const [
        deleteEmployeeDetails,
        deleteEmployeeAddresses,
        deleteEmployeeOffices,
        deleteEmployeeRoles,
        deleteEmployeeSkills,
        deleteEmployeeDocuments,
        deleteEmployeeQualifications,
        deleteEmployeeExperiences,
        deleteEmployeeAchievements,
        deleteEmployeeWards,
        deleteEmployeeActivities,
        deleteEmployeeReferences,
        deleteEmployeeLongLeaves,
        deleteEmployeeMetaData,
      ] = await Promise.all([
        employeeRepository.deleteEmployeeDetail(userId, { transaction }),
        employeeAddressRepository.deleteEmployeeAddress(userId, { transaction }),
        employeeOfficeRepository.deleteEmployeeOffice(userId, { transaction }),
        employeeRoleRepository.deleteEmployeeRole(userId, { transaction }),
        employeeSkillRepository.deleteEmployeeSkill(userId, { transaction }),
        employeeDocumentRepository.deleteEmployeeDocuments(userId, { transaction }),
        employeeQualificationRepository.deleteEmployeeQualification(userId, { transaction }),
        employeeExperianceRepository.deleteEmployeeExperiance(userId, { transaction }),
        employeeAchivementRepository.deleteEmployeeAchievement(userId, { transaction }),
        employeeWardRepository.deleteEmployeeWard(userId, { transaction }),
        employeeActivityRepository.deleteEmployeeActivity(userId, { transaction }),
        employeeReferenceRepository.deleteEmployeeReference(userId, { transaction }),
        employeeLongLeaveRepository.deleteEmployeeLongLeave(userId, { transaction }),
        employeeMetaDataRepository.deleteEmployeeMetaData(userId, { transaction }),
      ]);

      const results = [
        deleteEmployeeDetails,
        deleteEmployeeAddresses,
        deleteEmployeeOffices,
        deleteEmployeeRoles,
        deleteEmployeeSkills,
        deleteEmployeeDocuments,
        deleteEmployeeQualifications,
        deleteEmployeeExperiences,
        deleteEmployeeAchievements,
        deleteEmployeeWards,
        deleteEmployeeActivities,
        deleteEmployeeReferences,
        deleteEmployeeLongLeaves,
        deleteEmployeeMetaData,
      ];

      const allDeleted = results.every((result) => result !== null);

      if (allDeleted) {
        return { message: "Employee and related records deleted successfully" };
      } else {
        return { message: "Some records were not found or not deleted" };
      }
    } catch (error) {
      console.error("Error deleting employee:", error);
      throw error;
    }
  });
}

function normalizeImportRow(rawRow = {}) {
  const exact = {};
  const normalized = {};
  for (const [rawKey, rawValue] of Object.entries(rawRow)) {
    const key = String(rawKey).trim();
    if (!key) continue;
    const value = typeof rawValue === "string" ? rawValue.trim() : rawValue;
    exact[key] = value;
    const compactKey = key.toLowerCase().replace(/[\s_]+/g, "");
    if (!(compactKey in normalized) || normalized[compactKey] === "") {
      normalized[compactKey] = value;
    }
  }
  return { exact, normalized };
}

function pickImportField(rowEntry, candidateKeys) {
  for (const key of candidateKeys) {
    const val = rowEntry.exact[key];
    if (val !== undefined && val !== null && val !== "") {
      return val;
    }
  }
  for (const key of candidateKeys) {
    const compact = key.toLowerCase().replace(/[\s_]+/g, "");
    const val = rowEntry.normalized[compact];
    if (val !== undefined && val !== null && val !== "") {
      return val;
    }
  }
  return null;
}

function unwrapImportScalar(value) {
  let current = value;
  if (Array.isArray(current)) {
    const nonEmpty = [];
    for (const item of current) {
      if (item != null && String(item).trim() !== "") {
        nonEmpty.push(item);
      }
    }
    if (nonEmpty.length === 0) {
      return null;
    }
    current = nonEmpty[0];
  }
  if (current == null) {
    return null;
  }
  if (typeof current === "string") {
    const trimmed = current.trim();
    const lower = trimmed.toLowerCase();
    if (trimmed === "" || lower === "null" || lower === "undefined") {
      return null;
    }
    return trimmed;
  }
  return current;
}

function parsePositiveIntId(value, label) {
  const scalar = unwrapImportScalar(value);
  if (scalar == null) {
    return null;
  }
  const text = String(scalar).trim();
  if (!/^\d+$/.test(text)) {
    throw createHttpError(
      `Invalid ${label} "${text}": must be a positive integer`,
      400,
    );
  }
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw createHttpError(
      `Invalid ${label} "${text}": must be a positive integer`,
      400,
    );
  }
  return parsed;
}

function normalizeRoleLookupInput(value, label) {
  const scalar = unwrapImportScalar(value);
  if (scalar == null) {
    return null;
  }
  const text = String(scalar).trim();
  if (/^-?\d+$/.test(text)) {
    const num = Number(text);
    if (!Number.isInteger(num) || num <= 0) {
      throw createHttpError(
        `Invalid ${label} "${text}": must be a positive integer`,
        400,
      );
    }
    return num;
  }
  return text;
}

function parseOptionalImportDate(value, rowLabel, fieldName) {
  if (value == null || value === "") {
    return null;
  }
  const parsed = parseCustomDate(value);
  if (!parsed) {
    throw createHttpError(
      `${rowLabel}: Invalid date format for ${fieldName}`,
      400,
    );
  }
  return parsed;
}

function parseOptionalImportInt(value, rowLabel, fieldName, minValue = 0) {
  if (value == null || value === "") {
    return null;
  }
  const text = String(value).trim();
  if (!/^-?\d+$/.test(text)) {
    throw createHttpError(
      `${rowLabel}: Invalid integer value for ${fieldName}`,
      400,
    );
  }
  const num = Number(text);
  if (!Number.isInteger(num) || num < minValue) {
    throw createHttpError(`${rowLabel}: Invalid value for ${fieldName}`, 400);
  }
  return num;
}

function isIdAllowedByFilter(filterValue, targetId) {
  const allowed = filterValue?.[Op.in];
  if (!Array.isArray(allowed)) {
    return true;
  }
  const numericTarget = Number(targetId);
  for (const id of allowed) {
    if (Number(id) === numericTarget) {
      return true;
    }
  }
  return false;
}

async function resolveImportTenantContext(commonData, transaction) {
  const store = getTenantStore();
  const requestedInstituteId = parsePositiveIntId(
    commonData.instituteId,
    "instituteId",
  );
  const requestedCampusId = parsePositiveIntId(commonData.campusId, "campusId");
  const requestedRole = normalizeRoleLookupInput(commonData.roleId, "roleId");

  const instituteId =
    requestedInstituteId ??
    (store.instituteId != null ? Number(store.instituteId) : null);
  if (!instituteId) {
    throw createHttpError("instituteId is required", 400);
  }

  if (store.instituteId != null && Number(store.instituteId) !== instituteId) {
    throw createHttpError(
      `instituteId (${instituteId}) does not match active institute (${store.instituteId})`,
      400,
    );
  }

  if (!isIdAllowedByFilter(store.accessFilter?.instituteId, instituteId)) {
    throw createHttpError(
      "Access denied: Insufficient permissions for this institute",
      403,
    );
  }

  const instituteRecord = await scoped(model.instituteModel).findByPk(
    instituteId,
    {
      attributes: ["instituteId", "campusId", "universityId"],
      transaction,
    },
  );
  if (!instituteRecord) {
    throw createHttpError(`Institute not found: ${instituteId}`, 400);
  }

  const instCampusId =
    instituteRecord.campusId ?? instituteRecord.get?.("campusId") ?? null;
  const instUniversityId =
    instituteRecord.universityId ??
    instituteRecord.get?.("universityId") ??
    null;

  const campusId =
    requestedCampusId ??
    (store.campusId != null
      ? Number(store.campusId)
      : instCampusId != null
        ? Number(instCampusId)
        : null);
  if (!campusId) {
    throw createHttpError("campusId is required", 400);
  }

  if (instCampusId != null && Number(instCampusId) !== campusId) {
    throw createHttpError(
      `campusId (${campusId}) does not belong to instituteId (${instituteId})`,
      400,
    );
  }

  if (store.campusId != null && Number(store.campusId) !== campusId) {
    throw createHttpError(
      `campusId (${campusId}) does not match active campus (${store.campusId})`,
      400,
    );
  }

  if (!isIdAllowedByFilter(store.accessFilter?.campusId, campusId)) {
    throw createHttpError(
      "Access denied: Insufficient permissions for this campus",
      403,
    );
  }

  const universityId =
    (store.universityId != null ? Number(store.universityId) : null) ??
    parsePositiveIntId(commonData.universityId, "universityId") ??
    (instUniversityId != null ? Number(instUniversityId) : null);

  if (!universityId) {
    throw createHttpError("universityId could not be resolved", 400);
  }

  if (
    instUniversityId != null &&
    Number(instUniversityId) !== universityId
  ) {
    throw createHttpError(
      "Access denied: Institute does not belong to active university",
      403,
    );
  }

  return {
    instituteId,
    campusId,
    universityId,
    defaultRoleInput: requestedRole,
    createdBy: commonData.createdBy,
    departmentFilter: store.accessFilter?.departmentId || null,
  };
}

async function loadImportLookups(instituteId, universityId, transaction) {
  const departments = await scoped(model.departmentModel).findAll({
    where: { instituteId, universityId },
    attributes: ["departmentId", "departmentName", "departmentCode"],
    transaction,
  });

  const deptById = new Map();
  const deptByName = new Map();
  const deptByCode = new Map();
  for (const dept of departments) {
    const plain = toPlain(dept);
    deptById.set(Number(plain.departmentId), Number(plain.departmentId));
    if (plain.departmentName) {
      deptByName.set(
        String(plain.departmentName).trim().toLowerCase(),
        Number(plain.departmentId),
      );
    }
    if (plain.departmentCode) {
      deptByCode.set(
        String(plain.departmentCode).trim().toLowerCase(),
        Number(plain.departmentId),
      );
    }
  }

  const codeMasterCategories = await getEmployeeCodesTypesForStudentImport();
  const codeMasterByType = new Map();
  for (const cat of codeMasterCategories || []) {
    const key = String(cat.codeMasterType || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, "");
    if (key) {
      codeMasterByType.set(key, cat);
    }
  }

  return { deptById, deptByName, deptByCode, codeMasterByType };
}

function resolveRowDepartment(rawDepartment, lookups, context, rowLabel) {
  let departmentId = null;
  if (
    rawDepartment != null &&
    rawDepartment !== "" &&
    rawDepartment !== 0 &&
    rawDepartment !== "0"
  ) {
    const text = String(rawDepartment).trim();
    if (/^\d+$/.test(text)) {
      const id = Number(text);
      if (!lookups.deptById.has(id)) {
        throw createHttpError(
          `${rowLabel}: Department ID ${id} does not exist in this institute`,
          400,
        );
      }
      departmentId = id;
    } else {
      const lower = text.toLowerCase();
      departmentId =
        lookups.deptByName.get(lower) ?? lookups.deptByCode.get(lower) ?? null;
      if (!departmentId) {
        throw createHttpError(
          `${rowLabel}: Department "${text}" not found in this institute`,
          400,
        );
      }
    }
  }

  if (context.departmentFilter && (!departmentId || !isIdAllowedByFilter(context.departmentFilter, departmentId))) {
    throw createHttpError(
      `${rowLabel}: Access denied for department`,
      403,
    );
  }

  return departmentId;
}

function resolveRowDesignation(rawDesignation, lookups, rowLabel) {
  if (rawDesignation == null || rawDesignation === "") {
    return null;
  }

  const designationCategory = lookups.codeMasterByType.get("designation");
  const codes = designationCategory?.codes || [];
  const text = String(rawDesignation).trim();

  if (/^\d+$/.test(text)) {
    const id = Number(text);
    if (id <= 0) {
      throw createHttpError(`${rowLabel}: Invalid designation "${text}"`, 400);
    }
    const foundById = codes.find(
      (c) => Number(c.employeeCodeMasterTypeId) === id,
    );
    if (!foundById) {
      throw createHttpError(
        `${rowLabel}: Invalid designation ID "${id}"`,
        400,
      );
    }
    return id;
  }

  const lower = text.toLowerCase();
  const matched = codes.find(
    (c) => String(c.code || "").trim().toLowerCase() === lower,
  );
  if (!matched) {
    throw createHttpError(
      `${rowLabel}: Invalid designation "${text}"`,
      400,
    );
  }
  return Number(matched.employeeCodeMasterTypeId);
}

function collectRowMetaPairs(rowEntry, lookups) {
  const pairs = [];
  for (const [typeKey, category] of lookups.codeMasterByType.entries()) {
    if (typeKey === "designation") continue;
    const rawVal = rowEntry.normalized[typeKey];
    if (rawVal == null || rawVal === "") continue;
    const target = String(rawVal).trim().toLowerCase();
    for (const codeObj of category.codes || []) {
      if (String(codeObj.code || "").trim().toLowerCase() === target) {
        pairs.push({
          codes: Number(category.employeeCodeMasterId),
          types: Number(codeObj.employeeCodeMasterTypeId),
        });
        break;
      }
    }
  }
  return pairs;
}

async function resolveNextAutoEmployeeCode(
  campusId,
  instituteId,
  usedCodes,
  transaction,
) {
  let candidate = await generateEmployeeNumber(campusId, instituteId, transaction);
  while (true) {
    if (!usedCodes.has(candidate)) {
      const existing = await scoped(model.employeeModel).findOne({
        where: { employeeCode: candidate },
        attributes: ["employeeId"],
        paranoid: false,
        transaction,
      });
      if (!existing) {
        usedCodes.add(candidate);
        return candidate;
      }
    }

    const parts = candidate.split("/");
    const lastPart = parts[parts.length - 1];
    const nextNum = parseInt(lastPart, 10) + 1;
    if (parts.length < 4 || Number.isNaN(nextNum)) {
      throw createHttpError(
        `Unable to generate unique employee code after "${candidate}"`,
        500,
      );
    }
    parts[parts.length - 1] = String(nextNum).padStart(
      Math.max(lastPart.length, 6),
      "0",
    );
    candidate = parts.join("/");
  }
}

export async function importEmployeeData(excelData, commonData = {}) {
  if (!Array.isArray(excelData) || excelData.length === 0) {
    throw createHttpError("Excel file contains no employee records", 400);
  }

  return withAuditEvent(AUDIT_EVENTS.EMPLOYEE_IMPORT, async ({ transaction }) => {
    const context = await resolveImportTenantContext(commonData, transaction);
    const lookups = await loadImportLookups(
      context.instituteId,
      context.universityId,
      transaction,
    );

    const preparedRows = [];
    const seenEmails = new Map();
    const seenManualCodes = new Map();
    const distinctRoleInputs = new Set();

    for (const [index, rawRow] of excelData.entries()) {
      const rowNumber = index + 1;
      const rowEntry = normalizeImportRow(rawRow);
      const hasAnyValue = Object.values(rowEntry.exact).some(
        (val) => val !== undefined && val !== null && val !== "",
      );
      if (!hasAnyValue) {
        continue;
      }

      const employeeName = pickImportField(rowEntry, [
        "employeeName",
        "name",
      ]);
      const rowLabel = `Row ${rowNumber} (${employeeName || "Unknown"})`;

      if (!employeeName) {
        throw createHttpError(
          `${rowLabel}: Missing required field: employeeName`,
          400,
        );
      }

      const employmentType = pickImportField(rowEntry, ["employmentType"]);
      if (!employmentType) {
        throw createHttpError(
          `${rowLabel}: Missing required field: employmentType`,
          400,
        );
      }

      const officialEmailId = pickImportField(rowEntry, [
        "officialEmailId",
        "officalEmailId",
        "officialEmail",
      ]);
      const personalEmail = pickImportField(rowEntry, [
        "personalEmail",
        "email",
      ]);
      const loginEmailRaw = officialEmailId || personalEmail;
      if (!loginEmailRaw) {
        throw createHttpError(
          `${rowLabel}: Missing required field: officialEmailId (or personalEmail)`,
          400,
        );
      }
      const loginEmail = String(loginEmailRaw).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail)) {
        throw createHttpError(
          `${rowLabel}: Invalid email address "${loginEmail}"`,
          400,
        );
      }

      if (seenEmails.has(loginEmail)) {
        throw createHttpError(
          `${rowLabel}: Duplicate email "${loginEmail}" (already present in row ${seenEmails.get(loginEmail)})`,
          409,
        );
      }
      seenEmails.set(loginEmail, rowNumber);

      const rawRoleId = pickImportField(rowEntry, ["roleId", "role", "roleName"]);
      const roleInput =
        rawRoleId != null
          ? normalizeRoleLookupInput(rawRoleId, `${rowLabel} roleId`)
          : context.defaultRoleInput;
      if (roleInput == null) {
        throw createHttpError(
          `${rowLabel}: Missing required field: roleId`,
          400,
        );
      }
      distinctRoleInputs.add(roleInput);

      const manualCodeRaw = pickImportField(rowEntry, ["employeeCode"]);
      const manualCode = manualCodeRaw ? String(manualCodeRaw).trim() : null;
      if (manualCode) {
        if (seenManualCodes.has(manualCode)) {
          throw createHttpError(
            `${rowLabel}: Duplicate employeeCode "${manualCode}" (already present in row ${seenManualCodes.get(manualCode)})`,
            409,
          );
        }
        seenManualCodes.set(manualCode, rowNumber);
      }

      const rawDepartment = pickImportField(rowEntry, [
        "departmentId",
        "department",
        "departmentName",
        "departmentCode",
      ]);
      const departmentId = resolveRowDepartment(
        rawDepartment,
        lookups,
        context,
        rowLabel,
      );

      const rawDesignation = pickImportField(rowEntry, [
        "designation",
        "designationId",
      ]);
      const designation = resolveRowDesignation(
        rawDesignation,
        lookups,
        rowLabel,
      );

      const dateOfBirth = parseOptionalImportDate(
        pickImportField(rowEntry, ["dateOfBirth", "dob"]),
        rowLabel,
        "dateOfBirth",
      );
      const joiningDate = parseOptionalImportDate(
        pickImportField(rowEntry, ["joiningDate"]),
        rowLabel,
        "joiningDate",
      );
      const confirmationDate = parseOptionalImportDate(
        pickImportField(rowEntry, ["confirmationDate"]),
        rowLabel,
        "confirmationDate",
      );
      const relievingDate = parseOptionalImportDate(
        pickImportField(rowEntry, ["relievingDate"]),
        rowLabel,
        "relievingDate",
      );
      const retirementDate = parseOptionalImportDate(
        pickImportField(rowEntry, ["retirementDate"]),
        rowLabel,
        "retirementDate",
      );
      const noticePeriod = parseOptionalImportInt(
        pickImportField(rowEntry, ["noticePeriod"]),
        rowLabel,
        "noticePeriod",
        0,
      );
      const pPincode = parseOptionalImportInt(
        pickImportField(rowEntry, ["pPincode", "pincode"]),
        rowLabel,
        "pPincode",
        1,
      );

      const officialMobileNumber = pickImportField(rowEntry, [
        "officialMobileNumber",
        "officalMobileNumber",
      ]);
      const mobileNumber = pickImportField(rowEntry, [
        "mobileNumber",
        "phoneNumber",
      ]);

      preparedRows.push({
        rowNumber,
        rowLabel,
        employeeName: String(employeeName).trim(),
        employmentType: String(employmentType).trim(),
        employeeCode: manualCode,
        roleInput,
        departmentId,
        loginEmail,
        userPhone: mobileNumber || officialMobileNumber || null,
        dateOfBirth,
        fatherName: pickImportField(rowEntry, ["fatherName"]),
        motherName: pickImportField(rowEntry, ["motherName"]),
        pickColor: pickImportField(rowEntry, ["pickColor"]),
        officeData: {
          joiningDate,
          confirmationDate,
          relievingDate,
          retirementDate,
          employeeFileNumber: pickImportField(rowEntry, ["employeeFileNumber"]),
          noticePeriod,
          officialEmailId: officialEmailId
            ? String(officialEmailId).trim().toLowerCase()
            : null,
          officialMobileNumber: officialMobileNumber
            ? String(officialMobileNumber).trim()
            : null,
          designation,
          salutation: pickImportField(rowEntry, ["salutation"]),
          createdBy: context.createdBy,
        },
        addressData: {
          pAddress: pickImportField(rowEntry, ["pAddress", "address"]),
          pPincode,
          pCountry: pickImportField(rowEntry, ["pCountry", "country"]),
          pState: pickImportField(rowEntry, ["pState", "state"]),
          pCity: pickImportField(rowEntry, ["pCity", "city"]),
          mobileNumber: mobileNumber ? String(mobileNumber).trim() : null,
          personalEmail: personalEmail
            ? String(personalEmail).trim().toLowerCase()
            : null,
          createdBy: context.createdBy,
        },
        metaPairs: collectRowMetaPairs(rowEntry, lookups),
      });
    }

    if (preparedRows.length === 0) {
      throw createHttpError("Excel file contains no employee records", 400);
    }

    // Validate & resolve roles upfront against active university (supports numeric roleId or role name/code)
    const rolesFound = await scoped(model.roleModel).findAll({
      attributes: ["roleId", "role", "code", "scope", "universityId"],
      transaction,
    });
    const roleById = new Map();
    const roleByName = new Map();
    for (const role of rolesFound) {
      const plain = toPlain(role);
      if (
        plain.universityId != null &&
        Number(plain.universityId) !== context.universityId
      ) {
        continue;
      }
      roleById.set(Number(plain.roleId), plain);
      if (plain.role) {
        roleByName.set(String(plain.role).trim().toLowerCase(), plain);
      }
      if (plain.code) {
        roleByName.set(String(plain.code).trim().toLowerCase(), plain);
      }
    }

    const resolvedRoleByInput = new Map();
    for (const roleInput of distinctRoleInputs) {
      const matchedRole =
        typeof roleInput === "number"
          ? roleById.get(roleInput)
          : roleByName.get(String(roleInput).trim().toLowerCase());
      if (!matchedRole) {
        throw createHttpError(`Role not found: ${roleInput}`, 400);
      }
      resolvedRoleByInput.set(roleInput, matchedRole);
    }
    for (const item of preparedRows) {
      const resolvedRole = resolvedRoleByInput.get(item.roleInput);
      item.roleId = Number(resolvedRole.roleId);
      item.roleScope = resolvedRole.scope;
    }

    // Validate emails against existing users upfront
    const allEmails = Array.from(seenEmails.keys());
    const existingUsers = await model.userModel.findAll({
      where: { email: { [Op.in]: allEmails } },
      attributes: ["email"],
      paranoid: false,
      transaction,
    });
    if (existingUsers.length > 0) {
      const conflictEmail = existingUsers[0].email;
      const conflictRow = seenEmails.get(String(conflictEmail).toLowerCase());
      throw createHttpError(
        `Row ${conflictRow}: Email "${conflictEmail}" already exists`,
        409,
      );
    }

    // Validate manual employeeCodes against existing employees upfront
    const manualCodes = Array.from(seenManualCodes.keys());
    if (manualCodes.length > 0) {
      const existingEmployees = await scoped(model.employeeModel).findAll({
        where: { employeeCode: { [Op.in]: manualCodes } },
        attributes: ["employeeCode"],
        paranoid: false,
        transaction,
      });
      if (existingEmployees.length > 0) {
        const conflictCode =
          existingEmployees[0].employeeCode ??
          existingEmployees[0].get?.("employee_Code");
        const conflictRow = seenManualCodes.get(conflictCode);
        throw createHttpError(
          `Row ${conflictRow}: employeeCode "${conflictCode}" already exists`,
          409,
        );
      }
    }

    const usedEmployeeCodes = new Set(manualCodes);
    const importedEmployees = [];

    for (const item of preparedRows) {
      const employeeCode =
        item.employeeCode ||
        (await resolveNextAutoEmployeeCode(
          context.campusId,
          context.instituteId,
          usedEmployeeCodes,
          transaction,
        ));

      const userId = await employeeRegister(
        {
          personalEmail: item.loginEmail,
          mobileNumber: item.userPhone,
        },
        {
          universityId: context.universityId,
          employeeName: item.employeeName,
          userId: null,
          instituteId: context.instituteId,
          roleId: null,
        },
        transaction,
      );

      const roleResourceIds =
        item.roleScope === "DEPARTMENT" && item.departmentId
          ? [item.departmentId]
          : [];
      await userRoleService.assignRoleToUser(
        userId,
        item.roleId,
        roleResourceIds,
        transaction,
      );
      await registerRepository.updateUser(
        userId,
        { defaultRoleId: item.roleId },
        transaction,
      );

      const createdEmployee = await employeeRepository.createEmployeeWithDetails(
        {
          userId,
          universityId: context.universityId,
          employeeName: item.employeeName,
          employeeCode,
          employmentType: item.employmentType,
          dateOfBirth: item.dateOfBirth,
          fatherName: item.fatherName,
          departmentId: item.departmentId,
          motherName: item.motherName,
          pickColor: item.pickColor,
          campusId: context.campusId,
          instituteId: context.instituteId,
          roleId: null,
          createdBy: context.createdBy,
        },
        item.officeData,
        item.addressData,
        transaction,
      );
      const employeeId =
        createdEmployee.employeeId ?? createdEmployee.dataValues?.employeeId;

      await registerRepository.adminUser({ userId, employeeId }, transaction);

      if (item.metaPairs.length > 0) {
        const metaEntries = item.metaPairs.map((pair) => ({
          employeeId,
          codes: pair.codes,
          types: pair.types,
          createdBy: context.createdBy,
        }));
        await employeeMetaDataRepository.employeeMetaData(
          metaEntries,
          transaction,
        );
      }

      importedEmployees.push({
        employeeId,
        userId,
        employeeCode,
        employeeName: item.employeeName,
        email: item.loginEmail,
      });
    }

    return {
      success: true,
      message: "All employees imported successfully",
      insertedCount: importedEmployees.length,
      employees: importedEmployees,
    };
  });
}

export async function getEmployeeOfficeDetails(userId) {
  return await employeeOfficeRepository.getEmployeeOfficeByEmployeeId(userId);
}

export async function getEmployeeReferenceDetails(userId) {
  return await employeeReferenceRepository.getEmployeeReferencesByEmployeeId(
    userId,
  );
}

export async function getEmployeeSkillDetails(userId) {
  return await employeeSkillRepository.getEmployeeSkillsByEmployeeId(userId);
}

export async function getEmployeeDocumentDetails(userId) {
  return await employeeDocumentRepository.getEmployeeDocumentsByEmployeeId(
    userId,
  );
}

export async function getEmployeeQualificationDetails(userId) {
  return await employeeQualificationRepository.getEmployeeQualificationsByEmployeeId(
    userId,
  );
}

export async function getEmployeeExperienceDetails(userId) {
  return await employeeExperianceRepository.getEmployeeExperiencesByEmployeeId(
    userId,
  );
}

export async function getEmployeeAchievementDetails(userId) {
  return await employeeAchivementRepository.getEmployeeAchievementsByEmployeeId(
    userId,
  );
}

export async function getEmployeeResearchList(userId) {
  return await employeeResearchRepository.getEmployeeResearchByEmployeeId(
    userId,
  );
}

export async function getEmployeeActivityDetails(userId) {
  return await employeeActivityRepository.getEmployeeActivitiesByEmployeeId(
    userId,
  );
}

export async function getEmployeeLongLeaveDetails(userId) {
  return await employeeLongLeaveRepository.getEmployeeLongLeavesByEmployeeId(
    userId,
  );
}

export async function getBooksIssuedToEmployee(userId) {
  const rawData = await libraryRepository.getBooksIssuedToEmployee(userId);
  if (!rawData || rawData.length === 0) {
    return { message: "No issued books found", books: [] };
  }

  const employeeDetails =
    rawData[0].employeeDetails || rawData[0].employeeDetailsBook || null;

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

  return {
    employeeDetails,
    books: Object.values(groupedBooks),
  };
}

export async function getTeacherTimeTable(userId) {
  const allData = await employeeScheduleRepository.getTeacherWeekCells(userId);

  const allMappings = [];

  for (const item of allData) {
    const plain = item.get({ plain: true });
    const course = plain.timeTableCourse || {};
    const classSection =
      plain.timeTableClassSectionTerm?.classSection ||
      plain.timeTableClassSection ||
      {};

    for (const period of plain.timeTableCells) {
      const {
        day,
        timeTableCellId,
        isSameTeacher,
        timeTableCreationId,
        timeTableType,
        timeTablecreation,
        timeTableSubject,
        timeTableTeacherSubject,
        timeTableElective,
        timeTableCellTeachers,
      } = period;

      const teacherRow = timeTableCellTeachers[0];
      const employeeDetails = teacherRow.employeeDetails;
      const sameTeacher = isSameTeacher;

      const subjectData = sameTeacher
        ? timeTableTeacherSubject?.employeeSubject
        : timeTableSubject;

      const teacherData = sameTeacher
        ? timeTableTeacherSubject?.teacherEmployeeData
        : employeeDetails;

      const mappingEntry = {
        timeTableCellId,
        userId: teacherData?.userId,
        employeeName: teacherData?.employeeName,
        employeeCode: teacherData?.employeeCode,
        pickColor: teacherData?.pickColor,
        timeTableType,
        subject: timeTableElective
          ? {
              subjectId: timeTableElective.electiveSubjectId,
              Name: timeTableElective.electiveSubjectName,
              Code: timeTableElective.electiveSubjectCode,
            }
          : {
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
          courseId: plain.courseId || course.courseId,
          class: classSection.year != null ? String(classSection.year) : "",
          section: classSection.section,
          classSectionsId:
            plain.classSectionsId || classSection.classSectionsId,
          startingDate: plain.startingDate,
          endingDate: plain.endingDate,
          timeTableType,
        },
      });
    }
  }

  const finalOutput = [];

  for (const curr of allMappings) {
    const type = curr.mappingEntry.timeTableType;

    let record = null;
    for (const row of finalOutput) {
      if (row.timeTableType === type) {
        record = row;
        break;
      }
    }

    if (!record) {
      record = {
        timeTableType: type,
        courseName: curr.baseMetadata.courseName,
        courseCode: curr.baseMetadata.courseCode,
        courseId: curr.baseMetadata.courseId,
        class: curr.baseMetadata.class,
        section: curr.baseMetadata.section,
        classSectionsId: curr.baseMetadata.classSectionsId,
        startingDate: curr.baseMetadata.startingDate,
        endingDate: curr.baseMetadata.endingDate,
        sectionRoutine: [],
      };
      finalOutput.push(record);
    }

    let dayObj = null;
    for (const dayRow of record.sectionRoutine) {
      if (dayRow.day === curr.day) {
        dayObj = dayRow;
        break;
      }
    }
    if (!dayObj) {
      dayObj = { day: curr.day, period: [] };
      record.sectionRoutine.push(dayObj);
    }

    let existPeriod = null;
    for (const periodRow of dayObj.period) {
      if (periodRow.timeTableCreationId === curr.timeTableCreationId) {
        existPeriod = periodRow;
        break;
      }
    }

    if (!existPeriod) {
      dayObj.period.push({
        timeTableCreationId: curr.timeTableCreationId,
        periodName: curr.periodDetails?.periodName,
        isBreak: curr.periodDetails?.isBreak,
        periodLength: curr.periodDetails?.periodLength,
        periodGap: curr.periodDetails?.periodGap,
        startTime: curr.periodDetails?.startTime,
        endTime: curr.periodDetails?.endTime,
        mappingData: [curr.mappingEntry],
      });
    } else {
      existPeriod.mappingData.push(curr.mappingEntry);
    }
  }

  return { formatted: finalOutput };
}

export async function getTeacherSubject(userId, filters = {}) {
  return await employeeRepository.getTeacherSubject(userId, filters);
}

export async function getSubjectEvalution(userId) {
  return await evaluationRepository.getTeacherSubjectEvalution(userId);
}

const SCHEDULE_DAY_INDEX = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

function expandScheduleForExactDate(rawSchedules, currentDate) {
  const targetDate = parseLocalDateOnly(currentDate);
  const dateString =
    typeof currentDate === "string"
      ? currentDate.split("T")[0]
      : formatQueryDate(currentDate);
  const results = [];

  for (const schedule of rawSchedules) {
    const routine = schedule.timeTablecreate;
    if (!routine?.startingDate || !routine?.endingDate) continue;

    const start = parseLocalDateOnly(routine.startingDate);
    const end = parseLocalDateOnly(routine.endingDate);
    if (targetDate < start || targetDate > end) continue;

    const targetDay = SCHEDULE_DAY_INDEX[schedule.day];
    if (targetDay === undefined || targetDate.getDay() !== targetDay) continue;

    results.push({
      ...JSON.parse(JSON.stringify(schedule)),
      date: dateString,
    });
  }

  results.sort((a, b) => (a.period || 0) - (b.period || 0));
  return results;
}

export async function getTodayClassSchedule(
  userId,
  currentDate,
  sessionId,
  groupPeriods = false,
) {
  const { rows: rawSchedules } =
    await employeeScheduleRepository.getTodayClassScheduleForEmployee(
      Number(userId),
      currentDate,
      sessionId,
    );

  const strippedSchedules = rawSchedules.map(stripTeacherFieldsFromSchedule);
  const schedules = await enrichTodayClassSchedules(strippedSchedules);

  if (groupPeriods) {
    const grouped = await groupConsecutivePeriods(
      schedules,
      groupPeriods === "sessional",
    );
    const result = await applyGroupAttendanceStatus(grouped);
    return { schedules: result, total: result.length };
  }

  return { schedules, total: schedules.length };
}

export async function getTeacherCourses(userId) {
  return await employeeRepository.getTeacherCourses(userId);
}

export async function getTeacherSubjectsFromSchedule(userId, filters = {}) {
  return await employeeScheduleRepository.getTeacherSubjectsFromWeekCells(
    userId,
    filters,
  );
}

function getTeacherDetails(rawSchedules) {
  const employee = rawSchedules.find(
    (schedule) => schedule.employeeDetails,
  )?.employeeDetails;

  if (!employee) {
    return null;
  }

  return {
    userId: employee.userId,
    employeeName: employee.employeeName,
    employeeCode: employee.employeeCode,
    pickColor: employee.pickColor,
  };
}

function stripTeacherFieldsFromSchedule(schedule) {
  if (!schedule) {
    return schedule;
  }

  const cleaned = { ...schedule };
  delete cleaned.employeeDetails;
  delete cleaned.teacher;

  if (cleaned.timeTableTeacherSubject) {
    cleaned.timeTableTeacherSubject = { ...cleaned.timeTableTeacherSubject };
    delete cleaned.timeTableTeacherSubject.teacherEmployeeData;
  }

  if (Array.isArray(cleaned.classScheduleItems)) {
    const cleanedItems = [];
    for (const item of cleaned.classScheduleItems) {
      cleanedItems.push(stripTeacherFieldsFromSchedule(item));
    }
    cleaned.classScheduleItems = cleanedItems;
  }

  return cleaned;
}

function getAttendanceStatusKey(schedule) {
  return `dw:${Number(schedule.timeTableCellDateWiseId)}`;
}

function resolveScheduleClassSectionTermId(schedule) {
  const routine = schedule.timeTablecreate || schedule.timeTableRoutine;
  if (!routine) {
    return null;
  }

  const routinePlain = routine.get ? routine.get({ plain: true }) : routine;
  if (routinePlain.classSectionTermId) {
    return routinePlain.classSectionTermId;
  }

  const classSectionTerm = routinePlain.timeTableClassSectionTerm;
  if (classSectionTerm && classSectionTerm.classSectionTermId) {
    return classSectionTerm.classSectionTermId;
  }

  return null;
}

function collectScheduleQueryParams(schedules) {
  const dateWiseIdSet = new Set();
  const dates = [];
  const resolvedTermIds = [];
  const uniqueTermIds = [];
  const seenTermIds = new Set();

  for (const schedule of schedules) {
    if (schedule.timeTableCellDateWiseId != null) {
      dateWiseIdSet.add(Number(schedule.timeTableCellDateWiseId));
    }
    if (schedule.date) {
      dates.push(schedule.date);
    }

    const classSectionTermId = resolveScheduleClassSectionTermId(schedule);
    resolvedTermIds.push(classSectionTermId);

    if (classSectionTermId) {
      const numericId = Number(classSectionTermId);
      if (!seenTermIds.has(numericId)) {
        seenTermIds.add(numericId);
        uniqueTermIds.push(numericId);
      }
    }
  }

  const dateWiseIds = [];
  for (const id of dateWiseIdSet) {
    dateWiseIds.push(id);
  }

  let from = "";
  let to = "";
  if (dates.length) {
    from = dates[0];
    to = dates[0];
    for (const date of dates) {
      if (date < from) {
        from = date;
      }
      if (date > to) {
        to = date;
      }
    }
  }

  return { dateWiseIds, from, to, resolvedTermIds, uniqueTermIds };
}

/**
 * MARKED / PENDING is keyed only by timeTableCellDateWiseId.
 * Shared across Primary / Secondary teachers on the same dated period.
 */
function resolveScheduleAttendanceFields(schedule, presentMap, markedMap) {
  const key = getAttendanceStatusKey(schedule);
  const presentCount = presentMap[key];
  const markedCount = markedMap[key];

  return {
    attendanceCount: presentCount != null ? presentCount : 0,
    attendanceStatus: markedCount > 0 ? "MARKED" : "PENDING",
  };
}

async function fetchElectiveStudentCountMap(schedules) {
  const electiveSubjectIds = [
    ...new Set(
      schedules
        .map(
          (s) => s.electiveSubjectId || s.timeTableElective?.electiveSubjectId,
        )
        .filter(Boolean)
        .map(Number),
    ),
  ];
  const electiveCountMap = new Map();
  if (electiveSubjectIds.length > 0) {
    const counts = await model.studentElectiveSubjectModel.findAll({
      where: { electiveSubjectId: electiveSubjectIds },
      attributes: [
        "electiveSubjectId",
        [sequelize.fn("COUNT", sequelize.col("student_id")), "count"],
      ],
      group: ["electiveSubjectId"],
      raw: true,
    });
    for (const c of counts) {
      electiveCountMap.set(Number(c.electiveSubjectId), Number(c.count));
    }
  }
  return electiveCountMap;
}

async function enrichTodayClassSchedules(schedules) {
  if (!schedules.length) {
    return schedules;
  }

  const { dateWiseIds, resolvedTermIds, uniqueTermIds } =
    collectScheduleQueryParams(schedules);

  const [studentCountMap, electiveCountMap, markedMap, presentMap] =
    await Promise.all([
      classSectionTermRepository.countStudentsByClassSectionTermIds(
        uniqueTermIds,
      ),
      fetchElectiveStudentCountMap(schedules),
      attendanceRepository.getAttendanceMarkedMap({ dateWiseIds }),
      attendanceRepository.getAttendanceMap({ dateWiseIds }),
    ]);

  const enriched = [];
  for (let i = 0; i < schedules.length; i++) {
    const schedule = schedules[i];
    const classSectionTermId = resolvedTermIds[i];
    const attendanceFields = resolveScheduleAttendanceFields(
      schedule,
      presentMap,
      markedMap,
    );
    const electiveId =
      schedule.electiveSubjectId ||
      schedule.timeTableElective?.electiveSubjectId;

    let studentCount = 0;
    if (
      schedule.academicGroupId &&
      schedule.academicGroupStudentCount != null
    ) {
      studentCount = schedule.academicGroupStudentCount;
    } else if (electiveId) {
      studentCount = electiveCountMap.get(Number(electiveId)) || 0;
    } else if (classSectionTermId) {
      const count = studentCountMap.get(Number(classSectionTermId));
      if (count != null) {
        studentCount = count;
      }
    }

    enriched.push({
      ...schedule,
      studentCount,
      ...attendanceFields,
    });
  }

  return enriched;
}

async function enrichSchedulesWithAttendance(schedules) {
  if (!schedules.length) {
    return schedules;
  }

  const { dateWiseIds, resolvedTermIds, uniqueTermIds } =
    collectScheduleQueryParams(schedules);
  if (!dateWiseIds.length) {
    return schedules;
  }

  const [studentCountMap, electiveCountMap, markedMap, presentMap] =
    await Promise.all([
      classSectionTermRepository.countStudentsByClassSectionTermIds(
        uniqueTermIds,
      ),
      fetchElectiveStudentCountMap(schedules),
      attendanceRepository.getAttendanceMarkedMap({ dateWiseIds }),
      attendanceRepository.getAttendanceMap({ dateWiseIds }),
    ]);

  const enriched = [];
  for (let i = 0; i < schedules.length; i++) {
    const schedule = schedules[i];
    const classSectionTermId = resolvedTermIds[i];
    const attendanceFields = resolveScheduleAttendanceFields(
      schedule,
      presentMap,
      markedMap,
    );
    const electiveId =
      schedule.electiveSubjectId ||
      schedule.timeTableElective?.electiveSubjectId;

    let studentCount = 0;
    if (
      schedule.academicGroupId &&
      schedule.academicGroupStudentCount != null
    ) {
      studentCount = schedule.academicGroupStudentCount;
    } else if (electiveId) {
      studentCount = electiveCountMap.get(Number(electiveId)) || 0;
    } else if (classSectionTermId) {
      const count = studentCountMap.get(Number(classSectionTermId));
      if (count != null) {
        studentCount = count;
      }
    }

    enriched.push({
      ...schedule,
      studentCount,
      ...attendanceFields,
    });
  }

  return enriched;
}

async function applyGroupAttendanceStatus(groups) {
  for (const group of groups) {
    const items = group.classScheduleItems;
    let allMarked = items.length > 0;
    let anyMarked = false;

    for (const item of items) {
      if (item.attendanceStatus !== "MARKED") {
        allMarked = false;
      }
      if (item.attendanceStatus === "MARKED") {
        anyMarked = true;
      }
    }

    if (allMarked) {
      group.attendanceStatus = "MARKED";
    } else if (anyMarked) {
      group.attendanceStatus = "PARTIAL";
    } else {
      group.attendanceStatus = "PENDING";
    }

    delete group.attendanceCount;
  }

  return groups;
}

/**
 * Past teacher schedule: expands recurring weekly mappings into dated occurrences
 * strictly before currentDateString, enriches attendance, optionally groups periods.
 *
 * @param {number|string} userId
 * @param {number} academicYearId
 * @param {string} currentDateString - YYYY-MM-DD cutoff (dates before this only)
 * @param {false|'consecutive'|'sessional'} groupPeriods
 * @param {number} [sessionId] - when set, only routines for that session
 * @param {{ page?: number, limit?: number }} [pagination]
 * @returns {Promise<{ teacher: object|null, schedules: object[], total: number }>}
 */
export async function getPastClassSchedules(
  userId,
  academicYearIdOrDate,
  currentDateOrGrouping,
  groupPeriodsOrSessionId = false,
  sessionIdOrPagination,
  paginationArg = {},
) {
  let academicYearId;
  let currentDateString;
  let groupPeriods;
  let sessionId;
  let pagination;

  if (
    typeof academicYearIdOrDate === "string" &&
    (academicYearIdOrDate.includes("-") || isNaN(Number(academicYearIdOrDate)))
  ) {
    // Called as (userId, formattedDate, groupingType, sessionId, pagination)
    academicYearId = getAcademicYearId() || null;
    currentDateString = academicYearIdOrDate;
    groupPeriods = currentDateOrGrouping || false;
    sessionId = groupPeriodsOrSessionId;
    pagination = sessionIdOrPagination || {};
  } else {
    // Called as (userId, academicYearId, currentDateString, groupPeriods, sessionId, pagination)
    academicYearId =
      academicYearIdOrDate != null && !isNaN(Number(academicYearIdOrDate))
        ? Number(academicYearIdOrDate)
        : getAcademicYearId() || null;
    currentDateString = currentDateOrGrouping;
    groupPeriods = groupPeriodsOrSessionId || false;
    sessionId = sessionIdOrPagination;
    pagination = paginationArg || {};
  }

  const page = Number(pagination.page) || 1;
  const limit = Number(pagination.limit) || undefined;
  const hasPagination = limit != null && limit > 0;
  const search = pagination?.search ? String(pagination.search).trim().toLowerCase() : "";
  const canUseDbPagination = hasPagination && !groupPeriods && !search;

  // Pass page/limit directly to DB when no in-memory grouping or search is needed
  const { rows: rawSchedules, total: dbTotal } =
    await employeeScheduleRepository.getPastClassSchedulesForEmployee(
      userId,
      currentDateString,
      sessionId,
      canUseDbPagination ? { page, limit } : {},
      academicYearId,
    );

  let teacher = getTeacherDetails(rawSchedules);

  let schedules = rawSchedules.map(stripTeacherFieldsFromSchedule);

  if (search) {
    schedules = schedules.filter((s) => {
      const subj =
        s.timeTableSubject?.subjectName ||
        s.timeTableElective?.electiveSubjectName ||
        "";
      const course = s.course?.courseName || "";
      const room = s.classRoom?.roomNumber || "";
      const section = s.section ? String(s.section) : "";
      return (
        subj.toLowerCase().includes(search) ||
        course.toLowerCase().includes(search) ||
        room.toLowerCase().includes(search) ||
        section.toLowerCase().includes(search)
      );
    });
  }

  if (groupPeriods) {
    schedules = await groupConsecutivePeriods(
      schedules,
      groupPeriods === "sessional",
    );
    schedules.sort((a, b) => (new Date(b.date) - new Date(a.date)) || ((Number(a.period) || 0) - (Number(b.period) || 0)));
  }

  const total = canUseDbPagination ? dbTotal : schedules.length;

  let pageSchedules = schedules;
  if (hasPagination && !canUseDbPagination) {
    const offset = (page - 1) * limit;
    pageSchedules = schedules.slice(offset, offset + limit);
  }

  // Enrich attendance only for response page entries
  pageSchedules = await enrichSchedulesWithAttendance(pageSchedules);
  if (groupPeriods) {
    pageSchedules = await applyGroupAttendanceStatus(pageSchedules);
  }

  if (!teacher && userId != null) {
    const emp = await model.employeeModel.findOne({
      where: { userId: Number(userId) },
      attributes: ["userId", "employeeId", "employeeName", "employeeCode", "pickColor"],
    });
    if (emp) {
      teacher = {
        userId: emp.userId,
        employeeId: emp.employeeId,
        employeeName: emp.employeeName,
        employeeCode: emp.employeeCode,
        pickColor: emp.pickColor,
      };
    }
  }

  return { teacher, schedules: pageSchedules, total };
}

export async function getUpcomingClassSchedules(
  userId,
  academicYearIdOrDate,
  currentDateOrGrouping,
  groupPeriodsOrPagination = false,
  paginationArg = {},
) {
  let academicYearId;
  let currentDateString;
  let groupPeriods;
  let pagination;

  if (
    typeof academicYearIdOrDate === "string" &&
    (academicYearIdOrDate.includes("-") || isNaN(Number(academicYearIdOrDate)))
  ) {
    // Called as (userId, formattedDate, groupingType, pagination)
    academicYearId = getAcademicYearId() || null;
    currentDateString = academicYearIdOrDate;
    groupPeriods = currentDateOrGrouping || false;
    pagination = groupPeriodsOrPagination || {};
  } else {
    // Called as (userId, academicYearId, currentDateString, groupPeriods, pagination)
    academicYearId =
      academicYearIdOrDate != null && !isNaN(Number(academicYearIdOrDate))
        ? Number(academicYearIdOrDate)
        : getAcademicYearId() || null;
    currentDateString = currentDateOrGrouping;
    groupPeriods = groupPeriodsOrPagination || false;
    pagination = paginationArg || {};
  }

  const page = Number(pagination.page) || 1;
  const limit = Number(pagination.limit) || undefined;
  const hasPagination = limit != null && limit > 0;
  const search = pagination?.search ? String(pagination.search).trim().toLowerCase() : "";
  const canUseDbPagination = hasPagination && !groupPeriods && !search;

  // Pass page/limit directly to DB when no in-memory grouping or search is needed
  const { rows: upcomingClasses, total: dbTotal } =
    await employeeScheduleRepository.getUpcomingClassSchedulesForEmployee(
      userId,
      currentDateString,
      canUseDbPagination ? { page, limit } : {},
    );

  let schedules = upcomingClasses.map(stripTeacherFieldsFromSchedule);

  if (search) {
    schedules = schedules.filter((s) => {
      const subj =
        s.timeTableSubject?.subjectName ||
        s.timeTableElective?.electiveSubjectName ||
        "";
      const course = s.course?.courseName || "";
      const room = s.classRoom?.roomNumber || "";
      const section = s.section ? String(s.section) : "";
      return (
        subj.toLowerCase().includes(search) ||
        course.toLowerCase().includes(search) ||
        room.toLowerCase().includes(search) ||
        section.toLowerCase().includes(search)
      );
    });
  }

  if (groupPeriods) {
    schedules = await groupConsecutivePeriods(
      schedules,
      groupPeriods === "sessional",
    );
    schedules.sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  const total = canUseDbPagination ? dbTotal : schedules.length;

  let pageSchedules = schedules;
  if (hasPagination && !canUseDbPagination) {
    const offset = (page - 1) * limit;
    pageSchedules = schedules.slice(offset, offset + limit);
  }

  pageSchedules = await enrichSchedulesWithAttendance(pageSchedules);

  if (groupPeriods) {
    return {
      schedules: await applyGroupAttendanceStatus(pageSchedules),
      total,
    };
  }

  return { schedules: pageSchedules, total };
}

async function groupConsecutivePeriods(classes, sessionalBreak = false) {
  if (!classes.length) return [];

  // Grouping should preserve date sort order (already sorted in main functions)
  // We need to group within each date.

  const groupedResult = [];

  let breakPeriodsMap = new Map();
  const structureIds = [
    ...new Set(classes.map((c) => c.timeTableNameId).filter(Boolean)),
  ];
  if (structureIds.length > 0) {
    const allPeriods =
      await timeTableCreateRepository.getPeriodsForStructures(structureIds);
    // Create a map to quickly look up periods for each structure
    for (const p of allPeriods) {
      if (!breakPeriodsMap.has(p.timeTableNameId)) {
        breakPeriodsMap.set(p.timeTableNameId, []);
      }
      breakPeriodsMap.get(p.timeTableNameId).push(p);
    }
  }

  const getSubjectInfo = (item) => {
    if (item.timeTableSubject)
      return {
        id: item.timeTableSubject.subjectId,
        name: item.timeTableSubject.subjectName,
      };
    if (item.timeTableElective)
      return {
        id: item.timeTableElective.electiveSubjectId,
        name: item.timeTableElective.electiveSubjectName,
      };
    if (item.timeTableTeacherSubject?.employeeSubject?.subjects)
      return {
        id: item.timeTableTeacherSubject.employeeSubject.subjects.subjectId,
        name: item.timeTableTeacherSubject.employeeSubject.subjects.subjectName,
      };
    return { id: null, name: "Unknown" };
  };

  // Sort for grouping
  classes.sort((a, b) => {
    if (a.date !== b.date) return new Date(a.date) - new Date(b.date);
    if (
      a.timeTablecreate.timeTableRoutineId !==
      b.timeTablecreate.timeTableRoutineId
    )
      return (
        a.timeTablecreate.timeTableRoutineId -
        b.timeTablecreate.timeTableRoutineId
      );

    const subjA = getSubjectInfo(a);
    const subjB = getSubjectInfo(b);
    if (subjA.id !== subjB.id) return (subjA.id || 0) - (subjB.id || 0);

    return parseInt(a.period) - parseInt(b.period);
  });

  const areConsecutivePeriods = (item1, item2) => {
    if (item1.timeTableNameId !== item2.timeTableNameId) return false;
    const structurePeriods = breakPeriodsMap.get(item1.timeTableNameId);
    if (!structurePeriods) return false;

    // Find the indices of item1 and item2 in the structure periods
    const idx1 = structurePeriods.findIndex(
      (p) => p.timeTableCreationId === item1.timeTableCreationId,
    );
    const idx2 = structurePeriods.findIndex(
      (p) => p.timeTableCreationId === item2.timeTableCreationId,
    );

    // They must be distinct valid periods
    if (idx1 === -1 || idx2 === -1 || idx1 === idx2) return false;

    const minIdx = Math.min(idx1, idx2);
    const maxIdx = Math.max(idx1, idx2);

    // Check all periods that fall between item1 and item2
    for (let i = minIdx + 1; i < maxIdx; i++) {
      if (!structurePeriods[i].isBreak) {
        // If there's a non-break period between them (e.g. another class), they are not consecutive
        return false;
      }
      if (structurePeriods[i].isBreak && sessionalBreak) {
        // If there's a break between them and sessionalBreak is true, we must split the group
        return false;
      }
    }
    return true;
  };

  let currentGroup = null;

  for (const item of classes) {
    const subj = getSubjectInfo(item);
    const periodNum = parseInt(item.period);

    let isConsecutive = false;
    if (
      currentGroup &&
      currentGroup.date === item.date &&
      currentGroup.timeTablecreate.timeTableRoutineId ===
        item.timeTablecreate.timeTableRoutineId &&
      currentGroup.subjectId === subj.id
    ) {
      const lastItem =
        currentGroup.classScheduleItems[
          currentGroup.classScheduleItems.length - 1
        ];
      if (areConsecutivePeriods(lastItem, item)) {
        isConsecutive = true;
      }
    }

    if (isConsecutive) {
      // Consecutive period — extend group through this period's end time
      currentGroup.classScheduleItems.push(item);
      currentGroup.periods.push(periodNum);

      const structurePeriods = breakPeriodsMap.get(item.timeTableNameId) || [];
      let structurePeriod = null;
      for (const p of structurePeriods) {
        if (p.timeTableCreationId === item.timeTableCreationId) {
          structurePeriod = p;
          break;
        }
      }

      const creation = item.timeTablecreation || {};
      const itemStart =
        creation.startTime ||
        (structurePeriod && structurePeriod.startTime) ||
        null;
      const itemEnd =
        creation.endTime ||
        (structurePeriod && structurePeriod.endTime) ||
        null;
      if (itemEnd) {
        currentGroup.endTime = itemEnd;
        currentGroup.timeTablecreation = {
          ...(currentGroup.timeTablecreation || {}),
          endTime: itemEnd,
        };
      }
      if (itemStart && !currentGroup.startTime) {
        currentGroup.startTime = itemStart;
        if (
          !currentGroup.timeTablecreation ||
          !currentGroup.timeTablecreation.startTime
        ) {
          currentGroup.timeTablecreation = {
            ...(currentGroup.timeTablecreation || {}),
            startTime: itemStart,
          };
        }
      }
    } else {
      // New group — span starts at this period
      const structurePeriods = breakPeriodsMap.get(item.timeTableNameId) || [];
      let structurePeriod = null;
      for (const p of structurePeriods) {
        if (p.timeTableCreationId === item.timeTableCreationId) {
          structurePeriod = p;
          break;
        }
      }

      const creation = item.timeTablecreation || {};
      const startTime =
        creation.startTime ||
        (structurePeriod && structurePeriod.startTime) ||
        null;
      const endTime =
        creation.endTime ||
        (structurePeriod && structurePeriod.endTime) ||
        null;
      const periodName =
        creation.periodName ||
        (structurePeriod && structurePeriod.periodName) ||
        null;
      currentGroup = {
        ...item,
        subjectId: subj.id,
        subjectName: subj.name,
        classScheduleItems: [item],
        periods: [periodNum],
        startTime,
        endTime,
        timeTablecreation: {
          timeTableCreationId: item.timeTableCreationId,
          periodName,
          startTime,
          endTime,
        },
      };
      groupedResult.push(currentGroup);
    }
  }

  return groupedResult;
}

function extractSubjectDetails(schedule) {
  // Elective cells use electiveSubjectId; prefer elective over regular subject.
  if (schedule.timeTableElective) {
    return {
      subjectId: schedule.timeTableElective.electiveSubjectId,
      subjectName: schedule.timeTableElective.electiveSubjectName,
      electiveSubjectId: schedule.timeTableElective.electiveSubjectId,
      isElective: true,
    };
  }
  if (schedule.electiveSubjectId != null) {
    return {
      subjectId: Number(schedule.electiveSubjectId),
      subjectName: null,
      electiveSubjectId: Number(schedule.electiveSubjectId),
      isElective: true,
    };
  }
  if (schedule.timeTableSubject) {
    return {
      subjectId: schedule.timeTableSubject.subjectId,
      subjectName: schedule.timeTableSubject.subjectName,
      electiveSubjectId: null,
      isElective: false,
    };
  }
  return null;
}

function processScheduleCombinations(schedules) {
  const uniqueCombinationsMap = new Map();

  for (const schedule of schedules) {
    const routine = schedule.timeTablecreate;
    if (!routine) continue;

    const subject = extractSubjectDetails(schedule);
    if (!subject) continue;

    const routinePlain = routine.get ? routine.get({ plain: true }) : routine;
    const classSection = resolveTimeTableRoutineSection(routine);
    const classSectionTermId =
      routinePlain.classSectionTermId
      ?? routinePlain.timeTableClassSectionTerm?.classSectionTermId
      ?? null;

    const cellType = schedule.timeTableType || null;
    const routineType = routinePlain.timeTableType || null;
    const isElective =
      subject.isElective
      || cellType === "elective"
      || routineType === "elective";

    // Normal subjects require a class-section term. Elective routines often omit it.
    if (!isElective && (!classSection || !classSectionTermId)) continue;

    const term = routinePlain.timeTableClassSectionTerm?.term ?? null;
    const course = routine.timeTableCourse;
    const timeTableType = isElective ? "elective" : (cellType || routineType || "normal");

    const key = isElective
      ? `elective_${subject.electiveSubjectId}_${classSectionTermId ?? "none"}`
      : `${classSectionTermId}_${subject.subjectId}`;

    if (!uniqueCombinationsMap.has(key)) {
      uniqueCombinationsMap.set(key, {
        courseId: course?.courseId ?? routinePlain.courseId ?? null,
        courseName: course?.courseName ?? null,
        classSectionTermId: classSectionTermId != null ? Number(classSectionTermId) : null,
        classSectionsId: classSection?.classSectionsId ?? null,
        year: classSection?.year != null ? Number(classSection.year) : null,
        term: term != null ? Number(term) : null,
        section: classSection?.section ?? null,
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        electiveSubjectId: subject.electiveSubjectId,
        timeTableType,
        totalClasses: 0,
      });
    }

    const entry = uniqueCombinationsMap.get(key);
    const startDateStr = routine.startingDate;
    const endDateStr = routine.endingDate;
    const dayStr = schedule.day;

    if (startDateStr && endDateStr && dayStr) {
      entry.totalClasses = decimalAdd(
        entry.totalClasses,
        countWeekdayInRange(startDateStr, endDateStr, dayStr),
      );
    }
  }

  return Array.from(uniqueCombinationsMap.values());
}

function getEmployeeDetails(schedules) {
  if (!schedules.length || !schedules[0].employeeDetails) {
    return null;
  }

  const employee = schedules[0].employeeDetails.get
    ? schedules[0].employeeDetails.get({ plain: true })
    : schedules[0].employeeDetails;

  return {
    employeeId: employee.employeeId,
    employeeName: employee.employeeName,
    employmentType: employee.employmentType,
    departmentId: employee.departmentId ?? null,
    departmentName:
      employee.employeeDepartment?.departmentName ||
      employee.departmentName ||
      "",
    totalClasses: schedules.reduce(
      (acc, schedule) => decimalAdd(acc, schedule.totalClasses || 0),
      0,
    ),
    totalUniqueSubjects: schedules.length,
  };
}

export async function getUniqueClassSectionSubjects(userId, academicYearId) {
  const resolvedAcademicYearId =
    academicYearId != null && !isNaN(Number(academicYearId))
      ? Number(academicYearId)
      : getAcademicYearId() || null;

  const schedules =
    await employeeScheduleRepository.getUniqueClassSectionSubjectsForEmployee(
      userId,
      resolvedAcademicYearId,
    );

  const employeeDetails = getEmployeeDetails(schedules);
  const combinations = processScheduleCombinations(schedules);

  return {
    employeeDetails,
    combinations,
  };
}

export async function getSectionCounts(
  userId,
  academicYearIdOrDate,
  currentDateStringArg,
) {
  let academicYearId;
  let currentDateString;

  if (
    typeof academicYearIdOrDate === "string" &&
    (academicYearIdOrDate.includes("-") || isNaN(Number(academicYearIdOrDate)))
  ) {
    // Called as (userId, formattedDate)
    academicYearId = getAcademicYearId() || null;
    currentDateString = academicYearIdOrDate;
  } else {
    // Called as (userId, academicYearId, currentDateString)
    academicYearId =
      academicYearIdOrDate != null && !isNaN(Number(academicYearIdOrDate))
        ? Number(academicYearIdOrDate)
        : getAcademicYearId() || null;
    currentDateString =
      currentDateStringArg || new Date().toISOString().split("T")[0];
  }

  const { pastCount, upcomingCount } =
    await employeeScheduleRepository.countEmployeeDateWiseSchedules(
      userId,
      currentDateString,
    );
  const allSchedules =
    await employeeScheduleRepository.getUniqueClassSectionSubjectsForEmployee(
      userId,
    );

  const combinations = processScheduleCombinations(allSchedules);
  const uniqueSubjects = new Set(combinations.map((c) => c.subjectId));

  return {
    pastCount,
    upcomingCount,
    uniqueCombinationsCount: combinations.length,
    uniqueSubjectsCount: uniqueSubjects.size,
  };
}
