# 📚 University ERP - Backend Module Separation Architecture Guide

> **Document Purpose:** Yeh document poore backend project ke **Module Separation** ka complete map aur reference guide hai. Isse padh kar koi bhi developer ya team member asani se samajh sakta hai ki kaun si file kis module me hai, kaun se modules complete ho chuke hain, aur baaki files ka future plan kya hai.

---

## 📊 Live Migration Progress Scorecard

> **Last Updated:** Current Session  
> **Architecture Pattern:** Feature-Driven Modular Monolith (Express.js + Sequelize)

| Metric | Status | Details |
|---|:---:|---|
| 🎯 **Total Modules** | **13** | Total planned independent domain modules |
| ✅ **Completed Modules** | **13** | `dormitory`, `transport`, `library`, `asset-management`, `organization`, `hrms`, `timetable`, `student`, `iam`, `finance`, `academics`, `examination`, `shared` |
| ⏳ **Remaining Modules** | **0** | All planned modules migrated; legacy root `router/`, `controllers/`, `services/`, `repository/` removed |
| 📈 **Overall Completion** | **100%** | **13 / 13 modules separated & verified in `app.js`** |
| 🎉 **Migration Status** | **Completed** | Slim `app.js` importing only the 13 domain modules |

### Visual Progress:
```text
[████████████████████████] 100% (13 of 13 Modules Completed)
```

---

