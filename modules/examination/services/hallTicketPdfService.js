import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import * as model from "../../../models/index.js";
import * as awsServices from "../../../utility/awsServices.js";
import * as s3Helper from "../../../utility/s3Helper.js";
import { AWS_BUCKET_NAME, isAwsConfigured } from "../../../utility/awsConfig.js";
import { parseJsonColumnValue } from "../../../utility/jsonColumn.js";

const PAGE_WIDTH = 595.28; // A4 Portrait width in pt
const PAGE_HEIGHT = 841.89; // A4 Portrait height in pt
const MARGIN_X = 34;
const MARGIN_TOP = 32;
const MARGIN_BOTTOM = 32;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const COLORS = {
  primary: rgb(0.118, 0.227, 0.541), // #1E3A8A
  primaryTint: rgb(0.925, 0.945, 0.985),
  primaryBorder: rgb(0.76, 0.81, 0.91),
  text: rgb(0.09, 0.11, 0.15),
  muted: rgb(0.43, 0.47, 0.53),
  border: rgb(0.84, 0.86, 0.9),
  headerFill: rgb(0.955, 0.962, 0.972),
  photoBg: rgb(0.965, 0.972, 0.982),
  white: rgb(1, 1, 1),
  subtleLine: rgb(0.89, 0.91, 0.94),
};

const INSTRUCTIONS = [
  "1. Candidates must carry this Hall Ticket and a valid Identity Proof to the examination hall.",
  "2. Electronic gadgets including mobile phones are strictly prohibited.",
  "3. Candidates should report at least 30 minutes before the commencement of examination.",
  "4. Any form of malpractice will lead to immediate disqualification.",
];

// WinAnsi extra Unicode codepoints supported by pdf-lib StandardFonts (0x80..0x9F in cp1252)
const WIN_ANSI_EXTRAS = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030,
  0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022,
  0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

/**
 * Normalize and sanitize text so pdf-lib WinAnsi StandardFonts never throw on stray Unicode/control chars.
 */
export function sanitizePdfText(value) {
  if (value === null || value === undefined) return "";
  const normalized = String(value).replace(/[\r\n\t]+/g, " ");
  let out = "";
  for (const ch of normalized) {
    const cp = ch.codePointAt(0);
    if (
      (cp >= 0x20 && cp <= 0x7e) ||
      (cp >= 0xa0 && cp <= 0xff) ||
      WIN_ANSI_EXTRAS.has(cp)
    ) {
      out += ch;
    } else if (cp === 0x2010 || cp === 0x2011 || cp === 0x2212) {
      out += "-";
    } else {
      out += " ";
    }
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

function wrapText(text, font, fontSize, maxWidth) {
  const clean = sanitizePdfText(text);
  if (!clean) return ["—"];
  if (maxWidth <= 0) return [clean];

  const words = clean.split(" ");
  const lines = [];
  let current = "";

  const pushLongWord = (word) => {
    let chunk = "";
    for (const ch of word) {
      const candidate = chunk + ch;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth || !chunk) {
        chunk = candidate;
      } else {
        lines.push(chunk);
        chunk = ch;
      }
    }
    if (chunk) current = chunk;
  };

  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = "";
      }
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        pushLongWord(word);
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ["—"];
}

function extractImageRef(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const parsed = parseJsonColumnValue(raw);
  if (parsed === null || parsed === undefined || parsed === "") return null;

  if (typeof parsed === "number") {
    return { type: "s3FileId", value: parsed };
  }
  if (typeof parsed === "string") {
    const trimmed = parsed.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      return { type: "s3FileId", value: Number(trimmed) };
    }
    return { type: "pathOrUrl", value: trimmed };
  }
  if (typeof parsed === "object") {
    const fileId = parsed.fileUploadId ?? parsed.s3FileId ?? parsed.id;
    if (fileId != null && /^\d+$/.test(String(fileId))) {
      return { type: "s3FileId", value: Number(fileId) };
    }
    const urlOrKey =
      parsed.url ||
      parsed.Location ||
      parsed.location ||
      parsed.s3Key ||
      parsed.key ||
      parsed.path;
    if (typeof urlOrKey === "string" && urlOrKey.trim()) {
      if (parsed.s3Key && !parsed.url && !parsed.Location) {
        return { type: "s3KeyOnly", value: urlOrKey.trim() };
      }
      return { type: "pathOrUrl", value: urlOrKey.trim() };
    }
  }
  return null;
}

function isS3BucketUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    const bucket = String(AWS_BUCKET_NAME || "").toLowerCase();
    if (!host.includes("amazonaws.com") && (!bucket || !host.includes(bucket))) {
      return false;
    }
    if (bucket && (host.startsWith(`${bucket}.`) || u.pathname.toLowerCase().startsWith(`/${bucket}/`))) {
      return true;
    }
    return host.includes(".s3.") || host.startsWith("s3.");
  } catch {
    return false;
  }
}

