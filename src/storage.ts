import fs from "node:fs";
import path from "node:path";
import { PutObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";

type Provider = "local" | "s3";

const provider: Provider = String(process.env.STORAGE_PROVIDER || "local").trim().toLowerCase() === "s3" ? "s3" : "local";
const bucket = String(process.env.S3_BUCKET || "").trim();
const region = String(process.env.S3_REGION || "auto").trim();
const endpoint = String(process.env.S3_ENDPOINT || "").trim();
const accessKeyId = String(process.env.S3_ACCESS_KEY_ID || "").trim();
const secretAccessKey = String(process.env.S3_SECRET_ACCESS_KEY || "").trim();
const publicBaseUrl = String(process.env.S3_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");

const s3Client =
  provider === "s3" && bucket && accessKeyId && secretAccessKey
    ? new S3Client({
      region,
      endpoint: endpoint || undefined,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: Boolean(endpoint)
    })
    : null;

export async function saveUploadedFile(storedName: string, uploadsDir: string): Promise<string> {
  if (provider !== "s3" || !s3Client || !bucket) {
    return storedName;
  }
  const filePath = path.join(uploadsDir, storedName);
  if (!fs.existsSync(filePath)) {
    return storedName;
  }
  const key = `uploads/${storedName}`;
  const body = fs.readFileSync(filePath);
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: guessContentType(storedName)
    })
  );
  fs.unlinkSync(filePath);
  return toPublicUrl(key);
}

export async function deleteStoredFile(storedName: string, uploadsDir: string): Promise<void> {
  if (!storedName) {
    return;
  }
  if (provider === "s3" && s3Client && bucket) {
    const key = keyFromStoredName(storedName);
    if (key) {
      await s3Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    }
    return;
  }
  const filePath = path.join(uploadsDir, storedName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

function toPublicUrl(key: string): string {
  if (publicBaseUrl) {
    return `${publicBaseUrl}/${key}`;
  }
  if (endpoint) {
    return `${endpoint.replace(/\/+$/, "")}/${bucket}/${key}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

function keyFromStoredName(storedName: string): string | null {
  if (!/^https?:\/\//i.test(storedName)) {
    if (storedName.startsWith("uploads/")) {
      return storedName;
    }
    return `uploads/${storedName}`;
  }
  try {
    const url = new URL(storedName);
    const pathname = url.pathname.replace(/^\/+/, "");
    if (!pathname) {
      return null;
    }
    if (pathname.startsWith(`${bucket}/`)) {
      return pathname.slice(bucket.length + 1);
    }
    return pathname;
  } catch {
    return null;
  }
}

function guessContentType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".heic") return "image/heic";
  return "application/octet-stream";
}
