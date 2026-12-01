import * as model from "../../../models/index.js";

import { Op } from "sequelize";

import { scoped } from "../../../utility/scoped.js";

import { buildScope } from "../../../utility/scoped.js";

const excludeMeta = ["createdAt", "updatedAt", "deletedAt"];

const excludeTypeMeta = [...excludeMeta, "employee_code_master_id"];

function dedupeCategoriesByType(rows) {
  const byType = new Map();

  for (const row of rows) {
    const plain = row.get ? row.get({ plain: true }) : row;

    const key = String(plain.codeMasterType ?? "").toLowerCase();

    if (!key || byType.has(key)) {
      continue;
    }

    byType.set(key, row);
  }

  return [...byType.values()];
}

function dedupeCodesByValue(codes) {
  const byCode = new Map();

  for (const codeRow of codes) {
    const plain = codeRow.get ? codeRow.get({ plain: true }) : codeRow;

    const key = String(plain.code ?? "").toLowerCase();

    if (!key || byCode.has(key)) {
      continue;
    }

    byCode.set(key, plain);
  }

  return [...byCode.values()];
}

function groupScopedTypesByCategory(categories, codeTypeRows) {
  const codesByCategory = new Map();

  for (const row of codeTypeRows) {
    const plain = row.get ? row.get({ plain: true }) : row;

    const categoryId = plain.employeeCodeMasterId;

    if (!codesByCategory.has(categoryId)) {
      codesByCategory.set(categoryId, []);
    }

    codesByCategory.get(categoryId).push(plain);
  }

  return categories.map((cat) => {
    const plain = cat.get ? cat.get({ plain: true }) : cat;

    return {
      ...plain,

      codes: dedupeCodesByValue(
        codesByCategory.get(plain.employeeCodeMasterId) || [],
      ),
    };
  });
}

async function assertCodeValueUnique({
  employeeCodeMasterId,
  code,
  excludeTypeId,
}, options = {}) {
  const existing = await scoped(model.employeeCodeMasterType).findOne({
    where: {
      employeeCodeMasterId,

      code,

      ...(excludeTypeId && {
        employeeCodeMasterTypeId: { [Op.ne]: excludeTypeId },
      }),
    },

    attributes: ["employeeCodeMasterTypeId"],
    transaction: options.transaction,
  });

  if (existing) {
    const error = new Error(
      "Code value already exists for this category in the active institute",
    );

    error.statusCode = 400;

    throw error;
  }
}

export async function getCodeMasterById(employeeCodeMasterId, options = {}) {
  const master = await model.employeeCodeMaster.findOne({
    where: { employeeCodeMasterId },

    attributes: ["employeeCodeMasterId", "codeMasterType"],
    transaction: options.transaction,
  });

  if (!master) {
    const error = new Error("Code master category not found");

    error.statusCode = 404;

    throw error;
  }

  return master;
}

export async function getAllEmployeeType(options = {}) {
  try {
    const rows = await model.employeeCodeMaster.findAll({
      attributes: { exclude: excludeMeta },

      order: [
        ["codeMasterType", "ASC"],
        ["employeeCodeMasterId", "ASC"],
      ],
      transaction: options.transaction,
    });

    return dedupeCategoriesByType(rows);
  } catch (error) {
    console.error("Error in getting all employee type:", error);

    throw error;
  }
}

export async function addEmployeeCode(data, options = {}) {
  try {
    const { instituteId } = buildScope(model.employeeCodeMasterType);

    if (!instituteId) {
      const error = new Error(
        "Active institute is required to add code master value",
      );

      error.statusCode = 400;

      throw error;
    }

    await assertCodeValueUnique({
      employeeCodeMasterId: data.employeeCodeMasterId,

      code: data.code,
    }, options);

    return await scoped(model.employeeCodeMasterType).create(data, {
      transaction: options.transaction,
    });
  } catch (error) {
    console.error("Error in add employee code:", error);

    throw error;
  }
}

