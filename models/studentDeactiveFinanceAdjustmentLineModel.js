import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import studentDeactiveFinanceSettlementModel from "./studentDeactiveFinanceSettlementModel.js";
import studentDeactiveRequestModel from "./studentDeactiveRequestModel.js";
import studentFeeInvoiceModel from "./studentFeeInvoiceModel.js";
import studentFeeInvoiceItemsModel from "./studentFeeInvoiceItemsModel.js";
import feeTypeCatalogModel from "./feeTypeCatalogModel.js";
import feePolicyModel from "./feePolicyModel.js";

/**
 * Stores frozen invoice/component-level fee policy adjustment snapshots for a settlement.
 */
const studentDeactiveFinanceAdjustmentLineModel = sequelize.define(
  "student_deactive_finance_adjustment_lines",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: "id",
    },
    financeSettlementId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "finance_settlement_id",
      references: {
        model: studentDeactiveFinanceSettlementModel,
        key: "id",
      },
    },
    studentDeactiveRequestId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_deactive_request_id",
      references: { model: studentDeactiveRequestModel, key: "id" },
    },
    studentFeeInvoiceId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_fee_invoice_id",
      references: {
        model: studentFeeInvoiceModel,
        key: "student_fee_invoice_id",
      },
    },
    studentFeeInvoiceItemId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "student_fee_invoice_item_id",
      references: {
        model: studentFeeInvoiceItemsModel,
        key: "student_fee_invoice_items_id",
      },
    },
    feeTypeCatalogId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "fee_type_catalog_id",
      references: {
        model: feeTypeCatalogModel,
        key: "fee_type_catalog_id",
      },
    },
    feePolicyId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "fee_policy_id",
      references: { model: feePolicyModel, key: "fee_policy_id" },
    },
    componentName: {
      type: DataTypes.STRING(150),
      allowNull: false,
      field: "component_name",
    },
    termLabel: {
      type: DataTypes.STRING(100),
      allowNull: true,
      field: "term_label",
    },
    isEligible: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "is_eligible",
    },
    originalAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "original_amount",
    },
    policyRuleLabel: {
      type: DataTypes.STRING(150),
      allowNull: true,
      field: "policy_rule_label",
    },
    adjustmentRate: {
      type: DataTypes.DECIMAL(7, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "adjustment_rate",
    },
    adjustmentAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "adjustment_amount",
    },
    revisedAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "revised_amount",
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: sequelize.literal("CURRENT_TIMESTAMP"),
      field: "created_at",
    },
    updatedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: sequelize.literal("CURRENT_TIMESTAMP"),
      field: "updated_at",
    },
  },
  {
    tableName: "student_deactive_finance_adjustment_lines",
    timestamps: true,
    paranoid: false,
    indexes: [
      {
        name: "idx_sdfal_settlement",
        fields: ["finance_settlement_id"],
      },
      {
        name: "idx_sdfal_request_invoice",
        fields: ["student_deactive_request_id", "student_fee_invoice_id"],
      },
    ],
  }
);

studentDeactiveFinanceAdjustmentLineModel.scopeConfig = {
  university: false,
  institute: false,
  academicYear: false,
};

export default studentDeactiveFinanceAdjustmentLineModel;
