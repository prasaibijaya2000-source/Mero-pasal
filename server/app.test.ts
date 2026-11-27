import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApiApp } from "./app";
import { prisma } from "./db";
import { isAllowedLanOrigin, sanitizeCsvCell } from "./security";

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

test("LAN CORS allowlist permits local LAN/Wi-Fi IPs and blocks external untrusted origins", () => {
  assert.equal(isAllowedLanOrigin("http://192.168.1.100:5000"), true);
  assert.equal(isAllowedLanOrigin("http://10.0.0.25:3000"), true);
  assert.equal(isAllowedLanOrigin("http://172.16.5.4:3000"), true);
  assert.equal(isAllowedLanOrigin("http://mart-admin.local:3000"), true);
  assert.equal(isAllowedLanOrigin("https://evil.example.com"), false);
  assert.equal(isAllowedLanOrigin("javascript:alert(1)"), false);
});

test("CSV formula sanitization neutralizes leading formula characters", () => {
  assert.equal(sanitizeCsvCell("=CMD('calc')"), "'=CMD('calc')");
  assert.equal(sanitizeCsvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(sanitizeCsvCell("Normal Item"), "Normal Item");
});

test("API enforces auth, RBAC, atomic stock decrement, Excel export, and local backup", async () => {
  const srv = await startTestServer();
  try {
    // 1. Unauthenticated access rejected
    const unauthed = await fetch(`${srv.baseUrl}/api/products`);
    assert.equal(unauthed.status, 401);

    // 2. Cashier barcode login & RBAC
    const staffLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "staff", staffId: "STF-001" }),
    });
    assert.equal(staffLogin.status, 200);
    const { token: cashierToken } = (await staffLogin.json()) as { token: string };
    assert.ok(cashierToken);

    // Cashier forbidden on admin-only routes
    const cashierForbidden = await fetch(`${srv.baseUrl}/api/vendors/credit`, {
      headers: { Authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(cashierForbidden.status, 403);

    // Fast barcode lookup works for cashier
    const lookupRes = await fetch(`${srv.baseUrl}/api/products/barcode/8901234500011`, {
      headers: { Authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(lookupRes.status, 200);
    const { product: beforeProd } = (await lookupRes.json()) as {
      product: { code: string; stock: number; price: number; name: string; unit: string };
    };
    assert.ok(beforeProd.stock >= 2);

    // Atomic sale decrements stock on main DB
    const saleRes = await fetch(`${srv.baseUrl}/api/sales`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cashierToken}`,
      },
      body: JSON.stringify({
        items: [
          {
            code: beforeProd.code,
            name: beforeProd.name,
            price: beforeProd.price,
            unit: beforeProd.unit,
            qty: 2,
          },
        ],
        discount: 0,
        payment: "Cash",
        tendered: beforeProd.price * 2,
      }),
    });
    assert.equal(saleRes.status, 201);
    const saleBody = (await saleRes.json()) as {
      bill: { billNo: string; staffId: string };
      products: Array<{ code: string; stock: number }>;
    };
    assert.equal(saleBody.bill.staffId, "STF-001");
    const afterProd = saleBody.products.find((p) => p.code === beforeProd.code);
    assert.equal(afterProd?.stock, beforeProd.stock - 2);

    // Restore stock cleanly by deleting test sale bill & resetting stock
    await prisma.$transaction([
      prisma.saleBill.delete({ where: { billNo: saleBody.bill.billNo } }),
      prisma.product.update({
        where: { code: beforeProd.code },
        data: { stock: beforeProd.stock },
      }),
    ]);

    // 3. Test Admin Auth (using temporary env override for test run)
    const prevUser = process.env.ADMIN_USERNAME;
    const prevPass = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_USERNAME = "testadmin";
    process.env.ADMIN_PASSWORD = "test-password-123";

    try {
      const adminLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "credentials",
          username: "testadmin",
          password: "test-password-123",
        }),
      });
      assert.equal(adminLogin.status, 200);
      const { token: adminToken } = (await adminLogin.json()) as { token: string };

      // Excel export returns valid .xlsx workbook (ZIP PK header)
      const exportRes = await fetch(
        `${srv.baseUrl}/api/reports/export?type=sales&format=excel`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      assert.equal(exportRes.status, 200);
      assert.ok(
        exportRes.headers
          .get("content-type")
          ?.includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      );
      const buf = Buffer.from(await exportRes.arrayBuffer());
      assert.equal(buf.slice(0, 2).toString("utf8"), "PK");

      // Local backup runs with CLOUD_SYNC_ENABLED=false
      const backupRes = await fetch(`${srv.baseUrl}/api/backup/run`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(backupRes.status, 200);
      const backupJson = (await backupRes.json()) as {
        cloudSyncEnabled: boolean;
        uploaded: boolean;
        target: string;
        sizeBytes: number;
      };
      assert.equal(backupJson.cloudSyncEnabled, false);
      assert.equal(backupJson.uploaded, false);
      assert.equal(backupJson.target, "local");
      assert.ok(backupJson.sizeBytes > 0);
    } finally {
      if (prevUser === undefined) delete process.env.ADMIN_USERNAME;
      else process.env.ADMIN_USERNAME = prevUser;
      if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = prevPass;
    }
  } finally {
    await srv.close();
    await prisma.$disconnect();
  }
});
