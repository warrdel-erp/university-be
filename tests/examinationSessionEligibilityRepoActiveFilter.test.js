import { jest } from "@jest/globals";

const findAllMock = jest.fn(async () => []);
const updateMock = jest.fn(async () => [2]);

const mockModel = {
  findAll: findAllMock,
  update: updateMock,
};

jest.unstable_mockModule("../utility/scoped.js", () => ({
  scoped: () => mockModel,
  buildScope: () => ({}),
}));

jest.unstable_mockModule("../models/index.js", () => ({
  examinationSessionEligibilityModel: mockModel,
  studentHallTicketModel: mockModel,
  studentExamSeatModel: mockModel,
  examScheduleRoomCapacityModel: {},
  examScheduleModel: {},
  studentModel: {},
}));

const repo = await import(
  "../modules/examination/repository/examinationSessionEligibilityRepository.js"
);

describe("examinationSessionEligibilityRepository isActive filtering", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("bulkApproveEligibility restricts findAll to isActive: true rows before approving", async () => {
    findAllMock.mockResolvedValueOnce([
      { examinationSessionEligibilityId: 91 },
    ]);

    const affected = await repo.bulkApproveEligibility(10, [101, 102], 5);

    expect(affected).toBe(2);
    expect(findAllMock).toHaveBeenCalledTimes(1);
    const [findAllOptions] = findAllMock.mock.calls[0];
    expect(findAllOptions.where.isActive).toBe(true);
    expect(findAllOptions.where.examinationSessionId).toBe(10);

    expect(updateMock).toHaveBeenCalledTimes(1);
    const [_payload, updateOptions] = updateMock.mock.calls[0];
    expect(updateOptions.where.examinationSessionEligibilityId).toBeTruthy();
  });

  test("getEligibleStudentsForGeneration filters strictly by isActive: true", async () => {
    await repo.getEligibleStudentsForGeneration(10);

    expect(findAllMock).toHaveBeenCalledTimes(1);
    const [options] = findAllMock.mock.calls[0];
    expect(options.where.isActive).toBe(true);
    expect(options.where.examinationSessionId).toBe(10);
  });
});
