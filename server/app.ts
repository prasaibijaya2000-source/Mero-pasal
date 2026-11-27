import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { and, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "../src/db/index.ts";
import { ensureDefaultShopExists } from "../src/db/queries.ts";
import {
  adminAccounts,
  expenses,
  products,
  purchaseLines,
  purchaseReturns,
  purchases,
  saleBillItems,
  saleBills,
  salesReturns,
  shops,
  staffMembers,
  vendorPayments,
  vendors,
} from "../src/db/schema.ts";
import { createSaasRouter, getShopSubscriptionCheck } from "./saasRoutes";
import {
  getLocalLanAddresses,
  hashSecret,
  isAllowedLanOrigin,
  signAuthToken,
  verifyAuthToken,
  verifyConstantTime,
  verifySecret,
  type AuthRole,
  type AuthTokenPayload,
} from "./security";
import { getRecentBackupLogs, uploadBackupToCloud } from "./services/cloudBackup";
import {
  generateCsvReportString,
  generateExcelReportBuffer,
  type ReportType,
} from "./services/excelExport";

interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

function mapProductToDto(p: typeof products.$inferSelect) {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    price: p.price,
    costPrice: p.costPrice,
    unit: p.unit,
    cat: p.category,
    stock: p.stock,
    reorderLevel: p.reorderLevel,
    supplierName: p.supplierName,
  };
}

function mapBillToDto(
  b: typeof saleBills.$inferSelect,
  items: Array<typeof saleBillItems.$inferSelect>
) {
  return {
    billNo: b.billNo,
    date: b.date.toISOString(),
    staffId: b.staffId,
    staffName: b.staffName,
    subtotal: b.subtotal,
    discount: b.discount,
    total: b.total,
    payment: b.payment,
    tendered: b.tendered,
    change: b.change,
    items: items.map((item) => ({
      code: item.productCode,
      name: item.productName,
      price: item.price,
      unit: item.unit,
      qty: item.qty,
    })),
  };
}

function requireAuth(allowedRoles?: AuthRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: "Invalid or expired session token" });
      return;
    }
    if (allowedRoles && !allowedRoles.includes(payload.role)) {
      res.status(403).json({ error: "Insufficient role permissions" });
      return;
    }
    req.auth = payload;
    next();
  };
}

async function resolveTargetShop(shopCodeRaw?: string) {
  const cleanCode = String(shopCodeRaw || "").trim().toUpperCase();
  if (cleanCode) {
    const rows = await db
      .select()
      .from(shops)
      .where(eq(shops.shopCode, cleanCode))
      .limit(1);
    return rows[0] ?? null;
  }
  const defaultId = await ensureDefaultShopExists();
  const rows = await db
    .select()
    .from(shops)
    .where(eq(shops.id, defaultId))
    .limit(1);
  return rows[0] ?? null;
}

