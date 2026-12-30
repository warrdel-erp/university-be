export const region = ["Othan than Rajasthan", "Rajasthan"];

export const additionalCategory = ["OBC(Creamy layer)", "OBC(Non-Creamy layer)"];

export const religion = ["Bodh", "Christian", "Hindu", "Jain", "Muslim", "Sikh"];

export const caste = [
  "DEC ST EMPL WARD",
  "General",
  "GENERAL(MINORITY)",
  "Jain Minority",
  "Mart/Ex-Serviceman Ward",
  "minor",
  "Muslim",
  "Muslim Minority",
  "OBC",
  "Other",
  "Physical Handicap",
  "SC",
  "ST",
  "Widow",
];

export const feePlan = ["B.ARCH 2018-2023(2018-2019)", "HOSTEL FEE 2018-2023(2018-2019)"];

export const feeCategory = ["General", "LEET", "Reap"];

export const feeSession = [
  "2000-2001",
  "2001-2002",
  "2002-2003",
  "2003-2004",
  "2004-2005",
  "2005-2006",
  "2006-2007",
  "2007-2008",
  "2008-2009",
  "2009-2010",
  "2010-2011",
  "2011-2012",
  "2012-2013",
  "2013-2014",
  "2014-2015",
  "2015-2016",
  "2016-2017",
  "2017-2018",
  "2018-2019",
  "2019-2020",
];

export const specializationMinor = ["ID", "UD"];

export const courseMedium = ["ENG"];

export const specialization = ["ID", "UD"];

export const studentHouseId = ["ADR", "APK", "CC", "LB"];

export const consultant = [
  "GLOBAL COMPUTECH Jaipur",
  "PN ASSOCIATES",
  "R K. ENGINEERING WORKS",
  "PAL ASSOCIATES",
  "FALGUNI ENTERPRISES",
  "ALLIED SALES AGENCIES",
  "B.M. INFOTRADE PVT. LTD.",
  "O.R. AGENCY",
  "FRONTLINE SOLUTIONS",
  "O.B.M. ELECTRONICS & TECHNOLOGY LTD.",
  "AMAZON",
  "LG ELECTRONICS INDIA PVT. LTD",
  "SKYMECH ENGINEERS PVT. LTD.",
  "AGAON ELECTRONICS",
  "R.K. JOINERY (PVT) LTD",
];

export const gender = ["Male", "Female", "Transgender", "Other"];

export const bloodGroup = ["A(-)", "A(+)", "AB(-)", "AB(+)", "B(-)", "B(+)", "O(-)", "O(+)"];

export const formSession = [
  "2000-2001",
  "2001-2002",
  "2002-2003",
  "2003-2004",
  "2004-2005",
  "2005-2006",
  "2006-2007",
  "2007-2008",
  "2008-2009",
  "2009-2010",
  "2010-2011",
  "2011-2012",
  "2012-2013",
  "2013-2014",
  "2014-2015",
  "2015-2016",
  "2016-2017",
  "2017-2018",
  "2018-2019",
  "2019-2020",
  "2020-2021",
  "2021-2022",
  "2022-2023",
  "2023-2024",
  "2024-2025",
  "2025-2026",
  "2026-2027",
  "2027-2028",
  "2028-2029",
  "2029-2030",
];

export const documentStatus = ["Pending Documents", "Complete Documents"];

export const DOCUMENT_STATUS = {
  PENDING: "Pending Documents",
  COMPLETE: "Complete Documents",
};

export const counselor = ["Brijesh", "Shahi Prakash"];

export const registerClass = [
  "B.ARCH SEM 1A",
  "B.ARCH SEM 1B",
  "B.ARCH SEM 1C",
  "B.ARCH SEM 2A",
  "B.ARCH SEM 2B",
  "B.ARCH SEM 2C",
];

export const courseOpted = ["B.Arch.", "B.Des.", "CE", "CSE", "ECE", "EEE", "IT", "M.Arch.", "ME"];

export const curricularActivity = ["ABC", "DEF", "GEF", "HIJ"];

export const istExam = ["Delhi", "Gurugram"];

export const iindExam = ["Noida", "Jaipur"];

export const studentAdmissionStatus = ["Migrate Student", "Bridge Student", "New Admission"];

export const nationality = ["Indian"];

export const shift = ["Morning", "Evening", "AfterNoon"];

