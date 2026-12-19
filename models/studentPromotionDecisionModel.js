import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import campusModel from "./campusModel.js";
import batchModel from "./batchModel.js";
import studentModel from "./studentModel.js";
import classSectionTermModel from "./classSectionTermModel.js";
import users from "./userModel.js";

export const PROMOTION_DECISION_STATUSES = ["PROPOSED", "CONFIRMED", "CANCELLED"];

export const PROMOTION_DECISION_ACTIONS = [
  "PROMOTE",
  "RETAIN",
  "DEFER",
  "CONDITIONAL_PROMOTION",
  "COMPLETE_PROGRAMME",
  "KEEP_PENDING",
  "SCHEDULED",
];

const studentPromotionDecisionModel = sequelize.define(
  "student_promotion_decision",
  {
    studentPromotionDecisionId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: "student_promotion_decision_id",
    },
    universityId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "university_id",
      references: {
        model: universityModel,
        key: "university_id",
      },
    },
    instituteId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "institute_id",
      references: {
        model: instituteModel,
        key: "institute_id",
      },
    },
    campusId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "campus_id",
      references: {
        model: campusModel,
        key: "campus_id",
      },
    },
    batchId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "batch_id",
      references: {
        model: batchModel,
        key: "batch_id",
      },
    },
    studentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_id",
      references: {
        model: studentModel,
        key: "student_id",
      },
    },
    currentTerm: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "current_term",
    },
    targetTerm: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "target_term",
    },
    targetClassSectionTermId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "target_class_section_term_id",
      references: {
        model: classSectionTermModel,
        key: "class_section_term_id",
      },
    },
    decisionStatus: {
      type: DataTypes.ENUM(...PROMOTION_DECISION_STATUSES),
      allowNull: false,
      defaultValue: "PROPOSED",
      field: "decision_status",
    },
    decisionAction: {
      type: DataTypes.ENUM(...PROMOTION_DECISION_ACTIONS),
      allowNull: false,
      field: "decision_action",
    },
    isOverridden: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      field: "is_overridden",
    },
    decisionReason: {
      type: DataTypes.STRING(500),
      allowNull: true,
      field: "decision_reason",
    },
    reassessmentEvent: {
      type: DataTypes.STRING(255),
      allowNull: true,
      field: "reassessment_event",
    },
    remarks: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "remarks",
    },
    effectiveDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      field: "effective_date",
    },
    confirmedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "confirmed_at",
    },
    confirmedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "confirmed_by",
      references: {
        model: users,
        key: "user_id",
      },
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "created_by",
      references: {
        model: users,
        key: "user_id",
      },
    },
    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "updated_by",
      references: {
        model: users,
        key: "user_id",
      },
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
  },
  {
    tableName: "student_promotion_decisions",
    timestamps: true,
    paranoid: false,
    indexes: [
      {
        unique: true,
        fields: ["batch_id", "student_id", "current_term"],
        name: "uq_student_promotion_decision_batch_student_term",
      },
    ],
  },
);

studentPromotionDecisionModel.scopeConfig = {
  university: true,
  institute: true,
  academicYear: false,
};

export default studentPromotionDecisionModel;
