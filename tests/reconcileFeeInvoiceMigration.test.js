import { createRequire } from "node:module";
import { jest } from "@jest/globals";

const require = createRequire(import.meta.url);
const migration = require("../migrations/20261222140000-reconcile-fee-invoice-policy-term-scope.cjs");

function buildMockQueryInterface({
  invoices = [],
  invoiceItems = [],
  paymentSums = [],
  mappedPolicies = [],
  policyBatches = [],
  policyComponents = [],
} = {}) {
  const updates = [];

  const query = jest.fn(async (sql, options = {}) => {
    const normalized = String(sql).replace(/\s+/g, " ").trim();

    if (normalized.includes("FROM information_schema.tables")) {
      return [
        "student_fee_invoice",
        "student_fee_invoice_items",
        "fee_plan_item",
        "billing_schedule_items",
        "students",
        "batch",
        "session",
        "fee_policy",
        "fee_policy_students",
        "fee_policy_batches",
        "fee_policy_components",
        "payment_item",
        "student_fee_payment",
      ].map((tableName) => ({ tableName }));
    }

    if (normalized.includes("FROM student_fee_invoice sfi")) {
      return invoices;
    }

    if (normalized.includes("FROM student_fee_invoice_items")) {
      return invoiceItems;
    }

    if (normalized.includes("FROM payment_item pi")) {
      return paymentSums;
    }

    if (normalized.includes("FROM fee_policy_students fps")) {
      return mappedPolicies;
    }

    if (normalized.includes("FROM fee_policy_batches")) {
      return policyBatches;
    }

    if (normalized.includes("FROM fee_policy_components")) {
      return policyComponents;
    }

    if (normalized.startsWith("UPDATE student_fee_invoice")) {
      updates.push(options.replacements);
      return [1];
    }

    return [];
  });

  const describeTable = jest.fn(async (table) => {
    if (table === "student_fee_invoice") {
      return {
        student_fee_invoice_id: {},
        base_amount: {},
        discount_amount: {},
        total: {},
        paid_amount: {},
        is_demand: {},
        billing_schedule_item_id: {},
      };
    }
    if (table === "fee_plan_item") {
      return { fee_plan_item_id: {}, year: {}, term: {} };
    }
    if (table === "fee_policy_batches") {
      return { fee_policy_batch_id: {}, course_id: {}, batch_id: {}, year: {}, term: {} };
    }
    if (table === "fee_policy_students") {
      return { fee_policy_student_id: {}, effect: {} };
    }
    return {};
  });

  const queryInterface = {
    describeTable,
    sequelize: {
      QueryTypes: { SELECT: "SELECT" },
      transaction: jest.fn(async (fn) => fn({ id: "tx-1" })),
      query,
    },
  };

  return { queryInterface, updates };
}

