import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";

const B_DESIGN_STUDENTS = [
  {
    studentId: 201,
    firstName: "Ananya",
    lastName: "Verma",
    scholarNumber: "BDES-201",
    instituteId: 10,
    universityId: 1,
    batchId: 41,
    courseId: 10,
    sessionId: 5,
    studentStatus: "active",
    course: {
      courseId: 10,
      courseName: "B.Design",
      courseDuration: 4,
      termType: "semester",
    },
  },
];

const EVEN_SEM_SCHOLARSHIP_POLICY = {
  feePolicyId: 55,
  policyName: "B.Design Even Sem Scholarship 20%",
  description: "20% off for even semesters only",
  appliesTo: "all_components",
  effect: "reduce_fee",
  calculationType: "percentage",
  percentageRate: 20,
  fixedAmount: null,
  maxCapAmount: null,
  publishStatus: "published",
  isActive: true,
  policyBatches: [
    { feePolicyBatchId: 1, feePolicyId: 55, courseId: 10, batchId: null, year: 1, term: 2 },
    { feePolicyBatchId: 2, feePolicyId: 55, courseId: 10, batchId: null, year: 2, term: 4 },
    { feePolicyBatchId: 3, feePolicyId: 55, courseId: 10, batchId: null, year: 3, term: 6 },
    { feePolicyBatchId: 4, feePolicyId: 55, courseId: 10, batchId: null, year: 4, term: 8 },
  ],
  policyComponents: [],
  policySlabs: [],
};

const SCHEDULES = {
  13: {
    billingScheduleItemId: 13,
    feePlanItemId: 82,
    name: "Semester 1",
    plannedDate: "2026-07-15",
    dueDate: "2026-07-30",
    status: "pending",
    amount: 50000,
    subItems: [
      {
        billingScheduleSubItemId: 101,
        feePlanSubItemId: 501,
        amount: 50000,
        feePlanSubItem: {
          feePlanSubitemId: 501,
          feeTypeId: 3,
          isMainSubItem: true,
          feeTypeCatalog: {
            feeTypeCatalogId: 3,
            name: "Tuition Fee",
            refundable: false,
          },
        },
      },
    ],
    feePlanItem: {
      feePlanItemId: 82,
      batchId: 41,
      year: 1,
      term: 1,
      name: "Semester 1 Fee",
      createDate: "2026-07-15",
      publishStatus: "published",
      feePlanSubItems: [],
      batch: {
        batchId: 41,
        batch: 2026,
        sessionId: 5,
        status: "published",
        session: {
          sessionId: 5,
          courseId: 10,
          course: {
            courseId: 10,
            courseName: "B.Design",
            courseDuration: 4,
            termType: "semester",
          },
        },
      },
    },
    paymentTerms: [],
  },
  14: {
    billingScheduleItemId: 14,
    feePlanItemId: 83,
    name: "Semester 2",
    plannedDate: "2027-01-15",
    dueDate: "2027-01-30",
    status: "pending",
    amount: 50000,
    subItems: [
      {
        billingScheduleSubItemId: 102,
        feePlanSubItemId: 502,
        amount: 50000,
        feePlanSubItem: {
          feePlanSubitemId: 502,
          feeTypeId: 3,
          isMainSubItem: true,
          feeTypeCatalog: {
            feeTypeCatalogId: 3,
            name: "Tuition Fee",
            refundable: false,
          },
        },
      },
    ],
    feePlanItem: {
      feePlanItemId: 83,
      batchId: 41,
      year: 1,
      term: 2,
      name: "Semester 2 Fee",
      createDate: "2027-01-15",
      publishStatus: "published",
      feePlanSubItems: [],
      batch: {
        batchId: 41,
        batch: 2026,
        sessionId: 5,
        status: "published",
        session: {
          sessionId: 5,
          courseId: 10,
          course: {
            courseId: 10,
            courseName: "B.Design",
            courseDuration: 4,
            termType: "semester",
          },
        },
      },
    },
    paymentTerms: [],
  },
  15: {
    billingScheduleItemId: 15,
    feePlanItemId: 84,
    name: "Semester I",
    plannedDate: "2026-07-15",
    dueDate: "2026-07-30",
    status: "pending",
    amount: 50000,
    subItems: [
      {
        billingScheduleSubItemId: 103,
        feePlanSubItemId: 503,
        amount: 50000,
        feePlanSubItem: {
          feePlanSubitemId: 503,
          feeTypeId: 3,
          isMainSubItem: true,
          feeTypeCatalog: {
            feeTypeCatalogId: 3,
            name: "Tuition Fee",
            refundable: false,
          },
        },
      },
    ],
    feePlanItem: {
      feePlanItemId: 84,
      batchId: 41,
      year: 1,
      term: null,
      name: "Annual Fee Plan",
      createDate: "2026-07-15",
      publishStatus: "published",
      feePlanSubItems: [],
      batch: {
        batchId: 41,
        batch: 2026,
        sessionId: 5,
        status: "published",
        session: {
          sessionId: 5,
          courseId: 10,
          course: {
            courseId: 10,
            courseName: "B.Design",
            courseDuration: 4,
            termType: "semester",
          },
        },
      },
    },
    paymentTerms: [],
  },
};

