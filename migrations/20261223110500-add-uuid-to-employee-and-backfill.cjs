'use strict';

const { v4: uuidv4 } = require('uuid');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const table = await queryInterface.describeTable('employee', { transaction });

      // 1. Add uuid column if not exists (nullable initially for safe backfill)
      if (!table.uuid) {
        await queryInterface.addColumn(
          'employee',
          'uuid',
          {
            type: Sequelize.CHAR(36),
            allowNull: true,
            after: 'employee_id',
          },
          { transaction }
        );
      }

      // 2. Backfill existing records with UUIDs
      const [rowsWithoutUuid] = await queryInterface.sequelize.query(
        `SELECT employee_id FROM employee WHERE uuid IS NULL OR uuid = '';`,
        { transaction }
      );

      if (rowsWithoutUuid && rowsWithoutUuid.length > 0) {
        console.log(`Backfilling UUID for ${rowsWithoutUuid.length} existing employees...`);
        for (const row of rowsWithoutUuid) {
          await queryInterface.sequelize.query(
            `UPDATE employee SET uuid = :newUuid WHERE employee_id = :employeeId;`,
            {
              replacements: {
                newUuid: uuidv4(),
                employeeId: row.employee_id,
              },
              transaction,
            }
          );
        }
      }

      // 3. Make column NOT NULL
      await queryInterface.changeColumn(
        'employee',
        'uuid',
        {
          type: Sequelize.CHAR(36),
          allowNull: false,
        },
        { transaction }
      );

      // 4. Add unique index on uuid
      const indexes = await queryInterface.showIndex('employee', { transaction });
      const hasUniqueIndex = indexes.some((idx) => idx.name === 'employee_uuid_unique');
      if (!hasUniqueIndex) {
        await queryInterface.addIndex('employee', ['uuid'], {
          unique: true,
          name: 'employee_uuid_unique',
          transaction,
        });
      }

      await transaction.commit();
      console.log('Successfully added and backfilled uuid in employee table.');
    } catch (error) {
      await transaction.rollback();
      console.error('Error migrating uuid in employee table:', error);
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const table = await queryInterface.describeTable('employee', { transaction });

      if (table.uuid) {
        const indexes = await queryInterface.showIndex('employee', { transaction });
        const hasUniqueIndex = indexes.some((idx) => idx.name === 'employee_uuid_unique');
        if (hasUniqueIndex) {
          await queryInterface.removeIndex('employee', 'employee_uuid_unique', { transaction });
        }
        await queryInterface.removeColumn('employee', 'uuid', { transaction });
      }

      await transaction.commit();
      console.log('Successfully reverted uuid column from employee table.');
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
