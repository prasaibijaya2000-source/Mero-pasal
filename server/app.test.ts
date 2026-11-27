import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApiApp } from "./app";
import {
  generateActivationKeyCode,
  hashSecret,
  hashTokenSha256,
  isAllowedLanOrigin,
  sanitizeCsvCell,
  sanitizeShopLogoUrl,
  signAuthToken,
  verifyAuthToken,
  verifySecret,
} from "./security";

async function startTestServer() {
  const app = createApiApp(0);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as { port: number };
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

test("LAN and CORS allowlists permit local LAN/Wi-Fi IPs, configured origins, and block untrusted origins", () => {
  assert.equal(isAllowedLanOrigin("http://192.168.1.100:5000"), true);
  assert.equal(isAllowedLanOrigin("http://localhost:5171"), true);
  assert.equal(isAllowedLanOrigin("http://localhost:5172"), true);
  assert.equal(isAllowedLanOrigin("http://localhost:5173"), true);
  assert.equal(isAllowedLanOrigin("http://10.0.0.25:3000"), true);
  assert.equal(isAllowedLanOrigin("http://172.16.5.4:3000"), true);
  assert.equal(isAllowedLanOrigin("http://mart-admin.local:3000"), true);
  assert.equal(isAllowedLanOrigin("https://evil.example.com"), false);
  assert.equal(isAllowedLanOrigin("javascript:alert(1)"), false);

  const prev = process.env.CORS_ALLOWED_ORIGINS;
  process.env.CORS_ALLOWED_ORIGINS = "https://saas.mart.com, https://pos.mart.com";
  try {
    assert.equal(isAllowedLanOrigin("https://saas.mart.com"), true);
    assert.equal(isAllowedLanOrigin("https://pos.mart.com"), true);
    assert.equal(isAllowedLanOrigin("https://other.mart.com"), false);
  } finally {
    if (prev === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = prev;
  }
});

test("CSV formula sanitization neutralizes leading formula characters", () => {
  assert.equal(sanitizeCsvCell("=CMD('calc')"), "'=CMD('calc')");
  assert.equal(sanitizeCsvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(sanitizeCsvCell("Normal Item"), "Normal Item");
});

test("security helpers hash secrets, tokens, activation keys, and sanitize logos safely", () => {
  const hashed = hashSecret("super-secret-pass");
  assert.equal(verifySecret("super-secret-pass", hashed), true);
  assert.equal(verifySecret("wrong-pass", hashed), false);

  const sha = hashTokenSha256("verify-token-123");
  assert.equal(sha.length, 64);

  const key = generateActivationKeyCode();
  assert.match(key, /^SGM-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

  const jwt = signAuthToken({
    sub: "owner@example.com",
    role: "owner",
    name: "Shop Owner",
    shopId: 1,
    shopCode: "MART-1001",
  });
  const verified = verifyAuthToken(jwt);
  assert.equal(verified?.role, "owner");
  assert.equal(verified?.shopId, 1);

  assert.equal(
    sanitizeShopLogoUrl("data:image/png;base64,iVBORw0KGgo="),
    "data:image/png;base64,iVBORw0KGgo="
  );
  assert.throws(() => sanitizeShopLogoUrl("data:image/svg+xml;base64,PHN2Zz4="));
  assert.throws(() => sanitizeShopLogoUrl("javascript:alert(1)"));
});

test("API enforces auth guards, RBAC, and exposes SaaS config and health routes", async () => {
  const srv = await startTestServer();
  try {
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean; mode: string };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.mode, "saas-cloud");

    const saasCfg = await fetch(`${srv.baseUrl}/api/saas/config`);
    assert.equal(saasCfg.status, 200);
    const cfgJson = (await saasCfg.json()) as {
      plans: Array<{ id: string }>;
      gateways: Array<{ provider: string }>;
    };
    assert.ok(cfgJson.plans.length >= 2);
    assert.ok(cfgJson.gateways.some((g) => g.provider === "esewa"));

    // Protected store & SaaS endpoints reject unauthenticated calls
    for (const path of [
      "/api/products",
      "/api/vendors/credit",
      "/api/saas/me",
      "/api/saas/admin/overview",
    ]) {
      const res = await fetch(`${srv.baseUrl}${path}`);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated GET ${path}`);
    }

    // Cashier token rejected from admin-only endpoints (403)
    const cashierToken = signAuthToken({
      sub: "STF-001",
      role: "cashier",
      name: "Sita Gurung",
      shopId: 1,
      shopCode: "MART-1001",
    });
    const forbiddenVendor = await fetch(`${srv.baseUrl}/api/vendors/credit`, {
      headers: { Authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(forbiddenVendor.status, 403);

    // Owner token without platform_admin privileges is denied access to central overview
    const ownerToken = signAuthToken({
      sub: "user:99",
      role: "owner",
      userId: 99,
      name: "Mart Owner",
      email: "owner@example.com",
    });
    const forbiddenOverview = await fetch(`${srv.baseUrl}/api/saas/admin/overview`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.ok(
      forbiddenOverview.status === 401 || forbiddenOverview.status === 403,
      `Expected 401 or 403, got ${forbiddenOverview.status}`
    );

    // Invalid bearer token rejected cleanly
    const badTokenRes = await fetch(`${srv.baseUrl}/api/products`, {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    assert.equal(badTokenRes.status, 401);
  } finally {
    await srv.close();
  }
});
