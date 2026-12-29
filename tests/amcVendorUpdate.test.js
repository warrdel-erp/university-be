import { jest } from "@jest/globals";

const mockAmcVendorModel = {
  name: "amc_vendor",
  primaryKeyAttribute: "amcVendorId",
  rawAttributes: {
    amcVendorId: {},
    universityId: {},
    instituteId: {},
    vendorName: {},
    vendorCode: {},
    contactPerson: {},
    phone: {},
    email: {},
    gstNumber: {},
    assetCategoryId: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  findOne: jest.fn(),
  update: jest.fn(),
};

const mockAmcVendorAddressModel = {
  name: "amc_vendor_address",
  primaryKeyAttribute: "amcVendorAddressId",
  rawAttributes: {
    amcVendorAddressId: {},
    amcVendorId: {},
    addressLine: {},
    city: {},
    state: {},
    country: {},
    pincode: {},
  },
  findOne: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
};

const mockAssetCategoryModel = {
  name: "asset_category",
  primaryKeyAttribute: "assetCategoryId",
  rawAttributes: {
    assetCategoryId: {},
    universityId: {},
    instituteId: {},
    name: {},
    codePrefix: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  findOne: jest.fn(),
};

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    transaction: jest.fn(async (fn) => fn({})),
    where: jest.fn((col, val) => ({ col, val })),
    fn: jest.fn((name, arg) => ({ name, arg })),
    col: jest.fn((name) => ({ col: name })),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  amcVendorModel: mockAmcVendorModel,
  amcVendorAddressModel: mockAmcVendorAddressModel,
  assetCategoryModel: mockAssetCategoryModel,
  assetModel: {},
  classRoomModel: {},
  floorModel: {},
  buildingModel: {},
  assetInventoryItemModel: {},
  assetReturnTransactionModel: {},
}));

jest.unstable_mockModule("../modules/asset-management/repository/amcServiceTicketRepository.js", () => ({
  findAssetIdsIssuedToMember: jest.fn(async () => []),
}));

jest.unstable_mockModule("../modules/asset-management/repository/assetIssueRepository.js", () => ({
  resolveIssueMemberFromUserId: jest.fn(async () => null),
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: {} })),
}));

const services = await import("../modules/asset-management/services/amcVendorServices.js");
const { requestContext } = await import("../utility/requestContext.js");

function runInTenantContext(fn) {
  return requestContext.run({ userId: 860, universityId: 7, instituteId: 15 }, fn);
}

function makeVendorRow(overrides = {}) {
  return {
    amcVendorId: 4,
    vendorName: "Happy & Harry Company",
    vendorCode: "LDBHAPP26",
    contactPerson: "Happy Singh",
    phone: "8696606486",
    email: "happyscompany@gmail.com",
    gstNumber: null,
    assetCategoryId: 42,
    instituteId: 15,
    vendorCategory: { assetCategoryId: 42, name: "Land & Buildings", codePrefix: "LDB" },
    vendorAddress: {
      amcVendorAddressId: 3,
      addressLine: "723",
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
      pincode: "302020",
    },
    ...overrides,
  };
}

describe("amcVendorServices.updateAmcVendor", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("succeeds when amc_vendor columns are unchanged (Sequelize returns [0]) and updates address", async () => {
    const initialRow = makeVendorRow();
    const updatedRow = makeVendorRow({
      vendorAddress: {
        amcVendorAddressId: 3,
        addressLine: "724",
        city: "Jaipur",
        state: "Rajasthan",
        country: "India",
        pincode: "302021",
      },
    });

    mockAmcVendorModel.findOne
      .mockResolvedValueOnce(initialRow) // initial existence check
      .mockResolvedValueOnce(null) // assertVendorNameAvailable (excludeAmcVendorId)
      .mockResolvedValueOnce({ amcVendorId: 4 }) // assertScopedVendor inside upsertAmcVendorAddress
      .mockResolvedValueOnce(updatedRow); // final fetch

    mockAssetCategoryModel.findOne.mockResolvedValueOnce({
      assetCategoryId: 42,
      name: "Land & Buildings",
      codePrefix: "LDB",
    });

    mockAmcVendorModel.update.mockResolvedValueOnce([0]);
    mockAmcVendorAddressModel.findOne.mockResolvedValueOnce({ amcVendorAddressId: 3 });
    mockAmcVendorAddressModel.update.mockResolvedValueOnce([1]);

    const result = await runInTenantContext(() =>
      services.updateAmcVendor(4, {
        amcVendorId: 4,
        vendorName: "Happy & Harry Company",
        assetCategoryId: 42,
        contactPerson: "Happy Singh",
        phone: "8696606486",
        email: "happyscompany@gmail.com",
        address: {
          addressLine: "724",
          city: "Jaipur",
          state: "Rajasthan",
          country: "India",
          pincode: "302021",
        },
      })
    );

    expect(mockAmcVendorModel.update).toHaveBeenCalledTimes(1);
    expect(mockAmcVendorAddressModel.update).toHaveBeenCalledTimes(1);
    expect(result.address.addressLine).toBe("724");
    expect(result.address.pincode).toBe("302021");
  });

  test("throws 404 when AMC vendor does not exist or is outside institute scope", async () => {
    mockAmcVendorModel.findOne.mockResolvedValueOnce(null);

    await expect(
      runInTenantContext(() =>
        services.updateAmcVendor(999, { amcVendorId: 999, contactPerson: "Someone" })
      )
    ).rejects.toMatchObject({
      message: "Failed to update AMC vendor: AMC vendor not found or not in your institute",
      statusCode: 404,
    });

    expect(mockAmcVendorModel.update).not.toHaveBeenCalled();
  });

  test("throws 409 when updating to a duplicate vendorName in the same institute", async () => {
    mockAmcVendorModel.findOne
      .mockResolvedValueOnce(makeVendorRow())
      .mockResolvedValueOnce({ amcVendorId: 5, vendorName: "Softtech PVT Limited" });

    await expect(
      runInTenantContext(() =>
        services.updateAmcVendor(4, { amcVendorId: 4, vendorName: "Softtech PVT Limited" })
      )
    ).rejects.toMatchObject({
      message:
        'Failed to update AMC vendor: Vendor name "Softtech PVT Limited" already exists in your institute',
      statusCode: 409,
    });

    expect(mockAmcVendorModel.update).not.toHaveBeenCalled();
  });
});
