'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('question_paper', 'status', {
      type: Sequelize.ENUM('Pending', 'Approved', 'Rejected', 'Draft'),
      allowNull: false,
      defaultValue: 'Pending',
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('question_paper', 'status', {
      type: Sequelize.ENUM('Pending', 'Approved', 'Rejected'),
      allowNull: false,
      defaultValue: 'Pending',
    });
  },
};

