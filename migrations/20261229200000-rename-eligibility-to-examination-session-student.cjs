"use strict";

/**
 * Rename examination_session_eligibility -> examination_session_student,
 * rename PK examination_session_eligibility_id -> examination_session_student_id,
 * add class_section_term_id and is_added_additionally (plus idempotent safety for
 * examination_session_term_id and is_active), using explicit short FK/index names
 * within MySQL's 64-character identifier limit.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const oldTable = "examination_session_eligibility";
    const table = "examination_session_student";
    const sequelize = queryInterface.sequelize;

    const rawTables = await queryInterface.showAllTables();
    const existingTables = rawTables.map((t) =>
      String(typeof t === "string" ? t : t.tableName || Object.values(t)[0]).toLowerCase(),
    );

    if (existingTables.includes(oldTable) && !existingTables.includes(table)) {
      await queryInterface.renameTable(oldTable, table);
    }

    let tableDesc = await queryInterface.describeTable(table);

    if (
      tableDesc.examination_session_eligibility_id &&
      !tableDesc.examination_session_student_id
    ) {
      const dialect = sequelize.getDialect();
      if (dialect === "mysql" || dialect === "mariadb") {
        await sequelize.query(
          "ALTER TABLE `examination_session_student` CHANGE COLUMN `examination_session_eligibility_id` `examination_session_student_id` BIGINT NOT NULL AUTO_INCREMENT",
        );
      } else {
        await queryInterface.renameColumn(
          table,
          "examination_session_eligibility_id",
          "examination_session_student_id",
        );
      }
      tableDesc = await queryInterface.describeTable(table);
    }

    if (!tableDesc.class_section_term_id) {
      await queryInterface.addColumn(table, "class_section_term_id", {
        type: Sequelize.INTEGER,
        allowNull: true,
        after: "examination_session_id",
      });
    }

    if (!tableDesc.examination_session_term_id) {
      await queryInterface.addColumn(table, "examination_session_term_id", {
        type: Sequelize.BIGINT,
        allowNull: true,
        after: "class_section_term_id",
      });
    }

    if (!tableDesc.is_active) {
      await queryInterface.addColumn(table, "is_active", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        after: "status",
      });
    }

    if (!tableDesc.is_added_additionally) {
      await queryInterface.addColumn(table, "is_added_additionally", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        after: "temporary_roll_number",
      });
    }

    const existingIndexes = await queryInterface.showIndex(table);
    const hasIndex = (name) => existingIndexes.some((idx) => idx.name === name);

    if (!hasIndex("idx_exam_session_student_cst_id")) {
      await queryInterface.addIndex(table, ["class_section_term_id"], {
        name: "idx_exam_session_student_cst_id",
      });
    }

    if (!hasIndex("idx_exam_session_student_est_id")) {
      await queryInterface.addIndex(table, ["examination_session_term_id"], {
        name: "idx_exam_session_student_est_id",
      });
    }

    if (!hasIndex("idx_exam_eligibility_session_term_active")) {
      await queryInterface.addIndex(
        table,
        ["examination_session_id", "examination_session_term_id", "is_active"],
        {
          name: "idx_exam_eligibility_session_term_active",
        },
      );
    }

    if (!hasIndex("idx_exam_session_student_added_additionally")) {
      await queryInterface.addIndex(
        table,
        ["examination_session_id", "is_added_additionally"],
        {
          name: "idx_exam_session_student_added_additionally",
        },
      );
    }

    const [cstFkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_student'
        AND COLUMN_NAME = 'class_section_term_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    if (!cstFkRows.length) {
      await queryInterface.addConstraint(table, {
        fields: ["class_section_term_id"],
        type: "foreign key",
        name: "fk_exam_session_student_cst_id",
        references: {
          table: "class_section_term",
          field: "class_section_term_id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    const [estFkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_student'
        AND COLUMN_NAME = 'examination_session_term_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    if (!estFkRows.length) {
      await queryInterface.addConstraint(table, {
        fields: ["examination_session_term_id"],
        type: "foreign key",
        name: "fk_exam_session_student_est_id",
        references: {
          table: "examination_session_term",
          field: "examination_session_term_id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    // Backfill examination_session_term_id if any rows are still unlinked.
    await sequelize.query(`
      UPDATE examination_session_student ess
      INNER JOIN students s
        ON s.student_id = ess.student_id
      LEFT JOIN class_section_term cst
        ON cst.class_section_term_id = s.class_section_term_id
      LEFT JOIN class_sections cs
        ON cs.class_sections_id = cst.class_sections_id
      INNER JOIN examination_session_term est
        ON est.examination_session_id = ess.examination_session_id
        AND (
          est.batch_id IS NULL
          OR est.batch_id = COALESCE(s.study_batch_id, s.batch_id, cs.batch_id)
        )
        AND (est.course_id IS NULL OR est.course_id = s.course_id)
        AND (
          est.session_id IS NULL
          OR est.session_id = COALESCE(s.session_id, cs.session_id)
        )
        AND (cst.term IS NULL OR est.term = cst.term)
      SET ess.examination_session_term_id = est.examination_session_term_id
      WHERE ess.examination_session_term_id IS NULL
    `);

    // Backfill class_section_term_id from current student placement when term matches.
    await sequelize.query(`
      UPDATE examination_session_student ess
      INNER JOIN students s
        ON s.student_id = ess.student_id
      INNER JOIN class_section_term cst
        ON cst.class_section_term_id = s.class_section_term_id
      LEFT JOIN examination_session_term est
        ON est.examination_session_term_id = ess.examination_session_term_id
      SET ess.class_section_term_id = cst.class_section_term_id
      WHERE ess.class_section_term_id IS NULL
        AND (est.examination_session_term_id IS NULL OR est.term = cst.term)
    `);

    // Fallback backfill for class_section_term_id using student class history for promoted students.
    await sequelize.query(`
      UPDATE examination_session_student ess
      INNER JOIN (
        SELECT
          ess_inner.examination_session_student_id,
          MIN(cst_hist.class_section_term_id) AS resolved_cst_id
        FROM examination_session_student ess_inner
        INNER JOIN examination_session_term est
          ON est.examination_session_term_id = ess_inner.examination_session_term_id
        INNER JOIN student_class_sections_history scsh
          ON scsh.student_id = ess_inner.student_id
        INNER JOIN class_section_term cst_hist
          ON cst_hist.class_section_term_id = scsh.class_section_term_id
          AND cst_hist.term = est.term
        WHERE ess_inner.class_section_term_id IS NULL
        GROUP BY ess_inner.examination_session_student_id
      ) hist_cst
        ON hist_cst.examination_session_student_id = ess.examination_session_student_id
      SET ess.class_section_term_id = hist_cst.resolved_cst_id
      WHERE ess.class_section_term_id IS NULL
    `);
  },

  async down(queryInterface) {
    const oldTable = "examination_session_eligibility";
    const table = "examination_session_student";
    const sequelize = queryInterface.sequelize;

    const rawTables = await queryInterface.showAllTables();
    const existingTables = rawTables.map((t) =>
      String(typeof t === "string" ? t : t.tableName || Object.values(t)[0]).toLowerCase(),
    );

    if (!existingTables.includes(table)) {
      return;
    }

    const existingIndexes = await queryInterface.showIndex(table);
    const hasIndex = (name) => existingIndexes.some((idx) => idx.name === name);

    if (hasIndex("idx_exam_session_student_added_additionally")) {
      await queryInterface.removeIndex(
        table,
        "idx_exam_session_student_added_additionally",
      );
    }

    const [cstFkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_student'
        AND COLUMN_NAME = 'class_section_term_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    for (const row of cstFkRows) {
      await queryInterface.removeConstraint(table, row.constraintName);
    }

    // Only drop fk_exam_session_student_est_id if created by this migration; preserve 20261228183000's FK.
    const [estFkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_student'
        AND COLUMN_NAME = 'examination_session_term_id'
        AND CONSTRAINT_NAME = 'fk_exam_session_student_est_id'
    `);
    for (const row of estFkRows) {
      await queryInterface.removeConstraint(table, row.constraintName);
    }

    if (hasIndex("idx_exam_session_student_cst_id")) {
      await queryInterface.removeIndex(table, "idx_exam_session_student_cst_id");
    }

    if (hasIndex("idx_exam_session_student_est_id")) {
      await queryInterface.removeIndex(table, "idx_exam_session_student_est_id");
    }

    let tableDesc = await queryInterface.describeTable(table);
    if (tableDesc.is_added_additionally) {
      await queryInterface.removeColumn(table, "is_added_additionally");
    }
    if (tableDesc.class_section_term_id) {
      await queryInterface.removeColumn(table, "class_section_term_id");
    }

    tableDesc = await queryInterface.describeTable(table);
    if (
      tableDesc.examination_session_student_id &&
      !tableDesc.examination_session_eligibility_id
    ) {
      const dialect = sequelize.getDialect();
      if (dialect === "mysql" || dialect === "mariadb") {
        await sequelize.query(
          "ALTER TABLE `examination_session_student` CHANGE COLUMN `examination_session_student_id` `examination_session_eligibility_id` BIGINT NOT NULL AUTO_INCREMENT",
        );
      } else {
        await queryInterface.renameColumn(
          table,
          "examination_session_student_id",
          "examination_session_eligibility_id",
        );
      }
    }

    if (!existingTables.includes(oldTable)) {
      await queryInterface.renameTable(table, oldTable);
    }
  },
};
