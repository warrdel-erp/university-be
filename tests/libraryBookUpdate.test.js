import { jest } from "@jest/globals";

const mockLibraryBookModel = {
  name: "library_book",
  primaryKeyAttribute: "libraryBookId",
  rawAttributes: {
    libraryBookId: {},
    libraryCreationId: {},
    universityId: {},
    instituteId: {},
    title: {},
    updatedBy: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  findOne: jest.fn(),
  update: jest.fn(),
};

const mockLibraryBookInventoryModel = {
  name: "library_book_inventory",
  primaryKeyAttribute: "inventoryId",
  rawAttributes: {
    inventoryId: {},
    libraryBookId: {},
    billDate: {},
    updatedBy: {},
  },
  scopeConfig: { university: false, institute: false, academicYear: false },
  findOne: jest.fn(),
  update: jest.fn(),
};

const mockLibraryCreationModel = {
  name: "library_creation",
  primaryKeyAttribute: "libraryCreationId",
  rawAttributes: {
    libraryCreationId: {},
    universityId: {},
    instituteId: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  findOne: jest.fn(),
};

const mockMappingModel = {
  findAll: jest.fn(async () => []),
  destroy: jest.fn(async () => 0),
  bulkCreate: jest.fn(async () => []),
};

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn({})),
    query: jest.fn(),
    where: jest.fn(),
    fn: jest.fn(),
    col: jest.fn(),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  libraryBookModel: mockLibraryBookModel,
  libraryBookInventoryModel: mockLibraryBookInventoryModel,
  libraryCreationModel: mockLibraryCreationModel,
  libraryBookCategoryMappingModel: mockMappingModel,
  libraryBookSubjectMappingModel: mockMappingModel,
  libraryCategoryModel: {},
  subjectModel: {},
  libraryAisleModel: {},
  libraryRackModel: {},
  libraryRowModel: {},
  studentModel: {},
  employeeModel: {},
  userModel: {},
  instituteModel: {},
  campusModel: {},
  libraryFloorModel: {},
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: {} })),
}));

const repo = await import("../modules/library/repository/libraryCreationRepository.js");
const services = await import("../modules/library/services/libraryCreationServices.js");
const { requestContext } = await import("../utility/requestContext.js");

function runInTenantContext(fn) {
  return requestContext.run({ userId: 46, universityId: 4, instituteId: 12 }, fn);
}