let ACTIVE_STUDENT_POLICIES = [];
let EXISTING_INVOICES = [];
let CREATED_INVOICES = [];
let CREATED_INVOICE_ITEMS = [];
let nextInvoiceId = 900;

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_evt, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 1, universityId: 1, instituteId: 10 };
    next();
  },
}));

await jest.unstable_mockModule("../middleware/checkAccess.js", () => ({
  checkAccess: () => (_req, _res, next) => next(),
}));

await jest.unstable_mockModule("../utility/requestContext.js", () => ({
  requestContext: { getStore: () => ({ userId: 1, instituteId: 10, universityId: 1 }) },
  getTenantStore: () => ({ userId: 1, instituteId: 10, universityId: 1 }),
  getAcademicYearId: () => 1,
}));

await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(() => ({
      belongsTo: jest.fn(),
      hasMany: jest.fn(),
      hasOne: jest.fn(),
      belongsToMany: jest.fn(),
    })),
    transaction: jest.fn(async (fn) => fn({})),
    fn: jest.fn(),
    col: jest.fn(),
    literal: jest.fn(),
  },
}));

await jest.unstable_mockModule(
  "../modules/finance/repository/studentBillingBreakdownRepository.js",
  () => ({
    findBillingScheduleItemWithDetails: jest.fn(
      async (id) => SCHEDULES[Number(id)] || null
    ),
    findFeePlanItemWithSubItems: jest.fn(async (id) => {
      const match = Object.values(SCHEDULES).find(
        (s) => Number(s.feePlanItemId) === Number(id)
      );
      if (!match) return null;
      return {
        ...match.feePlanItem,
        billingScheduleItems: [match],
      };
    }),
    findStudentById: jest.fn(
      async (id) =>
        B_DESIGN_STUDENTS.find((s) => s.studentId === Number(id)) || null
    ),
    findBatchById: jest.fn(async () => SCHEDULES[13].feePlanItem.batch),
    findStudentsByBatch: jest.fn(async ({ batchId, studentId }) => {
      if (studentId) {
        return B_DESIGN_STUDENTS.filter((s) => s.studentId === Number(studentId));
      }
      return B_DESIGN_STUDENTS.filter((s) => s.batchId === Number(batchId));
    }),
    findFeePoliciesForStudents: jest.fn(async () => ACTIVE_STUDENT_POLICIES),
    findInvoicesForPlanAndStudents: jest.fn(async ({ feePlanItemId }) =>
      EXISTING_INVOICES.filter(
        (inv) => Number(inv.feePlanItemId) === Number(feePlanItemId)
      )
    ),
    updateBillingScheduleItemStatus: jest.fn(async () => [1]),
  })
);

