import { jest } from "@jest/globals";

const feeTypeCategoriesStore = [];
let nextFeeTypeCategoryId = 1;

const mockFeeTypeCategoryModel = {
  name: "fee_type_category",
  primaryKeyAttribute: "feeTypeCategoryId",
  rawAttributes: {
    universityId: {},
    feeTypeCategoryId: {},
    name: {},
    description: {},
  },
  scopeConfig: { university: true, institute: false, academicYear: false },
  findAll: jest.fn(async ({ where } = {}) => {
    return feeTypeCategoriesStore
      .filter((row) => !where || where.universityId === undefined || row.universityId === where.universityId)
      .map((row) => ({ ...row }));
  }),
  bulkCreate: jest.fn(async (rows) => {
    const created = rows.map((row) => {
      const record = {
        feeTypeCategoryId: nextFeeTypeCategoryId++,
        ...row,
      };
      feeTypeCategoriesStore.push(record);
      return { ...record };
    });
    return created;
  }),
};

const mockTx = { id: "tx-setup" };

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn(mockTx)),
    query: jest.fn(),
    fn: jest.fn(),
    col: jest.fn(),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  feeTypeCategoryModel: mockFeeTypeCategoryModel,
  universityModel: {
    create: jest.fn(async (data) => ({ universityId: 77, ...data })),
  },
  subjectComponentModel: {
    findOrCreate: jest.fn(async () => [{}, true]),
  },
  curriculumCategoryModel: {
    findOrCreate: jest.fn(async () => [{}, true]),
  },
  userModel: {
    create: jest.fn(async (data) => {
      const userObj = {
        userId: 501,
        ...data,
        update: jest.fn(async (patch) => Object.assign(userObj, patch)),
        toJSON: jest.fn(() => ({ ...userObj })),
      };
      return userObj;
    }),
  },
  campusModel: {
    create: jest.fn(async (data) => ({ campusId: 301, ...data })),
  },
  instituteModel: {
    create: jest.fn(async (data) => ({ instituteId: 401, ...data })),
  },
  acedmicYearModel: {
    create: jest.fn(async (data) => ({ academicYearId: 601, ...data })),
  },
  roleModel: {
    findOne: jest.fn(async () => null),
    create: jest.fn(async (data) => ({ roleId: 801, ...data })),
  },
  rolePermissionsModel: {
    destroy: jest.fn(async () => 0),
    bulkCreate: jest.fn(async () => []),
  },
}));

jest.unstable_mockModule("../modules/organization/repository/departmentRepository.js", () => ({
  createDefaultDepartmentsForInstitute: jest.fn(async () => []),
}));

jest.unstable_mockModule("../modules/asset-management/repository/assetCategoryRepository.js", () => ({
  createDefaultAssetCategoriesForInstitute: jest.fn(async () => []),
}));

jest.unstable_mockModule("../modules/iam/repository/userRepository.js", () => ({
  findEmailByEmail: jest.fn(async () => null),
  register: jest.fn(),
  adminUser: jest.fn(),
  adminRegisterStudentAndEmployee: jest.fn(),
  getAdminRegisterStudent: jest.fn(),
  getAdminRegisterEmployee: jest.fn(),
  getUserByEmail: jest.fn(),
  getUserByUserId: jest.fn(),
  updateUser: jest.fn(),
  getAllUsers: jest.fn(),
  getMyDetails: jest.fn(),
}));

jest.unstable_mockModule("../modules/iam/repository/userRoleRepository.js", () => ({
  checkUserRoleExists: jest.fn(),
  addUserRole: jest.fn(),
  removeUserRole: jest.fn(),
  getUserRoles: jest.fn(),
}));

jest.unstable_mockModule("../modules/academics/repository/courseRepository.js", () => ({
  getStudentBySectionId: jest.fn(),
  getCourseByCourseId: jest.fn(),
  getEmployeeByuserId: jest.fn(),
}));

