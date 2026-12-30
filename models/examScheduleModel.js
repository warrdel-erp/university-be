import subjectComponentMappingModel from "./subjectComponentMappingModel.js";
import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from 'sequelize';
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import users from "./userModel.js";
import subjectModel from "./subjectModel.js";
import examinationSessionModel from "./examinationSessionModel.js";
import { EXAM_SCHEDULE_STATUS, EXAM_SCHEDULE_STATUSES } from "../constant.js";

const examScheduleModel = sequelize.define(
    'exam_schedule',
    {
                universityId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'university_id',
            references: {
                model: universityModel,
                key: 'university_id'
            }
        },
        instituteId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'institute_id',
            references: {
                model: instituteModel,
                key: 'institute_id'
            }
        },
        examScheduleId: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            field: 'exam_schedule_id'
        },
        subjectId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'subject_id',
            references: {
                model: subjectModel,
                key: 'subject_id'
            }
        },
        subjectComponentMappingId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'subject_component_mapping_id',
            references: {
                model: subjectComponentMappingModel,
                key: 'id'
            }
        },
        batchId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'batch_id',
            references: {
                model: 'batch',
                key: 'batch_id'
            }
        },
        curriculumSubjectTermMappingId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'curriculum_subject_term_mapping_id',
            references: {
                model: 'curriculum_subject_term_mapping',
                key: 'curriculum_subject_term_mapping_id'
            }
        },
        assessmentPlanSubjectMappingId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'assessment_plan_subject_mapping_id',
            references: {
                model: 'assessment_plan_subject_mapping',
                key: 'assessment_plan_subject_mapping_id'
            }
        },
        term: {
            type: DataTypes.INTEGER,
            allowNull: true,
            comment: 'Program term number',
        },
        examDate: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            field: 'exam_date'
        },
        examTime: {
            type: DataTypes.TIME,
            allowNull: true,
            field: 'exam_time'
        },
        type: {
            type: DataTypes.STRING,
            allowNull: true,
            defaultValue: 'Theory'
        },
        duration: {
            type: DataTypes.STRING,
            allowNull: true
        },
        maximumMarks: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'maximum_marks'
        },
        examinationSessionSlotId: {
            type: DataTypes.BIGINT,
            allowNull: true,
            field: 'examination_session_slot_id',
            references: {
                model: 'examination_session_slot',
                key: 'examination_session_slot_id'
            }
        },
        examinationSessionId: {
            type: DataTypes.BIGINT,
            allowNull: false,
            field: 'examination_session_id',
            references: {
                model: examinationSessionModel,
                key: 'examination_session_id'
            }
        },
        createdBy: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'created_by',
            references: {
                model: users,
                key: 'user_id'
            }
        },
        updatedBy: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'updated_by',
            references: {
                model: users,
                key: 'user_id'
            }
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
            field: 'created_at'
        },
        updatedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
            field: 'updated_at'
        },
        published: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            field: 'published'
        },
        scheduledStatus: {
            type: DataTypes.ENUM(...EXAM_SCHEDULE_STATUSES),
            allowNull: false,
            defaultValue: EXAM_SCHEDULE_STATUS.UNSCHEDULED,
            field: 'scheduled_status'
        },
        deletedAt: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'deleted_at'
        }
    },
    {
        tableName: 'exam_schedule',
        timestamps: true,
        paranoid: true,
        indexes: [
            {
                fields: ['assessment_plan_subject_mapping_id'],
                name: 'idx_exam_schedule_apsm_id'
            },
            {
                fields: ['examination_session_id', 'scheduled_status'],
                name: 'idx_exam_schedule_session_status'
            }
        ]
    }
);

examScheduleModel.scopeConfig = { university: true, institute: true, academicYear: false };

export default examScheduleModel;
