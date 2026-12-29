import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const state = {
  sessions: new Map(),
  blockersBySession: new Map(),
  workflowResultsCountBySession: new Map(),
  workflowSchedulesBySession: new Map(),
  workflowHallTicketsCountBySession: new Map(),
  deletedSetupForSessions: [],
  deletedSessionIds: [],
};

function resetState() {
  state.sessions = new Map();
  state.blockersBySession = new Map();
  state.workflowResultsCountBySession = new Map();
  state.workflowSchedulesBySession = new Map();
  state.workflowHallTicketsCountBySession = new Map();
  state.deletedSetupForSessions = [];
  state.deletedSessionIds = [];
}

const mockTransaction = { commit: jest.fn(), rollback: jest.fn() };

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    transaction: async (cb) => cb(mockTransaction),
  },
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_eventName, cb) =>
    cb({ transaction: mockTransaction }),
}));

jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 77, id: 77 };
    next();
  },
}));

jest.unstable_mockModule("../utility/scoped.js", () => ({
  scoped: (m) => m,
  buildScope: () => ({}),
}));

jest.unstable_mockModule("../utility/studentCount.js", () => ({
  lookupStudentCount: () => 0,
  buildStudentGroupFromSchedule: () => null,
}));

jest.unstable_mockModule("../modules/student/services/studentCountServices.js", () => ({
  getStudentCountMapByGroups: jest.fn(async () => new Map()),
  countStudentsForExamGroup: jest.fn(async () => 0),
}));

jest.unstable_mockModule("../utility/roomCapacity.js", () => ({
  capacityMapFromRows: () => new Map(),
  deriveScheduleRoomFlags: () => ({}),
}));

jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
  findCurriculumSubjectsForActiveYear: jest.fn(async () => ({ rows: [] })),
  findActiveYearBatchTermsByCourseIds: jest.fn(async () => []),
  resolveActiveAcademicYearContext: jest.fn(async () => ({ academicYearId: 5 })),
}));

jest.unstable_mockModule("../modules/academics/services/curriculumBatchTermServices.js", () => ({
  resolveClassSectionTermIdsFromBatchTerm: jest.fn(async () => []),
  resolveClassSectionsFromBatchTerm: jest.fn(async () => []),
}));

jest.unstable_mockModule("../modules/academics/repository/curriculumBatchTermRepository.js", () => ({}));
jest.unstable_mockModule("../modules/academics/repository/acedmicYearRepository.js", () => ({}));
jest.unstable_mockModule("../utility/examScheduleSelection.js", () => ({
  resolveSelectionCombinations: () => [],
}));
jest.unstable_mockModule("../utility/s3Helper.js", () => ({}));
jest.unstable_mockModule("../modules/examination/repository/examSessionAnswerSheetRepository.js", () => ({
  countBySession: jest.fn(async () => 0),
}));
jest.unstable_mockModule("../modules/examination/services/examinationSessionEligibilityServices.js", () => ({
  calculateStudentEligibility: jest.fn(() => ({
    eligibilityStatus: "Ready",
    reasonText: null,
    reviewReasons: [],
  })),
}));
jest.unstable_mockModule("../modules/examination/repository/studentHallTicketRepository.js", () => ({
  getStudentsByExaminationSessionId: jest.fn(async () => []),
}));
jest.unstable_mockModule("../modules/examination/repository/examinationSessionEligibilityRepository.js", () => ({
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
  acedmicYearModel: {
    findOne: jest.fn(async () => ({ academicYearId: 5 })),
  },
  studentResultModel: {
    count: jest.fn(async ({ where }) =>
      state.workflowResultsCountBySession.get(Number(where?.examinationSessionId)) || 0,
    ),
  },
  examScheduleModel: {
    findAll: jest.fn(async ({ where }) =>
      state.workflowSchedulesBySession.get(Number(where?.examinationSessionId)) || [],
    ),
  },
  answerSheetQrModel: {
    count: jest.fn(async () => 0),
  },
  studentHallTicketModel: {
    count: jest.fn(async ({ where }) =>
      state.workflowHallTicketsCountBySession.get(Number(where?.examinationSessionId)) || 0,
    ),
  },
};

jest.unstable_mockModule("../models/index.js", () => ({
  ...mockedModels,
  default: mockedModels,
}));

const mockExamSessionRepo = {
  findAndCountExaminationSessions: jest.fn(async () => {
    const rows = [...state.sessions.values()];
    return { count: rows.length, rows };
  }),
  getExaminationSessionById: jest.fn(
    async (id) => state.sessions.get(Number(id)) || null,
  ),
  findExaminationSessionAssessmentTypeById: jest.fn(
    async (id) => state.sessions.get(Number(id)) || null,
  ),
  findExaminationSessionTerms: jest.fn(async () => []),
  findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => []),
  updateExaminationSession: jest.fn(async (id, data) => {
    const existing = state.sessions.get(Number(id));
    if (!existing) return [0];
    Object.assign(existing, data);
    return [1];
  }),
  findDeletionBlockersBySessionIds: jest.fn(async (sessionIds) => {
    const map = new Map();
    for (const sid of sessionIds) {
      if (state.blockersBySession.has(Number(sid))) {
        map.set(Number(sid), state.blockersBySession.get(Number(sid)));
      }
    }
    return map;
  }),
  findSessionDeletionBlocker: jest.fn(
    async (id) => state.blockersBySession.get(Number(id)) || null,
  ),
  deleteDraftSessionSetupRecords: jest.fn(async (id) => {
    state.deletedSetupForSessions.push(Number(id));
  }),
  deleteExaminationSession: jest.fn(async (id) => {
    state.deletedSessionIds.push(Number(id));
    state.sessions.delete(Number(id));
    return 1;
  }),
};

jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionRepository.js",
  () => mockExamSessionRepo,
);

