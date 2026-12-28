import { v4 as uuidv4 } from "uuid";
import * as repo from "../repository/examRoomMaterialBundleRepository.js";
import sequelize from "../../../database/sequelizeConfig.js";
import { getTenantStore } from "../../../utility/requestContext.js";
import {
  buildStudentGroupFromSchedule,
  lookupStudentCount,
} from "../../../utility/studentCount.js";
import { getStudentCountMapByGroups } from "../../../modules/student/services/studentCountServices.js";
import { toIntegerNumber, decimalAdd } from "../../../utility/decimalMoney.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

const RETURN_PHASE_BUNDLE_STATUSES = new Set([
  "RECEIVED",
  "VERIFIED",
  "CLOSED",
]);

function toNonNegativeInt(value, fallback = 0) {
  if (value === undefined || value === null) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Computes derived bundle item quantities server-side:
 *  - unusedQuantity = issuedQuantity - usedQuantity
 *  - damagedQuantity = unusedQuantity - returnedQuantity (only in return phase or when returnedQuantity > 0)
 */
function computeDerivedBundleItemQuantities({
  itemType,
  issuedQuantity,
  usedQuantity,
  returnedQuantity,
  effectiveStatus,
}) {
  const issued = toNonNegativeInt(issuedQuantity, 0);
  const used = toNonNegativeInt(usedQuantity, 0);
  const returned = toNonNegativeInt(returnedQuantity, 0);

  if (used > issued) {
    const error = new Error(
      `Used quantity (${used}) cannot exceed issued quantity (${issued}) for ${itemType}`,
    );
    error.statusCode = 400;
    throw error;
  }

  const unused = issued - used;

  if (returned > unused) {
    const error = new Error(
      `Returned quantity (${returned}) cannot exceed unused quantity (${unused}) for ${itemType}`,
    );
    error.statusCode = 400;
    throw error;
  }

  const isReturnPhase =
    RETURN_PHASE_BUNDLE_STATUSES.has(effectiveStatus) || returned > 0;
  const damaged = isReturnPhase ? unused - returned : 0;

  return {
    unusedQuantity: unused,
    damagedQuantity: damaged,
  };
}

function collectSyncedExistingItems({
  bundleId,
  existingItems,
  skipTypes,
  effectiveStatus,
  userId,
  now,
}) {
  const synced = [];
  for (const existing of existingItems) {
    if (skipTypes && skipTypes.has(existing.itemType)) {
      continue;
    }

    const derived = computeDerivedBundleItemQuantities({
      itemType: existing.itemType,
      issuedQuantity: existing.issuedQuantity,
      usedQuantity: existing.usedQuantity,
      returnedQuantity: existing.returnedQuantity,
      effectiveStatus,
    });

    const currentUnused = toNonNegativeInt(existing.unusedQuantity, 0);
    const currentDamaged = toNonNegativeInt(existing.damagedQuantity, 0);

    if (
      derived.unusedQuantity !== currentUnused ||
      derived.damagedQuantity !== currentDamaged
    ) {
      synced.push({
        examRoomMaterialBundleId: bundleId,
        examRoomMaterialItemId: existing.examRoomMaterialItemId,
        itemType: existing.itemType,
        unusedQuantity: derived.unusedQuantity,
        damagedQuantity: derived.damagedQuantity,
        updatedBy: userId,
        updatedAt: now,
        createdBy: userId,
      });
    }
  }
  return synced;
}

function generateBundleCode(roomNumber, seqId) {
  const cleanRoom = String(roomNumber || "000")
    .trim()
    .replace(/\s+/g, "");
  return `B-${cleanRoom}-${String(seqId).padStart(2, "0")}`;
}

function roomOccurrenceKey(classRoomSectionId, examDate, examinationSessionSlotId) {
  return `${classRoomSectionId}_${examDate}_${examinationSessionSlotId}`;
}

export async function getBundleList(filters, pagination) {
  const { limit = 10, page = 1 } = pagination;

  const result = await repo.getBundleList(filters, { limit, page });

  const roomMap = new Map();

  for (const rc of result.rows) {
    const plain = rc.get({ plain: true });
    const roomId = plain.classRoomSectionId;
    const schedule = plain.examSchedule;
    const slot = schedule.examinationSessionSlot;
    const key = roomOccurrenceKey(
      roomId,
      schedule.examDate,
      schedule.examinationSessionSlotId,
    );

    if (!roomMap.has(key)) {
      const invigilators = [];
      const assignments = plain.classRoom.examInvigilatorAssignments || [];
      for (const ia of assignments) {
        if (!ia.user || !ia.user.userId) continue;
        invigilators.push({
          userId: ia.user.userId,
          userName: ia.user.userName,
        });
      }

      roomMap.set(key, {
        classRoomSectionId: roomId,
        roomNumber: plain.classRoom.roomNumber,
        examCapacity: plain.classRoom.examCapacity,
        roomCapacity: plain.classRoom.capacity,
        examDate: schedule.examDate,
        slot: slot
          ? {
              examinationSessionSlotId: slot.examinationSessionSlotId,
              slotNumber: slot.slotNumber,
              startTime: slot.startTime,
              endTime: slot.endTime,
            }
          : null,
        invigilators,
        exams: [],
        bundle: null,
        _capacityIds: [],
      });
    }

    const roomObj = roomMap.get(key);
    roomObj._capacityIds.push(plain.examScheduleRoomCapacityId);

    const bundles = plain.classRoom.materialBundles || [];
    const bundle = bundles.length > 0 ? bundles[0] : null;

    if (bundle && !roomObj.bundle) {
      const quantities = {
        ANSWER_SHEET: 0,
        EXTRA_SHEET: 0,
        GRAPH_SHEET: 0,
        ROUGH_SHEET: 0,
        ATTENDANCE_SHEET: 0,
        ROOM_KIT: 0,
      };

      if (bundle.items) {
        for (const item of bundle.items) {
          quantities[item.itemType] = item.plannedQuantity || 0;
        }
      }

      roomObj.bundle = {
        examRoomMaterialBundleId: bundle.examRoomMaterialBundleId,
        bundleCode: bundle.bundleCode,
        qrUuid: bundle.qrUuid,
        status: bundle.status,
        materialQuantities: quantities,
        issuedTo: bundle.recipientUser
          ? {
              userId: bundle.recipientUser.userId,
              userName: bundle.recipientUser.userName,
            }
          : null,
        issuedBy: bundle.issuerUser
          ? {
              userId: bundle.issuerUser.userId,
              userName: bundle.issuerUser.userName,
            }
          : null,
        issuedAt: bundle.issuedAt,
      };
    }

    const subject = schedule.subjectSchedule;
    roomObj.exams.push({
      examScheduleRoomCapacityId: plain.examScheduleRoomCapacityId,
      examScheduleId: plain.examScheduleId,
      subjectId: subject ? subject.subjectId : null,
      subjectName: subject ? subject.subjectName : null,
      subjectCode: subject ? subject.subjectCode : null,
      courseId: subject ? subject.courseId : null,
      sessionId: schedule.sessionId,
      term: schedule.term,
      capacity: 0,
      studentCount: 0,
      isRoomAllocationDone: false,
      _schedule: schedule,
    });
  }

  const allRooms = [...roomMap.values()];
  const total = allRooms.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 10);
  const offset = (pageNum - 1) * limitNum;
  const pageRooms = allRooms.slice(offset, offset + limitNum);

  const capacityIds = [];
  const studentGroups = [];
  for (const roomObj of pageRooms) {
    for (const id of roomObj._capacityIds) {
      capacityIds.push(id);
    }
    for (const exam of roomObj.exams) {
      if (exam._schedule) {
        const group = buildStudentGroupFromSchedule(exam._schedule);
        if (group) studentGroups.push(group);
      }
    }
  }

  const [seatCounts, studentCountMap] = await Promise.all([
    capacityIds.length ? repo.getSeatCounts(capacityIds) : Promise.resolve([]),
    studentGroups.length
      ? getStudentCountMapByGroups(studentGroups)
      : Promise.resolve(new Map()),
  ]);
  const seatCountsMap = new Map();
  for (const sc of seatCounts) {
    seatCountsMap.set(
      sc.examScheduleRoomCapacityId,
      Number(sc.studentCount || 0),
    );
  }

  const rows = [];
  for (const roomObj of pageRooms) {
    for (const exam of roomObj.exams) {
      const allocatedSeatCount =
        seatCountsMap.get(exam.examScheduleRoomCapacityId) || 0;
      const studentCount = exam._schedule
        ? lookupStudentCount(
            studentCountMap,
            buildStudentGroupFromSchedule(exam._schedule),
          )
        : 0;
      exam.capacity = studentCount;
      exam.studentCount = studentCount;
      exam.allocatedSeatCount = allocatedSeatCount;
      exam.isRoomAllocationDone = allocatedSeatCount > 0;
      delete exam._schedule;
    }

    const classMaxCounts = {};
    for (const exam of roomObj.exams) {
      const classKey = `${exam.courseId}_${exam.sessionId}_${exam.term}`;
      if (exam.studentCount > 0) {
        classMaxCounts[classKey] = Math.max(
          classMaxCounts[classKey] || 0,
          exam.studentCount,
        );
      }
    }

    let totalStudentCount = 0;
    for (const exam of roomObj.exams) {
      const classKey = `${exam.courseId}_${exam.sessionId}_${exam.term}`;
      const maxCount = classMaxCounts[classKey] || 0;
      if (exam.studentCount === 0 && maxCount > 0) {
        exam.studentCount = maxCount;
        exam.capacity = maxCount;
      }
      totalStudentCount = toIntegerNumber(
        decimalAdd(totalStudentCount, exam.studentCount),
      );
    }

    roomObj.studentCount = totalStudentCount;
    roomObj.invigilatorTrue = roomObj.invigilators.length > 0;

    if (!roomObj.invigilatorTrue) {
      roomObj.operationalStatus = "Invigilator Pending";
    } else if (!roomObj.bundle) {
      roomObj.operationalStatus = "Bundle Not Created";
    } else {
      roomObj.operationalStatus = `Bundle ${roomObj.bundle.status}`;
    }

    delete roomObj._capacityIds;
    rows.push(roomObj);
  }

  return {
    rows,
    count: total,
  };
}

