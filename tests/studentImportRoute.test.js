import { jest } from "@jest/globals";
import express from "express";
import fileUpload from "express-fileupload";
import request from "supertest";
import xlsx from "xlsx";

const mockAddStudent = jest.fn();
const mockUpdateStudentDetails = jest.fn();
const mockSectionStudentMappingExcel = jest.fn();
const mockGetPreviousScholarNumber = jest.fn();
const mockStudentMetaData = jest.fn();
const mockBulkCreateHistory = jest.fn();
const mockGetCourseCode = jest.fn();
const mockGetInstituteCode = jest.fn();
const mockGetEmployeeCodesTypesForStudentImport = jest.fn();
const mockFindClassSectionTermById = jest.fn();
const mockStudentRegister = jest.fn();
const mockFindStudentRoleId = jest.fn();
const mockSessionFindByPk = jest.fn();
const mockCourseFindOne = jest.fn();
const mockGetSessionYearSuffix = jest.fn();

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_event, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 7, universityId: 4 };
    next();
  },
}));

await jest.unstable_mockModule("../middleware/checkAccess.js", () => ({
  checkAccess: () => (_req, _res, next) => next(),
}));

await jest.unstable_mockModule("../modules/student/repository/studentRepository.js", () => ({
  addStudent: mockAddStudent,
  updateStudentDetails: mockUpdateStudentDetails,
  sectionStudentMappingExcel: mockSectionStudentMappingExcel,
  getPreviousScholarNumber: mockGetPreviousScholarNumber,
  studentMetaData: mockStudentMetaData,
}));

await jest.unstable_mockModule(
  "../modules/student/repository/studentClassSectionsHistoryRepository.js",
  () => ({
    bulkCreateHistory: mockBulkCreateHistory,
  }),
);

await jest.unstable_mockModule("../modules/shared/repository/collegeRepository.js", () => ({
  getCourseCode: mockGetCourseCode,
  getInstituteCode: mockGetInstituteCode,
}));

await jest.unstable_mockModule("../modules/shared/repository/codeMasterRepository.js", () => ({
  getEmployeeCodesTypesForStudentImport: mockGetEmployeeCodesTypesForStudentImport,
}));

await jest.unstable_mockModule(
  "../modules/student/repository/classSectionTermRepository.js",
  () => ({
    findClassSectionTermById: mockFindClassSectionTermById,
  }),
);

await jest.unstable_mockModule("../modules/academics/repository/sessionRepository.js", () => ({
  getSessionYearSuffix: mockGetSessionYearSuffix,
}));

await jest.unstable_mockModule("../modules/iam/services/userServices.js", () => ({
  studentRegister: mockStudentRegister,
}));

await jest.unstable_mockModule("../modules/iam/repository/roleRepository.js", () => ({
  findStudentRoleId: mockFindStudentRoleId,
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  sessionModel: { findByPk: mockSessionFindByPk },
  courseModel: { findOne: mockCourseFindOne },
}));

const { default: studentRouter } = await import("../modules/student/routes/studentRoute.js");

const app = express();
app.use(fileUpload());
app.use(express.json());
app.use("/student", studentRouter);

function createStudentWorkbookBuffer(rows) {
  const sheet = xlsx.utils.json_to_sheet(rows);
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, "Students");
  return xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
}

