import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import { Op } from "sequelize";
import {
  buildActiveStudentStatusWhere,
  formatInactiveStudentBlockMessage,
  isStudentStatusActive,
} from "../constant.js";

const STUDENTS = [
  {
    studentId: 101,
    firstName: "Aarav",
    lastName: "Shah",
    scholarNumber: "SCH-101",
    instituteId: 10,
    universityId: 1,
    batchId: 5,
    courseId: 1,
    sessionId: 2,
    studentStatus: "active",
    course: { courseId: 1, courseName: "B.Tech", courseDuration: 4, termType: "semester" },
  },
  {
    studentId: 102,
    firstName: "Meera",
    lastName: "Nair",
    scholarNumber: "SCH-102",
    instituteId: 10,
    universityId: 1,
    batchId: 5,
    courseId: 1,
    sessionId: 2,
    studentStatus: null,
    course: { courseId: 1, courseName: "B.Tech", courseDuration: 4, termType: "semester" },
  },
  {
    studentId: 103,
    firstName: "Diya",
    lastName: "Verma",
    scholarNumber: "SCH-103",
    instituteId: 10,
    universityId: 1,
    batchId: 5,
    courseId: 1,
    sessionId: 2,
    studentStatus: "under_deactive",
    course: { courseId: 1, courseName: "B.Tech", courseDuration: 4, termType: "semester" },
  },
  {
    studentId: 104,
    firstName: "Kabir",
    lastName: "Mehta",
    scholarNumber: "SCH-104",
    instituteId: 10,
    universityId: 1,
    batchId: 5,
    courseId: 1,
    sessionId: 2,
    studentStatus: "deactive",
    course: { courseId: 1, courseName: "B.Tech", courseDuration: 4, termType: "semester" },
  },
  {
    studentId: 105,
    firstName: "Rohan",
    lastName: "Kapoor",
    scholarNumber: "SCH-105",
    instituteId: 10,
    universityId: 1,
    batchId: 5,
    courseId: 1,
    sessionId: 2,
    studentStatus: "Left Student",
    course: { courseId: 1, courseName: "B.Tech", courseDuration: 4, termType: "semester" },
  },
];

let CREATED_INVOICES = [];
let CREATED_INVOICE_ITEMS = [];
let CREATED_POLICY_STUDENTS = [];
let EXISTING_INVOICE_ROWS = [];
let nextInvoiceId = 500;

const SCHEDULE_ITEM = {
  billingScheduleItemId: 77,
  feePlanItemId: 22,
  plannedDate: "2026-10-01",
  dueDate: "2026-10-15",
  status: "pending",
  amount: 25000,
  subItems: [
    {
      billingScheduleSubItemId: 1,
      feePlanSubItemId: 11,
      amount: 25000,
      feePlanSubItem: {
        feePlanSubitemId: 11,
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
    feePlanItemId: 22,
    batchId: 5,
    year: 1,
    name: "Semester 1 Fee",
    createDate: "2026-10-01",
    publishStatus: "published",
    feePlanSubItems: [],
    batch: {
      batchId: 5,
      batch: 2026,
      sessionId: 2,
      status: "published",
      session: {
        sessionId: 2,
        course: { courseId: 1, courseName: "B.Tech", courseDuration: 4, termType: "semester" },
      },
    },
  },
  paymentTerms: [],
};

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: async (_evt, fn) => fn({ transaction: { id: "mock-tx" } }),
}));

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 1, universityId: 1, instituteId: 10 };
    next();
  },
}));

await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    transaction: jest.fn(async (fn) => fn({})),
    fn: jest.fn(),
    col: jest.fn(),
    literal: jest.fn(),
  },
}));

