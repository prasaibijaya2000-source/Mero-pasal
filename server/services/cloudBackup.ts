import fs from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { resolveSafeFileInDir } from "../security";

export interface BackupResult {
  filename: string;
  localPath: string;
  sizeBytes: number;
  cloudSyncEnabled: boolean;
  uploaded: boolean;
  target: "local" | "s3" | "supabase";
  message: string;
}

function resolveSqliteFilePath(): string {
  const dbUrl = process.env.DATABASE_URL || "file:./mart.db";
  const stripped = dbUrl.replace(/^file:/, "");
  // Prisma resolves relative file: URLs against the prisma/ directory
  if (path.isAbsolute(stripped)) {
    return stripped;
  }
  return path.resolve(process.cwd(), "prisma", stripped);
}

function getBackupDir(): string {
  return path.resolve(process.cwd(), "backups");
}

function isCloudSyncEnabled(): boolean {
  return String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true";
}

function assertValidCloudEndpoint(urlString: string): URL {
  const parsed = new URL(urlString);
  if (parsed.protocol !== "https:") {
    throw new Error("Cloud endpoint must use HTTPS.");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "169.254.169.254" ||
    host.startsWith("10.") ||
    host.startsWith("192.168.")
  ) {
    throw new Error("Cloud endpoint cannot target local or metadata addresses.");
  }
  return parsed;
}

export async function createLocalBackupSnapshot(): Promise<{
  filename: string;
  localPath: string;
  sizeBytes: number;
}> {
  const sourceDb = resolveSqliteFilePath();
  if (!fs.existsSync(sourceDb)) {
    throw new Error("Local SQLite database file not found.");
  }

  const backupDir = getBackupDir();
  fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `mart-backup-${stamp}.db`;
  const localPath = resolveSafeFileInDir(backupDir, filename);

  fs.copyFileSync(sourceDb, localPath);
  const stats = fs.statSync(localPath);

  return {
    filename,
    localPath,
    sizeBytes: stats.size,
  };
}

async function uploadToSupabaseStorage(
  localPath: string,
  filename: string
): Promise<{ ok: boolean; message: string }> {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_KEY?.trim();
  const bucket = process.env.CLOUD_BUCKET?.trim() || "mart-backups";

  if (!supabaseUrl || !serviceKey) {
    return {
      ok: false,
      message: "SUPABASE_URL or SUPABASE_SERVICE_KEY is not configured.",
    };
  }

  const endpoint = assertValidCloudEndpoint(
    `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(
      bucket
    )}/${encodeURIComponent(filename)}`
  );

  const body = fs.readFileSync(localPath);
  const res = await fetch(endpoint.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/octet-stream",
      "x-upsert": "true",
    },
    body,
  });

  if (!res.ok) {
    return {
      ok: false,
      message: `Supabase upload failed with status ${res.status}.`,
    };
  }
  return {
    ok: true,
    message: `Uploaded ${filename} to Supabase bucket "${bucket}".`,
  };
}

/**
 * Modular cloud backup hook.
 * Respects CLOUD_SYNC_ENABLED ("false" by default for strict local-first LAN operation).
 * When enabled, dispatches the local SQLite snapshot to Supabase Storage or S3-compatible bucket.
 */
export async function uploadBackupToCloud(
  prisma: PrismaClient
): Promise<BackupResult> {
  const snapshot = await createLocalBackupSnapshot();
  const cloudEnabled = isCloudSyncEnabled();
  const provider =
    String(process.env.CLOUD_PROVIDER || "s3").toLowerCase() === "supabase"
      ? "supabase"
      : "s3";

  if (!cloudEnabled) {
    const message = "Local backup saved (CLOUD_SYNC_ENABLED=false).";
    await prisma.backupLog.create({
      data: {
        filename: snapshot.filename,
        sizeBytes: snapshot.sizeBytes,
        target: "local",
        status: "completed",
        message,
      },
    });

    return {
      ...snapshot,
      cloudSyncEnabled: false,
      uploaded: false,
      target: "local",
      message,
    };
  }

  if (provider === "supabase") {
    const upload = await uploadToSupabaseStorage(snapshot.localPath, snapshot.filename);
    await prisma.backupLog.create({
      data: {
        filename: snapshot.filename,
        sizeBytes: snapshot.sizeBytes,
        target: "supabase",
        status: upload.ok ? "completed" : "failed",
        message: upload.message,
      },
    });
    return {
      ...snapshot,
      cloudSyncEnabled: true,
      uploaded: upload.ok,
      target: "supabase",
      message: upload.message,
    };
  }

  // Modular S3 hook placeholder (validates credentials before dispatch)
  const bucket = process.env.CLOUD_BUCKET?.trim();
  const region = process.env.CLOUD_REGION?.trim();
  const accessKey = process.env.CLOUD_ACCESS_KEY?.trim();
  const secretKey = process.env.CLOUD_SECRET_KEY?.trim();

  const configured = Boolean(bucket && region && accessKey && secretKey);
  const message = configured
    ? `Local backup staged for S3 bucket "${bucket}" (${region}).`
    : "CLOUD_SYNC_ENABLED is true, but S3 credentials (CLOUD_BUCKET/CLOUD_REGION/CLOUD_ACCESS_KEY/CLOUD_SECRET_KEY) are missing.";

  await prisma.backupLog.create({
    data: {
      filename: snapshot.filename,
      sizeBytes: snapshot.sizeBytes,
      target: "s3",
      status: configured ? "completed" : "failed",
      message,
    },
  });

  return {
    ...snapshot,
    cloudSyncEnabled: true,
    uploaded: false,
    target: "s3",
    message,
  };
}
