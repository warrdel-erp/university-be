'use strict';

const BATCH_SIZE = 250;

/**
 * Ensures a system role exists for the university, is active/published
 * with the expected scope and code, and has its role_permissions synced.
 */
async function ensureSystemRoleAndSyncPermissions(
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

  // Fallback: promote legacy role row for this university if code was still NULL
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
    const existing = rows[0];
    roleId = existing.role_id;

    const needsUpdate =
      existing.code !== spec.code ||
      existing.scope !== spec.scope ||
      existing.status !== spec.status ||
      existing.deleted_at !== null;

    if (needsUpdate) {
      await queryInterface.sequelize.query(
        `UPDATE role
         SET code = :code,
             scope = :scope,
             status = :status,
             deleted_at = NULL,
             updated_at = :now
         WHERE role_id = :roleId`,
        {
          replacements: {
            code: spec.code,
            scope: spec.scope,
            status: spec.status,
            now,
            roleId,
          },
          transaction,
        }
      );
    }
  }

  // Sync role_permissions: remove stale keys and insert missing keys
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
  const desiredSet = new Set(spec.permissions);

  const toDelete = [...existingSet].filter((perm) => !desiredSet.has(perm));
  if (toDelete.length > 0) {
    await queryInterface.sequelize.query(
      `DELETE FROM role_permissions
       WHERE role_id = :roleId
         AND permission IN (:toDelete)`,
      {
        replacements: { roleId, toDelete },
        transaction,
      }
    );
  }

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
          await ensureSystemRoleAndSyncPermissions(queryInterface, {
            universityId,
            spec,
            now,
            transaction,
          });
        }
      }
    });
  },

  async down() {
    // Non-destructive down to avoid deleting active system roles or breaking FKs
  },
};
