'use strict';

const TABLE_NAME = 'student_result_item';
const OLD_UNIQUE_INDEX = 'unique_student_cstm_ap_component';
const NEW_UNIQUE_INDEX = 'unique_student_cstm_ap_comp_attempt';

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

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    if (!(await hasIndex(queryInterface, TABLE_NAME, NEW_UNIQUE_INDEX))) {
      await queryInterface.addIndex(
        TABLE_NAME,
        [
          'student_id',
          'curriculum_subject_term_mapping_id',
          'assessment_plan_component_id',
          'attempt',
        ],
        {
          name: NEW_UNIQUE_INDEX,
          unique: true,
        },
      );
    }

    if (await hasIndex(queryInterface, TABLE_NAME, OLD_UNIQUE_INDEX)) {
      await queryInterface.removeIndex(TABLE_NAME, OLD_UNIQUE_INDEX);
    }
  },

  async down(queryInterface) {
    if (!(await hasIndex(queryInterface, TABLE_NAME, OLD_UNIQUE_INDEX))) {
      await queryInterface.addIndex(
        TABLE_NAME,
        [
          'student_id',
          'curriculum_subject_term_mapping_id',
          'assessment_plan_component_id',
        ],
        {
          name: OLD_UNIQUE_INDEX,
          unique: true,
        },
      );
    }

    if (await hasIndex(queryInterface, TABLE_NAME, NEW_UNIQUE_INDEX)) {
      await queryInterface.removeIndex(TABLE_NAME, NEW_UNIQUE_INDEX);
    }
  },
};
