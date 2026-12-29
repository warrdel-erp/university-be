import { Op } from "sequelize";
import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";

const STUDENT_CONTEXT_ATTRS = [
  "studentId",
  "universityId",
  "instituteId",
  "campusId",
  "batchId",
  "studyBatchId",
];

async function assertStudentInScope(studentId, transaction) {
  return scoped(model.studentModel).findOne({
    where: { studentId: Number(studentId) },
    attributes: STUDENT_CONTEXT_ATTRS,
    transaction,
  });
}

async function resolveTermNumber(classSectionTermId, transaction) {
  if (classSectionTermId == null) return null;
  const cst = await model.classSectionTermModel.findByPk(Number(classSectionTermId), {
    attributes: ["term"],
    transaction,
  });
  return cst?.term != null ? Number(cst.term) : null;
}

export async function createHistory(data, transaction) {
  const student = await assertStudentInScope(data.studentId, transaction);
  if (!student) {
    throw new Error("Student not found");
  }

  const resolvedTerm =
    data.currentTerm !== undefined
      ? data.currentTerm
      : await resolveTermNumber(data.classSectionTermId, transaction);

  const payload = {
    ...data,
    studentId: Number(data.studentId),
    universityId: data.universityId ?? student.universityId,
    instituteId: data.instituteId ?? student.instituteId,
    campusId: data.campusId !== undefined ? data.campusId : student.campusId,
    batchId: data.batchId !== undefined ? data.batchId : student.batchId,
    studyBatchId:
      data.studyBatchId !== undefined
        ? data.studyBatchId
        : (student.studyBatchId ?? student.batchId),
    currentTerm: resolvedTerm,
  };

  if (payload.status === "current") {
    const existingCurrent = await model.studentClassSectionsHistoryModel.findOne({
      where: { studentId: payload.studentId, status: "current" },
      order: [["id", "DESC"]],
      transaction,
    });

    if (existingCurrent) {
      const sameTerm =
        resolvedTerm != null &&
        existingCurrent.currentTerm != null &&
        Number(resolvedTerm) === Number(existingCurrent.currentTerm);

      if (sameTerm) {
        return existingCurrent.update(
          {
            universityId: payload.universityId,
            instituteId: payload.instituteId,
            campusId: payload.campusId,
            batchId: payload.batchId,
            studyBatchId: payload.studyBatchId,
            classSectionsId: payload.classSectionsId,
            classSectionTermId: payload.classSectionTermId ?? null,
            currentTerm: payload.currentTerm ?? null,
            updatedBy: payload.updatedBy ?? payload.createdBy ?? null,
          },
          { transaction },
        );
      }

      await existingCurrent.update(
        {
          status: "passed",
          updatedBy: payload.updatedBy ?? payload.createdBy ?? null,
        },
        { transaction },
      );
    }
  }

  return model.studentClassSectionsHistoryModel.create(payload, { transaction });
}

