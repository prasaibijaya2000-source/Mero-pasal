import { createSeedData, INITIAL_INVENTORY, INITIAL_VENDORS } from "../data/martData";
import type {
  AdminUser,
  Bill,
  ExpenseRecord,
  HeldBill,
  InventoryProduct,
  PurchaseRecord,
  PurchaseReturnRecord,
  SalesReturnRecord,
  StaffMember,
  Vendor,
  VendorPaymentRecord,
} from "../types/pos";

const KEYS = {
  STAFF: "pos.staff",
  ADMIN: "pos.admin",
  BILLS: "pos.bills",
  HELD: "pos.heldBills",
  INVENTORY: "pos.inventory",
  VENDORS: "pos.vendors",
  PURCHASES: "pos.purchases",
  SALES_RETURNS: "pos.salesReturns",
  PURCHASE_RETURNS: "pos.purchaseReturns",
  VENDOR_PAYMENTS: "pos.vendorPayments",
  EXPENSES: "pos.expenses",
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

function loadSeeded<T>(key: string, getSeed: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
    const seeded = getSeed();
    writeJson(key, seeded);
    return seeded;
  } catch {
    return getSeed();
  }
}

export const storage = {
  loadStaff: (): StaffMember | null => readJson<StaffMember | null>(KEYS.STAFF, null),
  saveStaff: (staff: StaffMember | null) => writeJson(KEYS.STAFF, staff),

  loadAdmin: (): AdminUser | null => readJson<AdminUser | null>(KEYS.ADMIN, null),
  saveAdmin: (admin: AdminUser | null) => writeJson(KEYS.ADMIN, admin),

  loadBills: (): Bill[] => loadSeeded(KEYS.BILLS, () => createSeedData().bills),
  saveBills: (bills: Bill[]) => writeJson(KEYS.BILLS, bills),

  loadHeldBills: (): HeldBill[] => readJson<HeldBill[]>(KEYS.HELD, []),
  saveHeldBills: (held: HeldBill[]) => writeJson(KEYS.HELD, held),

  loadInventory: (): InventoryProduct[] =>
    loadSeeded(KEYS.INVENTORY, () => INITIAL_INVENTORY),
  saveInventory: (items: InventoryProduct[]) => writeJson(KEYS.INVENTORY, items),

  loadVendors: (): Vendor[] => loadSeeded(KEYS.VENDORS, () => INITIAL_VENDORS),
  saveVendors: (vendors: Vendor[]) => writeJson(KEYS.VENDORS, vendors),

  loadPurchases: (): PurchaseRecord[] =>
    loadSeeded(KEYS.PURCHASES, () => createSeedData().purchases),
  savePurchases: (purchases: PurchaseRecord[]) => writeJson(KEYS.PURCHASES, purchases),

  loadSalesReturns: (): SalesReturnRecord[] =>
    loadSeeded(KEYS.SALES_RETURNS, () => createSeedData().salesReturns),
  saveSalesReturns: (returns: SalesReturnRecord[]) => writeJson(KEYS.SALES_RETURNS, returns),

  loadPurchaseReturns: (): PurchaseReturnRecord[] =>
    loadSeeded(KEYS.PURCHASE_RETURNS, () => createSeedData().purchaseReturns),
  savePurchaseReturns: (returns: PurchaseReturnRecord[]) =>
    writeJson(KEYS.PURCHASE_RETURNS, returns),

  loadVendorPayments: (): VendorPaymentRecord[] =>
    loadSeeded(KEYS.VENDOR_PAYMENTS, () => createSeedData().vendorPayments),
  saveVendorPayments: (payments: VendorPaymentRecord[]) =>
    writeJson(KEYS.VENDOR_PAYMENTS, payments),

  loadExpenses: (): ExpenseRecord[] =>
    loadSeeded(KEYS.EXPENSES, () => createSeedData().expenses),
  saveExpenses: (expenses: ExpenseRecord[]) => writeJson(KEYS.EXPENSES, expenses),
};
