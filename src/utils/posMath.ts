import type { Bill, CartItem, PaymentMethod, Product, ProductCategory, StaffMember } from "../types/pos";

export function formatNpr(amount: number): string {
  return (
    "Rs. " +
    Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function formatNprPlain(amount: number): string {
  return Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ymdKey(d: Date = new Date()): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export interface CartTotals {
  subtotal: number;
  discount: number;
  grandTotal: number;
  itemCount: number;
}

export function calculateCartTotals(cart: CartItem[], discountInput: string | number): CartTotals {
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const parsedDiscount =
    typeof discountInput === "number" ? discountInput : parseFloat(discountInput);
  const rawDiscount = Number.isFinite(parsedDiscount) ? parsedDiscount : 0;
  const discount = Math.min(Math.max(0, rawDiscount), subtotal);
  const grandTotal = Math.max(0, subtotal - discount);
  const itemCount = cart.reduce((sum, item) => sum + item.qty, 0);
  return { subtotal, discount, grandTotal, itemCount };
}

export function addProductToCart(cart: CartItem[], product: Product): CartItem[] {
  const existingIndex = cart.findIndex((item) => item.code === product.code);
  if (existingIndex >= 0) {
    return cart.map((item, idx) =>
      idx === existingIndex ? { ...item, qty: item.qty + 1 } : item
    );
  }
  return [
    ...cart,
    {
      code: product.code,
      name: product.name,
      price: product.price,
      unit: product.unit,
      qty: 1,
    },
  ];
}

export function updateItemQty(cart: CartItem[], code: string, delta: number): CartItem[] {
  return cart
    .map((item) => (item.code === code ? { ...item, qty: item.qty + delta } : item))
    .filter((item) => item.qty > 0);
}

export function setItemQty(cart: CartItem[], code: string, nextQty: number): CartItem[] {
  if (!Number.isFinite(nextQty)) return cart;
  const rounded = Math.floor(nextQty);
  if (rounded <= 0) {
    return cart.filter((item) => item.code !== code);
  }
  return cart.map((item) => (item.code === code ? { ...item, qty: rounded } : item));
}

export function removeCartItem(cart: CartItem[], code: string): CartItem[] {
  return cart.filter((item) => item.code !== code);
}

export function searchProducts<T extends Product>(
  products: T[],
  query: string,
  category: "All" | ProductCategory = "All",
  limit = 6
): T[] {
  const q = query.trim().toLowerCase();
  const pool = category === "All" ? products : products.filter((p) => p.cat === category);
  if (!q) return pool.slice(0, limit);
  return pool
    .filter(
      (p) =>
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.cat.toLowerCase().includes(q)
    )
    .slice(0, limit);
}

export function resolveScanMatch<T extends Product>(products: T[], query: string): T | null {
  const q = query.trim();
  if (!q) return null;
  const lower = q.toLowerCase();
  const exactCode = products.find((p) => p.code.toLowerCase() === lower);
  if (exactCode) return exactCode;
  const exactName = products.find((p) => p.name.toLowerCase() === lower);
  if (exactName) return exactName;
  const partial = searchProducts(products, q, "All", 1);
  return partial[0] ?? null;
}

export function computeCashChange(total: number, tenderedInput: string | number): {
  tendered: number;
  change: number;
  isSufficient: boolean;
} {
  const parsed =
    typeof tenderedInput === "number" ? tenderedInput : parseFloat(tenderedInput);
  const tendered = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  const change = Math.max(0, tendered - total);
  return {
    tendered,
    change,
    isSufficient: tendered >= total,
  };
}

export function getQuickCashAmounts(total: number): number[] {
  const exact = Math.ceil(total);
  const notes = [100, 500, 1000, 2000, 5000];
  return Array.from(new Set([exact, ...notes])).filter((v) => v >= total).sort((a, b) => a - b);
}

export function generateBillNumber(existingBills: Bill[], now: Date = new Date()): string {
  const key = ymdKey(now);
  const prefix = `INV-${key}-`;
  let maxSeq = 0;
  for (const bill of existingBills) {
    if (bill.billNo.startsWith(prefix)) {
      const seq = parseInt(bill.billNo.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export function buildBillRecord(params: {
  cart: CartItem[];
  discountInput: string | number;
  payment: PaymentMethod;
  tendered: number;
  staff: StaffMember;
  existingBills: Bill[];
  now?: Date;
}): Bill {
  const now = params.now ?? new Date();
  const totals = calculateCartTotals(params.cart, params.discountInput);
  const billNo = generateBillNumber(params.existingBills, now);
  const isCash = params.payment === "Cash";
  const actualTendered = isCash ? params.tendered : totals.grandTotal;

  return {
    billNo,
    date: now.toISOString(),
    staffId: params.staff.id,
    staffName: params.staff.name,
    items: params.cart.map((item) => ({ ...item })),
    subtotal: totals.subtotal,
    discount: totals.discount,
    total: totals.grandTotal,
    payment: params.payment,
    tendered: actualTendered,
    change: isCash ? Math.max(0, actualTendered - totals.grandTotal) : 0,
  };
}

export interface EodSummary {
  transactions: Bill[];
  totalSales: number;
  cashTotal: number;
  qrTotal: number;
  itemsSold: number;
  avgBill: number;
}

export function computeEodSummary(
  bills: Bill[],
  staffId: string,
  referenceDate: Date = new Date()
): EodSummary {
  const targetDay = referenceDate.toDateString();
  const transactions = bills.filter(
    (b) => b.staffId === staffId && new Date(b.date).toDateString() === targetDay
  );
  const totalSales = transactions.reduce((sum, b) => sum + b.total, 0);
  const cashTotal = transactions
    .filter((b) => b.payment === "Cash")
    .reduce((sum, b) => sum + b.total, 0);
  const qrTotal = transactions
    .filter((b) => b.payment === "QR")
    .reduce((sum, b) => sum + b.total, 0);
  const itemsSold = transactions.reduce(
    (sum, b) => sum + b.items.reduce((itemSum, item) => itemSum + item.qty, 0),
    0
  );
  const avgBill = transactions.length > 0 ? totalSales / transactions.length : 0;

  return {
    transactions,
    totalSales,
    cashTotal,
    qrTotal,
    itemsSold,
    avgBill,
  };
}
