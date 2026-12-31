import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

describe("Active enrolled student scoping for sessionStudents, summary counts, and dashboard", () => {
  test("studentHallTicketServices scopes sessionStudents, overview, summary, review, preview, and bulkPrint to onlyActiveEnrolled", async () => {
    jest.resetModules();

    const cohortRows = [
      {
        student: {
          studentId: 101,
          scholarNumber: "SCH-101",
          rollNumber: "R101",
          firstName: "Active",
          lastName: "Student",
          courseId: 1,
          sessionId: 10,
          examinationSessionStudents: [
            {
              examinationSessionStudentId: 1,
              examinationSessionId: 16,
              examinationSessionTermId: 17,
              status: "READY",
              isActive: true,
              isAddedAdditionally: false,
            },
          ],
          hallTickets: [],
        },
        classSectionTerm: { classSectionTermId: 5, term: 1 },
        examinationSessionTerm: { examinationSessionTermId: 17, term: 1 },
        mapperSessionId: 10,
      },
      {
        student: {
          studentId: 102,
          scholarNumber: "SCH-102",
          rollNumber: "R102",
          firstName: "Inactive",
          lastName: "Student",
          courseId: 1,
          sessionId: 10,
          examinationSessionStudents: [
            {
              examinationSessionStudentId: 2,
              examinationSessionId: 16,
              examinationSessionTermId: 17,
              status: "READY",
              isActive: false,
              isAddedAdditionally: false,
            },
          ],
          hallTickets: [],
        },
        classSectionTerm: { classSectionTermId: 5, term: 1 },
        examinationSessionTerm: { examinationSessionTermId: 17, term: 1 },
        mapperSessionId: 10,
      },
    ];

    const getStudentsSpy = jest.fn(async (_sid, filters = {}) => {
      let list = filters.onlyActiveEnrolled
        ? cohortRows.filter((r) =>
            r.student.examinationSessionStudents.some((e) => e.isActive === true),
          )
        : cohortRows;
      if (filters.studentId != null) {
        const ids = Array.isArray(filters.studentId)
          ? new Set(filters.studentId.map(Number))
          : new Set([Number(filters.studentId)]);
        list = list.filter((r) => ids.has(Number(r.student.studentId)));
      }
      if (filters.page != null || filters.limit != null) {
        return {
          rows: list,
          total: list.length,
          page: filters.page || 1,
          limit: filters.limit || 10,
          totalPages: 1,
        };
      }
      return list;
    });

    const mockTx = { commit: jest.fn(), rollback: jest.fn() };

    await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
      default: { transaction: async (cb) => cb(mockTx) },
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../utility/s3Helper.js", () => ({}));
    await jest.unstable_mockModule("../models/index.js", () => ({
      default: {},
    }));
    await jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 46, universityId: 4, instituteId: 12, academicYearId: 60 };
        next();
      },
    }));
    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: mockTx }),
    }));
    await jest.unstable_mockModule("../modules/examination/services/hallTicketPdfService.js", () => ({
      generateBulkHallTicketsPdfBuffer: jest.fn(async () => Buffer.from("%PDF-1.4")),
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/studentHallTicketRepository.js",
      () => ({
        getStudentsByExaminationSessionId: getStudentsSpy,
        findExaminationSessionById: jest.fn(async () => ({
          examinationSessionId: 16,
          sessionName: "Session 16",
        })),
        findExaminationSessionDetailForHallTicket: jest.fn(async () => ({
          examinationSessionId: 16,
          sessionName: "Session 16",
        })),
        getHallTicketBySessionAndStudent: jest.fn(async () => null),
        getStudentDetailForHallTicketPreview: jest.fn(async () => cohortRows[0].student),
        findAcademicYearForHallTicketPreview: jest.fn(async () => ({
          academicYearId: 60,
          yearTitle: "2026-27",
        })),
        getSchedulesWithSubjectsForExaminationSession: jest.fn(async () => []),
        getMappedExamScheduleIds: jest.fn(async () => []),
        getStudentRoomSeatingDetails: jest.fn(async () => new Map()),
      }),
    );

    const { default: studentHallTicketRoute } = await import(
      "../modules/examination/routes/studentHallTicketRoute.js"
    );
    const services = await import(
      "../modules/examination/services/studentHallTicketServices.js"
    );

    const app = express();
    app.use(express.json());
    app.use("/studentHallTicket", studentHallTicketRoute);

    const listRes = await request(app).get(
      "/studentHallTicket/sessionStudents/16?page=1&limit=10&search=",
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].studentId).toBe(101);
    expect(listRes.body.paginationData.total).toBe(1);
    expect(getStudentsSpy).toHaveBeenLastCalledWith(
      16,
      expect.objectContaining({ onlyActiveEnrolled: true }),
    );

    const overviewRes = await request(app).get(
      "/studentHallTicket/eligibilityOverview/16",
    );
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.totalStudents).toBe(1);

    const summaryRes = await request(app).get(
      "/studentHallTicket/summary/16",
    );
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.totalStudents).toBe(1);

    await expect(services.getReviewDetails({ examinationSessionId: 16, studentId: 102 })).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(services.getStudentEligibilityDetails(16, 102)).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(services.previewStudentHallTicket(16, 102)).rejects.toMatchObject({
      statusCode: 404,
    });

    await services.getStudentsByReviewReasons(16, { page: 1, limit: 10 });
    expect(getStudentsSpy).toHaveBeenLastCalledWith(
      16,
      expect.objectContaining({ onlyActiveEnrolled: true }),
    );
  });

  test("examinationSessionServices.getExaminationSessions and getExaminationSessionById return active totalStudents instead of full cohort count", async () => {
    jest.resetModules();

    const sessionRow = {
      examinationSessionId: 16,
      assessmentTypeId: 33,
      sessionName: "Session 16",
      status: "Draft",
      examinationSessionTerms: [
        {
          examinationSessionTermId: 17,
          examinationSessionId: 16,
          courseId: 34,
          sessionId: 17,
          batchId: 12,
          term: 1,
        },
      ],
    };

    await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
      default: { transaction: async (cb) => cb({}) },
    }));
    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_ev, cb) => cb({ transaction: {} }),
    }));
    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../utility/studentCount.js", () => ({
      lookupStudentCount: () => 111,
      buildStudentGroupFromSchedule: () => null,
    }));
    await jest.unstable_mockModule("../modules/student/services/studentCountServices.js", () => ({
      getStudentCountMapByGroups: jest.fn(async () => new Map()),
      countStudentsForExamGroup: jest.fn(async () => 111),
      findStudentsForExamGroup: jest.fn(async () => []),
    }));
    await jest.unstable_mockModule("../utility/roomCapacity.js", () => ({
      capacityMapFromRows: () => new Map(),
      deriveScheduleRoomFlags: () => ({}),
    }));
    await jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
      findCurriculumSubjectsForActiveYear: jest.fn(async () => ({ rows: [] })),
      findActiveYearBatchTermsByCourseIds: jest.fn(async () => []),
      resolveActiveAcademicYearContext: jest.fn(async () => ({ academicYearId: 60 })),
    }));
    await jest.unstable_mockModule("../modules/academics/services/curriculumBatchTermServices.js", () => ({
      resolveClassSectionTermIdsFromBatchTerm: jest.fn(async () => []),
      resolveClassSectionsFromBatchTerm: jest.fn(async () => []),
    }));
    await jest.unstable_mockModule("../modules/academics/repository/curriculumBatchTermRepository.js", () => ({}));
    await jest.unstable_mockModule("../modules/academics/repository/acedmicYearRepository.js", () => ({}));
    await jest.unstable_mockModule("../utility/examScheduleSelection.js", () => ({
      resolveSelectionCombinations: () => [],
    }));
    await jest.unstable_mockModule("../utility/s3Helper.js", () => ({}));
    await jest.unstable_mockModule("../modules/examination/repository/examSessionAnswerSheetRepository.js", () => ({
      countBySession: jest.fn(async () => 0),
    }));
    await jest.unstable_mockModule("../modules/examination/services/examinationSessionEligibilityServices.js", () => ({
      calculateStudentEligibility: jest.fn(() => ({ eligibilityStatus: "Ready" })),
    }));
    await jest.unstable_mockModule("../modules/examination/repository/studentHallTicketRepository.js", () => ({
      getStudentsByExaminationSessionId: jest.fn(async () => []),
    }));
    await jest.unstable_mockModule("../modules/examination/repository/examinationSessionEligibilityRepository.js", () => ({
      getExistingEligibilityMapForSync: jest.fn(async () => new Map()),
      getEligibilityInstancesBySessionAndStudents: jest.fn(async () => []),
      updateEligibilityFieldsById: jest.fn(async () => [1]),
      findStudentsWithHallTicketOrSeatInSession: jest.fn(async () => []),
      deleteEligibilityRecordsBySessionAndStudents: jest.fn(async () => 0),
      deleteEligibilityRecordsBySessionAndTerm: jest.fn(async () => 0),
      getEligibilityIdsBySessionAndTerm: jest.fn(async () => []),
      bulkCreateRecords: jest.fn(async () => []),
    }));

    const mockedModels = {
      acedmicYearModel: { findOne: jest.fn(async () => ({ academicYearId: 60 })) },
      studentResultModel: { count: jest.fn(async () => 0) },
      examScheduleModel: { findAll: jest.fn(async () => []) },
      answerSheetQrModel: { count: jest.fn(async () => 0) },
      studentHallTicketModel: { count: jest.fn(async () => 0) },
    };
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/examinationSessionRepository.js",
      () => ({
        findAndCountExaminationSessions: jest.fn(async () => ({
          count: 1,
          rows: [structuredClone(sessionRow)],
        })),
        getExaminationSessionById: jest.fn(async () => structuredClone(sessionRow)),
        findExaminationSessionAssessmentTypeById: jest.fn(async () => sessionRow),
        findExaminationSessionTerms: jest.fn(async () => sessionRow.examinationSessionTerms),
        findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => []),
        findDeletionBlockersBySessionIds: jest.fn(async () => new Map()),
        findSessionDeletionBlocker: jest.fn(async () => null),
        findStudentCountsBySessionIds: jest.fn(async () =>
          new Map([
            [
              16,
              {
                totalRows: 111,
                activeTotal: 10,
                activeByTermId: new Map([[17, 10]]),
              },
            ],
          ]),
        ),
      }),
    );

    const services = await import(
      "../modules/examination/services/examinationSessionServices.js"
    );

    const listResult = await services.getExaminationSessions({});
    expect(listResult.data[0].totalStudents).toBe(10);
    expect(listResult.data[0].studentCount).toBe(10);
    expect(listResult.data[0].examinationSessionTerms[0].studentCount).toBe(10);

    const singleResult = await services.getExaminationSessionById(16);
    expect(singleResult.totalStudents).toBe(10);
    expect(singleResult.studentCount).toBe(10);
    expect(singleResult.examinationSessionTerms[0].studentCount).toBe(10);
  });

  test("examinationSessionRepository.findStudentCountsBySessionIds aggregates active vs total rows and feeds getDashboardOverviewStats", async () => {
    jest.resetModules();

    const mockedModels = {
      examinationSessionModel: {
        findAll: jest.fn(async () => [{ examinationSessionId: 16 }]),
      },
      examinationSessionTermModel: {
        findAll: jest.fn(async () => [
          { examinationSessionId: 16, courseId: 34, sessionId: 17, batchId: 12, term: 1 },
        ]),
      },
      examScheduleModel: {
        findAll: jest.fn(async () => []),
      },
      examinationSessionStudentModel: {
        findAll: jest.fn(async () => [
          { examinationSessionId: 16, examinationSessionTermId: 17, isActive: 1, cnt: 10 },
          { examinationSessionId: 16, examinationSessionTermId: 17, isActive: 0, cnt: 101 },
        ]),
      },
      answerSheetQrModel: { count: jest.fn(async () => 0) },
      studentResultModel: { count: jest.fn(async () => 0) },
      examRoomMaterialBundleModel: { count: jest.fn(async () => 0) },
    };

    await jest.unstable_mockModule("../utility/scoped.js", () => ({
      scoped: (m) => m,
      buildScope: () => ({}),
    }));
    await jest.unstable_mockModule("../models/index.js", () => ({
      ...mockedModels,
      default: mockedModels,
    }));
    await jest.unstable_mockModule("../modules/student/repository/studentCountRepository.js", () => ({
      countTermCohortStudents: jest.fn(async () => 111),
      expandClassSectionTermIdsByTerms: jest.fn(async () => ({ classSectionTermIds: [] })),
    }));

    const repo = await import(
      "../modules/examination/repository/examinationSessionRepository.js"
    );

    const map = await repo.findStudentCountsBySessionIds([16]);
    const entry = map.get(16);
    expect(entry.totalRows).toBe(111);
    expect(entry.activeTotal).toBe(10);
    expect(entry.activeByTermId.get(17)).toBe(10);

    const dashboardStats = await repo.getDashboardOverviewStats({ today: "2026-12-31" });
    expect(dashboardStats.totalStudents).toBe(10);
  });
});
