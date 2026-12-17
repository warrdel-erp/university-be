import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const mockGetSectionStudentMappingRepo = jest.fn();
const mockBuildClassStudentMapperCreatePayload = jest.fn();
const mockSectionStudentMappingRepo = jest.fn();
const mockUpdateStudentDetails = jest.fn();
const mockFindClassSectionTermById = jest.fn();
const mockCreateHistory = jest.fn();

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_event, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 7 };
    next();
  },
}));

await jest.unstable_mockModule("../middleware/checkAccess.js", () => ({
  checkAccess: () => (_req, _res, next) => next(),
}));

await jest.unstable_mockModule(
  "../modules/student/repository/studentRepository.js",
  () => ({
    getSectionStudentMapping: mockGetSectionStudentMappingRepo,
    buildClassStudentMapperCreatePayload: mockBuildClassStudentMapperCreatePayload,
    sectionStudentMapping: mockSectionStudentMappingRepo,
    updateStudentDetails: mockUpdateStudentDetails,
  }),
);

await jest.unstable_mockModule(
  "../modules/student/repository/classSectionTermRepository.js",
  () => ({
    findClassSectionTermById: mockFindClassSectionTermById,
  }),
);

await jest.unstable_mockModule(
  "../modules/student/repository/studentClassSectionsHistoryRepository.js",
  () => ({
    createHistory: mockCreateHistory,
  }),
);

const { default: studentRouter } = await import(
  "../modules/student/routes/studentRoute.js"
);

const app = express();
app.use(express.json());
app.use("/student", studentRouter);

describe("GET and POST /student/sectionStudentMapping", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockGetSectionStudentMappingRepo.mockResolvedValue({
      result: [
        {
          get: () => ({ studentId: 101, firstName: "Asha", classSectionTermId: 73 }),
        },
      ],
      totalCount: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    mockBuildClassStudentMapperCreatePayload.mockImplementation(
      async ({ studentId, classSectionTermId, createdBy }) => ({
        studentId,
        classSectionTermId,
        term: 3,
        sessionId: 17,
        createdBy,
      }),
    );

    mockSectionStudentMappingRepo.mockImplementation(async (entryData) => ({
      studentId: entryData.studentId,
      classSectionTermId: entryData.classSectionTermId,
      sessionId: entryData.sessionId,
    }));

    mockFindClassSectionTermById.mockResolvedValue({
      classSectionTermId: 73,
      classSectionsId: 241,
      term: 3,
    });

    mockCreateHistory.mockResolvedValue({ id: 1 });
    mockUpdateStudentDetails.mockResolvedValue([1]);
  });

  it("returns 200 without query params (no batchId ReferenceError)", async () => {
    const res = await request(app)
      .get("/student/sectionStudentMapping")
      .expect(200);

    expect(mockGetSectionStudentMappingRepo).toHaveBeenCalledWith(
      0,
      undefined,
      undefined,
      { page: 1, limit: 10, search: undefined, batchId: undefined },
    );
    expect(res.body).toEqual({
      result: [{ studentId: 101, firstName: "Asha", classSectionTermId: 73 }],
      totalCount: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
  });

  it("forwards classSectionTermId, term, batchId, search, page, and limit filters", async () => {
    await request(app)
      .get("/student/sectionStudentMapping")
      .query({
        classSectionTermId: "73",
        term: "3",
        batchId: "13,14",
        search: "Asha",
        page: "2",
        limit: "20",
      })
      .expect(200);

    expect(mockGetSectionStudentMappingRepo).toHaveBeenCalledWith(
      73,
      undefined,
      3,
      { page: 2, limit: 20, search: "Asha", batchId: [13, 14] },
    );
  });

  it("treats empty or 'undefined' optional query params cleanly", async () => {
    await request(app)
      .get("/student/sectionStudentMapping?classSectionTermId=&term=undefined&batchId=")
      .expect(200);

    expect(mockGetSectionStudentMappingRepo).toHaveBeenCalledWith(
      0,
      undefined,
      undefined,
      { page: 1, limit: 10, search: undefined, batchId: undefined },
    );
  });

  it("maps multiple students via POST /student/sectionStudentMapping inside transaction", async () => {
    const res = await request(app)
      .post("/student/sectionStudentMapping")
      .send({ studentId: [101, 102], classSectionTermId: 73 })
      .expect(200);

    expect(res.body).toHaveLength(2);
    expect(mockFindClassSectionTermById).toHaveBeenCalledWith(73, {
      transaction: { id: "mock-tx" },
    });
    expect(mockCreateHistory).toHaveBeenCalledTimes(2);
    expect(mockUpdateStudentDetails).toHaveBeenCalledTimes(2);
  });
});
