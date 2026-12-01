import * as questionBankServices from "../services/questionBankServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";
import { validateEmployeeUser } from "../../../utility/employeeValidation.js";

export async function addQuestion(req, res) {
    const createdBy = req.user.userId;
    const updatedBy = req.user.userId;

    try {
        const result = await questionBankServices.addQuestion(req.body, createdBy, updatedBy);
        return SuccessResponse(res, 201, "Question added to bank successfully", result);
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function getAllQuestions(req, res) {
    const { page = 1, limit = 10, type, difficulty, bloom, marks, createdBy, subjectId, status } = req.query;
    const offset = (page - 1) * limit;

    try {
        const result = await questionBankServices.getQuestions(
            { type, difficulty, bloom, marks, createdBy, subjectId, status },
            { limit, offset }
        );

        return SuccessResponse(res, 200, "Questions fetched successfully", result.questions, {
            total: result.total,
            limit: parseInt(limit, 10),
            page: parseInt(page, 10)
        });
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function countQuestions(req, res) {
    const { type, difficulty, bloom, marks, createdBy, subjectId, status } = req.query;

    try {
        const result = await questionBankServices.countQuestions(
            { type, difficulty, bloom, marks, createdBy, subjectId, status }
        );

        return SuccessResponse(res, 200, "Question count fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function bulkApprove(req, res) {
    const { ids } = req.body;
    const updatedBy = req.user.userId;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return ErrorResponse(res, 400, "ids array is required");
    }

    try {
        await questionBankServices.bulkApproveQuestions(ids, updatedBy);
        return SuccessResponse(res, 200, "Questions approved successfully");
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function bulkReject(req, res) {
    const { ids } = req.body;
    const updatedBy = req.user.userId;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return ErrorResponse(res, 400, "ids array is required");
    }

    try {
        await questionBankServices.bulkRejectQuestions(ids, updatedBy);
        return SuccessResponse(res, 200, "Questions rejected successfully");
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function getSingleQuestion(req, res) {
    try {
        const { id } = req.params;
        const result = await questionBankServices.getSingleQuestion(id);

        if (result) {
            return SuccessResponse(res, 200, "Question fetched successfully", result);
        } else {
            return ErrorResponse(res, 404, "Question not found in bank");
        }
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function updateQuestion(req, res) {
    try {
        const { id } = req.body;
        if (!id) {
            return ErrorResponse(res, 400, "id is required in body");
        }
        const updatedBy = req.user.userId;
        const result = await questionBankServices.updateQuestion(id, req.body, updatedBy);

        return SuccessResponse(res, 200, "Question updated successfully", result);
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function deleteQuestion(req, res) {
    try {
        const { id } = req.params;
        if (!id) {
            return ErrorResponse(res, 400, "id is required");
        }
        const deleted = await questionBankServices.deleteQuestion(id);
        if (deleted) {
            return SuccessResponse(res, 200, `Delete successful for question ID ${id}`);
        } else {
            return ErrorResponse(res, 404, "Question not found in bank");
        }
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function getMyQuestions(req, res) {
    const validation = await validateEmployeeUser(req, res);
    if (!validation.valid) {
        return ErrorResponse(res, validation.status, validation.message);
    }
    const { userId } = validation;
    const { page = 1, limit = 10, type, difficulty, bloom, marks, subjectId, status } = req.query;
    const offset = (page - 1) * limit;

    try {
        const result = await questionBankServices.getQuestions(
            { type, difficulty, bloom, marks, createdBy: userId, subjectId, status },
            { limit, offset }
        );

        return SuccessResponse(res, 200, "Questions fetched successfully", result.questions, {
            total: result.total,
            limit: parseInt(limit, 10),
            page: parseInt(page, 10)
        });
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function getMyQuestionsCount(req, res) {
    const validation = await validateEmployeeUser(req, res);
    if (!validation.valid) {
        return ErrorResponse(res, validation.status, validation.message);
    }
    const { userId } = validation;
    const { type, difficulty, bloom, marks, subjectId, status } = req.query;

    try {
        const result = await questionBankServices.countQuestions(
            { type, difficulty, bloom, marks, createdBy: userId, subjectId, status }
        );

        return SuccessResponse(res, 200, "Question count fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function getMySingleQuestion(req, res) {
    const validation = await validateEmployeeUser(req, res);
    if (!validation.valid) {
        return ErrorResponse(res, validation.status, validation.message);
    }
    const { userId } = validation;
    try {
        const { id } = req.params;
        const result = await questionBankServices.getSingleQuestion(id, userId);

        if (result) {
            return SuccessResponse(res, 200, "Question fetched successfully", result);
        } else {
            return ErrorResponse(res, 404, "Question not found in bank");
        }
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function updateMyQuestion(req, res) {
    const validation = await validateEmployeeUser(req, res);
    if (!validation.valid) {
        return ErrorResponse(res, validation.status, validation.message);
    }
    const { userId } = validation;
    try {
        const { id } = req.body;
        if (!id) {
            return ErrorResponse(res, 400, "id is required in body");
        }
        const result = await questionBankServices.updateQuestion(id, req.body, userId, userId);

        if (result[0] > 0) {
            return SuccessResponse(res, 200, "Question updated successfully", result);
        } else {
            return ErrorResponse(res, 404, "Question not found or unauthorized");
        }
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}

export async function deleteMyQuestion(req, res) {
    const validation = await validateEmployeeUser(req, res);
    if (!validation.valid) {
        return ErrorResponse(res, validation.status, validation.message);
    }
    const { userId } = validation;
    try {
        const { id } = req.params;
        if (!id) {
            return ErrorResponse(res, 400, "id is required");
        }
        const deleted = await questionBankServices.deleteQuestion(id, userId);
        if (deleted) {
            return SuccessResponse(res, 200, `Delete successful for question ID ${id}`);
        } else {
            return ErrorResponse(res, 404, "Question not found or unauthorized");
        }
    } catch (error) {
        return ErrorResponse(res, 500, error.message);
    }
}
