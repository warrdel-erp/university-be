import { createDefaultDepartmentsForInstitute } from "../../../modules/organization/repository/departmentRepository.js";
import { createDefaultAssetCategoriesForInstitute } from "../../../modules/asset-management/repository/assetCategoryRepository.js";
import { createDefaultFeeTypeCategoriesForUniversity } from "../../../modules/finance/repository/feeTypeCategoryRepository.js";
import * as registerRepository from "../repository/userRepository.js";
import * as userRoleRepository from "../repository/userRoleRepository.js";
import { Op } from "sequelize";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import {
  getStudentBySectionId,
  getCourseByCourseId,
  getEmployeeByuserId,
} from "../../academics/repository/courseRepository.js";
var salt = bcrypt.genSaltSync(10);
import sequelize from "../../../database/sequelizeConfig.js";
import { getSingleRoleDetails } from "../repository/roleRepository.js";
import { getEmployeeRolePermissionByUserId } from "../repository/userRolePermissionRepository.js";
import jwt from "jsonwebtoken";
import sendEmail from "../../../utility/sendEmail.js";
import "dotenv/config";
import * as model from "../../../models/index.js";
import { PERMISSIONS } from "../../../const/permissions.js";
import { SCOPES } from "../../../const/scopes.js";
import * as userRoleService from "./userRoleService.js";
import { SYSTEM_ROLE_CODES, ROLE_STATUSES } from "../../../const/roles.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

export async function seedDefaultComponentsAndCategoriesForUniversity(universityId, transaction) {
  const defaultComponents = [
    { componentName: 'Theory', code: 'TH', description: 'Classroom-based theoretical instruction' },
    { componentName: 'Practical', code: 'PR', description: 'Practical coursework and laboratory application' },
    { componentName: 'Lab', code: 'LB', description: 'Laboratory experiments and technical coursework' },
    { componentName: 'Studio', code: 'ST', description: 'Studio-based design and drafting instruction' },
    { componentName: 'Workshop', code: 'WS', description: 'Hands-on workshop and technical training' },
    { componentName: 'Seminar', code: 'SM', description: 'Interactive seminars and presentations' },
    { componentName: 'Project', code: 'PJ', description: 'Capstone, dissertation or field project coursework' },
  ];

  const defaultCategories = [
    { categoryName: 'Core Coursework', code: 'CC', isElectiveCoursework: false, description: 'Compulsory core coursework curriculum courses' },
    { categoryName: 'Professional Elective', code: 'PE', isElectiveCoursework: true, description: 'Discipline-specific professional elective coursework' },
    { categoryName: 'Open Elective', code: 'OE', isElectiveCoursework: true, description: 'Interdisciplinary open elective coursework' },
  ];

  for (const comp of defaultComponents) {
    await model.subjectComponentModel.findOrCreate({
      where: { universityId, code: comp.code },
      defaults: { ...comp, universityId },
      transaction,
    });
  }

  for (const cat of defaultCategories) {
    await model.curriculumCategoryModel.findOrCreate({
      where: { universityId, code: cat.code },
      defaults: { ...cat, universityId },
      transaction,
    });
  }
}

//register

export async function register(info) {
  return withAuditEvent(AUDIT_EVENTS.USER_REGISTER, async ({ transaction }) => {
    let { userName, password, phone, email, universityId, role } = info;
    password = await bcrypt.hashSync(password, salt);

    const data = {
      userName,
      universityId: universityId,
      password,
      phone,
      email: email.toLowerCase().trim(),
      uniqueId: uuidv4(),
    };

    const user = await registerRepository.register(data, { transaction });
    const userData = user?.toJSON ? user.toJSON() : { ...user };
    delete userData.password;
    delete userData.dummyPassword;
    return userData;
  });
}

export async function getEmployeeRolePermissionUserId(userId) {
  try {
    const result = await getEmployeeRolePermissionByUserId(userId);
    return formatEmployeeDetailsDeep(result?.[0]?.employeeDetails);
  } catch (error) {
    console.error("Error in getEmployeeRolePermissionUserId:", error);
    throw error;
  }
}

