import { ADMIN_DEMO_CREDENTIALS } from "../data/martData";
import type {
  AdminUser,
  Bill,
  CartItem,
  ExpenseCategory,
  ExpenseRecord,
  InventoryProduct,
  KhataPaymentMode,
  PurchaseItem,
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseReturnRecord,
  SalesReturnRecord,
  SalesReturnType,
  Vendor,
  VendorPaymentRecord,
} from "../types/pos";

export function authenticateAdmin(params: {
  mode: "credentials" | "pin";
  username?: string;
  password?: string;
  pin?: string;
}): AdminUser | null {
  if (params.mode === "pin") {
    if ((params.pin ?? "").trim() === ADMIN_DEMO_CREDENTIALS.pin) {
      return {
        username: ADMIN_DEMO_CREDENTIALS.username,
        name: ADMIN_DEMO_CREDENTIALS.displayName,
        role: ADMIN_DEMO_CREDENTIALS.role,
      };
    }
    return null;
  }

  const user = (params.username ?? "").trim().toLowerCase();
  const pass = params.password ?? "";
  if (
    user === ADMIN_DEMO_CREDENTIALS.username &&
    pass === ADMIN_DEMO_CREDENTIALS.password
  ) {
    return {
      username: ADMIN_DEMO_CREDENTIALS.username,
      name: ADMIN_DEMO_CREDENTIALS.displayName,
      role: ADMIN_DEMO_CREDENTIALS.role,
    };
  }
  return null;
}

export type StockStatus = "Out of Stock" | "Low Stock" | "In Stock";

export function getStockStatus(stock: number, reorderLevel: number): StockStatus {
  if (stock <= 0) return "Out of Stock";
  if (stock <= reorderLevel) return "Low Stock";
  return "In Stock";
}