export const country = ["INDIA", "USA"];

export const state = ["RAJASTHAN", "HARYANA", "Punjab"];

export const city = ["JAIPUR", "KOTA", "KOTPUTLI", "REWARI", "GURUGRAM"];

/** Matches students.student_status ENUM (see extend-student-status-enum migrations) */
export const STUDENT_STATUS_OPTIONS = [
  { label: "Cancel Student", value: "Cancel Student" },
  { label: "Left Student", value: "Left Student" },
  { label: "Long Absent", value: "Long Absent" },
  { label: "Non Attendant", value: "Non Attendant" },
  { label: "Active", value: "active" },
  { label: "Deactive", value: "deactive" },
  { label: "Transferred", value: "transferred" },
  { label: "Graduated", value: "graduated" },
  { label: "Under Deactive", value: "under_deactive" },
];

export const STUDENT_ACTIVE_STATUS = "active";
export const STUDENT_DEACTIVE_INTERMEDIATE_STATUS = "under_deactive";
export const STUDENT_DEACTIVE_FINAL_STATUS = "deactive";

/** True when studentStatus is active or unset (legacy null). */
export function isStudentStatusActive(studentStatus) {
  return studentStatus == null || studentStatus === STUDENT_ACTIVE_STATUS;
}

/** Sequelize WHERE clause matching active ('active' or legacy NULL) students. */
export function buildActiveStudentStatusWhere(Op) {
  return {
    [Op.or]: [
      { studentStatus: STUDENT_ACTIVE_STATUS },
      { studentStatus: null },
    ],
  };
}

/** Returns a consistent HTTP error message when blocking operations for non-active students. */
export function formatInactiveStudentBlockMessage(studentStatus, actionLabel = "perform action") {
  if (studentStatus === STUDENT_DEACTIVE_INTERMEDIATE_STATUS) {
    return `Cannot ${actionLabel}: student deactivation is in progress ('under_deactive')`;
  }
  return `Cannot ${actionLabel}: student is inactive (status: '${studentStatus}')`;
}

export const STUDENT_STATUS_VALUES = STUDENT_STATUS_OPTIONS.map((o) => o.value);

export const STUDENT_CANCELLATION_STATUSES = [
  "Cancel Student",
  "Left Student",
  "Long Absent",
  "Non Attendant",
  "active",
  "deactive",
  "transferred",
  "graduated",
  "under_deactive",
];

export const studentStatus = STUDENT_STATUS_VALUES;

export const admissionCategory = ["11A", "11B", "11C"];

export const appointmentType = ["Permanent", "Regular", "Regular(Tenure)", "Temporary", "Visiting"];

export const employeeGroup = ["ADMINISTRAATION", "NON-TEACHING", "TEACHING"];

export const salutation = ["Mr", "Ms", "Mrs"];

export const maritalStatus = ["Single", "Married", "Widowed", "Divorced"];

export const jobStatus = ["Current"];

export const experienceType = ["ACADEMIC", "FUEL(DIESEL)", "PETROL", "PROFESSIONAL"];

export const achievementCategory = ["AA", "BB"];

export const Document = ["10th", "12th", "Graduation", "Post Graduation"];

export const nomineeRelation = ["Aunt", "Brother", "Father", "Mother", "Sister", "Uncle"];

export const itCategory = ["INCOME TAX"];

export const buildingTypes = ["Academics", "Residential"];

export const departmentTypes = ["Admin", "Academic"];

export const departmentPositionHeadStatuses = ["ACTIVE", "INACTIVE"];

export const governanceBodyCategories = [
  "Authority",
  "Board",
  "Committee",
  "Council",
  "Cell",
  "Task Force",
  "Working Group",
];

export const governanceBodyStatuses = ["Active", "Inactive", "Dissolved"];

export const SUBJECT_TYPES = [
  "Core",
  "Elective",
  "Open Elective",
  "Department Elective",
  "Foundation",
  "Skill Enhancement",
  "Ability Enhancement",
  "Value Added",
  "Internship",
  "Dissertation",
  "Audit",
];

export const SUBJECT_CATEGORIES = [
  "Theory",
  "Practical",
  "Lab",
  "Project",
  "Seminar",
  "Workshop",
];

export const questionStatus = ["Pending", "Approved", "Rejected"];

