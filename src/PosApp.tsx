import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Banknote,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Minus,
  PauseCircle,
  Plus,
  QrCode,
  RefreshCw,
  ScanBarcode,
  ShoppingCart,
  Trash2,
  Wifi,
  X,
} from "lucide-react";
import { CheckoutModal } from "./components/CheckoutModal";
import { EodModal } from "./components/EodModal";
import { HeldBillsModal } from "./components/HeldBillsModal";
import { CatalogModal } from "./components/QuickCatalog";
import { EodPrintSlip, PrintPortal, Receipt } from "./components/Receipt";
import { ReceiptModal } from "./components/ReceiptModal";
import { MART, STAFF } from "./data/martData";
import type {
  Bill,
  CartItem,
  HeldBill,
  InventoryProduct,
  PaymentMethod,
  Product,
  StaffMember,
} from "./types/pos";
import {
  api,
  getLanServerUrl,
  setAuthToken,
  setLanServerUrl,
  type ShopBillConfig,
} from "./utils/api";
import type { EvaluatedSubscription } from "./utils/saasLogic";
import {
  addProductToCart,
  calculateCartTotals,
  formatNpr,
  formatNprPlain,
  removeCartItem,
  resolveScanMatch,
  searchProducts,
  setItemQty,
  updateItemQty,
} from "./utils/posMath";
import { storage } from "./utils/storage";

interface ToastState {
  msg: string;
  type: "ok" | "error";
}

