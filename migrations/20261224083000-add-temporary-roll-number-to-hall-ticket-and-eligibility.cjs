"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Ensure students.roll_number and its unique index exist (idempotent across branches).
    const studentsTable = await queryInterface.describeTable("students");
    if (!studentsTable.roll_number) {
      await queryInterface.addColumn("students", "roll_number", {
        type: Sequelize.STRING(100),
        allowNull: true,
        after: "admission_number",
      });
    }

    const studentIndexes = await queryInterface.showIndex("students");
    if (!studentIndexes.some((idx) => idx.name === "uq_students_roll_number")) {
      await queryInterface.addIndex("students", ["roll_number"], {
        name: "uq_students_roll_number",
        unique: true,
      });
    }

    // 2. Add session-scoped temporary_roll_number to examination_session_eligibility.
    const eligTable = await queryInterface.describeTable(
      "examination_session_eligibility",
    );
    if (!eligTable.temporary_roll_number) {
      await queryInterface.addColumn(
        "examination_session_eligibility",
        "temporary_roll_number",
        {
          type: Sequelize.STRING(100),
          allowNull: true,
          after: "status",
        },
      );
    }

    const eligIndexes = await queryInterface.showIndex(
      "examination_session_eligibility",
    );
    if (!eligIndexes.some((idx) => idx.name === "uq_elig_session_temp_roll")) {
      await queryInterface.addIndex(
        "examination_session_eligibility",
        ["examination_session_id", "temporary_roll_number"],
        {
          name: "uq_elig_session_temp_roll",
          unique: true,
        },
      );
    }

    // 3. Add roll_number + is_temporary_roll_number snapshot columns to student_hall_ticket.
    const htTable = await queryInterface.describeTable("student_hall_ticket");
    if (!htTable.roll_number) {
      await queryInterface.addColumn("student_hall_ticket", "roll_number", {
        type: Sequelize.STRING(100),
        allowNull: true,
        after: "student_id",
      });
    }
    if (!htTable.is_temporary_roll_number) {
      await queryInterface.addColumn(
        "student_hall_ticket",
        "is_temporary_roll_number",
        {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: false,
          after: "roll_number",
        },
      );
    }

    const htIndexes = await queryInterface.showIndex("student_hall_ticket");
    if (
      !htIndexes.some((idx) => idx.name === "uq_hall_ticket_session_roll")
    ) {
      await queryInterface.addIndex(
        "student_hall_ticket",
        ["examination_session_id", "roll_number"],
        {
          name: "uq_hall_ticket_session_roll",
          unique: true,
        },
      );
    }
  },

  async down(queryInterface) {
    const htIndexes = await queryInterface.showIndex("student_hall_ticket");
    if (htIndexes.some((idx) => idx.name === "uq_hall_ticket_session_roll")) {
      await queryInterface.removeIndex(
        "student_hall_ticket",
        "uq_hall_ticket_session_roll",
      );
    }

    const htTable = await queryInterface.describeTable("student_hall_ticket");
    if (htTable.is_temporary_roll_number) {
      await queryInterface.removeColumn(
        "student_hall_ticket",
        "is_temporary_roll_number",
      );
    }
    if (htTable.roll_number) {
      await queryInterface.removeColumn("student_hall_ticket", "roll_number");
    }

    const eligIndexes = await queryInterface.showIndex(
      "examination_session_eligibility",
    );
    if (eligIndexes.some((idx) => idx.name === "uq_elig_session_temp_roll")) {
      await queryInterface.removeIndex(
        "examination_session_eligibility",
        "uq_elig_session_temp_roll",
      );
    }

    const eligTable = await queryInterface.describeTable(
      "examination_session_eligibility",
    );
    if (eligTable.temporary_roll_number) {
      await queryInterface.removeColumn(
        "examination_session_eligibility",
        "temporary_roll_number",
      );
    }
  },
};
