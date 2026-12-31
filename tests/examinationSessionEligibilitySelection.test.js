import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const sessionState = {
  nextSessionId: 1,
  nextEstId: 1,
  nextEligId: 1,
  sessions: new Map(),
  sessionTerms: [],
  eligibilityRows: [],
  hallTicketStudentsBySession: new Map(),
  seatStudentsBySession: new Map(),
  cohortStudents: [],
  batches: new Map([
    [10, { batchId: 10, sessionId: 100, batch: 2025, session: { sessionId: 100, courseId: 1 } }],
    [20, { batchId: 20, sessionId: 200, batch: 2025, session: { sessionId: 200, courseId: 2 } }],
    [30, { batchId: 30, sessionId: 100, batch: 2024, session: { sessionId: 100, courseId: 1 } }],
  ]),
};

function resetState() {
  sessionState.nextSessionId = 1;
  sessionState.nextEstId = 1;
  sessionState.nextEligId = 1;
  sessionState.sessions = new Map();
  sessionState.sessionTerms = [];
  sessionState.eligibilityRows = [];
  sessionState.hallTicketStudentsBySession = new Map();
  sessionState.seatStudentsBySession = new Map();
  sessionState.cohortStudents = [
    {
      student: {
        studentId: 101,
        universityId: 1,
        instituteId: 1,
        courseId: 1,
        sessionId: 100,
        batchId: 10,
        studyBatchId: 10,
      },
      classSectionTerm: { classSectionTermId: 1, term: 1 },
      examinationSessionTerm: { term: 1 },
      mapperSessionId: 100,
      ready: true,
    },
    {
      student: {
        studentId: 102,
        universityId: 1,
        instituteId: 1,
        courseId: 1,
        sessionId: 100,
        batchId: 10,
        studyBatchId: 10,
      },
      classSectionTerm: { classSectionTermId: 1, term: 1 },
      examinationSessionTerm: { term: 1 },
      mapperSessionId: 100,
      ready: true,
    },
    {
      student: {
        studentId: 103,
        universityId: 1,
        instituteId: 1,
        courseId: 1,
        sessionId: 100,
        batchId: 10,
        studyBatchId: 10,
      },
      classSectionTerm: { classSectionTermId: 1, term: 1 },
      examinationSessionTerm: { term: 1 },
      mapperSessionId: 100,
      ready: false,
    },
    {
      student: {
        studentId: 201,
        universityId: 1,
        instituteId: 1,
        courseId: 2,
        sessionId: 200,
        batchId: 20,
        studyBatchId: 20,
      },
      classSectionTerm: { classSectionTermId: 2, term: 1 },
      examinationSessionTerm: { term: 1 },
      mapperSessionId: 200,
      ready: true,
    },
    {
      student: {
        studentId: 301,
        universityId: 1,
        instituteId: 1,
        courseId: 1,
        sessionId: 100,
        batchId: 30,
        studyBatchId: 30,
      },
      classSectionTerm: { classSectionTermId: 3, term: 2 },
      examinationSessionTerm: { term: 2 },
      mapperSessionId: 100,
      ready: true,
    },
  ];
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

jest.unstable_mockModule(
  "../modules/examination/services/examinationSessionEligibilityServices.js",
  () => ({
    calculateStudentEligibility: jest.fn((raw) => ({
      eligibilityStatus: raw.ready ? "Ready" : "Needs Review",
      reasonText: raw.ready ? null : "Attendance low",
      reviewReasons: [],
    })),
  }),
);

const mockedModels = {
  acedmicYearModel: {
    findOne: jest.fn(async () => ({ academicYearId: 5 })),
  },
  batchModel: {
    findAll: jest.fn(async ({ where }) => {
      const ids = Array.isArray(where?.batchId) ? where.batchId : [where?.batchId];
      const out = [];
      for (const id of ids) {
        if (sessionState.batches.has(Number(id))) {
          out.push(sessionState.batches.get(Number(id)));
        }
      }
      return out;
    }),
    findByPk: jest.fn(async (id) => sessionState.batches.get(Number(id)) || null),
  },
  sessionModel: {},
  courseModel: {
    findByPk: jest.fn(async () => ({ termType: "semester" })),
  },
  curriculumBatchMappingModel: {
    findAll: jest.fn(async () => []),
  },
  curriculumModel: {},
  curriculumSubjectTermMappingModel: {},
  subjectModel: {},
  examinationSessionTermModel: {
    update: jest.fn(async (updates, { where }) => {
      for (const row of sessionState.sessionTerms) {
        if (
          Number(row.examinationSessionTermId) ===
          Number(where.examinationSessionTermId)
        ) {
          Object.assign(row, updates);
        }
      }
      return [1];
    }),
  },
};

jest.unstable_mockModule("../models/index.js", () => ({
  ...mockedModels,
  default: mockedModels,
}));

const mockExamSessionRepo = {
  findExaminationSessionByAssessmentTypeId: jest.fn(async () => null),
  findOverlapTermForAssessmentType: jest.fn(async () => null),
  findOverlapTermForAssessmentTypeExcludingSession: jest.fn(async () => null),
  findCurriculumSubjectsByCourseAndTerm: jest.fn(async (_c, term) => [
    {
      subjectId: 500 + Number(term),
      term: Number(term),
      subject: {
        subjectName: `Sub ${term}`,
        subjectCode: `S${term}`,
      },
    },
  ]),
  findMappedSubjectIdsForCourseSessionTerm: jest.fn(
    async ({ subjectIds }) => subjectIds,
  ),
  createExaminationSession: jest.fn(async (data) => {
    const id = sessionState.nextSessionId++;
    const row = {
      examinationSessionId: id,
      universityId: 1,
      instituteId: 1,
      academicYearId: 5,
      status: "Draft",
      ...data,
    };
    sessionState.sessions.set(id, row);
    return row;
  }),
  updateExaminationSession: jest.fn(async (id, data) => {
    const existing = sessionState.sessions.get(Number(id));
    if (!existing) return null;
    Object.assign(existing, data);
    return existing;
  }),
  getExaminationSessionById: jest.fn(async (id) => {
    const session = sessionState.sessions.get(Number(id));
    if (!session) return null;
    const terms = sessionState.sessionTerms.filter(
      (t) => Number(t.examinationSessionId) === Number(id),
    );
    return {
      ...session,
      examinationSessionTerms: terms,
    };
  }),
  createExaminationSessionTerms: jest.fn(async (rows) => {
    const created = [];
    for (const r of rows) {
      const est = {
        examinationSessionTermId: sessionState.nextEstId++,
        ...r,
      };
      sessionState.sessionTerms.push(est);
      created.push(est);
    }
    return created;
  }),
  createExaminationSessionTerm: jest.fn(async (row) => {
    const est = {
      examinationSessionTermId: sessionState.nextEstId++,
      ...row,
    };
    sessionState.sessionTerms.push(est);
    return est;
  }),
  findExaminationSessionTerms: jest.fn(async (examSessionId) =>
    sessionState.sessionTerms.filter(
      (t) => Number(t.examinationSessionId) === Number(examSessionId),
    ),
  ),
  findExaminationSessionTermById: jest.fn(
    async (id) =>
      sessionState.sessionTerms.find(
        (t) => Number(t.examinationSessionTermId) === Number(id),
      ) || null,
  ),
  deleteExaminationSessionTerm: jest.fn(async (id) => {
    sessionState.sessionTerms = sessionState.sessionTerms.filter(
      (t) => Number(t.examinationSessionTermId) !== Number(id),
    );
    return 1;
  }),
  hasExamSchedulesForTerm: jest.fn(async () => false),
  findAssessmentPlanComponentsBySetupTypeId: jest.fn(async () => [
    { assessmentPlanId: 1 },
  ]),
  findAssessmentPlanSubjectMappings: jest.fn(async () => []),
  findExaminationSessionAssessmentTypeById: jest.fn(
    async (id) => sessionState.sessions.get(Number(id)) || null,
  ),
  findExamSchedulesBySessionId: jest.fn(async () => []),
  findStudentHallTicketsBySessionId: jest.fn(async () => []),
  findStudentCountsBySessionIds: jest.fn(async (sessionIds = []) => {
    const map = new Map();
    for (const sid of sessionIds) {
      const rows = sessionState.eligibilityRows.filter(
        (r) => Number(r.examinationSessionId) === Number(sid),
      );
      if (!rows.length) continue;
      const entry = { totalRows: 0, activeTotal: 0, activeByTermId: new Map() };
      for (const r of rows) {
        entry.totalRows += 1;
        if (r.isActive !== false) {
          entry.activeTotal += 1;
          if (r.examinationSessionTermId != null) {
            const estId = Number(r.examinationSessionTermId);
            entry.activeByTermId.set(
              estId,
              (entry.activeByTermId.get(estId) || 0) + 1,
            );
          }
        }
      }
      map.set(Number(sid), entry);
    }
    return map;
  }),
};

jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionRepository.js",
  () => mockExamSessionRepo,
);

