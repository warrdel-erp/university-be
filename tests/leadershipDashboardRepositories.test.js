import { jest } from "@jest/globals";
import { requestContext } from "../utility/requestContext.js";
import * as model from "../models/index.js";

const studentRepo = await import(
  "../modules/leadership-dashboard/repository/leadershipStudentRepository.js"
);
const overviewRepo = await import(
  "../modules/leadership-dashboard/repository/leadershipOverviewRepository.js"
);
const academicRepo = await import(
  "../modules/leadership-dashboard/repository/leadershipAcademicRepository.js"
);
const examRepo = await import(
  "../modules/leadership-dashboard/repository/leadershipExamRepository.js"
);
const financeRepo = await import(
  "../modules/leadership-dashboard/repository/leadershipFinanceRepository.js"
);
const attentionRepo = await import(
  "../modules/leadership-dashboard/repository/leadershipAttentionRepository.js"
);

function runWithTenant(fn) {
  return requestContext.run(
    { universityId: 1, instituteId: 2, academicYearId: 60, userId: 10 },
    fn,
  );
}

describe("Leadership Dashboard Repositories (Aggregation & Null-Safety)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("computes student strength, YoY growth, withdrawals, graduated, and intakeCapacity", async () => {
    jest.spyOn(model.acedmicYearModel, "findAll").mockResolvedValue([
      { academicYearId: 60, yearTitle: "2026-27", startingDate: "2026-07-01", endingDate: "2027-06-30", isActive: true },
      { academicYearId: 59, yearTitle: "2025-26", startingDate: "2025-07-01", endingDate: "2026-06-30", isActive: false },
    ]);
    jest.spyOn(model.courseModel, "findAll").mockResolvedValue([
      { courseId: 1, courseName: "B.Tech", courseCode: "BT" },
    ]);
    jest.spyOn(model.batchModel, "findAll").mockResolvedValue([
      { batchId: 11, sessionId: 101, intakeCapacity: 120, status: "published", "session.courseId": 1, "session.academicYearId": 60 },
    ]);
    jest.spyOn(model.studentModel, "findAll").mockResolvedValue([
      { studentId: 1, courseId: 1, batchId: 11, sessionId: 101, studentStatus: "active", admisssionDate: "2026-08-01", createdAt: "2026-08-01", updatedAt: "2026-08-01", "studentSession.academicYearId": 60 },
      { studentId: 2, courseId: 1, batchId: 10, sessionId: 100, studentStatus: "active", admisssionDate: "2025-08-01", createdAt: "2025-08-01", updatedAt: "2025-08-01", "studentSession.academicYearId": 59 },
      { studentId: 3, courseId: 1, batchId: 10, sessionId: 100, studentStatus: "Cancel Student", admisssionDate: "2025-08-01", cancelDate: "2026-09-10", createdAt: "2025-08-01", updatedAt: "2026-09-10", "studentSession.academicYearId": 59 },
      { studentId: 4, courseId: 1, batchId: 9, sessionId: 99, studentStatus: "graduated", admisssionDate: "2023-08-01", createdAt: "2023-08-01", updatedAt: "2026-08-15", "studentSession.academicYearId": 57 },
    ]);

    const result = await runWithTenant(() =>
      studentRepo.getStudentStrengthAndAdmissions({ academicYearId: 60, years: 3, groupBy: "intake" }),
    );

    expect(result.summary.activeStudents).toBe(2);
    expect(result.summary.newEnrolments).toBe(1);
    expect(result.summary.withdrawals).toBe(1);
    expect(result.summary.graduated).toBe(1);
    expect(result.intake.available).toBe(true);
    expect(result.intake.approvedIntake).toBe(120);
    expect(result.intake.enrolled).toBe(1);
    expect(result.intake.vacantSeats).toBe(119);
    expect(result.programmeBreakdown.rows[0].approvedIntake).toBe(120);
  });

  it("computes finance fee collection, overdue, >90d, and cumulative FY graph while flagging expenditure unavailable", async () => {
    jest.spyOn(model.studentFeeInvoiceModel, "findAll").mockResolvedValue([
      { studentFeeInvoiceId: 1, total: "1000.00", paidAmount: "1000.00", dueDate: "2026-08-01", paymentStatus: "paid" },
      { studentFeeInvoiceId: 2, total: "500.00", paidAmount: "200.00", dueDate: "2026-10-01", paymentStatus: "partial" },
      { studentFeeInvoiceId: 3, total: "400.00", paidAmount: "0.00", dueDate: "2026-07-01", paymentStatus: "unpaid" },
    ]);
    jest.spyOn(model.studentFeePaymentModel, "findAll").mockResolvedValue([
      { studentFeePaymentId: 1, amount: "1000.00", paymentDate: "2026-04-15" },
      { studentFeePaymentId: 2, amount: "200.00", paymentDate: "2026-05-10" },
    ]);

    const result = await runWithTenant(() =>
      financeRepo.getFinancePerformanceData({ fy: "FY 2026-27", cumulative: true, date: "2026-12-04" }),
    );

    expect(result.incomeExpenditure.available).toBe(false);
    expect(result.feeCollection.available).toBe(true);
    expect(result.feeCollection.dueDemand).toBe(1900);
    expect(result.feeCollection.collected).toBe(1200);
    expect(result.feeCollection.overdue).toBe(700);
    expect(result.feeCollection.beyond90Days).toBe(400);
    expect(result.feeCollection.monthlyGraph[0].amount).toBe(1000);
    expect(result.feeCollection.monthlyGraph[1].amount).toBe(1200);
  });

  it("computes examination pass %, backlogs, publication coverage, and flags OBE attainment unavailable", async () => {
    jest.spyOn(model.courseModel, "findAll").mockResolvedValue([{ courseId: 1, courseName: "B.Tech" }]);
    jest.spyOn(model.examinationSessionModel, "findAll").mockResolvedValue([
      { examinationSessionId: 2, sessionName: "End Sem 2026", examStartDate: "2026-11-01", status: "Published" },
      { examinationSessionId: 1, sessionName: "End Sem 2025", examStartDate: "2025-11-01", status: "Published" },
    ]);
    jest.spyOn(model.examinationSessionTermModel, "findAll").mockResolvedValue([
      { examinationSessionId: 2, courseId: 1, sessionId: 10, term: 1, "session.academicYearId": 60 },
      { examinationSessionId: 2, courseId: 1, sessionId: 10, term: 3, "session.academicYearId": 60 },
    ]);
    jest.spyOn(model.studentResultModel, "findAll").mockResolvedValue([
      { studentResultId: 1, examinationSessionId: 2, studentId: 101, courseId: 1, term: 1, grade: "A", gradePoint: 9, gradingId: 1, resultStatus: "Published", "session.academicYearId": 60 },
      { studentResultId: 2, examinationSessionId: 2, studentId: 102, courseId: 1, term: 1, grade: "F", gradePoint: 0, gradingId: 1, resultStatus: "Published", "session.academicYearId": 60 },
      { studentResultId: 3, examinationSessionId: 1, studentId: 101, courseId: 1, term: 1, grade: "B", gradePoint: 8, gradingId: 1, resultStatus: "Published", "session.academicYearId": 59 },
    ]);
    jest.spyOn(model.gradingGradeModel, "findAll").mockResolvedValue([
      { gradingId: 1, grade: "A", isPass: true },
      { gradingId: 1, grade: "B", isPass: true },
      { gradingId: 1, grade: "F", isPass: false },
    ]);
    jest.spyOn(model.studentModel, "count").mockResolvedValue(10);
    jest.spyOn(model.poModel, "count").mockResolvedValue(8);

    const result = await runWithTenant(() =>
      examRepo.getExaminationAnalyticsData({ academicYearId: 60, term: "odd", cycles: 5, obeType: "PO" }),
    );

    expect(result.summary.activeBacklogsStudents).toBe(1);
    expect(result.summary.activeBacklogsPct).toBe(10);
    expect(result.summary.eligibleCohorts).toBe(2);
    expect(result.summary.publishedCohorts).toBe(1);
    expect(result.summary.resultPublicationCoveragePct).toBe(50);
    expect(result.summary.latestPassPct).toBe(50);
    expect(result.obe.definedCount).toBe(8);
    expect(result.obe.attainmentAvailable).toBe(false);
  });

  it("computes academic performance breakdown and risk count from regulation threshold", async () => {
    jest.spyOn(model.acedmicYearModel, "findAll").mockResolvedValue([
      { academicYearId: 60, yearTitle: "2026-27", startingDate: "2026-07-01", endingDate: "2027-06-30", isActive: true },
    ]);
    jest.spyOn(model.courseModel, "findAll").mockResolvedValue([
      { courseId: 1, courseName: "B.Tech", departmentId: 5 },
    ]);
    jest.spyOn(model.departmentModel, "findAll").mockResolvedValue([
      { departmentId: 5, departmentName: "Engineering" },
    ]);
    jest.spyOn(model.timeTableCellDateWiseModel, "findAll").mockResolvedValue([
      { timeTableCellDateWiseId: 100, date: "2026-08-10", "timeTableCell.timeTableRoutine.courseId": 1, "timeTableCell.timeTableRoutine.timeTableCourse.departmentId": 5 },
      { timeTableCellDateWiseId: 101, date: "2026-08-11", "timeTableCell.timeTableRoutine.courseId": 1, "timeTableCell.timeTableRoutine.timeTableCourse.departmentId": 5 },
    ]);
    jest.spyOn(model.academicRegulationCourseMappingModel, "findAll").mockResolvedValue([
      { batchId: 11, "academicRegulation.minimumAttendance": "75.00", "batch.session.courseId": 1 },
    ]);
    jest.spyOn(model.attendanceModel, "findAll").mockResolvedValue([
      { attendanceId: 1, studentId: 501, timeTableCellDateWiseId: 100, attendanceStatus: "Present" },
      { attendanceId: 2, studentId: 502, timeTableCellDateWiseId: 100, attendanceStatus: "Absent" },
    ]);
    jest.spyOn(model.lessonMappingModel, "findAll").mockResolvedValue([
      { lessonMappingId: 1, topicId: 10, timeTableCellDateWiseId: 100, date: "2026-08-10", completeDate: "2026-08-10", "mappingTopic.lessonTopic.lessonSubject.courseId": 1 },
    ]);
    jest.spyOn(model.topicModel, "findAll").mockResolvedValue([
      { topicId: 10, lessonId: 1, "lessonTopic.lessonSubject.courseId": 1 },
      { topicId: 11, lessonId: 1, "lessonTopic.lessonSubject.courseId": 1 },
    ]);

    const result = await runWithTenant(() =>
      academicRepo.getAcademicPerformanceData({ academicYearId: 60, metric: "attendance", groupBy: "programme", date: "2026-12-04" }),
    );

    expect(result.summary.attendance.actualPct).toBe(50);
    expect(result.summary.attendance.targetPct).toBe(75);
    expect(result.summary.sessionDelivery.actualPct).toBe(50);
    expect(result.summary.syllabusCoverage.actualPct).toBe(50);
    expect(result.breakdown.rows[0].attendanceRiskCount).toBe(1);
  });

  it("computes today metrics and upcoming milestones while filtering finance items on permission", async () => {
    jest.spyOn(model.timeTableCellDateWiseModel, "findAll").mockResolvedValue([]);
    jest.spyOn(model.scheduleAssignModel, "findAll").mockResolvedValue([
      { scheduleAssignId: 1, userId: 101 },
      { scheduleAssignId: 2, userId: 102 },
    ]);
    jest.spyOn(model.teacherAttendeceModel, "findAll").mockResolvedValue([{ scheduleAssignId: 1 }]);
    jest.spyOn(model.leaveRequestModel, "findAll").mockResolvedValue([{ userId: 102 }]);
    jest.spyOn(model.jobModel, "findAll").mockResolvedValue([]);
    jest.spyOn(model.examScheduleModel, "findAll").mockResolvedValue([]);
    jest.spyOn(model.holidayModel, "findAll").mockResolvedValue([
      { holidayId: 1, date: "2026-12-25", name: "Christmas", event: "Holiday" },
    ]);
    jest.spyOn(model.examinationSessionModel, "findAll").mockResolvedValue([]);
    const billingSpy = jest.spyOn(model.billingScheduleItemsModel, "findAll").mockResolvedValue([
      { billingScheduleItemId: 1, name: "Term Fee Due", plannedDate: "2026-12-10" },
    ]);
    jest.spyOn(model.studentFeeInvoiceModel, "findAll").mockResolvedValue([]);

    const todayResult = await runWithTenant(() =>
      overviewRepo.getInstitutionTodayData({ date: "2026-12-04" }),
    );
    expect(todayResult.employeeAttendance.scheduledEmployees).toBe(2);
    expect(todayResult.employeeAttendance.present).toBe(1);
    expect(todayResult.employeeAttendance.onLeave).toBe(1);
    expect(todayResult.employeeAttendance.absent).toBe(0);
    expect(todayResult.academicSessions.substitutes.available).toBe(false);

    const deanMilestones = await runWithTenant(() =>
      overviewRepo.getUpcomingMilestonesData({ date: "2026-12-04", days: 30, canViewFinance: false }),
    );
    expect(billingSpy).not.toHaveBeenCalled();
    expect(deanMilestones.items.some((i) => i.category === "Finance")).toBe(false);

    const adminMilestones = await runWithTenant(() =>
      overviewRepo.getUpcomingMilestonesData({ date: "2026-12-04", days: 30, canViewFinance: true }),
    );
    expect(adminMilestones.items.some((i) => i.category === "Finance")).toBe(true);
  });

  it("computes all 5 Requiring Attention groups including exam stages, ticket priority stages, behind lecture windows, finance billing, and leave approvals", async () => {
    jest.spyOn(model.amcServiceTicketModel, "findAll").mockResolvedValue([
      {
        serviceTicketId: 1,
        ticketNumber: "TKT-01",
        issue: "Critical electrical failure",
        issueType: "HARDWARE",
        priority: "CRITICAL",
        status: "OPEN",
        downtimeStartedAt: "2026-12-04",
        "ticketAsset.name": "Main Transformer",
        "ticketAssetCategory.name": "Electrical",
      },
      {
        serviceTicketId: 2,
        ticketNumber: "TKT-02",
        issue: "Lab AC issue",
        issueType: "HARDWARE",
        priority: "MEDIUM",
        status: "IN_PROGRESS",
        downtimeStartedAt: "2026-12-03",
        "ticketAsset.name": "Lab AC",
        "ticketAssetCategory.name": "HVAC",
      },
    ]);

    jest.spyOn(model.examinationSessionModel, "findAll").mockResolvedValue([
      {
        examinationSessionId: 10,
        sessionName: "Odd Sem 2026",
        status: "Published",
        examStartDate: "2026-11-01",
        examEndDate: "2026-11-15",
        evaluationStartDate: "2026-11-16",
        evaluationDeadline: "2026-11-25",
        moderationDeadline: "2026-11-28",
        resultPublicationDate: "2026-12-01",
      },
      {
        examinationSessionId: 11,
        sessionName: "Supplementary 2026",
        status: "Draft",
        examStartDate: "2026-12-20",
      },
    ]);
    jest.spyOn(model.examScheduleModel, "findAll").mockResolvedValue([
      { examinationSessionId: 10, scheduleCount: 12 },
    ]);
    jest.spyOn(model.studentHallTicketModel, "findAll").mockResolvedValue([
      { examinationSessionId: 10, hallTicketCount: 200 },
    ]);
    jest.spyOn(model.studentResultModel, "findAll").mockResolvedValue([
      { examinationSessionId: 10, resultStatus: "Generated" },
    ]);

    const billingSpy = jest.spyOn(model.billingScheduleItemsModel, "findAll").mockResolvedValue([
      { billingScheduleItemId: 5, name: "Semester Tuition Run", amount: "50000.00", plannedDate: "2026-12-01", status: "pending" },
    ]);
    jest.spyOn(model.studentFeeInvoiceModel, "count")
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(4);

    jest.spyOn(model.lectureWindowModel, "findAll").mockResolvedValue([
      {
        lectureWindowId: 21,
        userId: 301,
        subjectId: 401,
        name: "Unit 1-3 Window",
        startDate: "2026-08-01",
        endDate: "2026-11-30",
        "lectureWindowEmployee.employeeName": "Dr. Sharma",
        "lectureWindowSubject.subjectName": "Data Structures",
        "lectureWindowSubject.course.courseId": 1,
        "lectureWindowSubject.course.courseName": "B.Tech",
      },
    ]);
    jest.spyOn(model.lessonModel, "findAll").mockResolvedValue([
      { lessonId: 1, lectureWindowId: 21, "topicSession.topicId": 1 },
      { lessonId: 1, lectureWindowId: 21, "topicSession.topicId": 2 },
    ]);
    jest.spyOn(model.lessonMappingModel, "findAll").mockResolvedValue([
      { topicId: 1, completeDate: "2026-09-01" },
    ]);

    jest.spyOn(model.leaveRequestModel, "findAll").mockResolvedValue([
      {
        requestId: 77,
        userId: 301,
        startDate: "2026-12-06",
        endDate: "2026-12-07",
        totalDays: 2,
        reason: "Conference",
        "user.userName": "Dr. Sharma",
        "department.departmentName": "Computer Science",
      },
    ]);
    jest.spyOn(model.approvalRequestModel, "findAll").mockResolvedValue([
      { resourceId: 77, level: 2 },
    ]);

    const res = await runWithTenant(() =>
      attentionRepo.getLeadershipAttentionData({ date: "2026-12-04", canViewFinance: true }),
    );

    expect(res.counters.criticalExceptions).toBe(3); // 2 infra tickets + 1 course behind
    expect(res.counters.overdueObligations).toBe(1); // 1 overdue exam session
    expect(res.counters.pendingDecisions).toBe(4); // (1 billing + 2 ungenerated) + 1 leave
    expect(res.items).toHaveLength(5);

    const infra = res.items.find((i) => i.key === "infrastructure_tickets");
    expect(infra.priorityStageCounts).toEqual({ CRITICAL: 1, HIGH: 0, MEDIUM: 1, LOW: 0 });

    const exam = res.items.find((i) => i.key === "examination_status");
    expect(exam.details.sessions[0].stage).toBe("Result Publication Overdue");
    expect(exam.details.sessions[0].daysOverdue).toBe(3);

    const acad = res.items.find((i) => i.key === "academics_behind_schedule");
    expect(acad.details.behindTeachersCount).toBe(1);
    expect(acad.details.behindCoursesCount).toBe(1);

    const admin = res.items.find((i) => i.key === "admin_leave_approvals");
    expect(admin.details.requests[0].currentLevel).toBe(2);

    billingSpy.mockClear();
    const deanRes = await runWithTenant(() =>
      attentionRepo.getLeadershipAttentionData({ date: "2026-12-04", canViewFinance: false }),
    );
    expect(billingSpy).not.toHaveBeenCalled();
    expect(deanRes.items.some((i) => i.key === "finance_billing")).toBe(false);
  });

  it("treats new lifecycle deactivation statuses as inactive and counts permanent exits in withdrawals", async () => {
    jest.spyOn(model.acedmicYearModel, "findAll").mockResolvedValue([
      { academicYearId: 60, yearTitle: "2026-27", startingDate: "2026-07-01", endingDate: "2027-06-30", isActive: true },
    ]);
    jest.spyOn(model.courseModel, "findAll").mockResolvedValue([
      { courseId: 1, courseName: "B.Tech", courseCode: "BT" },
    ]);
    jest.spyOn(model.batchModel, "findAll").mockResolvedValue([]);
    jest.spyOn(model.studentModel, "findAll").mockResolvedValue([
      { studentId: 1, courseId: 1, batchId: 11, sessionId: 101, studentStatus: "active", admisssionDate: "2026-08-01", createdAt: "2026-08-01", updatedAt: "2026-08-01", "studentSession.academicYearId": 60 },
      { studentId: 2, courseId: 1, batchId: 11, sessionId: 101, studentStatus: "deactive", admisssionDate: "2026-08-01", cancelDate: "2026-09-10", createdAt: "2026-08-01", updatedAt: "2026-09-10", "studentSession.academicYearId": 60 },
      { studentId: 3, courseId: 1, batchId: 11, sessionId: 101, studentStatus: "Long Absent", admisssionDate: "2026-08-01", cancelDate: "2026-09-15", createdAt: "2026-08-01", updatedAt: "2026-09-15", "studentSession.academicYearId": 60 },
      { studentId: 4, courseId: 1, batchId: 11, sessionId: 101, studentStatus: "graduated", admisssionDate: "2026-08-01", cancelDate: "2026-09-20", createdAt: "2026-08-01", updatedAt: "2026-09-20", "studentSession.academicYearId": 60 },
      { studentId: 5, courseId: 1, batchId: 11, sessionId: 101, studentStatus: "Left Student", admisssionDate: "2026-08-01", cancelDate: "2026-09-25", createdAt: "2026-08-01", updatedAt: "2026-09-25", "studentSession.academicYearId": 60 },
    ]);

    const result = await runWithTenant(() =>
      studentRepo.getStudentStrengthAndAdmissions({ academicYearId: 60, years: 1, groupBy: "strength" }),
    );

    expect(result.summary.activeStudents).toBe(1);
    expect(result.summary.withdrawals).toBe(2); // deactive + Left Student
  });
});
