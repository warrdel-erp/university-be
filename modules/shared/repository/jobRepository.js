import * as model from "../../../models/index.js";
import { Op, Sequelize } from "sequelize";
import { buildScope, sanitizeScopedPayload, scoped } from "../../../utility/scoped.js";
import { getTenantStore } from "../../../utility/requestContext.js";

function scopeWhere(targetModel, options = {}) {
  const where = buildScope(targetModel, options);
  return Object.keys(where).length > 0 ? { where } : {};
}

function buildScopedInclude(targetModel, as, extra = {}) {
  return {
    model: targetModel,
    as,
    required: false,
    ...scopeWhere(targetModel),
    ...extra,
  };
}

function buildJobEmployeeInclude() {
  return buildScopedInclude(model.employeeModel, "jobEmployee", {
    attributes: ["employeeCode", "departmentId", "employmentType", "employeeName", "pickColor", "userId"],
  });
}

function buildFullJobIncludes() {
  return [
    buildScopedInclude(model.jobSettingModel, "jobType", {
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
    }),
    buildJobEmployeeInclude(),
    buildScopedInclude(model.departmentModel, "departmentJobs", {
      attributes: ["departmentName", "departmentId", "alternateName", "departmentCode"],
    }),
    buildScopedInclude(model.subjectModel, "subjectJobs", {
      attributes: ["subjectName", "subjectCode", "subjectId"],
    }),
    buildScopedInclude(model.courseModel, "courseJobs", {
      attributes: ["courseId", "courseName", "courseCode"],
    }),
  ];
}

function mapJobUserShape(row) {
  if (!row) {
    return row;
  }

  const employee = row.jobEmployee;
  const userPayload = employee
    ? {
        employeeCode: employee.employeeCode,
        departmentId: employee.departmentId,
        employmentType: employee.employmentType,
        employeeName: employee.employeeName,
        pickColor: employee.pickColor,
      }
    : null;

  if (row.setDataValue) {
    row.setDataValue("user", userPayload);
    row.setDataValue("jobEmployee", undefined);
  } else {
    row.user = userPayload;
    delete row.jobEmployee;
  }

  return row;
}

function mapJobRowsUserShape(rows) {
  for (const row of rows) {
    mapJobUserShape(row);
  }
  return rows;
}

export async function addJob(data, options = {}) {
  try {
    const cleanData = sanitizeScopedPayload(data, {
      mode: "create",
      extraBlocked: ["jobId"],
    });
    return scoped(model.jobModel).create(cleanData, { transaction: options.transaction });
  } catch (error) {
    console.error("Error in addJob:", error);
    throw new Error("Unable to create job");
  }
}

export async function getAllJobs() {
  try {
    const rows = await scoped(model.jobModel).findAll({
      where: { deletedAt: null },
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
      include: buildFullJobIncludes(),
    });
    return mapJobRowsUserShape(rows);
  } catch (error) {
    console.error("Error in getAllJobs:", error);
    throw new Error("Unable to fetch job list");
  }
}

export async function getSingleJob(jobId, options = {}) {
  try {
    const row = await scoped(model.jobModel).findOne({
      where: { jobId, deletedAt: null },
      attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
      transaction: options.transaction,
      include: buildFullJobIncludes(),
    });
    return mapJobUserShape(row);
  } catch (error) {
    console.error("Error in getSingleJob:", error);
    throw new Error("Unable to fetch job details");
  }
}

export async function updateJob(jobId, data, options = {}) {
  try {
    const existing = await scoped(model.jobModel).findOne({
      attributes: ["jobId"],
      where: { jobId, deletedAt: null },
      transaction: options.transaction,
    });
    if (!existing) {
      throw new Error("Job not found");
    }

    const cleanData = sanitizeScopedPayload(data, {
      mode: "update",
      extraBlocked: ["jobId"],
    });
    await scoped(model.jobModel).update(cleanData, {
      where: { jobId },
      transaction: options.transaction,
      individualHooks: true,
    });
    return getSingleJob(jobId, options);
  } catch (error) {
    console.error("Error in updateJob:", error);
    throw new Error("Unable to update job");
  }
}

