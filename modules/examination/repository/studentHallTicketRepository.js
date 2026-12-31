import crypto from "crypto";
import { Sequelize, Op, fn, col } from "sequelize";
import * as model from "../../../models/index.js";
import { buildScope, scoped } from "../../../utility/scoped.js";
import { getTenantStore } from "../../../utility/requestContext.js";
import { studentClassSectionTermWithSectionInclude } from "../../../utility/classSectionIncludes.js";
import { expandClassSectionTermIdsByTerms } from "../../../modules/student/repository/studentCountRepository.js";
import * as examinationSessionRepository from "./examinationSessionRepository.js";
import * as examinationSessionStudentSubjectRepository from "./examinationSessionStudentSubjectRepository.js";
import * as acedmicYearRepository from "../../../modules/academics/repository/acedmicYearRepository.js";
import {
  ELIGIBILITY_STATUS,
  HALL_TICKET_STUDENT_QUERY_PURPOSE,
  EXAM_SCHEDULE_ACTIVE_STATUSES,
} from "../../../constant.js";
import {
  normalizeEligibilityStatuses,
  buildReviewReasonEligibilityClause,
  resolveStudentExamRollNumber,
} from "../../../utility/hallTicketEligibility.js";
import { resolveSelectionCombinations } from "../../../utility/examScheduleSelection.js";

// -- Shared query helpers --

function buildHallTicketWhere(filters) {
  const where = {};
  if (filters.examinationSessionId) {
    where.examinationSessionId = filters.examinationSessionId;
  }
  if (filters.academicYearId) {
    where.academicYearId = filters.academicYearId;
  }
  if (filters.studentId) {
    where.studentId = Array.isArray(filters.studentId)
      ? { [Op.in]: filters.studentId }
      : filters.studentId;
  }
  return where;
}

const HALL_TICKET_STUDENT_BASE_ATTRIBUTES = [
  "studentId",
  "firstName",
  "middleName",
  "lastName",
  "fatherName",
  "motherName",
  "studentPhoto",
  "signature",
  "scholarNumber",
  "admissionNumber",
  "rollNumber",
  "courseId",
  "specializationId",
  "affiliatedUniversityId",
  "campusId",
  "departmentId",
  "sessionId",
  "batchId",
  "studyBatchId",
];

function getInstituteWithCampusInclude() {
  return {
    model: model.instituteModel,
    as: "institute",
    attributes: ["instituteId", "instituteName", "instituteCode", "campusId"],
    include: [
      {
        model: model.campusModel,
        as: "campusData",
        required: false,
        attributes: ["campusId", "campusName", "campusCode", "addressLine", "administratorEmail"],
      },
    ],
  };
}

function getStudentDetailConfig({
  includeStudentAbcId = true,
  includeInstitute = false,
} = {}) {
  const attributes = includeStudentAbcId
    ? [...HALL_TICKET_STUDENT_BASE_ATTRIBUTES, "abcId"]
    : HALL_TICKET_STUDENT_BASE_ATTRIBUTES;

  const include = [
    {
      model: model.courseModel,
      as: "course",
      required: false,
      attributes: [
        "courseId",
        "courseName",
        "courseCode",
        "termType",
        "affiliatedUniversityId",
        "departmentId",
      ],
      include: [
        {
          model: model.affiliatedIniversityModel,
          as: "affiliated",
          required: false,
          attributes: ["affiliatedUniversityId", "affiliatedUniversityName", "affiliatedUniversityCode"],
        },
        {
          model: model.departmentModel,
          as: "courseProgram",
          required: false,
          attributes: ["departmentId", "departmentName", "departmentCode"],
        },
      ],
    },
    {
      model: model.specializationModel,
      as: "specialization",
      required: false,
      attributes: ["specializationId", "specializationName", "specializationCode"],
    },
    {
      model: model.affiliatedIniversityModel,
      as: "affiliatedUniversity",
      required: false,
      attributes: ["affiliatedUniversityId", "affiliatedUniversityName", "affiliatedUniversityCode"],
    },
    {
      model: model.campusModel,
      as: "campus",
      required: false,
      attributes: ["campusId", "campusName", "campusCode", "addressLine", "administratorEmail"],
    },
    {
      model: model.batchModel,
      as: "batch",
      required: false,
      attributes: ["batchId", "batch", "sessionId"],
    },
    {
      model: model.batchModel,
      as: "studyBatch",
      required: false,
      attributes: ["batchId", "batch", "sessionId"],
    },
    {
      model: model.sessionModel,
      as: "studentSession",
      required: false,
      attributes: ["sessionId", "sessionName"],
    },
    studentClassSectionTermWithSectionInclude({
      sectionAttributes: ["classSectionsId", "year", "section", "sessionId"],
      includeSectionTerms: false,
    }),
  ];

  if (includeInstitute) {
    include.push({
      ...getInstituteWithCampusInclude(),
      required: false,
    });
  }

  return { attributes, include };
}

function getExaminationSessionDetailInclude({
  includeInstituteAndUniversity = false,
} = {}) {
  const include = [
    {
      model: model.examSetupTypeModel,
      as: "assessmentType",
      attributes: ["examSetupTypeId", "examName", "examCode", "examCategory", "managedBy"],
    },
  ];

  if (includeInstituteAndUniversity) {
    include.push(
      {
        ...getInstituteWithCampusInclude(),
        required: false,
      },
      {
        model: model.universityModel,
        as: "university",
        required: false,
        attributes: ["universityId", "universityName"],
      },
    );
  }

  return include;
}

function getHallTicketIncludes({ includeStudentAbcId = true } = {}) {
  const studentConfig = getStudentDetailConfig({ includeStudentAbcId });

  return [
    getInstituteWithCampusInclude(),
    {
      model: model.universityModel,
      as: "university",
      attributes: ["universityId", "universityName"],
    },
    {
      model: model.acedmicYearModel,
      as: "academicYear",
      attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate"],
    },
    {
      model: model.studentModel,
      as: "student",
      attributes: studentConfig.attributes,
      where: buildScope(model.studentModel),
      required: false,
      include: studentConfig.include,
    },
    {
      model: model.examinationSessionModel,
      as: "examinationSession",
      attributes: ["examinationSessionId", "sessionName", "examStartDate", "examEndDate", "assessmentTypeId", "executionType", "executionProfile"],
      where: buildScope(model.examinationSessionModel),
      required: false,
      include: getExaminationSessionDetailInclude(),
    },
  ];
}

const LIST_STUDENT_ATTRIBUTES = [
  "studentId",
  "firstName",
  "middleName",
  "lastName",
  "scholarNumber",
  "admissionNumber",
  "rollNumber",
  "courseId",
  "sessionId",
  "batchId",
  "studyBatchId",
  "classSectionTermId",
];

