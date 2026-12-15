'use strict';

const BATCH_SIZE = 250;

/**
 * Ensures each system role exists for the university and grants any missing
 * default permissions from getSystemRoleSeeds() (including STATUS_CHANGE_REQUESTS_*
 * for CLIENT_ADMIN, LIBRARIAN, and ACCOUNTANT).
 */
async function syncMissingSystemRolePermissions(
  queryInterface,
  { universityId, spec, now, transaction }
) {
  let [rows] = await queryInterface.sequelize.query(
    `SELECT role_id, role, code, scope, status, deleted_at
     FROM role
     WHERE university_id = :universityId
       AND code = :code
     LIMIT 1`,
    {
      replacements: { universityId, code: spec.code },
      transaction,
    }
  );

  if (!rows.length) {
    [rows] = await queryInterface.sequelize.query(
      `SELECT role_id, role, code, scope, status, deleted_at
       FROM role
       WHERE university_id = :universityId
         AND code IS NULL
         AND UPPER(TRIM(role)) IN (:legacyNames)
       ORDER BY (deleted_at IS NULL) DESC, role_id ASC
       LIMIT 1`,
      {
        replacements: { universityId, legacyNames: spec.legacyNames },
        transaction,
      }
    );
  }

  let roleId;
  if (!rows.length) {
    await queryInterface.bulkInsert(
      'role',
      [
        {
          role: spec.roleName,
          code: spec.code,
          scope: spec.scope,
          status: spec.status,
          university_id: universityId,
          created_at: now,
          updated_at: now,
        },
      ],
      { transaction }
    );

    const [inserted] = await queryInterface.sequelize.query(
      `SELECT role_id
       FROM role
       WHERE university_id = :universityId
         AND code = :code
       LIMIT 1`,
      {
        replacements: { universityId, code: spec.code },
        transaction,
      }
    );
    roleId = inserted[0].role_id;
  } else {
    roleId = rows[0].role_id;
  }

  const [existingPermRows] = await queryInterface.sequelize.query(
    `SELECT permission
     FROM role_permissions
     WHERE role_id = :roleId`,
    {
      replacements: { roleId },
      transaction,
    }
  );

  const existingSet = new Set(existingPermRows.map((r) => r.permission));
  const toInsert = spec.permissions
    .filter((perm) => !existingSet.has(perm))
    .map((permission) => ({
      role_id: roleId,
      permission,
      created_at: now,
      updated_at: now,
    }));

  for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
    await queryInterface.bulkInsert(
      'role_permissions',
      toInsert.slice(i, i + BATCH_SIZE),
      { transaction }
    );
  }
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { getSystemRoleSeeds } = await import('../const/roles.js');
    const systemRoleSpecs = getSystemRoleSeeds();

    await queryInterface.sequelize.transaction(async (transaction) => {
      const [universities] = await queryInterface.sequelize.query(
        `SELECT university_id
         FROM university
         WHERE deleted_at IS NULL
         ORDER BY university_id ASC`,
        { transaction }
      );

      if (!universities.length) {
        return;
      }

      const now = new Date();

      for (const { university_id: universityId } of universities) {
        for (const spec of systemRoleSpecs) {
          await syncMissingSystemRolePermissions(queryInterface, {
            universityId,
            spec,
            now,
            transaction,
          });
        }
      }
    });
  },

  async down(queryInterface) {
    const permissionsToRemove = [
      'STATUS_CHANGE_REQUESTS',
      'STATUS_CHANGE_REQUESTS_SIDEBAR',
      'STATUS_CHANGE_REQUESTS_VIEW',
      'STATUS_CHANGE_REQUESTS_CREATE',
      'STATUS_CHANGE_REQUESTS_APPROVAL',
      'STATUS_CHANGE_REQUESTS_PENALTY_DECISION',
      'STATUS_CHANGE_REQUESTS_FINAL_DECISION',
    ];

    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `DELETE rp
         FROM role_permissions rp
         INNER JOIN role r ON r.role_id = rp.role_id
         WHERE r.code IN ('SYS_CLIENT_ADMIN', 'SYS_LIBRARIAN', 'SYS_ACCOUNTANT')
           AND rp.permission IN (:permissionsToRemove)`,
        {
          replacements: { permissionsToRemove },
          transaction,
        }
      );
    });
  },
};