export async function transitionCurrentHistory(
  {
    studentId,
    previousClassSectionsId,
    previousClassSectionTermId,
    previousCurrentTerm,
    previousStatus = "passed",
    nextClassSectionsId,
    nextClassSectionTermId,
    nextCurrentTerm,
    nextBatchId,
    nextStudyBatchId,
    createdBy,
    decision = null,
  },
  transaction,
) {
  const student = await assertStudentInScope(studentId, transaction);
  if (!student) {
    throw new Error("Student not found");
  }

  const parsedStudentId = Number(studentId);
  const existingCurrent = await model.studentClassSectionsHistoryModel.findOne({
    where: { studentId: parsedStudentId, status: "current" },
    order: [["id", "DESC"]],
    transaction,
  });

  const resolvedPrevTerm =
    previousCurrentTerm !== undefined
      ? previousCurrentTerm
      : await resolveTermNumber(previousClassSectionTermId, transaction);
  const resolvedNextTerm =
    nextCurrentTerm !== undefined
      ? nextCurrentTerm
      : await resolveTermNumber(nextClassSectionTermId, transaction);

  const decisionFields = decision
    ? {
        ...(decision.batchId != null ? { batchId: Number(decision.batchId) } : {}),
        ...(decision.studyBatchId != null ? { studyBatchId: Number(decision.studyBatchId) } : {}),
        ...(decision.currentTerm != null ? { currentTerm: Number(decision.currentTerm) } : {}),
        targetTerm: decision.targetTerm != null ? Number(decision.targetTerm) : null,
        targetClassSectionTermId:
          decision.targetClassSectionTermId != null
            ? Number(decision.targetClassSectionTermId)
            : null,
        decisionStatus: decision.decisionStatus ?? "CONFIRMED",
        decisionAction: decision.decisionAction,
        isOverridden: decision.isOverridden ?? false,
        decisionReason: decision.decisionReason ?? null,
        reassessmentEvent: decision.reassessmentEvent ?? null,
        remarks: decision.remarks ?? null,
        effectiveDate: decision.effectiveDate ?? null,
        confirmedAt: decision.confirmedAt ?? new Date(),
        confirmedBy: decision.confirmedBy ?? createdBy ?? null,
      }
    : {};

  let closedRow = null;
  if (existingCurrent) {
    closedRow = await existingCurrent.update(
      {
        status: previousStatus,
        ...(existingCurrent.currentTerm == null && resolvedPrevTerm != null
          ? { currentTerm: resolvedPrevTerm }
          : {}),
        updatedBy: createdBy ?? null,
        ...decisionFields,
      },
      { transaction },
    );
  } else if (previousClassSectionsId) {
    closedRow = await model.studentClassSectionsHistoryModel.create(
      {
        universityId: student.universityId,
        instituteId: student.instituteId,
        campusId: student.campusId,
        batchId: student.batchId,
        studyBatchId: student.studyBatchId ?? student.batchId ?? null,
        studentId: parsedStudentId,
        classSectionsId: Number(previousClassSectionsId),
        classSectionTermId:
          previousClassSectionTermId != null ? Number(previousClassSectionTermId) : null,
        currentTerm: resolvedPrevTerm,
        status: previousStatus,
        createdBy: createdBy ?? null,
        updatedBy: createdBy ?? null,
        ...decisionFields,
      },
      { transaction },
    );
  }

  const currentRow = await model.studentClassSectionsHistoryModel.create(
    {
      universityId: student.universityId,
      instituteId: student.instituteId,
      campusId: student.campusId,
      batchId: nextBatchId ?? student.batchId ?? null,
      studyBatchId:
        nextStudyBatchId ?? nextBatchId ?? student.studyBatchId ?? student.batchId ?? null,
      studentId: parsedStudentId,
      classSectionsId: Number(nextClassSectionsId),
      classSectionTermId: Number(nextClassSectionTermId),
      currentTerm: resolvedNextTerm,
      status: "current",
      createdBy: createdBy ?? null,
    },
    { transaction },
  );

  return { previousRow: closedRow, currentRow };
}

export async function getHistoryByStudentId(studentId) {
  const student = await scoped(model.studentModel).findOne({
    where: { studentId },
    attributes: ["studentId"],
  });
  if (!student) {
    return [];
  }

  return model.studentClassSectionsHistoryModel.findAll({
    where: { studentId },
    include: [
      {
        model: model.studentModel,
        as: "student",
      },
      {
        model: model.classSectionModel,
        as: "classSection",
      },
      {
        model: model.classSectionTermModel,
        as: "classSectionTerm",
        attributes: ["classSectionTermId", "term", "classSectionsId"],
      },
    ],
    order: [["createdAt", "DESC"]],
  });
}

export async function bulkCreateHistory(dataList, transaction) {
  if (!Array.isArray(dataList) || dataList.length === 0) {
    return [];
  }

  const studentIds = [...new Set(dataList.map((d) => Number(d.studentId)).filter(Boolean))];
  const students = await scoped(model.studentModel).findAll({
    where: { studentId: { [Op.in]: studentIds } },
    attributes: STUDENT_CONTEXT_ATTRS,
    transaction,
    raw: true,
  });
  const studentById = new Map(students.map((s) => [Number(s.studentId), s]));

  const cstIds = [
    ...new Set(
      dataList
        .filter((d) => d.currentTerm == null && d.classSectionTermId != null)
        .map((d) => Number(d.classSectionTermId))
        .filter(Boolean),
    ),
  ];
  const cstRows = cstIds.length
    ? await model.classSectionTermModel.findAll({
        where: { classSectionTermId: { [Op.in]: cstIds } },
        attributes: ["classSectionTermId", "term"],
        transaction,
        raw: true,
      })
    : [];
  const termByCstId = new Map(cstRows.map((c) => [Number(c.classSectionTermId), Number(c.term)]));

  const enrichedRows = dataList.map((data) => {
    const student = studentById.get(Number(data.studentId));
    if (!student) {
      throw new Error(`Student not found: ${data.studentId}`);
    }
    const resolvedTerm =
      data.currentTerm !== undefined
        ? data.currentTerm
        : data.classSectionTermId != null
          ? termByCstId.get(Number(data.classSectionTermId)) ?? null
          : null;

    return {
      ...data,
      studentId: Number(data.studentId),
      universityId: data.universityId ?? student.universityId,
      instituteId: data.instituteId ?? student.instituteId,
      campusId: data.campusId !== undefined ? data.campusId : student.campusId,
      batchId: data.batchId !== undefined ? data.batchId : student.batchId,
      studyBatchId:
        data.studyBatchId !== undefined
          ? data.studyBatchId
          : (student.studyBatchId ?? student.batchId),
      currentTerm: resolvedTerm,
    };
  });

  return model.studentClassSectionsHistoryModel.bulkCreate(enrichedRows, {
    transaction,
    individualHooks: true,
  });
}