const REVIEW_DETAIL_STUDENT_ATTRIBUTES = [
  ...LIST_STUDENT_ATTRIBUTES,
  "scholarNumber",
  "fatherName",
  "birthDate",
  "phoneNumber",
  "email",
  "admisssionDate",
  "documentStatus",
  "studentPhoto",
  "pAddress",
  "pCity",
  "pState",
  "pCountry",
  "pPincode",
];

function buildStudentFilters(filters, termIds) {
  const studentWhere = { ...buildScope(model.studentModel) };

  if (filters.studentId) {
    studentWhere.studentId = Array.isArray(filters.studentId)
      ? { [Op.in]: filters.studentId }
      : Number(filters.studentId);
  }
  if (filters.courseId) {
    studentWhere.courseId = Array.isArray(filters.courseId)
      ? { [Op.in]: filters.courseId }
      : Number(filters.courseId);
  }
  if (filters.search?.trim()) {
    const search = `%${filters.search.trim()}%`;
    studentWhere[Op.or] = [
      { scholarNumber: { [Op.like]: search } },
      { rollNumber: { [Op.like]: search } },
      { "$examinationSessionStudents.temporary_roll_number$": { [Op.like]: search } },
      { firstName: { [Op.like]: search } },
      { middleName: { [Op.like]: search } },
      { lastName: { [Op.like]: search } },
    ];
  }

  return studentWhere;
}

function buildSessionTermFilter(termIds, historyStudentIds, additionalStudentIds = []) {
  const clauses = [];
  if (termIds.length > 0) {
    clauses.push({ classSectionTermId: { [Op.in]: termIds } });
  }
  if (historyStudentIds.length > 0) {
    clauses.push({ studentId: { [Op.in]: historyStudentIds } });
  }
  if (additionalStudentIds.length > 0) {
    clauses.push({ studentId: { [Op.in]: additionalStudentIds } });
  }
  return clauses.length > 0
    ? { [Op.or]: clauses }
    : { studentId: { [Op.in]: [] } };
}

function buildStudentListIncludes(examinationSessionId, termIds, eligibilityWhere, filters) {
  const purpose = filters.purpose || HALL_TICKET_STUDENT_QUERY_PURPOSE.LIST;
  const requireEligibility =
    Boolean(filters.onlyActiveEnrolled) ||
    filters.reviewReasonFilters !== undefined ||
    purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_FILTER;

  const includes = [
    {
      model: model.courseModel,
      as: "course",
      required: false,
      attributes: ["courseId", "courseName"],
    },
    {
      model: model.batchModel,
      as: "batch",
      required: false,
      attributes: ["batchId", "batch", "sessionId"],
    },
    {
      model: model.batchModel,
      as: "studyBatch",
      required: false,
      attributes: ["batchId", "batch", "sessionId"],
    },
    {
      model: model.sessionModel,
      as: "studentSession",
      required: false,
      attributes: ["sessionId", "sessionName"],
    },
    {
      model: model.classSectionTermModel,
      as: "studentClassSectionTerm",
      required: false,
      attributes: ["classSectionTermId", "term"],
    },
    {
      model: model.studentClassSectionsHistoryModel,
      as: "sectionHistory",
      required: false,
      attributes: ["id", "studentId", "classSectionTermId"],
      where: buildScope(model.studentClassSectionsHistoryModel),
      include: [
        {
          model: model.classSectionTermModel,
          as: "classSectionTerm",
          required: false,
          attributes: ["classSectionTermId", "term"],
        },
      ],
    },
    {
      model: model.examinationSessionStudentModel,
      as: "examinationSessionStudents",
      required: requireEligibility,
      where: eligibilityWhere,
      attributes: [
        "examinationSessionStudentId",
        "examinationSessionId",
        "classSectionTermId",
        "examinationSessionTermId",
        "status",
        "isActive",
        "isAddedAdditionally",
        "reviewReason",
        "academicYearId",
        "temporaryRollNumber",
      ],
    },
  ];

  if (purpose !== HALL_TICKET_STUDENT_QUERY_PURPOSE.SUMMARY &&
      purpose !== HALL_TICKET_STUDENT_QUERY_PURPOSE.ELIGIBILITY_SYNC) {
    const hallTicketWhere = {
      ...(filters.requireHallTicket ? buildScope(model.studentHallTicketModel) : {}),
      examinationSessionId: Number(examinationSessionId),
      ...(filters.requireHallTicket ? { isBlocked: false } : {}),
      ...(filters.hallTicketIsPublished !== undefined
        ? { isPublished: Boolean(filters.hallTicketIsPublished) }
        : {}),
    };
    includes.push({
      model: model.studentHallTicketModel,
      as: "hallTickets",
      required: Boolean(filters.requireHallTicket),
      where: hallTicketWhere,
      attributes: [
        "id",
        "examinationSessionId",
        "rollNumber",
        "isTemporaryRollNumber",
        "versionCount",
        "isPublished",
        "isBlocked",
        "createdAt",
      ],
    });
  }

  if (purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_DETAIL) {
    includes.push(
      {
        model: model.attendanceModel,
        as: "attendances",
        required: false,
        attributes: ["attendanceId", "classSectionTermId", "attendanceStatus"],
      },
      {
        model: model.studentFeeInvoiceModel,
        as: "studentFeeInvoices",
        required: false,
        attributes: ["studentFeeInvoiceId", "total", "paidAmount", "paymentStatus"],
      },
      {
        model: model.assessmentPlanModel,
        as: "assessmentPlans",
        required: false,
        attributes: ["assessmentPlanId", "batchId", "regulationId", "isActive"],
        include: [
          {
            model: model.academicRegulationModel,
            as: "academicRegulation",
            required: false,
            attributes: ["academicRegulationId", "regulationCode", "minimumAttendance"],
          },
        ],
      },
    );
  }

  return includes;
}

function resolveStudentAttributes(purpose) {
  if (purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_DETAIL) {
    return REVIEW_DETAIL_STUDENT_ATTRIBUTES;
  }
  if (purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.ELIGIBILITY_SYNC) {
    return [
      ...REVIEW_DETAIL_STUDENT_ATTRIBUTES,
      "universityId",
      "instituteId",
    ];
  }
  if (purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.SUMMARY) {
    return ["studentId", "courseId", "sessionId", "classSectionTermId"];
  }
  return LIST_STUDENT_ATTRIBUTES;
}

