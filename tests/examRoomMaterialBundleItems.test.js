import { jest } from "@jest/globals";

describe("examRoomMaterialBundleRepository.updateBundleItems", () => {
  test("updates existing items (preserving omitted fields & createdBy) and creates new items without bulkCreate", async () => {
    jest.resetModules();

    const existingAnswerSheetUpdate = jest.fn(async function update(payload) {
      Object.assign(this, payload);
      return this;
    });

    const existingAnswerSheet = {
      examRoomMaterialItemId: 101,
      examRoomMaterialBundleId: 9,
      itemType: "ANSWER_SHEET",
      plannedQuantity: 60,
      issuedQuantity: 0,
      createdBy: 5,
      update: existingAnswerSheetUpdate,
    };

    const createdItems = [];
    const storedItems = [existingAnswerSheet];

    const mockItemModel = {
      findAll: jest.fn(async () => storedItems),
      create: jest.fn(async (payload) => {
        const created = { examRoomMaterialItemId: 102, ...payload };
        createdItems.push(created);
        storedItems.push(created);
        return created;
      }),
      bulkCreate: jest.fn(() => {
        throw new Error("bulkCreate should not be called in updateBundleItems");
      }),
    };

    await jest.unstable_mockModule("../models/index.js", () => ({
      examRoomMaterialItemModel: mockItemModel,
      examRoomMaterialBundleModel: {},
      examScheduleRoomCapacityModel: {},
      examScheduleModel: {},
      subjectModel: {},
      curriculumBatchTermMappingModel: {},
      curriculumBatchMappingModel: {},
      batchModel: {},
      examinationSessionSlotModel: {},
      studentExamSeatModel: {},
      classRoomModel: {},
      examInvigilatorAssignmentModel: {},
      users: {},
      userModel: {},
    }));

    const repo = await import(
      "../modules/examination/repository/examRoomMaterialBundleRepository.js"
    );

    const tx = { id: "tx-items-9" };
    const result = await repo.updateBundleItems(
      9,
      [
        {
          examRoomMaterialBundleId: 9,
          examRoomMaterialItemId: 101,
          itemType: "ANSWER_SHEET",
          plannedQuantity: undefined,
          issuedQuantity: 45,
          createdBy: 99,
          updatedBy: 99,
        },
        {
          examRoomMaterialBundleId: 9,
          itemType: "GRAPH_SHEET",
          plannedQuantity: 15,
          issuedQuantity: 15,
          createdBy: 99,
          updatedBy: 99,
        },
      ],
      tx,
    );

    expect(mockItemModel.bulkCreate).not.toHaveBeenCalled();
    expect(existingAnswerSheetUpdate).toHaveBeenCalledTimes(1);
    expect(existingAnswerSheetUpdate).toHaveBeenCalledWith(
      { issuedQuantity: 45, updatedBy: 99 },
      { transaction: tx },
    );

    expect(mockItemModel.create).toHaveBeenCalledTimes(1);
    expect(mockItemModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        examRoomMaterialBundleId: 9,
        itemType: "GRAPH_SHEET",
        plannedQuantity: 15,
        issuedQuantity: 15,
        createdBy: 99,
        updatedBy: 99,
      }),
      { transaction: tx },
    );

    expect(result).toHaveLength(2);
  });

  test("matches existing items by itemType when examRoomMaterialItemId is omitted (createBundle existing bundle path)", async () => {
    jest.resetModules();

    const existingUpdate = jest.fn(async function update(payload) {
      Object.assign(this, payload);
      return this;
    });

    const existingItem = {
      examRoomMaterialItemId: 105,
      examRoomMaterialBundleId: 9,
      itemType: "ANSWER_SHEET",
      plannedQuantity: 50,
      createdBy: 5,
      update: existingUpdate,
    };

    const mockItemModel = {
      findAll: jest.fn(async () => [existingItem]),
      create: jest.fn(),
      bulkCreate: jest.fn(),
    };

    await jest.unstable_mockModule("../models/index.js", () => ({
      examRoomMaterialItemModel: mockItemModel,
      examRoomMaterialBundleModel: {},
      examScheduleRoomCapacityModel: {},
      examScheduleModel: {},
      subjectModel: {},
      curriculumBatchTermMappingModel: {},
      curriculumBatchMappingModel: {},
      batchModel: {},
      examinationSessionSlotModel: {},
      studentExamSeatModel: {},
      classRoomModel: {},
      examInvigilatorAssignmentModel: {},
      users: {},
      userModel: {},
    }));

    const repo = await import(
      "../modules/examination/repository/examRoomMaterialBundleRepository.js"
    );

    const tx = { id: "tx-create-existing" };
    await repo.updateBundleItems(
      9,
      [
        {
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          plannedQuantity: 80,
          createdBy: 10,
          updatedBy: 10,
        },
      ],
      tx,
    );

    expect(mockItemModel.create).not.toHaveBeenCalled();
    expect(existingUpdate).toHaveBeenCalledWith(
      { plannedQuantity: 80, updatedBy: 10 },
      { transaction: tx },
    );
  });

  test("service updateBundleItems updates bundle 9 items cleanly inside audit transaction", async () => {
    jest.resetModules();

    const updateBundleItemsMock = jest.fn(async () => []);
    const getBundleByIdMock = jest.fn(async () => ({
      examRoomMaterialBundleId: 9,
      status: "PREPARING",
      classRoomSectionId: 12,
      examDate: "2026-12-26",
      examinationSessionSlotId: 3,
    }));
    const getBundleItemsByBundleIdMock = jest.fn(async () => [
      {
        examRoomMaterialItemId: 201,
        examRoomMaterialBundleId: 9,
        itemType: "ANSWER_SHEET",
        plannedQuantity: 50,
      },
    ]);

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) =>
        fn({ transaction: { id: "tx-service-9" } }),
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/examRoomMaterialBundleRepository.js",
      () => ({
        getBundleById: getBundleByIdMock,
        getBundleItemsByBundleId: getBundleItemsByBundleIdMock,
        updateBundleItems: updateBundleItemsMock,
        updateBundle: jest.fn(),
        findRoomCapacitiesForBundleRoom: jest.fn(async () => [
          {
            get: () => ({
              examScheduleRoomCapacityId: 1,
              examScheduleId: 2,
              capacity: 50,
              seats: [],
              classRoom: { roomNumber: "101" },
              examSchedule: {
                subjectSchedule: {
                  subjectId: 10,
                  subjectName: "Math",
                  subjectCode: "M101",
                  courseId: 1,
                },
                batch: { sessionId: 1 },
                curriculumSubjectTermMapping: { term: 1 },
                examinationSessionSlot: {
                  examinationSessionSlotId: 3,
                  slotNumber: 1,
                  startTime: "09:00",
                  endTime: "12:00",
                },
              },
            }),
          },
        ]),
        findBundleByMapping: jest.fn(async () => null),
        getInvigilators: jest.fn(async () => []),
      }),
    );

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    await service.updateBundleItems(
      9,
      {
        items: [
          {
            itemType: "ANSWER_SHEET",
            plannedQuantity: 75,
          },
        ],
      },
      { userId: 7 },
    );

    expect(updateBundleItemsMock).toHaveBeenCalledTimes(1);
    expect(updateBundleItemsMock).toHaveBeenCalledWith(
      9,
      [
        expect.objectContaining({
          examRoomMaterialBundleId: 9,
          examRoomMaterialItemId: 201,
          itemType: "ANSWER_SHEET",
          plannedQuantity: 75,
          updatedBy: 7,
        }),
      ],
      { id: "tx-service-9" },
    );
  });

  test("Sequelize model generates snake_case SQL columns for update and insert without camelCase plannedQuantity", async () => {
    jest.resetModules();

    const { default: examRoomMaterialItemModel } = await import(
      "../models/examRoomMaterialItemModel.js"
    );

    const executedQueries = [];
    const originalQuery = examRoomMaterialItemModel.sequelize.query;
    examRoomMaterialItemModel.sequelize.query = async (sql, opts) => {
      const queryText = typeof sql === "string" ? sql : sql?.query || "";
      executedQueries.push(queryText);
      return [opts?.instance || { dataValues: { examRoomMaterialItemId: 1 } }, 1];
    };

    try {
      const existing = examRoomMaterialItemModel.build(
        {
          examRoomMaterialItemId: 1,
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          plannedQuantity: 40,
          issuedQuantity: 0,
          createdBy: 1,
        },
        { isNewRecord: false },
      );

      await existing.update({ plannedQuantity: 55, updatedBy: 2 });
      await examRoomMaterialItemModel.create({
        examRoomMaterialBundleId: 9,
        itemType: "QUESTION_PAPER",
        plannedQuantity: 60,
        createdBy: 2,
        updatedBy: 2,
      });

      expect(executedQueries).toHaveLength(2);
      expect(executedQueries[0]).toContain("UPDATE `exam_room_material_item`");
      expect(executedQueries[0]).toContain("`planned_quantity`");
      expect(executedQueries[0]).not.toContain("plannedQuantity");

      expect(executedQueries[1]).toContain(
        "INSERT INTO `exam_room_material_item`",
      );
      expect(executedQueries[1]).toContain("`planned_quantity`");
      expect(executedQueries[1]).not.toContain("plannedQuantity");
      expect(executedQueries[1]).not.toContain("ON DUPLICATE KEY UPDATE");
    } finally {
      examRoomMaterialItemModel.sequelize.query = originalQuery;
    }
  });

  test("createBundle generates a valid UUID qrUuid and getBundleByRoomDetails returns qrUuid", async () => {
    jest.resetModules();

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    let capturedBundleData = null;
    const createdBundleId = 42;

    await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) =>
        fn({ transaction: { id: "tx-create-qr-uuid" } }),
    }));

    await jest.unstable_mockModule(
      "../modules/examination/repository/examRoomMaterialBundleRepository.js",
      () => ({
        findBundleByMapping: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ examRoomMaterialBundleId: createdBundleId }),
        findRoomCapacityByRoomDateSlot: jest.fn(async () => ({
          classRoom: { roomNumber: "A-202 Studio" },
        })),
        countBundlesByRoom: jest.fn(async () => 0),
        createBundle: jest.fn(async (bundleData) => {
          capturedBundleData = bundleData;
          return { examRoomMaterialBundleId: createdBundleId, ...bundleData };
        }),
        getBundleById: jest.fn(async () => ({
          get: () => ({
            examRoomMaterialBundleId: createdBundleId,
            bundleCode: capturedBundleData.bundleCode,
            qrUuid: capturedBundleData.qrUuid,
            status: "PREPARING",
            items: [],
            recipientUser: null,
            issuerUser: null,
            issuedAt: null,
            receiverUser: null,
            receivedAt: null,
            verifierUser: null,
            verifiedAt: null,
            remarks: null,
          }),
        })),
        findRoomCapacitiesForBundleRoom: jest.fn(async () => [
          {
            get: () => ({
              examScheduleRoomCapacityId: 1,
              examScheduleId: 10,
              capacity: 40,
              seats: [],
              classRoom: { roomNumber: "A-202 Studio" },
              examSchedule: {
                subjectSchedule: {
                  subjectId: 5,
                  subjectName: "Architecture",
                  subjectCode: "1AR4",
                  courseId: 1,
                },
                batch: { sessionId: 1 },
                curriculumSubjectTermMapping: { term: 1 },
                examinationSessionSlot: {
                  examinationSessionSlotId: 7,
                  slotNumber: 7,
                  startTime: "10:00",
                  endTime: "14:00",
                },
              },
            }),
          },
        ]),
        getInvigilators: jest.fn(async () => []),
      }),
    );

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    const details = await service.createBundle(
      {
        examDate: "2026-12-28",
        examinationSessionSlotId: 7,
        classRoomSectionId: 20,
        items: [{ itemType: "ANSWER_SHEET", plannedQuantity: 40 }],
      },
      { userId: 11, universityId: 1, defaultInstituteId: 2, defaultAcademicYearId: 3 },
    );

    expect(capturedBundleData).toBeTruthy();
    expect(capturedBundleData.qrUuid).toMatch(uuidRegex);
    expect(details.bundle.qrUuid).toBe(capturedBundleData.qrUuid);
  });

  test("examRoomMaterialBundleModel defines qrUuid mapped to qr_uuid", async () => {
    jest.resetModules();

    const { default: examRoomMaterialBundleModel } = await import(
      "../models/examRoomMaterialBundleModel.js"
    );

    const qrAttr = examRoomMaterialBundleModel.rawAttributes.qrUuid;
    expect(qrAttr).toBeDefined();
    expect(qrAttr.field).toBe("qr_uuid");
    expect(qrAttr.allowNull).toBe(false);
  });
});