async function fetchImageBuffer(ref, s3FileKeyById) {
  if (!ref) return null;

  try {
    if (ref.type === "s3FileId") {
      const s3Key = s3FileKeyById.get(Number(ref.value));
      if (!s3Key || !isAwsConfigured) return null;
      return await s3Helper.getFileBufferFromS3(s3Key);
    }

    if (ref.type === "s3KeyOnly") {
      if (!isAwsConfigured) return null;
      return await s3Helper.getFileBufferFromS3(ref.value);
    }

    const str = ref.value;
    if (str.startsWith("data:image/")) {
      const commaIdx = str.indexOf(",");
      if (commaIdx === -1) return null;
      return Buffer.from(str.slice(commaIdx + 1), "base64");
    }

    if (/^https?:\/\//i.test(str)) {
      if (isAwsConfigured && isS3BucketUrl(str)) {
        const res = await awsServices.downloadFile(str);
        return res?.body || null;
      }
      const response = await fetch(str, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      const arr = await response.arrayBuffer();
      return Buffer.from(arr);
    }

    if (isAwsConfigured) {
      const res = await awsServices.downloadFile(str);
      return res?.body || null;
    }
    return null;
  } catch (error) {
    console.warn(`[HallTicketPDF] Failed to load image (${ref.value}): ${error.message}`);
    return null;
  }
}

function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  return null;
}

async function embedImageSafely(pdfDoc, buffer, embedCache, cacheKey) {
  if (!buffer) return null;
  if (cacheKey && embedCache.has(cacheKey)) {
    return embedCache.get(cacheKey);
  }

  let embedded = null;
  try {
    const kind = detectImageType(buffer);
    if (kind === "png") {
      embedded = await pdfDoc.embedPng(buffer);
    } else if (kind === "jpg") {
      embedded = await pdfDoc.embedJpg(buffer);
    }
  } catch (error) {
    console.warn(`[HallTicketPDF] Could not embed image: ${error.message}`);
    embedded = null;
  }

  if (cacheKey) {
    embedCache.set(cacheKey, embedded);
  }
  return embedded;
}

async function preloadAllImages(tickets) {
  const s3FileIds = new Set();
  const refsByTicketIndex = new Map();

  tickets.forEach((ticket, idx) => {
    const photoRef = extractImageRef(ticket.studentPhoto || ticket.photo);
    const sigRef = extractImageRef(ticket.signature);
    if (photoRef?.type === "s3FileId") s3FileIds.add(photoRef.value);
    if (sigRef?.type === "s3FileId") s3FileIds.add(sigRef.value);
    refsByTicketIndex.set(idx, { photoRef, sigRef });
  });

  const s3FileKeyById = new Map();
  if (s3FileIds.size > 0 && model?.s3FileModel?.findAll) {
    try {
      const files = await model.s3FileModel.findAll({
        where: { id: Array.from(s3FileIds) },
        attributes: ["id", "s3Key"],
        raw: true,
      });
      for (const f of files) {
        s3FileKeyById.set(Number(f.id), f.s3Key);
      }
    } catch (error) {
      console.warn(`[HallTicketPDF] Failed to resolve s3_files records: ${error.message}`);
    }
  }

  const uniqueTasks = new Map();
  for (const { photoRef, sigRef } of refsByTicketIndex.values()) {
    for (const ref of [photoRef, sigRef]) {
      if (!ref) continue;
      const cacheKey = `${ref.type}:${ref.value}`;
      if (!uniqueTasks.has(cacheKey)) {
        uniqueTasks.set(cacheKey, ref);
      }
    }
  }

  const bufferMap = new Map();
  const entries = Array.from(uniqueTasks.entries());
  const CONCURRENCY = 8;

  for (let i = 0; i < entries.length; i += CONCURRENCY) {
    const slice = entries.slice(i, i + CONCURRENCY);
    await Promise.all(
      slice.map(async ([cacheKey, ref]) => {
        const buf = await fetchImageBuffer(ref, s3FileKeyById);
        bufferMap.set(cacheKey, buf);
      }),
    );
  }

  return { refsByTicketIndex, bufferMap };
}

function drawHorizontalDashedLine(page, x1, x2, y, color = COLORS.border, thickness = 0.8) {
  page.drawLine({
    start: { x: x1, y },
    end: { x: x2, y },
    thickness,
    color,
    dashArray: [3, 2],
  });
}

