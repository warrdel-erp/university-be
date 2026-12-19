import path from "path";
import { v4 as uuidv4 } from "uuid";
import moment from "moment";
import { AWS_BUCKET_NAME, AWS_BUCKET_PREFIX, s3Client } from "./awsConfig.js";

const ENV_SEGMENT = process.env.NODE_ENV === "production" ? "prod" : "dev";
const DEFAULT_SIGNED_URL_EXPIRES = Number(process.env.S3_SIGNED_URL_EXPIRES_IN) || 3600;

function requireS3Client() {
  if (!s3Client || !AWS_BUCKET_NAME) {
    const error = new Error("AWS S3 is not configured. Please check AWS environment variables.");
    error.statusCode = 500;
    throw error;
  }
  return s3Client;
}

export const uploadFile = async (file) => {
  const client = requireS3Client();
  const body = file?.data ?? file?.buffer;
  if (!body) {
    const error = new Error("Upload file buffer is required");
    error.statusCode = 400;
    throw error;
  }

  const rawName = path.basename(file?.name || file?.originalname || "file");
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const date = moment().format("YYYYMMDD_HHmmss");
  const prefix = AWS_BUCKET_PREFIX || "university/";
  const key = `${prefix}${ENV_SEGMENT}/${date}_${uuidv4().slice(0, 8)}_${safeName}`;

  const params = {
    Bucket: AWS_BUCKET_NAME,
    Key: key,
    Body: body,
    ...(file?.mimetype ? { ContentType: file.mimetype } : {}),
  };

  return client.upload(params).promise();
};

export const getSignedFileUrl = (s3Key, fallbackUrl = null, expiresSec = DEFAULT_SIGNED_URL_EXPIRES) => {
  if (!s3Key || !s3Client || !AWS_BUCKET_NAME) {
    return fallbackUrl;
  }
  try {
    return s3Client.getSignedUrl("getObject", {
      Bucket: AWS_BUCKET_NAME,
      Key: s3Key,
      Expires: expiresSec,
    });
  } catch (error) {
    console.warn("Failed to sign S3 file URL:", error.message);
    return fallbackUrl;
  }
};

export const downloadFile = async (url) => {
  const client = requireS3Client();
  let key = String(url || "");
  if (/^https?:\/\//i.test(key)) {
    const pathname = new URL(key).pathname.replace(/^\/+/, "");
    key = decodeURIComponent(pathname);
    const bucketPrefix = `${AWS_BUCKET_NAME}/`;
    if (key.startsWith(bucketPrefix)) {
      key = key.slice(bucketPrefix.length);
    }
  }
  const result = await client
    .getObject({
      Bucket: AWS_BUCKET_NAME,
      Key: key,
    })
    .promise();
  return { key: key.split("/").slice(-1)[0], body: result.Body };
};