describe("examRoomMaterialBundleService derived unusedQuantity and damagedQuantity", () => {
  function setupBundleServiceMocks({
    initialBundle = {
      examRoomMaterialBundleId: 9,
      status: "ISSUED",
      classRoomSectionId: 12,
      examDate: "2026-12-26",
      examinationSessionSlotId: 3,
    },
    initialItems = [],
  } = {}) {
    const updateBundleMock = jest.fn(async () => ({}));
    const updateBundleItemsMock = jest.fn(async () => []);
    const getBundleByIdMock = jest.fn(async () => initialBundle);
    const getBundleItemsByBundleIdMock = jest.fn(async () => initialItems);

    jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
      withAuditEvent: async (_eventType, fn) =>
        fn({ transaction: { id: "tx-derived" } }),
    }));

    jest.unstable_mockModule(
      "../modules/examination/repository/examRoomMaterialBundleRepository.js",
      () => ({
        getBundleById: getBundleByIdMock,
        getBundleItemsByBundleId: getBundleItemsByBundleIdMock,
        updateBundle: updateBundleMock,
        updateBundleItems: updateBundleItemsMock,
        getActiveInvigilatorsForRoomSlot: jest.fn(async () => [{ userId: 5 }]),
        findRoomCapacitiesForBundleRoom: jest.fn(async () => [
          {
            get: () => ({
              examScheduleRoomCapacityId: 1,
              examScheduleId: 2,
              capacity: 40,
              seats: [],
              classRoom: { roomNumber: "101" },
              examSchedule: {
                subjectSchedule: {
                  subjectId: 10,
                  subjectName: "Math",
                  subjectCode: "M101",
                  courseId: 1,
                },
                batch: { sessionId: 1 },
                curriculumSubjectTermMapping: { term: 1 },
                examinationSessionSlot: {
                  examinationSessionSlotId: 3,
                  slotNumber: 1,
                  startTime: "09:00",
                  endTime: "12:00",
                },
              },
            }),
          },
        ]),
        findBundleByMapping: jest.fn(async () => null),
        getInvigilators: jest.fn(async () => []),
      }),
    );

    return { updateBundleMock, updateBundleItemsMock };
  }

  test("ISSUED stage computes unused = issued - used, keeps damaged = 0 when returned = 0, and ignores manual unused/damaged overrides", async () => {
    jest.resetModules();

    const { updateBundleItemsMock } = setupBundleServiceMocks({
      initialBundle: {
        examRoomMaterialBundleId: 9,
        status: "READY",
        classRoomSectionId: 12,
        examDate: "2026-12-26",
        examinationSessionSlotId: 3,
      },
      initialItems: [
        {
          examRoomMaterialItemId: 201,
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          plannedQuantity: 40,
          issuedQuantity: 0,
          usedQuantity: 0,
          unusedQuantity: 0,
          returnedQuantity: 0,
          damagedQuantity: 0,
        },
      ],
    });

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    await service.updateBundleItems(
      9,
      {
        status: "ISSUED",
        issuedTo: 5,
        items: [
          {
            itemType: "ANSWER_SHEET",
            issuedQuantity: 40,
            unusedQuantity: 999,
            damagedQuantity: 888,
          },
        ],
      },
      { userId: 7 },
    );

    expect(updateBundleItemsMock).toHaveBeenCalledWith(
      9,
      [
        expect.objectContaining({
          itemType: "ANSWER_SHEET",
          issuedQuantity: 40,
          unusedQuantity: 40,
          damagedQuantity: 0,
        }),
      ],
      { id: "tx-derived" },
    );
  });

  test("partial invigilator update with only usedQuantity uses DB issuedQuantity, and returnedQuantity > 0 computes damaged = unused - returned", async () => {
    jest.resetModules();

    const { updateBundleItemsMock } = setupBundleServiceMocks({
      initialBundle: {
        examRoomMaterialBundleId: 9,
        status: "ISSUED",
        classRoomSectionId: 12,
        examDate: "2026-12-26",
        examinationSessionSlotId: 3,
      },
      initialItems: [
        {
          examRoomMaterialItemId: 201,
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          plannedQuantity: 40,
          issuedQuantity: 40,
          usedQuantity: 0,
          unusedQuantity: 40,
          returnedQuantity: 0,
          damagedQuantity: 0,
        },
      ],
    });

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    // Step 1: invigilator adds usedQuantity = 35 -> unused = 5, damaged = 0
    await service.updateBundleItems(
      9,
      {
        items: [{ itemType: "ANSWER_SHEET", usedQuantity: 35 }],
      },
      { userId: 5 },
    );

    expect(updateBundleItemsMock).toHaveBeenLastCalledWith(
      9,
      [
        expect.objectContaining({
          itemType: "ANSWER_SHEET",
          usedQuantity: 35,
          unusedQuantity: 5,
          damagedQuantity: 0,
        }),
      ],
      { id: "tx-derived" },
    );

    // Step 2: returnedQuantity = 3 -> damaged = 5 - 3 = 2
    await service.updateBundleItems(
      9,
      {
        items: [{ itemType: "ANSWER_SHEET", usedQuantity: 35, returnedQuantity: 3 }],
      },
      { userId: 7 },
    );

    expect(updateBundleItemsMock).toHaveBeenLastCalledWith(
      9,
      [
        expect.objectContaining({
          itemType: "ANSWER_SHEET",
          usedQuantity: 35,
          returnedQuantity: 3,
          unusedQuantity: 5,
          damagedQuantity: 2,
        }),
      ],
      { id: "tx-derived" },
    );
  });

  test("updateBundleStatus to RECEIVED syncs damagedQuantity = unusedQuantity - returnedQuantity on existing items", async () => {
    jest.resetModules();

    const { updateBundleMock, updateBundleItemsMock } = setupBundleServiceMocks({
      initialBundle: {
        examRoomMaterialBundleId: 9,
        status: "ISSUED",
        classRoomSectionId: 12,
        examDate: "2026-12-26",
        examinationSessionSlotId: 3,
      },
      initialItems: [
        {
          examRoomMaterialItemId: 201,
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          plannedQuantity: 40,
          issuedQuantity: 40,
          usedQuantity: 35,
          unusedQuantity: 5,
          returnedQuantity: 0,
          damagedQuantity: 0,
        },
        {
          examRoomMaterialItemId: 202,
          examRoomMaterialBundleId: 9,
          itemType: "ATTENDANCE_SHEET",
          plannedQuantity: 1,
          issuedQuantity: 1,
          usedQuantity: 1,
          unusedQuantity: 0,
          returnedQuantity: 0,
          damagedQuantity: 0,
        },
      ],
    });

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    await service.updateBundleStatus(9, "RECEIVED", { userId: 7 });

    expect(updateBundleMock).toHaveBeenCalledWith(
      9,
      expect.objectContaining({ status: "RECEIVED", receivedBy: 7 }),
      { transaction: { id: "tx-derived" } },
    );
    expect(updateBundleItemsMock).toHaveBeenCalledWith(
      9,
      [
        expect.objectContaining({
          examRoomMaterialItemId: 201,
          itemType: "ANSWER_SHEET",
          unusedQuantity: 5,
          damagedQuantity: 5,
        }),
      ],
      { id: "tx-derived" },
    );
  });

  test("updateBundleItems with only status=RECEIVED syncs untouched existing items too", async () => {
    jest.resetModules();

    const { updateBundleItemsMock } = setupBundleServiceMocks({
      initialBundle: {
        examRoomMaterialBundleId: 9,
        status: "ISSUED",
        classRoomSectionId: 12,
        examDate: "2026-12-26",
        examinationSessionSlotId: 3,
      },
      initialItems: [
        {
          examRoomMaterialItemId: 201,
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          issuedQuantity: 40,
          usedQuantity: 32,
          unusedQuantity: 8,
          returnedQuantity: 0,
          damagedQuantity: 0,
        },
      ],
    });

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    await service.updateBundleItems(9, { status: "RECEIVED" }, { userId: 7 });

    expect(updateBundleItemsMock).toHaveBeenCalledWith(
      9,
      [
        expect.objectContaining({
          examRoomMaterialItemId: 201,
          itemType: "ANSWER_SHEET",
          unusedQuantity: 8,
          damagedQuantity: 8,
        }),
      ],
      { id: "tx-derived" },
    );
  });

  test("rejects usedQuantity > issuedQuantity and returnedQuantity > unusedQuantity with 400 before writing", async () => {
    jest.resetModules();

    const { updateBundleMock, updateBundleItemsMock } = setupBundleServiceMocks({
      initialBundle: {
        examRoomMaterialBundleId: 9,
        status: "ISSUED",
        classRoomSectionId: 12,
        examDate: "2026-12-26",
        examinationSessionSlotId: 3,
      },
      initialItems: [
        {
          examRoomMaterialItemId: 201,
          examRoomMaterialBundleId: 9,
          itemType: "ANSWER_SHEET",
          issuedQuantity: 40,
          usedQuantity: 35,
          unusedQuantity: 5,
          returnedQuantity: 0,
          damagedQuantity: 0,
        },
      ],
    });

    const service = await import(
      "../modules/examination/services/examRoomMaterialBundleService.js"
    );

    await expect(
      service.updateBundleItems(
        9,
        { items: [{ itemType: "ANSWER_SHEET", usedQuantity: 45 }] },
        { userId: 5 },
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/Used quantity \(45\) cannot exceed issued quantity \(40\)/),
    });

    await expect(
      service.updateBundleItems(
        9,
        { items: [{ itemType: "ANSWER_SHEET", returnedQuantity: 8 }] },
        { userId: 7 },
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/Returned quantity \(8\) cannot exceed unused quantity \(5\)/),
    });

    expect(updateBundleMock).not.toHaveBeenCalled();
    expect(updateBundleItemsMock).not.toHaveBeenCalled();
  });

  test("PATCH /examRoomMaterialBundle/items/:id accepts nullable/optional unusedQuantity & damagedQuantity from disabled UI inputs", async () => {
    jest.resetModules();

    const express = (await import("express")).default;
    const request = (await import("supertest")).default;
    const updateBundleItemsServiceMock = jest.fn(async () => ({ bundle: { status: "ISSUED" } }));

    jest.unstable_mockModule("../middleware/authUser.js", () => ({
      default: (req, _res, next) => {
        req.user = { userId: 7 };
        next();
      },
    }));

    jest.unstable_mockModule(
      "../modules/examination/services/examRoomMaterialBundleService.js",
      () => ({
        getBundleList: jest.fn(),
        getBundleByQrId: jest.fn(),
        getBundleByRoomDetails: jest.fn(),
        createBundle: jest.fn(),
        createBundleAuto: jest.fn(),
        updateBundleItems: updateBundleItemsServiceMock,
        getBundleSummary: jest.fn(),
        updateBundleStatus: jest.fn(),
        getReadyBundleList: jest.fn(),
        getReceivedRooms: jest.fn(),
      }),
    );

    const { default: bundleRoute } = await import(
      "../modules/examination/routes/examRoomMaterialBundleRoute.js"
    );

    const app = express();
    app.use(express.json());
    app.use("/examRoomMaterialBundle", bundleRoute);

    const res = await request(app)
      .patch("/examRoomMaterialBundle/items/9")
      .send({
        items: [
          {
            itemType: "ANSWER_SHEET",
            usedQuantity: 35,
            unusedQuantity: null,
            damagedQuantity: 0,
          },
        ],
      });

    expect(res.statusCode).toBe(200);
    expect(updateBundleItemsServiceMock).toHaveBeenCalledWith(
      9,
      expect.objectContaining({
        items: [
          expect.objectContaining({
            itemType: "ANSWER_SHEET",
            usedQuantity: 35,
          }),
        ],
      }),
      { userId: 7 },
    );

    const negRes = await request(app)
      .patch("/examRoomMaterialBundle/items/9")
      .send({
        items: [{ itemType: "ANSWER_SHEET", usedQuantity: -1 }],
      });
    expect(negRes.statusCode).toBe(400);
  });
});
