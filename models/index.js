
import sequelize from "../database/sequelizeConfig.js";
import curriculumModel from "./curriculumModel.js";
import curriculumCategoryModel from "./curriculumCategoryModel.js";
import subjectComponentModel from "./subjectComponentModel.js";
import subjectComponentMappingModel from "./subjectComponentMappingModel.js";
import electivePoolModel from "./electivePoolModel.js";
import electivePoolSubjectMappingModel from "./electivePoolSubjectMappingModel.js";
import curriculumElectiveRequirementModel from "./curriculumElectiveRequirementModel.js";
import curriculumElectiveAssignmentModel from "./curriculumElectiveAssignmentModel.js";
import curriculumSubjectTermMappingModel from "./curriculumSubjectTermMappingModel.js";
import curriculumBatchMappingModel from "./curriculumBatchMappingModel.js";
import curriculumBatchTermMappingModel from "./curriculumBatchTermMappingModel.js";
import settingModel from "./settingModel.js";
import assessmentPlanModel from "./assessmentPlanModel.js";
import assessmentPlanComponentModel from "./assessmentPlanComponentModel.js";
import assessmentPlanSubjectMappingModel from "./assessmentPlanSubjectMappingModel.js";
import universityModel from "./universityModel.js";
import campusModel from "./campusModel.js";
import instituteModel from "./instituteModel.js";
import affiliatedIniversityModel from "./affiliatedUniversityModel.js";
import courseModel from "./courseModel.js";
import studentModel from "./studentModel.js";
import specializationModel from "./specializationModel.js";
import semesterModel from "./semesterModel.js";
import subjectModel from "./subjectModel.js";
import studentsEntranceDetail from "./studentsEntranceDetailModel.js";
import studentsAddress from "./studentsAddressModel.js";
import studentCorsAddressModel from "./studentCorsAddressModel.js";
import subjectMapperModel from "./subjectMapperModel.js";
import employeeCodeMaster from "./employeeCodeMasterModel.js";
import employeeCodeMasterType from "./employeeCodeMasterTypeModel.js";
import classSectionModel from "./classSectionModel.js";
import classSectionTermModel from "./classSectionTermModel.js";
import classSubjectMapperModel from "./classSubjectMapperModel.js";
import studentElectiveSubjectModel from "./studentElectiveSubjectModel.js";
import studentMetaData from "./studentMetaData.js";
import studentClassSectionsHistoryModel from "./studentClassSectionsHistoryModel.js";
import userModel from "./userModel.js";
import refreshTokenModel from "./refreshTokenModel.js";
import employeeModel from "./employeeModel.js";
import employeeAddressModel from "./employeeAddressModel.js";
import employeeCorAddressModel from "./employeeCorAddressModel.js";
import employeeOfficeModel from "./employeeOfficeModel.js";
import emplopeeRoleModel from "./employeeRoleModel.js";
import employeeSkillModel from "./employeeSkill.js";
import employeeDocumentsModel from "./employeeDocumentsModel.js";
import employeeQualificationModel from "./employeeQualificationModel.js";
import employeeExperianceModel from "./employeeExperianceModel.js";
import employeeAchievementModel from "./employeeAchievement.js";
import employeeWardModel from "./employeeWardModel.js";
import employeeActivityModel from "./employeeActivityModel.js";
import employeeReferenceModel from "./employeeReferenceModel.js";
import employeeResearchModel from "./employeeResearchModel.js";
import employeeLongLeaveModel from "./employeeLongLeaveModel.js";
import employeeMetaDataModel from "./employeeMetaDataModel.js";
import employeeFilesModel from "./employeeFilesModel.js";
import teacherSubjectMappingModel from "./teacherSubjectMappingModel.js";
import teacherSectionMappingModel from "./teacherSectionMappingModel.js";
import libraryCreationModel from "./libraryCreationModel.js";
import libraryAuthorityModel from "./libraryAuthorityModel.js";
import timeTableStructureModel from "./timeTableStructureModel.js";
import timeTableStructureCourseModel from "./timeTableStructureCourseModel.js";
import timeTableStructurePeriodsModel from "./timeTableStructurePeriodsModel.js";
import timeTableStructureVariantModel from "./timeTableStructureVariantModel.js";
import timeTableStructureVariantPeriodsModel from "./timeTableStructureVariantPeriodsModel.js";
import timeTableStructureVariantCourseMappingModel from "./timeTableStructureVariantCourseMappingModel.js";
import faculityLoadModel from "./faculityLoadModel.js";
import timeTableRoutineModel from "./timeTableRoutineModel.js";
import classScheduleModel from "./classScheduleModel.js";
import timeTableCellModel from "./timeTableCellModel.js";
import timeTableCellTeachersModel from "./timeTableCellTeachersModel.js";
import timeTableCellDateWiseModel from "./timeTableCellDateWiseModel.js";
import timeTableCellTeachersDateWiseModel from "./timeTableCellTeachersDateWiseModel.js";
import attendanceModel from "./attendanceModel.js";
import classRoomModel from "./classRoomModel.js";
import feeTypeCategoryModel from "./feeTypeCategoryModel.js";
import feeTypeCatalogModel from "./feeTypeCatalogModel.js";
import assetCategoryModel from "./assetCategoryModel.js";
import assetModel from "./assetModel.js";
import assetIssueTransactionModel from "./assetIssueTransactionModel.js";
import assetIssueInventoryItemModel from "./assetIssueInventoryItemModel.js";
import assetReturnTransactionModel from "./assetReturnTransactionModel.js";
import assetInventoryItemModel from "./assetInventoryItemModel.js";
import amcVendorModel from "./amcVendorModel.js";
import amcVendorAddressModel from "./amcVendorAddressModel.js";
import amcContractModel from "./amcContractModel.js";
import amcServiceTicketModel from "./amcServiceTicketModel.js";
import userStudentEmployeeModel from "./userStudentEmployeeModel.js";
import roleModel from "./roleModel.js";
import rolePermissionsModel from "./rolePermissionsModel.js";
import userRolePermissionModel from "./userRolePermissionModel.js";
import roomTypeModel from "./roomTypeModel.js";
import dormitoryListModel from "./dormitoryListModel.js";
import addDormitoryModel from "./addDormitoryModel.js";
import feePlanSubItemsModel from "./feePlanSubItemsModel.js";
import examAttendanceModel from "./examAttendanceModel.js";
import transportRouteModel from "./transportRouteModel.js";
import vehicleModel from "./vehicleModel.js";
import assignVehicleModel from "./assignVehicleModel.js";
import acedmicYearModel from "./acedmicYearModel.js";
import holidayModel from "./holidayModel.js";
import electiveSubjectModel from "./electiveSubjectModel.js";
import buildingModel from "./buildingModel.js";
import governanceBodyModel from "./governanceBodyModel.js";
import floorModel from "./floorModel.js";
import headModel from "./headModel.js";
import departmentModel from "./departmentModel.js";
import staffModel from "./staffModel.js";
import departmentPositionsModel from "./departmentPositionsModel.js";
import userDepartmentPositionsModel from "./userDepartmentPositionsModel.js";
import academicGroupScopeModel from "./academicGroupScopeModel.js";
import academicGroupModel from "./academicGroupModel.js";
import academicGroupUserModel from "./academicGroupUserModel.js";
import academicGroupStudentModel from "./academicGroupStudentModel.js";
import academicRegulationModel from "./academicRegulationModel.js";
import academicRegulationClassificationModel from "./academicRegulationClassificationModel.js";
import academicRegulationCourseMappingModel from "./academicRegulationCourseMappingModel.js";
import academicRegulationAssesmentSchemeModel from "./academicRegulationAssesmentSchemeModel.js";
import syllabusDetailsModel from "./syllabusDetailsModel.js";
import syllabusModel from "./syllabusModel.js";
import sessionModel from "./sessionModel.js";
import sessionCouseMappingModel from "./sessionCouseMappingModel.js";
import batchModel from "./batchModel.js";
import poModel from "./poModel.js";
import coModel from "./coModel.js";
import coWeightageModel from "./coWeightageModel.js";
import feePlanItemModel from "./feePlanItemModel.js";
import feePlanPublishHistoryModel from "./feePlanPublishHistoryModel.js";
import feePolicyModel from "./feePolicyModel.js";
import feePolicyComponentsModel from "./feePolicyComponentsModel.js";
import feePolicyBatchesModel from "./feePolicyBatchesModel.js";
import feePolicySlabsModel from "./feePolicySlabsModel.js";
import feePolicyStudentsModel from "./feePolicyStudentsModel.js";
import billingScheduleItemsModel from "./billingScheduleItemsModel.js";
import billingScheduleSubItemsModel from "./billingScheduleSubItemsModel.js";
import billingSchedulePaymentTermsModel from "./billingSchedulePaymentTermsModel.js";
import lessonModel from "./lessonModel.js";
import lectureWindowModel from "./lectureWindowModel.js";
import topicModel from "./topicModel.js";
import subTopicModel from "./subTopicModel.js";
import lessonMappingModel from "./lessonMappingModel.js";
import noticeModel from "./noticeModel.js";
import syllabusUnitModel from "./syllabusUnitModel.js";
import examSetupTypeModel from "./examSetupTypeModel.js";
import scheduleModel from "./scheduleModel.js";
import scheduleAssignModel from "./ScheduleAssignModel.js";
import teacherAttendeceModel from "./teacherAttendenceModel.js";
import leavePolicyModel from "./leavePolicyModel.js";
import leavePolicyEntitlementModel from "./leavePolicyEntitlementModel.js";
import leavePolicyRoleModel from "./leavePolicyRoleModel.js";
import leavePolicyEmployeeModel from "./leavePolicyEmployeeModel.js";
import leaveBalanceModel from "./leaveBalanceModel.js";
import leaveRequestModel from "./leaveRequestModel.js";
import leaveTypeModel from "./leaveTypeModel.js";
import leaveTypeEligibilityModel from "./leaveTypeEligibilityModel.js";
import leaveTypeHolidaysCarryForwardModel from "./leaveTypeHolidaysCarryForwardModel.js";
import leaveTypeEncashmentModel from "./leaveTypeEncashmentModel.js";
import attendancePolicyModel from "./attendancePolicyModel.js";
import attendancePolicyMappingModel from "./attendancePolicyMappingModel.js";
import attendancePolicyWorkingHoursModel from "./attendancePolicyWorkingHoursModel.js";
import attendancePolicyLateEarlyRuleModel from "./attendancePolicyLateEarlyRuleModel.js";
import attendancePolicyPenaltySlabModel from "./attendancePolicyPenaltySlabModel.js";
import approvalRequestModel from "./approvalRequestModel.js";
import examScheduleModel from "./examScheduleModel.js";
import libraryFloorModel from "./libraryFloorModel.js";
import libraryAisleModel from "./libraryAisleModel.js";
import libraryRackModel from "./libraryRackModel.js";
import libraryRowModel from "./libraryRowModel.js";
import libraryBookInventoryModel from "./libraryBookInventoryModel.js";
import libraryBookModel from "./libraryBookModel.js";
import libraryBookCategoryMappingModel from "./libraryBookCategoryMappingModel.js";
import libraryBookSubjectMappingModel from "./libraryBookSubjectMappingModel.js";
import libraryCategoryModel from "./libraryCategoryModel.js";
import libraryIssueBookTransactionModel from "./libraryIssueBookTransactionModel.js";
import libraryBookIssueInventoryItemModel from "./libraryBookIssueInventoryItemModel.js";
import libraryReturnBookTransactionModel from "./libraryReturnBookTransactionModel.js";
import internalAssessmentModel from "./internalAssessmentModel.js";
import internalAssessmentStudentEvaluationModel from "./internalAssessmentStudentEvaluationModel.js";
import assessmentEvaluationModel from "./assessmentEvaluationModel.js";
import jobSettingModel from "./jobSettingModel.js";
import jobModel from "./jobModel.js";
import gradingModel from "./gradingModel.js";
import gradingGradeModel from "./gradingGradeModel.js";
import creditModel from "./creditModel.js";
import evalutionModel from "./evalutionModel.js";
// userPermissionModel and userRoleModel removed — replaced by userRolePermissionModel (user_role_permission_scope)
import questionPaperModel from "./questionPaperModel.js";
import questionBankModel from "./questionBankModel.js";
import teacherExamAssignmentModel from "./teacherExamAssignmentModel.js";
import teacherSubstituteModel from "./teacherSubstituteModel.js";
import questionPaperBlueprintModel from "./questionPaperBlueprintModel.js";
import subjectWeightageModel from "./subjectWeightageModel.js";
import examScheduleRoomCapacityModel from "./examScheduleRoomCapacityModel.js";
import studentExamSeatModel from "./studentExamSeatModel.js";
import studentHallTicketModel from "./studentHallTicketModel.js";
import studentFeeInvoiceModel from "./studentFeeInvoiceModel.js";
import studentFeePaymentModel from "./studentFeePaymentModel.js";
import paymentItemModel from "./paymentItemModel.js";
import studentFeeInvoiceItemsModel from "./studentFeeInvoiceItemsModel.js";
import answerSheetQrModel from "./answerSheetQrModel.js";
import answerSheetAnnotationModel from "./answerSheetAnnotationModel.js";
import answersheetEvalutionUserAssignmentModel from "./answersheetEvalutionUserAssignmentModel.js";
import s3FileModel from "./s3FileModel.js";
import pdfSplitJobModel from "./pdfSplitJobModel.js";
import examSessionAnswerSheetModel from "./examSessionAnswerSheetModel.js";
import examinationSessionModel from "./examinationSessionModel.js";
import examinationSessionTermModel from "./examinationSessionTermModel.js";
import examinationSessionSlotModel from "./examinationSessionSlotModel.js";
import examinationSessionStudentModel from "./examinationSessionStudentModel.js";
import examinationSessionStudentSubjectModel from "./examinationSessionStudentSubjectModel.js";
import examInvigilatorAssignmentModel from "./examInvigilatorAssignmentModel.js";
import examRoomMaterialBundleModel from "./examRoomMaterialBundleModel.js";
import examRoomMaterialItemModel from "./examRoomMaterialItemModel.js";
import studentResultModel from "./studentResultModel.js";
import studentResultItemModel from "./studentResultItemModel.js";
import previousAcademicUploadLogModel from "./previousAcademicUploadLogModel.js";
import eventModel from "./eventModel.js";
import eventLogModel from "./eventLogModel.js";
import subjectZScoreCalculationModel from "./subjectZScoreCalculationModel.js";
import studentDeactiveRequestModel from "./studentDeactiveRequestModel.js";
import studentDeactiveRequestApprovalModel from "./studentDeactiveRequestApprovalModel.js";
import studentPenaltyModel from "./studentPenaltyModel.js";
import studentDeactiveFinanceSettlementModel from "./studentDeactiveFinanceSettlementModel.js";
import studentDeactiveFinanceAdjustmentLineModel from "./studentDeactiveFinanceAdjustmentLineModel.js";

// Student Result Item associations
studentResultItemModel.belongsTo(studentModel, { foreignKey: "studentId", as: "student" });
studentModel.hasMany(studentResultItemModel, { foreignKey: "studentId", as: "resultItems" });

studentResultItemModel.belongsTo(curriculumSubjectTermMappingModel, { foreignKey: "curriculumSubjectTermMappingId", as: "curriculumSubjectTermMapping" });
curriculumSubjectTermMappingModel.hasMany(studentResultItemModel, { foreignKey: "curriculumSubjectTermMappingId", as: "resultItems" });

studentResultItemModel.belongsTo(assessmentPlanComponentModel, { foreignKey: "assessmentPlanComponentId", as: "assessmentPlanComponent" });
assessmentPlanComponentModel.hasMany(studentResultItemModel, { foreignKey: "assessmentPlanComponentId", as: "resultItems" });

studentResultItemModel.belongsTo(examinationSessionModel, { foreignKey: "examinationSessionId", as: "examinationSession" });
examinationSessionModel.hasMany(studentResultItemModel, { foreignKey: "examinationSessionId", as: "resultItems" });

studentResultItemModel.belongsTo(universityModel, { foreignKey: "universityId", as: "university" });
studentResultItemModel.belongsTo(instituteModel, { foreignKey: "instituteId", as: "institute" });

// Subject Z-Score Calculation associations
subjectZScoreCalculationModel.belongsTo(examinationSessionModel, { foreignKey: "examinationSessionId", as: "examinationSession" });
examinationSessionModel.hasMany(subjectZScoreCalculationModel, { foreignKey: "examinationSessionId", as: "zScoreCalculations" });

subjectZScoreCalculationModel.belongsTo(subjectModel, { foreignKey: "subjectId", as: "subject" });
subjectModel.hasMany(subjectZScoreCalculationModel, { foreignKey: "subjectId", as: "zScoreCalculations" });

subjectZScoreCalculationModel.belongsTo(examScheduleModel, { foreignKey: "examScheduleId", as: "examSchedule" });
examScheduleModel.hasMany(subjectZScoreCalculationModel, { foreignKey: "examScheduleId", as: "zScoreCalculations" });

subjectZScoreCalculationModel.belongsTo(userModel, { foreignKey: "teacherId", as: "teacher" });
subjectZScoreCalculationModel.belongsTo(userModel, { foreignKey: "createdBy", as: "creator" });

subjectZScoreCalculationModel.belongsTo(universityModel, { foreignKey: "universityId", as: "university" });
subjectZScoreCalculationModel.belongsTo(instituteModel, { foreignKey: "instituteId", as: "institute" });

previousAcademicUploadLogModel.belongsTo(curriculumBatchTermMappingModel, {
  foreignKey: "curriculumBatchTermMappingId",
  as: "termMapping",
});
curriculumBatchTermMappingModel.hasMany(previousAcademicUploadLogModel, {
  foreignKey: "curriculumBatchTermMappingId",
  as: "uploadLogs",
});
previousAcademicUploadLogModel.belongsTo(universityModel, { foreignKey: "universityId", as: "university" });
previousAcademicUploadLogModel.belongsTo(instituteModel, { foreignKey: "instituteId", as: "institute" });
previousAcademicUploadLogModel.belongsTo(userModel, { foreignKey: "createdBy", as: "uploadedBy" });
previousAcademicUploadLogModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "session",
});

// Event / EventLog associations
eventModel.hasMany(eventLogModel, { foreignKey: "eventId", as: "eventLogs" });
eventLogModel.belongsTo(eventModel, { foreignKey: "eventId", as: "event" });
eventModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
userModel.hasMany(eventModel, { foreignKey: "userId", as: "events" });
eventModel.belongsTo(universityModel, { foreignKey: "universityId", as: "university" });
eventModel.belongsTo(instituteModel, { foreignKey: "instituteId", as: "institute" });
eventModel.belongsTo(acedmicYearModel, { foreignKey: "academicYearId", as: "academicYear" });
eventLogModel.belongsTo(universityModel, { foreignKey: "universityId", as: "university" });
eventLogModel.belongsTo(instituteModel, { foreignKey: "instituteId", as: "institute" });
eventLogModel.belongsTo(acedmicYearModel, { foreignKey: "academicYearId", as: "academicYear" });

// Examination Session associations
examinationSessionSlotModel.belongsTo(examinationSessionModel, {
  foreignKey: "examinationSessionId",
  as: "examinationSession",
});
examinationSessionModel.hasMany(examinationSessionSlotModel, {
  foreignKey: "examinationSessionId",
  as: "slots",
});

examScheduleModel.belongsTo(examinationSessionSlotModel, {
  foreignKey: "examinationSessionSlotId",
  as: "examinationSessionSlot",
});
examinationSessionSlotModel.hasMany(examScheduleModel, {
  foreignKey: "examinationSessionSlotId",
  as: "examSchedules",
});
examScheduleModel.belongsTo(examinationSessionModel, {
  foreignKey: "examinationSessionId",
  as: "examinationSession",
});
examinationSessionModel.hasMany(examScheduleModel, {
  foreignKey: "examinationSessionId",
  as: "examSchedules",
});
examinationSessionModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(examinationSessionModel, {
  foreignKey: "university_id",
  as: "examinationSessions",
});

examinationSessionModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(examinationSessionModel, {
  foreignKey: "institute_id",
  as: "examinationSessions",
});

examinationSessionSlotModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(examinationSessionSlotModel, {
  foreignKey: "university_id",
  as: "examinationSessionSlots",
});

examinationSessionSlotModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(examinationSessionSlotModel, {
  foreignKey: "institute_id",
  as: "examinationSessionSlots",
});

examinationSessionTermModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(examinationSessionTermModel, {
  foreignKey: "university_id",
  as: "examinationSessionTerms",
});

examinationSessionTermModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(examinationSessionTermModel, {
  foreignKey: "institute_id",
  as: "examinationSessionTerms",
});

examinationSessionModel.belongsTo(examSetupTypeModel, {
  foreignKey: "assessment_type_id",
  as: "assessmentType",
});
examSetupTypeModel.hasMany(examinationSessionModel, {
  foreignKey: "assessment_type_id",
  as: "examinationSessions",
});

// Examination Session Student Associations
examinationSessionStudentModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});
studentModel.hasMany(examinationSessionStudentModel, {
  foreignKey: "student_id",
  as: "examinationSessionStudents",
});
examinationSessionStudentModel.belongsTo(examinationSessionModel, {
  foreignKey: "examination_session_id",
  as: "examinationSession",
});
examinationSessionModel.hasMany(examinationSessionStudentModel, {
  foreignKey: "examination_session_id",
  as: "examinationSessionStudents",
});

examinationSessionStudentModel.belongsTo(classSectionTermModel, {
  foreignKey: "class_section_term_id",
  as: "classSectionTerm",
});
classSectionTermModel.hasMany(examinationSessionStudentModel, {
  foreignKey: "class_section_term_id",
  as: "examinationSessionStudents",
});

examinationSessionStudentModel.belongsTo(examinationSessionTermModel, {
  foreignKey: "examination_session_term_id",
  as: "examinationSessionTerm",
});
examinationSessionTermModel.hasMany(examinationSessionStudentModel, {
  foreignKey: "examination_session_term_id",
  as: "examinationSessionStudents",
});

examinationSessionStudentModel.belongsTo(userModel, {
  foreignKey: "approved_by",
  as: "approver",
});
examinationSessionStudentModel.belongsTo(userModel, {
  foreignKey: "blocked_by",
  as: "blocker",
});
examinationSessionStudentModel.belongsTo(userModel, {
  foreignKey: "created_by",
  as: "creator",
});
examinationSessionStudentModel.belongsTo(userModel, {
  foreignKey: "updated_by",
  as: "updater",
});

// Examination Session Student Subject Associations
examinationSessionStudentSubjectModel.belongsTo(examinationSessionStudentModel, {
  foreignKey: "examination_session_student_id",
  as: "examinationSessionStudent",
});
examinationSessionStudentModel.hasMany(examinationSessionStudentSubjectModel, {
  foreignKey: "examination_session_student_id",
  as: "subjectMappings",
});
examinationSessionStudentSubjectModel.belongsTo(examScheduleModel, {
  foreignKey: "exam_schedule_id",
  as: "examSchedule",
});
examScheduleModel.hasMany(examinationSessionStudentSubjectModel, {
  foreignKey: "exam_schedule_id",
  as: "studentMappings",
});
examinationSessionStudentSubjectModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
examinationSessionStudentSubjectModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
examinationSessionStudentSubjectModel.belongsTo(userModel, {
  foreignKey: "created_by",
  as: "creator",
});
examinationSessionStudentSubjectModel.belongsTo(userModel, {
  foreignKey: "updated_by",
  as: "updater",
});

examinationSessionModel.hasMany(examinationSessionTermModel, {
  foreignKey: "examination_session_id",
  as: "examinationSessionTerms",
});
examinationSessionTermModel.belongsTo(examinationSessionModel, {
  foreignKey: "examination_session_id",
  as: "examinationSession",
});

examinationSessionTermModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "course",
});
courseModel.hasMany(examinationSessionTermModel, {
  foreignKey: "course_id",
  as: "examinationSessionTerms",
});

examinationSessionTermModel.belongsTo(sessionModel, {
  foreignKey: "session_id",
  as: "session",
});
sessionModel.hasMany(examinationSessionTermModel, {
  foreignKey: "session_id",
  as: "examinationSessionTerms",
});

examinationSessionTermModel.belongsTo(batchModel, {
  foreignKey: "batch_id",
  as: "batch",
});
batchModel.hasMany(examinationSessionTermModel, {
  foreignKey: "batch_id",
  as: "examinationSessionTerms",
});

// Exam Invigilator Assignment Associations
examInvigilatorAssignmentModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(examInvigilatorAssignmentModel, {
  foreignKey: "university_id",
  as: "examInvigilatorAssignments",
});

examInvigilatorAssignmentModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(examInvigilatorAssignmentModel, {
  foreignKey: "institute_id",
  as: "examInvigilatorAssignments",
});

examInvigilatorAssignmentModel.belongsTo(acedmicYearModel, {
  foreignKey: "acedmic_year_id",
  as: "academicYear",
});
acedmicYearModel.hasMany(examInvigilatorAssignmentModel, {
  foreignKey: "acedmic_year_id",
  as: "examInvigilatorAssignments",
});

examInvigilatorAssignmentModel.belongsTo(examinationSessionSlotModel, {
  foreignKey: "examination_session_slot_id",
  as: "examinationSessionSlot",
});
examinationSessionSlotModel.hasMany(examInvigilatorAssignmentModel, {
  foreignKey: "examination_session_slot_id",
  as: "examInvigilatorAssignments",
});

examInvigilatorAssignmentModel.belongsTo(classRoomModel, {
  foreignKey: "class_room_section_id",
  as: "classRoom",
});
classRoomModel.hasMany(examInvigilatorAssignmentModel, {
  foreignKey: "class_room_section_id",
  as: "examInvigilatorAssignments",
});

examInvigilatorAssignmentModel.belongsTo(userModel, {
  foreignKey: "user_id",
  as: "user",
});
userModel.hasMany(examInvigilatorAssignmentModel, {
  foreignKey: "user_id",
  as: "examInvigilatorAssignments",
});

examInvigilatorAssignmentModel.belongsTo(userModel, {
  foreignKey: "assigned_by",
  as: "assignedByUser",
});
examInvigilatorAssignmentModel.belongsTo(userModel, {
  foreignKey: "created_by",
  as: "createdByUser",
});
examInvigilatorAssignmentModel.belongsTo(userModel, {
  foreignKey: "updated_by",
  as: "updatedByUser",
});

studentModel.belongsTo(campusModel, { foreignKey: "campus_id", as: "campus" });
campusModel.hasMany(studentModel, { foreignKey: "campus_id", as: "campus" });

studentModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(studentModel, {
  foreignKey: "institute_id",
  as: "institute",
});

studentModel.belongsTo(affiliatedIniversityModel, {
  foreignKey: "affiliated_university_id",
  as: "affiliatedUniversity",
});
affiliatedIniversityModel.hasMany(studentModel, {
  foreignKey: "affiliated_university_id",
  as: "affiliatedUniversity",
});

studentModel.belongsTo(courseModel, { foreignKey: "course_id", as: "course" });
courseModel.hasMany(studentModel, { foreignKey: "course_id", as: "course" });

studentModel.belongsTo(classSectionTermModel, {
  foreignKey: "class_section_term_id",
  as: "studentClassSectionTerm",
});
classSectionTermModel.hasMany(studentModel, {
  foreignKey: "class_section_term_id",
  as: "studentClassSectionTerm",
});

studentModel.belongsTo(sessionModel, {
  foreignKey: "session_id",
  as: "studentSession",
});
sessionModel.hasMany(studentModel, {
  foreignKey: "session_id",
  as: "studentSession",
});

studentModel.belongsTo(specializationModel, {
  foreignKey: "specialization_id",
  as: "specialization",
});
specializationModel.hasMany(studentModel, {
  foreignKey: "specialization_id",
  as: "specialization",
});

studentModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "course_level_id",
  as: "courseLevel",
});
employeeCodeMasterType.hasMany(studentModel, {
  foreignKey: "course_level_id",
  as: "courseLevel",
});


userStudentEmployeeModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});
studentModel.hasOne(userStudentEmployeeModel, {
  foreignKey: "student_id",
  as: "student",
});

studentClassSectionsHistoryModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});
studentModel.hasMany(studentClassSectionsHistoryModel, {
  foreignKey: "student_id",
  as: "sectionHistory",
});

studentClassSectionsHistoryModel.belongsTo(classSectionModel, {
  foreignKey: "class_sections_id",
  as: "classSection",
});
classSectionModel.hasMany(studentClassSectionsHistoryModel, {
  foreignKey: "class_sections_id",
  as: "sectionHistory",
});

studentClassSectionsHistoryModel.belongsTo(classSectionTermModel, {
  foreignKey: "class_section_term_id",
  as: "classSectionTerm",
});
classSectionTermModel.hasMany(studentClassSectionsHistoryModel, {
  foreignKey: "class_section_term_id",
  as: "sectionHistoryTerms",
});
studentClassSectionsHistoryModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
studentClassSectionsHistoryModel.belongsTo(batchModel, {
  foreignKey: "studyBatchId",
  as: "studyBatch",
});
studentClassSectionsHistoryModel.belongsTo(classSectionTermModel, {
  foreignKey: "target_class_section_term_id",
  as: "targetClassSectionTerm",
});

studentMetaData.belongsTo(employeeCodeMasterType, {
  foreignKey: "types",
  as: "typs",
});
employeeCodeMasterType.hasMany(studentMetaData, {
  foreignKey: "types",
  as: "typs",
});

// class section join

classSectionModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "courseSection",
});
courseModel.hasMany(classSectionModel, {
  foreignKey: "course_id",
  as: "courseSection",
});

classSectionTermModel.belongsTo(classSectionModel, {
  foreignKey: "class_sections_id",
  as: "classSection",
});
classSectionModel.hasMany(classSectionTermModel, {
  foreignKey: "class_sections_id",
  as: "classSectionTerms",
});

classSectionTermModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
classSectionTermModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institute",
});

classSectionTermModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "createdByUser",
});

classSectionModel.belongsTo(acedmicYearModel, {
  foreignKey: "acedmic_year_id",
  as: "acedmicYearSection",
});
acedmicYearModel.hasMany(classSectionModel, {
  foreignKey: "acedmic_year_id",
  as: "acedmicYearSection",
});

courseModel.belongsTo(affiliatedIniversityModel, {
  foreignKey: "affiliated_university_id",
  as: "affiliated",
});
affiliatedIniversityModel.hasMany(courseModel, {
  foreignKey: "affiliated_university_id",
  as: "affiliated",
});

courseModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "instituted",
});
instituteModel.hasMany(courseModel, {
  foreignKey: "institute_id",
  as: "instituted",
});

courseModel.belongsTo(departmentModel, {
  foreignKey: "department_id",
  as: "courseProgram",
});
departmentModel.hasMany(courseModel, {
  foreignKey: "department_id",
  as: "programCourses",
});

employeeCodeMasterType.hasMany(courseModel, {
  foreignKey: "course_levelId",
  as: "coursesCodeMaster",
});
courseModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "course_levelId",
  as: "courseLevelCourses",
});

affiliatedIniversityModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institut",
});
instituteModel.hasMany(affiliatedIniversityModel, {
  foreignKey: "institute_id",
  as: "institut",
});

affiliatedIniversityModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "affiliateInstitute",
});
instituteModel.hasMany(affiliatedIniversityModel, {
  foreignKey: "institute_id",
  as: "affiliateInstitute",
});

instituteModel.belongsTo(campusModel, {
  foreignKey: "campusId",
  as: "campues",
});
campusModel.hasMany(instituteModel, { foreignKey: "campusId", as: "campues" });

campusModel.hasMany(instituteModel, {
  foreignKey: "campusId",
  as: "instituteData",
});
instituteModel.belongsTo(campusModel, {
  foreignKey: "campusId",
  as: "campusData",
});

classSectionModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "courseSectionAdd",
});
courseModel.hasMany(classSectionModel, {
  foreignKey: "course_id",
  as: "courseSectionAdd",
});

// class section  mapper join to specialization

specializationModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "specializationCourse",
});
courseModel.hasMany(specializationModel, {
  foreignKey: "course_id",
  as: "specializationCourse",
});

semesterModel.belongsTo(specializationModel, {
  foreignKey: "specialization_id",
  as: "specializationSemester",
});
specializationModel.hasMany(semesterModel, {
  foreignKey: "specialization_id",
  as: "specializationSemester",
});

// class section join to specialization
classSectionModel.belongsTo(specializationModel, {
  foreignKey: "specialization_id",
  as: "specializationSectionAdd",
});
specializationModel.hasMany(classSectionModel, {
  foreignKey: "specialization_id",
  as: "specializationSectionAdd",
});

// class section join to subject
classSubjectMapperModel.belongsTo(subjectModel, {
  foreignKey: "subject_id",
  as: "subjects",
});
subjectModel.hasMany(classSubjectMapperModel, {
  foreignKey: "subject_id",
  as: "subjects",
});



subjectMapperModel.belongsTo(classSectionTermModel, {
  foreignKey: "class_section_term_id",
  as: "subjectMapperTerm",
});
classSectionTermModel.hasMany(subjectMapperModel, {
  foreignKey: "class_section_term_id",
  as: "subjectMappers",
});



//student join to there 2 more table
studentsEntranceDetail.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "entranceDetails",
});
studentModel.hasMany(studentsEntranceDetail, {
  foreignKey: "student_id",
  as: "entranceDetails",
});

studentsAddress.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "studentAddress",
});
studentModel.hasMany(studentsAddress, {
  foreignKey: "student_id",
  as: "studentAddress",
});

studentMetaData.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "studentMetaData",
});
studentModel.hasMany(studentMetaData, {
  foreignKey: "student_id",
  as: "studentMetaData",
});

studentCorsAddressModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "CorsAddressStudent",
});
studentModel.hasMany(studentCorsAddressModel, {
  foreignKey: "student_id",
  as: "CorsAddressStudent",
});

studentCorsAddressModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "c_country",
  as: "codeMasterCountryStudent",
});
employeeCodeMasterType.hasMany(studentCorsAddressModel, {
  foreignKey: "c_country",
  as: "codeMasterCountryStudent",
});

studentCorsAddressModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "c_state",
  as: "codeMasterStateStudent",
});
employeeCodeMasterType.hasMany(studentCorsAddressModel, {
  foreignKey: "c_state",
  as: "codeMasterStateStudent",
});

studentCorsAddressModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "c_city",
  as: "codeMasterCityStudent",
});
employeeCodeMasterType.hasMany(studentCorsAddressModel, {
  foreignKey: "c_city",
  as: "codeMasterCityStudent",
});

// code type join to code master
employeeCodeMasterType.belongsTo(employeeCodeMaster, {
  foreignKey: "employee_code_master_id",
  as: "codes",
});
employeeCodeMaster.hasMany(employeeCodeMasterType, {
  foreignKey: "employee_code_master_id",
  as: "codes",
});

//employee join to there related table
employeeAddressModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "address",
});
employeeModel.hasMany(employeeAddressModel, {
  foreignKey: "employeeId",
  as: "address",
});

employeeCorAddressModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "corsAddress",
});
employeeModel.hasMany(employeeCorAddressModel, {
  foreignKey: "employeeId",
  as: "corsAddress",
});

employeeOfficeModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "office",
});
employeeModel.hasMany(employeeOfficeModel, {
  foreignKey: "employeeId",
  as: "office",
});

emplopeeRoleModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "role",
});
employeeModel.hasMany(emplopeeRoleModel, {
  foreignKey: "employeeId",
  as: "role",
});

employeeSkillModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "skill",
});
employeeModel.hasMany(employeeSkillModel, {
  foreignKey: "employeeId",
  as: "skill",
});

employeeDocumentsModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "qualification",
});
employeeModel.hasMany(employeeDocumentsModel, {
  foreignKey: "employeeId",
  as: "qualification",
});

employeeQualificationModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "documents",
});
employeeModel.hasMany(employeeQualificationModel, {
  foreignKey: "employeeId",
  as: "documents",
});

employeeModel.belongsTo(s3FileModel, {
  foreignKey: "employeePhoto",
  as: "photoFile",
});
s3FileModel.hasMany(employeeModel, {
  foreignKey: "employeePhoto",
  as: "photoEmployees",
});

employeeModel.belongsTo(s3FileModel, {
  foreignKey: "employeeSignature",
  as: "signatureFile",
});
s3FileModel.hasMany(employeeModel, {
  foreignKey: "employeeSignature",
  as: "signatureEmployees",
});

employeeQualificationModel.belongsTo(s3FileModel, {
  foreignKey: "attachment",
  as: "attachmentFile",
});
s3FileModel.hasMany(employeeQualificationModel, {
  foreignKey: "attachment",
  as: "employeeQualifications",
});

employeeExperianceModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "experience",
});
employeeModel.hasMany(employeeExperianceModel, {
  foreignKey: "employeeId",
  as: "experience",
});

employeeAchievementModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "achievements",
});
employeeModel.hasMany(employeeAchievementModel, {
  foreignKey: "employeeId",
  as: "achievements",
});

employeeWardModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "ward",
});
employeeModel.hasMany(employeeWardModel, {
  foreignKey: "employeeId",
  as: "ward",
});

employeeActivityModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "employee",
});
employeeModel.hasMany(employeeActivityModel, {
  foreignKey: "employeeId",
  as: "activity",
});

employeeReferenceModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "reference",
});
employeeModel.hasMany(employeeReferenceModel, {
  foreignKey: "employeeId",
  as: "reference",
});

employeeResearchModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "research",
});
employeeModel.hasMany(employeeResearchModel, {
  foreignKey: "employeeId",
  as: "research",
});

employeeLongLeaveModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "longLeave",
});
employeeModel.hasMany(employeeLongLeaveModel, {
  foreignKey: "employeeId",
  as: "longLeave",
});

employeeMetaDataModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "employeeMetaData",
});
employeeModel.hasMany(employeeMetaDataModel, {
  foreignKey: "employeeId",
  as: "employeeMetaData",
});

employeeMetaDataModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "types",
  as: "typess",
});
employeeCodeMasterType.hasMany(employeeMetaDataModel, {
  foreignKey: "types",
  as: "typess",
});

employeeFilesModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "files",
});
employeeModel.hasMany(employeeFilesModel, {
  foreignKey: "employeeId",
  as: "files",
});

employeeSkillModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "proficiency_level",
  as: "codeMasterEmployeeSkill",
});
employeeCodeMasterType.hasMany(employeeSkillModel, {
  foreignKey: "proficiency_level",
  as: "codeMasterEmployeeSkill",
});

employeeDocumentsModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "qualifications",
  as: "codeMasterDocumentQualification",
});
employeeCodeMasterType.hasMany(employeeDocumentsModel, {
  foreignKey: "qualifications",
  as: "codeMasterDocumentQualification",
});

employeeDocumentsModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "degree_level",
  as: "codeMasterDocumentDegreeLevel",
});
employeeCodeMasterType.hasMany(employeeDocumentsModel, {
  foreignKey: "degree_level",
  as: "codeMasterDocumentDegreeLevel",
});

employeeDocumentsModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "stream",
  as: "codeMasterDocumentStream",
});
employeeCodeMasterType.hasMany(employeeDocumentsModel, {
  foreignKey: "stream",
  as: "codeMasterDocumentStream",
});

employeeQualificationModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "document",
  as: "codeMasterQualificationDocuments",
});
employeeCodeMasterType.hasMany(employeeQualificationModel, {
  foreignKey: "document",
  as: "codeMasterQualificationDocuments",
});

employeeOfficeModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "designation",
  as: "codeMasterDesignation",
});
employeeCodeMasterType.hasMany(employeeOfficeModel, {
  foreignKey: "designation",
  as: "employeeOffices",
});

employeeExperianceModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "experience_type",
  as: "codeMasterExperienceType",
});

employeeCodeMasterType.hasMany(employeeExperianceModel, {
  foreignKey: "experience_type",
  as: "codeMasterExperienceType",
});

employeeAchievementModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "achievement_category",
  as: "codeMasterAchievementCategory",
});
employeeCodeMasterType.hasMany(employeeAchievementModel, {
  foreignKey: "achievement_category",
  as: "codeMasterAchievementCategory",
});

employeeLongLeaveModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "leave_type",
  as: "codeMasterLeaveType",
});
employeeCodeMasterType.hasMany(employeeLongLeaveModel, {
  foreignKey: "leave_type",
  as: "codeMasterLeaveType",
});

employeeCorAddressModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "c_country",
  as: "codeMasterCountry",
});
employeeCodeMasterType.hasMany(employeeCorAddressModel, {
  foreignKey: "c_country",
  as: "codeMasterCountry",
});

employeeCorAddressModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "c_state",
  as: "codeMasterState",
});
employeeCodeMasterType.hasMany(employeeCorAddressModel, {
  foreignKey: "c_state",
  as: "codeMasterState",
});

employeeCorAddressModel.belongsTo(employeeCodeMasterType, {
  foreignKey: "c_city",
  as: "codeMasterCity",
});
employeeCodeMasterType.hasMany(employeeCorAddressModel, {
  foreignKey: "c_city",
  as: "codeMasterCity",
});

// teacher subject mapping
employeeModel.hasMany(teacherSubjectMappingModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "teacherEmployeeData",
});
teacherSubjectMappingModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "teacherEmployeeData",
});

subjectModel.hasMany(teacherSubjectMappingModel, {
  foreignKey: "subjectId",
  as: "employeeSubject",
});
teacherSubjectMappingModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "employeeSubject",
});

// teacher section mapping
employeeModel.hasMany(teacherSectionMappingModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "employeeData",
});
teacherSectionMappingModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "employeeData",
});

employeeModel.belongsTo(campusModel, {
  foreignKey: "campus_id",
  as: "employeeCampus",
});
campusModel.hasMany(employeeModel, {
  foreignKey: "campus_id",
  as: "employeeCampus",
});

employeeModel.belongsTo(roleModel, {
  foreignKey: "role_id",
  as: "employeeRole",
});
roleModel.hasMany(employeeModel, { foreignKey: "role_id", as: "employeeRole" });

employeeModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "employeeInstitute",
});
instituteModel.hasMany(employeeModel, {
  foreignKey: "institute_id",
  as: "employeeInstitute",
});

employeeModel.belongsTo(departmentModel, {
  foreignKey: "departmentId",
  as: "employeeDepartment",
});
departmentModel.hasMany(employeeModel, {
  foreignKey: "departmentId",
  as: "employeeDepartment",
});

teacherSectionMappingModel.belongsTo(classSectionModel, {
  foreignKey: "class_sections_id",
  as: "employeeSection",
});
classSectionModel.hasMany(teacherSectionMappingModel, {
  foreignKey: "class_sections_id",
  as: "employeeSection",
});

classSectionModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "employeeCourse",
});
courseModel.hasMany(classSectionModel, {
  foreignKey: "course_id",
  as: "employeeCourse",
});

//user join
employeeCodeMasterType.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userEmployeeCodeType",
});
userModel.hasMany(employeeCodeMasterType, {
  foreignKey: "createdBy",
  as: "userEmployeeCodeType",
});

studentModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userStudent",
});
userModel.hasMany(studentModel, { foreignKey: "createdBy", as: "userStudent" });



classSectionModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userClassSection",
});
userModel.hasMany(classSectionModel, {
  foreignKey: "createdBy",
  as: "userClassSection",
});

classSubjectMapperModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userClassSubjectMapper",
});
userModel.hasMany(classSubjectMapperModel, {
  foreignKey: "createdBy",
  as: "userClassSubjectMapper",
});

semesterModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userSemester",
});
userModel.hasMany(semesterModel, {
  foreignKey: "createdBy",
  as: "userSemester",
});

semesterModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "semesterCourse",
});
courseModel.hasMany(semesterModel, {
  foreignKey: "course_id",
  as: "semesterCourse",
});

employeeModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userEmployee",
});
userModel.hasMany(employeeModel, {
  foreignKey: "createdBy",
  as: "userEmployee",
});

teacherSubjectMappingModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userTeacherSubjectMapping",
});
userModel.hasMany(teacherSubjectMappingModel, {
  foreignKey: "createdBy",
  as: "userTeacherSubjectMapping",
});

teacherSectionMappingModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userTeacherSectionMapping",
});
userModel.hasMany(teacherSectionMappingModel, {
  foreignKey: "createdBy",
  as: "userTeacherSectionMapping",
});

// library creation join
libraryCreationModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userLibraryCreation",
});
userModel.hasMany(libraryCreationModel, {
  foreignKey: "createdBy",
  as: "userLibraryCreation",
});

libraryAuthorityModel.belongsTo(libraryCreationModel, {
  foreignKey: "library_creation_id",
  as: "libraryCreationAuthority",
});
libraryCreationModel.hasMany(libraryAuthorityModel, {
  foreignKey: "library_creation_id",
  as: "libraryCreationAuthority",
});

libraryAuthorityModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "libraryEmployee",
});
employeeModel.hasMany(libraryAuthorityModel, {
  foreignKey: "employeeId",
  as: "libraryEmployee",
});

libraryCreationModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "libraryCreationInstitute",
});
instituteModel.hasMany(libraryCreationModel, {
  foreignKey: "institute_id",
  as: "libraryCreationInstitute",
});

// time table item
// time table create
timeTableStructurePeriodsModel.belongsTo(timeTableStructureModel, {
  foreignKey: "time_table_name_id",
  as: "timeTableName",
});
timeTableStructureModel.hasMany(timeTableStructurePeriodsModel, {
  foreignKey: "time_table_name_id",
  as: "timeTableName",
});

timeTableStructureCourseModel.belongsTo(timeTableStructureModel, {
  foreignKey: "time_table_name_id",
  as: "timeTableStructure",
});
timeTableStructureModel.hasMany(timeTableStructureCourseModel, {
  foreignKey: "time_table_name_id",
  as: "courseMappings",
});

timeTableStructureModel.belongsTo(timeTableStructureModel, {
  foreignKey: "source_time_table_name_id",
  as: "sourceStructure",
});
timeTableStructureModel.hasMany(timeTableStructureModel, {
  foreignKey: "source_time_table_name_id",
  as: "clonedStructures",
});

// Timetable Structure Variants
timeTableStructureModel.hasMany(timeTableStructureVariantModel, {
  foreignKey: "time_table_structure_id",
  as: "structureVariants",
});
timeTableStructureVariantModel.belongsTo(timeTableStructureModel, {
  foreignKey: "time_table_structure_id",
  as: "timeTableStructure",
});

timeTableStructureVariantModel.hasMany(timeTableStructureVariantPeriodsModel, {
  foreignKey: "time_table_structure_variant_id",
  as: "variantPeriods",
});
timeTableStructureVariantPeriodsModel.belongsTo(timeTableStructureVariantModel, {
  foreignKey: "time_table_structure_variant_id",
  as: "variant",
});

timeTableStructureVariantPeriodsModel.belongsTo(timeTableStructurePeriodsModel, {
  foreignKey: "time_table_structure_periods_id",
  as: "structurePeriod",
});
timeTableStructurePeriodsModel.hasMany(timeTableStructureVariantPeriodsModel, {
  foreignKey: "time_table_structure_periods_id",
  as: "variantPeriods",
});

timeTableStructureVariantModel.hasMany(timeTableStructureVariantCourseMappingModel, {
  foreignKey: "time_table_structure_variant_id",
  as: "variantCourseMappings",
});
timeTableStructureVariantCourseMappingModel.belongsTo(timeTableStructureVariantModel, {
  foreignKey: "time_table_structure_variant_id",
  as: "variant",
});

timeTableStructureVariantCourseMappingModel.belongsTo(timeTableStructureCourseModel, {
  foreignKey: "timetable_structure_course_mapper_id",
  as: "structureCourseMapping",
});
timeTableStructureCourseModel.hasMany(timeTableStructureVariantCourseMappingModel, {
  foreignKey: "timetable_structure_course_mapper_id",
  as: "variantCourseMappings",
});

timeTableStructureCourseModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "course",
});
courseModel.hasMany(timeTableStructureCourseModel, {
  foreignKey: "course_id",
  as: "timeTableStructureCourses",
});

timeTableStructureCourseModel.belongsTo(sessionModel, {
  foreignKey: "session_id",
  as: "session",
});
sessionModel.hasMany(timeTableStructureCourseModel, {
  foreignKey: "session_id",
  as: "timeTableStructureCourses",
});

timeTableStructureCourseModel.belongsTo(academicGroupScopeModel, {
  foreignKey: "academic_group_scope_id",
  as: "academicGroupScope",
});
academicGroupScopeModel.hasMany(timeTableStructureCourseModel, {
  foreignKey: "academic_group_scope_id",
  as: "timeTableStructureCourses",
});

timeTableRoutineModel.belongsTo(timeTableStructureCourseModel, {
  foreignKey: "timetable_structure_course_mapper_id",
  as: "structureCourseMapping",
});
timeTableStructureCourseModel.hasMany(timeTableRoutineModel, {
  foreignKey: "timetable_structure_course_mapper_id",
  as: "routines",
});

timeTableRoutineModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "timeTableCourse",
});
courseModel.hasMany(timeTableRoutineModel, {
  foreignKey: "course_id",
  as: "timeTableCourse",
});

timeTableRoutineModel.belongsTo(academicGroupModel, {
  foreignKey: "academic_group_id",
  as: "academicGroup",
});
academicGroupModel.hasMany(timeTableRoutineModel, {
  foreignKey: "academic_group_id",
  as: "timeTableRoutines",
});

timeTableRoutineModel.belongsTo(campusModel, {
  foreignKey: "campus_id",
  as: "timeTableCampus",
});
campusModel.hasMany(timeTableRoutineModel, {
  foreignKey: "campus_id",
  as: "timeTableCampus",
});

timeTableRoutineModel.belongsTo(classSectionTermModel, {
  foreignKey: "class_section_term_id",
  as: "timeTableClassSectionTerm",
});
classSectionTermModel.hasMany(timeTableRoutineModel, {
  foreignKey: "class_section_term_id",
  as: "timeTableRoutines",
});

timeTableRoutineModel.belongsTo(acedmicYearModel, {
  foreignKey: "acedmic_year_id",
  as: "acedmicYearTimeTable",
});
acedmicYearModel.hasMany(timeTableRoutineModel, {
  foreignKey: "acedmic_year_id",
  as: "acedmicYearTimeTable",
});

// -----
classScheduleModel.belongsTo(teacherSubjectMappingModel, {
  foreignKey: "teacherSubjectMappingId",
  as: "timeTableTeacherSubject",
});

teacherSubjectMappingModel.hasMany(classScheduleModel, {
  foreignKey: "teacherSubjectMappingId",
  as: "timeTableTeacherSubject",
});

classScheduleModel.belongsTo(timeTableRoutineModel, {
  foreignKey: "timeTableRoutineId",
  as: "timeTablecreate",
});
timeTableRoutineModel.hasMany(classScheduleModel, {
  foreignKey: "timeTableRoutineId",
  as: "timeTablecreate",
});

classScheduleModel.belongsTo(timeTableStructurePeriodsModel, {
  foreignKey: "timeTableCreationId",
  as: "timeTablecreation",
});
timeTableStructurePeriodsModel.hasMany(classScheduleModel, {
  foreignKey: "timeTableCreationId",
  as: "timeTablecreation",
});

classScheduleModel.belongsTo(classRoomModel, {
  foreignKey: "classRoomSectionId",
  as: "classRoom",
});
classRoomModel.hasMany(classScheduleModel, {
  foreignKey: "classRoomSectionId",
  as: "classRoom",
});

classScheduleModel.belongsTo(electiveSubjectModel, {
  foreignKey: "electiveSubjectId",
  as: "timeTableElective",
});
electiveSubjectModel.hasMany(classScheduleModel, {
  foreignKey: "electiveSubjectId",
  as: "timeTableElective",
});

// elective_subject tenant + academic chain (used for institute_id backfill / scoped queries)
electiveSubjectModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(electiveSubjectModel, {
  foreignKey: "university_id",
  as: "electiveSubjects",
});

electiveSubjectModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(electiveSubjectModel, {
  foreignKey: "institute_id",
  as: "electiveSubjects",
});

electiveSubjectModel.belongsTo(acedmicYearModel, {
  foreignKey: "acedmic_year_id",
  as: "acedmicYear",
});
acedmicYearModel.hasMany(electiveSubjectModel, {
  foreignKey: "acedmic_year_id",
  as: "electiveSubjects",
});

electiveSubjectModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "course",
});
courseModel.hasMany(electiveSubjectModel, {
  foreignKey: "course_id",
  as: "electiveSubjects",
});

electiveSubjectModel.belongsTo(specializationModel, {
  foreignKey: "specialization_id",
  as: "specialization",
});
specializationModel.hasMany(electiveSubjectModel, {
  foreignKey: "specialization_id",
  as: "electiveSubjects",
});

electiveSubjectModel.belongsTo(userModel, {
  foreignKey: "created_by",
  as: "createdByUser",
});
userModel.hasMany(electiveSubjectModel, {
  foreignKey: "created_by",
  as: "createdElectiveSubjects",
});

studentElectiveSubjectModel.belongsTo(electiveSubjectModel, {
  foreignKey: "elective_subject_id",
  as: "electiveSubject",
});
electiveSubjectModel.hasMany(studentElectiveSubjectModel, {
  foreignKey: "elective_subject_id",
  as: "studentMappings",
});

studentElectiveSubjectModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});
studentModel.hasMany(studentElectiveSubjectModel, {
  foreignKey: "student_id",
  as: "electiveSubjectMappings",
});

classScheduleModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "timeTableSubject",
});
subjectModel.hasMany(classScheduleModel, {
  foreignKey: "subjectId",
  as: "timeTableSubject",
});

// attendence
attendanceModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "userAttendence",
});
userModel.hasMany(attendanceModel, {
  foreignKey: "createdBy",
  as: "userAttendence",
});

attendanceModel.belongsTo(classSectionModel, {
  foreignKey: "class_sections_id",
  as: "classAttendance",
});
classSectionModel.hasMany(attendanceModel, {
  foreignKey: "class_sections_id",
  as: "classAttendance",
});

attendanceModel.belongsTo(classSectionTermModel, {
  foreignKey: "class_section_term_id",
  as: "classSectionTerm",
});
classSectionTermModel.hasMany(attendanceModel, {
  foreignKey: "class_section_term_id",
  as: "attendances",
});

attendanceModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "studentAttendance",
});
studentModel.hasMany(attendanceModel, {
  foreignKey: "student_id",
  as: "studentAttendance",
});

attendanceModel.belongsTo(timeTableCellDateWiseModel, {
  foreignKey: "timeTableCellDateWiseId",
  as: "timeTableCellDateWise",
});
timeTableCellDateWiseModel.hasMany(attendanceModel, {
  foreignKey: "timeTableCellDateWiseId",
  as: "attendances",
});

attendanceModel.belongsTo(timeTableCellModel, {
  foreignKey: "timeTableCellId",
  as: "timeTableCell",
});
timeTableCellModel.hasMany(attendanceModel, {
  foreignKey: "timeTableCellId",
  as: "attendances",
});

// time_table_cell (week template) — PK timeTableCellId
timeTableCellModel.belongsTo(timeTableRoutineModel, {
  foreignKey: "timeTableRoutineId",
  as: "timeTableRoutine",
});
timeTableRoutineModel.hasMany(timeTableCellModel, {
  foreignKey: "timeTableRoutineId",
  as: "timeTableCells",
});

timeTableCellModel.belongsTo(timeTableStructurePeriodsModel, {
  foreignKey: "timeTableCreationId",
  as: "timeTablecreation",
});
timeTableStructurePeriodsModel.hasMany(timeTableCellModel, {
  foreignKey: "timeTableCreationId",
  as: "timeTableCells",
});

timeTableCellModel.belongsTo(timeTableStructureModel, {
  foreignKey: "timeTableNameId",
  as: "timeTableStructure",
});
timeTableStructureModel.hasMany(timeTableCellModel, {
  foreignKey: "timeTableNameId",
  as: "timeTableCells",
});

timeTableCellModel.belongsTo(classRoomModel, {
  foreignKey: "classRoomSectionId",
  as: "classRoom",
});
classRoomModel.hasMany(timeTableCellModel, {
  foreignKey: "classRoomSectionId",
  as: "timeTableCells",
});

timeTableCellModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "timeTableSubject",
});
subjectModel.hasMany(timeTableCellModel, {
  foreignKey: "subjectId",
  as: "timeTableCells",
});


timeTableCellDateWiseModel.belongsTo(subjectComponentMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "subjectComponentMapping",
});
subjectComponentMappingModel.hasMany(timeTableCellDateWiseModel, {
  foreignKey: "subjectComponentMappingId",
  as: "dateWiseCells",
});

examScheduleModel.belongsTo(subjectComponentMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "subjectComponentMapping",
});
subjectComponentMappingModel.hasMany(examScheduleModel, {
  foreignKey: "subjectComponentMappingId",
  as: "examSchedules",
});

assessmentPlanSubjectMappingModel.belongsTo(subjectComponentMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "subjectComponentMapping",
});
subjectComponentMappingModel.hasMany(assessmentPlanSubjectMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "assessmentPlanSubjectMappings",
});

academicGroupScopeModel.belongsTo(subjectComponentMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "subjectComponentMapping",
});
subjectComponentMappingModel.hasMany(academicGroupScopeModel, {
  foreignKey: "subjectComponentMappingId",
  as: "academicGroupScopes",
});

teacherSubjectMappingModel.belongsTo(subjectComponentMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "subjectComponentMapping",
});
subjectComponentMappingModel.hasMany(teacherSubjectMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "teacherSubjectMappings",
});

timeTableCellModel.belongsTo(subjectComponentMappingModel, {
  foreignKey: "subjectComponentMappingId",
  as: "subjectComponentMapping",
});
subjectComponentMappingModel.hasMany(timeTableCellModel, {
  foreignKey: "subjectComponentMappingId",
  as: "timeTableCells",
});

timeTableCellModel.belongsTo(electiveSubjectModel, {
  foreignKey: "electiveSubjectId",
  as: "timeTableElective",
});
electiveSubjectModel.hasMany(timeTableCellModel, {
  foreignKey: "electiveSubjectId",
  as: "timeTableCells",
});

timeTableCellModel.belongsTo(teacherSubjectMappingModel, {
  foreignKey: "teacherSubjectMappingId",
  as: "timeTableTeacherSubject",
});
teacherSubjectMappingModel.hasMany(timeTableCellModel, {
  foreignKey: "teacherSubjectMappingId",
  as: "timeTableCells",
});

timeTableCellTeachersModel.belongsTo(timeTableCellModel, {
  foreignKey: "timeTableCellId",
  as: "timeTableCell",
});
timeTableCellModel.hasMany(timeTableCellTeachersModel, {
  foreignKey: "timeTableCellId",
  as: "timeTableCellTeachers",
});

timeTableCellTeachersModel.belongsTo(userModel, {
  foreignKey: "userId",
  as: "user",
});
userModel.hasMany(timeTableCellTeachersModel, {
  foreignKey: "userId",
  as: "timeTableCellTeachers",
});

timeTableCellTeachersModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "employeeDetails",
});
employeeModel.hasMany(timeTableCellTeachersModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "timeTableCellTeachers",
});

timeTableCellDateWiseModel.belongsTo(timeTableCellModel, {
  foreignKey: "timeTableCellId",
  as: "timeTableCell",
});
timeTableCellModel.hasMany(timeTableCellDateWiseModel, {
  foreignKey: "timeTableCellId",
  as: "timeTableCellDateWise",
});

timeTableCellDateWiseModel.belongsTo(classRoomModel, {
  foreignKey: "classRoomSectionId",
  as: "classRoom",
});
classRoomModel.hasMany(timeTableCellDateWiseModel, {
  foreignKey: "classRoomSectionId",
  as: "timeTableCellDateWise",
});

timeTableCellDateWiseModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "timeTableSubject",
});
subjectModel.hasMany(timeTableCellDateWiseModel, {
  foreignKey: "subjectId",
  as: "timeTableCellDateWise",
});

timeTableCellDateWiseModel.belongsTo(electiveSubjectModel, {
  foreignKey: "electiveSubjectId",
  as: "timeTableElective",
});
electiveSubjectModel.hasMany(timeTableCellDateWiseModel, {
  foreignKey: "electiveSubjectId",
  as: "timeTableCellDateWise",
});

timeTableCellTeachersDateWiseModel.belongsTo(timeTableCellDateWiseModel, {
  foreignKey: "timeTableCellDateWiseId",
  as: "timeTableCellDateWise",
});
timeTableCellDateWiseModel.hasMany(timeTableCellTeachersDateWiseModel, {
  foreignKey: "timeTableCellDateWiseId",
  as: "timeTableCellTeachersDateWise",
});

timeTableCellTeachersDateWiseModel.belongsTo(userModel, {
  foreignKey: "userId",
  as: "user",
});
userModel.hasMany(timeTableCellTeachersDateWiseModel, {
  foreignKey: "userId",
  as: "timeTableCellTeachersDateWise",
});

timeTableCellTeachersDateWiseModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "employeeDetails",
});
employeeModel.hasMany(timeTableCellTeachersDateWiseModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "timeTableCellTeachersDateWise",
});

feeTypeCategoryModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "universityFeeTypeCategory",
});
universityModel.hasMany(feeTypeCategoryModel, {
  foreignKey: "universityId",
  as: "feeTypeCategories",
});

feeTypeCatalogModel.belongsTo(feeTypeCategoryModel, {
  foreignKey: "feeTypeCategoryId",
  as: "feeTypeCategory",
});
feeTypeCategoryModel.hasMany(feeTypeCatalogModel, {
  foreignKey: "feeTypeCategoryId",
  as: "feeTypeCatalogItems",
});

feeTypeCatalogModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteFeeTypeCatalog",
});
instituteModel.hasMany(feeTypeCatalogModel, {
  foreignKey: "instituteId",
  as: "feeTypeCatalogs",
});

assetCategoryModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteAssetCategory",
});
instituteModel.hasMany(assetCategoryModel, {
  foreignKey: "instituteId",
  as: "assetCategories",
});

assetModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteAsset",
});
instituteModel.hasMany(assetModel, { foreignKey: "instituteId", as: "assets" });

assetModel.belongsTo(assetCategoryModel, {
  foreignKey: "assetCategoryId",
  as: "assetCategory",
});
assetCategoryModel.hasMany(assetModel, {
  foreignKey: "assetCategoryId",
  as: "categoryAssets",
});

amcVendorModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteAmcVendor",
});
instituteModel.hasMany(amcVendorModel, {
  foreignKey: "instituteId",
  as: "amcVendors",
});

amcVendorModel.belongsTo(assetCategoryModel, {
  foreignKey: "assetCategoryId",
  as: "vendorCategory",
});
assetCategoryModel.hasMany(amcVendorModel, {
  foreignKey: "assetCategoryId",
  as: "amcVendors",
});

amcVendorModel.hasOne(amcVendorAddressModel, {
  foreignKey: "amcVendorId",
  as: "vendorAddress",
});
amcVendorAddressModel.belongsTo(amcVendorModel, {
  foreignKey: "amcVendorId",
  as: "vendor",
});

amcContractModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteAmcContract",
});
instituteModel.hasMany(amcContractModel, {
  foreignKey: "instituteId",
  as: "amcContracts",
});

amcContractModel.belongsTo(amcVendorModel, {
  foreignKey: "amcVendorId",
  as: "contractVendor",
});
amcVendorModel.hasOne(amcContractModel, {
  foreignKey: "amcVendorId",
  as: "amcContract",
});

amcServiceTicketModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteServiceTicket",
});
instituteModel.hasMany(amcServiceTicketModel, {
  foreignKey: "instituteId",
  as: "serviceTickets",
});

amcServiceTicketModel.belongsTo(assetModel, {
  foreignKey: "assetId",
  as: "ticketAsset",
});
assetModel.hasMany(amcServiceTicketModel, {
  foreignKey: "assetId",
  as: "serviceTickets",
});

amcServiceTicketModel.belongsTo(amcVendorModel, {
  foreignKey: "amcVendorId",
  as: "ticketVendor",
});
amcVendorModel.hasMany(amcServiceTicketModel, {
  foreignKey: "amcVendorId",
  as: "serviceTickets",
});

amcServiceTicketModel.belongsTo(assetCategoryModel, {
  foreignKey: "assetCategoryId",
  as: "ticketAssetCategory",
});
assetCategoryModel.hasMany(amcServiceTicketModel, {
  foreignKey: "assetCategoryId",
  as: "serviceTickets",
});

assetIssueTransactionModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteAssetIssueTransaction",
});
instituteModel.hasMany(assetIssueTransactionModel, {
  foreignKey: "instituteId",
  as: "assetIssueTransactions",
});

assetIssueInventoryItemModel.belongsTo(assetIssueTransactionModel, {
  foreignKey: "assetIssueTransactionId",
  as: "transaction",
});
assetIssueTransactionModel.hasMany(assetIssueInventoryItemModel, {
  foreignKey: "assetIssueTransactionId",
  as: "items",
});

studentModel.hasMany(assetIssueTransactionModel, {
  foreignKey: "memberId",
  scope: { memberType: "STUDENT" },
  constraints: false,
  as: "assetIssueTransactions",
});
assetIssueTransactionModel.belongsTo(studentModel, {
  foreignKey: "memberId",
  targetKey: "studentId",
  constraints: false,
  as: "studentMember",
});

employeeModel.hasMany(assetIssueTransactionModel, {
  foreignKey: "memberId",
  sourceKey: "userId",
  scope: { memberType: "TEACHER" },
  constraints: false,
  as: "assetIssueTransactions",
});
assetIssueTransactionModel.belongsTo(employeeModel, {
  foreignKey: "memberId",
  targetKey: "userId",
  constraints: false,
  as: "teacherMember",
});

assetIssueTransactionModel.hasMany(paymentItemModel, {
  foreignKey: "referenceId",
  sourceKey: "assetIssueTransactionId",
  scope: { referenceType: "ASSET_SECURITY" },
  constraints: false,
  as: "securityPaymentItems",
});

assetIssueInventoryItemModel.belongsTo(assetInventoryItemModel, {
  foreignKey: "assetInventoryItemId",
  as: "inventoryItem",
});
assetInventoryItemModel.hasMany(assetIssueInventoryItemModel, {
  foreignKey: "assetInventoryItemId",
  as: "issueInventoryItems",
});

assetIssueInventoryItemModel.belongsTo(assetReturnTransactionModel, {
  foreignKey: "assetReturnTransactionId",
  as: "returnTransaction",
});
assetReturnTransactionModel.hasMany(assetIssueInventoryItemModel, {
  foreignKey: "assetReturnTransactionId",
  as: "returnedIssueItems",
});

assetInventoryItemModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteAssetInventoryItem",
});
instituteModel.hasMany(assetInventoryItemModel, {
  foreignKey: "instituteId",
  as: "assetInventoryItems",
});

assetInventoryItemModel.belongsTo(assetModel, {
  foreignKey: "assetId",
  as: "asset",
});
assetModel.hasMany(assetInventoryItemModel, {
  foreignKey: "assetId",
  as: "inventoryItems",
});

assetInventoryItemModel.belongsTo(classRoomModel, {
  foreignKey: "classRoomSectionId",
  as: "classRoom",
});
classRoomModel.hasMany(assetInventoryItemModel, {
  foreignKey: "classRoomSectionId",
  as: "assetInventoryItems",
});

// user and userStudentEmployee

userStudentEmployeeModel.belongsTo(userModel, {
  foreignKey: "user_id",
  as: "userDetails",
});
userModel.hasMany(userStudentEmployeeModel, {
  foreignKey: "user_id",
  as: "userDetails",
});

userStudentEmployeeModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "studentDetails",
});
studentModel.hasMany(userStudentEmployeeModel, {
  foreignKey: "student_id",
  as: "studentDetails",
});

userStudentEmployeeModel.belongsTo(employeeModel, {
  foreignKey: "user_id",
  as: "employeeDetails",
});
employeeModel.hasMany(userStudentEmployeeModel, {
  foreignKey: "user_id",
  as: "employeeDetails",
});

// role_permissions template: belongs to role only (permission/scope are strings)
rolePermissionsModel.belongsTo(roleModel, {
  foreignKey: "role_id",
  as: "role",
});
roleModel.hasMany(rolePermissionsModel, {
  foreignKey: "role_id",
  as: "rolePermissions",
});

// user_role_permission_scope: assigns roles to users (permissions come from role_permissions)
userRolePermissionModel.belongsTo(roleModel, {
  foreignKey: "role_id",
  as: "userRole",
});
roleModel.hasMany(userRolePermissionModel, {
  foreignKey: "role_id",
  as: "userRolePermissions",
});

userRolePermissionModel.belongsTo(userModel, {
  foreignKey: "user_id",
  as: "user",
});
userModel.hasMany(userRolePermissionModel, {
  foreignKey: "user_id",
  as: "userRolePermissions",
});

userRolePermissionModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(userRolePermissionModel, {
  foreignKey: "university_id",
  as: "userRolePermissions",
});

// user.defaultRoleId -> role
userModel.belongsTo(roleModel, {
  foreignKey: "default_role_id",
  as: "defaultRoleRef",
});
roleModel.hasMany(userModel, {
  foreignKey: "default_role_id",
  as: "defaultRoleUsers",
});

roleModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(roleModel, {
  foreignKey: "university_id",
  as: "roles",
});

// HOD Departments mapping
// dormitory join
addDormitoryModel.belongsTo(dormitoryListModel, {
  foreignKey: "add_dormitory_id",
  as: "dormitoryList",
});
dormitoryListModel.hasMany(addDormitoryModel, {
  foreignKey: "add_dormitory_id",
  as: "dormitoryList",
});

addDormitoryModel.belongsTo(roomTypeModel, {
  foreignKey: "add_dormitory_id",
  as: "roomType",
});
roomTypeModel.hasMany(addDormitoryModel, {
  foreignKey: "add_dormitory_id",
  as: "roomType",
});

questionPaperModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
userModel.hasMany(questionPaperModel, {
  foreignKey: "createdBy",
  as: "createdQuestionPapers",
});

questionPaperModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});
userModel.hasMany(questionPaperModel, {
  foreignKey: "updatedBy",
  as: "updatedQuestionPapers",
});

questionPaperModel.belongsTo(questionPaperBlueprintModel, {
  foreignKey: "blueprintId",
  as: "blueprint",
});
questionPaperBlueprintModel.hasMany(questionPaperModel, {
  foreignKey: "blueprintId",
  as: "questionPapers",
});

questionPaperModel.belongsTo(questionPaperModel, {
  foreignKey: "parentId",
  as: "parentQuestionPaper",
});
questionPaperModel.hasMany(questionPaperModel, {
  foreignKey: "parentId",
  as: "clonedQuestionPapers",
});

questionBankModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
universityModel.hasMany(questionBankModel, {
  foreignKey: "universityId",
  as: "universityQuestions",
});

questionBankModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subject",
});
subjectModel.hasMany(questionBankModel, {
  foreignKey: "subjectId",
  as: "questions",
});

questionBankModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
userModel.hasMany(questionBankModel, {
  foreignKey: "createdBy",
  as: "createdQuestions",
});

questionBankModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});
userModel.hasMany(questionBankModel, {
  foreignKey: "updatedBy",
  as: "updatedQuestions",
});

// Associations

examAttendanceModel.belongsTo(examScheduleModel, {
  foreignKey: "examScheduleId",
  as: "examSchedule",
});
examScheduleModel.hasMany(examAttendanceModel, {
  foreignKey: "examScheduleId",
  as: "examAttendances",
});

examAttendanceModel.belongsTo(examScheduleRoomCapacityModel, {
  foreignKey: "examScheduleRoomCapacityId",
  as: "examScheduleRoomCapacity",
});
examScheduleRoomCapacityModel.hasMany(examAttendanceModel, {
  foreignKey: "examScheduleRoomCapacityId",
  as: "examAttendances",
});

examAttendanceModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(examAttendanceModel, {
  foreignKey: "studentId",
  as: "examAttendances",
});

examAttendanceModel.belongsTo(studentExamSeatModel, {
  foreignKey: "studentExamSeatId",
  as: "studentExamSeat",
});
studentExamSeatModel.hasMany(examAttendanceModel, {
  foreignKey: "studentExamSeatId",
  as: "examAttendances",
});

examAttendanceModel.belongsTo(userModel, {
  foreignKey: "markedBy",
  as: "markerUser",
});
examAttendanceModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creatorUser",
});
examAttendanceModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updaterUser",
});

transportRouteModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "transportUser",
});
userModel.hasMany(transportRouteModel, {
  foreignKey: "createdBy",
  as: "transportUser",
});

vehicleModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "vehicleUser",
});
userModel.hasMany(vehicleModel, { foreignKey: "createdBy", as: "vehicleUser" });

examRoomMaterialBundleModel.belongsTo(classRoomModel, {
  foreignKey: "classRoomSectionId",
  as: "classRoom",
  constraints: false,
});
classRoomModel.hasMany(examRoomMaterialBundleModel, {
  foreignKey: "classRoomSectionId",
  as: "materialBundles",
  constraints: false,
});

examRoomMaterialBundleModel.belongsTo(examinationSessionSlotModel, {
  foreignKey: "examinationSessionSlotId",
  as: "examinationSessionSlot",
  constraints: false,
});
examinationSessionSlotModel.hasMany(examRoomMaterialBundleModel, {
  foreignKey: "examinationSessionSlotId",
  as: "materialBundles",
  constraints: false,
});

examRoomMaterialBundleModel.belongsTo(userModel, {
  foreignKey: "issuedTo",
  as: "recipientUser",
  constraints: false,
});
examRoomMaterialBundleModel.belongsTo(userModel, {
  foreignKey: "issuedBy",
  as: "issuerUser",
  constraints: false,
});
examRoomMaterialBundleModel.belongsTo(userModel, {
  foreignKey: "receivedBy",
  as: "receiverUser",
  constraints: false,
});
examRoomMaterialBundleModel.belongsTo(userModel, {
  foreignKey: "verifiedBy",
  as: "verifierUser",
  constraints: false,
});

examRoomMaterialItemModel.belongsTo(examRoomMaterialBundleModel, {
  foreignKey: "examRoomMaterialBundleId",
  as: "materialBundle",
});
examRoomMaterialBundleModel.hasMany(examRoomMaterialItemModel, {
  foreignKey: "examRoomMaterialBundleId",
  as: "items",
});

examRoomMaterialBundleModel.hasMany(examScheduleRoomCapacityModel, {
  foreignKey: "class_room_section_id",
  sourceKey: "classRoomSectionId",
  as: "roomCapacities",
  constraints: false,
});

// semesterModel.belongsTo(courseModel, {foreignKey: "courseId",as: "course"});
// courseModel.hasMany(semesterModel, {foreignKey: "courseId",as: "semesters"});

// semesterModel.belongsTo(sessionModel, {foreignKey: "sessionId",as: "session"});
// sessionModel.hasMany(semesterModel, {foreignKey: "sessionId",as: "semesters"});

// semesterModel.hasMany(subjectModel, {foreignKey: "semesterId",as: "subjects"});
// subjectModel.belongsTo(semesterModel, {foreignKey: "semesterId",as: "semester"});

vehicleModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
userModel.hasMany(vehicleModel, { foreignKey: "userId", as: "vehicles" });

vehicleModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "employee",
});
employeeModel.hasMany(vehicleModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "vehicleEmployeeRows",
});

//assignVehicles

assignVehicleModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "assignVehicleUser",
});
userModel.hasMany(vehicleModel, {
  foreignKey: "createdBy",
  as: "assignVehicleUser",
});

assignVehicleModel.belongsTo(transportRouteModel, {
  foreignKey: "transportRouteId",
  as: "transportRoute",
});
transportRouteModel.hasMany(assignVehicleModel, {
  foreignKey: "transportRouteId",
  as: "transportRoute",
});

assignVehicleModel.belongsTo(vehicleModel, {
  foreignKey: "vehicleId",
  as: "vehicle",
});
vehicleModel.hasMany(assignVehicleModel, {
  foreignKey: "vehicleId",
  as: "vehicle",
});

// acedmic year
// acedmicYearModel.belongsTo(userModel, { foreignKey: 'createdBy', as: 'userAcedmicYear' });
// userModel.hasMany(acedmicYearModel, { foreignKey: 'createdBy', as: 'userAcedmicYear' });

buildingModel.belongsTo(campusModel, {
  foreignKey: "campus_id",
  as: "campusbuilding",
});
campusModel.hasMany(buildingModel, {
  foreignKey: "campus_id",
  as: "campusbuilding",
});

governanceBodyModel.belongsTo(governanceBodyModel, {
  foreignKey: "parent_body_id",
  as: "parentBody",
});
governanceBodyModel.hasMany(governanceBodyModel, {
  foreignKey: "parent_body_id",
  as: "childBodies",
});

floorModel.belongsTo(buildingModel, {
  foreignKey: "building_id",
  as: "floorBuilding",
});
buildingModel.hasMany(floorModel, {
  foreignKey: "building_id",
  as: "floorBuilding",
});

classRoomModel.belongsTo(floorModel, {
  foreignKey: "floor_id",
  as: "roomFloor",
});
floorModel.hasMany(classRoomModel, { foreignKey: "floor_id", as: "roomFloor" });

examScheduleRoomCapacityModel.belongsTo(classRoomModel, {
  foreignKey: "class_room_section_id",
  as: "classRoom",
});
classRoomModel.hasMany(examScheduleRoomCapacityModel, {
  foreignKey: "class_room_section_id",
  as: "capacities",
});

examScheduleRoomCapacityModel.belongsTo(examScheduleModel, {
  foreignKey: "exam_schedule_id",
  as: "examSchedule",
});
examScheduleModel.hasMany(examScheduleRoomCapacityModel, {
  foreignKey: "exam_schedule_id",
  as: "roomCapacities",
});

headModel.belongsTo(campusModel, { foreignKey: "campus_id", as: "headCampus" });
campusModel.hasMany(headModel, { foreignKey: "campus_id", as: "headCampus" });

headModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "headInstitute",
});
instituteModel.hasMany(headModel, {
  foreignKey: "institute_id",
  as: "headInstitute",
});

staffModel.belongsTo(departmentModel, {
  foreignKey: "department_id",
  as: "staffDepartment",
});
departmentModel.hasMany(staffModel, {
  foreignKey: "department_id",
  as: "staffDepartment",
});

staffModel.belongsTo(employeeModel, {
  foreignKey: "employee_id",
  as: "staffEmployee",
});
employeeModel.hasMany(staffModel, {
  foreignKey: "employee_id",
  as: "staffEmployee",
});