await jest.unstable_mockModule(
  "../modules/finance/repository/studentFeeInvoiceRepository.js",
  () => ({
    findBillingScheduleItemWithDetails: jest.fn(
      async (id) => SCHEDULES[Number(id)] || null
    ),
    findBillingScheduleItemsByFeePlanItemId: jest.fn(async (id) =>
      Object.values(SCHEDULES).filter(
        (s) => Number(s.feePlanItemId) === Number(id)
      )
    ),
    findFeePlanItemById: jest.fn(async (id) => {
      const match = Object.values(SCHEDULES).find(
        (s) => Number(s.feePlanItemId) === Number(id)
      );
      return match ? match.feePlanItem : null;
    }),
    findStudentById: jest.fn(
      async (id) =>
        B_DESIGN_STUDENTS.find((s) => s.studentId === Number(id)) || null
    ),
    findStudentsByIds: jest.fn(async (ids) =>
      B_DESIGN_STUDENTS.filter((s) => ids.includes(s.studentId))
    ),
    findStudentsByBatchId: jest.fn(async (batchId) =>
      B_DESIGN_STUDENTS.filter((s) => s.batchId === Number(batchId))
    ),
    findExistingInvoiceStudentIdsByItem: jest.fn(async () => new Set()),
    findFeePlanSubItemsByFeePlanItemId: jest.fn(async () => []),
    createStudentFeeInvoice: jest.fn(async (data) => {
      const rec = { studentFeeInvoiceId: nextInvoiceId++, ...data };
      CREATED_INVOICES.push(rec);
      return rec;
    }),
    bulkCreateStudentFeeInvoiceItems: jest.fn(async (rows) => {
      CREATED_INVOICE_ITEMS.push(...rows);
      return rows;
    }),
    updateBillingScheduleItemStatus: jest.fn(async () => [1]),
    findStudentFeeInvoiceById: jest.fn(async (id) =>
      CREATED_INVOICES.find((i) => i.studentFeeInvoiceId === Number(id)) || null
    ),
  })
);

await jest.unstable_mockModule(
  "../modules/finance/repository/feePlanItemRepository.js",
  () => ({
    findFeePlanItemById: jest.fn(async () => SCHEDULES[13].feePlanItem),
    countStudentsByBatchIds: jest.fn(async () => new Map([[41, 1]])),
    countRaisedInvoicesForFeePlanItemIds: jest.fn(async () => 0),
    findFeePlanBatchesOverview: jest.fn(async () => []),
    countRaisedInvoicesByFeePlanItemIds: jest.fn(async () => new Map()),
    findStudentsByBatchId: jest.fn(async () => []),
    findRaisedInvoicesByFeePlanItemId: jest.fn(async () => []),
  })
);

await jest.unstable_mockModule(
  "../modules/finance/repository/feeTypeCatalogRepository.js",
  () => ({
    findFeeTypeCatalogsByIds: jest.fn(async () => []),
  })
);

await jest.unstable_mockModule(
  "../modules/academics/repository/acedmicYearRepository.js",
  () => ({
    getSingleacedmicYearDetails: jest.fn(async () => null),
  })
);

await jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
  resolveActiveAcademicYearContext: jest.fn(async () => ({
    academicYearId: 1,
    activeBatchYear: 2026,
    academicYear: { academicYearId: 1, yearTitle: "2026-27" },
  })),
}));

const { default: feePlanItemRoute } = await import(
  "../modules/finance/routes/feePlanItemRoute.js"
);
const { default: studentBillingBreakdownRoute } = await import(
  "../modules/finance/routes/studentBillingBreakdownRoute.js"
);
const { default: studentFeeInvoiceRoute } = await import(
  "../modules/finance/routes/studentFeeInvoiceRoute.js"
);
const {
  doesPolicyMatchScope,
  parseTermFromName,
} = await import(
  "../modules/finance/services/studentBillingBreakdownServices.js"
);

const app = express();
app.use(express.json());
app.use("/feePlanItem", feePlanItemRoute);
app.use("/studentBillingBreakdown", studentBillingBreakdownRoute);
app.use("/studentFeeInvoice", studentFeeInvoiceRoute);

