import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import { Op } from "sequelize";

const defineStubModel = (name, extra = {}) => ({
  name,
  primaryKeyAttribute: "id",
  rawAttributes: {
    universityId: {},
    instituteId: {},
    ...extra.rawAttributes,
  },
  scopeConfig: { university: true, institute: true, academicYear: false },
  findOne: jest.fn(),
  findAll: jest.fn(),
  belongsTo: jest.fn(),
  hasMany: jest.fn(),
  hasOne: jest.fn(),
  belongsToMany: jest.fn(),
  beforeUpdate: jest.fn(),
  beforeDestroy: jest.fn(),
  beforeValidate: jest.fn(),
  beforeCreate: jest.fn(),
  beforeSave: jest.fn(),
  afterCreate: jest.fn(),
  afterUpdate: jest.fn(),
  afterDestroy: jest.fn(),
  addHook: jest.fn(),
  ...extra,
});

const mockExamInvigilatorAssignmentModel = defineStubModel(
  "exam_invigilator_assignment",
  { primaryKeyAttribute: "examInvigilatorAssignmentId" },
);
const mockExamScheduleRoomCapacityModel = defineStubModel(
  "exam_schedule_room_capacity",
  { primaryKeyAttribute: "examScheduleRoomCapacityId" },
);
const mockStudentExamSeatModel = defineStubModel("student_exam_seat", {
  primaryKeyAttribute: "studentExamSeatId",
});
const mockEligibilityModel = defineStubModel("examination_session_eligibility");
const mockAnswerSheetQrModel = defineStubModel("answer_sheet_qr", {
  rawAttributes: {
    id: {},
    qr: {},
    studentId: {},
    examScheduleId: {},
    universityId: {},
    instituteId: {},
  },
});

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn((name) => defineStubModel(name)),
    literal: jest.fn((v) => v),
    transaction: jest.fn(async (fn) => fn({})),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  examInvigilatorAssignmentModel: mockExamInvigilatorAssignmentModel,
  examScheduleRoomCapacityModel: mockExamScheduleRoomCapacityModel,
  studentExamSeatModel: mockStudentExamSeatModel,
  examinationSessionEligibilityModel: mockEligibilityModel,
  answerSheetQrModel: mockAnswerSheetQrModel,
  examinationSessionSlotModel: defineStubModel("examination_session_slot"),
  examinationSessionModel: defineStubModel("examination_session"),
  classRoomModel: defineStubModel("class_room_section"),
  examScheduleModel: defineStubModel("exam_schedule"),
  subjectModel: defineStubModel("subject"),
  studentModel: defineStubModel("students"),
}));

jest.unstable_mockModule("../modules/student/services/studentCountServices.js", () => ({
  getStudentCountMapByGroups: jest.fn(),
}));

const { requestContext } = await import("../utility/requestContext.js");

jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 7, universityId: 4, defaultInstituteId: 10 };
    requestContext.run(
      { userId: 7, universityId: 4, instituteId: 10, defaultRole: "TEACHER" },
      () => next(),
    );
  },
}));

const { default: route } = await import(
  "../modules/examination/routes/examInvigilatorAssignmentRoute.js"
);
const repo = await import(
  "../modules/examination/repository/examInvigilatorAssignmentRepository.js"
);

const app = express();
app.use("/examInvigilatorAssignment", route);

