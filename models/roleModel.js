import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from 'sequelize';
import {
    ROLE_STATUSES,
    VALID_ROLE_STATUSES,
    assertValidRoleStatusTransition,
    assertRoleDeletable,
} from "../const/roles.js";

const roleModel = sequelize.define(
    'role',
    {
        roleId: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            field: 'role_id'
        },
        role: {
            type: DataTypes.STRING,
            allowNull: false,
        },
        code: {
            type: DataTypes.STRING,
            allowNull: true,
            field: 'code'
        },
        scope: {
            type: DataTypes.ENUM('MY', 'DEPARTMENT', 'INSTITUTE', 'CAMPUS', 'UNIVERSITY'),
            allowNull: false,
            defaultValue: 'INSTITUTE',
            comment: 'Level the role operates at; resources are chosen when the role is assigned to a user'
        },
        status: {
            type: DataTypes.ENUM(...VALID_ROLE_STATUSES),
            allowNull: false,
            defaultValue: ROLE_STATUSES.DRAFT,
            field: 'status'
        },
        universityId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'university_id',
            references: {
                model: 'university',
                key: 'university_id'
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
        tableName: 'role',
        timestamps: true,
        paranoid: true
    }
);

// Defense-in-depth guards in addition to service/repository checks
roleModel.beforeUpdate(async (instance) => {
    if (instance.changed('status')) {
        assertValidRoleStatusTransition(instance.previous('status'), instance.status);
    }
});

roleModel.beforeDestroy(async (instance) => {
    assertRoleDeletable(instance);
});

roleModel.scopeConfig = { university: true, academicYear: false };

export default roleModel;
