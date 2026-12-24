import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import campusModel from "./campusModel.js";
import batchModel from "./batchModel.js";
import studentModel from "./studentModel.js";
import classSection from "./classSectionModel.js";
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

const studentClassSectionsHistoryModel = sequelize.define(
  "student_class_sections_history",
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
      allowNull: true,
      field: "batch_id",
      references: {
        model: batchModel,
        key: "batch_id",
      },
    },
    studyBatchId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "study_batch_id",
      references: {
        model: batchModel,
        key: "batch_id",
      },
    },
    classSectionsId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "class_sections_id",
      references: {
        model: classSection,
        key: "class_sections_id",
      },
    },
    classSectionTermId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "class_section_term_id",
      references: {
        model: classSectionTermModel,
        key: "class_section_term_id",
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
      allowNull: true,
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
    status: {
      type: DataTypes.ENUM("passed", "failed", "current"),
      allowNull: false,
      field: "status",
    },
    decisionStatus: {
      type: DataTypes.ENUM(...PROMOTION_DECISION_STATUSES),
      allowNull: true,
      defaultValue: null,
      field: "decision_status",
    },
    decisionAction: {
      type: DataTypes.ENUM(...PROMOTION_DECISION_ACTIONS),
      allowNull: true,
      defaultValue: null,
      field: "decision_action",
    },
    isOverridden: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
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
  },
  {
    tableName: "student_class_sections_history",
    timestamps: true,
    paranoid: false,
    indexes: [
      {
        fields: ["batch_id", "student_id", "current_term"],
        name: "idx_scsh_batch_student_term",
      },
      {
        fields: ["study_batch_id", "student_id", "current_term"],
        name: "idx_scsh_study_batch_student_term",
      },
    ],
  },
);

studentClassSectionsHistoryModel.scopeConfig = {
  university: false,
  institute: false,
  academicYear: false,
};

export default studentClassSectionsHistoryModel;