export async function getBundleByQrId(qrId) {
  const fullBundle = await repo.getBundleByQrUuid(qrId);
  if (!fullBundle) {
    const error = new Error("Bundle not found for the given qrId");
    error.statusCode = 404;
    throw error;
  }

  const plainBundle = fullBundle.get ? fullBundle.get({ plain: true }) : fullBundle;
  const items = (plainBundle.items || []).map((item) => {
    const plainItem = item.get ? item.get({ plain: true }) : item;
    const planned = plainItem.plannedQuantity || 0;
    const issued = plainItem.issuedQuantity || 0;
    return {
      ...plainItem,
      pendingQuantity: Math.max(planned - issued, 0),
    };
  });

  let totalPlannedQuantity = 0;
  let totalIssuedQuantity = 0;
  for (const item of items) {
    totalPlannedQuantity += item.plannedQuantity || 0;
    totalIssuedQuantity += item.issuedQuantity || 0;
  }

  const slot = plainBundle.examinationSessionSlot || null;
  return {
    examRoomMaterialBundleId: plainBundle.examRoomMaterialBundleId,
    bundleCode: plainBundle.bundleCode,
    qrUuid: plainBundle.qrUuid,
    status: plainBundle.status,
    examDate: plainBundle.examDate,
    examinationSessionSlotId: plainBundle.examinationSessionSlotId,
    examinationSessionId: slot?.examinationSessionId ?? null,
    classRoomSectionId: plainBundle.classRoomSectionId,
    classRoom: plainBundle.classRoom || null,
    examinationSessionSlot: slot,
    items,
    materialTypes: items.length,
    totalPlannedQuantity,
    totalIssuedQuantity,
    issuedToUser: plainBundle.recipientUser || null,
    issuedByUser: plainBundle.issuerUser || null,
    issuedAt: plainBundle.issuedAt,
    receivedByUser: plainBundle.receiverUser || null,
    receivedAt: plainBundle.receivedAt,
    verifiedByUser: plainBundle.verifierUser || null,
    verifiedAt: plainBundle.verifiedAt,
    remarks: plainBundle.remarks,
  };
}