describe("Migration 20261222140000-reconcile-fee-invoice-policy-term-scope", () => {
  test("removes EVEN-semester scholarship discount from ODD-semester invoices while preserving EVEN-semester invoices", async () => {
    const { queryInterface, updates } = buildMockQueryInterface({
      invoices: [
        // 1. ODD semester unpaid invoice wrongly discounted by EVEN policy
        {
          student_fee_invoice_id: 1001,
          student_id: 201,
          fee_plan_item_id: 82,
          base_amount: "50000.00",
          discount_amount: "10000.00",
          total: "40000.00",
          paid_amount: "0.00",
          payment_status: "unpaid",
          fpi_batch_id: 41,
          fpi_year: 1,
          fpi_term: 1,
          fpi_name: "Semester 1 Fee",
          bsi_name: "Semester 1",
          student_course_id: 10,
          student_batch_id: 41,
          batch_course_id: 10,
        },
        // 2. ODD semester invoice where student already paid the wrongly-reduced amount (40k -> becomes partial on 50k)
        {
          student_fee_invoice_id: 1002,
          student_id: 202,
          fee_plan_item_id: 82,
          base_amount: "50000.00",
          discount_amount: "10000.00",
          total: "40000.00",
          paid_amount: "40000.00",
          payment_status: "paid",
          fpi_batch_id: 41,
          fpi_year: 1,
          fpi_term: null,
          fpi_name: "Annual Fee",
          bsi_name: "Semester I",
          student_course_id: 10,
          student_batch_id: 41,
          batch_course_id: 10,
        },
        // 3. EVEN semester invoice legitimately discounted -> must NOT be updated
        {
          student_fee_invoice_id: 1003,
          student_id: 201,
          fee_plan_item_id: 83,
          base_amount: "50000.00",
          discount_amount: "10000.00",
          total: "40000.00",
          paid_amount: "0.00",
          payment_status: "unpaid",
          fpi_batch_id: 41,
          fpi_year: 1,
          fpi_term: 2,
          fpi_name: "Semester 2 Fee",
          bsi_name: "Semester 2",
          student_course_id: 10,
          student_batch_id: 41,
          batch_course_id: 10,
        },
      ],
      invoiceItems: [
        { student_fee_invoice_id: 1001, fee_type_catalog_id: 3, amount: "50000.00" },
        { student_fee_invoice_id: 1002, fee_type_catalog_id: 3, amount: "50000.00" },
        { student_fee_invoice_id: 1003, fee_type_catalog_id: 3, amount: "50000.00" },
      ],
      paymentSums: [
        { student_fee_invoice_id: 1002, paid_sum: "40000.00" },
      ],
      mappedPolicies: [
        {
          student_id: 201,
          resolved_effect: "reduce_fee",
          fee_policy_id: 55,
          applies_to: "all_components",
          effect: "reduce_fee",
          calculation_type: "percentage",
          percentage_rate: "20.00",
          fixed_amount: null,
          max_cap_amount: null,
        },
        {
          student_id: 202,
          resolved_effect: "reduce_fee",
          fee_policy_id: 55,
          applies_to: "all_components",
          effect: "reduce_fee",
          calculation_type: "percentage",
          percentage_rate: "20.00",
          fixed_amount: null,
          max_cap_amount: null,
        },
      ],
      policyBatches: [
        { fee_policy_id: 55, course_id: 10, batch_id: null, year: 1, term: 2 },
        { fee_policy_id: 55, course_id: 10, batch_id: null, year: 2, term: 4 },
      ],
      policyComponents: [],
    });

    await migration.up(queryInterface);

    expect(updates).toEqual([
      {
        invoiceId: 1001,
        baseAmount: 50000,
        discountAmount: 0,
        total: 50000,
        paymentStatus: "unpaid",
      },
      {
        invoiceId: 1002,
        baseAmount: 50000,
        discountAmount: 0,
        total: 50000,
        paymentStatus: "partial",
      },
    ]);
  });

  test("handles selected_components and max_cap_amount cleanly and exits early when no candidate invoices exist", async () => {
    const { queryInterface: emptyQi, updates: emptyUpdates } = buildMockQueryInterface({
      invoices: [],
    });
    await migration.up(emptyQi);
    expect(emptyUpdates).toEqual([]);

    const { queryInterface, updates } = buildMockQueryInterface({
      invoices: [
        {
          student_fee_invoice_id: 2001,
          student_id: 301,
          fee_plan_item_id: 90,
          base_amount: "0.00",
          discount_amount: "12000.00",
          total: "48000.00",
          paid_amount: "0.00",
          payment_status: "unpaid",
          fpi_batch_id: 41,
          fpi_year: 1,
          fpi_term: 1,
          fpi_name: "Semester 1 Fee",
          bsi_name: "Semester 1",
          student_course_id: 10,
          student_batch_id: 41,
          batch_course_id: 10,
        },
      ],
      invoiceItems: [
        { student_fee_invoice_id: 2001, fee_type_catalog_id: 3, amount: "50000.00" },
        { student_fee_invoice_id: 2001, fee_type_catalog_id: 4, amount: "10000.00" },
      ],
      mappedPolicies: [
        {
          student_id: 301,
          resolved_effect: "reduce_fee",
          fee_policy_id: 56,
          applies_to: "selected_components",
          effect: "reduce_fee",
          calculation_type: "percentage",
          percentage_rate: "20.00",
          fixed_amount: null,
          max_cap_amount: "8000.00",
        },
      ],
      policyBatches: [
        { fee_policy_id: 56, course_id: 10, batch_id: null, year: 1, term: 1 },
      ],
      policyComponents: [
        { fee_policy_id: 56, fee_type_catalog_id: 3 },
      ],
    });

    await migration.up(queryInterface);

    expect(updates).toEqual([
      {
        invoiceId: 2001,
        baseAmount: 60000,
        discountAmount: 8000,
        total: 52000,
        paymentStatus: "unpaid",
      },
    ]);
  });
});
