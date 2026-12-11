'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    return queryInterface.sequelize.transaction(async (t) => {
      const rawTables = await queryInterface.showAllTables({ transaction: t });
      const tables = rawTables.map((tbl) =>
        typeof tbl === 'string' ? tbl : tbl.tableName || tbl.name || String(tbl)
      );

      if (!tables.includes('student_deactive_requests')) {
        await queryInterface.createTable(
          'student_deactive_requests',
          {
            id: {
              type: Sequelize.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              allowNull: false,
            },
            university_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'university',
                key: 'university_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            institute_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'institute',
                key: 'institute_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            campus_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'campus',
                key: 'campus_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            student_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'students',
                key: 'student_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            action_type: {
              type: Sequelize.STRING(50),
              allowNull: false,
            },
            from_status: {
              type: Sequelize.STRING(50),
              allowNull: false,
            },
            to_status: {
              type: Sequelize.STRING(50),
              allowNull: false,
            },
            reason: {
              type: Sequelize.STRING(255),
              allowNull: false,
            },
            request_date: {
              type: Sequelize.DATEONLY,
              allowNull: false,
            },
            effective_date: {
              type: Sequelize.DATEONLY,
              allowNull: false,
            },
            reference_date_type: {
              type: Sequelize.ENUM(
                'LAST_ATTENDANCE_DATE',
                'EXPECTED_RETURN_DATE',
                'REVIEW_DATE',
                'DATE_OF_DEATH'
              ),
              allowNull: true,
            },
            reference_date: {
              type: Sequelize.DATEONLY,
              allowNull: true,
            },
            remarks: {
              type: Sequelize.TEXT,
              allowNull: true,
            },
            additional_details: {
              type: Sequelize.JSON,
              allowNull: true,
            },
            supporting_documents: {
              type: Sequelize.JSON,
              allowNull: true,
            },
            impact_acknowledged: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: false,
            },
            overall_status: {
              type: Sequelize.ENUM('PENDING', 'RETURNED', 'APPROVED', 'REJECTED', 'CANCELLED'),
              allowNull: false,
              defaultValue: 'PENDING',
            },
            requested_by: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'users',
                key: 'user_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'RESTRICT',
            },
            completed_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            applied_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            created_by: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'users',
                key: 'user_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'RESTRICT',
            },
            updated_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'users',
                key: 'user_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            created_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
            updated_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
            },
            deleted_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
          },
          {
            charset: 'latin1',
            collate: 'latin1_swedish_ci',
            transaction: t,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_requests',
          ['university_id', 'institute_id', 'student_id', 'overall_status'],
          {
            name: 'idx_sdr_scope_student_status',
            transaction: t,
          }
        );
      }

      if (!tables.includes('student_deactive_request_approvals')) {
        await queryInterface.createTable(
          'student_deactive_request_approvals',
          {
            id: {
              type: Sequelize.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              allowNull: false,
            },
            student_deactive_request_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'student_deactive_requests',
                key: 'id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            university_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'university',
                key: 'university_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            institute_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'institute',
                key: 'institute_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            campus_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'campus',
                key: 'campus_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            student_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'students',
                key: 'student_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            department: {
              type: Sequelize.ENUM('LIBRARY', 'FINANCE'),
              allowNull: false,
            },
            status: {
              type: Sequelize.ENUM('PENDING', 'IN_PROGRESS', 'BLOCKED', 'APPROVED', 'REJECTED'),
              allowNull: false,
              defaultValue: 'PENDING',
            },
            pending_count: {
              type: Sequelize.INTEGER,
              allowNull: false,
              defaultValue: 0,
            },
            due_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            refundable_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            cycle_snapshot_json: {
              type: Sequelize.JSON,
              allowNull: true,
            },
            settlement_data_json: {
              type: Sequelize.JSON,
              allowNull: true,
            },
            reference_no: {
              type: Sequelize.STRING(150),
              allowNull: true,
            },
            action_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'users',
                key: 'user_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            action_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            remarks: {
              type: Sequelize.TEXT,
              allowNull: true,
            },
            created_by: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'users',
                key: 'user_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'RESTRICT',
            },
            updated_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'users',
                key: 'user_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            created_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
            updated_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
            },
            deleted_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
          },
          {
            charset: 'latin1',
            collate: 'latin1_swedish_ci',
            transaction: t,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_request_approvals',
          ['student_deactive_request_id', 'department'],
          {
            name: 'uq_sdra_request_department',
            unique: true,
            transaction: t,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_request_approvals',
          ['university_id', 'institute_id', 'department', 'status'],
          {
            name: 'idx_sdra_dept_inbox',
            transaction: t,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_request_approvals',
          ['student_id', 'department'],
          {
            name: 'idx_sdra_student_dept',
            transaction: t,
          }
        );
      }
    });
  },

  down: async (queryInterface) => {
    return queryInterface.sequelize.transaction(async (t) => {
      const rawTables = await queryInterface.showAllTables({ transaction: t });
      const tables = rawTables.map((tbl) =>
        typeof tbl === 'string' ? tbl : tbl.tableName || tbl.name || String(tbl)
      );

      if (tables.includes('student_deactive_request_approvals')) {
        await queryInterface.dropTable('student_deactive_request_approvals', { transaction: t });
      }
      if (tables.includes('student_deactive_requests')) {
        await queryInterface.dropTable('student_deactive_requests', { transaction: t });
      }
    });
  },
};
