import { jest } from "@jest/globals";

const mockBulkUploadRepo = {
  findLibraryCreationById: jest.fn(),
  findLibraryCategoriesForBulkUpload: jest.fn(),
  findAllSubjectsForBulkUpload: jest.fn(),
  findExistingAccessionNumbersInList: jest.fn(),
  findExistingBookKeysByLibraryId: jest.fn(),
  bulkInsertLibraryBooks: jest.fn(),
  bulkInsertLibraryBookInventory: jest.fn(),
  getSubjectsByIds: jest.fn(),
  getCategoriesByIds: jest.fn(),
  replaceBookSubjectMappings: jest.fn(),
  replaceBookCategoryMappings: jest.fn(),
  getCategoryIdByName: jest.fn(),
  getSubjectIdByName: jest.fn(),
};

const mockStructureRepo = {
  findLibraryStructureByLibraryCreationId: jest.fn(),
  getAisleIdByName: jest.fn(),
  getRackIdByName: jest.fn(),
  getRowIdByName: jest.fn(),
};

const mockCreationRepo = {
  findEmployeeIdByUserId: jest.fn(),
};

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    transaction: jest.fn(async (fn) => fn({})),
    where: jest.fn(),
    fn: jest.fn(),
    col: jest.fn(),
  },
}));

jest.unstable_mockModule(
  "../modules/library/repository/libraryBookBulkUploadRepository.js",
  () => mockBulkUploadRepo,
);

jest.unstable_mockModule(
  "../modules/library/repository/libraryStructureRepository.js",
  () => mockStructureRepo,
);

jest.unstable_mockModule(
  "../modules/library/repository/libraryCreationRepository.js",
  () => mockCreationRepo,
);

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: {} })),
}));

const { importLibraryBooksFromExcel, bulkUploadLibraryBooks } = await import(
  "../modules/library/services/libraryBookBulkUploadServices.js"
);

function buildMockStructureTree() {
  return [
    {
      libraryFloorId: 1,
      libraryCreationId: 1,
      name: "Ground Floor",
      aisles: [
        {
          libraryAisleId: 10,
          libraryFloorId: 1,
          name: "1",
          racks: [
            {
              libraryRackId: 100,
              libraryAisleId: 10,
              name: "1",
              rows: [
                { libraryRowId: 1000, libraryRackId: 100, name: "1" },
                { libraryRowId: 1001, libraryRackId: 100, name: "2" },
              ],
            },
          ],
        },
        {
          libraryAisleId: 11,
          libraryFloorId: 1,
          name: "2",
          racks: [
            {
              libraryRackId: 101,
              libraryAisleId: 11,
              name: "1",
              rows: [
                { libraryRowId: 1002, libraryRackId: 101, name: "1" },
              ],
            },
          ],
        },
      ],
    },
  ];
}