function mapStudentRowResult(raw, termIdSet, termToEstMap, estTermByIdMap = {}) {
  let placementTermId = null;
  let placementTerm = null;

  if (raw.studentClassSectionTerm && termIdSet.has(Number(raw.classSectionTermId))) {
    placementTermId = Number(raw.classSectionTermId);
    placementTerm = raw.studentClassSectionTerm.term;
  } else if (raw.sectionHistory && raw.sectionHistory.length > 0) {
    for (const hist of raw.sectionHistory) {
      if (!termIdSet.has(Number(hist.classSectionTermId))) continue;
      if (!hist.classSectionTerm) continue;
      placementTermId = Number(hist.classSectionTermId);
      placementTerm = hist.classSectionTerm.term;
      break;
    }
  }

  const sessionStudent = raw.examinationSessionStudents?.[0] || null;
  if (placementTermId === null && sessionStudent?.classSectionTermId != null) {
    placementTermId = Number(sessionStudent.classSectionTermId);
  }

  const sessionStudentEstId =
    sessionStudent?.examinationSessionTermId != null
      ? Number(sessionStudent.examinationSessionTermId)
      : null;

  if (
    placementTerm === null &&
    sessionStudentEstId != null &&
    estTermByIdMap[sessionStudentEstId] != null
  ) {
    placementTerm = estTermByIdMap[sessionStudentEstId];
  }

  const estId =
    sessionStudentEstId ??
    (placementTerm != null ? (termToEstMap[Number(placementTerm)] ?? null) : null);

  return {
    student: raw,
    classSectionTerm: { classSectionTermId: placementTermId, term: placementTerm },
    examinationSessionTerm: {
      examinationSessionTermId: estId,
      term: placementTerm,
    },
    examinationSession: raw._examSession || null,
    mapperSessionId: raw.sessionId,
  };
}

// -- Examination session --

export async function findExaminationSessionById(examinationSessionId, transaction) {
  return scoped(model.examinationSessionModel).findByPk(examinationSessionId, {
    transaction,
    attributes: [
      "examinationSessionId",
      "sessionName",
      "assessmentTypeId",
      "executionType",
      "executionProfile",
      "status",
    ],
    include: [
      {
        model: model.examSetupTypeModel,
        as: "assessmentType",
        attributes: ["examSetupTypeId", "examName", "examCode", "examCategory", "managedBy"],
        where: buildScope(model.examSetupTypeModel),
        required: false,
      },
      {
        model: model.examinationSessionTermModel,
        as: "examinationSessionTerms",
        attributes: ["examinationSessionTermId", "term", "courseId", "sessionId"],
      },
    ],
  });
}

// -- Schedule queries --

export async function getSchedulesByExaminationSessionId(examinationSessionId, transaction) {
  return scoped(model.examScheduleModel).findAll({
    transaction,
    where: {
      examinationSessionId,
      examDate: { [Op.ne]: null },
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
    },
    attributes: ["examScheduleId", "examDate", "examTime"],
  });
}

export async function getSchedulesWithSubjectsForExaminationSession(examinationSessionId, filters = {}, transaction = null) {
  const { courseId, sessionId, term, batchId } = filters;

  const scheduleAttributes = [
    "examScheduleId",
    "subjectId",
    "batchId",
    "curriculumSubjectTermMappingId",
    "term",
    "examDate",
    "examTime",
    "duration",
    "type",
    "examinationSessionSlotId",
  ];

  const subjectInclude = {
    model: model.subjectModel,
    as: "subjectSchedule",
    required: courseId != null,
    attributes: [
      "subjectId",
      "subjectName",
      "subjectCode",
      "shortName",
      "subjectType",
      "subjectCategory",
      "courseId",
    ],
    where: { ...buildScope(model.subjectModel), ...(courseId != null && { courseId }) },
  };

  const slotInclude = {
    model: model.examinationSessionSlotModel,
    as: "examinationSessionSlot",
    required: false,
    attributes: ["examinationSessionSlotId", "slotNumber", "startTime", "endTime", "durationMinutes"],
  };

  const strictMatches = await scoped(model.examScheduleModel).findAll({
    transaction,
    where: {
      examinationSessionId,
      examDate: { [Op.ne]: null },
      scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
      ...(term != null && { term }),
      ...(batchId != null && { batchId }),
    },
    attributes: scheduleAttributes,
    include: [
      subjectInclude,
      {
        model: model.batchModel,
        as: "batch",
        required: sessionId != null,
        attributes: ["batchId", "batch", "sessionId"],
        where: { ...(sessionId != null && { sessionId: Number(sessionId) }) },
      },
      slotInclude,
    ],
    order: [["examDate", "ASC"], ["examTime", "ASC"], ["examScheduleId", "ASC"]],
  });

  if (strictMatches.length > 0) {
    return strictMatches;
  }

  // Fallback when schedule was created without batchId or stores term on curriculumSubjectTermMapping
  const fallbackWhere = {
    examinationSessionId,
    examDate: { [Op.ne]: null },
    scheduledStatus: { [Op.in]: EXAM_SCHEDULE_ACTIVE_STATUSES },
  };
  const andConditions = [];
  if (batchId != null) {
    andConditions.push({ [Op.or]: [{ batchId: Number(batchId) }, { batchId: null }] });
  }
  if (term != null) {
    andConditions.push({
      [Op.or]: [
        { term: Number(term) },
        { "$curriculumSubjectTermMapping.term$": Number(term) },
      ],
    });
  }
  if (andConditions.length > 0) {
    fallbackWhere[Op.and] = andConditions;
  }

  return scoped(model.examScheduleModel).findAll({
    transaction,
    where: fallbackWhere,
    subQuery: false,
    attributes: scheduleAttributes,
    include: [
      subjectInclude,
      {
        model: model.batchModel,
        as: "batch",
        required: false,
        attributes: ["batchId", "batch", "sessionId"],
      },
      {
        model: model.curriculumSubjectTermMappingModel,
        as: "curriculumSubjectTermMapping",
        required: false,
        attributes: ["curriculumSubjectTermMappingId", "term"],
      },
      slotInclude,
    ],
    order: [["examDate", "ASC"], ["examTime", "ASC"], ["examScheduleId", "ASC"]],
  });
}

// -- Student list --

