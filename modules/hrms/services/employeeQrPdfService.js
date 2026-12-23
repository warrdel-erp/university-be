import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import * as employeeRepository from "../repository/employeeRepository.js";

/**
 * Generate a high-resolution QR PNG buffer from a string payload.
 * @param {string} payload
 * @returns {Promise<Buffer>}
 */
async function createQrBuffer(payload) {
  return QRCode.toBuffer(String(payload), {
    margin: 1,
    width: 300,
    errorCorrectionLevel: "H",
  });
}

function getEmployeeDesignation(employee) {
  const officeEntry = Array.isArray(employee?.office)
    ? employee.office[0] || {}
    : employee?.office || {};
  return (
    officeEntry?.codeMasterDesignation?.description ||
    officeEntry?.codeMasterDesignation?.code ||
    "N/A"
  );
}

function getEmployeeJoiningDate(employee) {
  const officeEntry = Array.isArray(employee?.office)
    ? employee.office[0] || {}
    : employee?.office || {};
  if (!officeEntry?.joiningDate) return "N/A";
  const d = new Date(officeEntry.joiningDate);
  if (Number.isNaN(d.getTime())) return String(officeEntry.joiningDate);
  return d.toISOString().slice(0, 10);
}

/**
 * Build a single A4 page in the PDF for an employee QR ID card.
 */
async function appendEmployeeQrPage(pdfDoc, employee, fonts) {
  const { fontBold, fontRegular } = fonts;
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 Portrait
  const { width, height } = page.getSize();

  // 1. Outer decorative borders
  page.drawRectangle({
    x: 25,
    y: 25,
    width: width - 50,
    height: height - 50,
    borderColor: rgb(0.8, 0.85, 0.9),
    borderWidth: 1.5,
  });

  page.drawRectangle({
    x: 29,
    y: 29,
    width: width - 58,
    height: height - 58,
    borderColor: rgb(0.9, 0.92, 0.95),
    borderWidth: 0.5,
  });

  // 2. Header
  const title = "STAFF IDENTITY PASS";
  const titleWidth = fontBold.widthOfTextAtSize(title, 20);
  page.drawText(title, {
    x: (width - titleWidth) / 2,
    y: height - 80,
    size: 20,
    font: fontBold,
    color: rgb(0.12, 0.23, 0.44),
  });

  const subtitle = "STAFF IDENTIFICATION & VERIFICATION";
  const subWidth = fontRegular.widthOfTextAtSize(subtitle, 10);
  page.drawText(subtitle, {
    x: (width - subWidth) / 2,
    y: height - 100,
    size: 10,
    font: fontRegular,
    color: rgb(0.45, 0.5, 0.58),
  });

  page.drawLine({
    start: { x: 50, y: height - 118 },
    end: { x: width - 50, y: height - 118 },
    thickness: 1,
    color: rgb(0.85, 0.88, 0.92),
  });

  // 3. QR Code generated from employee.uuid
  const qrTarget = employee.uuid || String(employee.employeeId);
  const qrBuffer = await createQrBuffer(qrTarget);
  const qrImage = await pdfDoc.embedPng(qrBuffer);

  const qrSize = 230;
  const qrX = (width - qrSize) / 2;
  const qrY = height - 380;

  page.drawRectangle({
    x: qrX - 12,
    y: qrY - 12,
    width: qrSize + 24,
    height: qrSize + 24,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.85, 0.88, 0.92),
    borderWidth: 1,
  });

  page.drawImage(qrImage, {
    x: qrX,
    y: qrY,
    width: qrSize,
    height: qrSize,
  });

  // 4. Staff Details Box
  const cardX = 50;
  const cardWidth = width - 100;
  const cardHeight = 220;
  const cardY = qrY - cardHeight - 35;

  page.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardWidth,
    height: cardHeight,
    color: rgb(0.97, 0.98, 1),
    borderColor: rgb(0.85, 0.89, 0.94),
    borderWidth: 1,
  });

  const fullName = String(employee.employeeName || "N/A").trim().toUpperCase();

  page.drawText("STAFF NAME", {
    x: cardX + 25,
    y: cardY + cardHeight - 32,
    size: 9,
    font: fontBold,
    color: rgb(0.45, 0.5, 0.58),
  });
  page.drawText(fullName, {
    x: cardX + 25,
    y: cardY + cardHeight - 52,
    size: 15,
    font: fontBold,
    color: rgb(0.1, 0.15, 0.25),
  });

  page.drawLine({
    start: { x: cardX + 25, y: cardY + cardHeight - 65 },
    end: { x: cardX + cardWidth - 25, y: cardY + cardHeight - 65 },
    thickness: 0.8,
    color: rgb(0.88, 0.91, 0.95),
  });

  const col1X = cardX + 25;
  const col2X = cardX + 250;

  const drawField = (label, value, x, y) => {
    page.drawText(label, {
      x,
      y,
      size: 9,
      font: fontBold,
      color: rgb(0.45, 0.5, 0.58),
    });
    page.drawText(String(value ?? "N/A"), {
      x,
      y: y - 16,
      size: 11,
      font: fontRegular,
      color: rgb(0.12, 0.16, 0.22),
    });
  };

  drawField("EMPLOYEE CODE", employee.employeeCode || "N/A", col1X, cardY + cardHeight - 95);
  drawField("DEPARTMENT", employee.employeeDepartment?.departmentName || "N/A", col2X, cardY + cardHeight - 95);

  drawField("DESIGNATION", getEmployeeDesignation(employee), col1X, cardY + cardHeight - 140);
  drawField("EMPLOYMENT TYPE", employee.employmentType || "N/A", col2X, cardY + cardHeight - 140);

  drawField("JOINING DATE", getEmployeeJoiningDate(employee), col1X, cardY + cardHeight - 185);
  drawField("ROLE", employee.user?.defaultRoleRef?.role || "N/A", col2X, cardY + cardHeight - 185);

  // 5. Page footer
  const footerText = "Scan this QR code using an authorized scanner to verify staff credentials.";
  const footerWidth = fontRegular.widthOfTextAtSize(footerText, 9);
  page.drawText(footerText, {
    x: (width - footerWidth) / 2,
    y: 50,
    size: 9,
    font: fontRegular,
    color: rgb(0.5, 0.55, 0.62),
  });
}

