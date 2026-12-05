export const ROLES = {
    ADMIN: "ADMIN",
    CLIENT_ADMIN: "CLIENT_ADMIN",
    TEACHER: "TEACHER",
    STUDENT: "STUDENT",
};

export const SYSTEM_ROLE_CODES = {
    CLIENT_ADMIN: "SYS_CLIENT_ADMIN",
    TEACHER: "SYS_TEACHER",
    STUDENT: "SYS_STUDENT",
};

export const SYSTEM_ROLES = ["CLIENT_ADMIN", "ADMIN", "TEACHER", "STUDENT"];

export const ROLE_STATUSES = {
    DRAFT: "Draft",
    PUBLISH: "Publish",
};

export const VALID_ROLE_STATUSES = Object.values(ROLE_STATUSES);

function createRoleStatusError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

/**
 * Validates a role status and optionally falls back to Draft when omitted/empty.
 *
 * @param {string|undefined|null} status
 * @param {{ allowDefault?: boolean }} [options]
 * @returns {string}
 */
export function resolveRoleStatus(status, { allowDefault = true } = {}) {
    if (status === undefined || status === null || status === "") {
        if (allowDefault) {
            return ROLE_STATUSES.DRAFT;
        }
        throw createRoleStatusError(
            `Invalid status '${status}'. Allowed values are: ${VALID_ROLE_STATUSES.join(", ")}.`,
            400,
        );
    }

    if (!VALID_ROLE_STATUSES.includes(status)) {
        throw createRoleStatusError(
            `Invalid status '${status}'. Allowed values are: ${VALID_ROLE_STATUSES.join(", ")}.`,
            400,
        );
    }

    return status;
}

/**
 * Guards role status changes so a Published role cannot revert back to Draft.
 *
 * @param {string} currentStatus
 * @param {string|undefined} nextStatus
 */
export function assertValidRoleStatusTransition(currentStatus, nextStatus) {
    if (nextStatus === undefined) {
        return;
    }

    resolveRoleStatus(nextStatus, { allowDefault: false });

    if (currentStatus === ROLE_STATUSES.PUBLISH && nextStatus === ROLE_STATUSES.DRAFT) {
        throw createRoleStatusError("Cannot revert a published role back to Draft.", 400);
    }
}

/**
 * Guards role deletion so only Draft roles can be deleted.
 *
 * @param {object} role
 */
export function assertRoleDeletable(role) {
    if (!role) return;
    if (role.status !== ROLE_STATUSES.DRAFT) {
        throw createRoleStatusError(
            `Cannot delete role '${role.role}' because its status is '${role.status}'. Only Draft roles can be deleted.`,
            400,
        );
    }
}

/**
 * Checks whether a role or role name represents a permanent system role.
 * Matches if:
 * 1. Object with non-empty `code`
 * 2. Role name matches a known system role (CLIENT_ADMIN, ADMIN, TEACHER, STUDENT)
 *
 * @param {object|string} role - The role object or role name string
 * @returns {boolean}
 */
export function isSystemRole(role) {
    if (!role) return false;
    if (typeof role === "object") {
        if (role.code) return true;
        const name = String(role.role || "").trim().toUpperCase().replace(/\s+/g, "_");
        return SYSTEM_ROLES.includes(name);
    }
    const name = String(role || "").trim().toUpperCase().replace(/\s+/g, "_");
    return SYSTEM_ROLES.includes(name);
}

