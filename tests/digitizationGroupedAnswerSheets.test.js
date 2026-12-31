import { jest } from "@jest/globals";

const mockFindAndCountMappedAnswerSheets = jest.fn();
const mockFindAllMappedAnswerSheetsForGrouping = jest.fn();
const mockFindStudentSeatRoomsForSchedules = jest.fn();
const mockFindMaterialBundlesForRoomSlots = jest.fn();
const mockFindExamScheduleIdsByWhere = jest.fn();
const mockGetDownloadSignedUrl = jest.fn();
const mockResolveSelectionCombinations = jest.fn();

jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(() => ({})),
    literal: jest.fn((v) => v),
    transaction: jest.fn(),
  },
}));

jest.unstable_mockModule("../models/index.js", () => ({
  default: {},
  subjectModel: {},
  studentResultItemModel: {},
}));

jest.unstable_mockModule("../utility/scoped.js", () => ({
  buildScope: jest.fn(() => ({})),
  scoped: jest.fn(() => ({})),
}));

jest.unstable_mockModule("../modules/examination/repository/answerSheetQrRepository.js", () => ({
  findAndCountMappedAnswerSheets: mockFindAndCountMappedAnswerSheets,
  findAllMappedAnswerSheetsForGrouping: mockFindAllMappedAnswerSheetsForGrouping,
  findStudentSeatRoomsForSchedules: mockFindStudentSeatRoomsForSchedules,
  findMaterialBundlesForRoomSlots: mockFindMaterialBundlesForRoomSlots,
  findExamScheduleIdsByWhere: mockFindExamScheduleIdsByWhere,
}));

jest.unstable_mockModule(
  "../modules/examination/repository/answerSheetAnnotationRepository.js",
  () => ({}),
);
jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionRepository.js",
  () => ({}),
);
jest.unstable_mockModule(
  "../modules/examination/repository/examinationSessionStudentSubjectRepository.js",
  () => ({}),
);

jest.unstable_mockModule("../utility/s3Helper.js", () => ({
  getDownloadSignedUrl: mockGetDownloadSignedUrl,
}));

jest.unstable_mockModule("../utility/examScheduleSelection.js", () => ({
  resolveSelectionCombinations: mockResolveSelectionCombinations,
}));

jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn((_, fn) => fn({})),
}));

const { getMappedAnswerSheetsByExamSession } = await import(
  "../modules/examination/services/answerSheetQrServices.js"
);

function makeSheet({
  id,
  qr,
  studentId,
  firstName,
  enrollNumber,
  examScheduleId,
  examDate,
  slotId,
  subjectId,
  subjectName,
  subjectCode,
  s3Key,
  markingStatus = "pending",
  obtainedMarks = null,
  evaluatedAt = null,
}) {
  return {
    id,
    qr,
    studentId,
    examScheduleId,
    assignedToUser: null,
    assignmentId: null,
    deadlineDate: null,
    evaluatedAt,
    obtainedMarks,
    markingStatus,
    fileUploadId: id + 100,
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    student: {
      studentId,
      firstName,
      middleName: null,
      lastName: "Kumar",
      enrollNumber,
      scholarNumber: `SCH-${studentId}`,
    },
    examSchedule: {
      examScheduleId,
      examinationSessionId: 17,
      examDate,
      examTime: "10:00:00",
      duration: "180",
      term: 1,
      type: "Theory",
      subjectId,
      maximumMarks: 100,
      examinationSessionSlotId: slotId,
      subjectSchedule: {
        subjectId,
        subjectName,
        subjectCode,
        courseId: 5,
        courseInfo: {
          courseId: 5,
          courseName: "B.Arch",
          courseCode: "BAR",
          termType: "Term",
        },
      },
      examinationSessionSlot: {
        examinationSessionSlotId: slotId,
        slotNumber: 1,
        startTime: "10:00:00",
        endTime: "13:00:00",
      },
    },
    s3File: s3Key ? { id: id + 100, status: "active", s3Key, originalName: `${qr}.pdf`, mime: "application/pdf", size: 2048 } : null,
    assignedTeacher: null,
    evaluationAssignment: null,
  };
}

