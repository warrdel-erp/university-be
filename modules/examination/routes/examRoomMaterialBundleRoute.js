import { Router } from "express";
import { validate } from "../../../utility/validation.js";
import { z } from "zod";
import * as controller from "../controllers/examRoomMaterialBundleController.js";
import userAuth from "../../../middleware/authUser.js";
import {
  emptyToUndefined,
  positiveIntegerId,
  optionalQueryId,
  dateStringSchema,
  selectionsSchema,
} from "../../../utility/examZodSchemas.js";

const router = Router();

const optionalIdWithNullDefault = z
  .preprocess(
    emptyToUndefined,
    positiveIntegerId.nullable().optional(),
  )
  .transform((val) => (val === undefined || val === null ? null : val));

const listSchema = {
  query: z.object({
    examinationSessionId: positiveIntegerId,
    examDate: z.preprocess(
      emptyToUndefined,
      dateStringSchema.optional(),
    ),
    examinationSessionSlotId: optionalQueryId,
    status: z.preprocess(
      emptyToUndefined,
      z
        .enum([
          "PREPARING",
          "READY",
          "ISSUED",
          "RECEIVED",
          "VERIFIED",
          "CLOSED",
        ])
        .optional(),
    ),
    selections: selectionsSchema,
    search: z.preprocess(emptyToUndefined, z.string().optional()),
    page: optionalQueryId,
    limit: optionalQueryId,
  }),
};

const idParamSchema = {
  params: z.object({
    examRoomMaterialBundleId: positiveIntegerId,
  }),
};

const createSchema = {
  body: z.object({
    examDate: dateStringSchema,
    examinationSessionSlotId: positiveIntegerId,
    classRoomSectionId: positiveIntegerId,
    issuedTo: optionalIdWithNullDefault,
    items: z
      .array(
        z.object({
          itemType: z.enum([
            "ANSWER_SHEET",
            "EXTRA_SHEET",
            "GRAPH_SHEET",
            "ROUGH_SHEET",
            "ATTENDANCE_SHEET",
            "ROOM_KIT",
            "QUESTION_PAPER",
          ]),
          plannedQuantity: z.number().int().min(0).optional(),
          remarks: z.string().optional(),
        }),
      )
      .optional()
      .default([]),
  }),
};

const createAutoSchema = {
  body: z.object({
    examDate: dateStringSchema,
    examinationSessionSlotId: positiveIntegerId,
    classRoomSectionId: positiveIntegerId,
    issuedTo: optionalIdWithNullDefault,
  }),
};

const updateItemsSchema = {
  params: z.object({
    examRoomMaterialBundleId: positiveIntegerId,
  }),
  body: z.object({
    status: z
      .enum(["PREPARING", "READY", "ISSUED", "RECEIVED", "VERIFIED", "CLOSED"])
      .optional(),
    remarks: z.string().optional(),
    issuedTo: optionalIdWithNullDefault,
    items: z
      .array(
        z.object({
          itemType: z.enum([
            "ANSWER_SHEET",
            "EXTRA_SHEET",
            "GRAPH_SHEET",
            "ROUGH_SHEET",
            "ATTENDANCE_SHEET",
            "ROOM_KIT",
            "QUESTION_PAPER",
          ]),
          plannedQuantity: z.number().int().min(0).optional(),
          issuedQuantity: z.number().int().min(0).optional(),
          usedQuantity: z.number().int().min(0).optional(),
          unusedQuantity: z.number().int().min(0).nullable().optional(),
          returnedQuantity: z.number().int().min(0).optional(),
          damagedQuantity: z.number().int().min(0).nullable().optional(),
          remarks: z.string().optional(),
        }),
      )
      .optional(),
  }),
};

const singleQuerySchema = {
  query: z.object({
    examinationSessionId: positiveIntegerId,
    classRoomSectionId: positiveIntegerId,
    examDate: dateStringSchema,
    examinationSessionSlotId: positiveIntegerId,
  }),
};

const summarySchema = {
  query: z.object({
    examinationSessionId: positiveIntegerId,
  }),
};

const byQrSchema = {
  params: z.object({
    qrId: z.string().trim().min(1, "qrId is required"),
  }),
};

router.get(
  "/summary",
  userAuth,
  validate(summarySchema),
  controller.getBundleSummary,
);
router.get(
  "/examOperationall",
  userAuth,
  validate(listSchema),
  controller.getBundleList,
);
router.get(
  "/readybundles",
  userAuth,
  validate(listSchema),
  controller.getReadyBundleList,
);
router.get("/", userAuth, validate(listSchema), controller.getBundleList);

router.get(
  "/room",
  userAuth,
  validate(singleQuerySchema),
  controller.getBundleByRoomDetails,
);
router.get(
  "/my/qr/:qrId",
  userAuth,
  validate(byQrSchema),
  controller.getBundleByQrId,
);
router.get(
  "/receivedRooms",
  userAuth,
  validate(listSchema),
  controller.getReceivedRooms,
);

const updateStatusSchema = {
  params: z.object({
    examRoomMaterialBundleId: positiveIntegerId,
  }),
  body: z.object({
    status: z.enum(["RECEIVED", "VERIFIED"]),
  }),
};

router.post("/", userAuth, validate(createSchema), controller.createBundle);
router.post(
  "/auto",
  userAuth,
  validate(createAutoSchema),
  controller.createBundleAuto,
);
router.patch(
  "/items/:examRoomMaterialBundleId",
  userAuth,
  validate(updateItemsSchema),
  controller.updateBundleItems,
);
router.patch(
  "/status/:examRoomMaterialBundleId",
  userAuth,
  validate(updateStatusSchema),
  controller.updateBundleStatus,
);

export default router;
