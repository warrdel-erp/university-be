import * as scheduleCreation from "../services/scheduleServices.js";
import { computeScheduleMetricsAndValidation } from "../utils/workScheduleUtils.js";
import { SuccessResponse } from "../../../utility/response.js";

function handleError(res, error) {
  const status = error?.statusCode || 500;
  const body = { error: error.message, message: error.message };
  if (error?.details) {
    body.details = error.details;
  }
  return res.status(status).json(body);
}

export async function addSchedule(req, res) {
  try {
    const academicYearId =
      req.body.academicYearId ?? req.academicYearId ?? req.user?.defaultAcademicYearId;

    const data = {
      ...req.body,
      academicYearId,
      createdBy: req.user.userId,
      updatedBy: req.user.userId,
    };

    const schedule = await scheduleCreation.addSchedule(
      data,
      data.createdBy,
      data.updatedBy
    );
    return schedule
      ? SuccessResponse(res, 201, "Work schedule created successfully", schedule)
      : res.status(404).json({ success: false, message: "Something went wrong" });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getAllSchedule(req, res) {
  try {
    const { status, scheduleType, search, page, limit } = req.query;
    const result = await scheduleCreation.getScheduleDetails({
      status,
      scheduleType,
      search,
      page,
      limit,
    });
    return SuccessResponse(
      res,
      200,
      "Work schedules fetched successfully",
      result.data,
      result.pagination
    );
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getSingleScheduleDetails(req, res) {
  try {
    const rawId = req.params.scheduleId || req.query.scheduleId;
    const scheduleId = Number(rawId);
    if (!rawId || !Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ message: "Valid scheduleId is required" });
    }
    const schedule = await scheduleCreation.getSingleScheduleDetails(scheduleId);
    if (schedule) {
      return SuccessResponse(res, 200, "Work schedule fetched successfully", schedule);
    }
    return res.status(404).json({ success: false, message: "Schedule not found" });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateSchedule(req, res) {
  try {
    const rawId = req.params.scheduleId || req.body.scheduleId;
    const scheduleId = Number(rawId);
    if (!rawId || !Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ message: "Valid scheduleId is required" });
    }
    const updatedBy = req.user.userId;
    const updatedSchedule = await scheduleCreation.updateSchedule(
      scheduleId,
      req.body,
      updatedBy
    );
    return SuccessResponse(
      res,
      200,
      "Work schedule updated successfully",
      updatedSchedule
    );
  } catch (error) {
    return handleError(res, error);
  }
}

export async function deleteSchedule(req, res) {
  try {
    const rawId = req.params.scheduleId || req.query.scheduleId;
    const scheduleId = Number(rawId);
    if (!rawId || !Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ message: "Valid scheduleId is required" });
    }
    const deleted = await scheduleCreation.deleteSchedule(scheduleId);
    if (deleted) {
      return SuccessResponse(
        res,
        200,
        `Delete successful for schedule ID ${scheduleId}`,
        { scheduleId, deleted: true }
      );
    }
    return res.status(404).json({ success: false, message: "Schedule not found" });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function publishSchedule(req, res) {
  try {
    const rawId = req.params.scheduleId || req.body.scheduleId;
    const scheduleId = Number(rawId);
    if (!rawId || !Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ message: "Valid scheduleId is required" });
    }
    const schedule = await scheduleCreation.publishSchedule(
      scheduleId,
      req.body || {},
      req.user.userId
    );
    return SuccessResponse(res, 200, "Work schedule published successfully", schedule);
  } catch (error) {
    return handleError(res, error);
  }
}

export async function validateScheduleApplicability(req, res) {
  try {
    const rawId = req.params.scheduleId || req.body?.scheduleId || req.query?.scheduleId;
    const scheduleId = rawId ? Number(rawId) : null;
    const payload = {
      ...(req.body || {}),
      scheduleId,
    };
    const validation = await scheduleCreation.validateScheduleApplicability(payload);
    return SuccessResponse(
      res,
      200,
      "Schedule applicability validated successfully",
      validation
    );
  } catch (error) {
    return handleError(res, error);
  }
}

export async function resolveScheduleConflicts(req, res) {
  try {
    const rawId = req.params.scheduleId || req.body.scheduleId;
    const scheduleId = Number(rawId);
    if (!rawId || !Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ message: "Valid scheduleId is required" });
    }
    const validation = await scheduleCreation.resolveScheduleConflicts(
      scheduleId,
      req.body,
      req.user.userId
    );
    return SuccessResponse(
      res,
      200,
      "Schedule conflicts resolved successfully",
      validation
    );
  } catch (error) {
    return handleError(res, error);
  }
}