const formatEmployeeDetailsDeep = (employee) => {
  if (!employee) return null;
  // Basic Employee Info
  const employeeInfo = {
    userId: employee.userId,
    employeeCode: employee.employeeCode,
    employeeName: employee.employeeName,
    role: employee?.employeeRole?.role,
    campusId: employee.campusId,
    instituteId: employee.instituteId,
    instituteName: employee?.employeeInstitute?.instituteName,
  };
  // Subjects Taught
  const subjects =
    employee?.teacherEmployeeData?.map((item) => {
      const subj = item?.employeeSubject?.subjects;
      const semester = item?.employeeSubject?.semestermapping;
      return {
        subjectId: subj?.subjectId,
        subjectName: subj?.subjectName,
        subjectCode: subj?.subjectCode,
        subjectType: subj?.subjectType,
        semesterName: semester?.name,
        courseName: subj?.courseInfo?.courseName,
        courseId: subj?.courseId,
      };
    }) || [];
  // Courses (distinct course names from subjects)
  const courses = Array.from(
    new Map(
      subjects
        .filter((s) => s.courseId && s.courseName)
        .map((s) => [
          s.courseId,
          { courseId: s.courseId, courseName: s.courseName },
        ]),
    ).values(),
  );
  // Sections
  const sections =
    employee?.employeeData?.map((item) => {
      const section = item?.employeeSection;
      return {
        sectionId: section?.classSectionsId,
        sectionName: section?.section,
        className: section?.year != null ? String(section.year) : null,
        semesterId: section?.semesterId,
        courseId: section?.courseId,
        studentCount: section?.studentSections?.length || 0,
      };
    }) || [];
  // Students
  const students =
    employee?.employeeData?.flatMap((item) => {
      return (
        item?.employeeSection?.studentSections?.map((student) => ({
          studentId: student?.studentId,
          name: `${student?.firstName} ${student?.middleName || ""} ${student?.lastName || ""}`.trim(),
          scholarNumber: student?.scholarNumber,
          email: student?.email,
          mobileNumber: student?.mobileNumber,
          status: student?.studentStatus,
          sectionId: student?.classSectionsId,
          semesterId: student?.semesterId,
        })) || []
      );
    }) || [];
  // Time Table (from week-cell teachers)
  const timeTable =
    employee?.timeTableCellTeachers?.map((row) => {
      const cell = row.timeTableCell;
      return {
        day: cell?.day,
        period: cell?.period,
        periodName: cell?.timeTablecreation?.periodName,
        startTime: cell?.timeTablecreation?.startTime,
        endTime: cell?.timeTablecreation?.endTime,
        room: cell?.classRoom?.roomNumber,
        electiveSubjectName: cell?.timeTableElective?.electiveSubjectName,
        electiveSubjectCode: cell?.timeTableElective?.electiveSubjectCode,
      };
    }) || [];
  return {
    employeeInfo,
    courses,
    subjects,
    sections,
    timeTable,
    students,
  };
};

export async function adminRegisterStudentAndEmployee(info) {
  return withAuditEvent(AUDIT_EVENTS.USER_REGISTER, async ({ transaction }) => {
    const { role, courseId, classSectionId, userId, roleId } = info;

    const course = await getCourseByCourseId(courseId);
    const section = await getStudentBySectionId(classSectionId);
    const employee = await getEmployeeByuserId(userId);
    const salt = await bcrypt.genSalt(10);

    const createStudentData = (item) => {
      const dummyPassword = uuidv4();
      const password = bcrypt.hashSync(dummyPassword, salt);

      return {
        userName: item.studentMapped.scholarNumber,
        universityId: 1,
        password,
        phone: item.studentMapped.phoneNumber || null,
        email: item.studentMapped.email,
        uniqueId: uuidv4(),
        role,
        studentId: item.studentId,
        dummyPassword,
      };
    };

    const createEmployeeData = (item) => {
      const dummyPassword = uuidv4();
      const password = bcrypt.hashSync(dummyPassword, salt);

      return {
        userName: item.employeeName,
        universityId: 1,
        password,
        phone:
          item.personalMobileNumber ||
          item.mobileNumber ||
          item.office?.officialMobileNumber ||
          null,
        email: item.personalEmail || item.email || null,
        uniqueId: uuidv4(),
        role,
        dummyPassword,
        employeeId: item.employeeId,
      };
    };

    const studentData = section.map(createStudentData);
    const employeeData = employee.map(createEmployeeData);

    let results;

    if (role === "Student") {
      results = await registerRepository.adminRegisterStudentAndEmployee(
        studentData,
        transaction,
      );
      const userIds = results.map((user) => user.dataValues.userId);

      for (let i = 0; i < userIds.length; i++) {
        await registerRepository.adminUser(
          { userId: userIds[i], studentId: studentData[i].studentId },
          transaction,
        );
        await registerRepository.updateStudent(
          studentData[i].studentId,
          { userId: userIds[i] },
          transaction,
        );
      }

      const roleName = await getSingleRoleDetails(roleId);
      for (let i = 0; i < userIds.length; i++) {
        await userRoleService.assignRoleToUser(
          userIds[i],
          roleName?.dataValues?.role || role,
          [],
          transaction,
        );
      }
    } else if (role != "Student") {
      results = await registerRepository.adminRegisterStudentAndEmployee(
        employeeData,
        transaction,
      );
      const userIds = results.map((user) => user.dataValues.userId);

      const userEmployeeMapping = userIds.map((userId, index) => ({
        userId,
        employeeId: employeeData[index].employeeId,
      }));

      for (const { userId, employeeId } of userEmployeeMapping) {
        await registerRepository.adminUser({ userId, employeeId }, transaction);
        await registerRepository.updateEmployee(
          employeeId,
          { userId },
          transaction,
        );
      }

      const roleName = await getSingleRoleDetails(roleId);
      for (let i = 0; i < userIds.length; i++) {
        await userRoleService.assignRoleToUser(
          userIds[i],
          roleName?.dataValues?.role || role,
          [],
          transaction,
        );
      }
    } else {
      throw new Error("Invalid role");
    }

    return results;
  });
}

