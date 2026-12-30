"use strict";

/**
 * Create the `examination_session_student_subject` mapping table to store the
 * subject-level mapping between `examination_session_student` (enrolled student
 * in an exam session) and `exam_schedule` (scheduled/pre-populated subject exam).
 *
 * Uses short, explicit foreign-key constraint and index names (<= 64 chars)
 * and idempotent schema checks so re-runs are safe on MySQL.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = "examination_session_student_subject";
    const sequelize = queryInterface.sequelize;

    const rawTables = await queryInterface.showAllTables();
    const tables = rawTables.map((tbl) =>
      typeof tbl === "string" ? tbl : tbl.tableName || tbl.name || String(tbl),
    );

    if (!tables.includes(table)) {
      await queryInterface.createTable(table, {
        id: {
          type: Sequelize.BIGINT,
          primaryKey: true,
          autoIncrement: true,
          allowNull: false,
        },
        examination_session_student_id: {
          type: Sequelize.BIGINT,
          allowNull: false,
        },
        exam_schedule_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
        },
        is_active: {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: true,
        },
        university_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
        },
        institute_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
        },
        created_by: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },
        updated_by: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },
        created_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
        },
        updated_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal(
            "CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
          ),
        },
      });
    }

    const existingIndexes = await queryInterface.showIndex(table);
    const hasIndex = (name) => existingIndexes.some((idx) => idx.name === name);

    if (!hasIndex("uq_exam_sess_stud_subj_sched")) {
      await queryInterface.addIndex(
        table,
        ["examination_session_student_id", "exam_schedule_id"],
        {
          name: "uq_exam_sess_stud_subj_sched",
          unique: true,
        },
      );
    }

    if (!hasIndex("idx_esss_schedule_active")) {
      await queryInterface.addIndex(table, ["exam_schedule_id", "is_active"], {
        name: "idx_esss_schedule_active",
      });
    }

    if (!hasIndex("idx_esss_stud_active")) {
      await queryInterface.addIndex(
        table,
        ["examination_session_student_id", "is_active"],
        {
          name: "idx_esss_stud_active",
        },
      );
    }

    const [fkRows] = await sequelize.query(`
      SELECT
        CONSTRAINT_NAME AS constraintName,
        COLUMN_NAME AS columnName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_student_subject'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);

    const existingFkColumns = new Set(fkRows.map((row) => row.columnName));
    const existingFkNames = new Set(fkRows.map((row) => row.constraintName));

    const foreignKeys = [
      {
        name: "fk_esss_sess_student_id",
        column: "examination_session_student_id",
        refTable: "examination_session_student",
        refField: "examination_session_student_id",
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      {
        name: "fk_esss_exam_schedule_id",
        column: "exam_schedule_id",
        refTable: "exam_schedule",
        refField: "exam_schedule_id",
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      {
        name: "fk_esss_university_id",
        column: "university_id",
        refTable: "university",
        refField: "university_id",
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      {
        name: "fk_esss_institute_id",
        column: "institute_id",
        refTable: "institute",
        refField: "institute_id",
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      {
        name: "fk_esss_created_by",
        column: "created_by",
        refTable: "users",
        refField: "user_id",
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      {
        name: "fk_esss_updated_by",
        column: "updated_by",
        refTable: "users",
        refField: "user_id",
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
    ];

    for (const fk of foreignKeys) {
      if (!existingFkColumns.has(fk.column) && !existingFkNames.has(fk.name)) {
        await queryInterface.addConstraint(table, {
          fields: [fk.column],
          type: "foreign key",
          name: fk.name,
          references: {
            table: fk.refTable,
            field: fk.refField,
          },
          onUpdate: fk.onUpdate,
          onDelete: fk.onDelete,
        });
      }
    }
  },

  async down(queryInterface) {
    const table = "examination_session_student_subject";
    const sequelize = queryInterface.sequelize;

    const rawTables = await queryInterface.showAllTables();
    const tables = rawTables.map((tbl) =>
      typeof tbl === "string" ? tbl : tbl.tableName || tbl.name || String(tbl),
    );

    if (!tables.includes(table)) {
      return;
    }

    const [fkRows] = await sequelize.query(`
      SELECT DISTINCT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_student_subject'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);

    for (const row of fkRows) {
      await queryInterface.removeConstraint(table, row.constraintName);
    }

    await queryInterface.dropTable(table);
  },
};
