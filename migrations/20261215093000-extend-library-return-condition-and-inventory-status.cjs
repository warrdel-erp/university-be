'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `ALTER TABLE library_book_inventory
         MODIFY COLUMN status ENUM('available', 'issued', 'damaged', 'lost')
         NULL DEFAULT 'available'`,
        { transaction }
      );

      const itemTable = await queryInterface.describeTable('library_book_issue_inventory_item', {
        transaction,
      });

      if (!itemTable.return_condition) {
        await queryInterface.addColumn(
          'library_book_issue_inventory_item',
          'return_condition',
          {
            type: Sequelize.ENUM('GOOD', 'DAMAGED', 'LOST'),
            allowNull: true,
            after: 'library_return_book_transaction_id',
          },
          { transaction }
        );
      }

      if (!itemTable.return_remarks) {
        await queryInterface.addColumn(
          'library_book_issue_inventory_item',
          'return_remarks',
          {
            type: Sequelize.TEXT,
            allowNull: true,
            after: 'return_condition',
          },
          { transaction }
        );
      }
    });
  },

  async down(queryInterface) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const itemTable = await queryInterface.describeTable('library_book_issue_inventory_item', {
        transaction,
      });

      if (itemTable.return_remarks) {
        await queryInterface.removeColumn('library_book_issue_inventory_item', 'return_remarks', {
          transaction,
        });
      }

      if (itemTable.return_condition) {
        await queryInterface.removeColumn('library_book_issue_inventory_item', 'return_condition', {
          transaction,
        });
      }

      await queryInterface.sequelize.query(
        `UPDATE library_book_inventory
         SET status = 'available'
         WHERE status IN ('damaged', 'lost')`,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `ALTER TABLE library_book_inventory
         MODIFY COLUMN status ENUM('available', 'issued')
         NULL DEFAULT 'available'`,
        { transaction }
      );
    });
  },
};
