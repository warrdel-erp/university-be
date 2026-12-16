import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import campusModel from "./campusModel.js";
import studentModel from "./studentModel.js";
import studentDeactiveRequestModel from "./studentDeactiveRequestModel.js";
import studentDeactiveRequestApprovalModel from "./studentDeactiveRequestApprovalModel.js";
import libraryBookIssueInventoryItemModel from "./libraryBookIssueInventoryItemModel.js";
import libraryBookInventoryModel from "./libraryBookInventoryModel.js";
import users from "./userModel.js";
import { jsonColumnAccessors } from "../utility/jsonColumn.js";
import {
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_PENALTY_STATUSES,
  STUDENT_PENALTY_TYPES,
} from "../constant.js";

/**
 * Stores individual departmental penalties (proposed by Library, modified/decided by Finance).
 */
const studentPenaltyModel = sequelize.define(
  "student_penalties",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: "id",
    },
    penaltyRef: {
      type: DataTypes.STRING(60),
      allowNull: false,
      field: "penalty_ref",
    },
    universityId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "university_id",
      references: { model: universityModel, key: "university_id" },
    },
    instituteId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "institute_id",
      references: { model: instituteModel, key: "institute_id" },
    },
    campusId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "campus_id",
      references: { model: campusModel, key: "campus_id" },
    },
    studentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_id",
      references: { model: studentModel, key: "student_id" },
    },
    studentDeactiveRequestId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_deactive_request_id",
      references: { model: studentDeactiveRequestModel, key: "id" },
    },
    approvalId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "approval_id",
      references: { model: studentDeactiveRequestApprovalModel, key: "id" },
    },
    libraryBookIssueInventoryItemId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "library_book_issue_inventory_item_id",
      references: {
        model: libraryBookIssueInventoryItemModel,
        key: "library_book_issue_inventory_item_id",
      },
    },
    inventoryId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "inventory_id",
      references: { model: libraryBookInventoryModel, key: "inventory_id" },
    },
    department: {
      type: DataTypes.ENUM(...STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS),
      allowNull: false,
      defaultValue: "LIBRARY",
      field: "department",
    },
    penaltyType: {
      type: DataTypes.ENUM(...STUDENT_PENALTY_TYPES),
      allowNull: false,
      field: "penalty_type",
    },
    proposedAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      field: "proposed_amount",
    },
    approvedAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      field: "approved_amount",
    },
    reason: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: "reason",
    },
    supportingEvidence: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "supporting_evidence",
      ...jsonColumnAccessors("supportingEvidence"),
    },
    status: {
      type: DataTypes.ENUM(...STUDENT_PENALTY_STATUSES),
      allowNull: false,
      defaultValue: "PENDING",
      field: "status",
    },
    proposedBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "proposed_by",
      references: { model: users, key: "user_id" },
    },
    proposedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: sequelize.literal("CURRENT_TIMESTAMP"),
      field: "proposed_at",
    },
    decidedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "decided_by",
      references: { model: users, key: "user_id" },
    },
    decidedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "decided_at",
    },
    decisionRemarks: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "decision_remarks",
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "created_by",
      references: { model: users, key: "user_id" },
    },
    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "updated_by",
      references: { model: users, key: "user_id" },
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: sequelize.literal("CURRENT_TIMESTAMP"),
      field: "created_at",
    },
    updatedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: sequelize.literal("CURRENT_TIMESTAMP"),
      field: "updated_at",
    },
    deletedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "deleted_at",
    },
  },
  {
    tableName: "student_penalties",
    timestamps: true,
    paranoid: true,
    indexes: [
      {
        name: "uq_sp_request_penalty_ref",
        unique: true,
        fields: ["student_deactive_request_id", "penalty_ref"],
      },
      {
        name: "idx_sp_request_status",
        fields: ["student_deactive_request_id", "status"],
      },
      {
        name: "idx_sp_issue_item_type_status",
        fields: ["library_book_issue_inventory_item_id", "penalty_type", "status"],
      },
    ],
  }
);

studentPenaltyModel.scopeConfig = {
  university: true,
  institute: true,
  academicYear: false,
};

export default studentPenaltyModel;
