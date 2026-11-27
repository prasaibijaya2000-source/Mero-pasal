import test from "node:test";
import assert from "node:assert/strict";
import { INITIAL_INVENTORY, INITIAL_VENDORS, createSeedData } from "../data/martData";
import {
  applyPurchaseEntry,
  applyPurchaseReturn,
  applySalesReturn,
  applyVendorPayment,
  authenticateAdmin,
  buildBarcodeBars,
  computeDashboardOverview,
  deductInventoryFromSale,
  filterExpenses,
  generateEan13Barcode,
  getStockStatus,
  summarizeExpensesByCategory,
} from "./adminLogic";

test("authenticateAdmin verifies credentials and PIN cleanly", () => {
  const byCreds = authenticateAdmin({
    mode: "credentials",
    username: "admin",
    password: "password",
  });
  assert.equal(byCreds?.name, "Anita Gurung");

  assert.equal(
    authenticateAdmin({ mode: "credentials", username: "admin", password: "wrong" }),
    null
  );

  const byPin = authenticateAdmin({ mode: "pin", pin: "2026" });
  assert.equal(byPin?.role, "Store Admin");
  assert.equal(authenticateAdmin({ mode: "pin", pin: "0000" }), null);
});

test("generateEan13Barcode produces unique 13-digit codes with valid check digit", () => {
  const existing = INITIAL_INVENTORY.map((p) => p.code);
  const next = generateEan13Barcode(existing);
  assert.equal(next.length, 13);
  assert.ok(!existing.includes(next));

  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const d = Number(next[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const expectedCheck = (10 - (sum % 10)) % 10;
  assert.equal(Number(next[12]), expectedCheck);

  const bars = buildBarcodeBars(next);
  assert.ok(bars.length > 20);
});

test("getStockStatus classifies stock levels accurately", () => {
  assert.equal(getStockStatus(0, 15), "Out of Stock");
  assert.equal(getStockStatus(12, 15), "Low Stock");
  assert.equal(getStockStatus(15, 15), "Low Stock");
  assert.equal(getStockStatus(16, 15), "In Stock");
});

test("computeDashboardOverview aggregates today sales, stock, vendors, and expenses", () => {
  const now = new Date("2026-11-27T10:00:00.000Z");
  const seed = createSeedData(now);
  const overview = computeDashboardOverview({
    inventory: INITIAL_INVENTORY,
    bills: seed.bills,
    vendors: INITIAL_VENDORS,
    expenses: seed.expenses,
    now,
  });

  assert.equal(overview.todaySalesTotal, 1275);
  assert.equal(overview.todaySalesCount, 2);
  assert.equal(overview.todayCashTotal, 770);
  assert.equal(overview.todayQrTotal, 505);
  assert.equal(overview.totalSkus, 28);
  assert.equal(overview.totalVendors, 4);
  assert.equal(overview.totalPendingPayable, 31500);
  assert.equal(overview.todayExpensesTotal, 890);
});

test("deductInventoryFromSale and purchase/return/payment transitions stay consistent", () => {
  const afterSale = deductInventoryFromSale(INITIAL_INVENTORY, [
    { code: "8901234500011", name: "Wai Wai Noodles 75g", price: 25, unit: "pkt", qty: 4 },
  ]);
  const waiWaiAfterSale = afterSale.find((p) => p.code === "8901234500011")!;
  assert.equal(waiWaiAfterSale.stock, 80);

  const afterPurchase = applyPurchaseEntry({
    inventory: afterSale,
    vendors: INITIAL_VENDORS,
    purchases: [],
    billNo: "BILL-999",
    vendorId: "VND-002",
    items: [
      { code: "8901234500011", name: "Wai Wai Noodles 75g", qty: 20, buyingPrice: 19, unit: "pkt" },
    ],
    paidAmount: 100,
    paymentStatus: "Partial",
  });
  assert.equal(
    afterPurchase.inventory.find((p) => p.code === "8901234500011")?.stock,
    100
  );
  const vendor2AfterPurchase = afterPurchase.vendors.find((v) => v.id === "VND-002")!;
  assert.equal(vendor2AfterPurchase.totalPurchased, 36200 + 380);
  assert.equal(vendor2AfterPurchase.totalPaid, 24200 + 100);

  const afterSalesReturn = applySalesReturn({
    inventory: afterPurchase.inventory,
    salesReturns: [],
    originalBillNo: "INV-20261127-0001",
    productCode: "8901234500011",
    qty: 2,
    unitPrice: 25,
    returnType: "Refund",
    reason: "Extra pack",
  });
  assert.equal(
    afterSalesReturn.inventory.find((p) => p.code === "8901234500011")?.stock,
    102
  );

  const afterPurchaseReturn = applyPurchaseReturn({
    inventory: afterSalesReturn.inventory,
    vendors: afterPurchase.vendors,
    purchaseReturns: [],
    vendorId: "VND-002",
    purchaseBillNo: "BILL-999",
    productCode: "8901234500011",
    qty: 5,
    unitCost: 19,
    reason: "Damaged",
  });
  assert.equal(
    afterPurchaseReturn.inventory.find((p) => p.code === "8901234500011")?.stock,
    97
  );
  assert.equal(
    afterPurchaseReturn.vendors.find((v) => v.id === "VND-002")?.totalPurchased,
    36200 + 380 - 95
  );

  const afterPayment = applyVendorPayment({
    vendors: afterPurchaseReturn.vendors,
    vendorPayments: [],
    vendorId: "VND-002",
    amount: 5000,
    mode: "Fonepay QR",
    reference: "FP-123",
  });
  assert.equal(
    afterPayment.vendors.find((v) => v.id === "VND-002")?.totalPaid,
    24200 + 100 + 5000
  );
});

test("filterExpenses and summarizeExpensesByCategory work accurately", () => {
  const now = new Date("2026-11-27T10:00:00.000Z");
  const seed = createSeedData(now);
  const todayOnly = filterExpenses(seed.expenses, { range: "today", category: "All", now });
  assert.equal(todayOnly.length, 2);

  const summary = summarizeExpensesByCategory(todayOnly);
  assert.equal(summary[0].category, "Staff Transport");
  assert.equal(summary[0].total, 650);
  assert.equal(summary[0].sharePercent, 73);
});
