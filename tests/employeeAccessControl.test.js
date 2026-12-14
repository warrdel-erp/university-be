import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import { Op } from "sequelize";
import { COE_DEFAULT_PERMISSIONS } from "../const/roles.js";

const USERS_DATA = {
  1: {
    userId: 1,
    userName: "COE User",
    email: "coe@univ.test",
    defaultRoleId: 50,
    universityId: 4,
    defaultInstituteId: 10,
  },
  2: {
    userId: 2,
    userName: "Dept Staff User",
    email: "deptstaff@univ.test",
    defaultRoleId: 51,
    universityId: 4,
    defaultInstituteId: 10,
  },
  3: {
    userId: 3,
    userName: "Student User",
    email: "student@univ.test",
    defaultRoleId: 52,
    universityId: 4,
    defaultInstituteId: 10,
  },
};

const ROLES_DATA = {
  50: { roleId: 50, role: "COE", code: "SYS_COE", scope: "INSTITUTE" },
  51: { roleId: 51, role: "DEPT_HR", code: null, scope: "DEPARTMENT" },
  52: { roleId: 52, role: "STUDENT", code: "SYS_STUDENT", scope: "MY" },
};

const ROLE_PERMISSIONS_DATA = {
  50: COE_DEFAULT_PERMISSIONS.map((permission) => ({ permission })),
  51: [{ permission: "STAFF_DIRECTORY" }, { permission: "EXAM_CONTROL_CENTER" }],
  52: [{ permission: "USER_ISSUED_BOOKS" }],
};

function wrapPlain(obj) {
  if (!obj) return null;
  return { ...obj, get: () => ({ ...obj }) };
}

let capturedStore = null;

const mockGetAllEmployee = jest.fn();
const mockGetSingleEmployeeDetails = jest.fn();

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn((name) => ({
      name,
      rawAttributes: {},
      findOne: jest.fn(),
      findAll: jest.fn(),
      belongsTo: jest.fn(),
      hasMany: jest.fn(),
      hasOne: jest.fn(),
      belongsToMany: jest.fn(),
    })),
    literal: jest.fn((v) => v),
    transaction: jest.fn(),
  },
}));

jest.unstable_mockModule("../modules/timetable/services/attendanceServices.js", () => ({}));
jest.unstable_mockModule("../utility/employeeValidation.js", () => ({
  validateEmployeeUser: jest.fn(),
}));

jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  roleModel: {
    findByPk: jest.fn(async (id) => wrapPlain(ROLES_DATA[Number(id)])),
    findOne: jest.fn(async ({ where } = {}) => wrapPlain(ROLES_DATA[Number(where?.roleId)])),
  },
  rolePermissionsModel: {
    findAll: jest.fn(async ({ where } = {}) =>
      (ROLE_PERMISSIONS_DATA[Number(where?.roleId)] || []).map(wrapPlain),
    ),
  },
  userRolePermissionModel: {
    findAll: jest.fn(async ({ where } = {}) => {
      const u = USERS_DATA[Number(where?.userId)];
      if (!u || Number(where?.roleId) !== u.defaultRoleId) return [];
      if (u.defaultRoleId === 51) {
        return [wrapPlain({ resourceId: 77 })];
      }
      return [wrapPlain({ resourceId: 10 })];
    }),
  },
  employeeModel: { findOne: jest.fn(async () => null) },
  userDepartmentPositionsModel: { findAll: jest.fn(async () => []) },
  departmentPositionsModel: {},
}));

const { requestContext } = await import("../utility/requestContext.js");

jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, res, next) => {
    const roleHeader = String(req.headers["x-test-role"] || "COE").toUpperCase();
    const userByRole = {
      COE: USERS_DATA[1],
      DEPT_HR: USERS_DATA[2],
      STUDENT: USERS_DATA[3],
    };
    const activeUser = userByRole[roleHeader];
    if (!activeUser) {
      return res.status(401).json({ success: false, message: "Invalid test role" });
    }
    const roleObj = ROLES_DATA[activeUser.defaultRoleId];
    req.user = {
      ...activeUser,
      defaultRole: roleObj.role,
      defaultRoleRef: roleObj,
      dataValues: {
        ...activeUser,
        defaultRole: roleObj.role,
        defaultRoleRef: roleObj,
      },
    };
    const store = {
      userId: activeUser.userId,
      universityId: activeUser.universityId,
      instituteId: activeUser.defaultInstituteId,
      campusId: 2,
      defaultRole: roleObj.role,
    };
    requestContext.run(store, () => next());
  },
}));