async function requireActiveSubscription(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const shopId = req.auth?.shopId ?? (await ensureDefaultShopExists());
    const subCheck = await getShopSubscriptionCheck(shopId);
    if (!subCheck.isAllowed) {
      res.status(402).json({
        error: subCheck.accessReason,
        code: "SUBSCRIPTION_EXPIRED",
        subscription: subCheck,
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function createApiApp(serverPort: number = Number(process.env.PORT || 3000)) {
  const app = express();

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      const allowed = isAllowedLanOrigin(origin, req.headers.host);
      if (!allowed) {
        callback(new Error("Origin not allowed by network policy"));
        return;
      }
      callback(null, {
        origin: origin || false,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
      });
    })
  );

  app.use(express.json({ limit: "2mb" }));

  // Mount Multi-Tenant SaaS Onboarding, Licensing & Central Monitoring APIs
  app.use("/api/saas", createSaasRouter());

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      mode: "saas-cloud",
      cloudSyncEnabled:
        String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true",
      time: new Date().toISOString(),
    });
  });

  app.get("/api/lan/info", (_req, res) => {
    const interfaces = getLocalLanAddresses();
    const hostUrls = interfaces.map((i) => `http://${i.address}:${serverPort}`);
    res.json({
      host: process.env.HOST || "0.0.0.0",
      port: serverPort,
      interfaces,
      adminUrls: [
        `http://localhost:${serverPort}/admin`,
        ...hostUrls.map((u) => `${u}/admin`),
      ],
      posUrls: [
        `http://localhost:${serverPort}/pos`,
        ...hostUrls.map((u) => `${u}/pos`),
      ],
      cloudSyncEnabled:
        String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true",
    });
  });

  // 1. Store Auth Status, One-Time Setup & Login (Tenant Scoped)
  app.get("/api/auth/status", async (req, res, next) => {
    try {
      const shop = await resolveTargetShop(
        req.query.shopCode ? String(req.query.shopCode) : undefined
      );
      if (!shop) {
        res.status(404).json({ error: "Shop code not found." });
        return;
      }

      const envManaged = Boolean(
        process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_PIN?.trim()
      );
      const adminCountRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(adminAccounts)
        .where(eq(adminAccounts.shopId, shop.id));
      const adminCount = adminCountRows[0]?.count ?? 0;

      const staffList = await db
        .select({
          id: staffMembers.staffCode,
          name: staffMembers.name,
          role: staffMembers.role,
        })
        .from(staffMembers)
        .where(and(eq(staffMembers.shopId, shop.id), eq(staffMembers.active, true)))
        .orderBy(staffMembers.staffCode);

      const subCheck = await getShopSubscriptionCheck(shop.id);

      res.json({
        needsSetup: !envManaged && adminCount === 0,
        envManaged,
        shop: {
          shopId: shop.id,
          shopCode: shop.shopCode,
          name: shop.name,
          address: shop.address,
          phone: shop.phone,
          crNumber: shop.crNumber,
          logoUrl: shop.logoUrl,
          billFooter: shop.billFooter,
        },
        subscription: subCheck,
        staffList,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/setup", async (req, res, next) => {
    try {
      const envManaged = Boolean(
        process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_PIN?.trim()
      );
      if (envManaged) {
        res
          .status(409)
          .json({ error: "Admin credentials are managed via server environment." });
        return;
      }

      const shop = await resolveTargetShop(req.body?.shopCode);
      if (!shop) {
        res.status(404).json({ error: "Shop not found." });
        return;
      }

      const username = String(req.body?.username || "").trim().toLowerCase();
      const displayName = String(req.body?.displayName || "").trim();
      const password = String(req.body?.password || "");
      const pin = String(req.body?.pin || "").trim();

      if (!username || username.length < 3) {
        res.status(400).json({ error: "Username must be at least 3 characters." });
        return;
      }
      if (!displayName) {
        res.status(400).json({ error: "Admin display name is required." });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: "Password must be at least 6 characters." });
        return;
      }
      if (pin && !/^\d{4,6}$/.test(pin)) {
        res.status(400).json({ error: "PIN must be 4 to 6 digits." });
        return;
      }

      const created = await db.transaction(async (tx) => {
        const countRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(adminAccounts)
          .where(eq(adminAccounts.shopId, shop.id));
        if ((countRows[0]?.count ?? 0) > 0) {
          return null;
        }
        const inserted = await tx
          .insert(adminAccounts)
          .values({
            shopId: shop.id,
            username,
            displayName,
            role: "Store Admin",
            passwordHash: hashSecret(password),
            pinHash: pin ? hashSecret(pin) : null,
          })
          .returning();
        return inserted[0];
      });

      if (!created) {
        res.status(409).json({ error: "Admin account is already initialized." });
        return;
      }

      const token = signAuthToken({
        sub: created.username,
        role: "admin",
        name: created.displayName,
        shopId: shop.id,
        shopCode: shop.shopCode,
      });

      res.status(201).json({
        token,
        role: "admin",
        admin: {
          username: created.username,
          name: created.displayName,
          role: created.role,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const mode = String(req.body?.mode || "credentials");
      const shop = await resolveTargetShop(req.body?.shopCode);
      if (!shop) {
        res.status(404).json({ error: "Shop code not found." });
        return;
      }

      const subscription = await getShopSubscriptionCheck(shop.id);

      if (mode === "staff") {
        if (!subscription.isAllowed) {
          res.status(402).json({
            error: subscription.accessReason,
            code: "SUBSCRIPTION_EXPIRED",
            subscription,
          });
          return;
        }

        const staffId = String(req.body?.staffId || "").trim().toUpperCase();
        if (!staffId) {
          res.status(400).json({ error: "Staff barcode ID is required." });
          return;
        }

        const staffRows = await db
          .select()
          .from(staffMembers)
          .where(
            and(
              eq(staffMembers.shopId, shop.id),
              eq(staffMembers.staffCode, staffId)
            )
          )
          .limit(1);
        const staff = staffRows[0];

        if (!staff || !staff.active) {
          res.status(401).json({ error: `Staff ID "${staffId}" not found.` });
          return;
        }

        const token = signAuthToken({
          sub: staff.staffCode,
          role: "cashier",
          name: staff.name,
          staffRole: staff.role,
          shopId: shop.id,
          shopCode: shop.shopCode,
        });

        res.json({
          token,
          role: "cashier",
          staff: {
            id: staff.staffCode,
            name: staff.name,
            role: staff.role,
          },
          billConfig: {
            shopId: shop.id,
            shopCode: shop.shopCode,
            name: shop.name,
            address: shop.address,
            phone: shop.phone,
            crNumber: shop.crNumber,
            logoUrl: shop.logoUrl,
            billFooter: shop.billFooter,
          },
          subscription,
        });
        return;
      }

      // Admin login (credentials or PIN)
      const envUser = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
      const envPass = process.env.ADMIN_PASSWORD?.trim();
      const envPin = process.env.ADMIN_PIN?.trim();

      if (mode === "pin") {
        const pin = String(req.body?.pin || "").trim();
        if (!pin) {
          res.status(400).json({ error: "Admin PIN is required." });
          return;
        }
        if (envPin) {
          if (!verifyConstantTime(pin, envPin)) {
            res.status(401).json({ error: "Invalid admin PIN." });
            return;
          }
          const token = signAuthToken({
            sub: envUser,
            role: "admin",
            name: "Store Admin",
            shopId: shop.id,
            shopCode: shop.shopCode,
          });
          res.json({
            token,
            role: "admin",
            admin: { username: envUser, name: "Store Admin", role: "Store Admin" },
          });
          return;
        }

        const accounts = await db
          .select()
          .from(adminAccounts)
          .where(eq(adminAccounts.shopId, shop.id));
        const matched = accounts.find(
          (acc) => acc.pinHash && verifySecret(pin, acc.pinHash)
        );
        if (!matched) {
          res.status(401).json({ error: "Invalid admin PIN." });
          return;
        }
        const token = signAuthToken({
          sub: matched.username,
          role: "admin",
          name: matched.displayName,
          shopId: shop.id,
          shopCode: shop.shopCode,
        });
        res.json({
          token,
          role: "admin",
          admin: {
            username: matched.username,
            name: matched.displayName,
            role: matched.role,
          },
        });
        return;
      }

      const username = String(req.body?.username || "").trim().toLowerCase();
      const password = String(req.body?.password || "");
      if (!username || !password) {
        res.status(400).json({ error: "Username and password are required." });
        return;
      }

      if (envPass) {
        if (
          !verifyConstantTime(username, envUser) ||
          !verifyConstantTime(password, envPass)
        ) {
          res.status(401).json({ error: "Invalid username or password." });
          return;
        }
        const token = signAuthToken({
          sub: envUser,
          role: "admin",
          name: "Store Admin",
          shopId: shop.id,
          shopCode: shop.shopCode,
        });
        res.json({
          token,
          role: "admin",
          admin: { username: envUser, name: "Store Admin", role: "Store Admin" },
        });
        return;
      }

      const accountRows = await db
        .select()
        .from(adminAccounts)
        .where(
          and(
            eq(adminAccounts.shopId, shop.id),
            eq(adminAccounts.username, username)
          )
        )
        .limit(1);
      const account = accountRows[0];
      if (!account || !verifySecret(password, account.passwordHash)) {
        res.status(401).json({ error: "Invalid username or password." });
        return;
      }

      const token = signAuthToken({
        sub: account.username,
        role: "admin",
        name: account.displayName,
        shopId: shop.id,
        shopCode: shop.shopCode,
      });
      res.json({
        token,
        role: "admin",
        admin: {
          username: account.username,
          name: account.displayName,
          role: account.role,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Helper to resolve shopId from JWT safely
  const getShopIdFromAuth = async (req: AuthenticatedRequest): Promise<number> => {
    if (req.auth?.shopId) return req.auth.shopId;
    return ensureDefaultShopExists();
  };

  // 2. Products & Live Inventory
  app.get(
    "/api/products",
    requireAuth(["admin", "owner", "cashier"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const rows = await db
          .select()
          .from(products)
          .where(eq(products.shopId, shopId))
          .orderBy(desc(products.id));
        res.json({ products: rows.map(mapProductToDto) });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get(
    "/api/products/barcode/:code",
    requireAuth(["admin", "owner", "cashier"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const code = String(req.params.code || "").trim();
        const rows = await db
          .select()
          .from(products)
          .where(and(eq(products.shopId, shopId), eq(products.code, code)))
          .limit(1);
        if (!rows[0]) {
          res.status(404).json({ error: `Barcode "${code}" not found` });
          return;
        }
        res.json({ product: mapProductToDto(rows[0]) });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/products",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const code = String(req.body?.code || "").trim();
        const name = String(req.body?.name || "").trim();
        const unit = String(req.body?.unit || "pc").trim();
        const category = String(req.body?.cat || req.body?.category || "Grocery").trim();
        const supplierName = String(req.body?.supplierName || "Counter Direct").trim();
        const price = Number(req.body?.price);
        const costPrice = Number(req.body?.costPrice);
        const stock = Math.max(0, Math.floor(Number(req.body?.stock ?? 0)));
        const reorderLevel = Math.max(0, Math.floor(Number(req.body?.reorderLevel ?? 15)));

        if (
          !code ||
          !name ||
          !Number.isFinite(price) ||
          price <= 0 ||
          !Number.isFinite(costPrice) ||
          costPrice < 0
        ) {
          res.status(400).json({
            error: "Valid barcode, product name, cost price, and selling price are required.",
          });
          return;
        }

        const existing = await db
          .select()
          .from(products)
          .where(and(eq(products.shopId, shopId), eq(products.code, code)))
          .limit(1);
        if (existing[0]) {
          res.status(409).json({ error: `Barcode "${code}" already exists.` });
          return;
        }

        const created = await db
          .insert(products)
          .values({
            shopId,
            code,
            name,
            price,
            costPrice,
            unit,
            category,
            stock,
            reorderLevel,
            supplierName,
          })
          .returning();
        res.status(201).json({ product: mapProductToDto(created[0]) });
      } catch (err) {
        next(err);
      }
    }
  );

  app.put(
    "/api/products/:id",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const rawParam = String(req.params.id || "").trim();
        const numericId = /^\d+$/.test(rawParam) ? Number(rawParam) : null;

        const existingRows =
          numericId !== null
            ? await db
                .select()
                .from(products)
                .where(
                  and(
                    eq(products.shopId, shopId),
                    or(eq(products.id, numericId), eq(products.code, rawParam))
                  )
                )
                .limit(1)
            : await db
                .select()
                .from(products)
                .where(and(eq(products.shopId, shopId), eq(products.code, rawParam)))
                .limit(1);

        const existing = existingRows[0];
        if (!existing) {
          res.status(404).json({ error: "Product not found." });
          return;
        }

        const patch: Partial<typeof products.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (req.body?.stock !== undefined) {
          const nextStock = Math.floor(Number(req.body.stock));
          if (!Number.isFinite(nextStock) || nextStock < 0) {
            res.status(400).json({ error: "Stock must be zero or greater." });
            return;
          }
          patch.stock = nextStock;
        }
        if (req.body?.price !== undefined) {
          const nextPrice = Number(req.body.price);
          if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
            res.status(400).json({ error: "Selling price must be positive." });
            return;
          }
          patch.price = nextPrice;
        }
        if (req.body?.costPrice !== undefined) {
          const nextCost = Number(req.body.costPrice);
          if (!Number.isFinite(nextCost) || nextCost < 0) {
            res.status(400).json({ error: "Cost price must be zero or greater." });
            return;
          }
          patch.costPrice = nextCost;
        }
        if (req.body?.name) patch.name = String(req.body.name).trim();
        if (req.body?.reorderLevel !== undefined) {
          patch.reorderLevel = Math.max(0, Math.floor(Number(req.body.reorderLevel)));
        }

        const updated = await db
          .update(products)
          .set(patch)
          .where(eq(products.id, existing.id))
          .returning();

        res.json({ product: mapProductToDto(updated[0]) });
      } catch (err) {
        next(err);
      }
    }
  );

  // 3. Sales & Daily EOD Summary (Atomic Stock Decrement + Subscription Check)
  app.get(
    "/api/sales",
    requireAuth(["admin", "owner", "cashier"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const bills = await db
          .select()
          .from(saleBills)
          .where(eq(saleBills.shopId, shopId))
          .orderBy(desc(saleBills.date))
          .limit(200);

        const billIds = bills.map((b) => b.id);
        const allItems =
          billIds.length > 0
            ? await db
                .select()
                .from(saleBillItems)
                .where(inArray(saleBillItems.billId, billIds))
            : [];

        const itemsByBill = new Map<number, Array<typeof saleBillItems.$inferSelect>>();
        for (const item of allItems) {
          const list = itemsByBill.get(item.billId) ?? [];
          list.push(item);
          itemsByBill.set(item.billId, list);
        }

        res.json({
          bills: bills.map((b) => mapBillToDto(b, itemsByBill.get(b.id) ?? [])),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/sales",
    requireAuth(["admin", "owner", "cashier"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
        const rawDiscount = Math.max(0, Number(req.body?.discount ?? 0) || 0);
        const payment = req.body?.payment === "QR" ? "QR" : "Cash";
        const rawTendered = Number(req.body?.tendered ?? 0);

        if (rawItems.length === 0) {
          res.status(400).json({ error: "Cart items cannot be empty." });
          return;
        }

        const aggregated = new Map<string, number>();
        for (const item of rawItems) {
          const code = String(item?.code || "").trim();
          const qty = Math.floor(Number(item?.qty ?? 0));
          if (!code || !Number.isFinite(qty) || qty <= 0) {
            res
              .status(400)
              .json({ error: "Each item requires a valid barcode and positive quantity." });
            return;
          }
          aggregated.set(code, (aggregated.get(code) ?? 0) + qty);
        }

        const now = new Date();
        const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
          2,
          "0"
        )}${String(now.getDate()).padStart(2, "0")}`;

        const createdBill = await db.transaction(async (tx) => {
          const codes = Array.from(aggregated.keys());
          const productRows = await tx
            .select()
            .from(products)
            .where(and(eq(products.shopId, shopId), inArray(products.code, codes)));
          const byCode = new Map(productRows.map((p) => [p.code, p]));

          let subtotal = 0;
          const lineData: Array<{
            productCode: string;
            productName: string;
            price: number;
            unit: string;
            qty: number;
          }> = [];

          for (const [code, qty] of aggregated.entries()) {
            const product = byCode.get(code);
            if (!product) {
              throw Object.assign(new Error(`Product ${code} not found`), { status: 404 });
            }
            if (product.stock < qty) {
              throw Object.assign(
                new Error(
                  `Insufficient stock for ${product.name} (available: ${product.stock}, requested: ${qty})`
                ),
                { status: 409 }
              );
            }

            await tx
              .update(products)
              .set({ stock: sql`${products.stock} - ${qty}`, updatedAt: now })
              .where(eq(products.id, product.id));

            subtotal += product.price * qty;
            lineData.push({
              productCode: product.code,
              productName: product.name,
              price: product.price,
              unit: product.unit,
              qty,
            });
          }

          const discount = Math.min(rawDiscount, subtotal);
          const total = Math.max(0, subtotal - discount);
          const tendered =
            payment === "QR"
              ? total
              : Number.isFinite(rawTendered) && rawTendered >= total
              ? rawTendered
              : total;
          const change = payment === "QR" ? 0 : Math.max(0, tendered - total);

          const prefix = `INV-${dateKey}-`;
          const todayBills = await tx
            .select({ billNo: saleBills.billNo })
            .from(saleBills)
            .where(eq(saleBills.shopId, shopId));
          let maxSeq = 0;
          for (const b of todayBills) {
            if (b.billNo.startsWith(prefix)) {
              const seq = parseInt(b.billNo.split("-").pop() || "0", 10);
              if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
            }
          }
          const billNo = `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;

          const insertedBills = await tx
            .insert(saleBills)
            .values({
              shopId,
              billNo,
              date: now,
              staffId: req.auth?.sub || "STF-001",
              staffName: req.auth?.name || "Counter Staff",
              subtotal,
              discount,
              total,
              payment,
              tendered,
              change,
            })
            .returning();

          const bill = insertedBills[0];
          const insertedItems = await tx
            .insert(saleBillItems)
            .values(lineData.map((l) => ({ ...l, billId: bill.id })))
            .returning();

          const updatedProducts = await tx
            .select()
            .from(products)
            .where(eq(products.shopId, shopId))
            .orderBy(desc(products.id));

          return { bill, items: insertedItems, updatedProducts };
        });

        res.status(201).json({
          bill: mapBillToDto(createdBill.bill, createdBill.items),
          products: createdBill.updatedProducts.map(mapProductToDto),
        });
      } catch (err: unknown) {
        const statusErr = err as { status?: number; message?: string };
        if (statusErr?.status) {
          res.status(statusErr.status).json({ error: statusErr.message });
          return;
        }
        next(err);
      }
    }
  );

  app.get(
    "/api/sales/daily-summary",
    requireAuth(["admin", "owner", "cashier"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);

        const staffFilter = req.query.staffId ? String(req.query.staffId) : undefined;

        const todayBills = await db
          .select()
          .from(saleBills)
          .where(
            and(
              eq(saleBills.shopId, shopId),
              gte(saleBills.date, startOfDay),
              lte(saleBills.date, endOfDay),
              ...(staffFilter ? [eq(saleBills.staffId, staffFilter)] : [])
            )
          )
          .orderBy(desc(saleBills.date));

        const billIds = todayBills.map((b) => b.id);
        const allItems =
          billIds.length > 0
            ? await db
                .select()
                .from(saleBillItems)
                .where(inArray(saleBillItems.billId, billIds))
            : [];

        const itemsByBill = new Map<number, Array<typeof saleBillItems.$inferSelect>>();
        for (const item of allItems) {
          const list = itemsByBill.get(item.billId) ?? [];
          list.push(item);
          itemsByBill.set(item.billId, list);
        }

        const totalRevenue = todayBills.reduce((s, b) => s + b.total, 0);
        const cashTotal = todayBills
          .filter((b) => b.payment === "Cash")
          .reduce((s, b) => s + b.total, 0);
        const qrTotal = todayBills
          .filter((b) => b.payment === "QR")
          .reduce((s, b) => s + b.total, 0);
        const itemsSold = allItems.reduce((s, i) => s + i.qty, 0);

        res.json({
          date: startOfDay.toISOString().slice(0, 10),
          billCount: todayBills.length,
          totalRevenue,
          cashTotal,
          qrTotal,
          itemsSold,
          bills: todayBills.map((b) => mapBillToDto(b, itemsByBill.get(b.id) ?? [])),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // 4. Purchases, Returns & Vendor Credit (Khata)
  app.get(
    "/api/purchases",
    requireAuth(["admin", "owner"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const purchaseRows = await db
          .select()
          .from(purchases)
          .where(eq(purchases.shopId, shopId))
          .orderBy(desc(purchases.date));

        const pIds = purchaseRows.map((p) => p.id);
        const lineRows =
          pIds.length > 0
            ? await db
                .select()
                .from(purchaseLines)
                .where(inArray(purchaseLines.purchaseId, pIds))
            : [];
        const linesByPurchase = new Map<number, Array<typeof purchaseLines.$inferSelect>>();
        for (const line of lineRows) {
          const list = linesByPurchase.get(line.purchaseId) ?? [];
          list.push(line);
          linesByPurchase.set(line.purchaseId, list);
        }

        res.json({
          purchases: purchaseRows.map((p) => ({
            id: p.purchaseCode,
            billNo: p.billNo,
            date: p.date.toISOString(),
            vendorId: p.vendorCode,
            vendorName: p.vendorName,
            totalAmount: p.totalAmount,
            paidAmount: p.paidAmount,
            paymentStatus: p.paymentStatus,
            items: (linesByPurchase.get(p.id) ?? []).map((i) => ({
              code: i.productCode,
              name: i.productName,
              qty: i.qty,
              buyingPrice: i.buyingPrice,
              unit: i.unit,
            })),
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/purchases",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const billNo = String(req.body?.billNo || "").trim();
        const vendorCode = String(req.body?.vendorId || "").trim();
        const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
        const paymentStatus =
          req.body?.paymentStatus === "Paid" || req.body?.paymentStatus === "Partial"
            ? req.body.paymentStatus
            : "Credit";
        const rawPaid = Number(req.body?.paidAmount ?? 0);
        const dateObj = req.body?.date ? new Date(String(req.body.date)) : new Date();

        if (!billNo || !vendorCode || rawItems.length === 0) {
          res
            .status(400)
            .json({ error: "Bill No, Vendor, and at least one item are required." });
          return;
        }

        const result = await db.transaction(async (tx) => {
          const vendorRows = await tx
            .select()
            .from(vendors)
            .where(and(eq(vendors.shopId, shopId), eq(vendors.vendorCode, vendorCode)))
            .limit(1);
          const vendor = vendorRows[0];
          if (!vendor) {
            throw Object.assign(new Error("Vendor not found."), { status: 404 });
          }

          let totalAmount = 0;
          const lines: Array<{
            productCode: string;
            productName: string;
            qty: number;
            buyingPrice: number;
            unit: string;
          }> = [];

          for (const item of rawItems) {
            const code = String(item?.code || "").trim();
            const qty = Math.floor(Number(item?.qty ?? 0));
            const buyingPrice = Number(item?.buyingPrice ?? 0);
            if (
              !code ||
              !Number.isFinite(qty) ||
              qty <= 0 ||
              !Number.isFinite(buyingPrice) ||
              buyingPrice <= 0
            ) {
              throw Object.assign(
                new Error("Invalid purchase item quantity or buying price."),
                { status: 400 }
              );
            }

            const prodRows = await tx
              .select()
              .from(products)
              .where(and(eq(products.shopId, shopId), eq(products.code, code)))
              .limit(1);
            const product = prodRows[0];
            if (!product) {
              throw Object.assign(new Error(`Product ${code} not found.`), { status: 404 });
            }

            await tx
              .update(products)
              .set({
                stock: sql`${products.stock} + ${qty}`,
                costPrice: buyingPrice,
                updatedAt: new Date(),
              })
              .where(eq(products.id, product.id));

            totalAmount += qty * buyingPrice;
            lines.push({
              productCode: product.code,
              productName: product.name,
              qty,
              buyingPrice,
              unit: product.unit,
            });
          }

          const paidAmount =
            paymentStatus === "Paid"
              ? totalAmount
              : paymentStatus === "Credit"
              ? 0
              : Math.min(Math.max(0, Number.isFinite(rawPaid) ? rawPaid : 0), totalAmount);

          const countRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(purchases)
            .where(eq(purchases.shopId, shopId));
          const purchaseCode = `PUR-${1001 + (countRows[0]?.count ?? 0)}`;
          const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;

          const inserted = await tx
            .insert(purchases)
            .values({
              shopId,
              purchaseCode,
              billNo,
              date: validDate,
              vendorCode: vendor.vendorCode,
              vendorName: vendor.name,
              totalAmount,
              paidAmount,
              paymentStatus,
            })
            .returning();

          await tx
            .insert(purchaseLines)
            .values(lines.map((l) => ({ ...l, purchaseId: inserted[0].id })));

          await tx
            .update(vendors)
            .set({
              totalPurchased: sql`${vendors.totalPurchased} + ${totalAmount}`,
              totalPaid: sql`${vendors.totalPaid} + ${paidAmount}`,
              ...(paidAmount > 0 ? { lastPaymentDate: validDate } : {}),
            })
            .where(eq(vendors.id, vendor.id));

          return inserted[0];
        });

        res.status(201).json({ purchase: result });
      } catch (err: unknown) {
        const statusErr = err as { status?: number; message?: string };
        if (statusErr?.status) {
          res.status(statusErr.status).json({ error: statusErr.message });
          return;
        }
        next(err);
      }
    }
  );

  app.get(
    "/api/returns",
    requireAuth(["admin", "owner", "cashier"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const [srRows, prRows] = await Promise.all([
          db
            .select()
            .from(salesReturns)
            .where(eq(salesReturns.shopId, shopId))
            .orderBy(desc(salesReturns.date)),
          db
            .select()
            .from(purchaseReturns)
            .where(eq(purchaseReturns.shopId, shopId))
            .orderBy(desc(purchaseReturns.date)),
        ]);

        res.json({
          salesReturns: srRows.map((r) => ({
            id: r.returnCode,
            date: r.date.toISOString(),
            originalBillNo: r.originalBillNo,
            productCode: r.productCode,
            productName: r.productName,
            qty: r.qty,
            unitPrice: r.unitPrice,
            totalAmount: r.totalAmount,
            returnType: r.returnType,
            reason: r.reason,
          })),
          purchaseReturns: prRows.map((r) => ({
            id: r.returnCode,
            date: r.date.toISOString(),
            vendorId: r.vendorCode,
            vendorName: r.vendorName,
            purchaseBillNo: r.purchaseBillNo,
            productCode: r.productCode,
            productName: r.productName,
            qty: r.qty,
            unitCost: r.unitCost,
            totalCredit: r.totalCredit,
            reason: r.reason,
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/returns/sales",
    requireAuth(["admin", "owner", "cashier"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const originalBillNo = String(req.body?.originalBillNo || "").trim();
        const productCode = String(req.body?.productCode || "").trim();
        const qty = Math.max(1, Math.floor(Number(req.body?.qty ?? 0)));
        const unitPrice = Math.max(0, Number(req.body?.unitPrice ?? 0));
        const returnType = req.body?.returnType === "Exchange" ? "Exchange" : "Refund";
        const reason = String(req.body?.reason || "Customer return").trim();

        if (!originalBillNo || !productCode || !Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({
            error: "Original bill number, product, and positive quantity are required.",
          });
          return;
        }

        const created = await db.transaction(async (tx) => {
          const prodRows = await tx
            .select()
            .from(products)
            .where(and(eq(products.shopId, shopId), eq(products.code, productCode)))
            .limit(1);
          const product = prodRows[0];
          if (!product) {
            throw Object.assign(new Error("Product not found."), { status: 404 });
          }

          await tx
            .update(products)
            .set({ stock: sql`${products.stock} + ${qty}`, updatedAt: new Date() })
            .where(eq(products.id, product.id));

          const countRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(salesReturns)
            .where(eq(salesReturns.shopId, shopId));
          const effectiveUnitPrice =
            Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : product.price;

          const inserted = await tx
            .insert(salesReturns)
            .values({
              shopId,
              returnCode: `SR-${301 + (countRows[0]?.count ?? 0)}`,
              originalBillNo,
              productCode: product.code,
              productName: product.name,
              qty,
              unitPrice: effectiveUnitPrice,
              totalAmount: qty * effectiveUnitPrice,
              returnType,
              reason,
            })
            .returning();

          return inserted[0];
        });

        res.status(201).json({
          salesReturn: {
            id: created.returnCode,
            date: created.date.toISOString(),
            originalBillNo: created.originalBillNo,
            productCode: created.productCode,
            productName: created.productName,
            qty: created.qty,
            unitPrice: created.unitPrice,
            totalAmount: created.totalAmount,
            returnType: created.returnType,
            reason: created.reason,
          },
        });
      } catch (err: unknown) {
        const statusErr = err as { status?: number; message?: string };
        if (statusErr?.status) {
          res.status(statusErr.status).json({ error: statusErr.message });
          return;
        }
        next(err);
      }
    }
  );

  app.post(
    "/api/returns/purchases",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const vendorCode = String(req.body?.vendorId || "").trim();
        const purchaseBillNo = String(req.body?.purchaseBillNo || "N/A").trim();
        const productCode = String(req.body?.productCode || "").trim();
        const qty = Math.max(1, Math.floor(Number(req.body?.qty ?? 0)));
        const unitCost = Math.max(0, Number(req.body?.unitCost ?? 0));
        const reason = String(req.body?.reason || "Damaged / returned to supplier").trim();

        if (!vendorCode || !productCode || !Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({
            error: "Vendor, product, and positive quantity are required.",
          });
          return;
        }

        const created = await db.transaction(async (tx) => {
          const [vendorRows, prodRows] = await Promise.all([
            tx
              .select()
              .from(vendors)
              .where(and(eq(vendors.shopId, shopId), eq(vendors.vendorCode, vendorCode)))
              .limit(1),
            tx
              .select()
              .from(products)
              .where(and(eq(products.shopId, shopId), eq(products.code, productCode)))
              .limit(1),
          ]);
          const vendor = vendorRows[0];
          const product = prodRows[0];
          if (!vendor || !product) {
            throw Object.assign(new Error("Vendor or product not found."), { status: 404 });
          }

          const nextStock = Math.max(0, product.stock - qty);
          await tx
            .update(products)
            .set({ stock: nextStock, updatedAt: new Date() })
            .where(eq(products.id, product.id));

          const effectiveUnitCost =
            Number.isFinite(unitCost) && unitCost > 0 ? unitCost : product.costPrice;
          const totalCredit = qty * effectiveUnitCost;

          await tx
            .update(vendors)
            .set({
              totalPurchased: Math.max(
                vendor.totalPaid,
                vendor.totalPurchased - totalCredit
              ),
            })
            .where(eq(vendors.id, vendor.id));

          const countRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(purchaseReturns)
            .where(eq(purchaseReturns.shopId, shopId));

          const inserted = await tx
            .insert(purchaseReturns)
            .values({
              shopId,
              returnCode: `PR-${201 + (countRows[0]?.count ?? 0)}`,
              vendorCode: vendor.vendorCode,
              vendorName: vendor.name,
              purchaseBillNo,
              productCode: product.code,
              productName: product.name,
              qty,
              unitCost: effectiveUnitCost,
              totalCredit,
              reason,
            })
            .returning();

          return inserted[0];
        });

        res.status(201).json({
          purchaseReturn: {
            id: created.returnCode,
            date: created.date.toISOString(),
            vendorId: created.vendorCode,
            vendorName: created.vendorName,
            purchaseBillNo: created.purchaseBillNo,
            productCode: created.productCode,
            productName: created.productName,
            qty: created.qty,
            unitCost: created.unitCost,
            totalCredit: created.totalCredit,
            reason: created.reason,
          },
        });
      } catch (err: unknown) {
        const statusErr = err as { status?: number; message?: string };
        if (statusErr?.status) {
          res.status(statusErr.status).json({ error: statusErr.message });
          return;
        }
        next(err);
      }
    }
  );

  app.get(
    "/api/vendors/credit",
    requireAuth(["admin", "owner"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const [vendorRows, paymentRows] = await Promise.all([
          db
            .select()
            .from(vendors)
            .where(eq(vendors.shopId, shopId))
            .orderBy(vendors.vendorCode),
          db
            .select()
            .from(vendorPayments)
            .where(eq(vendorPayments.shopId, shopId))
            .orderBy(desc(vendorPayments.date)),
        ]);

        res.json({
          vendors: vendorRows.map((v) => ({
            id: v.vendorCode,
            name: v.name,
            phone: v.phone,
            address: v.address,
            pan: v.pan,
            totalPurchased: v.totalPurchased,
            totalPaid: v.totalPaid,
            pendingBalance: Math.max(0, v.totalPurchased - v.totalPaid),
            lastPaymentDate: v.lastPaymentDate ? v.lastPaymentDate.toISOString() : null,
          })),
          vendorPayments: paymentRows.map((p) => ({
            id: p.paymentCode,
            date: p.date.toISOString(),
            vendorId: p.vendorCode,
            vendorName: p.vendorName,
            amount: p.amount,
            mode: p.mode,
            reference: p.reference,
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/vendors",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const name = String(req.body?.name || "").trim();
        if (!name) {
          res.status(400).json({ error: "Vendor name is required." });
          return;
        }

        const countRows = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(vendors)
          .where(eq(vendors.shopId, shopId));
        const vendorCode = `VND-${String((countRows[0]?.count ?? 0) + 1).padStart(3, "0")}`;

        const created = await db
          .insert(vendors)
          .values({
            shopId,
            vendorCode,
            name,
            phone: String(req.body?.phone || "N/A").trim(),
            address: String(req.body?.address || "Pokhara").trim(),
            pan: String(req.body?.pan || "N/A").trim(),
          })
          .returning();

        const v = created[0];
        res.status(201).json({
          vendor: {
            id: v.vendorCode,
            name: v.name,
            phone: v.phone,
            address: v.address,
            pan: v.pan,
            totalPurchased: v.totalPurchased,
            totalPaid: v.totalPaid,
            pendingBalance: 0,
            lastPaymentDate: null,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/vendors/payments",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const vendorCode = String(req.body?.vendorId || "").trim();
        const amount = Number(req.body?.amount ?? 0);
        const mode = String(req.body?.mode || "Cash").trim();
        const reference = String(req.body?.reference || "Counter Khata Settlement").trim();

        if (!vendorCode || !Number.isFinite(amount) || amount <= 0) {
          res
            .status(400)
            .json({ error: "Vendor ID and positive payment amount are required." });
          return;
        }

        const created = await db.transaction(async (tx) => {
          const vendorRows = await tx
            .select()
            .from(vendors)
            .where(and(eq(vendors.shopId, shopId), eq(vendors.vendorCode, vendorCode)))
            .limit(1);
          const vendor = vendorRows[0];
          if (!vendor) {
            throw Object.assign(new Error("Vendor not found."), { status: 404 });
          }

          const now = new Date();
          await tx
            .update(vendors)
            .set({
              totalPaid: sql`${vendors.totalPaid} + ${amount}`,
              lastPaymentDate: now,
            })
            .where(eq(vendors.id, vendor.id));

          const countRows = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(vendorPayments)
            .where(eq(vendorPayments.shopId, shopId));

          const inserted = await tx
            .insert(vendorPayments)
            .values({
              shopId,
              paymentCode: `PAY-${501 + (countRows[0]?.count ?? 0)}`,
              date: now,
              vendorCode: vendor.vendorCode,
              vendorName: vendor.name,
              amount,
              mode,
              reference,
            })
            .returning();
          return inserted[0];
        });

        res.status(201).json({
          payment: {
            id: created.paymentCode,
            date: created.date.toISOString(),
            vendorId: created.vendorCode,
            vendorName: created.vendorName,
            amount: created.amount,
            mode: created.mode,
            reference: created.reference,
          },
        });
      } catch (err: unknown) {
        const statusErr = err as { status?: number; message?: string };
        if (statusErr?.status) {
          res.status(statusErr.status).json({ error: statusErr.message });
          return;
        }
        next(err);
      }
    }
  );

  // 5. Expenses & Excel/CSV Reports Export
  app.get(
    "/api/expenses",
    requireAuth(["admin", "owner"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const rows = await db
          .select()
          .from(expenses)
          .where(eq(expenses.shopId, shopId))
          .orderBy(desc(expenses.date));

        res.json({
          expenses: rows.map((e) => ({
            id: e.expenseCode,
            date: e.date.toISOString(),
            category: e.category,
            description: e.description,
            amount: e.amount,
            paymentMode: e.paymentMode,
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    "/api/expenses",
    requireAuth(["admin", "owner"]),
    requireActiveSubscription,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const category = String(req.body?.category || "Other").trim();
        const description = String(req.body?.description || "").trim();
        const amount = Number(req.body?.amount ?? 0);
        const paymentMode = req.body?.paymentMode === "QR / Bank" ? "QR / Bank" : "Cash";
        const dateObj = req.body?.date ? new Date(String(req.body.date)) : new Date();

        if (!description || !Number.isFinite(amount) || amount <= 0) {
          res.status(400).json({ error: "Description and positive amount are required." });
          return;
        }

        const countRows = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(expenses)
          .where(eq(expenses.shopId, shopId));
        const expenseCode = `EXP-${401 + (countRows[0]?.count ?? 0)}-${Date.now()
          .toString()
          .slice(-3)}`;

        const created = await db
          .insert(expenses)
          .values({
            shopId,
            expenseCode,
            date: Number.isNaN(dateObj.getTime()) ? new Date() : dateObj,
            category,
            description,
            amount,
            paymentMode,
          })
          .returning();

        res.status(201).json({
          expense: {
            id: created[0].expenseCode,
            date: created[0].date.toISOString(),
            category: created[0].category,
            description: created[0].description,
            amount: created[0].amount,
            paymentMode: created[0].paymentMode,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    "/api/expenses/:id",
    requireAuth(["admin", "owner"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const expenseCode = String(req.params.id || "").trim();
        await db
          .delete(expenses)
          .where(and(eq(expenses.shopId, shopId), eq(expenses.expenseCode, expenseCode)));
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get(
    "/api/reports/export",
    requireAuth(["admin", "owner"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const rawType = String(req.query.type || "sales").toLowerCase();
        const reportType: ReportType =
          rawType === "stock" || rawType === "expenses" || rawType === "vendors"
            ? rawType
            : "sales";
        const format = String(req.query.format || "excel").toLowerCase();
        const dateStamp = new Date().toISOString().slice(0, 10);

        if (format === "csv") {
          const csv = await generateCsvReportString(shopId, reportType);
          res.setHeader("Content-Type", "text/csv; charset=utf-8");
          res.setHeader(
            "Content-Disposition",
            `attachment; filename="mart-${reportType}-${dateStamp}.csv"`
          );
          res.send(csv);
          return;
        }

        const buffer = await generateExcelReportBuffer(shopId, reportType);
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="mart-${reportType}-${dateStamp}.xlsx"`
        );
        res.send(buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  // 6. Snapshot Backup Endpoints
  app.get("/api/backup/status", requireAuth(["admin", "owner"]), (_req, res) => {
    res.json({
      cloudSyncEnabled:
        String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true",
      provider: process.env.CLOUD_PROVIDER || "s3",
      logs: getRecentBackupLogs(),
    });
  });

  app.post(
    "/api/backup/run",
    requireAuth(["admin", "owner"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const shopId = await getShopIdFromAuth(req);
        const result = await uploadBackupToCloud(shopId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : "Internal server error";
    res.status(500).json({ error: message });
  });

  return app;
}
