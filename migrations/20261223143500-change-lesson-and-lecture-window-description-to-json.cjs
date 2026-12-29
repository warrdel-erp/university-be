"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    for (const table of ["lesson", "lecture_window"]) {
      const tableDesc = await queryInterface.describeTable(table);
      if (!tableDesc.description) continue;

      // Widen first so JSON_QUOTE never truncates existing VARCHAR(255) strings
      await queryInterface.sequelize.query(
        `ALTER TABLE \`${table}\` MODIFY COLUMN description LONGTEXT NULL;`,
      );

      // Wrap any non-null plain strings into valid JSON strings before altering to JSON
      await queryInterface.sequelize.query(`
        UPDATE \`${table}\`
        SET description = JSON_QUOTE(description)
        WHERE description IS NOT NULL
          AND JSON_VALID(description) = 0;
      `);

      await queryInterface.changeColumn(table, "description", {
        type: Sequelize.JSON,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    for (const table of ["lecture_window", "lesson"]) {
      const tableDesc = await queryInterface.describeTable(table);
      if (!tableDesc.description) continue;

      await queryInterface.sequelize.query(
        `ALTER TABLE \`${table}\` MODIFY COLUMN description LONGTEXT NULL;`,
      );

      await queryInterface.sequelize.query(`
        UPDATE \`${table}\`
        SET description = JSON_UNQUOTE(description)
        WHERE description IS NOT NULL
          AND JSON_VALID(description) = 1
          AND JSON_TYPE(description) = 'STRING';
      `);

      await queryInterface.changeColumn(table, "description", {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }
  },
};
