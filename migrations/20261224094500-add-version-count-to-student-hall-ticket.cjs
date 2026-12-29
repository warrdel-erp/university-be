"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const htTable = await queryInterface.describeTable("student_hall_ticket");
    if (!htTable.version_count) {
      await queryInterface.addColumn("student_hall_ticket", "version_count", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
        after: "is_temporary_roll_number",
      });
    }
  },

  async down(queryInterface) {
    const htTable = await queryInterface.describeTable("student_hall_ticket");
    if (htTable.version_count) {
      await queryInterface.removeColumn("student_hall_ticket", "version_count");
    }
  },
};