export default function PosApp() {
  const [lanUrl, setLanUrl] = useState<string>(() => getLanServerUrl());
  const [lanInput, setLanInput] = useState<string>(() => getLanServerUrl());
  const [showLanConfig, setShowLanConfig] = useState(false);
  const [lanConnected, setLanConnected] = useState<boolean | null>(null);

  const [shopCode, setShopCode] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("shopCode");
      if (param) return param.trim().toUpperCase();
    }
    return "MART-1001";
  });
  const [billConfig, setBillConfig] = useState<ShopBillConfig | null>(null);
  const [subscription, setSubscription] = useState<EvaluatedSubscription | null>(null);

  const [staff, setStaff] = useState<StaffMember | null>(null);
  const [staffDirectory, setStaffDirectory] = useState<StaffMember[]>(STAFF);
  const [staffIdInput, setStaffIdInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const [inventory, setInventory] = useState<InventoryProduct[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [heldBills, setHeldBills] = useState<HeldBill[]>(() => storage.loadHeldBills());

  const [cart, setCart] = useState<CartItem[]>([]);
  const [scan, setScan] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("Cash");

  const [toast, setToast] = useState<ToastState | null>(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [previewBill, setPreviewBill] = useState<Bill | null>(null);
  const [showEod, setShowEod] = useState(false);
  const [showHeld, setShowHeld] = useState(false);
  const [showCatalog, setShowCatalog] = useState(false);

  const staffInputRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const notify = useCallback((msg: string, type: "ok" | "error" = "ok") => {
    setToast({ msg, type });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    storage.saveHeldBills(heldBills);
  }, [heldBills]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const checkLanConnection = useCallback(
    async (targetUrl?: string, targetShopCode?: string) => {
      try {
        await api.health(targetUrl);
        const auth = await api.authStatus(targetShopCode ?? shopCode, targetUrl);
        setLanConnected(true);
        setBillConfig(auth.shop);
        setSubscription(auth.subscription);
        if (auth.staffList.length > 0) {
          setStaffDirectory(auth.staffList);
        }
        return true;
      } catch {
        setLanConnected(false);
        return false;
      }
    },
    [shopCode]
  );

  useEffect(() => {
    void checkLanConnection(lanUrl, shopCode);
  }, [lanUrl, shopCode, checkLanConnection]);

  const syncFromLanServer = useCallback(async () => {
    try {
      const [prodRes, salesRes] = await Promise.all([api.getProducts(), api.getSales()]);
      setInventory(prodRes.products);
      setBills(salesRes.bills);
      setLanConnected(true);
    } catch (err) {
      setLanConnected(false);
      notify(err instanceof Error ? err.message : "Sync error", "error");
    }
  }, [notify]);

  const handleStaffLogin = useCallback(
    async (staffId: string) => {
      const normalized = staffId.trim().toUpperCase();
      if (!normalized) {
        setLoginError("Please scan or enter your Staff ID.");
        return;
      }
      setLoginError("");
      setSigningIn(true);
      try {
        const res = await api.loginStaff(normalized, shopCode, lanUrl);
        setBillConfig(res.billConfig);
        setSubscription(res.subscription);
        setStaff(res.staff);
        setStaffIdInput("");
        notify(`Shift started: ${res.staff.name}`);
      } catch (err) {
        setLoginError(err instanceof Error ? err.message : "Staff sign-in failed");
      } finally {
        setSigningIn(false);
      }
    },
    [lanUrl, shopCode, notify]
  );

  useEffect(() => {
    if (typeof window === "undefined" || staff) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("autostart") === "1" || params.get("autostart") === "pos") {
      void handleStaffLogin("STF-001");
    }
  }, [staff, handleStaffLogin]);

  useEffect(() => {
    if (staff) {
      void syncFromLanServer();
    }
  }, [staff, syncFromLanServer]);

  const handleSaveLanUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const normalized = setLanServerUrl(lanInput);
      setLanUrl(normalized);
      setLanInput(normalized);
      const ok = await checkLanConnection(normalized);
      if (ok) {
        notify(`Connected to LAN server: ${normalized}`);
        setShowLanConfig(false);
      } else {
        notify(`Cannot reach ${normalized} over LAN/Wi-Fi`, "error");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Invalid LAN server URL", "error");
    }
  };

  const suggestions = useMemo(() => {
    if (!scan.trim()) return [];
    return searchProducts(inventory, scan, "All", 6);
  }, [inventory, scan]);

  const { subtotal, discount, grandTotal, itemCount } = useMemo(
    () => calculateCartTotals(cart, discountInput),
    [cart, discountInput]
  );

  const addProduct = (product: Product) => {
    setCart((prev) => addProductToCart(prev, product));
    notify(`${product.name} added`);
    scanRef.current?.focus();
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = scan.trim();
    if (!q) return;

    let match: Product | null = resolveScanMatch(inventory, q);
    if (!match && /^\d{6,}$/.test(q)) {
      try {
        const res = await api.lookupBarcode(q);
        match = res.product;
      } catch {
        match = null;
      }
    }

    if (!match) {
      notify(`Product not found: ${q}`, "error");
      setScan("");
      scanRef.current?.focus();
      return;
    }

    addProduct(match);
    setScan("");
  };

  const handleConfirmCheckout = async (tendered: number) => {
    if (!staff || cart.length === 0) return;
    try {
      const res = await api.createSale({
        items: cart,
        discount,
        payment,
        tendered,
      });
      setBills((prev) => [res.bill, ...prev]);
      setInventory(res.products);
      setCart([]);
      setDiscountInput("");
      setShowCheckout(false);
      setPreviewBill(res.bill);
      notify(`Bill ${res.bill.billNo} synced to server`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Checkout sync failed", "error");
    }
  };

  const handleHoldCurrentBill = () => {
    if (cart.length === 0) return;
    const held: HeldBill = {
      id: `HOLD-${Date.now()}`,
      heldAt: new Date().toISOString(),
      items: cart.map((item) => ({ ...item })),
      discountInput,
    };
    setHeldBills((prev) => [held, ...prev]);
    setCart([]);
    setDiscountInput("");
    notify("Bill parked to Held Bills");
    scanRef.current?.focus();
  };

  const handleResumeHeldBill = (id: string) => {
    const target = heldBills.find((h) => h.id === id);
    if (!target) return;
    let nextHeld = heldBills.filter((h) => h.id !== id);
    if (cart.length > 0) {
      nextHeld = [
        {
          id: `HOLD-${Date.now()}`,
          heldAt: new Date().toISOString(),
          items: cart.map((item) => ({ ...item })),
          discountInput,
        },
        ...nextHeld,
      ];
    }
    setHeldBills(nextHeld);
    setCart(target.items.map((item) => ({ ...item })));
    setDiscountInput(target.discountInput);
    setShowHeld(false);
    notify("Held bill resumed");
  };

  const handleDeleteHeldBill = (id: string) => {
    setHeldBills((prev) => prev.filter((h) => h.id !== id));
    notify("Held bill discarded");
  };

  const handleLogout = () => {
    setAuthToken(null);
    setStaff(null);
    setCart([]);
    setDiscountInput("");
    setScan("");
    setPayment("Cash");
    setShowCheckout(false);
    setPreviewBill(null);
    setShowEod(false);
    setShowHeld(false);
    setShowCatalog(false);
  };

  const printNode = useMemo(() => {
    if (previewBill) return <Receipt bill={previewBill} billConfig={billConfig} />;
    if (showEod && staff) {
      return <EodPrintSlip staff={staff} bills={bills} billConfig={billConfig} />;
    }
    return null;
  }, [previewBill, showEod, staff, bills, billConfig]);

  useEffect(() => {
    if (staff && !showCheckout && !previewBill && !showEod && !showHeld && !showCatalog) {
      scanRef.current?.focus();
    }
  }, [staff, showCheckout, previewBill, showEod, showHeld, showCatalog]);

  useEffect(() => {
    if (!staff) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F1") {
        e.preventDefault();
        scanRef.current?.focus();
      } else if (e.key === "F2") {
        e.preventDefault();
        if (cart.length > 0 && !showCheckout && !previewBill) {
          setShowCheckout(true);
        }
      } else if (e.key === "F4") {
        e.preventDefault();
        setShowEod(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [staff, cart.length, showCheckout, previewBill]);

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

  if (!staff) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-5">
            <div className="inline-grid h-12 w-12 place-items-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white shadow-lg mb-3">
              {MART.shortCode}
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {MART.name} · POS Counter
            </h1>
            <p className="text-slate-300 text-sm mt-1">
              LAN / Wi-Fi Counter Terminal · {MART.city}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl p-6 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleStaffLogin(staffIdInput);
              }}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center shrink-0">
                  <ScanBarcode className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 leading-tight">
                    Cashier Shift Login
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Scan staff barcode ID or tap cashier card
                  </p>
                </div>
              </div>

              <div className="mb-3">
                <label
                  htmlFor="pos-shop-code-input"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Shop Code
                </label>
                <input
                  id="pos-shop-code-input"
                  value={shopCode}
                  onChange={(e) => setShopCode(e.target.value.toUpperCase())}
                  placeholder="MART-1001"
                  className="w-full min-h-[38px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono uppercase text-slate-900"
                />
              </div>

              {subscription && !subscription.isAllowed && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 space-y-1"
                >
                  <div className="font-bold">License / Free Trial Expired</div>
                  <div>{subscription.accessReason}</div>
                  <div className="font-semibold text-rose-900">
                    Renew or apply an Activation Key in the SaaS Licensing Portal for Shop Code{" "}
                    <span className="font-mono">{shopCode}</span>.
                  </div>
                </div>
              )}

              <label
                htmlFor="staff-id-input"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Staff Barcode ID
              </label>
              <input
                id="staff-id-input"
                ref={staffInputRef}
                value={staffIdInput}
                onChange={(e) => {
                  setStaffIdInput(e.target.value);
                  if (loginError) setLoginError("");
                }}
                placeholder="STF-001"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                className="w-full rounded-lg border-2 border-slate-200 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 outline-none px-4 py-3 text-lg font-mono tracking-wider uppercase text-slate-900 placeholder:text-slate-300 transition"
              />

              {loginError && (
                <div
                  role="alert"
                  className="mt-3 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                >
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 transition disabled:opacity-50"
              >
                <span>{signingIn ? "Connecting…" : "Start Counter Shift"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500 mb-2.5">
                Quick Shift Sign-In
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {staffDirectory.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleStaffLogin(member.id)}
                    className="text-left rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/70 px-3 py-2 transition"
                  >
                    <div className="font-mono text-xs font-semibold text-slate-800">
                      {member.id}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {member.name}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* LAN / Wi-Fi Server Connection Config */}
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <Wifi
                    className={`h-3.5 w-3.5 ${
                      lanConnected ? "text-emerald-600" : "text-rose-600"
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {lanConnected === null
                      ? "Checking LAN server…"
                      : lanConnected
                      ? "LAN Server Connected"
                      : "LAN Server Unreachable"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowLanConfig((v) => !v)}
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  {showLanConfig ? "Hide Server IP" : "Configure Server IP"}
                </button>
              </div>

              {showLanConfig ? (
                <form onSubmit={handleSaveLanUrl} className="flex gap-2">
                  <input
                    aria-label="Shared backend API server URL"
                    value={lanInput}
                    onChange={(e) => setLanInput(e.target.value)}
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
                <div className="text-[11px] font-mono text-slate-500 truncate">
                  API: {lanUrl}
                </div>
              )}
            </div>
          </div>
        </div>
        {toastNode}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg bg-emerald-600 text-white grid place-items-center font-extrabold text-xs sm:text-sm shrink-0">
              {MART.shortCode}
            </div>
            <span className="font-bold text-sm sm:text-base text-slate-900 tracking-tight truncate">
              {billConfig?.name || MART.name}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
            <span className="font-semibold text-slate-800">{staff.name}</span>
            <span aria-hidden="true">·</span>
            <span>{staff.role}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{staff.id}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void syncFromLanServer()}
              aria-label="Sync stock from LAN server"
              title="Sync stock from LAN server"
              className="min-h-[38px] sm:min-h-[40px] min-w-[38px] sm:min-w-[40px] grid place-items-center rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition shrink-0"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setShowHeld(true)}
              aria-label={heldBills.length > 0 ? `Held bills (${heldBills.length})` : "Held bills"}
              className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold px-2.5 sm:px-3 py-1.5 sm:py-2 transition whitespace-nowrap shrink-0"
            >
              <PauseCircle className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
              <span>Held</span>
              {heldBills.length > 0 && (
                <span className="font-mono tabular-nums text-emerald-700 font-bold">
                  ({heldBills.length})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowEod(true)}
              aria-label="End of day report"
              className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold px-2.5 sm:px-3 py-1.5 sm:py-2 transition whitespace-nowrap shrink-0"
            >
              <ClipboardList className="h-4 w-4 text-slate-600 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">EOD</span>
              <span className="hidden sm:inline">EOD Report</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs sm:text-sm font-semibold px-2.5 sm:px-3 py-1.5 sm:py-2 transition whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Counter Workspace */}
      <main className="w-full max-w-7xl mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 items-start">
        <div className="lg:col-span-2 flex flex-col gap-3 sm:gap-4">
          <section
            aria-label="Barcode scanner and product search"
            className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4"
          >
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="barcode-scan-input"
                className="text-xs font-semibold text-slate-600"
              >
                Scan Barcode or Search Product
              </label>
              <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                LAN Server Synced · F1 to focus
              </span>
            </div>

            <form onSubmit={(e) => void handleScanSubmit(e)} className="relative">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                    <ScanBarcode className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <input
                    id="barcode-scan-input"
                    ref={scanRef}
                    value={scan}
                    onChange={(e) => setScan(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && scan) {
                        e.stopPropagation();
                        setScan("");
                      }
                    }}
                    placeholder="Scan barcode or type product name…"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-h-[42px] rounded-lg border-2 border-slate-200 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 outline-none pl-10 pr-3 py-2 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 transition"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 sm:px-5 py-2 transition whitespace-nowrap shrink-0"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setShowCatalog(true)}
                  aria-label="Open quick catalog"
                  title="Quick catalog"
                  className="min-h-[42px] min-w-[42px] grid place-items-center rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 text-slate-700 transition shrink-0"
                >
                  <LayoutGrid className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {scan.trim() && suggestions.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Matching products"
                  className="absolute z-20 left-0 right-0 top-full mt-1.5 bg-white rounded-lg border border-slate-200 shadow-xl overflow-hidden divide-y divide-slate-100"
                >
                  {suggestions.map((product) => (
                    <button
                      key={product.code}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        addProduct(product);
                        setScan("");
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-emerald-50 text-left transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {product.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {product.code} · {product.cat} · Stock {product.stock}
                        </div>
                      </div>
                      <div className="text-sm font-bold text-emerald-700 font-mono tabular-nums shrink-0">
                        {formatNpr(product.price)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </form>
          </section>

          <section
            aria-label="Current bill items"
            className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col"
          >
            <div className="px-3 sm:px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 whitespace-nowrap">
                <h2 className="font-bold text-slate-900">Current Bill</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {itemCount} item{itemCount !== 1 ? "s" : ""} · {cart.length} line
                  {cart.length !== 1 ? "s" : ""}
                </span>
              </div>

              {cart.length > 0 && (
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={handleHoldCurrentBill}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 px-2.5 sm:px-3 py-1.5 transition whitespace-nowrap"
                  >
                    <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hold Bill</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setDiscountInput("");
                      notify("Cart cleared");
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 px-2.5 sm:px-3 py-1.5 transition whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear All</span>
                  </button>
                </div>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-6 px-4 text-center">
                <div className="mx-auto h-9 w-9 rounded-lg bg-slate-100 text-slate-400 grid place-items-center mb-2">
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Cart is empty</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scan a barcode, search by name, or tap the catalog icon above.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[42vh] overflow-y-auto scrollbar-thin">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="text-left px-3 sm:px-4 py-2.5 font-semibold">Item</th>
                      <th className="hidden sm:table-cell text-right px-2 py-2.5 font-semibold">Rate</th>
                      <th className="text-center px-1.5 sm:px-2 py-2.5 font-semibold">Qty</th>
                      <th className="text-right px-2 sm:px-3 py-2.5 font-semibold">Total</th>
                      <th className="px-1.5 sm:px-2 py-2.5 w-9 sm:w-10">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cart.map((item) => (
                      <tr key={item.code} className="hover:bg-slate-50/70">
                        <td className="px-3 sm:px-4 py-2.5 min-w-0">
                          <div className="font-semibold text-slate-900 leading-tight">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500 font-mono mt-0.5">
                            <span className="sm:hidden">Rs. {formatNprPlain(item.price)} · </span>
                            <span className="hidden sm:inline">{item.code} · </span>
                            {item.unit}
                          </div>
                        </td>
                        <td className="hidden sm:table-cell px-2 py-2.5 text-right text-slate-600 font-mono tabular-nums whitespace-nowrap">
                          {formatNprPlain(item.price)}
                        </td>
                        <td className="px-1.5 sm:px-2 py-2.5 text-center">
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                setCart((prev) => updateItemQty(prev, item.code, -1))
                              }
                              aria-label={`Decrease quantity for ${item.name}`}
                              className="h-8 w-8 sm:h-9 sm:w-9 grid place-items-center text-slate-600 hover:bg-slate-100 transition"
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={item.qty}
                              aria-label={`Quantity for ${item.name}`}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (Number.isFinite(val) && val > 0) {
                                  setCart((prev) => setItemQty(prev, item.code, val));
                                }
                              }}
                              className="w-8 sm:w-11 h-8 sm:h-9 text-center text-sm font-bold font-mono tabular-nums text-slate-900 outline-none bg-transparent"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setCart((prev) => updateItemQty(prev, item.code, 1))
                              }
                              aria-label={`Increase quantity for ${item.name}`}
                              className="h-8 w-8 sm:h-9 sm:w-9 grid place-items-center text-slate-600 hover:bg-slate-100 transition"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                        <td className="px-2 sm:px-3 py-2.5 text-right font-bold font-mono text-slate-900 tabular-nums whitespace-nowrap">
                          {formatNprPlain(item.qty * item.price)}
                        </td>
                        <td className="px-1.5 sm:px-2 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setCart((prev) => removeCartItem(prev, item.code))}
                            aria-label={`Remove ${item.name}`}
                            className="h-8 w-8 sm:h-9 sm:w-9 grid place-items-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right: Bill Summary Rail */}
        <aside className="lg:sticky lg:top-[76px]">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex flex-col gap-3">
            <h2 className="font-bold text-slate-900">Bill Summary</h2>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-semibold font-mono tabular-nums text-slate-900">
                  {formatNpr(subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Items</span>
                <span className="font-semibold font-mono tabular-nums text-slate-900">
                  {itemCount}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount Applied</span>
                  <span className="font-semibold font-mono tabular-nums">
                    -{formatNpr(discount)}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="bill-discount-input"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Discount (Rs.)
              </label>
              <div className="flex gap-2">
                <input
                  id="bill-discount-input"
                  type="number"
                  min="0"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0"
                  className="flex-1 min-w-0 min-h-[40px] rounded-lg border-2 border-slate-200 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 outline-none px-3 py-1.5 text-sm font-semibold font-mono tabular-nums text-slate-900"
                />
                {[5, 10].map((percent) => (
                  <button
                    key={percent}
                    type="button"
                    onClick={() =>
                      setDiscountInput(String(Math.round((subtotal * percent) / 100)))
                    }
                    className="min-h-[40px] rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-3 text-xs font-semibold text-slate-700 tabular-nums transition whitespace-nowrap shrink-0"
                  >
                    {percent}%
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-dashed border-slate-200" />

            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold text-slate-700">Grand Total</span>
              <span className="text-2xl font-extrabold text-emerald-700 font-mono tabular-nums leading-none">
                {formatNpr(grandTotal)}
              </span>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-600 mb-1.5">Payment Method</p>
              <div
                className="grid grid-cols-2 gap-2"
                role="group"
                aria-label="Preferred payment method"
              >
                <button
                  type="button"
                  onClick={() => setPayment("Cash")}
                  aria-pressed={payment === "Cash"}
                  className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border-2 py-2 px-3 text-sm font-semibold transition whitespace-nowrap ${
                    payment === "Cash"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                  <span>Cash</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayment("QR")}
                  aria-pressed={payment === "QR"}
                  className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border-2 py-2 px-3 text-sm font-semibold transition whitespace-nowrap ${
                    payment === "QR"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>QR</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => setShowCheckout(true)}
              className="w-full min-h-[48px] rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold px-4 py-3 transition whitespace-nowrap"
            >
              Checkout &amp; Print · F2
            </button>

            <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1 font-mono">
              <span>F1 Scan</span>
              <span>F2 Checkout</span>
              <span>F4 EOD</span>
              <span>Esc Close</span>
            </div>
          </div>
        </aside>
      </main>

      {showCheckout && (
        <CheckoutModal
          total={grandTotal}
          payment={payment}
          setPayment={setPayment}
          onClose={() => setShowCheckout(false)}
          onConfirm={(t) => void handleConfirmCheckout(t)}
        />
      )}

      {previewBill && (
        <ReceiptModal
          bill={previewBill}
          billConfig={billConfig}
          onClose={() => setPreviewBill(null)}
        />
      )}

      {showEod && (
        <EodModal
          staff={staff}
          bills={bills}
          onClose={() => setShowEod(false)}
          onViewBill={(bill) => setPreviewBill(bill)}
        />
      )}

      {showHeld && (
        <HeldBillsModal
          heldBills={heldBills}
          onResume={handleResumeHeldBill}
          onDelete={handleDeleteHeldBill}
          onClose={() => setShowHeld(false)}
        />
      )}

      {showCatalog && (
        <CatalogModal
          products={inventory}
          itemCount={itemCount}
          onSelectProduct={addProduct}
          onClose={() => setShowCatalog(false)}
        />
      )}

      {toastNode}
      <PrintPortal node={printNode} />
    </div>
  );
}
