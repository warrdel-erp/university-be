import { jest } from "@jest/globals";
import { ELIGIBILITY_STATUS } from "../constant.js";
import { AUDIT_EVENTS } from "../const/auditEvents.js";

describe("Option A: Permanent Roll Number Auto-Syncs Hall Tickets & Retires Temp Roll", () => {
  test("syncPermanentRollNumberForStudent updates student_hall_ticket and clears temporaryRollNumber with instance updates", async () => {
    jest.resetModules();

    const ticketUpdateSpy = jest.fn(async function (patch) {
      Object.assign(this, patch);
      return this;
    });
    const eligUpdateSpy = jest.fn(async function (patch) {
      Object.assign(this, patch);
      return this;
    });

    const mockTicketInstance = {
      id: 5,
      studentId: 2289,
      rollNumber: "TMP-2",
      isTemporaryRollNumber: true,
      isBlocked: false,
      update: ticketUpdateSpy,
    };
    const mockEligInstance = {
      examinationSessionEligibilityId: 11,
      studentId: 2289,
      temporaryRollNumber: "TMP-2",
      status: ELIGIBILITY_STATUS.BLOCKED,
      reviewReason:
        "Student cannot be eligible for examination without a Roll Number.",
      updatedBy: 46,
      update: eligUpdateSpy,
    };

    await jest.unstable_mockModule("../models/index.js", () => ({
      studentHallTicketModel: {
        tableName: "student_hall_ticket",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
        findAll: jest.fn(async () => [mockTicketInstance]),
      },
      examinationSessionEligibilityModel: {
        tableName: "examination_session_eligibility",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
        findAll: jest.fn(async () => [mockEligInstance]),
      },
      studentModel: {
        tableName: "students",
        scopeConfig: { university: true, institute: true },
        rawAttributes: {},
      },
    }));

    const { syncPermanentRollNumberForStudent } = await import(
      "../modules/examination/repository/examinationSessionEligibilityRepository.js"
    );

    const res = await syncPermanentRollNumberForStudent(2289, "26BCA015", 46, {
      transaction: { id: "tx-opt-a" },
    });

    expect(res).toEqual({ updatedTickets: 1, updatedEligibilities: 1 });
    expect(ticketUpdateSpy).toHaveBeenCalledWith(
      { rollNumber: "26BCA015", isTemporaryRollNumber: false },
      { transaction: { id: "tx-opt-a" } },
    );
    expect(eligUpdateSpy).toHaveBeenCalledWith(
      {
        updatedBy: 46,
        temporaryRollNumber: null,
        status: ELIGIBILITY_STATUS.REVIEW,
        reviewReason: null,
      },
      { transaction: { id: "tx-opt-a" } },
    );
  });

  test("studentService.updateStudentDetails checks rollNumber uniqueness, updates student, and invokes sync inside STUDENT_UPDATE audit event", async () => {
    jest.resetModules();

    const auditEvents = [];
    const syncSpy = jest.fn(async () => ({
      updatedTickets: 1,
      updatedEligibilities: 1,
    }));
    const updateStudentDetailsSpy = jest.fn(async () => [1]);
    const findStudentByRollNumberSpy = jest.fn(async () => null);
    const getSingleStudentDetailSpy = jest.fn(async () => ({
      studentId: 2289,
      rollNumber: "26BCA015",
    }));

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (eventType, fn) => {
        auditEvents.push(eventType);
        return fn({ transaction: { id: "tx-student" } });
      },
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionEligibilityRepository.js",
      () => ({
        syncPermanentRollNumberForStudent: syncSpy,
      }),
    );

    await jest.unstable_mockModule("../modules/student/repository/studentRepository.js", () => ({
      findStudentByRollNumber: findStudentByRollNumberSpy,
      updateStudentDetails: updateStudentDetailsSpy,
      getSingleStudentDetail: getSingleStudentDetailSpy,
    }));

    const studentService = await import(
      "../modules/student/services/studentService.js"
    );

    const res = await studentService.updateStudentDetails(
      2289,
      { rollNumber: " 26BCA015 " },
      null,
      46,
    );

    expect(auditEvents).toEqual([AUDIT_EVENTS.STUDENT_UPDATE]);
    expect(findStudentByRollNumberSpy).toHaveBeenCalledWith(
      "26BCA015",
      2289,
      { id: "tx-student" },
    );
    expect(updateStudentDetailsSpy).toHaveBeenCalledWith(
      2289,
      { rollNumber: "26BCA015" },
      { id: "tx-student" },
    );
    expect(syncSpy).toHaveBeenCalledWith(2289, "26BCA015", 46, {
      transaction: { id: "tx-student" },
    });
    expect(res.student.rollNumber).toBe("26BCA015");
  });
});
