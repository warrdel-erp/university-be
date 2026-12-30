import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import examinationSessionStudentModel from "./examinationSessionStudentModel.js";
import examScheduleModel from "./examScheduleModel.js";
import userModel from "./userModel.js";

const examinationSessionStudentSubjectModel = sequelize.define(
  "examination_session_student_subject",
  {
    id: {
      type: DataTypes.BIGINT,
      primaryKey: true,
      autoIncrement: true,
      field: "id",
    },
    examinationSessionStudentId: {
      type: DataTypes.BIGINT,
      allowNull: false,
      field: "examination_session_student_id",
      references: {
        model: examinationSessionStudentModel,
        key: "examination_session_student_id",
      },
    },
    examScheduleId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "exam_schedule_id",
      references: {
        model: examScheduleModel,
        key: "exam_schedule_id",
      },
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      field: "is_active",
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
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "created_by",
      references: {
        model: userModel,
        key: "user_id",
      },
    },
    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "updated_by",
      references: {
        model: userModel,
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
    tableName: "examination_session_student_subject",
    timestamps: true,
    paranoid: false,
    indexes: [
      {
        unique: true,
        fields: ["examination_session_student_id", "exam_schedule_id"],
        name: "uq_exam_sess_stud_subj_sched",
      },
      {
        fields: ["exam_schedule_id", "is_active"],
        name: "idx_esss_schedule_active",
      },
      {
        fields: ["examination_session_student_id", "is_active"],
        name: "idx_esss_stud_active",
      },
    ],
  },
);

examinationSessionStudentSubjectModel.scopeConfig = {
  university: true,
  institute: true,
  academicYear: false,
};

export default examinationSessionStudentSubjectModel;