function drawPhotoPlaceholder(page, fonts, boxX, boxY, boxW, boxH) {
  page.drawRectangle({
    x: boxX,
    y: boxY,
    width: boxW,
    height: boxH,
    color: COLORS.photoBg,
    borderColor: COLORS.primaryBorder,
    borderWidth: 1.2,
  });

  const cx = boxX + boxW / 2;
  const cy = boxY + boxH / 2 + 8;

  // Simple minimalist user silhouette
  page.drawCircle({
    x: cx,
    y: cy + 8,
    size: 8.5,
    borderColor: COLORS.muted,
    borderWidth: 1.2,
  });
  page.drawRectangle({
    x: cx - 13,
    y: cy - 13,
    width: 26,
    height: 11,
    borderColor: COLORS.muted,
    borderWidth: 1.2,
  });

  const label = "AFFIX PHOTO";
  const labelW = fonts.bold.widthOfTextAtSize(label, 6.2);
  page.drawText(label, {
    x: cx - labelW / 2,
    y: boxY + 11,
    size: 6.2,
    font: fonts.bold,
    color: COLORS.muted,
  });
}

function drawImageInsideBox(page, image, boxX, boxY, boxW, boxH, padding = 2) {
  const innerW = Math.max(1, boxW - padding * 2);
  const innerH = Math.max(1, boxH - padding * 2);
  const scale = Math.min(innerW / image.width, innerH / image.height);
  const drawW = image.width * scale;
  const drawH = image.height * scale;
  const drawX = boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;

  page.drawImage(image, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH,
  });
}

function buildTicketDisplayData(ticket) {
  const candidateName =
    [ticket.studentFirstName, ticket.studentMiddleName, ticket.studentLastName]
      .filter(Boolean)
      .join(" ") ||
    ticket.studentName ||
    "—";

  const scholarNumber = ticket.scholarNumber || "—";
  const rollNumber = ticket.rollNumber || ticket.permanentRollNumber || "—";
  const isTemporaryRollNumber = Boolean(ticket.isTemporaryRollNumber);

  const instituteTitle =
    ticket.instituteName || ticket.universityName || "University Examination Authority";

  const affiliatedSubtitle = ticket.affiliatedUniversityName
    ? `${ticket.affiliatedUniversityName}${
        ticket.affiliatedUniversityCode ? ` (${ticket.affiliatedUniversityCode})` : ""
      }`
    : null;
  const campusLabel = ticket.campusName
    ? `${ticket.campusName}${ticket.campusCode ? ` (${ticket.campusCode})` : ""}`
    : null;
  const subHeader = [affiliatedSubtitle, campusLabel].filter(Boolean).join(" · ");

  const courseDisplay = ticket.courseName
    ? `${ticket.courseName}${ticket.courseCode ? ` (${ticket.courseCode})` : ""}`
    : "—";
  const termLabel =
    ticket.term != null && ticket.term !== ""
      ? `${ticket.termType || "Term"} ${ticket.term}`
      : "—";
  const termBatchDisplay = `${termLabel}${ticket.batch ? ` · Batch ${ticket.batch}` : ""}`;
  const academicYearLabel = ticket.academicYearTitle ? `AY ${ticket.academicYearTitle}` : null;
  const examName =
    ticket.examName ||
    ticket.examinationSession?.assessmentType?.examName ||
    "Examination";
  const sessionName =
    ticket.sessionName || ticket.examinationSession?.sessionName || "—";
  const examDateRange =
    ticket.examStartDate && ticket.examEndDate
      ? `${ticket.examStartDate} to ${ticket.examEndDate}`
      : ticket.examStartDate || "—";

  const shiftReporting =
    [ticket.shift, ticket.reportingTime].filter(Boolean).join(" · ") || "—";

  const theorySubjects = Array.isArray(ticket.theorySubjects)
    ? ticket.theorySubjects
    : [];
  const practicalSubjects = Array.isArray(ticket.practicalSubjects)
    ? ticket.practicalSubjects
    : [];
  const fallbackSubjects = Array.isArray(ticket.subjects)
    ? ticket.subjects
    : Array.isArray(ticket.schedules)
      ? ticket.schedules
      : [];

  return {
    candidateName,
    scholarNumber,
    rollNumberDisplay:
      isTemporaryRollNumber && rollNumber !== "—"
        ? `${rollNumber} (Temporary)`
        : rollNumber,
    instituteTitle,
    subHeader,
    admitLine: `ADMIT CARD / HALL TICKET — ${examName}${
      academicYearLabel ? ` (${academicYearLabel})` : ""
    }`.toUpperCase(),
    courseDisplay,
    termBatchDisplay,
    sessionName,
    examDateRange,
    shiftReporting,
    theorySubjects,
    practicalSubjects,
    fallbackSubjects,
    qrPayload: ticket.qr || ticket.id ? `hallticket/${ticket.qr || ticket.id}` : null,
    infoRows: [
      [
        { label: "CANDIDATE NAME", value: candidateName },
        {
          label: "ROLL NUMBER",
          value:
            isTemporaryRollNumber && rollNumber !== "—"
              ? `${rollNumber} (Temporary)`
              : rollNumber,
        },
        { label: "SCHOLAR NUMBER", value: scholarNumber },
      ],
      [
        { label: "FATHER'S NAME", value: ticket.fatherName || "—" },
        { label: "MOTHER'S NAME", value: ticket.motherName || "—" },
        { label: "ABC-ID", value: ticket.abcId || "—" },
      ],
      [
        { label: "PROGRAMME", value: courseDisplay },
        { label: "DEPARTMENT", value: ticket.departmentName || "—" },
        { label: "SPECIALIZATION", value: ticket.specializationName || "—" },
      ],
      [
        { label: "TERM / BATCH", value: termBatchDisplay },
        { label: "SESSION", value: sessionName },
        { label: "EXAM DATES", value: examDateRange },
      ],
      [
        { label: "EXAM CENTRE", value: ticket.examCentreName || "—" },
        { label: "SHIFT / REPORTING", value: shiftReporting },
        { label: "EXAM TIMING", value: ticket.examTiming || "—" },
      ],
    ],
  };
}

