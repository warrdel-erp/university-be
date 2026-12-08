'use strict';

const ASSET_CATEGORIES = [
  { name: 'Land & Buildings', code_prefix: 'LDB' },
  { name: 'Furniture & Fixtures', code_prefix: 'FURN' },
  { name: 'IT Assets', code_prefix: 'IT' },
  { name: 'Software & Licenses', code_prefix: 'SWL' },
  { name: 'Office Equipment', code_prefix: 'AV' },
  { name: 'Vehicles', code_prefix: 'VEH' },
  { name: 'Plant & Machinery', code_prefix: 'PLM' },
  { name: 'Electrical & Utility Equipment', code_prefix: 'ELE' },
  { name: 'Tools & Instruments', code_prefix: 'LIB' },
  { name: 'Security Equipment', code_prefix: 'SEC' },
  { name: 'Other Equipment', code_prefix: 'OTH' },
  { name: 'Intangible Assets', code_prefix: 'INT' },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [institutes] = await queryInterface.sequelize.query(
        'SELECT institute_id, university_id FROM institute',
        { transaction }
      );

      if (!institutes.length) return;

      const [existingRows] = await queryInterface.sequelize.query(
        'SELECT institute_id, name FROM asset_categories',
        { transaction }
      );

      const existingByInstitute = new Map();
      for (const row of existingRows) {
        if (!existingByInstitute.has(row.institute_id)) {
          existingByInstitute.set(row.institute_id, new Set());
        }
        existingByInstitute.get(row.institute_id).add(row.name);
      }

      const now = new Date();
      const toInsert = [];

      for (const { institute_id: instituteId, university_id: universityId } of institutes) {
        const existingNames = existingByInstitute.get(instituteId) ?? new Set();

        for (const cat of ASSET_CATEGORIES) {
          if (!existingNames.has(cat.name)) {
            toInsert.push({
              name: cat.name,
              code_prefix: cat.code_prefix,
              institute_id: instituteId,
              university_id: universityId ?? null,
              created_at: now,
              updated_at: now,
            });
          }
        }
      }

      if (toInsert.length) {
        await queryInterface.bulkInsert('asset_categories', toInsert, { transaction });
      }
    });
  },

  async down(queryInterface) {
    // Non-destructive down to prevent accidental data loss
  },
};
