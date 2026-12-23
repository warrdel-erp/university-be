"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable("students");
    if (!tableDesc.roll_number) {
      await queryInterface.addColumn("students", "roll_number", {
        type: Sequelize.STRING(100),
        allowNull: true,
        after: "admission_number",
      });
    }

    if (!tableDesc.abc_id) {
      await queryInterface.addColumn("students", "abc_id", {
        type: Sequelize.STRING(100),
        allowNull: true,
        after: "pan_number",
      });
    }

    const rawIndexes = await queryInterface.showIndex("students");
    const indexNames = rawIndexes.map((idx) => idx.name);
    if (!indexNames.includes("uq_students_roll_number")) {
      await queryInterface.addIndex("students", ["roll_number"], {
        name: "uq_students_roll_number",
        unique: true,
      });
    }

    if (!indexNames.includes("uq_students_abc_id")) {
      await queryInterface.addIndex("students", ["abc_id"], {
        name: "uq_students_abc_id",
        unique: true,
      });
    }
  },

  async down(queryInterface) {
    const rawIndexes = await queryInterface.showIndex("students");
    const indexNames = rawIndexes.map((idx) => idx.name);
    if (indexNames.includes("uq_students_abc_id")) {
      await queryInterface.removeIndex("students", "uq_students_abc_id");
    }

    if (indexNames.includes("uq_students_roll_number")) {
      await queryInterface.removeIndex("students", "uq_students_roll_number");
    }

    const tableDesc = await queryInterface.describeTable("students");
    if (tableDesc.abc_id) {
      await queryInterface.removeColumn("students", "abc_id");
    }

    if (tableDesc.roll_number) {
      await queryInterface.removeColumn("students", "roll_number");
    }
  },
};
