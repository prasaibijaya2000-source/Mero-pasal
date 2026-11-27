import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, KeyRound, ShieldCheck, Wifi } from "lucide-react";
import { AdminDashboard } from "./components/admin/AdminDashboard";
import { MART } from "./data/martData";
import type {
  AdminUser,
  Bill,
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
} from "./types/pos";
import {
  api,
  getLanServerUrl,
  setAuthToken,
  setLanServerUrl,
  type BackupStatusResponse,
  type LanInfoResponse,
} from "./utils/api";

interface ToastState {
  msg: string;
  type: "ok" | "error";
}

export default function AdminApp() {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envManaged, setEnvManaged] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loadingData, setLoadingData] = useState(false);

  // Shared Backend API server configuration
  const [serverUrl, setServerUrl] = useState<string>(() => getLanServerUrl());
  const [serverInput, setServerInput] = useState<string>(() => getLanServerUrl());
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverConnected, setServerConnected] = useState<boolean | null>(null);

  // Multi-tenant shop targeting
  const [shopCode, setShopCode] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("shopCode");
      if (param) return param.trim().toUpperCase();
    }
    return "MART-1001";
  });

  // Login / First-run setup form state
  const [loginMode, setLoginMode] = useState<"credentials" | "pin">("credentials");
  const [username, setUsername] = useState("admin");
  const [displayName, setDisplayName] = useState("Store Admin");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState("");
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Server-backed Admin data
  const [inventory, setInventory] = useState<InventoryProduct[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [salesReturns, setSalesReturns] = useState<SalesReturnRecord[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturnRecord[]>([]);
  const [vendorPayments, setVendorPayments] = useState<VendorPaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [lanInfo, setLanInfo] = useState<LanInfoResponse | null>(null);
  const [backupStatus, setBackupStatus] = useState<BackupStatusResponse | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const notify = useCallback((msg: string, type: "ok" | "error" = "ok") => {
    setToast({ msg, type });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const loadAuthStatus = useCallback(async (targetCode: string) => {
    setCheckingAuth(true);
    setAuthError("");
    try {
      const [status, lan] = await Promise.all([
        api.authStatus(targetCode),
        api.lanInfo(),
      ]);
      setNeedsSetup(status.needsSetup);
      setEnvManaged(status.envManaged);
      setLanInfo(lan);
      setServerConnected(true);
    } catch (err) {
      setServerConnected(false);
      setAuthError(err instanceof Error ? err.message : "Failed to reach backend server.");
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const nextUrl = setLanServerUrl(serverInput);
      setServerUrl(nextUrl);
      setServerInput(nextUrl);
      setShowServerConfig(false);
      await loadAuthStatus(shopCode);
      notify(`Connected to backend ${nextUrl}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Invalid backend URL", "error");
    }
  };

  useEffect(() => {
    void loadAuthStatus(shopCode);
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshAllAdminData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [prodRes, salesRes, purRes, retRes, vndRes, expRes, bkpRes, lanRes] =
        await Promise.all([
          api.getProducts(),
          api.getSales(),
          api.getPurchases(),
          api.getReturns(),
          api.getVendorsCredit(),
          api.getExpenses(),
          api.getBackupStatus(),
          api.lanInfo(),
        ]);

      setInventory(prodRes.products);
      setBills(salesRes.bills);
      setPurchases(purRes.purchases);
      setSalesReturns(retRes.salesReturns);
      setPurchaseReturns(retRes.purchaseReturns);
      setVendors(vndRes.vendors);
      setVendorPayments(vndRes.vendorPayments);
      setExpenses(expRes.expenses);
      setBackupStatus(bkpRes);
      setLanInfo(lanRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to sync server data", "error");
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    if (admin) {
      void refreshAllAdminData();
    }
  }, [admin, refreshAllAdminData]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSubmittingAuth(true);
    try {
      const res = await api.setupAdmin({
        shopCode: shopCode.trim().toUpperCase() || "MART-1001",
        username,
        displayName,
        password,
        pin: pin.trim() || undefined,
      });
      setNeedsSetup(false);
      setAdmin(res.admin);
      setPassword("");
      setPin("");
      notify(`Admin account initialized for ${res.admin.name}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Setup failed");
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSubmittingAuth(true);
    try {
      const targetShop = shopCode.trim().toUpperCase() || "MART-1001";
      const res = await api.loginAdmin(
        loginMode === "pin"
          ? { mode: "pin", shopCode: targetShop, pin }
          : { mode: "credentials", shopCode: targetShop, username, password }
      );
      setAdmin(res.admin);
      setPassword("");
      setPin("");
      notify(`Signed in as ${res.admin.name}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setAdmin(null);
  };

  const handleAddProduct = async (product: InventoryProduct) => {
    try {
      const { product: created } = await api.createProduct(product);
      setInventory((prev) => [created, ...prev]);
      notify(`${created.name} saved to server inventory`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not add product", "error");
    }
  };

  const handleAdjustStock = async (code: string, nextStock: number) => {
    try {
      const { product: updated } = await api.updateProduct(code, { stock: nextStock });
      setInventory((prev) => prev.map((p) => (p.code === code ? updated : p)));
      notify(`Stock updated for ${updated.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Stock update failed", "error");
    }
  };

  const handleCreatePurchase = async (params: {
    billNo: string;
    vendorId: string;
    items: PurchaseItem[];
    paidAmount: number;
    paymentStatus: PurchasePaymentStatus;
    date: string;
  }) => {
    try {
      await api.createPurchase(params);
      await refreshAllAdminData();
      notify(`Purchase ${params.billNo} saved & inventory restocked`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save purchase", "error");
    }
  };

  const handleCreateSalesReturn = async (params: {
    originalBillNo: string;
    productCode: string;
    qty: number;
    unitPrice: number;
    returnType: SalesReturnType;
    reason: string;
  }) => {
    try {
      await api.createSalesReturn(params);
      await refreshAllAdminData();
      notify("Sales return recorded & stock restored");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save sales return", "error");
    }
  };

  const handleCreatePurchaseReturn = async (params: {
    vendorId: string;
    purchaseBillNo: string;
    productCode: string;
    qty: number;
    unitCost: number;
    reason: string;
  }) => {
    try {
      await api.createPurchaseReturn(params);
      await refreshAllAdminData();
      notify("Purchase return recorded & vendor khata adjusted");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save purchase return", "error");
    }
  };

  const handleRecordVendorPayment = async (params: {
    vendorId: string;
    amount: number;
    mode: KhataPaymentMode;
    reference: string;
  }) => {
    try {
      await api.recordVendorPayment(params);
      await refreshAllAdminData();
      notify("Vendor khata payment recorded");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Payment failed", "error");
    }
  };

  const handleAddVendor = async (
    vendor: Omit<Vendor, "id" | "totalPurchased" | "totalPaid" | "lastPaymentDate">
  ) => {
    try {
      const { vendor: created } = await api.createVendor(vendor);
      setVendors((prev) => [...prev, created]);
      notify(`Vendor "${created.name}" added`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not add vendor", "error");
    }
  };

  const handleAddExpense = async (params: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMode: "Cash" | "QR / Bank";
  }) => {
    try {
      const { expense } = await api.createExpense(params);
      setExpenses((prev) => [expense, ...prev]);
      notify(`Expense ${expense.id} recorded`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save expense", "error");
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await api.deleteExpense(id);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      notify("Expense deleted");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete expense", "error");
    }
  };

  const handleExportReport = async (type: "sales" | "stock" | "expenses" | "vendors") => {
    try {
      await api.downloadReport(type, "excel");
      notify(`Downloaded ${type} Excel report`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Excel export failed", "error");
    }
  };

  const handleRunBackup = async () => {
    try {
      const res = await api.runBackup();
      const status = await api.getBackupStatus();
      setBackupStatus(status);
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Backup failed", "error");
    }
  };

  const toastNode = toast ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] pointer-events-none"
    >
      <div
        className={`rounded-lg px-4 py-2.5 text-sm font-semibold shadow-xl text-white ${
          toast.type === "error" ? "bg-rose-600" : "bg-slate-900"
        }`}
      >
        {toast.msg}
      </div>
    </div>
  ) : null;

  if (admin) {
    return (
      <>
        <AdminDashboard
          admin={admin}
          shopCode={shopCode}
          inventory={inventory}
          bills={bills}
          vendors={vendors}
          purchases={purchases}
          salesReturns={salesReturns}
          purchaseReturns={purchaseReturns}
          vendorPayments={vendorPayments}
          expenses={expenses}
          onAddProduct={handleAddProduct}
          onAdjustStock={handleAdjustStock}
          onCreatePurchase={handleCreatePurchase}
          onCreateSalesReturn={handleCreateSalesReturn}
          onCreatePurchaseReturn={handleCreatePurchaseReturn}
          onRecordVendorPayment={handleRecordVendorPayment}
          onAddVendor={handleAddVendor}
          onAddExpense={handleAddExpense}
          onDeleteExpense={handleDeleteExpense}
          lanInfo={lanInfo}
          backupStatus={backupStatus}
          onExportReport={handleExportReport}
          onRunBackup={handleRunBackup}
          onLogout={handleLogout}
        />
        {loadingData && (
          <div className="sr-only" aria-live="polite">
            Syncing store records…
          </div>
        )}
        {toastNode}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-5">
          <div className="inline-grid h-12 w-12 place-items-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white shadow-lg mb-3">
            {MART.shortCode}
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {MART.name} · Admin Console
          </h1>
          <p className="text-slate-300 text-sm mt-1">
            Store Back-Office · {MART.city}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-2xl p-6">
          {checkingAuth ? (
            <p className="text-sm text-slate-500 text-center py-6">
              Connecting to store server…
            </p>
          ) : needsSetup ? (
            <form onSubmit={handleSetupSubmit} className="space-y-3.5">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center shrink-0">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 leading-tight">
                    First-Run Admin Setup
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Claim the Admin password for this shop
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-shop-code"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Shop Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="setup-shop-code"
                    value={shopCode}
                    onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                    required
                    placeholder="MART-1001"
                    className="flex-1 min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void loadAuthStatus(shopCode)}
                    className="px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    Load
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-username"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Admin Username
                </label>
                <input
                  id="setup-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-display-name"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Owner / Manager Name
                </label>
                <input
                  id="setup-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Create Password (min 6 chars)
                </label>
                <input
                  id="setup-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  autoFocus
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-pin"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Quick 4-Digit PIN (Optional)
                </label>
                <input
                  id="setup-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="4-6 digits"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
                />
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 transition disabled:opacity-50"
              >
                <span>{submittingAuth ? "Saving…" : "Initialize Admin Console"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center shrink-0">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 leading-tight">Admin Sign In</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {envManaged
                      ? "Credentials managed via server secrets"
                      : "Authenticated store session"}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-shop-code"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Shop Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="login-shop-code"
                    value={shopCode}
                    onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                    required
                    placeholder="MART-1001"
                    className="flex-1 min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void loadAuthStatus(shopCode)}
                    className="px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    Switch
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLoginMode("credentials")}
                  className={`flex-1 min-h-[36px] rounded-lg border text-xs font-semibold transition ${
                    loginMode === "credentials"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Password Login
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMode("pin")}
                  className={`flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition ${
                    loginMode === "pin"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quick PIN</span>
                </button>
              </div>

              {loginMode === "credentials" ? (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="admin-username-input"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Username
                    </label>
                    <input
                      id="admin-username-input"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      className="w-full min-h-[42px] rounded-lg border-2 border-slate-200 focus:border-emerald-600 outline-none px-3.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-password-input"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Password
                    </label>
                    <input
                      id="admin-password-input"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      autoFocus
                      className="w-full min-h-[42px] rounded-lg border-2 border-slate-200 focus:border-emerald-600 outline-none px-3.5 text-sm text-slate-900"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="admin-pin-input"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Admin PIN
                  </label>
                  <input
                    id="admin-pin-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    autoFocus
                    className="w-full min-h-[44px] rounded-lg border-2 border-slate-200 focus:border-emerald-600 outline-none px-4 text-lg font-mono tracking-[0.4em] text-center text-slate-900"
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 transition disabled:opacity-50"
              >
                <span>{submittingAuth ? "Verifying…" : "Open Admin Dashboard"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <Wifi
                  className={`h-3.5 w-3.5 ${
                    serverConnected ? "text-emerald-600" : "text-rose-600"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {serverConnected === null
                    ? "Checking backend…"
                    : serverConnected
                    ? "Backend API Connected"
                    : "Backend Unreachable"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="font-semibold text-emerald-700 hover:underline"
              >
                {showServerConfig ? "Hide Server URL" : "Configure Server URL"}
              </button>
            </div>

            {showServerConfig ? (
              <form onSubmit={handleSaveServerUrl} className="flex gap-2">
                <input
                  aria-label="Shared backend API server URL"
                  value={serverInput}
                  onChange={(e) => setServerInput(e.target.value)}
                  placeholder="http://192.168.1.100:4000"
                  className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-slate-200 px-2.5 text-xs font-mono text-slate-900 outline-none focus:border-emerald-600"
                />
                <button
                  type="submit"
                  className="min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 whitespace-nowrap"
                >
                  Connect
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                <span className="truncate">API: {serverUrl}</span>
                {lanInfo && <span className="shrink-0">Port {lanInfo.port}</span>}
              </div>
            )}
          </div>
        </div>
      </div>
      {toastNode}
    </div>
  );
}
