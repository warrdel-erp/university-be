'use strict';

/** Extend students.student_status ENUM with the 8 student lifecycle deactivation statuses. */

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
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
        'Deceased'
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
        'graduated'
      ) NULL
    `);
  },
};
