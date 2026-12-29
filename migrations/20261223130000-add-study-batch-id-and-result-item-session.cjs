'use strict';

async function hasConstraint(queryInterface, tableName, constraintName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT CONSTRAINT_NAME AS constraintName
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName
       AND CONSTRAINT_NAME = :constraintName`,
    { replacements: { tableName, constraintName } },
  );
  return rows.length > 0;
}

async function hasIndex(queryInterface, tableName, indexName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT INDEX_NAME AS indexName
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName
       AND INDEX_NAME = :indexName`,
    { replacements: { tableName, indexName } },
  );
  return rows.length > 0;
}

async function addForeignKeyIfMissing(
  queryInterface,
  tableName,
  columnName,
  constraintName,
  refTable,
  refColumn,
  onDelete = 'SET NULL',
) {
  if (await hasConstraint(queryInterface, tableName, constraintName)) return;
  await queryInterface.sequelize.query(`
    ALTER TABLE \`${tableName}\`
    ADD CONSTRAINT \`${constraintName}\`
    FOREIGN KEY (\`${columnName}\`)
    REFERENCES \`${refTable}\` (\`${refColumn}\`)
    ON UPDATE CASCADE
    ON DELETE ${onDelete}
  `);
}

async function dropForeignKeyIfExists(queryInterface, tableName, constraintName) {
  if (!(await hasConstraint(queryInterface, tableName, constraintName))) return;
  await queryInterface.sequelize.query(
    `ALTER TABLE \`${tableName}\` DROP FOREIGN KEY \`${constraintName}\``,
  );
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. students.study_batch_id
    const studentsDesc = await queryInterface.describeTable('students');
    if (!studentsDesc.study_batch_id) {
      await queryInterface.addColumn('students', 'study_batch_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        after: 'batch_id',
      });
    }

    await queryInterface.sequelize.query(`
      UPDATE students
      SET study_batch_id = batch_id
      WHERE study_batch_id IS NULL
        AND batch_id IS NOT NULL
    `);

    await addForeignKeyIfMissing(
      queryInterface,
      'students',
      'study_batch_id',
      'fk_students_study_batch_id',
      'batch',
      'batch_id',
      'SET NULL',
    );

    if (!(await hasIndex(queryInterface, 'students', 'idx_students_study_batch_id'))) {
      await queryInterface.addIndex('students', ['study_batch_id'], {
        name: 'idx_students_study_batch_id',
      });
    }

    // 2. student_class_sections_history.study_batch_id
    const historyDesc = await queryInterface.describeTable('student_class_sections_history');
    if (!historyDesc.study_batch_id) {
      await queryInterface.addColumn('student_class_sections_history', 'study_batch_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        after: 'batch_id',
      });
    }

    await queryInterface.sequelize.query(`
      UPDATE student_class_sections_history
      SET study_batch_id = batch_id
      WHERE study_batch_id IS NULL
        AND batch_id IS NOT NULL
    `);

    await addForeignKeyIfMissing(
      queryInterface,
      'student_class_sections_history',
      'study_batch_id',
      'fk_scsh_study_batch_id',
      'batch',
      'batch_id',
      'SET NULL',
    );

    if (!(await hasIndex(queryInterface, 'student_class_sections_history', 'idx_scsh_study_batch_student_term'))) {
      await queryInterface.addIndex(
        'student_class_sections_history',
        ['study_batch_id', 'student_id', 'current_term'],
        { name: 'idx_scsh_study_batch_student_term' },
      );
    }

    // 3. student_result_item.examination_session_id
    const resultItemDesc = await queryInterface.describeTable('student_result_item');
    if (!resultItemDesc.examination_session_id) {
      await queryInterface.addColumn('student_result_item', 'examination_session_id', {
        type: Sequelize.BIGINT,
        allowNull: true,
        after: 'assessment_plan_component_id',
      });
    }

    await addForeignKeyIfMissing(
      queryInterface,
      'student_result_item',
      'examination_session_id',
      'fk_sri_examination_session_id',
      'examination_session',
      'examination_session_id',
      'SET NULL',
    );

    if (!(await hasIndex(queryInterface, 'student_result_item', 'idx_sri_student_map_comp_session'))) {
      await queryInterface.addIndex(
        'student_result_item',
        [
          'student_id',
          'curriculum_subject_term_mapping_id',
          'assessment_plan_component_id',
          'examination_session_id',
        ],
        { name: 'idx_sri_student_map_comp_session' },
      );
    }
  },

  async down(queryInterface) {
    if (await hasIndex(queryInterface, 'student_result_item', 'idx_sri_student_map_comp_session')) {
      await queryInterface.removeIndex('student_result_item', 'idx_sri_student_map_comp_session');
    }
    await dropForeignKeyIfExists(
      queryInterface,
      'student_result_item',
      'fk_sri_examination_session_id',
    );
    const resultItemDesc = await queryInterface.describeTable('student_result_item');
    if (resultItemDesc.examination_session_id) {
      await queryInterface.removeColumn('student_result_item', 'examination_session_id');
    }

    if (await hasIndex(queryInterface, 'student_class_sections_history', 'idx_scsh_study_batch_student_term')) {
      await queryInterface.removeIndex('student_class_sections_history', 'idx_scsh_study_batch_student_term');
    }
    await dropForeignKeyIfExists(
      queryInterface,
      'student_class_sections_history',
      'fk_scsh_study_batch_id',
    );
    const historyDesc = await queryInterface.describeTable('student_class_sections_history');
    if (historyDesc.study_batch_id) {
      await queryInterface.removeColumn('student_class_sections_history', 'study_batch_id');
    }

    if (await hasIndex(queryInterface, 'students', 'idx_students_study_batch_id')) {
      await queryInterface.removeIndex('students', 'idx_students_study_batch_id');
    }
    await dropForeignKeyIfExists(queryInterface, 'students', 'fk_students_study_batch_id');
    const studentsDesc = await queryInterface.describeTable('students');
    if (studentsDesc.study_batch_id) {
      await queryInterface.removeColumn('students', 'study_batch_id');
    }
  },
};
