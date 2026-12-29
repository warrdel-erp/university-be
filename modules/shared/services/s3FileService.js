import { v4 as uuidv4 } from "uuid";
import path from "path";
import * as s3FileRepository from "../repository/s3FileRepository.js";
import * as examSessionAnswerSheetRepository from "../../../modules/examination/repository/examSessionAnswerSheetRepository.js";
import * as s3Helper from "../../../utility/s3Helper.js";
import * as model from "../../../models/index.js";
import { getTenantStore } from "../../../utility/requestContext.js";

// Extensible validation configurations for file size and MIME type by entityType
export const UPLOAD_CONFIGS = {
  student_photo: {
    maxSizeBytes: 5 * 1024 * 1024, // 5MB
    allowedMimes: ["image/jpeg", "image/png", "image/jpg"],
  },
  employee_document: {
    maxSizeBytes: 20 * 1024 * 1024, // 20MB
    allowedMimes: ["application/pdf", "image/jpeg", "image/png", "image/jpg"],
  },
  EXAM_SESSION_PDF_UPLOAD: {
    maxSizeBytes: 10 * 1024 * 1024 * 1024, // 10 GB (large bulk scanned exam sheets)
    allowedMimes: ["application/pdf"],
  },
  answer_sheet: {
    maxSizeBytes: 100 * 1024 * 1024, // 100MB per sheet / annotated PDF
    allowedMimes: ["application/pdf"],
  },
  lecture: {
    maxSizeBytes: 50 * 1024 * 1024, // 50MB
    allowedMimes: [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/csv",
    ],
  },
  lesson: {
    maxSizeBytes: 50 * 1024 * 1024, // 50MB
    allowedMimes: [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/csv",
    ],
  },
  library_book: {
    maxSizeBytes: 50 * 1024 * 1024,
    allowedMimes: ["image/jpeg", "image/png", "image/jpg"],
  },
  general: {
    maxSizeBytes: 50 * 1024 * 1024, // 50MB
    allowedMimes: [
      "image/jpeg",
      "image/png",
      "image/jpg",
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/csv",
    ],
  },
};

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "text/csv": ".csv",
};

/**
 * Validates request payload and generates a PUT signed URL for upload.
 */
export async function generateUploadUrl(user, fileData) {
  const { entityType, entityId, fileName, fileSize, mimeType, companyId } = fileData;

  // Validate that examinationSession exists when uploading a bulk answer sheet PDF
  if (entityType === "EXAM_SESSION_PDF_UPLOAD" && entityId) {
    const examinationSessionId = Number(entityId);
    const examinationSession = await model.examinationSessionModel.findByPk(examinationSessionId);
    if (!examinationSession) {
      const err = new Error(`Examination session with ID ${examinationSessionId} not found.`);
      err.statusCode = 404;
      throw err;
    }
  }

  // 1. Resolve validation rules for entityType
  const config = UPLOAD_CONFIGS[entityType] || UPLOAD_CONFIGS.general;

  // 2. Validate file size
  if (fileSize > config.maxSizeBytes) {
    const err = new Error(
      `File size (${(fileSize / (1024 * 1024)).toFixed(2)} MB) exceeds maximum allowed size for ${entityType} (${(config.maxSizeBytes / (1024 * 1024)).toFixed(0)} MB)`,
    );
    err.statusCode = 400;
    throw err;
  }

  // 3. Validate MIME type
  if (!config.allowedMimes.includes(mimeType)) {
    const err = new Error(`MIME type '${mimeType}' is not allowed for ${entityType}.`);
    err.statusCode = 400;
    throw err;
  }

  // 4. Access Control check
  // Verify user has access to the target company context
  const { instituteId, universityId, defaultRole } = getTenantStore();
  const targetCompanyId = Number(companyId || instituteId || universityId);
  const userRole = defaultRole || user.role || "";
  const isAuthorized =
    (userRole?.toLowerCase() === "admin" && !instituteId && !universityId) ||
    Number(instituteId) === targetCompanyId ||
    Number(universityId) === targetCompanyId;

  if (!isAuthorized) {
    const err = new Error("Access Denied: You do not have permissions for the specified company/institute context.");
    err.statusCode = 403;
    throw err;
  }

  // 5. Generate a unique S3 key with prefix based on environment and client
  const rawExt = path.extname(fileName || "");
  const ext = rawExt || MIME_TO_EXT[mimeType] || ".bin";
  const envPrefix = process.env.NODE_ENV === "production" ? "prod" : "stage";
  const uuid = uuidv4();
  const clientId = user.clientId || universityId || "unknown";
  const s3Key = `${envPrefix}/${clientId}/${uuid}${ext}`;

  // 6. Request pre-signed URL from S3 helper
  const uploadUrl = await s3Helper.getUploadSignedUrl(s3Key, mimeType);

  // 7. Save record in database with state "pending"
  const fileRecord = await s3FileRepository.createS3FileEntry({
    entityType,
    entityId: entityId ? String(entityId) : null,
    companyId: targetCompanyId,
    size: fileSize,
    mime: mimeType,
    status: "pending",
    s3Key,
    originalName: fileName || null,
    createdBy: user.userId,
  });

  return {
    fileUploadId: fileRecord.id,
    s3Key: fileRecord.s3Key,
    uploadUrl,
    metadata: {
      entityType: fileRecord.entityType,
      entityId: fileRecord.entityId,
      companyId: fileRecord.companyId,
      status: fileRecord.status,
    },
  };
}