export const QUESTION_STATUS = {
  DRAFT: "Draft",
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const QUESTION_PAPER_STATUSES = [...questionStatus, QUESTION_STATUS.DRAFT];
export const questionTypes = {
  MCQ: "mcq",
  THEORY: "theory",
  THEORY_CHOICE: "theoryChoice",
};

export const feeTypeLedgerTypes = ["Account Receivable", "Account Payable"];

export const assetStatuses = ["ISSUED", "IN_STOCK", "MAINTANANCE"];

export const assetConditions = ["GOOD", "FAIR", "EXCELLENT", "BAD"];

export const assetInventoryStatuses = ["NOT_ASSIGNED", "ASSIGNED"];

export const amcContractTypes = [
  "COMPREHENSIVE_AMC",
  "NON_COMPREHENSIVE_AMC",
  "WARRANTY_AMC",
  "PREVENTIVE_MAINTENANCE",
  "ON_DEMAND_SERVICE",
];

export const amcSlaResponseHours = [2, 6, 12, 24, 48,72];

export const amcSlaResolutionHours = [6, 12, 24, 48, 72];

export const amcContractStatuses = ["ACTIVE", "NEAR_EXPIRY", "EXPIRED"];

export const amcContractApprovalStatuses = ["DRAFT", "PUBLISHED", "APPROVED"];

export const amcPaymentTerms = ["ANNUAL_UPFRONT", "QUARTERLY", "MONTHLY"];

export const amcServiceVisitFrequencies = ["MONTHLY", "QUARTERLY", "ANNUALLY"];

export const serviceTicketIssueTypes = ["HARDWARE", "SOFTWARE"];

export const serviceTicketPriorities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export const serviceTicketStatuses = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "ESCALATED",
  "RESOLVED",
  "CLOSED",
];
export const FEE_PLAN_PUBLISH_STATUS = {
  DRAFT: "draft",
  PUBLISHED: "published",
};

export const LOW_STOCK_THRESHOLD = 2;

export const ATTENDANCE_STATUS = [
  "Present",
  "Absent",
  "Medical Leave",
  "Duty Leave",
  "Sports Leave",
  "NCC Leave",
  "Approved Leave",
  "Holiday",
];

/** Statuses that count as present for attendance percentage / counts */
export const ATTENDANCE_PRESENT_STATUSES = [
  "Present",
  "Medical Leave",
  "Duty Leave",
  "Sports Leave",
  "NCC Leave",
  "Approved Leave",
];

/** Excluded from present/absent calculations */
export const ATTENDANCE_IGNORED_STATUSES = ["Holiday"];

/** Academic group formation enums */
export const ACADEMIC_GROUP_TYPES = ["teaching", "activity"];
export const ACADEMIC_GROUP_SELECTION_SCOPES = ["program_specific", "cross_program"];
export const ACADEMIC_GROUP_CONTEXT_TYPES = ["course", "activity", "none"];
export const ACADEMIC_GROUP_PUBLISH_STATUSES = ["draft", "published"];
export const CURRICULUM_PUBLISH_STATUSES = ["draft", "published"];
export const ACADEMIC_GROUP_USER_ROLES = [
  "primary_faculty",
  "co_faculty",
  "supervisor",
  "mentor",
  "external_faculty",
  "evaluator",
];

/** Assessment Category Constants */
export const ASSESSMENT_CATEGORIES = [
  "EXAMINATION",
  "CONTINUOUS_ASSESSMENT",
  "PRACTICAL_EVALUATION",
  "PROJECT_RESEARCH_EVALUATION",
  "PARTICIPATION_ENGAGEMENT",
];

export const EXAM_MANAGED_BY = ["FACULTY", "COE"];

export const ASSESSMENT_CATEGORY_DETAILS = {
  EXAMINATION: {
    category: "Examination",
    purpose: "Scheduled formal assessments",
    subCategories: ["Mid Term", "End Term", "Supplementary Exam"],
  },
  CONTINUOUS_ASSESSMENT: {
    category: "Continuous Assessment",
    purpose: "Ongoing academic evaluation",
    subCategories: ["Assignment", "Quiz", "Presentation", "Test"],
  },
  PRACTICAL_EVALUATION: {
    category: "Practical Evaluation",
    purpose: "Hands-on skill evaluation",
    subCategories: ["Lab", "Practical", "Studio Work", "Viva"],
  },
  PROJECT_RESEARCH_EVALUATION: {
    category: "Project & Research Evaluation",
    purpose: "Long-duration academic work",
    subCategories: ["Dissertation", "Thesis", "Capstone Project", "Internship"],
  },
  PARTICIPATION_ENGAGEMENT: {
    category: "Participation & Engagement",
    purpose: "Non-exam contribution",
    subCategories: ["Attendance", "Seminar Participation", "Classroom Activity"],
  },
};

