import test from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS, STAFF } from "../data/martData";
import {
  addProductToCart,
  buildBillRecord,
  calculateCartTotals,
  computeCashChange,
  computeEodSummary,
  generateBillNumber,
  getQuickCashAmounts,
  resolveScanMatch,
  searchProducts,
  setItemQty,
  updateItemQty,
} from "./posMath";

test("addProductToCart adds new item and increments existing item", () => {
  const waiWai = PRODUCTS[0];
  const rara = PRODUCTS[1];

  let cart = addProductToCart([], waiWai);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].qty, 1);

  cart = addProductToCart(cart, waiWai);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].qty, 2);

  cart = addProductToCart(cart, rara);
  assert.equal(cart.length, 2);
  assert.equal(cart[1].qty, 1);
});

test("updateItemQty and setItemQty handle removal at zero or negative", () => {
  const rice = PRODUCTS[2];
  let cart = addProductToCart([], rice);
  cart = updateItemQty(cart, rice.code, 2);
  assert.equal(cart[0].qty, 3);

  cart = setItemQty(cart, rice.code, 5);
  assert.equal(cart[0].qty, 5);

  cart = updateItemQty(cart, rice.code, -5);
  assert.equal(cart.length, 0);
});

test("calculateCartTotals clamps negative and over-subtotal discounts", () => {
  const cart = [
    { code: "A", name: "Wai Wai", price: 25, unit: "pkt", qty: 2 },
    { code: "B", name: "Milk", price: 45, unit: "pkt", qty: 1 },
  ]; // subtotal = 95

  assert.deepEqual(calculateCartTotals(cart, "15"), {
    subtotal: 95,
    discount: 15,
    grandTotal: 80,
    itemCount: 3,
  });

  assert.deepEqual(calculateCartTotals(cart, "-20"), {
    subtotal: 95,
    discount: 0,
    grandTotal: 95,
    itemCount: 3,
  });

  assert.deepEqual(calculateCartTotals(cart, "500"), {
    subtotal: 95,
    discount: 95,
    grandTotal: 0,
    itemCount: 3,
  });
});

test("resolveScanMatch resolves exact barcode, exact name, and partial queries", () => {
  const byCode = resolveScanMatch(PRODUCTS, "8901234500011");
  assert.equal(byCode?.name, "Wai Wai Noodles 75g");

  const byName = resolveScanMatch(PRODUCTS, "sugar 1kg");
  assert.equal(byName?.code, "8901234500080");

  const partial = resolveScanMatch(PRODUCTS, "colgate");
  assert.equal(partial?.name, "Colgate Toothpaste 100g");

  assert.equal(resolveScanMatch(PRODUCTS, "nonexistent-xyz"), null);
});

test("searchProducts filters by category and query", () => {
  const freshItems = searchProducts(PRODUCTS, "", "Fresh", 20);
  assert.equal(freshItems.length, 5);
  assert.ok(freshItems.every((p) => p.cat === "Fresh"));
});

test("computeCashChange and getQuickCashAmounts calculate tender properly", () => {
  assert.deepEqual(computeCashChange(450, "500"), {
    tendered: 500,
    change: 50,
    isSufficient: true,
  });

  assert.deepEqual(computeCashChange(450, "400"), {
    tendered: 400,
    change: 0,
    isSufficient: false,
  });

  const notes = getQuickCashAmounts(320);
  assert.deepEqual(notes, [320, 500, 1000, 2000, 5000]);
});

test("generateBillNumber increments sequentially even if bills were reordered", () => {
  const now = new Date("2026-11-27T10:15:00Z");
  const firstNo = generateBillNumber([], now);
  assert.equal(firstNo, "INV-20261127-0001");

  const bill1 = buildBillRecord({
    cart: [{ code: "1", name: "Item", price: 100, unit: "pc", qty: 1 }],
    discountInput: 0,
    payment: "Cash",
    tendered: 100,
    staff: STAFF[0],
    existingBills: [],
    now,
  });
  assert.equal(bill1.billNo, "INV-20261127-0001");

  const secondNo = generateBillNumber([bill1], now);
  assert.equal(secondNo, "INV-20261127-0002");
});

test("computeEodSummary aggregates staff shift bills accurately", () => {
  const refDate = new Date("2026-11-27T14:00:00");
  const cashBill = buildBillRecord({
    cart: [{ code: "1", name: "Rice", price: 185, unit: "kg", qty: 2 }],
    discountInput: 20,
    payment: "Cash",
    tendered: 500,
    staff: STAFF[0],
    existingBills: [],
    now: refDate,
  }); // total 350

  const qrBill = buildBillRecord({
    cart: [{ code: "2", name: "Tea", price: 175, unit: "pkt", qty: 1 }],
    discountInput: 0,
    payment: "QR",
    tendered: 175,
    staff: STAFF[0],
    existingBills: [cashBill],
    now: refDate,
  }); // total 175

  const otherStaffBill = buildBillRecord({
    cart: [{ code: "3", name: "Milk", price: 45, unit: "pkt", qty: 1 }],
    discountInput: 0,
    payment: "Cash",
    tendered: 50,
    staff: STAFF[1],
    existingBills: [cashBill, qrBill],
    now: refDate,
  });

  const summary = computeEodSummary([cashBill, qrBill, otherStaffBill], STAFF[0].id, refDate);
  assert.equal(summary.transactions.length, 2);
  assert.equal(summary.totalSales, 525);
  assert.equal(summary.cashTotal, 350);
  assert.equal(summary.qrTotal, 175);
  assert.equal(summary.itemsSold, 3);
  assert.equal(summary.avgBill, 262.5);
});
