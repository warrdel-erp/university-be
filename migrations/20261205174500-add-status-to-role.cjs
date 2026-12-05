'use strict';

const TABLE = 'role';
const COLUMN = 'status';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const table = await queryInterface.describeTable(TABLE, { transaction });

      if (!table[COLUMN]) {
        await queryInterface.addColumn(
          TABLE,
          COLUMN,
          {
            type: Sequelize.ENUM('Draft', 'Publish'),
            allowNull: false,
            defaultValue: 'Draft',
          },
          { transaction }
        );

        // Existing roles created before status tracking was introduced stay Publish.
        await queryInterface.sequelize.query(
          `UPDATE \`${TABLE}\` SET \`${COLUMN}\` = 'Publish';`,
          { transaction }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const table = await queryInterface.describeTable(TABLE, { transaction });

      if (table[COLUMN]) {
        await queryInterface.removeColumn(TABLE, COLUMN, { transaction });
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