function drawContinuationHeader(pdfDoc, fonts, display) {
  const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN_TOP;

  const leftText = sanitizePdfText(display.instituteTitle).toUpperCase();
  const rightText = sanitizePdfText(
    `${display.candidateName} · ${display.rollNumberDisplay} (Continued)`,
  );

  page.drawText(leftText, {
    x: MARGIN_X,
    y: y - 9,
    size: 8.5,
    font: fonts.bold,
    color: COLORS.primary,
  });

  const rightW = fonts.regular.widthOfTextAtSize(rightText, 7.8);
  page.drawText(rightText, {
    x: Math.max(MARGIN_X, PAGE_WIDTH - MARGIN_X - rightW),
    y: y - 9,
    size: 7.8,
    font: fonts.regular,
    color: COLORS.muted,
  });

  y -= 16;
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1,
    color: COLORS.primaryBorder,
  });

  return { page, y: y - 12 };
}

function drawScheduleSectionHeader(page, fonts, title, y) {
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 11,
    width: 3,
    height: 11,
    color: COLORS.primary,
  });
  page.drawText(sanitizePdfText(title).toUpperCase(), {
    x: MARGIN_X + 8,
    y: y - 9.5,
    size: 8.2,
    font: fonts.bold,
    color: COLORS.muted,
  });
  return y - 17;
}

const TABLE_COLUMNS = [
  { key: "code", label: "Subject Code", width: 56 },
  { key: "name", label: "Subject Name", width: 146 },
  { key: "date", label: "Date", width: 58 },
  { key: "timing", label: "Timing / Shift", width: 108 },
  { key: "duration", label: "Duration", width: 46 },
  { key: "room", label: "Room", width: 52 },
  { key: "seat", label: "Seat No.", width: 61.28 },
];

function drawTableHeaderRow(page, fonts, y) {
  const headerH = 20;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - headerH,
    width: CONTENT_WIDTH,
    height: headerH,
    color: COLORS.headerFill,
    borderColor: COLORS.border,
    borderWidth: 0.7,
  });

  let x = MARGIN_X;
  for (const col of TABLE_COLUMNS) {
    page.drawText(col.label, {
      x: x + 5,
      y: y - 13,
      size: 7.2,
      font: fonts.bold,
      color: COLORS.text,
    });
    x += col.width;
  }

  return y - headerH;
}

