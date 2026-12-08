import * as service from "../services/leavePolicyService.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

function getTenantIds(req) {
  return {
    instituteId:
      req.query.instituteId ||
      req.user?.defaultInstituteId ||
      req.user?.dataValues?.defaultInstituteId ||
      req.headers["x-institute-id"],
    universityId:
      req.query.universityId ||
      req.user?.universityId ||
      req.user?.dataValues?.universityId ||
      req.headers["x-university-id"],
  };
}

export async function addPolicy(req, res) {
  const data = {
    createdBy: req.user.userId,
    updatedBy: req.user.userId,
    ...req.body,
  };

  // If totalLeavesPerYear is not provided, calculate sum from entitlements
  const entitlements = data.entitlements || data.leaveEntitlements;
  if (!data.totalLeavesPerYear && Array.isArray(entitlements) && entitlements.length > 0) {
    data.totalLeavesPerYear = entitlements.reduce(
      (sum, e) => sum + (Number(e.annualEntitlement ?? e.annual_entitlement ?? e.entitlementAnnual) || 0),
      0
    );
  }

  try {
    if (!data.policyName) {
      return ErrorResponse(res, 400, "policyName is required");
    }

    const policy = await service.addPolicy(data);
    return SuccessResponse(res, 201, "Policy created successfully", policy);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

export async function getAllPolicies(req, res) {
  try {
    const viewAll = req.query.all === "true" || req.query.all === "1";
    const roleId = viewAll
      ? null
      : req.query.roleId
        ? parseInt(req.query.roleId, 10)
        : req.user?.defaultRoleId || req.user?.dataValues?.defaultRoleId;

    const userId = req.query.userId
      ? parseInt(req.query.userId, 10)
      : req.user?.userId || req.user?.dataValues?.userId;

    const ignoreEmployeeFilter =
      req.query.ignoreEmployeeFilter === "true" || req.query.allEmployees === "true";

    const policies = await service.getPolicies({
      roleId,
      userId,
      ignoreEmployeeFilter,
      status: req.query.status,
    });
    return SuccessResponse(res, 200, "Leave policies fetched successfully", policies);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

export async function getMyPolicies(req, res) {
  try {
    const roleId = req.user?.defaultRoleId || req.user?.dataValues?.defaultRoleId;
    const userId = req.user?.userId || req.user?.dataValues?.userId;

    const policies = await service.getActivePolicies({
      roleId,
      userId,
      ignoreEmployeeFilter: false,
    });
    return SuccessResponse(res, 200, "My leave policies fetched successfully", policies);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

export async function getPolicyById(req, res) {
  try {
    const policyId = req.query.policyId || req.params.policyId;
    if (!policyId) return ErrorResponse(res, 400, "policyId is required");

    const policy = await service.getPolicyById(policyId);
    if (!policy) return ErrorResponse(res, 404, "Policy not found");
    return SuccessResponse(res, 200, "Leave policy fetched successfully", policy);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

export async function updatePolicy(req, res) {
  try {
    const policyId = req.body.policyId || req.query.policyId || req.params.policyId;
    if (!policyId) return ErrorResponse(res, 400, "policyId is required");

    const updated = await service.updatePolicy(policyId, req.body);
    return SuccessResponse(res, 200, "Policy updated successfully", updated ?? null);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

export async function deletePolicy(req, res) {
  try {
    const policyId = req.query.policyId || req.body.policyId || req.params.policyId;
    if (!policyId) return ErrorResponse(res, 400, "policyId is required");

    const deleted = await service.deletePolicy(policyId);
    if (!deleted) return ErrorResponse(res, 404, "Policy not found");
    return SuccessResponse(res, 200, "Policy deleted successfully", null);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

/**
 * Controller to fetch all roles summary for the UI Role Assignment table
 */
export async function getRolesSummary(req, res) {
  try {
    const { instituteId, universityId } = getTenantIds(req);
    const summary = await service.getRolesSummary({ instituteId, universityId });
    return SuccessResponse(res, 200, "Roles summary fetched successfully", summary);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}

/**
 * Controller to fetch all employees of a specific role for the right drawer
 */
export async function getRoleEmployees(req, res) {
  try {
    const { roleId } = req.params;
    if (!roleId) return ErrorResponse(res, 400, "roleId is required");

    const { instituteId, universityId } = getTenantIds(req);
    const result = await service.getRoleEmployees(roleId, {
      ...req.query,
      instituteId,
      universityId,
    });
    return SuccessResponse(res, 200, "Role employees fetched successfully", result);
  } catch (err) {
    return ErrorResponse(res, err.statusCode || 500, err.message || "Internal Server Error");
  }
}