jest.unstable_mockModule("../modules/iam/repository/roleRepository.js", () => ({
  getSingleRoleDetails: jest.fn(),
}));

jest.unstable_mockModule("../modules/iam/repository/userRolePermissionRepository.js", () => ({
  getEmployeeRolePermissionByUserId: jest.fn(),
}));

jest.unstable_mockModule("../modules/iam/services/userRoleService.js", () => ({
  assignRoleToUser: jest.fn(async () => true),
}));

jest.unstable_mockModule("../utility/sendEmail.js", () => ({
  default: jest.fn(),
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: mockTx })),
}));

const {
  DEFAULT_FEE_TYPE_CATEGORIES,
  createDefaultFeeTypeCategoriesForUniversity,
} = await import("../modules/finance/repository/feeTypeCategoryRepository.js");
const { initialSetup } = await import("../modules/iam/services/userServices.js");

describe("fee_type_categories default seeding on university setup", () => {
  beforeEach(() => {
    feeTypeCategoriesStore.length = 0;
    nextFeeTypeCategoryId = 1;
    jest.clearAllMocks();
  });

  test("createDefaultFeeTypeCategoriesForUniversity returns [] when universityId is missing", async () => {
    const res = await createDefaultFeeTypeCategoriesForUniversity(null, mockTx);
    expect(res).toEqual([]);
    expect(mockFeeTypeCategoryModel.findAll).not.toHaveBeenCalled();
    expect(mockFeeTypeCategoryModel.bulkCreate).not.toHaveBeenCalled();
  });

  test("createDefaultFeeTypeCategoriesForUniversity seeds 10 categories idempotently", async () => {
    feeTypeCategoriesStore.push({
      feeTypeCategoryId: 99,
      universityId: 10,
      name: "  tuition fee  ",
      description: "Custom existing",
    });

    const created = await createDefaultFeeTypeCategoriesForUniversity(10, mockTx);

    expect(mockFeeTypeCategoryModel.findAll).toHaveBeenCalledWith({
      where: { universityId: 10 },
      attributes: ["name"],
      transaction: mockTx,
    });
    expect(created).toHaveLength(DEFAULT_FEE_TYPE_CATEGORIES.length - 1);
    expect(created.every((r) => r.universityId === 10)).toBe(true);
    expect(created.some((r) => r.name === "Tuition Fee")).toBe(false);

    const secondRun = await createDefaultFeeTypeCategoriesForUniversity(10, mockTx);
    expect(secondRun).toEqual([]);
  });

  test("initialSetup automatically creates all 10 default fee_type_categories for the new university", async () => {
    const result = await initialSetup({
      universityName: "Test Setup University",
      email: "setup@test.edu",
      password: "Password@123",
    });

    expect(result.success).toBe(true);
    expect(result.data.university.universityId).toBe(77);

    const universityCategories = feeTypeCategoriesStore.filter((c) => c.universityId === 77);
    expect(universityCategories).toHaveLength(10);
    expect(universityCategories.map((c) => c.name)).toEqual(
      DEFAULT_FEE_TYPE_CATEGORIES.map((c) => c.name)
    );
    expect(mockFeeTypeCategoryModel.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ name: "Tuition Fee", universityId: 77 }),
      ]),
      { transaction: mockTx }
    );
  });

  test("initialSetup seeds CLIENT_ADMIN, TEACHER, LIBRARIAN, ACCOUNTANT, and COE system roles", async () => {
    const { roleModel } = await import("../models/index.js");

    await initialSetup({
      universityName: "Test Roles University",
      email: "roles-setup@test.edu",
      password: "Password@123",
    });

    const createdCodes = roleModel.create.mock.calls.map(([payload]) => payload.code);
    expect(createdCodes).toEqual([
      "SYS_CLIENT_ADMIN",
      "SYS_TEACHER",
      "SYS_LIBRARIAN",
      "SYS_ACCOUNTANT",
      "SYS_COE",
    ]);
  });
});