departmentModel.belongsTo(departmentModel, {
  foreignKey: "parent_department_id",
  as: "parentDepartment",
});
departmentModel.hasMany(departmentModel, {
  foreignKey: "parent_department_id",
  as: "childDepartments",
});

departmentPositionsModel.belongsTo(departmentModel, {
  foreignKey: "department_id",
  as: "department",
});
departmentModel.hasMany(departmentPositionsModel, {
  foreignKey: "department_id",
  as: "orgPositions",
});

userDepartmentPositionsModel.belongsTo(departmentPositionsModel, {
  foreignKey: "department_position_id",
  as: "position",
});
departmentPositionsModel.hasMany(userDepartmentPositionsModel, {
  foreignKey: "department_position_id",
  as: "heads",
});

userDepartmentPositionsModel.belongsTo(userModel, {
  foreignKey: "user_id",
  as: "assignee",
});
userModel.hasMany(userDepartmentPositionsModel, {
  foreignKey: "user_id",
  as: "orgHeads",
});

academicGroupScopeModel.belongsTo(courseModel, {
  foreignKey: "courseId",
  as: "course",
});
courseModel.hasMany(academicGroupScopeModel, {
  foreignKey: "courseId",
  as: "academicGroupScopes",
});

academicGroupScopeModel.belongsTo(subjectModel, {
  foreignKey: "contextSubjectId",
  as: "contextSubject",
});
subjectModel.hasMany(academicGroupScopeModel, {
  foreignKey: "contextSubjectId",
  as: "academicGroupScopesContext",
});

academicGroupScopeModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "session",
});
sessionModel.hasMany(academicGroupScopeModel, {
  foreignKey: "sessionId",
  as: "academicGroupScopes",
});

academicGroupScopeModel.belongsTo(classSectionTermModel, {
  foreignKey: "classSectionTermId",
  as: "classSectionTerm",
});
classSectionTermModel.hasMany(academicGroupScopeModel, {
  foreignKey: "classSectionTermId",
  as: "academicGroupScopes",
});

academicGroupModel.belongsTo(academicGroupScopeModel, {
  foreignKey: "academicGroupScopeId",
  as: "scope",
});
academicGroupScopeModel.hasMany(academicGroupModel, {
  foreignKey: "academicGroupScopeId",
  as: "groups",
});

academicGroupUserModel.belongsTo(academicGroupModel, {
  foreignKey: "academicGroupId",
  as: "group",
});
academicGroupModel.hasMany(academicGroupUserModel, {
  foreignKey: "academicGroupId",
  as: "users",
});

academicGroupUserModel.belongsTo(userModel, {
  foreignKey: "userId",
  as: "user",
});
userModel.hasMany(academicGroupUserModel, {
  foreignKey: "userId",
  as: "academicGroupUsers",
});

academicGroupStudentModel.belongsTo(academicGroupModel, {
  foreignKey: "academicGroupId",
  as: "group",
});
academicGroupModel.hasMany(academicGroupStudentModel, {
  foreignKey: "academicGroupId",
  as: "students",
});

academicGroupStudentModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(academicGroupStudentModel, {
  foreignKey: "studentId",
  as: "academicGroupStudents",
});

syllabusModel.hasMany(syllabusDetailsModel, {
  foreignKey: "syllabus_id",
  as: "syllabusDetails",
});
syllabusDetailsModel.belongsTo(syllabusModel, {
  foreignKey: "syllabus_id",
  as: "syllabus",
});

syllabusDetailsModel.belongsTo(subjectModel, {
  foreignKey: "subject_id",
  as: "syllabusSubject",
});
subjectModel.hasMany(syllabusDetailsModel, {
  foreignKey: "subject_id",
  as: "syllabusSubject",
});

syllabusModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "syllabusInstitute",
});
instituteModel.hasMany(syllabusModel, {
  foreignKey: "institute_id",
  as: "syllabusInstitute",
});

syllabusModel.belongsTo(acedmicYearModel, {
  foreignKey: "acedmic_year_id",
  as: "syllabusAcedmicYear",
});
acedmicYearModel.hasMany(syllabusModel, {
  foreignKey: "acedmic_year_id",
  as: "syllabusAcedmicYear",
});

syllabusModel.belongsTo(courseModel, {
  foreignKey: "course_id",
  as: "syllabusCourse",
});
courseModel.hasMany(syllabusModel, {
  foreignKey: "course_id",
  as: "syllabusCourse",
});

// syllabusModel.belongsTo(classSectionModel, { foreignKey: 'class_sections_id', as: 'syllabusClassSection' });
// classSectionModel.hasMany(syllabusModel, { foreignKey: 'class_sections_id', as: 'syllabusClassSection' });

faculityLoadModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "employee",
});
employeeModel.hasMany(faculityLoadModel, {
  foreignKey: "employeeId",
  as: "faculityLoads",
});

sessionModel.belongsTo(acedmicYearModel, {
  foreignKey: "academicYearId",
  as: "sessionAcedmic",
});
acedmicYearModel.hasMany(sessionModel, {
  foreignKey: "academicYearId",
  as: "sessionAcedmic",
});

poModel.belongsTo(courseModel, { foreignKey: "course_id", as: "courseDetail" });
courseModel.hasMany(poModel, { foreignKey: "course_id", as: "courseDetail" });

subjectModel.belongsTo(courseModel, {
  foreignKey: "courseId",
  as: "courseInfo",
});
courseModel.hasMany(subjectModel, {
  foreignKey: "courseId",
  as: "subjectInfo",
});

subjectModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institutedSubject",
});
instituteModel.hasMany(subjectModel, {
  foreignKey: "instituteId",
  as: "institutedSubject",
});

// semesterModel.hasMany(classSectionModel, { foreignKey: "semesterId", as: "classSections" });

coModel.belongsTo(syllabusDetailsModel, {
  foreignKey: "syllabus_details_id",
  as: "cosyllabus",
});
syllabusDetailsModel.hasMany(coModel, {
  foreignKey: "syllabus_details_id",
  as: "cosyllabus",
});

coWeightageModel.belongsTo(coModel, { foreignKey: "co_id", as: "codetail" });
coModel.hasMany(coWeightageModel, { foreignKey: "co_id", as: "codetail" });

classSectionModel.belongsTo(sessionModel, {
  foreignKey: "session_id",
  as: "classSession",
});
sessionModel.hasMany(classSectionModel, {
  foreignKey: "session_id",
  as: "classSession",
});

sessionModel.hasMany(sessionCouseMappingModel, {
  foreignKey: "sessionId",
  as: "courseMappings",
});
sessionCouseMappingModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "session",
});

courseModel.hasMany(sessionCouseMappingModel, {
  foreignKey: "courseId",
  as: "sessionCourseMappings",
});
sessionCouseMappingModel.belongsTo(courseModel, {
  foreignKey: "courseId",
  as: "courses",
});

courseModel.hasMany(sessionModel, {
  foreignKey: "courseId",
  as: "sessions",
});
sessionModel.belongsTo(courseModel, {
  foreignKey: "courseId",
  as: "course",
});

classScheduleModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
classScheduleModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "employeeDetails",
});

feePlanItemModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
batchModel.hasMany(feePlanItemModel, {
  foreignKey: "batchId",
  as: "feePlanItems",
});

feePlanPublishHistoryModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
batchModel.hasMany(feePlanPublishHistoryModel, {
  foreignKey: "batchId",
  as: "feePlanPublishHistory",
});

feePlanPublishHistoryModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteFeePlanPublishHistory",
});
instituteModel.hasMany(feePlanPublishHistoryModel, {
  foreignKey: "instituteId",
  as: "feePlanPublishHistoryList",
});

feePlanItemModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteFeePlanItem",
});
instituteModel.hasMany(feePlanItemModel, {
  foreignKey: "instituteId",
  as: "feePlanItemList",
});

studentFeeInvoiceModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "studentFeeInvoiceStudent",
});
studentModel.hasMany(studentFeeInvoiceModel, {
  foreignKey: "studentId",
  as: "studentFeeInvoices",
});

studentFeeInvoiceModel.belongsTo(feePlanItemModel, {
  foreignKey: "feePlanItemId",
  as: "feePlanItem",
});
feePlanItemModel.hasMany(studentFeeInvoiceModel, {
  foreignKey: "feePlanItemId",
  as: "studentFeeInvoices",
});

studentFeeInvoiceModel.belongsTo(billingScheduleItemsModel, {
  foreignKey: "billingScheduleItemId",
  as: "billingScheduleItem",
});
billingScheduleItemsModel.hasMany(studentFeeInvoiceModel, {
  foreignKey: "billingScheduleItemId",
  as: "studentFeeInvoices",
});

studentFeeInvoiceModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteStudentFeeInvoice",
});
instituteModel.hasMany(studentFeeInvoiceModel, {
  foreignKey: "instituteId",
  as: "studentFeeInvoiceList",
});

feePlanSubItemsModel.belongsTo(feeTypeCatalogModel, {
  foreignKey: "feeTypeId",
  as: "feeTypeCatalog",
});
feeTypeCatalogModel.hasMany(feePlanSubItemsModel, {
  foreignKey: "feeTypeId",
  as: "catalogFeePlanSubItems",
});

feePlanSubItemsModel.belongsTo(feePlanItemModel, {
  foreignKey: "feePlanItemId",
  as: "feePlanItem",
});
feePlanItemModel.hasMany(feePlanSubItemsModel, {
  foreignKey: "feePlanItemId",
  as: "feePlanSubItems",
});

feePlanSubItemsModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteFeePlanSubItems",
});
instituteModel.hasMany(feePlanSubItemsModel, {
  foreignKey: "instituteId",
  as: "feePlanSubItemsList",
});

studentFeeInvoiceItemsModel.belongsTo(studentFeeInvoiceModel, {
  foreignKey: "studentFeeInvoiceId",
  as: "studentFeeInvoice",
});
studentFeeInvoiceModel.hasMany(studentFeeInvoiceItemsModel, {
  foreignKey: "studentFeeInvoiceId",
  as: "feeInvoiceItems",
});

studentFeePaymentModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteStudentFeePayment",
});
instituteModel.hasMany(studentFeePaymentModel, {
  foreignKey: "instituteId",
  as: "studentFeePaymentList",
});

studentFeePaymentModel.hasMany(paymentItemModel, {
  foreignKey: "paymentId",
  as: "paymentItems",
});
paymentItemModel.belongsTo(studentFeePaymentModel, {
  foreignKey: "paymentId",
  as: "payment",
});

studentFeePaymentModel.belongsTo(studentModel, {
  foreignKey: "payeeId",
  targetKey: "studentId",
  constraints: false,
  as: "studentPayee",
});
studentFeePaymentModel.belongsTo(employeeModel, {
  foreignKey: "payeeId",
  targetKey: "employeeId",
  constraints: false,
  as: "employeePayee",
});
studentFeePaymentModel.belongsTo(employeeModel, {
  foreignKey: "payeeId",
  targetKey: "userId",
  constraints: false,
  as: "employeeUserPayee",
});

studentFeeInvoiceItemsModel.belongsTo(feeTypeCatalogModel, {
  foreignKey: "feeTypeId",
  as: "feeTypeCatalog",
});
feeTypeCatalogModel.hasMany(studentFeeInvoiceItemsModel, {
  foreignKey: "feeTypeId",
  as: "studentFeeInvoiceItems",
});

lessonModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "lessonSubject",
});
subjectModel.hasMany(lessonModel, {
  foreignKey: "subjectId",
  as: "lessonSubject",
});

lessonModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
userModel.hasMany(lessonModel, { foreignKey: "userId", as: "lessons" });

lectureWindowModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "lectureWindowSubject",
});
subjectModel.hasMany(lectureWindowModel, {
  foreignKey: "subjectId",
  as: "lectureWindows",
});

lectureWindowModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "lectureWindowEmployee",
});
employeeModel.hasMany(lectureWindowModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "lectureWindows",
});

lectureWindowModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "lectureWindowSession",
});
sessionModel.hasMany(lectureWindowModel, {
  foreignKey: "sessionId",
  as: "lectureWindows",
});

lectureWindowModel.hasMany(lessonModel, {
  foreignKey: "lectureWindowId",
  as: "lessons",
});
lessonModel.belongsTo(lectureWindowModel, {
  foreignKey: "lectureWindowId",
  as: "lectureWindow",
});

lectureWindowModel.belongsTo(s3FileModel, {
  foreignKey: "s3FileId",
  as: "s3File",
});
s3FileModel.hasMany(lectureWindowModel, {
  foreignKey: "s3FileId",
  as: "lectureWindows",
});

lessonModel.belongsTo(s3FileModel, {
  foreignKey: "s3FileId",
  as: "s3File",
});
s3FileModel.hasMany(lessonModel, {
  foreignKey: "s3FileId",
  as: "lessons",
});

lessonModel.belongsTo(semesterModel, {
  foreignKey: "subjectId",
  as: "lessionSemester",
});
semesterModel.hasMany(lessonModel, {
  foreignKey: "subjectId",
  as: "semesterLession",
});

lessonModel.belongsTo(sessionModel, {
  foreignKey: "subjectId",
  as: "lessionSession",
});
sessionModel.hasMany(lessonModel, {
  foreignKey: "subjectId",
  as: "sessionLession",
});

topicModel.belongsTo(lessonModel, {
  foreignKey: "lessonId",
  as: "lessonTopic",
});
lessonModel.hasMany(topicModel, { foreignKey: "lessonId", as: "topicSession" });

lessonMappingModel.belongsTo(topicModel, {
  foreignKey: "topicId",
  as: "mappingTopic",
});
topicModel.hasMany(lessonMappingModel, {
  foreignKey: "topicId",
  as: "topicMapping",
});

subTopicModel.belongsTo(topicModel, { foreignKey: "topicId", as: "topic" });
topicModel.hasMany(subTopicModel, { foreignKey: "topicId", as: "subTopic" });

lessonMappingModel.belongsTo(timeTableCellDateWiseModel, {
  foreignKey: "timeTableCellDateWiseId",
  as: "timeTableCellDateWise",
});
timeTableCellDateWiseModel.hasMany(lessonMappingModel, {
  foreignKey: "timeTableCellDateWiseId",
  as: "lessonMappings",
});

lessonMappingModel.belongsTo(timeTableCellModel, {
  foreignKey: "timeTableCellId",
  as: "timeTableCell",
});
timeTableCellModel.hasMany(lessonMappingModel, {
  foreignKey: "timeTableCellId",
  as: "lessonMappings",
});

syllabusUnitModel.belongsTo(acedmicYearModel, {
  foreignKey: "academicYearId",
  targetKey: "academicYearId",
  as: "acedmicYearUnit",
});
acedmicYearModel.hasMany(syllabusUnitModel, {
  foreignKey: "academicYearId",
  sourceKey: "academicYearId",
  as: "syllabusUnitsAcedmic",
});

syllabusUnitModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "sessionUnit",
});
sessionModel.hasMany(syllabusUnitModel, {
  foreignKey: "sessionId",
  as: "syllabusUnitsSession",
});

syllabusUnitModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subjectUnit",
});
subjectModel.hasMany(syllabusUnitModel, {
  foreignKey: "subjectId",
  as: "syllabusUnitsSubject",
});

syllabusUnitModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "instituteUnit",
});
instituteModel.hasMany(syllabusUnitModel, {
  foreignKey: "instituteId",
  as: "syllabusUnitsInstitute",
});
scheduleModel.hasMany(scheduleAssignModel, {
  foreignKey: "scheduleId",
  as: "assignedEmployees",
});
scheduleAssignModel.belongsTo(scheduleModel, {
  foreignKey: "scheduleId",
  as: "schedule",
});

userModel.hasMany(scheduleAssignModel, {
  foreignKey: "userId",
  as: "assignedSchedules",
});
scheduleAssignModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
scheduleAssignModel.belongsTo(employeeModel, { foreignKey: "userId", targetKey: "userId", as: "employeeSchedule" });
employeeModel.hasMany(scheduleAssignModel, { foreignKey: "userId", sourceKey: "userId", as: "employeeScheduleAssigns" });

scheduleAssignModel.hasMany(teacherAttendeceModel, {
  foreignKey: "scheduleAssignId",
  as: "attendances",
});
teacherAttendeceModel.belongsTo(scheduleAssignModel, {
  foreignKey: "scheduleAssignId",
  as: "scheduleAssign",
});

leaveRequestModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
userModel.hasMany(leaveRequestModel, {
  foreignKey: "userId",
  as: "leaveRequests",
});

leaveRequestModel.belongsTo(leavePolicyModel, {
  foreignKey: "policy_id",
  as: "leaveRequestsPolicy",
});
leavePolicyModel.hasMany(leaveRequestModel, {
  foreignKey: "policy_id",
  as: "leaveRequests",
});

leaveBalanceModel.belongsTo(leavePolicyModel, {
  foreignKey: "policy_id",
  as: "leaveBalancePolicy",
});
leavePolicyModel.hasMany(leaveBalanceModel, {
  foreignKey: "policy_id",
  as: "leaveBalance",
});

// Leave Policy Entitlements Associations
leavePolicyModel.hasMany(leavePolicyEntitlementModel, {
  foreignKey: "policy_id",
  as: "entitlements",
});
leavePolicyEntitlementModel.belongsTo(leavePolicyModel, {
  foreignKey: "policy_id",
  as: "policy",
});
leavePolicyEntitlementModel.belongsTo(leaveTypeModel, {
  foreignKey: "leave_type_id",
  as: "leaveTypeMaster",
});
leaveTypeModel.hasMany(leavePolicyEntitlementModel, {
  foreignKey: "leave_type_id",
  as: "policyEntitlements",
});

// Leave Policy Roles Associations
leavePolicyModel.hasMany(leavePolicyRoleModel, {
  foreignKey: "policy_id",
  as: "roleAssignments",
});
leavePolicyRoleModel.belongsTo(leavePolicyModel, {
  foreignKey: "policy_id",
  as: "policy",
});
leavePolicyRoleModel.belongsTo(roleModel, {
  foreignKey: "role_id",
  as: "role",
});
roleModel.hasMany(leavePolicyRoleModel, {
  foreignKey: "role_id",
  as: "leavePolicyRoles",
});

// Leave Policy Selected Employees Associations
leavePolicyRoleModel.hasMany(leavePolicyEmployeeModel, {
  foreignKey: "policy_role_id",
  as: "selectedEmployees",
});
leavePolicyEmployeeModel.belongsTo(leavePolicyRoleModel, {
  foreignKey: "policy_role_id",
  as: "policyRole",
});
leavePolicyEmployeeModel.belongsTo(userModel, {
  foreignKey: "user_id",
  as: "user",
});
leavePolicyEmployeeModel.belongsTo(employeeModel, {
  foreignKey: "user_id",
  targetKey: "userId",
  as: "employee",
});

// Leave Type Associations
leaveTypeModel.belongsTo(universityModel, { foreignKey: "university_id", as: "university" });
universityModel.hasMany(leaveTypeModel, { foreignKey: "university_id", as: "leaveTypes" });

leaveTypeModel.belongsTo(instituteModel, { foreignKey: "institute_id", as: "institute" });
instituteModel.hasMany(leaveTypeModel, { foreignKey: "institute_id", as: "leaveTypes" });

leaveTypeModel.belongsTo(userModel, { foreignKey: "created_by", as: "creator" });
leaveTypeModel.belongsTo(userModel, { foreignKey: "updated_by", as: "updater" });

// Leave Type 1:1 Detail Associations
leaveTypeModel.hasOne(leaveTypeEligibilityModel, { foreignKey: "leave_type_id", as: "eligibility" });
leaveTypeEligibilityModel.belongsTo(leaveTypeModel, { foreignKey: "leave_type_id", as: "leaveType" });