export const ASSESSMENT_SUB_CATEGORIES = [
  "Mid Term",
  "End Term",
  "Supplementary Exam",
  "Assignment",
  "Quiz",
  "Presentation",
  "Test",
  "Lab",
  "Practical",
  "Studio Work",
  "Viva",
  "Dissertation",
  "Thesis",
  "Capstone Project",
  "Internship",
  "Attendance",
  "Seminar Participation",
  "Classroom Activity",
];

export const EVALUATION_PATTERNS = [
  "INTERNAL_EXTERNAL",
  "INTERNAL_ONLY",
  "EXTERNAL_ONLY",
];

export const MANDATORY_COMPONENTS = [
  "THEORY",
  "PRACTICAL",
  "VIVA",
  "PROJECT",
  "INTERNSHIP",
];

export const TIE_BREAKING_METHODS = [
  "HIGHER_CGPA",
  "HIGHER_SGPA",
  "HIGHER_INTERNAL_MARKS",
  "HIGHER_EXTERNAL_MARKS",
  "ALPHABETICAL",
  "RANDOM",
];

export const GRACE_APPLICABLE_TO = [
  "OVERALL",
  "EXTERNAL",
  "INTERNAL",
];

export const PROMOTION_METHODS = [
  "YEAR_WISE",
  "SEMESTER_WISE",
  "TERM_WISE",
];

export const IMPROVEMENT_MARKS_CONSIDERED = [
  "HIGHEST",
  "LATEST",
];

/** Examination session lifecycle */
export const EXAMINATION_SESSION_STATUS = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
};

export const EXAMINATION_SESSION_STATUSES = Object.values(EXAMINATION_SESSION_STATUS);

/** Stored eligibility statuses (examination_session_student.status) */
export const ELIGIBILITY_STATUS = {
  READY: "READY",
  REVIEW: "REVIEW",
  BLOCKED: "BLOCKED",
  APPROVED: "APPROVED",
};

export const ELIGIBILITY_STATUSES = Object.values(ELIGIBILITY_STATUS);

/** Frontend labels for eligibility status */
export const ELIGIBILITY_STATUS_LABEL = {
  READY: "Ready",
  REVIEW: "Review",
  BLOCKED: "Blocked",
  APPROVED: "Approved",
};

export const ELIGIBILITY_STATUS_LABELS = Object.values(ELIGIBILITY_STATUS_LABEL);

/** Hall ticket lifecycle labels */
export const HALL_TICKET_STATUS = {
  NOT_GENERATED: "Not Generated",
  GENERATED: "Generated",
  PUBLISHED: "Published",
  BLOCKED: "Blocked",
};

export const HALL_TICKET_STATUSES = Object.values(HALL_TICKET_STATUS);

/** Structured eligibility review reason codes */
export const ELIGIBILITY_REVIEW_REASON_CODE = {
  DOCUMENT_NOT_SUBMITTED: "DOCUMENT_NOT_SUBMITTED",
  DOCUMENT_VERIFICATION_PENDING: "DOCUMENT_VERIFICATION_PENDING",
  MISSING_PHOTOGRAPH: "MISSING_PHOTOGRAPH",
  REGISTRATION_PENDING: "REGISTRATION_PENDING",
  MISSING_ENROLLMENT_NUMBER: "MISSING_ENROLLMENT_NUMBER",
  MISSING_ROLL_NUMBER: "MISSING_ROLL_NUMBER",
  UNPAID_INVOICE: "UNPAID_INVOICE",
  ATTENDANCE_DATA_INCOMPLETE: "ATTENDANCE_DATA_INCOMPLETE",
  LOW_ATTENDANCE: "LOW_ATTENDANCE",
};

/** API filter keys for reviewFilterStudents */
export const HALL_TICKET_REVIEW_FILTER = {
  REGISTRATION_PENDING: "REGISTRATION_PENDING",
  PHOTOGRAPH_PENDING: "PHOTOGRAPH_PENDING",
  INVOICE_PENDING: "INVOICE_PENDING",
  ATTENDANCE_PENDING: "ATTENDANCE_PENDING",
};

