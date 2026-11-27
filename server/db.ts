import { PrismaClient } from "@prisma/client";
import {
  createSeedData,
  INITIAL_INVENTORY,
  INITIAL_VENDORS,
  STAFF,
} from "../src/data/martData";

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = "file:./mart.db";
}

export const prisma = new PrismaClient();

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

const SQLITE_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "AdminAccount" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "username" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'Store Admin',
    "passwordHash" TEXT NOT NULL,
    "pinHash" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "StaffMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'Cashier',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Product" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" REAL NOT NULL,
    "costPrice" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "reorderLevel" INTEGER NOT NULL DEFAULT 15,
    "supplierName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Vendor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "pan" TEXT NOT NULL,
    "totalPurchased" REAL NOT NULL DEFAULT 0,
    "totalPaid" REAL NOT NULL DEFAULT 0,
    "lastPaymentDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "SaleBill" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "billNo" TEXT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staffId" TEXT NOT NULL,
    "staffName" TEXT NOT NULL,
    "subtotal" REAL NOT NULL,
    "discount" REAL NOT NULL DEFAULT 0,
    "total" REAL NOT NULL,
    "payment" TEXT NOT NULL,
    "tendered" REAL NOT NULL,
    "change" REAL NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS "SaleBillItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "billId" INTEGER NOT NULL,
    "productCode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "price" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    CONSTRAINT "SaleBillItem_billId_fkey" FOREIGN KEY ("billId") REFERENCES "SaleBill" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "Purchase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "billNo" TEXT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vendorId" TEXT NOT NULL,
    "vendorName" TEXT NOT NULL,
    "totalAmount" REAL NOT NULL,
    "paidAmount" REAL NOT NULL DEFAULT 0,
    "paymentStatus" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "PurchaseLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "purchaseId" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "buyingPrice" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    CONSTRAINT "PurchaseLine_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "SalesReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "originalBillNo" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPrice" REAL NOT NULL,
    "totalAmount" REAL NOT NULL,
    "returnType" TEXT NOT NULL,
    "reason" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "PurchaseReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vendorId" TEXT NOT NULL,
    "vendorName" TEXT NOT NULL,
    "purchaseBillNo" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitCost" REAL NOT NULL,
    "totalCredit" REAL NOT NULL,
    "reason" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "VendorPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vendorId" TEXT NOT NULL,
    "vendorName" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "mode" TEXT NOT NULL,
    "reference" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "paymentMode" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "BackupLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "filename" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "target" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "AdminAccount_username_key" ON "AdminAccount"("username")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Product_code_key" ON "Product"("code")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "SaleBill_billNo_key" ON "SaleBill"("billNo")`,
];

async function ensureSqliteSchema(): Promise<void> {
  for (const statement of SQLITE_SCHEMA_STATEMENTS) {
    await prisma.$executeRawUnsafe(statement);
  }
}

async function runSeed(): Promise<void> {
  await ensureSqliteSchema();

  const staffCount = await prisma.staffMember.count();
  if (staffCount === 0) {
    await prisma.staffMember.createMany({
      data: STAFF.map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        active: true,
      })),
    });
  }

  const productCount = await prisma.product.count();
  if (productCount === 0) {
    await prisma.product.createMany({
      data: INITIAL_INVENTORY.map((p) => ({
        code: p.code,
        name: p.name,
        price: p.price,
        costPrice: p.costPrice,
        unit: p.unit,
        category: p.cat,
        stock: p.stock,
        reorderLevel: p.reorderLevel,
        supplierName: p.supplierName,
      })),
    });
  }

  const vendorCount = await prisma.vendor.count();
  if (vendorCount === 0) {
    await prisma.vendor.createMany({
      data: INITIAL_VENDORS.map((v) => ({
        id: v.id,
        name: v.name,
        phone: v.phone,
        address: v.address,
        pan: v.pan,
        totalPurchased: v.totalPurchased,
        totalPaid: v.totalPaid,
        lastPaymentDate: v.lastPaymentDate ? new Date(v.lastPaymentDate) : null,
      })),
    });
  }

  const seed = createSeedData(new Date());

  const billCount = await prisma.saleBill.count();
  if (billCount === 0) {
    for (const bill of seed.bills) {
      await prisma.saleBill.create({
        data: {
          billNo: bill.billNo,
          date: new Date(bill.date),
          staffId: bill.staffId,
          staffName: bill.staffName,
          subtotal: bill.subtotal,
          discount: bill.discount,
          total: bill.total,
          payment: bill.payment,
          tendered: bill.tendered,
          change: bill.change,
          items: {
            create: bill.items.map((item) => ({
              productCode: item.code,
              productName: item.name,
              price: item.price,
              unit: item.unit,
              qty: item.qty,
            })),
          },
        },
      });
    }
  }

  const purchaseCount = await prisma.purchase.count();
  if (purchaseCount === 0) {
    for (const p of seed.purchases) {
      await prisma.purchase.create({
        data: {
          id: p.id,
          billNo: p.billNo,
          date: new Date(p.date),
          vendorId: p.vendorId,
          vendorName: p.vendorName,
          totalAmount: p.totalAmount,
          paidAmount: p.paidAmount,
          paymentStatus: p.paymentStatus,
          items: {
            create: p.items.map((item) => ({
              productCode: item.code,
              productName: item.name,
              qty: item.qty,
              buyingPrice: item.buyingPrice,
              unit: item.unit,
            })),
          },
        },
      });
    }
  }

  const srCount = await prisma.salesReturn.count();
  if (srCount === 0) {
    for (const r of seed.salesReturns) {
      await prisma.salesReturn.create({
        data: {
          id: r.id,
          date: new Date(r.date),
          originalBillNo: r.originalBillNo,
          productCode: r.productCode,
          productName: r.productName,
          qty: r.qty,
          unitPrice: r.unitPrice,
          totalAmount: r.totalAmount,
          returnType: r.returnType,
          reason: r.reason,
        },
      });
    }
  }

  const prCount = await prisma.purchaseReturn.count();
  if (prCount === 0) {
    for (const r of seed.purchaseReturns) {
      await prisma.purchaseReturn.create({
        data: {
          id: r.id,
          date: new Date(r.date),
          vendorId: r.vendorId,
          vendorName: r.vendorName,
          purchaseBillNo: r.purchaseBillNo,
          productCode: r.productCode,
          productName: r.productName,
          qty: r.qty,
          unitCost: r.unitCost,
          totalCredit: r.totalCredit,
          reason: r.reason,
        },
      });
    }
  }

  const payCount = await prisma.vendorPayment.count();
  if (payCount === 0) {
    for (const pay of seed.vendorPayments) {
      await prisma.vendorPayment.create({
        data: {
          id: pay.id,
          date: new Date(pay.date),
          vendorId: pay.vendorId,
          vendorName: pay.vendorName,
          amount: pay.amount,
          mode: pay.mode,
          reference: pay.reference,
        },
      });
    }
  }

  const expCount = await prisma.expense.count();
  if (expCount === 0) {
    for (const exp of seed.expenses) {
      await prisma.expense.create({
        data: {
          id: exp.id,
          date: new Date(exp.date),
          category: exp.category,
          description: exp.description,
          amount: exp.amount,
          paymentMode: exp.paymentMode,
        },
      });
    }
  }
}
