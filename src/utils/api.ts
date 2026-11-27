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
import type { EvaluatedSubscription } from "./saasLogic";

const LAN_URL_KEY = "pos.lanServerUrl";

// Auth Bearer token kept strictly in JS memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

function getDefaultApiBaseUrl(): string {
  const envUrl = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  )?.env?.VITE_API_BASE_URL?.trim();
  if (envUrl) {
    try {
      return sanitizeLanServerUrl(envUrl);
    } catch {
      // Fallback to origin if env URL is malformed
    }
  }
  return typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
}

export function sanitizeLanServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Server URL must start with http:// or https://");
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
  return getDefaultApiBaseUrl();
}

export function setLanServerUrl(url: string): string {
  const normalized = sanitizeLanServerUrl(url);
  const defaultOrigin = getDefaultApiBaseUrl();
  try {
    if (typeof window !== "undefined") {
      if (normalized === defaultOrigin) {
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

export function isSafeDisplayImageUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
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
  if (memoryAuthToken && !headers.has("Authorization")) {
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

export interface ShopBillConfig {
  shopId: number;
  shopCode: string;
  name: string;
  address: string;
  phone: string;
  crNumber: string;
  logoUrl: string;
  billFooter: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  envManaged: boolean;
  shop: ShopBillConfig;
  subscription: EvaluatedSubscription;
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

export interface SaasUserDto {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: "platform_admin" | "owner";
  emailVerified: boolean;
}

export interface SaasShopDto {
  id: number;
  ownerId: number;
  shopCode: string;
  name: string;
  address: string;
  phone: string;
  crNumber: string;
  logoUrl: string;
  billFooter: string;
  isActive: boolean;
  createdAt: string;
}

export interface SaasSubscriptionDto extends EvaluatedSubscription {
  id: number;
  shopId: number;
  trialStartsAt: string;
  trialEndsAt: string;
  currentPeriodEndsAt: string | null;
  lastPaymentProvider: string | null;
}

export interface SaasAdminOverviewResponse {
  metrics: {
    totalShops: number;
    trialingCount: number;
    activeCount: number;
    expiredCount: number;
    suspendedCount: number;
    totalRevenueNpr: number;
    pendingVerificationsCount: number;
  };
  shops: Array<{
    id: number;
    shopCode: string;
    name: string;
    address: string;
    phone: string;
    crNumber: string;
    logoUrl: string;
    createdAt: string;
    ownerName: string;
    ownerEmail: string;
    ownerPhone: string;
    subscription: EvaluatedSubscription & {
      trialEndsAt: string | null;
      currentPeriodEndsAt: string | null;
      lastPaymentProvider: string | null;
    };
  }>;
  activationKeys: Array<{
    id: number;
    keyCode: string;
    shopId: number | null;
    durationDays: number;
    planLabel: string;
    status: string;
    redeemedAt: string | null;
    createdByEmail: string;
    createdAt: string;
  }>;
  transactions: Array<{
    id: number;
    shopId: number;
    provider: string;
    referenceId: string;
    amountNpr: number;
    currency: string;
    durationDays: number;
    status: string;
    paidAt: string;
  }>;
  pendingUsers: Array<{
    id: number;
    name: string;
    email: string;
    phone: string;
    createdAt: string;
  }>;
}

export const api = {
  health: (baseUrl?: string) =>
    apiFetch<{ ok: boolean; mode: string; cloudSyncEnabled: boolean; time: string }>(
      "/api/health",
      {},
      baseUrl
    ),

  lanInfo: (baseUrl?: string) => apiFetch<LanInfoResponse>("/api/lan/info", {}, baseUrl),

  authStatus: (shopCode?: string, baseUrl?: string) =>
    apiFetch<AuthStatusResponse>(
      `/api/auth/status${shopCode ? `?shopCode=${encodeURIComponent(shopCode)}` : ""}`,
      {},
      baseUrl
    ),

  setupAdmin: async (params: {
    shopCode?: string;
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
    shopCode?: string;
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
    shopCode?: string,
    baseUrl?: string
  ): Promise<{
    token: string;
    staff: StaffMember;
    billConfig: ShopBillConfig;
    subscription: EvaluatedSubscription;
  }> => {
    const res = await apiFetch<{
      token: string;
      staff: StaffMember;
      billConfig: ShopBillConfig;
      subscription: EvaluatedSubscription;
    }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ mode: "staff", staffId, shopCode }),
      },
      baseUrl
    );
    setAuthToken(res.token);
    return res;
  },

  // SaaS Onboarding, Licensing & Central Platform APIs
  saasConfig: () =>
    apiFetch<{
      smtpConfigured: boolean;
      gateways: Array<{ provider: string; configured: boolean; label: string }>;
      plans: Array<{ id: string; label: string; durationDays: number; amountNpr: number }>;
    }>("/api/saas/config"),

  saasShopsDirectory: () =>
    apiFetch<{
      shops: Array<{ shopCode: string; name: string; address: string }>;
    }>("/api/saas/shops/directory"),

  saasRegister: (params: {
    name: string;
    email: string;
    password: string;
    phone: string;
  }) =>
    apiFetch<{
      ok: boolean;
      requiresVerification: boolean;
      delivery: string;
      message: string;
      user: SaasUserDto;
    }>("/api/saas/register", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  saasVerifyEmail: async (token: string) => {
    const res = await apiFetch<{
      ok: boolean;
      message: string;
      token: string;
      user: SaasUserDto;
      shop: SaasShopDto | null;
      subscription: SaasSubscriptionDto | null;
    }>("/api/saas/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    setAuthToken(res.token);
    return res;
  },

  saasLogin: async (params: { email: string; password: string }) => {
    const res = await apiFetch<{
      token: string;
      user: SaasUserDto;
      shop: SaasShopDto | null;
      subscription: SaasSubscriptionDto | null;
    }>("/api/saas/login", {
      method: "POST",
      body: JSON.stringify(params),
    });
    setAuthToken(res.token);
    return res;
  },

  saasFirebaseSession: async (idToken: string) => {
    setAuthToken(idToken);
    return apiFetch<{
      user: SaasUserDto;
      shop: SaasShopDto | null;
      subscription: SaasSubscriptionDto | null;
    }>("/api/saas/firebase-session", {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ idToken }),
    });
  },

  saasMe: () =>
    apiFetch<{
      user: SaasUserDto;
      shop: SaasShopDto | null;
      subscription: SaasSubscriptionDto | null;
    }>("/api/saas/me"),

  saasSetupShop: async (params: {
    name: string;
    address: string;
    phone: string;
    crNumber: string;
    logoUrl: string;
    billFooter?: string;
  }) => {
    const res = await apiFetch<{
      token: string;
      shop: SaasShopDto;
      subscription: SaasSubscriptionDto;
    }>("/api/saas/shop/setup", {
      method: "POST",
      body: JSON.stringify(params),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  saasUpdateShopProfile: (params: {
    name: string;
    address: string;
    phone: string;
    crNumber: string;
    logoUrl: string;
    billFooter: string;
  }) =>
    apiFetch<{ shop: SaasShopDto }>("/api/saas/shop/profile", {
      method: "PUT",
      body: JSON.stringify(params),
    }),

  saasGetBillConfig: (shopCode?: string) =>
    apiFetch<{ billConfig: ShopBillConfig; subscription: EvaluatedSubscription }>(
      `/api/saas/shop/bill-config${shopCode ? `?shopCode=${encodeURIComponent(shopCode)}` : ""}`
    ),

  saasRedeemKey: (keyCode: string) =>
    apiFetch<{
      ok: boolean;
      message: string;
      subscription: SaasSubscriptionDto;
    }>("/api/saas/keys/redeem", {
      method: "POST",
      body: JSON.stringify({ keyCode }),
    }),

  saasCheckout: (params: {
    provider: "esewa" | "khalti" | "stripe";
    plan: "monthly" | "yearly";
  }) =>
    apiFetch<{
      referenceId: string;
      provider: string;
      amountNpr: number;
      durationDays: number;
      gatewayConfigured: boolean;
      message: string;
    }>("/api/saas/payments/checkout", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  saasAdminOverview: () =>
    apiFetch<SaasAdminOverviewResponse>("/api/saas/admin/overview"),

  saasGenerateKeys: (params: {
    count: number;
    durationDays: number;
    planLabel?: string;
    shopId?: number | null;
  }) =>
    apiFetch<{ keys: SaasAdminOverviewResponse["activationKeys"] }>(
      "/api/saas/admin/keys/generate",
      {
        method: "POST",
        body: JSON.stringify(params),
      }
    ),

  saasUpdateShopSubscription: (
    shopId: number,
    params: {
      action: "activate" | "extend_trial" | "suspend";
      days?: number;
      amountNpr?: number;
    }
  ) =>
    apiFetch<{ subscription: EvaluatedSubscription }>(
      `/api/saas/admin/shops/${shopId}/subscription`,
      {
        method: "PATCH",
        body: JSON.stringify(params),
      }
    ),

  saasVerifyUserEmail: (userId: number) =>
    apiFetch<{ ok: boolean }>(`/api/saas/admin/users/${userId}/verify`, {
      method: "POST",
    }),

  // Store Inventory, Sales, Purchases, Returns, Vendors, Expenses & Reports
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
    const filename = `mart-${type}-${new Date().toISOString().slice(0, 10)}.${ext}`;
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
