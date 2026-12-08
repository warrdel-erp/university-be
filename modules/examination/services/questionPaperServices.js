import * as questionPaperRepository from "../repository/questionPaperRepository.js";
import * as questionPaperBlueprintRepository from "../repository/questionPaperBlueprintRepository.js";
import * as questionBankRepository from "../repository/questionBankRepository.js";
import * as subjectRepository from "../../../modules/academics/repository/subjectRepository.js";
import { questionStatus } from "../../../constant.js";
import sequelize from "../../../database/sequelizeConfig.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";

/**
 * Calculates total marks from all sections of a question paper.
 * Sums the actual marks of each individual question across all sections.
 * @param {Array} questionPaper - Array of section objects
 * @returns {number}
 */
function calculateTotalMarks(questionPaper) {
    if (!Array.isArray(questionPaper)) return 0;
    return questionPaper.reduce((total, section) => {
        if (!Array.isArray(section.questions)) return total;
        return total + section.questions.reduce((sectionTotal, question) => {
            return sectionTotal + (question.marks || 0);
        }, 0);
    }, 0);
}

export async function addQuestionPaper(questionPaperData, createdBy, updatedBy) {
    const { examScheduleId } = questionPaperData;

    // 1. Check if examSchedule exists
    const examSchedule = await questionPaperRepository.getExamScheduleById(examScheduleId);
    if (!examSchedule) {
        throw new Error(`Exam schedule with id ${examScheduleId} not found`);
    }

    questionPaperData.createdBy = createdBy;
    questionPaperData.updatedBy = updatedBy;
    questionPaperData.totalMarks = calculateTotalMarks(questionPaperData.questionPaper);
    return withAuditEvent(AUDIT_EVENTS.QUESTION_PAPER_CREATE, async ({ transaction }) => {
        return await questionPaperRepository.addQuestionPaper(questionPaperData, { transaction });
    });
}

export async function getQuestionPapers(filters, pagination) {
    const { total, questionPapers } = await questionPaperRepository.getQuestionPapers(filters, pagination);
    
    const transformedPapers = questionPapers.map(paperRecord => {
        const paper = paperRecord.toJSON ? paperRecord.toJSON() : paperRecord;
        return transformQuestionPaper(paper, paper.examSchedule);
    });

    return { total, questionPapers: transformedPapers };
}

function transformQuestionPaper(paper, schedule) {
    let sections = [];
    if (paper.questionPaper) {
        let parsed = paper.questionPaper;
        if (typeof parsed === "string") {
            try {
                parsed = JSON.parse(parsed);
            } catch (err) {
                throw new Error("Invalid question paper JSON structure");
            }
        }
        if (Array.isArray(parsed)) {
            sections = parsed.map(section => {
                const questions = Array.isArray(section.questions)
                    ? section.questions.map(q => {
                        const {
                            universityId,
                            subjectId,
                            content,
                            status,
                            createdBy,
                            updatedBy,
                            createdAt,
                            updatedAt,
                            Answer,
                            answer,
                            ...rest
                        } = q;
                        return {
                            ...rest,
                            answer: Answer !== undefined ? Answer : answer
                        };
                    })
                    : [];
                return {
                    sectionName: section.sectionName,
                    typeOfQuestions: section.typeOfQuestions,
                    marksPerQuestion: section.marksPerQuestion,
                    questions
                };
            });
        }
    }

    let transformedSchedule = null;
    if (schedule) {
        const plainSched = schedule.get ? schedule.get({ plain: true }) : schedule;
        transformedSchedule = {
            examScheduleId: plainSched.examScheduleId,
            subjectId: plainSched.subjectId,
            term: plainSched.term,
            academicYearId: plainSched.academicYearId,
            sessionId: plainSched.sessionId,
            examinationSessionId: plainSched.examinationSessionId,
            examinationSessionSlotId: plainSched.examinationSessionSlotId,
            examDate: plainSched.examDate,
            examTime: plainSched.examTime,
            type: plainSched.type,
            duration: plainSched.duration != null ? Number(plainSched.duration) : null,
            maximumMarks: plainSched.maximumMarks != null ? Number(plainSched.maximumMarks) : null,
            examName: plainSched.examinationSession?.sessionName ?? null,
            examinationSessionName: plainSched.examinationSession?.sessionName ?? null
        };
    }

    return {
        id: paper.id,
        name: paper.name,
        examScheduleId: paper.examScheduleId,
        blueprintId: paper.blueprintId,
        parentId: paper.parentId ?? null,
        parentQuestionPaper: paper.parentQuestionPaper
            ? {
                id: paper.parentQuestionPaper.id,
                name: paper.parentQuestionPaper.name,
            }
            : null,
        status: paper.status,
        remarks: paper.remarks ?? null,
        totalMarks: paper.totalMarks,
        duration: transformedSchedule?.duration ?? null,
        maximumMarks: transformedSchedule?.maximumMarks ?? null,
        sections,
        creator: paper.creator || null,
        examSchedule: transformedSchedule,
        createdAt: paper.createdAt,
        updatedAt: paper.updatedAt
    };
}

