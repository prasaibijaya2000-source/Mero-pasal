export type StaffRole = "Cashier" | "Supervisor";

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
}

export interface AdminUser {
  username: string;
  name: string;
  role: string;
}

export type ProductCategory =
  | "Snacks"
  | "Grocery"
  | "Beverage"
  | "Dairy"
  | "Personal Care"
  | "Household"
  | "Fresh"
  | "Bakery";

export interface Product {
  code: string;
  name: string;
  price: number;
  unit: string;
  cat: ProductCategory;
}

export interface InventoryProduct extends Product {
  costPrice: number;
  stock: number;
  reorderLevel: number;
  supplierName: string;
}

export interface CartItem {
  code: string;
  name: string;
  price: number;
  unit: string;
  qty: number;
}

export type PaymentMethod = "Cash" | "QR";

export interface Bill {
  billNo: string;
  date: string;
  staffId: string;
  staffName: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  total: number;
  payment: PaymentMethod;
  tendered: number;
  change: number;
}

export interface HeldBill {
  id: string;
  heldAt: string;
  items: CartItem[];
  discountInput: string;
  note?: string;
}

export interface MartConfig {
  name: string;
  shortCode: string;
  address: string;
  city: string;
  phone: string;
  pan: string;
}

export interface Vendor {
  id: string;
  name: string;
  phone: string;
  address: string;
  pan: string;
  totalPurchased: number;
  totalPaid: number;
  lastPaymentDate: string | null;
}

export type PurchasePaymentStatus = "Paid" | "Credit" | "Partial";

export interface PurchaseItem {
  code: string;
  name: string;
  qty: number;
  buyingPrice: number;
  unit: string;
}

export interface PurchaseRecord {
  id: string;
  billNo: string;
  date: string;
  vendorId: string;
  vendorName: string;
  items: PurchaseItem[];
  totalAmount: number;
  paidAmount: number;
  paymentStatus: PurchasePaymentStatus;
}

export type SalesReturnType = "Refund" | "Exchange";

export interface SalesReturnRecord {
  id: string;
  date: string;
  originalBillNo: string;
  productCode: string;
  productName: string;
  qty: number;
  unitPrice: number;
  totalAmount: number;
  returnType: SalesReturnType;
  reason: string;
}

export interface PurchaseReturnRecord {
  id: string;
  date: string;
  vendorId: string;
  vendorName: string;
  purchaseBillNo: string;
  productCode: string;
  productName: string;
  qty: number;
  unitCost: number;
  totalCredit: number;
  reason: string;
}

export type KhataPaymentMode = "Cash" | "Bank Transfer" | "Fonepay QR";

export interface VendorPaymentRecord {
  id: string;
  date: string;
  vendorId: string;
  vendorName: string;
  amount: number;
  mode: KhataPaymentMode;
  reference: string;
}

export type ExpenseCategory =
  | "Electricity"
  | "Staff Transport"
  | "Tea & Snacks"
  | "Maintenance"
  | "Rent & Utilities"
  | "Packaging"
  | "Other";

export interface ExpenseRecord {
  id: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMode: "Cash" | "QR / Bank";
}

export type AdminSection =
  | "overview"
  | "inventory"
  | "purchases"
  | "returns"
  | "vendors"
  | "expenses";
