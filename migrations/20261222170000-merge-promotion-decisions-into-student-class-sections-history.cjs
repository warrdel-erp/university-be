'use strict';

const TABLE_NAME = 'student_class_sections_history';
const LEGACY_DECISIONS_TABLE = 'student_promotion_decisions';

async function tableExists(queryInterface, tableName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT TABLE_NAME AS tableName
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName`,
    { replacements: { tableName } },
  );
  return rows.length > 0;
}

async function hasConstraint(queryInterface, tableName, constraintName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT CONSTRAINT_NAME AS constraintName
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName
       AND CONSTRAINT_NAME = :constraintName`,
    { replacements: { tableName, constraintName } },
  );
  return rows.length > 0;
}

async function hasIndex(queryInterface, tableName, indexName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT INDEX_NAME AS indexName
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName
       AND INDEX_NAME = :indexName`,
    { replacements: { tableName, indexName } },
  );
  return rows.length > 0;
}

async function addForeignKeyIfMissing(
  queryInterface,
  tableName,
  columnName,
  constraintName,
  refTable,
  refColumn,
  onDelete = 'SET NULL',
) {
  if (await hasConstraint(queryInterface, tableName, constraintName)) return;
  await queryInterface.sequelize.query(`
    ALTER TABLE \`${tableName}\`
    ADD CONSTRAINT \`${constraintName}\`
    FOREIGN KEY (\`${columnName}\`)
    REFERENCES \`${refTable}\` (\`${refColumn}\`)
    ON UPDATE CASCADE
    ON DELETE ${onDelete}
  `);
}