describe("GET /examInvigilatorAssignment/my/assignmentstudent mapped status", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("marks mapped vs unmapped students accurately per (studentId, examScheduleId) and returns summary counts", async () => {
    mockExamInvigilatorAssignmentModel.findOne.mockResolvedValue({
      examInvigilatorAssignmentId: 12,
      examinationSessionSlotId: 3,
      examDate: "2026-12-16",
      classRoomSectionId: 20,
      userId: 7,
      classRoom: { classRoomSectionId: 20, roomNumber: "Studio-1" },
      examinationSessionSlot: {
        examinationSessionSlotId: 3,
        slotNumber: 1,
        startTime: "09:00:00",
        endTime: "12:00:00",
        examinationSessionId: 5,
        examinationSession: {
          examinationSessionId: 5,
          sessionName: "Dec 2026",
          status: "ACTIVE",
        },
      },
    });

    mockExamScheduleRoomCapacityModel.findAll.mockResolvedValue([
      {
        examScheduleRoomCapacityId: 31,
        examSchedule: {
          examScheduleId: 11,
          subjectSchedule: {
            subjectId: 1,
            subjectName: "Building Construction I",
            subjectCode: "BARC0101",
          },
        },
      },
      {
        examScheduleRoomCapacityId: 32,
        examSchedule: {
          examScheduleId: 12,
          subjectSchedule: {
            subjectId: 2,
            subjectName: "History of Architecture I",
            subjectCode: "BARC0104",
          },
        },
      },
    ]);

    mockStudentExamSeatModel.findAll.mockResolvedValue([
      {
        studentExamSeatId: 1,
        examScheduleRoomCapacityId: 31,
        studentId: 101,
        row: 1,
        column: 1,
        student: {
          studentId: 101,
          firstName: "Aarav",
          lastName: "Sharma",
          scholarNumber: "SCH-101",
          enrollNumber: "ENR-101",
          rollNumber: "R-101",
        },
      },
      {
        studentExamSeatId: 2,
        examScheduleRoomCapacityId: 32,
        studentId: 102,
        row: 1,
        column: 2,
        student: {
          studentId: 102,
          firstName: "Diya",
          lastName: "Verma",
          scholarNumber: "SCH-102",
          enrollNumber: "ENR-102",
          rollNumber: "R-102",
        },
      },
      {
        studentExamSeatId: 3,
        examScheduleRoomCapacityId: 31,
        studentId: 103,
        row: 1,
        column: 3,
        student: {
          studentId: 103,
          firstName: "Kabir",
          lastName: "Mehta",
          scholarNumber: "SCH-103",
          enrollNumber: null,
          rollNumber: null,
        },
      },
    ]);

    mockEligibilityModel.findAll.mockResolvedValue([]);
    mockAnswerSheetQrModel.findAll.mockResolvedValue([
      {
        id: 501,
        qr: "983a8058-bf00-47a1-8b4c-d2c9c49cca25",
        studentId: 101,
        examScheduleId: 11,
      },
      {
        id: 502,
        qr: "qr-sched-12-student-102",
        studentId: 102,
        examScheduleId: 12,
      },
    ]);

    const res = await request(app).get(
      "/examInvigilatorAssignment/my/assignmentstudent?examInvigilatorAssignmentId=12",
    );

    expect(res.statusCode).toBe(200);
    expect(mockAnswerSheetQrModel.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          universityId: 4,
          instituteId: 10,
          studentId: { [Op.in]: [101, 102, 103] },
          examScheduleId: { [Op.in]: [11, 12] },
        },
        attributes: ["id", "qr", "studentId", "examScheduleId"],
        raw: true,
      }),
    );

    expect(res.body.data.totalStudents).toBe(3);
    expect(res.body.data.mappedStudentsCount).toBe(2);
    expect(res.body.data.unmappedStudentsCount).toBe(1);
    expect(res.body.data.students).toEqual([
      expect.objectContaining({
        studentId: 101,
        examScheduleId: 11,
        isAnswerSheetMapped: true,
        isMapped: true,
        answerSheetQrId: 501,
        answerSheetQr: "983a8058-bf00-47a1-8b4c-d2c9c49cca25",
      }),
      expect.objectContaining({
        studentId: 102,
        examScheduleId: 12,
        isAnswerSheetMapped: true,
        isMapped: true,
        answerSheetQrId: 502,
        answerSheetQr: "qr-sched-12-student-102",
      }),
      expect.objectContaining({
        studentId: 103,
        examScheduleId: 11,
        isAnswerSheetMapped: false,
        isMapped: false,
        answerSheetQrId: null,
        answerSheetQr: null,
      }),
    ]);

    // Search filters students[] while preserving total/mapped/unmapped summary counts
    const searchRes = await request(app).get(
      "/examInvigilatorAssignment/my/assignmentstudent?examInvigilatorAssignmentId=12&search=Kabir",
    );
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.body.data.totalStudents).toBe(3);
    expect(searchRes.body.data.mappedStudentsCount).toBe(2);
    expect(searchRes.body.data.unmappedStudentsCount).toBe(1);
    expect(searchRes.body.data.students).toHaveLength(1);
    expect(searchRes.body.data.students[0]).toMatchObject({
      studentId: 103,
      isAnswerSheetMapped: false,
      isMapped: false,
    });
  });

  test("repository getMappedAnswerSheetQrsForStudentsAndSchedules short-circuits empty inputs", async () => {
    expect(
      await repo.getMappedAnswerSheetQrsForStudentsAndSchedules([], [11]),
    ).toEqual([]);
    expect(
      await repo.getMappedAnswerSheetQrsForStudentsAndSchedules([101], []),
    ).toEqual([]);
    expect(mockAnswerSheetQrModel.findAll).not.toHaveBeenCalled();
  });
});