describe("libraryBookBulkUploadServices - itemType, illustrations, status & location validation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBulkUploadRepo.findLibraryCreationById.mockResolvedValue({
      libraryCreationId: 1,
      instituteId: 12,
    });
    mockBulkUploadRepo.findLibraryCategoriesForBulkUpload.mockResolvedValue([]);
    mockBulkUploadRepo.findAllSubjectsForBulkUpload.mockResolvedValue([]);
    mockBulkUploadRepo.findExistingAccessionNumbersInList.mockResolvedValue([]);
    mockBulkUploadRepo.findExistingBookKeysByLibraryId.mockResolvedValue([]);
    mockBulkUploadRepo.bulkInsertLibraryBooks.mockImplementation(async (books) =>
      books.map((book, idx) => ({ ...book, libraryBookId: idx + 500 })),
    );
    mockBulkUploadRepo.bulkInsertLibraryBookInventory.mockResolvedValue([]);
    mockStructureRepo.findLibraryStructureByLibraryCreationId.mockResolvedValue(
      buildMockStructureTree(),
    );
  });

  test("normalizes case-insensitive itemType, Yes/No illustrations, and case-insensitive status before saving", async () => {
    const excelRows = [
      {
        title: "Fundamentals of Physics",
        isbn: "9781119773516",
        itemType: "Print",
        illustrations: "Yes",
        accessionNumber: "ACC-0001",
        status: "Available",
        aisle: "1",
        rack: "1",
        row: "1",
      },
      {
        title: "Organic Chemistry",
        isbn: "9781319326295",
        itemType: "xerox",
        illustrations: "No",
        accessionNumber: "ACC-0002",
        status: "ISSUED",
        aisle: "2",
        rack: "1",
        row: "1",
      },
      {
        title: "Calculus",
        isbn: "9780357113516",
        itemType: "  DIGITAL  ",
        illustrations: "  YES ",
        accessionNumber: "ACC-0003",
        status: " available ",
        aisle: "1",
        rack: "1",
        row: "2",
      },
    ];

    const result = await importLibraryBooksFromExcel(excelRows, 46, 46, 1, {});

    expect(result).toEqual({
      status: "success",
      importedRows: 3,
      uniqueBooks: 3,
    });

    const insertedBooks = mockBulkUploadRepo.bulkInsertLibraryBooks.mock.calls[0][0];
    expect(insertedBooks.map((b) => [b.itemType, b.illustrations])).toEqual([
      ["print", true],
      ["Xerox", false],
      ["Digital", true],
    ]);

    const insertedInventory = mockBulkUploadRepo.bulkInsertLibraryBookInventory.mock.calls[0][0];
    expect(insertedInventory.map((inv) => ({
      accessionNumber: inv.accessionNumber,
      status: inv.status,
      libraryAisleId: inv.libraryAisleId,
      libraryRackId: inv.libraryRackId,
      libraryRowId: inv.libraryRowId,
    }))).toEqual([
      {
        accessionNumber: "ACC-0001",
        status: "available",
        libraryAisleId: 10,
        libraryRackId: 100,
        libraryRowId: 1000,
      },
      {
        accessionNumber: "ACC-0002",
        status: "issued",
        libraryAisleId: 11,
        libraryRackId: 101,
        libraryRowId: 1002,
      },
      {
        accessionNumber: "ACC-0003",
        status: "available",
        libraryAisleId: 10,
        libraryRackId: 100,
        libraryRowId: 1001,
      },
    ]);
  });

  test("rejects invalid itemType, illustrations, and status with row-level errors before DB write", async () => {
    const excelRows = [
      {
        title: "Book A",
        itemType: "Hardcover",
        illustrations: "Maybe",
        accessionNumber: "ACC-0010",
        status: "Damaged",
      },
    ];

    const result = await importLibraryBooksFromExcel(excelRows, 46, 46, 1, {});

    expect(result.status).toBe("error");
    expect(result.totalErrors).toBe(3);
    expect(result.message).toBe("Validation failed: 3 error(s) found");
    expect(result.rowErrors).toEqual(
      expect.arrayContaining([
        "Row 2: illustrations must be true/false, yes/no, or 1/0",
        "Row 2: itemType must be print, Xerox or Digital",
        "Row 2: status must be available or issued",
      ]),
    );
    expect(mockBulkUploadRepo.bulkInsertLibraryBooks).not.toHaveBeenCalled();
    expect(mockBulkUploadRepo.bulkInsertLibraryBookInventory).not.toHaveBeenCalled();
  });

  test("returns clear row-level error with available names when Excel aisle/rack/row does not exist in library", async () => {
    const excelRows = [
      {
        title: "Fundamentals of Physics",
        itemType: "Print",
        illustrations: "Yes",
        accessionNumber: "ACC-0001",
        status: "Available",
        aisle: "Aisle-1",
        rack: "Rack-1",
        row: "Row-1",
      },
      {
        title: "Organic Chemistry",
        itemType: "Print",
        illustrations: "Yes",
        accessionNumber: "ACC-0002",
        status: "Available",
        aisle: "1",
        rack: "Rack-9",
        row: "Row-1",
      },
      {
        title: "Calculus",
        itemType: "Print",
        illustrations: "Yes",
        accessionNumber: "ACC-0003",
        status: "Available",
        aisle: "1",
        rack: "1",
        row: "Row-99",
      },
    ];

    const result = await importLibraryBooksFromExcel(excelRows, 46, 46, 1, {});

    expect(result.status).toBe("error");
    expect(result.totalErrors).toBe(3);
    expect(result.message).toBe("Validation failed: 3 error(s) found");
    expect(result.rowErrors).toEqual([
      "Row 2: Aisle 'Aisle-1' not found in this library (available aisles: 1, 2)",
      "Row 3: Rack 'Rack-9' not found in aisle '1' (available racks: 1)",
      "Row 4: Row 'Row-99' not found in rack '1' of aisle '1' (available rows: 1, 2)",
    ]);
    expect(mockBulkUploadRepo.bulkInsertLibraryBooks).not.toHaveBeenCalled();
    expect(mockBulkUploadRepo.bulkInsertLibraryBookInventory).not.toHaveBeenCalled();
  });

  test("preserves numeric location IDs and rejects location IDs belonging to wrong parent or library", async () => {
    const validRows = [
      {
        title: "Numeric Location Book",
        itemType: "Print",
        illustrations: "Yes",
        accessionNumber: "ACC-0050",
        status: "Available",
        libraryAisleId: 11,
        libraryRackId: 101,
        libraryRowId: 1002,
      },
    ];

    const validResult = await importLibraryBooksFromExcel(validRows, 46, 46, 1, {});
    expect(validResult).toEqual({
      status: "success",
      importedRows: 1,
      uniqueBooks: 1,
    });

    const insertedInventory = mockBulkUploadRepo.bulkInsertLibraryBookInventory.mock.calls[0][0];
    expect(insertedInventory[0]).toMatchObject({
      libraryAisleId: 11,
      libraryRackId: 101,
      libraryRowId: 1002,
    });

    const mismatchedRows = [
      {
        title: "Wrong Parent IDs",
        itemType: "Print",
        illustrations: "No",
        accessionNumber: "ACC-0051",
        status: "Available",
        libraryAisleId: 10,
        libraryRackId: 101,
        libraryRowId: 9999,
      },
    ];

    const mismatchResult = await importLibraryBooksFromExcel(mismatchedRows, 46, 46, 1, {});
    expect(mismatchResult.status).toBe("error");
    expect(mismatchResult.totalErrors).toBe(2);
    expect(mismatchResult.message).toBe("Validation failed: 2 error(s) found");
    expect(mismatchResult.rowErrors).toEqual([
      "Row 2: libraryRackId 101 does not belong to aisle '1'",
      "Row 2: libraryRowId 9999 not found in library 1",
    ]);
  });

  test("caps rowErrors at 50 with remaining count and propagates structured details from bulkUploadLibraryBooks", async () => {
    const excelRows = Array.from({ length: 55 }, (_, index) => ({
      title: `Book ${index + 1}`,
      itemType: "Print",
      illustrations: "Yes",
      accessionNumber: `ACC-${String(index + 1).padStart(4, "0")}`,
      status: "Available",
      aisle: "MissingAisle",
    }));

    const result = await importLibraryBooksFromExcel(excelRows, 46, 46, 1, {});
    expect(result.status).toBe("error");
    expect(result.totalErrors).toBe(55);
    expect(result.message).toBe("Validation failed: 55 error(s) found");
    expect(result.rowErrors).toHaveLength(51);
    expect(result.rowErrors[0]).toContain("Row 2: Aisle 'MissingAisle' not found");
    expect(result.rowErrors[49]).toContain("Row 51: Aisle 'MissingAisle' not found");
    expect(result.rowErrors[50]).toBe("... and 5 more error(s)");

    const csvContent = [
      "title,itemType,illustrations,accessionNumber,status,aisle",
      "Book One,Print,Yes,ACC-9001,Available,MissingAisle",
    ].join("\n");
    const uploadFile = {
      originalname: "books.csv",
      buffer: Buffer.from(csvContent, "utf8"),
    };

    await expect(
      bulkUploadLibraryBooks(uploadFile, { userId: 46 }, { libraryCreationId: 1 }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Row 2: Aisle 'MissingAisle' not found in this library (available aisles: 1, 2)",
      details: {
        totalErrors: 1,
        rowErrors: [
          "Row 2: Aisle 'MissingAisle' not found in this library (available aisles: 1, 2)",
        ],
      },
    });
  });
});