export async function getAdminRegisterStudentAndEmployee() {
  try {
    const [students, employees] = await Promise.all([
      registerRepository.getAdminRegisterStudent(),
      registerRepository.getAdminRegisterEmployee(),
    ]);

    return { students, employees };
  } catch (error) {
    console.error("Error fetching students and employees:", error);
    throw new Error("Failed to fetch students and employees");
  }
}

export async function emptyPassword(email, transaction) {
  return await registerRepository.changePassword(
    email,
    { dummyPassword: "" },
    transaction,
  );
}

export async function changePassword(info, transaction) {
  const runner = async (activeTransaction) => {
    let { email, password } = info;
    const newPassword = await bcrypt.hashSync(password, salt);

    const data = {
      password: newPassword,
      dummyPassword: "",
      status: "active",
    };

    return await registerRepository.changePassword(email, data, activeTransaction);
  };

  if (transaction) return runner(transaction);
  return withAuditEvent(AUDIT_EVENTS.USER_PASSWORD_CHANGE, async ({ transaction: auditTx }) => {
    return runner(auditTx);
  });
}

export async function getUserRoleAndPermissionsByUserId(userId) {
  return await registerRepository.getUserRoleAndPermissionsByUserId(userId);
}

export const studentRegister = async (registerStudentData, transaction) => {
  const runner = async (activeTransaction) => {
    const {
      studentId,
      email,
      phoneNumber,
      scholarNumber,
      role,
      universityId,
      roleId,
    } = registerStudentData;

    const dummyPassword = uuidv4();
    const password = bcrypt.hashSync(dummyPassword, salt);

    const data = {
      userName: scholarNumber,
      universityId: universityId,
      password: password,
      phone: phoneNumber || null,
      email: email || null,
      uniqueId: uuidv4(),
      role,
      studentId: studentId,
      dummyPassword: dummyPassword,
    };

    // Register the student and employee
    const results = await registerRepository.adminRegisterStudentAndEmployee(
      data,
      activeTransaction,
    );

    const userId = results.dataValues.userId;

    // Associate user and student
    await registerRepository.adminUser(
      { userId: userId, studentId: studentId },
      activeTransaction,
    );

    // Roles are dynamic â€” only assign a role if a valid roleId was resolved.
    if (roleId != null) {
      const roleName = await getSingleRoleDetails(roleId);
      const resourceIds = registerStudentData.instituteId
        ? [Number(registerStudentData.instituteId)]
        : [];
      await userRoleService.assignRoleToUser(
        userId,
        roleName?.dataValues?.role || role,
       resourceIds,
        activeTransaction,
      );
    }

    return userId;
  };

  if (transaction) return runner(transaction);
  return withAuditEvent(AUDIT_EVENTS.USER_STUDENT_REGISTER, async ({ transaction: auditTx }) => {
    return runner(auditTx);
  });
};

