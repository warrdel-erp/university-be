import { jest } from "@jest/globals";
import xlsx from "xlsx";
import { readExcelFile } from "../utility/fileHandler.js";

const mockGetTenantStore = jest.fn();
const mockGetAcademicYearId = jest.fn();

const mockEmployeeCreateWithDetails = jest.fn();
const mockEmployeeGetPreviousEnrollNumber = jest.fn();
const mockEmployeeFindOne = jest.fn();
const mockEmployeeFindAll = jest.fn();
const mockEmployeeMetaData = jest.fn();

const mockEmployeeRegister = jest.fn();
const mockAdminUser = jest.fn();
const mockUpdateUser = jest.fn();
const mockAssignRoleToUser = jest.fn();

const mockGetCampusCode = jest.fn();
const mockGetInstituteCode = jest.fn();
const mockGetEmployeeCodesTypesForStudentImport = jest.fn();

const mockInstituteFindByPk = jest.fn();
const mockDepartmentFindAll = jest.fn();
const mockRoleFindAll = jest.fn();
const mockUserFindAll = jest.fn();

await jest.unstable_mockModule("../utility/requestContext.js", () => ({
  getTenantStore: mockGetTenantStore,
  getAcademicYearId: mockGetAcademicYearId,
  requestContext: { getStore: mockGetTenantStore },
}));

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_event, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

await jest.unstable_mockModule("../modules/hrms/repository/employeeRepository.js", () => ({
  createEmployeeWithDetails: mockEmployeeCreateWithDetails,
  getPreviousEnrollNumber: mockEmployeeGetPreviousEnrollNumber,
  addEmployee: jest.fn(),
  updateEmployee: jest.fn(),
  getAllEmployee: jest.fn(),
  getSingleEmployeeDetails: jest.fn(),
  deleteEmployeeDetail: jest.fn(),
  assertScopedEmployee: jest.fn(),
  getEmployeeById: jest.fn(),
  getEmployeeByUserId: jest.fn(),
  resolveEmployeeIdForAuth: jest.fn(),
  getTeacherSubject: jest.fn(),
  getTeacherCourses: jest.fn(),
  getTeacherSubjectsFromSchedule: jest.fn(),
  getSectionCounts: jest.fn(),
  employeeCodeMasterInclude: jest.fn(),
}));

await jest.unstable_mockModule("../modules/hrms/repository/employeeMetaDataRepository.js", () => ({
  employeeMetaData: mockEmployeeMetaData,
  deleteEmployeeMetaData: jest.fn(),
  updateEmployeeMetaData: jest.fn(),
}));

await jest.unstable_mockModule("../modules/iam/services/userServices.js", () => ({
  employeeRegister: mockEmployeeRegister,
}));

await jest.unstable_mockModule("../modules/iam/repository/userRepository.js", () => ({
  adminUser: mockAdminUser,
  updateUser: mockUpdateUser,
}));

await jest.unstable_mockModule("../modules/iam/services/userRoleService.js", () => ({
  assignRoleToUser: mockAssignRoleToUser,
}));

await jest.unstable_mockModule("../modules/shared/repository/collegeRepository.js", () => ({
  getCampusCode: mockGetCampusCode,
  getInstituteCode: mockGetInstituteCode,
}));

