import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from "sequelize";
import studentDeactiveRequestModel from "./studentDeactiveRequestModel.js";
import studentDeactiveRequestApprovalModel from "./studentDeactiveRequestApprovalModel.js";
import universityModel from "./universityModel.js";
import instituteModel from "./instituteModel.js";
import campusModel from "./campusModel.js";
import studentModel from "./studentModel.js";
import feePolicyModel from "./feePolicyModel.js";
import studentFeeInvoiceModel from "./studentFeeInvoiceModel.js";
import users from "./userModel.js";
import {
  FINANCE_EXECUTION_STATUSES,
  FINANCE_SETTLEMENT_OUTCOMES,
} from "../constant.js";

/**
 * Stores Fees & Finance 5-step clearance progress, net settlement totals, and refund/payment execution.
 */
const studentDeactiveFinanceSettlementModel = sequelize.define(
  "student_deactive_finance_settlements",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      field: "id",
    },
    studentDeactiveRequestId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      field: "student_deactive_request_id",
      references: { model: studentDeactiveRequestModel, key: "id" },
    },
    approvalId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      field: "approval_id",
      references: { model: studentDeactiveRequestApprovalModel, key: "id" },
    },
    universityId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "university_id",
      references: { model: universityModel, key: "university_id" },
    },
    instituteId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "institute_id",
      references: { model: instituteModel, key: "institute_id" },
    },
    campusId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "campus_id",
      references: { model: campusModel, key: "campus_id" },
    },
    studentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "student_id",
      references: { model: studentModel, key: "student_id" },
    },
    workflowStage: {
      type: DataTypes.TINYINT,
      allowNull: false,
      defaultValue: 0,
      field: "workflow_stage",
    },
    maxStage: {
      type: DataTypes.TINYINT,
      allowNull: false,
      defaultValue: 0,
      field: "max_stage",
    },
    reviewStarted: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "review_started",
    },
    invoicesReconciled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "invoices_reconciled",
    },
    releaseDeposit: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      field: "release_deposit",
    },
    futureBillingReviewed: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "future_billing_reviewed",
    },
    finalDemandCollected: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "final_demand_collected",
    },
    finalDemandInvoiceId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      unique: true,
      field: "final_demand_invoice_id",
      references: {
        model: studentFeeInvoiceModel,
        key: "student_fee_invoice_id",
      },
    },
    feePolicyId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "fee_policy_id",
      references: { model: feePolicyModel, key: "fee_policy_id" },
    },
    postedInvoicesTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "posted_invoices_total",
    },
    paymentsReceivedTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "payments_received_total",
    },
    feeAdjustmentsTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "fee_adjustments_total",
    },
    approvedPenaltiesTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "approved_penalties_total",
    },
    revisedLiabilityTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "revised_liability_total",
    },
    refundableDepositHeld: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "refundable_deposit_held",
    },
    depositReleasedAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "deposit_released_amount",
    },
    depositOffsetAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "deposit_offset_amount",
    },
    settlementOutcome: {
      type: DataTypes.ENUM(...FINANCE_SETTLEMENT_OUTCOMES),
      allowNull: false,
      defaultValue: "NIL",
      field: "settlement_outcome",
    },
    netAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: "net_amount",
    },
    executionStatus: {
      type: DataTypes.ENUM(...FINANCE_EXECUTION_STATUSES),
      allowNull: false,
      defaultValue: "PROVISIONAL",
      field: "execution_status",
    },
    paymentReference: {
      type: DataTypes.STRING(150),
      allowNull: true,
      field: "payment_reference",
    },
    refundVoucherNo: {
      type: DataTypes.STRING(100),
      allowNull: true,
      unique: true,
      field: "refund_voucher_no",
    },
    refundPaymentDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      field: "refund_payment_date",
    },
    submittedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "submitted_by",
      references: { model: users, key: "user_id" },
    },
    submittedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "submitted_at",
    },
    refundRecordedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "refund_recorded_by",
      references: { model: users, key: "user_id" },
    },
    refundRecordedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "refund_recorded_at",
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "created_by",
      references: { model: users, key: "user_id" },
    },
    updatedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "updated_by",
      references: { model: users, key: "user_id" },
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
    deletedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "deleted_at",
    },
  },
  {
    tableName: "student_deactive_finance_settlements",
    timestamps: true,
    paranoid: true,
    indexes: [
      {
        name: "uq_sdfs_univ_payment_ref",
        unique: true,
        fields: ["university_id", "payment_reference"],
      },
      {
        name: "idx_sdfs_scope_exec",
        fields: ["university_id", "institute_id", "execution_status"],
      },
    ],
  }
);

studentDeactiveFinanceSettlementModel.scopeConfig = {
  university: true,
  institute: true,
  academicYear: false,
};

export default studentDeactiveFinanceSettlementModel;