export async function deleteJob(jobId, options = {}) {
  try {
    const existing = await scoped(model.jobModel).findOne({
      attributes: ["jobId"],
      where: { jobId },
      transaction: options.transaction,
    });
    if (!existing) {
      return 0;
    }

    return scoped(model.jobModel).destroy({
      where: { jobId },
      transaction: options.transaction,
      individualHooks: true,
    });
  } catch (error) {
    console.error("Error in deleteJob:", error);
    throw new Error("Unable to delete job");
  }
}

export async function findEmployeeConflict({ jobDate, s, e, userId, excludeId }) {
  return scoped(model.jobModel).findOne({
    where: {
      jobDate,
      userId,
      jobId: excludeId ? { [Op.ne]: excludeId } : { [Op.ne]: 0 },
      [Op.and]: Sequelize.literal(
        `STR_TO_DATE(start_time, '%H:%i:%s') < '${e}' AND STR_TO_DATE(end_time, '%H:%i:%s') > '${s}'`
      ),
    },
  });
}

export async function findLocationConflict({ jobDate, s, e, location, excludeId }) {
  return scoped(model.jobModel).findOne({
    where: {
      jobDate,
      location,
      jobId: excludeId ? { [Op.ne]: excludeId } : { [Op.ne]: 0 },
      [Op.and]: Sequelize.literal(
        `STR_TO_DATE(start_time, '%H:%i:%s') < '${e}' AND STR_TO_DATE(end_time, '%H:%i:%s') > '${s}'`
      ),
    },
  });
}

export async function getCalendarJobs(view, date) {
  let start;
  let end;

  const d = new Date(date);

  if (view === "daily") {
    start = end = date;
  }

  if (view === "weekly") {
    const day = d.getDay();
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((day + 6) % 7));

    start = monday.toISOString().slice(0, 10);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    end = sunday.toISOString().slice(0, 10);
  }

  if (view === "monthly") {
    const year = d.getFullYear();
    const month = d.getMonth();

    start = new Date(year, month, 1).toISOString().slice(0, 10);
    end = new Date(year, month + 1, 0).toISOString().slice(0, 10);
  }

  const rows = await scoped(model.jobModel).findAll({
    where: {
      jobDate: { [Op.between]: [start, end] },
    },
    attributes: { exclude: ["createdAt", "updatedAt", "deletedAt"] },
    include: buildFullJobIncludes(),
    order: [
      ["jobDate", "ASC"],
      ["startTime", "ASC"],
    ],
  });
  return mapJobRowsUserShape(rows);
}

export async function getFacultyCalendar(userId, start, end) {
  const employee = await scoped(model.employeeModel).findOne({
    attributes: ["userId"],
    where: { userId },
  });
  if (!employee) {
    return [];
  }

  return scoped(model.jobModel).findAll({
    where: {
      userId,
      jobDate: { [Op.between]: [start, end] },
    },
    order: [
      ["jobDate", "ASC"],
      ["startTime", "ASC"],
    ],
  });
}

export async function getDepartmentCalendar(departmentId, start, end) {
  const department = await scoped(model.departmentModel).findOne({
    attributes: ["departmentId"],
    where: { departmentId },
  });
  if (!department) {
    return [];
  }

  return scoped(model.jobModel).findAll({
    where: {
      departmentId,
      jobDate: { [Op.between]: [start, end] },
    },
    order: [
      ["jobDate", "ASC"],
      ["startTime", "ASC"],
    ],
  });
}

export async function getFilteredJobs(filters) {
  const { type, jobTypeId, departmentId, userId, date, status, page, limit } = filters;

  const where = {
    ...(jobTypeId && { jobSettingId: jobTypeId }),
    ...(departmentId && { departmentId }),
    ...(userId && { userId }),
    ...(status && { status }),
    ...(date && { jobDate: date }),
  };

  const today = new Date().toISOString().slice(0, 10);

  if (type === "upcoming") {
    where.jobDate = { [Op.gte]: today };
  }

  if (type === "previous") {
    where.jobDate = { [Op.lt]: today };
  }

  if (type === "master") {
    const jobTypes = await scoped(model.jobSettingModel).findAll({
      where: { isActive: true },
      order: [["jobTypeName", "ASC"]],
    });

    return {
      total: jobTypes.length,
      data: jobTypes,
    };
  }

  const offset = (page - 1) * limit;

  const jobs = await scoped(model.jobModel).findAndCountAll({
    where,
    offset,
    limit: parseInt(limit, 10),
    order: [
      ["jobDate", "ASC"],
      ["startTime", "ASC"],
    ],
    include: buildFullJobIncludes(),
  });

  return {
    total: jobs.count,
    totalPages: Math.ceil(jobs.count / limit),
    page: Number(page),
    limit: Number(limit),
    data: mapJobRowsUserShape(jobs.rows),
  };
}