export async function getSingleQuestionPaper(id, ownerId = null) {
    const paper = await questionPaperRepository.getSingleQuestionPaper(id, ownerId);
    if (!paper) return null;

    return transformQuestionPaper(paper, paper.examSchedule);
}

export async function updateQuestionPaper(id, questionPaperData, updatedBy, ownerId = null) {
    questionPaperData.updatedBy = updatedBy;
    if (Array.isArray(questionPaperData.questionPaper)) {
        questionPaperData.totalMarks = calculateTotalMarks(questionPaperData.questionPaper);
    }
    return withAuditEvent(AUDIT_EVENTS.QUESTION_PAPER_UPDATE, async ({ transaction }) => {
        return await questionPaperRepository.updateQuestionPaper(id, questionPaperData, transaction, ownerId);
    });
}

export async function deleteQuestionPaper(id, ownerId = null) {
    return withAuditEvent(AUDIT_EVENTS.QUESTION_PAPER_DELETE, async ({ transaction }) => {
        return await questionPaperRepository.deleteQuestionPaper(id, ownerId, { transaction });
    });
}

export async function cloneQuestionPaper(sourceId, cloneData, createdBy, updatedBy, ownerId = null) {
    const sourcePaper = await questionPaperRepository.getSingleQuestionPaper(sourceId, ownerId);
    if (!sourcePaper) {
        return null;
    }

    const targetExamScheduleId = cloneData.examScheduleId || sourcePaper.examScheduleId;
    const examSchedule = await questionPaperRepository.getExamScheduleById(targetExamScheduleId);
    if (!examSchedule) {
        const error = new Error(`Exam schedule with id ${targetExamScheduleId} not found`);
        error.statusCode = 404;
        throw error;
    }

    const newName = cloneData.name?.trim() || `${sourcePaper.name} (Copy)`;
    const newBlueprintId = cloneData.blueprintId !== undefined ? cloneData.blueprintId : sourcePaper.blueprintId;

    let finalSections = [];
    if (cloneData.questionPaper && Array.isArray(cloneData.questionPaper) && cloneData.questionPaper.length > 0) {
        finalSections = cloneData.questionPaper;
    } else {
        finalSections = Array.isArray(sourcePaper.questionPaper) ? sourcePaper.questionPaper : [];
    }

    const totalMarks = calculateTotalMarks(finalSections);
    const remarks = cloneData.remarks !== undefined ? cloneData.remarks : sourcePaper.remarks;

    const newPaperData = {
        name: newName,
        examScheduleId: targetExamScheduleId,
        blueprintId: newBlueprintId,
        parentId: sourcePaper.id,
        status: questionStatus[0],
        finalApproval: "Pending",
        questionPaper: finalSections,
        totalMarks,
        remarks: remarks || null,
        createdBy,
        updatedBy
    };

    const createdRecord = await questionPaperRepository.addQuestionPaper(newPaperData);
    return await getSingleQuestionPaper(createdRecord.id, ownerId ? createdBy : null);
}

export async function generateQuestionPaper(name, blueprintId, examScheduleId, numberOfPapers, createdBy, updatedBy) {
    return withAuditEvent(AUDIT_EVENTS.QUESTION_PAPER_GENERATE, async ({ transaction }) => {
        // 1. Fetch blueprint
        const blueprintRecord = await questionPaperBlueprintRepository.getBlueprintById(blueprintId);
        if (!blueprintRecord) {
            throw new Error(`Blueprint with id ${blueprintId} not found`);
        }
        let blueprintSections = blueprintRecord.blueprint;
        if (typeof blueprintSections === 'string') {
            try {
                blueprintSections = JSON.parse(blueprintSections);
            } catch (e) {
                throw new Error("Invalid blueprint format in database.");
            }
        }

        // 2. Fetch exam schedule
        const examSchedule = await questionPaperRepository.getExamScheduleById(examScheduleId);
        if (!examSchedule) {
            throw new Error(`Exam schedule with id ${examScheduleId} not found`);
        }

        const generatedPapers = [];

        // Loop for the requested number of papers
        for (let i = 0; i < numberOfPapers; i++) {
            // 3. For each section, select questions
            const generatedPaper = [];
            for (const section of blueprintSections) {
                const { typeOfQuestions, totalQuestions, marksPerQuestion, sectionName } = section;

                // Randomly fetch approved questions from bank
                const questions = await questionBankRepository.getRandomQuestions(
                    blueprintRecord.subjectId,
                    typeOfQuestions,
                    marksPerQuestion,
                    totalQuestions
                );

                if (questions.length < totalQuestions) {
                    const error = new Error(`Not enough approved questions found for section ${sectionName}. Expected ${totalQuestions}, got ${questions.length}`);
                    error.statusCode = 400;
                    throw error;
                }

                generatedPaper.push({
                    sectionName,
                    typeOfQuestions,
                    marksPerQuestion,
                    questions: questions, // Full objects
                });
            }

            // 4. Create question paper data object
            const currentName = numberOfPapers > 1 ? `${name} - Version ${i + 1}` : name;

            const questionPaperData = {
                name: currentName,
                examScheduleId,
                blueprintId,
                questionPaper: generatedPaper,
                totalMarks: calculateTotalMarks(generatedPaper),
                createdBy,
                updatedBy
            };

            const result = await questionPaperRepository.addQuestionPaper(questionPaperData, { transaction });
            generatedPapers.push(result);
        }

        return generatedPapers;
    });
}

