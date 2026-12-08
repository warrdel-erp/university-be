import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import { requestContext } from "../utility/requestContext.js";

const componentsStore = [];
let nextCompId = 1;

function resetStore() {
  componentsStore.length = 0;
  nextCompId = 1;
  componentsStore.push({
    id: nextCompId++,
    universityId: 4,
    componentName: "Theory",
    code: "TH",
    description: "Classroom theory",
  });
}

const mockSubjectComponentModel = {
  name: "subject_component",
  primaryKeyAttribute: "id",
  rawAttributes: {
    id: {},
    universityId: {},
    componentName: {},
    code: {},
    description: {},
  },
  scopeConfig: { university: true, institute: false, academicYear: false },
  create: jest.fn(async (data) => {
    if (typeof data.code === "string" && data.code.includes(",")) {
      throw new Error("Component code cannot contain commas (,)");
    }
    const row = {
      id: nextCompId++,
      ...data,
    };
    componentsStore.push(row);
    return { ...row, get: () => ({ ...row }) };
  }),
  findOne: jest.fn(async ({ where } = {}) => {
    const found = componentsStore.find((row) =>
      Object.entries(where || {}).every(([k, v]) =>
        k === "code"
          ? String(row.code).trim().toUpperCase() === String(v).trim().toUpperCase()
          : row[k] === v
      )
    );
    return found ? { ...found, get: () => ({ ...found }) } : null;
  }),
  update: jest.fn(async (data, { where } = {}) => {
    const idx = componentsStore.findIndex((row) =>
      Object.entries(where || {}).every(([k, v]) => row[k] === v)
    );
    if (idx === -1) return [0];
    Object.assign(componentsStore[idx], data);
    return [1];
  }),
};

await jest.unstable_mockModule("../database/sequelizeConfig.js", () => ({
  default: {
    define: jest.fn(),
    transaction: jest.fn(async (fn) => fn({ id: "mock-tx" })),
    literal: jest.fn((v) => v),
  },
}));

await jest.unstable_mockModule("../models/index.js", () => ({
  subjectComponentModel: mockSubjectComponentModel,
  subjectComponentMappingModel: {
    name: "subject_component_mapping",
    rawAttributes: {},
    scopeConfig: { university: false, institute: false, academicYear: false },
  },
  subjectModel: {},
}));

await jest.unstable_mockModule("../middleware/authUser.js", () => ({
  default: (req, _res, next) => {
    req.user = { userId: 46, universityId: 4 };
    requestContext.run({ universityId: 4, userId: 46 }, next);
  },
}));

await jest.unstable_mockModule("../utility/audit/withAuditEvent.js", () => ({
  withAuditEvent: jest.fn(async (_eventType, cb) => cb({ transaction: { id: "mock-tx" } })),
}));

const subjectComponentRoute = (await import("../modules/academics/routes/subjectComponentRoute.js")).default;
const subjectComponentServices = await import("../modules/academics/services/subjectComponentServices.js");

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/subjectComponent", subjectComponentRoute);
  return app;
}

describe("subject_component code comma restriction and case-insensitivity", () => {
  beforeEach(() => {
    resetStore();
    jest.clearAllMocks();
  });

  test("POST /subjectComponent rejects codes containing commas at route validation", async () => {
    const app = makeApp();
    const res = await request(app).post("/subjectComponent").send({
      componentName: "Theory + Lab",
      code: "TH,LB",
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/comma/i);
    expect(mockSubjectComponentModel.create).not.toHaveBeenCalled();
  });

  test("PATCH /subjectComponent/:id rejects codes containing commas", async () => {
    const app = makeApp();
    const res = await request(app).patch("/subjectComponent/1").send({
      code: "TH, PR",
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/comma/i);
    expect(mockSubjectComponentModel.update).not.toHaveBeenCalled();
  });

  test("service rejects comma in code even if called directly", async () => {
    await expect(
      subjectComponentServices.addSubjectComponent({
        componentName: "Combo",
        code: "A,B",
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Component code cannot contain commas (,)",
    });

    await expect(
      subjectComponentServices.updateSubjectComponent(1, {
        code: "TH,LB",
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Component code cannot contain commas (,)",
    });
  });

  test("service normalizes code to uppercase and blocks case-insensitive duplicates", async () => {
    const app = makeApp();

    const dupRes = await request(app).post("/subjectComponent").send({
      componentName: "Theory Duplicate",
      code: "  th  ",
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.message).toMatch(/already exists/i);

    const okRes = await request(app).post("/subjectComponent").send({
      componentName: "Tutorial",
      code: "  tu  ",
    });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.code).toBe("TU");
  });
});
