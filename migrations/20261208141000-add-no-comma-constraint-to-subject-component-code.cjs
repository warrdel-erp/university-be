'use strict';

const CONSTRAINT_NAME = 'chk_subject_component_code_no_comma';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT CONSTRAINT_NAME
         FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'subject_component'
           AND CONSTRAINT_NAME = :constraintName`,
        {
          replacements: { constraintName: CONSTRAINT_NAME },
          transaction,
        }
      );

      if (existing.length > 0) {
        return;
      }

      const [invalidRows] = await queryInterface.sequelize.query(
        `SELECT id, university_id, code
         FROM subject_component
         WHERE code LIKE '%,%'`,
        { transaction }
      );

      if (invalidRows.length > 0) {
        const details = invalidRows
          .map((row) => `id=${row.id} (university_id=${row.university_id}, code="${row.code}")`)
          .join(', ');
        throw new Error(
          `Cannot add ${CONSTRAINT_NAME}: existing subject_component rows contain commas: ${details}`
        );
      }

      await queryInterface.sequelize.query(
        `ALTER TABLE \`subject_component\`
         ADD CONSTRAINT \`${CONSTRAINT_NAME}\`
         CHECK (\`code\` NOT LIKE '%,%')`,
        { transaction }
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT CONSTRAINT_NAME
         FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'subject_component'
           AND CONSTRAINT_NAME = :constraintName`,
        {
          replacements: { constraintName: CONSTRAINT_NAME },
          transaction,
        }
      );

      if (existing.length === 0) {
        return;
      }

      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE \`subject_component\` DROP CHECK \`${CONSTRAINT_NAME}\``,
          { transaction }
        );
      } catch {
        await queryInterface.sequelize.query(
          `ALTER TABLE \`subject_component\` DROP CONSTRAINT \`${CONSTRAINT_NAME}\``,
          { transaction }
        );
      }
    });
  },
};