export const employeeRegister = async (
  employeePersonalDetail,
  employeeRegisterData,
  transaction,
) => {
  const runner = async (activeTransaction) => {
    const { personalEmail, mobileNumber } = employeePersonalDetail;
    const {
      universityId,
      employeeName,
      employeeId,
      instituteId,
    } = employeeRegisterData;
    const dummyPassword = uuidv4();
    const password = bcrypt.hashSync(dummyPassword, salt);
    const data = {
      userName: employeeName,
      universityId: universityId,
      password: password,
      phone: mobileNumber || null,
      email: personalEmail || null,
      uniqueId: dummyPassword,
      employeeId: employeeId,
      dummyPassword: dummyPassword,
      defaultInstituteId: instituteId,
    };

    // Register the student and employee
    const results = await registerRepository.adminRegisterStudentAndEmployee(
      data,
      activeTransaction,
    );

    const userId = results.dataValues.userId;

    // Associate user and student
    if (employeeId) {
      await registerRepository.adminUser(
        { userId: userId, employeeId: employeeId },
        activeTransaction,
      );
    }

    return userId;
  };

  if (transaction) return runner(transaction);
  return withAuditEvent(AUDIT_EVENTS.USER_EMPLOYEE_REGISTER, async ({ transaction: auditTx }) => {
    return runner(auditTx);
  });
};

export async function changeStatus(userId) {
  return withAuditEvent(AUDIT_EVENTS.USER_STATUS_CHANGE, async ({ transaction }) => {
    const userData = await registerRepository.findStatusByUserId(userId, { transaction });
    const status = userData.dataValues.status;
    const newStatus = status === "active" ? "InActive" : "active";

    // Update the status
    await registerRepository.changeStatus(userId, { status: newStatus }, transaction);
  });
}

export const forgotSendLink = async (email) => {
  try {
    const user = await registerRepository.findEmailByEmail(email);
    if (!user) throw new Error("User not found");

    const jwtSecret =
      process.env.JWT_SECRET || "warrdelUniversityERPWarrdelUniversityERP";
    const baseUrl = process.env.FRONTEND_URL || "http://localhost:3000";

    const token = jwt.sign({ email: user.email }, jwtSecret, {
      expiresIn: "5m",
    });

    const resetLink = `${baseUrl}/forget-password-change?token=${token}`;

    const emailResponse = await sendEmail(
      user.email,
      "Forgot Password Reset",
      resetLink,
    );

    if (!emailResponse?.messageId) {
      throw new Error(
        "Failed to send email. Please check email address or SMTP credentials.",
      );
    }

    return {
      email: user.email,
      messageId: emailResponse.messageId,
    };
  } catch (error) {
    console.error("Error in userService.forgotSendLink:", error);
    throw new Error(error.message || "Internal Server Error in forgotSendLink");
  }
};

export const getAllUsers = async (page = 1, limit = 10, search = "") => {
  try {
    const { totalCount, users } = await registerRepository.getAllUsers(
      page,
      limit,
      search,
    );
    const userIds = [];
    for (const user of users) {
      userIds.push(user.userId);
    }

    const rolesByUserId =
      await userRoleRepository.findDistinctRolesByUserIds(userIds);
    const usersWithRoles = [];

    for (const user of users) {
      const plain = user.get({ plain: true });
      const roles = rolesByUserId.get(plain.userId) || [];
      usersWithRoles.push({
        ...plain,
        roles,
        role: roles[0]?.roleName || null,
        roleId: roles[0]?.roleId ?? null,
      });
    }

    return { totalCount, users: usersWithRoles };
  } catch (error) {
    console.error("Error in getAllUsers service:", error);
    throw error;
  }
};

export async function getMyDetails(userId) {
  const user = await registerRepository.getUserByUserId(userId);

  if (!user) {
    throw new Error("User not found");
  }

  const userData = user.dataValues;

  // ðŸ” sensitive data remove
  delete userData.password;
  delete userData.dummyPassword;

  // Fetch distinct roles from user_role_permission_scope
  const roleEntries = await model.userRolePermissionModel.findAll({
    attributes: [
      [sequelize.fn("DISTINCT", sequelize.col("userRole.role")), "roleName"],
      [sequelize.col("userRole.role_id"), "roleId"],
    ],
    where: { user_id: userId },
    include: [
      {
        model: model.roleModel,
        as: "userRole",
        attributes: [],
      },
    ],
    raw: true,
  });

  userData.roles = roleEntries
    .filter((entry) => entry.roleName != null && entry.roleName !== "")
    .map((entry) => ({
      roleId: entry.roleId,
      roleName: entry.roleName,
    }));

  return userData;
}

