import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";

export async function createFeeTypeCategory(data, options = {}) {  return scoped(model.feeTypeCategoryModel).create(data, { transaction: options.transaction });
}

export async function findFeeTypeCategories(options = {}) {
  const { transaction } = options;
  return scoped(model.feeTypeCategoryModel).findAll({
    attributes: { exclude: ["createdAt", "updatedAt"] },
    order: [["feeTypeCategoryId", "ASC"]],
    transaction,
  });
}

export const findFeeTypeCategoriesByInstitute = findFeeTypeCategories;

export async function findFeeTypeCategoryById(feeTypeCategoryId, options = {}) {
  const { transaction } = options;
  return scoped(model.feeTypeCategoryModel).findOne({
    attributes: { exclude: ["createdAt", "updatedAt"] },
    where: { feeTypeCategoryId },
    transaction,
  });
}

export async function countCatalogRowsForCategory(feeTypeCategoryId, options = {}) {
  const { transaction } = options;
  const category = await scoped(model.feeTypeCategoryModel).findOne({
    attributes: ["feeTypeCategoryId"],
    where: { feeTypeCategoryId },
    transaction,
  });
  if (!category) {
    return 0;
  }

  return scoped(model.feeTypeCatalogModel).count({
    where: { feeTypeCategoryId },
    transaction,
  });
}

export async function updateFeeTypeCategory(feeTypeCategoryId, payload, options = {}) {
  const { transaction } = options;
  const [affected] = await scoped(model.feeTypeCategoryModel).update(payload, {
    where: { feeTypeCategoryId },
    transaction,
    individualHooks: true,
  });
  return affected;
}

export async function deleteFeeTypeCategory(feeTypeCategoryId, options = {}) {
  const { transaction } = options;
  const deleted = await scoped(model.feeTypeCategoryModel).destroy({
    where: { feeTypeCategoryId },
    transaction,
    individualHooks: true,
  });
  return deleted > 0;
}

export const DEFAULT_FEE_TYPE_CATEGORIES = [
  {
    name: "Tuition Fee",
    description: "Fee for core academic instruction, lectures, and credit hours",
  },
  {
    name: "Laboratory Fee",
    description: "Fee for laboratory consumables, practical sessions, workshops, and lab facilities",
  },
  {
    name: "Examination Fee",
    description: "Fee for term assessments, semester examination, and grade cards",
  },
  {
    name: "Library Fee",
    description: "Fee for library access, learning resources, and academic digital databases",
  },
  {
    name: "Admission & Registration Fee",
    description: "One-time fee for admission processing, enrollment, and verification",
  },
  {
    name: "Caution Deposit",
    description: "Refundable security deposit for institutional and campus property",
  },
  {
    name: "Development & Infrastructure Fee",
    description: "Fee for campus development, classroom infrastructure, and IT/LMS facilities",
  },
  {
    name: "Student Welfare & Activities Fee",
    description: "Fee for student societies, cultural events, clubs, sports, and health services",
  },
  {
    name: "Hostel & Accommodation Fee",
    description: "Fee for campus residential room rent, utilities, and hostel maintenance",
  },
  {
    name: "Transportation Fee",
    description: "Fee for student bus routes and campus transit facilities",
  },
];

/**
 * Idempotently seeds the 10 standard academic fee type categories for a university.
 * Queries the base model with explicit universityId so it works safely outside
 * an authenticated requestContext (e.g. during POST /user/setup).
 */
export async function createDefaultFeeTypeCategoriesForUniversity(universityId, transaction) {
  if (!universityId) return [];

  const existingRows = await model.feeTypeCategoryModel.findAll({
    where: { universityId },
    attributes: ["name"],
    transaction,
  });

  const existingNames = new Set(
    existingRows.map((row) => String(row.name).trim().toLowerCase())
  );

  const toCreate = [];
  for (const cat of DEFAULT_FEE_TYPE_CATEGORIES) {
    const key = cat.name.trim().toLowerCase();
    if (!existingNames.has(key)) {
      toCreate.push({
        name: cat.name,
        description: cat.description,
        universityId,
      });
      existingNames.add(key);
    }
  }

  if (toCreate.length > 0) {
    return model.feeTypeCategoryModel.bulkCreate(toCreate, { transaction });
  }

  return [];
}
