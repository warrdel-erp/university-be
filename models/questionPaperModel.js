import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import users from "./userModel.js";
import { QUESTION_PAPER_STATUSES } from "../constant.js";


const questionPaperModel = sequelize.define(
    "question_paper",
    {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            field: "id",
        },
        name: {
            type: DataTypes.STRING,
            allowNull: false,
            field: "name",
        },
        examScheduleId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: "exam_schedule_id",
            references: {
                model: 'exam_schedule',
                key: "exam_schedule_id",
            },
        },
        blueprintId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: "blueprint_id",
            references: {
                model: 'question_paper_blueprint',
                key: "id",
            },
        },
        parentId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: "parent_id",
            references: {
                model: 'question_paper',
                key: "id",
            },
        },
        status: {
            type: DataTypes.ENUM(...QUESTION_PAPER_STATUSES),
            allowNull: false,
            defaultValue: "Pending",
            field: "status",
        },
        finalApproval: {
            type: DataTypes.ENUM('Pending', 'Approved', 'Rejected'),
            allowNull: true,
            defaultValue: 'Pending',
            field: "final_status",
        },
        questionPaper: {
            type: DataTypes.JSON,
            allowNull: false,
            field: "question_paper",
        },
        totalMarks: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: "total_marks",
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
            references: {
                model: users,
                key: "user_id",
            },
        },
        updatedBy: {
            type: DataTypes.INTEGER,
            allowNull: false,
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
        tableName: "question_paper",
        timestamps: true,
    }
);

questionPaperModel.scopeConfig = { university: false, institute: false, academicYear: false };

export default questionPaperModel;
