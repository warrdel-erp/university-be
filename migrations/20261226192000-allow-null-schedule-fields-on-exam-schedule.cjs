'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('exam_schedule', 'exam_date', {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn('exam_schedule', 'exam_time', {
      type: Sequelize.TIME,
      allowNull: true,
    });
    await queryInterface.changeColumn('exam_schedule', 'duration', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.changeColumn('exam_schedule', 'examination_session_slot_id', {
      type: Sequelize.BIGINT,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('exam_schedule', 'exam_date', {
      type: Sequelize.DATEONLY,
      allowNull: false,
    });
    await queryInterface.changeColumn('exam_schedule', 'exam_time', {
      type: Sequelize.TIME,
      allowNull: false,
    });
    await queryInterface.changeColumn('exam_schedule', 'duration', {
      type: Sequelize.STRING,
      allowNull: false,
    });
    await queryInterface.changeColumn('exam_schedule', 'examination_session_slot_id', {
      type: Sequelize.BIGINT,
      allowNull: false,
    });
  },
};
