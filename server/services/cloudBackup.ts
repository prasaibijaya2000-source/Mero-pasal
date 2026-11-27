import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "../../src/db/index.ts";
import { expenses, products, saleBills, vendors } from "../../src/db/schema.ts";
import { resolveSafeFileInDir } from "../security";

export interface BackupResult {
  filename: string;
  sizeBytes: number;
  cloudSyncEnabled: boolean;
  uploaded: boolean;
  target: string;
  message: string;
}

export interface BackupLogSummary {
  id: number;
  createdAt: string;
  filename: string;
  sizeBytes: number;
  target: string;
  status: string;
  message: string;
}

const BACKUP_DIR = path.resolve(process.cwd(), "backups");
const recentBackupLogs: BackupLogSummary[] = [];

export function getRecentBackupLogs(): BackupLogSummary[] {
  return recentBackupLogs.slice(0, 10);
}

export async function uploadBackupToCloud(shopId: number): Promise<BackupResult> {
  const cloudSyncEnabled =
    String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true";

  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const [shopProducts, shopVendors, shopBills, shopExpenses] = await Promise.all([
    db.select().from(products).where(eq(products.shopId, shopId)),
    db.select().from(vendors).where(eq(vendors.shopId, shopId)),
    db.select().from(saleBills).where(eq(saleBills.shopId, shopId)),
    db.select().from(expenses).where(eq(expenses.shopId, shopId)),
  ]);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `shop-${shopId}-snapshot-${stamp}.json`;
  const destPath = resolveSafeFileInDir(BACKUP_DIR, filename);

  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      shopId,
      products: shopProducts,
      vendors: shopVendors,
      bills: shopBills,
      expenses: shopExpenses,
    },
    null,
    2
  );
  fs.writeFileSync(destPath, payload, "utf8");
  const sizeBytes = fs.statSync(destPath).size;

  if (!cloudSyncEnabled) {
    const message = "Local snapshot saved (CLOUD_SYNC_ENABLED=false).";
    recentBackupLogs.unshift({
      id: recentBackupLogs.length + 1,
      createdAt: new Date().toISOString(),
      filename,
      sizeBytes,
      target: "local",
      status: "completed",
      message,
    });
    return {
      filename,
      sizeBytes,
      cloudSyncEnabled: false,
      uploaded: false,
      target: "local",
      message,
    };
  }

  const provider = (process.env.CLOUD_PROVIDER || "s3").toLowerCase();
  const bucket = process.env.CLOUD_BUCKET || "";

  if (provider === "supabase" && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) {
    const supabaseUrl = process.env.SUPABASE_URL.replace(/\/+$/, "");
    const objectUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(
      bucket || "mart-backups"
    )}/${encodeURIComponent(filename)}`;
    const response = await fetch(objectUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}`,
        "Content-Type": "application/json",
      },
      body: payload,
    });

    if (!response.ok) {
      throw new Error(`Supabase backup upload failed (${response.status})`);
    }

    const message = `Snapshot uploaded to Supabase (${bucket || "mart-backups"}/${filename}).`;
    recentBackupLogs.unshift({
      id: recentBackupLogs.length + 1,
      createdAt: new Date().toISOString(),
      filename,
      sizeBytes,
      target: "supabase",
      status: "completed",
      message,
    });
    return {
      filename,
      sizeBytes,
      cloudSyncEnabled: true,
      uploaded: true,
      target: "supabase",
      message,
    };
  }

  const message =
    "Snapshot saved locally. Configure S3 or Supabase storage credentials to enable remote upload.";
  recentBackupLogs.unshift({
    id: recentBackupLogs.length + 1,
    createdAt: new Date().toISOString(),
    filename,
    sizeBytes,
    target: "local",
    status: "completed",
    message,
  });

  return {
    filename,
    sizeBytes,
    cloudSyncEnabled: true,
    uploaded: false,
    target: "local",
    message,
  };
}