export async function getBundleByRoomDetails(
  classRoomSectionId,
  examDate,
  examinationSessionSlotId,
  examinationSessionId,
) {
  const sharingCapacities = await repo.findRoomCapacitiesForBundleRoom(
    classRoomSectionId,
    examDate,
    examinationSessionSlotId,
    { examinationSessionId },
  );

  if (sharingCapacities.length === 0) {
    const error = new Error(
      "No exam schedule found for this room, date, and slot",
    );
    error.statusCode = 404;
    throw error;
  }

  const firstRc = sharingCapacities[0].get({ plain: true });

  let totalStudentCount = 0;
  const exams = [];
  for (const rc of sharingCapacities) {
    const plainRc = rc.get({ plain: true });
    const seats = plainRc.seats || [];
    const count = seats.length;
    totalStudentCount += count;
    const subject = plainRc.examSchedule.subjectSchedule;
    exams.push({
      examScheduleRoomCapacityId: plainRc.examScheduleRoomCapacityId,
      examScheduleId: plainRc.examScheduleId,
      subjectId: subject ? subject.subjectId : null,
      subjectName: subject ? subject.subjectName : null,
      subjectCode: subject ? subject.subjectCode : null,
      courseId: subject ? subject.courseId : null,
      sessionId: plainRc.examSchedule.batch?.sessionId || null,
      term:
        plainRc.examSchedule.curriculumSubjectTermMapping?.term ??
        plainRc.examSchedule.term,
      capacity: plainRc.capacity,
      studentCount: count,
      isRoomAllocationDone: count > 0,
    });
  }

  const bundle = await repo.findBundleByMapping(
    examDate,
    examinationSessionSlotId,
    classRoomSectionId,
  );
  let bundleDetails = null;

  if (bundle) {
    const fullBundle = await repo.getBundleById(
      bundle.examRoomMaterialBundleId,
    );
    if (fullBundle) {
      const plainBundle = fullBundle.get({ plain: true });
      const items = plainBundle.items || [];
      for (const item of items) {
        const planned = item.plannedQuantity || 0;
        const issued = item.issuedQuantity || 0;
        item.pendingQuantity = Math.max(planned - issued, 0);
      }
      bundleDetails = {
        examRoomMaterialBundleId: plainBundle.examRoomMaterialBundleId,
        bundleCode: plainBundle.bundleCode,
        qrUuid: plainBundle.qrUuid,
        status: plainBundle.status,
        items,
        issuedToUser: plainBundle.recipientUser,
        issuedByUser: plainBundle.issuerUser,
        issuedAt: plainBundle.issuedAt,
        receivedByUser: plainBundle.receiverUser,
        receivedAt: plainBundle.receivedAt,
        verifiedByUser: plainBundle.verifierUser,
        verifiedAt: plainBundle.verifiedAt,
        remarks: plainBundle.remarks,
      };
    }
  }

  let TotalMaterial = 0;
  let issuedmaterial = 0;
  let materialTypes = 0;

  if (bundleDetails) {
    materialTypes = bundleDetails.items.length;
    for (const item of bundleDetails.items) {
      TotalMaterial += item.plannedQuantity || 0;
      issuedmaterial += item.issuedQuantity || 0;
    }
  }

  const invigilatorsRaw = await repo.getInvigilators(
    examinationSessionSlotId,
    examDate,
    classRoomSectionId,
  );
  const invigilators = [];
  for (const inv of invigilatorsRaw) {
    invigilators.push({
      userId: inv.user ? inv.user.userId : inv.userId,
      userName: inv.user ? inv.user.userName : "",
    });
  }

  const slot = firstRc.examSchedule.examinationSessionSlot;

  return {
    classRoomSectionId,
    roomNumber: firstRc.classRoom.roomNumber,
    examDate,
    examinationSessionSlotId,
    slot: slot
      ? {
          examinationSessionSlotId: slot.examinationSessionSlotId,
          slotNumber: slot.slotNumber,
          startTime: slot.startTime,
          endTime: slot.endTime,
        }
      : null,
    studentCount: totalStudentCount,
    isRoomAllocationDone: totalStudentCount > 0,
    isBundleCreated: bundleDetails !== null,
    bundleCode: bundleDetails ? bundleDetails.bundleCode : null,
    totalMaterial: TotalMaterial,
    issuedMaterial: issuedmaterial,
    materialTypes,
    exams,
    bundle: bundleDetails,
    invigilators,
  };
}

