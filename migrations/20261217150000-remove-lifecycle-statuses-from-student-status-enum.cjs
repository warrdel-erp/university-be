'use strict';

/** Remove the 8 granular lifecycle exit statuses from students.student_status ENUM after migrating existing rows to 'deactive'. */

const REMOVED_STATUSES = [
  'Admission Cancelled',
  'Withdrawn',
  'Discontinued',
  'Transferred Out',
  'On Academic Break',
  'Suspended',
  'Terminated',
  'Deceased',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const quotedRemoved = REMOVED_STATUSES.map((s) => `'${s}'`).join(', ');
    await queryInterface.sequelize.query(
      `UPDATE students
       SET student_status = 'deactive'
       WHERE student_status IN (${quotedRemoved})`
    );

    await queryInterface.sequelize.query(`
      ALTER TABLE students
      MODIFY COLUMN student_status
      ENUM(
        'Cancel Student',
        'Left Student',
        'Long Absent',
        'Non Attendant',
        'active',
        'deactive',
        'transferred',
        'graduated',
        'under_deactive'
      ) NULL
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE students
      MODIFY COLUMN student_status
      ENUM(
        'Cancel Student',
        'Left Student',
        'Long Absent',
        'Non Attendant',
        'active',
        'deactive',
        'transferred',
        'graduated',
        'Admission Cancelled',
        'Withdrawn',
        'Discontinued',
        'Transferred Out',
        'On Academic Break',
        'Suspended',
        'Terminated',
        'Deceased',
        'under_deactive'
      ) NULL
    `);
  },
};