describe("Digitization getMappedAnswerSheetsByExamSession grouping", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetDownloadSignedUrl.mockImplementation(async (key) => `https://signed.test/${key}`);
    mockResolveSelectionCombinations.mockResolvedValue([]);
  });

  const sampleSheets = [
    makeSheet({
      id: 1,
      qr: "QR-001",
      studentId: 101,
      firstName: "Atul",
      enrollNumber: "EN-101",
      examScheduleId: 11,
      examDate: "2026-12-20",
      slotId: 1,
      subjectId: 201,
      subjectName: "Design Studio",
      subjectCode: "AR101",
      s3Key: "scripts/1.pdf",
      markingStatus: "submit",
      obtainedMarks: 78,
      evaluatedAt: "2026-12-22T12:00:00.000Z",
    }),
    makeSheet({
      id: 2,
      qr: "QR-002",
      studentId: 102,
      firstName: "Bhavya",
      enrollNumber: "EN-102",
      examScheduleId: 11,
      examDate: "2026-12-20",
      slotId: 1,
      subjectId: 201,
      subjectName: "Design Studio",
      subjectCode: "AR101",
      s3Key: "scripts/2.pdf",
    }),
    makeSheet({
      id: 3,
      qr: "QR-003",
      studentId: 103,
      firstName: "Harish",
      enrollNumber: "EN-103",
      examScheduleId: 12,
      examDate: "2026-12-21",
      slotId: 2,
      subjectId: 202,
      subjectName: "Building Materials",
      subjectCode: "AR102",
      s3Key: "scripts/3.pdf",
    }),
    makeSheet({
      id: 4,
      qr: "QR-004",
      studentId: 104,
      firstName: "Anil",
      enrollNumber: "EN-104",
      examScheduleId: 12,
      examDate: "2026-12-21",
      slotId: 2,
      subjectId: 202,
      subjectName: "Building Materials",
      subjectCode: "AR102",
      s3Key: "scripts/4.pdf",
    }),
  ];

  const sampleSeats = [
    {
      studentExamSeatId: 1,
      studentId: 101,
      row: 1,
      column: 1,
      roomCapacity: {
        examScheduleRoomCapacityId: 50,
        examScheduleId: 11,
        classRoomSectionId: 1,
        capacity: 30,
        classRoom: {
          classRoomSectionId: 1,
          roomNumber: "001",
          capacity: 40,
          examCapacity: 30,
          roomFloor: {
            floorId: 1,
            name: "Ground Floor",
            floorBuilding: { buildingId: 1, name: "Block A" },
          },
        },
      },
    },
    {
      studentExamSeatId: 2,
      studentId: 102,
      row: 1,
      column: 2,
      roomCapacity: {
        examScheduleRoomCapacityId: 50,
        examScheduleId: 11,
        classRoomSectionId: 1,
        capacity: 30,
        classRoom: {
          classRoomSectionId: 1,
          roomNumber: "001",
          capacity: 40,
          examCapacity: 30,
          roomFloor: {
            floorId: 1,
            name: "Ground Floor",
            floorBuilding: { buildingId: 1, name: "Block A" },
          },
        },
      },
    },
    {
      studentExamSeatId: 3,
      studentId: 103,
      row: 1,
      column: 1,
      roomCapacity: {
        examScheduleRoomCapacityId: 51,
        examScheduleId: 12,
        classRoomSectionId: 2,
        capacity: 50,
        classRoom: {
          classRoomSectionId: 2,
          roomNumber: "003",
          capacity: 50,
          examCapacity: 50,
          roomFloor: {
            floorId: 2,
            name: "First Floor",
            floorBuilding: { buildingId: 1, name: "Block A" },
          },
        },
      },
    },
    // Student 104 intentionally unseated to test fallback group
  ];

  const sampleBundles = [
    {
      examRoomMaterialBundleId: 700,
      bundleCode: "BND-001-S1",
      qrUuid: "uuid-700",
      status: "READY",
      examDate: "2026-12-20",
      examinationSessionSlotId: 1,
      classRoomSectionId: 1,
      classRoom: {
        classRoomSectionId: 1,
        roomNumber: "001",
        capacity: 40,
        examCapacity: 30,
        roomFloor: {
          floorId: 1,
          name: "Ground Floor",
          floorBuilding: { buildingId: 1, name: "Block A" },
        },
      },
      examinationSessionSlot: {
        examinationSessionSlotId: 1,
        slotNumber: 1,
        startTime: "10:00:00",
        endTime: "13:00:00",
      },
    },
    {
      examRoomMaterialBundleId: 701,
      bundleCode: "BND-003-S2",
      qrUuid: "uuid-701",
      status: "ISSUED",
      examDate: "2026-12-21",
      examinationSessionSlotId: 2,
      classRoomSectionId: 2,
      classRoom: {
        classRoomSectionId: 2,
        roomNumber: "003",
        capacity: 50,
        examCapacity: 50,
        roomFloor: {
          floorId: 2,
          name: "First Floor",
          floorBuilding: { buildingId: 1, name: "Block A" },
        },
      },
      examinationSessionSlot: {
        examinationSessionSlotId: 2,
        slotNumber: 2,
        startTime: "14:00:00",
        endTime: "17:00:00",
      },
    },
  ];

  test("preserves flat response when groupBy is omitted", async () => {
    mockFindAndCountMappedAnswerSheets.mockResolvedValue({
      count: 1,
      rows: [{ ...sampleSheets[0], get: () => ({ ...sampleSheets[0] }) }],
    });

    const result = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      page: 1,
      limit: 10,
    });

    expect(mockFindAndCountMappedAnswerSheets).toHaveBeenCalledTimes(1);
    expect(mockFindAllMappedAnswerSheetsForGrouping).not.toHaveBeenCalled();
    expect(result.data.groups).toBeUndefined();
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0].s3File.url).toBe("https://signed.test/scripts/1.pdf");
  });

  test("groups by room, paginates room groups, puts unseated in fallback group, and signs only active page URLs", async () => {
    mockFindAllMappedAnswerSheetsForGrouping.mockResolvedValue(sampleSheets);
    mockFindStudentSeatRoomsForSchedules.mockResolvedValue(sampleSeats);
    mockFindMaterialBundlesForRoomSlots.mockResolvedValue(sampleBundles);

    // Total 3 groups: Room 001 (2 sheets), Room 003 (1 sheet), No Room Assigned (1 sheet)
    const page1 = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      groupBy: "room",
      page: 1,
      limit: 2,
    });

    expect(page1.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(page1.data.summary).toEqual({
      totalAnswerSheets: 4,
      totalStudents: 4,
      evaluatedCount: 1,
      pendingCount: 3,
      totalGroups: 3,
    });
    expect(page1.data.groups).toHaveLength(2);
    expect(page1.data.groups[0]).toMatchObject({
      id: "room-1",
      roomNumber: "001",
      buildingName: "Block A",
      floorName: "Ground Floor",
      totalSheets: 2,
      evaluatedCount: 1,
      pendingCount: 1,
    });
    expect(page1.data.groups[0].bundles).toHaveLength(1);
    expect(page1.data.groups[0].bundles[0].bundleCode).toBe("BND-001-S1");
    expect(page1.data.groups[1]).toMatchObject({
      id: "room-2",
      roomNumber: "003",
      totalSheets: 1,
    });
    // Signed URLs only generated for Page 1's 3 sheets (Room 001 + Room 003), NOT student 104
    expect(mockGetDownloadSignedUrl).toHaveBeenCalledTimes(3);

    jest.clearAllMocks();
    mockGetDownloadSignedUrl.mockImplementation(async (key) => `https://signed.test/${key}`);
    mockFindAllMappedAnswerSheetsForGrouping.mockResolvedValue(sampleSheets);
    mockFindStudentSeatRoomsForSchedules.mockResolvedValue(sampleSeats);
    mockFindMaterialBundlesForRoomSlots.mockResolvedValue(sampleBundles);

    const page2 = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      groupBy: "room",
      page: 2,
      limit: 2,
    });

    expect(page2.data.groups).toHaveLength(1);
    expect(page2.data.groups[0]).toMatchObject({
      id: "unassigned-room",
      roomNumber: "No Room Assigned",
      isUnassigned: true,
      totalSheets: 1,
    });
    expect(mockGetDownloadSignedUrl).toHaveBeenCalledTimes(1);
  });

  test("groups by bundle and supports searching by bundleCode or student", async () => {
    mockFindAllMappedAnswerSheetsForGrouping.mockResolvedValue(sampleSheets);
    mockFindStudentSeatRoomsForSchedules.mockResolvedValue(sampleSeats);
    mockFindMaterialBundlesForRoomSlots.mockResolvedValue(sampleBundles);

    const res = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      groupBy: "bundle",
      page: 1,
      limit: 10,
    });

    expect(res.data.groups.map((g) => g.bundleCode)).toEqual([
      "BND-001-S1",
      "BND-003-S2",
      "Unbundled Sheets",
    ]);
    expect(res.data.groups[0]).toMatchObject({
      bundleStatus: "READY",
      roomNumber: "001",
      totalSheets: 2,
      evaluatedCount: 1,
      pendingCount: 1,
    });

    const filtered = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      groupBy: "bundle",
      search: "BND-003",
      page: 1,
      limit: 10,
    });

    expect(filtered.data.groups).toHaveLength(1);
    expect(filtered.data.groups[0].bundleCode).toBe("BND-003-S2");
    expect(filtered.data.summary.totalAnswerSheets).toBe(1);
  });

  test("supports status=unassigned and status=graded with groupBy=room for EvaluationTab", async () => {
    mockFindAllMappedAnswerSheetsForGrouping.mockResolvedValue([sampleSheets[1], sampleSheets[2]]);
    mockFindStudentSeatRoomsForSchedules.mockResolvedValue(sampleSeats);
    mockFindMaterialBundlesForRoomSlots.mockResolvedValue(sampleBundles);

    const unassignedRes = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      status: "unassigned",
      groupBy: "room",
      page: 1,
      limit: 10,
    });

    expect(mockFindAllMappedAnswerSheetsForGrouping).toHaveBeenCalledWith(
      expect.objectContaining({ assignedToUser: null }),
      expect.objectContaining({ examinationSessionId: 17 }),
    );
    expect(unassignedRes.data.groups).toHaveLength(2);
    expect(unassignedRes.data.groups[0].sheets[0].id).toBe(2);

    jest.clearAllMocks();
    mockGetDownloadSignedUrl.mockImplementation(async (key) => `https://signed.test/${key}`);
    mockFindAllMappedAnswerSheetsForGrouping.mockResolvedValue([sampleSheets[0]]);
    mockFindStudentSeatRoomsForSchedules.mockResolvedValue(sampleSeats);
    mockFindMaterialBundlesForRoomSlots.mockResolvedValue(sampleBundles);

    const gradedRes = await getMappedAnswerSheetsByExamSession({
      examinationSessionId: 17,
      status: "graded",
      groupBy: "bundle",
      page: 1,
      limit: 10,
    });

    expect(mockFindAllMappedAnswerSheetsForGrouping).toHaveBeenCalledWith(
      expect.objectContaining({ markingStatus: "submit" }),
      expect.objectContaining({ examinationSessionId: 17 }),
    );
    expect(gradedRes.data.groups).toHaveLength(1);
    expect(gradedRes.data.groups[0].bundleCode).toBe("BND-001-S1");
    expect(gradedRes.data.groups[0].evaluatedCount).toBe(1);
  });
});
