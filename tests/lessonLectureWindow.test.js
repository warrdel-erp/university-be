import { jest } from "@jest/globals";

const mockTransaction = { id: "tx-1" };

const mockLectureWindowModel = {
  name: "lecture_window",
  primaryKeyAttribute: "lectureWindowId",
  rawAttributes: {
    lectureWindowId: {},
    universityId: {},
    instituteId: {},
    academicYearId: {},
    userId: {},
    subjectId: {},
    sessionId: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: true },
  findOne: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
};

const mockLessonModel = {
  name: "lesson",
  primaryKeyAttribute: "lessonId",
  rawAttributes: {
    lessonId: {},
    universityId: {},
    instituteId: {},
    academicYearId: {},
    subjectId: {},
    sessionId: {},
    userId: {},
    lectureWindowId: {},
    departmentId: {},
  },
  scopeConfig: { university: true, institute: true, academicYear: true },
  findOne: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
};

const mockSubjectModel = {
  findByPk: jest.fn(),
};

const mockEventModel = {
  create: jest.fn(),
  update: jest.fn(),
};

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn(mockTransaction)),
    query: jest.fn(),
    where: jest.fn(),
    fn: jest.fn(),
    col: jest.fn(),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  lectureWindowModel: mockLectureWindowModel,
  lessonModel: mockLessonModel,
  subjectModel: mockSubjectModel,
  courseModel: {},
  employeeModel: {},
  sessionModel: {},
  topicModel: {},
  subTopicModel: {},
  lessonMappingModel: {},
  timeTableCellDateWiseModel: {},
  timeTableCellTeachersDateWiseModel: {},
  instituteModel: {},
  semesterModel: {},
  users: {},
  eventModel: mockEventModel,
  classSectionTermModel: {},
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, callback) => callback({ transaction: mockTransaction })),
}));

const lectureWindowRepository = await import("../modules/academics/repository/lectureWindowRepository.js");
const lectureWindowServices = await import("../modules/academics/services/lectureWindowServices.js");
const lessonServices = await import("../modules/academics/services/lessonServices.js");
const lessonController = await import("../modules/academics/controllers/lessonController.js");
const { requestContext } = await import("../utility/requestContext.js");