describe("Billing Breakdown & Bulk Invoice Term Scope Filtering", () => {
  beforeEach(() => {
    ACTIVE_STUDENT_POLICIES = [
      {
        feePolicyStudentId: 1,
        studentId: 201,
        feePolicyId: 55,
        effect: "reduce_fee",
        policy: EVEN_SEM_SCHOLARSHIP_POLICY,
      },
    ];
    EXISTING_INVOICES = [];
    CREATED_INVOICES = [];
    CREATED_INVOICE_ITEMS = [];
    nextInvoiceId = 900;
  });

  test("does NOT apply EVEN-semester scholarship when viewing ODD semester in GET /feePlanItem/billingRuns/details", async () => {
    const res = await request(app)
      .get("/feePlanItem/billingRuns/details")
      .query({
        feePlanItemId: 82,
        batchId: 41,
        year: 1,
        billingScheduleItemId: 13,
      })
      .expect(200);

    const data = res.body.data;
    expect(data.batch.year).toBe(1);
    expect(data.batch.term).toBe(1);
    expect(data.summary.totalDiscounts).toBe(0);
    expect(data.summary.totalNetBillableAmount).toBe(50000);
    expect(data.treatmentsSummary).toEqual([]);
    expect(data.students).toHaveLength(1);
    expect(data.students[0].appliedTreatments.totalDiscount).toBe(0);
    expect(data.students[0].appliedTreatments.treatments).toEqual([]);
    expect(data.students[0].finalBillableAmount).toBe(50000);
  });

  test("DOES apply EVEN-semester scholarship when viewing EVEN semester in GET /feePlanItem/billingRuns/details", async () => {
    const res = await request(app)
      .get("/feePlanItem/billingRuns/details")
      .query({
        feePlanItemId: 83,
        batchId: 41,
        year: 1,
        billingScheduleItemId: 14,
      })
      .expect(200);

    const data = res.body.data;
    expect(data.batch.year).toBe(1);
    expect(data.batch.term).toBe(2);
    expect(data.summary.totalDiscounts).toBe(10000);
    expect(data.summary.totalNetBillableAmount).toBe(40000);
    expect(data.treatmentsSummary).toHaveLength(1);
    expect(data.students[0].appliedTreatments.totalDiscount).toBe(10000);
    expect(data.students[0].finalBillableAmount).toBe(40000);
  });

  test("POST /studentFeeInvoice (bulk raise) generates ODD semester invoice with 0 discount and EVEN semester invoice with 20% discount", async () => {
    await request(app)
      .post("/studentFeeInvoice")
      .send({ billingScheduleItemId: 13, batchId: 41 })
      .expect(201);

    await request(app)
      .post("/studentFeeInvoice")
      .send({ billingScheduleItemId: 14, batchId: 41 })
      .expect(201);

    expect(CREATED_INVOICES).toHaveLength(2);
    const oddInvoice = CREATED_INVOICES.find((inv) => inv.billingScheduleItemId === 13);
    const evenInvoice = CREATED_INVOICES.find((inv) => inv.billingScheduleItemId === 14);

    expect(oddInvoice.baseAmount).toBe(50000);
    expect(oddInvoice.discountAmount).toBe(0);
    expect(oddInvoice.total).toBe(50000);

    expect(evenInvoice.baseAmount).toBe(50000);
    expect(evenInvoice.discountAmount).toBe(10000);
    expect(evenInvoice.total).toBe(40000);
  });

  test("GET /studentBillingBreakdown (single student) enforces term scope", async () => {
    const oddRes = await request(app)
      .get("/studentBillingBreakdown")
      .query({ billingScheduleItemId: 13, studentId: 201 })
      .expect(200);

    expect(oddRes.body.data.appliedTreatments.treatments).toEqual([]);
    expect(oddRes.body.data.finalBillableAmount).toBe(50000);

    const evenRes = await request(app)
      .get("/studentBillingBreakdown")
      .query({ billingScheduleItemId: 14, studentId: 201 })
      .expect(200);

    expect(evenRes.body.data.appliedTreatments.treatments).toHaveLength(1);
    expect(evenRes.body.data.finalBillableAmount).toBe(40000);
  });

  test("falls back to schedule.name (e.g. Semester I) when feePlanItem.term is null", async () => {
    const res = await request(app)
      .get("/feePlanItem/billingRuns/details")
      .query({
        feePlanItemId: 84,
        batchId: 41,
        year: 1,
        billingScheduleItemId: 15,
      })
      .expect(200);

    expect(res.body.data.batch.term).toBe(1);
    expect(res.body.data.summary.totalDiscounts).toBe(0);
    expect(res.body.data.students[0].finalBillableAmount).toBe(50000);
  });

  test("scope helpers handle course mismatch, year-only policy, empty policyBatches, and missing target term", () => {
    expect(parseTermFromName("Semester 1")).toBe(1);
    expect(parseTermFromName("Sem-4 Fee")).toBe(4);
    expect(parseTermFromName("Semester II")).toBe(2);
    expect(parseTermFromName("Term Year 1")).toBeNull();

    // Course mismatch rejected
    expect(
      doesPolicyMatchScope(EVEN_SEM_SCHOLARSHIP_POLICY, {
        courseId: 99,
        batchId: 41,
        year: 1,
        term: 2,
      })
    ).toBe(false);

    // Unknown target term rejected when policy specifies term
    expect(
      doesPolicyMatchScope(EVEN_SEM_SCHOLARSHIP_POLICY, {
        courseId: 10,
        batchId: 41,
        year: 1,
        term: null,
      })
    ).toBe(false);

    // Year-level policy (term: null) matches both ODD and EVEN of Year 1 only
    const yearOnlyPolicy = {
      policyBatches: [{ courseId: 10, batchId: null, year: 1, term: null }],
    };
    expect(
      doesPolicyMatchScope(yearOnlyPolicy, { courseId: 10, batchId: 41, year: 1, term: 1 })
    ).toBe(true);
    expect(
      doesPolicyMatchScope(yearOnlyPolicy, { courseId: 10, batchId: 41, year: 1, term: 2 })
    ).toBe(true);
    expect(
      doesPolicyMatchScope(yearOnlyPolicy, { courseId: 10, batchId: 41, year: 2, term: 3 })
    ).toBe(false);

    // Individual student policy with no policyBatches applies to mapped student
    expect(
      doesPolicyMatchScope({ policyBatches: [] }, { courseId: 10, batchId: 41, year: 1, term: 1 })
    ).toBe(true);
  });

  test("filters existing invoice matching by billingScheduleItemId when multiple schedules share a feePlanItemId", async () => {
    EXISTING_INVOICES = [
      {
        studentFeeInvoiceId: 700,
        studentId: 201,
        feePlanItemId: 83,
        billingScheduleItemId: 999,
        paymentStatus: "paid",
        feeInvoiceItems: [],
      },
    ];

    const res = await request(app)
      .get("/feePlanItem/billingRuns/details")
      .query({
        feePlanItemId: 83,
        batchId: 41,
        year: 1,
        billingScheduleItemId: 14,
      })
      .expect(200);

    expect(res.body.data.students[0].isInvoiceRaised).toBe(false);
    expect(res.body.data.students[0].status).toBe("Ready");
  });

  test("resolves feePlanItem.term when queried by feePlanItemId without billingScheduleItemId, and accepts explicit term query param", async () => {
    const res = await request(app)
      .get("/feePlanItem/billingRuns/details")
      .query({
        feePlanItemId: 82,
        batchId: 41,
        year: 1,
      })
      .expect(200);

    expect(res.body.data.batch.term).toBe(1);
    expect(res.body.data.summary.totalDiscounts).toBe(0);
    expect(res.body.data.students[0].finalBillableAmount).toBe(50000);

    const evenBreakdown = await request(app)
      .get("/studentBillingBreakdown/details")
      .query({
        feePlanItemId: 83,
        batchId: 41,
        year: 1,
        term: 2,
      })
      .expect(200);

    expect(evenBreakdown.body.data.batch.term).toBe(2);
    expect(evenBreakdown.body.data.summary.totalDiscounts).toBe(10000);
    expect(evenBreakdown.body.data.students[0].finalBillableAmount).toBe(40000);
  });
});