export const HALL_TICKET_REVIEW_FILTERS = Object.values(HALL_TICKET_REVIEW_FILTER);

/** LIKE patterns used to match stored reviewReason text for review filters */
export const HALL_TICKET_REVIEW_REASON_LIKE_PATTERNS = {
  REGISTRATION_PENDING: ["document", "registration", "incomplete", "enrollment", "roll"],
  PHOTOGRAPH_PENDING: ["photograph", "photo"],
  INVOICE_PENDING: ["invoice", "unpaid", "fee", "payment"],
  ATTENDANCE_PENDING: ["attendance"],
};

/** Student list query purposes for hall-ticket repository */
export const HALL_TICKET_STUDENT_QUERY_PURPOSE = {
  LIST: "list",
  SUMMARY: "summary",
  REVIEW_FILTER: "reviewFilter",
  REVIEW_DETAIL: "reviewDetail",
  ELIGIBILITY_SYNC: "eligibilitySync",
};

/** Exam schedule / slot planning filter flags */
export const EXAM_SCHEDULE_FILTER_STATUS = {
  ALL: "all",
  NEEDS_SCHEDULING: "needsScheduling",
  ROOM_PENDING: "roomPending",
  READY: "ready",
  PUBLISHED: "published",
};

export const EXAM_SCHEDULE_FILTER_STATUSES = Object.values(EXAM_SCHEDULE_FILTER_STATUS);

/** Stored exam schedule lifecycle status (exam_schedule.scheduled_status) */
export const EXAM_SCHEDULE_STATUS = {
  UNSCHEDULED: "unscheduled",
  SCHEDULED: "scheduled",
  START: "start",
  END: "end",
  CANCEL: "cancel",
};

export const EXAM_SCHEDULE_STATUSES = Object.values(EXAM_SCHEDULE_STATUS);

/** Active (date/slot assigned) exam schedule statuses */
export const EXAM_SCHEDULE_ACTIVE_STATUSES = [
  EXAM_SCHEDULE_STATUS.SCHEDULED,
  EXAM_SCHEDULE_STATUS.START,
  EXAM_SCHEDULE_STATUS.END,
];

/** Excluded from operational scheduled views, counts, and slot/room conflicts */
export const EXAM_SCHEDULE_INACTIVE_STATUSES = [
  EXAM_SCHEDULE_STATUS.UNSCHEDULED,
  EXAM_SCHEDULE_STATUS.CANCEL,
];

/** Invigilator assignment statuses */
export const INVIGILATOR_ASSIGNMENT_STATUS = {
  PENDING: "PENDING",
  ACCEPTED: "ACCEPTED",
  DECLINED: "DECLINED",
  CANCELLED: "CANCELLED",
};

export const INVIGILATOR_ASSIGNMENT_INACTIVE_STATUSES = [
  INVIGILATOR_ASSIGNMENT_STATUS.CANCELLED,
  INVIGILATOR_ASSIGNMENT_STATUS.DECLINED,
];

/** Room-level invigilator readiness for shared rooms */
export const INVIGILATOR_ROOM_STATUS = {
  PENDING: "PENDING",
  PARTIAL: "PARTIAL",
  READY: "READY",
};

/** Examination execution type enums */
export const EXECUTION_TYPE = {
  WRITTEN_EXAMINATION: "Written Examination",
  PRACTICAL_EXAMINATION: "Practical Examination",
  VIVA_ORAL_EXAMINATION: "Viva / Oral Examination",
  JURY_REVIEW_EXAMINATION: "Jury / Review Examination",
  ATTENDANCE_SCORE: "Attendance Score",
  MANUAL_SCORE_ENTRY: "Manual Score Entry",
  EXTERNAL_SCORE_ENTRY: "External Score Entry",
};

export const EXECUTION_TYPES = Object.values(EXECUTION_TYPE);

