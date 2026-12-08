import { jest } from "@jest/globals";
import express from "express";
import fileUpload from "express-fileupload";
import request from "supertest";
import xlsx from "xlsx";
import { requestContext } from "../utility/requestContext.js";

const mockAssertCourseIsActive = jest.fn();
const mockAddSubject = jest.fn();
const mockFindExistingSubjectsByCodes = jest.fn();
const mockFindSpecializationById = jest.fn();
const mockFindAllSubjectComponents = jest.fn();
const mockSyncSubjectComponents = jest.fn();
const mockWithAuditEvent = jest.fn(async (_eventType, callback) =>
  callback({ transaction: { id: "mock-tx" } }),
);

await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    transaction: jest.fn(),
    literal: jest.fn(),
  },
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  courseModel: {},
  subjectModel: {},
  specializationModel: {},
}));

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: mockWithAuditEvent,
}));

await jest.unstable_mockModule("../modules/academics/repository/courseRepository.js", () => ({
  getCourseByCourseId: jest.fn(),
  updateCourseById: jest.fn(),
  changeCourseStatuss: jest.fn(),
  assertCourseIsActive: mockAssertCourseIsActive,
}));

await jest.unstable_mockModule("../modules/shared/repository/mainRepository.js", () => ({
  addSubject: mockAddSubject,
  findExistingSubjectsByCodes: mockFindExistingSubjectsByCodes,
  findSpecializationById: mockFindSpecializationById,
  findAllSubjectComponents: mockFindAllSubjectComponents,
}));

await jest.unstable_mockModule("../modules/academics/services/subjectComponentServices.js", () => ({
  syncSubjectComponents: mockSyncSubjectComponents,
}));

const mainServices = await import("../modules/shared/services/mainServices.js");
const { subjectExcel: subjectExcelController } = await import(
  "../modules/shared/controllers/mainController.js"
);

function buildXlsxBuffer(rows, sheetName = "Subjects") {
  const sheet = xlsx.utils.json_to_sheet(rows);
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, sheetName);
  return xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
}

function buildTestApp(contextOverrides = {}, userOverrides = { userId: 46 }) {
  const app = express();
  app.use(fileUpload());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use((req, _res, next) => {
    req.user = userOverrides;
    const store = {
      instituteId: 12,
      universityId: 4,
      academicYearId: 60,
      userId: 46,
      ...contextOverrides,
    };
    requestContext.run(store, next);
  });
  app.post("/main/subjectExcel", subjectExcelController);
  return app;
}