describe("POST /student/import route integration", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockFindStudentRoleId.mockResolvedValue(5);
    mockGetEmployeeCodesTypesForStudentImport.mockResolvedValue([]);
    mockGetCourseCode.mockResolvedValue({ get: () => "CSE" });
    mockGetInstituteCode.mockResolvedValue({ get: () => "ENG" });
    mockGetPreviousScholarNumber.mockResolvedValue(null);
    mockSessionFindByPk.mockResolvedValue({ academicYearId: 10 });
    mockCourseFindOne.mockResolvedValue({ course_levelId: 200 });
    mockGetSessionYearSuffix.mockResolvedValue("26");
    mockFindClassSectionTermById.mockResolvedValue({
      classSectionTermId: 117,
      classSectionsId: 22,
      term: 1,
      classSection: { batchId: 33 },
    });
    mockStudentRegister.mockResolvedValue(501);
    mockUpdateStudentDetails.mockResolvedValue([1]);
    mockSectionStudentMappingExcel.mockResolvedValue([]);
    mockBulkCreateHistory.mockResolvedValue([]);

    let nextId = 3200;
    mockAddStudent.mockImplementation(async (payload) => {
      nextId += 1;
      return {
        dataValues: {
          studentId: nextId,
          email: payload.email,
          phoneNumber: payload.phoneNumber,
          mobileNumber: payload.mobileNumber,
          scholarNumber: payload.scholarNumber,
          universityId: payload.universityId,
          instituteId: payload.instituteId,
          createdBy: payload.createdBy,
          classSectionTermId: payload.classSectionTermId,
          sessionId: payload.sessionId,
          firstName: payload.firstName,
          courseId: payload.courseId,
          courseLevelId: payload.courseLevelId,
          studentStatus: payload.studentStatus,
        },
      };
    });
  });

  it("imports Excel without a CourseLevel column using selected courseLevelId from form body", async () => {
    const buffer = createStudentWorkbookBuffer([
      {
        firstName: "Aarav",
        fatherName: "Raj",
        email: "aarav@example.com",
        phoneNumber: "9000000001",
        birthDate: "2004-05-10",
      },
      {
        firstName: "Ananya",
        fatherName: "Vikram",
        email: "ananya@example.com",
        phoneNumber: "9000000002",
        birthDate: "2004-08-19",
      },
    ]);

    const res = await request(app)
      .post("/student/import")
      .field("campusId", "11")
      .field("instituteId", "12")
      .field("sessionId", "31")
      .field("courseLevelId", "251")
      .field("courseId", "40")
      .field("classSectionTermId", "117")
      .field("roleId", "STUDENT")
      .attach("student", buffer, "students.xlsx");

    expect(res.status).toBe(200);
    expect(res.body.insertedCount).toBe(2);
    expect(mockAddStudent.mock.calls.map(([p]) => p.courseLevelId)).toEqual([251, 251]);
    expect(res.body.students.map((s) => s.scholarNumber)).toEqual([
      "ENG/CSE/2026/100001",
      "ENG/CSE/2026/100002",
    ]);
  });

  it("allows omitting courseLevelId in body and resolves it from courseId", async () => {
    const buffer = createStudentWorkbookBuffer([
      {
        firstName: "Rohan",
        fatherName: "Suresh",
        email: "rohan@example.com",
        phoneNumber: "9000000003",
        birthDate: "2004-09-01",
      },
    ]);

    const res = await request(app)
      .post("/student/import")
      .field("campusId", "11")
      .field("instituteId", "12")
      .field("sessionId", "31")
      .field("courseId", "40")
      .field("classSectionTermId", "117")
      .attach("student", buffer, "students.xlsx");

    expect(res.status).toBe(200);
    expect(mockAddStudent.mock.calls[0][0].courseLevelId).toBe(200);
  });

  it("handles FormData undefined/null strings and strips blank optional Excel cells", async () => {
    const buffer = createStudentWorkbookBuffer([
      {
        firstName: "Neha",
        fatherName: "Ramesh",
        email: "neha@example.com",
        phoneNumber: "9000000004",
        birthDate: "2004-10-12",
        pPincode: "",
        cPincode: "",
        cancelDate: "",
        specializationId: "",
        uuid: "",
        studentId: "",
        CourseLevel: "",
      },
    ]);

    const res = await request(app)
      .post("/student/import")
      .field("campusId", "11")
      .field("instituteId", "12")
      .field("sessionId", "31")
      .field("courseLevelId", "undefined")
      .field("affiliatedUniversityId", "null")
      .field("roleId", "undefined")
      .field("courseId", "40")
      .field("classSectionTermId", "117")
      .attach("student", buffer, "students.xlsx");

    expect(res.status).toBe(200);
    const payload = mockAddStudent.mock.calls[0][0];
    expect(payload.courseLevelId).toBe(200);
    expect(payload.affiliatedUniversityId).toBeNull();
    expect(payload).not.toHaveProperty("pPincode");
    expect(payload).not.toHaveProperty("cPincode");
    expect(payload).not.toHaveProperty("cancelDate");
    expect(payload).not.toHaveProperty("specializationId");
    expect(payload).not.toHaveProperty("uuid");
    expect(payload).not.toHaveProperty("studentId");
    expect(payload).not.toHaveProperty("CourseLevel");
  });

  it("returns 400 when uploaded file buffer is empty", async () => {
    const res = await request(app)
      .post("/student/import")
      .field("campusId", "11")
      .field("instituteId", "12")
      .field("sessionId", "31")
      .field("courseLevelId", "251")
      .field("courseId", "40")
      .field("classSectionTermId", "117")
      .attach("student", Buffer.alloc(0), "empty.xlsx");

    expect(res.status).toBe(400);
  });
});