export async function createBundle(payload, user) {
  const {
    examDate,
    examinationSessionSlotId,
    classRoomSectionId,
    items,
    issuedTo,
  } = payload;

  return withAuditEvent(AUDIT_EVENTS.EXAM_ROOM_MATERIAL_BUNDLE_CREATE, async ({ transaction }) => {
    const existing = await repo.findBundleByMapping(
      examDate,
      examinationSessionSlotId,
      classRoomSectionId,
      transaction,
    );

    if (existing) {
      if (existing.status === "CLOSED") {
        const error = new Error("Cannot update a closed bundle");
        error.statusCode = 400;
        throw error;
      }

      if (issuedTo) {
        const invigilators = await repo.getActiveInvigilatorsForRoomSlot(
          classRoomSectionId,
          examDate,
          examinationSessionSlotId,
          transaction,
        );
        let isInvigilator = false;
        for (const ia of invigilators) {
          if (Number(ia.userId) === Number(issuedTo)) {
            isInvigilator = true;
            break;
          }
        }
        if (!isInvigilator) {
          const error = new Error(
            "The recipient must be an assigned invigilator for this room slot",
          );
          error.statusCode = 400;
          throw error;
        }

        await repo.updateBundle(
          existing.examRoomMaterialBundleId,
          {
            status: "ISSUED",
            issuedTo,
            issuedBy: user.userId,
            issuedAt: new Date(),
            updatedBy: user.userId,
          },
          { transaction },
        );
      }

      const itemsData = [];
      for (const item of items) {
        itemsData.push({
          examRoomMaterialBundleId: existing.examRoomMaterialBundleId,
          itemType: item.itemType,
          plannedQuantity: item.plannedQuantity || 0,
          issuedQuantity: 0,
          usedQuantity: 0,
          unusedQuantity: 0,
          returnedQuantity: 0,
          damagedQuantity: 0,
          remarks: item.remarks || null,
          createdBy: user.userId,
          updatedBy: user.userId,
        });
      }

      await repo.updateBundleItems(
        existing.examRoomMaterialBundleId,
        itemsData,
        transaction,
      );
      return getBundleByRoomDetails(
        classRoomSectionId,
        examDate,
        examinationSessionSlotId,
      );
    }

    const capacity = await repo.findRoomCapacityByRoomDateSlot(
      classRoomSectionId,
      examDate,
      examinationSessionSlotId,
      { transaction },
    );
    if (!capacity) {
      const error = new Error(
        "No exam schedule capacity found for the given date, slot, and room",
      );
      error.statusCode = 404;
      throw error;
    }

    if (issuedTo) {
      const invigilators = await repo.getActiveInvigilatorsForRoomSlot(
        classRoomSectionId,
        examDate,
        examinationSessionSlotId,
        transaction,
      );
      let isInvigilator = false;
      for (const ia of invigilators) {
        if (Number(ia.userId) === Number(issuedTo)) {
          isInvigilator = true;
          break;
        }
      }
      if (!isInvigilator) {
        const error = new Error(
          "The recipient must be an assigned invigilator for this room slot",
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const roomNumber = capacity.classRoom
      ? capacity.classRoom.roomNumber || ""
      : "";
    const existingBundlesCount = await repo.countBundlesByRoom(
      classRoomSectionId,
      { transaction },
    );
    const bundleCode = generateBundleCode(roomNumber, existingBundlesCount + 1);

    const tenantStore = getTenantStore();
    const universityId = tenantStore.universityId || user.universityId;
    const instituteId = tenantStore.instituteId || user.defaultInstituteId;
    const academicYearId =
      tenantStore.academicYearId || user.defaultAcademicYearId;

    const bundleData = {
      examDate,
      examinationSessionSlotId,
      classRoomSectionId,
      bundleCode,
      qrUuid: uuidv4(),
      status: issuedTo ? "ISSUED" : "PREPARING",
      issuedTo: issuedTo || null,
      issuedBy: issuedTo ? user.userId : null,
      issuedAt: issuedTo ? new Date() : null,
      universityId,
      instituteId,
      academicYearId,
      createdBy: user.userId,
      updatedBy: user.userId,
    };

    const itemsData = [];
    for (const item of items) {
      itemsData.push({
        itemType: item.itemType,
        plannedQuantity: item.plannedQuantity || 0,
        issuedQuantity: 0,
        usedQuantity: 0,
        unusedQuantity: 0,
        returnedQuantity: 0,
        damagedQuantity: 0,
        remarks: item.remarks || null,
      });
    }

    await repo.createBundle(bundleData, itemsData, transaction);
    return getBundleByRoomDetails(
      classRoomSectionId,
      examDate,
      examinationSessionSlotId,
    );
  });
}

/**
 * Create bundle without items payload.
 * Auto-adds QUESTION_PAPER (room capacity), ANSWER_SHEET (seated students),
 * and ATTENDANCE_SHEET (1).
 */
export async function createBundleAuto(payload, user) {
  const { examDate, examinationSessionSlotId, classRoomSectionId, issuedTo } =
    payload;

  const sharingCapacities = await repo.findRoomCapacitiesForBundleRoom(
    classRoomSectionId,
    examDate,
    examinationSessionSlotId,
  );

  if (!sharingCapacities.length) {
    const error = new Error(
      "No exam schedule capacity found for the given date, slot, and room",
    );
    error.statusCode = 404;
    throw error;
  }

  let seatedStudents = 0;
  let allottedCapacity = 0;
  let roomCapacity = 0;

  for (const rc of sharingCapacities) {
    const plain = rc.get ? rc.get({ plain: true }) : rc;
    allottedCapacity += Number(plain.capacity) || 0;
    seatedStudents += plain.seats ? plain.seats.length : 0;

    if (!roomCapacity && plain.classRoom) {
      roomCapacity =
        Number(plain.classRoom.examCapacity) ||
        Number(plain.classRoom.capacity) ||
        0;
    }
  }

  if (!roomCapacity) {
    roomCapacity = allottedCapacity;
  }

  const answerSheetQty = seatedStudents > 0 ? seatedStudents : allottedCapacity;

  return createBundle(
    {
      examDate,
      examinationSessionSlotId,
      classRoomSectionId,
      issuedTo,
      items: [
        {
          itemType: "QUESTION_PAPER",
          plannedQuantity: roomCapacity,
        },
        {
          itemType: "ANSWER_SHEET",
          plannedQuantity: answerSheetQty,
        },
        {
          itemType: "ATTENDANCE_SHEET",
          plannedQuantity: 1,
        },
      ],
    },
    user,
  );
}

export async function updateBundleItems(bundleId, payload, user) {
  const { status, remarks, issuedTo, items } = payload;

  return withAuditEvent(AUDIT_EVENTS.EXAM_ROOM_MATERIAL_BUNDLE_UPDATE, async ({ transaction }) => {
    const bundle = await repo.getBundleById(bundleId, { transaction });
    if (!bundle) {
      const error = new Error("Bundle not found");
      error.statusCode = 404;
      throw error;
    }

    if (bundle.status === "CLOSED") {
      const error = new Error("Cannot update a closed bundle");
      error.statusCode = 400;
      throw error;
    }

    const effectiveStatus = status || bundle.status;
    const bundleUpdateFields = {};
    if (status) {
      bundleUpdateFields.status = status;
      if (status === "ISSUED") {
        if (!issuedTo) {
          const error = new Error("issuedTo is required to issue the bundle");
          error.statusCode = 400;
          throw error;
        }

        const invigilators = await repo.getActiveInvigilatorsForRoomSlot(
          bundle.classRoomSectionId,
          bundle.examDate,
          bundle.examinationSessionSlotId,
          transaction,
        );

        let isInvigilator = false;
        for (const ia of invigilators) {
          if (Number(ia.userId) === Number(issuedTo)) {
            isInvigilator = true;
            break;
          }
        }
        if (!isInvigilator) {
          const error = new Error(
            "The recipient must be an assigned invigilator for this room slot",
          );
          error.statusCode = 400;
          throw error;
        }

        bundleUpdateFields.issuedTo = issuedTo;
        bundleUpdateFields.issuedBy = user.userId;
        bundleUpdateFields.issuedAt = new Date();
      } else if (status === "RECEIVED") {
        bundleUpdateFields.receivedBy = user.userId;
        bundleUpdateFields.receivedAt = new Date();
      } else if (status === "VERIFIED") {
        bundleUpdateFields.verifiedBy = user.userId;
        bundleUpdateFields.verifiedAt = new Date();
      }
    }
    if (remarks !== undefined) {
      bundleUpdateFields.remarks = remarks;
    }

    const seenTypes = new Set();
    if (items && items.length > 0) {
      for (const item of items) {
        if (seenTypes.has(item.itemType)) {
          const error = new Error("Duplicate material types are not allowed");
          error.statusCode = 400;
          throw error;
        }
        seenTypes.add(item.itemType);
      }
    }

    const existingItems = await repo.getBundleItemsByBundleId(bundleId, {
      transaction,
    });

    if (status === "READY") {
      const itemTypes = new Set();
      for (const item of existingItems) {
        itemTypes.add(item.itemType);
      }
      if (items && items.length > 0) {
        for (const item of items) {
          itemTypes.add(item.itemType);
        }
      }

      const requiredTypes = [
        "QUESTION_PAPER",
        "ANSWER_SHEET",
        "ATTENDANCE_SHEET",
      ];
      const missingTypes = [];
      for (const type of requiredTypes) {
        if (!itemTypes.has(type)) missingTypes.push(type);
      }

      if (missingTypes.length > 0) {
        const error = new Error(
          `Cannot set bundle to READY status. Missing required material items: ${missingTypes.join(", ")}`,
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const existingItemMap = new Map();
    for (const existing of existingItems) {
      existingItemMap.set(existing.itemType, existing);
    }

    const now = new Date();
    const itemsToUpsert = [];
    if (items && items.length > 0) {
      for (const item of items) {
        const existingItem = existingItemMap.get(item.itemType);
        const derived = computeDerivedBundleItemQuantities({
          itemType: item.itemType,
          issuedQuantity: item.issuedQuantity ?? existingItem?.issuedQuantity,
          usedQuantity: item.usedQuantity ?? existingItem?.usedQuantity,
          returnedQuantity:
            item.returnedQuantity ?? existingItem?.returnedQuantity,
          effectiveStatus,
        });

        // unusedQuantity and damagedQuantity are always derived server-side
        const data = {
          examRoomMaterialBundleId: bundleId,
          itemType: item.itemType,
          plannedQuantity: item.plannedQuantity,
          issuedQuantity: item.issuedQuantity,
          usedQuantity: item.usedQuantity,
          unusedQuantity: derived.unusedQuantity,
          returnedQuantity: item.returnedQuantity,
          damagedQuantity: derived.damagedQuantity,
          remarks: item.remarks,
          updatedBy: user.userId,
          updatedAt: now,
          createdBy: user.userId,
        };
        if (existingItem) {
          data.examRoomMaterialItemId = existingItem.examRoomMaterialItemId;
        }
        itemsToUpsert.push(data);
      }
    }

    const syncedExisting = collectSyncedExistingItems({
      bundleId,
      existingItems,
      skipTypes: seenTypes,
      effectiveStatus,
      userId: user.userId,
      now,
    });
    itemsToUpsert.push(...syncedExisting);

    if (Object.keys(bundleUpdateFields).length > 0) {
      bundleUpdateFields.updatedBy = user.userId;
      await repo.updateBundle(bundleId, bundleUpdateFields, { transaction });
    }

    if (itemsToUpsert.length > 0) {
      await repo.updateBundleItems(bundleId, itemsToUpsert, transaction);
    }

    return getBundleByRoomDetails(
      bundle.classRoomSectionId,
      bundle.examDate,
      bundle.examinationSessionSlotId,
    );
  });
}

export async function getBundleSummary(examinationSessionId) {
  const capacities = await repo.getSummaryCapacities({
    examinationSessionId,
  });

  const uniqueRooms = new Map();
  for (const capacity of capacities) {
    const key = `${capacity.classRoomSectionId}_${capacity["examSchedule.examDate"]}_${capacity["examSchedule.examinationSessionSlotId"]}`;
    uniqueRooms.set(key, {
      classRoomSectionId: capacity.classRoomSectionId,
      examDate: capacity["examSchedule.examDate"],
      examinationSessionSlotId:
        capacity["examSchedule.examinationSessionSlotId"],
    });
  }

  let roomCount = uniqueRooms.size;
  let pendingCount = 0;
  let issuedCount = 0;
  let closedCount = 0;

  if (roomCount > 0) {
    const classRoomSectionIds = [];
    const examDates = [];
    const slotIds = [];
    for (const room of uniqueRooms.values()) {
      classRoomSectionIds.push(room.classRoomSectionId);
      examDates.push(room.examDate);
      slotIds.push(room.examinationSessionSlotId);
    }

    const bundles = await repo.getSummaryBundles(
      classRoomSectionIds,
      examDates,
      slotIds,
    );

    const bundleMap = new Map();
    for (const bundle of bundles) {
      const key = `${bundle.classRoomSectionId}_${bundle.examDate}_${bundle.examinationSessionSlotId}`;
      bundleMap.set(key, bundle.status);
    }

    for (const [key] of uniqueRooms) {
      const status = bundleMap.get(key);
      if (!status || status === "PREPARING" || status === "READY") {
        pendingCount++;
      } else if (
        status === "ISSUED" ||
        status === "RECEIVED" ||
        status === "VERIFIED"
      ) {
        issuedCount++;
      } else if (status === "CLOSED") {
        closedCount++;
      }
    }
  }

  return {
    roomCount,
    bundleIssuePending: pendingCount,
    bundleIssued: issuedCount,
    bundleClosed: closedCount,
  };
}

export async function updateBundleStatus(bundleId, status, user) {
  return withAuditEvent(AUDIT_EVENTS.EXAM_ROOM_MATERIAL_BUNDLE_STATUS_UPDATE, async ({ transaction }) => {
    const bundle = await repo.getBundleById(bundleId, { transaction });
    if (!bundle) {
      const error = new Error("Bundle not found");
      error.statusCode = 404;
      throw error;
    }

    if (bundle.status === "CLOSED") {
      const error = new Error("Cannot update status of a closed bundle");
      error.statusCode = 400;
      throw error;
    }

    const bundleUpdateFields = { status };
    if (status === "RECEIVED") {
      bundleUpdateFields.receivedBy = user.userId;
      bundleUpdateFields.receivedAt = new Date();
    } else if (status === "VERIFIED") {
      bundleUpdateFields.verifiedBy = user.userId;
      bundleUpdateFields.verifiedAt = new Date();
    } else {
      const error = new Error("Invalid status update");
      error.statusCode = 400;
      throw error;
    }

    const existingItems = await repo.getBundleItemsByBundleId(bundleId, {
      transaction,
    });
    const itemsToSync = collectSyncedExistingItems({
      bundleId,
      existingItems,
      skipTypes: null,
      effectiveStatus: status,
      userId: user.userId,
      now: new Date(),
    });

    bundleUpdateFields.updatedBy = user.userId;
    await repo.updateBundle(bundleId, bundleUpdateFields, { transaction });

    if (itemsToSync.length > 0) {
      await repo.updateBundleItems(bundleId, itemsToSync, transaction);
    }

    return getBundleByRoomDetails(
      bundle.classRoomSectionId,
      bundle.examDate,
      bundle.examinationSessionSlotId,
    );
  });
}

export async function getReadyBundleList(filters, pagination) {
  const result = await repo.getReadyBundleList(filters, pagination);

  const formattedRows = [];
  for (const bundleRecord of result.rows) {
    const bundle = bundleRecord.get({ plain: true });
    const items = bundle.items || [];

    let TotalMaterial = 0;
    let issuedmaterial = 0;
    for (const item of items) {
      TotalMaterial += item.plannedQuantity || 0;
      issuedmaterial += item.issuedQuantity || 0;
      const planned = item.plannedQuantity || 0;
      const issued = item.issuedQuantity || 0;
      item.pendingQuantity = Math.max(planned - issued, 0);
    }

    const invigilators = [];
    const assignments =
      bundle.classRoom && bundle.classRoom.examInvigilatorAssignments
        ? bundle.classRoom.examInvigilatorAssignments
        : [];
    for (const assignment of assignments) {
      if (!assignment.user) continue;
      invigilators.push({
        userId: assignment.user.userId,
        userName: assignment.user.userName,
        role: assignment.role,
      });
    }

    formattedRows.push({
      examRoomMaterialBundleId: bundle.examRoomMaterialBundleId,
      bundleCode: bundle.bundleCode,
      qrUuid: bundle.qrUuid,
      status: bundle.status,
      examDate: bundle.examDate,
      examinationSessionSlotId: bundle.examinationSessionSlotId,
      classRoomSectionId: bundle.classRoomSectionId,
      roomNumber: bundle.classRoom ? bundle.classRoom.roomNumber : null,
      totalMaterial: TotalMaterial,
      issuedMaterial: issuedmaterial,
      materialTypes: items.length,
      items,
      issuedToUser: bundle.recipientUser || null,
      issuedByUser: bundle.issuerUser || null,
      issuedAt: bundle.issuedAt,
      slot: bundle.examinationSessionSlot || null,
      invigilators,
    });
  }

  return {
    rows: formattedRows,
    count: result.count,
  };
}

function findAnswerSheetItem(items) {
  for (const item of items) {
    if (item.itemType === "ANSWER_SHEET") return item;
  }
  return null;
}

function buildReceivedRoomGroup(plain) {
  const classRoom = plain.classRoom;
  const schedule = plain.examSchedule;
  const slot = schedule.examinationSessionSlot || {};
  const bundles = classRoom.materialBundles || [];
  const bundle = bundles.length > 0 ? bundles[0] : {};
  const items = bundle.items || [];
  const answerSheet = findAnswerSheetItem(items);

  return {
    classRoomSectionId: plain.classRoomSectionId,
    roomNumber: classRoom.roomNumber || "",
    examDate: schedule.examDate,
    examinationSessionSlotId: schedule.examinationSessionSlotId,
    slot: {
      examinationSessionSlotId: slot.examinationSessionSlotId || null,
      slotNumber: slot.slotNumber || null,
      startTime: slot.startTime || "",
      endTime: slot.endTime || "",
    },
    exams: [],
    totalStudentCount: 0,
    examRoomMaterialBundleId: bundle.examRoomMaterialBundleId || null,
    bundleCode: bundle.bundleCode || null,
    qrUuid: bundle.qrUuid || null,
    status: bundle.status || null,
    answerSheetCount: answerSheet ? answerSheet.plannedQuantity || 0 : 0,
    usedAnswerSheets: answerSheet ? answerSheet.usedQuantity || 0 : 0,
    items,
  };
}

function buildReceivedExamEntry(plain) {
  const schedule = plain.examSchedule;
  const subject = schedule.subjectSchedule;
  const seats = plain.seats || [];

  return {
    examScheduleRoomCapacityId: plain.examScheduleRoomCapacityId,
    examScheduleId: plain.examScheduleId,
    subjectId: subject ? subject.subjectId : null,
    subjectName: subject ? subject.subjectName : "",
    subjectCode: subject ? subject.subjectCode : "",
    studentCount: seats.length,
  };
}

function matchesReceivedRoomSearch(room, search) {
  const q = String(search).toLowerCase();
  if (room.roomNumber && room.roomNumber.toLowerCase().includes(q)) return true;
  if (room.bundleCode && room.bundleCode.toLowerCase().includes(q)) return true;
  return false;
}

/** Group RECEIVED bundles by room + date + slot (same shape as /rooms grouping). */
export async function getReceivedRooms(filters, pagination = {}) {
  const roomCapacities = await repo.getReceivedRoomsQuery(filters);
  if (!roomCapacities.length) return { rows: [], count: 0 };

  const roomMap = new Map();
  for (const capacity of roomCapacities) {
    const plain = capacity.get({ plain: true });
    const schedule = plain.examSchedule;
    const key = roomOccurrenceKey(
      plain.classRoomSectionId,
      schedule.examDate,
      schedule.examinationSessionSlotId,
    );

    if (!roomMap.has(key)) {
      roomMap.set(key, buildReceivedRoomGroup(plain));
    }

    const group = roomMap.get(key);
    const exam = buildReceivedExamEntry(plain);
    group.exams.push(exam);
    group.totalStudentCount += exam.studentCount;
  }

  const rooms = [];
  for (const room of roomMap.values()) {
    if (filters.search && !matchesReceivedRoomSearch(room, filters.search)) {
      continue;
    }
    rooms.push(room);
  }

  const page = pagination.page || 1;
  const limit = pagination.limit || 10;
  const offset = (page - 1) * limit;
  const pageRows = [];
  for (let i = offset; i < offset + limit && i < rooms.length; i++) {
    pageRows.push(rooms[i]);
  }

  return {
    rows: pageRows,
    count: rooms.length,
  };
}