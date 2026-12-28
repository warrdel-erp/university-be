import * as studentHallTicketServices from "../services/studentHallTicketServices.js";
import { SuccessResponse, ErrorResponse } from "../../../utility/response.js";

export async function getStudentsForExaminationSession(req, res) {
    try {
        const { examinationSessionId } = req.params;
        const result = await studentHallTicketServices.getStudentsForExaminationSession(examinationSessionId, req.query, req.user);
        if (result && typeof result === "object" && "rows" in result) {
            return SuccessResponse(res, 200, "Students fetched successfully", result.rows, {
                total: result.total,
                page: result.page,
                limit: result.limit,
                totalPages: result.totalPages,
            });
        }
        return SuccessResponse(res, 200, "Students fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function getHallTicketEligibilityOverview(req, res) {
    try {
        const { examinationSessionId } = req.params;
        const result = await studentHallTicketServices.getHallTicketEligibilityOverview(examinationSessionId, req.query);
        return SuccessResponse(res, 200, "Hall ticket eligibility overview fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function getHallTicketSummary(req, res) {
    try {
        const { examinationSessionId } = req.params;
        const result = await studentHallTicketServices.getHallTicketSummary(examinationSessionId, req.query);
        return SuccessResponse(res, 200, "Hall ticket summary fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function generateHallTickets(req, res) {
    try {
        const result = await studentHallTicketServices.generateHallTickets({
            examinationSessionId: Number(req.body.examinationSessionId),
            studentIds: req.body.studentIds,
            user: req.user
        });
        return SuccessResponse(res, 201, "Hall tickets generated successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function regenerateHallTickets(req, res) {
    try {
        const result = await studentHallTicketServices.regenerateHallTickets({
            examinationSessionId: Number(req.body.examinationSessionId),
            studentIds: req.body.studentIds,
            user: req.user,
        });
        return SuccessResponse(res, 200, "Hall tickets regenerated successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function getHallTicketHistory(req, res) {
    try {
        const result = await studentHallTicketServices.getHallTicketHistory(
            req.params.examinationSessionId,
            req.params.studentId,
        );
        return SuccessResponse(res, 200, "Hall ticket history fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function getAllHallTickets(req, res) {
    try {
        const result = await studentHallTicketServices.getAllHallTicketsForUser(req.query, req.user);
        return SuccessResponse(res, 200, "Hall tickets fetched successfully", result.rows, {
            total: result.total,
            limit: result.limit,
            page: result.page,
        });
    } catch (error) {
        return ErrorResponse(res, 500, error.message || "Internal Server Error");
    }
}

export async function getHallTicketById(req, res) {
    try {
        const result = await studentHallTicketServices.getHallTicketById(req.params.id);
        if (!result) return ErrorResponse(res, 404, "Hall ticket not found");
        return SuccessResponse(res, 200, "Hall ticket fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, 500, error.message || "Internal Server Error");
    }
}

export async function previewStudentHallTicket(req, res) {
    try {
        const result = await studentHallTicketServices.previewStudentHallTicket(
            req.params.examinationSessionId,
            req.params.studentId,
            req.user,
        );
        return SuccessResponse(res, 200, "Hall ticket preview fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function getHallTicketByQr(req, res) {
    try {
        const examScheduleId =
            req.query.examScheduleId != null ? Number(req.query.examScheduleId) : null;
        const result = await studentHallTicketServices.getHallTicketDetailsByQr(
            req.query.qr,
            { examScheduleId },
        );
        if (!result) return ErrorResponse(res, 404, "Hall ticket not found");
        return SuccessResponse(res, 200, "Hall ticket fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, 500, error.message || "Internal Server Error");
    }
}

export async function blockHallTicket(req, res) {
    try {
        const result = await studentHallTicketServices.blockHallTicket(req.params.id);
        return SuccessResponse(res, 200, "Hall ticket blocked successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function publishHallTickets(req, res) {
    try {
        const result = await studentHallTicketServices.publishHallTickets(req.body);
        return SuccessResponse(res, 200, "Hall tickets published successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}



export async function getStudentEligibilityDetails(req, res) {
    try {
        const result = await studentHallTicketServices.getStudentEligibilityDetails(req.params.examinationSessionId, req.params.studentId);
        return SuccessResponse(res, 200, "Student eligibility details fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function getReviewDetails(req, res) {
    try {
        const result = await studentHallTicketServices.getReviewDetails({
            studentId: req.params.studentId,
            examinationSessionId: req.query.examinationSessionId,
        });
        return SuccessResponse(res, 200, "Hall ticket review details fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}


export async function markAsEligible(req, res) {
    try {
        const { examinationSessionId, studentIds } = req.body;
        
        const data = await studentHallTicketServices.markAsEligible({
            examinationSessionId,
            studentIds,
            user: req.user
        });

        return SuccessResponse(res, 200, "Eligibility approved successfully", data);
    } catch (error) {
        console.error("Error in markAsEligible:", error.message);
        return ErrorResponse(res, error.statusCode || 500, error.message || "Failed to approve eligibility");
    }
}

export async function getStudentsByReviewReasons(req, res) {
    try {
        const { examinationSessionId, courseId, sessionId, term, filters, page, limit, selections, search } = req.query;
        const result = await studentHallTicketServices.getStudentsByReviewReasons(examinationSessionId, {
            courseId,
            sessionId,
            term,
            filters,
            page,
            limit,
            selections,
            search,
        });
        return SuccessResponse(res, 200, "Students matching review filters fetched successfully", result.rows, {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: result.totalPages,
        });
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function previewTemporaryRollNumbers(req, res) {
    try {
        const result = await studentHallTicketServices.previewTemporaryRollNumbers({
            examinationSessionId: Number(req.params.examinationSessionId),
            prefix: req.query.prefix,
            startCounter: Number(req.query.startCounter),
            studentIds: req.query.studentIds,
            selections: req.query.selections,
        });
        return SuccessResponse(res, 200, "Temporary roll number preview fetched successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function assignTemporaryRollNumbers(req, res) {
    try {
        const result = await studentHallTicketServices.assignTemporaryRollNumbers({
            examinationSessionId: Number(req.body.examinationSessionId),
            prefix: req.body.prefix,
            startCounter: Number(req.body.startCounter),
            studentIds: req.body.studentIds,
            selections: req.body.selections,
            user: req.user,
        });
        return SuccessResponse(res, 200, "Temporary roll numbers assigned successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function updateTemporaryRollNumbers(req, res) {
    try {
        const result = await studentHallTicketServices.updateTemporaryRollNumbers({
            examinationSessionId: Number(req.body.examinationSessionId),
            studentId: Number(req.body.studentId),
            temporaryRollNumber: req.body.temporaryRollNumber,
            user: req.user,
        });
        return SuccessResponse(res, 200, "Temporary roll number updated successfully", result);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}

export async function bulkPrintHallTickets(req, res) {
    try {
        const { examinationSessionId } = req.params;
        const result = await studentHallTicketServices.bulkPrintHallTickets(
            examinationSessionId,
            req.query,
        );

        const rawName = result.sessionName
            ? String(result.sessionName)
                  .replace(/[^a-zA-Z0-9._-]+/g, "_")
                  .replace(/^_+|_+$/g, "")
            : "";
        const fileLabel = rawName || `session_${examinationSessionId}`;
        const fileName = `hall_tickets_${fileLabel}_${result.count}.pdf`;

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${fileName}"`,
        );
        res.setHeader("Content-Length", result.pdfBuffer.length);
        res.setHeader("X-Hall-Ticket-Count", String(result.count));
        return res.status(200).send(result.pdfBuffer);
    } catch (error) {
        return ErrorResponse(res, error.statusCode || 500, error.message || "Internal Server Error");
    }
}
