import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import jwt from "jsonwebtoken";

export type AuthRole = "platform_admin" | "owner" | "admin" | "cashier";

export interface AuthTokenPayload {
  sub: string;
  role: AuthRole;
  name: string;
  userId?: number;
  shopId?: number;
  shopCode?: string;
  staffRole?: string;
  email?: string;
}

const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString("hex");

function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || EPHEMERAL_JWT_SECRET;
}

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(secret, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(secret, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function verifyConstantTime(input: string, expected: string): boolean {
  const a = Buffer.from(input, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashTokenSha256(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateActivationKeyCode(): string {
  const raw = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `SGM-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function sanitizeShopLogoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > 650_000) {
      throw new Error("Logo image size must be under 450 KB.");
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  throw new Error(
    "Shop logo must be a PNG, JPEG, or WebP image file or valid http/https image URL."
  );
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: "14h",
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (typeof decoded !== "object" || decoded === null) return null;
    const role = decoded.role;
    if (
      role !== "platform_admin" &&
      role !== "owner" &&
      role !== "admin" &&
      role !== "cashier"
    ) {
      return null;
    }
    if (typeof decoded.sub !== "string" || typeof decoded.name !== "string") return null;
    return {
      sub: decoded.sub,
      role,
      name: decoded.name,
      userId: typeof decoded.userId === "number" ? decoded.userId : undefined,
      shopId: typeof decoded.shopId === "number" ? decoded.shopId : undefined,
      shopCode: typeof decoded.shopCode === "string" ? decoded.shopCode : undefined,
      staffRole: typeof decoded.staffRole === "string" ? decoded.staffRole : undefined,
      email: typeof decoded.email === "string" ? decoded.email : undefined,
    };
  } catch {
    return null;
  }
}

function isPrivateLanHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  if (host.endsWith(".local")) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  const match172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function isAllowedLanOrigin(origin: string | undefined, requestHost?: string): boolean {
  if (!origin) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }

  if (requestHost && parsed.host.toLowerCase() === requestHost.toLowerCase()) {
    return true;
  }

  const extraOrigins = [
    ...(process.env.LAN_ALLOWED_ORIGINS || "").split(","),
    ...(process.env.CORS_ALLOWED_ORIGINS || "").split(","),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  if (process.env.APP_URL) {
    extraOrigins.push(process.env.APP_URL.trim());
  }
  if (extraOrigins.some((allowed) => allowed === origin)) {
    return true;
  }

  return isPrivateLanHostname(parsed.hostname);
}

export function getLocalLanAddresses(): Array<{ interfaceName: string; address: string }> {
  const nets = os.networkInterfaces();
  const results: Array<{ interfaceName: string; address: string }> = [];

  for (const [interfaceName, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal) {
        results.push({ interfaceName, address: entry.address });
      }
    }
  }
  return results;
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function resolveSafeFileInDir(baseDir: string, filename: string): string {
  const normalizedBase = path.resolve(baseDir);
  const cleanName = path.basename(filename);
  const resolved = path.resolve(normalizedBase, cleanName);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error("Invalid file path outside allowed directory");
  }
  return resolved;
}