export async function getStudentsByExaminationSessionId(examinationSessionId, filters = {}, transaction = null) {
  const purpose = filters.purpose || HALL_TICKET_STUDENT_QUERY_PURPOSE.LIST;
  const isPaginated = filters.page != null || filters.limit != null;

  const examSession = await scoped(model.examinationSessionModel).findByPk(examinationSessionId, {
    attributes: ["examinationSessionId", "sessionName", "assessmentTypeId", "executionType", "executionProfile"],
    transaction,
  });

  if (!examSession) {
    return isPaginated
      ? { rows: [], total: 0, page: 1, limit: 10, totalPages: 1 }
      : [];
  }

  let filterCombinations = [];
  if (filters.selections && filters.selections.length > 0) {
    filterCombinations = await resolveSelectionCombinations(filters.selections, { transaction });
  }

  // Fetch terms for this session.
  const termQueryOptions = {
    where: { examinationSessionId },
    attributes: [
      "term",
      "examinationSessionTermId",
      "courseId",
      "sessionId",
      "batchId",
    ],
    transaction,
  };

  // Resolve target terms dynamically
  if (filterCombinations.length > 0) {
    const termsList = [];
    const termSeen = new Set();
    for (const comb of filterCombinations) {
      for (const term of comb.terms) {
        if (termSeen.has(term)) continue;
        termSeen.add(term);
        termsList.push(term);
      }
    }
    termQueryOptions.where.term = { [Op.in]: termsList };
  } else if (filters.term != null) {
    termQueryOptions.where.term = Array.isArray(filters.term)
      ? { [Op.in]: filters.term }
      : filters.term;
  }

  const termRows = await scoped(model.examinationSessionTermModel).findAll(termQueryOptions);
  const sessionTermNumbers = [];
  const sessionBatchIds = [];
  const matchingEstIds = [];
  const termToEstMap = {};
  const estTermByIdMap = {};
  for (const row of termRows) {
    const termNumber = Number(row.term);
    const estId = Number(row.examinationSessionTermId);
    sessionTermNumbers.push(termNumber);
    if (estId) {
      matchingEstIds.push(estId);
      estTermByIdMap[estId] = termNumber;
    }
    termToEstMap[termNumber] = row.examinationSessionTermId;
    if (row.batchId != null) {
      sessionBatchIds.push(Number(row.batchId));
    }
  }

  if (filterCombinations.length === 0) {
    const sessionCombMap = new Map();
    for (const row of termRows) {
      if (row.batchId != null || (row.courseId != null && row.sessionId != null)) {
        const key = `${row.courseId || 0}_${row.sessionId || 0}_${row.batchId || 0}`;
        if (!sessionCombMap.has(key)) {
          sessionCombMap.set(key, {
            courseId: row.courseId != null ? Number(row.courseId) : null,
            sessionId: row.sessionId != null ? Number(row.sessionId) : null,
            batchId: row.batchId != null ? Number(row.batchId) : null,
            terms: [],
          });
        }
        sessionCombMap.get(key).terms.push(Number(row.term));
      }
    }
    if (sessionCombMap.size > 0) {
      filterCombinations = Array.from(sessionCombMap.values());
    }
  }

  if (!sessionTermNumbers.length) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.max(1, Number(filters.limit) || 10);
    return isPaginated ? { rows: [], total: 0, page, limit, totalPages: 1 } : [];
  }

  const additionalWhere = {
    examinationSessionId: Number(examinationSessionId),
    isAddedAdditionally: true,
    isActive: true,
  };
  if ((filters.selections && filters.selections.length > 0) || filters.term != null) {
    additionalWhere.examinationSessionTermId = { [Op.in]: matchingEstIds };
  }
  const additionalRows = await scoped(model.examinationSessionStudentModel).findAll({
    where: additionalWhere,
    attributes: ["studentId", "classSectionTermId", "examinationSessionTermId"],
    raw: true,
    transaction,
  });
  const additionalStudentIds = [];
  const additionalByEstId = new Map();
  const unassignedAdditionalIds = [];
  for (const row of additionalRows || []) {
    const sid = Number(row.studentId);
    if (!sid) continue;
    additionalStudentIds.push(sid);
    if (row.examinationSessionTermId != null) {
      const estId = Number(row.examinationSessionTermId);
      const list = additionalByEstId.get(estId);
      if (list) list.push(sid);
      else additionalByEstId.set(estId, [sid]);
    } else {
      unassignedAdditionalIds.push(sid);
    }
  }

  let academicYearId = filters.academicYearId || examSession.academicYearId;
  if (!academicYearId) {
    const activeYear = await scoped(model.acedmicYearModel).findOne({
      where: { isActive: true },
      transaction,
    });
    academicYearId = activeYear ? activeYear.academicYearId : null;
  }

  const expansion = await expandClassSectionTermIdsByTerms(
    sessionTermNumbers,
    academicYearId,
    {
      batchIds: sessionBatchIds.length > 0 ? sessionBatchIds : undefined,
      transaction,
    },
  );
  const termIds = expansion.classSectionTermIds;
  const termIdSet = new Set(termIds);
  const expandedGroups = expansion.expandedGroups || [];

  if (!termIds.length && !additionalStudentIds.length) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.max(1, Number(filters.limit) || 10);
    return isPaginated ? { rows: [], total: 0, page, limit, totalPages: 1 } : [];
  }

  // Fetch student IDs from history for the matched terms.
  const historyMatchedRows =
    termIds.length > 0
      ? await model.studentClassSectionsHistoryModel.findAll({
          attributes: ["studentId", "classSectionTermId"],
          where: { classSectionTermId: { [Op.in]: termIds } },
          raw: true,
          transaction,
        })
      : [];
  const historyStudentIds = [];
  const historyByTermId = new Map();
  for (const row of historyMatchedRows) {
    const sid = Number(row.studentId);
    const cstId = Number(row.classSectionTermId);
    historyStudentIds.push(sid);
    const list = historyByTermId.get(cstId);
    if (list) list.push(sid);
    else historyByTermId.set(cstId, [sid]);
  }

  const studentWhere = buildStudentFilters(filters, termIds);
  const sessionTermFilter = buildSessionTermFilter(
    termIds,
    historyStudentIds,
    additionalStudentIds,
  );
  const combinedWhere = { [Op.and]: [studentWhere, sessionTermFilter] };

  if (filterCombinations.length > 0) {
    const orClauses = [];
    for (const comb of filterCombinations) {
      const termSet = new Set();
      for (const term of comb.terms) {
        termSet.add(Number(term));
      }

      const termIdsForComb = [];
      for (const group of expandedGroups) {
        const matchesCourse =
          comb.courseId == null || group.courseId === Number(comb.courseId);
        const matchesSession =
          comb.sessionId == null || group.sessionId === Number(comb.sessionId);
        const matchesBatch =
          comb.batchId == null || group.batchId === Number(comb.batchId);

        if (
          matchesCourse &&
          matchesSession &&
          matchesBatch &&
          termSet.has(group.term)
        ) {
          termIdsForComb.push(group.classSectionTermId);
        }
      }

      const historyIdsForComb = [];
      const historyIdSet = new Set();
      for (const cstId of termIdsForComb) {
        const ids = historyByTermId.get(cstId);
        if (!ids) continue;
        for (const sid of ids) {
          if (historyIdSet.has(sid)) continue;
          historyIdSet.add(sid);
          historyIdsForComb.push(sid);
        }
      }

      const additionalIdsForComb = [];
      const additionalIdSet = new Set();
      for (const tRow of termRows) {
        const matchesCourse =
          comb.courseId == null ||
          tRow.courseId == null ||
          Number(tRow.courseId) === Number(comb.courseId);
        const matchesSession =
          comb.sessionId == null ||
          tRow.sessionId == null ||
          Number(tRow.sessionId) === Number(comb.sessionId);
        const matchesBatch =
          comb.batchId == null ||
          tRow.batchId == null ||
          Number(tRow.batchId) === Number(comb.batchId);

        if (
          matchesCourse &&
          matchesSession &&
          matchesBatch &&
          termSet.has(Number(tRow.term))
        ) {
          const ids = additionalByEstId.get(Number(tRow.examinationSessionTermId));
          if (!ids) continue;
          for (const sid of ids) {
            if (additionalIdSet.has(sid)) continue;
            additionalIdSet.add(sid);
            additionalIdsForComb.push(sid);
          }
        }
      }

      const clause = {};
      if (comb.batchId != null) clause.studyBatchId = comb.batchId;

      if (termIdsForComb.length > 0 || historyIdsForComb.length > 0) {
        clause[Op.or] = [
          { classSectionTermId: { [Op.in]: termIdsForComb } },
          { studentId: { [Op.in]: historyIdsForComb } },
        ];
      }

      if (Object.keys(clause).length > 0) {
        orClauses.push(clause);
      }
      if (additionalIdsForComb.length > 0) {
        orClauses.push({ studentId: { [Op.in]: additionalIdsForComb } });
      }
    }
    if (
      (!filters.selections || filters.selections.length === 0) &&
      filters.term == null &&
      unassignedAdditionalIds.length > 0
    ) {
      orClauses.push({ studentId: { [Op.in]: unassignedAdditionalIds } });
    }
    if (orClauses.length > 0) {
      combinedWhere[Op.and].push({ [Op.or]: orClauses });
    }
  } else if (filters.sessionId) {
    const allowedSessions = Array.isArray(filters.sessionId)
      ? filters.sessionId.map(Number)
      : [Number(filters.sessionId)];
    combinedWhere[Op.and].push({
      [Op.or]: [
        { "$studyBatch.session_id$": { [Op.in]: allowedSessions } },
        { "$batch.session_id$": { [Op.in]: allowedSessions } },
      ],
    });
  }

  // Build eligibility filter.
  const eligibilityWhere = {
    examinationSessionId: Number(examinationSessionId),
    ...(filters.onlyActiveEnrolled ? { isActive: true } : {}),
  };
  const normalizedStatuses = normalizeEligibilityStatuses(filters.status);
  if (purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_FILTER) {
    eligibilityWhere.status = normalizedStatuses
      ? { [Op.in]: normalizedStatuses }
      : ELIGIBILITY_STATUS.REVIEW;
  } else if (normalizedStatuses) {
    const hasRollCondition = {
      [Op.or]: [
        { rollNumber: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] } },
        {
          "$examinationSessionStudents.temporary_roll_number$": {
            [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }],
          },
        },
      ],
    };
    const missingRollCondition = {
      [Op.and]: [
        { [Op.or]: [{ rollNumber: null }, { rollNumber: "" }] },
        {
          [Op.or]: [
            { "$examinationSessionStudents.temporary_roll_number$": null },
            { "$examinationSessionStudents.temporary_roll_number$": "" },
          ],
        },
      ],
    };

    const statusOrClauses = [];
    for (const statusValue of normalizedStatuses) {
      if (statusValue === ELIGIBILITY_STATUS.BLOCKED) {
        statusOrClauses.push({
          [Op.or]: [
            missingRollCondition,
            { "$examinationSessionStudents.status$": ELIGIBILITY_STATUS.BLOCKED },
          ],
        });
      } else if (statusValue === ELIGIBILITY_STATUS.REVIEW) {
        statusOrClauses.push({
          [Op.and]: [
            hasRollCondition,
            {
              [Op.or]: [
                { "$examinationSessionStudents.status$": ELIGIBILITY_STATUS.REVIEW },
                { "$examinationSessionStudents.status$": null },
              ],
            },
          ],
        });
      } else {
        statusOrClauses.push({
          [Op.and]: [
            hasRollCondition,
            { "$examinationSessionStudents.status$": statusValue },
          ],
        });
      }
    }
    if (statusOrClauses.length > 0) {
      combinedWhere[Op.and].push({ [Op.or]: statusOrClauses });
    }
  }

  const reviewReasonInput =
    purpose === HALL_TICKET_STUDENT_QUERY_PURPOSE.REVIEW_FILTER
      ? filters.reviewReasonFilters && filters.reviewReasonFilters.length > 0
        ? filters.reviewReasonFilters
        : []
      : filters.reviewReasonFilters;

  const reviewReasonClause = buildReviewReasonEligibilityClause(reviewReasonInput, Op);
  if (reviewReasonClause) {
    Object.assign(eligibilityWhere, reviewReasonClause);
  }

  const include = buildStudentListIncludes(
    examinationSessionId,
    termIds,
    eligibilityWhere,
    { ...filters, purpose },
  );

  const queryOptions = {
    attributes: resolveStudentAttributes(purpose),
    where: combinedWhere,
    include,
    transaction,
    distinct: true,
    col: "student_id",
    subQuery: false,
  };

  let rows = [];
  let count = 0;

  if (isPaginated) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.max(1, Number(filters.limit) || 10);
    queryOptions.limit = limit;
    queryOptions.offset = (page - 1) * limit;

    const result = await scoped(model.studentModel).findAndCountAll(queryOptions);
    rows = result.rows;
    count = result.count;
  } else {
    rows = await scoped(model.studentModel).findAll(queryOptions);
    count = rows.length;
  }

  const examSessionPlain = examSession.get ? examSession.get({ plain: true }) : examSession;

  const mappedRows = [];
  for (const raw of rows) {
    const mapped = mapStudentRowResult(raw, termIdSet, termToEstMap, estTermByIdMap);
    mapped.examinationSession = examSessionPlain;
    mappedRows.push(mapped);
  }

  if (isPaginated) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.max(1, Number(filters.limit) || 10);
    return {
      rows: mappedRows,
      total: count,
      page,
      limit,
      totalPages: Math.ceil(count / limit) || 1,
    };
  }

  return mappedRows;
}

