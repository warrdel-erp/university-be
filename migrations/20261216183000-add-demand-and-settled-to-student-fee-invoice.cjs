'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const invoiceTable = await queryInterface.describeTable('student_fee_invoice', {
        transaction,
      });

      if (!invoiceTable.is_demand) {
        await queryInterface.addColumn(
          'student_fee_invoice',
          'is_demand',
          {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            after: 'status',
          },
          { transaction }
        );
      }

      if (!invoiceTable.student_deactive_request_id) {
        await queryInterface.addColumn(
          'student_fee_invoice',
          'student_deactive_request_id',
          {
            type: Sequelize.INTEGER,
            allowNull: true,
            after: 'billing_schedule_item_id',
          },
          { transaction }
        );
      }

      const invoiceFks = await queryInterface.getForeignKeyReferencesForTable(
        'student_fee_invoice',
        { transaction }
      );
      if (
        !invoiceFks.some(
          (fk) =>
            fk.columnName === 'student_deactive_request_id' ||
            fk.constraintName === 'fk_sfi_deactive_request'
        )
      ) {
        await queryInterface.addConstraint('student_fee_invoice', {
          fields: ['student_deactive_request_id'],
          type: 'foreign key',
          name: 'fk_sfi_deactive_request',
          references: {
            table: 'student_deactive_requests',
            field: 'id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
          transaction,
        });
      }

      await queryInterface.sequelize.query(
        `ALTER TABLE student_fee_invoice
         MODIFY COLUMN payment_status ENUM('unpaid', 'partial', 'paid', 'settled')
         NOT NULL DEFAULT 'unpaid'`,
        { transaction }
      );

      const invoiceIndexes = await queryInterface.showIndex('student_fee_invoice', {
        transaction,
      });
      if (!invoiceIndexes.some((idx) => idx.name === 'idx_sfi_demand_request')) {
        await queryInterface.addIndex(
          'student_fee_invoice',
          ['is_demand', 'student_deactive_request_id'],
          {
            name: 'idx_sfi_demand_request',
            transaction,
          }
        );
      }

      const settlementTable = await queryInterface.describeTable(
        'student_deactive_finance_settlements',
        { transaction }
      );

      if (!settlementTable.final_demand_invoice_id) {
        await queryInterface.addColumn(
          'student_deactive_finance_settlements',
          'final_demand_invoice_id',
          {
            type: Sequelize.INTEGER,
            allowNull: true,
            after: 'final_demand_collected',
          },
          { transaction }
        );
      }

      const settlementFks = await queryInterface.getForeignKeyReferencesForTable(
        'student_deactive_finance_settlements',
        { transaction }
      );
      if (
        !settlementFks.some(
          (fk) =>
            fk.columnName === 'final_demand_invoice_id' ||
            fk.constraintName === 'fk_sdfs_final_demand_invoice'
        )
      ) {
        await queryInterface.addConstraint('student_deactive_finance_settlements', {
          fields: ['final_demand_invoice_id'],
          type: 'foreign key',
          name: 'fk_sdfs_final_demand_invoice',
          references: {
            table: 'student_fee_invoice',
            field: 'student_fee_invoice_id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
          transaction,
        });
      }

      const settlementIndexes = await queryInterface.showIndex(
        'student_deactive_finance_settlements',
        { transaction }
      );
      if (!settlementIndexes.some((idx) => idx.name === 'uq_sdfs_final_demand_invoice')) {
        await queryInterface.addIndex(
          'student_deactive_finance_settlements',
          ['final_demand_invoice_id'],
          {
            name: 'uq_sdfs_final_demand_invoice',
            unique: true,
            transaction,
          }
        );
      }
    });
  },

  async down(queryInterface) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const settlementFks = await queryInterface.getForeignKeyReferencesForTable(
        'student_deactive_finance_settlements',
        { transaction }
      );
      for (const fk of settlementFks) {
        if (fk.columnName === 'final_demand_invoice_id') {
          await queryInterface.removeConstraint(
            'student_deactive_finance_settlements',
            fk.constraintName,
            { transaction }
          );
        }
      }

      const settlementIndexes = await queryInterface.showIndex(
        'student_deactive_finance_settlements',
        { transaction }
      );
      if (settlementIndexes.some((idx) => idx.name === 'uq_sdfs_final_demand_invoice')) {
        await queryInterface.removeIndex(
          'student_deactive_finance_settlements',
          'uq_sdfs_final_demand_invoice',
          { transaction }
        );
      }

      const settlementTable = await queryInterface.describeTable(
        'student_deactive_finance_settlements',
        { transaction }
      );
      if (settlementTable.final_demand_invoice_id) {
        await queryInterface.removeColumn(
          'student_deactive_finance_settlements',
          'final_demand_invoice_id',
          { transaction }
        );
      }

      const invoiceFks = await queryInterface.getForeignKeyReferencesForTable(
        'student_fee_invoice',
        { transaction }
      );
      for (const fk of invoiceFks) {
        if (fk.columnName === 'student_deactive_request_id') {
          await queryInterface.removeConstraint(
            'student_fee_invoice',
            fk.constraintName,
            { transaction }
          );
        }
      }

      const invoiceIndexes = await queryInterface.showIndex('student_fee_invoice', {
        transaction,
      });
      if (invoiceIndexes.some((idx) => idx.name === 'idx_sfi_demand_request')) {
        await queryInterface.removeIndex('student_fee_invoice', 'idx_sfi_demand_request', {
          transaction,
        });
      }

      await queryInterface.sequelize.query(
        `UPDATE student_fee_invoice
         SET payment_status = 'paid'
         WHERE payment_status = 'settled'`,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `ALTER TABLE student_fee_invoice
         MODIFY COLUMN payment_status ENUM('unpaid', 'partial', 'paid')
         NOT NULL DEFAULT 'unpaid'`,
        { transaction }
      );

      const invoiceTable = await queryInterface.describeTable('student_fee_invoice', {
        transaction,
      });
      if (invoiceTable.student_deactive_request_id) {
        await queryInterface.removeColumn('student_fee_invoice', 'student_deactive_request_id', {
          transaction,
        });
      }
      if (invoiceTable.is_demand) {
        await queryInterface.removeColumn('student_fee_invoice', 'is_demand', {
          transaction,
        });
      }
    });
  },
};
