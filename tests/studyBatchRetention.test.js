import { jest } from "@jest/globals";

const mockFetchScopedCourses = jest.fn();
const mockFetchScopedBatches = jest.fn();
const mockFetchBatchSectionTerms = jest.fn();
const mockFetchCourseSectionTerms = jest.fn();
const mockFetchStudentsForBatches = jest.fn();
const mockFetchStudentsByIds = jest.fn();
const mockFetchStudentProgressionSignals = jest.fn();
const mockFetchBatchDetailedEvidence = jest.fn();
const mockUpsertPromotionDecisions = jest.fn();
const mockResetProposedDecisions = jest.fn();
const mockFetchAcademicYears = jest.fn();
const mockGraduateStudents = jest.fn();
const mockPromoteStudent = jest.fn();

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_event, fn) => fn({ transaction: { id: "tx-promote" } }),
}));

const mockGetAcademicYearId = jest.fn(() => 2);

await jest.unstable_mockModule("../utility/requestContext.js", () => ({
  getAcademicYearId: mockGetAcademicYearId,
  getTenantStore: () => ({}),
}));

await jest.unstable_mockModule("../modules/student/repository/studentPromoteRepository.js", () => ({
  fetchScopedCourses: mockFetchScopedCourses,
  fetchScopedBatches: mockFetchScopedBatches,
  fetchBatchSectionTerms: mockFetchBatchSectionTerms,
  fetchCourseSectionTerms: mockFetchCourseSectionTerms,
  fetchStudentsForBatches: mockFetchStudentsForBatches,
  fetchStudentsByIds: mockFetchStudentsByIds,
  fetchStudentProgressionSignals: mockFetchStudentProgressionSignals,
  fetchBatchDetailedEvidence: mockFetchBatchDetailedEvidence,
  upsertPromotionDecisions: mockUpsertPromotionDecisions,
  resetProposedDecisions: mockResetProposedDecisions,
  fetchAcademicYears: mockFetchAcademicYears,
  graduateStudents: mockGraduateStudents,
}));

await jest.unstable_mockModule("../modules/student/services/studentService.js", () => ({
  promoteStudent: mockPromoteStudent,
}));

const promoteService = await import("../modules/student/services/studentPromoteServices.js");

const COURSES = [
  {
    courseId: 10,
    courseName: "B.Tech CSE",
    courseCode: "BTCSE",
    courseDuration: 4,
    totalTerms: 8,
    termType: "Semester",
    isActive: true,
  },
];

const ACADEMIC_YEARS = [
  { academicYearId: 1, yearTitle: "2024-25", startingDate: "2024-07-01", endingDate: "2025-06-30", isActive: false },
  { academicYearId: 2, yearTitle: "2025-26", startingDate: "2025-07-01", endingDate: "2026-06-30", isActive: true },
  { academicYearId: 3, yearTitle: "2026-27", startingDate: "2026-07-01", endingDate: "2027-06-30", isActive: false },
];

const COURSE_SECTION_TERMS = [
  {
    classSectionTermId: 241,
    classSectionsId: 2401,
    term: 1,
    classSection: { classSectionsId: 2401, courseId: 10, batchId: 24, sessionId: 1, academicYearId: 1, section: "A" },
  },
  {
    classSectionTermId: 242,
    classSectionsId: 2401,
    term: 2,
    classSection: { classSectionsId: 2401, courseId: 10, batchId: 24, sessionId: 1, academicYearId: 1, section: "A" },
  },
  {
    classSectionTermId: 251,
    classSectionsId: 2501,
    term: 1,
    classSection: { classSectionsId: 2501, courseId: 10, batchId: 25, sessionId: 2, academicYearId: 2, section: "A" },
  },
  {
    classSectionTermId: 252,
    classSectionsId: 2501,
    term: 2,
    classSection: { classSectionsId: 2501, courseId: 10, batchId: 25, sessionId: 2, academicYearId: 2, section: "A" },
  },
  {
    classSectionTermId: 253,
    classSectionsId: 2502,
    term: 3,
    classSection: { classSectionsId: 2502, courseId: 10, batchId: 25, sessionId: 2, academicYearId: 3, section: "A" },
  },
];