jest.unstable_mockModule("../modules/hrms/services/employeeServices.js", () => ({
  addEmployee: jest.fn(),
  getAllEmployee: async (params) => {
    capturedStore = { ...requestContext.getStore() };
    return mockGetAllEmployee(params);
  },
  getSingleEmployeeDetails: mockGetSingleEmployeeDetails,
  deleteEmployeeDetail: jest.fn(),
  importEmployeeData: jest.fn(),
  updateEmployee: jest.fn(),
  getBooksIssuedToEmployee: jest.fn(),
  getTeacherTimeTable: jest.fn(),
  getTeacherSubject: jest.fn(),
  getSubjectEvalution: jest.fn(),
  getTeacherCourses: jest.fn(),
  getEmployeeSectionDates: jest.fn(),
  getTeacherSubjectsFromSchedule: jest.fn(),
  getTodayClassSchedule: jest.fn(),
  getPastClassSchedules: jest.fn(),
  getUpcomingClassSchedules: jest.fn(),
  getUniqueClassSectionSubjects: jest.fn(),
  getSectionCounts: jest.fn(),
  getMyUniqueClassSectionSubjects: jest.fn(),
  getMyTodayClassSchedule: jest.fn(),
  getMyPastClassSchedules: jest.fn(),
  getMyUpcomingClassSchedules: jest.fn(),
  getMySectionCounts: jest.fn(),
  getMyEmployeeSectionDates: jest.fn(),
  getMyEmployeeDetails: jest.fn(),
  getMyTeacherSubjectsFromSchedule: jest.fn(),
}));

const { checkAccessAny } = await import("../middleware/checkAccess.js");
const { PERMISSIONS } = await import("../const/permissions.js");
const { default: employeeRoute } = await import("../modules/hrms/routes/employeeRoute.js");

const app = express();
app.use(express.json());
app.use("/employee", employeeRoute);

describe("COE / Examination Control Center access on /employee", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedStore = null;
    mockGetAllEmployee.mockResolvedValue({
      data: [{ employeeId: 101, employeeName: "Prof. Sharma" }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    mockGetSingleEmployeeDetails.mockResolvedValue([{ employeeId: 101 }]);
  });

  test("COE with EXAM_CONTROL_CENTER can fetch GET /employee (200)", async () => {
    const res = await request(app).get("/employee").set("x-test-role", "COE");

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toEqual([{ employeeId: 101, employeeName: "Prof. Sharma" }]);
    expect(mockGetAllEmployee).toHaveBeenCalledWith(
      expect.objectContaining({
        campusId: 2,
        instituteId: 10,
        role: "COE",
      }),
    );
    expect(capturedStore.permissionScope).toBe("INSTITUTE");
    expect(capturedStore.accessFilter).toBeNull();
  });

  test("COE still gets 403 on GET /employee/:id (STAFF_DIRECTORY is not leaked)", async () => {
    const res = await request(app).get("/employee/101").set("x-test-role", "COE");

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ message: "Access denied: Insufficient permissions" });
    expect(mockGetSingleEmployeeDetails).not.toHaveBeenCalled();
  });

  test("Role without STAFF_DIRECTORY or EXAM_CONTROL_CENTER gets 403 on GET /employee", async () => {
    const res = await request(app).get("/employee").set("x-test-role", "STUDENT");

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ message: "Access denied: Insufficient permissions" });
    expect(mockGetAllEmployee).not.toHaveBeenCalled();
  });

  test("Role with both STAFF_DIRECTORY and EXAM_CONTROL_CENTER applies staffDirectory policy filter first", async () => {
    const res = await request(app).get("/employee").set("x-test-role", "DEPT_HR");

    expect(res.statusCode).toBe(200);
    expect(capturedStore.permissionScope).toBe("DEPARTMENT");
    expect(capturedStore.accessFilter).toEqual({
      departmentId: { [Op.in]: [77] },
    });
  });

  test("checkAccessAny allows non-resource permission returning null filter and denies when all return -1", async () => {
    const middleware = checkAccessAny([
      PERMISSIONS.STAFF_DIRECTORY.value,
      PERMISSIONS.EXAM_CONTROL_CENTER.value,
    ]);

    const nextAllow = jest.fn();
    const resAllow = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await middleware({ user: USERS_DATA[1] }, resAllow, nextAllow);
    expect(nextAllow).toHaveBeenCalledTimes(1);
    expect(resAllow.status).not.toHaveBeenCalled();

    const nextDeny = jest.fn();
    const resDeny = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await middleware({ user: USERS_DATA[3] }, resDeny, nextDeny);
    expect(nextDeny).not.toHaveBeenCalled();
    expect(resDeny.status).toHaveBeenCalledWith(403);
    expect(resDeny.json).toHaveBeenCalledWith({
      message: "Access denied: Insufficient permissions",
    });
  });
});