export async function getJobData(filters, targetDate) {
  const rows = await scoped(model.jobModel).findAll({
    where: {
      jobDate: targetDate.toISOString().slice(0, 10),
      ...(filters.userId && { userId: filters.userId }),
      ...(filters.status && { status: filters.status }),
    },
    include: [
      buildJobEmployeeInclude(),
      buildScopedInclude(model.departmentModel, "departmentJobs"),
    ],
  });
  return mapJobRowsUserShape(rows);
}

export async function fetchJobs(filters, fromDate, toDate) {
  const where = {
    ...(filters.userId && { userId: filters.userId }),
    ...(filters.departmentId && { departmentId: filters.departmentId }),
    ...(filters.status && { status: filters.status }),
  };

  if (fromDate && toDate) {
    where.jobDate = { [Op.between]: [fromDate, toDate] };
  } else if (fromDate) {
    where.jobDate = { [Op.gte]: fromDate };
  } else if (toDate) {
    where.jobDate = { [Op.lte]: toDate };
  }

  const jobs = await scoped(model.jobModel).findAll({
    where,
    include: [
      buildJobEmployeeInclude(),
      buildScopedInclude(model.departmentModel, "departmentJobs"),
    ],
  });

  return jobs.map((j) => ({
    jobId: j.jobId,
    jobTitle: j.jobTitle,
    faculty: j.jobEmployee?.employeeName,
    date: j.jobDate,
    startTime: j.startTime,
    endTime: j.endTime,
    department: j.departmentJobs?.departmentName,
    status: j.status,
    type: "Event",
  }));
}

export async function fetchTimetableAsJobs(filters, fromDate, toDate) {
  const store = getTenantStore();
  const timetableScopeOptions = {
    scopeConfig: { academicYear: store.academicYearId != null },
  };
  const tables = await scoped(model.timeTableRoutineModel, timetableScopeOptions).findAll({
    where: {
      isPublish: true,
      ...(fromDate && { endingDate: { [Op.gte]: fromDate } }),
      ...(toDate && { startingDate: { [Op.lte]: toDate } }),
    },
    include: [
      {
        model: model.timeTableStructureCourseModel,
        as: 'structureCourseMapping',
        required: true,
        ...scopeWhere(model.timeTableStructureCourseModel, timetableScopeOptions),
        attributes: ['timeTableNameId'],
      },
    ],
  });

  const rows = [];

  for (const table of tables) {
    const timeTableNameId = table.structureCourseMapping.timeTableNameId;

    const config = await scoped(
      model.timeTableStructurePeriodsModel,
      timetableScopeOptions,
    ).findOne({
      where: { timeTableNameId },
    });

    if (!config) continue;

    const weekOff = Array.isArray(config.weekOff)
      ? config.weekOff
      : JSON.parse(config.weekOff || "[]");

    let start = fromDate || table.startingDate;
    let end = toDate || table.endingDate;

    for (let d = start; d <= end; ) {
      const dayName = new Date(d).toLocaleDateString("en-US", { weekday: "long" });
      if (!weekOff.includes(dayName)) {
        const lectures = await scoped(model.classScheduleModel, timetableScopeOptions).findAll({
          where: {
            timeTableRoutineId: table.timeTableRoutineId,
            day: dayName,
            ...(filters.userId && { userId: filters.userId }),
          },
          include: [
            {
              model: model.users,
              as: "user",
              attributes: ["userId", "userName"],
              required: false,
            },
          ],
        });

        for (const l of lectures) {
          rows.push({
            jobTitle: "TimeTable",
            faculty: l.employeeDetails?.employeeName,
            date: d,
            startTime: l.startTime,
            endTime: l.endTime,
            departmentId: l.employeeDetails?.departmentId ?? null,
            status: "Active",
            type: "Lecture",
          });
        }
      }

      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      d = next.toISOString().split("T")[0];
    }
  }

  return rows;
}