export async function previewScheduleSummary(req, res) {
  try {
    const result = computeScheduleMetricsAndValidation(req.body || {});
    return SuccessResponse(res, 200, "Schedule summary computed successfully", result);
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getEmployeeCategories(req, res) {
  try {
    const categories = await scheduleCreation.getEmployeeCategories();
    return SuccessResponse(res, 200, "Employee categories fetched successfully", categories);
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getCategoryMembers(req, res) {
  try {
    const { roleId } = req.params;
    const { search, page, limit, scheduleId } = req.query;
    const result = await scheduleCreation.getCategoryMembers(roleId, {
      search,
      page,
      limit,
      scheduleId,
    });
    return SuccessResponse(
      res,
      200,
      "Category members fetched successfully",
      result.employees,
      {
        total: result.totalMembers,
        page: result.page,
        limit: result.limit,
      }
    );
  } catch (error) {
    return handleError(res, error);
  }
}

// ─── Legacy / Teacher Attendance Handlers (Preserved) ────────────────────────

export async function assignTeacher(req, res) {
  try {
    const createdBy = req.user.userId;
    const updatedBy = req.user.userId;
    const { scheduleId, userId } = req.body;
    if (!(scheduleId && userId)) {
      return res.status(400).send("scheduleId and userId is required");
    }
    const assigned = await scheduleCreation.assignTeacher(
      scheduleId,
      userId,
      createdBy,
      updatedBy
    );
    return SuccessResponse(res, 200, "Schedule teacher assigned successfully", assigned);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function getAssignTeacher(req, res) {
  try {
    const schedule = await scheduleCreation.getAssignTeacher();
    return SuccessResponse(res, 200, "Assigned teachers fetched successfully", schedule);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function getMyAssignTeacher(req, res) {
  try {
    const userId = req.user.userId;
    const assignments = await scheduleCreation.getAssignTeacher();
    const myAssignments = [];

    for (const item of assignments) {
      const row = item.get ? item.get({ plain: true }) : item;
      const employeeUserId = row.employeeSchedule ? row.employeeSchedule.userId : null;

      if (Number(row.userId) === Number(userId) || Number(employeeUserId) === Number(userId)) {
        myAssignments.push(item);
      }
    }

    return SuccessResponse(res, 200, "Assigned schedules fetched successfully", myAssignments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function attendence(req, res) {
  try {
    const createdBy = req.user.userId;
    const updatedBy = req.user.userId;
    const result = await scheduleCreation.attendence(req.body, createdBy, updatedBy);
    res.status(200).json({ message: "Attendance added successfully", result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function addMyAttendence(req, res) {
  try {
    const createdBy = req.user.userId;
    const updatedBy = req.user.userId;
    const result = await scheduleCreation.attendence(req.body, createdBy, updatedBy);
    res.status(200).json({ message: "Attendance added successfully", result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function updateAttendence(req, res) {
  try {
    const { teacherAttendenceId } = req.body;
    const updatedBy = req.user.userId;
    await scheduleCreation.updateAttendence(teacherAttendenceId, req.body, updatedBy);
    res.status(200).json({ message: "Attendance updated successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function updateMyAttendence(req, res) {
  try {
    const { teacherAttendenceId } = req.body;
    const updatedBy = req.user.userId;
    await scheduleCreation.updateAttendence(teacherAttendenceId, req.body, updatedBy);
    res.status(200).json({ message: "Attendance updated successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function getAllAttendence(req, res) {
  const { page, limit, fromDate, toDate } = req.query;
  try {
    const schedule = await scheduleCreation.getAllAttendence(page, limit, fromDate, toDate);
    res.status(200).json(schedule);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

export async function getMyAttendence(req, res) {
  const { page, limit, fromDate, toDate } = req.query;
  try {
    const userId = req.user.userId;
    const attendance = await scheduleCreation.getAllAttendence(page, limit, fromDate, toDate);
    const myData = [];

    for (const item of attendance.data) {
      const row = item.get ? item.get({ plain: true }) : item;
      const assign = row.scheduleAssign;
      const employeeUserId = assign && assign.employeeSchedule ? assign.employeeSchedule.userId : null;

      if (Number(assign?.userId) === Number(userId) || Number(employeeUserId) === Number(userId)) {
        myData.push(item);
      }
    }

    const pageSize = parseInt(limit, 10) || 10;
    res.status(200).json({
      totalRecords: myData.length,
      totalPages: Math.ceil(myData.length / pageSize),
      currentPage: parseInt(page, 10) || 1,
      data: myData,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
