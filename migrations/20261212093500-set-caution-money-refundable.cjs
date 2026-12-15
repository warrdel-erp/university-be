'use strict';

/**
 * Sets `refundable = 1` on legacy Caution Money / Security Deposit fee catalog items
 * whose `refundable` flag remained NULL with `ledger_type = 'Account Payable'`.
 */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `UPDATE fee_type_catalog
         SET refundable = 1,
             updated_at = NOW()
         WHERE refundable IS NULL
           AND ledger_type = 'Account Payable'
           AND (
             LOWER(name) LIKE '%caution%'
             OR LOWER(name) LIKE '%security deposit%'
           )`,
        { transaction }
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `UPDATE fee_type_catalog
         SET refundable = NULL,
             updated_at = NOW()
         WHERE refundable = 1
           AND ledger_type = 'Account Payable'
           AND (
             LOWER(name) LIKE '%caution%'
             OR LOWER(name) LIKE '%security deposit%'
           )`,
        { transaction }
      );
    });
  },
};