/** Examination execution profile enums */
export const EXECUTION_PROFILE = {
  // Written Examination
  THEORY_PAPERS: "theory papers",
  MID_TERM: "mid-term",
  END_TERM: "end-term",
  WRITTEN_TESTS: "written tests",

  // Practical Examination
  LAB_EXAMS: "lab exams",
  WORKSHOP_EXAMS: "workshop exams",
  EXTERNAL_PRACTICALS: "external practicals",

  // Viva / Oral Examination
  VIVA_VOCE: "viva voce",
  ORAL_EXAMS: "oral exams",
  DEFENCE: "defence",

  // Jury / Review Examination
  DESIGN_JURY: "design jury",
  STUDIO_JURY: "studio jury",
  PROJECT_REVIEW: "project review",
  EXTERNAL_JURY: "external jury",

  // Attendance Score
  ATTENDANCE_SCORE: "Attendance Score",

  // Manual Score Entry
  MANUAL_SCORE_ENTRY: "Manual Score Entry",

  // External Score Entry
  EXTERNAL_SCORE_ENTRY: "External Score Entry",
};

export const EXECUTION_PROFILES = Object.values(EXECUTION_PROFILE);

/** Map of executionType to its corresponding valid executionProfiles */
export const EXECUTION_TYPE_PROFILES_MAP = {
  [EXECUTION_TYPE.WRITTEN_EXAMINATION]: [
    EXECUTION_PROFILE.THEORY_PAPERS,
    EXECUTION_PROFILE.MID_TERM,
    EXECUTION_PROFILE.END_TERM,
    EXECUTION_PROFILE.WRITTEN_TESTS,
  ],
  [EXECUTION_TYPE.PRACTICAL_EXAMINATION]: [
    EXECUTION_PROFILE.LAB_EXAMS,
    EXECUTION_PROFILE.WORKSHOP_EXAMS,
    EXECUTION_PROFILE.EXTERNAL_PRACTICALS,
  ],
  [EXECUTION_TYPE.VIVA_ORAL_EXAMINATION]: [
    EXECUTION_PROFILE.VIVA_VOCE,
    EXECUTION_PROFILE.ORAL_EXAMS,
    EXECUTION_PROFILE.DEFENCE,
  ],
  [EXECUTION_TYPE.JURY_REVIEW_EXAMINATION]: [
    EXECUTION_PROFILE.DESIGN_JURY,
    EXECUTION_PROFILE.STUDIO_JURY,
    EXECUTION_PROFILE.PROJECT_REVIEW,
    EXECUTION_PROFILE.EXTERNAL_JURY,
  ],
  [EXECUTION_TYPE.ATTENDANCE_SCORE]: [
    EXECUTION_PROFILE.ATTENDANCE_SCORE,
  ],
  [EXECUTION_TYPE.MANUAL_SCORE_ENTRY]: [
    EXECUTION_PROFILE.MANUAL_SCORE_ENTRY,
  ],
  [EXECUTION_TYPE.EXTERNAL_SCORE_ENTRY]: [
    EXECUTION_PROFILE.EXTERNAL_SCORE_ENTRY,
  ],
};

export const STUDENT_DEACTIVE_REFERENCE_DATE_TYPES = [
  "LAST_ATTENDANCE_DATE",
  "EXPECTED_RETURN_DATE",
  "REVIEW_DATE",
  "DATE_OF_DEATH",
];

export const STUDENT_DEACTIVE_REQUEST_STATUSES = [
  "PENDING",
  "RETURNED",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
];

export const STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS = [
  "LIBRARY",
  "FINANCE",
];

export const STUDENT_DEACTIVE_APPROVAL_STATUSES = [
  "PENDING",
  "IN_PROGRESS",
  "ON_HOLD",
  "BLOCKED",
  "APPROVED",
  "REJECTED",
];

export const LIBRARY_RETURN_CONDITIONS = [
  "GOOD",
  "DAMAGED",
  "LOST",
];

export const STUDENT_PENALTY_TYPES = [
  "Damaged book",
  "Lost book",
  "Overdue fine",
  "Damage to library property",
  "Other",
];

export const STUDENT_PENALTY_BOOK_REQUIRED_TYPES = [
  "Damaged book",
  "Lost book",
  "Overdue fine",
];

export const STUDENT_PENALTY_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
];

export const FINANCE_SETTLEMENT_OUTCOMES = [
  "RECOVERABLE",
  "REFUNDABLE",
  "NIL",
];

export const FINANCE_EXECUTION_STATUSES = [
  "PROVISIONAL",
  "NIL_SETTLEMENT",
  "PAYMENT_RECEIVED",
  "REFUND_PENDING",
  "REFUND_PAID",
];


