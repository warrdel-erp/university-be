"use strict";

/**
 * Add examination_session_term_id and is_active to examination_session_eligibility,
 * keep UNIQUE (student_id, examination_session_id), and backfill existing rows.
 * Idempotent: safe to re-run.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = "examination_session_eligibility";
    const sequelize = queryInterface.sequelize;
    const tableDesc = await queryInterface.describeTable(table);

    if (!tableDesc.examination_session_term_id) {
      await queryInterface.addColumn(table, "examination_session_term_id", {
        type: Sequelize.BIGINT,
        allowNull: true,
        after: "examination_session_id",
      });
    }

    const [existingFkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_eligibility'
        AND COLUMN_NAME = 'examination_session_term_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    if (!existingFkRows.length) {
      await queryInterface.addConstraint(table, {
        fields: ["examination_session_term_id"],
        type: "foreign key",
        name: "fk_exam_eligibility_session_term",
        references: {
          table: "examination_session_term",
          field: "examination_session_term_id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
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

    const existingIndexes = await queryInterface.showIndex(table);
    if (
      !existingIndexes.some(
        (idx) => idx.name === "idx_exam_eligibility_session_term_active",
      )
    ) {
      await queryInterface.addIndex(
        table,
        ["examination_session_id", "examination_session_term_id", "is_active"],
        {
          name: "idx_exam_eligibility_session_term_active",
        },
      );
    }

    // Backfill examination_session_term_id for existing rows using current student placement first.
    await sequelize.query(`
      UPDATE examination_session_eligibility ese
      INNER JOIN students s
        ON s.student_id = ese.student_id
      LEFT JOIN class_section_term cst
        ON cst.class_section_term_id = s.class_section_term_id
      LEFT JOIN class_sections cs
        ON cs.class_sections_id = cst.class_sections_id
      INNER JOIN examination_session_term est
        ON est.examination_session_id = ese.examination_session_id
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
      SET ese.examination_session_term_id = est.examination_session_term_id
      WHERE ese.examination_session_term_id IS NULL
    `);

    // Fallback backfill for promoted students whose matching term is in student_class_sections_history.
    await sequelize.query(`
      UPDATE examination_session_eligibility ese
      INNER JOIN students s
        ON s.student_id = ese.student_id
      INNER JOIN (
        SELECT
          ese_inner.examination_session_eligibility_id,
          MIN(est.examination_session_term_id) AS resolved_est_id
        FROM examination_session_eligibility ese_inner
        INNER JOIN student_class_sections_history scsh
          ON scsh.student_id = ese_inner.student_id
        INNER JOIN class_section_term cst_hist
          ON cst_hist.class_section_term_id = scsh.class_section_term_id
        INNER JOIN class_sections cs_hist
          ON cs_hist.class_sections_id = cst_hist.class_sections_id
        INNER JOIN examination_session_term est
          ON est.examination_session_id = ese_inner.examination_session_id
          AND est.term = cst_hist.term
          AND (
            est.batch_id IS NULL
            OR est.batch_id = COALESCE(scsh.study_batch_id, scsh.batch_id, cs_hist.batch_id)
          )
          AND (est.course_id IS NULL OR est.course_id = cs_hist.course_id)
          AND (est.session_id IS NULL OR est.session_id = cs_hist.session_id)
        WHERE ese_inner.examination_session_term_id IS NULL
        GROUP BY ese_inner.examination_session_eligibility_id
      ) hist_match
        ON hist_match.examination_session_eligibility_id = ese.examination_session_eligibility_id
      SET ese.examination_session_term_id = hist_match.resolved_est_id
      WHERE ese.examination_session_term_id IS NULL
    `);

    // Final fallback when a session has only one term matching the student's batch/course/session.
    await sequelize.query(`
      UPDATE examination_session_eligibility ese
      INNER JOIN students s
        ON s.student_id = ese.student_id
      INNER JOIN (
        SELECT
          ese_inner.examination_session_eligibility_id,
          MIN(est.examination_session_term_id) AS resolved_est_id,
          COUNT(DISTINCT est.examination_session_term_id) AS match_count
        FROM examination_session_eligibility ese_inner
        INNER JOIN students s_inner
          ON s_inner.student_id = ese_inner.student_id
        INNER JOIN examination_session_term est
          ON est.examination_session_id = ese_inner.examination_session_id
          AND (
            est.batch_id IS NULL
            OR est.batch_id = COALESCE(s_inner.study_batch_id, s_inner.batch_id)
          )
          AND (est.course_id IS NULL OR est.course_id = s_inner.course_id)
          AND (est.session_id IS NULL OR est.session_id = s_inner.session_id)
        WHERE ese_inner.examination_session_term_id IS NULL
        GROUP BY ese_inner.examination_session_eligibility_id
        HAVING match_count = 1
      ) fallback_match
        ON fallback_match.examination_session_eligibility_id = ese.examination_session_eligibility_id
      SET ese.examination_session_term_id = fallback_match.resolved_est_id
      WHERE ese.examination_session_term_id IS NULL
    `);
  },

  async down(queryInterface) {
    const table = "examination_session_eligibility";
    const sequelize = queryInterface.sequelize;
    const existingIndexes = await queryInterface.showIndex(table);

    if (
      existingIndexes.some(
        (idx) => idx.name === "idx_exam_eligibility_session_term_active",
      )
    ) {
      await queryInterface.removeIndex(
        table,
        "idx_exam_eligibility_session_term_active",
      );
    }

    const [fkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'examination_session_eligibility'
        AND COLUMN_NAME = 'examination_session_term_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    for (const row of fkRows) {
      await queryInterface.removeConstraint(table, row.constraintName);
    }

    const tableDesc = await queryInterface.describeTable(table);
    if (tableDesc.is_active) {
      await queryInterface.removeColumn(table, "is_active");
    }
    if (tableDesc.examination_session_term_id) {
      await queryInterface.removeColumn(table, "examination_session_term_id");
    }
  },
};
