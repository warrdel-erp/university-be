import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const state = {
  nextSessionId: 1,
  sessions: new Map(),
  createdPayloads: [],
};

function resetState() {
  state.nextSessionId = 1;
  state.sessions = new Map();
  state.createdPayloads = [];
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
  findStudentsForExamGroup: jest.fn(async () => []),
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
  acedmicYearModel: { findOne: jest.fn(async () => ({ academicYearId: 5 })) },
  studentResultModel: { count: jest.fn(async () => 0) },
  examScheduleModel: { findAll: jest.fn(async () => []) },
  answerSheetQrModel: { count: jest.fn(async () => 0) },
  studentHallTicketModel: { count: jest.fn(async () => 0) },
  batchModel: { findAll: jest.fn(async () => []), findByPk: jest.fn(async () => null) },
  courseModel: { findByPk: jest.fn(async () => ({ termType: "semester" })) },
};

jest.unstable_mockModule("../models/index.js", () => ({
  ...mockedModels,
  default: mockedModels,
}));

const mockExamSessionRepo = {
  findExaminationSessionByAssessmentTypeId: jest.fn(async () => null),
  createExaminationSession: jest.fn(async (data) => {
    state.createdPayloads.push(data);
    const id = state.nextSessionId++;
    const row = {
      examinationSessionId: id,
      universityId: 1,
      instituteId: 1,
      ...data,
    };
    state.sessions.set(id, row);
    return row;
  }),
  getExaminationSessionById: jest.fn(async (id) => {
    const sess = state.sessions.get(Number(id));
    if (!sess) return null;
    return {
      ...sess,
      examinationSessionTerms: [],
    };
  }),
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
  findSessionDeletionBlocker: jest.fn(async () => null),
};

jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionRepository.js",
  () => mockExamSessionRepo,
);

const examinationSessionRouterModule = await import(
  "../modules/examination/routes/examinationSessionRoute.js"
);
const examinationSessionServices = await import(
  "../modules/examination/services/examinationSessionServices.js"
);

const app = express();
app.use(express.json());
app.use("/examinationSession", examinationSessionRouterModule.default);

describe("POST /examinationSession always forces status to Draft", () => {
  beforeEach(() => {
    resetState();
    jest.clearAllMocks();
  });

  test.each([
    ["Published", "Published"],
    ["Draft", "Draft"],
    ["lowercase draft", "draft"],
    ["arbitrary string", "Active"],
    ["empty string", ""],
    ["null", null],
    ["number", 123],
    ["omitted", undefined],
  ])(
    "POST /examinationSession stores status as 'Draft' when request sends %s",
    async (_label, incomingStatus) => {
      const body = {
        assessmentTypeId: 10,
        sessionName: `Session ${_label}`,
        publishedAt: "2026-12-31T00:00:00.000Z",
      };
      if (incomingStatus !== undefined) {
        body.status = incomingStatus;
      }

      const res = await request(app).post("/examinationSession").send(body);

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe("Draft");
      expect(res.body.data.publishedAt).toBeNull();
      expect(state.createdPayloads).toHaveLength(1);
      expect(state.createdPayloads[0].status).toBe("Draft");
      expect(state.createdPayloads[0].publishedAt).toBeNull();
    },
  );

  test("createExaminationSession service forces status='Draft' and publishedAt=null even when called directly", async () => {
    const created = await examinationSessionServices.createExaminationSession({
      assessmentTypeId: 12,
      sessionName: "Direct Service Call",
      status: "Published",
      publishedAt: new Date("2026-12-31T10:00:00Z"),
      createdBy: 77,
      updatedBy: 77,
    });

    expect(created.status).toBe("Draft");
    expect(created.publishedAt).toBeNull();
    expect(state.createdPayloads[0].status).toBe("Draft");
    expect(state.createdPayloads[0].publishedAt).toBeNull();
  });

  test("PATCH /examinationSession still validates status enum and allows updating to Published", async () => {
    const createRes = await request(app).post("/examinationSession").send({
      assessmentTypeId: 15,
      sessionName: "Patch Check Session",
      status: "Published",
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.status).toBe("Draft");

    const sessionId = createRes.body.data.examinationSessionId;

    const invalidPatch = await request(app)
      .patch(`/examinationSession?examinationSessionId=${sessionId}`)
      .send({ status: "Active" });
    expect(invalidPatch.status).toBe(400);

    const validPatch = await request(app)
      .patch(`/examinationSession?examinationSessionId=${sessionId}`)
      .send({ status: "Published" });
    expect(validPatch.status).toBe(200);
    expect(validPatch.body.data.status).toBe("Published");
  });
});
