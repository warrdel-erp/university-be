export const PERMISSIONS = {
    DASHBOARD: {
        value: "DASHBOARD",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
    },
    MASTER_SECTION: {
        value: "MASTER_SECTION",
        possibleScopes: ["UNIVERSITY","CAMPUS"],
    },
    COURSES: {
        value: "COURSES",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    COURSE_SESSIONS: {
        value: "COURSE_SESSIONS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ACADEMIC_YEAR: {
        value: "ACADEMIC_YEAR",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    CODE_MASTER: {
        value: "CODE_MASTER",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    SESSION_SETUP: {
        value: "SESSION_SETUP",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ADMIN_PROFILE: {
        value: "ADMIN_PROFILE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ROLES_ACCESS_CONTROL: {
        value: "ROLES_ACCESS_CONTROL",
        possibleScopes: ["UNIVERSITY"],
    },
    USER_MANAGEMENT: {
        value: "USER_MANAGEMENT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ORGANOGARAM: {
        value: "ORGANOGARAM",
        resource: "organogram",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ADD_ROLE: {
        value: "ADD_ROLE",
        possibleScopes: ["UNIVERSITY"],
    },
    ADD_PERMISSION: {
        value: "ADD_PERMISSION",
        possibleScopes: ["UNIVERSITY"],
    },
    HEAD_OF_THE_INSTITUTION: {
        value: "HEAD_OF_THE_INSTITUTION",
        resource: "head",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    DEPARTMENT: {
        value: "DEPARTMENT",
        resource: "department",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    STAFF_PROFILES: {
        value: "STAFF_PROFILES",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    DESIGNATIONS: {
        value: "DESIGNATIONS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    JOB_TYPE_SETTING: {
        value: "JOB_TYPE_SETTING",
        resource: "jobTypeSetting",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    OTHERS_SETTING: {
        value: "OTHERS_SETTING",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CLASS_SETUP: {
        value: "CLASS_SETUP",
        resource: "classSetup",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    SUBJECTS: {
        value: "SUBJECTS",
        resource: "subject",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    SEMESTER_SUBJECT_MAPPING: {
        value: "SEMESTER_SUBJECT_MAPPING",
        resource: "semesterSubjectMapping",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    SYLLABUS: {
        value: "SYLLABUS",
        resource: "syllabus",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    TEACHER_MAPPED_CLASSES: {
        value: "TEACHER_MAPPED_CLASSES",
        resource: "teacherMappedClasses",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    TEACHER_MAPPED_SUBJECTS: {
        value: "TEACHER_MAPPED_SUBJECTS",
        resource: "teacherMappedSubjects",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CLASS_RECORDS: {
        value: "CLASS_RECORDS",
        resource: "classRecords",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    PROGRAM_OUTCOME: {
        value: "PROGRAM_OUTCOME",
        resource: "programOutcome",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    COURSE_OUTCOME: {
        value: "COURSE_OUTCOME",
        resource: "courseOutcome",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    GRADING_SETUP: {
        value: "GRADING_SETUP",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CREDITS: {
        value: "CREDITS",
        resource: "credit",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    EXAM_TYPES: {
        value: "EXAM_TYPES",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ASSIGN_WEIGHTAGE: {
        value: "ASSIGN_WEIGHTAGE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    RULES_SETUP: {
        value: "RULES_SETUP",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    EXAM_CONTROL_CENTER: {
        value: "EXAM_CONTROL_CENTER",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ASSESSMENT_TYPES: {
        value: "ASSESSMENT_TYPES",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ACADEMIC_REGULATIONS: {
        value: "ACADEMIC_REGULATIONS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ASSESSMENT_PLANS: {
        value: "ASSESSMENT_PLANS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    GRADE_ENGINE: {
        value: "GRADE_ENGINE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    EXAM_TIME_TABLE_CREATE: {
        value: "EXAM_TIME_TABLE_CREATE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    INTERNAL_ASSESSMENT: {
        value: "INTERNAL_ASSESSMENT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    EXAM_ROOM_ALLOCATE: {
        value: "EXAM_ROOM_ALLOCATE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    EXAM_ATTENDANCE: {
        value: "EXAM_ATTENDANCE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    EVALUATION: {
        value: "EVALUATION",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    MARK_REGISTER: {
        value: "MARK_REGISTER",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    TRANSCRIPT: {
        value: "TRANSCRIPT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    LESSON_LIST: {
        value: "LESSON_LIST",
        resource: "lessonList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    LESSON_PLAN_BUILDER: {
        value: "LESSON_PLAN_BUILDER",
        resource: "lessonPlanBuilder",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    TOPIC_OVERVIEW: {
        value: "TOPIC_OVERVIEW",
        resource: "topicOverview",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    LESSON_PLAN_OVERVIEW: {
        value: "LESSON_PLAN_OVERVIEW",
        resource: "lessonPlanOverview",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    STUDY_MATERIAL: {
        value: "STUDY_MATERIAL",
        resource: "studyMaterial",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    UPLOAD_STUDY_MATERIAL: {
        value: "UPLOAD_STUDY_MATERIAL",
        resource: "uploadStudyMaterial",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    TIME_TABLE_SETUP: {
        value: "TIME_TABLE_SETUP",
        resource: "timeTableSetup",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CREATE_TIME_TABLE: {
        value: "CREATE_TIME_TABLE",
        resource: "createTimeTable",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CLASS_ROUTINE: {
        value: "CLASS_ROUTINE",
        resource: "classRoutine",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    FACULTY_LOAD: {
        value: "FACULTY_LOAD",
        resource: "facultyLoad",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    MY_CLASSES: {
        value: "MY_CLASSES",
        resource: "myClasses",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    ATTENDANCE_LIST: {
        value: "ATTENDANCE_LIST",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
    },
    ADD_STUDENT: {
        value: "ADD_STUDENT",
        resource: "addStudent",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    STUDENT_LIST: {
        value: "STUDENT_LIST",
        resource: "studentList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    MISSING_ENROLLMENTS: {
        value: "MISSING_ENROLLMENTS",
        resource: "missingEnrollments",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    MISSING_FEE_PLAN: {
        value: "MISSING_FEE_PLAN",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    STUDENT_PROMOTE: {
        value: "STUDENT_PROMOTE",
        resource: "studentPromote",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    STATUS_CHANGE_REQUESTS: {
        value: "STATUS_CHANGE_REQUESTS",
        resource: "statusChangeRequests",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
        dependentOn: ["STUDENT_LIST"],
    },
    INCIDENT_LIST: {
        value: "INCIDENT_LIST",
        resource: "incidentList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    STUDENT_WISE_LIST: {
        value: "STUDENT_WISE_LIST",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    REPORT: {
        value: "REPORT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    FEES_TYPE: {
        value: "FEES_TYPE",
        resource: "feesType",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    FEES_PLAN: {
        value: "FEES_PLAN",
        resource: "feesPlan",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    HR_MASTER: {
        value: "HR_MASTER",
        resource: "hrMaster",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    STAFF_DIRECTORY: {
        value: "STAFF_DIRECTORY",
        resource: "staffDirectory",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    TEACHER_EVALUATION: {
        value: "TEACHER_EVALUATION",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    APPLY_LEAVE: {
        value: "APPLY_LEAVE",
        resource: "applyLeave",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    APPROVE_LEAVE_REQUEST: {
        value: "APPROVE_LEAVE_REQUEST",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    PENDING_LEAVE_REQUEST: {
        value: "PENDING_LEAVE_REQUEST",
        resource: "pendingLeaveRequest",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    LEAVE_POLICY: {
        value: "LEAVE_POLICY",
        resource: "leavePolicy",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ATTENDANCE: {
        value: "ATTENDANCE",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
    },
    SCHEDULE: {
        value: "SCHEDULE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    SHIFT: {
        value: "SHIFT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    OVERVIEW: {
        value: "OVERVIEW",
        resource: "overview",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    MANAGE_ACTIVE_JOBS: {
        value: "MANAGE_ACTIVE_JOBS",
        resource: "manageActiveJobs",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CALENDAR_VIEW: {
        value: "CALENDAR_VIEW",
        parentPermission: 'CALENDAR',
    },
    BUILDINGS: {
        value: "BUILDINGS",
        resource: "buildings",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    FLOORS: {
        value: "FLOORS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ROOM: {
        value: "ROOM",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CREATE_LIBRARY: {
        value: "CREATE_LIBRARY",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CATALOGUE: {
        value: "CATALOGUE",
        resource: "catalogue",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    MEMBER_MANAGEMENT: {
        value: "MEMBER_MANAGEMENT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    BOOK_ISSUE: {
        value: "BOOK_ISSUE",
        resource: "bookIssue",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ISSUE_RETURN_BOOKS: {
        value: "ISSUE_RETURN_BOOKS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ROUTE: {
        value: "ROUTE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    VEHICLE: {
        value: "VEHICLE",
        resource: "vehicle",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ASSIGN_VEHICLE: {
        value: "ASSIGN_VEHICLE",
        resource: "assignVehicle",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    DORMITORY_TYPES: {
        value: "DORMITORY_TYPES",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    DORMITORY_ROOMS: {
        value: "DORMITORY_ROOMS",
        resource: "dormitoryRooms",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ASSIGN_DORMITORY: {
        value: "ASSIGN_DORMITORY",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    NOTICE_BOARD: {
        value: "NOTICE_BOARD",
        resource: "noticeBoard",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CALENDAR: {
        value: "CALENDAR",
        resource: "calendar",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CONTENT_TYPE: {
        value: "CONTENT_TYPE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CONTENT_LIST: {
        value: "CONTENT_LIST",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    SHARED_CONTENT_LIST: {
        value: "SHARED_CONTENT_LIST",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    VIDEO_LIST: {
        value: "VIDEO_LIST",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    HOMEWORK: {
        value: "HOMEWORK",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
    },
    ID_CARD: {
        value: "ID_CARD",
        resource: "idCard",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    CERTIFICATE: {
        value: "CERTIFICATE",
        resource: "certificateList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    PAYROLL_BULK_PRINT: {
        value: "PAYROLL_BULK_PRINT",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CALENDAR_VIEW_JOBS: {
        value: "CALENDAR_VIEW_JOBS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CERTIFICATE_LIST: {
        value: "CERTIFICATE_LIST",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    CLASS_ROOM: {
        value: "CLASS_ROOM",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
    },
    DORMITORY_ASSIGNMENT: {
        value: "DORMITORY_ASSIGNMENT",
        resource: "dormitoryAssignment",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    DORMITORY_ROOM_TYPE: {
        value: "DORMITORY_ROOM_TYPE",
        resource: "dormitoryRoomType",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    EMPLOYEE_ATTENDANCE: {
        value: "EMPLOYEE_ATTENDANCE",
        resource: "employeeAttendance",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    LIBRARY_CREATION: {
        value: "LIBRARY_CREATION",
        resource: "libraryCreation",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    MISSING_STUDENT_FEE_PLAN: {
        value: "MISSING_STUDENT_FEE_PLAN",
        resource: "missingStudentFeePlan",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    RETURN_BOOK: {
        value: "RETURN_BOOK",
        resource: "returnBook",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    SCHEDULE_LIST: {
        value: "SCHEDULE_LIST",
        resource: "scheduleList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    SHIFT_LIST: {
        value: "SHIFT_LIST",
        resource: "shiftList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    STUDENT_WISE_INCIDENT_LIST: {
        value: "STUDENT_WISE_INCIDENT_LIST",
        resource: "studentWiseIncidentList",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    TRANSPORT_ROUTE: {
        value: "TRANSPORT_ROUTE",
        resource: "transportRoute",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    BY_PASS: {
        value: "BY_PASS",
        possibleScopes: ["UNIVERSITY"],
    },
    DASHBOARD_SIDEBAR: {
        value: "DASHBOARD_SIDEBAR",
        parentPermission: 'DASHBOARD',
    },
    DASHBOARD_EXPORT: {
        value: "DASHBOARD_EXPORT",
        parentPermission: 'DASHBOARD',
    },
    DASHBOARD_PRINT: {
        value: "DASHBOARD_PRINT",
        parentPermission: 'DASHBOARD',
    },
    MASTER_SECTION_SIDEBAR: {
        value: "MASTER_SECTION_SIDEBAR",
        parentPermission: 'MASTER_SECTION',
    },
    MASTER_SECTION_ADD: {
        value: "MASTER_SECTION_ADD",
        parentPermission: 'MASTER_SECTION',
    },
    MASTER_SECTION_EDIT: {
        value: "MASTER_SECTION_EDIT",
        parentPermission: 'MASTER_SECTION',
    },
    MASTER_SECTION_DELETE: {
        value: "MASTER_SECTION_DELETE",
        parentPermission: 'MASTER_SECTION',
    },
    COURSES_SIDEBAR: {
        value: "COURSES_SIDEBAR",
        parentPermission: 'COURSES',
    },
    COURSES_ADD: {
        value: "COURSES_ADD",
        parentPermission: 'COURSES',
    },
    COURSES_EDIT: {
        value: "COURSES_EDIT",
        parentPermission: 'COURSES',
    },
    COURSES_DELETE: {
        value: "COURSES_DELETE",
        parentPermission: 'COURSES',
    },
    COURSES_CHANGE_STATUS: {
        value: "COURSES_CHANGE_STATUS",
        parentPermission: 'COURSES',
    },
    ACADEMIC_YEAR_SIDEBAR: {
        value: "ACADEMIC_YEAR_SIDEBAR",
        parentPermission: 'ACADEMIC_YEAR',
    },
    ACADEMIC_YEAR_ACTIVATE_SIBLING: {
        value: "ACADEMIC_YEAR_ACTIVATE_SIBLING",
        parentPermission: 'ACADEMIC_YEAR',
    },
    CODE_MASTER_SIDEBAR: {
        value: "CODE_MASTER_SIDEBAR",
        parentPermission: 'CODE_MASTER',
    },
    CODE_MASTER_ADD: {
        value: "CODE_MASTER_ADD",
        parentPermission: 'CODE_MASTER',
    },
    CODE_MASTER_EDIT: {
        value: "CODE_MASTER_EDIT",
        parentPermission: 'CODE_MASTER',
    },
    CODE_MASTER_DELETE: {
        value: "CODE_MASTER_DELETE",
        parentPermission: 'CODE_MASTER',
    },
    SESSION_SETUP_SIDEBAR: {
        value: "SESSION_SETUP_SIDEBAR",
        parentPermission: 'SESSION_SETUP',
    },
    SESSION_SETUP_ADD: {
        value: "SESSION_SETUP_ADD",
        parentPermission: 'SESSION_SETUP',
    },
    SESSION_SETUP_EDIT: {
        value: "SESSION_SETUP_EDIT",
        parentPermission: 'SESSION_SETUP',
    },
    SESSION_SETUP_DELETE: {
        value: "SESSION_SETUP_DELETE",
        parentPermission: 'SESSION_SETUP',
    },
    DEPARTMENT_SIDEBAR: {
        value: "DEPARTMENT_SIDEBAR",
        parentPermission: 'DEPARTMENT',
        dependentOn: ["DEPARTMENT_ADD", "DEPARTMENT_EDIT", "DEPARTMENT_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    DEPARTMENT_ADD: {
        value: "DEPARTMENT_ADD",
        parentPermission: 'DEPARTMENT',
    },
    DEPARTMENT_EDIT: {
        value: "DEPARTMENT_EDIT",
        parentPermission: 'DEPARTMENT',
    },
    DEPARTMENT_DELETE: {
        value: "DEPARTMENT_DELETE",
        parentPermission: 'DEPARTMENT',
    },
    ORGANOGARAM_SIDEBAR: {
        value: "ORGANOGARAM_SIDEBAR",
        parentPermission: 'ORGANOGARAM',
    },
    ORGANOGARAM_ADD: {
        value: "ORGANOGARAM_ADD",
        parentPermission: 'ORGANOGARAM',
    },
    ORGANOGARAM_EDIT: {
        value: "ORGANOGARAM_EDIT",
        parentPermission: 'ORGANOGARAM',
    },
    ORGANOGARAM_DELETE: {
        value: "ORGANOGARAM_DELETE",
        parentPermission: 'ORGANOGARAM',
    },
    HEAD_OF_THE_INSTITUTION_SIDEBAR: {
        value: "HEAD_OF_THE_INSTITUTION_SIDEBAR",
        parentPermission: 'HEAD_OF_THE_INSTITUTION',
    },
    HEAD_OF_THE_INSTITUTION_ADD: {
        value: "HEAD_OF_THE_INSTITUTION_ADD",
        parentPermission: 'HEAD_OF_THE_INSTITUTION',
    },
    HEAD_OF_THE_INSTITUTION_EDIT: {
        value: "HEAD_OF_THE_INSTITUTION_EDIT",
        parentPermission: 'HEAD_OF_THE_INSTITUTION',
    },
    HEAD_OF_THE_INSTITUTION_DELETE: {
        value: "HEAD_OF_THE_INSTITUTION_DELETE",
        parentPermission: 'HEAD_OF_THE_INSTITUTION',
    },
    BY_PASS_SIDEBAR: {
        value: "BY_PASS_SIDEBAR",
        parentPermission: 'BY_PASS',
    },
    BY_PASS_ADD: {
        value: "BY_PASS_ADD",
        parentPermission: 'BY_PASS',
    },
    BY_PASS_EDIT: {
        value: "BY_PASS_EDIT",
        parentPermission: 'BY_PASS',
    },
    BY_PASS_DELETE: {
        value: "BY_PASS_DELETE",
        parentPermission: 'BY_PASS',
    },
    DESIGNATIONS_SIDEBAR: {
        value: "DESIGNATIONS_SIDEBAR",
        parentPermission: 'DESIGNATIONS',
    },
    DESIGNATIONS_ADD: {
        value: "DESIGNATIONS_ADD",
        parentPermission: 'DESIGNATIONS',
    },
    DESIGNATIONS_EDIT: {
        value: "DESIGNATIONS_EDIT",
        parentPermission: 'DESIGNATIONS',
    },
    DESIGNATIONS_DELETE: {
        value: "DESIGNATIONS_DELETE",
        parentPermission: 'DESIGNATIONS',
    },
    ROLES_ACCESS_CONTROL_SIDEBAR: {
        value: "ROLES_ACCESS_CONTROL_SIDEBAR",
        parentPermission: 'ROLES_ACCESS_CONTROL',
    },
    ROLES_ACCESS_CONTROL_ADD: {
        value: "ROLES_ACCESS_CONTROL_ADD",
        parentPermission: 'ROLES_ACCESS_CONTROL',
    },

    ROLES_ACCESS_CONTROL_ASSIGN: {
        value: "ROLES_ACCESS_CONTROL_ASSIGN",
        parentPermission: 'ROLES_ACCESS_CONTROL',
    },
    USER_MANAGEMENT_SIDEBAR: {
        value: "USER_MANAGEMENT_SIDEBAR",
        parentPermission: 'USER_MANAGEMENT',
    },
    USER_MANAGEMENT_RESET_PASSWORD: {
        value: "USER_MANAGEMENT_RESET_PASSWORD",
        parentPermission: 'USER_MANAGEMENT',
    },
    USER_MANAGEMENT_CHANGE_STATUS: {
        value: "USER_MANAGEMENT_CHANGE_STATUS",
        parentPermission: 'USER_MANAGEMENT',
    },
    USER_MANAGEMENT_ASSIGN: {
        value: "USER_MANAGEMENT_ASSIGN",
        parentPermission: 'USER_MANAGEMENT',
    },
    SUBJECTS_SIDEBAR: {
        value: "SUBJECTS_SIDEBAR",
        parentPermission: 'SUBJECTS',
    },
    SUBJECTS_ADD: {
        value: "SUBJECTS_ADD",
        parentPermission: 'SUBJECTS',
        dependentOn: ["COURSES"],
    },
    SUBJECTS_EDIT: {
        value: "SUBJECTS_EDIT",
        parentPermission: 'SUBJECTS',
        dependentOn: ["COURSES"],
    },
    SUBJECTS_DELETE: {
        value: "SUBJECTS_DELETE",
        parentPermission: 'SUBJECTS',
        dependentOn: ["COURSES"],
    },
    SUBJECTS_IMPORT: {
        value: "SUBJECTS_IMPORT",
        parentPermission: 'SUBJECTS',
        dependentOn: ["COURSES"],
    },
    CREDITS_SIDEBAR: {
        value: "CREDITS_SIDEBAR",
        parentPermission: 'CREDITS',
    },
    CREDITS_ASSIGN: {
        value: "CREDITS_ASSIGN",
        parentPermission: 'CREDITS',
    },
    SYLLABUS_SIDEBAR: {
        value: "SYLLABUS_SIDEBAR",
        parentPermission: 'SYLLABUS',
    },
    SYLLABUS_ADD: {
        value: "SYLLABUS_ADD",
        parentPermission: 'SYLLABUS',
        dependentOn: ["COURSES", "SUBJECTS"],
    },
    SYLLABUS_EDIT: {
        value: "SYLLABUS_EDIT",
        parentPermission: 'SYLLABUS',
        dependentOn: ["COURSES", "SUBJECTS"],
    },
    SYLLABUS_DELETE: {
        value: "SYLLABUS_DELETE",
        parentPermission: 'SYLLABUS',
        dependentOn: ["COURSES", "SUBJECTS"],
    },
    SEMESTER_SUBJECT_MAPPING_SIDEBAR: {
        value: "SEMESTER_SUBJECT_MAPPING_SIDEBAR",
        parentPermission: 'SEMESTER_SUBJECT_MAPPING',
    },
    SEMESTER_SUBJECT_MAPPING_ASSIGN: {
        value: "SEMESTER_SUBJECT_MAPPING_ASSIGN",
        parentPermission: 'SEMESTER_SUBJECT_MAPPING',
        dependentOn: ["COURSES", "SUBJECTS"],
    },
    PROGRAM_OUTCOME_SIDEBAR: {
        value: "PROGRAM_OUTCOME_SIDEBAR",
        parentPermission: 'PROGRAM_OUTCOME',
    },
    PROGRAM_OUTCOME_ADD: {
        value: "PROGRAM_OUTCOME_ADD",
        parentPermission: 'PROGRAM_OUTCOME',
    },
    PROGRAM_OUTCOME_EDIT: {
        value: "PROGRAM_OUTCOME_EDIT",
        parentPermission: 'PROGRAM_OUTCOME',
    },
    PROGRAM_OUTCOME_DELETE: {
        value: "PROGRAM_OUTCOME_DELETE",
        parentPermission: 'PROGRAM_OUTCOME',
    },
    COURSE_OUTCOME_SIDEBAR: {
        value: "COURSE_OUTCOME_SIDEBAR",
        parentPermission: 'COURSE_OUTCOME',
    },
    COURSE_OUTCOME_ADD: {
        value: "COURSE_OUTCOME_ADD",
        parentPermission: 'COURSE_OUTCOME',
    },
    CLASS_SETUP_SIDEBAR: {
        value: "CLASS_SETUP_SIDEBAR",
        parentPermission: 'CLASS_SETUP',
    },
    CLASS_SETUP_ADD: {
        value: "CLASS_SETUP_ADD",
        parentPermission: 'CLASS_SETUP',
        dependentOn: ["COURSES", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    CLASS_SETUP_EDIT: {
        value: "CLASS_SETUP_EDIT",
        parentPermission: 'CLASS_SETUP',
    },
    CLASS_SETUP_DELETE: {
        value: "CLASS_SETUP_DELETE",
        parentPermission: 'CLASS_SETUP',
    },
    ADD_MEMBER: {
        value: "ADD_MEMBER",
        resource: "addMember",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    ADD_MEMBER_SIDEBAR: {
        value: "ADD_MEMBER_SIDEBAR",
        parentPermission: 'ADD_MEMBER',
        dependentOn: ["ADD_MEMBER_ADD", "ADD_MEMBER_EDIT", "ADD_MEMBER_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ADD_MEMBER_ADD: {
        value: "ADD_MEMBER_ADD",
        parentPermission: 'ADD_MEMBER',
    },
    ADD_MEMBER_EDIT: {
        value: "ADD_MEMBER_EDIT",
        parentPermission: 'ADD_MEMBER',
    },
    ADD_MEMBER_DELETE: {
        value: "ADD_MEMBER_DELETE",
        parentPermission: 'ADD_MEMBER',
    },
    TEACHER_MAPPED_CLASSES_SIDEBAR: {
        value: "TEACHER_MAPPED_CLASSES_SIDEBAR",
        parentPermission: 'TEACHER_MAPPED_CLASSES',
    },
    TEACHER_MAPPED_CLASSES_ASSIGN: {
        value: "TEACHER_MAPPED_CLASSES_ASSIGN",
        parentPermission: 'TEACHER_MAPPED_CLASSES',
        dependentOn: ["COURSES", "STAFF_DIRECTORY"],
    },
    TEACHER_MAPPED_CLASSES_UNASSIGN: {
        value: "TEACHER_MAPPED_CLASSES_UNASSIGN",
        parentPermission: 'TEACHER_MAPPED_CLASSES',
    },
    TEACHER_MAPPED_SUBJECTS_SIDEBAR: {
        value: "TEACHER_MAPPED_SUBJECTS_SIDEBAR",
        parentPermission: 'TEACHER_MAPPED_SUBJECTS',
    },
    TEACHER_MAPPED_SUBJECTS_ASSIGN: {
        value: "TEACHER_MAPPED_SUBJECTS_ASSIGN",
        parentPermission: 'TEACHER_MAPPED_SUBJECTS',
        dependentOn: ["COURSES", "SUBJECTS", "STAFF_DIRECTORY"],
    },
    TEACHER_MAPPED_SUBJECTS_UNASSIGN: {
        value: "TEACHER_MAPPED_SUBJECTS_UNASSIGN",
        parentPermission: 'TEACHER_MAPPED_SUBJECTS',
    },
    CLASS_RECORDS_SIDEBAR: {
        value: "CLASS_RECORDS_SIDEBAR",
        parentPermission: 'CLASS_RECORDS',
    },
    TIME_TABLE_SETUP_SIDEBAR: {
        value: "TIME_TABLE_SETUP_SIDEBAR",
        parentPermission: 'TIME_TABLE_SETUP',
    },
    TIME_TABLE_SETUP_ADD: {
        value: "TIME_TABLE_SETUP_ADD",
        parentPermission: 'TIME_TABLE_SETUP',
        dependentOn: ["CLASS_SETUP", "SUBJECTS", "STAFF_DIRECTORY"],
    },
    TIME_TABLE_SETUP_EDIT: {
        value: "TIME_TABLE_SETUP_EDIT",
        parentPermission: 'TIME_TABLE_SETUP',
    },
    TIME_TABLE_SETUP_DELETE: {
        value: "TIME_TABLE_SETUP_DELETE",
        parentPermission: 'TIME_TABLE_SETUP',
    },
    CREATE_TIME_TABLE_SIDEBAR: {
        value: "CREATE_TIME_TABLE_SIDEBAR",
        parentPermission: 'CREATE_TIME_TABLE',
    },
    CREATE_TIME_TABLE_VIEW: {
        value: "CREATE_TIME_TABLE_VIEW",
        parentPermission: 'CREATE_TIME_TABLE',
    },
    CREATE_TIME_TABLE_CREATE_TIMETABLE: {
        value: "CREATE_TIME_TABLE_CREATE_TIMETABLE",
        parentPermission: 'CREATE_TIME_TABLE',
        dependentOn: ["CLASS_SETUP", "SUBJECTS", "STAFF_DIRECTORY", "ROOM"],
    },
    CREATE_TIME_TABLE_EDIT_ROUTINE: {
        value: "CREATE_TIME_TABLE_EDIT_ROUTINE",
        parentPermission: 'CREATE_TIME_TABLE',
    },
    CREATE_TIME_TABLE_DELETE_ROUTINE: {
        value: "CREATE_TIME_TABLE_DELETE_ROUTINE",
        parentPermission: 'CREATE_TIME_TABLE',
    },
    CLASS_ROUTINE_SIDEBAR: {
        value: "CLASS_ROUTINE_SIDEBAR",
        parentPermission: 'CLASS_ROUTINE',
    },
    FACULTY_LOAD_SIDEBAR: {
        value: "FACULTY_LOAD_SIDEBAR",
        parentPermission: 'FACULTY_LOAD',
    },
    FACULTY_LOAD_ADD: {
        value: "FACULTY_LOAD_ADD",
        parentPermission: 'FACULTY_LOAD',
        dependentOn: ["STAFF_DIRECTORY", "SUBJECTS", "COURSES"],
    },
    FACULTY_LOAD_EDIT: {
        value: "FACULTY_LOAD_EDIT",
        parentPermission: 'FACULTY_LOAD',
    },
    FACULTY_LOAD_DELETE: {
        value: "FACULTY_LOAD_DELETE",
        parentPermission: 'FACULTY_LOAD',
    },
    CLASSES_SIDEBAR: {
        value: "CLASSES_SIDEBAR",
        parentPermission: 'MY_CLASSES',
    },
    ATTENDANCE_LIST_SIDEBAR: {
        value: "ATTENDANCE_LIST_SIDEBAR",
        parentPermission: 'ATTENDANCE_LIST',
    },
    ATTENDANCE_LIST_EXPORT: {
        value: "ATTENDANCE_LIST_EXPORT",
        parentPermission: 'ATTENDANCE_LIST',
    },
    ATTENDANCE_LIST_PRINT: {
        value: "ATTENDANCE_LIST_PRINT",
        parentPermission: 'ATTENDANCE_LIST',
    },
    LESSON_LIST_SIDEBAR: {
        value: "LESSON_LIST_SIDEBAR",
        parentPermission: 'LESSON_LIST',
    },
    LESSON_LIST_ADD: {
        value: "LESSON_LIST_ADD",
        parentPermission: 'LESSON_LIST',
        dependentOn: ["SUBJECTS", "COURSES"],
    },
    LESSON_PLAN_BUILDER_SIDEBAR: {
        value: "LESSON_PLAN_BUILDER_SIDEBAR",
        parentPermission: 'LESSON_PLAN_BUILDER',
    },
    LESSON_PLAN_BUILDER_ADD: {
        value: "LESSON_PLAN_BUILDER_ADD",
        parentPermission: 'LESSON_PLAN_BUILDER',
        dependentOn: ["SUBJECTS", "COURSES"],
    },
    LESSON_PLAN_BUILDER_EDIT: {
        value: "LESSON_PLAN_BUILDER_EDIT",
        parentPermission: 'LESSON_PLAN_BUILDER',
        dependentOn: ["SUBJECTS", "COURSES"],
    },
    LESSON_PLAN_BUILDER_DELETE: {
        value: "LESSON_PLAN_BUILDER_DELETE",
        parentPermission: 'LESSON_PLAN_BUILDER',
    },
    TOPIC_OVERVIEW_SIDEBAR: {
        value: "TOPIC_OVERVIEW_SIDEBAR",
        parentPermission: 'TOPIC_OVERVIEW',
    },
    TOPIC_OVERVIEW_ADD: {
        value: "TOPIC_OVERVIEW_ADD",
        parentPermission: 'TOPIC_OVERVIEW',
        dependentOn: ["SUBJECTS", "COURSES"],
    },
    TOPIC_OVERVIEW_EDIT: {
        value: "TOPIC_OVERVIEW_EDIT",
        parentPermission: 'TOPIC_OVERVIEW',
    },
    TOPIC_OVERVIEW_DELETE: {
        value: "TOPIC_OVERVIEW_DELETE",
        parentPermission: 'TOPIC_OVERVIEW',
    },
    LESSON_PLAN_OVERVIEW_SIDEBAR: {
        value: "LESSON_PLAN_OVERVIEW_SIDEBAR",
        parentPermission: 'LESSON_PLAN_OVERVIEW',
    },
    LESSON_PLAN_OVERVIEW_EDIT: {
        value: "LESSON_PLAN_OVERVIEW_EDIT",
        parentPermission: 'LESSON_PLAN_OVERVIEW',
    },
    GRADING_SETUP_SIDEBAR: {
        value: "GRADING_SETUP_SIDEBAR",
        parentPermission: 'GRADING_SETUP',        dependentOn: ["GRADING_SETUP", "GRADING_SETUP_ADD", "GRADING_SETUP_EDIT", "GRADING_SETUP_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    GRADING_SETUP_ADD: {
        value: "GRADING_SETUP_ADD",
        parentPermission: 'GRADING_SETUP',
    },
    GRADING_SETUP_EDIT: {
        value: "GRADING_SETUP_EDIT",
        parentPermission: 'GRADING_SETUP',
    },
    GRADING_SETUP_DELETE: {
        value: "GRADING_SETUP_DELETE",
        parentPermission: 'GRADING_SETUP',
    },
    FEES_TYPE_SIDEBAR: {
        value: "FEES_TYPE_SIDEBAR",
        parentPermission: 'FEES_TYPE',
    },
    FEES_TYPE_ADD: {
        value: "FEES_TYPE_ADD",
        parentPermission: 'FEES_TYPE',
    },
    FEES_TYPE_EDIT: {
        value: "FEES_TYPE_EDIT",
        parentPermission: 'FEES_TYPE',
    },
    FEES_TYPE_DELETE: {
        value: "FEES_TYPE_DELETE",
        parentPermission: 'FEES_TYPE',
    },
    FEES_PLAN_SIDEBAR: {
        value: "FEES_PLAN_SIDEBAR",
        parentPermission: 'FEES_PLAN',
    },
    FEES_PLAN_ADD: {
        value: "FEES_PLAN_ADD",
        parentPermission: 'FEES_PLAN',
        dependentOn: ["FEES_TYPE", "ACADEMIC_YEAR"],
    },
    FEES_PLAN_EDIT: {
        value: "FEES_PLAN_EDIT",
        parentPermission: 'FEES_PLAN',
        dependentOn: ["FEES_TYPE", "ACADEMIC_YEAR"],
    },
    FEES_PLAN_DELETE: {
        value: "FEES_PLAN_DELETE",
        parentPermission: 'FEES_PLAN',
        dependentOn: ["FEES_TYPE", "ACADEMIC_YEAR"],
    },
    FEES_PLAN_PUBLISH: {
        value: "FEES_PLAN_PUBLISH",
        parentPermission: 'FEES_PLAN',
    },
    FEES_INVOICE: {
        value: "FEES_INVOICE",
        resource: "feesInvoice",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"],
        dependentOn: ["FEES_PLAN", "FEES_TYPE", "STUDENT_LIST"],
    },
    FEES_INVOICE_SIDEBAR: {
        value: "FEES_INVOICE_SIDEBAR",
        parentPermission: 'FEES_INVOICE',
    },
    FEES_INVOICE_ADD: {
        value: "FEES_INVOICE_ADD",
        parentPermission: 'FEES_INVOICE',
        dependentOn: ["FEES_PLAN", "FEES_TYPE", "STUDENT_LIST"],
    },
    STUDENT_FEE_PLANS: {
        value: "STUDENT_FEE_PLANS",
        resource: "studentFeePlans",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"],
        dependentOn: ["FEES_PLAN", "FEES_TYPE", "STUDENT_LIST"],
    },
    STUDENT_FEE_PLANS_SIDEBAR: {
        value: "STUDENT_FEE_PLANS_SIDEBAR",
        parentPermission: 'STUDENT_FEE_PLANS',
    },
    STUDENT_FEE_PAYMENTS: {
        value: "STUDENT_FEE_PAYMENTS",
        resource: "studentFeePayments",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"],
        dependentOn: ["FEES_PLAN", "FEES_TYPE", "STUDENT_LIST"],
    },
    STUDENT_FEE_PAYMENTS_SIDEBAR: {
        value: "STUDENT_FEE_PAYMENTS_SIDEBAR",
        parentPermission: 'STUDENT_FEE_PAYMENTS',
    },
    EXAM_TYPES_SIDEBAR: {
        value: "EXAM_TYPES_SIDEBAR",
        parentPermission: 'EXAM_TYPES',        dependentOn: ["EXAM_TYPES", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EXAM_TYPES_ADD: {
        value: "EXAM_TYPES_ADD",
        parentPermission: 'EXAM_TYPES',
    },
    EXAM_TYPES_EDIT: {
        value: "EXAM_TYPES_EDIT",
        parentPermission: 'EXAM_TYPES',
    },
    EXAM_TYPES_DELETE: {
        value: "EXAM_TYPES_DELETE",
        parentPermission: 'EXAM_TYPES',
    },
    ASSIGN_WEIGHTAGE_SIDEBAR: {
        value: "ASSIGN_WEIGHTAGE_SIDEBAR",
        parentPermission: 'ASSIGN_WEIGHTAGE',        dependentOn: ["ASSIGN_WEIGHTAGE", "ASSIGN_WEIGHTAGE_ADD", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSIGN_WEIGHTAGE_ADD: {
        value: "ASSIGN_WEIGHTAGE_ADD",
        parentPermission: 'ASSIGN_WEIGHTAGE',
    },
    RULES_SETUP_SIDEBAR: {
        value: "RULES_SETUP_SIDEBAR",
        parentPermission: 'RULES_SETUP',        dependentOn: ["RULES_SETUP", "RULES_SETUP_ADD", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    RULES_SETUP_ADD: {
        value: "RULES_SETUP_ADD",
        parentPermission: 'RULES_SETUP',
    },
    EXAM_CONTROL_CENTER_SIDEBAR: {
        value: "EXAM_CONTROL_CENTER_SIDEBAR",
        parentPermission: 'EXAM_CONTROL_CENTER',        dependentOn: ["EXAM_CONTROL_CENTER", "EXAM_CONTROL_CENTER_ADD", "EXAM_CONTROL_CENTER_EDIT", "EXAM_CONTROL_CENTER_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EXAM_CONTROL_CENTER_ADD: {
        value: "EXAM_CONTROL_CENTER_ADD",
        parentPermission: 'EXAM_CONTROL_CENTER',
    },
    EXAM_CONTROL_CENTER_EDIT: {
        value: "EXAM_CONTROL_CENTER_EDIT",
        parentPermission: 'EXAM_CONTROL_CENTER',
    },
    EXAM_CONTROL_CENTER_DELETE: {
        value: "EXAM_CONTROL_CENTER_DELETE",
        parentPermission: 'EXAM_CONTROL_CENTER',
    },
    ASSESSMENT_TYPES_SIDEBAR: {
        value: "ASSESSMENT_TYPES_SIDEBAR",
        parentPermission: 'ASSESSMENT_TYPES',        dependentOn: ["ASSESSMENT_TYPES", "ASSESSMENT_TYPES_ADD", "ASSESSMENT_TYPES_EDIT", "ASSESSMENT_TYPES_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSESSMENT_TYPES_ADD: {
        value: "ASSESSMENT_TYPES_ADD",
        parentPermission: 'ASSESSMENT_TYPES',
    },
    ASSESSMENT_TYPES_EDIT: {
        value: "ASSESSMENT_TYPES_EDIT",
        parentPermission: 'ASSESSMENT_TYPES',
    },
    ASSESSMENT_TYPES_DELETE: {
        value: "ASSESSMENT_TYPES_DELETE",
        parentPermission: 'ASSESSMENT_TYPES',
    },
    ACADEMIC_REGULATIONS_SIDEBAR: {
        value: "ACADEMIC_REGULATIONS_SIDEBAR",
        parentPermission: 'ACADEMIC_REGULATIONS',        dependentOn: ["ACADEMIC_REGULATIONS", "ACADEMIC_REGULATIONS_ADD", "ACADEMIC_REGULATIONS_EDIT", "ACADEMIC_REGULATIONS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ACADEMIC_REGULATIONS_ADD: {
        value: "ACADEMIC_REGULATIONS_ADD",
        parentPermission: 'ACADEMIC_REGULATIONS',
    },
    ACADEMIC_REGULATIONS_EDIT: {
        value: "ACADEMIC_REGULATIONS_EDIT",
        parentPermission: 'ACADEMIC_REGULATIONS',
    },
    ACADEMIC_REGULATIONS_DELETE: {
        value: "ACADEMIC_REGULATIONS_DELETE",
        parentPermission: 'ACADEMIC_REGULATIONS',
    },
    ASSESSMENT_PLANS_SIDEBAR: {
        value: "ASSESSMENT_PLANS_SIDEBAR",
        parentPermission: 'ASSESSMENT_PLANS',        dependentOn: ["ASSESSMENT_PLANS", "ASSESSMENT_PLANS_ADD", "ASSESSMENT_PLANS_EDIT", "ASSESSMENT_PLANS_DELETE", "ASSESSMENT_PLANS_ASSIGN", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSESSMENT_PLANS_ADD: {
        value: "ASSESSMENT_PLANS_ADD",
        parentPermission: 'ASSESSMENT_PLANS',
    },
    ASSESSMENT_PLANS_EDIT: {
        value: "ASSESSMENT_PLANS_EDIT",
        parentPermission: 'ASSESSMENT_PLANS',
    },
    ASSESSMENT_PLANS_DELETE: {
        value: "ASSESSMENT_PLANS_DELETE",
        parentPermission: 'ASSESSMENT_PLANS',
    },
    ASSESSMENT_PLANS_ASSIGN: {
        value: "ASSESSMENT_PLANS_ASSIGN",
        parentPermission: 'ASSESSMENT_PLANS',
    },
    GRADE_ENGINE_SIDEBAR: {
        value: "GRADE_ENGINE_SIDEBAR",
        parentPermission: 'GRADE_ENGINE',        dependentOn: ["GRADE_ENGINE", "GRADE_ENGINE_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    GRADE_ENGINE_EXECUTE: {
        value: "GRADE_ENGINE_EXECUTE",
        parentPermission: 'GRADE_ENGINE',
    },
    EXAM_TIME_TABLE_CREATE_SIDEBAR: {
        value: "EXAM_TIME_TABLE_CREATE_SIDEBAR",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',        dependentOn: ["EXAM_TIME_TABLE_CREATE", "EXAM_TIME_TABLE_CREATE_ADD", "EXAM_TIME_TABLE_CREATE_ASSIGN_ROOMS", "EXAM_TIME_TABLE_CREATE_SEAT_ALLOCATION", "EXAM_TIME_TABLE_CREATE_PAPER_APPROVAL", "EXAM_TIME_TABLE_CREATE_UPLOAD_SHEET", "EXAM_TIME_TABLE_CREATE_SPLIT_SHEET", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EXAM_TIME_TABLE_CREATE_ADD: {
        value: "EXAM_TIME_TABLE_CREATE_ADD",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',
    },
    EXAM_TIME_TABLE_CREATE_ASSIGN_ROOMS: {
        value: "EXAM_TIME_TABLE_CREATE_ASSIGN_ROOMS",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',
    },
    EXAM_TIME_TABLE_CREATE_SEAT_ALLOCATION: {
        value: "EXAM_TIME_TABLE_CREATE_SEAT_ALLOCATION",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',
    },
    EXAM_TIME_TABLE_CREATE_PAPER_APPROVAL: {
        value: "EXAM_TIME_TABLE_CREATE_PAPER_APPROVAL",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',
    },
    EXAM_TIME_TABLE_CREATE_UPLOAD_SHEET: {
        value: "EXAM_TIME_TABLE_CREATE_UPLOAD_SHEET",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',
    },
    EXAM_TIME_TABLE_CREATE_SPLIT_SHEET: {
        value: "EXAM_TIME_TABLE_CREATE_SPLIT_SHEET",
        parentPermission: 'EXAM_TIME_TABLE_CREATE',
    },
    INTERNAL_ASSESSMENT_SIDEBAR: {
        value: "INTERNAL_ASSESSMENT_SIDEBAR",
        parentPermission: 'INTERNAL_ASSESSMENT',        dependentOn: ["INTERNAL_ASSESSMENT", "INTERNAL_ASSESSMENT_ADD", "INTERNAL_ASSESSMENT_EDIT", "INTERNAL_ASSESSMENT_DELETE", "INTERNAL_ASSESSMENT_EVALUATE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    INTERNAL_ASSESSMENT_ADD: {
        value: "INTERNAL_ASSESSMENT_ADD",
        parentPermission: 'INTERNAL_ASSESSMENT',
    },
    INTERNAL_ASSESSMENT_EDIT: {
        value: "INTERNAL_ASSESSMENT_EDIT",
        parentPermission: 'INTERNAL_ASSESSMENT',
    },
    INTERNAL_ASSESSMENT_DELETE: {
        value: "INTERNAL_ASSESSMENT_DELETE",
        parentPermission: 'INTERNAL_ASSESSMENT',
    },
    INTERNAL_ASSESSMENT_EVALUATE: {
        value: "INTERNAL_ASSESSMENT_EVALUATE",
        parentPermission: 'INTERNAL_ASSESSMENT',
    },
    EXAM_ROOM_ALLOCATE_SIDEBAR: {
        value: "EXAM_ROOM_ALLOCATE_SIDEBAR",
        parentPermission: 'EXAM_ROOM_ALLOCATE',        dependentOn: ["EXAM_ROOM_ALLOCATE", "EXAM_ROOM_ALLOCATE_EDIT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },

    EXAM_ROOM_ALLOCATE_EDIT: {
        value: "EXAM_ROOM_ALLOCATE_EDIT",
        parentPermission: 'EXAM_ROOM_ALLOCATE',
    },

    EXAM_ATTENDANCE_SIDEBAR: {
        value: "EXAM_ATTENDANCE_SIDEBAR",
        parentPermission: 'EXAM_ATTENDANCE',        dependentOn: ["EXAM_ATTENDANCE", "EXAM_ATTENDANCE_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EXAM_ATTENDANCE_EXECUTE: {
        value: "EXAM_ATTENDANCE_EXECUTE",
        parentPermission: 'EXAM_ATTENDANCE',
        dependentOn: ["EXAM_TYPES", "SUBJECTS", "COURSES", "STUDENT_LIST"],
    },
    EVALUATION_SIDEBAR: {
        value: "EVALUATION_SIDEBAR",
        parentPermission: 'EVALUATION',        dependentOn: ["EVALUATION", "EVALUATION_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EVALUATION_EXECUTE: {
        value: "EVALUATION_EXECUTE",
        parentPermission: 'EVALUATION',
        dependentOn: ["EXAM_TYPES", "SUBJECTS", "COURSES", "STUDENT_LIST"],
    },
    MARK_REGISTER_SIDEBAR: {
        value: "MARK_REGISTER_SIDEBAR",
        parentPermission: 'MARK_REGISTER',
        dependentOn: ["MARK_REGISTER_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    MARK_REGISTER_EXECUTE: {
        value: "MARK_REGISTER_EXECUTE",
        parentPermission: 'MARK_REGISTER',
        dependentOn: ["EXAM_TYPES", "SUBJECTS", "COURSES", "STUDENT_LIST"],
    },
    TRANSCRIPT_SIDEBAR: {
        value: "TRANSCRIPT_SIDEBAR",
        parentPermission: 'TRANSCRIPT',
        dependentOn: ["TRANSCRIPT_EXPORT", "TRANSCRIPT_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    TRANSCRIPT_EXPORT: {
        value: "TRANSCRIPT_EXPORT",
        parentPermission: 'TRANSCRIPT',
    },
    TRANSCRIPT_PRINT: {
        value: "TRANSCRIPT_PRINT",
        parentPermission: 'TRANSCRIPT',
    },
    STAFF_DIRECTORY_SIDEBAR: {
        value: "STAFF_DIRECTORY_SIDEBAR",
        parentPermission: 'STAFF_DIRECTORY',
        dependentOn: ["STAFF_DIRECTORY_ADD", "STAFF_DIRECTORY_EDIT", "STAFF_DIRECTORY_DELETE", "STAFF_PROFILES_IMPORT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    STAFF_DIRECTORY_ADD: {
        value: "STAFF_DIRECTORY_ADD",
        parentPermission: 'STAFF_DIRECTORY',
        dependentOn: ["DEPARTMENT", "DESIGNATIONS", "JOB_TYPE_SETTING"],
    },
    STAFF_DIRECTORY_EDIT: {
        value: "STAFF_DIRECTORY_EDIT",
        parentPermission: 'STAFF_DIRECTORY',
    },
    STAFF_PROFILES_DELETE: {
        value: "STAFF_PROFILES_DELETE",
        parentPermission: 'STAFF_PROFILES',
    },
    STAFF_PROFILES_IMPORT: {
        value: "STAFF_PROFILES_IMPORT",
        parentPermission: 'STAFF_PROFILES',
    },
    STAFF_DIRECTORY_DELETE: {
        value: "STAFF_DIRECTORY_DELETE",
        parentPermission: 'STAFF_DIRECTORY',
    },
    TEACHER_EVALUATION_SIDEBAR: {
        value: "TEACHER_EVALUATION_SIDEBAR",
        parentPermission: 'TEACHER_EVALUATION',
        dependentOn: ["TEACHER_EVALUATION_ADD", "TEACHER_EVALUATION_EDIT", "TEACHER_EVALUATION_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    TEACHER_EVALUATION_ADD: {
        value: "TEACHER_EVALUATION_ADD",
        parentPermission: 'TEACHER_EVALUATION',
    },
    TEACHER_EVALUATION_EDIT: {
        value: "TEACHER_EVALUATION_EDIT",
        parentPermission: 'TEACHER_EVALUATION',
    },
    TEACHER_EVALUATION_DELETE: {
        value: "TEACHER_EVALUATION_DELETE",
        parentPermission: 'TEACHER_EVALUATION',
    },
    APPLY_LEAVE_SIDEBAR: {
        value: "APPLY_LEAVE_SIDEBAR",
        parentPermission: 'APPLY_LEAVE',
        dependentOn: ["APPLY_LEAVE_ADD", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    APPLY_LEAVE_ADD: {
        value: "APPLY_LEAVE_ADD",
        parentPermission: 'APPLY_LEAVE',
        dependentOn: ["STAFF_DIRECTORY"],
    },

    APPROVE_LEAVE_REQUEST_SIDEBAR: {
        value: "APPROVE_LEAVE_REQUEST_SIDEBAR",
        parentPermission: 'APPROVE_LEAVE_REQUEST',
        dependentOn: ["APPROVE_LEAVE_REQUEST_APPROVE", "APPROVE_LEAVE_REQUEST_REJECT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    APPROVE_LEAVE_REQUEST_APPROVE: {
        value: "APPROVE_LEAVE_REQUEST_APPROVE",
        parentPermission: 'APPROVE_LEAVE_REQUEST',
    },
    APPROVE_LEAVE_REQUEST_REJECT: {
        value: "APPROVE_LEAVE_REQUEST_REJECT",
        parentPermission: 'APPROVE_LEAVE_REQUEST',
    },
    PENDING_LEAVE_REQUEST_SIDEBAR: {
        value: "PENDING_LEAVE_REQUEST_SIDEBAR",
        parentPermission: 'PENDING_LEAVE_REQUEST',
        dependentOn: ["PENDING_LEAVE_REQUEST_APPROVE", "PENDING_LEAVE_REQUEST_REJECT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    PENDING_LEAVE_REQUEST_APPROVE: {
        value: "PENDING_LEAVE_REQUEST_APPROVE",
        parentPermission: 'PENDING_LEAVE_REQUEST',
    },
    PENDING_LEAVE_REQUEST_REJECT: {
        value: "PENDING_LEAVE_REQUEST_REJECT",
        parentPermission: 'PENDING_LEAVE_REQUEST',
    },
    LEAVE_POLICY_SIDEBAR: {
        value: "LEAVE_POLICY_SIDEBAR",
        parentPermission: 'LEAVE_POLICY',
        dependentOn: ["LEAVE_POLICY_ADD", "LEAVE_POLICY_EDIT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    LEAVE_POLICY_ADD: {
        value: "LEAVE_POLICY_ADD",
        parentPermission: 'LEAVE_POLICY',
    },
    LEAVE_POLICY_EDIT: {
        value: "LEAVE_POLICY_EDIT",
        parentPermission: 'LEAVE_POLICY',
    },
    LEAVE_POLICY_DELETE: {
        value: "LEAVE_POLICY_DELETE",
        parentPermission: 'LEAVE_POLICY',
    },
    EMPLOYEE_ATTENDANCE_SIDEBAR: {
        value: "EMPLOYEE_ATTENDANCE_SIDEBAR",
        parentPermission: 'EMPLOYEE_ATTENDANCE',
        dependentOn: ["EMPLOYEE_ATTENDANCE_ADD", "EMPLOYEE_ATTENDANCE_EDIT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EMPLOYEE_ATTENDANCE_ADD: {
        value: "EMPLOYEE_ATTENDANCE_ADD",
        parentPermission: 'EMPLOYEE_ATTENDANCE',
        dependentOn: ["STAFF_DIRECTORY"],
    },
    EMPLOYEE_ATTENDANCE_EDIT: {
        value: "EMPLOYEE_ATTENDANCE_EDIT",
        parentPermission: 'EMPLOYEE_ATTENDANCE',
    },
    EMPLOYEE_ATTENDANCE_DELETE: {
        value: "EMPLOYEE_ATTENDANCE_DELETE",
        parentPermission: 'EMPLOYEE_ATTENDANCE',
    },
    SCHEDULE_LIST_SIDEBAR: {
        value: "SCHEDULE_LIST_SIDEBAR",
        parentPermission: 'SCHEDULE_LIST',
        dependentOn: ["SCHEDULE_LIST_ADD", "SCHEDULE_LIST_EDIT", "SCHEDULE_LIST_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    SCHEDULE_LIST_ADD: {
        value: "SCHEDULE_LIST_ADD",
        parentPermission: 'SCHEDULE_LIST',
    },
    SCHEDULE_LIST_EDIT: {
        value: "SCHEDULE_LIST_EDIT",
        parentPermission: 'SCHEDULE_LIST',
    },
    SCHEDULE_LIST_DELETE: {
        value: "SCHEDULE_LIST_DELETE",
        parentPermission: 'SCHEDULE_LIST',
    },
    SHIFT_LIST_SIDEBAR: {
        value: "SHIFT_LIST_SIDEBAR",
        parentPermission: 'SHIFT_LIST',
        dependentOn: ["SHIFT_LIST_ADD", "SHIFT_LIST_EDIT", "SHIFT_LIST_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    SHIFT_LIST_ADD: {
        value: "SHIFT_LIST_ADD",
        parentPermission: 'SHIFT_LIST',
    },
    SHIFT_LIST_EDIT: {
        value: "SHIFT_LIST_EDIT",
        parentPermission: 'SHIFT_LIST',
    },
    SHIFT_LIST_DELETE: {
        value: "SHIFT_LIST_DELETE",
        parentPermission: 'SHIFT_LIST',
    },
    STUDENT_LIST_SIDEBAR: {
        value: "STUDENT_LIST_SIDEBAR",
        parentPermission: 'STUDENT_LIST',
        dependentOn: ["STUDENT_LIST_ADD", "STUDENT_LIST_EDIT", "STUDENT_LIST_DELETE", "STUDENT_LIST_EXPORT", "STUDENT_LIST_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    STUDENT_LIST_ADD: {
        value: "STUDENT_LIST_ADD",
        parentPermission: 'STUDENT_LIST',
        dependentOn: ["COURSES", "ACADEMIC_YEAR", "SESSION_SETUP", "STUDENT_LIST"],
    },
    STUDENT_LIST_EDIT: {
        value: "STUDENT_LIST_EDIT",
        parentPermission: 'STUDENT_LIST',
    },
    STUDENT_LIST_DELETE: {
        value: "STUDENT_LIST_DELETE",
        parentPermission: 'STUDENT_LIST',
    },
    STUDENT_LIST_EXPORT: {
        value: "STUDENT_LIST_EXPORT",
        parentPermission: 'STUDENT_LIST',
    },
    STUDENT_LIST_PRINT: {
        value: "STUDENT_LIST_PRINT",
        parentPermission: 'STUDENT_LIST',
    },
    MISSING_ENROLLMENTS_SIDEBAR: {
        value: "MISSING_ENROLLMENTS_SIDEBAR",
        parentPermission: 'MISSING_ENROLLMENTS',
        dependentOn: ["MISSING_ENROLLMENTS_EXECUTE", "MISSING_ENROLLMENTS_EXPORT", "MISSING_ENROLLMENTS_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    MISSING_ENROLLMENTS_EXECUTE: {
        value: "MISSING_ENROLLMENTS_EXECUTE",
        parentPermission: 'MISSING_ENROLLMENTS',
    },
    MISSING_ENROLLMENTS_EXPORT: {
        value: "MISSING_ENROLLMENTS_EXPORT",
        parentPermission: 'MISSING_ENROLLMENTS',
    },
    MISSING_ENROLLMENTS_PRINT: {
        value: "MISSING_ENROLLMENTS_PRINT",
        parentPermission: 'MISSING_ENROLLMENTS',
    },
    MISSING_STUDENT_FEE_PLAN_SIDEBAR: {
        value: "MISSING_STUDENT_FEE_PLAN_SIDEBAR",
        parentPermission: 'MISSING_STUDENT_FEE_PLAN',
        dependentOn: ["MISSING_STUDENT_FEE_PLAN_EXECUTE", "MISSING_STUDENT_FEE_PLAN_EXPORT", "MISSING_STUDENT_FEE_PLAN_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    MISSING_STUDENT_FEE_PLAN_EXECUTE: {
        value: "MISSING_STUDENT_FEE_PLAN_EXECUTE",
        parentPermission: 'MISSING_STUDENT_FEE_PLAN',
    },
    MISSING_STUDENT_FEE_PLAN_EXPORT: {
        value: "MISSING_STUDENT_FEE_PLAN_EXPORT",
        parentPermission: 'MISSING_STUDENT_FEE_PLAN',
    },
    MISSING_STUDENT_FEE_PLAN_PRINT: {
        value: "MISSING_STUDENT_FEE_PLAN_PRINT",
        parentPermission: 'MISSING_STUDENT_FEE_PLAN',
    },
    STUDENT_PROMOTE_SIDEBAR: {
        value: "STUDENT_PROMOTE_SIDEBAR",
        parentPermission: 'STUDENT_PROMOTE',
        dependentOn: ["STUDENT_PROMOTE_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    STUDENT_PROMOTE_EXECUTE: {
        value: "STUDENT_PROMOTE_EXECUTE",
        parentPermission: 'STUDENT_PROMOTE',
        dependentOn: ["STUDENT_LIST", "COURSES", "ACADEMIC_YEAR"],
    },
    STATUS_CHANGE_REQUESTS_SIDEBAR: {
        value: "STATUS_CHANGE_REQUESTS_SIDEBAR",
        parentPermission: 'STATUS_CHANGE_REQUESTS',
        dependentOn: ["STATUS_CHANGE_REQUESTS_VIEW", "STUDENT_LIST"],
    },
    STATUS_CHANGE_REQUESTS_VIEW: {
        value: "STATUS_CHANGE_REQUESTS_VIEW",
        parentPermission: 'STATUS_CHANGE_REQUESTS',
        dependentOn: ["STUDENT_LIST"],
    },
    STATUS_CHANGE_REQUESTS_CREATE: {
        value: "STATUS_CHANGE_REQUESTS_CREATE",
        parentPermission: 'STATUS_CHANGE_REQUESTS',
        dependentOn: ["STUDENT_LIST"],
    },
    STATUS_CHANGE_REQUESTS_APPROVAL: {
        value: "STATUS_CHANGE_REQUESTS_APPROVAL",
        parentPermission: 'STATUS_CHANGE_REQUESTS',
    },
    STATUS_CHANGE_REQUESTS_PENALTY_DECISION: {
        value: "STATUS_CHANGE_REQUESTS_PENALTY_DECISION",
        parentPermission: 'STATUS_CHANGE_REQUESTS',
    },
    STATUS_CHANGE_REQUESTS_FINAL_DECISION: {
        value: "STATUS_CHANGE_REQUESTS_FINAL_DECISION",
        parentPermission: 'STATUS_CHANGE_REQUESTS',
    },
    INCIDENT_LIST_SIDEBAR: {
        value: "INCIDENT_LIST_SIDEBAR",
        parentPermission: 'INCIDENT_LIST',
        dependentOn: ["INCIDENT_LIST_ADD", "INCIDENT_LIST_EDIT", "INCIDENT_LIST_EXPORT", "INCIDENT_LIST_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    INCIDENT_LIST_ADD: {
        value: "INCIDENT_LIST_ADD",
        parentPermission: 'INCIDENT_LIST',
    },
    INCIDENT_LIST_EDIT: {
        value: "INCIDENT_LIST_EDIT",
        parentPermission: 'INCIDENT_LIST',
    },
    INCIDENT_LIST_EXPORT: {
        value: "INCIDENT_LIST_EXPORT",
        parentPermission: 'INCIDENT_LIST',
        dependentOn: ["STUDENT_LIST"],
    },
    INCIDENT_LIST_PRINT: {
        value: "INCIDENT_LIST_PRINT",
        parentPermission: 'INCIDENT_LIST',
    },
    STUDENT_WISE_INCIDENT_LIST_SIDEBAR: {
        value: "STUDENT_WISE_INCIDENT_LIST_SIDEBAR",
        parentPermission: 'STUDENT_WISE_INCIDENT_LIST',
        dependentOn: ["STUDENT_WISE_INCIDENT_LIST_EDIT", "STUDENT_WISE_INCIDENT_LIST_EXPORT", "STUDENT_WISE_INCIDENT_LIST_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    STUDENT_WISE_INCIDENT_LIST_EDIT: {
        value: "STUDENT_WISE_INCIDENT_LIST_EDIT",
        parentPermission: 'STUDENT_WISE_INCIDENT_LIST',
    },
    STUDENT_WISE_INCIDENT_LIST_EXPORT: {
        value: "STUDENT_WISE_INCIDENT_LIST_EXPORT",
        parentPermission: 'STUDENT_WISE_INCIDENT_LIST',
    },
    STUDENT_WISE_INCIDENT_LIST_PRINT: {
        value: "STUDENT_WISE_INCIDENT_LIST_PRINT",
        parentPermission: 'STUDENT_WISE_INCIDENT_LIST',
    },
    REPORT_SIDEBAR: {
        value: "REPORT_SIDEBAR",
        parentPermission: 'REPORT',
        dependentOn: ["REPORT_EXPORT", "REPORT_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    REPORT_EXPORT: {
        value: "REPORT_EXPORT",
        parentPermission: 'REPORT',
    },
    REPORT_PRINT: {
        value: "REPORT_PRINT",
        parentPermission: 'REPORT',
    },
    LIBRARY_CREATION_SIDEBAR: {
        value: "LIBRARY_CREATION_SIDEBAR",
        parentPermission: 'LIBRARY_CREATION',
        dependentOn: ["LIBRARY_CREATION_ADD", "LIBRARY_CREATION_MANAGE", "LIBRARY_CREATION_EDIT", "LIBRARY_CREATION_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    LIBRARY_CREATION_ADD: {
        value: "LIBRARY_CREATION_ADD",
        parentPermission: 'LIBRARY_CREATION',
    },
    LIBRARY_CREATION_MANAGE: {
        value: "LIBRARY_CREATION_MANAGE",
        parentPermission: 'LIBRARY_CREATION',
    },
    LIBRARY_CREATION_EDIT: {
        value: "LIBRARY_CREATION_EDIT",
        parentPermission: 'LIBRARY_CREATION',
    },
    LIBRARY_CREATION_DELETE: {
        value: "LIBRARY_CREATION_DELETE",
        parentPermission: 'LIBRARY_CREATION',
    },
    CATALOGUE_SIDEBAR: {
        value: "CATALOGUE_SIDEBAR",
        parentPermission: 'CATALOGUE',
        dependentOn: ["CATALOGUE_ADD", "CATALOGUE_EDIT", "CATALOGUE_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    CATALOGUE_ADD: {
        value: "CATALOGUE_ADD",
        parentPermission: 'CATALOGUE',
        dependentOn: ["LIBRARY_CREATION"],
    },
    CATALOGUE_EDIT: {
        value: "CATALOGUE_EDIT",
        parentPermission: 'CATALOGUE',
    },
    CATALOGUE_DELETE: {
        value: "CATALOGUE_DELETE",
        parentPermission: 'CATALOGUE',
    },

    BOOK_ISSUE_SIDEBAR: {
        value: "BOOK_ISSUE_SIDEBAR",
        parentPermission: 'BOOK_ISSUE',
        dependentOn: ["BOOK_ISSUE_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    BOOK_ISSUE_EXECUTE: {
        value: "BOOK_ISSUE_EXECUTE",
        parentPermission: 'BOOK_ISSUE',
        dependentOn: ["LIBRARY_CREATION", "STUDENT_LIST", "STAFF_DIRECTORY"],
    },
    RETURN_BOOK_SIDEBAR: {
        value: "RETURN_BOOK_SIDEBAR",
        parentPermission: 'RETURN_BOOK',
        dependentOn: ["RETURN_BOOK_EXECUTE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    RETURN_BOOK_EXECUTE: {
        value: "RETURN_BOOK_EXECUTE",
        parentPermission: 'RETURN_BOOK',
        dependentOn: ["LIBRARY_CREATION", "STUDENT_LIST", "STAFF_DIRECTORY"],
    },
    DORMITORY_ROOM_TYPE_SIDEBAR: {
        value: "DORMITORY_ROOM_TYPE_SIDEBAR",
        parentPermission: 'DORMITORY_ROOM_TYPE',
        dependentOn: ["DORMITORY_ROOM_TYPE_ADD", "DORMITORY_ROOM_TYPE_EDIT", "DORMITORY_ROOM_TYPE_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    DORMITORY_ROOM_TYPE_ADD: {
        value: "DORMITORY_ROOM_TYPE_ADD",
        parentPermission: 'DORMITORY_ROOM_TYPE',
    },
    DORMITORY_ROOM_TYPE_EDIT: {
        value: "DORMITORY_ROOM_TYPE_EDIT",
        parentPermission: 'DORMITORY_ROOM_TYPE',
    },
    DORMITORY_ROOM_TYPE_DELETE: {
        value: "DORMITORY_ROOM_TYPE_DELETE",
        parentPermission: 'DORMITORY_ROOM_TYPE',
    },
    DORMITORY_ROOMS_SIDEBAR: {
        value: "DORMITORY_ROOMS_SIDEBAR",
        parentPermission: 'DORMITORY_ROOMS',
        dependentOn: ["DORMITORY_ROOMS_ADD", "DORMITORY_ROOMS_EDIT", "DORMITORY_ROOMS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    DORMITORY_ROOMS_ADD: {
        value: "DORMITORY_ROOMS_ADD",
        parentPermission: 'DORMITORY_ROOMS',
        dependentOn: ["DORMITORY_ROOM_TYPE", "BUILDINGS"],
    },
    DORMITORY_ROOMS_EDIT: {
        value: "DORMITORY_ROOMS_EDIT",
        parentPermission: 'DORMITORY_ROOMS',
    },
    DORMITORY_ROOMS_DELETE: {
        value: "DORMITORY_ROOMS_DELETE",
        parentPermission: 'DORMITORY_ROOMS',
    },
    DORMITORY_ASSIGNMENT_SIDEBAR: {
        value: "DORMITORY_ASSIGNMENT_SIDEBAR",
        parentPermission: 'DORMITORY_ASSIGNMENT',
        dependentOn: ["DORMITORY_ASSIGNMENT_ADD", "DORMITORY_ASSIGNMENT_EDIT", "DORMITORY_ASSIGNMENT_DELETE", "DORMITORY_ASSIGNMENT_ASSIGN", "DORMITORY_ASSIGNMENT_UNASSIGN", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    DORMITORY_ASSIGNMENT_ADD: {
        value: "DORMITORY_ASSIGNMENT_ADD",
        parentPermission: 'DORMITORY_ASSIGNMENT',
        dependentOn: ["DORMITORY_ROOMS", "STUDENT_LIST"],
    },
    DORMITORY_ASSIGNMENT_EDIT: {
        value: "DORMITORY_ASSIGNMENT_EDIT",
        parentPermission: 'DORMITORY_ASSIGNMENT',
    },
    DORMITORY_ASSIGNMENT_DELETE: {
        value: "DORMITORY_ASSIGNMENT_DELETE",
        parentPermission: 'DORMITORY_ASSIGNMENT',
    },
    DORMITORY_ASSIGNMENT_ASSIGN: {
        value: "DORMITORY_ASSIGNMENT_ASSIGN",
        parentPermission: 'DORMITORY_ASSIGNMENT',
        dependentOn: ["DORMITORY_ROOMS", "STUDENT_LIST"],
    },
    DORMITORY_ASSIGNMENT_UNASSIGN: {
        value: "DORMITORY_ASSIGNMENT_UNASSIGN",
        parentPermission: 'DORMITORY_ASSIGNMENT',
    },
    TRANSPORT_ROUTE_SIDEBAR: {
        value: "TRANSPORT_ROUTE_SIDEBAR",
        parentPermission: 'TRANSPORT_ROUTE',
        dependentOn: ["TRANSPORT_ROUTE_ADD", "TRANSPORT_ROUTE_EDIT", "TRANSPORT_ROUTE_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    TRANSPORT_ROUTE_ADD: {
        value: "TRANSPORT_ROUTE_ADD",
        parentPermission: 'TRANSPORT_ROUTE',
    },
    TRANSPORT_ROUTE_EDIT: {
        value: "TRANSPORT_ROUTE_EDIT",
        parentPermission: 'TRANSPORT_ROUTE',
    },
    TRANSPORT_ROUTE_DELETE: {
        value: "TRANSPORT_ROUTE_DELETE",
        parentPermission: 'TRANSPORT_ROUTE',
    },
    VEHICLE_SIDEBAR: {
        value: "VEHICLE_SIDEBAR",
        parentPermission: 'VEHICLE',
        dependentOn: ["VEHICLE_ADD", "VEHICLE_EDIT", "VEHICLE_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    VEHICLE_ADD: {
        value: "VEHICLE_ADD",
        parentPermission: 'VEHICLE',
    },
    VEHICLE_EDIT: {
        value: "VEHICLE_EDIT",
        parentPermission: 'VEHICLE',
    },
    VEHICLE_DELETE: {
        value: "VEHICLE_DELETE",
        parentPermission: 'VEHICLE',
    },
    ASSIGN_VEHICLE_SIDEBAR: {
        value: "ASSIGN_VEHICLE_SIDEBAR",
        parentPermission: 'ASSIGN_VEHICLE',
        dependentOn: ["ASSIGN_VEHICLE_ASSIGN", "ASSIGN_VEHICLE_UNASSIGN", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSIGN_VEHICLE_ASSIGN: {
        value: "ASSIGN_VEHICLE_ASSIGN",
        parentPermission: 'ASSIGN_VEHICLE',
        dependentOn: ["VEHICLE", "TRANSPORT_ROUTE", "STUDENT_LIST"],
    },
    ASSIGN_VEHICLE_UNASSIGN: {
        value: "ASSIGN_VEHICLE_UNASSIGN",
        parentPermission: 'ASSIGN_VEHICLE',
    },
    OVERVIEW_SIDEBAR: {
        value: "OVERVIEW_SIDEBAR",
        parentPermission: 'OVERVIEW',
        dependentOn: ["COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },

    MANAGE_ACTIVE_JOBS_SIDEBAR: {
        value: "MANAGE_ACTIVE_JOBS_SIDEBAR",
        parentPermission: 'MANAGE_ACTIVE_JOBS',
        dependentOn: ["MANAGE_ACTIVE_JOBS_ADD", "MANAGE_ACTIVE_JOBS_EDIT", "MANAGE_ACTIVE_JOBS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    MANAGE_ACTIVE_JOBS_ADD: {
        value: "MANAGE_ACTIVE_JOBS_ADD",
        parentPermission: 'MANAGE_ACTIVE_JOBS',
    },
    MANAGE_ACTIVE_JOBS_EDIT: {
        value: "MANAGE_ACTIVE_JOBS_EDIT",
        parentPermission: 'MANAGE_ACTIVE_JOBS',
    },
    MANAGE_ACTIVE_JOBS_DELETE: {
        value: "MANAGE_ACTIVE_JOBS_DELETE",
        parentPermission: 'MANAGE_ACTIVE_JOBS',
    },
    CALENDAR_VIEW_JOBS_SIDEBAR: {
        value: "CALENDAR_VIEW_JOBS_SIDEBAR",
        parentPermission: 'CALENDAR_VIEW_JOBS',
        dependentOn: ["COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },

    STUDY_MATERIAL_SIDEBAR: {
        value: "STUDY_MATERIAL_SIDEBAR",
        parentPermission: 'STUDY_MATERIAL',
        dependentOn: ["STUDY_MATERIAL_ADD", "STUDY_MATERIAL_EDIT", "STUDY_MATERIAL_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    STUDY_MATERIAL_ADD: {
        value: "STUDY_MATERIAL_ADD",
        parentPermission: 'STUDY_MATERIAL',
        dependentOn: ["SUBJECTS", "COURSES"],
    },
    STUDY_MATERIAL_EDIT: {
        value: "STUDY_MATERIAL_EDIT",
        parentPermission: 'STUDY_MATERIAL',
    },
    STUDY_MATERIAL_DELETE: {
        value: "STUDY_MATERIAL_DELETE",
        parentPermission: 'STUDY_MATERIAL',
    },
    UPLOAD_STUDY_MATERIAL_SIDEBAR: {
        value: "UPLOAD_STUDY_MATERIAL_SIDEBAR",
        parentPermission: 'UPLOAD_STUDY_MATERIAL',
        dependentOn: ["UPLOAD_STUDY_MATERIAL_ADD", "UPLOAD_STUDY_MATERIAL_EDIT", "UPLOAD_STUDY_MATERIAL_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    UPLOAD_STUDY_MATERIAL_ADD: {
        value: "UPLOAD_STUDY_MATERIAL_ADD",
        parentPermission: 'UPLOAD_STUDY_MATERIAL',
        dependentOn: ["SUBJECTS", "COURSES"],
    },
    UPLOAD_STUDY_MATERIAL_EDIT: {
        value: "UPLOAD_STUDY_MATERIAL_EDIT",
        parentPermission: 'UPLOAD_STUDY_MATERIAL',
    },
    UPLOAD_STUDY_MATERIAL_DELETE: {
        value: "UPLOAD_STUDY_MATERIAL_DELETE",
        parentPermission: 'UPLOAD_STUDY_MATERIAL',
    },
    BUILDINGS_SIDEBAR: {
        value: "BUILDINGS_SIDEBAR",
        parentPermission: 'BUILDINGS',
        dependentOn: ["BUILDINGS_ADD", "BUILDINGS_EDIT", "BUILDINGS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    BUILDINGS_ADD: {
        value: "BUILDINGS_ADD",
        parentPermission: 'BUILDINGS',
    },
    BUILDINGS_EDIT: {
        value: "BUILDINGS_EDIT",
        parentPermission: 'BUILDINGS',
    },
    BUILDINGS_DELETE: {
        value: "BUILDINGS_DELETE",
        parentPermission: 'BUILDINGS',
    },
    JOB_TYPE_SETTING_SIDEBAR: {
        value: "JOB_TYPE_SETTING_SIDEBAR",
        parentPermission: 'JOB_TYPE_SETTING',
        dependentOn: ["JOB_TYPE_SETTING_ADD", "JOB_TYPE_SETTING_EDIT", "JOB_TYPE_SETTING_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    JOB_TYPE_SETTING_ADD: {
        value: "JOB_TYPE_SETTING_ADD",
        parentPermission: 'JOB_TYPE_SETTING',
    },
    JOB_TYPE_SETTING_EDIT: {
        value: "JOB_TYPE_SETTING_EDIT",
        parentPermission: 'JOB_TYPE_SETTING',
    },
    JOB_TYPE_SETTING_DELETE: {
        value: "JOB_TYPE_SETTING_DELETE",
        parentPermission: 'JOB_TYPE_SETTING',
    },
    OTHERS_SETTING_SIDEBAR: {
        value: "OTHERS_SETTING_SIDEBAR",
        parentPermission: 'OTHERS_SETTING',
        dependentOn: ["OTHERS_SETTING_ADD", "OTHERS_SETTING_EDIT", "OTHERS_SETTING_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    OTHERS_SETTING_ADD: {
        value: "OTHERS_SETTING_ADD",
        parentPermission: 'OTHERS_SETTING',
    },
    OTHERS_SETTING_EDIT: {
        value: "OTHERS_SETTING_EDIT",
        parentPermission: 'OTHERS_SETTING',
    },
    OTHERS_SETTING_DELETE: {
        value: "OTHERS_SETTING_DELETE",
        parentPermission: 'OTHERS_SETTING',
    },
    NOTICE_BOARD_SIDEBAR: {
        value: "NOTICE_BOARD_SIDEBAR",
        parentPermission: 'NOTICE_BOARD',
        dependentOn: ["NOTICE_BOARD_ADD", "NOTICE_BOARD_EDIT", "NOTICE_BOARD_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    NOTICE_BOARD_ADD: {
        value: "NOTICE_BOARD_ADD",
        parentPermission: 'NOTICE_BOARD',
    },
    NOTICE_BOARD_EDIT: {
        value: "NOTICE_BOARD_EDIT",
        parentPermission: 'NOTICE_BOARD',
    },
    NOTICE_BOARD_DELETE: {
        value: "NOTICE_BOARD_DELETE",
        parentPermission: 'NOTICE_BOARD',
    },
    CALENDAR_SIDEBAR: {
        value: "CALENDAR_SIDEBAR",
        parentPermission: 'CALENDAR',
        dependentOn: ["CALENDAR_ADD", "CALENDAR_EDIT", "CALENDAR_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    CALENDAR_ADD: {
        value: "CALENDAR_ADD",
        parentPermission: 'CALENDAR',
    },
    CALENDAR_EDIT: {
        value: "CALENDAR_EDIT",
        parentPermission: 'CALENDAR',
    },
    CALENDAR_DELETE: {
        value: "CALENDAR_DELETE",
        parentPermission: 'CALENDAR',
    },
    CONTENT_TYPE_SIDEBAR: {
        value: "CONTENT_TYPE_SIDEBAR",
        parentPermission: 'CONTENT_TYPE',
        dependentOn: ["CONTENT_TYPE_ADD", "CONTENT_TYPE_EDIT", "CONTENT_TYPE_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    CONTENT_TYPE_ADD: {
        value: "CONTENT_TYPE_ADD",
        parentPermission: 'CONTENT_TYPE',
    },
    CONTENT_TYPE_EDIT: {
        value: "CONTENT_TYPE_EDIT",
        parentPermission: 'CONTENT_TYPE',
    },
    CONTENT_TYPE_DELETE: {
        value: "CONTENT_TYPE_DELETE",
        parentPermission: 'CONTENT_TYPE',
    },
    CONTENT_LIST_SIDEBAR: {
        value: "CONTENT_LIST_SIDEBAR",
        parentPermission: 'CONTENT_LIST',
        dependentOn: ["CONTENT_LIST_EXPORT", "CONTENT_LIST_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    CONTENT_LIST_EXPORT: {
        value: "CONTENT_LIST_EXPORT",
        parentPermission: 'CONTENT_LIST',
    },
    CONTENT_LIST_PRINT: {
        value: "CONTENT_LIST_PRINT",
        parentPermission: 'CONTENT_LIST',
    },
    SHARED_CONTENT_LIST_SIDEBAR: {
        value: "SHARED_CONTENT_LIST_SIDEBAR",
        parentPermission: 'SHARED_CONTENT_LIST',
        dependentOn: ["SHARED_CONTENT_LIST_EXPORT", "SHARED_CONTENT_LIST_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    SHARED_CONTENT_LIST_EXPORT: {
        value: "SHARED_CONTENT_LIST_EXPORT",
        parentPermission: 'SHARED_CONTENT_LIST',
    },
    SHARED_CONTENT_LIST_PRINT: {
        value: "SHARED_CONTENT_LIST_PRINT",
        parentPermission: 'SHARED_CONTENT_LIST',
    },
    VIDEO_LIST_SIDEBAR: {
        value: "VIDEO_LIST_SIDEBAR",
        parentPermission: 'VIDEO_LIST',
        dependentOn: ["VIDEO_LIST_EXPORT", "VIDEO_LIST_PRINT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    VIDEO_LIST_EXPORT: {
        value: "VIDEO_LIST_EXPORT",
        parentPermission: 'VIDEO_LIST',
    },
    VIDEO_LIST_PRINT: {
        value: "VIDEO_LIST_PRINT",
        parentPermission: 'VIDEO_LIST',
    },
    HOMEWORK_SIDEBAR: {
        value: "HOMEWORK_SIDEBAR",
        parentPermission: 'HOMEWORK',
        dependentOn: ["HOMEWORK_ADD", "HOMEWORK_EDIT", "HOMEWORK_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    HOMEWORK_ADD: {
        value: "HOMEWORK_ADD",
        parentPermission: 'HOMEWORK',
    },
    HOMEWORK_EDIT: {
        value: "HOMEWORK_EDIT",
        parentPermission: 'HOMEWORK',
    },
    HOMEWORK_DELETE: {
        value: "HOMEWORK_DELETE",
        parentPermission: 'HOMEWORK',
    },
    ID_CARD_SIDEBAR: {
        value: "ID_CARD_SIDEBAR",
        parentPermission: 'ID_CARD',
        dependentOn: ["ID_CARD_PRINT", "ID_CARD_DOWNLOAD", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ID_CARD_PRINT: {
        value: "ID_CARD_PRINT",
        parentPermission: 'ID_CARD',
    },
    ID_CARD_DOWNLOAD: {
        value: "ID_CARD_DOWNLOAD",
        parentPermission: 'ID_CARD',
    },
    CERTIFICATE_LIST_SIDEBAR: {
        value: "CERTIFICATE_LIST_SIDEBAR",
        parentPermission: 'CERTIFICATE_LIST',
        dependentOn: ["CERTIFICATE_LIST_PRINT", "CERTIFICATE_LIST_DOWNLOAD", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    CERTIFICATE_LIST_PRINT: {
        value: "CERTIFICATE_LIST_PRINT",
        parentPermission: 'CERTIFICATE_LIST',
    },
    CERTIFICATE_LIST_DOWNLOAD: {
        value: "CERTIFICATE_LIST_DOWNLOAD",
        parentPermission: 'CERTIFICATE_LIST',
    },

    ACCESS_INSTITUTE: {
        value: "perm_access_inst",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },

    GOVERNANCE: {
        value: "GOVERNANCE",
        resource: "governanceBody",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    GOVERNANCE_SIDEBAR: {
        value: "GOVERNANCE_SIDEBAR",
        parentPermission: 'GOVERNANCE',
    },
    GOVERNANCE_ADD: {
        value: "GOVERNANCE_ADD",
        parentPermission: 'GOVERNANCE',
    },
    GOVERNANCE_EDIT: {
        value: "GOVERNANCE_EDIT",
        parentPermission: 'GOVERNANCE',
    },
    GOVERNANCE_DELETE: {
        value: "GOVERNANCE_DELETE",
        parentPermission: 'GOVERNANCE',
    },
    ELECTIVE_SUBJECT_NEW: {
        value: "ELECTIVE_SUBJECT_NEW",
        resource: "electiveSubject",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    ELECTIVE_SUBJECT_NEW_SIDEBAR: {
        value: "ELECTIVE_SUBJECT_NEW_SIDEBAR",
        parentPermission: 'ELECTIVE_SUBJECT_NEW',
    },
    ELECTIVE_SUBJECT_NEW_ADD: {
        value: "ELECTIVE_SUBJECT_NEW_ADD",
        parentPermission: 'ELECTIVE_SUBJECT_NEW',
        dependentOn: ["COURSES", "SUBJECTS", "STUDENT_LIST"],
    },
    ELECTIVE_SUBJECT_NEW_EDIT: {
        value: "ELECTIVE_SUBJECT_NEW_EDIT",
        parentPermission: 'ELECTIVE_SUBJECT_NEW',
        dependentOn: ["COURSES", "SUBJECTS", "STUDENT_LIST"],
    },
    ELECTIVE_SUBJECT_NEW_DELETE: {
        value: "ELECTIVE_SUBJECT_NEW_DELETE",
        parentPermission: 'ELECTIVE_SUBJECT_NEW',
    },
    BLOOMS_TAXONOMY: {
        value: "BLOOMS_TAXONOMY",
        resource: "bloomsTaxonomy",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    BLOOMS_TAXONOMY_SIDEBAR: {
        value: "BLOOMS_TAXONOMY_SIDEBAR",
        parentPermission: 'BLOOMS_TAXONOMY',
    },
    EXAM_TYPE_TERM_MAPPING: {
        value: "EXAM_TYPE_TERM_MAPPING",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    EXAM_TYPE_TERM_MAPPING_SIDEBAR: {
        value: "EXAM_TYPE_TERM_MAPPING_SIDEBAR",
        parentPermission: 'EXAM_TYPE_TERM_MAPPING',        dependentOn: ["EXAM_TYPE_TERM_MAPPING", "EXAM_TYPE_TERM_MAPPING_ADD", "EXAM_TYPE_TERM_MAPPING_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EXAM_TYPE_TERM_MAPPING_ADD: {
        value: "EXAM_TYPE_TERM_MAPPING_ADD",
        parentPermission: 'EXAM_TYPE_TERM_MAPPING',
    },
    EXAM_TYPE_TERM_MAPPING_DELETE: {
        value: "EXAM_TYPE_TERM_MAPPING_DELETE",
        parentPermission: 'EXAM_TYPE_TERM_MAPPING',
    },
    EXAM_ASSIGN_TEACHER: {
        value: "EXAM_ASSIGN_TEACHER",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    EXAM_ASSIGN_TEACHER_SIDEBAR: {
        value: "EXAM_ASSIGN_TEACHER_SIDEBAR",
        parentPermission: 'EXAM_ASSIGN_TEACHER',        dependentOn: ["EXAM_ASSIGN_TEACHER", "EXAM_ASSIGN_TEACHER_ADD", "EXAM_ASSIGN_TEACHER_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    EXAM_ASSIGN_TEACHER_ADD: {
        value: "EXAM_ASSIGN_TEACHER_ADD",
        parentPermission: 'EXAM_ASSIGN_TEACHER',
    },

    EXAM_ASSIGN_TEACHER_DELETE: {
        value: "EXAM_ASSIGN_TEACHER_DELETE",
        parentPermission: 'EXAM_ASSIGN_TEACHER',
    },
    HALL_TICKETS: {
        value: "HALL_TICKETS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    HALL_TICKETS_SIDEBAR: {
        value: "HALL_TICKETS_SIDEBAR",
        parentPermission: 'HALL_TICKETS',        dependentOn: ["HALL_TICKETS", "HALL_TICKETS_ADD", "HALL_TICKETS_EDIT", "HALL_TICKETS_DELETE", "HALL_TICKET_OVERRIDE_GENERATE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    HALL_TICKETS_ADD: {
        value: "HALL_TICKETS_ADD",
        parentPermission: 'HALL_TICKETS',
        dependentOn: ["EXAM_TYPES", "STUDENT_LIST"],
    },
    HALL_TICKETS_EDIT: {
        value: "HALL_TICKETS_EDIT",
        parentPermission: 'HALL_TICKETS',
    },
    HALL_TICKETS_DELETE: {
        value: "HALL_TICKETS_DELETE",
        parentPermission: 'HALL_TICKETS',
    },
    HALL_TICKET_OVERRIDE_GENERATE: {
        value: "HALL_TICKET_OVERRIDE_GENERATE",
        parentPermission: 'HALL_TICKETS',
    },

    ANSWER_SHEET_MAPPING: {
        value: "ANSWER_SHEET_MAPPING",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },

    USER_INVIGILATION:{
        value: "USER_INVIGILATION",
        possibleScopes: ["MY"],

    },

    ANSWER_SHEET_QRS: {
        value: "ANSWER_SHEET_QRS",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    ANSWER_SHEET_QRS_SIDEBAR: {
        value: "ANSWER_SHEET_QRS_SIDEBAR",
        parentPermission: 'ANSWER_SHEET_QRS',        dependentOn: ["ANSWER_SHEET_QRS", "ANSWER_SHEET_QRS_ADD", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ANSWER_SHEET_QRS_ADD: {
        value: "ANSWER_SHEET_QRS_ADD",
        parentPermission: 'ANSWER_SHEET_QRS',
    },
    ANSWER_SHEET_QRS_EDIT: {
        value: "ANSWER_SHEET_QRS_EDIT",
        parentPermission: 'ANSWER_SHEET_QRS',
    },

    QUESTION_PAPER_BUILDER: {
        value: "QUESTION_PAPER_BUILDER",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    QUESTION_PAPER_BUILDER_SIDEBAR: {
        value: "QUESTION_PAPER_BUILDER_SIDEBAR",
        parentPermission: 'QUESTION_PAPER_BUILDER',        dependentOn: ["QUESTION_PAPER_BUILDER", "QUESTION_PAPER_BUILDER_ADD", "QUESTION_PAPER_BUILDER_EDIT", "QUESTION_PAPER_BUILDER_DELETE", "QUESTION_PAPER_BUILDER_APPROVE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    QUESTION_PAPER_BUILDER_ADD: {
        value: "QUESTION_PAPER_BUILDER_ADD",
        parentPermission: 'QUESTION_PAPER_BUILDER',
        dependentOn: ["SUBJECTS", "SYLLABUS", "BLOOMS_TAXONOMY"],
    },
    QUESTION_PAPER_BUILDER_EDIT: {
        value: "QUESTION_PAPER_BUILDER_EDIT",
        parentPermission: 'QUESTION_PAPER_BUILDER',
        dependentOn: ["SUBJECTS", "SYLLABUS", "BLOOMS_TAXONOMY"],
    },
    QUESTION_PAPER_BUILDER_DELETE: {
        value: "QUESTION_PAPER_BUILDER_DELETE",
        parentPermission: 'QUESTION_PAPER_BUILDER',
    },
    QUESTION_PAPER_BUILDER_APPROVE: {
        value: "QUESTION_PAPER_BUILDER_APPROVE",
        parentPermission: 'QUESTION_PAPER_BUILDER',
    },
    QUESTION_APPROVAL: {
        value: "QUESTION_APPROVAL",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE","DEPARTMENT"],
    },
    QUESTION_APPROVAL_SIDEBAR: {
        value: "QUESTION_APPROVAL_SIDEBAR",
        parentPermission: 'QUESTION_APPROVAL',        dependentOn: ["QUESTION_APPROVAL", "QUESTION_APPROVAL_EDIT", "QUESTION_APPROVAL_APPROVE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    QUESTION_APPROVAL_EDIT: {
        value: "QUESTION_APPROVAL_EDIT",
        parentPermission: 'QUESTION_APPROVAL',
    },
    QUESTION_APPROVAL_APPROVE: {
        value: "QUESTION_APPROVAL_APPROVE",
        parentPermission: 'QUESTION_APPROVAL',
    },
    ASSET_MANAGEMENT: {
        value: "ASSET_MANAGEMENT",
        resource: "assetManagement",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    ASSET_MANAGEMENT_SIDEBAR: {
        value: "ASSET_MANAGEMENT_SIDEBAR",
        parentPermission: 'ASSET_MANAGEMENT',
        dependentOn: ["ASSET_MANAGEMENT_ADD", "ASSET_MANAGEMENT_EDIT", "ASSET_MANAGEMENT_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSET_MANAGEMENT_ADD: {
        value: "ASSET_MANAGEMENT_ADD",
        parentPermission: 'ASSET_MANAGEMENT',
    },
    ASSET_MANAGEMENT_EDIT: {
        value: "ASSET_MANAGEMENT_EDIT",
        parentPermission: 'ASSET_MANAGEMENT',
    },
    ASSET_MANAGEMENT_DELETE: {
        value: "ASSET_MANAGEMENT_DELETE",
        parentPermission: 'ASSET_MANAGEMENT',
    },
    AMC_VENDORS: {
        value: "AMC_VENDORS",
        resource: "amcVendors",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    AMC_VENDORS_SIDEBAR: {
        value: "AMC_VENDORS_SIDEBAR",
        parentPermission: 'AMC_VENDORS',
        dependentOn: ["AMC_VENDORS_ADD", "AMC_VENDORS_EDIT", "AMC_VENDORS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    AMC_VENDORS_ADD: {
        value: "AMC_VENDORS_ADD",
        parentPermission: 'AMC_VENDORS',
    },
    AMC_VENDORS_EDIT: {
        value: "AMC_VENDORS_EDIT",
        parentPermission: 'AMC_VENDORS',
    },
    AMC_VENDORS_DELETE: {
        value: "AMC_VENDORS_DELETE",
        parentPermission: 'AMC_VENDORS',
    },
    AMC_CONTRACTS: {
        value: "AMC_CONTRACTS",
        resource: "amcContracts",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE"]
    },
    AMC_CONTRACTS_SIDEBAR: {
        value: "AMC_CONTRACTS_SIDEBAR",
        parentPermission: 'AMC_CONTRACTS',
        dependentOn: ["AMC_CONTRACTS_ADD", "AMC_CONTRACTS_EDIT", "AMC_CONTRACTS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    AMC_CONTRACTS_ADD: {
        value: "AMC_CONTRACTS_ADD",
        parentPermission: 'AMC_CONTRACTS',
        dependentOn: ["ASSET_MANAGEMENT", "AMC_VENDORS"],
    },
    AMC_CONTRACTS_EDIT: {
        value: "AMC_CONTRACTS_EDIT",
        parentPermission: 'AMC_CONTRACTS',
    },
    AMC_CONTRACTS_DELETE: {
        value: "AMC_CONTRACTS_DELETE",
        parentPermission: 'AMC_CONTRACTS',
    },
    SERVICE_TICKETS: {
        value: "SERVICE_TICKETS",
        resource: "serviceTickets",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    SERVICE_TICKETS_SIDEBAR: {
        value: "SERVICE_TICKETS_SIDEBAR",
        parentPermission: 'SERVICE_TICKETS',
        dependentOn: ["SERVICE_TICKETS_ADD", "SERVICE_TICKETS_EDIT", "SERVICE_TICKETS_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    SERVICE_TICKETS_ADD: {
        value: "SERVICE_TICKETS_ADD",
        parentPermission: 'SERVICE_TICKETS',
        dependentOn: ["ASSET_MANAGEMENT", "AMC_VENDORS"],
    },
    SERVICE_TICKETS_EDIT: {
        value: "SERVICE_TICKETS_EDIT",
        parentPermission: 'SERVICE_TICKETS',
    },
    SERVICE_TICKETS_DELETE: {
        value: "SERVICE_TICKETS_DELETE",
        parentPermission: 'SERVICE_TICKETS',
    },
    ASSET_ISSUE: {
        value: "ASSET_ISSUE",
        resource: "assetIssue",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    ASSET_ISSUE_SIDEBAR: {
        value: "ASSET_ISSUE_SIDEBAR",
        parentPermission: 'ASSET_ISSUE',
        dependentOn: ["ASSET_ISSUE_ADD", "ASSET_ISSUE_EDIT", "ASSET_ISSUE_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSET_ISSUE_ADD: {
        value: "ASSET_ISSUE_ADD",
        parentPermission: 'ASSET_ISSUE',
        dependentOn: ["ASSET_MANAGEMENT", "AMC_VENDORS"],
    },
    ASSET_ISSUE_EDIT: {
        value: "ASSET_ISSUE_EDIT",
        parentPermission: 'ASSET_ISSUE',
    },
    ASSET_ISSUE_DELETE: {
        value: "ASSET_ISSUE_DELETE",
        parentPermission: 'ASSET_ISSUE',
    },
    ASSET_ISSUE_RETURN: {
        value: "ASSET_ISSUE_RETURN",
        resource: "assetIssueReturn",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"]
    },
    ASSET_ISSUE_RETURN_SIDEBAR: {
        value: "ASSET_ISSUE_RETURN_SIDEBAR",
        parentPermission: 'ASSET_ISSUE_RETURN',
        dependentOn: ["ASSET_ISSUE_RETURN_ADD", "ASSET_ISSUE_RETURN_EDIT", "ASSET_ISSUE_RETURN_DELETE", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    ASSET_ISSUE_RETURN_ADD: {
        value: "ASSET_ISSUE_RETURN_ADD",
        parentPermission: 'ASSET_ISSUE_RETURN',
    },
    ASSET_ISSUE_RETURN_EDIT: {
        value: "ASSET_ISSUE_RETURN_EDIT",
        parentPermission: 'ASSET_ISSUE_RETURN',
    },
    ASSET_ISSUE_RETURN_DELETE: {
        value: "ASSET_ISSUE_RETURN_DELETE",
        parentPermission: 'ASSET_ISSUE_RETURN',
    },
    GROUPS_SCOPE: {
        value: "GROUPS_SCOPE",
        possibleScopes: ["UNIVERSITY","CAMPUS","INSTITUTE"],
    },
    GROUPS_SCOPE_SIDEBAR: {
        value: "GROUPS_SCOPE_SIDEBAR",
        parentPermission: 'GROUPS_SCOPE',
    },
    DATE_WISE_TIME_TABLE_ROUTINE: {
        value: "DATE_WISE_TIME_TABLE_ROUTINE",
        possibleScopes: ["UNIVERSITY", "CAMPUS", "INSTITUTE", "DEPARTMENT"],
    },
    DATE_WISE_TIME_TABLE_ROUTINE_SIDEBAR: {
        value: "DATE_WISE_TIME_TABLE_ROUTINE_SIDEBAR",
        parentPermission: 'DATE_WISE_TIME_TABLE_ROUTINE',
    },
    USER_CLASSES: {
        value: "USER_CLASSES",
        possibleScopes: ["MY"],
    },
    MY_CLASSES_SIDEBAR: {
        value: "MY_CLASSES_SIDEBAR",
        parentPermission: 'MY_CLASSES',
    },
    USER_ROUTINE: {
        value: "USER_ROUTINE",
        possibleScopes: ["MY"],
    },
    USER_LECTURES: {
        value: "USER_LECTURES",
        possibleScopes: ["MY"],
    },
    USER_LESSON_PLAN_CREATION: {
        value: "USER_LESSON_PLAN_CREATION",
        possibleScopes: ["MY"],
    },
    USER_LESSON_PLAN_OVERVIEW: {
        value: "USER_LESSON_PLAN_OVERVIEW",
        possibleScopes: ["MY"],
    },
    USER_QUESTION_BANK: {
        value: "USER_QUESTION_BANK",
        possibleScopes: ["MY"],
    },
    USER_QUESTION_PAPERS: {
        value: "USER_QUESTION_PAPERS",
        possibleScopes: ["MY"],
    },
    USER_ISSUED_BOOKS: {
        value: "USER_ISSUED_BOOKS",
        possibleScopes: ["MY"],
    },
    USER_APPLY_LEAVE: {
        value: "USER_APPLY_LEAVE",
        possibleScopes: ["MY"],
    },
    USER_ASSET_ISSUES: {
        value: "USER_ASSET_ISSUES",
        possibleScopes: ["MY"],
    },
    USER_SERVICE_TICKETS: {
        value: "USER_SERVICE_TICKETS",
        possibleScopes: ["MY"],
    },
    USER_EVALUATION: {
        value: "USER_EVALUATION",
        possibleScopes: ["MY"],        dependentOn: ["USER_EVALUATION", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
    USER_INTERNAL_ASSESSMENT: {
        value: "USER_INTERNAL_ASSESSMENT",
        possibleScopes: ["MY"],        dependentOn: ["USER_INTERNAL_ASSESSMENT", "COURSES", "SUBJECTS", "ACADEMIC_YEAR", "SESSION_SETUP"],
    },
};

// Make sure EVERY permission has `possibleScopes`:
//  - a permission with a parentPermission always inherits the parent's list
//  - a top-level permission must declare its own possibleScopes (or possibleScope)
//  - if neither is found, an explicit handled error is thrown
export const resolvePossibleScopes = (perm, permKey = null, seen = new Set()) => {
    if (!perm) {
        throw new Error(`[PermissionScopeError] Invalid or undefined permission: ${permKey}`);
    }
    if (seen.has(perm)) {
        throw new Error(`[PermissionScopeError] Circular parentPermission detected for ${permKey || perm.value}`);
    }
    seen.add(perm);
    if (Array.isArray(perm.possibleScopes) && perm.possibleScopes.length > 0) {
        return perm.possibleScopes;
    }
    if (Array.isArray(perm.possibleScope) && perm.possibleScope.length > 0) {
        return perm.possibleScope;
    }
    if (perm.parentPermission) {
        const parent = PERMISSIONS[perm.parentPermission];
        if (!parent) {
            throw new Error(`[PermissionScopeError] Permission ${permKey || perm.value} references non-existent parent ${perm.parentPermission}`);
        }
        return resolvePossibleScopes(parent, perm.parentPermission, seen);
    }
    throw new Error(`[PermissionScopeError] Permission ${permKey || perm.value} has no possibleScopes defined and does not inherit one from parentPermission.`);
};

for (const [key, perm] of Object.entries(PERMISSIONS)) {
    const scopes = resolvePossibleScopes(perm, key);
    perm.possibleScopes = scopes;
    perm.possibleScope = scopes;
}
