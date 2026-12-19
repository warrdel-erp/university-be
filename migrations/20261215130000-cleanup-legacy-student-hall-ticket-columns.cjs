'use strict';

const TABLE_NAME = 'student_hall_ticket';
const LEGACY_COLUMNS = ['exam_setup_type_term_id', 'session_id'];
const TARGET_UNIQUE_INDEX = 'uq_student_hall_ticket_exam_session_student';
const TARGET_UNIQUE_COLUMNS = ['examination_session_id', 'student_id'];

async function tableExists(queryInterface, tableName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT TABLE_NAME AS tableName
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName`,
    { replacements: { tableName } }
  );
  return rows.length > 0;
}

async function getForeignKeys(queryInterface, tableName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT DISTINCT
       CONSTRAINT_NAME AS constraintName,
       COLUMN_NAME AS columnName
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName
       AND REFERENCED_TABLE_NAME IS NOT NULL`,
    { replacements: { tableName } }
  );
  return rows;
}

async function getIndexMap(queryInterface, tableName) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT
       INDEX_NAME AS indexName,
       COLUMN_NAME AS columnName,
       NON_UNIQUE AS nonUnique
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = :tableName
       AND INDEX_NAME <> 'PRIMARY'
     ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    { replacements: { tableName } }
  );

  const indexMap = new Map();
  for (const row of rows) {
    if (!indexMap.has(row.indexName)) {
      indexMap.set(row.indexName, {
        columns: [],
        nonUnique: Number(row.nonUnique),
      });
    }
    indexMap.get(row.indexName).columns.push(row.columnName);
  }
  return indexMap;
}

function columnsMatch(actual, expected) {
  return (
    actual.length === expected.length &&
    actual.every((col, idx) => col === expected[idx])
  );
}

/**
 * Drops foreign keys referencing legacy columns first so MariaDB/MySQL
 * does not block dropping legacy indexes or columns.
 */
async function dropLegacyForeignKeys(queryInterface, tableName) {
  const allFks = await getForeignKeys(queryInterface, tableName);
  const legacySet = new Set(LEGACY_COLUMNS);

  for (const fk of allFks) {
    if (!legacySet.has(fk.columnName)) continue;
    await queryInterface.sequelize.query(
      `ALTER TABLE \`${tableName}\` DROP FOREIGN KEY \`${fk.constraintName}\``
    );
  }
}

/**
 * Ensures any remaining non-legacy FK column keeps a supporting index
 * before we drop a composite legacy index that starts with that column.
 */
async function ensureSupportingIndexIfNeeded(
  queryInterface,
  tableName,
  leadingColumn,
  indexNameBeingDropped,
  indexMap,
  remainingFkColumns
) {
  if (LEGACY_COLUMNS.includes(leadingColumn) || !remainingFkColumns.has(leadingColumn)) {
    return;
  }

  for (const [otherName, meta] of indexMap.entries()) {
    if (otherName === indexNameBeingDropped) continue;
    const isLegacyIndex = meta.columns.some((col) => LEGACY_COLUMNS.includes(col));
    if (!isLegacyIndex && meta.columns[0] === leadingColumn) {
      return;
    }
  }

  const newIndexName = `${tableName}_${leadingColumn}_idx`;
  await queryInterface.addIndex(tableName, [leadingColumn], {
    name: newIndexName,
  });
  indexMap.set(newIndexName, {
    columns: [leadingColumn],
    nonUnique: 1,
  });
}

async function dropLegacyIndexes(queryInterface, tableName) {
  const indexMap = await getIndexMap(queryInterface, tableName);
  const remainingFks = await getForeignKeys(queryInterface, tableName);
  const remainingFkColumns = new Set(remainingFks.map((fk) => fk.columnName));

  for (const [indexName, meta] of indexMap.entries()) {
    const referencesLegacyColumn = meta.columns.some((col) =>
      LEGACY_COLUMNS.includes(col)
    );
    if (!referencesLegacyColumn) continue;

    await ensureSupportingIndexIfNeeded(
      queryInterface,
      tableName,
      meta.columns[0],
      indexName,
      indexMap,
      remainingFkColumns
    );

    await queryInterface.sequelize.query(
      `ALTER TABLE \`${tableName}\` DROP INDEX \`${indexName}\``
    );
  }
}

async function dropLegacyColumns(queryInterface, tableName, tableDescription) {
  const columnsToDrop = LEGACY_COLUMNS.filter((col) => Boolean(tableDescription[col]));
  if (columnsToDrop.length === 0) return;

  const dropClauses = columnsToDrop.map((col) => `DROP COLUMN \`${col}\``).join(', ');
  await queryInterface.sequelize.query(
    `ALTER TABLE \`${tableName}\` ${dropClauses}`
  );
}

async function hasTargetUniqueIndex(queryInterface, tableName) {
  const indexMap = await getIndexMap(queryInterface, tableName);
  const targetMeta = indexMap.get(TARGET_UNIQUE_INDEX);
  if (targetMeta && targetMeta.nonUnique === 0 && columnsMatch(targetMeta.columns, TARGET_UNIQUE_COLUMNS)) {
    return true;
  }

  for (const meta of indexMap.values()) {
    if (meta.nonUnique === 0 && columnsMatch(meta.columns, TARGET_UNIQUE_COLUMNS)) {
      return true;
    }
  }
  return false;
}

async function assertNoDuplicateTargetKeys(queryInterface, tableName, tableDescription) {
  if (!tableDescription.examination_session_id || !tableDescription.student_id) {
    return;
  }
  if (await hasTargetUniqueIndex(queryInterface, tableName)) {
    return;
  }

  const [duplicates] = await queryInterface.sequelize.query(
    `SELECT
       examination_session_id AS examinationSessionId,
       student_id AS studentId,
       COUNT(*) AS cnt
     FROM \`${tableName}\`
     GROUP BY examination_session_id, student_id
     HAVING cnt > 1
     LIMIT 1`
  );

  if (duplicates.length > 0) {
    const dup = duplicates[0];
    throw new Error(
      `Cannot create unique index ${TARGET_UNIQUE_INDEX}: duplicate rows found for examination_session_id=${dup.examinationSessionId}, student_id=${dup.studentId}`
    );
  }
}

async function ensureTargetUniqueIndex(queryInterface, tableName, tableDescription) {
  if (!tableDescription.examination_session_id || !tableDescription.student_id) {
    return;
  }
  if (await hasTargetUniqueIndex(queryInterface, tableName)) {
    return;
  }

  await queryInterface.addIndex(tableName, TARGET_UNIQUE_COLUMNS, {
    unique: true,
    name: TARGET_UNIQUE_INDEX,
  });
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    if (!(await tableExists(queryInterface, TABLE_NAME))) {
      return;
    }

    // Fail before any DDL (since MySQL/MariaDB ALTER TABLE auto-commits) if duplicates exist.
    const tableDescription = await queryInterface.describeTable(TABLE_NAME);
    await assertNoDuplicateTargetKeys(queryInterface, TABLE_NAME, tableDescription);

    await dropLegacyForeignKeys(queryInterface, TABLE_NAME);
    await dropLegacyIndexes(queryInterface, TABLE_NAME);
    await dropLegacyColumns(queryInterface, TABLE_NAME, tableDescription);
    await ensureTargetUniqueIndex(queryInterface, TABLE_NAME, tableDescription);
  },

  async down() {
    // Legacy columns (exam_setup_type_term_id, session_id) and deprecated
    // exam_setup_type_term references are intentionally not restored.
  },
};