const mockStudentHallTicketRepo = {
  getStudentsByExaminationSessionId: jest.fn(async (examSessionId) => {
    const mappedTerms = sessionState.sessionTerms.filter(
      (t) => Number(t.examinationSessionId) === Number(examSessionId),
    );
    const results = [];
    for (const item of sessionState.cohortStudents) {
      const matchingTerm = mappedTerms.find(
        (t) =>
          Number(t.term) === Number(item.classSectionTerm.term) &&
          Number(t.batchId) === Number(item.student.studyBatchId),
      );
      if (matchingTerm) {
        results.push({
          ...item,
          examinationSessionTerm: {
            // Deliberately pass only term (or a colliding estId) so service must match accurately
            term: matchingTerm.term,
          },
        });
      }
    }
    return results;
  }),
};

jest.unstable_mockModule(
  "../modules/examination/repository/studentHallTicketRepository.js",
  () => mockStudentHallTicketRepo,
);

const mockEligibilityRepo = {
  getExistingEligibilityMapForSync: jest.fn(async (examSessionId) => {
    const map = new Map();
    for (const row of sessionState.eligibilityRows) {
      if (Number(row.examinationSessionId) === Number(examSessionId)) {
        map.set(Number(row.studentId), {
          examinationSessionStudentId: row.examinationSessionStudentId,
          studentId: Number(row.studentId),
          classSectionTermId:
            row.classSectionTermId != null
              ? Number(row.classSectionTermId)
              : null,
          examinationSessionTermId:
            row.examinationSessionTermId != null
              ? Number(row.examinationSessionTermId)
              : null,
          status: row.status,
          isActive: row.isActive !== false,
          isAddedAdditionally: row.isAddedAdditionally === true,
        });
      }
    }
    return map;
  }),
  getEligibilityInstancesBySessionAndStudents: jest.fn(
    async (examSessionId, studentIds) => {
      const idSet = new Set(studentIds.map(Number));
      return sessionState.eligibilityRows.filter(
        (r) =>
          Number(r.examinationSessionId) === Number(examSessionId) &&
          idSet.has(Number(r.studentId)),
      );
    },
  ),
  updateEligibilityFieldsById: jest.fn(async (id, patch) => {
    const row = sessionState.eligibilityRows.find(
      (r) => Number(r.examinationSessionStudentId) === Number(id),
    );
    if (!row) return [0];
    Object.assign(row, patch);
    return [1];
  }),
  findStudentsWithHallTicketOrSeatInSession: jest.fn(
    async (examSessionId, studentIds) => {
      const htSet =
        sessionState.hallTicketStudentsBySession.get(Number(examSessionId)) ||
        new Set();
      const seatSet =
        sessionState.seatStudentsBySession.get(Number(examSessionId)) ||
        new Set();
      const blocked = [];
      for (const sid of studentIds.map(Number)) {
        if (htSet.has(sid) || seatSet.has(sid)) {
          blocked.push(sid);
        }
      }
      return blocked;
    },
  ),
  deleteEligibilityRecordsBySessionAndStudents: jest.fn(
    async (examSessionId, studentIds) => {
      const idSet = new Set(studentIds.map(Number));
      const before = sessionState.eligibilityRows.length;
      sessionState.eligibilityRows = sessionState.eligibilityRows.filter(
        (r) =>
          !(
            Number(r.examinationSessionId) === Number(examSessionId) &&
            r.isAddedAdditionally !== true &&
            idSet.has(Number(r.studentId))
          ),
      );
      return before - sessionState.eligibilityRows.length;
    },
  ),
  deleteEligibilityRecordsBySessionAndTerm: jest.fn(
    async (examSessionId, estId) => {
      const before = sessionState.eligibilityRows.length;
      sessionState.eligibilityRows = sessionState.eligibilityRows.filter(
        (r) =>
          !(
            Number(r.examinationSessionId) === Number(examSessionId) &&
            Number(r.examinationSessionTermId) === Number(estId)
          ),
      );
      return before - sessionState.eligibilityRows.length;
    },
  ),
  getEligibilityIdsBySessionAndTerm: jest.fn(async (examSessionId, estId) =>
    sessionState.eligibilityRows
      .filter(
        (r) =>
          Number(r.examinationSessionId) === Number(examSessionId) &&
          Number(r.examinationSessionTermId) === Number(estId),
      )
      .map((r) => Number(r.studentId)),
  ),
  bulkCreateRecords: jest.fn(async (records) => {
    const created = [];
    for (const r of records) {
      const duplicate = sessionState.eligibilityRows.some(
        (existing) =>
          Number(existing.examinationSessionId) ===
            Number(r.examinationSessionId) &&
          Number(existing.studentId) === Number(r.studentId),
      );
      if (duplicate) {
        throw new Error(
          `UNIQUE constraint violation: (${r.studentId}, ${r.examinationSessionId})`,
        );
      }
      const inserted = {
        examinationSessionStudentId: sessionState.nextEligId++,
        ...r,
      };
      sessionState.eligibilityRows.push(inserted);
      created.push(inserted);
    }
    return created;
  }),
};

jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionEligibilityRepository.js",
  () => mockEligibilityRepo,
);

const examinationSessionServices = await import(
  "../modules/examination/services/examinationSessionServices.js"
);
const examinationSessionRouterModule = await import(
  "../modules/examination/routes/examinationSessionRoute.js"
);

const app = express();
app.use(express.json());
app.use("/examinationSession", examinationSessionRouterModule.default);

describe("Examination Session Eligibility Snapshot & Selective Student Inclusion", () => {
  beforeEach(() => {
    resetState();
    jest.clearAllMocks();
  });

  test("POST /examinationSession auto-adds all cohort students with exact multi-course examinationSessionTermId and isActive=true by default", async () => {
    const res = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Sem Exam 2026",
        terms: [
          { term: 1, batchId: 10 },
          { term: 1, batchId: 20 },
        ],
      });

    expect(res.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(4);

    const estBatch10 = sessionState.sessionTerms.find(
      (t) => Number(t.batchId) === 10 && Number(t.term) === 1,
    );
    const estBatch20 = sessionState.sessionTerms.find(
      (t) => Number(t.batchId) === 20 && Number(t.term) === 1,
    );
    expect(estBatch10).toBeTruthy();
    expect(estBatch20).toBeTruthy();
    expect(estBatch10.examinationSessionTermId).not.toBe(
      estBatch20.examinationSessionTermId,
    );

    const row101 = sessionState.eligibilityRows.find((r) => r.studentId === 101);
    const row201 = sessionState.eligibilityRows.find((r) => r.studentId === 201);
    expect(row101.examinationSessionTermId).toBe(
      estBatch10.examinationSessionTermId,
    );
    expect(row101.isActive).toBe(true);
    expect(row101.status).toBe("READY");
    expect(row101.createdBy).toBe(77);

    // Same term number across course 2 must point to batch 20's examinationSessionTermId
    expect(row201.examinationSessionTermId).toBe(
      estBatch20.examinationSessionTermId,
    );
    expect(row201.isActive).toBe(true);
  });

  test("POST /examinationSession supports per-term studentIds inclusion and inserts only selected students into DB", async () => {
    const res = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Selective Exam 2026",
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [101, 103],
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(2);
    expect(res.body.data.totalStudents).toBe(2);
    expect(res.body.data.studentCount).toBe(2);
    expect(res.body.data.examinationSessionTerms[0].studentCount).toBe(2);
    const byId = new Map(
      sessionState.eligibilityRows.map((r) => [r.studentId, r]),
    );
    expect(byId.get(101).isActive).toBe(true);
    expect(byId.get(103).isActive).toBe(true);
    expect(byId.has(102)).toBe(false);
  });

  test("POST /examinationSession adds all cohort students when studentIds is an empty array", async () => {
    const res = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Empty studentIds Adds All 2026",
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [],
            excludeStudentIds: [],
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(3);
    expect(res.body.data.totalStudents).toBe(3);
    expect(
      sessionState.eligibilityRows.every((r) => r.isActive === true),
    ).toBe(true);
  });

  test("POST /examinationSession supports per-term excludeStudentIds without inserting excluded students", async () => {
    const res = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Exclude Exam 2026",
        terms: [
          {
            term: 1,
            batchId: 10,
            excludeStudentIds: [102],
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(2);
    expect(res.body.data.totalStudents).toBe(2);
    const byId = new Map(
      sessionState.eligibilityRows.map((r) => [r.studentId, r]),
    );
    expect(byId.get(101).isActive).toBe(true);
    expect(byId.has(102)).toBe(false);
    expect(byId.get(103).isActive).toBe(true);
  });

  test("POST /examinationSession allows both studentIds and excludeStudentIds when disjoint, and rejects overlap or non-cohort student IDs with 400", async () => {
    const bothValidRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Valid Both Disjoint",
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [101, 102],
            excludeStudentIds: [103],
          },
        ],
      });
    expect(bothValidRes.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(2);
    const validById = new Map(
      sessionState.eligibilityRows.map((r) => [r.studentId, r]),
    );
    expect(validById.get(101).isActive).toBe(true);
    expect(validById.get(102).isActive).toBe(true);
    expect(validById.has(103)).toBe(false);

    const overlapRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Invalid Overlap",
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [101, 102],
            excludeStudentIds: [102],
          },
        ],
      });
    expect(overlapRes.status).toBe(400);

    const outOfCohortRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Invalid Out Of Cohort",
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [101],
            excludeStudentIds: [999],
          },
        ],
      });
    expect(outOfCohortRes.status).toBe(400);
    expect(outOfCohortRes.body.message).toMatch(/999/);
  });

  test("PATCH /examinationSession/students/status deactivates and reactivates in-place without inserting duplicate rows", async () => {
    const createRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Toggle Exam 2026",
        terms: [{ term: 1, batchId: 10 }],
      });
    expect(createRes.status).toBe(201);
    const examSessionId = createRes.body.data.examinationSessionId;
    expect(sessionState.eligibilityRows).toHaveLength(3);

    // Exclude student 102
    const deactivateRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        studentIds: [102],
        isActive: false,
      });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.updatedCount).toBe(1);
    expect(deactivateRes.body.data.createdCount).toBe(0);
    expect(sessionState.eligibilityRows).toHaveLength(3);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 102).isActive,
    ).toBe(false);

    // Re-add student 102 later -> must update in-place, never insert duplicate (studentId, examinationSessionId)
    const reactivateRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        studentIds: [102],
        isActive: true,
      });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.updatedCount).toBe(1);
    expect(reactivateRes.body.data.createdCount).toBe(0);
    expect(sessionState.eligibilityRows).toHaveLength(3);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 102).isActive,
    ).toBe(true);
    expect(mockEligibilityRepo.bulkCreateRecords).toHaveBeenCalledTimes(1);
  });

  test("PATCH /examinationSession/students/status inserts missing cohort student, blocks deactivation when hall ticket exists, and validates cohort/zod", async () => {
    const createRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Toggle Edge Cases",
        terms: [{ term: 1, batchId: 10 }],
      });
    const examSessionId = createRes.body.data.examinationSessionId;

    // Simulate a late cohort student added to batch 10 after session creation
    sessionState.cohortStudents.push({
      student: {
        studentId: 104,
        universityId: 1,
        instituteId: 1,
        courseId: 1,
        sessionId: 100,
        batchId: 10,
        studyBatchId: 10,
      },
      classSectionTerm: { classSectionTermId: 1, term: 1 },
      examinationSessionTerm: { term: 1 },
      mapperSessionId: 100,
      ready: true,
    });

    const addMissingRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        studentIds: [104],
        isActive: true,
      });
    expect(addMissingRes.status).toBe(200);
    expect(addMissingRes.body.data.createdCount).toBe(1);
    expect(sessionState.eligibilityRows).toHaveLength(4);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 104).isActive,
    ).toBe(true);

    // Block deactivation when student already has a hall ticket
    sessionState.hallTicketStudentsBySession.set(examSessionId, new Set([101]));
    const blockedRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        studentIds: [101],
        isActive: false,
      });
    expect(blockedRes.status).toBe(400);
    expect(blockedRes.body.message).toMatch(/101/);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 101).isActive,
    ).toBe(true);

    // Non-cohort student fails
    const nonCohortRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        studentIds: [999],
        isActive: true,
      });
    expect(nonCohortRes.status).toBe(400);

    // Empty studentIds rejected by Zod
    const emptyArrRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        studentIds: [],
        isActive: true,
      });
    expect(emptyArrRes.status).toBe(400);
  });

  test("PATCH /examinationSession preserves manual exclusions when omitted and blocks explicit exclusion of student with seat/hall ticket", async () => {
    const createRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Update Session Flow",
        terms: [{ term: 1, batchId: 10, excludeStudentIds: [102] }],
      });
    const examSessionId = createRes.body.data.examinationSessionId;

    // Add term 2 without touching term 1 selections -> student 102 stays unselected (not auto-added)
    const addTerm2Res = await request(app)
      .patch(`/examinationSession?examinationSessionId=${examSessionId}`)
      .send({
        sessionName: "Update Session Flow v2",
        terms: [
          { term: 1, batchId: 10 },
          { term: 2, batchId: 30 },
        ],
      });
    expect(addTerm2Res.status).toBe(200);
    expect(sessionState.eligibilityRows).toHaveLength(3);
    expect(
      sessionState.eligibilityRows.some((r) => r.studentId === 102),
    ).toBe(false);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 301).isActive,
    ).toBe(true);

    // Explicitly re-include [101, 102] (excludes 103) via PATCH: inserts 102 as active, marks existing 103 as isActive=false
    const updateSelRes = await request(app)
      .patch(`/examinationSession?examinationSessionId=${examSessionId}`)
      .send({
        terms: [{ term: 1, batchId: 10, studentIds: [101, 102] }],
      });
    expect(updateSelRes.status).toBe(200);
    expect(sessionState.eligibilityRows).toHaveLength(4);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 102).isActive,
    ).toBe(true);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 103).isActive,
    ).toBe(false);

    // Block excluding student 101 once seat exists
    sessionState.seatStudentsBySession.set(examSessionId, new Set([101]));
    const blockedExcludeRes = await request(app)
      .patch(`/examinationSession?examinationSessionId=${examSessionId}`)
      .send({
        terms: [{ term: 1, batchId: 10, excludeStudentIds: [101] }],
      });
    expect(blockedExcludeRes.status).toBe(400);
    expect(blockedExcludeRes.body.message).toMatch(/101/);
  });

  test("POST /examinationSession/term supports studentIds on new & existing term and DELETE term cleans up or blocks on hall ticket", async () => {
    const createRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Term Endpoints Session",
      });
    expect(createRes.status).toBe(201);
    const examSessionId = createRes.body.data.examinationSessionId;

    // Create term 1 excluding student 103 -> only [101, 102] inserted
    const termRes = await request(app)
      .post("/examinationSession/term")
      .send({
        examinationSessionId: examSessionId,
        term: 1,
        batchId: 10,
        excludeStudentIds: [103],
      });
    expect(termRes.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(2);
    expect(
      sessionState.eligibilityRows.some((r) => r.studentId === 103),
    ).toBe(false);

    // Re-post existing term 1 with explicit studentIds=[101, 102, 103] -> adds 103 without duplicating 101/102
    const resyncRes = await request(app)
      .post("/examinationSession/term")
      .send({
        examinationSessionId: examSessionId,
        term: 1,
        batchId: 10,
        studentIds: [101, 102, 103],
      });
    expect(resyncRes.status).toBe(201);
    expect(sessionState.eligibilityRows).toHaveLength(3);
    expect(
      sessionState.eligibilityRows.find((r) => r.studentId === 103).isActive,
    ).toBe(true);

    // Delete should block if hall ticket exists for student 101 in this term
    const estId = termRes.body.data.examinationSessionTermId;
    sessionState.hallTicketStudentsBySession.set(examSessionId, new Set([101]));
    await expect(
      examinationSessionServices.deleteExaminationSessionTerm(estId),
    ).rejects.toThrow(/101/);
    expect(sessionState.eligibilityRows).toHaveLength(3);

    // Removing hall ticket block allows clean term deletion + deletes linked eligibility rows
    sessionState.hallTicketStudentsBySession.delete(examSessionId);
    const deleteResult =
      await examinationSessionServices.deleteExaminationSessionTerm(estId);
    expect(deleteResult).toEqual({
      message: "Examination session term mapping deleted successfully",
    });
    expect(sessionState.eligibilityRows).toHaveLength(0);
    expect(
      mockEligibilityRepo.deleteEligibilityRecordsBySessionAndTerm,
    ).toHaveBeenCalledWith(examSessionId, estId, expect.any(Object));
  });

  test("PATCH /examinationSession and PATCH /students/status support activating and deactivating separate student lists in one call while keeping unlisted existing rows intact", async () => {
    const createRes = await request(app)
      .post("/examinationSession")
      .send({
        assessmentTypeId: 1,
        sessionName: "Combined Active+Inactive Flow",
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [101],
            excludeStudentIds: [102, 103],
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const examSessionId = createRes.body.data.examinationSessionId;

    // Partial PATCH via /examinationSession: activate 102, deactivate existing 101 (isActive=false), leave 103 unselected
    const patchSessionRes = await request(app)
      .patch(`/examinationSession?examinationSessionId=${examSessionId}`)
      .send({
        terms: [
          {
            term: 1,
            batchId: 10,
            studentIds: [102],
            excludeStudentIds: [101],
          },
        ],
      });
    expect(patchSessionRes.status).toBe(200);
    let byId = new Map(sessionState.eligibilityRows.map((r) => [r.studentId, r]));
    expect(byId.get(101).isActive).toBe(false);
    expect(byId.get(102).isActive).toBe(true);
    expect(byId.has(103)).toBe(false);
    expect(sessionState.eligibilityRows).toHaveLength(2);

    // Split mode on PATCH /examinationSession/students/status: activate 103 (inserted), deactivate 102 (isActive=false), leave 101 untouched (stays false)
    const splitToggleRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        activeStudentIds: [103],
        inactiveStudentIds: [102],
      });
    expect(splitToggleRes.status).toBe(200);
    expect(splitToggleRes.body.data.activeStudentIds).toEqual([103]);
    expect(splitToggleRes.body.data.inactiveStudentIds).toEqual([102]);
    expect(splitToggleRes.body.data.updatedCount).toBe(1);
    expect(splitToggleRes.body.data.createdCount).toBe(1);
    byId = new Map(sessionState.eligibilityRows.map((r) => [r.studentId, r]));
    expect(byId.get(101).isActive).toBe(false);
    expect(byId.get(102).isActive).toBe(false);
    expect(byId.get(103).isActive).toBe(true);
    expect(sessionState.eligibilityRows).toHaveLength(3);

    // Overlapping activeStudentIds + inactiveStudentIds rejected by Zod with 400
    const overlapToggleRes = await request(app)
      .patch("/examinationSession/students/status")
      .send({
        examinationSessionId: examSessionId,
        activeStudentIds: [101],
        inactiveStudentIds: [101],
      });
    expect(overlapToggleRes.status).toBe(400);
  });
});
