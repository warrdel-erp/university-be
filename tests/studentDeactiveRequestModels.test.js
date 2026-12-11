import {
  studentDeactiveRequestModel,
  studentDeactiveRequestApprovalModel,
} from "../models/index.js";

describe("studentDeactiveRequestModel & studentDeactiveRequestApprovalModel", () => {
  test("use `id` primary key and standard tenant scopeConfig", () => {
    expect(studentDeactiveRequestModel.primaryKeyAttribute).toBe("id");
    expect(studentDeactiveRequestModel.scopeConfig).toEqual({
      university: true,
      institute: true,
      academicYear: false,
    });

    expect(studentDeactiveRequestApprovalModel.primaryKeyAttribute).toBe("id");
    expect(studentDeactiveRequestApprovalModel.scopeConfig).toEqual({
      university: true,
      institute: true,
      academicYear: false,
    });
  });

  test("register expected associations", () => {
    expect(Object.keys(studentDeactiveRequestModel.associations)).toEqual(
      expect.arrayContaining([
        "approvals",
        "student",
        "university",
        "institute",
        "campus",
        "requester",
        "creator",
        "updater",
      ])
    );

    expect(Object.keys(studentDeactiveRequestApprovalModel.associations)).toEqual(
      expect.arrayContaining([
        "deactiveRequest",
        "student",
        "university",
        "institute",
        "campus",
        "actionUser",
        "creator",
        "updater",
      ])
    );
  });

  test("validate valid request and approval payloads and default statuses", async () => {
    const requestInstance = studentDeactiveRequestModel.build({
      universityId: 1,
      instituteId: 1,
      campusId: 1,
      studentId: 42,
      actionType: "WITHDRAW",
      fromStatus: "active",
      toStatus: "Left Student",
      reason: "Personal reasons",
      requestDate: "2026-12-10",
      effectiveDate: "2026-12-15",
      referenceDateType: "LAST_ATTENDANCE_DATE",
      referenceDate: "2026-12-09",
      requestedBy: 10,
      createdBy: 10,
    });

    await expect(requestInstance.validate()).resolves.toBeDefined();
    expect(requestInstance.overallStatus).toBe("PENDING");
    expect(requestInstance.impactAcknowledged).toBe(false);

    const approvalInstance = studentDeactiveRequestApprovalModel.build({
      studentDeactiveRequestId: 1,
      universityId: 1,
      instituteId: 1,
      campusId: 1,
      studentId: 42,
      department: "LIBRARY",
      createdBy: 10,
    });

    await expect(approvalInstance.validate()).resolves.toBeDefined();
    expect(approvalInstance.status).toBe("PENDING");
    expect(approvalInstance.pendingCount).toBe(0);
  });
});