describe("libraryCreationRepository & services - no-op update handling", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("updateBook does not throw when book exists and Sequelize returns [0] (no column changes)", async () => {
    mockLibraryBookModel.findOne.mockResolvedValueOnce({
      libraryBookId: 11316,
      libraryCreationId: 1,
    });
    mockLibraryBookModel.update.mockResolvedValueOnce([0]);

    const result = await runInTenantContext(() =>
      repo.updateBook(11316, { title: "Same Title", updatedBy: 46 }, {}),
    );

    expect(result).toEqual([0]);
    expect(mockLibraryBookModel.update).toHaveBeenCalledTimes(1);
  });

  test("updateBook still throws when scoped book is not found", async () => {
    mockLibraryBookModel.findOne.mockResolvedValueOnce(null);

    await expect(
      runInTenantContext(() => repo.updateBook(99999, { title: "X" }, {})),
    ).rejects.toThrow("Failed to update book. No book found with ID 99999");

    expect(mockLibraryBookModel.update).not.toHaveBeenCalled();
  });

  test("updateInventory does not throw when copy exists and Sequelize returns [0] (no column changes)", async () => {
    mockLibraryBookInventoryModel.findOne.mockResolvedValueOnce({
      inventoryId: 40356,
      libraryBookId: 11316,
    });
    mockLibraryBookInventoryModel.update.mockResolvedValueOnce([0]);

    const result = await runInTenantContext(() =>
      repo.updateInventory(40356, { billDate: "2026-12-09", updatedBy: 46 }, {}),
    );

    expect(result).toEqual([0]);
    expect(mockLibraryBookInventoryModel.update).toHaveBeenCalledTimes(1);
  });

  test("updateInventory still throws when scoped copy is not found", async () => {
    mockLibraryBookInventoryModel.findOne.mockResolvedValueOnce(null);

    await expect(
      runInTenantContext(() => repo.updateInventory(99999, { billDate: "2026-12-09" }, {})),
    ).rejects.toThrow("Failed to update inventory. No inventory copy found with ID 99999");

    expect(mockLibraryBookInventoryModel.update).not.toHaveBeenCalled();
  });

  test("updateBookWithInventory succeeds when only inventory changes and book update returns [0]", async () => {
    const bookRecord = {
      libraryBookId: 11316,
      libraryCreationId: 1,
      title: "ANDC 67TH YEAR",
      categoryMappings: [],
      subjectMappings: [],
      inventoryCopies: [
        {
          inventoryId: 40356,
          libraryBookId: 11316,
          billDate: "2026-12-09",
        },
      ],
      get: () => ({
        libraryBookId: 11316,
        libraryCreationId: 1,
        title: "ANDC 67TH YEAR",
        categoryMappings: [],
        subjectMappings: [],
        inventoryCopies: [
          {
            inventoryId: 40356,
            libraryBookId: 11316,
            billDate: "2026-12-09",
          },
        ],
      }),
    };

    mockLibraryBookModel.findOne.mockResolvedValue(bookRecord);
    mockLibraryCreationModel.findOne.mockResolvedValue({
      libraryCreationId: 1,
      instituteId: 12,
    });
    mockLibraryBookModel.update.mockResolvedValueOnce([0]);
    mockLibraryBookInventoryModel.findOne.mockResolvedValueOnce({
      inventoryId: 40356,
      libraryBookId: 11316,
    });
    mockLibraryBookInventoryModel.update.mockResolvedValueOnce([1]);

    const response = await runInTenantContext(() =>
      services.updateBookWithInventory(
        {
          book: {
            libraryBookId: 11316,
            libraryCreationId: 1,
            title: "ANDC 67TH YEAR",
            subjectId: [],
            categoryId: [],
          },
          inventory: [
            {
              inventoryId: 40356,
              accessionNumber: "6505",
              billDate: "2026-12-09",
            },
          ],
        },
        { userId: 46 },
      ),
    );

    expect(response.inventory).toEqual([
      { action: "updated", inventoryId: 40356, result: [1] },
    ]);
    expect(response.book.libraryBookId).toBe(11316);
    expect(response.book.inventoryCopies[0].billDate).toBe("2026-12-09");
  });

  test("updateBookWithInventory succeeds when only book changes and inventory update returns [0]", async () => {
    const bookRecord = {
      libraryBookId: 11316,
      libraryCreationId: 1,
      title: "UPDATED TITLE",
      categoryMappings: [],
      subjectMappings: [],
      inventoryCopies: [
        {
          inventoryId: 40356,
          libraryBookId: 11316,
          billDate: "2026-12-10",
        },
      ],
      get: () => ({
        libraryBookId: 11316,
        libraryCreationId: 1,
        title: "UPDATED TITLE",
        categoryMappings: [],
        subjectMappings: [],
        inventoryCopies: [
          {
            inventoryId: 40356,
            libraryBookId: 11316,
            billDate: "2026-12-10",
          },
        ],
      }),
    };

    mockLibraryBookModel.findOne
      .mockResolvedValueOnce({ libraryBookId: 11316, libraryCreationId: 1 })
      .mockResolvedValueOnce({ libraryBookId: 11316, libraryCreationId: 1 })
      .mockResolvedValueOnce(bookRecord);
    mockLibraryBookModel.update.mockResolvedValueOnce([1]);
    mockLibraryBookInventoryModel.findOne.mockResolvedValueOnce({
      inventoryId: 40356,
      libraryBookId: 11316,
    });
    mockLibraryBookInventoryModel.update.mockResolvedValueOnce([0]);

    const response = await runInTenantContext(() =>
      services.updateBookWithInventory(
        {
          book: {
            libraryBookId: 11316,
            libraryCreationId: 1,
            title: "UPDATED TITLE",
          },
          inventory: [
            {
              inventoryId: 40356,
              accessionNumber: "6505",
              billDate: "2026-12-10",
            },
          ],
        },
        { userId: 46 },
      ),
    );

    expect(response.inventory).toEqual([
      { action: "updated", inventoryId: 40356, result: [0] },
    ]);
    expect(response.book.title).toBe("UPDATED TITLE");
  });
});
