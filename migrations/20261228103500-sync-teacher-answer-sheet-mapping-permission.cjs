'use strict';

const BATCH_SIZE = 250;
const TEACHER_PERMISSIONS = ['ANSWER_SHEET_MAPPING'];
const TEACHER_ROLE = {
  code: 'SYS_TEACHER',
  name: 'TEACHER',
};

/**
 * Ensures the university's SYS_TEACHER role exists and holds ANSWER_SHEET_MAPPING
 * idempotently without disturbing other existing role permissions.
 */
async function syncTeacherAnswerSheetMapping(
  queryInterface,
  { universityId, teacherSpec, now, transaction }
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
        code: TEACHER_ROLE.code,
        roleName: TEACHER_ROLE.name,
      },
      transaction,
    }
  );

  let roleId;
  let permissionsToEnsure = TEACHER_PERMISSIONS;

  if (!roles.length) {
    if (!teacherSpec) return;

    await queryInterface.bulkInsert(
      'role',
      [
        {
          role: teacherSpec.roleName,
          code: teacherSpec.code,
          scope: teacherSpec.scope,
          status: teacherSpec.status,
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
        replacements: { universityId, code: TEACHER_ROLE.code },
        transaction,
      }
    );

    if (!inserted.length) return;
    roleId = inserted[0].role_id;
    permissionsToEnsure = teacherSpec.permissions;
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
    const teacherSpec = getSystemRoleSeeds().find(
      (spec) => spec.code === TEACHER_ROLE.code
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
        await syncTeacherAnswerSheetMapping(queryInterface, {
          universityId,
          teacherSpec,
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
            code: TEACHER_ROLE.code,
            roleName: TEACHER_ROLE.name,
            permissions: TEACHER_PERMISSIONS,
          },
          transaction,
        }
      );
    });
  },
};
