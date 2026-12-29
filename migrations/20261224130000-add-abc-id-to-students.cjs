"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const studentsTable = await queryInterface.describeTable("students");
    if (!studentsTable.abc_id) {
      await queryInterface.addColumn("students", "abc_id", {
        type: Sequelize.STRING(100),
        allowNull: true,
        ...(studentsTable.pan_number ? { after: "pan_number" } : {}),
      });
    }

    const studentIndexes = await queryInterface.showIndex("students");
    const hasAbcUniqueIndex = studentIndexes.some(
      (idx) =>
        idx.name === "uq_students_abc_id" ||
        (idx.unique &&
          Array.isArray(idx.fields) &&
          idx.fields.length === 1 &&
          idx.fields[0].attribute === "abc_id"),
    );

    if (!hasAbcUniqueIndex) {
      await queryInterface.addIndex("students", ["abc_id"], {
        name: "uq_students_abc_id",
        unique: true,
      });
    }
  },

  async down(queryInterface) {
    const studentIndexes = await queryInterface.showIndex("students");
    if (studentIndexes.some((idx) => idx.name === "uq_students_abc_id")) {
      await queryInterface.removeIndex("students", "uq_students_abc_id");
    }

    const studentsTable = await queryInterface.describeTable("students");
    if (studentsTable.abc_id) {
      await queryInterface.removeColumn("students", "abc_id");
    }
  },
};
