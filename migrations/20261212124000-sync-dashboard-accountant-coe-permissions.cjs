'use strict';

const DASHBOARD_PERMISSIONS = [
  'DASHBOARD',
  'DASHBOARD_SIDEBAR',
  'DASHBOARD_EXPORT',
  'DASHBOARD_PRINT',
];

const TARGET_ROLES = [
  { code: 'SYS_ACCOUNTANT', name: 'ACCOUNTANT' },
  { code: 'SYS_COE', name: 'COE' },
];

/**
 * Finds the active university's role row matching the system code (or legacy name fallback)
 * and inserts any missing DASHBOARD_* permissions idempotently.
 */
async function syncDashboardForRole(queryInterface, { universityId, roleSpec, now, transaction }) {
  const [roles] = await queryInterface.sequelize.query(
    `SELECT role_id
     FROM role
     WHERE university_id = :universityId
       AND (
         code = :code
         OR (code IS NULL AND UPPER(TRIM(role)) = :roleName)
       )
     ORDER BY (code = :code) DESC, (deleted_at IS NULL) DESC, role_id ASC
     LIMIT 1`,
    {
      replacements: {
        universityId,
        code: roleSpec.code,
        roleName: roleSpec.name,
      },
      transaction,
    }
  );

  if (!roles.length) return;
  const roleId = roles[0].role_id;

  const [existingRows] = await queryInterface.sequelize.query(
    `SELECT permission
     FROM role_permissions
     WHERE role_id = :roleId
       AND permission IN (:permissions)`,
    {
      replacements: { roleId, permissions: DASHBOARD_PERMISSIONS },
      transaction,
    }
  );

  const existing = new Set(existingRows.map((r) => r.permission));
  const missing = DASHBOARD_PERMISSIONS.filter((p) => !existing.has(p)).map((permission) => ({
    role_id: roleId,
    permission,
    created_at: now,
    updated_at: now,
  }));

  if (missing.length) {
    await queryInterface.bulkInsert('role_permissions', missing, { transaction });
  }
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [universities] = await queryInterface.sequelize.query(
        `SELECT university_id
         FROM university
         WHERE deleted_at IS NULL
         ORDER BY university_id ASC`,
        { transaction }
      );

      if (!universities.length) return;
      const now = new Date();

      for (const { university_id: universityId } of universities) {
        for (const roleSpec of TARGET_ROLES) {
          await syncDashboardForRole(queryInterface, {
            universityId,
            roleSpec,
            now,
            transaction,
          });
        }
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `DELETE rp
         FROM role_permissions rp
         INNER JOIN role r ON r.role_id = rp.role_id
         WHERE r.code IN ('SYS_ACCOUNTANT', 'SYS_COE')
           AND rp.permission IN (:permissions)`,
        {
          replacements: { permissions: DASHBOARD_PERMISSIONS },
          transaction,
        }
      );
    });
  },
};