/**
 * Generate PDF with 1 page per employee QR code.
 * @param {object} filters
 * @returns {Promise<{ pdfBuffer: Buffer, count: number }>}
 */
export async function generateEmployeesQrPdf(filters = {}) {
  const employees = await employeeRepository.getEmployeesForQrPdf(filters);

  if (!employees || employees.length === 0) {
    const error = new Error("No employees found matching the given criteria.");
    error.statusCode = 404;
    throw error;
  }

  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fonts = { fontBold, fontRegular };

  for (const employee of employees) {
    await appendEmployeeQrPage(pdfDoc, employee, fonts);
  }

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBuffer: Buffer.from(pdfBytes),
    count: employees.length,
  };
}

/**
 * Generate single employee QR code as Base64 Data URL.
 * @param {number|string} employeeId
 * @returns {Promise<object>}
 */
export async function getEmployeeProfileQrCode(employeeId) {
  const employees = await employeeRepository.getEmployeesForQrPdf({ employeeId });
  if (!employees || employees.length === 0) {
    const error = new Error("Employee not found.");
    error.statusCode = 404;
    throw error;
  }

  const employee = employees[0];
  const qrTarget = employee.uuid || String(employee.employeeId);

  const qrCodeBase64 = await QRCode.toDataURL(qrTarget, {
    width: 250,
    margin: 1,
    errorCorrectionLevel: "H",
  });

  return {
    employeeId: employee.employeeId,
    uuid: employee.uuid,
    employeeCode: employee.employeeCode,
    employeeName: employee.employeeName,
    departmentName: employee.employeeDepartment?.departmentName || null,
    designation: getEmployeeDesignation(employee),
    employmentType: employee.employmentType || null,
    qrCode: qrCodeBase64,
  };
}

/**
 * Fetch employee details using their UUID (scanned from Staff QR code).
 * @param {string} uuid
 * @returns {Promise<object>}
 */
export async function getEmployeeDetailsByUuid(uuid) {
  if (!uuid || typeof uuid !== "string" || uuid.trim() === "") {
    const error = new Error("Valid UUID is required.");
    error.statusCode = 400;
    throw error;
  }

  const employee = await employeeRepository.getEmployeeByUuid(uuid.trim());
  if (!employee) {
    const error = new Error(`Employee not found with UUID: ${uuid}`);
    error.statusCode = 404;
    throw error;
  }

  return {
    ...employee,
    departmentName: employee.employeeDepartment?.departmentName || null,
    designation: getEmployeeDesignation(employee),
    joiningDate: getEmployeeJoiningDate(employee),
    role: employee.user?.defaultRoleRef?.role || null,
  };
}