export async function approveQuestionPaper({ questionPaperId, status, remarks, updatedBy }) {
    return withAuditEvent(AUDIT_EVENTS.QUESTION_PAPER_APPROVE, async ({ transaction }) => {
        const questionPaperRecord = await questionPaperRepository.getSingleQuestionPaper(questionPaperId);
        if (!questionPaperRecord) {
            const error = new Error(`Question paper with id ${questionPaperId} not found`);
            error.statusCode = 404;
            throw error;
        }

        // 1. Fetch/verify its examScheduleId
        const examSchedule = await questionPaperRepository.getExamScheduleById(questionPaperRecord.examScheduleId);
        if (!examSchedule) {
            const error = new Error(`Exam schedule not found for question paper ${questionPaperId}`);
            error.statusCode = 404;
            throw error;
        }

        // 2. Verify the paper is in a state where COE is allowed to approve or reject it
        if (!["Pending", "Approved", "Rejected"].includes(questionPaperRecord.status)) {
            const error = new Error(`Question paper cannot be approved/rejected in its current status: ${questionPaperRecord.status}`);
            error.statusCode = 400;
            throw error;
        }

        if (status === "Approved") {
            const { subjectId } = examSchedule;
            const subject = await subjectRepository.getSubjectById(subjectId);
            if (!subject) {
                const error = new Error(`Subject with id ${subjectId} not found`);
                error.statusCode = 404;
                throw error;
            }

            // Iterate through sections and questions to add/update in bank
            const sections = questionPaperRecord.questionPaper;
            if (sections && Array.isArray(sections)) {
                for (const section of sections) {
                    if (section.questions && Array.isArray(section.questions)) {
                        for (const question of section.questions) {
                            if (question.id) {
                                // Update status for existing bank questions
                                await questionBankRepository.updateQuestion(question.id, { status: "Approved", updatedBy }, null, { transaction });
                            } else {
                                // Create new entries for questions not in bank
                                const questionData = {
                                    type: section.typeOfQuestions || question.type,
                                    difficulty: question.difficulty,
                                    bloom: question.bloom,
                                    marks: question.marks,
                                    question: question.question,
                                    Answer: question.Answer,
                                    content: question.content,
                                    subjectId,
                                    status: "Approved",
                                    createdBy: updatedBy,
                                    updatedBy
                                };
                                await questionBankRepository.addQuestion(questionData, { transaction });
                            }
                        }
                    }
                }
            }
        }

        // 3. Update only that Question Paper status and remarks
        return await questionPaperRepository.updateQuestionPaper(questionPaperId, {
            status,
            remarks: remarks || null,
            updatedBy
        }, transaction);
    });
}

export async function approvefinalpaper({ examScheduleId, updatedBy }) {
    return withAuditEvent(AUDIT_EVENTS.QUESTION_PAPER_FINAL_APPROVE, async ({ transaction }) => {
        const approvedPapers = await questionPaperRepository.getApprovedQuestionPapersByScheduleId(examScheduleId, transaction);

        if (!approvedPapers || approvedPapers.length === 0) {
            const error = new Error("No approved question papers found for this exam schedule");
            error.statusCode = 400;
            throw error;
        }

        const randomIndex = Math.floor(Math.random() * approvedPapers.length);
        const selectedPaper = approvedPapers[randomIndex];

        for (const paper of approvedPapers) {
            const finalApproval = (paper.id === selectedPaper.id) ? "Approved" : "Rejected";
            await questionPaperRepository.updateQuestionPaper(paper.id, {
                finalApproval,
                updatedBy
            }, transaction);
        }

        return {
            totalApprovedPool: approvedPapers.length,
        };
    });
}