leaveTypeModel.hasOne(leaveTypeHolidaysCarryForwardModel, { foreignKey: "leave_type_id", as: "holidaysCarryForward" });
leaveTypeHolidaysCarryForwardModel.belongsTo(leaveTypeModel, { foreignKey: "leave_type_id", as: "leaveType" });

leaveTypeModel.hasOne(leaveTypeEncashmentModel, { foreignKey: "leave_type_id", as: "encashment" });
leaveTypeEncashmentModel.belongsTo(leaveTypeModel, { foreignKey: "leave_type_id", as: "leaveType" });

// Approval Request Associations
approvalRequestModel.belongsTo(userModel, { foreignKey: "requested_by", as: "requester" });
approvalRequestModel.belongsTo(userModel, { foreignKey: "approved_by_id", as: "approvedBy" });
approvalRequestModel.belongsTo(userModel, { foreignKey: "skipped_by_user_id", as: "skippedBy" });
approvalRequestModel.belongsTo(departmentPositionsModel, { foreignKey: "assigned_to_position_id", as: "assignedPosition" });
approvalRequestModel.belongsTo(universityModel, { foreignKey: "university_id", as: "university" });
approvalRequestModel.belongsTo(instituteModel, { foreignKey: "institute_id", as: "institute" });
approvalRequestModel.belongsTo(leaveRequestModel, { foreignKey: "resource_id", constraints: false, as: "leaveRequest" });
leaveRequestModel.hasMany(approvalRequestModel, { foreignKey: "resource_id", constraints: false, as: "approvalRequests" });
approvalRequestModel.belongsTo(departmentModel, { foreignKey: "department_id", as: "department" });
leaveRequestModel.belongsTo(departmentModel, { foreignKey: "department_id", as: "department" });

examScheduleModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subjectSchedule",
});
subjectModel.hasMany(examScheduleModel, {
  foreignKey: "subjectId",
  as: "scheduleSubject",
});

examScheduleModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
batchModel.hasMany(examScheduleModel, {
  foreignKey: "batchId",
  as: "examSchedules",
});

examScheduleModel.belongsTo(curriculumSubjectTermMappingModel, {
  foreignKey: "curriculumSubjectTermMappingId",
  as: "curriculumSubjectTermMapping",
});
curriculumSubjectTermMappingModel.hasMany(examScheduleModel, {
  foreignKey: "curriculumSubjectTermMappingId",
  as: "examSchedules",
});

examScheduleModel.belongsTo(assessmentPlanSubjectMappingModel, {
  foreignKey: "assessmentPlanSubjectMappingId",
  as: "assessmentPlanSubjectMapping",
});
assessmentPlanSubjectMappingModel.hasMany(examScheduleModel, {
  foreignKey: "assessmentPlanSubjectMappingId",
  as: "examSchedules",
});


examSetupTypeModel.hasMany(syllabusDetailsModel, {
  foreignKey: "exam_setup_type_id",
  as: "syllabusDetailsExam",
});
syllabusDetailsModel.belongsTo(examSetupTypeModel, {
  foreignKey: "exam_setup_type_id",
  as: "examSetupTypeSyllabus",
});

campusModel.hasMany(libraryFloorModel, {
  foreignKey: "campus_id",
  as: "floorCampus",
});
libraryFloorModel.belongsTo(campusModel, {
  foreignKey: "campus_id",
  as: "campusFloor",
});

instituteModel.hasMany(libraryFloorModel, {
  foreignKey: "institute_id",
  as: "floorInstitute",
});
libraryFloorModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "instituteFloor",
});

libraryFloorModel.hasMany(libraryAisleModel, {
  foreignKey: "library_floor_id",
  as: "aisles",
});
libraryAisleModel.belongsTo(libraryFloorModel, {
  foreignKey: "library_floor_id",
  as: "floor",
});

// libraryFloorModel.hasMany(libraryCreationModel, { foreignKey: "library_floor_id", as: "libraryCreations" });
// libraryCreationModel.belongsTo(libraryFloorModel, { foreignKey: "library_floor_id", as: "floorDetails" });

libraryCreationModel.hasMany(libraryFloorModel, {
  foreignKey: "library_creation_id",
  as: "floorDetails",
});
libraryFloorModel.belongsTo(libraryCreationModel, {
  foreignKey: "library_creation_id",
  as: "libraryCreations",
});

libraryAisleModel.hasMany(libraryRackModel, {
  foreignKey: "library_aisle_id",
  as: "racks",
});
libraryRackModel.belongsTo(libraryAisleModel, {
  foreignKey: "library_aisle_id",
  as: "aisle",
});

libraryRackModel.hasMany(libraryRowModel, {
  foreignKey: "library_rack_id",
  as: "rows",
});
libraryRowModel.belongsTo(libraryRackModel, {
  foreignKey: "library_rack_id",
  as: "rack",
});

libraryBookModel.hasMany(libraryBookInventoryModel, {
  foreignKey: "library_book_id",
  as: "inventoryCopies",
});
libraryBookInventoryModel.belongsTo(libraryBookModel, {
  foreignKey: "library_book_id",
  as: "bookDetails",
});
// member_id → students.student_id (STUDENT) or employee.user_id (TEACHER) per member_type
studentModel.hasMany(libraryIssueBookTransactionModel, {
  foreignKey: "memberId",
  scope: { memberType: "STUDENT" },
  constraints: false,
  as: "libraryIssueBookTransactions",
});
libraryIssueBookTransactionModel.belongsTo(studentModel, {
  foreignKey: "memberId",
  targetKey: "studentId",
  constraints: false,
  as: "studentMember",
});

employeeModel.hasMany(libraryIssueBookTransactionModel, {
  foreignKey: "memberId",
  sourceKey: "userId",
  scope: { memberType: "TEACHER" },
  constraints: false,
  as: "libraryIssueBookTransactions",
});
libraryIssueBookTransactionModel.belongsTo(employeeModel, {
  foreignKey: "memberId",
  targetKey: "userId",
  constraints: false,
  as: "teacherMember",
});

libraryIssueBookTransactionModel.hasMany(libraryBookIssueInventoryItemModel, {
  foreignKey: "libraryIssueBookTransactionId",
  as: "inventoryItems",
});
libraryBookIssueInventoryItemModel.belongsTo(libraryIssueBookTransactionModel, {
  foreignKey: "libraryIssueBookTransactionId",
  as: "issueBookTransaction",
});
libraryBookInventoryModel.hasMany(libraryBookIssueInventoryItemModel, {
  foreignKey: "inventoryId",
  as: "issuedTransactionItems",
});
libraryBookIssueInventoryItemModel.belongsTo(libraryBookInventoryModel, {
  foreignKey: "inventoryId",
  as: "inventory",
});
libraryReturnBookTransactionModel.hasMany(libraryBookIssueInventoryItemModel, {
  foreignKey: "libraryReturnBookTransactionId",
  as: "inventoryItems",
});
libraryBookIssueInventoryItemModel.belongsTo(
  libraryReturnBookTransactionModel,
  {
    foreignKey: "libraryReturnBookTransactionId",
    as: "returnBookTransaction",
  },
);

libraryCreationModel.hasMany(libraryBookModel, {
  foreignKey: "library_creation_id",
  sourceKey: "libraryCreationId",
  as: "books",
});
libraryBookModel.belongsTo(libraryCreationModel, {
  foreignKey: "library_creation_id",
  targetKey: "libraryCreationId",
  as: "library",
});

libraryBookModel.hasMany(libraryBookCategoryMappingModel, {
  foreignKey: "library_book_id",
  as: "categoryMappings",
});
libraryBookCategoryMappingModel.belongsTo(libraryBookModel, {
  foreignKey: "library_book_id",
  as: "book",
});
libraryBookCategoryMappingModel.belongsTo(libraryCategoryModel, {
  foreignKey: "library_category_id",
  as: "category",
});
libraryCategoryModel.hasMany(libraryBookCategoryMappingModel, {
  foreignKey: "library_category_id",
  as: "bookMappings",
});

libraryBookModel.hasMany(libraryBookSubjectMappingModel, {
  foreignKey: "library_book_id",
  as: "subjectMappings",
});
libraryBookModel.belongsTo(s3FileModel, {
  foreignKey: "s3FileId",
  as: "s3File",
});
s3FileModel.hasMany(libraryBookModel, {
  foreignKey: "s3FileId",
  as: "libraryBooks",
});
libraryBookSubjectMappingModel.belongsTo(libraryBookModel, {
  foreignKey: "library_book_id",
  as: "book",
});
libraryBookSubjectMappingModel.belongsTo(subjectModel, {
  foreignKey: "library_subject_id",
  as: "subject",
});
subjectModel.hasMany(libraryBookSubjectMappingModel, {
  foreignKey: "library_subject_id",
  as: "libraryBookMappings",
});

libraryAisleModel.hasMany(libraryBookInventoryModel, {
  foreignKey: "library_aisle_id",
  as: "inventoryAisle",
});
libraryBookInventoryModel.belongsTo(libraryAisleModel, {
  foreignKey: "library_aisle_id",
  as: "aisleDetails",
});

libraryRackModel.hasMany(libraryBookInventoryModel, {
  foreignKey: "library_rack_id",
  as: "inventoryRack",
});
libraryBookInventoryModel.belongsTo(libraryRackModel, {
  foreignKey: "library_rack_id",
  as: "rackDetails",
});

libraryRowModel.hasMany(libraryBookInventoryModel, {
  foreignKey: "library_row_id",
  as: "inventoryRow",
});
libraryBookInventoryModel.belongsTo(libraryRowModel, {
  foreignKey: "library_row_id",
  as: "rowDetails",
});

studentModel.hasMany(libraryBookInventoryModel, {
  foreignKey: "student_id",
  as: "studentIssuedBooks",
});
libraryBookInventoryModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "studentDetailsBook",
});

employeeModel.hasMany(libraryBookInventoryModel, {
  foreignKey: "employeeId",
  sourceKey: "employeeId",
  as: "employeeIssuedBooks",
});
libraryBookInventoryModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  targetKey: "employeeId",
  as: "employeeDetailsBook",
});

syllabusDetailsModel.hasMany(classSubjectMapperModel, {
  foreignKey: "subjectId",
  as: "classSubjects",
});
classSubjectMapperModel.belongsTo(syllabusDetailsModel, {
  foreignKey: "subjectId",
  as: "subjectDetails",
});

internalAssessmentModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "assessmentSubject",
});
subjectModel.hasMany(internalAssessmentModel, {
  foreignKey: "subjectId",
  as: "subjectAssessments",
});

internalAssessmentModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "assessmentSession",
});
sessionModel.hasMany(internalAssessmentModel, {
  foreignKey: "sessionId",
  as: "sessionInternalAssessments",
});

internalAssessmentModel.belongsTo(classSectionTermModel, {
  foreignKey: "classSectionTermId",
  as: "assessmentClassSectionTerm",
});
classSectionTermModel.hasMany(internalAssessmentModel, {
  foreignKey: "classSectionTermId",
  as: "classSectionTermInternalAssessments",
});

internalAssessmentModel.belongsTo(examSetupTypeModel, {
  foreignKey: "examSetupTypeId",
  as: "assessmentExamType",
});
examSetupTypeModel.hasMany(internalAssessmentModel, {
  foreignKey: "examSetupTypeId",
  as: "examTypeAssessments",
});

internalAssessmentModel.belongsTo(userModel, {
  foreignKey: "userId",
  as: "user",
});
userModel.hasMany(internalAssessmentModel, {
  foreignKey: "userId",
  as: "assessments",
});

internalAssessmentModel.hasMany(internalAssessmentStudentEvaluationModel, {
  foreignKey: "internalAssessmentId",
  as: "studentEvaluations",
});
internalAssessmentStudentEvaluationModel.belongsTo(internalAssessmentModel, {
  foreignKey: "internalAssessmentId",
  as: "internalAssessment",
});

internalAssessmentStudentEvaluationModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(internalAssessmentStudentEvaluationModel, {
  foreignKey: "studentId",
  as: "internalAssessmentStudentEvaluations",
});

studentModel.hasMany(assessmentEvaluationModel, {
  foreignKey: "studentId",
  as: "studentresult",
});
assessmentEvaluationModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "studentevaluation",
});

subjectModel.hasMany(assessmentEvaluationModel, {
  foreignKey: "subjectId",
  as: "assessmentEvaluations",
});
assessmentEvaluationModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subject",
});

electiveSubjectModel.hasMany(assessmentEvaluationModel, {
  foreignKey: "electiveSubjectId",
  as: "assessmentEvaluations",
});
assessmentEvaluationModel.belongsTo(electiveSubjectModel, {
  foreignKey: "electiveSubjectId",
  as: "electiveSubject",
});

classSectionTermModel.hasMany(assessmentEvaluationModel, {
  foreignKey: "classSectionTermId",
  as: "assessmentEvaluations",
});
assessmentEvaluationModel.belongsTo(classSectionTermModel, {
  foreignKey: "classSectionTermId",
  as: "classSectionTerm",
});

assessmentEvaluationModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "evaluationEmployee",
});
employeeModel.hasMany(assessmentEvaluationModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "evaluationEmployee",
});

jobModel.belongsTo(jobSettingModel, {
  foreignKey: "jobSettingId",
  as: "jobType",
});
jobSettingModel.hasMany(jobModel, { foreignKey: "jobSettingId", as: "jobs" });

jobModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });
userModel.hasMany(jobModel, { foreignKey: "userId", as: "jobs" });

jobModel.belongsTo(departmentModel, {
  foreignKey: "departmentId",
  as: "departmentJobs",
});
departmentModel.hasMany(jobModel, {
  foreignKey: "departmentId",
  as: "jobsDepartment",
});

jobModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subjectJobs",
});
subjectModel.hasMany(jobModel, { foreignKey: "subjectId", as: "jobsSubject" });

jobModel.belongsTo(courseModel, { foreignKey: "courseId", as: "courseJobs" });
courseModel.hasMany(jobModel, { foreignKey: "courseId", as: "jobsCourse" });

gradingModel.hasMany(gradingGradeModel, {
  foreignKey: "gradingId",
  as: "grades",
  onDelete: "CASCADE",
});
gradingGradeModel.belongsTo(gradingModel, {
  foreignKey: "gradingId",
  as: "grading",
});

gradingModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
universityModel.hasMany(gradingModel, {
  foreignKey: "universityId",
  as: "gradings",
});

creditModel.belongsTo(courseModel, {
  foreignKey: "courseId",
  as: "courseCredit",
});
courseModel.hasMany(creditModel, {
  foreignKey: "courseId",
  as: "creditsCourse",
});

creditModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "sessionCredit",
});
sessionModel.hasMany(creditModel, {
  foreignKey: "sessionId",
  as: "creditsSession",
});

creditModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subjectCredit",
});
subjectModel.hasMany(creditModel, {
  foreignKey: "subjectId",
  as: "creditsSubject",
});

examSetupTypeModel.hasMany(evalutionModel, {
  foreignKey: "examSetupTypeId",
  as: "evalutionsexam",
});
evalutionModel.belongsTo(examSetupTypeModel, {
  foreignKey: "examSetupTypeId",
  as: "examSetupTypeEvalution",
});

subjectModel.hasMany(evalutionModel, {
  foreignKey: "subjectId",
  as: "evalutionsSub",
});
evalutionModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subjectEvalution",
});

userModel.hasMany(evalutionModel, { foreignKey: "userId", as: "evalutions" });
evalutionModel.belongsTo(userModel, { foreignKey: "userId", as: "user" });

evalutionModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "evalutionEmployee",
});
employeeModel.hasMany(evalutionModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "evalutionEmployeeRows",
});

jobModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "jobEmployee",
});
employeeModel.hasMany(jobModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "jobEmployeeRows",
});

teacherSubstituteModel.belongsTo(employeeModel, {
  foreignKey: "userId",
  targetKey: "userId",
  as: "employee",
});
employeeModel.hasMany(teacherSubstituteModel, {
  foreignKey: "userId",
  sourceKey: "userId",
  as: "teacherSubstituteEmployeeRows",
});

teacherSubstituteModel.belongsTo(employeeModel, {
  foreignKey: "substituteUserId",
  targetKey: "userId",
  as: "substituteEmployee",
});
employeeModel.hasMany(teacherSubstituteModel, {
  foreignKey: "substituteUserId",
  sourceKey: "userId",
  as: "substituteTeacherAssignmentRows",
});

userModel.hasOne(employeeModel, {
  foreignKey: "userId",
  as: "employee",
});

employeeModel.belongsTo(userModel, {
  foreignKey: "userId",
  as: "user",
});

userModel.belongsTo(instituteModel, {
  foreignKey: "defaultInstituteId",
  as: "institute",
});

instituteModel.hasMany(userModel, {
  foreignKey: "defaultInstituteId",
  as: "users",
});

teacherExamAssignmentModel.belongsTo(examScheduleModel, {
  foreignKey: "examScheduleId",
  as: "examSchedule",
});
examScheduleModel.hasMany(teacherExamAssignmentModel, {
  foreignKey: "examScheduleId",
  as: "teacherAssignments",
});

teacherExamAssignmentModel.belongsTo(acedmicYearModel, {
  foreignKey: "academicYearId",
  as: "acedmicYear",
});
acedmicYearModel.hasMany(teacherExamAssignmentModel, {
  foreignKey: "academicYearId",
  as: "examAssignmentsYear",
});

teacherExamAssignmentModel.belongsTo(employeeModel, {
  foreignKey: "employeeId",
  as: "teacherEmployee",
});
employeeModel.hasMany(teacherExamAssignmentModel, {
  foreignKey: "employeeId",
  as: "examAssignmentsEmployee",
});

teacherSubstituteModel.belongsTo(userModel, {
  foreignKey: "userId",
  as: "user",
});
userModel.hasMany(teacherSubstituteModel, {
  foreignKey: "userId",
  as: "teacherSubstitutes",
});

teacherSubstituteModel.belongsTo(userModel, {
  foreignKey: "substituteUserId",
  as: "substituteUser",
});
userModel.hasMany(teacherSubstituteModel, {
  foreignKey: "substituteUserId",
  as: "substituteAssignments",
});

questionPaperModel.belongsTo(examScheduleModel, {
  foreignKey: "examScheduleId",
  as: "examSchedule",
});
examScheduleModel.hasMany(questionPaperModel, {
  foreignKey: "examScheduleId",
  as: "questionPapers",
});

// questionPaperBlueprint Associations
questionPaperBlueprintModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subject",
});
subjectModel.hasMany(questionPaperBlueprintModel, {
  foreignKey: "subjectId",
  as: "blueprints",
});

questionPaperBlueprintModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
universityModel.hasMany(questionPaperBlueprintModel, {
  foreignKey: "universityId",
  as: "universityBlueprints",
});

questionPaperBlueprintModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
userModel.hasMany(questionPaperBlueprintModel, {
  foreignKey: "createdBy",
  as: "createdBlueprints",
});

questionPaperBlueprintModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});
userModel.hasMany(questionPaperBlueprintModel, {
  foreignKey: "updatedBy",
  as: "updatedBlueprints",
});

subjectWeightageModel.belongsTo(subjectModel, {
  foreignKey: "subject_id",
  as: "subject",
});
subjectModel.hasMany(subjectWeightageModel, {
  foreignKey: "subject_id",
  as: "subjectWeightages",
});

subjectWeightageModel.belongsTo(sessionModel, {
  foreignKey: "session_id",
  as: "session",
});
sessionModel.hasMany(subjectWeightageModel, {
  foreignKey: "session_id",
  as: "subjectWeightages",
});

examScheduleRoomCapacityModel.hasMany(studentExamSeatModel, {
  foreignKey: "exam_schedule_room_capacity_id",
  as: "seats",
});
studentExamSeatModel.belongsTo(examScheduleRoomCapacityModel, {
  foreignKey: "exam_schedule_room_capacity_id",
  as: "roomCapacity",
});

