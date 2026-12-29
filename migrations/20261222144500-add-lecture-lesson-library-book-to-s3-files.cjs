"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Temporarily widen column to prevent truncation errors on existing rows
    await queryInterface.sequelize.query(`
      ALTER TABLE s3_files MODIFY COLUMN entity_type VARCHAR(100) NOT NULL;
    `);

    // 2. Extend entity_type ENUM with lecture, lesson, and library_book
    await queryInterface.changeColumn("s3_files", "entity_type", {
      type: Sequelize.ENUM(
        "student_photo",
        "employee_document",
        "FULL_EXAM_ANSWER_SHEET_PDF",
        "EXAM_SESSION_PDF_UPLOAD",
        "answer_sheet",
        "student",
        "lecture",
        "lesson",
        "library_book",
      ),
      allowNull: false,
    });

    // 3. Add nullable s3_file_id FK columns referencing s3_files(id)
    const makeFkColumn = () => ({
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "s3_files",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await queryInterface.addColumn("lecture_window", "s3_file_id", makeFkColumn());
    await queryInterface.addColumn("lesson", "s3_file_id", makeFkColumn());
    await queryInterface.addColumn("library_book", "s3_file_id", makeFkColumn());

    // 4. Remove legacy book_image column from library_book
    const libraryBookTable = await queryInterface.describeTable("library_book");
    if (libraryBookTable.book_image) {
      await queryInterface.removeColumn("library_book", "book_image");
    }
  },

  async down(queryInterface, Sequelize) {
    const libraryBookTable = await queryInterface.describeTable("library_book");
    if (!libraryBookTable.book_image) {
      await queryInterface.addColumn("library_book", "book_image", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
    }

    await queryInterface.removeColumn("library_book", "s3_file_id");
    await queryInterface.removeColumn("lesson", "s3_file_id");
    await queryInterface.removeColumn("lecture_window", "s3_file_id");

    await queryInterface.sequelize.query(`
      ALTER TABLE s3_files MODIFY COLUMN entity_type VARCHAR(100) NOT NULL;
    `);

    await queryInterface.changeColumn("s3_files", "entity_type", {
      type: Sequelize.ENUM(
        "student_photo",
        "employee_document",
        "FULL_EXAM_ANSWER_SHEET_PDF",
        "EXAM_SESSION_PDF_UPLOAD",
        "answer_sheet",
        "student",
      ),
      allowNull: false,
    });
  },
};
