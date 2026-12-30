"use strict";

/**
 * Add assessment_plan_subject_mapping_id and scheduled_status to exam_schedule,
 * make exam_schedule.type nullable with default 'Theory' so session-creation
 * pre-population works cleanly, and backfill existing rows idempotently.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = "exam_schedule";
    const sequelize = queryInterface.sequelize;
    let tableDesc = await queryInterface.describeTable(table);

    if (!tableDesc.assessment_plan_subject_mapping_id) {
      await queryInterface.addColumn(table, "assessment_plan_subject_mapping_id", {
        type: Sequelize.INTEGER,
        allowNull: true,
        after: "curriculum_subject_term_mapping_id",
      });
      tableDesc = await queryInterface.describeTable(table);
    }

    if (!tableDesc.scheduled_status) {
      await queryInterface.addColumn(table, "scheduled_status", {
        type: Sequelize.ENUM("unscheduled", "scheduled", "start", "end", "cancel"),
        allowNull: false,
        defaultValue: "unscheduled",
        after: "published",
      });
      tableDesc = await queryInterface.describeTable(table);
    }

    if (tableDesc.type && tableDesc.type.allowNull === false) {
      await queryInterface.changeColumn(table, "type", {
        type: Sequelize.STRING,
        allowNull: true,
        defaultValue: "Theory",
      });
    }

    const existingIndexes = await queryInterface.showIndex(table);
    const hasIndex = (name) => existingIndexes.some((idx) => idx.name === name);

    if (!hasIndex("idx_exam_schedule_apsm_id")) {
      await queryInterface.addIndex(table, ["assessment_plan_subject_mapping_id"], {
        name: "idx_exam_schedule_apsm_id",
      });
    }

    if (!hasIndex("idx_exam_schedule_session_status")) {
      await queryInterface.addIndex(table, ["examination_session_id", "scheduled_status"], {
        name: "idx_exam_schedule_session_status",
      });
    }

    const [apsmFkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'exam_schedule'
        AND COLUMN_NAME = 'assessment_plan_subject_mapping_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    if (!apsmFkRows.length) {
      await queryInterface.addConstraint(table, {
        fields: ["assessment_plan_subject_mapping_id"],
        type: "foreign key",
        name: "fk_exam_schedule_apsm_id",
        references: {
          table: "assessment_plan_subject_mapping",
          field: "assessment_plan_subject_mapping_id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    // Backfill scheduled_status for existing rows based on date/time/slot presence.
    await sequelize.query(`
      UPDATE exam_schedule
      SET scheduled_status = 'scheduled'
      WHERE exam_date IS NOT NULL
        AND exam_time IS NOT NULL
        AND examination_session_slot_id IS NOT NULL
        AND scheduled_status = 'unscheduled'
        AND deleted_at IS NULL
    `);

    // Backfill assessment_plan_subject_mapping_id via session -> assessment_type -> plan -> mapping.
    await sequelize.query(`
      UPDATE exam_schedule es
      INNER JOIN examination_session sess
        ON sess.examination_session_id = es.examination_session_id
      INNER JOIN (
        SELECT
          es_inner.exam_schedule_id,
          MIN(apsm.assessment_plan_subject_mapping_id) AS resolved_apsm_id
        FROM exam_schedule es_inner
        INNER JOIN examination_session sess_inner
          ON sess_inner.examination_session_id = es_inner.examination_session_id
        INNER JOIN assessment_plan_component apc
          ON apc.exam_setup_type_id = sess_inner.assessment_type_id
          AND apc.deleted_at IS NULL
        INNER JOIN assessment_plan_subject_mapping apsm
          ON apsm.assessment_plan_id = apc.assessment_plan_id
          AND apsm.subject_id = es_inner.subject_id
          AND apsm.deleted_at IS NULL
          AND (es_inner.batch_id IS NULL OR apsm.batch_id = es_inner.batch_id)
          AND (
            es_inner.curriculum_subject_term_mapping_id IS NULL
            OR apsm.curriculum_subject_term_mapping_id = es_inner.curriculum_subject_term_mapping_id
          )
        WHERE es_inner.assessment_plan_subject_mapping_id IS NULL
        GROUP BY es_inner.exam_schedule_id
      ) matched
        ON matched.exam_schedule_id = es.exam_schedule_id
      SET es.assessment_plan_subject_mapping_id = matched.resolved_apsm_id
      WHERE es.assessment_plan_subject_mapping_id IS NULL
    `);
  },

  async down(queryInterface, Sequelize) {
    const table = "exam_schedule";
    const sequelize = queryInterface.sequelize;
    const existingIndexes = await queryInterface.showIndex(table);
    const hasIndex = (name) => existingIndexes.some((idx) => idx.name === name);

    const [fkRows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME AS constraintName
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'exam_schedule'
        AND COLUMN_NAME = 'assessment_plan_subject_mapping_id'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    for (const row of fkRows) {
      await queryInterface.removeConstraint(table, row.constraintName);
    }

    if (hasIndex("idx_exam_schedule_apsm_id")) {
      await queryInterface.removeIndex(table, "idx_exam_schedule_apsm_id");
    }

    if (hasIndex("idx_exam_schedule_session_status")) {
      await queryInterface.removeIndex(table, "idx_exam_schedule_session_status");
    }

    const tableDesc = await queryInterface.describeTable(table);
    if (tableDesc.scheduled_status) {
      await queryInterface.removeColumn(table, "scheduled_status");
    }
    if (tableDesc.assessment_plan_subject_mapping_id) {
      await queryInterface.removeColumn(table, "assessment_plan_subject_mapping_id");
    }
    if (tableDesc.type) {
      await sequelize.query(
        "UPDATE exam_schedule SET type = 'Theory' WHERE type IS NULL",
      );
      await queryInterface.changeColumn(table, "type", {
        type: Sequelize.STRING,
        allowNull: false,
      });
    }
  },
};