studentModel.hasMany(studentExamSeatModel, {
  foreignKey: "student_id",
  as: "examSeats",
});
studentExamSeatModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});

answerSheetQrModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});
studentModel.hasMany(answerSheetQrModel, {
  foreignKey: "student_id",
  as: "answerSheetQrs",
});

answerSheetQrModel.belongsTo(examScheduleModel, {
  foreignKey: "exam_schedule_id",
  as: "examSchedule",
});
examScheduleModel.hasMany(answerSheetQrModel, {
  foreignKey: "exam_schedule_id",
  as: "answerSheetQrs",
});

answerSheetQrModel.belongsTo(userModel, {
  foreignKey: "assigned_to_user",
  as: "assignedTeacher",
});
userModel.hasMany(answerSheetQrModel, {
  foreignKey: "assigned_to_user",
  as: "assignedAnswerSheetQrs",
});

answerSheetQrModel.belongsTo(answersheetEvalutionUserAssignmentModel, {
  foreignKey: "assignmentId",
  as: "evaluationAssignment",
});
answersheetEvalutionUserAssignmentModel.hasMany(answerSheetQrModel, {
  foreignKey: "assignmentId",
  as: "answerSheetQrs",
});

answersheetEvalutionUserAssignmentModel.belongsTo(userModel, {
  foreignKey: "assignedToUserId",
  as: "assignedEvaluator",
});
userModel.hasMany(answersheetEvalutionUserAssignmentModel, {
  foreignKey: "assignedToUserId",
  as: "answerSheetEvaluationAssignments",
});

answersheetEvalutionUserAssignmentModel.belongsTo(acedmicYearModel, {
  foreignKey: "academicYearId",
  as: "academicYear",
});
answersheetEvalutionUserAssignmentModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "createdByUser",
});
answersheetEvalutionUserAssignmentModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updatedByUser",
});

answerSheetQrModel.belongsTo(s3FileModel, {
  foreignKey: "file_upload_id",
  as: "s3File",
});
s3FileModel.hasOne(answerSheetQrModel, {
  foreignKey: "file_upload_id",
  as: "answerSheetQr",
});

answerSheetQrModel.hasMany(answerSheetAnnotationModel, {
  foreignKey: "answerSheetQrId",
  as: "annotations",
});
answerSheetAnnotationModel.belongsTo(answerSheetQrModel, {
  foreignKey: "answerSheetQrId",
  as: "answerSheetQr",
});

answerSheetAnnotationModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "createdByUser",
});
answerSheetAnnotationModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updatedByUser",
});

studentResultModel.belongsTo(examinationSessionModel, {
  foreignKey: "examinationSessionId",
  as: "examinationSession",
});
examinationSessionModel.hasMany(studentResultModel, {
  foreignKey: "examinationSessionId",
  as: "studentResults",
});
studentResultModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(studentResultModel, {
  foreignKey: "studentId",
  as: "studentResults",
});
studentResultModel.belongsTo(courseModel, {
  foreignKey: "courseId",
  as: "course",
});
courseModel.hasMany(studentResultModel, {
  foreignKey: "courseId",
  as: "studentResults",
});
studentResultModel.belongsTo(sessionModel, {
  foreignKey: "sessionId",
  as: "session",
});
sessionModel.hasMany(studentResultModel, {
  foreignKey: "sessionId",
  as: "studentResults",
});
studentResultModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
studentResultModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institute",
});
studentResultModel.belongsTo(assessmentPlanComponentModel, {
  foreignKey: "assessmentPlanComponentId",
  as: "assessmentPlanComponent",
});
assessmentPlanComponentModel.hasMany(studentResultModel, {
  foreignKey: "assessmentPlanComponentId",
  as: "studentResults",
});

studentResultModel.belongsTo(gradingModel, {
  foreignKey: "gradingId",
  as: "gradingScheme",
});
gradingModel.hasMany(studentResultModel, {
  foreignKey: "gradingId",
  as: "studentResults",
});

examSessionAnswerSheetModel.belongsTo(examinationSessionModel, {
  foreignKey: "examinationSessionId",
  as: "examinationSession",
});
examinationSessionModel.hasMany(examSessionAnswerSheetModel, {
  foreignKey: "examinationSessionId",
  as: "answerSheetUploads",
});
examSessionAnswerSheetModel.belongsTo(s3FileModel, {
  foreignKey: "s3FileId",
  as: "s3File",
});
s3FileModel.hasMany(examSessionAnswerSheetModel, {
  foreignKey: "s3FileId",
  as: "examSessionAnswerSheets",
});
examSessionAnswerSheetModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
// One answer sheet → many split job attempts
examSessionAnswerSheetModel.hasMany(pdfSplitJobModel, {
  foreignKey: "examSessionAnswerSheetId",
  as: "splitJobs",
});
pdfSplitJobModel.belongsTo(examSessionAnswerSheetModel, {
  foreignKey: "examSessionAnswerSheetId",
  as: "answerSheet",
});

studentHallTicketModel.belongsTo(examinationSessionModel, {
  foreignKey: "examination_session_id",
  as: "examinationSession",
});
examinationSessionModel.hasMany(studentHallTicketModel, {
  foreignKey: "examination_session_id",
  as: "hallTickets",
});

studentHallTicketModel.belongsTo(acedmicYearModel, {
  foreignKey: "acedmic_year_id",
  as: "academicYear",
});
acedmicYearModel.hasMany(studentHallTicketModel, {
  foreignKey: "acedmic_year_id",
  as: "hallTickets",
});

studentHallTicketModel.belongsTo(studentModel, {
  foreignKey: "student_id",
  as: "student",
});
studentModel.hasMany(studentHallTicketModel, {
  foreignKey: "student_id",
  as: "hallTickets",
});
studentModel.hasMany(attendanceModel, {
  foreignKey: "student_id",
  as: "attendances",
});
studentModel.hasMany(assessmentPlanModel, {
  foreignKey: "batchId",
  sourceKey: "batchId",
  as: "assessmentPlans",
});

studentHallTicketModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
instituteModel.hasMany(studentHallTicketModel, {
  foreignKey: "institute_id",
  as: "hallTickets",
});

studentHallTicketModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
universityModel.hasMany(studentHallTicketModel, {
  foreignKey: "university_id",
  as: "hallTickets",
});

studentHallTicketModel.belongsTo(userModel, {
  foreignKey: "marked_by",
  as: "markedUser",
});
userModel.hasMany(studentHallTicketModel, {
  foreignKey: "marked_by",
  as: "markedHallTickets",
});

s3FileModel.belongsTo(userModel, { foreignKey: "createdBy", as: "creator" });
userModel.hasMany(s3FileModel, { foreignKey: "createdBy", as: "s3Files" });
academicRegulationModel.belongsTo(gradingModel, {
  foreignKey: "gradingSchemeId",
  as: "gradingScheme",
});
gradingModel.hasMany(academicRegulationModel, {
  foreignKey: "gradingSchemeId",
  as: "academicRegulations",
});
academicRegulationModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
academicRegulationModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});
academicRegulationModel.hasMany(academicRegulationClassificationModel, {
  foreignKey: "academicRegulationId",
  as: "classifications",
});
academicRegulationClassificationModel.belongsTo(academicRegulationModel, {
  foreignKey: "academicRegulationId",
  as: "academicRegulation",
});

academicRegulationModel.hasMany(academicRegulationAssesmentSchemeModel, {
  foreignKey: "academicRegulationId",
  as: "assessmentSchemes",
});
academicRegulationAssesmentSchemeModel.belongsTo(academicRegulationModel, {
  foreignKey: "academicRegulationId",
  as: "academicRegulation",
});
academicRegulationAssesmentSchemeModel.belongsTo(gradingModel, {
  foreignKey: "gradingSchemeId",
  as: "gradingScheme",
});
gradingModel.hasMany(academicRegulationAssesmentSchemeModel, {
  foreignKey: "gradingSchemeId",
  as: "regulationAssessmentSchemes",
});

academicRegulationModel.hasMany(academicRegulationCourseMappingModel, {
  foreignKey: "academicRegulationId",
  as: "courseMappings",
});
academicRegulationCourseMappingModel.belongsTo(academicRegulationModel, {
  foreignKey: "academicRegulationId",
  as: "academicRegulation",
});
academicRegulationCourseMappingModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
batchModel.hasMany(academicRegulationCourseMappingModel, {
  foreignKey: "batchId",
  as: "regulationBatchMappings",
});

batchModel.belongsToMany(academicRegulationModel, {
  through: academicRegulationCourseMappingModel,
  foreignKey: "batchId",
  otherKey: "academicRegulationId",
  as: "mappedRegulations",
});
academicRegulationModel.belongsToMany(batchModel, {
  through: academicRegulationCourseMappingModel,
  foreignKey: "academicRegulationId",
  otherKey: "batchId",
  as: "batches",
});

// Subject Associations
subjectModel.belongsTo(courseModel, { foreignKey: "courseId", as: "course" });
courseModel.hasMany(subjectModel, { foreignKey: "courseId", as: "subjects" });

// Assessment Plan Associations
assessmentPlanModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
batchModel.hasMany(assessmentPlanModel, {
  foreignKey: "batchId",
  as: "assessmentPlans",
});

assessmentPlanModel.belongsTo(academicRegulationModel, {
  foreignKey: "regulationId",
  as: "academicRegulation",
});
academicRegulationModel.hasMany(assessmentPlanModel, {
  foreignKey: "regulationId",
  as: "assessmentPlans",
});

assessmentPlanModel.belongsTo(academicRegulationAssesmentSchemeModel, {
  foreignKey: "academicRegulationAssesmentSchemeId",
  as: "assessmentScheme",
});
academicRegulationAssesmentSchemeModel.hasMany(assessmentPlanModel, {
  foreignKey: "academicRegulationAssesmentSchemeId",
  as: "assessmentPlans",
});

assessmentPlanModel.belongsTo(gradingModel, {
  foreignKey: "gradingId",
  as: "gradingScheme",
});
gradingModel.hasMany(assessmentPlanModel, {
  foreignKey: "gradingId",
  as: "assessmentPlans",
});

assessmentPlanComponentModel.belongsTo(examSetupTypeModel, {
  foreignKey: "examSetupTypeId",
  as: "examSetupType",
});
examSetupTypeModel.hasMany(assessmentPlanComponentModel, {
  foreignKey: "examSetupTypeId",
  as: "assessmentPlanComponents",
});

assessmentPlanModel.hasMany(assessmentPlanComponentModel, {
  foreignKey: "assessmentPlanId",
  as: "components",
});
assessmentPlanComponentModel.belongsTo(assessmentPlanModel, {
  foreignKey: "assessmentPlanId",
  as: "assessmentPlan",
});

// Assessment Plan Subject Mapping Associations
assessmentPlanSubjectMappingModel.belongsTo(assessmentPlanModel, {
  foreignKey: "assessmentPlanId",
  as: "assessmentPlan",
});
assessmentPlanModel.hasMany(assessmentPlanSubjectMappingModel, {
  foreignKey: "assessmentPlanId",
  as: "subjectMappings",
});

assessmentPlanSubjectMappingModel.belongsTo(subjectModel, {
  foreignKey: "subjectId",
  as: "subject",
});
subjectModel.hasMany(assessmentPlanSubjectMappingModel, {
  foreignKey: "subjectId",
  as: "assessmentPlanMappings",
});

assessmentPlanSubjectMappingModel.belongsTo(batchModel, {
  foreignKey: "batchId",
  as: "batch",
});
batchModel.hasMany(assessmentPlanSubjectMappingModel, {
  foreignKey: "batchId",
  as: "assessmentPlanSubjectMappings",
});

assessmentPlanSubjectMappingModel.belongsTo(curriculumSubjectTermMappingModel, {
  foreignKey: "curriculumSubjectTermMappingId",
  as: "curriculumSubjectTermMapping",
});
curriculumSubjectTermMappingModel.hasMany(assessmentPlanSubjectMappingModel, {
  foreignKey: "curriculumSubjectTermMappingId",
  as: "assessmentPlanSubjectMappings",
});




curriculumModel.belongsTo(courseModel, { foreignKey: 'courseId', as: 'course' });
courseModel.hasMany(curriculumModel, { foreignKey: 'courseId', as: 'curriculums' });

curriculumModel.hasMany(curriculumSubjectTermMappingModel, { foreignKey: 'curriculumId', as: 'subjectTermMappings' });
curriculumSubjectTermMappingModel.belongsTo(curriculumModel, { foreignKey: 'curriculumId', as: 'curriculum' });

curriculumSubjectTermMappingModel.belongsTo(subjectModel, { foreignKey: 'subjectId', as: 'subject' });
subjectModel.hasMany(curriculumSubjectTermMappingModel, { foreignKey: 'subjectId', as: 'curriculumTermMappings' });
curriculumSubjectTermMappingModel.belongsTo(subjectComponentMappingModel, { foreignKey: 'subjectComponentMappingId', as: 'subjectComponentMapping' });
subjectComponentMappingModel.hasMany(curriculumSubjectTermMappingModel, { foreignKey: 'subjectComponentMappingId', as: 'curriculumSubjectTermMappings' });
curriculumSubjectTermMappingModel.belongsTo(curriculumCategoryModel, { foreignKey: 'curriculum_category_id', as: 'curriculumCategory' });
curriculumCategoryModel.hasMany(curriculumSubjectTermMappingModel, { foreignKey: 'curriculum_category_id', as: 'curriculumSubjectTermMappings' });

curriculumModel.hasMany(curriculumBatchMappingModel, { foreignKey: 'curriculumId', as: 'batchMappings' });
curriculumBatchMappingModel.belongsTo(curriculumModel, { foreignKey: 'curriculumId', as: 'curriculum' });

curriculumBatchMappingModel.hasMany(curriculumBatchTermMappingModel, {
  foreignKey: 'curriculumBatchMappingId',
  as: 'termMappings',
  onDelete: 'CASCADE',
  hooks: true,
});
curriculumBatchTermMappingModel.belongsTo(curriculumBatchMappingModel, {
  foreignKey: 'curriculumBatchMappingId',
  as: 'batchMapping',
  onDelete: 'CASCADE',
});

export {
  assessmentPlanModel,
  assessmentPlanComponentModel,
  assessmentPlanSubjectMappingModel,
  academicRegulationModel,
  academicRegulationClassificationModel,
  academicRegulationCourseMappingModel,
  academicRegulationAssesmentSchemeModel,
  settingModel,
  universityModel,
  campusModel,
  instituteModel,
  affiliatedIniversityModel,
  courseModel,
  specializationModel,
  semesterModel,
  studentModel,
  subjectModel,
  studentsEntranceDetail,
  studentsAddress,
  studentCorsAddressModel,
  employeeCodeMaster,
  employeeCodeMasterType,
  classSectionModel,
  classSectionTermModel,
  classSubjectMapperModel,
  subjectMapperModel,
  studentElectiveSubjectModel,
  studentMetaData,
  userModel,
  employeeModel,
  employeeAddressModel,
  employeeCorAddressModel,
  employeeOfficeModel,
  emplopeeRoleModel,
  employeeSkillModel,
  employeeDocumentsModel,
  employeeQualificationModel,
  employeeExperianceModel,
  employeeAchievementModel,
  employeeWardModel,
  employeeActivityModel,
  employeeReferenceModel,
  employeeResearchModel,
  employeeLongLeaveModel,
  employeeMetaDataModel,
  employeeFilesModel,
  teacherSubjectMappingModel,
  teacherSectionMappingModel,
  libraryCreationModel,
  libraryAuthorityModel,
  answerSheetQrModel,
  answerSheetAnnotationModel,
  answersheetEvalutionUserAssignmentModel,
  timeTableStructureModel,
  timeTableStructureCourseModel,
  timeTableStructurePeriodsModel,
  timeTableStructureVariantModel,
  timeTableStructureVariantPeriodsModel,
  timeTableStructureVariantCourseMappingModel,
  faculityLoadModel,
  timeTableRoutineModel,
  classScheduleModel,
  timeTableCellModel,
  timeTableCellTeachersModel,
  timeTableCellDateWiseModel,
  timeTableCellTeachersDateWiseModel,
  attendanceModel,
  classRoomModel,
  feeTypeCategoryModel,
  feeTypeCatalogModel,
  assetCategoryModel,
  assetModel,
  assetIssueTransactionModel,
  assetIssueInventoryItemModel,
  assetReturnTransactionModel,
  assetInventoryItemModel,
  amcVendorModel,
  amcVendorAddressModel,
  amcContractModel,
  amcServiceTicketModel,
  userStudentEmployeeModel,
  roleModel,
  rolePermissionsModel,
  userRolePermissionModel,
  roomTypeModel,
  dormitoryListModel,
  addDormitoryModel,
  feePlanSubItemsModel,
  examSetupTypeModel,
  examAttendanceModel,
  transportRouteModel,
  vehicleModel,
  assignVehicleModel,
  acedmicYearModel,
  holidayModel,
  electiveSubjectModel,
  buildingModel,
  governanceBodyModel,
  floorModel,
  headModel,
  departmentModel,
  staffModel,
  departmentPositionsModel,
  userDepartmentPositionsModel,
  academicGroupScopeModel,
  academicGroupModel,
  academicGroupUserModel,
  academicGroupStudentModel,
  syllabusDetailsModel,
  syllabusModel,
  sessionModel,
  sessionCouseMappingModel,
  batchModel,
  poModel,
  coModel,
  coWeightageModel,
  feePlanItemModel,
  feePlanPublishHistoryModel,
  studentFeeInvoiceItemsModel,
  lessonModel,
  lectureWindowModel,
  topicModel,
  subTopicModel,
  lessonMappingModel,
  noticeModel,
  syllabusUnitModel,
  scheduleModel,
  scheduleAssignModel,
  teacherAttendeceModel,
  leaveBalanceModel,
  leavePolicyModel,
  leavePolicyEntitlementModel,
  leavePolicyRoleModel,
  leavePolicyEmployeeModel,
  leaveRequestModel,
  leaveTypeModel,
  leaveTypeEligibilityModel,
  leaveTypeHolidaysCarryForwardModel,
  leaveTypeEncashmentModel,
  approvalRequestModel,
  examScheduleModel,
  libraryFloorModel,
  libraryAisleModel,
  libraryRackModel,
  libraryRowModel,
  libraryBookInventoryModel,
  libraryBookModel,
  libraryBookCategoryMappingModel,
  libraryBookSubjectMappingModel,
  libraryCategoryModel,
  libraryIssueBookTransactionModel,
  libraryBookIssueInventoryItemModel,
  libraryReturnBookTransactionModel,
  internalAssessmentModel,
  internalAssessmentStudentEvaluationModel,
  assessmentEvaluationModel,
  jobSettingModel,
  jobModel,
  gradingModel,
  gradingGradeModel,
  creditModel,
  evalutionModel,
  questionPaperModel,
  questionBankModel,
  teacherExamAssignmentModel,
  teacherSubstituteModel,
  questionPaperBlueprintModel,
  subjectWeightageModel,
  studentClassSectionsHistoryModel,
  examScheduleRoomCapacityModel,
  studentExamSeatModel,
  studentFeeInvoiceModel,
  studentFeePaymentModel,
  paymentItemModel,
  studentHallTicketModel,
  s3FileModel,
  pdfSplitJobModel,
  examSessionAnswerSheetModel,
  examinationSessionModel,
  examinationSessionTermModel,
  examinationSessionSlotModel,
  examinationSessionStudentModel,
  examinationSessionStudentSubjectModel,
  examInvigilatorAssignmentModel,
  examRoomMaterialBundleModel,
  examRoomMaterialItemModel,
  studentResultModel,
  studentResultItemModel,
  subjectZScoreCalculationModel,
  previousAcademicUploadLogModel,
  eventModel,
  eventLogModel,
  userModel as users,

  curriculumModel,
  curriculumCategoryModel,
  subjectComponentModel,
  subjectComponentMappingModel,
  electivePoolModel,
  electivePoolSubjectMappingModel,
  curriculumElectiveRequirementModel,
  curriculumElectiveAssignmentModel,
  curriculumSubjectTermMappingModel,
  curriculumBatchMappingModel,
  curriculumBatchTermMappingModel,

  feePolicyModel,
  feePolicyComponentsModel,
  feePolicyBatchesModel,
  feePolicySlabsModel,
  feePolicyStudentsModel,

  billingScheduleItemsModel,
  billingScheduleSubItemsModel,
  billingSchedulePaymentTermsModel,
  refreshTokenModel,
  studentDeactiveRequestModel,
  studentDeactiveRequestApprovalModel,
  studentPenaltyModel,
  studentDeactiveFinanceSettlementModel,
  studentDeactiveFinanceAdjustmentLineModel,
  sequelize,
};