export async function saveUserDefaults(userId, data) {
  return withAuditEvent(AUDIT_EVENTS.USER_DEFAULTS_SAVE, async ({ transaction }) => {
    try {
      return await registerRepository.updateUser(userId, data, transaction);
    } catch (error) {
      console.error("Error in saveUserDefaults service:", error);
      throw error;
    }
  });
}

async function assignNewRolesAndPermissions(userId, transaction) {
  // handled within seedLegacyRoleAndPermissions now
}

function getAllPermissionKeys() {
  return Object.values(PERMISSIONS)
    .filter((p) => p && p.value && p.value !== PERMISSIONS.ACCESS_INSTITUTE.value)
    .map((p) => p.value);
}

async function seedLegacyRoleAndPermissions(
  userId,
  universityId,
  instituteId,
  transaction,
) {
  // 1. Find or create the CLIENT_ADMIN role
  let clientAdminRole = await model.roleModel.findOne({
    where: {
      universityId,
      [Op.or]: [
        { code: SYSTEM_ROLE_CODES.CLIENT_ADMIN },
        { role: "CLIENT_ADMIN" },
      ],
    },
    transaction,
  });

  if (!clientAdminRole) {
    clientAdminRole = await model.roleModel.create(
      {
        role: "CLIENT_ADMIN",
        code: SYSTEM_ROLE_CODES.CLIENT_ADMIN,
        scope: SCOPES.UNIVERSITY,
        status: ROLE_STATUSES.PUBLISH,
        universityId,
      },
      { transaction },
    );
  } else if (
    !clientAdminRole.code ||
    clientAdminRole.scope !== SCOPES.UNIVERSITY ||
    clientAdminRole.status !== ROLE_STATUSES.PUBLISH
  ) {
    await clientAdminRole.update(
      {
        code: SYSTEM_ROLE_CODES.CLIENT_ADMIN,
        scope: SCOPES.UNIVERSITY,
        status: ROLE_STATUSES.PUBLISH,
      },
      { transaction },
    );
  }

  // 2. CLIENT_ADMIN holds every permission
  await model.rolePermissionsModel.destroy({
    where: { roleId: clientAdminRole.roleId },
    transaction,
  });
  await model.rolePermissionsModel.bulkCreate(
    getAllPermissionKeys().map((permission) => ({
      roleId: clientAdminRole.roleId,
      permission,
    })),
    { transaction },
  );

  // 4. Find or create the TEACHER role
  let teacherRole = await model.roleModel.findOne({
    where: {
      universityId,
      [Op.or]: [
        { code: SYSTEM_ROLE_CODES.TEACHER },
        { role: "TEACHER" },
      ],
    },
    transaction,
  });

  if (!teacherRole) {
    teacherRole = await model.roleModel.create(
      {
        role: "TEACHER",
        code: SYSTEM_ROLE_CODES.TEACHER,
        scope: SCOPES.MY,
        status: ROLE_STATUSES.PUBLISH,
        universityId,
      },
      { transaction },
    );
  } else if (
    !teacherRole.code ||
    teacherRole.scope !== SCOPES.MY ||
    teacherRole.status !== ROLE_STATUSES.PUBLISH
  ) {
    await teacherRole.update(
      {
        code: SYSTEM_ROLE_CODES.TEACHER,
        scope: SCOPES.MY,
        status: ROLE_STATUSES.PUBLISH,
      },
      { transaction },
    );
  }

  // 5. TEACHER permissions (MY-scoped default role; holds all personal/MY permissions)
  const teacherPermissionKeys = [
    "USER_CLASSES",
    "USER_ROUTINE",
    "USER_LECTURES",
    "USER_QUESTION_BANK",
    "USER_LESSON_PLAN_OVERVIEW",
    "USER_LESSON_PLAN_CREATION",
    "USER_QUESTION_PAPERS",
    "USER_ISSUED_BOOKS",
    "USER_INVIGILATION",
    "USER_EVALUATION",
    "USER_APPLY_LEAVE",
    "USER_ASSET_ISSUES",
    "USER_SERVICE_TICKETS",
    "USER_INTERNAL_ASSESSMENT",
  ];

  // Sync role_permissions for TEACHER
  await model.rolePermissionsModel.destroy({
    where: { roleId: teacherRole.roleId },
    transaction,
  });
  await model.rolePermissionsModel.bulkCreate(
    teacherPermissionKeys.map((permission) => ({
      roleId: teacherRole.roleId,
      permission,
    })),
    { transaction },
  );

  // 6. Assign the CLIENT_ADMIN role to the user
  await userRoleService.assignRoleToUser(
    userId,
    clientAdminRole.roleId,
    [],
    transaction,
  );

  return clientAdminRole.roleId;
}

