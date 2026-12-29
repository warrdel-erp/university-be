import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import studentDeactiveRequestModel from "./studentDeactiveRequestModel.js";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import campusModel from "./campusModel.js";
import studentModel from "./studentModel.js";
import users from "./userModel.js";
import { jsonColumnAccessors } from "../utility/jsonColumn.js";
import {
  STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS,
  STUDENT_DEACTIVE_APPROVAL_STATUSES,
} from "../constant.js";

/**
 * Stores independent department-level (LIBRARY / FINANCE) approvals and clearance/settlement data.
 */
const studentDeactiveRequestApprovalModel = sequelize.define(
  "student_deactive_request_approvals",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: "id",
    },
    studentDeactiveRequestId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_deactive_request_id",
      references: { model: studentDeactiveRequestModel, key: "id" },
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
    department: {
      type: DataTypes.ENUM(...STUDENT_DEACTIVE_APPROVAL_DEPARTMENTS),
      allowNull: false,
      field: "department",
    },
    status: {
      type: DataTypes.ENUM(...STUDENT_DEACTIVE_APPROVAL_STATUSES),
      allowNull: false,
      defaultValue: "PENDING",
      field: "status",
    },
    pendingCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      field: "pending_count",
    },
    dueAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "due_amount",
    },
    refundableAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "refundable_amount",
    },
    cycleSnapshotJson: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "cycle_snapshot_json",
      ...jsonColumnAccessors("cycleSnapshotJson"),
    },
    settlementDataJson: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "settlement_data_json",
      ...jsonColumnAccessors("settlementDataJson"),
    },
    referenceNo: {
      type: DataTypes.STRING(150),
      allowNull: true,
      field: "reference_no",
    },
    nocNumber: {
      type: DataTypes.STRING(100),
      allowNull: true,
      unique: true,
      field: "noc_number",
    },
    nocIssuedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "noc_issued_at",
    },
    actionBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "action_by",
      references: { model: users, key: "user_id" },
    },
    actionAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "action_at",
    },
    remarks: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "remarks",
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
    tableName: "student_deactive_request_approvals",
    timestamps: true,
    paranoid: true,
    indexes: [
      {
        name: "uq_sdra_request_department",
        unique: true,
        fields: ["student_deactive_request_id", "department"],
      },
      {
        name: "idx_sdra_dept_inbox",
        fields: ["university_id", "institute_id", "department", "status"],
      },
      {
        name: "idx_sdra_student_dept",
        fields: ["student_id", "department"],
      },
    ],
  }
);

studentDeactiveRequestApprovalModel.scopeConfig = {
  university: true,
  institute: true,
  academicYear: false,
};

export default studentDeactiveRequestApprovalModel;
