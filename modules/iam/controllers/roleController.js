import * as RoleCreation  from  "../services/roleServices.js";

export async function addRole(req, res) {
    const {role} = req.body
    try {
        if(!(role)){
           return res.status(400).send('role is required')
        }
        if (req.body.code) {
           return res.status(403).json({ error: "Clients are not allowed to generate role codes." });
        }
        const Role = await RoleCreation.addRole({ ...req.body, code: null });
        res.status(201).json({ message: "Data added successfully", Role });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function getAllRole(req, res) {
    try {
        const filters = {};
        if (req.query?.status !== undefined && req.query.status !== "") {
            filters.status = req.query.status;
        }
        const role = await RoleCreation.getRoleDetails(filters);
        res.status(200).json(role);
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function getSingleRoleDetails(req, res) {
    try {
        const { roleId } = req.query;
        const Role = await RoleCreation.getSingleRoleDetails(roleId);
        if (Role) {
            res.status(200).json(Role);
        } else {
            res.status(404).json({ message: "Role not found" });
        }
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function updateRole(req, res) {
    try {
        const {roleId} = req.body
        if(!(roleId)){
            return res.status(400).send('roleId is required')
         }
        const updatedRole = await RoleCreation.updateRole(roleId, req.body);
        res.status(200).json({message: "Role update succesfully" });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function updateRoleStatus(req, res) {
    try {
        const roleId = req.params.roleId || req.body.roleId;
        const { status } = req.body;
        if (!roleId) {
            return res.status(400).json({ error: "roleId is required", message: "roleId is required" });
        }
        if (status === undefined || status === null || status === "") {
            return res.status(400).json({
                error: "status is required ('Draft' or 'Publish')",
                message: "status is required ('Draft' or 'Publish')",
            });
        }
        const role = await RoleCreation.updateRoleStatus(roleId, status);
        res.status(200).json({ message: `Role status updated to '${status}' successfully`, Role: role });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function deleteRole(req, res) {
    try {
        const roleId = req.query.roleId || req.params.roleId || req.body?.roleId;
        if (!roleId) {
            return res.status(400).json({ message: "roleId is required" });
        }
        const deleted = await RoleCreation.deleteRole(roleId);
        if (deleted) {
            res.status(200).json({ message: `Delete successful for Role ID ${roleId}` });
        } else {
            res.status(404).json({ message: "Role not found" });
        }
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function getRolePermissions(req, res) {
    try {
        const { roleId } = req.params;
        if (!roleId) {
            return res.status(400).send('roleId is required');
        }
        const data = await RoleCreation.getRolePermissions(roleId);
        res.status(200).json(data);
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}

export async function assignRolePermissions(req, res) {
    try {
        const { roleId, permissions } = req.body;
        if (!roleId || !Array.isArray(permissions)) {
            return res.status(400).send('roleId and permissions array are required');
        }
        const data = await RoleCreation.assignRolePermissions(roleId, permissions);
        res.status(200).json({ message: "Permissions assigned to role successfully", data });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        res.status(statusCode).json({ error: error.message, message: error.message });
    }
}