// Session Batch Mapping Associations
sessionModel.hasMany(batchModel, { foreignKey: 'session_id', as: 'batches' });
batchModel.belongsTo(sessionModel, { foreignKey: 'session_id', as: 'session' });
sessionModel.belongsTo(acedmicYearModel, { foreignKey: 'acedmic_year_id', as: 'acedmicYear' });
acedmicYearModel.hasMany(sessionModel, { foreignKey: 'acedmic_year_id', as: 'sessions' });

// Class Section to Session Batch Mapping
classSectionModel.belongsTo(batchModel, { foreignKey: 'batch_id', as: 'batch' });
batchModel.hasMany(classSectionModel, { foreignKey: 'batch_id', as: 'classSections' });

// Curriculum Batch Mapping to Session Batch Mapping
curriculumBatchMappingModel.belongsTo(batchModel, { foreignKey: 'batch_id', as: 'batch' });
batchModel.hasMany(curriculumBatchMappingModel, { foreignKey: 'batch_id', as: 'curriculumMappings' });

// Student to Session Batch Mapping (batch_id = admission batch, study_batch_id = active studying batch)
studentModel.belongsTo(batchModel, { foreignKey: 'batchId', as: 'batch' });
batchModel.hasMany(studentModel, { foreignKey: 'batchId', as: 'students' });
studentModel.belongsTo(batchModel, { foreignKey: 'studyBatchId', as: 'studyBatch' });
batchModel.hasMany(studentModel, { foreignKey: 'studyBatchId', as: 'studyingStudents' });

// Fee Policy Associations
feePolicyModel.belongsTo(instituteModel, { foreignKey: 'institute_id', as: 'institute' });
instituteModel.hasMany(feePolicyModel, { foreignKey: 'institute_id', as: 'feePolicies' });

feePolicyModel.hasMany(feePolicyComponentsModel, { foreignKey: 'fee_policy_id', as: 'policyComponents' });
feePolicyComponentsModel.belongsTo(feePolicyModel, { foreignKey: 'fee_policy_id', as: 'policy' });

feePolicyComponentsModel.belongsTo(feeTypeCatalogModel, { foreignKey: 'fee_type_catalog_id', as: 'feeTypeCatalog' });
feeTypeCatalogModel.hasMany(feePolicyComponentsModel, { foreignKey: 'fee_type_catalog_id', as: 'policyComponents' });

feePolicyModel.hasMany(feePolicyBatchesModel, { foreignKey: 'fee_policy_id', as: 'policyBatches' });
feePolicyBatchesModel.belongsTo(feePolicyModel, { foreignKey: 'fee_policy_id', as: 'policy' });

feePolicyBatchesModel.belongsTo(batchModel, { foreignKey: 'batch_id', as: 'batch' });
batchModel.hasMany(feePolicyBatchesModel, { foreignKey: 'batch_id', as: 'feePolicyBatches' });

feePolicyBatchesModel.belongsTo(courseModel, { foreignKey: 'course_id', as: 'course' });
courseModel.hasMany(feePolicyBatchesModel, { foreignKey: 'course_id', as: 'feePolicyBatches' });

feePolicyModel.hasMany(feePolicySlabsModel, { foreignKey: 'fee_policy_id', as: 'policySlabs' });
feePolicySlabsModel.belongsTo(feePolicyModel, { foreignKey: 'fee_policy_id', as: 'policy' });

feePolicyModel.hasMany(feePolicyStudentsModel, { foreignKey: 'fee_policy_id', as: 'policyStudents' });
feePolicyStudentsModel.belongsTo(feePolicyModel, { foreignKey: 'fee_policy_id', as: 'policy' });

feePolicyStudentsModel.belongsTo(studentModel, { foreignKey: 'student_id', as: 'student' });
studentModel.hasMany(feePolicyStudentsModel, { foreignKey: 'student_id', as: 'feePolicyStudents' });

// Billing Schedule Associations
billingScheduleItemsModel.belongsTo(feePlanItemModel, { foreignKey: 'feePlanItemId', as: 'feePlanItem' });
feePlanItemModel.hasMany(billingScheduleItemsModel, { foreignKey: 'feePlanItemId', as: 'billingScheduleItems' });

billingScheduleItemsModel.hasMany(billingScheduleSubItemsModel, { foreignKey: 'billingScheduleItemId', as: 'subItems' });
billingScheduleSubItemsModel.belongsTo(billingScheduleItemsModel, { foreignKey: 'billingScheduleItemId', as: 'billingScheduleItem' });

billingScheduleSubItemsModel.belongsTo(feePlanSubItemsModel, { foreignKey: 'feePlanSubItemId', as: 'feePlanSubItem' });
feePlanSubItemsModel.hasMany(billingScheduleSubItemsModel, { foreignKey: 'feePlanSubItemId', as: 'billingScheduleSubItems' });

billingScheduleItemsModel.hasMany(billingSchedulePaymentTermsModel, { foreignKey: 'billingScheduleItemId', as: 'paymentTerms' });
billingSchedulePaymentTermsModel.belongsTo(billingScheduleItemsModel, { foreignKey: 'billingScheduleItemId', as: 'billingScheduleItem' });

// Subject Component Associations
subjectModel.belongsToMany(subjectComponentModel, { through: subjectComponentMappingModel, foreignKey: 'subject_id', otherKey: 'subject_component_id', as: 'components' });
subjectComponentModel.belongsToMany(subjectModel, { through: subjectComponentMappingModel, foreignKey: 'subject_component_id', otherKey: 'subject_id', as: 'subjects' });
subjectModel.hasMany(subjectComponentMappingModel, { foreignKey: 'subject_id', as: 'subjectComponentMappings' });
subjectComponentModel.hasMany(subjectComponentMappingModel, { foreignKey: 'subject_component_id', as: 'subjectComponentMappings' });
subjectComponentMappingModel.belongsTo(subjectModel, { foreignKey: 'subject_id', as: 'subject' });
subjectComponentMappingModel.belongsTo(subjectComponentModel, { foreignKey: 'subject_component_id', as: 'component' });

// Elective Pool Associations
electivePoolModel.belongsTo(courseModel, { foreignKey: 'course_id', as: 'programme' });
courseModel.hasMany(electivePoolModel, { foreignKey: 'course_id', as: 'electivePools' });
electivePoolModel.belongsTo(instituteModel, { foreignKey: 'institute_id', as: 'institute' });
instituteModel.hasMany(electivePoolModel, { foreignKey: 'institute_id', as: 'electivePools' });
electivePoolModel.belongsTo(batchModel, { foreignKey: 'batch_id', as: 'batch' });
batchModel.hasMany(electivePoolModel, { foreignKey: 'batch_id', as: 'electivePools' });
electivePoolModel.belongsToMany(subjectModel, { through: electivePoolSubjectMappingModel, foreignKey: 'elective_pool_id', otherKey: 'subject_id', as: 'subjects' });
subjectModel.belongsToMany(electivePoolModel, { through: electivePoolSubjectMappingModel, foreignKey: 'subject_id', otherKey: 'elective_pool_id', as: 'electivePools' });
electivePoolModel.hasMany(electivePoolSubjectMappingModel, { foreignKey: 'elective_pool_id', as: 'poolSubjectMappings' });
electivePoolSubjectMappingModel.belongsTo(electivePoolModel, { foreignKey: 'elective_pool_id', as: 'electivePool' });
subjectModel.hasMany(electivePoolSubjectMappingModel, { foreignKey: 'subject_id', as: 'poolSubjectMappings' });
electivePoolSubjectMappingModel.belongsTo(subjectModel, { foreignKey: 'subject_id', as: 'subject' });
// Curriculum Elective Requirement Associations
curriculumElectiveRequirementModel.belongsTo(curriculumModel, { foreignKey: 'curriculum_id', as: 'curriculum' });
curriculumModel.hasMany(curriculumElectiveRequirementModel, { foreignKey: 'curriculum_id', as: 'electiveRequirements' });

curriculumElectiveRequirementModel.belongsTo(curriculumCategoryModel, { foreignKey: 'curriculum_category_id', as: 'curriculumCategory' });
curriculumCategoryModel.hasMany(curriculumElectiveRequirementModel, { foreignKey: 'curriculum_category_id', as: 'electiveRequirements' });

curriculumElectiveRequirementModel.belongsTo(electivePoolModel, { foreignKey: 'elective_pool_id', as: 'electivePool' });
electivePoolModel.hasMany(curriculumElectiveRequirementModel, { foreignKey: 'elective_pool_id', as: 'curriculumElectiveRequirements' });

// Curriculum Elective Assignment Associations
curriculumElectiveAssignmentModel.belongsTo(curriculumElectiveRequirementModel, { foreignKey: 'curriculum_elective_requirement_id', as: 'curriculumElectiveRequirement' });
curriculumElectiveRequirementModel.hasMany(curriculumElectiveAssignmentModel, { foreignKey: 'curriculum_elective_requirement_id', as: 'assignments' });

curriculumElectiveAssignmentModel.belongsTo(studentModel, { foreignKey: 'student_id', as: 'student' });
studentModel.hasMany(curriculumElectiveAssignmentModel, { foreignKey: 'student_id', as: 'electiveAssignments' });

curriculumElectiveAssignmentModel.belongsTo(subjectModel, { foreignKey: 'subject_id', as: 'subject' });
subjectModel.hasMany(curriculumElectiveAssignmentModel, { foreignKey: 'subject_id', as: 'electiveAssignments' });

curriculumElectiveAssignmentModel.belongsTo(userModel, { foreignKey: 'created_by', as: 'creator' });
curriculumElectiveAssignmentModel.belongsTo(universityModel, { foreignKey: 'university_id', as: 'university' });
curriculumElectiveAssignmentModel.belongsTo(instituteModel, { foreignKey: 'institute_id', as: 'institute' });
curriculumElectiveAssignmentModel.belongsTo(acedmicYearModel, { foreignKey: 'academic_year_id', as: 'academicYear' });

// Refresh Token Associations
userModel.hasMany(refreshTokenModel, { foreignKey: 'user_id', as: 'refreshTokens' });
refreshTokenModel.belongsTo(userModel, { foreignKey: 'user_id', as: 'user' });

// Attendance Policy Associations
attendancePolicyModel.hasOne(attendancePolicyWorkingHoursModel, {
  foreignKey: "policy_id",
  as: "workingHours",
});
attendancePolicyWorkingHoursModel.belongsTo(attendancePolicyModel, {
  foreignKey: "policy_id",
  as: "policy",
});

attendancePolicyModel.hasOne(attendancePolicyLateEarlyRuleModel, {
  foreignKey: "policy_id",
  as: "lateEarlyRules",
});
attendancePolicyLateEarlyRuleModel.belongsTo(attendancePolicyModel, {
  foreignKey: "policy_id",
  as: "policy",
});

attendancePolicyModel.hasMany(attendancePolicyPenaltySlabModel, {
  foreignKey: "policy_id",
  as: "penaltySlabs",
});
attendancePolicyPenaltySlabModel.belongsTo(attendancePolicyModel, {
  foreignKey: "policy_id",
  as: "policy",
});

attendancePolicyModel.hasMany(attendancePolicyMappingModel, {
  foreignKey: "policy_id",
  as: "mappings",
});
attendancePolicyMappingModel.belongsTo(attendancePolicyModel, {
  foreignKey: "policy_id",
  as: "policy",
});
attendancePolicyMappingModel.belongsTo(roleModel, {
  foreignKey: "role_id",
  as: "role",
});
attendancePolicyMappingModel.belongsTo(departmentModel, {
  foreignKey: "department_id",
  as: "department",
});
attendancePolicyMappingModel.belongsTo(userModel, {
  foreignKey: "employee_id",
  as: "user",
});
attendancePolicyMappingModel.belongsTo(userModel, {
  foreignKey: "employee_id",
  as: "employee",
});

attendancePolicyModel.belongsTo(universityModel, {
  foreignKey: "university_id",
  as: "university",
});
attendancePolicyModel.belongsTo(instituteModel, {
  foreignKey: "institute_id",
  as: "institute",
});
attendancePolicyModel.belongsTo(userModel, {
  foreignKey: "created_by",
  as: "creator",
});
attendancePolicyModel.belongsTo(userModel, {
  foreignKey: "updated_by",
  as: "updater",
});

// Student Deactive Request & Department Approval Associations
studentDeactiveRequestModel.hasMany(studentDeactiveRequestApprovalModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "approvals",
});
studentDeactiveRequestApprovalModel.belongsTo(studentDeactiveRequestModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "deactiveRequest",
});

studentDeactiveRequestModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(studentDeactiveRequestModel, {
  foreignKey: "studentId",
  as: "deactiveRequests",
});

studentDeactiveRequestApprovalModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(studentDeactiveRequestApprovalModel, {
  foreignKey: "studentId",
  as: "deactiveRequestApprovals",
});

studentDeactiveRequestModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
studentDeactiveRequestModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institute",
});
studentDeactiveRequestModel.belongsTo(campusModel, {
  foreignKey: "campusId",
  as: "campus",
});
studentDeactiveRequestModel.belongsTo(userModel, {
  foreignKey: "requestedBy",
  as: "requester",
});
studentDeactiveRequestModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
studentDeactiveRequestModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});

studentDeactiveRequestApprovalModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
studentDeactiveRequestApprovalModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institute",
});
studentDeactiveRequestApprovalModel.belongsTo(campusModel, {
  foreignKey: "campusId",
  as: "campus",
});
studentDeactiveRequestApprovalModel.belongsTo(userModel, {
  foreignKey: "actionBy",
  as: "actionUser",
});
studentDeactiveRequestApprovalModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
studentDeactiveRequestApprovalModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});

// Student Penalties Associations
studentDeactiveRequestModel.hasMany(studentPenaltyModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "penalties",
});
studentPenaltyModel.belongsTo(studentDeactiveRequestModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "deactiveRequest",
});

studentDeactiveRequestApprovalModel.hasMany(studentPenaltyModel, {
  foreignKey: "approvalId",
  as: "penalties",
});
studentPenaltyModel.belongsTo(studentDeactiveRequestApprovalModel, {
  foreignKey: "approvalId",
  as: "approval",
});

studentPenaltyModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentModel.hasMany(studentPenaltyModel, {
  foreignKey: "studentId",
  as: "penalties",
});

studentPenaltyModel.belongsTo(libraryBookIssueInventoryItemModel, {
  foreignKey: "libraryBookIssueInventoryItemId",
  as: "libraryIssueItem",
});
libraryBookIssueInventoryItemModel.hasMany(studentPenaltyModel, {
  foreignKey: "libraryBookIssueInventoryItemId",
  as: "penalties",
});

studentPenaltyModel.belongsTo(libraryBookInventoryModel, {
  foreignKey: "inventoryId",
  as: "inventoryCopy",
});
studentPenaltyModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
studentPenaltyModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institute",
});
studentPenaltyModel.belongsTo(campusModel, {
  foreignKey: "campusId",
  as: "campus",
});
studentPenaltyModel.belongsTo(userModel, {
  foreignKey: "proposedBy",
  as: "proposer",
});
studentPenaltyModel.belongsTo(userModel, {
  foreignKey: "decidedBy",
  as: "decider",
});
studentPenaltyModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
studentPenaltyModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});

// Finance Settlement & Adjustment Line Associations
studentDeactiveRequestModel.hasOne(studentDeactiveFinanceSettlementModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "financeSettlement",
});
studentDeactiveFinanceSettlementModel.belongsTo(studentDeactiveRequestModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "deactiveRequest",
});

studentDeactiveRequestApprovalModel.hasOne(studentDeactiveFinanceSettlementModel, {
  foreignKey: "approvalId",
  as: "financeSettlement",
});
studentDeactiveFinanceSettlementModel.belongsTo(studentDeactiveRequestApprovalModel, {
  foreignKey: "approvalId",
  as: "approval",
});

studentDeactiveFinanceSettlementModel.belongsTo(studentModel, {
  foreignKey: "studentId",
  as: "student",
});
studentDeactiveFinanceSettlementModel.belongsTo(feePolicyModel, {
  foreignKey: "feePolicyId",
  as: "feePolicy",
});
studentDeactiveFinanceSettlementModel.belongsTo(universityModel, {
  foreignKey: "universityId",
  as: "university",
});
studentDeactiveFinanceSettlementModel.belongsTo(instituteModel, {
  foreignKey: "instituteId",
  as: "institute",
});
studentDeactiveFinanceSettlementModel.belongsTo(campusModel, {
  foreignKey: "campusId",
  as: "campus",
});
studentDeactiveFinanceSettlementModel.belongsTo(userModel, {
  foreignKey: "submittedBy",
  as: "submitter",
});
studentDeactiveFinanceSettlementModel.belongsTo(userModel, {
  foreignKey: "refundRecordedBy",
  as: "refundRecorder",
});
studentDeactiveFinanceSettlementModel.belongsTo(userModel, {
  foreignKey: "createdBy",
  as: "creator",
});
studentDeactiveFinanceSettlementModel.belongsTo(userModel, {
  foreignKey: "updatedBy",
  as: "updater",
});

studentDeactiveFinanceSettlementModel.hasMany(studentDeactiveFinanceAdjustmentLineModel, {
  foreignKey: "financeSettlementId",
  as: "adjustmentLines",
});
studentDeactiveFinanceAdjustmentLineModel.belongsTo(studentDeactiveFinanceSettlementModel, {
  foreignKey: "financeSettlementId",
  as: "financeSettlement",
});
studentDeactiveFinanceAdjustmentLineModel.belongsTo(studentDeactiveRequestModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "deactiveRequest",
});
studentDeactiveFinanceAdjustmentLineModel.belongsTo(studentFeeInvoiceModel, {
  foreignKey: "studentFeeInvoiceId",
  as: "feeInvoice",
});
studentDeactiveFinanceAdjustmentLineModel.belongsTo(studentFeeInvoiceItemsModel, {
  foreignKey: "studentFeeInvoiceItemId",
  as: "feeInvoiceItem",
});
studentDeactiveFinanceAdjustmentLineModel.belongsTo(feeTypeCatalogModel, {
  foreignKey: "feeTypeCatalogId",
  as: "feeTypeCatalog",
});
studentDeactiveFinanceAdjustmentLineModel.belongsTo(feePolicyModel, {
  foreignKey: "feePolicyId",
  as: "feePolicy",
});

studentFeeInvoiceModel.belongsTo(studentDeactiveRequestModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "deactiveRequest",
});
studentDeactiveRequestModel.hasMany(studentFeeInvoiceModel, {
  foreignKey: "studentDeactiveRequestId",
  as: "deactiveInvoices",
});

studentDeactiveFinanceSettlementModel.belongsTo(studentFeeInvoiceModel, {
  foreignKey: "finalDemandInvoiceId",
  as: "finalDemandInvoice",
});

studentFeeInvoiceModel.hasOne(studentDeactiveFinanceSettlementModel, {
  foreignKey: "finalDemandInvoiceId",
  as: "demandSettlement",
});

import { registerAuditedModels } from "../utility/audit/registerAuditHooks.js";

registerAuditedModels(sequelize.models);