/**
 * Confirms upload by verifying existence and metadata in S3 and changing status to active.
 */
export async function confirmUpload(user, fileUploadId) {
  // 1. Fetch file record from database
  const fileRecord = await s3FileRepository.getS3FileById(fileUploadId);
  if (!fileRecord) {
    const err = new Error("File upload record not found.");
    err.statusCode = 404;
    throw err;
  }

  if (fileRecord.status === "active") {
    return fileRecord; // Already confirmed
  }

  // 2. Access Control check: Ensure user is authorized to modify files for this tenant
  const { instituteId, universityId, defaultRole } = getTenantStore();
  const targetCompanyId = Number(fileRecord.companyId);
  const userRole = defaultRole || user.role || "";
  const isAuthorized =
    (userRole?.toLowerCase() === "admin" && !instituteId && !universityId) ||
    Number(instituteId) === targetCompanyId ||
    Number(universityId) === targetCompanyId ||
    fileRecord.createdBy === user.userId;

  if (!isAuthorized) {
    const err = new Error("Access Denied: You are not authorized to confirm this upload.");
    err.statusCode = 403;
    throw err;
  }

  // 3. Verify object in S3 using HeadObject
  const s3Metadata = await s3Helper.verifyFileInS3(fileRecord.s3Key);

  // 4. Validate that S3 size does not exceed max allowed configuration for this entityType
  const config = UPLOAD_CONFIGS[fileRecord.entityType] || UPLOAD_CONFIGS.general;
  if (s3Metadata.size > config.maxSizeBytes) {
    const err = new Error(
      `Actual file size in storage (${(s3Metadata.size / (1024 * 1024)).toFixed(2)} MB) exceeds allowed limit.`,
    );
    err.statusCode = 400;
    throw err;
  }


  // 5. Update database record with final size, type and mark status as active
  await s3FileRepository.updateS3File(fileUploadId, {
    status: "active",
    size: s3Metadata.size, // override size with actual verified storage size
    mime: s3Metadata.mime || fileRecord.mime, // use verified mime if returned, or keep original
  });

  // Link to ExaminationSession if this is a bulk answer sheet PDF
  if (fileRecord.entityType === "EXAM_SESSION_PDF_UPLOAD" && fileRecord.entityId) {
    const examinationSessionId = Number(fileRecord.entityId);
    const { instituteId, universityId } = getTenantStore();

    const existingLink = await examSessionAnswerSheetRepository.findByS3FileId(fileUploadId);
    if (existingLink) {
      console.log(
        `[confirmUpload] S3 File ID ${fileUploadId} is already linked to an examination session. Skipping duplicate link.`,
      );
    } else {
      await examSessionAnswerSheetRepository.create({
        examinationSessionId,
        s3FileId: fileUploadId,
        instituteId: Number(instituteId),
        universityId: Number(universityId),
        createdBy: user.userId,
      });
      console.log(
        `[confirmUpload] Successfully linked S3 File ID ${fileUploadId} to Examination Session ID ${examinationSessionId}`,
      );
    }
  }

  // Fetch and return the updated record
  const updatedRecord = await s3FileRepository.getS3FileById(fileUploadId);
  return updatedRecord;
}

/**
 * Retrieves all files stored in the DB.
 */
export async function getAllFilesFromDB() {
  return await s3FileRepository.getAllS3Files();
}

/**
 * Retrieves all files directly from the S3 bucket.
 */
export async function getAllFilesFromS3() {
  return await s3Helper.listFilesInS3();
}

/**
 * Generates a pre-signed URL for downloading/viewing a file from S3.
 */
export async function getDownloadUrl(user, fileUploadId) {
  const fileRecord = await s3FileRepository.getS3FileById(fileUploadId);
  if (!fileRecord) {
    const err = new Error("File upload record not found.");
    err.statusCode = 404;
    throw err;
  }

  // Access Control check
  const { instituteId, universityId, defaultRole } = getTenantStore();
  const targetCompanyId = Number(fileRecord.companyId);
  const userRole = defaultRole || user.role || "";
  const isAuthorized =
    (userRole?.toLowerCase() === "admin" && !instituteId && !universityId) ||
    Number(instituteId) === targetCompanyId ||
    Number(universityId) === targetCompanyId ||
    fileRecord.createdBy === user.userId;

  if (!isAuthorized) {
    const err = new Error("Access Denied: You are not authorized to view this file.");
    err.statusCode = 403;
    throw err;
  }

  const downloadUrl = await s3Helper.getDownloadSignedUrl(fileRecord.s3Key);
  return {
    fileUploadId: fileRecord.id,
    downloadUrl,
    mime: fileRecord.mime,
    originalName: fileRecord.originalName,
  };
}
