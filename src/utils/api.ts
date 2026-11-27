import type {
  AdminUser,
  Bill,
  CartItem,
  ExpenseCategory,
  ExpenseRecord,
  InventoryProduct,
  KhataPaymentMode,
  PaymentMethod,
  PurchaseItem,
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseReturnRecord,
  SalesReturnRecord,
  SalesReturnType,
  StaffMember,
  Vendor,
  VendorPaymentRecord,
} from "../types/pos";

const LAN_URL_KEY = "pos.lanServerUrl";

// JWT Bearer token kept strictly in JS memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function sanitizeLanServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("LAN server URL must start with http:// or https://");
  }
  return parsed.origin;
}

export function getLanServerUrl(): string {
  if (typeof window === "undefined") return "http://localhost:3000";
  try {
    const saved = localStorage.getItem(LAN_URL_KEY);
    if (saved) return sanitizeLanServerUrl(saved);
  } catch {
    // Ignore storage read errors
  }
  return window.location.origin;
}

export function setLanServerUrl(url: string): string {
  const normalized = sanitizeLanServerUrl(url);
  try {
    if (typeof window !== "undefined") {
      if (normalized === window.location.origin) {
        localStorage.removeItem(LAN_URL_KEY);
      } else {
        localStorage.setItem(LAN_URL_KEY, normalized);
      }
    }
  } catch {
    // Ignore storage write errors
  }
  return normalized;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  baseUrlOverride?: string
): Promise<T> {
  const baseUrl = baseUrlOverride ?? getLanServerUrl();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (memoryAuthToken) {
    headers.set("Authorization", `Bearer ${memoryAuthToken}`);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // Ignore parse errors
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  envManaged: boolean;
  staffList: StaffMember[];
}

export interface LanInfoResponse {
  host: string;
  port: number;
  interfaces: Array<{ interfaceName: string; address: string }>;
  adminUrls: string[];
  posUrls: string[];
  cloudSyncEnabled: boolean;
}

export interface BackupLogEntry {
  id: number;
  createdAt: string;
  filename: string;
  sizeBytes: number;
  target: string;
  status: string;
  message: string;
}

export interface BackupStatusResponse {
  cloudSyncEnabled: boolean;
  provider: string;
  logs: BackupLogEntry[];
}

export const api = {
  health: (baseUrl?: string) =>
    apiFetch<{ ok: boolean; mode: string; database: string; cloudSyncEnabled: boolean; time: string }>(
      "/api/health",
      {},
      baseUrl
    ),

  lanInfo: (baseUrl?: string) => apiFetch<LanInfoResponse>("/api/lan/info", {}, baseUrl),

  authStatus: (baseUrl?: string) =>
    apiFetch<AuthStatusResponse>("/api/auth/status", {}, baseUrl),

  setupAdmin: async (params: {
    username: string;
    displayName: string;
    password: string;
    pin?: string;
  }): Promise<{ token: string; admin: AdminUser }> => {
    const res = await apiFetch<{ token: string; admin: AdminUser }>("/api/auth/setup", {
      method: "POST",
      body: JSON.stringify(params),
    });
    setAuthToken(res.token);
    return res;
  },

  loginAdmin: async (params: {
    mode: "credentials" | "pin";
    username?: string;
    password?: string;
    pin?: string;
  }): Promise<{ token: string; admin: AdminUser }> => {
    const res = await apiFetch<{ token: string; admin: AdminUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(params),
    });
    setAuthToken(res.token);
    return res;
  },

  loginStaff: async (
    staffId: string,
    baseUrl?: string
  ): Promise<{ token: string; staff: StaffMember }> => {
    const res = await apiFetch<{ token: string; staff: StaffMember }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ mode: "staff", staffId }),
      },
      baseUrl
    );
    setAuthToken(res.token);
    return res;
  },

  getProducts: () => apiFetch<{ products: InventoryProduct[] }>("/api/products"),

  lookupBarcode: (code: string) =>
    apiFetch<{ product: InventoryProduct }>(
      `/api/products/barcode/${encodeURIComponent(code)}`
    ),

  createProduct: (product: InventoryProduct) =>
    apiFetch<{ product: InventoryProduct }>("/api/products", {
      method: "POST",
      body: JSON.stringify(product),
    }),

  updateProduct: (idOrCode: string | number, patch: Partial<InventoryProduct>) =>
    apiFetch<{ product: InventoryProduct }>(
      `/api/products/${encodeURIComponent(String(idOrCode))}`,
      {
        method: "PUT",
        body: JSON.stringify(patch),
      }
    ),

  getSales: () => apiFetch<{ bills: Bill[] }>("/api/sales"),

  createSale: (params: {
    items: CartItem[];
    discount: number;
    payment: PaymentMethod;
    tendered: number;
  }) =>
    apiFetch<{ bill: Bill; products: InventoryProduct[] }>("/api/sales", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  getDailySummary: (staffId?: string) =>
    apiFetch<{
      date: string;
      billCount: number;
      totalRevenue: number;
      cashTotal: number;
      qrTotal: number;
      itemsSold: number;
      bills: Bill[];
    }>(`/api/sales/daily-summary${staffId ? `?staffId=${encodeURIComponent(staffId)}` : ""}`),

  getPurchases: () => apiFetch<{ purchases: PurchaseRecord[] }>("/api/purchases"),

  createPurchase: (params: {
    billNo: string;
    vendorId: string;
    items: PurchaseItem[];
    paidAmount: number;
    paymentStatus: PurchasePaymentStatus;
    date: string;
  }) =>
    apiFetch<{ purchase: PurchaseRecord }>("/api/purchases", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  getReturns: () =>
    apiFetch<{
      salesReturns: SalesReturnRecord[];
      purchaseReturns: PurchaseReturnRecord[];
    }>("/api/returns"),

  createSalesReturn: (params: {
    originalBillNo: string;
    productCode: string;
    qty: number;
    unitPrice: number;
    returnType: SalesReturnType;
    reason: string;
  }) =>
    apiFetch<{ salesReturn: SalesReturnRecord }>("/api/returns/sales", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  createPurchaseReturn: (params: {
    vendorId: string;
    purchaseBillNo: string;
    productCode: string;
    qty: number;
    unitCost: number;
    reason: string;
  }) =>
    apiFetch<{ purchaseReturn: PurchaseReturnRecord }>("/api/returns/purchases", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  getVendorsCredit: () =>
    apiFetch<{
      vendors: Vendor[];
      vendorPayments: VendorPaymentRecord[];
    }>("/api/vendors/credit"),

  createVendor: (
    vendor: Omit<Vendor, "id" | "totalPurchased" | "totalPaid" | "lastPaymentDate">
  ) =>
    apiFetch<{ vendor: Vendor }>("/api/vendors", {
      method: "POST",
      body: JSON.stringify(vendor),
    }),

  recordVendorPayment: (params: {
    vendorId: string;
    amount: number;
    mode: KhataPaymentMode;
    reference: string;
  }) =>
    apiFetch<{ payment: VendorPaymentRecord }>("/api/vendors/payments", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  getExpenses: () => apiFetch<{ expenses: ExpenseRecord[] }>("/api/expenses"),

  createExpense: (params: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMode: "Cash" | "QR / Bank";
  }) =>
    apiFetch<{ expense: ExpenseRecord }>("/api/expenses", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  deleteExpense: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/expenses/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  getBackupStatus: () => apiFetch<BackupStatusResponse>("/api/backup/status"),

  runBackup: () =>
    apiFetch<{
      filename: string;
      sizeBytes: number;
      cloudSyncEnabled: boolean;
      uploaded: boolean;
      target: string;
      message: string;
    }>("/api/backup/run", { method: "POST" }),

  downloadReport: async (
    type: "sales" | "stock" | "expenses" | "vendors",
    format: "excel" | "csv" = "excel"
  ) => {
    const baseUrl = getLanServerUrl();
    const res = await fetch(
      `${baseUrl}/api/reports/export?type=${encodeURIComponent(type)}&format=${encodeURIComponent(
        format
      )}`,
      {
        headers: memoryAuthToken
          ? { Authorization: `Bearer ${memoryAuthToken}` }
          : undefined,
      }
    );
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const ext = format === "csv" ? "csv" : "xlsx";
    const filename = `shree-ganesh-mart-${type}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  },
};
