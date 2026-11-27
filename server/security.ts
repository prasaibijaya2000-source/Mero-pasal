import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import jwt from "jsonwebtoken";

export type AuthRole = "admin" | "cashier";

export interface AuthTokenPayload {
  sub: string;
  role: AuthRole;
  name: string;
  staffRole?: string;
}

// Per-process ephemeral fallback secret if JWT_SECRET is not provided in env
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
    if (role !== "admin" && role !== "cashier") return null;
    if (typeof decoded.sub !== "string" || typeof decoded.name !== "string") return null;
    return {
      sub: decoded.sub,
      role,
      name: decoded.name,
      staffRole: typeof decoded.staffRole === "string" ? decoded.staffRole : undefined,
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
  // Non-browser clients (e.g. curl or same-origin navigation) omit Origin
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

  // Same host match
  if (requestHost && parsed.host.toLowerCase() === requestHost.toLowerCase()) {
    return true;
  }

  // Explicitly configured APP_URL or LAN_ALLOWED_ORIGINS
  const extraOrigins = (process.env.LAN_ALLOWED_ORIGINS || "")
    .split(",")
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
