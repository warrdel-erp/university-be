import sequelize from "../../../database/sequelizeConfig.js";
import * as model from "../../../models/index.js";
import { Op } from "sequelize";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { classSectionTermsInclude } from "../../../utility/classSectionIncludes.js";
import {
  EXAM_SCHEDULE_STATUS,
  EXAM_SCHEDULE_ACTIVE_STATUSES,
  EXAM_SCHEDULE_INACTIVE_STATUSES,
} from "../../../constant.js";

async function assertScopedExamSchedule(examScheduleId, options = {}) {
  const { transaction, attributes = ['examScheduleId'] } = options;
  return scoped(model.examScheduleModel).findOne({
    where: { examScheduleId },
    attributes,
    transaction,
  });
}

export async function addExamStructureSchedule(examDetailSchedule, options = {}) {
  try {
    const slot = await scoped(model.examinationSessionSlotModel).findOne({
      where: {
        examinationSessionSlotId: examDetailSchedule.examinationSessionSlotId,
      },
      attributes: ["startTime", "durationMinutes"],
      raw: true,
      transaction: options.transaction,
    });

    console.log(slot.startTime);
    console.log(slot.durationMinutes);

    if (!slot) {
      throw new Error("Invalid examination session slot.");
    }

    examDetailSchedule.startingDate = slot.startTime;
    // examDetailSchedule.durationMinutes = slot.durationMinutes;

   await scoped(model.examScheduleModel).create(
  {
    subjectId: examDetailSchedule.subjectId,
    batchId: examDetailSchedule.batchId || null,
    curriculumSubjectTermMappingId: examDetailSchedule.curriculumSubjectTermMappingId || null,
    term: examDetailSchedule.term,
    examinationSessionId: examDetailSchedule.examinationSessionId,
    examDate: examDetailSchedule.examDate,
    examTime: slot.startTime,
    type: examDetailSchedule.type,
    duration: slot.durationMinutes,
    examinationSessionSlotId: examDetailSchedule.examinationSessionSlotId,
    createdBy: examDetailSchedule.createdBy,
    updatedBy: examDetailSchedule.updatedBy,
  },
  {
    transaction: options.transaction,
  }
    );
  } catch (error) {
    console.error("Error adding exam structure schedule:", error);
    throw error;
  }
}

