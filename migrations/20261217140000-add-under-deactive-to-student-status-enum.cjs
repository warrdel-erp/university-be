'use strict';

/** Extend students.student_status ENUM with intermediate 'under_deactive' workflow status. */

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const [rows] = await queryInterface.sequelize.query(
      `SELECT COLUMN_TYPE AS columnType
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'students'
         AND COLUMN_NAME = 'student_status'
       LIMIT 1`
    );

    const columnType = rows?.[0]?.columnType || '';
    if (!columnType.includes("'under_deactive'")) {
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
    }
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      `UPDATE students
       SET student_status = 'active'
       WHERE student_status = 'under_deactive'`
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
};