describe("Study batch retention & repeat isolation in studentPromoteServices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchScopedCourses.mockResolvedValue(COURSES);
    mockFetchCourseSectionTerms.mockResolvedValue(COURSE_SECTION_TERMS);
    mockFetchAcademicYears.mockResolvedValue(ACADEMIC_YEARS);
    mockUpsertPromotionDecisions.mockImplementation(async (entries) => entries);
    mockPromoteStudent.mockResolvedValue({ promotion: { current: { studyBatchId: 25 } } });
  });

  it("isolates retained Batch 24 student in Batch 25 from old Batch 24 fail history and results", async () => {
    mockGetAcademicYearId.mockReturnValue(2);
    mockFetchScopedBatches.mockResolvedValue([
      {
        batchId: 25,
        sessionId: 2,
        batch: 2025,
        status: "published",
        session: { sessionId: 2, sessionName: "2025", academicYearId: 2, courseId: 10, course: COURSES[0] },
      },
    ]);
    mockFetchBatchSectionTerms.mockResolvedValue(
      COURSE_SECTION_TERMS.filter((st) => st.classSection.batchId === 25),
    );
    mockFetchStudentsForBatches.mockResolvedValue([
      {
        studentId: 7001,
        scholarNumber: "BTCSE/2024/001",
        firstName: "Tony",
        lastName: "Stark",
        courseId: 10,
        batchId: 24,
        studyBatchId: 25,
        sessionId: 2,
        classSectionTermId: 252,
        studentStatus: "active",
        studentClassSectionTerm: {
          classSectionTermId: 252,
          classSectionsId: 2501,
          term: 2,
          classSection: { classSectionsId: 2501, section: "A", academicYearId: 2, sessionId: 2 },
        },
      },
    ]);
    mockFetchStudentProgressionSignals.mockResolvedValue({
      histories: [
        {
          id: 30,
          studentId: 7001,
          batchId: 24,
          studyBatchId: 25,
          classSectionsId: 2501,
          classSectionTermId: 252,
          currentTerm: 2,
          status: "current",
          decisionStatus: null,
          decisionAction: null,
          createdAt: "2026-01-10T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 252, term: 2 },
          classSection: { classSectionsId: 2501, academicYearId: 2, sessionId: 2, section: "A" },
        },
        {
          id: 29,
          studentId: 7001,
          batchId: 24,
          studyBatchId: 25,
          classSectionsId: 2501,
          classSectionTermId: 251,
          currentTerm: 1,
          status: "passed",
          decisionStatus: "CONFIRMED",
          decisionAction: "PROMOTE",
          createdAt: "2025-07-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 251, term: 1 },
          classSection: { classSectionsId: 2501, academicYearId: 2, sessionId: 2, section: "A" },
        },
        {
          id: 12,
          studentId: 7001,
          batchId: 24,
          studyBatchId: 24,
          classSectionsId: 2401,
          classSectionTermId: 242,
          currentTerm: 2,
          status: "failed",
          decisionStatus: "CONFIRMED",
          decisionAction: "RETAIN",
          createdAt: "2025-05-01T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 242, term: 2 },
          classSection: { classSectionsId: 2401, academicYearId: 1, sessionId: 1, section: "A" },
        },
      ],
      decisions: [
        {
          id: 12,
          studentId: 7001,
          batchId: 24,
          studyBatchId: 24,
          currentTerm: 2,
          targetTerm: 1,
          targetClassSectionTermId: 251,
          decisionStatus: "CONFIRMED",
          decisionAction: "RETAIN",
        },
      ],
      results: [
        {
          studentResultId: 902,
          studentId: 7001,
          term: 2,
          resultStatus: "PASS",
          publishedAt: "2026-05-20T00:00:00.000Z",
          percentage: 74,
          createdAt: "2026-05-20T00:00:00.000Z",
        },
        {
          studentResultId: 502,
          studentId: 7001,
          term: 2,
          resultStatus: "FAIL",
          publishedAt: "2025-05-01T00:00:00.000Z",
          percentage: 28,
          createdAt: "2025-05-01T00:00:00.000Z",
        },
      ],
      overdueInvoices: [],
    });
    mockFetchBatchDetailedEvidence.mockResolvedValue({
      resultItems: [
        {
          studentResultItemId: 88,
          studentId: 7001,
          curriculumSubjectTermMappingId: 12,
          assessmentPlanComponentId: 1,
          maximumMarks: 100,
          obtainedMarks: 74,
          status: "PASS",
          creditEarned: 4,
          attempt: 2,
          createdAt: "2026-05-15T00:00:00.000Z",
          curriculumSubjectTermMapping: { term: 2, credit: 4, subjectId: 5, subject: { subjectId: 5, subjectName: "Math" } },
        },
        {
          studentResultItemId: 44,
          studentId: 7001,
          curriculumSubjectTermMappingId: 12,
          assessmentPlanComponentId: 1,
          maximumMarks: 100,
          obtainedMarks: 22,
          status: "FAIL",
          creditEarned: 0,
          attempt: 1,
          createdAt: "2025-04-20T00:00:00.000Z",
          curriculumSubjectTermMapping: { term: 2, credit: 4, subjectId: 5, subject: { subjectId: 5, subjectName: "Math" } },
        },
      ],
      attendanceRows: [
        { studentId: 7001, classSectionTermId: 252, attendanceStatus: "Present" },
        { studentId: 7001, classSectionTermId: 242, attendanceStatus: "Absent" },
      ],
      regulation: { minimumAttendance: 75 },
    });

    const details = await promoteService.getBatchProgressionDetails(25, { academicYearId: 2 });
    expect(details.students).toHaveLength(1);
    const row = details.students[0];
    expect(row.admissionBatchId).toBe(24);
    expect(row.studyBatchId).toBe(25);
    expect(row.bucket).toBe("TO_PROMOTE");
    expect(row.resultStatus).toBe("PASS");
    expect(row.attendance.percentage).toBe(100);
    expect(row.academicResults.failedSubjects).toBe(0);
    expect(row.proposedDecision.action).toBe("PROMOTE");
  });

  it("errors if next-batch repeat section is missing on odd-sem RETAIN, and executes Sem 1 RETAIN into Batch 25 repeat section when present", async () => {
    mockGetAcademicYearId.mockReturnValue(1);
    mockFetchScopedBatches.mockResolvedValue([
      {
        batchId: 24,
        sessionId: 1,
        batch: 2024,
        status: "published",
        session: { sessionId: 1, sessionName: "2024", academicYearId: 1, courseId: 10, course: COURSES[0] },
      },
    ]);
    mockFetchBatchSectionTerms.mockResolvedValue(
      COURSE_SECTION_TERMS.filter((st) => st.classSection.batchId === 24),
    );
    mockFetchStudentsForBatches.mockResolvedValue([
      {
        studentId: 7002,
        scholarNumber: "BTCSE/2024/002",
        firstName: "Peter",
        lastName: "Parker",
        courseId: 10,
        batchId: 24,
        studyBatchId: 24,
        sessionId: 1,
        classSectionTermId: 241,
        studentStatus: "active",
        studentClassSectionTerm: {
          classSectionTermId: 241,
          classSectionsId: 2401,
          term: 1,
          classSection: { classSectionsId: 2401, section: "A", academicYearId: 1, sessionId: 1 },
        },
      },
    ]);
    mockFetchStudentProgressionSignals.mockResolvedValue({
      histories: [
        {
          id: 51,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          classSectionsId: 2401,
          classSectionTermId: 241,
          currentTerm: 1,
          status: "current",
          createdAt: "2024-07-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 241, term: 1 },
          classSection: { classSectionsId: 2401, academicYearId: 1, sessionId: 1, section: "A" },
        },
      ],
      decisions: [],
      results: [],
      overdueInvoices: [],
    });
    mockFetchBatchDetailedEvidence.mockResolvedValue({ resultItems: [], attendanceRows: [], regulation: null });

    // Without Batch 25 repeat section -> stages PROPOSED RETAIN (null targetClassSectionTermId), and execute fails cleanly
    mockFetchCourseSectionTerms.mockResolvedValueOnce(
      COURSE_SECTION_TERMS.filter((st) => st.classSection.batchId === 24),
    );
    const stagedMissingRepeat = await promoteService.saveBatchProposedDecisions(
      24,
      { studentIds: [7002], action: "RETAIN", decisionReason: "Odd sem retain missing batch" },
      9,
    );
    expect(stagedMissingRepeat.decisions[0]).toMatchObject({
      batchId: 24,
      studyBatchId: 24,
      studentId: 7002,
      currentTerm: 1,
      targetTerm: 1,
      targetClassSectionTermId: null,
      decisionStatus: "PROPOSED",
      decisionAction: "RETAIN",
    });

    const missingRepeatSignals = {
      histories: [
        {
          id: 51,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          classSectionsId: 2401,
          classSectionTermId: 241,
          currentTerm: 1,
          status: "current",
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Odd sem retain missing batch",
          createdAt: "2024-07-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 241, term: 1 },
          classSection: { classSectionsId: 2401, academicYearId: 1, sessionId: 1, section: "A" },
        },
      ],
      decisions: [
        {
          id: 51,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          currentTerm: 1,
          targetTerm: 1,
          targetClassSectionTermId: null,
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Odd sem retain missing batch",
        },
      ],
      results: [],
      overdueInvoices: [],
    };

    mockFetchCourseSectionTerms.mockResolvedValueOnce(
      COURSE_SECTION_TERMS.filter((st) => st.classSection.batchId === 24),
    );
    mockFetchStudentProgressionSignals.mockResolvedValueOnce(missingRepeatSignals);
    const reviewMissingRepeat = await promoteService.reviewProgression({ batchId: 24 });
    expect(reviewMissingRepeat.summary.canConfirm).toBe(false);
    expect(reviewMissingRepeat.students[0].validationErrors).toEqual([
      "Target next-batch repeat section is not configured for student 7002",
    ]);

    mockFetchCourseSectionTerms.mockResolvedValueOnce(
      COURSE_SECTION_TERMS.filter((st) => st.classSection.batchId === 24),
    );
    mockFetchStudentProgressionSignals.mockResolvedValueOnce(missingRepeatSignals);
    await expect(
      promoteService.executeProgression({ batchId: 24 }, 9),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("Target next-batch repeat section is not configured"),
    });

    // With Batch 25 Sem 1 section (251) present -> stages RETAIN for Sem 1 -> Batch 25 Sem 1
    const savedOddRetain = await promoteService.saveBatchProposedDecisions(
      24,
      { studentIds: [7002], action: "RETAIN", decisionReason: "Odd sem retain with junior batch" },
      9,
    );
    expect(savedOddRetain.decisions[0]).toMatchObject({
      batchId: 24,
      studyBatchId: 24,
      studentId: 7002,
      currentTerm: 1,
      targetTerm: 1,
      targetClassSectionTermId: 251,
      decisionStatus: "PROPOSED",
      decisionAction: "RETAIN",
    });

    mockFetchStudentProgressionSignals.mockResolvedValueOnce({
      histories: [
        {
          id: 51,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          classSectionsId: 2401,
          classSectionTermId: 241,
          currentTerm: 1,
          status: "current",
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Odd sem retain with junior batch",
          createdAt: "2024-07-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 241, term: 1 },
          classSection: { classSectionsId: 2401, academicYearId: 1, sessionId: 1, section: "A" },
        },
      ],
      decisions: [
        {
          id: 51,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          currentTerm: 1,
          targetTerm: 1,
          targetClassSectionTermId: 251,
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Odd sem retain with junior batch",
        },
      ],
      results: [],
      overdueInvoices: [],
    });

    const execOdd = await promoteService.executeProgression({ batchId: 24 }, 9);
    expect(execOdd.countsByAction).toEqual({ RETAIN: 1 });
    expect(mockPromoteStudent).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 7002,
        classSectionTermId: 251,
        isYearRepeat: true,
        previousHistoryStatus: "failed",
        decision: expect.objectContaining({
          batchId: 24,
          studyBatchId: 24,
          currentTerm: 1,
          targetTerm: 1,
          targetClassSectionTermId: 251,
          decisionAction: "RETAIN",
          decisionStatus: "CONFIRMED",
        }),
      }),
    );

    // Now place student in year-end Sem 2 (AY 1) and execute RETAIN -> moves to Batch 25 Sem 1 (251)
    mockPromoteStudent.mockClear();
    mockFetchStudentsForBatches.mockResolvedValue([
      {
        studentId: 7002,
        scholarNumber: "BTCSE/2024/002",
        firstName: "Peter",
        lastName: "Parker",
        courseId: 10,
        batchId: 24,
        studyBatchId: 24,
        sessionId: 1,
        classSectionTermId: 242,
        studentStatus: "active",
        studentClassSectionTerm: {
          classSectionTermId: 242,
          classSectionsId: 2401,
          term: 2,
          classSection: { classSectionsId: 2401, section: "A", academicYearId: 1, sessionId: 1 },
        },
      },
    ]);
    mockFetchStudentProgressionSignals.mockResolvedValue({
      histories: [
        {
          id: 52,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          classSectionsId: 2401,
          classSectionTermId: 242,
          currentTerm: 2,
          status: "current",
          createdAt: "2025-01-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 242, term: 2 },
          classSection: { classSectionsId: 2401, academicYearId: 1, sessionId: 1, section: "A" },
        },
      ],
      decisions: [
        {
          id: 52,
          studentId: 7002,
          batchId: 24,
          studyBatchId: 24,
          currentTerm: 2,
          targetTerm: 1,
          targetClassSectionTermId: 251,
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Failed Year 1",
        },
      ],
      results: [
        {
          studentResultId: 801,
          studentId: 7002,
          term: 2,
          resultStatus: "FAIL",
          publishedAt: "2025-05-01T00:00:00.000Z",
          createdAt: "2025-05-01T00:00:00.000Z",
        },
      ],
      overdueInvoices: [],
    });

    const exec = await promoteService.executeProgression({ batchId: 24 }, 9);
    expect(exec.processedCount).toBe(1);
    expect(exec.countsByAction).toEqual({ RETAIN: 1 });
    expect(mockPromoteStudent).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 7002,
        classSectionTermId: 251,
        isYearRepeat: true,
        previousHistoryStatus: "failed",
        decision: expect.objectContaining({
          batchId: 24,
          studyBatchId: 24,
          decisionAction: "RETAIN",
          decisionStatus: "CONFIRMED",
          targetTerm: 1,
          targetClassSectionTermId: 251,
        }),
      }),
    );
  });

  it("allows COMPLETE_PROGRAMME and labels RETAIN properly for final-term failed students, and resolves repeat section when AY is null/shared", async () => {
    mockGetAcademicYearId.mockReturnValue(2);
    mockGraduateStudents.mockResolvedValue(1);
    mockFetchScopedBatches.mockResolvedValue([
      {
        batchId: 22,
        sessionId: 1,
        batch: 2022,
        status: "published",
        session: { sessionId: 1, sessionName: "2022", academicYearId: 1, courseId: 10, course: COURSES[0] },
      },
    ]);
    const finalBatchSectionTerms = [
      {
        classSectionTermId: 228,
        classSectionsId: 2204,
        term: 8,
        classSection: {
          classSectionsId: 2204,
          courseId: 10,
          batchId: 22,
          sessionId: 1,
          academicYearId: 2,
          section: "A",
          batch: { batchId: 22, batch: 2022 },
          classSession: { sessionId: 1, academicYearId: 1 },
        },
      },
    ];
    const sharedSessionRepeatPool = [
      ...finalBatchSectionTerms,
      {
        classSectionTermId: 237,
        classSectionsId: 2304,
        term: 7,
        classSection: {
          classSectionsId: 2304,
          courseId: 10,
          batchId: 23,
          sessionId: 1,
          academicYearId: null,
          section: "A",
          batch: { batchId: 23, batch: 2023 },
          classSession: { sessionId: 1, academicYearId: 1 },
        },
      },
    ];
    mockFetchBatchSectionTerms.mockResolvedValue(finalBatchSectionTerms);
    mockFetchCourseSectionTerms.mockResolvedValue(sharedSessionRepeatPool);
    mockFetchAcademicYears.mockResolvedValue([
      { academicYearId: 1, yearTitle: "2024-25", startingDate: "2024-07-01", endingDate: "2025-06-30", isActive: false },
      { academicYearId: 2, yearTitle: "2025-26", startingDate: "2025-07-01", endingDate: "2026-06-30", isActive: true },
      { academicYearId: 3, yearTitle: "2026-27", startingDate: "2026-07-01", endingDate: "2027-06-30", isActive: false },
    ]);
    mockFetchStudentsForBatches.mockResolvedValue([
      {
        studentId: 7009,
        scholarNumber: "BTCSE/2022/009",
        firstName: "Bruce",
        lastName: "Banner",
        courseId: 10,
        batchId: 22,
        studyBatchId: 22,
        sessionId: 1,
        classSectionTermId: 228,
        studentStatus: "active",
        studentClassSectionTerm: {
          classSectionTermId: 228,
          classSectionsId: 2204,
          term: 8,
          classSection: {
            classSectionsId: 2204,
            section: "A",
            academicYearId: 2,
            sessionId: 1,
            classSession: { sessionId: 1, academicYearId: 1 },
          },
        },
      },
    ]);
    mockFetchStudentProgressionSignals.mockResolvedValue({
      histories: [
        {
          id: 99,
          studentId: 7009,
          batchId: 22,
          studyBatchId: 22,
          classSectionsId: 2204,
          classSectionTermId: 228,
          currentTerm: 8,
          status: "current",
          createdAt: "2026-01-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 228, term: 8 },
          classSection: { classSectionsId: 2204, academicYearId: 2, sessionId: 1, section: "A" },
        },
      ],
      decisions: [],
      results: [
        {
          studentResultId: 990,
          studentId: 7009,
          term: 8,
          resultStatus: "FAIL",
          publishedAt: "2026-05-01T00:00:00.000Z",
          createdAt: "2026-05-01T00:00:00.000Z",
        },
      ],
      overdueInvoices: [],
    });
    mockFetchBatchDetailedEvidence.mockResolvedValue({
      resultItems: [
        {
          studentResultItemId: 991,
          studentId: 7009,
          curriculumSubjectTermMappingId: 88,
          assessmentPlanComponentId: 1,
          maximumMarks: 100,
          obtainedMarks: 25,
          status: "FAIL",
          creditEarned: 0,
          attempt: 1,
          createdAt: "2026-04-20T00:00:00.000Z",
          curriculumSubjectTermMapping: {
            term: 8,
            credit: 4,
            subjectId: 8,
            subject: { subjectId: 8, subjectName: "Capstone" },
          },
        },
      ],
      attendanceRows: [{ studentId: 7009, classSectionTermId: 228, attendanceStatus: "Present" }],
      regulation: null,
    });

    const details = await promoteService.getBatchProgressionDetails(22, { academicYearId: 2 });
    expect(details.students[0].targetTerm).toBeNull();
    expect(details.students[0].targetTermName).toBe("Graduation");
    expect(details.students[0].proposedDecision.action).toBe("COMPLETE_PROGRAMME");

    const review = await promoteService.reviewProgression({ batchId: 22 });
    expect(review.summary.invalidCount).toBe(0);
    expect(review.summary.canConfirm).toBe(true);

    // Override to RETAIN -> should label Semester 7 and resolve repeat section 237 despite shared session AY
    mockFetchStudentProgressionSignals.mockResolvedValueOnce({
      histories: [
        {
          id: 99,
          studentId: 7009,
          batchId: 22,
          studyBatchId: 22,
          classSectionsId: 2204,
          classSectionTermId: 228,
          currentTerm: 8,
          status: "current",
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Failed final project",
          createdAt: "2026-01-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 228, term: 8 },
          classSection: { classSectionsId: 2204, academicYearId: 2, sessionId: 1, section: "A" },
        },
      ],
      decisions: [
        {
          id: 99,
          studentId: 7009,
          batchId: 22,
          studyBatchId: 22,
          currentTerm: 8,
          targetTerm: 7,
          targetClassSectionTermId: 237,
          decisionStatus: "PROPOSED",
          decisionAction: "RETAIN",
          decisionReason: "Failed final project",
        },
      ],
      results: [
        {
          studentResultId: 990,
          studentId: 7009,
          term: 8,
          resultStatus: "FAIL",
          publishedAt: "2026-05-01T00:00:00.000Z",
          createdAt: "2026-05-01T00:00:00.000Z",
        },
      ],
      overdueInvoices: [],
    });

    const retainedDetails = await promoteService.getBatchProgressionDetails(22, { academicYearId: 2 });
    expect(retainedDetails.students[0].targetTerm).toBe(7);
    expect(retainedDetails.students[0].targetTermName).toBe("Semester 7");
    expect(retainedDetails.students[0].proposedDecision.action).toBe("RETAIN");

    const savedRetain = await promoteService.saveBatchProposedDecisions(
      22,
      { studentIds: [7009], action: "RETAIN", decisionReason: "Failed final project" },
      9,
    );
    expect(savedRetain.decisions[0].targetClassSectionTermId).toBe(237);
    expect(savedRetain.decisions[0].targetTerm).toBe(7);
  });

  it("keeps Overview and Review counts aligned when a junior batch has a retained student enrolled for the next AY", async () => {
    mockGetAcademicYearId.mockReturnValue(2);
    mockFetchScopedBatches.mockResolvedValue([
      {
        batchId: 25,
        sessionId: 2,
        batch: 2025,
        status: "published",
        session: { sessionId: 2, sessionName: "2025", academicYearId: 2, courseId: 10, course: COURSES[0] },
      },
    ]);
    mockFetchBatchSectionTerms.mockResolvedValue(
      COURSE_SECTION_TERMS.filter((st) => st.classSection.batchId === 25),
    );
    mockFetchStudentsForBatches.mockResolvedValue([
      {
        studentId: 7010,
        scholarNumber: "BTCSE/2025/010",
        firstName: "Regular",
        lastName: "Student",
        courseId: 10,
        batchId: 25,
        studyBatchId: 25,
        sessionId: 2,
        classSectionTermId: 251,
        studentStatus: "active",
        studentClassSectionTerm: {
          classSectionTermId: 251,
          classSectionsId: 2501,
          term: 1,
          classSection: { classSectionsId: 2501, section: "A", academicYearId: 2, sessionId: 2 },
        },
      },
      {
        // Senior Batch 24 student retained into Batch 25 Sem 3 (AY 3 = 2026-27) while viewing AY 2 (2025-26)
        studentId: 7011,
        scholarNumber: "BTCSE/2024/011",
        firstName: "Incoming",
        lastName: "Retained",
        courseId: 10,
        batchId: 24,
        studyBatchId: 25,
        sessionId: 2,
        classSectionTermId: 253,
        studentStatus: "active",
        studentClassSectionTerm: {
          classSectionTermId: 253,
          classSectionsId: 2502,
          term: 3,
          classSection: { classSectionsId: 2502, section: "A", academicYearId: 3, sessionId: 2 },
        },
      },
    ]);
    mockFetchStudentProgressionSignals.mockResolvedValue({
      histories: [
        {
          id: 110,
          studentId: 7010,
          batchId: 25,
          studyBatchId: 25,
          classSectionsId: 2501,
          classSectionTermId: 251,
          currentTerm: 1,
          status: "current",
          createdAt: "2025-07-05T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 251, term: 1 },
          classSection: { classSectionsId: 2501, academicYearId: 2, sessionId: 2, section: "A" },
        },
        {
          id: 111,
          studentId: 7011,
          batchId: 24,
          studyBatchId: 25,
          classSectionsId: 2502,
          classSectionTermId: 253,
          currentTerm: 3,
          status: "current",
          createdAt: "2026-06-20T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 253, term: 3 },
          classSection: { classSectionsId: 2502, academicYearId: 3, sessionId: 2, section: "A" },
        },
        {
          id: 109,
          studentId: 7011,
          batchId: 24,
          studyBatchId: 24,
          classSectionsId: 2402,
          classSectionTermId: 243,
          currentTerm: 3,
          status: "failed",
          decisionStatus: "CONFIRMED",
          decisionAction: "RETAIN",
          createdAt: "2026-05-01T00:00:00.000Z",
          classSectionTerm: { classSectionTermId: 243, term: 3 },
          classSection: { classSectionsId: 2402, academicYearId: 2, sessionId: 1, section: "A" },
        },
      ],
      decisions: [],
      results: [],
      overdueInvoices: [],
    });
    mockFetchBatchDetailedEvidence.mockResolvedValue({ resultItems: [], attendanceRows: [], regulation: null });

    const ovAy2 = await promoteService.getPromotionOverview({ academicYearId: 2 });
    const detAy2 = await promoteService.getBatchProgressionDetails(25, { academicYearId: 2 });
    expect(ovAy2.programmes[0].batches[0].students).toBe(1);
    expect(ovAy2.programmes[0].batches[0].progress.advancedOrCompleted).toBe(0);
    expect(detAy2.counts.students).toBe(1);

    const ovAy3 = await promoteService.getPromotionOverview({ academicYearId: 3 });
    const detAy3 = await promoteService.getBatchProgressionDetails(25, { academicYearId: 3 });
    expect(ovAy3.programmes[0].batches[0].students).toBe(1);
    expect(detAy3.counts.students).toBe(1);
    expect(detAy3.students[0].studentId).toBe(7011);
  });
});
