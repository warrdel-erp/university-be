import subjectComponentModel from "../models/subjectComponentModel.js";

describe("subjectComponentModel code normalization and comma guard", () => {
  test("trims and uppercases code before validation", async () => {
    const instance = subjectComponentModel.build({
      universityId: 4,
      componentName: "Theory",
      code: "  th  ",
    });

    await expect(instance.validate()).resolves.toBeDefined();
    expect(instance.code).toBe("TH");
  });

  test("rejects codes containing commas", async () => {
    const instance = subjectComponentModel.build({
      universityId: 4,
      componentName: "Combo",
      code: "TH,LB",
    });

    await expect(instance.validate()).rejects.toThrow(
      "Component code cannot contain commas (,)"
    );
  });
});
