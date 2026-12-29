import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import campusModel from "./campusModel.js";
import studentModel from "./studentModel.js";
import users from "./userModel.js";
import { jsonColumnAccessors } from "../utility/jsonColumn.js";
import {
  STUDENT_DEACTIVE_REFERENCE_DATE_TYPES,
  STUDENT_DEACTIVE_REQUEST_STATUSES,
} from "../constant.js";

/**
 * Stores student deactivation / status-change requests awaiting Library & Finance approvals.
 */
const studentDeactiveRequestModel = sequelize.define(
  "student_deactive_requests",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: "id",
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
    actionType: {
      type: DataTypes.STRING(50),
      allowNull: false,
      field: "action_type",
    },
    fromStatus: {
      type: DataTypes.STRING(50),
      allowNull: false,
      field: "from_status",
    },
    toStatus: {
      type: DataTypes.STRING(50),
      allowNull: false,
      field: "to_status",
    },
    reason: {
      type: DataTypes.STRING(255),
      allowNull: false,
      field: "reason",
    },
    requestDate: {
      type: DataTypes.DATEONLY,
      allowNull: false,
      field: "request_date",
    },
    effectiveDate: {
      type: DataTypes.DATEONLY,
      allowNull: false,
      field: "effective_date",
    },
    referenceDateType: {
      type: DataTypes.ENUM(...STUDENT_DEACTIVE_REFERENCE_DATE_TYPES),
      allowNull: true,
      field: "reference_date_type",
    },
    referenceDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      field: "reference_date",
    },
    remarks: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "remarks",
    },
    additionalDetails: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "additional_details",
      ...jsonColumnAccessors("additionalDetails"),
    },
    supportingDocuments: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "supporting_documents",
      ...jsonColumnAccessors("supportingDocuments"),
    },
    impactAcknowledged: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "impact_acknowledged",
    },
    overallStatus: {
      type: DataTypes.ENUM(...STUDENT_DEACTIVE_REQUEST_STATUSES),
      allowNull: false,
      defaultValue: "PENDING",
      field: "overall_status",
    },
    requestedBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "requested_by",
      references: { model: users, key: "user_id" },
    },
    completedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "completed_at",
    },
    appliedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "applied_at",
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
    tableName: "student_deactive_requests",
    timestamps: true,
    paranoid: true,
    indexes: [
      {
        name: "idx_sdr_scope_student_status",
        fields: ["university_id", "institute_id", "student_id", "overall_status"],
      },
    ],
  }
);

studentDeactiveRequestModel.scopeConfig = {
  university: true,
  institute: true,
  academicYear: false,
};

export default studentDeactiveRequestModel;
