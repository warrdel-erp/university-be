import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import QRCode from "qrcode";
import { ELIGIBILITY_STATUS } from "../constant.js";

function extractPdfDecodedText(parsedPdf) {
  const chunks = [];
  for (const [, obj] of parsedPdf.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const streamText = Buffer.from(decodePDFRawStream(obj).decode()).toString("latin1");
      chunks.push(
        streamText.replace(/<([0-9A-Fa-f]+)>/g, (_, hex) =>
          Buffer.from(hex, "hex").toString("latin1"),
        ),
      );
    }
  }
  return chunks.join("\n");
}

describe("Hall Ticket Bulk Print PDF Generation & Route", () => {
  test("generateBulkHallTicketsPdf builds a valid multi-student A4 PDF matching FE preview layout without history", async () => {
    const { generateBulkHallTicketsPdf, sanitizePdfText } = await import(
      "../modules/examination/services/hallTicketPdfService.js"
    );

    expect(sanitizePdfText("Aayojan\nSchool\t—\u20B9Test")).toBe("Aayojan School — Test");

    // Generate a genuine valid PNG data URI for photo/signature embedding test
    const pngBuffer = await QRCode.toBuffer("sample-photo", { width: 80, margin: 1 });
    const pngDataUri = `data:image/png;base64,${pngBuffer.toString("base64")}`;

    const manyPracticalSubjects = Array.from({ length: 18 }, (_, i) => ({
      examScheduleId: 500 + i,
      subjectCode: `PR-${101 + i}`,
      subjectName: `Applied Lab & Studio Practice Module ${i + 1}`,
      subjectType: "Core",
      subjectCategory: "Practical",
      examDate: `2026-12-${String((i % 20) + 1).padStart(2, "0")}`,
      examTiming: "10:00 AM To 12:00 PM",
      shift: "Morning Shift",
      reportingTime: "09:30 AM",
      duration: "2",
      slot: { durationMinutes: 120 },
      seating: { row: 2, column: i + 1, seatNumber: `B${i + 1}`, roomNumber: "Lab-2" },
    }));

    const tickets = [
      {
        id: 248,
        qr: "c7d716c1-a82e-4949-a9ba-5848359f5d5b",
        examinationSessionId: 3,
        studentId: 2343,
        versionCount: 2,
        isBlocked: false,
        isPublished: true,
        studentFirstName: "Rahul",
        studentMiddleName: "Deep",
        studentLastName: "Saxena",
        fatherName: "Reyansh Malhotra",
        motherName: "Diya Verma",
        abcId: "618616672148",
        studentPhoto: pngDataUri,
        signature: pngDataUri,
        scholarNumber: "MYTEST-2026-001",
        rollNumber: "TMP-1",
        isTemporaryRollNumber: true,
        term: 3,
        termType: "Sem",
        courseName: "MCA",
        courseCode: "MCA001",
        departmentName: "Department of Planning",
        instituteName: "Aayojan School of Architecture",
        affiliatedUniversityName: "Rajasthan Technical University",
        affiliatedUniversityCode: "RTU",
        campusName: "Jaipur",
        campusCode: "J1",
        examCentreName: "Aayojan School of Architecture",
        batch: 2025,
        sessionName: "session_2",
        academicYearTitle: "2026-2027",
        examName: "End Semester Examination",
        examStartDate: "2026-10-23",
        examEndDate: "2026-11-27",
        shift: "Morning Shift",
        examTiming: "09:00 AM To 10:00 AM",
        reportingTime: "08:30 AM",
        theorySubjects: [
          {
            examScheduleId: 7,
            subjectCode: "MCA305",
            subjectName: "Advanced Database Systems",
            subjectType: "Elective",
            subjectCategory: "Theory",
            examDate: "2026-10-24",
            examTiming: "10:00 AM To 11:00 AM",
            shift: "Morning Shift",
            reportingTime: "09:30 AM",
            slot: { durationMinutes: 60 },
            seating: { row: 3, column: 5, seatNumber: "C5", roomNumber: "R1" },
          },
        ],
        practicalSubjects: [],
      },
      {
        id: 249,
        qr: "d8e827d2-b93f-405a-ba0c-6959460a6e6c",
        examinationSessionId: 3,
        studentId: 2344,
        versionCount: 1,
        isBlocked: false,
        isPublished: false,
        studentFirstName: "Priya",
        studentLastName: "Sharma",
        studentPhoto: "data:image/png;base64,NOT_VALID_BASE64",
        signature: null,
        scholarNumber: "MYTEST-2026-002",
        rollNumber: "26MCA002",
        isTemporaryRollNumber: false,
        term: 3,
        termType: "Sem",
        courseName: "MCA",
        courseCode: "MCA001",
        instituteName: "Aayojan School of Architecture",
        sessionName: "session_2",
        examName: "End Semester Examination",
        theorySubjects: [],
        practicalSubjects: manyPracticalSubjects,
      },
    ];

    const { pdfBuffer, count } = await generateBulkHallTicketsPdf(tickets);

    expect(count).toBe(2);
    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const parsedPdf = await PDFDocument.load(pdfBuffer);
    // Student 1 fits on 1 page; Student 2 has 18 practical subjects so spans >= 2 pages
    expect(parsedPdf.getPageCount()).toBeGreaterThanOrEqual(3);

    const decodedText = extractPdfDecodedText(parsedPdf);
    expect(decodedText).toContain("TMP-1 (Temporary)");
    expect(decodedText).toContain("IMPORTANT INSTRUCTIONS:");
    expect(decodedText).toContain("CANDIDATE SIGNATURE");
    expect(decodedText).toContain("CONTROLLER OF EXAMS");
    expect(decodedText).not.toContain("Generation & Regeneration History");
  }, 15000);

  test("generateBulkHallTicketsPdf throws 404 when no tickets provided", async () => {
    const { generateBulkHallTicketsPdf } = await import(
      "../modules/examination/services/hallTicketPdfService.js"
    );
    await expect(generateBulkHallTicketsPdf([])).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  describe("Service cohort picking, batching & HTTP /bulkPrint/:examinationSessionId", () => {
    let mockRepo;
    let studentHallTicketServices;
    let studentHallTicketRoute;

    const COHORT_ROWS = [
      // 1. Approved + Published (PICKED)
      {
        student: {
          studentId: 101,
          rollNumber: "26MCA010",
          scholarNumber: "SCH-101",
          firstName: "Aarav",
          lastName: "Published",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          studentClassSectionTerm: { classSectionTermId: 14, term: 4 }, // promoted later
          examinationSessionEligibilities: [
            { examinationSessionId: 3, status: ELIGIBILITY_STATUS.APPROVED, temporaryRollNumber: null },
          ],
          hallTickets: [
            { id: 501, examinationSessionId: 3, rollNumber: "26MCA010", isPublished: true, isBlocked: false, versionCount: 1 },
          ],
        },
        classSectionTerm: { classSectionTermId: 13, term: 3 }, // session cohort term = 3
        mapperSessionId: 33,
      },
      // Duplicate join row from sectionHistory for student 101 (must be deduplicated)
      {
        student: {
          studentId: 101,
          rollNumber: "26MCA010",
          scholarNumber: "SCH-101",
          firstName: "Aarav",
          lastName: "Published",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          studentClassSectionTerm: { classSectionTermId: 14, term: 4 },
          examinationSessionEligibilities: [
            { examinationSessionId: 3, status: ELIGIBILITY_STATUS.APPROVED, temporaryRollNumber: null },
          ],
          hallTickets: [
            { id: 501, examinationSessionId: 3, rollNumber: "26MCA010", isPublished: true, isBlocked: false, versionCount: 1 },
          ],
        },
        classSectionTerm: { classSectionTermId: 13, term: 3 },
        mapperSessionId: 33,
      },
      // 2. Ready + Generated (unpublished) (PICKED)
      {
        student: {
          studentId: 102,
          rollNumber: null,
          scholarNumber: "SCH-102",
          firstName: "Bhavya",
          lastName: "Generated",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          studentClassSectionTerm: { classSectionTermId: 13, term: 3 },
          examinationSessionEligibilities: [
            { examinationSessionId: 3, status: ELIGIBILITY_STATUS.READY, temporaryRollNumber: "TMP-2" },
          ],
          hallTickets: [
            { id: 502, examinationSessionId: 3, rollNumber: "TMP-2", isTemporaryRollNumber: true, isPublished: false, isBlocked: false, versionCount: 1 },
          ],
        },
        classSectionTerm: { classSectionTermId: 13, term: 3 },
        mapperSessionId: 33,
      },
      // 3. Approved + Not Generated (EXCLUDED)
      {
        student: {
          studentId: 103,
          rollNumber: "26MCA003",
          scholarNumber: "SCH-103",
          firstName: "Chetan",
          lastName: "NotGen",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          studentClassSectionTerm: { classSectionTermId: 13, term: 3 },
          examinationSessionEligibilities: [
            { examinationSessionId: 3, status: ELIGIBILITY_STATUS.APPROVED, temporaryRollNumber: null },
          ],
          hallTickets: [],
        },
        classSectionTerm: { classSectionTermId: 13, term: 3 },
        mapperSessionId: 33,
      },
      // 4. Approved + Blocked Hall Ticket (EXCLUDED)
      {
        student: {
          studentId: 104,
          rollNumber: "26MCA004",
          scholarNumber: "SCH-104",
          firstName: "Dev",
          lastName: "BlockedTicket",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          studentClassSectionTerm: { classSectionTermId: 13, term: 3 },
          examinationSessionEligibilities: [
            { examinationSessionId: 3, status: ELIGIBILITY_STATUS.APPROVED, temporaryRollNumber: null },
          ],
          hallTickets: [
            { id: 504, examinationSessionId: 3, rollNumber: "26MCA004", isPublished: true, isBlocked: true, versionCount: 1 },
          ],
        },
        classSectionTerm: { classSectionTermId: 13, term: 3 },
        mapperSessionId: 33,
      },
      // 5. Blocked Eligibility / Missing Roll Number (EXCLUDED)
      {
        student: {
          studentId: 105,
          rollNumber: null,
          scholarNumber: "SCH-105",
          firstName: "Esha",
          lastName: "NoRoll",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          studentClassSectionTerm: { classSectionTermId: 13, term: 3 },
          examinationSessionEligibilities: [
            { examinationSessionId: 3, status: ELIGIBILITY_STATUS.BLOCKED, temporaryRollNumber: null },
          ],
          hallTickets: [
            { id: 505, examinationSessionId: 3, rollNumber: null, isPublished: false, isBlocked: false, versionCount: 1 },
          ],
        },
        classSectionTerm: { classSectionTermId: 13, term: 3 },
        mapperSessionId: 33,
      },
    ];

    const FULL_TICKETS = {
      501: {
        id: 501,
        qr: "qr-501",
        examinationSessionId: 3,
        academicYearId: 60,
        studentId: 101,
        instituteId: 12,
        universityId: 4,
        versionCount: 1,
        isBlocked: false,
        isPublished: true,
        institute: { instituteId: 12, instituteName: "Aayojan School of Architecture", campusData: { campusName: "Jaipur" } },
        university: { universityId: 4, universityName: "Aayojan University" },
        academicYear: { academicYearId: 60, yearTitle: "2026-2027" },
        examinationSession: {
          examinationSessionId: 3,
          sessionName: "Winter 2026",
          examStartDate: "2026-12-01",
          examEndDate: "2026-12-15",
          assessmentType: { examName: "End Semester" },
        },
        student: {
          studentId: 101,
          firstName: "Aarav",
          lastName: "Published",
          rollNumber: "26MCA010",
          scholarNumber: "SCH-101",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          course: { courseId: 41, courseName: "MCA", courseCode: "MCA001", termType: "Sem" },
          studyBatch: { batchId: 26, batch: 2025 },
          studentSession: { sessionId: 33, sessionName: "2025-27" },
          studentClassSectionTerm: { classSectionTermId: 14, term: 4 },
        },
      },
      502: {
        id: 502,
        qr: "qr-502",
        examinationSessionId: 3,
        academicYearId: 60,
        studentId: 102,
        instituteId: 12,
        universityId: 4,
        versionCount: 1,
        isBlocked: false,
        isPublished: false,
        rollNumber: null,
        isTemporaryRollNumber: false,
        institute: { instituteId: 12, instituteName: "Aayojan School of Architecture", campusData: { campusName: "Jaipur" } },
        university: { universityId: 4, universityName: "Aayojan University" },
        academicYear: { academicYearId: 60, yearTitle: "2026-2027" },
        examinationSession: {
          examinationSessionId: 3,
          sessionName: "Winter 2026",
          examStartDate: "2026-12-01",
          examEndDate: "2026-12-15",
          assessmentType: { examName: "End Semester" },
        },
        student: {
          studentId: 102,
          firstName: "Bhavya",
          lastName: "Generated",
          rollNumber: null,
          scholarNumber: "SCH-102",
          courseId: 41,
          sessionId: 33,
          studyBatchId: 26,
          course: { courseId: 41, courseName: "MCA", courseCode: "MCA001", termType: "Sem" },
          studyBatch: { batchId: 26, batch: 2025 },
          studentSession: { sessionId: 33, sessionName: "2025-27" },
          studentClassSectionTerm: { classSectionTermId: 13, term: 3 },
        },
      },
    };

    beforeEach(async () => {
      jest.resetModules();

      const { default: sequelize } = await import("../database/sequelizeConfig.js");
      jest
        .spyOn(sequelize, "transaction")
        .mockImplementation(async (cb) => cb({ id: "tx-bulk-print" }));

      await jest.unstable_mockModule("../middleware/authUser.js", () => ({
        default: (req, _res, next) => {
          req.user = { userId: 46, universityId: 4, instituteId: 12, academicYearId: 60 };
          next();
        },
      }));

      mockRepo = {
        findExaminationSessionById: jest.fn(async (sid) =>
          Number(sid) === 3
            ? { examinationSessionId: 3, sessionName: "Winter 2026" }
            : null,
        ),
        getStudentsByExaminationSessionId: jest.fn(async (_sid, filters) => {
          return COHORT_ROWS.filter((row) => {
            const st = row.student;
            const ht = st.hallTickets?.[0] || null;
            if (filters.requireHallTicket) {
              if (!ht || ht.isBlocked) return false;
              if (filters.hallTicketIsPublished === true && !ht.isPublished) return false;
              if (filters.hallTicketIsPublished === false && ht.isPublished) return false;
            }
            if (filters.status && filters.status.length) {
              const allowed = new Set(filters.status.map((s) => s.toUpperCase()));
              const eligStatus = st.examinationSessionEligibilities?.[0]?.status || "REVIEW";
              if (!allowed.has(eligStatus)) return false;
            }
            return true;
          });
        }),
        getHallTicketsByIds: jest.fn(async (ids) =>
          ids.map((id) => FULL_TICKETS[id]).filter(Boolean),
        ),
        getSchedulesWithSubjectsForExaminationSession: jest.fn(async () => [
          {
            examScheduleId: 77,
            subjectId: 368,
            batchId: 26,
            term: 3,
            examDate: "2026-12-03",
            examTime: "10:00:00",
            duration: "1",
            type: "Theory",
            examinationSessionSlot: {
              examinationSessionSlotId: 5,
              slotNumber: 1,
              startTime: "10:00:00",
              endTime: "11:00:00",
              durationMinutes: 60,
            },
            subjectSchedule: {
              subjectId: 368,
              subjectName: "Advanced Database Systems",
              subjectCode: "MCA305",
              subjectType: "Core",
              subjectCategory: "Theory",
              courseId: 41,
            },
          },
        ]),
        getMappedExamScheduleIdsByStudents: jest.fn(async () => new Map([[101, [77]]])),
        getStudentRoomSeatingDetailsByStudents: jest.fn(
          async () => new Map([[101, new Map([[77, { row: 1, column: 2, roomNumber: "R1" }]])]]),
        ),
      };

      await jest.unstable_mockModule(
        "../modules/examination/repository/studentHallTicketRepository.js",
        () => mockRepo,
      );

      studentHallTicketServices = await import(
        "../modules/examination/services/studentHallTicketServices.js"
      );
      studentHallTicketRoute = (
        await import("../modules/examination/routes/studentHallTicketRoute.js")
      ).default;
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test("picks both Generated + Published (excludes Not Generated / Blocked), caches schedules by cohort, resolves promoted student term, and batches seating queries", async () => {
      const result = await studentHallTicketServices.bulkPrintHallTickets(3, {
        status: ["Approved", "Ready"],
      });

      expect(result.count).toBe(2);
      expect(result.examinationSessionId).toBe(3);
      expect(result.pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");

      const parsedPdf = await PDFDocument.load(result.pdfBuffer);
      expect(parsedPdf.getPageCount()).toBe(2);
      const decodedText = extractPdfDecodedText(parsedPdf);
      expect(decodedText).toContain("TMP-2 (Temporary)");
      expect(decodedText).toContain("26MCA010");

      // Verify pagination is NOT forwarded and requireHallTicket is set
      expect(mockRepo.getStudentsByExaminationSessionId).toHaveBeenCalledWith(
        3,
        expect.objectContaining({
          status: ["Approved", "Ready"],
          requireHallTicket: true,
        }),
      );
      const repoCallFilters = mockRepo.getStudentsByExaminationSessionId.mock.calls[0][1];
      expect(repoCallFilters.page).toBeUndefined();
      expect(repoCallFilters.limit).toBeUndefined();

      // Both students share (courseId=41, sessionId=33, term=3, batchId=26) -> schedule query called ONCE, with term=3 (not promoted term=4)
      expect(mockRepo.getSchedulesWithSubjectsForExaminationSession).toHaveBeenCalledTimes(1);
      expect(mockRepo.getSchedulesWithSubjectsForExaminationSession).toHaveBeenCalledWith(
        3,
        { courseId: 41, sessionId: 33, term: 3, batchId: 26 },
        { id: "tx-bulk-print" },
      );

      // Batch mapped & seating queries called once with all student IDs
      expect(mockRepo.getMappedExamScheduleIdsByStudents).toHaveBeenCalledWith(
        [101, 102],
        [77],
        { id: "tx-bulk-print" },
      );
      expect(mockRepo.getStudentRoomSeatingDetailsByStudents).toHaveBeenCalledWith(
        [101, 102],
        [77],
        { id: "tx-bulk-print" },
      );
    });

    test("supports optional hallTicketStatus filter (Published only or Generated only)", async () => {
      const pubOnly = await studentHallTicketServices.bulkPrintHallTickets(3, {
        status: ["Approved", "Ready"],
        hallTicketStatus: ["Published"],
      });
      expect(pubOnly.count).toBe(1);

      const genOnly = await studentHallTicketServices.bulkPrintHallTickets(3, {
        status: ["Approved", "Ready"],
        hallTicketStatus: ["Generated"],
      });
      expect(genOnly.count).toBe(1);
    });

    test("returns 404 when examination session does not exist", async () => {
      await expect(
        studentHallTicketServices.bulkPrintHallTickets(999, { status: ["Approved", "Ready"] }),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("GET /studentHallTicket/bulkPrint/:examinationSessionId streams PDF with download headers and ignores page/limit", async () => {
      const app = express();
      app.use(express.json());
      app.use("/studentHallTicket", studentHallTicketRoute);

      const res = await request(app)
        .get("/studentHallTicket/bulkPrint/3?page=1&limit=10&search=&status=Approved,Ready")
        .buffer(true)
        .parse((resStream, callback) => {
          const chunks = [];
          resStream.on("data", (c) => chunks.push(c));
          resStream.on("end", () => callback(null, Buffer.concat(chunks)));
        });

      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("application/pdf");
      expect(res.headers["content-disposition"]).toBe(
        'attachment; filename="hall_tickets_Winter_2026_2.pdf"',
      );
      expect(res.headers["x-hall-ticket-count"]).toBe("2");
      expect(res.body.subarray(0, 5).toString("ascii")).toBe("%PDF-");

      const parsed = await PDFDocument.load(res.body);
      expect(parsed.getPageCount()).toBe(2);

      // Invalid hallTicketStatus triggers 400 validation error
      const invalidRes = await request(app).get(
        "/studentHallTicket/bulkPrint/3?hallTicketStatus=Invalid",
      );
      expect(invalidRes.status).toBe(400);
    });
  });
});