// -- Hall ticket reads --

export async function findHallTicketByStudentAndSession(studentId, examinationSessionId, transaction = null) {
  return scoped(model.studentHallTicketModel).findOne({
    where: { studentId, examinationSessionId },
    attributes: [
      "id",
      "rollNumber",
      "isTemporaryRollNumber",
      "versionCount",
      "isPublished",
      "isBlocked",
      "createdAt",
    ],
    transaction,
  });
}

function isMissingStudentAbcIdColumnError(error) {
  const dbCode = error?.original?.code || error?.parent?.code;
  const dbErrno = error?.original?.errno ?? error?.parent?.errno;
  const message = [
    error?.message,
    error?.original?.sqlMessage,
    error?.parent?.sqlMessage,
  ]
    .filter(Boolean)
    .join(" ");
  const isUnknownColumn =
    dbCode === "ER_BAD_FIELD_ERROR" ||
    dbErrno === 1054 ||
    /unknown column/i.test(message);
  return isUnknownColumn && /\babc_id\b/i.test(message);
}

/**
 * Retries hall-ticket reads without `student.abcId` when an environment has
 * not yet applied the `students.abc_id` migration.
 */
async function runWithAbcIdFallback(
  queryFn,
  configBuilder = getHallTicketIncludes,
) {
  try {
    return await queryFn(configBuilder({ includeStudentAbcId: true }));
  } catch (error) {
    if (!isMissingStudentAbcIdColumnError(error)) {
      throw error;
    }
    return await queryFn(configBuilder({ includeStudentAbcId: false }));
  }
}