function measureAndFormatRow(subject, fonts) {
  const seating = subject.seating || subject.seatAllocation;
  const roomNumber = seating?.roomNumber || subject.roomNumber || "—";
  const seatNumber = seating?.seatNumber || subject.seatNumber || "—";
  const rowCol =
    seating?.row != null && seating?.column != null
      ? `(R${seating.row}:C${seating.column})`
      : "";
  const durationMinutes = subject.slot?.durationMinutes;
  const durationLabel = durationMinutes
    ? `${durationMinutes} Min`
    : subject.duration
      ? `${subject.duration} Hr`
      : "—";
  const timingLabel = subject.examTiming || subject.examTime || "—";

  const codeText = subject.subjectCode || subject.subject?.subjectCode || "—";
  const nameMain = subject.subjectName || subject.subject?.subjectName || "—";
  const nameSub = [subject.subjectType, subject.subjectCategory]
    .filter(Boolean)
    .join(" · ");
  const dateText = subject.examDate || "—";
  const timingSub = [
    subject.shift,
    subject.reportingTime ? `Report: ${subject.reportingTime}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const roomText = roomNumber !== "—" ? `Room ${roomNumber}` : "—";
  const seatMain = seatNumber !== "—" ? String(seatNumber) : "—";
  const seatSub = seatNumber !== "—" && rowCol ? rowCol : "";

  const codeLines = wrapText(codeText, fonts.regular, 7.2, TABLE_COLUMNS[0].width - 10);
  const nameMainLines = wrapText(nameMain, fonts.bold, 7.3, TABLE_COLUMNS[1].width - 10);
  const nameSubLines = nameSub
    ? wrapText(nameSub, fonts.regular, 6.2, TABLE_COLUMNS[1].width - 10)
    : [];
  const dateLines = wrapText(dateText, fonts.regular, 7.2, TABLE_COLUMNS[2].width - 10);
  const timingMainLines = wrapText(timingLabel, fonts.regular, 7.2, TABLE_COLUMNS[3].width - 10);
  const timingSubLines = timingSub
    ? wrapText(timingSub, fonts.regular, 6.2, TABLE_COLUMNS[3].width - 10)
    : [];
  const durLines = wrapText(durationLabel, fonts.regular, 7.2, TABLE_COLUMNS[4].width - 10);
  const roomLines = wrapText(roomText, fonts.bold, 7.2, TABLE_COLUMNS[5].width - 10);
  const seatLines = wrapText(
    seatSub ? `${seatMain} ${seatSub}` : seatMain,
    fonts.bold,
    7.2,
    TABLE_COLUMNS[6].width - 10,
  );

  const nameTotalH = nameMainLines.length * 9.5 + (nameSubLines.length ? nameSubLines.length * 8 + 1.5 : 0);
  const timingTotalH =
    timingMainLines.length * 9.5 + (timingSubLines.length ? timingSubLines.length * 8 + 1.5 : 0);
  const singleLineColMax = Math.max(
    codeLines.length,
    dateLines.length,
    durLines.length,
    roomLines.length,
    seatLines.length,
  ) * 9.5;

  const rowHeight = Math.max(22, Math.max(nameTotalH, timingTotalH, singleLineColMax) + 10);

  return {
    rowHeight,
    codeLines,
    nameMainLines,
    nameSubLines,
    dateLines,
    timingMainLines,
    timingSubLines,
    durLines,
    roomLines,
    seatMain,
    seatSub,
    seatLines,
  };
}

function drawScheduleTable(pdfDoc, initialPage, initialY, fonts, display, title, subjects) {
  let page = initialPage;
  let y = initialY;

  if (y < MARGIN_BOTTOM + 70) {
    ({ page, y } = drawContinuationHeader(pdfDoc, fonts, display));
  }

  y = drawScheduleSectionHeader(page, fonts, title, y);
  y = drawTableHeaderRow(page, fonts, y);

  if (!subjects || subjects.length === 0) {
    const emptyH = 26;
    page.drawRectangle({
      x: MARGIN_X,
      y: y - emptyH,
      width: CONTENT_WIDTH,
      height: emptyH,
      borderColor: COLORS.border,
      borderWidth: 0.7,
    });
    const emptyMsg = "No exams scheduled in this section.";
    const emptyW = fonts.italic.widthOfTextAtSize(emptyMsg, 7.5);
    page.drawText(emptyMsg, {
      x: MARGIN_X + (CONTENT_WIDTH - emptyW) / 2,
      y: y - 16,
      size: 7.5,
      font: fonts.italic,
      color: COLORS.muted,
    });
    return { page, y: y - emptyH - 10 };
  }

  for (let idx = 0; idx < subjects.length; idx++) {
    const row = measureAndFormatRow(subjects[idx], fonts);

    if (y - row.rowHeight < MARGIN_BOTTOM + 24) {
      ({ page, y } = drawContinuationHeader(pdfDoc, fonts, display));
      y = drawScheduleSectionHeader(page, fonts, `${title} (Continued)`, y);
      y = drawTableHeaderRow(page, fonts, y);
    }

    page.drawRectangle({
      x: MARGIN_X,
      y: y - row.rowHeight,
      width: CONTENT_WIDTH,
      height: row.rowHeight,
      color: COLORS.white,
      borderColor: COLORS.border,
      borderWidth: 0.6,
    });

    const cellTopY = y - 11.5;
    let x = MARGIN_X;

    // 1. Code
    row.codeLines.forEach((line, i) => {
      page.drawText(line, {
        x: x + 5,
        y: cellTopY - i * 9.5,
        size: 7.2,
        font: fonts.regular,
        color: COLORS.text,
      });
    });
    x += TABLE_COLUMNS[0].width;

    // 2. Name + subtype/category
    let nameY = cellTopY;
    row.nameMainLines.forEach((line) => {
      page.drawText(line, {
        x: x + 5,
        y: nameY,
        size: 7.3,
        font: fonts.bold,
        color: COLORS.text,
      });
      nameY -= 9.5;
    });
    row.nameSubLines.forEach((line) => {
      page.drawText(line, {
        x: x + 5,
        y: nameY - 0.5,
        size: 6.2,
        font: fonts.regular,
        color: COLORS.muted,
      });
      nameY -= 8;
    });
    x += TABLE_COLUMNS[1].width;

    // 3. Date
    row.dateLines.forEach((line, i) => {
      page.drawText(line, {
        x: x + 5,
        y: cellTopY - i * 9.5,
        size: 7.2,
        font: fonts.regular,
        color: COLORS.text,
      });
    });
    x += TABLE_COLUMNS[2].width;

    // 4. Timing / Shift
    let timingY = cellTopY;
    row.timingMainLines.forEach((line) => {
      page.drawText(line, {
        x: x + 5,
        y: timingY,
        size: 7.2,
        font: fonts.regular,
        color: COLORS.text,
      });
      timingY -= 9.5;
    });
    row.timingSubLines.forEach((line) => {
      page.drawText(line, {
        x: x + 5,
        y: timingY - 0.5,
        size: 6.2,
        font: fonts.regular,
        color: COLORS.muted,
      });
      timingY -= 8;
    });
    x += TABLE_COLUMNS[3].width;

    // 5. Duration
    row.durLines.forEach((line, i) => {
      page.drawText(line, {
        x: x + 5,
        y: cellTopY - i * 9.5,
        size: 7.2,
        font: fonts.regular,
        color: COLORS.text,
      });
    });
    x += TABLE_COLUMNS[4].width;

    // 6. Room
    row.roomLines.forEach((line, i) => {
      page.drawText(line, {
        x: x + 5,
        y: cellTopY - i * 9.5,
        size: 7.2,
        font: fonts.bold,
        color: roomTextColor(row.roomLines),
      });
    });
    x += TABLE_COLUMNS[5].width;

    // 7. Seat No.
    if (row.seatSub && row.seatLines.length === 1) {
      const mainStr = sanitizePdfText(row.seatMain);
      const mainW = fonts.bold.widthOfTextAtSize(`${mainStr} `, 7.2);
      page.drawText(mainStr, {
        x: x + 5,
        y: cellTopY,
        size: 7.2,
        font: fonts.bold,
        color: COLORS.text,
      });
      page.drawText(sanitizePdfText(row.seatSub), {
        x: x + 5 + mainW,
        y: cellTopY,
        size: 6.2,
        font: fonts.regular,
        color: COLORS.muted,
      });
    } else {
      row.seatLines.forEach((line, i) => {
        page.drawText(line, {
          x: x + 5,
          y: cellTopY - i * 9.5,
          size: 7.2,
          font: fonts.bold,
          color: COLORS.text,
        });
      });
    }

    y -= row.rowHeight;
  }

  return { page, y: y - 10 };
}

function roomTextColor(roomLines) {
  return roomLines.length === 1 && roomLines[0] === "—" ? COLORS.muted : COLORS.primary;
}

async function renderStudentHallTicket(pdfDoc, ticket, fonts, qrBuffer, photoImage, signatureImage) {
  const display = buildTicketDisplayData(ticket);
  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN_TOP;

  // ── 1. Header (Institute Badge + Title + Affiliated Subtitle + Admit Card Title) ──
  const badgeRadius = 16;
  const badgeCenterX = PAGE_WIDTH / 2;
  const badgeCenterY = y - badgeRadius;
  page.drawCircle({
    x: badgeCenterX,
    y: badgeCenterY,
    size: badgeRadius,
    color: COLORS.primaryTint,
    borderColor: COLORS.primaryBorder,
    borderWidth: 0.8,
  });

  const initialLetter = sanitizePdfText(display.instituteTitle).charAt(0).toUpperCase() || "U";
  const initialW = fonts.bold.widthOfTextAtSize(initialLetter, 13);
  page.drawText(initialLetter, {
    x: badgeCenterX - initialW / 2,
    y: badgeCenterY - 4.5,
    size: 13,
    font: fonts.bold,
    color: COLORS.primary,
  });

  y = badgeCenterY - badgeRadius - 14;

  const titleLines = wrapText(display.instituteTitle.toUpperCase(), fonts.bold, 13, CONTENT_WIDTH - 24);
  for (const line of titleLines) {
    const lineW = fonts.bold.widthOfTextAtSize(line, 13);
    page.drawText(line, {
      x: (PAGE_WIDTH - lineW) / 2,
      y,
      size: 13,
      font: fonts.bold,
      color: COLORS.primary,
    });
    y -= 15;
  }

  if (display.subHeader) {
    const subLines = wrapText(display.subHeader, fonts.regular, 8, CONTENT_WIDTH - 24);
    for (const line of subLines) {
      const lineW = fonts.regular.widthOfTextAtSize(line, 8);
      page.drawText(line, {
        x: (PAGE_WIDTH - lineW) / 2,
        y,
        size: 8,
        font: fonts.regular,
        color: COLORS.muted,
      });
      y -= 11;
    }
  }

  const admitLines = wrapText(display.admitLine, fonts.bold, 8.2, CONTENT_WIDTH - 20);
  for (const line of admitLines) {
    const lineW = fonts.bold.widthOfTextAtSize(line, 8.2);
    page.drawText(line, {
      x: (PAGE_WIDTH - lineW) / 2,
      y,
      size: 8.2,
      font: fonts.bold,
      color: COLORS.muted,
    });
    y -= 11;
  }

  y -= 4;
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 1.3,
    color: COLORS.primaryBorder,
  });

  // ── 2. Student Info Section (3x5 grid on left, Photo + QR on right) ──
  const sectionTopY = y - 12;
  const dividerX = MARGIN_X + 412;
  const colGap = 10;
  const leftAreaW = dividerX - MARGIN_X - 12;
  const colW = (leftAreaW - colGap * 2) / 3;

  let leftY = sectionTopY;
  for (const row of display.infoRows) {
    const wrappedRow = row.map((cell) => ({
      label: cell.label,
      lines: wrapText(cell.value, fonts.bold, 8.2, colW - 2),
    }));
    const maxLines = Math.max(...wrappedRow.map((c) => c.lines.length));
    const rowH = 10 + maxLines * 10 + 7;

    wrappedRow.forEach((cell, colIdx) => {
      const cellX = MARGIN_X + colIdx * (colW + colGap);
      page.drawText(cell.label, {
        x: cellX,
        y: leftY - 7,
        size: 6.3,
        font: fonts.bold,
        color: COLORS.muted,
      });
      cell.lines.forEach((line, lineIdx) => {
        page.drawText(line, {
          x: cellX,
          y: leftY - 17 - lineIdx * 10,
          size: 8.2,
          font: fonts.bold,
          color: COLORS.text,
        });
      });
    });

    leftY -= rowH;
  }

  // Right sidebar: Photo + QR
  const rightAreaX = dividerX + 10;
  const rightAreaW = PAGE_WIDTH - MARGIN_X - rightAreaX;
  const photoW = 74;
  const photoH = 88;
  const photoX = rightAreaX + (rightAreaW - photoW) / 2;
  const photoY = sectionTopY - photoH;

  if (photoImage) {
    page.drawRectangle({
      x: photoX,
      y: photoY,
      width: photoW,
      height: photoH,
      color: COLORS.photoBg,
      borderColor: COLORS.primaryBorder,
      borderWidth: 1.2,
    });
    drawImageInsideBox(page, photoImage, photoX, photoY, photoW, photoH, 2);
  } else {
    drawPhotoPlaceholder(page, fonts, photoX, photoY, photoW, photoH);
  }

  let rightBottomY = photoY;
  if (qrBuffer) {
    const qrBoxSize = 72;
    const qrX = rightAreaX + (rightAreaW - qrBoxSize) / 2;
    const qrY = photoY - 12 - qrBoxSize;
    page.drawRectangle({
      x: qrX,
      y: qrY,
      width: qrBoxSize,
      height: qrBoxSize,
      color: COLORS.white,
      borderColor: COLORS.primary,
      borderWidth: 1.3,
    });
    const qrImage = await pdfDoc.embedPng(qrBuffer);
    drawImageInsideBox(page, qrImage, qrX, qrY, qrBoxSize, qrBoxSize, 4);
    rightBottomY = qrY;
  }

  const infoBottomY = Math.min(leftY, rightBottomY) - 8;

  // Vertical divider inside info block
  page.drawLine({
    start: { x: dividerX, y: sectionTopY + 2 },
    end: { x: dividerX, y: infoBottomY + 6 },
    thickness: 0.7,
    color: COLORS.subtleLine,
  });

  // Dashed horizontal separator below student info
  drawHorizontalDashedLine(page, MARGIN_X, PAGE_WIDTH - MARGIN_X, infoBottomY);
  y = infoBottomY - 12;

  // ── 3. Exam Schedules ──
  const hasSplitSchedules =
    display.theorySubjects.length > 0 || display.practicalSubjects.length > 0;

  if (hasSplitSchedules) {
    if (display.theorySubjects.length > 0) {
      ({ page, y } = drawScheduleTable(
        pdfDoc,
        page,
        y,
        fonts,
        display,
        "Theory Exam Schedule",
        display.theorySubjects,
      ));
    }
    if (display.practicalSubjects.length > 0) {
      ({ page, y } = drawScheduleTable(
        pdfDoc,
        page,
        y,
        fonts,
        display,
        "Practical Exam Schedule",
        display.practicalSubjects,
      ));
    }
  } else {
    ({ page, y } = drawScheduleTable(
      pdfDoc,
      page,
      y,
      fonts,
      display,
      "Exam Schedule",
      display.fallbackSubjects,
    ));
  }

  // ── 4. Important Instructions & Signatures (No History section) ──
  const footerNeededHeight = 152;
  if (y - footerNeededHeight < MARGIN_BOTTOM) {
    ({ page, y } = drawContinuationHeader(pdfDoc, fonts, display));
  }

  y -= 2;
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 0.8,
    color: COLORS.border,
  });
  y -= 14;

  page.drawText("IMPORTANT INSTRUCTIONS:", {
    x: MARGIN_X,
    y,
    size: 8,
    font: fonts.bold,
    color: COLORS.text,
  });
  y -= 12;

  for (const instruction of INSTRUCTIONS) {
    const lines = wrapText(instruction, fonts.regular, 7.3, CONTENT_WIDTH);
    for (const line of lines) {
      page.drawText(line, {
        x: MARGIN_X,
        y,
        size: 7.3,
        font: fonts.regular,
        color: COLORS.muted,
      });
      y -= 10;
    }
  }

  // Signature area
  const sigAreaBottom = Math.max(MARGIN_BOTTOM + 12, y - 48);
  const sigLineW = 105;
  const leftSigCenterX = MARGIN_X + sigLineW / 2 + 8;
  const rightSigCenterX = PAGE_WIDTH - MARGIN_X - sigLineW / 2 - 8;

  if (signatureImage) {
    drawImageInsideBox(
      page,
      signatureImage,
      leftSigCenterX - 45,
      sigAreaBottom + 14,
      90,
      28,
      1,
    );
  }

  page.drawLine({
    start: { x: leftSigCenterX - sigLineW / 2, y: sigAreaBottom + 10 },
    end: { x: leftSigCenterX + sigLineW / 2, y: sigAreaBottom + 10 },
    thickness: 0.8,
    color: COLORS.text,
  });
  const candSigLabel = "CANDIDATE SIGNATURE";
  const candSigW = fonts.bold.widthOfTextAtSize(candSigLabel, 7);
  page.drawText(candSigLabel, {
    x: leftSigCenterX - candSigW / 2,
    y: sigAreaBottom,
    size: 7,
    font: fonts.bold,
    color: COLORS.text,
  });

  page.drawLine({
    start: { x: rightSigCenterX - sigLineW / 2, y: sigAreaBottom + 10 },
    end: { x: rightSigCenterX + sigLineW / 2, y: sigAreaBottom + 10 },
    thickness: 0.8,
    color: COLORS.text,
  });
  const coeSigLabel = "CONTROLLER OF EXAMS";
  const coeSigW = fonts.bold.widthOfTextAtSize(coeSigLabel, 7);
  page.drawText(coeSigLabel, {
    x: rightSigCenterX - coeSigW / 2,
    y: sigAreaBottom,
    size: 7,
    font: fonts.bold,
    color: COLORS.text,
  });
}

/**
 * Render one multi-page PDF containing all provided flattened hall tickets,
 * styled to match FE HallTicketDetailsSheet preview (excluding generation history).
 * @param {Array<object>} tickets
 * @returns {Promise<{ pdfBuffer: Buffer, count: number }>}
 */
export async function generateBulkHallTicketsPdf(tickets = []) {
  if (!Array.isArray(tickets) || tickets.length === 0) {
    const error = new Error("No generated hall tickets found matching the given criteria.");
    error.statusCode = 404;
    throw error;
  }

  const pdfDoc = await PDFDocument.create();
  const [bold, regular, italic] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaOblique),
  ]);
  const fonts = { bold, regular, italic };

  const { refsByTicketIndex, bufferMap } = await preloadAllImages(tickets);
  const embedCache = new Map();

  for (let i = 0; i < tickets.length; i++) {
    const ticket = tickets[i];
    const display = buildTicketDisplayData(ticket);

    let qrBuffer = null;
    if (display.qrPayload) {
      qrBuffer = await QRCode.toBuffer(display.qrPayload, {
        margin: 1,
        width: 220,
        errorCorrectionLevel: "M",
      });
    }

    const refs = refsByTicketIndex.get(i) || {};
    const photoKey = refs.photoRef ? `${refs.photoRef.type}:${refs.photoRef.value}` : null;
    const sigKey = refs.sigRef ? `${refs.sigRef.type}:${refs.sigRef.value}` : null;

    const photoImage = photoKey
      ? await embedImageSafely(pdfDoc, bufferMap.get(photoKey), embedCache, photoKey)
      : null;
    const signatureImage = sigKey
      ? await embedImageSafely(pdfDoc, bufferMap.get(sigKey), embedCache, sigKey)
      : null;

    await renderStudentHallTicket(pdfDoc, ticket, fonts, qrBuffer, photoImage, signatureImage);
  }

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBuffer: Buffer.from(pdfBytes),
    count: tickets.length,
  };
}