export async function initialSetup(info) {
  const {
    universityName = "Warrdel University",
    campusName = "Main Campus",
    campusCode = "MC01",
    instituteName = "Institute of Technology",
    instituteCode = "IOT01",
    userName = "superadmin",
    email = "admin@warrdel.com",
    password = "Admin@123",
    phone = "9999999990",
    yearTitle = "2026-2027",
    startingDate = "2026-06-01",
    endingDate = "2027-05-31",
  } = info;

  // 1. Check if email already exists
  const existingEmail = await registerRepository.findEmailByEmail(email);
  if (existingEmail) {
    throw new Error("Email already exists");
  }

  return withAuditEvent(AUDIT_EVENTS.USER_INITIAL_SETUP, async ({ transaction }) => {
    // 2. Create University
    const university = await model.universityModel.create(
      {
        universityName,
      },
      { transaction },
    );

    // 2a. Seed Default Components & Curriculum Categories for new University
    await seedDefaultComponentsAndCategoriesForUniversity(university.universityId, transaction);

    // 2b. Seed Default Fee Type Categories for new University
    await createDefaultFeeTypeCategoriesForUniversity(university.universityId, transaction);

    // 3. Hash Password & Create User
    const hashedPassword = await bcrypt.hashSync(password, salt);
    const user = await model.userModel.create(
      {
        userName,
        email: email.toLowerCase(),
        password: hashedPassword,
        phone,
        uniqueId: uuidv4(),
        status: "active",
        universityId: university.universityId,
      },
      { transaction },
    );

    // 4. Create Campus
    const campus = await model.campusModel.create(
      {
        universityId: university.universityId,
        campusName,
        campusCode,
        createdBy: user.userId,
      },
      { transaction },
    );

    // 5. Create Institute
    const institute = await model.instituteModel.create(
      {
        campusId: campus.campusId,
        universityId: university.universityId,
        instituteName,
        instituteCode,
        createdBy: user.userId,
      },
      { transaction },
    );

    // 5a. Create Default Departments for new Institute
    await createDefaultDepartmentsForInstitute(
      {
        instituteId: institute.instituteId,
        universityId: university.universityId,
        createdBy: user.userId,
      },
      transaction,
    );

    // 5b. Create Default Asset Categories for new Institute
    await createDefaultAssetCategoriesForInstitute(
      {
        instituteId: institute.instituteId,
        universityId: university.universityId,
      },
      transaction,
    );

    // 6. Create Academic Year
    const academicYear = await model.acedmicYearModel.create(
      {
        universityId: university.universityId,
        instituteId: institute.instituteId,
        yearTitle,
        startingDate,
        endingDate,
        isActive: true,
        updatedBy: user.userId,
      },
      { transaction },
    );

    // 7. Update User Defaults
    await user.update(
      {
        defaultInstituteId: institute.instituteId,
        defaultAcademicYearId: academicYear.academicYearId,
      },
      { transaction },
    );

    // 8. Assign new roles and permissions
    await assignNewRolesAndPermissions(user.userId, transaction);

    // 9. Assign legacy role, permissions, and role-permissions mapping
    const clientAdminRoleId = await seedLegacyRoleAndPermissions(
      user.userId,
      university.universityId,
      institute.instituteId,
      transaction,
    );

    await user.update({ defaultRoleId: clientAdminRoleId }, { transaction });

    // Prepare return data (safe)
    const userData = user.toJSON();
    delete userData.password;
    delete userData.dummyPassword;

    return {
      success: true,
      message: "Initial client space setup completed successfully",
      data: {
        university,
        campus,
        institute,
        academicYear,
        user: userData,
      },
    };
  });
}

async function fetchGrantedAccessRoles(userId) {
  const roleEntries = await model.userRolePermissionModel.findAll({
    attributes: [
      [sequelize.fn("DISTINCT", sequelize.col("userRole.role")), "roleName"],
      [sequelize.col("userRole.role_id"), "roleId"],
    ],
    where: { userId },
    include: [
      {
        model: model.roleModel,
        as: "userRole",
        attributes: [],
      },
    ],
    raw: true,
  });

  const roles = [];
  for (const entry of roleEntries) {
    if (entry.roleName != null && entry.roleName !== "") {
      roles.push({
        roleId: entry.roleId,
        roleName: entry.roleName,
      });
    }
  }

  return roles;
}