async function dropForeignKeyIfExists(queryInterface, tableName, constraintName) {
  if (!(await hasConstraint(queryInterface, tableName, constraintName))) return;
  await queryInterface.sequelize.query(
    `ALTER TABLE \`${tableName}\` DROP FOREIGN KEY \`${constraintName}\``,
  );
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Reconcile duplicate 'current' rows per student (keep the latest row matching students.class_section_term_id)
    await queryInterface.sequelize.query(`
      DELETE h
      FROM \`${TABLE_NAME}\` h
      INNER JOIN (
        SELECT h1.student_id,
               COALESCE(
                 MAX(CASE WHEN h1.class_section_term_id = s.class_section_term_id THEN h1.id END),
                 MAX(h1.id)
               ) AS keep_id
        FROM \`${TABLE_NAME}\` h1
        INNER JOIN students s ON s.student_id = h1.student_id
        WHERE h1.status = 'current'
        GROUP BY h1.student_id
        HAVING COUNT(*) > 1
      ) dup ON dup.student_id = h.student_id
      INNER JOIN (
        SELECT student_id, class_section_term_id
        FROM \`${TABLE_NAME}\`
        WHERE status IN ('passed', 'failed')
        GROUP BY student_id, class_section_term_id
      ) closed
        ON closed.student_id = h.student_id
       AND (
         closed.class_section_term_id = h.class_section_term_id
         OR (closed.class_section_term_id IS NULL AND h.class_section_term_id IS NULL)
       )
      WHERE h.status = 'current'
        AND h.id <> dup.keep_id
    `);

    await queryInterface.sequelize.query(`
      UPDATE \`${TABLE_NAME}\` h
      INNER JOIN (
        SELECT h1.student_id,
               COALESCE(
                 MAX(CASE WHEN h1.class_section_term_id = s.class_section_term_id THEN h1.id END),
                 MAX(h1.id)
               ) AS keep_id
        FROM \`${TABLE_NAME}\` h1
        INNER JOIN students s ON s.student_id = h1.student_id
        WHERE h1.status = 'current'
        GROUP BY h1.student_id
        HAVING COUNT(*) > 1
      ) dup ON dup.student_id = h.student_id
      SET h.status = 'passed'
      WHERE h.status = 'current'
        AND h.id <> dup.keep_id
    `);

    // 2. Backfill missing 'current' history rows for active students who have a section term assigned
    await queryInterface.sequelize.query(`
      INSERT INTO \`${TABLE_NAME}\` (
        class_sections_id,
        class_section_term_id,
        student_id,
        status,
        created_by,
        created_at,
        updated_at
      )
      SELECT
        cst.class_sections_id,
        s.class_section_term_id,
        s.student_id,
        'current',
        s.created_by,
        NOW(),
        NOW()
      FROM students s
      INNER JOIN class_section_term cst ON cst.class_section_term_id = s.class_section_term_id
      LEFT JOIN \`${TABLE_NAME}\` h ON h.student_id = s.student_id AND h.status = 'current'
      WHERE s.deleted_at IS NULL
        AND s.class_section_term_id IS NOT NULL
        AND h.id IS NULL
    `);

    // 3. Add tenant, context, and promotion decision columns (nullable first for safe backfill)
    const tableDesc = await queryInterface.describeTable(TABLE_NAME);

    const columnsToAdd = [
      ['university_id', { type: Sequelize.INTEGER, allowNull: true }],
      ['institute_id', { type: Sequelize.INTEGER, allowNull: true }],
      ['campus_id', { type: Sequelize.INTEGER, allowNull: true }],
      ['batch_id', { type: Sequelize.INTEGER, allowNull: true }],
      ['current_term', { type: Sequelize.INTEGER, allowNull: true }],
      ['target_term', { type: Sequelize.INTEGER, allowNull: true }],
      ['target_class_section_term_id', { type: Sequelize.INTEGER, allowNull: true }],
      [
        'decision_status',
        { type: Sequelize.ENUM('PROPOSED', 'CONFIRMED', 'CANCELLED'), allowNull: true, defaultValue: null },
      ],
      [
        'decision_action',
        {
          type: Sequelize.ENUM(
            'PROMOTE',
            'RETAIN',
            'DEFER',
            'CONDITIONAL_PROMOTION',
            'COMPLETE_PROGRAMME',
            'KEEP_PENDING',
            'SCHEDULED',
          ),
          allowNull: true,
          defaultValue: null,
        },
      ],
      ['is_overridden', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false }],
      ['decision_reason', { type: Sequelize.STRING(500), allowNull: true }],
      ['reassessment_event', { type: Sequelize.STRING(255), allowNull: true }],
      ['remarks', { type: Sequelize.TEXT, allowNull: true }],
      ['effective_date', { type: Sequelize.DATEONLY, allowNull: true }],
      ['confirmed_at', { type: Sequelize.DATE, allowNull: true }],
      ['confirmed_by', { type: Sequelize.INTEGER, allowNull: true }],
      ['updated_by', { type: Sequelize.INTEGER, allowNull: true }],
    ];

    for (const [colName, colDef] of columnsToAdd) {
      if (!tableDesc[colName]) {
        await queryInterface.addColumn(TABLE_NAME, colName, colDef);
      }
    }

    // 4. Backfill university_id, institute_id, campus_id, batch_id, and current_term
    await queryInterface.sequelize.query(`
      UPDATE \`${TABLE_NAME}\` h
      INNER JOIN students s ON s.student_id = h.student_id
      LEFT JOIN class_section_term cst ON cst.class_section_term_id = h.class_section_term_id
      LEFT JOIN class_sections cs ON cs.class_sections_id = COALESCE(cst.class_sections_id, h.class_sections_id)
      SET
        h.university_id = COALESCE(h.university_id, s.university_id),
        h.institute_id = COALESCE(h.institute_id, s.institute_id),
        h.campus_id = COALESCE(h.campus_id, s.campus_id),
        h.batch_id = COALESCE(h.batch_id, s.batch_id, cs.batch_id),
        h.current_term = COALESCE(h.current_term, cst.term)
    `);

    // 5. If legacy student_promotion_decisions table exists in this DB, merge its rows and drop it
    if (await tableExists(queryInterface, LEGACY_DECISIONS_TABLE)) {
      await queryInterface.sequelize.query(`
        UPDATE \`${TABLE_NAME}\` h
        INNER JOIN (
          SELECT student_id, current_term, MAX(id) AS target_id
          FROM \`${TABLE_NAME}\`
          WHERE current_term IS NOT NULL
          GROUP BY student_id, current_term
        ) latest ON latest.target_id = h.id
        INNER JOIN \`${LEGACY_DECISIONS_TABLE}\` d
          ON d.student_id = latest.student_id
         AND d.current_term = latest.current_term
         AND d.decision_status <> 'CANCELLED'
        SET
          h.batch_id = COALESCE(h.batch_id, d.batch_id),
          h.target_term = d.target_term,
          h.target_class_section_term_id = d.target_class_section_term_id,
          h.decision_status = d.decision_status,
          h.decision_action = d.decision_action,
          h.is_overridden = d.is_overridden,
          h.decision_reason = d.decision_reason,
          h.reassessment_event = d.reassessment_event,
          h.remarks = d.remarks,
          h.effective_date = d.effective_date,
          h.confirmed_at = d.confirmed_at,
          h.confirmed_by = d.confirmed_by,
          h.updated_by = COALESCE(d.updated_by, d.created_by)
      `);

      await queryInterface.dropTable(LEGACY_DECISIONS_TABLE);
    }

    // 6. Enforce NOT NULL on university_id and institute_id once verified backfill has 0 NULLs
    const [[nullCounts]] = await queryInterface.sequelize.query(`
      SELECT
        SUM(university_id IS NULL) AS nullUniv,
        SUM(institute_id IS NULL) AS nullInst
      FROM \`${TABLE_NAME}\`
    `);

    if (Number(nullCounts?.nullUniv || 0) === 0) {
      await queryInterface.changeColumn(TABLE_NAME, 'university_id', {
        type: Sequelize.INTEGER,
        allowNull: false,
      });
    }
    if (Number(nullCounts?.nullInst || 0) === 0) {
      await queryInterface.changeColumn(TABLE_NAME, 'institute_id', {
        type: Sequelize.INTEGER,
        allowNull: false,
      });
    }

    // 7. Add Foreign Keys & Indexes (skip class_sections_id FK to preserve historical deleted-session rows)
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'university_id',
      'fk_scsh_university_id',
      'university',
      'university_id',
      'CASCADE',
    );
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'institute_id',
      'fk_scsh_institute_id',
      'institute',
      'institute_id',
      'CASCADE',
    );
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'campus_id',
      'fk_scsh_campus_id',
      'campus',
      'campus_id',
      'SET NULL',
    );
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'batch_id',
      'fk_scsh_batch_id',
      'batch',
      'batch_id',
      'SET NULL',
    );
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'target_class_section_term_id',
      'fk_scsh_target_cst_id',
      'class_section_term',
      'class_section_term_id',
      'SET NULL',
    );
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'confirmed_by',
      'fk_scsh_confirmed_by',
      'users',
      'user_id',
      'SET NULL',
    );
    await addForeignKeyIfMissing(
      queryInterface,
      TABLE_NAME,
      'updated_by',
      'fk_scsh_updated_by',
      'users',
      'user_id',
      'SET NULL',
    );

    if (!(await hasIndex(queryInterface, TABLE_NAME, 'idx_scsh_batch_student_term'))) {
      await queryInterface.addIndex(TABLE_NAME, ['batch_id', 'student_id', 'current_term'], {
        name: 'idx_scsh_batch_student_term',
      });
    }

    // 8. Enforce at most one 'current' row per student via MySQL virtual generated column
    const updatedDesc = await queryInterface.describeTable(TABLE_NAME);
    if (!updatedDesc.active_student_id) {
      await queryInterface.sequelize.query(`
        ALTER TABLE \`${TABLE_NAME}\`
        ADD COLUMN \`active_student_id\` INT GENERATED ALWAYS AS (
          CASE WHEN \`status\` = 'current' THEN \`student_id\` ELSE NULL END
        ) VIRTUAL
      `);
    }

    if (!(await hasIndex(queryInterface, TABLE_NAME, 'uq_scsh_active_student'))) {
      await queryInterface.sequelize.query(`
        ALTER TABLE \`${TABLE_NAME}\`
        ADD UNIQUE INDEX \`uq_scsh_active_student\` (\`active_student_id\`)
      `);
    }
  },

  async down(queryInterface) {
    if (await hasIndex(queryInterface, TABLE_NAME, 'uq_scsh_active_student')) {
      await queryInterface.removeIndex(TABLE_NAME, 'uq_scsh_active_student');
    }

    const tableDesc = await queryInterface.describeTable(TABLE_NAME);
    if (tableDesc.active_student_id) {
      await queryInterface.removeColumn(TABLE_NAME, 'active_student_id');
    }

    if (await hasIndex(queryInterface, TABLE_NAME, 'idx_scsh_batch_student_term')) {
      await queryInterface.removeIndex(TABLE_NAME, 'idx_scsh_batch_student_term');
    }

    const fks = [
      'fk_scsh_university_id',
      'fk_scsh_institute_id',
      'fk_scsh_campus_id',
      'fk_scsh_batch_id',
      'fk_scsh_target_cst_id',
      'fk_scsh_confirmed_by',
      'fk_scsh_updated_by',
    ];
    for (const fkName of fks) {
      await dropForeignKeyIfExists(queryInterface, TABLE_NAME, fkName);
    }

    const cols = [
      'updated_by',
      'confirmed_by',
      'confirmed_at',
      'effective_date',
      'remarks',
      'reassessment_event',
      'decision_reason',
      'is_overridden',
      'decision_action',
      'decision_status',
      'target_class_section_term_id',
      'target_term',
      'current_term',
      'batch_id',
      'campus_id',
      'institute_id',
      'university_id',
    ];
    for (const colName of cols) {
      if (tableDesc[colName]) {
        await queryInterface.removeColumn(TABLE_NAME, colName);
      }
    }
  },
};