export function generateEan13Barcode(existingCodes: string[]): string {
  const existing = new Set(existingCodes);
  let seq = existingCodes.length + 29;
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const base12 = `89012345${String(seq + attempt).padStart(4, "0")}`;
    let sum = 0;
    for (let i = 0; i < 12; i += 1) {
      const digit = Number(base12[i]);
      sum += i % 2 === 0 ? digit : digit * 3;
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    const candidate = `${base12}${checkDigit}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `8901234${String(Date.now()).slice(-6)}`;
}

/**
 * Generates deterministic Code-128 style bar/space widths for SVG thermal labels.
 * Returns array of bar widths (odd indices are spaces, even indices are dark bars).
 */
export function buildBarcodeBars(code: string): number[] {
  const clean = code.trim() || "0000000000000";
  // Start Code B guard: bar(2), space(1), bar(1), space(2), bar(1), space(4)
  const bars: number[] = [2, 1, 1, 2, 1, 4];

  // Digit encoding table (6-element run-length patterns summing to 11 modules)
  const patterns: Record<string, number[]> = {
    "0": [2, 1, 2, 2, 2, 2],
    "1": [2, 2, 2, 1, 2, 2],
    "2": [2, 2, 2, 2, 2, 1],
    "3": [1, 2, 1, 2, 2, 3],
    "4": [1, 2, 1, 3, 2, 2],
    "5": [1, 3, 1, 2, 2, 2],
    "6": [1, 2, 2, 2, 1, 3],
    "7": [1, 2, 2, 3, 1, 2],
    "8": [1, 3, 2, 2, 1, 2],
    "9": [2, 2, 1, 2, 1, 3],
  };

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (patterns[ch]) {
      bars.push(...patterns[ch]);
    } else {
      const idx = String(clean.charCodeAt(i) % 10);
      bars.push(...patterns[idx]);
    }
  }

  // Stop guard: bar(2), space(3), bar(3), space(1), bar(1), space(1), bar(2)
  bars.push(2, 3, 3, 1, 1, 1, 2);
  return bars;
}

export interface DashboardOverview {
  todaySalesTotal: number;
  todaySalesCount: number;
  todayCashTotal: number;
  todayQrTotal: number;
  totalStockUnits: number;
  totalSkus: number;
  lowStockCount: number;
  outOfStockCount: number;
  inventoryCostValue: number;
  totalVendors: number;
  totalPendingPayable: number;
  todayExpensesTotal: number;
  todayExpensesCount: number;
  lowStockItems: InventoryProduct[];
}

export function computeDashboardOverview(params: {
  inventory: InventoryProduct[];
  bills: Bill[];
  vendors: Vendor[];
  expenses: ExpenseRecord[];
  now?: Date;
}): DashboardOverview {
  const now = params.now ?? new Date();
  const todayStr = now.toDateString();

  const todayBills = params.bills.filter(
    (b) => new Date(b.date).toDateString() === todayStr
  );
  const todaySalesTotal = todayBills.reduce((s, b) => s + b.total, 0);
  const todayCashTotal = todayBills
    .filter((b) => b.payment === "Cash")
    .reduce((s, b) => s + b.total, 0);
  const todayQrTotal = todayBills
    .filter((b) => b.payment === "QR")
    .reduce((s, b) => s + b.total, 0);

  const totalStockUnits = params.inventory.reduce((s, item) => s + item.stock, 0);
  const inventoryCostValue = params.inventory.reduce(
    (s, item) => s + item.stock * item.costPrice,
    0
  );
  const lowStockItems = params.inventory
    .filter((item) => item.stock <= item.reorderLevel)
    .sort((a, b) => a.stock - b.stock);

  const lowStockCount = lowStockItems.filter((item) => item.stock > 0).length;
  const outOfStockCount = lowStockItems.filter((item) => item.stock <= 0).length;

  const totalPendingPayable = params.vendors.reduce(
    (s, v) => s + Math.max(0, v.totalPurchased - v.totalPaid),
    0
  );

  const todayExpenses = params.expenses.filter(
    (e) => new Date(e.date).toDateString() === todayStr
  );
  const todayExpensesTotal = todayExpenses.reduce((s, e) => s + e.amount, 0);

  return {
    todaySalesTotal,
    todaySalesCount: todayBills.length,
    todayCashTotal,
    todayQrTotal,
    totalStockUnits,
    totalSkus: params.inventory.length,
    lowStockCount,
    outOfStockCount,
    inventoryCostValue,
    totalVendors: params.vendors.length,
    totalPendingPayable,
    todayExpensesTotal,
    todayExpensesCount: todayExpenses.length,
    lowStockItems,
  };
}

export function deductInventoryFromSale(
  inventory: InventoryProduct[],
  soldItems: CartItem[]
): InventoryProduct[] {
  const qtyByCode = new Map<string, number>();
  for (const item of soldItems) {
    qtyByCode.set(item.code, (qtyByCode.get(item.code) ?? 0) + item.qty);
  }
  return inventory.map((product) => {
    const sold = qtyByCode.get(product.code);
    if (!sold) return product;
    return {
      ...product,
      stock: Math.max(0, product.stock - sold),
    };
  });
}

export function applyPurchaseEntry(params: {
  inventory: InventoryProduct[];
  vendors: Vendor[];
  purchases: PurchaseRecord[];
  billNo: string;
  vendorId: string;
  items: PurchaseItem[];
  paidAmount: number;
  paymentStatus: PurchasePaymentStatus;
  date?: string;
}): {
  inventory: InventoryProduct[];
  vendors: Vendor[];
  purchases: PurchaseRecord[];
  createdPurchase: PurchaseRecord;
} {
  const dateIso = params.date ?? new Date().toISOString();
  const vendor = params.vendors.find((v) => v.id === params.vendorId);
  const vendorName = vendor?.name ?? "Unknown Vendor";
  const totalAmount = params.items.reduce(
    (sum, item) => sum + item.qty * item.buyingPrice,
    0
  );

  const normalizedPaid =
    params.paymentStatus === "Paid"
      ? totalAmount
      : params.paymentStatus === "Credit"
      ? 0
      : Math.min(Math.max(0, params.paidAmount), totalAmount);

  const createdPurchase: PurchaseRecord = {
    id: `PUR-${1001 + params.purchases.length}`,
    billNo: params.billNo.trim(),
    date: dateIso,
    vendorId: params.vendorId,
    vendorName,
    items: params.items.map((item) => ({ ...item })),
    totalAmount,
    paidAmount: normalizedPaid,
    paymentStatus: params.paymentStatus,
  };

  const addedByCode = new Map<string, { qty: number; buyingPrice: number }>();
  for (const item of params.items) {
    const prev = addedByCode.get(item.code);
    addedByCode.set(item.code, {
      qty: (prev?.qty ?? 0) + item.qty,
      buyingPrice: item.buyingPrice,
    });
  }

  const nextInventory = params.inventory.map((product) => {
    const purchased = addedByCode.get(product.code);
    if (!purchased) return product;
    return {
      ...product,
      stock: product.stock + purchased.qty,
      costPrice: purchased.buyingPrice,
    };
  });

  const nextVendors = params.vendors.map((v) => {
    if (v.id !== params.vendorId) return v;
    return {
      ...v,
      totalPurchased: v.totalPurchased + totalAmount,
      totalPaid: v.totalPaid + normalizedPaid,
      lastPaymentDate: normalizedPaid > 0 ? dateIso : v.lastPaymentDate,
    };
  });

  return {
    inventory: nextInventory,
    vendors: nextVendors,
    purchases: [createdPurchase, ...params.purchases],
    createdPurchase,
  };
}

export function applySalesReturn(params: {
  inventory: InventoryProduct[];
  salesReturns: SalesReturnRecord[];
  originalBillNo: string;
  productCode: string;
  qty: number;
  unitPrice: number;
  returnType: SalesReturnType;
  reason: string;
  date?: string;
}): {
  inventory: InventoryProduct[];
  salesReturns: SalesReturnRecord[];
  createdReturn: SalesReturnRecord;
} {
  const product = params.inventory.find((p) => p.code === params.productCode);
  const dateIso = params.date ?? new Date().toISOString();
  const qty = Math.max(1, Math.floor(params.qty));

  const createdReturn: SalesReturnRecord = {
    id: `SR-${301 + params.salesReturns.length}`,
    date: dateIso,
    originalBillNo: params.originalBillNo.trim(),
    productCode: params.productCode,
    productName: product?.name ?? "Unknown Item",
    qty,
    unitPrice: params.unitPrice,
    totalAmount: qty * params.unitPrice,
    returnType: params.returnType,
    reason: params.reason.trim() || "Customer return",
  };

  const nextInventory = params.inventory.map((item) =>
    item.code === params.productCode ? { ...item, stock: item.stock + qty } : item
  );

  return {
    inventory: nextInventory,
    salesReturns: [createdReturn, ...params.salesReturns],
    createdReturn,
  };
}

export function applyPurchaseReturn(params: {
  inventory: InventoryProduct[];
  vendors: Vendor[];
  purchaseReturns: PurchaseReturnRecord[];
  vendorId: string;
  purchaseBillNo: string;
  productCode: string;
  qty: number;
  unitCost: number;
  reason: string;
  date?: string;
}): {
  inventory: InventoryProduct[];
  vendors: Vendor[];
  purchaseReturns: PurchaseReturnRecord[];
  createdReturn: PurchaseReturnRecord;
} {
  const vendor = params.vendors.find((v) => v.id === params.vendorId);
  const product = params.inventory.find((p) => p.code === params.productCode);
  const dateIso = params.date ?? new Date().toISOString();
  const qty = Math.max(1, Math.floor(params.qty));
  const totalCredit = qty * params.unitCost;

  const createdReturn: PurchaseReturnRecord = {
    id: `PR-${201 + params.purchaseReturns.length}`,
    date: dateIso,
    vendorId: params.vendorId,
    vendorName: vendor?.name ?? "Unknown Vendor",
    purchaseBillNo: params.purchaseBillNo.trim() || "N/A",
    productCode: params.productCode,
    productName: product?.name ?? "Unknown Item",
    qty,
    unitCost: params.unitCost,
    totalCredit,
    reason: params.reason.trim() || "Damaged / returned to supplier",
  };

  const nextInventory = params.inventory.map((item) =>
    item.code === params.productCode
      ? { ...item, stock: Math.max(0, item.stock - qty) }
      : item
  );

  const nextVendors = params.vendors.map((v) => {
    if (v.id !== params.vendorId) return v;
    return {
      ...v,
      totalPurchased: Math.max(v.totalPaid, v.totalPurchased - totalCredit),
    };
  });

  return {
    inventory: nextInventory,
    vendors: nextVendors,
    purchaseReturns: [createdReturn, ...params.purchaseReturns],
    createdReturn,
  };
}

export function applyVendorPayment(params: {
  vendors: Vendor[];
  vendorPayments: VendorPaymentRecord[];
  vendorId: string;
  amount: number;
  mode: KhataPaymentMode;
  reference: string;
  date?: string;
}): {
  vendors: Vendor[];
  vendorPayments: VendorPaymentRecord[];
  createdPayment: VendorPaymentRecord;
} {
  const vendor = params.vendors.find((v) => v.id === params.vendorId);
  const dateIso = params.date ?? new Date().toISOString();
  const paymentAmount = Math.max(0, params.amount);

  const createdPayment: VendorPaymentRecord = {
    id: `PAY-${501 + params.vendorPayments.length}`,
    date: dateIso,
    vendorId: params.vendorId,
    vendorName: vendor?.name ?? "Unknown Vendor",
    amount: paymentAmount,
    mode: params.mode,
    reference: params.reference.trim() || "Counter Khata Settlement",
  };

  const nextVendors = params.vendors.map((v) => {
    if (v.id !== params.vendorId) return v;
    return {
      ...v,
      totalPaid: v.totalPaid + paymentAmount,
      lastPaymentDate: dateIso,
    };
  });

  return {
    vendors: nextVendors,
    vendorPayments: [createdPayment, ...params.vendorPayments],
    createdPayment,
  };
}

export type ExpenseDateRange = "today" | "week" | "month" | "all";

export function filterExpenses(
  expenses: ExpenseRecord[],
  options: {
    range: ExpenseDateRange;
    category: "All" | ExpenseCategory;
    query?: string;
    now?: Date;
  }
): ExpenseRecord[] {
  const now = options.now ?? new Date();
  const todayStr = now.toDateString();
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const q = (options.query ?? "").trim().toLowerCase();

  return expenses.filter((exp) => {
    const expDate = new Date(exp.date);
    if (options.range === "today" && expDate.toDateString() !== todayStr) {
      return false;
    }
    if (options.range === "week" && expDate.getTime() < weekAgo) {
      return false;
    }
    if (
      options.range === "month" &&
      (expDate.getMonth() !== now.getMonth() || expDate.getFullYear() !== now.getFullYear())
    ) {
      return false;
    }
    if (options.category !== "All" && exp.category !== options.category) {
      return false;
    }
    if (
      q &&
      !exp.description.toLowerCase().includes(q) &&
      !exp.category.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}

export function summarizeExpensesByCategory(
  expenses: ExpenseRecord[]
): Array<{ category: ExpenseCategory; total: number; count: number; sharePercent: number }> {
  const grandTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
  const grouped = new Map<ExpenseCategory, { total: number; count: number }>();

  for (const exp of expenses) {
    const prev = grouped.get(exp.category) ?? { total: 0, count: 0 };
    grouped.set(exp.category, {
      total: prev.total + exp.amount,
      count: prev.count + 1,
    });
  }

  return Array.from(grouped.entries())
    .map(([category, data]) => ({
      category,
      total: data.total,
      count: data.count,
      sharePercent: grandTotal > 0 ? Math.round((data.total / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
}
