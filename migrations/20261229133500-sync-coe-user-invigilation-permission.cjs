'use strict';

const BATCH_SIZE = 250;
const COE_PERMISSIONS = ['USER_INVIGILATION'];
const COE_ROLE = {
  code: 'SYS_COE',
  name: 'COE',
};

/**
 * Ensures the university's SYS_COE role exists and holds USER_INVIGILATION
 * idempotently without disturbing other existing role permissions.
 */
async function syncCoeUserInvigilation(
  queryInterface,
  { universityId, coeSpec, now, transaction }
) {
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
        code: COE_ROLE.code,
        roleName: COE_ROLE.name,
      },
      transaction,
    }
  );

  let roleId;
  let permissionsToEnsure = COE_PERMISSIONS;

  if (!roles.length) {
    if (!coeSpec) return;

    await queryInterface.bulkInsert(
      'role',
      [
        {
          role: coeSpec.roleName,
          code: coeSpec.code,
          scope: coeSpec.scope,
          status: coeSpec.status,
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
        replacements: { universityId, code: COE_ROLE.code },
        transaction,
      }
    );

    if (!inserted.length) return;
    roleId = inserted[0].role_id;
    permissionsToEnsure = coeSpec.permissions;
  } else {
    roleId = roles[0].role_id;
  }

  const [existingRows] = await queryInterface.sequelize.query(
    `SELECT permission
     FROM role_permissions
     WHERE role_id = :roleId
       AND permission IN (:permissions)`,
    {
      replacements: { roleId, permissions: permissionsToEnsure },
      transaction,
    }
  );

  const existing = new Set(existingRows.map((r) => r.permission));
  const missing = permissionsToEnsure
    .filter((p) => !existing.has(p))
    .map((permission) => ({
      role_id: roleId,
      permission,
      created_at: now,
      updated_at: now,
    }));

  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    await queryInterface.bulkInsert(
      'role_permissions',
      missing.slice(i, i + BATCH_SIZE),
      { transaction }
    );
  }
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { getSystemRoleSeeds } = await import('../const/roles.js');
    const coeSpec = getSystemRoleSeeds().find(
      (spec) => spec.code === COE_ROLE.code
    );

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
        await syncCoeUserInvigilation(queryInterface, {
          universityId,
          coeSpec,
          now,
          transaction,
        });
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `DELETE rp
         FROM role_permissions rp
         INNER JOIN role r ON r.role_id = rp.role_id
         WHERE (r.code = :code OR (r.code IS NULL AND UPPER(TRIM(r.role)) = :roleName))
           AND rp.permission IN (:permissions)`,
        {
          replacements: {
            code: COE_ROLE.code,
            roleName: COE_ROLE.name,
            permissions: COE_PERMISSIONS,
          },
          transaction,
        }
      );
    });
  },
};
