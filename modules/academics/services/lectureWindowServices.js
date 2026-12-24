import * as lectureWindowRepository from "../repository/lectureWindowRepository.js";
import { withAuditEvent } from "../../../utility/audit/withAuditEvent.js";
import { AUDIT_EVENTS } from "../../../const/auditEvents.js";
import { getDownloadSignedUrl } from "../../../utility/s3Helper.js";

async function enrichS3FileRecord(fileRecord) {
  if (!fileRecord || typeof fileRecord !== "object") return null;
  const plain = fileRecord.get ? fileRecord.get({ plain: true }) : { ...fileRecord };
  if (plain.s3Key && !plain.url) {
    try {
      plain.url = await getDownloadSignedUrl(plain.s3Key);
    } catch (err) {
      console.warn("Failed to generate download url for s3Key:", plain.s3Key, err.message);
      plain.url = null;
    }
  }
  return plain;
}

async function enrichLectureWindowS3Files(window) {
  if (!window || typeof window !== "object") return window;
  const plain = window.get ? window.get({ plain: true }) : { ...window };
  plain.s3File = await enrichS3FileRecord(plain.s3File);
  if (Array.isArray(plain.lessons)) {
    plain.lessons = await Promise.all(
      plain.lessons.map(async (lesson) => {
        const plainLesson = lesson?.get ? lesson.get({ plain: true }) : { ...lesson };
        plainLesson.s3File = await enrichS3FileRecord(plainLesson.s3File);
        return plainLesson;
      }),
    );
  }
  return plain;
}

function assertValidDateRange(startDate, endDate) {
  if (new Date(startDate) > new Date(endDate)) {
    throw new Error("startDate cannot be after endDate");
  }
}

export async function addLectureWindow(data, createdBy, updatedBy) {
  assertValidDateRange(data.startDate, data.endDate);

  return await withAuditEvent(AUDIT_EVENTS.LECTURE_WINDOW_CREATE, async ({ transaction }) => {
    const lectureWindow = await lectureWindowRepository.addLectureWindow(
      {
        ...data,
        createdBy,
        updatedBy,
      },
      { transaction },
    );

    return lectureWindowRepository.getLectureWindowById(
      lectureWindow.lectureWindowId,
      data.academicYearId,
      null,
      { transaction },
    );
  });
}

export async function getLectureWindows(filters) {
  const windows = await lectureWindowRepository.getLectureWindows(filters);
  return Promise.all(windows.map(enrichLectureWindowS3Files));
}

export async function getLectureWindowById(lectureWindowId, academicYearId, userId) {
  return lectureWindowRepository.getLectureWindowById(lectureWindowId, academicYearId, userId);
}

export async function updateLectureWindow(lectureWindowId, data, updatedBy, academicYearId, userId) {
  if (data.startDate && data.endDate) {
    assertValidDateRange(data.startDate, data.endDate);
  }

  const payload = {
    ...data,
    updatedBy,
  };
  delete payload.lessonIds;
  delete payload.academicYearId;

  return await withAuditEvent(AUDIT_EVENTS.LECTURE_WINDOW_UPDATE, async ({ transaction }) => {
    const updated = await lectureWindowRepository.updateLectureWindow(
      lectureWindowId,
      payload,
      academicYearId,
      userId,
      { transaction },
    );
    if (!updated) {
      return null;
    }

    if (Array.isArray(data.lessonIds) && data.lessonIds.length) {
      await lectureWindowRepository.linkLessonsToWindow(lectureWindowId, data.lessonIds, updatedBy, { transaction });
    }

    return lectureWindowRepository.getLectureWindowById(
      lectureWindowId,
      academicYearId,
      userId,
      { transaction },
    );
  });
}

export async function deleteLectureWindow(lectureWindowId, academicYearId, userId) {
  const window = await lectureWindowRepository.getLectureWindowById(lectureWindowId, academicYearId, userId);
  if (!window) {
    return false;
  }

  if ((window.lessons || []).length > 0) {
    throw new Error("Cannot delete lecture window while lessons are present");
  }

  return await withAuditEvent(AUDIT_EVENTS.LECTURE_WINDOW_DELETE, async ({ transaction }) => {
    return await lectureWindowRepository.deleteLectureWindow(lectureWindowId, academicYearId, userId, { transaction });
  });
}