const mockCoeDashboardRepo = {
  findScopedSessions: jest.fn(async () => [...state.sessions.values()]),
  getSessionBatchMetrics: jest.fn(async () => ({
    schedulesBySession: new Map(),
    hallTicketsBySession: new Map(),
    answerSheetsBySession: new Map(),
    resultsBySession: new Map(),
    eligibilityBySession: new Map(),
  })),
};

jest.unstable_mockModule(
  "../modules/examination/repository/coeDashboardRepository.js",
  () => mockCoeDashboardRepo,
);

const examinationSessionRouterModule = await import(
  "../modules/examination/routes/examinationSessionRoute.js"
);
const coeDashboardRouterModule = await import(
  "../modules/examination/routes/coeDashboardRoute.js"
);

const app = express();
app.use(express.json());
app.use("/examinationSession", examinationSessionRouterModule.default);
app.use("/coeDashboard", coeDashboardRouterModule.default);

describe("Examination Control Center deletion guard & canDelete status", () => {
  beforeEach(() => {
    resetState();
    jest.clearAllMocks();
  });

  test("DELETE /examinationSession allows deleting an unused Draft session and cleans up setup rows", async () => {
    state.sessions.set(1, {
      examinationSessionId: 1,
      sessionName: "Unused Draft",
      assessmentTypeId: 10,
      status: "Draft",
      examinationSessionTerms: [],
    });

    const res = await request(app).delete(
      "/examinationSession?examinationSessionId=1",
    );

    expect(res.status).toBe(200);
    expect(mockExamSessionRepo.findSessionDeletionBlocker).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ transaction: mockTransaction }),
    );
    expect(state.deletedSetupForSessions).toEqual([1]);
    expect(state.deletedSessionIds).toEqual([1]);
    expect(state.sessions.has(1)).toBe(false);
  });

  test("DELETE /examinationSession blocks deleting an Active (Published) session", async () => {
    state.sessions.set(2, {
      examinationSessionId: 2,
      sessionName: "Mid Term Active",
      assessmentTypeId: 10,
      status: "Published",
      examinationSessionTerms: [],
    });

    const res = await request(app).delete(
      "/examinationSession?examinationSessionId=2",
    );

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Active or completed/i);
    expect(state.deletedSetupForSessions).toEqual([]);
    expect(state.deletedSessionIds).toEqual([]);
    expect(state.sessions.has(2)).toBe(true);
  });

  test("DELETE /examinationSession blocks deleting a Completed session", async () => {
    state.sessions.set(3, {
      examinationSessionId: 3,
      sessionName: "End Term Completed",
      assessmentTypeId: 10,
      status: "Completed",
      examinationSessionTerms: [],
    });

    const res = await request(app).delete(
      "/examinationSession?examinationSessionId=3",
    );

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Active or completed/i);
    expect(state.deletedSessionIds).toEqual([]);
    expect(state.sessions.has(3)).toBe(true);
  });

  test("DELETE /examinationSession blocks deleting a Draft session that already has exam activity", async () => {
    state.sessions.set(4, {
      examinationSessionId: 4,
      sessionName: "Draft With Schedules",
      assessmentTypeId: 10,
      status: "Draft",
      examinationSessionTerms: [],
    });
    state.blockersBySession.set(4, "exam schedules");

    const res = await request(app).delete(
      "/examinationSession?examinationSessionId=4",
    );

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/exam schedules/i);
    expect(state.deletedSetupForSessions).toEqual([]);
    expect(state.deletedSessionIds).toEqual([]);
    expect(state.sessions.has(4)).toBe(true);
  });

  test("DELETE /examinationSession returns 404 when session does not exist", async () => {
    const res = await request(app).delete(
      "/examinationSession?examinationSessionId=999",
    );

    expect(res.status).toBe(404);
    expect(state.deletedSessionIds).toEqual([]);
  });

  test("PATCH /examinationSession blocks reverting a Published session back to Draft", async () => {
    state.sessions.set(5, {
      examinationSessionId: 5,
      sessionName: "Published Session",
      assessmentTypeId: 10,
      status: "Published",
      examinationSessionTerms: [],
    });

    const res = await request(app)
      .patch("/examinationSession?examinationSessionId=5")
      .send({ status: "Draft" });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/revert/i);
    expect(state.sessions.get(5).status).toBe("Published");
  });

  test("GET /examinationSession, /single, and /coeDashboard/sessions expose accurate canDelete flags", async () => {
    state.sessions.set(10, {
      examinationSessionId: 10,
      sessionName: "Unused Draft",
      assessmentTypeId: 10,
      status: "Draft",
      examinationSessionTerms: [],
    });
    state.sessions.set(11, {
      examinationSessionId: 11,
      sessionName: "Draft With Results",
      assessmentTypeId: 10,
      status: "Draft",
      examinationSessionTerms: [],
    });
    state.blockersBySession.set(11, "student results");
    state.workflowResultsCountBySession.set(11, 5);
    state.sessions.set(12, {
      examinationSessionId: 12,
      sessionName: "Published Active",
      assessmentTypeId: 10,
      status: "Published",
      examinationSessionTerms: [],
    });

    const listRes = await request(app).get("/examinationSession");
    expect(listRes.status).toBe(200);
    const byId = new Map(
      listRes.body.data.data.map((row) => [row.examinationSessionId, row]),
    );
    expect(byId.get(10).canDelete).toBe(true);
    expect(byId.get(11).canDelete).toBe(false);
    expect(byId.get(12).canDelete).toBe(false);
    // Batch lookup should only query Draft sessions (10 and 11, or just Drafts)
    expect(
      mockExamSessionRepo.findDeletionBlockersBySessionIds,
    ).toHaveBeenCalledWith([10, 11], expect.any(Object));

    const singleRes = await request(app).get(
      "/examinationSession/single?examinationSessionId=10",
    );
    expect(singleRes.status).toBe(200);
    expect(singleRes.body.data.canDelete).toBe(true);

    const coeRes = await request(app).get("/coeDashboard/sessions");
    expect(coeRes.status).toBe(200);
    const coeById = new Map(
      coeRes.body.data.rows.map((row) => [row.examinationSessionId, row]),
    );
    expect(coeById.get(10).canDelete).toBe(true);
    expect(coeById.get(11).canDelete).toBe(false);
    expect(coeById.get(12).canDelete).toBe(false);
  });
});
