import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { v4 as uuidv4 } from "uuid";

// Access & Refresh token defaults and environment overrides
export const ACCESS_TOKEN_TIME = (process.env.ACCESS_TOKEN_TIME || process.env.JWT_ACCESS_EXPIRATION || "15m").trim();
export const ACCESS_COOKIE_TIME = (process.env.ACCESS_COOKIE_TIME || "20m").trim();
export const REFRESH_TOKEN_TIME = (process.env.REFRESH_TOKEN_TIME || process.env.JWT_REFRESH_EXPIRATION || "7d").trim();

const BASE_SECRET = process.env.JWT_SECRET || "warrdelUniversityERPWarrdelUniversityERP";
export const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || BASE_SECRET;
export const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || `${BASE_SECRET}_refresh_v1`;


const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

export function parseDurationToSeconds(duration) {
  if (typeof duration === "number") return duration;
  const match = String(duration).trim().match(/^(\d+)\s*([smhdw])?$/i);
  if (!match) return 900;

  return parseInt(match[1], 10) * (UNIT_SECONDS[(match[2] || "s").toLowerCase()] || 1);
}

const ACCESS_EXPIRES_IN_SECONDS = parseDurationToSeconds(ACCESS_TOKEN_TIME);
const ACCESS_COOKIE_MAX_AGE_MS = parseDurationToSeconds(ACCESS_COOKIE_TIME) * 1000;
const REFRESH_EXPIRES_IN_SECONDS = parseDurationToSeconds(REFRESH_TOKEN_TIME);

export function getExpirationDate(duration) {
  return new Date(Date.now() + parseDurationToSeconds(duration) * 1000);
}


export function hashToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("Invalid token supplied for hashing");
  }
  return crypto.createHash("sha256").update(token).digest("hex");
}


export function generateAccessToken(user) {
  const payload = {
    userId: user.userId,
    email: user.email,
    userName: user.userName,
    defaultInstituteId: user.defaultInstituteId,
    defaultAcademicYearId: user.defaultAcademicYearId,
    universityId: user.universityId,
    defaultRole: user.defaultRole,
    status: user.status,
    tokenType: "access",
  };

  return jwt.sign(payload, ACCESS_SECRET, {
    expiresIn: ACCESS_EXPIRES_IN_SECONDS,
  });
}

export function generateRefreshToken(userId, existingFamilyId = null) {
  const familyId = existingFamilyId || uuidv4();
  const jti = crypto.randomBytes(32).toString("hex");

  const payload = {
    userId,
    familyId,
    jti,
    tokenType: "refresh",
  };

  const token = jwt.sign(payload, REFRESH_SECRET, {
    expiresIn: REFRESH_EXPIRES_IN_SECONDS,
  });

  return { token, familyId };
}

export function verifyAccessToken(token) {
  return jwt.verify(token, ACCESS_SECRET);
}


export function verifyRefreshToken(token) {
  return jwt.verify(token, REFRESH_SECRET);
}

export function getClientInfo(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const rawIp = forwarded ? forwarded.split(",")[0].trim() : req.socket?.remoteAddress || req.ip || "unknown";
  const ipAddress = rawIp.replace(/^::ffff:/, ""); // clean IPv4 mapped address
  const userAgent = req.headers["user-agent"] || "unknown";

  let deviceInfo = "Unknown Device";
  if (/mobile/i.test(userAgent)) {
    deviceInfo = "Mobile Device";
  } else if (/tablet|ipad/i.test(userAgent)) {
    deviceInfo = "Tablet";
  } else if (/windows/i.test(userAgent)) {
    deviceInfo = "Windows PC";
  } else if (/macintosh|mac os x/i.test(userAgent)) {
    deviceInfo = "Mac";
  } else if (/linux/i.test(userAgent)) {
    deviceInfo = "Linux PC";
  } else if (/postman/i.test(userAgent)) {
    deviceInfo = "Postman Client";
  } else if (/curl/i.test(userAgent)) {
    deviceInfo = "cURL Client";
  }

  return { ipAddress, userAgent, deviceInfo };
}

function getCookieOptions() {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
  };
}

export function setAuthCookies(res, { accessToken, refreshToken }) {
  if (!accessToken || !refreshToken) {
    throw new Error("Access token and refresh token are required");
  }
  const baseOptions = getCookieOptions();

  res.cookie("accessToken", accessToken, {
    ...baseOptions,
    maxAge: ACCESS_COOKIE_MAX_AGE_MS,
  });

  res.cookie("refreshToken", refreshToken, {
    ...baseOptions,
    maxAge: REFRESH_EXPIRES_IN_SECONDS * 1000,
  });
}

export function clearAuthCookies(res) {
  const clearOptions = getCookieOptions();
  res.clearCookie("accessToken", clearOptions);
  res.clearCookie("token", clearOptions);
  res.clearCookie("refreshToken", clearOptions);
}