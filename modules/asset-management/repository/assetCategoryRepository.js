import * as model from "../../../models/index.js";
import { scoped } from "../../../utility/scoped.js";

const excludeTs = ["createdAt", "updatedAt"];

export async function createAssetCategory(data, options = {}) {
  return scoped(model.assetCategoryModel).create(data, { transaction: options.transaction });
}

export async function findAssetCategoryByNameForInstitute(name, options = {}) {
  return scoped(model.assetCategoryModel).findOne({
    attributes: ["assetCategoryId", "name", "codePrefix"],
    where: { name },
    transaction: options.transaction,
  });
}

export async function findAssetCategoriesByInstitute(options = {}) {
  return scoped(model.assetCategoryModel).findAll({
    attributes: { exclude: excludeTs },
    order: [["assetCategoryId", "ASC"]],
    transaction: options.transaction,
  });
}

export async function findAssetCategoryById(assetCategoryId, options = {}) {
  return scoped(model.assetCategoryModel).findOne({
    attributes: { exclude: excludeTs },
    where: { assetCategoryId },
    transaction: options.transaction,
  });
}

export async function countAssetsForCategory(assetCategoryId, options = {}) {
  return scoped(model.assetModel).count({
    where: { assetCategoryId },
    transaction: options.transaction,
  });
}

export async function updateAssetCategory(assetCategoryId, payload, options = {}) {
  const [affected] = await scoped(model.assetCategoryModel).update(payload, {
    where: { assetCategoryId },
    transaction: options.transaction,
  });
  return affected;
}

export async function deleteAssetCategory(assetCategoryId, options = {}) {
  const deleted = await scoped(model.assetCategoryModel).destroy({
    where: { assetCategoryId },
    transaction: options.transaction,
  });
  return deleted > 0;
}

export const DEFAULT_ASSET_CATEGORIES = [
  { name: "Land & Buildings", codePrefix: "LDB" },
  { name: "Furniture & Fixtures", codePrefix: "FURN" },
  { name: "IT Assets", codePrefix: "IT" },
  { name: "Software & Licenses", codePrefix: "SWL" },
  { name: "Office Equipment", codePrefix: "AV" },
  { name: "Vehicles", codePrefix: "VEH" },
  { name: "Plant & Machinery", codePrefix: "PLM" },
  { name: "Electrical & Utility Equipment", codePrefix: "ELE" },
  { name: "Tools & Instruments", codePrefix: "LIB" },
  { name: "Security Equipment", codePrefix: "SEC" },
  { name: "Other Equipment", codePrefix: "OTH" },
  { name: "Intangible Assets", codePrefix: "INT" },
];

export async function createDefaultAssetCategoriesForInstitute(
  { instituteId, universityId },
  transaction
) {
  if (!instituteId) return [];

  const existingRows = await model.assetCategoryModel.findAll({
    where: { instituteId },
    attributes: ["name"],
    transaction,
  });

  const existingNames = new Set(existingRows.map((r) => r.name));

  const toCreate = [];
  for (const cat of DEFAULT_ASSET_CATEGORIES) {
    if (!existingNames.has(cat.name)) {
      toCreate.push({
        name: cat.name,
        codePrefix: cat.codePrefix,
        instituteId,
        universityId: universityId ?? null,
      });
    }
  }

  if (toCreate.length > 0) {
    return model.assetCategoryModel.bulkCreate(toCreate, { transaction });
  }

  return [];
}

