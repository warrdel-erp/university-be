'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `ALTER TABLE student_deactive_request_approvals
         MODIFY COLUMN status ENUM('PENDING', 'IN_PROGRESS', 'ON_HOLD', 'BLOCKED', 'APPROVED', 'REJECTED')
         NOT NULL DEFAULT 'PENDING'`,
        { transaction }
      );

      const approvalTable = await queryInterface.describeTable('student_deactive_request_approvals', {
        transaction,
      });

      if (!approvalTable.noc_number) {
        await queryInterface.addColumn(
          'student_deactive_request_approvals',
          'noc_number',
          {
            type: Sequelize.STRING(100),
            allowNull: true,
            after: 'reference_no',
          },
          { transaction }
        );
      }

      if (!approvalTable.noc_issued_at) {
        await queryInterface.addColumn(
          'student_deactive_request_approvals',
          'noc_issued_at',
          {
            type: Sequelize.DATE,
            allowNull: true,
            after: 'noc_number',
          },
          { transaction }
        );
      }

      const indexes = await queryInterface.showIndex('student_deactive_request_approvals', {
        transaction,
      });
      if (!indexes.some((idx) => idx.name === 'uq_sdra_noc_number')) {
        await queryInterface.addIndex(
          'student_deactive_request_approvals',
          ['noc_number'],
          {
            name: 'uq_sdra_noc_number',
            unique: true,
            transaction,
          }
        );
      }
    });
  },

  async down(queryInterface) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const indexes = await queryInterface.showIndex('student_deactive_request_approvals', {
        transaction,
      });
      if (indexes.some((idx) => idx.name === 'uq_sdra_noc_number')) {
        await queryInterface.removeIndex(
          'student_deactive_request_approvals',
          'uq_sdra_noc_number',
          { transaction }
        );
      }

      const approvalTable = await queryInterface.describeTable('student_deactive_request_approvals', {
        transaction,
      });

      if (approvalTable.noc_issued_at) {
        await queryInterface.removeColumn('student_deactive_request_approvals', 'noc_issued_at', {
          transaction,
        });
      }

      if (approvalTable.noc_number) {
        await queryInterface.removeColumn('student_deactive_request_approvals', 'noc_number', {
          transaction,
        });
      }

      await queryInterface.sequelize.query(
        `UPDATE student_deactive_request_approvals
         SET status = 'IN_PROGRESS'
         WHERE status = 'ON_HOLD'`,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `ALTER TABLE student_deactive_request_approvals
         MODIFY COLUMN status ENUM('PENDING', 'IN_PROGRESS', 'BLOCKED', 'APPROVED', 'REJECTED')
         NOT NULL DEFAULT 'PENDING'`,
        { transaction }
      );
    });
  },
};