export async function getHallTicketById(id, transaction) {
  return runWithAbcIdFallback((include) =>
    scoped(model.studentHallTicketModel).findByPk(id, {
      transaction,
      include,
    }),
  );
}

export async function getHallTicketBySessionAndStudent(
  examinationSessionId,
  studentId,
  transaction = null,
) {
  return runWithAbcIdFallback((include) =>
    scoped(model.studentHallTicketModel).findOne({
      where: {
        examinationSessionId: Number(examinationSessionId),
        studentId: Number(studentId),
      },
      include,
      transaction,
    }),
  );
}

export async function getStudentDetailForHallTicketPreview(
  studentId,
  transaction = null,
) {
  return runWithAbcIdFallback(
    (studentConfig) =>
      scoped(model.studentModel).findByPk(Number(studentId), {
        attributes: studentConfig.attributes,
        include: studentConfig.include,
        transaction,
      }),
    (opts) => getStudentDetailConfig({ ...opts, includeInstitute: true }),
  );
}

export async function findExaminationSessionDetailForHallTicket(
  examinationSessionId,
  transaction = null,
) {
  return scoped(model.examinationSessionModel).findByPk(
    Number(examinationSessionId),
    {
      attributes: [
        "examinationSessionId",
        "sessionName",
        "examStartDate",
        "examEndDate",
        "assessmentTypeId",
        "executionType",
        "executionProfile",
        "instituteId",
        "universityId",
      ],
      include: getExaminationSessionDetailInclude({
        includeInstituteAndUniversity: true,
      }),
      transaction,
    },
  );
}

export async function findAcademicYearForHallTicketPreview(
  academicYearId = null,
  transaction = null,
) {
  if (academicYearId != null) {
    return scoped(model.acedmicYearModel).findByPk(Number(academicYearId), {
      attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate"],
      transaction,
    });
  }
  return scoped(model.acedmicYearModel).findOne({
    where: { isActive: true },
    attributes: ["academicYearId", "yearTitle", "startingDate", "endingDate"],
    transaction,
  });
}

export async function getHallTicketsByIds(ids, transaction = null) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const uniqueIds = [...new Set(ids.map(Number).filter((id) => id > 0))];
  if (uniqueIds.length === 0) return [];

  const CHUNK_SIZE = 500;
  const rows = [];
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const chunkRows = await runWithAbcIdFallback((include) =>
      scoped(model.studentHallTicketModel).findAll({
        where: { id: { [Op.in]: chunk }, isBlocked: false },
        include,
        transaction,
      }),
    );
    rows.push(...chunkRows);
  }
  return rows;
}

export async function getHallTicketByQr(qr, transaction) {
  return runWithAbcIdFallback((include) =>
    scoped(model.studentHallTicketModel).findOne({
      transaction,
      where: { qr },
      include,
    }),
  );
}

export async function getAllHallTickets(filters = {}, transaction, options = {}) {
  const where = buildHallTicketWhere(filters);
  return runWithAbcIdFallback((include) => {
    const query = {
      transaction,
      where,
      include,
      order: [["id", "DESC"]],
    };
    if (options.limit != null) query.limit = options.limit;
    if (options.offset != null) query.offset = options.offset;

    return scoped(model.studentHallTicketModel).findAll(query);
  });
}

export async function countHallTickets(filters = {}, transaction) {
  const where = buildHallTicketWhere(filters);
  return scoped(model.studentHallTicketModel).count({ where, transaction });
}

export async function countHallTicketsBySessionIds(examinationSessionIds, transaction) {
  if (!examinationSessionIds || examinationSessionIds.length === 0) return new Map();

  const rows = await scoped(model.studentHallTicketModel).findAll({
    attributes: [
      "examinationSessionId",
      [fn("COUNT", col("student_hall_ticket.id")), "count"],
    ],
    where: { examinationSessionId: { [Op.in]: examinationSessionIds } },
    group: ["examinationSessionId"],
    raw: true,
    transaction,
  });

  const result = new Map();
  for (const row of rows) {
    result.set(row.examinationSessionId, Number(row.count));
  }
  return result;
}

export async function getExistingHallTicketStudentIds(
  examinationSessionId,
  studentIds = null,
  transaction = null,
) {
  const whereClause = { examinationSessionId: Number(examinationSessionId) };
  if (Array.isArray(studentIds) && studentIds.length > 0) {
    whereClause.studentId = { [Op.in]: studentIds.map(Number) };
  }

  const rows = await scoped(model.studentHallTicketModel).findAll({
    where: whereClause,
    attributes: ["studentId", "id", "versionCount"],
    raw: true,
    transaction,
  });

  const existingIds = new Set();
  for (const row of rows) {
    existingIds.add(Number(row.studentId));
  }
  return existingIds;
}

