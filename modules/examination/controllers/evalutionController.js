import * as evaluationService from "../services/evalutionService.js";
import { validateEmployeeUser } from "../../../utility/employeeValidation.js";

function belongsToUser(evaluation, userId) {
    if (!evaluation) {
        return false;
    }

    const row = evaluation.get ? evaluation.get({ plain: true }) : evaluation;
    const evaluationUserId = row.userId || (row.user ? row.user.userId : null);
    return Number(evaluationUserId) === Number(userId);
}

export async function addEvaluation(req, res) {
    const { evalutions } = req.body;

    const createdBy = req.user.userId;
    const updatedBy = req.user.userId;
    try {
        if (!Array.isArray(evalutions) || evalutions.length === 0) {
            return res.status(400).send("evalutions array is required");
        }

        const result = await evaluationService.addEvaluation(evalutions, createdBy, updatedBy);

        res.status(201).json({
            message: "evaluations added successfully",
            data: result
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getAllEvaluation(req, res) {
    const { examSetupTypeId } = req.query;
    try {
        const evaluation = await evaluationService.getEvaluationDetails(examSetupTypeId);
        res.status(200).json(evaluation);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getMyEvaluation(req, res) {
    const { examSetupTypeId } = req.query;
    try {
        const validation = await validateEmployeeUser(req, res);
        if (!validation.valid) {
            return res.status(validation.status).json({ message: validation.message });
        }
        if (!validation.employeeRecord) {
            return res.status(200).json([]);
        }

        const evaluations = await evaluationService.getEvaluationDetails(examSetupTypeId);
        const myEvaluations = [];

        for (const item of evaluations) {
            if (belongsToUser(item, validation.userId)) {
                myEvaluations.push(item);
            }
        }

        res.status(200).json(myEvaluations);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function getSingleEvaluationDetails(req, res) {
    try {
        const { evaluationId } = req.query;
        const evaluation = await evaluationService.getSingleEvaluationDetails(evaluationId);
        if (evaluation) {
            res.status(200).json(evaluation);
        } else {
            res.status(404).json({ message: "evaluation not found" });
        }
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function updateEvaluation(req, res) {
    try {
        const { evalutionId } = req.body
        if (!(evalutionId)) {
            return res.status(400).send('evaluationId is required')
        }
        const updatedBy = req.user.userId;
        const updatedEvaluations = await evaluationService.updateEvaluation(evalutionId, req.body, updatedBy);
        res.status(200).json({ message: "evaluation update succesfully", updatedEvaluations });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}

export async function deleteEvaluation(req, res) {
    try {
        const { evaluationId } = req.query;
        if (!evaluationId) {
            return res.status(400).json({ message: "evaluationId is required" });
        }
        const deleted = await evaluationService.deleteEvaluation(evaluationId);
        if (deleted) {
            res.status(200).json({ message: `Delete successful for evaluation ID ${evaluationId}` });
        } else {
            res.status(404).json({ message: "evaluation not found" });
        }
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
}