describe("POST /main/subjectExcel error handling and validation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAssertCourseIsActive.mockResolvedValue({
      courseId: 34,
      isActive: true,
      courseName: "B.Arch",
    });
    mockFindExistingSubjectsByCodes.mockResolvedValue([]);
    mockFindSpecializationById.mockResolvedValue(null);
    mockFindAllSubjectComponents.mockResolvedValue([
      { id: 1, universityId: 4, componentName: "Theory", code: "TH", description: "Theory" },
      { id: 2, universityId: 4, componentName: "Practical", code: "PR", description: "Practical" },
      { id: 3, universityId: 4, componentName: "Lab", code: "LB", description: "Lab" },
    ]);
    mockSyncSubjectComponents.mockResolvedValue([]);
    let nextId = 100;
    mockAddSubject.mockImplementation(async (payload) => {
      nextId += 1;
      return { subjectId: nextId, ...payload };
    });
  });

  describe("Controller request and file validation", () => {
    it("returns 400 JSON when instituteId or academicYearId is missing from context", async () => {
      const app = buildTestApp({ instituteId: undefined });
      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "M101", subjectType: "Core" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(400);
      expect(res.headers["content-type"]).toMatch(/application\/json/);
      expect(res.body).toEqual({
        success: false,
        message: "Active instituteId and academicYearId are required",
        errors: null,
      });
    });

    it("returns 400 JSON when courseId is missing or invalid", async () => {
      const app = buildTestApp();
      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "M101", subjectType: "Core" },
      ]);

      const missingRes = await request(app)
        .post("/main/subjectExcel")
        .attach("subject", buffer, "subjects.xlsx");
      expect(missingRes.status).toBe(400);
      expect(missingRes.body).toEqual({
        success: false,
        message: "courseId is required",
        errors: null,
      });

      const invalidRes = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "abc")
        .attach("subject", buffer, "subjects.xlsx");
      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body).toEqual({
        success: false,
        message: "courseId must be a valid positive integer",
        errors: null,
      });
    });

    it("returns 400 JSON when excel file is missing or has unsupported extension", async () => {
      const app = buildTestApp();

      const missingFileRes = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34");
      expect(missingFileRes.status).toBe(400);
      expect(missingFileRes.body.success).toBe(false);
      expect(missingFileRes.body.message).toMatch(/Excel file is required/i);

      const badExtRes = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", Buffer.from("%PDF-1.4"), "subjects.pdf");
      expect(badExtRes.status).toBe(400);
      expect(badExtRes.body.success).toBe(false);
      expect(badExtRes.body.message).toMatch(/Unsupported file type/i);
    });

    it("returns 400 JSON when uploaded excel buffer is empty or corrupted", async () => {
      const app = buildTestApp();

      const emptyBufRes = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", Buffer.alloc(0), "empty.xlsx");
      expect(emptyBufRes.status).toBe(400);
      expect(emptyBufRes.body.success).toBe(false);
      expect(emptyBufRes.body.message).toMatch(/empty/i);

      const corruptRes = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]), "corrupt.xlsx");
      expect(corruptRes.status).toBe(400);
      expect(corruptRes.body.success).toBe(false);
      expect(corruptRes.body.message).toBeTruthy();
    });

    it("returns 400 JSON when Excel sheet has no data rows", async () => {
      const app = buildTestApp();
      const emptySheet = xlsx.utils.aoa_to_sheet([
        ["subjectName", "subjectCode", "subjectType"],
      ]);
      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, emptySheet, "Subjects");
      const buffer = xlsx.write(wb, { type: "buffer", bookType: "xlsx" });

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "empty_rows.xlsx");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        message: "Excel file has no data rows",
        errors: null,
      });
    });

    it("normalizes blank specializationId from FormData to null, maps case-insensitive subjectComponents, and returns components", async () => {
      const app = buildTestApp();
      const buffer = buildXlsxBuffer([
        { subjectName: "Mathematics", subjectCode: "MATH101", subjectType: "Sessional", subjectComponents: "th, lb, TH" },
        { subjectName: "Physics", subjectCode: "PHYS101", subjectType: "Theoretical", subjectComponents: "PR" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .field("specializationId", "")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(mockAddSubject).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          courseId: 34,
          specializationId: null,
          subjectName: "Mathematics",
          subjectCode: "MATH101",
          subjectType: "Sessional",
          isActive: true,
        }),
        { transaction: { id: "mock-tx" } },
      );
      expect(mockSyncSubjectComponents).toHaveBeenNthCalledWith(
        1,
        101,
        [1, 3],
        { transaction: { id: "mock-tx" } },
      );
      expect(mockSyncSubjectComponents).toHaveBeenNthCalledWith(
        2,
        102,
        [2],
        { transaction: { id: "mock-tx" } },
      );
      expect(res.body[0].components).toEqual([
        { id: 1, universityId: 4, componentName: "Theory", code: "TH", description: "Theory" },
        { id: 3, universityId: 4, componentName: "Lab", code: "LB", description: "Lab" },
      ]);
      expect(res.body[1].components).toEqual([
        { id: 2, universityId: 4, componentName: "Practical", code: "PR", description: "Practical" },
      ]);
    });
  });

  describe("Service & end-to-end error propagation", () => {
    it("returns actual inactive course / course not found error as 400 JSON", async () => {
      const app = buildTestApp();
      mockAssertCourseIsActive.mockRejectedValueOnce(
        new Error('Course "BCA" is inactive and cannot have new subjects added'),
      );
      const buffer = buildXlsxBuffer([
        { subjectName: "Mathematics", subjectCode: "MATH101", subjectType: "Core", subjectComponents: "TH" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "40")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        message: 'Course "BCA" is inactive and cannot have new subjects added',
        errors: null,
      });
    });

    it("returns 400 JSON with row-level messages when subject codes already exist in DB", async () => {
      const app = buildTestApp();
      mockFindExistingSubjectsByCodes.mockResolvedValueOnce([
        { subjectId: 423, subjectCode: "MATH101", deletedAt: null },
      ]);
      const buffer = buildXlsxBuffer([
        { subjectName: "Mathematics", subjectCode: "MATH101", subjectType: "Sessional", subjectComponents: "TH" },
        { subjectName: "Physics", subjectCode: "PHYS101", subjectType: "Theoretical", subjectComponents: "PR" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        message: 'Row 2: Subject code "MATH101" already exists in this institute',
        errors: ['Row 2: Subject code "MATH101" already exists in this institute'],
      });
      expect(mockAddSubject).not.toHaveBeenCalled();
    });

    it("detects missing fields, duplicate codes in Excel, and invalid isActive across rows", async () => {
      const app = buildTestApp();
      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "MATH101", subjectType: "Core", subjectComponents: "TH", isActive: "true" },
        { subjectName: "", subjectCode: "math101", subjectType: "", subjectComponents: " , ", isActive: "maybe" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "bad_rows.xlsx");

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toEqual([
        "Row 3: subjectName is required",
        "Row 3: subjectType is required",
        "Row 3: subjectComponents is required",
        'Row 3: Invalid isActive value "maybe". Expected true or false',
        'Row 3: Duplicate subjectCode "math101" (already present at Row 2)',
      ]);
      expect(mockAddSubject).not.toHaveBeenCalled();
      expect(mockSyncSubjectComponents).not.toHaveBeenCalled();
    });

    it("requires subjectComponents and rejects unknown component codes or names", async () => {
      const app = buildTestApp();
      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "MATH101", subjectType: "Core" },
        { subjectName: "Physics", subjectCode: "PHYS101", subjectType: "Core", subjectComponents: "Theory, XYZ" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "bad_components.xlsx");

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toEqual([
        "Row 2: subjectComponents is required",
        'Row 3: Unknown subjectComponents code(s): "Theory", "XYZ"',
      ]);
      expect(mockAddSubject).not.toHaveBeenCalled();
      expect(mockSyncSubjectComponents).not.toHaveBeenCalled();
    });

    it("returns 400 JSON when specializationId does not exist or belongs to another course", async () => {
      const app = buildTestApp();
      mockFindSpecializationById.mockResolvedValueOnce({
        specializationId: 5,
        course_Id: 99,
      });
      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "MATH101", subjectType: "Core", subjectComponents: "TH" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .field("specializationId", "5")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        message: "Specialization (ID: 5) does not belong to the selected course",
        errors: null,
      });
    });

    it("translates SequelizeUniqueConstraintError thrown during persistence into 400 JSON", async () => {
      const app = buildTestApp();
      const uniqueErr = new Error("Validation error");
      uniqueErr.name = "SequelizeUniqueConstraintError";
      mockAddSubject.mockRejectedValueOnce(uniqueErr);

      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "MATH101", subjectType: "Core", subjectComponents: "TH" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        message: 'Row 2: Subject code "MATH101" already exists in this institute',
        errors: null,
      });
    });

    it("preserves unexpected 500 error message in JSON instead of masking it", async () => {
      const app = buildTestApp();
      mockAddSubject.mockRejectedValueOnce(new Error("Database connection lost"));

      const buffer = buildXlsxBuffer([
        { subjectName: "Math", subjectCode: "MATH101", subjectType: "Core", subjectComponents: "TH" },
      ]);

      const res = await request(app)
        .post("/main/subjectExcel")
        .field("courseId", "34")
        .attach("subject", buffer, "subjects.xlsx");

      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        success: false,
        message: "Database connection lost",
        errors: null,
      });
    });

    it("throws 400 directly from mainServices.subjectExcel when called with empty array", async () => {
      await expect(mainServices.subjectExcel([], 34, 60, null, 46)).rejects.toMatchObject({
        statusCode: 400,
        message: "Excel file has no data rows",
      });
    });
  });
});