await jest.unstable_mockModule("../modules/shared/repository/codeMasterRepository.js", () => ({
  getEmployeeCodesTypesForStudentImport: mockGetEmployeeCodesTypesForStudentImport,
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  instituteModel: {
    name: "institute",
    primaryKeyAttribute: "instituteId",
    rawAttributes: { instituteId: {}, campusId: {}, universityId: {} },
    scopeConfig: { university: true, institute: false, academicYear: false, campus: false },
    findOne: async (opts) => mockInstituteFindByPk(opts?.where?.instituteId, opts),
    findByPk: mockInstituteFindByPk,
  },
  departmentModel: {
    name: "department",
    primaryKeyAttribute: "departmentId",
    rawAttributes: { departmentId: {}, universityId: {}, instituteId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findAll: mockDepartmentFindAll,
  },
  roleModel: {
    name: "role",
    primaryKeyAttribute: "roleId",
    rawAttributes: { roleId: {}, universityId: {} },
    scopeConfig: { university: true, academicYear: false },
    findAll: mockRoleFindAll,
  },
  userModel: {
    name: "users",
    primaryKeyAttribute: "userId",
    rawAttributes: { userId: {}, universityId: {} },
    scopeConfig: { university: false, institute: false, academicYear: false },
    findAll: mockUserFindAll,
  },
  employeeModel: {
    name: "employee",
    primaryKeyAttribute: "employeeId",
    rawAttributes: { employeeId: {}, universityId: {}, instituteId: {}, campusId: {}, departmentId: {} },
    scopeConfig: { university: true, institute: true, academicYear: false },
    findOne: mockEmployeeFindOne,
    findAll: mockEmployeeFindAll,
  },
}));

const employeeServices = await import("../modules/hrms/services/employeeServices.js");
const employeeController = await import("../modules/hrms/controllers/employeeController.js");

function makeExcelBuffer(rows) {
  const sheet = xlsx.utils.json_to_sheet(rows);
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, "Employees");
  return xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
}

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("POST /employee/import service & controller", () => {
  let latestGeneratedCode = null;
  let nextUserId = 1000;
  let nextEmployeeId = 200;

  beforeEach(() => {
    jest.clearAllMocks();
    latestGeneratedCode = null;
    nextUserId = 1000;
    nextEmployeeId = 200;

    mockGetTenantStore.mockReturnValue({
      universityId: 1,
      campusId: 2,
      instituteId: 3,
      userId: 99,
      accessFilter: {},
    });

    mockInstituteFindByPk.mockResolvedValue({
      instituteId: 3,
      campusId: 2,
      universityId: 1,
    });

    mockDepartmentFindAll.mockResolvedValue([
      { departmentId: 10, departmentName: "Computer Science", departmentCode: "CSE" },
    ]);

    mockRoleFindAll.mockResolvedValue([
      { roleId: 5, role: "TEACHER", code: "SYS_TEACHER", scope: "INSTITUTE", universityId: 1 },
      { roleId: 6, role: "HOD", code: null, scope: "DEPARTMENT", universityId: 1 },
    ]);

    mockUserFindAll.mockResolvedValue([]);
    mockEmployeeFindAll.mockResolvedValue([]);
    mockEmployeeFindOne.mockResolvedValue(null);

    mockGetCampusCode.mockResolvedValue({ get: () => "MC01" });
    mockGetInstituteCode.mockResolvedValue({ get: () => "IOT01" });
    mockEmployeeGetPreviousEnrollNumber.mockImplementation(async () =>
      latestGeneratedCode ? { get: () => latestGeneratedCode } : null,
    );

    mockGetEmployeeCodesTypesForStudentImport.mockResolvedValue([
      {
        employeeCodeMasterId: 120,
        codeMasterType: "Gender",
        codes: [
          { employeeCodeMasterTypeId: 501, code: "Male" },
          { employeeCodeMasterTypeId: 502, code: "Female" },
        ],
      },
      {
        employeeCodeMasterId: 119,
        codeMasterType: "Designation",
        codes: [
          { employeeCodeMasterTypeId: 301, code: "Professor" },
        ],
      },
    ]);

    mockEmployeeRegister.mockImplementation(async () => {
      nextUserId += 1;
      return nextUserId;
    });
    mockAssignRoleToUser.mockResolvedValue({});
    mockUpdateUser.mockResolvedValue([1]);
    mockAdminUser.mockResolvedValue({});
    mockEmployeeMetaData.mockResolvedValue([]);

    mockEmployeeCreateWithDetails.mockImplementation(async (employeeData) => {
      nextEmployeeId += 1;
      latestGeneratedCode = employeeData.employeeCode;
      return {
        employeeId: nextEmployeeId,
        dataValues: { employeeId: nextEmployeeId },
      };
    });
  });

  it("imports valid Excel rows in proper order (user -> role -> employee with userId & code -> adminUser -> metaData)", async () => {
    const buffer = makeExcelBuffer([
      {
        employeeName: "Dr. Alice",
        employmentType: "Permanent",
        officialEmailId: "Alice@Univ.EDU",
        officialMobileNumber: "9876543210",
        Gender: "Male",
        designation: "Professor",
        department: "CSE",
        dateOfBirth: "15-05-1990",
        joiningDate: "2020-01-15",
        noticePeriod: "30",
        pPincode: "110001",
      },
      {
        employeeName: "Bob Kumar",
        employmentType: "Contract",
        personalEmail: "bob@gmail.com",
        mobileNumber: "9988776655",
        dateOfBirth: "",
        joiningDate: "",
        noticePeriod: "",
        pPincode: "",
      },
    ]);

    const excelData = readExcelFile(buffer);
    const result = await employeeServices.importEmployeeData(excelData, {
      campusId: "2",
      instituteId: "3",
      roleId: "5",
      createdBy: 99,
    });

    expect(result.success).toBe(true);
    expect(result.insertedCount).toBe(2);
    expect(result.employees).toHaveLength(2);

    // Ensure employeeRegister ran BEFORE createEmployeeWithDetails and WITHOUT employeeId
    expect(mockEmployeeRegister).toHaveBeenCalledTimes(2);
    expect(mockEmployeeRegister.mock.calls[0][0]).toEqual({
      personalEmail: "alice@univ.edu",
      mobileNumber: "9876543210",
    });
    expect(mockEmployeeRegister.mock.calls[0][1]).toEqual({
      universityId: 1,
      employeeName: "Dr. Alice",
      userId: null,
      instituteId: 3,
      roleId: null,
    });

    // Role assigned & defaultRoleId set on users
    expect(mockAssignRoleToUser).toHaveBeenCalledTimes(2);
    expect(mockAssignRoleToUser).toHaveBeenNthCalledWith(
      1,
      1001,
      5,
      [],
      { id: "mock-tx" },
    );
    expect(mockUpdateUser).toHaveBeenNthCalledWith(
      1,
      1001,
      { defaultRoleId: 5 },
      { id: "mock-tx" },
    );

    // Employee created with userId, roleId: null, awaited unique employeeCode, parsed dates & ints
    const firstEmp = mockEmployeeCreateWithDetails.mock.calls[0][0];
    const firstOffice = mockEmployeeCreateWithDetails.mock.calls[0][1];
    const firstAddress = mockEmployeeCreateWithDetails.mock.calls[0][2];

    expect(firstEmp.userId).toBe(1001);
    expect(firstEmp.roleId).toBeNull();
    expect(typeof firstEmp.employeeCode).toBe("string");
    expect(firstEmp.employeeCode).toMatch(/^MC01\/IOT01\/\d{2}\/100001$/);
    expect(firstEmp.dateOfBirth).toBe("1990-05-15");
    expect(firstEmp.departmentId).toBe(10);

    expect(firstOffice.joiningDate).toBe("2020-01-15");
    expect(firstOffice.noticePeriod).toBe(30);
    expect(firstOffice.designation).toBe(301);
    expect(firstOffice.officialEmailId).toBe("alice@univ.edu");
    expect(firstAddress.pPincode).toBe(110001);

    // Second row gets incremented code & null for blank date/int cells
    const secondEmp = mockEmployeeCreateWithDetails.mock.calls[1][0];
    const secondOffice = mockEmployeeCreateWithDetails.mock.calls[1][1];
    const secondAddress = mockEmployeeCreateWithDetails.mock.calls[1][2];

    expect(secondEmp.userId).toBe(1002);
    expect(secondEmp.employeeCode).toMatch(/^MC01\/IOT01\/\d{2}\/100002$/);
    expect(secondEmp.employeeCode).not.toBe(firstEmp.employeeCode);
    expect(secondEmp.dateOfBirth).toBeNull();
    expect(secondOffice.joiningDate).toBeNull();
    expect(secondOffice.noticePeriod).toBeNull();
    expect(secondAddress.pPincode).toBeNull();

    // user_student_employee link + Gender metadata saved
    expect(mockAdminUser).toHaveBeenNthCalledWith(
      1,
      { userId: 1001, employeeId: 201 },
      { id: "mock-tx" },
    );
    expect(mockEmployeeMetaData).toHaveBeenCalledTimes(1);
    expect(mockEmployeeMetaData).toHaveBeenCalledWith(
      [{ employeeId: 201, codes: 120, types: 501, createdBy: 99 }],
      { id: "mock-tx" },
    );
  });

  it("handles mixed 4-digit legacy employeeCode ordering without generating duplicate codes", async () => {
    latestGeneratedCode = "MC01/IOT01/26/1001";
    mockEmployeeGetPreviousEnrollNumber.mockResolvedValue({
      get: () => "MC01/IOT01/26/1001",
    });

    const buffer = makeExcelBuffer([
      { employeeName: "A", employmentType: "Permanent", officialEmailId: "a@univ.edu" },
      { employeeName: "B", employmentType: "Permanent", officialEmailId: "b@univ.edu" },
    ]);
    const excelData = readExcelFile(buffer);

    const result = await employeeServices.importEmployeeData(excelData, {
      campusId: 2,
      instituteId: 3,
      roleId: 5,
      createdBy: 99,
    });

    expect(result.employees[0].employeeCode).toBe("MC01/IOT01/26/001002");
    expect(result.employees[1].employeeCode).toBe("MC01/IOT01/26/001003");
  });

  it("rejects missing email, invalid date, invalid integer, and duplicate email with proper status codes", async () => {
    await expect(
      employeeServices.importEmployeeData(
        [{ employeeName: "NoEmail", employmentType: "Permanent" }],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      employeeServices.importEmployeeData(
        [{
          employeeName: "BadDate",
          employmentType: "Permanent",
          officialEmailId: "x@univ.edu",
          dateOfBirth: "not-a-date",
        }],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      employeeServices.importEmployeeData(
        [{
          employeeName: "BadInt",
          employmentType: "Permanent",
          officialEmailId: "y@univ.edu",
          noticePeriod: "thirty",
        }],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      employeeServices.importEmployeeData(
        [
          { employeeName: "One", employmentType: "Permanent", officialEmailId: "dup@univ.edu" },
          { employeeName: "Two", employmentType: "Permanent", officialEmailId: "DUP@univ.edu" },
        ],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    mockUserFindAll.mockResolvedValueOnce([{ email: "existing@univ.edu" }]);
    await expect(
      employeeServices.importEmployeeData(
        [{ employeeName: "Existing", employmentType: "Permanent", officialEmailId: "existing@univ.edu" }],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("controller returns 400 on missing/empty/corrupt file, 409 on duplicate, and 200 with tenant fallback", async () => {
    const resMissing = makeRes();
    await employeeController.importEmployeeData(
      { body: {}, files: {}, user: { userId: 99 } },
      resMissing,
    );
    expect(resMissing.statusCode).toBe(400);

    const resMulti = makeRes();
    await employeeController.importEmployeeData(
      { body: {}, files: { employee: [{ data: Buffer.from("") }, { data: Buffer.from("") }] }, user: { userId: 99 } },
      resMulti,
    );
    expect(resMulti.statusCode).toBe(400);

    const emptySheetBuffer = makeExcelBuffer([]);
    const resEmpty = makeRes();
    await employeeController.importEmployeeData(
      { body: { roleId: "5" }, files: { employee: { data: emptySheetBuffer } }, user: { userId: 99 } },
      resEmpty,
    );
    expect(resEmpty.statusCode).toBe(400);

    const dupBuffer = makeExcelBuffer([
      { employeeName: "One", employmentType: "Permanent", officialEmailId: "dup@univ.edu" },
      { employeeName: "Two", employmentType: "Permanent", officialEmailId: "dup@univ.edu" },
    ]);
    const resDup = makeRes();
    await employeeController.importEmployeeData(
      { body: { roleId: "5" }, files: { employee: { data: dupBuffer } }, user: { userId: 99 } },
      resDup,
    );
    expect(resDup.statusCode).toBe(409);

    const okBuffer = makeExcelBuffer([
      { employeeName: "Valid User", employmentType: "Permanent", officialEmailId: "valid@univ.edu" },
    ]);
    const resOk = makeRes();
    await employeeController.importEmployeeData(
      { body: { roleId: "5" }, files: { employee: { data: okBuffer } }, user: { userId: 99 } },
      resOk,
    );
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body.insertedCount).toBe(1);
    expect(resOk.body.message).toBe("All employees imported successfully");
  });

  it("skips trailing blank rows, rejects invalid designation/tenant mismatch, and assigns DEPARTMENT role scope", async () => {
    const resultDept = await employeeServices.importEmployeeData(
      [
        {
          employeeName: "HOD User",
          employmentType: "Permanent",
          officialEmailId: "hod@univ.edu",
          department: "Computer Science",
          designation: "Professor",
        },
        {
          employeeName: "   ",
          employmentType: "",
          officialEmailId: "",
        },
      ],
      { campusId: 2, instituteId: 3, roleId: 6, createdBy: 99 },
    );

    expect(resultDept.insertedCount).toBe(1);
    expect(mockAssignRoleToUser).toHaveBeenCalledWith(
      1001,
      6,
      [10],
      { id: "mock-tx" },
    );

    await expect(
      employeeServices.importEmployeeData(
        [{ employeeName: "Blank", employmentType: "", officialEmailId: "" }],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      employeeServices.importEmployeeData(
        [{
          employeeName: "BadDesig",
          employmentType: "Permanent",
          officialEmailId: "desig@univ.edu",
          designation: "NonExistentTitle",
        }],
        { campusId: 2, instituteId: 3, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      employeeServices.importEmployeeData(
        [{ employeeName: "Mismatch", employmentType: "Permanent", officialEmailId: "m@univ.edu" }],
        { campusId: 2, instituteId: 999, roleId: 5, createdBy: 99 },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("supports role names, duplicate form-data arrays, and 'null' strings with per-row fallback", async () => {
    const byName = await employeeServices.importEmployeeData(
      [{ employeeName: "NameRole", employmentType: "Permanent", officialEmailId: "nr@univ.edu" }],
      { campusId: ["2", "2"], instituteId: "3", roleId: "Teacher", createdBy: 99 },
    );
    expect(byName.insertedCount).toBe(1);
    expect(mockAssignRoleToUser).toHaveBeenCalledWith(1001, 5, [], { id: "mock-tx" });

    const fromRow = await employeeServices.importEmployeeData(
      [{ employeeName: "RowRole", employmentType: "Permanent", officialEmailId: "rr@univ.edu", role: "HOD", department: "CSE" }],
      { campusId: 2, instituteId: 3, roleId: "null", createdBy: 99 },
    );
    expect(fromRow.insertedCount).toBe(1);
    expect(mockAssignRoleToUser).toHaveBeenLastCalledWith(1002, 6, [10], { id: "mock-tx" });

    await expect(
      employeeServices.importEmployeeData(
        [{ employeeName: "BadRole", employmentType: "Permanent", officialEmailId: "br@univ.edu" }],
        { campusId: 2, instituteId: 3, roleId: "0", createdBy: 99 },
      ),
    ).rejects.toThrow(/Invalid roleId "0"/);
  });
});