async function buildGrantedAccessFromUserContext(user, userId) {
  const employee = await model.employeeModel.findOne({
    where: { userId },
    attributes: ["campusId", "instituteId"],
  });

  const instituteId = employee?.instituteId ?? user.defaultInstituteId;
  let campusId = employee?.campusId ?? null;

  const institutes = instituteId
    ? await model.instituteModel.findAll({ where: { instituteId } })
    : [];

  if (!campusId && institutes.length > 0) {
    campusId = institutes[0].campusId;
  }

  const campuses = campusId
    ? await model.campusModel.findAll({ where: { campusId } })
    : [];

  const academicYears = instituteId
    ? await model.acedmicYearModel.findAll({
      where: { instituteId, isActive: true },
    })
    : [];

  const university = await model.universityModel.findByPk(user.universityId);
  const roles = await fetchGrantedAccessRoles(userId);

  return { university, campuses, institutes, academicYears, roles };
}

async function buildGrantedAccessFromPermissions(user, userId, accessEntries) {
  const allowedCampusIds = new Set();
  const allowedInstituteIds = new Set();
  let hasUniversityAccess = false;

  for (const entry of accessEntries) {
    if (entry.scope === "UNIVERSITY") {
      hasUniversityAccess = true;
    } else if (entry.scope === "CAMPUS") {
      if (entry.resourceId) {
        allowedCampusIds.add(entry.resourceId);
      } else if (user.defaultInstituteId) {
        allowedInstituteIds.add(user.defaultInstituteId);
      }
    } else if (entry.scope === "INSTITUTE") {
      if (entry.resourceId) {
        allowedInstituteIds.add(entry.resourceId);
      } else if (user.defaultInstituteId) {
        allowedInstituteIds.add(user.defaultInstituteId);
      }
    }
  }

  if (
    !hasUniversityAccess &&
    allowedCampusIds.size === 0 &&
    allowedInstituteIds.size === 0
  ) {
    return buildGrantedAccessFromUserContext(user, userId);
  }

  if (hasUniversityAccess) {
    const campuses = await model.campusModel.findAll({
      where: { universityId: user.universityId },
    });
    for (const campus of campuses) {
      allowedCampusIds.add(campus.campusId);
    }

    const institutes = await model.instituteModel.findAll({
      where: { universityId: user.universityId },
    });
    for (const institute of institutes) {
      allowedInstituteIds.add(institute.instituteId);
    }
  } else {
    if (allowedCampusIds.size > 0) {
      const campusInstitutes = await model.instituteModel.findAll({
        where: { campusId: { [Op.in]: Array.from(allowedCampusIds) } },
      });
      for (const institute of campusInstitutes) {
        allowedInstituteIds.add(institute.instituteId);
      }
    }

    if (allowedInstituteIds.size > 0) {
      const institutes = await model.instituteModel.findAll({
        where: { instituteId: { [Op.in]: Array.from(allowedInstituteIds) } },
      });
      for (const institute of institutes) {
        allowedCampusIds.add(institute.campusId);
      }
    }
  }

  const campuses =
    allowedCampusIds.size > 0
      ? await model.campusModel.findAll({
        where: { campusId: { [Op.in]: Array.from(allowedCampusIds) } },
      })
      : [];

  const institutes =
    allowedInstituteIds.size > 0
      ? await model.instituteModel.findAll({
        where: { instituteId: { [Op.in]: Array.from(allowedInstituteIds) } },
      })
      : [];

  let university = null;
  const universityIds = new Set();
  if (institutes.length > 0) {
    for (const institute of institutes) {
      if (institute.universityId) {
        universityIds.add(institute.universityId);
      }
    }
  }

  if (universityIds.size > 0) {
    university = await model.universityModel.findByPk(
      Array.from(universityIds)[0],
    );
  } else {
    university = await model.universityModel.findByPk(user.universityId);
  }

  const academicYears =
    allowedInstituteIds.size > 0
      ? await model.acedmicYearModel.findAll({
        where: {
          instituteId: { [Op.in]: Array.from(allowedInstituteIds) },
          isActive: true,
        },
      })
      : [];

  const roles = await fetchGrantedAccessRoles(userId);

  return {
    university,
    campuses,
    institutes,
    academicYears,
    roles,
  };
}

