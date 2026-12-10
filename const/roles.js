import { PERMISSIONS } from "./permissions.js";
import { SCOPES } from "./scopes.js";

export const ROLES = {
    ADMIN: "ADMIN",
    CLIENT_ADMIN: "CLIENT_ADMIN",
    TEACHER: "TEACHER",
    STUDENT: "STUDENT",
    LIBRARIAN: "LIBRARIAN",
    ACCOUNTANT: "ACCOUNTANT",
};

export const SYSTEM_ROLE_CODES = {
    CLIENT_ADMIN: "SYS_CLIENT_ADMIN",
    TEACHER: "SYS_TEACHER",
    STUDENT: "SYS_STUDENT",
    LIBRARIAN: "SYS_LIBRARIAN",
    ACCOUNTANT: "SYS_ACCOUNTANT",
};

export const SYSTEM_ROLES = [
    "CLIENT_ADMIN",
    "ADMIN",
    "TEACHER",
    "STUDENT",
    "LIBRARIAN",
    "ACCOUNTANT",
];

const EMPLOYEE_SELF_SERVICE_PERMISSIONS = [
    "USER_APPLY_LEAVE",
    "USER_ISSUED_BOOKS",
    "USER_ASSET_ISSUES",
    "USER_SERVICE_TICKETS",
];

export const LIBRARIAN_DEFAULT_PERMISSIONS = [
    "LIBRARY_CREATION",
    "LIBRARY_CREATION_SIDEBAR",
    "LIBRARY_CREATION_ADD",
    "LIBRARY_CREATION_MANAGE",
    "LIBRARY_CREATION_EDIT",
    "LIBRARY_CREATION_DELETE",
    "CREATE_LIBRARY",
    "CATALOGUE",
    "CATALOGUE_SIDEBAR",
    "CATALOGUE_ADD",
    "CATALOGUE_EDIT",
    "CATALOGUE_DELETE",
    "BOOK_ISSUE",
    "BOOK_ISSUE_SIDEBAR",
    "BOOK_ISSUE_EXECUTE",
    "RETURN_BOOK",
    "RETURN_BOOK_SIDEBAR",
    "RETURN_BOOK_EXECUTE",
    "ISSUE_RETURN_BOOKS",
    "MEMBER_MANAGEMENT",
    "ADD_MEMBER",
    "ADD_MEMBER_SIDEBAR",
    "ADD_MEMBER_ADD",
    "ADD_MEMBER_EDIT",
    "ADD_MEMBER_DELETE",
    ...EMPLOYEE_SELF_SERVICE_PERMISSIONS,
];

export const ACCOUNTANT_DEFAULT_PERMISSIONS = [
    "FEES_TYPE",
    "FEES_TYPE_SIDEBAR",
    "FEES_TYPE_ADD",
    "FEES_TYPE_EDIT",
    "FEES_TYPE_DELETE",
    "FEES_PLAN",
    "FEES_PLAN_SIDEBAR",
    "FEES_PLAN_ADD",
    "FEES_PLAN_EDIT",
    "FEES_PLAN_DELETE",
    "FEES_PLAN_PUBLISH",
    "FEES_INVOICE",
    "FEES_INVOICE_SIDEBAR",
    "FEES_INVOICE_ADD",
    "STUDENT_FEE_PLANS",
    "STUDENT_FEE_PLANS_SIDEBAR",
    "STUDENT_FEE_PAYMENTS",
    "STUDENT_FEE_PAYMENTS_SIDEBAR",
    "MISSING_FEE_PLAN",
    "MISSING_STUDENT_FEE_PLAN",
    "MISSING_STUDENT_FEE_PLAN_SIDEBAR",
    "MISSING_STUDENT_FEE_PLAN_EXECUTE",
    "MISSING_STUDENT_FEE_PLAN_EXPORT",
    "MISSING_STUDENT_FEE_PLAN_PRINT",
    ...EMPLOYEE_SELF_SERVICE_PERMISSIONS,
];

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
 * 2. Role name matches a known system role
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

/**
 * Returns the canonical seed specs (name, code, scope, status, permissions)
 * for permanent system roles seeded per university.
 *
 * @returns {Array<{roleName: string, legacyNames: string[], code: string, scope: string, status: string, permissions: string[]}>}
 */
export function getSystemRoleSeeds() {
    const validKeySet = new Set(
        Object.values(PERMISSIONS)
            .filter((p) => p && p.value)
            .map((p) => p.value),
    );

    const filterValid = (keys) => [...new Set(keys.filter((key) => validKeySet.has(key)))];

    const clientAdminPermissions = [
        ...new Set(
            Object.values(PERMISSIONS)
                .filter((p) => p && p.value && p.value !== PERMISSIONS.ACCESS_INSTITUTE?.value)
                .map((p) => p.value),
        ),
    ];

    const teacherPermissions = [
        ...new Set(
            Object.values(PERMISSIONS)
                .filter(
                    (p) =>
                        p &&
                        p.value &&
                        Array.isArray(p.possibleScopes) &&
                        p.possibleScopes.includes(SCOPES.MY),
                )
                .map((p) => p.value),
        ),
    ];

    return [
        {
            roleName: ROLES.CLIENT_ADMIN,
            legacyNames: ["CLIENT_ADMIN", "CLIENT ADMIN", "ADMIN"],
            code: SYSTEM_ROLE_CODES.CLIENT_ADMIN,
            scope: SCOPES.UNIVERSITY,
            status: ROLE_STATUSES.PUBLISH,
            permissions: clientAdminPermissions,
        },
        {
            roleName: ROLES.TEACHER,
            legacyNames: ["TEACHER"],
            code: SYSTEM_ROLE_CODES.TEACHER,
            scope: SCOPES.MY,
            status: ROLE_STATUSES.PUBLISH,
            permissions: teacherPermissions,
        },
        {
            roleName: ROLES.LIBRARIAN,
            legacyNames: ["LIBRARIAN"],
            code: SYSTEM_ROLE_CODES.LIBRARIAN,
            scope: SCOPES.INSTITUTE,
            status: ROLE_STATUSES.PUBLISH,
            permissions: filterValid(LIBRARIAN_DEFAULT_PERMISSIONS),
        },
        {
            roleName: ROLES.ACCOUNTANT,
            legacyNames: ["ACCOUNTANT"],
            code: SYSTEM_ROLE_CODES.ACCOUNTANT,
            scope: SCOPES.INSTITUTE,
            status: ROLE_STATUSES.PUBLISH,
            permissions: filterValid(ACCOUNTANT_DEFAULT_PERMISSIONS),
        },
    ];
}