## 📑 Table of Contents
1. [Architecture Overview](#1-architecture-overview)
2. [Standard Module Pattern](#2-standard-module-pattern)
3. [Module Migration Status](#3-module-migration-status)
4. [Completed Modules (Detailed File Mapping)](#4-completed-modules-detailed-file-mapping)
   - [01. Dormitory (Hostel)](#01-modulesdormitory-)
   - [02. Transport](#02-modulestransport-)
   - [03. Library](#03-moduleslibrary-)
   - [04. Asset Management & AMC](#04-modulesasset-management-)
   - [05. Organization & Campus Setup](#05-modulesorganization-)
   - [06. HRMS (Staff, Faculty & Leaves)](#06-moduleshrms-)
   - [07. Timetable & Attendance](#07-modulestimetable-)
   - [08. Student Lifecycle](#08-modulesstudent-)
   - [09. IAM & Security (Auth, Users, Roles)](#09-modulesiam-)
   - [10. Finance & Fee Management](#10-modulesfinance-)
   - [11. Academics & Curriculum](#11-modulesacademics-)
   - [12. Examination & Evaluation](#12-modulesexamination-)
   - [13. Shared & Infrastructure](#13-modulesshared-)
5. [Migration Rules & Path Conventions](#5-migration-rules--path-conventions)

---

## 1. Architecture Overview

### Pehle (Horizontal Layered Monolith):
Saare 113 routes, 116 controllers, 123 services, aur 145 repositories root folders me flat pade the:
```text
university-be/
├── controllers/    (116 files mixed together)
├── services/       (123 files mixed together)
├── repository/     (145 files mixed together)
├── router/         (100+ files mixed together)
└── app.js          (100+ manual route imports & mounts)
```

### Ab (Feature-Driven Modular Monolith):
Har domain ka apna independent self-contained module hai:
```text
university-be/
├── modules/
│   ├── dormitory/          <-- Hostel, Rooms, Beds
│   ├── transport/          <-- Buses, Routes, Drivers
│   ├── library/            <-- Books, Racks, Circulation
│   ├── asset-management/   <-- Assets, Inventory, AMC
│   ├── organization/       <-- Campus, Buildings, Rooms, Depts
│   ├── hrms/               <-- Staff, Faculty Load, Leaves, Attendance Policy
│   ├── timetable/          <-- Routines, Schedules, Attendance, Holidays
│   ├── student/            <-- Admissions, Academic Groups, Class Sections
│   ├── iam/                <-- Auth, Users, Roles, Permissions
│   ├── finance/            <-- Fees, Billing Schedule, Invoices, Payments
│   ├── academics/          <-- Courses, Subjects, Curriculum, Syllabus
│   ├── examination/        <-- Exam Sessions, Papers, QR, Results
│   └── shared/             <-- CodeMaster, Settings, S3, Jobs, Logs, Audit
├── models/                 <-- Central database models
├── database/               <-- DB configs & migrations
├── utility/                <-- Global utilities
├── middleware/             <-- Global auth & access guards
└── app.js                  <-- Slim app.js importing modules only
```

---

## 2. Standard Module Pattern

Har module ke andar yeh 4 subfolders aur 1 aggregator file hoti hai:

```text
modules/<module-name>/
├── routes/        <-- Express router definitions
├── controllers/   <-- Request validation & HTTP responses
├── services/      <-- Business logic
├── repository/    <-- Sequelize database queries
└── index.js       <-- Module Router Aggregator
```

### Module Aggregator (`index.js`) Pattern:
Module ka `index.js` apne sabhi sub-routes ko mount karke export karta hai:
```javascript
import { Router } from "express";
import subRoute1 from "./routes/subRoute1.js";
import subRoute2 from "./routes/subRoute2.js";

const moduleRouter = Router();

moduleRouter.use("/subPath1", subRoute1);
moduleRouter.use("/subPath2", subRoute2);

export default moduleRouter;
```

### `app.js` Integration:
`app.js` me sirf 1 line se poora module mount ho jata hai:
```javascript
import customModule from "./modules/<module-name>/index.js";
// ...
app.use(customModule);
```

---

## 3. Module Migration Status

> 📌 **Summary Stats:** **Total Modules: 13** | **Completed: 13 (100%)** | **Remaining: 0 (0%)**  
> 🟢 **Completed (13):** `dormitory`, `transport`, `library`, `asset-management`, `organization`, `hrms`, `timetable`, `student`, `iam`, `finance`, `academics`, `examination`, `shared`

| # | Module Name | Scope / Responsibility | Files Count | Status |
|---|---|---|---|---|
| **01** | `dormitory` | Hostel buildings, room types, beds | 12 files | ✅ **Completed** |
| **02** | `transport` | Buses, routes, vehicle assignments | 12 files | ✅ **Completed** |
| **03** | `library` | Books catalog, racks, issue/return | 15 files | ✅ **Completed** |
| **04** | `asset-management` | Assets, categories, issues, AMC vendors & tickets | 26 files | ✅ **Completed** |
| **05** | `organization` | Campus, institutes, buildings, rooms, departments | 40 files | ✅ **Completed** |
| **06** | `hrms` | Staff, faculty load, leave & attendance policies, approvals | 54 files | ✅ **Completed** |
| **07** | `timetable` | Timetable generation, periods, attendance | 24 files | ✅ **Completed** |
| **08** | `student` | Admissions, profiles, academic groups, class sections | 22 files | ✅ **Completed** |
| **09** | `iam` | Authentication, users, roles, permissions, sessions | 33 files | ✅ **Completed** |
| **10** | `finance` | Fees, billing schedule, invoices, payments | 37 files | ✅ **Completed** |
| **11** | `academics` | Courses, subjects, syllabus, curriculum, electives | 93 files | ✅ **Completed** |
| **12** | `examination` | Exam sessions, papers, evaluation, results | 98 files | ✅ **Completed** |
| **13** | `shared` | CodeMaster, settings, S3 files, logs, BullMQ jobs | 48 files | ✅ **Completed** |

---

## 4. Completed Modules (Detailed File Mapping)

### 01. `modules/dormitory/` ✅
- **Responsibility:** Hostel management, room categories, bed allocations.
- **Endpoints Mounted:** `/dormitoryRoomType`, `/dormitoryList`, `/addDormitory`

| Layer | Files |
|---|---|
| **Routes** | `routes/addDormitoryRoute.js`, `routes/dormitoryListRoute.js`, `routes/roomTypeRoute.js` |
| **Controllers** | `controllers/addDormitoryController.js`, `controllers/dormitoryListController.js`, `controllers/roomTypeController.js` |
| **Services** | `services/addDormitoryServices.js`, `services/dormitoryListServices.js`, `services/roomTypeServices.js` |
| **Repository** | `repository/addDormitoryRepository.js`, `repository/dormitoryListRepository.js`, `repository/roomTypeRepository.js` |
| **Aggregator** | `index.js` |
| **DB Models** | `models/roomTypeModel.js`, `models/dormitoryListModel.js`, `models/addDormitoryModel.js` |

---

### 02. `modules/transport/` ✅
- **Responsibility:** College bus routes, vehicle fleets, driver assignments.
- **Endpoints Mounted:** `/transportRoute`, `/vehicle`, `/assignVehicle`

| Layer | Files |
|---|---|
| **Routes** | `routes/transportRoute.js`, `routes/vehicleRoute.js`, `routes/assignVehicleRoute.js` |
| **Controllers** | `controllers/transportRouteController.js`, `controllers/vehicleController.js`, `controllers/assignVehicleController.js` |
| **Services** | `services/transportRouteService.js`, `services/vehicleServices.js`, `services/assignVehicleServices.js` |
| **Repository** | `repository/transportRouteRepository.js`, `repository/vehicleRepository.js`, `repository/assignVehicleRepository.js` |
| **Aggregator** | `index.js` |
| **DB Models** | `models/transportRouteModel.js`, `models/vehicleModel.js`, `models/assignVehicleModel.js` |

---

### 03. `modules/library/` ✅
- **Responsibility:** Physical rack structures, book catalogs, Excel bulk imports, circulation (Issue/Return).
- **Endpoints Mounted:** `/libraryCreation`, `/libraryStructure`, `/libraryIssueBook`

| Layer | Files |
|---|---|
| **Routes** | `routes/libraryCreationRoute.js`, `routes/libraryStructureRoute.js`, `routes/libraryIssueBookTransactionRoute.js` |
| **Controllers** | `controllers/libraryCreationController.js`, `controllers/libraryStructureController.js`, `controllers/libraryIssueBookTransactionController.js` |
| **Services** | `services/libraryCreationServices.js`, `services/libraryStructureService.js`, `services/libraryIssueBookTransactionServices.js`, `services/libraryBookBulkUploadServices.js` |
| **Repository** | `repository/libraryCreationRepository.js`, `repository/libraryStructureRepository.js`, `repository/libraryIssueBookTransactionRepository.js`, `repository/libraryBookBulkUploadRepository.js` |
| **Aggregator** | `index.js` |
| **DB Models** | `models/libraryCreationModel.js`, `models/libraryFloorModel.js`, `models/libraryAisleModel.js`, `models/libraryRackModel.js`, `models/libraryRowModel.js`, `models/libraryBookModel.js`, `models/libraryBookInventoryModel.js`, `models/libraryCategoryModel.js`, `models/libraryBookCategoryMappingModel.js`, `models/libraryBookSubjectMappingModel.js`, `models/libraryIssueBookTransactionModel.js`, `models/libraryBookIssueInventoryItemModel.js`, `models/libraryReturnBookTransactionModel.js`, `models/libraryAuthorityModel.js` |

---

### 04. `modules/asset-management/` ✅
- **Responsibility:** College assets, categorization, inventory issue & return, vendor AMC contracts, maintenance tickets.
- **Endpoints Mounted:** `/assetCategory`, `/asset`, `/assetIssue`, `/amcVendor`, `/amcContract`, `/serviceTicket`

| Layer | Files |
|---|---|
| **Routes** | `routes/assetCategoryRoute.js`, `routes/assetRoute.js`, `routes/assetIssueRoute.js`, `routes/amcVendorRoute.js`, `routes/amcContractRoute.js`, `routes/amcServiceTicketRoute.js` |
| **Controllers** | `controllers/assetCategoryController.js`, `controllers/assetController.js`, `controllers/assetIssueController.js`, `controllers/amcVendorController.js`, `controllers/amcContractController.js`, `controllers/amcServiceTicketController.js` |
| **Services** | `services/assetCategoryServices.js`, `services/assetServices.js`, `services/assetIssueServices.js`, `services/assetReturnServices.js`, `services/amcVendorServices.js`, `services/amcContractServices.js`, `services/amcServiceTicketServices.js` |
| **Repository** | `repository/assetCategoryRepository.js`, `repository/assetRepository.js`, `repository/assetIssueRepository.js`, `repository/assetReturnRepository.js`, `repository/amcVendorRepository.js`, `repository/amcContractRepository.js`, `repository/amcServiceTicketRepository.js` |
| **Aggregator** | `index.js` |
| **DB Models** | `models/assetCategoryModel.js`, `models/assetModel.js`, `models/assetInventoryModel.js`, `models/assetIssueTransactionModel.js`, `models/assetIssueInventoryItemModel.js`, `models/assetReturnTransactionModel.js`, `models/amcVendorModel.js`, `models/amcContractModel.js`, `models/amcServiceTicketModel.js` |

---

### 05. `modules/organization/` ✅
- **Responsibility:** Campus hierarchy, institutes, buildings, floors, classrooms, departments, staff, positions, governance bodies.
- **Endpoints Mounted:** `/campus`, `/institute`, `/head`, `/building`, `/governanceBody`, `/floor`, `/department`, `/staff`, `/departmentPosition`, `/classRoom`

| Layer | Files |
|---|---|
| **Routes** | `routes/campusRoute.js`, `routes/instituteRoute.js`, `routes/buildingRoute.js`, `routes/floorRoute.js`, `routes/classRoomRoute.js`, `routes/departmentRoute.js`, `routes/departmentPositionsRoute.js`, `routes/governanceBodyRoute.js`, `routes/headRoute.js`, `routes/staffRoute.js` |
| **Controllers** | `controllers/campusController.js`, `controllers/instituteController.js`, `controllers/buildingController.js`, `controllers/floorController.js`, `controllers/classRoomController.js`, `controllers/departmentController.js`, `controllers/departmentPositionsController.js`, `controllers/governanceBodyController.js`, `controllers/headController.js`, `controllers/staffController.js` |
| **Services** | `services/campusService.js`, `services/instituteService.js`, `services/buildingServices.js`, `services/floorServices.js`, `services/classRoomServices.js`, `services/departmentService.js`, `services/departmentPositionsService.js`, `services/governanceBodyService.js`, `services/headServices.js`, `services/staffServices.js` |
| **Repository** | `repository/campusRepository.js`, `repository/instituteRepository.js`, `repository/buildingRepository.js`, `repository/floorRepository.js`, `repository/classRoomRepository.js`, `repository/departmentRepository.js`, `repository/departmentPositionsRepository.js`, `repository/governanceBodyRepository.js`, `repository/headRepository.js`, `repository/staffRepository.js` |
| **Aggregator** | `index.js` |
| **DB Models** | `models/campusModel.js`, `models/instituteModel.js`, `models/buildingModel.js`, `models/floorModel.js`, `models/classRoomModel.js`, `models/departmentModel.js`, `models/departmentPositionsModel.js`, `models/governanceBodyModel.js`, `models/headModel.js`, `models/staffModel.js` |

---

### 06. `modules/hrms/` ✅
- **Responsibility:** Employee profiles & metadata, teacher-subject mapping, substitute teachers, faculty workload, attendance policies, leave policies, requests & approval workflows.
- **Endpoints Mounted:** `/employee`, `/teacher`, `/teacherSubstitute`, `/faculityLoad`, `/leave-policies`, `/leave-types`, `/leave-requests`, `/approval-requests`, `/leave-balance`, `/attendancePolicy`

| Layer | Files |
|---|---|
| **Routes** | `routes/employeeRoute.js`, `routes/teacherMappingRoute.js`, `routes/teacherSubstituteRoute.js`, `routes/faculityLoadRoute.js`, `routes/leavePolicyRouter.js`, `routes/leaveTypeRouter.js`, `routes/leaveRequestRouter.js`, `routes/approvalRequestRouter.js`, `routes/leaveBalanceRouter.js`, `routes/attendancePolicyRoute.js` |
| **Controllers** | `controllers/employeeController.js`, `controllers/teacherMappingController.js`, `controllers/teacherSubstituteController.js`, `controllers/faculityLoadController.js`, `controllers/leavePolicyController.js`, `controllers/leaveRequestController.js`, `controllers/approvalRequestController.js`, `controllers/leaveBalanceController.js`, `controllers/attendancePolicyController.js` |
| **Services** | `services/employeeServices.js`, `services/teacherMappingServices.js`, `services/teacherSubstituteServices.js`, `services/faculityService.js`, `services/leavePolicyService.js`, `services/leaveRequestService.js`, `services/approvalRequestService.js`, `services/leaveBalanceService.js`, `services/attendancePolicyService.js` |
| **Repository** | `repository/employeeRepository.js`, `repository/employee*Repository.js` (16 sub-repos: Address, Office, Role, Skill, Document, Qualification, Experience, Achievement, Ward, Activity, Reference, Research, LongLeave, MetaData, Files, Schedule), `repository/teacherSubjectMappingRepository.js`, `repository/teacherSectionMappingRepository.js`, `repository/teacherSubstituteRepository.js`, `repository/faculityLoadRepository.js`, `repository/leavePolicyRepository.js`, `repository/leaveRequestRepository.js`, `repository/approvalRequestRepository.js`, `repository/leaveBalanceRepository.js`, `repository/attendancePolicyRepository.js` |
| **Aggregator** | `index.js` |

---

### 07. `modules/timetable/` ✅
- **Responsibility:** Timetable structure definitions, week cell routines, publish routines, academic group routines, student attendance tracking, holidays, and college schedules.
- **Endpoints Mounted:** `/timeTable`, `/timeTableCreate`, `/timetableAcademicGroup`, `/attendance`, `/holiday`, `/schedule`

| Layer | Files |
|---|---|
| **Routes** | `routes/timeTableRoute.js`, `routes/timeTableCreateRoute.js`, `routes/timetableAcademicGroupRoute.js`, `routes/attendanceRoute.js`, `routes/holidayRoute.js`, `routes/scheduleRoute.js` |
| **Controllers** | `controllers/timeTableController.js`, `controllers/timeTableCreateController.js`, `controllers/timetableAcademicGroupController.js`, `controllers/attendanceController.js`, `controllers/holidayController.js`, `controllers/scheduleController.js` |
| **Services** | `services/timeTableServices.js`, `services/timeTableCreateServices.js`, `services/attendanceServices.js`, `services/holidayServices.js`, `services/scheduleServices.js` |
| **Repository** | `repository/timeTableRepository.js`, `repository/timeTablecreateRepository.js`, `repository/attendanceRepository.js`, `repository/holidayRepository.js`, `repository/scheduleRepository.js` |
| **Aggregator** | `index.js` |

---

### 08. `modules/student/` ✅
- **Responsibility:** Student admission lifecycle, personal profiles, Excel imports, fee plan mapping, academic groups & cascading routines, class sections & academic progression, previous academic records, and cohort student counts.
- **Endpoints Mounted:** `/student`, `/academicGroup`, `/classSections`, `/previousAcademic`

| Layer | Files |
|---|---|
| **Routes** | `routes/studentRoute.js`, `routes/academicGroupRoute.js`, `routes/classSectionRoute.js`, `routes/previousAcademicRoute.js` |
| **Controllers** | `controllers/studentController.js`, `controllers/academicGroupController.js`, `controllers/classSectionController.js`, `controllers/previousAcademicController.js` |
| **Services** | `services/studentService.js`, `services/academicGroupService.js`, `services/academicGroupScopeService.js`, `services/classSectionServices.js`, `services/previousAcademicService.js`, `services/studentCountServices.js` |
| **Repository** | `repository/studentRepository.js`, `repository/academicGroupRepository.js`, `repository/academicGroupScopeRepository.js`, `repository/classSectionTermRepository.js`, `repository/previousAcademicRepository.js`, `repository/studentClassSectionsHistoryRepository.js`, `repository/studentCountRepository.js` |
| **Aggregator** | `index.js` |

---

### 09. `modules/iam/` ✅
- **Responsibility:** Authentication, login/logout, JWT refresh token rotation & active sessions, users, roles, permissions, authorization checks, and legacy sub-account files.
- **Endpoints Mounted:** `/user`, `/role`, `/permission`, `/rolePermissions`, `/userRolePermission`, `/authorization` *(Note: `subAccountRoute.js` moved here for completeness, kept unmounted as `/subAccount` was consolidated into `/department`)*

| Layer | Files |
|---|---|
| **Routes** | `routes/userRoute.js`, `routes/roleRoute.js`, `routes/permissionRoute.js`, `routes/rolePermissionsRoute.js`, `routes/userRolePermissionRoute.js`, `routes/userPermissionRoute.js`, `routes/subAccountRoute.js` |
| **Controllers** | `controllers/userController.js`, `controllers/roleController.js`, `controllers/permissionController.js`, `controllers/rolePermissionsController.js`, `controllers/userRolePermissionController.js`, `controllers/userPermissionController.js`, `controllers/subAccountController.js` |
| **Services** | `services/authService.js`, `services/userServices.js`, `services/roleServices.js`, `services/permissionService.js`, `services/rolePermissionsService.js`, `services/userRolePermissionService.js`, `services/userRoleService.js`, `services/userPermissionService.js`, `services/subAccountServices.js` |
| **Repository** | `repository/userRepository.js`, `repository/refreshTokenRepository.js`, `repository/roleRepository.js`, `repository/permissionRepository.js`, `repository/rolePermissionsRepository.js`, `repository/userRolePermissionRepository.js`, `repository/userRoleRepository.js`, `repository/userPermissionRepository.js`, `repository/subAccountRepository.js` |
| **Aggregator** | `index.js` |

---

### 10. `modules/finance/` ✅
- **Responsibility:** Fee structures, categories, catalog, fee plans, policies, billing schedules, payment terms, student fee invoices, fee payments/receipts, and student billing breakdowns.
- **Endpoints Mounted:** `/feeTypeCategory`, `/feeTypeCatalog`, `/feePlanItem`, `/feePolicy`, `/billingSchedule`, `/billingSchedulePaymentTerms`, `/studentFeeInvoice`, `/studentFeePayment`, `/studentBillingBreakdown`

| Layer | Files |
|---|---|
| **Routes** | `routes/feeTypeCategoryRoute.js`, `routes/feeTypeCatalogRoute.js`, `routes/feePlanItemRoute.js`, `routes/feePolicyRoute.js`, `routes/billingScheduleRoute.js`, `routes/billingSchedulePaymentTermsRoute.js`, `routes/studentFeeInvoiceRoute.js`, `routes/studentFeePaymentRoute.js`, `routes/studentBillingBreakdownRoute.js` |
| **Controllers** | `controllers/feeTypeCategoryController.js`, `controllers/feeTypeCatalogController.js`, `controllers/feePlanItemController.js`, `controllers/feePolicyController.js`, `controllers/billingScheduleController.js`, `controllers/billingSchedulePaymentTermsController.js`, `controllers/studentFeeInvoiceController.js`, `controllers/studentFeePaymentController.js`, `controllers/studentBillingBreakdownController.js` |
| **Services** | `services/feeTypeCategoryServices.js`, `services/feeTypeCatalogServices.js`, `services/feePlanItemServices.js`, `services/feePolicyServices.js`, `services/billingScheduleServices.js`, `services/billingSchedulePaymentTermsServices.js`, `services/studentFeeInvoiceServices.js`, `services/studentFeePaymentServices.js`, `services/studentBillingBreakdownServices.js` |
| **Repository** | `repository/feeTypeCategoryRepository.js`, `repository/feeTypeCatalogRepository.js`, `repository/feePlanItemRepository.js`, `repository/feePolicyRepository.js`, `repository/billingScheduleRepository.js`, `repository/billingSchedulePaymentTermsRepository.js`, `repository/studentFeeInvoiceRepository.js`, `repository/studentFeePaymentRepository.js`, `repository/studentBillingBreakdownRepository.js` |
| **Aggregator** | `index.js` |

---

### 11. `modules/academics/` ✅
- **Responsibility:** Academic years, sessions, batches, terms, courses, specializations, subjects, subject components, weightage, curriculums, elective pools/requirements/assignments, academic regulations, credits, syllabi, lesson plans, lecture windows, PO & CO.
- **Endpoints Mounted:** `/specialization`, `/acedmicYear`, `/course`, `/academicRegulation`, `/credit`, `/session`, `/subject`, `/terms`, `/syllabus`, `/subjectWeightage`, `/electiveSubject`, `/lesson`, `/lecture`, `/po`, `/co`, `/api/curriculums`, `/curriculumCategory`, `/api/curriculum-categories`, `/subjectComponent`, `/api/subject-components`, `/courseComponent`, `/electivePool`, `/api/elective-pools`, `/curriculumElectiveRequirement`, `/api/curriculum-elective-requirements`, `/curriculumElectiveAssignment`, `/api/curriculum-elective-assignments`

| Layer | Files |
|---|---|
| **Routes** | `routes/academicRegulationRoute.js`, `routes/acedmicYearRoute.js`, `routes/coRoute.js`, `routes/courseRoute.js`, `routes/creditRoute.js`, `routes/curriculumCategoryRoute.js`, `routes/curriculumElectiveAssignmentRoute.js`, `routes/curriculumElectiveRequirementRoute.js`, `routes/curriculumRoute.js`, `routes/electivePoolRoute.js`, `routes/electiveSubjectRoute.js`, `routes/lectureRoute.js`, `routes/lessonRoute.js`, `routes/poRoute.js`, `routes/sessionRoute.js`, `routes/specializationRoute.js`, `routes/subjectComponentRoute.js`, `routes/subjectRoute.js`, `routes/subjectWeightageRoute.js`, `routes/syllabusRoute.js`, `routes/termsRoute.js` |
| **Controllers** | `controllers/academicRegulationController.js`, `controllers/acedmicYearController.js`, `controllers/batchController.js`, `controllers/coController.js`, `controllers/courseController.js`, `controllers/creditController.js`, `controllers/curriculumCategoryController.js`, `controllers/curriculumController.js`, `controllers/curriculumElectiveAssignmentController.js`, `controllers/curriculumElectiveRequirementController.js`, `controllers/electivePoolController.js`, `controllers/electivePoolSubjectMappingController.js`, `controllers/electiveSubjectController.js`, `controllers/lectureWindowController.js`, `controllers/lessonController.js`, `controllers/poController.js`, `controllers/sessionController.js`, `controllers/specializationController.js`, `controllers/subjectComponentController.js`, `controllers/subjectController.js`, `controllers/subjectWeightageController.js`, `controllers/syllabusController.js`, `controllers/termsController.js` |
| **Services** | `services/academicRegulationService.js`, `services/acedmicYearServices.js`, `services/batchService.js`, `services/coServices.js`, `services/courseService.js`, `services/creditServices.js`, `services/curriculumBatchTermServices.js`, `services/curriculumCategoryServices.js`, `services/curriculumElectiveAssignmentServices.js`, `services/curriculumElectiveRequirementServices.js`, `services/curriculumService.js`, `services/electivePoolServices.js`, `services/electivePoolSubjectMappingServices.js`, `services/electiveSubjectService.js`, `services/lectureWindowServices.js`, `services/lessonServices.js`, `services/poServices.js`, `services/sesssionServices.js`, `services/specializationService.js`, `services/subjectComponentServices.js`, `services/subjectService.js`, `services/subjectWeightageServices.js`, `services/syllabusServices.js`, `services/termsService.js` |
| **Repository** | `repository/academicRegulationRepository.js`, `repository/acedmicYearRepository.js`, `repository/batchRepository.js`, `repository/coRepository.js`, `repository/courseRepository.js`, `repository/creditRepository.js`, `repository/curriculumBatchTermRepository.js`, `repository/curriculumCategoryRepository.js`, `repository/curriculumElectiveAssignmentRepository.js`, `repository/curriculumElectiveRequirementRepository.js`, `repository/curriculumRepository.js`, `repository/electivePoolRepository.js`, `repository/electivePoolSubjectMappingRepository.js`, `repository/electiveSubjectRepository.js`, `repository/lectureWindowRepository.js`, `repository/lessonRepository.js`, `repository/poRepository.js`, `repository/sessionRepository.js`, `repository/specializationRepository.js`, `repository/subjectComponentRepository.js`, `repository/subjectRepository.js`, `repository/subjectWeightageRepository.js`, `repository/syllabusRepository.js`, `repository/termsRepository.js` |
| **Aggregator** | `index.js` |

---

### 12. `modules/examination/` ✅
- **Responsibility:** Exam sessions, session eligibility, slot mappings, exam schedules, room capacity, setup types, exam structures, material bundles, question banks, question papers & blueprints, invigilator & teacher assignments, exam attendance, student hall tickets, answer sheet QR splitting & annotations, assessment plans, internal assessments, grading schemas, evaluations, results & exam operations.
- **Endpoints Mounted:** `/questionPaper`, `/questionBank`, `/examSetupType`, `/gradingSchemas`, `/assessmentPlan`, `/evalution`, `/resultStudent`, `/teacherExamAssignment`, `/questionPaperBlueprint`, `/examinationSession`, `/examinationSessionSlot`, `/examInvigilatorAssignment`, `/examSchedule`, `/examStructure`, `/examScheduleMapping`, `/internalAssessment`, `/examAttendance`, `/examRoomMaterialBundle`, `/studentHallTicket`, `/answerSheetQr`, `/examResult`, `/examOperations`

| Layer | Files |
|---|---|
| **Routes** | `routes/answerSheetQrRoute.js`, `routes/assessmentPlanRoute.js`, `routes/evalutionRoute.js`, `routes/examAttendanceRoute.js`, `routes/examinationSessionRoute.js`, `routes/examinationSessionSlotRoute.js`, `routes/examInvigilatorAssignmentRoute.js`, `routes/examOperationsRoute.js`, `routes/examResultRoute.js`, `routes/examRoomMaterialBundleRoute.js`, `routes/examScheduleRoute.js`, `routes/examSetupTypeRoute.js`, `routes/examStructureRoute.js`, `routes/examStructureScheduleMappingRoute.js`, `routes/gradingSchemasRouter.js`, `routes/internalAssessmentRoute.js`, `routes/questionBankRoute.js`, `routes/questionPaperBlueprintRoute.js`, `routes/questionPaperRoute.js`, `routes/resultStudentRoutes.js`, `routes/studentHallTicketRoute.js`, `routes/teacherExamAssignmentRoute.js` |
| **Controllers** | `controllers/answerSheetQrController.js`, `controllers/assessmentPlanController.js`, `controllers/evalutionController.js`, `controllers/examAttendanceController.js`, `controllers/examinationSessionController.js`, `controllers/examinationSessionSlotController.js`, `controllers/examInvigilatorAssignmentController.js`, `controllers/examOperationsController.js`, `controllers/examResultController.js`, `controllers/examRoomMaterialBundleController.js`, `controllers/examScheduleController.js`, `controllers/examScheduleRoomCapacityController.js`, `controllers/examSetupTypeController.js`, `controllers/examStructureController.js`, `controllers/examStructureScheduleMappingController.js`, `controllers/gradingSchemaController.js`, `controllers/internalAssessmentController.js`, `controllers/questionBankController.js`, `controllers/questionPaperBlueprintController.js`, `controllers/questionPaperController.js`, `controllers/resultStudentsController.js`, `controllers/studentHallTicketController.js`, `controllers/teacherExamAssignmentController.js` |
| **Services** | `services/answerSheetQrServices.js`, `services/answerSheetSplitterServices.js`, `services/assessmentPlanService.js`, `services/evalutionService.js`, `services/examAttendanceService.js`, `services/examinationSessionEligibilityServices.js`, `services/examinationSessionServices.js`, `services/examinationSessionSlotServices.js`, `services/examInvigilatorAssignmentServices.js`, `services/examOperationsServices.js`, `services/examResultServices.js`, `services/examRoomMaterialBundleService.js`, `services/examScheduleRoomCapacityServices.js`, `services/examScheduleServices.js`, `services/examSetupTypeServices.js`, `services/examStructureScheduleMappingServices.js`, `services/examStructureServices.js`, `services/gradingSchemaService.js`, `services/internalAssessmentService.js`, `services/questionBankServices.js`, `services/questionPaperBlueprintServices.js`, `services/questionPaperServices.js`, `services/resultStudentsService.js`, `services/studentHallTicketServices.js`, `services/teacherExamAssignmentServices.js` |
| **Repository** | `repository/answerSheetAnnotationRepository.js`, `repository/answerSheetQrRepository.js`, `repository/assessmentEvaluationRepository.js`, `repository/assessmentPlanRepository.js`, `repository/evalutionRepository.js`, `repository/examAttendanceRepository.js`, `repository/examinationSessionEligibilityRepository.js`, `repository/examinationSessionRepository.js`, `repository/examinationSessionSlotRepository.js`, `repository/examInvigilatorAssignmentRepository.js`, `repository/examOperationsRepository.js`, `repository/examResultRepository.js`, `repository/examRoomMaterialBundleRepository.js`, `repository/examScheduleRepository.js`, `repository/examScheduleRoomCapacityRepository.js`, `repository/examSessionAnswerSheetRepository.js`, `repository/examSetupTypeRepository.js`, `repository/examStructureRepository.js`, `repository/examStructureScheduleMappingRepository.js`, `repository/gradingSchemaRepository.js`, `repository/internalAssessmentRepository.js`, `repository/pdfSplitJobRepository.js`, `repository/questionBankRepository.js`, `repository/questionPaperBlueprintRepository.js`, `repository/questionPaperRepository.js`, `repository/studentHallTicketRepository.js`, `repository/teacherExamAssignmentRepository.js` |
| **Aggregator** | `index.js` |

---

### 13. `modules/shared/` ✅
- **Responsibility:** Shared platform infrastructure, main bootstrap/setup, global settings, options, code master, notices, dashboards, S3 file uploads, file downloads, request & audit event logs, and BullMQ jobs/job settings.
- **Endpoints Mounted:** `/api/logs`, `/api/audit-logs`, `/dashboard`, `/options`, `/notice`, `/fileUpload`, `/main`, `/setting`, `/download`, `/codeMaster`, `/jobSetting`, `/jobs`

| Layer | Files |
|---|---|
| **Routes** | `routes/auditLogRoute.js`, `routes/codeMasterRoute.js`, `routes/dashboardRoute.js`, `routes/downloadRoute.js`, `routes/jobRoutes.js`, `routes/jobSettingsRoutes.js`, `routes/logsRoute.js`, `routes/mainRoute.js`, `routes/noticeRoute.js`, `routes/optionsRoute.js`, `routes/s3FileRoute.js`, `routes/settingRoute.js` |
| **Controllers** | `controllers/auditLogController.js`, `controllers/codeMasterController.js`, `controllers/dashboardController.js`, `controllers/downloadController.js`, `controllers/jobController.js`, `controllers/jobSettingsController.js`, `controllers/logsController.js`, `controllers/mainController.js`, `controllers/noticeController.js`, `controllers/optionsController.js`, `controllers/s3FileController.js`, `controllers/settingController.js` |
| **Services** | `services/auditLogService.js`, `services/codeMasterServices.js`, `services/dashboardServices.js`, `services/jobService.js`, `services/jobSettingsService.js`, `services/mainServices.js`, `services/noticeServices.js`, `services/optionsServices.js`, `services/requestLoggerService.js`, `services/s3FileService.js`, `services/settingServices.js` |
| **Repository** | `repository/codeMasterRepository.js`, `repository/collegeRepository.js`, `repository/dashboardRepository.js`, `repository/eventLogRepository.js`, `repository/eventRepository.js`, `repository/jobRepository.js`, `repository/jobSettingsRepository.js`, `repository/mainRepository.js`, `repository/noticeRepository.js`, `repository/optionsRepository.js`, `repository/s3FileRepository.js`, `repository/settingRepository.js` |
| **Aggregator** | `index.js` |

---

## 5. Migration Rules & Path Conventions

Jab bhi koi nayi file kisi module ke andar shift hoti hai, to relative imports ko is table ke anusaar update karein:

| Purana Import (Root Folder se) | Naya Import (`modules/<module>/` ke andar se) |
|---|---|
| `from "../models/index.js"` | `from "../../../models/index.js"` |
| `from "../database/sequelizeConfig.js"` | `from "../../../database/sequelizeConfig.js"` |
| `from "../utility/scoped.js"` | `from "../../../utility/scoped.js"` |
| `from "../utility/<helper>.js"` | `from "../../../utility/<helper>.js"` |
| `from "../middleware/authUser.js"` | `from "../../../middleware/authUser.js"` |
| `from "../middleware/checkAccess.js"` | `from "../../../middleware/checkAccess.js"` |
| `from "../const/permissions.js"` | `from "../../../const/permissions.js"` |
| `from "../constant.js"` | `from "../../../constant.js"` |
| **Sibling Controller:** `from "../services/..."` | `from "../services/..."` *(No change, same level)* |
| **Sibling Service:** `from "../repository/..."` | `from "../repository/..."` *(No change, same level)* |

---

*Last Updated: 2026-12-01*

