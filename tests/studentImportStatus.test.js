import { jest } from "@jest/globals";
import xlsx from "xlsx";
import { readExcelFile } from "../utility/fileHandler.js";
import { studentStatus as STUDENT_STATUS_ENUM } from "../constant.js";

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

const {
  normalizeImportedStudentStatus,
  applyImportedStudentStatus,
  importStudentData,
} = await import("../modules/student/services/studentService.js");

describe("Student bulk import status normalization", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockFindStudentRoleId.mockResolvedValue(5);
    mockGetEmployeeCodesTypesForStudentImport.mockResolvedValue([]);
    mockGetCourseCode.mockResolvedValue({ get: () => "CSE" });
    mockGetInstituteCode.mockResolvedValue({ get: () => "ENG" });
    mockGetPreviousScholarNumber.mockResolvedValue(null);
    mockSessionFindByPk.mockResolvedValue({ academicYearId: 10 });
    mockCourseFindOne.mockResolvedValue({ course_levelId: 44 });
    mockGetSessionYearSuffix.mockResolvedValue("24");
    mockFindClassSectionTermById.mockResolvedValue({
      classSectionTermId: 11,
      classSectionsId: 22,
      term: 1,
      classSection: { batchId: 33 },
    });
    mockStudentRegister.mockResolvedValue(501);
    mockUpdateStudentDetails.mockResolvedValue([1]);
    mockSectionStudentMappingExcel.mockResolvedValue([]);
    mockBulkCreateHistory.mockResolvedValue([]);

    let nextId = 100;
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

  describe("normalizeImportedStudentStatus", () => {
    it("defaults blank, null, and undefined values to active", () => {
      expect(normalizeImportedStudentStatus(undefined, 1)).toBe("active");
      expect(normalizeImportedStudentStatus(null, 1)).toBe("active");
      expect(normalizeImportedStudentStatus("", 1)).toBe("active");
      expect(normalizeImportedStudentStatus("   ", 1)).toBe("active");
    });

    it("maps inactive aliases to deactive", () => {
      expect(normalizeImportedStudentStatus("inactive", 1)).toBe("deactive");
      expect(normalizeImportedStudentStatus("Inactive", 1)).toBe("deactive");
      expect(normalizeImportedStudentStatus("INACTIVE", 1)).toBe("deactive");
      expect(normalizeImportedStudentStatus("in-active", 1)).toBe("deactive");
      expect(normalizeImportedStudentStatus("in_active", 1)).toBe("deactive");
      expect(normalizeImportedStudentStatus("deactivated", 1)).toBe("deactive");
      expect(normalizeImportedStudentStatus("Deactive", 1)).toBe("deactive");
    });

    it("normalizes case and spacing for all DB ENUM statuses", () => {
      expect(normalizeImportedStudentStatus("Active", 1)).toBe("active");
      expect(normalizeImportedStudentStatus("GRADUATED", 1)).toBe("graduated");
      expect(normalizeImportedStudentStatus("Transferred", 1)).toBe("transferred");
      expect(normalizeImportedStudentStatus("cancel student", 1)).toBe("Cancel Student");
      expect(normalizeImportedStudentStatus("left_student", 1)).toBe("Left Student");
      expect(normalizeImportedStudentStatus("Long Absent", 1)).toBe("Long Absent");
      expect(normalizeImportedStudentStatus("non-attendant", 1)).toBe("Non Attendant");
      expect(normalizeImportedStudentStatus("under deactive", 1)).toBe("under_deactive");
      expect(normalizeImportedStudentStatus("Under_Deactive", 1)).toBe("under_deactive");
    });

    it("supports 1-based numeric status codes matching studentRoute", () => {
      STUDENT_STATUS_ENUM.forEach((value, idx) => {
        expect(normalizeImportedStudentStatus(String(idx + 1), 1)).toBe(value);
      });
    });

    it("throws a 400 error with row number for unknown status values", () => {
      expect(() => normalizeImportedStudentStatus("unknown_status", 3)).toThrow(
        /Row 3: Invalid studentStatus "unknown_status"/,
      );
      try {
        normalizeImportedStudentStatus("0", 4);
      } catch (err) {
        expect(err.statusCode).toBe(400);
        expect(err.message).toMatch(/Row 4:/);
      }
    });
  });

  describe("applyImportedStudentStatus", () => {
    it("extracts status across common Excel header variants and removes alias keys", () => {
      const variants = [
        { key: "studentStatus", value: "active", expected: "active" },
        { key: "student_status", value: "inactive", expected: "deactive" },
        { key: "Student Status", value: "Graduated", expected: "graduated" },
        { key: "StudentStatus", value: "Transferred", expected: "transferred" },
        { key: "student-status", value: "Cancel Student", expected: "Cancel Student" },
        { key: "status", value: "inactive", expected: "deactive" },
        { key: " Status ", value: "graduated", expected: "graduated" },
      ];

      for (const { key, value, expected } of variants) {
        const row = { firstName: "Asha", [key]: value };
        applyImportedStudentStatus(row, 1);
        expect(row.studentStatus).toBe(expected);
        if (key !== "studentStatus") {
          expect(row).not.toHaveProperty(key);
        }
      }
    });

    it("prefers studentStatus over generic status when both exist, and falls back if blank", () => {
      const bothSet = { studentStatus: "transferred", Status: "active" };
      applyImportedStudentStatus(bothSet, 1);
      expect(bothSet.studentStatus).toBe("transferred");
      expect(bothSet).not.toHaveProperty("Status");

      const primaryBlank = { studentStatus: "", Status: "inactive" };
      applyImportedStudentStatus(primaryBlank, 2);
      expect(primaryBlank.studentStatus).toBe("deactive");
      expect(primaryBlank).not.toHaveProperty("Status");
    });

    it("defaults to active when no status column is present", () => {
      const row = { firstName: "Riya" };
      applyImportedStudentStatus(row, 1);
      expect(row.studentStatus).toBe("active");
    });
  });

  describe("importStudentData with parsed Excel rows", () => {
    it("imports active, inactive (-> deactive), graduated, transferred, and blank (-> active) statuses", async () => {
      const sheet = xlsx.utils.json_to_sheet([
        {
          firstName: "Aarav",
          fatherName: "Raj",
          email: "aarav@example.com",
          phoneNumber: "9000000001",
          birthDate: "2004-05-10",
          "Student Status": "Active",
        },
        {
          firstName: "Bhavna",
          fatherName: "Suresh",
          email: "bhavna@example.com",
          phoneNumber: "9000000002",
          birthDate: "2004-06-15",
          "Student Status": "inactive",
        },
        {
          firstName: "Chetan",
          fatherName: "Mahesh",
          email: "chetan@example.com",
          phoneNumber: "9000000003",
          birthDate: "2004-07-20",
          "Student Status": "Graduated",
        },
        {
          firstName: "Diya",
          fatherName: "Kiran",
          email: "diya@example.com",
          phoneNumber: "9000000004",
          birthDate: "2004-08-25",
          "Student Status": "Transferred",
        },
        {
          firstName: "Eshan",
          fatherName: "Vikram",
          email: "eshan@example.com",
          phoneNumber: "9000000005",
          birthDate: "2004-09-30",
          "Student Status": "",
        },
      ]);
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, sheet, "Students");
      const buffer = xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
      const excelData = readExcelFile(buffer);

      const commonBody = {
        campusId: 1,
        instituteId: 2,
        sessionId: 3,
        courseLevelId: 4,
        courseId: 5,
        classSectionTermId: 11,
        universityId: 1,
        createdBy: 99,
      };

      const res = await importStudentData(excelData, commonBody);

      expect(res.insertedCount).toBe(5);
      const insertedPayloads = mockAddStudent.mock.calls.map(([payload]) => payload);
      expect(insertedPayloads.map((p) => p.studentStatus)).toEqual([
        "active",
        "deactive",
        "graduated",
        "transferred",
        "active",
      ]);

      for (const payload of insertedPayloads) {
        expect(payload).not.toHaveProperty("Student Status");
      }

      // Keeps users.status out of registerStudentData (defaults to 'active' in userModel)
      for (const [registerArg] of mockStudentRegister.mock.calls) {
        expect(registerArg).not.toHaveProperty("status");
      }

      expect(res.students.map((s) => s.studentStatus)).toEqual([
        "active",
        "deactive",
        "graduated",
        "transferred",
        "active",
      ]);
    });

    it("rejects invalid status values in Excel rows with HTTP 400", async () => {
      const excelData = [
        {
          firstName: "Aarav",
          fatherName: "Raj",
          email: "aarav@example.com",
          phoneNumber: "9000000001",
          birthDate: "2004-05-10",
          Status: "expelled",
        },
      ];

      await expect(
        importStudentData(excelData, {
          campusId: 1,
          instituteId: 2,
          sessionId: 3,
          courseLevelId: 4,
          courseId: 5,
          classSectionTermId: 11,
          universityId: 1,
          createdBy: 99,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining('Row 1: Invalid studentStatus "expelled"'),
      });
      expect(mockAddStudent).not.toHaveBeenCalled();
    });

    it("ignores CourseLevel/Program Level columns in Excel and preserves selected courseLevelId", async () => {
      mockGetEmployeeCodesTypesForStudentImport.mockResolvedValue([
        {
          employeeCodeMasterId: 1,
          codeMasterType: "CourseLevel",
          codes: [{ employeeCodeMasterTypeId: 999, code: "PG" }],
        },
        {
          employeeCodeMasterId: 2,
          codeMasterType: "Gender",
          codes: [{ employeeCodeMasterTypeId: 201, code: "Male" }],
        },
      ]);

      const sheet = xlsx.utils.json_to_sheet([
        {
          firstName: "Aarav",
          fatherName: "Raj",
          email: "AARAV@Example.com",
          phoneNumber: "9000000001",
          birthDate: "2004-05-10",
          CourseLevel: "PG",
          "Program Level": "PG",
          Gender: "Male",
        },
      ]);
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, sheet, "Students");
      const buffer = xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
      const excelData = readExcelFile(buffer);

      await importStudentData(excelData, {
        campusId: 1,
        instituteId: 2,
        sessionId: 3,
        courseLevelId: 200,
        courseId: 5,
        classSectionTermId: 11,
        universityId: 1,
        createdBy: 99,
      });

      expect(mockAddStudent).toHaveBeenCalledTimes(1);
      const inserted = mockAddStudent.mock.calls[0][0];
      expect(inserted.courseLevelId).toBe(200);
      expect(inserted.email).toBe("aarav@example.com");
      expect(inserted).not.toHaveProperty("CourseLevel");
      expect(inserted).not.toHaveProperty("Program Level");
      expect(mockStudentMetaData).toHaveBeenCalledWith(
        [
          {
            studentId: 101,
            codes: 2,
            types: 201,
            createdBy: 99,
          },
        ],
        { id: "mock-tx" },
      );
    });

    it("resolves courseLevelId from courseModel when omitted from request payload", async () => {
      const excelData = [
        {
          firstName: "Meera",
          fatherName: "Suresh",
          email: "meera@example.com",
          phoneNumber: "9000000010",
          birthDate: "2004-06-15",
        },
      ];

      await importStudentData(excelData, {
        campusId: 1,
        instituteId: 2,
        sessionId: 3,
        courseId: 5,
        classSectionTermId: 11,
        universityId: 1,
        createdBy: 99,
      });

      expect(mockCourseFindOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId: 5 },
          attributes: ["course_levelId"],
          transaction: { id: "mock-tx" },
        }),
      );
      expect(mockAddStudent.mock.calls[0][0].courseLevelId).toBe(44);
    });

    it("generates unique sequential scholarNumbers inside bulk import transaction and skips manual ones", async () => {
      const excelData = [
        {
          firstName: "One",
          fatherName: "Father1",
          email: "one@example.com",
          phoneNumber: "9000000001",
          birthDate: "2004-05-10",
        },
        {
          firstName: "Two",
          fatherName: "Father2",
          email: "two@example.com",
          phoneNumber: "9000000002",
          birthDate: "2004-05-11",
          scholarNumber: "ENG/CSE/2024/100002",
        },
        {
          firstName: "Three",
          fatherName: "Father3",
          email: "three@example.com",
          phoneNumber: "9000000003",
          birthDate: "2004-05-12",
        },
      ];

      const res = await importStudentData(excelData, {
        campusId: 1,
        instituteId: 2,
        sessionId: 3,
        courseLevelId: 4,
        courseId: 5,
        classSectionTermId: 11,
        universityId: 1,
        createdBy: 99,
      });

      expect(mockGetPreviousScholarNumber).toHaveBeenCalledWith(
        "ENG/CSE/2024",
        { transaction: { id: "mock-tx" } },
      );
      expect(res.students.map((s) => s.scholarNumber)).toEqual([
        "ENG/CSE/2024/100001",
        "ENG/CSE/2024/100002",
        "ENG/CSE/2024/100003",
      ]);
    });

    it("does not crash on non-string codeMaster values and validates empty sheets, missing fields, and duplicate emails", async () => {
      await expect(
        importStudentData([], {
          campusId: 1,
          instituteId: 2,
          sessionId: 3,
          courseLevelId: 4,
          courseId: 5,
          classSectionTermId: 11,
          universityId: 1,
          createdBy: 99,
        }),
      ).rejects.toMatchObject({ statusCode: 400 });

      await expect(
        importStudentData(
          [
            {
              firstName: "Aarav",
              fatherName: "Raj",
              email: "aarav@example.com",
              phoneNumber: "9000000001",
              birthDate: "not-a-date",
            },
          ],
          {
            campusId: 1,
            instituteId: 2,
            sessionId: 3,
            courseLevelId: 4,
            courseId: 5,
            classSectionTermId: 11,
            universityId: 1,
            createdBy: 99,
          },
        ),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining("Row 1: Invalid or missing birthDate"),
      });

      await expect(
        importStudentData(
          [
            {
              firstName: "Aarav",
              fatherName: "Raj",
              email: "dup@example.com",
              phoneNumber: "9000000001",
              birthDate: "2004-05-10",
            },
            {
              firstName: "Bhavna",
              fatherName: "Suresh",
              email: "DUP@example.com",
              phoneNumber: "9000000002",
              birthDate: "2004-06-15",
            },
          ],
          {
            campusId: 1,
            instituteId: 2,
            sessionId: 3,
            courseLevelId: 4,
            courseId: 5,
            classSectionTermId: 11,
            universityId: 1,
            createdBy: 99,
          },
        ),
      ).rejects.toMatchObject({
        statusCode: 409,
        message: expect.stringContaining('Row 2: Duplicate email "dup@example.com"'),
      });

      mockGetEmployeeCodesTypesForStudentImport.mockResolvedValue([
        {
          employeeCodeMasterId: 2,
          codeMasterType: "Gender",
          codes: [{ employeeCodeMasterTypeId: 201, code: "1" }],
        },
      ]);
      const res = await importStudentData(
        [
          {
            firstName: "Kiran",
            fatherName: "Mohan",
            email: "kiran@example.com",
            phoneNumber: 9000000099,
            birthDate: "2004-05-10",
            Gender: 1,
          },
        ],
        {
          campusId: 1,
          instituteId: 2,
          sessionId: 3,
          courseLevelId: 4,
          courseId: 5,
          classSectionTermId: 11,
          universityId: 1,
          createdBy: 99,
        },
      );
      expect(res.insertedCount).toBe(1);
    });
  });
});
