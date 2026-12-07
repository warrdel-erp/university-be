import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import users from "./userModel.js";
import institute from './instituteModel.js';
import acedmicYear from './acedmicYearModel.js';
import universityModel from "./universityModel.js";

const scheduleModel = sequelize.define(
    "schedule",
    {
        scheduleId: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            field: "schedule_id",
        },
        universityId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'university_id',
            references: {
                model: universityModel,
                key: 'university_id'
            }
        },
        instituteId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'institute_id',
            references: {
                model: institute,
                key: 'institute_id'
            }
        },
        campusId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'campus_id',
            references: {
                model: 'campus',
                key: 'campus_id'
            }
        },
        departmentId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'department_id',
            references: {
                model: 'department',
                key: 'department_id'
            }
        },
        academicYearId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'acedmic_year_id',
            references: {
                model: acedmicYear,
                key: 'acedmic_year_id'
            }
        },
        scheduleName: {
            type: DataTypes.STRING,
            allowNull: false,
            field: "schedule_name",
        },
        scheduleType: {
            type: DataTypes.STRING(100),
            allowNull: false,
            defaultValue: "Fixed Schedule",
            field: "schedule_type",
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: "description",
        },
        effectiveFrom: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            field: "effective_from",
        },
        effectiveTo: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            field: "effective_to",
        },
        workingDays: {
            type: DataTypes.JSON,
            allowNull: false,
            defaultValue: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
            field: "working_days",
        },
        weeklyOffPattern: {
            type: DataTypes.STRING(50),
            allowNull: false,
            defaultValue: "SAME_EVERY_WEEK",
            field: "weekly_off_pattern",
        },
        specificOffPattern: {
            type: DataTypes.STRING(150),
            allowNull: true,
            field: "specific_off_pattern",
        },
        workingHoursMode: {
            type: DataTypes.STRING(50),
            allowNull: false,
            defaultValue: "SAME_ALL_DAYS",
            field: "working_hours_mode",
        },
        overnightShift: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            field: "overnight_shift",
        },
        startTime: {
            type: DataTypes.TIME,
            allowNull: true,
            field: "start_time",
        },
        endTime: {
            type: DataTypes.TIME,
            allowNull: true,
            field: "end_time",
        },
        breaks: {
            type: DataTypes.JSON,
            allowNull: true,
            defaultValue: [],
            field: "breaks",
        },
        dayGroups: {
            type: DataTypes.JSON,
            allowNull: true,
            defaultValue: [],
            field: "day_groups",
        },
        applicability: {
            type: DataTypes.JSON,
            allowNull: true,
            defaultValue: [],
            field: "applicability",
        },
        shiftDurationMinutes: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: "shift_duration_minutes",
        },
        totalBreakMinutes: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: "total_break_minutes",
        },
        paidBreakMinutes: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: "paid_break_minutes",
        },
        unpaidBreakMinutes: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: "unpaid_break_minutes",
        },
        netWorkingMinutes: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: "net_working_minutes",
        },
        payableMinutes: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: "payable_minutes",
        },
        status: {
            type: DataTypes.ENUM("Draft", "Published"),
            allowNull: false,
            defaultValue: "Draft",
            field: "status",
        },
        publishedAt: {
            type: DataTypes.DATE,
            allowNull: true,
            field: "published_at",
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
        deletedAt: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'deleted_at'
        }
    },
    {
        tableName: "schedule",
        timestamps: true,
        paranoid: true,
    }
);

scheduleModel.scopeConfig = { university: true, institute: true, academicYear: true };

export default scheduleModel;