await jest.unstable_mockModule(
  "../modules/finance/repository/studentFeeInvoiceRepository.js",
  () => ({
    findBillingScheduleItemWithDetails: jest.fn(async () => SCHEDULE_ITEM),
    findBillingScheduleItemsByFeePlanItemId: jest.fn(async () => [SCHEDULE_ITEM]),
    findFeePlanItemById: jest.fn(async () => SCHEDULE_ITEM.feePlanItem),
    findStudentById: jest.fn(async (id) =>
      STUDENTS.find((s) => s.studentId === Number(id)) || null
    ),
    findStudentsByIds: jest.fn(async (ids) =>
      STUDENTS.filter((s) => ids.includes(s.studentId))
    ),
    findStudentsByBatchId: jest.fn(async (batchId) =>
      STUDENTS.filter((s) => s.batchId === Number(batchId))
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
    findStudentFeeInvoiceById: jest.fn(async (id) => {
      const inv = CREATED_INVOICES.find((i) => i.studentFeeInvoiceId === Number(id));
      if (!inv) return null;
      return {
        ...inv,
        feeInvoiceItems: CREATED_INVOICE_ITEMS.filter(
          (li) => li.studentFeeInvoiceId === inv.studentFeeInvoiceId
        ).map((li) => ({ ...li, feeTypeCatalog: { name: "Tuition Fee" } })),
        studentFeeInvoiceStudent: STUDENTS.find((s) => s.studentId === inv.studentId),
      };
    }),
  }),
);

await jest.unstable_mockModule(
  "../modules/finance/repository/studentBillingBreakdownRepository.js",
  () => ({
    findBillingScheduleItemWithDetails: jest.fn(async () => SCHEDULE_ITEM),
    findFeePlanItemWithSubItems: jest.fn(async () => SCHEDULE_ITEM.feePlanItem),
    findStudentById: jest.fn(async (id) =>
      STUDENTS.find((s) => s.studentId === Number(id)) || null
    ),
    findBatchById: jest.fn(async () => SCHEDULE_ITEM.feePlanItem.batch),
    findStudentsByBatch: jest.fn(async ({ batchId, studentId }) => {
      if (studentId) {
        return STUDENTS.filter((s) => s.studentId === Number(studentId));
      }
      return STUDENTS.filter((s) => s.batchId === Number(batchId));
    }),
    findFeePoliciesForStudents: jest.fn(async () => []),
    findInvoicesForPlanAndStudents: jest.fn(async () => EXISTING_INVOICE_ROWS),
    updateBillingScheduleItemStatus: jest.fn(async () => [1]),
  }),
);

await jest.unstable_mockModule(
  "../modules/finance/repository/feePlanItemRepository.js",
  () => ({
    findFeePlanItemById: jest.fn(async () => SCHEDULE_ITEM.feePlanItem),
    countStudentsByBatchIds: jest.fn(async () => new Map([[5, 2]])),
    countRaisedInvoicesForFeePlanItemIds: jest.fn(async () => 0),
    findFeePlanBatchesOverview: jest.fn(async () => []),
    countRaisedInvoicesByFeePlanItemIds: jest.fn(async () => new Map()),
    findStudentsByBatchId: jest.fn(async () => []),
    findRaisedInvoicesByFeePlanItemId: jest.fn(async () => []),
  }),
);

await jest.unstable_mockModule(
  "../modules/finance/repository/feeTypeCatalogRepository.js",
  () => ({
    findFeeTypeCatalogsByIds: jest.fn(async (ids) =>
      ids.map((id) => ({ feeTypeCatalogId: id, name: "Library Fine" }))
    ),
  }),
);

await jest.unstable_mockModule(
  "../modules/academics/repository/acedmicYearRepository.js",
  () => ({
    getSingleacedmicYearDetails: jest.fn(async () => null),
  }),
);

await jest.unstable_mockModule("../utility/curriculumSubjectsByActiveYear.js", () => ({
  resolveActiveAcademicYearContext: jest.fn(async () => ({
    academicYearId: 1,
    activeBatchYear: 2026,
    academicYear: { academicYearId: 1, yearTitle: "2026-27" },
  })),
}));

await jest.unstable_mockModule(
  "../modules/finance/repository/feePolicyRepository.js",
  () => ({
    findFeePolicyByName: jest.fn(async () => null),
    createFeePolicy: jest.fn(async () => ({ feePolicyId: 90 })),
    findBatchesByIds: jest.fn(async () => []),
    findCoursesByIds: jest.fn(async () => []),
    findStudentsByIds: jest.fn(async (ids) =>
      STUDENTS.filter((s) => ids.includes(s.studentId))
    ),
    bulkCreateFeePolicyBatches: jest.fn(async () => []),
    bulkCreateFeePolicyComponents: jest.fn(async () => []),
    bulkCreateFeePolicySlabs: jest.fn(async () => []),
    bulkCreateFeePolicyStudents: jest.fn(async (rows) => {
      CREATED_POLICY_STUDENTS.push(...rows);
      return rows;
    }),
    updateFeePolicy: jest.fn(async () => [1]),
    findFeePolicyById: jest.fn(async () => ({
      get: () => ({ feePolicyId: 90, policyName: "Merit Waiver", effect: "reduce_fee" }),
    })),
    deleteFeePolicyStudents: jest.fn(async () => 0),
    countFeePolicyStudents: jest.fn(async () => 0),
  }),
);

const { default: studentFeeInvoiceRoute } = await import(
  "../modules/finance/routes/studentFeeInvoiceRoute.js"
);
const { getStudentBillingBreakdown } = await import(
  "../modules/finance/services/studentBillingBreakdownServices.js"
);
const { createFeePolicy, updateFeePolicy } = await import(
  "../modules/finance/services/feePolicyServices.js"
);

const app = express();
app.use(express.json());
app.use("/studentFeeInvoice", studentFeeInvoiceRoute);

describe("Option A: Block Invoice & Fee Policy Generation for under_deactive / deactive / inactive Students", () => {
  beforeEach(() => {
    CREATED_INVOICES = [];
    CREATED_INVOICE_ITEMS = [];
    CREATED_POLICY_STUDENTS = [];
    EXISTING_INVOICE_ROWS = [];
    nextInvoiceId = 500;
  });

  test("shared status helpers identify active/null vs blocked statuses cleanly", () => {
    expect(isStudentStatusActive("active")).toBe(true);
    expect(isStudentStatusActive(null)).toBe(true);
    expect(isStudentStatusActive("under_deactive")).toBe(false);
    expect(isStudentStatusActive("deactive")).toBe(false);
    expect(isStudentStatusActive("Left Student")).toBe(false);

    const where = buildActiveStudentStatusWhere(Op);
    expect(where[Op.or]).toEqual([{ studentStatus: "active" }, { studentStatus: null }]);
    expect(formatInactiveStudentBlockMessage("under_deactive", "generate invoice")).toMatch(
      /under_deactive/,
    );
    expect(formatInactiveStudentBlockMessage("deactive", "generate invoice")).toMatch(/deactive/);
  });

  test("POST /studentFeeInvoice blocks single under_deactive, deactive, and inactive students while allowing active and null", async () => {
    for (const [id, token] of [
      [103, /under_deactive/i],
      [104, /deactive/i],
      [105, /Left Student/i],
    ]) {
      const res = await request(app)
        .post("/studentFeeInvoice")
        .send({ billingScheduleItemId: 77, studentId: id });
      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(token);
    }
    expect(CREATED_INVOICES).toHaveLength(0);

    await request(app)
      .post("/studentFeeInvoice")
      .send({ billingScheduleItemId: 77, studentId: 101 })
      .expect(201);
    await request(app)
      .post("/studentFeeInvoice")
      .send({ billingScheduleItemId: 77, studentId: 102 })
      .expect(201);
    expect(CREATED_INVOICES.map((i) => i.studentId)).toEqual([101, 102]);
  });

  test("POST /studentFeeInvoice in bulk batch mode skips under_deactive/deactive/inactive students and errors if none active", async () => {
    const bulkRes = await request(app)
      .post("/studentFeeInvoice")
      .send({ billingScheduleItemId: 77, batchId: 5 })
      .expect(201);

    expect(bulkRes.body.data.totalStudentsCount).toBe(2);
    expect(bulkRes.body.data.generatedInvoicesCount).toBe(2);
    expect(bulkRes.body.data.skippedInactiveStudentsCount).toBe(3);
    expect(CREATED_INVOICES.map((i) => i.studentId)).toEqual([101, 102]);

    const onlyInactiveRes = await request(app)
      .post("/studentFeeInvoice")
      .send({ billingScheduleItemId: 77, studentIds: [103, 104] });
    expect(onlyInactiveRes.statusCode).toBe(400);
    expect(CREATED_INVOICES).toHaveLength(2);
  });

  test("POST /studentFeeInvoice/adhoc blocks under_deactive and deactive students, allows active", async () => {
    const blockedUnderDeactive = await request(app)
      .post("/studentFeeInvoice/adhoc")
      .send({
        studentId: 103,
        feeTypeCatalogs: [{ feeTypeCatalogId: 3, amount: 500 }],
        createDate: "2026-12-18",
      });
    expect(blockedUnderDeactive.statusCode).toBe(400);
    expect(blockedUnderDeactive.body.message).toMatch(/under_deactive/i);

    const blockedDeactive = await request(app)
      .post("/studentFeeInvoice/adhoc")
      .send({
        studentId: 104,
        feeTypeCatalogs: [{ feeTypeCatalogId: 3, amount: 500 }],
        createDate: "2026-12-18",
      });
    expect(blockedDeactive.statusCode).toBe(400);
    expect(blockedDeactive.body.message).toMatch(/deactive/i);
    expect(CREATED_INVOICES).toHaveLength(0);

    const allowed = await request(app)
      .post("/studentFeeInvoice/adhoc")
      .send({
        studentId: 101,
        feeTypeCatalogs: [{ feeTypeCatalogId: 3, amount: 500 }],
        createDate: "2026-12-18",
      });
    expect(allowed.statusCode).toBe(201);
    expect(CREATED_INVOICES).toHaveLength(1);
    expect(CREATED_INVOICES[0].studentId).toBe(101);
  });

  test("getStudentBillingBreakdown excludes unbilled inactive students but preserves already-invoiced historical entries", async () => {
    const unbilledBreakdown = await getStudentBillingBreakdown({
      billingScheduleItemId: 77,
      batchId: 5,
    });
    expect(unbilledBreakdown.data.students.map((s) => s.studentId)).toEqual([101, 102]);
    expect(unbilledBreakdown.data.summary.totalStudents).toBe(2);

    // Simulate historical invoice already raised for deactivated student 104
    EXISTING_INVOICE_ROWS = [
      {
        studentFeeInvoiceId: 900,
        studentId: 104,
        paymentStatus: "paid",
        feeInvoiceItems: [],
      },
    ];
    const withHistorical = await getStudentBillingBreakdown({
      billingScheduleItemId: 77,
      batchId: 5,
    });
    expect(withHistorical.data.students.map((s) => s.studentId)).toEqual([101, 102, 104]);
  });

  test("feePolicyServices blocks mapping under_deactive/deactive students on create and update", async () => {
    await expect(
      createFeePolicy(
        {
          policyName: "Merit Grant",
          effect: "reduce_fee",
          calculationType: "fixed_amount",
          fixedAmount: 1000,
          appliesTo: "all_components",
          studentIds: [101, 103],
        },
        { userId: 1, instituteId: 10, universityId: 1 },
      ),
    ).rejects.toThrow(/under_deactive/i);
    expect(CREATED_POLICY_STUDENTS).toHaveLength(0);

    await expect(
      updateFeePolicy(
        90,
        { studentIds: [104] },
        { userId: 1, instituteId: 10, universityId: 1 },
      ),
    ).rejects.toThrow(/deactive/i);
  });
});
