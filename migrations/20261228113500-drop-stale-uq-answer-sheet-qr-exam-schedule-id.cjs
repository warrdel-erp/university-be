'use strict';

const TABLE_NAME = 'answer_sheet_qr';
const OLD_UNIQUE_INDEX = 'uq_answer_sheet_qr_exam_schedule_id';
const FK_SUPPORT_INDEX = 'idx_answer_sheet_qr_exam_schedule_id';
const COMPOSITE_UNIQUE_INDEX = 'uq_answer_sheet_qr_student_exam';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const indexes = await queryInterface.showIndex(TABLE_NAME);
    const indexNames = new Set(indexes.map((idx) => idx.name));

    // Ensure a non-unique index backs the exam_schedule_id FK before dropping the old unique index.
    if (!indexNames.has(FK_SUPPORT_INDEX)) {
      await queryInterface.addIndex(TABLE_NAME, ['exam_schedule_id'], {
        name: FK_SUPPORT_INDEX,
      });
    }

    if (indexNames.has(OLD_UNIQUE_INDEX)) {
      await queryInterface.removeIndex(TABLE_NAME, OLD_UNIQUE_INDEX);
    }

    if (!indexNames.has(COMPOSITE_UNIQUE_INDEX)) {
      await queryInterface.addIndex(TABLE_NAME, ['student_id', 'exam_schedule_id'], {
        name: COMPOSITE_UNIQUE_INDEX,
        unique: true,
      });
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex(TABLE_NAME);
    const indexNames = new Set(indexes.map((idx) => idx.name));

    if (!indexNames.has(OLD_UNIQUE_INDEX)) {
      await queryInterface.addIndex(TABLE_NAME, ['exam_schedule_id'], {
        name: OLD_UNIQUE_INDEX,
        unique: true,
      });
    }

    if (indexNames.has(FK_SUPPORT_INDEX)) {
      await queryInterface.removeIndex(TABLE_NAME, FK_SUPPORT_INDEX);
    }
  },
};