export async function getGrantedAccess(userId) {
  const user = await model.userModel.findByPk(userId);
  if (!user) {
    throw new Error("User not found");
  }

  // Base access comes from the user's role assignments: role scope + chosen resource
  const assignments = await model.userRolePermissionModel.findAll({
    where: { userId },
    attributes: ["resourceId"],
    include: [
      { model: model.roleModel, as: "userRole", attributes: ["scope"], required: true },
    ],
  });
  const accessEntries = assignments.map((a) => ({
    scope: a.userRole.scope,
    resourceId: a.resourceId,
  }));

  if (!accessEntries.length) {
    return buildGrantedAccessFromUserContext(user, userId);
  }

  return buildGrantedAccessFromPermissions(user, userId, accessEntries);
}

export async function giveFullAccess(info) {
  const { userId, instituteId: overrideInstituteId } = info;

  if (!userId) {
    throw new Error("userId is required");
  }

  const user = await model.userModel.findByPk(userId);
  if (!user) {
    throw new Error("User not found");
  }

  const universityId = user.universityId;
  let instituteId = null;

  if (overrideInstituteId) {
    const institute = await model.instituteModel.findOne({
      where: { instituteId: overrideInstituteId, universityId },
    });
    if (!institute) {
      throw new Error(`Institute ${overrideInstituteId} does not belong to user's university`);
    }
    instituteId = institute.instituteId;
  } else if (user.defaultInstituteId) {
    const institute = await model.instituteModel.findOne({
      where: { instituteId: user.defaultInstituteId, universityId },
    });
    if (institute) {
      instituteId = institute.instituteId;
    }
  }

  if (!instituteId) {
    const institute = await model.instituteModel.findOne({
      where: { universityId },
    });
    if (institute) {
      instituteId = institute.instituteId;
    } else {
      throw new Error("No institute found for this user's university");
    }
  }

  return withAuditEvent(AUDIT_EVENTS.USER_FULL_ACCESS_GRANT, async ({ transaction }) => {
    // 1. Find or create the CLIENT_ADMIN role
    let clientAdminRole = await model.roleModel.findOne({
      where: {
        universityId,
        [Op.or]: [
          { code: SYSTEM_ROLE_CODES.CLIENT_ADMIN },
          { role: "CLIENT_ADMIN" },
        ],
      },
      transaction,
    });

    if (!clientAdminRole) {
      clientAdminRole = await model.roleModel.create(
        {
          role: "CLIENT_ADMIN",
          code: SYSTEM_ROLE_CODES.CLIENT_ADMIN,
          scope: SCOPES.UNIVERSITY,
          status: ROLE_STATUSES.PUBLISH,
          universityId,
        },
        { transaction },
      );
    } else if (
      !clientAdminRole.code ||
      clientAdminRole.scope !== SCOPES.UNIVERSITY ||
      clientAdminRole.status !== ROLE_STATUSES.PUBLISH
    ) {
      await clientAdminRole.update(
        {
          code: SYSTEM_ROLE_CODES.CLIENT_ADMIN,
          scope: SCOPES.UNIVERSITY,
          status: ROLE_STATUSES.PUBLISH,
        },
        { transaction },
      );
    }

    const roleId = clientAdminRole.roleId;

    // 2. CLIENT_ADMIN holds every permission
    await model.rolePermissionsModel.destroy({
      where: { roleId },
      transaction,
    });
    await model.rolePermissionsModel.bulkCreate(
      getAllPermissionKeys().map((permission) => ({ roleId, permission })),
      { transaction },
    );

    // 4. Reset the user's roles, then assign CLIENT_ADMIN
    await model.userRolePermissionModel.destroy({
      where: { userId },
      transaction,
    });
    await userRoleService.assignRoleToUser(userId, roleId, [], transaction);

    // 7. Update user defaultRoleId, defaultInstituteId, and defaultAcademicYearId if unset
    const userUpdates = {
      defaultRoleId: roleId,
      defaultInstituteId: instituteId,
    };

    if (!user.defaultAcademicYearId) {
      let activeAcademicYear = await model.acedmicYearModel.findOne({
        where: { instituteId, universityId, isActive: true },
        transaction,
      });
      if (!activeAcademicYear) {
        activeAcademicYear = await model.acedmicYearModel.findOne({
          where: { universityId, isActive: true },
          transaction,
        });
      }
      if (activeAcademicYear) {
        userUpdates.defaultAcademicYearId = activeAcademicYear.academicYearId;
      }
    }

    await user.update(userUpdates, { transaction });

    return {
      success: true,
      message: "Full access granted successfully",
      data: {
        userId,
        roleId,
        universityId,
        instituteId,
      },
    };
  });
}
