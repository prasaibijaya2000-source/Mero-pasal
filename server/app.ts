import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { ensureDatabaseSeeded, prisma } from "./db";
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
import { uploadBackupToCloud } from "./services/cloudBackup";
import {
  generateCsvReportString,
  generateExcelReportBuffer,
  type ReportType,
} from "./services/excelExport";

interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

function mapProductToDto(p: {
  id: number;
  code: string;
  name: string;
  price: number;
  costPrice: number;
  unit: string;
  category: string;
  stock: number;
  reorderLevel: number;
  supplierName: string;
}) {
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

function mapBillToDto(b: {
  billNo: string;
  date: Date;
  staffId: string;
  staffName: string;
  subtotal: number;
  discount: number;
  total: number;
  payment: string;
  tendered: number;
  change: number;
  items: Array<{
    productCode: string;
    productName: string;
    price: number;
    unit: string;
    qty: number;
  }>;
}) {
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
    items: b.items.map((item) => ({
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

export function createApiApp(serverPort: number = Number(process.env.PORT || 3000)) {
  const app = express();

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      const allowed = isAllowedLanOrigin(origin, req.headers.host);
      if (!allowed) {
        callback(new Error("Origin not allowed by LAN policy"));
        return;
      }
      callback(null, {
        origin: origin || false,
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
      });
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // Ensure DB is seeded on first API request
  app.use("/api", async (_req, _res, next) => {
    try {
      await ensureDatabaseSeeded();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      mode: "local-lan",
      database: "sqlite",
      cloudSyncEnabled:
        String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true",
      time: new Date().toISOString(),
    });
  });

  app.get("/api/lan/info", (_req, res) => {
    const interfaces = getLocalLanAddresses();
    const hostUrls = interfaces.map(
      (i) => `http://${i.address}:${serverPort}`
    );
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

  // 1. Auth Status, One-Time Setup & Login
  app.get("/api/auth/status", async (_req, res, next) => {
    try {
      const envManaged = Boolean(
        process.env.ADMIN_PASSWORD?.trim() || process.env.ADMIN_PIN?.trim()
      );
      const adminCount = await prisma.adminAccount.count();
      const staffList = await prisma.staffMember.findMany({
        where: { active: true },
        orderBy: { id: "asc" },
        select: { id: true, name: true, role: true },
      });

      res.json({
        needsSetup: !envManaged && adminCount === 0,
        envManaged,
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

      const created = await prisma.$transaction(async (tx) => {
        const existingCount = await tx.adminAccount.count();
        if (existingCount > 0) {
          return null;
        }
        return tx.adminAccount.create({
          data: {
            username,
            displayName,
            role: "Store Admin",
            passwordHash: hashSecret(password),
            pinHash: pin ? hashSecret(pin) : null,
          },
        });
      });

      if (!created) {
        res.status(409).json({ error: "Admin account is already initialized." });
        return;
      }

      const token = signAuthToken({
        sub: created.username,
        role: "admin",
        name: created.displayName,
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

      if (mode === "staff") {
        const staffId = String(req.body?.staffId || "").trim().toUpperCase();
        if (!staffId) {
          res.status(400).json({ error: "Staff barcode ID is required." });
          return;
        }
        const staff = await prisma.staffMember.findUnique({
          where: { id: staffId },
        });
        if (!staff || !staff.active) {
          res.status(401).json({ error: `Staff ID "${staffId}" not found.` });
          return;
        }

        const token = signAuthToken({
          sub: staff.id,
          role: "cashier",
          name: staff.name,
          staffRole: staff.role,
        });

        res.json({
          token,
          role: "cashier",
          staff: {
            id: staff.id,
            name: staff.name,
            role: staff.role,
          },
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
          });
          res.json({
            token,
            role: "admin",
            admin: { username: envUser, name: "Store Admin", role: "Store Admin" },
          });
          return;
        }

        const accounts = await prisma.adminAccount.findMany();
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

      // Username + Password login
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
        });
        res.json({
          token,
          role: "admin",
          admin: { username: envUser, name: "Store Admin", role: "Store Admin" },
        });
        return;
      }

      const account = await prisma.adminAccount.findUnique({
        where: { username },
      });
      if (!account || !verifySecret(password, account.passwordHash)) {
        res.status(401).json({ error: "Invalid username or password." });
        return;
      }

      const token = signAuthToken({
        sub: account.username,
        role: "admin",
        name: account.displayName,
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

  // 2. Products & Live Inventory
  app.get("/api/products", requireAuth(["admin", "cashier"]), async (_req, res, next) => {
    try {
      const products = await prisma.product.findMany({ orderBy: { id: "desc" } });
      res.json({ products: products.map(mapProductToDto) });
    } catch (err) {
      next(err);
    }
  });

  app.get(
    "/api/products/barcode/:code",
    requireAuth(["admin", "cashier"]),
    async (req, res, next) => {
      try {
        const code = String(req.params.code || "").trim();
        const product = await prisma.product.findUnique({ where: { code } });
        if (!product) {
          res.status(404).json({ error: `Barcode "${code}" not found` });
          return;
        }
        res.json({ product: mapProductToDto(product) });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post("/api/products", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const code = String(req.body?.code || "").trim();
      const name = String(req.body?.name || "").trim();
      const unit = String(req.body?.unit || "pc").trim();
      const category = String(req.body?.cat || req.body?.category || "Grocery").trim();
      const supplierName = String(req.body?.supplierName || "Counter Direct").trim();
      const price = Number(req.body?.price);
      const costPrice = Number(req.body?.costPrice);
      const stock = Math.max(0, Math.floor(Number(req.body?.stock ?? 0)));
      const reorderLevel = Math.max(0, Math.floor(Number(req.body?.reorderLevel ?? 15)));

      if (!code || !name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(costPrice) || costPrice < 0) {
        res.status(400).json({ error: "Valid barcode, product name, cost price, and selling price are required." });
        return;
      }

      const existing = await prisma.product.findUnique({ where: { code } });
      if (existing) {
        res.status(409).json({ error: `Barcode "${code}" already exists.` });
        return;
      }

      const created = await prisma.product.create({
        data: {
          code,
          name,
          price,
          costPrice,
          unit,
          category,
          stock,
          reorderLevel,
          supplierName,
        },
      });
      res.status(201).json({ product: mapProductToDto(created) });
    } catch (err) {
      next(err);
    }
  });

  app.put("/api/products/:id", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const rawParam = String(req.params.id || "").trim();
      const numericId = /^\d+$/.test(rawParam) ? Number(rawParam) : null;
      const existing =
        numericId !== null
          ? await prisma.product.findFirst({
              where: { OR: [{ id: numericId }, { code: rawParam }] },
            })
          : await prisma.product.findUnique({ where: { code: rawParam } });

      if (!existing) {
        res.status(404).json({ error: "Product not found." });
        return;
      }

      const data: Record<string, unknown> = {};
      if (req.body?.stock !== undefined) {
        const nextStock = Math.floor(Number(req.body.stock));
        if (!Number.isFinite(nextStock) || nextStock < 0) {
          res.status(400).json({ error: "Stock must be zero or greater." });
          return;
        }
        data.stock = nextStock;
      }
      if (req.body?.price !== undefined) {
        const nextPrice = Number(req.body.price);
        if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
          res.status(400).json({ error: "Selling price must be positive." });
          return;
        }
        data.price = nextPrice;
      }
      if (req.body?.costPrice !== undefined) {
        const nextCost = Number(req.body.costPrice);
        if (!Number.isFinite(nextCost) || nextCost < 0) {
          res.status(400).json({ error: "Cost price must be zero or greater." });
          return;
        }
        data.costPrice = nextCost;
      }
      if (req.body?.name) data.name = String(req.body.name).trim();
      if (req.body?.reorderLevel !== undefined) {
        data.reorderLevel = Math.max(0, Math.floor(Number(req.body.reorderLevel)));
      }

      const updated = await prisma.product.update({
        where: { id: existing.id },
        data,
      });

      res.json({ product: mapProductToDto(updated) });
    } catch (err) {
      next(err);
    }
  });

  // 3. Sales & Daily EOD Summary (Atomic Stock Decrement)
  app.get("/api/sales", requireAuth(["admin", "cashier"]), async (_req, res, next) => {
    try {
      const bills = await prisma.saleBill.findMany({
        include: { items: true },
        orderBy: { date: "desc" },
        take: 200,
      });
      res.json({ bills: bills.map(mapBillToDto) });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    "/api/sales",
    requireAuth(["admin", "cashier"]),
    async (req: AuthenticatedRequest, res, next) => {
      try {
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
            res.status(400).json({ error: "Each item requires a valid barcode and positive quantity." });
            return;
          }
          aggregated.set(code, (aggregated.get(code) ?? 0) + qty);
        }

        const now = new Date();
        const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
          2,
          "0"
        )}${String(now.getDate()).padStart(2, "0")}`;

        const createdBill = await prisma.$transaction(async (tx) => {
          const codes = Array.from(aggregated.keys());
          const products = await tx.product.findMany({
            where: { code: { in: codes } },
          });
          const byCode = new Map(products.map((p) => [p.code, p]));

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

            await tx.product.update({
              where: { id: product.id },
              data: { stock: { decrement: qty } },
            });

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
            payment === "QR" ? total : Number.isFinite(rawTendered) && rawTendered >= total ? rawTendered : total;
          const change = payment === "QR" ? 0 : Math.max(0, tendered - total);

          const todayBills = await tx.saleBill.findMany({
            where: { billNo: { startsWith: `INV-${dateKey}-` } },
            select: { billNo: true },
          });
          let maxSeq = 0;
          for (const b of todayBills) {
            const seq = parseInt(b.billNo.split("-").pop() || "0", 10);
            if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
          }
          const billNo = `INV-${dateKey}-${String(maxSeq + 1).padStart(4, "0")}`;

          const bill = await tx.saleBill.create({
            data: {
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
              items: {
                create: lineData,
              },
            },
            include: { items: true },
          });

          const updatedProducts = await tx.product.findMany({ orderBy: { id: "desc" } });
          return { bill, updatedProducts };
        });

        res.status(201).json({
          bill: mapBillToDto(createdBill.bill),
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
    requireAuth(["admin", "cashier"]),
    async (req, res, next) => {
      try {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);

        const staffFilter = req.query.staffId ? String(req.query.staffId) : undefined;

        const todayBills = await prisma.saleBill.findMany({
          where: {
            date: { gte: startOfDay, lte: endOfDay },
            ...(staffFilter ? { staffId: staffFilter } : {}),
          },
          include: { items: true },
          orderBy: { date: "desc" },
        });

        const totalRevenue = todayBills.reduce((s, b) => s + b.total, 0);
        const cashTotal = todayBills
          .filter((b) => b.payment === "Cash")
          .reduce((s, b) => s + b.total, 0);
        const qrTotal = todayBills
          .filter((b) => b.payment === "QR")
          .reduce((s, b) => s + b.total, 0);
        const itemsSold = todayBills.reduce(
          (s, b) => s + b.items.reduce((acc, i) => acc + i.qty, 0),
          0
        );

        res.json({
          date: startOfDay.toISOString().slice(0, 10),
          billCount: todayBills.length,
          totalRevenue,
          cashTotal,
          qrTotal,
          itemsSold,
          bills: todayBills.map(mapBillToDto),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // 4. Purchases, Returns & Vendor Credit (Khata)
  app.get("/api/purchases", requireAuth(["admin"]), async (_req, res, next) => {
    try {
      const purchases = await prisma.purchase.findMany({
        include: { items: true },
        orderBy: { date: "desc" },
      });
      res.json({
        purchases: purchases.map((p) => ({
          id: p.id,
          billNo: p.billNo,
          date: p.date.toISOString(),
          vendorId: p.vendorId,
          vendorName: p.vendorName,
          totalAmount: p.totalAmount,
          paidAmount: p.paidAmount,
          paymentStatus: p.paymentStatus,
          items: p.items.map((i) => ({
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
  });

  app.post("/api/purchases", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const billNo = String(req.body?.billNo || "").trim();
      const vendorId = String(req.body?.vendorId || "").trim();
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      const paymentStatus =
        req.body?.paymentStatus === "Paid" || req.body?.paymentStatus === "Partial"
          ? req.body.paymentStatus
          : "Credit";
      const rawPaid = Number(req.body?.paidAmount ?? 0);
      const dateObj = req.body?.date ? new Date(String(req.body.date)) : new Date();

      if (!billNo || !vendorId || rawItems.length === 0) {
        res.status(400).json({ error: "Bill No, Vendor, and at least one item are required." });
        return;
      }

      const result = await prisma.$transaction(async (tx) => {
        const vendor = await tx.vendor.findUnique({ where: { id: vendorId } });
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
          if (!code || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(buyingPrice) || buyingPrice <= 0) {
            throw Object.assign(new Error("Invalid purchase item quantity or buying price."), {
              status: 400,
            });
          }

          const product = await tx.product.findUnique({ where: { code } });
          if (!product) {
            throw Object.assign(new Error(`Product ${code} not found.`), { status: 404 });
          }

          await tx.product.update({
            where: { id: product.id },
            data: {
              stock: { increment: qty },
              costPrice: buyingPrice,
            },
          });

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

        const count = await tx.purchase.count();
        const id = `PUR-${1001 + count}`;

        const created = await tx.purchase.create({
          data: {
            id,
            billNo,
            date: Number.isNaN(dateObj.getTime()) ? new Date() : dateObj,
            vendorId: vendor.id,
            vendorName: vendor.name,
            totalAmount,
            paidAmount,
            paymentStatus,
            items: { create: lines },
          },
          include: { items: true },
        });

        await tx.vendor.update({
          where: { id: vendor.id },
          data: {
            totalPurchased: { increment: totalAmount },
            totalPaid: { increment: paidAmount },
            ...(paidAmount > 0 ? { lastPaymentDate: created.date } : {}),
          },
        });

        return created;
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
  });

  app.get("/api/returns", requireAuth(["admin", "cashier"]), async (_req, res, next) => {
    try {
      const [salesReturns, purchaseReturns] = await Promise.all([
        prisma.salesReturn.findMany({ orderBy: { date: "desc" } }),
        prisma.purchaseReturn.findMany({ orderBy: { date: "desc" } }),
      ]);
      res.json({
        salesReturns: salesReturns.map((r) => ({ ...r, date: r.date.toISOString() })),
        purchaseReturns: purchaseReturns.map((r) => ({ ...r, date: r.date.toISOString() })),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/returns/sales", requireAuth(["admin", "cashier"]), async (req, res, next) => {
    try {
      const originalBillNo = String(req.body?.originalBillNo || "").trim();
      const productCode = String(req.body?.productCode || "").trim();
      const qty = Math.max(1, Math.floor(Number(req.body?.qty ?? 0)));
      const unitPrice = Math.max(0, Number(req.body?.unitPrice ?? 0));
      const returnType = req.body?.returnType === "Exchange" ? "Exchange" : "Refund";
      const reason = String(req.body?.reason || "Customer return").trim();

      if (!originalBillNo || !productCode || !Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: "Original bill number, product, and positive quantity are required." });
        return;
      }

      const created = await prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { code: productCode } });
        if (!product) {
          throw Object.assign(new Error("Product not found."), { status: 404 });
        }

        await tx.product.update({
          where: { id: product.id },
          data: { stock: { increment: qty } },
        });

        const count = await tx.salesReturn.count();
        return tx.salesReturn.create({
          data: {
            id: `SR-${301 + count}`,
            originalBillNo,
            productCode: product.code,
            productName: product.name,
            qty,
            unitPrice: Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : product.price,
            totalAmount: qty * (Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : product.price),
            returnType,
            reason,
          },
        });
      });

      res.status(201).json({
        salesReturn: { ...created, date: created.date.toISOString() },
      });
    } catch (err: unknown) {
      const statusErr = err as { status?: number; message?: string };
      if (statusErr?.status) {
        res.status(statusErr.status).json({ error: statusErr.message });
        return;
      }
      next(err);
    }
  });

  app.post("/api/returns/purchases", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const vendorId = String(req.body?.vendorId || "").trim();
      const purchaseBillNo = String(req.body?.purchaseBillNo || "N/A").trim();
      const productCode = String(req.body?.productCode || "").trim();
      const qty = Math.max(1, Math.floor(Number(req.body?.qty ?? 0)));
      const unitCost = Math.max(0, Number(req.body?.unitCost ?? 0));
      const reason = String(req.body?.reason || "Damaged / returned to supplier").trim();

      if (!vendorId || !productCode || !Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: "Vendor, product, and positive quantity are required." });
        return;
      }

      const created = await prisma.$transaction(async (tx) => {
        const vendor = await tx.vendor.findUnique({ where: { id: vendorId } });
        const product = await tx.product.findUnique({ where: { code: productCode } });
        if (!vendor || !product) {
          throw Object.assign(new Error("Vendor or product not found."), { status: 404 });
        }

        const nextStock = Math.max(0, product.stock - qty);
        await tx.product.update({
          where: { id: product.id },
          data: { stock: nextStock },
        });

        const effectiveUnitCost =
          Number.isFinite(unitCost) && unitCost > 0 ? unitCost : product.costPrice;
        const totalCredit = qty * effectiveUnitCost;

        await tx.vendor.update({
          where: { id: vendor.id },
          data: {
            totalPurchased: Math.max(vendor.totalPaid, vendor.totalPurchased - totalCredit),
          },
        });

        const count = await tx.purchaseReturn.count();
        return tx.purchaseReturn.create({
          data: {
            id: `PR-${201 + count}`,
            vendorId: vendor.id,
            vendorName: vendor.name,
            purchaseBillNo,
            productCode: product.code,
            productName: product.name,
            qty,
            unitCost: effectiveUnitCost,
            totalCredit,
            reason,
          },
        });
      });

      res.status(201).json({
        purchaseReturn: { ...created, date: created.date.toISOString() },
      });
    } catch (err: unknown) {
      const statusErr = err as { status?: number; message?: string };
      if (statusErr?.status) {
        res.status(statusErr.status).json({ error: statusErr.message });
        return;
      }
      next(err);
    }
  });

  app.get("/api/vendors/credit", requireAuth(["admin"]), async (_req, res, next) => {
    try {
      const [vendors, vendorPayments] = await Promise.all([
        prisma.vendor.findMany({ orderBy: { id: "asc" } }),
        prisma.vendorPayment.findMany({ orderBy: { date: "desc" } }),
      ]);

      res.json({
        vendors: vendors.map((v) => ({
          ...v,
          pendingBalance: Math.max(0, v.totalPurchased - v.totalPaid),
          lastPaymentDate: v.lastPaymentDate ? v.lastPaymentDate.toISOString() : null,
        })),
        vendorPayments: vendorPayments.map((p) => ({
          ...p,
          date: p.date.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/vendors", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const name = String(req.body?.name || "").trim();
      if (!name) {
        res.status(400).json({ error: "Vendor name is required." });
        return;
      }
      const count = await prisma.vendor.count();
      const created = await prisma.vendor.create({
        data: {
          id: `VND-${String(count + 1).padStart(3, "0")}`,
          name,
          phone: String(req.body?.phone || "N/A").trim(),
          address: String(req.body?.address || "Pokhara").trim(),
          pan: String(req.body?.pan || "N/A").trim(),
        },
      });
      res.status(201).json({
        vendor: { ...created, pendingBalance: 0, lastPaymentDate: null },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/vendors/payments", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const vendorId = String(req.body?.vendorId || "").trim();
      const amount = Number(req.body?.amount ?? 0);
      const mode = String(req.body?.mode || "Cash").trim();
      const reference = String(req.body?.reference || "Counter Khata Settlement").trim();

      if (!vendorId || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: "Vendor ID and positive payment amount are required." });
        return;
      }

      const created = await prisma.$transaction(async (tx) => {
        const vendor = await tx.vendor.findUnique({ where: { id: vendorId } });
        if (!vendor) {
          throw Object.assign(new Error("Vendor not found."), { status: 404 });
        }

        const now = new Date();
        await tx.vendor.update({
          where: { id: vendor.id },
          data: {
            totalPaid: { increment: amount },
            lastPaymentDate: now,
          },
        });

        const count = await tx.vendorPayment.count();
        return tx.vendorPayment.create({
          data: {
            id: `PAY-${501 + count}`,
            date: now,
            vendorId: vendor.id,
            vendorName: vendor.name,
            amount,
            mode,
            reference,
          },
        });
      });

      res.status(201).json({
        payment: { ...created, date: created.date.toISOString() },
      });
    } catch (err: unknown) {
      const statusErr = err as { status?: number; message?: string };
      if (statusErr?.status) {
        res.status(statusErr.status).json({ error: statusErr.message });
        return;
      }
      next(err);
    }
  });

  // 5. Expenses & Excel/CSV Reports Export
  app.get("/api/expenses", requireAuth(["admin"]), async (_req, res, next) => {
    try {
      const expenses = await prisma.expense.findMany({ orderBy: { date: "desc" } });
      res.json({
        expenses: expenses.map((e) => ({ ...e, date: e.date.toISOString() })),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/expenses", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const category = String(req.body?.category || "Other").trim();
      const description = String(req.body?.description || "").trim();
      const amount = Number(req.body?.amount ?? 0);
      const paymentMode = req.body?.paymentMode === "QR / Bank" ? "QR / Bank" : "Cash";
      const dateObj = req.body?.date ? new Date(String(req.body.date)) : new Date();

      if (!description || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({ error: "Description and positive amount are required." });
        return;
      }

      const count = await prisma.expense.count();
      const created = await prisma.expense.create({
        data: {
          id: `EXP-${401 + count}-${Date.now().toString().slice(-3)}`,
          date: Number.isNaN(dateObj.getTime()) ? new Date() : dateObj,
          category,
          description,
          amount,
          paymentMode,
        },
      });

      res.status(201).json({
        expense: { ...created, date: created.date.toISOString() },
      });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/api/expenses/:id", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const id = String(req.params.id || "").trim();
      await prisma.expense.delete({ where: { id } });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/reports/export", requireAuth(["admin"]), async (req, res, next) => {
    try {
      const rawType = String(req.query.type || "sales").toLowerCase();
      const reportType: ReportType =
        rawType === "stock" || rawType === "expenses" || rawType === "vendors"
          ? rawType
          : "sales";
      const format = String(req.query.format || "excel").toLowerCase();
      const dateStamp = new Date().toISOString().slice(0, 10);

      if (format === "csv") {
        const csv = await generateCsvReportString(prisma, reportType);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="shree-ganesh-mart-${reportType}-${dateStamp}.csv"`
        );
        res.send(csv);
        return;
      }

      const buffer = await generateExcelReportBuffer(prisma, reportType);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="shree-ganesh-mart-${reportType}-${dateStamp}.xlsx"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // 6. Local & Cloud Backup Endpoints
  app.get("/api/backup/status", requireAuth(["admin"]), async (_req, res, next) => {
    try {
      const logs = await prisma.backupLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
      });
      res.json({
        cloudSyncEnabled:
          String(process.env.CLOUD_SYNC_ENABLED || "false").toLowerCase() === "true",
        provider: process.env.CLOUD_PROVIDER || "s3",
        logs: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/backup/run", requireAuth(["admin"]), async (_req, res, next) => {
    try {
      const result = await uploadBackupToCloud(prisma);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : "Internal server error";
    res.status(500).json({ error: message });
  });

  return app;
}