function runInTenantContext(fn, overrides = {}) {
  return requestContext.run(
    {
      userId: 48,
      universityId: 4,
      instituteId: 12,
      academicYearId: 60,
      ...overrides,
    },
    fn,
  );
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status: jest.fn((code) => {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn((payload) => {
      res.body = payload;
      return res;
    }),
    send: jest.fn((payload) => {
      res.body = payload;
      return res;
    }),
  };
  return res;
}

describe("Lesson & LectureWindow NaN / transaction bug fix", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("lectureWindowRepository.getLectureWindowById", () => {
    test("treats an options object passed as 3rd arg as transaction options without setting userId: NaN", async () => {
      const windowRow = { lectureWindowId: 30, academicYearId: 60 };
      mockLectureWindowModel.findOne.mockResolvedValueOnce(windowRow);

      const result = await runInTenantContext(() =>
        lectureWindowRepository.getLectureWindowById(30, 60, { transaction: mockTransaction }),
      );

      expect(result).toBe(windowRow);
      expect(mockLectureWindowModel.findOne).toHaveBeenCalledTimes(1);
      const findOneArgs = mockLectureWindowModel.findOne.mock.calls[0][0];
      expect(findOneArgs.transaction).toBe(mockTransaction);
      expect(findOneArgs.where).toEqual({
        universityId: 4,
        instituteId: 12,
        academicYearId: 60,
        lectureWindowId: 30,
      });
      expect(findOneArgs.where).not.toHaveProperty("userId");
      expect(Object.values(findOneArgs.where).some((val) => Number.isNaN(val))).toBe(false);
    });

    test("filters by numeric userId and forwards transaction when both are provided", async () => {
      const windowRow = { lectureWindowId: 30, academicYearId: 60, userId: 48 };
      mockLectureWindowModel.findOne.mockResolvedValueOnce(windowRow);

      const result = await runInTenantContext(() =>
        lectureWindowRepository.getLectureWindowById(30, 60, "48", { transaction: mockTransaction }),
      );

      expect(result).toBe(windowRow);
      const findOneArgs = mockLectureWindowModel.findOne.mock.calls[0][0];
      expect(findOneArgs.transaction).toBe(mockTransaction);
      expect(findOneArgs.where).toEqual({
        universityId: 4,
        instituteId: 12,
        academicYearId: 60,
        lectureWindowId: 30,
        userId: 48,
      });
    });

    test("does not set academicYearId: NaN when academicYearId is omitted", async () => {
      mockLectureWindowModel.findOne.mockResolvedValueOnce({ lectureWindowId: 30 });

      await runInTenantContext(() =>
        lectureWindowRepository.getLectureWindowById(30, undefined, null, { transaction: mockTransaction }),
      );

      const findOneArgs = mockLectureWindowModel.findOne.mock.calls[0][0];
      expect(findOneArgs.where).toEqual({
        universityId: 4,
        instituteId: 12,
        academicYearId: 60,
        lectureWindowId: 30,
      });
    });

    test("returns null without querying when any provided ID is non-integer or NaN", async () => {
      expect(await lectureWindowRepository.getLectureWindowById("abc", 60)).toBeNull();
      expect(await lectureWindowRepository.getLectureWindowById(30, "invalid")).toBeNull();
      expect(await lectureWindowRepository.getLectureWindowById(30, 60, "bad-user")).toBeNull();
      expect(mockLectureWindowModel.findOne).not.toHaveBeenCalled();
    });
  });

  describe("lessonServices with lectureWindow lookup", () => {
    test("addLesson creates lesson using lectureWindowId without passing NaN to where clause", async () => {
      mockLectureWindowModel.findOne.mockResolvedValueOnce({
        lectureWindowId: 30,
        academicYearId: 60,
      });
      mockSubjectModel.findByPk.mockResolvedValueOnce({
        subjectId: 188,
        courseInfo: { departmentId: 9 },
      });
      const createdLesson = { lessonId: 101, lectureWindowId: 30, name: "sdsdd" };
      mockLessonModel.create.mockResolvedValueOnce(createdLesson);

      const result = await runInTenantContext(() =>
        lessonServices.addLesson(
          {
            lectureWindowId: 30,
            name: "sdsdd",
            description: "asdasd",
            userId: "48",
            subjectId: "188",
            sessionId: "17",
            academicYearId: 60,
          },
          48,
          48,
        ),
      );

      expect(result).toBe(createdLesson);
      const findOneArgs = mockLectureWindowModel.findOne.mock.calls[0][0];
      expect(findOneArgs.where).not.toHaveProperty("userId");
      expect(findOneArgs.transaction).toBe(mockTransaction);
      expect(mockLessonModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          lectureWindowId: 30,
          name: "sdsdd",
          description: "asdasd",
          userId: "48",
          subjectId: "188",
          sessionId: "17",
          academicYearId: 60,
          departmentId: 9,
          universityId: 4,
          instituteId: 12,
          createdBy: 48,
          updatedBy: 48,
        }),
        { transaction: mockTransaction },
      );
    });

    test("addLesson throws 'Lecture window not found' when window does not exist", async () => {
      mockLectureWindowModel.findOne.mockResolvedValueOnce(null);

      await expect(
        runInTenantContext(() =>
          lessonServices.addLesson(
            {
              lectureWindowId: 30,
              name: "sdsdd",
              subjectId: "188",
              sessionId: "17",
              academicYearId: 60,
            },
            48,
            48,
          ),
        ),
      ).rejects.toThrow("Lecture window not found");

      expect(mockLessonModel.create).not.toHaveBeenCalled();
    });

    test("updateLesson updates lectureWindowId without passing NaN to userId where clause", async () => {
      mockLectureWindowModel.findOne.mockResolvedValueOnce({ lectureWindowId: 30 });
      mockLessonModel.findOne
        .mockResolvedValueOnce({ lessonId: 5 })
        .mockResolvedValueOnce({ lessonId: 5, lectureWindowId: 30 });
      mockLessonModel.update.mockResolvedValueOnce([1]);

      const updated = await runInTenantContext(() =>
        lessonServices.updateLesson(5, { lectureWindowId: 30, academicYearId: 60 }, 48),
      );

      expect(updated).toEqual({ lessonId: 5, lectureWindowId: 30 });
      const windowQueryArgs = mockLectureWindowModel.findOne.mock.calls[0][0];
      expect(windowQueryArgs.where).not.toHaveProperty("userId");
      expect(windowQueryArgs.transaction).toBe(mockTransaction);
    });

    test("linkLessonsToWindow checks lectureWindow without userId: NaN and links lessons", async () => {
      mockLectureWindowModel.findOne.mockResolvedValueOnce({ lectureWindowId: 30 });
      mockLessonModel.update.mockResolvedValueOnce([1]);

      const count = await runInTenantContext(() =>
        lessonServices.linkLessonsToWindow(30, [5], 48, 60),
      );

      expect(count).toBe(1);
      const windowQueryArgs = mockLectureWindowModel.findOne.mock.calls[0][0];
      expect(windowQueryArgs.where).not.toHaveProperty("userId");
      expect(windowQueryArgs.transaction).toBe(mockTransaction);
    });
  });

  describe("lectureWindowServices transaction forwarding", () => {
    test("addLectureWindow reads back the created window using the active transaction", async () => {
      mockLectureWindowModel.create.mockResolvedValueOnce({ lectureWindowId: 30 });
      mockLectureWindowModel.findOne.mockResolvedValueOnce({ lectureWindowId: 30, name: "Unit 1" });

      const result = await runInTenantContext(() =>
        lectureWindowServices.addLectureWindow(
          {
            subjectId: 188,
            sessionId: 17,
            academicYearId: 60,
            startDate: "2026-01-01",
            endDate: "2026-01-10",
            name: "Unit 1",
          },
          48,
          48,
        ),
      );

      expect(result).toEqual({ lectureWindowId: 30, name: "Unit 1" });
      expect(mockLectureWindowModel.findOne.mock.calls[0][0].transaction).toBe(mockTransaction);
    });
  });

  describe("lessonController", () => {
    test("addLesson succeeds with 201 for user's POST /lesson/ payload", async () => {
      mockLectureWindowModel.findOne.mockResolvedValueOnce({ lectureWindowId: 30 });
      mockSubjectModel.findByPk.mockResolvedValueOnce({
        subjectId: 188,
        courseInfo: { departmentId: 9 },
      });
      const created = { lessonId: 101, lectureWindowId: 30, name: "sdsdd" };
      mockLessonModel.create.mockResolvedValueOnce(created);

      const req = {
        user: { userId: 48 },
        body: {
          lectureWindowId: 30,
          name: "sdsdd",
          description: "asdasd",
          userId: "48",
          subjectId: "188",
          sessionId: "17",
          academicYearId: 60,
        },
      };
      const res = createMockRes();

      await runInTenantContext(() => lessonController.addLesson(req, res));

      expect(res.statusCode).toBe(201);
      expect(res.body).toEqual({
        message: "Data added successfully",
        lessonData: created,
      });
    });

    test("addLesson returns 400 instead of passing academicYearId: NaN when active context lacks academicYearId", async () => {
      const req = {
        user: { userId: 48 },
        body: {
          lectureWindowId: 30,
          name: "sdsdd",
          description: "asdasd",
          userId: "48",
          subjectId: "188",
          sessionId: "17",
          academicYearId: 60,
        },
      };
      const res = createMockRes();

      await runInTenantContext(() => lessonController.addLesson(req, res), {
        academicYearId: undefined,
      });

      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ error: "Active academicYearId is required" });
      expect(mockLectureWindowModel.findOne).not.toHaveBeenCalled();
    });

    test("addMyLesson returns 400 when active context lacks academicYearId", async () => {
      const req = {
        user: { userId: 48 },
        body: {
          lectureWindowId: 30,
          name: "sdsdd",
          subjectId: "188",
          sessionId: "17",
        },
      };
      const res = createMockRes();

      await runInTenantContext(() => lessonController.addMyLesson(req, res), {
        academicYearId: undefined,
      });

      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ error: "Active academicYearId is required" });
    });

    test("updateMyLesson forwards academicYearId from request context when updating lectureWindowId", async () => {
      mockLessonModel.findOne
        .mockResolvedValueOnce({ lessonId: 5, userId: 48 })
        .mockResolvedValueOnce({ lessonId: 5 })
        .mockResolvedValueOnce({ lessonId: 5, lectureWindowId: 30 });
      mockLectureWindowModel.findOne.mockResolvedValueOnce({ lectureWindowId: 30 });
      mockLessonModel.update.mockResolvedValueOnce([1]);

      const req = {
        params: { lessonId: "5" },
        user: { userId: 48 },
        body: { lectureWindowId: 30 },
      };
      const res = createMockRes();

      await runInTenantContext(() => lessonController.updateMyLesson(req, res));

      expect(res.statusCode).toBe(200);
      expect(mockLectureWindowModel.findOne.mock.calls[0][0].where).toEqual({
        universityId: 4,
        instituteId: 12,
        academicYearId: 60,
        lectureWindowId: 30,
      });
    });

    test("linkLessonsToWindow returns 400 when active context lacks academicYearId", async () => {
      const req = {
        query: { lessonId: "5" },
        body: { lectureWindowId: 30 },
        user: { userId: 48 },
      };
      const res = createMockRes();

      await runInTenantContext(() => lessonController.linkLessonsToWindow(req, res), {
        academicYearId: undefined,
      });

      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual(
        expect.objectContaining({
          success: false,
          message: "Active academicYearId is required",
        }),
      );
    });
  });
});