export async function getHallTicketHistoryBySessionAndStudent(
  examinationSessionId,
  studentId,
  transaction = null,
) {
  const store = getTenantStore();
  const scopeWhere = {};
  if (store.universityId != null) {
    scopeWhere.universityId = Number(store.universityId);
  }
  if (store.instituteId != null) {
    scopeWhere.instituteId = Number(store.instituteId);
  }

  const sidStr = String(Number(studentId));
  const sessionIdStr = String(Number(examinationSessionId));

  const includeEventUser = [
    {
      model: model.eventModel,
      as: "event",
      required: false,
      attributes: ["eventId", "eventType", "status", "userId", "createdAt"],
      include: [
        {
          model: model.userModel,
          as: "user",
          required: false,
          attributes: ["userId", "userName", "email"],
        },
      ],
    },
  ];

  const lifecycleLogs = await model.eventLogModel.findAll({
    where: {
      ...scopeWhere,
      entity: "student_hall_ticket",
      action: { [Op.in]: ["CREATE", "DELETE"] },
      [Op.or]: [
        {
          [Op.and]: [
            Sequelize.where(Sequelize.json("new_data.studentId"), sidStr),
            Sequelize.where(Sequelize.json("new_data.examinationSessionId"), sessionIdStr),
          ],
        },
        {
          [Op.and]: [
            Sequelize.where(Sequelize.json("old_data.studentId"), sidStr),
            Sequelize.where(Sequelize.json("old_data.examinationSessionId"), sessionIdStr),
          ],
        },
      ],
    },
    include: includeEventUser,
    order: [["eventLogId", "DESC"]],
    transaction,
  });

  const entityIdSet = new Set();
  for (const log of lifecycleLogs) {
    if (log.entityId != null && log.entityId !== "") {
      entityIdSet.add(String(log.entityId));
    }
  }

  let updateLogs = [];
  if (entityIdSet.size > 0) {
    updateLogs = await model.eventLogModel.findAll({
      where: {
        ...scopeWhere,
        entity: "student_hall_ticket",
        entityId: { [Op.in]: Array.from(entityIdSet) },
        action: "UPDATE",
      },
      include: includeEventUser,
      order: [["eventLogId", "DESC"]],
      transaction,
    });
  }

  const merged = [...lifecycleLogs, ...updateLogs];
  merged.sort((a, b) => Number(b.eventLogId) - Number(a.eventLogId));
  return merged;
}

// -- Hall ticket writes --

export async function bulkCreateHallTickets(payloads, transaction) {
  return scoped(model.studentHallTicketModel).bulkCreate(payloads, { transaction });
}

export async function generateOrRegenerateStudentHallTicket(
  {
    examinationSessionId,
    academicYearId,
    studentId,
    rollNumber = null,
    isTemporaryRollNumber = false,
    markAsEligible = false,
    markedBy = null,
    previousEligibilityStatus = null,
  },
  transaction = null,
) {
  const existingTicket = await scoped(model.studentHallTicketModel).findOne({
    where: { examinationSessionId, studentId },
    transaction,
  });

  const nextVersionCount = existingTicket
    ? Number(existingTicket.versionCount || 1) + 1
    : 1;
  const resolvedAcademicYearId =
    academicYearId ?? (existingTicket ? existingTicket.academicYearId : null) ?? null;
  const preservedIsPublished = existingTicket
    ? Boolean(existingTicket.isPublished)
    : false;
  const preservedPublishedAt = existingTicket
    ? existingTicket.publishedAt || null
    : null;
  const resolvedMarkAsEligible = markAsEligible
    ? true
    : existingTicket
      ? Boolean(existingTicket.markAsEligible)
      : false;
  const resolvedMarkedBy = markAsEligible
    ? markedBy
    : existingTicket
      ? existingTicket.markedBy || null
      : null;
  const resolvedMarkedAt = markAsEligible
    ? new Date()
    : existingTicket
      ? existingTicket.markedAt || null
      : null;
  const resolvedPreviousEligibilityStatus = markAsEligible
    ? previousEligibilityStatus
    : existingTicket
      ? existingTicket.previousEligibilityStatus || null
      : null;

  if (existingTicket) {
    await existingTicket.destroy({ transaction });
  }

  return await scoped(model.studentHallTicketModel).create(
    {
      examinationSessionId,
      academicYearId: resolvedAcademicYearId,
      studentId,
      rollNumber,
      isTemporaryRollNumber: Boolean(isTemporaryRollNumber),
      versionCount: nextVersionCount,
      qr: crypto.randomUUID(),
      isBlocked: false,
      blockedAt: null,
      isPublished: preservedIsPublished,
      publishedAt: preservedPublishedAt,
      markAsEligible: resolvedMarkAsEligible,
      markedBy: resolvedMarkedBy,
      markedAt: resolvedMarkedAt,
      previousEligibilityStatus: resolvedPreviousEligibilityStatus,
    },
    { transaction },
  );
}

/**
 * Regenerates non-blocked existing hall tickets for students in an examination session
 * inside the caller's transaction (deletes old row + inserts new row with versionCount + 1).
 */
export async function regenerateHallTicketsForSessionStudents(
  examinationSessionId,
  studentIds,
  transaction = null,
) {
  if (!examinationSessionId || !Array.isArray(studentIds) || studentIds.length === 0) {
    return [];
  }

  const numericSessionId = Number(examinationSessionId);
  const numericStudentIds = studentIds.map(Number).filter((id) => id > 0);
  if (numericStudentIds.length === 0) return [];

  const existingTickets = await scoped(model.studentHallTicketModel).findAll({
    where: {
      examinationSessionId: numericSessionId,
      studentId: { [Op.in]: numericStudentIds },
      isBlocked: false,
    },
    include: [
      {
        model: model.studentModel,
        as: "student",
        attributes: ["studentId", "rollNumber"],
        required: false,
      },
    ],
    transaction,
  });

  if (!existingTickets.length) return [];

  const ticketStudentIds = [];
  for (const t of existingTickets) {
    ticketStudentIds.push(Number(t.studentId));
  }

  const eligRows = await scoped(model.examinationSessionStudentModel).findAll({
    where: {
      examinationSessionId: numericSessionId,
      studentId: { [Op.in]: ticketStudentIds },
    },
    attributes: ["studentId", "temporaryRollNumber"],
    transaction,
  });

  const eligByStudentId = new Map();
  for (const row of eligRows) {
    eligByStudentId.set(Number(row.studentId), row);
  }

  const regenerated = [];
  for (const ticket of existingTickets) {
    const eligRecord = eligByStudentId.get(Number(ticket.studentId)) || null;
    const rollInfo = resolveStudentExamRollNumber(
      ticket.student,
      eligRecord,
      ticket,
    );
    if (!rollInfo.hasRollNumber) continue;

    const updatedTicket = await generateOrRegenerateStudentHallTicket(
      {
        examinationSessionId: numericSessionId,
        academicYearId: ticket.academicYearId ?? null,
        studentId: Number(ticket.studentId),
        rollNumber: rollInfo.rollNumber,
        isTemporaryRollNumber: rollInfo.isTemporaryRollNumber,
      },
      transaction,
    );
    regenerated.push(updatedTicket);
  }

  return regenerated;
}

