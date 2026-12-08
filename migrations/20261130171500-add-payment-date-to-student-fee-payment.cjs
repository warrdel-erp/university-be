'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('student_fee_payment');
    if (!table.payment_date) {
      await queryInterface.addColumn('student_fee_payment', 'payment_date', {
        type: Sequelize.DATEONLY,
        allowNull: true,
        defaultValue: null,
        after: 'payment_method',
      });

      await queryInterface.sequelize.query(`
        UPDATE student_fee_payment
        SET payment_date = DATE(created_at)
        WHERE payment_date IS NULL
      `);
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('student_fee_payment');
    if (table.payment_date) {
      await queryInterface.removeColumn('student_fee_payment', 'payment_date');
    }
  },
};
