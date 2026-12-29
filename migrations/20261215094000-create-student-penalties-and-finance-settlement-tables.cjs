'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const rawTables = await queryInterface.showAllTables({ transaction });
      const tables = rawTables.map((tbl) =>
        typeof tbl === 'string' ? tbl : tbl.tableName || tbl.name || String(tbl)
      );

      if (!tables.includes('student_penalties')) {
        await queryInterface.createTable(
          'student_penalties',
          {
            id: {
              type: Sequelize.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              allowNull: false,
            },
            penalty_ref: {
              type: Sequelize.STRING(60),
              allowNull: false,
            },
            university_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'university', key: 'university_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            institute_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'institute', key: 'institute_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            campus_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'campus', key: 'campus_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            student_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'students', key: 'student_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            student_deactive_request_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'student_deactive_requests', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            approval_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'student_deactive_request_approvals', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            library_book_issue_inventory_item_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'library_book_issue_inventory_item',
                key: 'library_book_issue_inventory_item_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            inventory_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'library_book_inventory', key: 'inventory_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            department: {
              type: Sequelize.ENUM('LIBRARY', 'FINANCE'),
              allowNull: false,
              defaultValue: 'LIBRARY',
            },
            penalty_type: {
              type: Sequelize.ENUM(
                'Damaged book',
                'Lost book',
                'Overdue fine',
                'Damage to library property',
                'Other'
              ),
              allowNull: false,
            },
            proposed_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
            },
            approved_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: true,
            },
            reason: {
              type: Sequelize.TEXT,
              allowNull: false,
            },
            supporting_evidence: {
              type: Sequelize.JSON,
              allowNull: true,
            },
            status: {
              type: Sequelize.ENUM('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'),
              allowNull: false,
              defaultValue: 'PENDING',
            },
            proposed_by: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'RESTRICT',
            },
            proposed_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
            decided_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            decided_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            decision_remarks: {
              type: Sequelize.TEXT,
              allowNull: true,
            },
            created_by: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'RESTRICT',
            },
            updated_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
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
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_penalties',
          ['student_deactive_request_id', 'penalty_ref'],
          {
            name: 'uq_sp_request_penalty_ref',
            unique: true,
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_penalties',
          ['student_deactive_request_id', 'status'],
          {
            name: 'idx_sp_request_status',
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_penalties',
          ['library_book_issue_inventory_item_id', 'penalty_type', 'status'],
          {
            name: 'idx_sp_issue_item_type_status',
            transaction,
          }
        );
      }

      if (!tables.includes('student_deactive_finance_settlements')) {
        await queryInterface.createTable(
          'student_deactive_finance_settlements',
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
              references: { model: 'student_deactive_requests', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            approval_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'student_deactive_request_approvals', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            university_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'university', key: 'university_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            institute_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'institute', key: 'institute_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            campus_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'campus', key: 'campus_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            student_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'students', key: 'student_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            workflow_stage: {
              type: Sequelize.TINYINT,
              allowNull: false,
              defaultValue: 0,
            },
            max_stage: {
              type: Sequelize.TINYINT,
              allowNull: false,
              defaultValue: 0,
            },
            review_started: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: false,
            },
            invoices_reconciled: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: false,
            },
            release_deposit: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: true,
            },
            future_billing_reviewed: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: false,
            },
            final_demand_collected: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: false,
            },
            fee_policy_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'fee_policy', key: 'fee_policy_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            posted_invoices_total: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            payments_received_total: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            fee_adjustments_total: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            approved_penalties_total: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            revised_liability_total: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            refundable_deposit_held: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            deposit_released_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            deposit_offset_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            settlement_outcome: {
              type: Sequelize.ENUM('RECOVERABLE', 'REFUNDABLE', 'NIL'),
              allowNull: false,
              defaultValue: 'NIL',
            },
            net_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            execution_status: {
              type: Sequelize.ENUM(
                'PROVISIONAL',
                'NIL_SETTLEMENT',
                'PAYMENT_RECEIVED',
                'REFUND_PENDING',
                'REFUND_PAID'
              ),
              allowNull: false,
              defaultValue: 'PROVISIONAL',
            },
            payment_reference: {
              type: Sequelize.STRING(150),
              allowNull: true,
            },
            refund_voucher_no: {
              type: Sequelize.STRING(100),
              allowNull: true,
            },
            refund_payment_date: {
              type: Sequelize.DATEONLY,
              allowNull: true,
            },
            submitted_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            submitted_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            refund_recorded_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            refund_recorded_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            created_by: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'RESTRICT',
            },
            updated_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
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
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_settlements',
          ['student_deactive_request_id'],
          {
            name: 'uq_sdfs_request',
            unique: true,
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_settlements',
          ['approval_id'],
          {
            name: 'uq_sdfs_approval',
            unique: true,
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_settlements',
          ['university_id', 'payment_reference'],
          {
            name: 'uq_sdfs_univ_payment_ref',
            unique: true,
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_settlements',
          ['refund_voucher_no'],
          {
            name: 'uq_sdfs_refund_voucher',
            unique: true,
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_settlements',
          ['university_id', 'institute_id', 'execution_status'],
          {
            name: 'idx_sdfs_scope_exec',
            transaction,
          }
        );
      }

      if (!tables.includes('student_deactive_finance_adjustment_lines')) {
        await queryInterface.createTable(
          'student_deactive_finance_adjustment_lines',
          {
            id: {
              type: Sequelize.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              allowNull: false,
            },
            finance_settlement_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'student_deactive_finance_settlements',
                key: 'id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            student_deactive_request_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'student_deactive_requests', key: 'id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            student_fee_invoice_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: {
                model: 'student_fee_invoice',
                key: 'student_fee_invoice_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            student_fee_invoice_item_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'student_fee_invoice_items',
                key: 'student_fee_invoice_items_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            fee_type_catalog_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: {
                model: 'fee_type_catalog',
                key: 'fee_type_catalog_id',
              },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            fee_policy_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'fee_policy', key: 'fee_policy_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            component_name: {
              type: Sequelize.STRING(150),
              allowNull: false,
            },
            term_label: {
              type: Sequelize.STRING(100),
              allowNull: true,
            },
            is_eligible: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: false,
            },
            original_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            policy_rule_label: {
              type: Sequelize.STRING(150),
              allowNull: true,
            },
            adjustment_rate: {
              type: Sequelize.DECIMAL(7, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            adjustment_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
            },
            revised_amount: {
              type: Sequelize.DECIMAL(12, 2),
              allowNull: false,
              defaultValue: 0.0,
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
          },
          {
            charset: 'latin1',
            collate: 'latin1_swedish_ci',
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_adjustment_lines',
          ['finance_settlement_id'],
          {
            name: 'idx_sdfal_settlement',
            transaction,
          }
        );

        await queryInterface.addIndex(
          'student_deactive_finance_adjustment_lines',
          ['student_deactive_request_id', 'student_fee_invoice_id'],
          {
            name: 'idx_sdfal_request_invoice',
            transaction,
          }
        );
      }
    });
  },

  async down(queryInterface) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const rawTables = await queryInterface.showAllTables({ transaction });
      const tables = rawTables.map((tbl) =>
        typeof tbl === 'string' ? tbl : tbl.tableName || tbl.name || String(tbl)
      );

      if (tables.includes('student_deactive_finance_adjustment_lines')) {
        await queryInterface.dropTable('student_deactive_finance_adjustment_lines', {
          transaction,
        });
      }
      if (tables.includes('student_deactive_finance_settlements')) {
        await queryInterface.dropTable('student_deactive_finance_settlements', {
          transaction,
        });
      }
      if (tables.includes('student_penalties')) {
        await queryInterface.dropTable('student_penalties', {
          transaction,
        });
      }
    });
  },
};