export async function publishHallTickets(
  examinationSessionId,
  studentIds = null,
  validStudentIds = null,
  transaction = null,
) {
  const whereClause = { examinationSessionId, isBlocked: false };
  const targetIds = Array.isArray(validStudentIds) ? validStudentIds : studentIds;
  if (targetIds && targetIds.length > 0) {
    whereClause.studentId = { [Op.in]: targetIds };
  } else if (Array.isArray(validStudentIds) && validStudentIds.length === 0) {
    return 0;
  }

  const [updatedCount] = await scoped(model.studentHallTicketModel).update(
    { isPublished: true, publishedAt: new Date() },
    { where: whereClause, transaction },
  );
  return updatedCount;
}

export async function blockHallTicket(id, transaction) {
  const ticket = await scoped(model.studentHallTicketModel).findByPk(id, { transaction });
  if (!ticket) return null;
  await ticket.update({ isBlocked: true, blockedAt: new Date() }, { transaction });
  return ticket;
}

// -- Seating and mapping --

export async function getMappedExamScheduleIds(studentId, examScheduleIds, transaction) {
  if (!examScheduleIds || examScheduleIds.length === 0) return [];

  const student = await scoped(model.studentModel).findOne({
    where: { studentId },
    attributes: ["studentId"],
    transaction,
  });
  if (!student) return [];

  const answerSheetQrs = await scoped(model.answerSheetQrModel).findAll({
    where: { studentId, examScheduleId: examScheduleIds },
    attributes: ["examScheduleId"],
    transaction,
  });

  const ids = [];
  for (const row of answerSheetQrs) {
    ids.push(row.examScheduleId);
  }
  return ids;
}

export async function getStudentRoomSeatingDetails(studentId, examScheduleIds, transaction) {
  if (!examScheduleIds || !examScheduleIds.length) return new Map();

  const seats = await scoped(model.studentExamSeatModel).findAll({
    where: { studentId },
    attributes: ["studentExamSeatId", "row", "column", "examScheduleRoomCapacityId"],
    include: [
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacity",
        attributes: ["examScheduleRoomCapacityId", "examScheduleId"],
        where: { examScheduleId: { [Op.in]: examScheduleIds } },
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            attributes: ["classRoomSectionId", "roomNumber"],
          },
        ],
      },
    ],
    transaction,
  });

  const seatMap = new Map();
  for (const seat of seats) {
    const roomCap = seat.roomCapacity;
    if (!roomCap) continue;
    seatMap.set(roomCap.examScheduleId, {
      row: seat.row,
      column: seat.column,
      roomName: roomCap.classRoom ? roomCap.classRoom.roomNumber : null,
      roomNumber: roomCap.classRoom ? roomCap.classRoom.roomNumber : null,
      block: null,
    });
  }
  return seatMap;
}

export async function getMappedExamScheduleIdsByStudents(
  studentIds,
  examScheduleIds,
  transaction = null,
) {
  const result = new Map();
  if (!studentIds?.length || !examScheduleIds?.length) return result;

  const uniqueStudentIds = [...new Set(studentIds.map(Number).filter((id) => id > 0))];
  const uniqueScheduleIds = [...new Set(examScheduleIds.map(Number).filter((id) => id > 0))];
  if (!uniqueStudentIds.length || !uniqueScheduleIds.length) return result;

  const rows = await scoped(model.answerSheetQrModel).findAll({
    where: {
      studentId: { [Op.in]: uniqueStudentIds },
      examScheduleId: { [Op.in]: uniqueScheduleIds },
    },
    attributes: ["studentId", "examScheduleId"],
    raw: true,
    transaction,
  });

  for (const row of rows) {
    const sid = Number(row.studentId);
    const list = result.get(sid);
    if (list) list.push(row.examScheduleId);
    else result.set(sid, [row.examScheduleId]);
  }
  return result;
}

export async function getStudentRoomSeatingDetailsByStudents(
  studentIds,
  examScheduleIds,
  transaction = null,
) {
  const result = new Map();
  if (!studentIds?.length || !examScheduleIds?.length) return result;

  const uniqueStudentIds = [...new Set(studentIds.map(Number).filter((id) => id > 0))];
  const uniqueScheduleIds = [...new Set(examScheduleIds.map(Number).filter((id) => id > 0))];
  if (!uniqueStudentIds.length || !uniqueScheduleIds.length) return result;

  const seats = await scoped(model.studentExamSeatModel).findAll({
    where: { studentId: { [Op.in]: uniqueStudentIds } },
    attributes: ["studentId", "studentExamSeatId", "row", "column", "examScheduleRoomCapacityId"],
    include: [
      {
        model: model.examScheduleRoomCapacityModel,
        as: "roomCapacity",
        required: true,
        attributes: ["examScheduleRoomCapacityId", "examScheduleId"],
        where: { examScheduleId: { [Op.in]: uniqueScheduleIds } },
        include: [
          {
            model: model.classRoomModel,
            as: "classRoom",
            attributes: ["classRoomSectionId", "roomNumber"],
          },
        ],
      },
    ],
    transaction,
  });

  for (const seat of seats) {
    const roomCap = seat.roomCapacity;
    if (!roomCap) continue;
    const sid = Number(seat.studentId);
    let seatMap = result.get(sid);
    if (!seatMap) {
      seatMap = new Map();
      result.set(sid, seatMap);
    }
    seatMap.set(roomCap.examScheduleId, {
      row: seat.row,
      column: seat.column,
      roomName: roomCap.classRoom ? roomCap.classRoom.roomNumber : null,
      roomNumber: roomCap.classRoom ? roomCap.classRoom.roomNumber : null,
      block: null,
    });
  }
  return result;
}

export async function getStudentMappedScheduleIds(
  examinationSessionId,
  studentId,
  transaction = null,
) {
  const res =
    await examinationSessionStudentSubjectRepository.findActiveMappedExamScheduleIdsForStudents(
      examinationSessionId,
      [studentId],
      { transaction },
    );
  const set = res.scheduleIdsByStudentId.get(Number(studentId));
  return {
    hasMappings: res.hasSessionMappings,
    scheduleIds: set ? Array.from(set) : [],
  };
}

export async function getMappedScheduleIdsByStudentsInSession(
  examinationSessionId,
  studentIds = [],
  transaction = null,
) {
  const res =
    await examinationSessionStudentSubjectRepository.findActiveMappedExamScheduleIdsForStudents(
      examinationSessionId,
      studentIds,
      { transaction },
    );
  return {
    hasMappings: res.hasSessionMappings,
    scheduleIdsByStudentId: res.scheduleIdsByStudentId,
  };
}

export async function getSchedulesByIdsWithSubjects(
  examScheduleIds = [],
  options = {},
) {
  return examinationSessionStudentSubjectRepository.findSchedulesByIdsWithSubjects(
    examScheduleIds,
    options,
  );
}