export async function getExamStructureSchedule(examSetupTypeId) {
  const whereClause = {
    ...(examSetupTypeId && { examSetupTypeId }),
  };

  return await scoped(model.examSetupTypeModel).findAll({
    where: whereClause,
    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
    include: [
      {
        model: model.syllabusDetailsModel,
        as: "syllabusDetailsExam",
        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
        include: [
          {
            model: model.subjectModel,
            as: "syllabusSubject",
            attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
            include: [
              {
                model: model.classSubjectMapperModel,
                as: "subjects",
                attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                include: [
                  {
                    model: model.teacherSubjectMappingModel,
                    as: "employeeSubject",
                    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                    include: [
                      {
                        model: model.employeeModel,
                        as: "teacherEmployeeData",
                        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
}

export async function findSubjectacademicYearId(subjectId) {
  const mapping = await scoped(model.assessmentPlanSubjectMappingModel).findOne({
    where: { subjectId: Number(subjectId) },
    attributes: ["academicYearId"],
    order: [["assessmentPlanSubjectMappingId", "DESC"]],
    raw: true,
  });
  return mapping?.academicYearId ?? null;
}

export async function updateExamSchedule(examScheduleId, data, options = {}) {
  try {
    const existing = await assertScopedExamSchedule(examScheduleId, {
      transaction: options.transaction,
    });
    if (!existing) {
      return [0];
    }
    return await scoped(model.examScheduleModel).update(data, {
      where: { examScheduleId },
      transaction: options.transaction,
      individualHooks: true,
    });
  } catch (error) {
    console.error("Error updating exam Schedule:", error.message);
    throw error;
  }
}

export async function findScopedExamScheduleById(examScheduleId, options = {}) {
  return assertScopedExamSchedule(Number(examScheduleId), {
    transaction: options.transaction,
    attributes: options.attributes || [
      "examScheduleId",
      "published",
      "scheduledStatus",
      "examDate",
      "examTime",
      "duration",
      "maximumMarks",
      "type",
      "examinationSessionSlotId",
      "batchId",
      "curriculumSubjectTermMappingId",
      "assessmentPlanSubjectMappingId",
      "examinationSessionId",
      "subjectId",
      "term",
    ],
  });
}

export async function countRoomAssignmentsByExamScheduleId(
  examScheduleId,
  options = {},
) {
  return model.examScheduleRoomCapacityModel.count({
    where: { examScheduleId: Number(examScheduleId) },
    transaction: options.transaction,
  });
}

export async function countAllocatedSeatsByExamScheduleId(
  examScheduleId,
  options = {},
) {
  return model.studentExamSeatModel.count({
    include: [
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacity",
        required: true,
        where: { examScheduleId: Number(examScheduleId) },
        attributes: [],
      },
    ],
    transaction: options.transaction,
  });
}

export async function hasOperationalActivityForSchedule(
  examScheduleId,
  options = {},
) {
  const id = Number(examScheduleId);
  const [attendanceCount, sheetCount] = await Promise.all([
    model.examAttendanceModel?.count
      ? scoped(model.examAttendanceModel).count({
          where: {
            examScheduleId: id,
            attendanceStatus: { [Op.ne]: "PENDING" },
          },
          transaction: options.transaction,
        })
      : 0,
    model.answerSheetQrModel?.count
      ? scoped(model.answerSheetQrModel).count({
          where: {
            examScheduleId: id,
            [Op.or]: [
              { fileUploadId: { [Op.ne]: null } },
              { markingStatus: "submit" },
            ],
          },
          transaction: options.transaction,
        })
      : 0,
  ]);
  return Number(attendanceCount) > 0 || Number(sheetCount) > 0;
}

export async function hasTeacherOrQuestionPaperForSchedule(
  examScheduleId,
  options = {},
) {
  const id = Number(examScheduleId);
  const [teacherCount, qpCount] = await Promise.all([
    model.teacherExamAssignmentModel?.count
      ? scoped(model.teacherExamAssignmentModel).count({
          where: { examScheduleId: id },
          transaction: options.transaction,
        })
      : 0,
    model.questionPaperModel?.count
      ? scoped(model.questionPaperModel).count({
          where: { examScheduleId: id },
          transaction: options.transaction,
        })
      : 0,
  ]);
  return Number(teacherCount) > 0 || Number(qpCount) > 0;
}

export async function clearRoomsAndSeatsForSchedule(
  examScheduleId,
  options = {},
) {
  const id = Number(examScheduleId);
  const roomCapacities = await model.examScheduleRoomCapacityModel.findAll({
    where: { examScheduleId: id },
    attributes: ["examScheduleRoomCapacityId"],
    raw: true,
    transaction: options.transaction,
  });
  const rcIds = roomCapacities
    .map((r) => Number(r.examScheduleRoomCapacityId))
    .filter(Boolean);

  if (rcIds.length > 0) {
    await model.studentExamSeatModel.destroy({
      where: { examScheduleRoomCapacityId: { [Op.in]: rcIds } },
      transaction: options.transaction,
      individualHooks: true,
    });
    await model.examScheduleRoomCapacityModel.destroy({
      where: { examScheduleRoomCapacityId: { [Op.in]: rcIds } },
      transaction: options.transaction,
      individualHooks: true,
    });
  }
}

export async function deleteExamSchedule(examScheduleId, options = {}) {
  const id = Number(examScheduleId);
  const existing = await assertScopedExamSchedule(id, {
    transaction: options.transaction,
  });
  if (!existing) {
    return false;
  }

  const deleted = await scoped(model.examScheduleModel).destroy({
    where: { examScheduleId: id },
    transaction: options.transaction,
    individualHooks: true,
  });
  return deleted > 0;
}

export async function publishExamSchedule(examSetupTypeId, data, options = {}) {
  try {
    const existing = await scoped(model.examSetupTypeModel).findOne({
      where: { examSetupTypeId },
      attributes: ['examSetupTypeId'],
      transaction: options.transaction,
    });
    if (!existing) {
      return [0];
    }
    return await scoped(model.examSetupTypeModel).update(data, {
      where: { examSetupTypeId },
      transaction: options.transaction,
      individualHooks: true,
    });
  } catch (error) {
    console.error("Error updating exam Schedule:", error);
    throw error;
  }
}

export async function findConflictingExamForStudentCohort({
  examDate,
  startMinutes,
  endMinutes,
  sessionId,
  batchId,
  courseId,
  term,
  excludeExamScheduleId,
}) {
  const examStartMinutesSql = "(TIME_TO_SEC(`exam_schedule`.`exam_time`) / 60)";
  const examEndMinutesSql = `(${examStartMinutesSql} + CAST(\`exam_schedule\`.\`duration\` AS UNSIGNED))`;

  return scoped(model.examScheduleModel).findOne({
    attributes: ["examScheduleId", "examDate", "examTime", "duration", "subjectId"],
    where: {
      examDate,
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      ...(batchId && { batchId: Number(batchId) }),
      ...(term != null && { term: Number(term) }),
      ...(excludeExamScheduleId && {
        examScheduleId: { [Op.ne]: excludeExamScheduleId },
      }),
      [Op.and]: [
        sequelize.where(sequelize.literal(examEndMinutesSql), { [Op.gt]: startMinutes }),
        sequelize.where(sequelize.literal(examStartMinutesSql), { [Op.lt]: endMinutes }),
      ],
    },
    include: [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: ["subjectName"],
        where: courseId ? { courseId: Number(courseId) } : undefined,
        required: !!courseId,
      },
      ...(sessionId && !batchId
        ? [
            {
              model: model.batchModel,
              as: "batch",
              where: { sessionId: Number(sessionId) },
              required: true,
              attributes: [],
            },
          ]
        : []),
    ],
    raw: true,
    nest: true,
  });
}


export async function addExamSchedule(examDetail, options = {}) {
  try {
    if (!examDetail.examinationSessionId && !examDetail.examSetupTypeId) {
      throw new Error("examSetupTypeId or examinationSessionSlotId is required.");
    }

    const sessionWhere = examDetail.examinationSessionId
      ? { examinationSessionId: Number(examDetail.examinationSessionId) }
      : {
          assessmentTypeId: Number(examDetail.examSetupTypeId),
          examStartDate: {
            [Op.lte]: examDetail.examDate,
          },
          examEndDate: {
            [Op.gte]: examDetail.examDate,
          },
        };

    const examinationSession = await scoped(model.examinationSessionModel).findOne({
      where: sessionWhere,
      attributes: [
        "examinationSessionId",
        "examStartDate",
        "examEndDate",
      ],
      transaction: options.transaction,
    });

    if (!examinationSession) {
      throw new Error("No examination session found for the selected exam date.");
    }

    const { examScheduleId: targetScheduleId, ...scheduleFields } = examDetail;

    let existingPlaceholder = null;
    if (targetScheduleId != null) {
      existingPlaceholder = await scoped(model.examScheduleModel).findOne({
        where: {
          examScheduleId: Number(targetScheduleId),
          examinationSessionId: examinationSession.examinationSessionId,
          scheduledStatus: { [Op.in]: EXAM_SCHEDULE_INACTIVE_STATUSES },
        },
        transaction: options.transaction,
      });
    }

    if (!existingPlaceholder && scheduleFields.assessmentPlanSubjectMappingId != null) {
      existingPlaceholder = await scoped(model.examScheduleModel).findOne({
        where: {
          examinationSessionId: examinationSession.examinationSessionId,
          assessmentPlanSubjectMappingId: Number(
            scheduleFields.assessmentPlanSubjectMappingId,
          ),
          scheduledStatus: { [Op.in]: EXAM_SCHEDULE_INACTIVE_STATUSES },
        },
        transaction: options.transaction,
      });
    }

    if (!existingPlaceholder) {
      existingPlaceholder = await scoped(model.examScheduleModel).findOne({
        where: {
          examinationSessionId: examinationSession.examinationSessionId,
          subjectId: Number(scheduleFields.subjectId),
          ...(scheduleFields.batchId != null
            ? { batchId: Number(scheduleFields.batchId) }
            : {}),
          ...(scheduleFields.curriculumSubjectTermMappingId != null
            ? {
                curriculumSubjectTermMappingId: Number(
                  scheduleFields.curriculumSubjectTermMappingId,
                ),
              }
            : {}),
          [Op.or]: [
            { scheduledStatus: { [Op.in]: EXAM_SCHEDULE_INACTIVE_STATUSES } },
            { examDate: null, examTime: null },
          ],
        },
        transaction: options.transaction,
      });
    }

    if (!existingPlaceholder && scheduleFields.batchId != null) {
      existingPlaceholder = await scoped(model.examScheduleModel).findOne({
        where: {
          examinationSessionId: examinationSession.examinationSessionId,
          subjectId: Number(scheduleFields.subjectId),
          ...(scheduleFields.curriculumSubjectTermMappingId != null
            ? {
                curriculumSubjectTermMappingId: Number(
                  scheduleFields.curriculumSubjectTermMappingId,
                ),
              }
            : {}),
          [Op.or]: [
            { scheduledStatus: { [Op.in]: EXAM_SCHEDULE_INACTIVE_STATUSES } },
            { examDate: null, examTime: null },
          ],
        },
        transaction: options.transaction,
      });
    }

    if (existingPlaceholder) {
      await existingPlaceholder.update(
        {
          ...scheduleFields,
          examinationSessionId: examinationSession.examinationSessionId,
          scheduledStatus:
            scheduleFields.scheduledStatus || EXAM_SCHEDULE_STATUS.SCHEDULED,
          published: false,
        },
        { transaction: options.transaction },
      );
      return existingPlaceholder;
    }

    return await scoped(model.examScheduleModel).create(
      {
        ...scheduleFields,
        examinationSessionId: examinationSession.examinationSessionId,
        scheduledStatus:
          scheduleFields.scheduledStatus || EXAM_SCHEDULE_STATUS.SCHEDULED,
      },
      { transaction: options.transaction },
    );
  } catch (error) {
    console.error("Error adding exam schedule:", error.message);
    throw error;
  }
}

export async function getDetailByExamType(examSetupTypeId) {
  try {
    return await scoped(model.examSetupTypeModel).findOne({
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
      where: { examSetupTypeId },
    });
  } catch (error) {
    console.error("Error fetching exam structure details:", error.message);
    throw error;
  }
}

export async function getExamDetailByStudentId(studentId) {
  try {
    const student = await scoped(model.studentModel).findOne({
      attributes: ["studentId", "classSectionTermId", "firstName", "courseId"],
      where: { studentId },
      include: [
        {
          model: model.classSectionTermModel,
          as: "studentClassSectionTerm",
          attributes: ["classSectionTermId", "term"],
          required: false,
        },
      ],
    });
    if (!student) return null;

    const plain = student.get ? student.get({ plain: true }) : student;
    const scheduleInclude = [
      {
        model: model.subjectModel,
        as: "subjectSchedule",
        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
      },
      {
        model: model.examSetupTypeModel,
        as: "examSetupTypeSchedule",
        attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
        where: { isPublish: true },
        required: false,
      },
    ];

    if (
      model.examinationSessionStudentSubjectModel?.findAll &&
      model.examinationSessionStudentModel?.findAll
    ) {
      const mappedRows = await scoped(
        model.examinationSessionStudentSubjectModel,
      ).findAll({
        where: { isActive: true },
        attributes: ["examScheduleId"],
        include: [
          {
            model: model.examinationSessionStudentModel,
            as: "examinationSessionStudent",
            required: true,
            attributes: [],
            where: {
              studentId: Number(studentId),
              isActive: true,
            },
          },
        ],
        raw: true,
      });

      const mappedScheduleIds = [
        ...new Set(
          (mappedRows || [])
            .map((r) => Number(r.examScheduleId))
            .filter((id) => id > 0),
        ),
      ];

      if (mappedScheduleIds.length > 0) {
        const mappedSchedules = await scoped(model.examScheduleModel).findAll({
          where: {
            examScheduleId: { [Op.in]: mappedScheduleIds },
            scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
          },
          attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
          include: scheduleInclude,
        });
        plain.studentClassSectionTerm = {
          ...(plain.studentClassSectionTerm || {
            classSectionTermId: plain.classSectionTermId ?? null,
            term: null,
          }),
          examSchedules: mappedSchedules,
        };
        return plain;
      }
    }

    const term = plain.studentClassSectionTerm?.term;
    if (term == null) return student;

    const examSchedules = await scoped(model.examScheduleModel).findAll({
      where: {
        term: Number(term),
        scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      },
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
      include: scheduleInclude.map((inc) =>
        inc.as === "examSetupTypeSchedule" ? { ...inc, required: true } : inc,
      ),
    });

    plain.studentClassSectionTerm = {
      ...plain.studentClassSectionTerm,
      examSchedules,
    };
    return plain;
  } catch (error) {
    console.error("Error fetching exam structure details for student:", error.message);
    throw error;
  }
}

export async function getExamScheduleById(examScheduleId) {
  try {
    return await scoped(model.examScheduleModel).findByPk(examScheduleId, {
      include: [
        {
          model: model.subjectModel,
          as: "subjectSchedule",
        },

        {
          model: model.batchModel,
          as: "batch",
        },
      ],
    });
  } catch (error) {
    console.error("Error fetching exam schedule by id:", error.message);
    throw error;
  }
}

export async function getExamSetupTypeTermById(examSetupTypeTermId) {
  return null;
}

export async function findSubjectsWithSchedules(courseId, academicYearId, term, examSetupTypeTermId, sessionId) {
  const scheduleWhere = {};
  if (sessionId) scheduleWhere.sessionId = sessionId;
  if (academicYearId) scheduleWhere.academicYearId = academicYearId;

  const curriculumInclude = {
    model: model.curriculumSubjectTermMappingModel,
    as: "curriculumTermMappings",
    attributes: ["curriculumSubjectTermMappingId", "term", "credit"],
    required: !!term,
    where: term ? { term: Number(term) } : undefined,
    include: [],
  };

  if (courseId) {
    curriculumInclude.include.push({
      model: model.curriculumModel,
      as: "curriculum",
      attributes: [],
      required: true,
      where: {
        ...buildScope(model.curriculumModel),
        courseId: Number(courseId),
      },
    });
  }

  return scoped(model.subjectModel).findAll({
    where: {
      ...buildScope(model.subjectModel),
      ...(courseId && { courseId }),
    },
    attributes: {
      exclude: ["createdAt", "updatedAt", "deletedAt", "term"],
    },
    include: [
      curriculumInclude,
      {
        model: model.examScheduleModel,
        as: "scheduleSubject",
        required: false,
        where:
          Object.keys(scheduleWhere).length > 0 ? scheduleWhere : undefined,
        attributes: [
          "examScheduleId",
          "subjectId",
          "term",
          "academicYearId",
          "sessionId",
          "examDate",
          "examTime",
          "type",
          "duration",
          "examinationSessionSlotId",
          "examinationSessionId",
          "createdBy",
          "updatedBy",
        ],
      },
    ],
  });
}

export async function findRoomsByExamScheduleIds(examScheduleIds) {
  if (!examScheduleIds.length) {
    return [];
  }

  const scopedSchedules = await scoped(model.examScheduleModel).findAll({
    where: { examScheduleId: { [Op.in]: examScheduleIds } },
    attributes: ['examScheduleId'],
    raw: true,
  });
  const allowedIds = scopedSchedules.map((s) => s.examScheduleId);
  if (!allowedIds.length) {
    return [];
  }

  return model.examScheduleRoomCapacityModel.findAll({
    where: { examScheduleId: { [Op.in]: allowedIds } },
    attributes: [
      "examScheduleRoomCapacityId",
      "examScheduleId",
      "classRoomSectionId",
      "capacity",
      "columns",
      "orderKey",
    ],
    include: [
      {
        model: model.classRoomModel,
        as: "classRoom",
        attributes: ["roomNumber"],
      },
    ],
    order: [["orderKey", "ASC"]],
    raw: true,
    nest: true,
  });
}

async function getClassSectionIdsForTerm(courseId, academicYearId, term, sessionId) {
  const classSections = await scoped(model.classSectionModel).findAll({
    attributes: ["classSectionsId"],
    where: {
      courseId,
      academicYearId,
      ...(sessionId && { sessionId }),
    },
    include: [classSectionTermsInclude({ term, required: true })],
    raw: true,
  });

  return classSections.map((section) => section.classSectionsId);
}

async function getCurrentStudentIdsForClassSections(classSectionIds) {
  if (!classSectionIds.length) {
    return [];
  }

  const historyRows = await model.studentClassSectionsHistoryModel.findAll({
    attributes: ["studentId"],
    where: {
      classSectionsId: { [Op.in]: classSectionIds },
      status: "current",
    },
    raw: true,
  });

  return [...new Set(historyRows.map((row) => row.studentId))];
}

async function resolveCurrentStudentIdsForTerm(courseId, academicYearId, term, sessionId) {
  const classSectionIds = await getClassSectionIdsForTerm(courseId, academicYearId, term, sessionId);
  return getCurrentStudentIdsForClassSections(classSectionIds);
}

export async function countStudentsForTerm(courseId, academicYearId, term, sessionId) {
  try {
    const studentIds = await resolveCurrentStudentIdsForTerm(courseId, academicYearId, term, sessionId);
    if (!studentIds.length) {
      return 0;
    }

    return scoped(model.studentModel).count({
      where: { studentId: { [Op.in]: studentIds } },
    });
  } catch (error) {
    console.error("Error fetching student count for term:", error.message);
    throw error;
  }
}

export async function findStudentsForTerm(courseId, academicYearId, term, sessionId) {
  try {
    const classSectionIds = await getClassSectionIdsForTerm(courseId, academicYearId, term, sessionId);
    const studentIds = await getCurrentStudentIdsForClassSections(classSectionIds);
    if (!studentIds.length) {
      return [];
    }

    const classSectionWhere = {
      courseId,
      academicYearId,
      ...buildScope(model.classSectionModel),
      ...(sessionId && { sessionId }),
    };

    return await scoped(model.studentModel).findAll({
      attributes: [
        "studentId",
        [
          sequelize.fn(
            "TRIM",
            sequelize.fn(
              "CONCAT_WS",
              " ",
              sequelize.col("students.first_name"),
              sequelize.col("students.middle_name"),
              sequelize.col("students.last_name"),
            ),
          ),
          "name",
        ],
        "enrollNumber",
        "scholarNumber",
        "admissionNumber",
        "fatherName",
        "email",
        "phoneNumber",
        "mobileNumber",
        [sequelize.col("sectionHistory->classSection->courseSection.course_name"), "courseName"],
        [
          sequelize.literal(
            "COALESCE(CONCAT('Year ', `sectionHistory->classSection`.`year`), CONCAT('Term ', `sectionHistory->classSection->classSectionTerms`.`term`))",
          ),
          "termName",
        ],
      ],
      where: {
        studentId: { [Op.in]: studentIds },
      },
      include: [
        {
          model: model.studentClassSectionsHistoryModel,
          as: "sectionHistory",
          required: true,
          attributes: [],
          where: {
            status: "current",
            classSectionsId: { [Op.in]: classSectionIds },
          },
          include: [
            {
              model: model.classSectionModel,
              as: "classSection",
              required: true,
              attributes: [],
              where: classSectionWhere,
              include: [
                {
                  model: model.courseModel,
                  as: "courseSection",
                  required: true,
                  attributes: [],
                },
                classSectionTermsInclude({ term, required: true }),
              ],
            },
          ],
        },
      ],
      order: [
        [sequelize.col("students.first_name"), "ASC"],
        [sequelize.col("students.student_id"), "ASC"],
      ],
      subQuery: false,
      raw: true,
    });
  } catch (error) {
    console.error("Error fetching students for term:", error.message);
    throw error;
  }
}
