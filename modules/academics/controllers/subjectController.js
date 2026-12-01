import * as subjectService from '../services/subjectService.js';
import * as examStructureScheduleServices from '../../examination/services/examStructureScheduleMappingServices.js';
import { ErrorResponse, SuccessResponse } from '../../../utility/response.js';
import { getAcademicYearId } from '../../../utility/requestContext.js';

export const getAllSubjects = async (req, res) => {
  try {
    const filter = { ...req.query };

    const result = await subjectService.getAllSubjects(filter);
    SuccessResponse(res, 200, 'Subjects fetched successfully', result);
  } catch (error) {
    console.error('Error in getAllSubjects controller:', error);
    ErrorResponse(res, 500, 'Error fetching subjects', error);
  }
};

export const setSubjectTerms = async (req, res) => {
  try {
    const termsArray = req.body;
    const result = await subjectService.setSubjectTerms(termsArray);
    return res.status(200).send({ data: result, success: true, message: 'Subject terms updated successfully' });
  } catch (error) {
    console.error('Error in setSubjectTerms controller:', error);
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).send({ error: error.message, success: false });
  }
};

export const getSubjectsWithExamSchedule = async (req, res) => {
  try {
    const { examSetupTypeTermId, sessionId } = req.query;
    const academicYearId = getAcademicYearId();

    const result = await examStructureScheduleServices.getSubjectsWithExamSchedule(
      examSetupTypeTermId,
      academicYearId,
      sessionId
    );

    return SuccessResponse(res, 200, 'Subjects with exam schedule fetched successfully', result);
  } catch (error) {
    console.error('Error in getSubjectsWithExamSchedule controller:', error);
    return ErrorResponse(res, 500, error.message);
  }
};

export const deleteSubject = async (req, res) => {
  try {
    const { subjectId } = req.query; // assuming passed as query param or req.params if you change route
    
    if (!subjectId) {
      return ErrorResponse(res, 400, 'subjectId is required');
    }

    const result = await subjectService.deleteSubject(subjectId);
    
    if (result) {
      return SuccessResponse(res, 200, 'Subject deleted successfully', result);
    } else {
      return ErrorResponse(res, 404, 'Subject not found or could not be deleted');
    }
  } catch (error) {
    console.error('Error in deleteSubject controller:', error);
    const statusCode = error.statusCode || 500;
    return ErrorResponse(res, statusCode, error.message);
  }
};