export async function getEmployeeCodesTypes(employeeCodeMasterId, key, search) {
  try {
    const trimmedSearch = search ? String(search).trim() : '';

    const categoryWhere = {
      ...(employeeCodeMasterId &&
        Number(employeeCodeMasterId) !== 0 && { employeeCodeMasterId: Number(employeeCodeMasterId) }),
      ...(key && { codeMasterType: key }),
    };

    const allCategories = await model.employeeCodeMaster.findAll({
      attributes: { exclude: excludeMeta },
      where: categoryWhere,
      order: [
        ["codeMasterType", "ASC"],
        ["employeeCodeMasterId", "ASC"],
      ],
    });

    const dedupedCategories = dedupeCategoriesByType(allCategories);
    if (!dedupedCategories.length) {
      return [];
    }

    const categoryIds = dedupedCategories.map((cat) => {
      const plain = cat.get ? cat.get({ plain: true }) : cat;
      return plain.employeeCodeMasterId;
    });

    if (!trimmedSearch) {
      const codeTypes = await scoped(model.employeeCodeMasterType).findAll({
        attributes: { exclude: excludeTypeMeta },
        where: { employeeCodeMasterId: { [Op.in]: categoryIds } },
        order: [
          ["employeeCodeMasterId", "ASC"],
          ["code", "ASC"],
        ],
      });
      return groupScopedTypesByCategory(dedupedCategories, codeTypes);
    }

    // Build search terms (handles singular / plural variations e.g. "Bachelors" & "Bachelor")
    const searchTerms = new Set([trimmedSearch]);
    if (trimmedSearch.endsWith('s') && trimmedSearch.length > 2) {
      searchTerms.add(trimmedSearch.slice(0, -1));
    }
    if (trimmedSearch.endsWith('es') && trimmedSearch.length > 3) {
      searchTerms.add(trimmedSearch.slice(0, -2));
    }

    const orConditions = [];
    for (const term of searchTerms) {
      const pattern = `%${term}%`;
      orConditions.push(
        { code: { [Op.like]: pattern } },
        { description: { [Op.like]: pattern } }
      );
    }

    // 1. Find categories whose codeMasterType matches search
    const matchedCategoryIds = new Set();
    for (const cat of dedupedCategories) {
      const typeName = (cat.codeMasterType || '').toLowerCase();
      for (const term of searchTerms) {
        if (typeName.includes(term.toLowerCase())) {
          matchedCategoryIds.add(cat.employeeCodeMasterId);
          break;
        }
      }
    }

    // 2. Also find categories that contain matching code types
    const matchingCodeTypeRows = await scoped(model.employeeCodeMasterType).findAll({
      attributes: ['employeeCodeMasterId'],
      where: {
        employeeCodeMasterId: { [Op.in]: categoryIds },
        [Op.or]: orConditions,
      },
    });
    for (const row of matchingCodeTypeRows) {
      matchedCategoryIds.add(row.employeeCodeMasterId);
    }

    if (matchedCategoryIds.size === 0) {
      return [];
    }

    const targetCategoryIds = Array.from(matchedCategoryIds);

    // 3. Fetch ALL code types under the matched category IDs
    const codeTypes = await scoped(model.employeeCodeMasterType).findAll({
      attributes: { exclude: excludeTypeMeta },
      where: {
        employeeCodeMasterId: { [Op.in]: targetCategoryIds },
      },
      order: [
        ["employeeCodeMasterId", "ASC"],
        ["code", "ASC"],
      ],
    });

    // 4. Return only the matched categories populated with all their code types
    const filteredCategories = dedupedCategories.filter((cat) =>
      matchedCategoryIds.has(cat.employeeCodeMasterId)
    );

    return groupScopedTypesByCategory(filteredCategories, codeTypes);
  } catch (error) {
    console.error(
      `Error in getting employee code and types for Id ${employeeCodeMasterId} or key ${key}:`,
      error
    );
    throw error;
  }
}

export async function updateCodeMasterType(employeeCodeMasterTypeId, info, options = {}) {
  try {
    const existing = await scoped(model.employeeCodeMasterType).findOne({
      attributes: ["employeeCodeMasterTypeId", "employeeCodeMasterId", "code"],

      where: { employeeCodeMasterTypeId },
      transaction: options.transaction,
    });

    if (!existing) {
      return false;
    }

    if (info.code != null && info.code !== existing.code) {
      await assertCodeValueUnique({
        employeeCodeMasterId: existing.employeeCodeMasterId,

        code: info.code,

        excludeTypeId: employeeCodeMasterTypeId,
      }, options);
    }

    await scoped(model.employeeCodeMasterType).update(info, {
      where: { employeeCodeMasterTypeId },
      individualHooks: true,
      transaction: options.transaction,
    });

    return true;
  } catch (error) {
    console.error(
      `Error updating code master type ${employeeCodeMasterTypeId}:`,
      error,
    );

    throw error;
  }
}

export async function deleteCodeMasterType(employeeCodeMasterTypeId, options = {}) {
  try {
    const existing = await scoped(model.employeeCodeMasterType).findOne({
      attributes: ["employeeCodeMasterTypeId"],

      where: { employeeCodeMasterTypeId },
      transaction: options.transaction,
    });

    if (!existing) {
      throw new Error("Code master type not found");
    }

    await scoped(model.employeeCodeMasterType).destroy({
      where: { employeeCodeMasterTypeId },

      individualHooks: true,
      transaction: options.transaction,
    });

    return { message: "employee Code Master Type deleted successfully" };
  } catch (error) {
    console.error("Error during soft delete:", error);

    throw error;
  }
}

export async function getEmployeeCodesTypesForStudentImport() {
  try {
    const categories = await model.employeeCodeMaster.findAll({
      attributes: ["employeeCodeMasterId", "codeMasterType"],

      order: [
        ["codeMasterType", "ASC"],
        ["employeeCodeMasterId", "ASC"],
      ],
    });

    const dedupedCategories = dedupeCategoriesByType(categories);

    if (!dedupedCategories.length) {
      return [];
    }

    const categoryIds = dedupedCategories.map((cat) => {
      const plain = cat.get ? cat.get({ plain: true }) : cat;

      return plain.employeeCodeMasterId;
    });

    const codeTypes = await scoped(model.employeeCodeMasterType).findAll({
      attributes: ["employeeCodeMasterTypeId", "code", "employeeCodeMasterId"],

      where: { employeeCodeMasterId: categoryIds },

      order: [
        ["employeeCodeMasterId", "ASC"],
        ["code", "ASC"],
      ],
    });

    return groupScopedTypesByCategory(dedupedCategories, codeTypes);
  } catch (error) {
    console.error(
      "Error in getting employee code and types in bul import :",
      error,
    );

    throw error;
  }
}
