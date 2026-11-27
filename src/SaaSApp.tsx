import React, { useCallback, useEffect, useRef, useState } from "react";
import { signInWithPopup, signOut } from "firebase/auth";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  KeyRound,
  LogOut,
  MailCheck,
  Receipt as ReceiptIcon,
  ShieldCheck,
  Store,
  Upload,
  Wifi,
} from "lucide-react";
import { Receipt } from "./components/Receipt";
import { auth, googleAuthProvider } from "./lib/firebase";
import {
  api,
  getLanServerUrl,
  isSafeDisplayImageUrl,
  setAuthToken,
  setLanServerUrl,
  type SaasAdminOverviewResponse,
  type SaasShopDto,
  type SaasSubscriptionDto,
  type SaasUserDto,
} from "./utils/api";
import { formatNpr } from "./utils/posMath";

type AuthView = "login" | "register" | "verify";
type OwnerTab = "profile" | "billing" | "platform";

interface ToastState {
  msg: string;
  type: "ok" | "error";
}

export default function SaaSApp() {
  const [authView, setAuthView] = useState<AuthView>("login");
  const [user, setUser] = useState<SaasUserDto | null>(null);
  const [shop, setShop] = useState<SaasShopDto | null>(null);
  const [subscription, setSubscription] = useState<SaasSubscriptionDto | null>(null);
  const [activeTab, setActiveTab] = useState<OwnerTab>("profile");
  const [submitting, setSubmitting] = useState(false);

  // Auth form fields
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [verifyTokenInput, setVerifyTokenInput] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authError, setAuthError] = useState("");

  // Shop profile & branded bill fields
  const [shopName, setShopName] = useState("");
  const [shopAddress, setShopAddress] = useState("");
  const [shopPhone, setShopPhone] = useState("");
  const [shopCrNumber, setShopCrNumber] = useState("");
  const [shopLogoUrl, setShopLogoUrl] = useState("");
  const [shopBillFooter, setShopBillFooter] = useState(
    "Thank you for shopping! Goods once sold will not be taken back."
  );

  // Licensing & payment fields
  const [activationKeyInput, setActivationKeyInput] = useState("");
  const [selectedPlan, setSelectedPlan] = useState<"monthly" | "yearly">("monthly");
  const [selectedProvider, setSelectedProvider] = useState<"esewa" | "khalti" | "stripe">(
    "esewa"
  );
  const [gateways, setGateways] = useState<
    Array<{ provider: string; configured: boolean; label: string }>
  >([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  // Central SaaS Admin state
  const [overview, setOverview] = useState<SaasAdminOverviewResponse | null>(null);
  const [genCount, setGenCount] = useState(1);
  const [genDays, setGenDays] = useState(30);
  const [genShopId, setGenShopId] = useState<string>("");

  // Backend API connection state
  const [apiUrl, setApiUrl] = useState<string>(() => getLanServerUrl());
  const [apiInput, setApiInput] = useState<string>(() => getLanServerUrl());
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const notify = useCallback((msg: string, type: "ok" | "error" = "ok") => {
    setToast({ msg, type });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const syncShopForm = useCallback((nextShop: SaasShopDto | null) => {
    if (!nextShop) return;
    setShopName(nextShop.name);
    setShopAddress(nextShop.address);
    setShopPhone(nextShop.phone);
    setShopCrNumber(nextShop.crNumber);
    setShopLogoUrl(nextShop.logoUrl);
    setShopBillFooter(nextShop.billFooter);
  }, []);

  const loadPlatformOverview = useCallback(async () => {
    try {
      const data = await api.saasAdminOverview();
      setOverview(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load platform metrics", "error");
    }
  }, [notify]);

  const refreshSaasConfig = useCallback(() => {
    api
      .saasConfig()
      .then((cfg) => {
        setGateways(cfg.gateways);
        setSmtpConfigured(cfg.smtpConfigured);
        setApiConnected(true);
      })
      .catch(() => {
        setApiConnected(false);
      });
  }, []);

  const handleSaveApiUrl = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = setLanServerUrl(apiInput);
      setApiUrl(next);
      setApiInput(next);
      setShowApiConfig(false);
      refreshSaasConfig();
      notify(`Connected to backend API ${next}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Invalid API URL", "error");
    }
  };

  useEffect(() => {
    refreshSaasConfig();

    const params = new URLSearchParams(window.location.search);
    const verifyParam = params.get("verify");
    if (verifyParam) {
      setVerifyTokenInput(verifyParam);
      setAuthView("verify");
      api
        .saasVerifyEmail(verifyParam)
        .then((res) => {
          setUser(res.user);
          setShop(res.shop);
          setSubscription(res.subscription);
          syncShopForm(res.shop);
          notify("Email verified! Complete your shop profile.");
        })
        .catch((err) => {
          setAuthError(err instanceof Error ? err.message : "Verification failed");
        });
    }

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [notify, syncShopForm]);

  useEffect(() => {
    if (user?.role === "platform_admin" && activeTab === "platform") {
      void loadPlatformOverview();
    }
  }, [user, activeTab, loadPlatformOverview]);

  const handleGoogleSignIn = async () => {
    setAuthError("");
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await api.saasFirebaseSession(idToken);
      setUser(res.user);
      setShop(res.shop);
      setSubscription(res.subscription);
      syncShopForm(res.shop);
      if (res.user.role === "platform_admin" && !res.shop) {
        setActiveTab("platform");
      }
      notify(`Signed in as ${res.user.name}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Google Sign-In failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthNotice("");
    setSubmitting(true);
    try {
      const res = await api.saasRegister({
        name: regName,
        email: regEmail,
        phone: regPhone,
        password: regPassword,
      });
      setAuthNotice(res.message);
      setAuthView("verify");
      setRegPassword("");
      notify("Registration submitted");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      const res = await api.saasVerifyEmail(verifyTokenInput);
      setUser(res.user);
      setShop(res.shop);
      setSubscription(res.subscription);
      syncShopForm(res.shop);
      notify("Email verified!");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Token verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      const res = await api.saasLogin({
        email: loginEmail,
        password: loginPassword,
      });
      setUser(res.user);
      setShop(res.shop);
      setSubscription(res.subscription);
      syncShopForm(res.shop);
      setLoginPassword("");
      if (res.user.role === "platform_admin" && !res.shop) {
        setActiveTab("platform");
      }
      notify(`Welcome back, ${res.user.name}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      notify("Please upload a PNG, JPEG, or WebP logo file.", "error");
      return;
    }
    if (file.size > 450 * 1024) {
      notify("Logo file must be smaller than 450 KB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setShopLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveShopProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (!shop) {
        const res = await api.saasSetupShop({
          name: shopName,
          address: shopAddress,
          phone: shopPhone,
          crNumber: shopCrNumber,
          logoUrl: shopLogoUrl,
          billFooter: shopBillFooter,
        });
        setShop(res.shop);
        setSubscription(res.subscription);
        notify(`Shop "${res.shop.name}" created with 30-day free trial!`);
      } else {
        const res = await api.saasUpdateShopProfile({
          name: shopName,
          address: shopAddress,
          phone: shopPhone,
          crNumber: shopCrNumber,
          logoUrl: shopLogoUrl,
          billFooter: shopBillFooter,
        });
        setShop(res.shop);
        notify("Shop profile & branded bill settings updated");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save shop profile", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeemKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.saasRedeemKey(activationKeyInput);
      setSubscription(res.subscription);
      setActivationKeyInput("");
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Invalid activation key", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitiateCheckout = async () => {
    setSubmitting(true);
    try {
      const res = await api.saasCheckout({
        provider: selectedProvider,
        plan: selectedPlan,
      });
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Checkout failed", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.saasGenerateKeys({
        count: genCount,
        durationDays: genDays,
        shopId: genShopId ? Number(genShopId) : null,
      });
      notify(`Generated ${res.keys.length} activation key(s)`);
      await loadPlatformOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not generate keys", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleShopSubscriptionAction = async (
    shopId: number,
    action: "activate" | "extend_trial" | "suspend",
    days?: number
  ) => {
    try {
      await api.saasUpdateShopSubscription(shopId, { action, days });
      notify("Shop subscription updated");
      await loadPlatformOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Action failed", "error");
    }
  };

  const handleVerifyPendingUser = async (userId: number) => {
    try {
      await api.saasVerifyUserEmail(userId);
      notify("Owner email verified");
      await loadPlatformOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not verify user", "error");
    }
  };

  const handleLogout = async () => {
    setAuthToken(null);
    setUser(null);
    setShop(null);
    setSubscription(null);
    setOverview(null);
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed into Firebase
    }
  };

  const previewBill = {
    billNo: "INV-20261127-0001",
    date: new Date().toISOString(),
    staffId: "STF-001",
    staffName: "Counter 1",
    subtotal: 240,
    discount: 0,
    total: 240,
    payment: "Cash" as const,
    tendered: 500,
    change: 260,
    items: [
      { code: "8901234500011", name: "Wai Wai Noodles 75g", price: 25, unit: "pkt", qty: 4 },
      { code: "8901234500028", name: "Tokla Gold Tea 500g", price: 140, unit: "pkt", qty: 1 },
    ],
  };

  const previewConfig = {
    shopId: shop?.id ?? 0,
    shopCode: shop?.shopCode ?? "NEW",
    name: shopName || "Your Mart Name",
    address: shopAddress || "Pokhara, Nepal",
    phone: shopPhone || "061-555000",
    crNumber: shopCrNumber || "609812345",
    logoUrl: isSafeDisplayImageUrl(shopLogoUrl) ? shopLogoUrl : "",
    billFooter: shopBillFooter,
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

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md space-y-4">
          <div className="text-center">
            <div className="inline-grid h-12 w-12 place-items-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white shadow-lg mb-3">
              MP
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Mart POS SaaS Portal
            </h1>
            <p className="text-slate-300 text-sm mt-1">
              Owner Onboarding, Shop Licensing &amp; Central Platform
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl p-6 space-y-5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 rounded-lg border-2 border-slate-200 hover:border-emerald-600 hover:bg-emerald-50/60 font-semibold text-slate-900 px-4 py-2.5 transition"
            >
              <BadgeCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Continue with Google Account</span>
            </button>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="flex-1 h-px bg-slate-200" />
              <span>or email onboarding</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-lg">
              {(
                [
                  { id: "login", label: "Sign In" },
                  { id: "register", label: "Register" },
                  { id: "verify", label: "Verify Email" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAuthView(tab.id);
                    setAuthError("");
                  }}
                  className={`min-h-[34px] rounded-md text-xs font-semibold transition ${
                    authView === tab.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {authNotice && (
              <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {authNotice}
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {authError}
              </div>
            )}

            {authView === "login" && (
              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label
                    htmlFor="saas-login-email"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Owner Email
                  </label>
                  <input
                    id="saas-login-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="owner@mart.com"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="saas-login-password"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Password
                  </label>
                  <input
                    id="saas-login-password"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 text-sm transition"
                >
                  <span>Sign In to Owner Portal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            )}

            {authView === "register" && (
              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label
                    htmlFor="saas-reg-name"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="saas-reg-name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Suman Adhikari"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="saas-reg-email"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Email Address
                    </label>
                    <input
                      id="saas-reg-email"
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="owner@mart.com"
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="saas-reg-phone"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Phone Number
                    </label>
                    <input
                      id="saas-reg-phone"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="9846000000"
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="saas-reg-password"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Password (min 6 chars)
                  </label>
                  <input
                    id="saas-reg-password"
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 text-sm transition"
                >
                  <span>Register &amp; Send Verification</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                {!smtpConfigured && (
                  <p className="text-[11px] text-slate-500">
                    Tip: Configure SMTP credentials in Settings -&gt; Secrets for automated emails, or use Google Sign-In for instant verified access.
                  </p>
                )}
              </form>
            )}

            {authView === "verify" && (
              <form onSubmit={handleVerifyToken} className="space-y-3">
                <div>
                  <label
                    htmlFor="saas-verify-token"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Email Verification Token
                  </label>
                  <input
                    id="saas-verify-token"
                    required
                    value={verifyTokenInput}
                    onChange={(e) => setVerifyTokenInput(e.target.value)}
                    placeholder="Paste verification token from email"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 text-sm transition"
                >
                  <MailCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Verify &amp; Activate Account</span>
                </button>
              </form>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-500">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <Wifi
                    className={`h-3.5 w-3.5 ${
                      apiConnected ? "text-emerald-600" : "text-rose-600"
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {apiConnected === null
                      ? "Checking backend…"
                      : apiConnected
                      ? "Shared Backend Connected"
                      : "Backend Unreachable"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowApiConfig((v) => !v)}
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  {showApiConfig ? "Hide API URL" : "Configure API URL"}
                </button>
              </div>
              {showApiConfig ? (
                <form onSubmit={handleSaveApiUrl} className="flex gap-2">
                  <input
                    aria-label="Shared backend API URL"
                    value={apiInput}
                    onChange={(e) => setApiInput(e.target.value)}
                    placeholder="http://localhost:4000"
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
                  API: {apiUrl}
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
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white grid place-items-center font-extrabold text-sm shrink-0">
              MP
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 truncate">Mart POS SaaS Portal</div>
              <div className="text-xs text-slate-500 truncate">
                {user.name} · {user.email}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {shop && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(shop.shopCode);
                  notify(`Copied Shop Code ${shop.shopCode}`);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-mono font-semibold px-3"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Shop Code: {shop.shopCode}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-xs font-semibold text-slate-700 px-3"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 space-y-6">
        {/* Status Banner */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center shrink-0">
              <Store className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="font-bold text-slate-900">
                {shop ? `${shop.name} (${shop.shopCode})` : "Complete Your Shop Onboarding"}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {subscription
                  ? `${subscription.planName} · ${subscription.accessReason}`
                  : "Enter your shop details below to activate your automatic 30-day free trial."}
              </div>
            </div>
          </div>

          {subscription && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold font-mono ${
                subscription.isAllowed
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-rose-50 text-rose-700 border border-rose-200"
              }`}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {subscription.effectiveStatus.toUpperCase()} · {subscription.daysRemaining}d left
              </span>
            </span>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
              activeTab === "profile"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>Shop Profile &amp; Bill Branding</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("billing")}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
              activeTab === "billing"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            <span>Trial, Activation Key &amp; Payments</span>
          </button>

          {user.role === "platform_admin" && (
            <button
              type="button"
              onClick={() => setActiveTab("platform")}
              className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-4 text-sm font-semibold transition ${
                activeTab === "platform"
                  ? "bg-emerald-600 text-white"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Central SaaS Admin</span>
            </button>
          )}
        </div>

        {/* TAB 1: Shop Profile & Branded Bill Setup */}
        {activeTab === "profile" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveShopProfile}
              className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-4"
            >
              <h2 className="font-bold text-slate-900">
                {shop ? "Update Shop Profile & Bill Header" : "Setup Shop & Start 30-Day Trial"}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="shop-name"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Shop / Mart Name
                  </label>
                  <input
                    id="shop-name"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Himalayan Fresh Mart"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="shop-cr"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    PAN / VAT / CR Number
                  </label>
                  <input
                    id="shop-cr"
                    required
                    value={shopCrNumber}
                    onChange={(e) => setShopCrNumber(e.target.value)}
                    placeholder="PAN-609812345"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="shop-address"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Shop Address
                  </label>
                  <input
                    id="shop-address"
                    required
                    value={shopAddress}
                    onChange={(e) => setShopAddress(e.target.value)}
                    placeholder="New Road, Pokhara"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="shop-phone"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Shop Contact Phone
                  </label>
                  <input
                    id="shop-phone"
                    required
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    placeholder="061-543210"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-600">
                  Shop Logo (Printed on Thermal Bills)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="min-h-[38px] inline-flex items-center gap-2 rounded-lg border border-slate-200 hover:bg-slate-50 px-3 text-xs font-semibold text-slate-700 cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload PNG / JPG Logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                  {shopLogoUrl && (
                    <button
                      type="button"
                      onClick={() => setShopLogoUrl("")}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
                <input
                  aria-label="Shop Logo URL"
                  value={shopLogoUrl}
                  onChange={(e) => setShopLogoUrl(e.target.value)}
                  placeholder="Or paste https://... image URL"
                  className="w-full min-h-[38px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-xs font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="shop-footer"
                  className="block text-xs font-semibold text-slate-600 mb-1"
                >
                  Thermal Receipt Footer Note
                </label>
                <input
                  id="shop-footer"
                  value={shopBillFooter}
                  onChange={(e) => setShopBillFooter(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-5 text-sm transition"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{shop ? "Save Branded Bill Profile" : "Create Shop & Start 30-Day Trial"}</span>
                </button>
                {shop && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(shop.shopCode);
                      notify(`Copied ${shop.shopCode} for POS & Admin apps`);
                    }}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 font-semibold px-4 text-sm"
                  >
                    <Copy className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    <span className="font-mono">{shop.shopCode}</span>
                  </button>
                )}
              </div>
            </form>

            {/* Live Thermal Bill Preview */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ReceiptIcon className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Live 80mm Thermal Receipt Preview</span>
              </div>
              <div className="bg-slate-100 rounded-lg p-4 overflow-x-auto border border-slate-200">
                <Receipt bill={previewBill} billConfig={previewConfig} />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Subscription, Activation Key & Online Payments */}
        {activeTab === "billing" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Redeem Activation Key</span>
              </div>
              <p className="text-xs text-slate-500">
                Enter an Activation Key issued for your mart to unlock or extend your POS license immediately.
              </p>
              <form onSubmit={handleRedeemKey} className="flex flex-col sm:flex-row gap-2">
                <input
                  required
                  value={activationKeyInput}
                  onChange={(e) => setActivationKeyInput(e.target.value)}
                  placeholder="SGM-XXXX-XXXX-XXXX"
                  className="flex-1 min-h-[42px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono uppercase"
                />
                <button
                  type="submit"
                  disabled={submitting || !shop}
                  className="min-h-[42px] rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold px-4 whitespace-nowrap"
                >
                  Activate Key
                </button>
              </form>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <CreditCard className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Renew Subscription Online</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPlan("monthly")}
                  className={`rounded-lg border-2 p-3 text-left transition ${
                    selectedPlan === "monthly"
                      ? "border-emerald-600 bg-emerald-50"
                      : "border-slate-200"
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-600">Monthly Pro (30d)</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">Rs. 1,499</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlan("yearly")}
                  className={`rounded-lg border-2 p-3 text-left transition ${
                    selectedPlan === "yearly"
                      ? "border-emerald-600 bg-emerald-50"
                      : "border-slate-200"
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-600">Yearly Pro (365d)</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">Rs. 14,990</div>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(["esewa", "khalti", "stripe"] as const).map((provider) => {
                  const cfg = gateways.find((g) => g.provider === provider);
                  return (
                    <button
                      key={provider}
                      type="button"
                      onClick={() => setSelectedProvider(provider)}
                      className={`min-h-[40px] rounded-lg border text-xs font-semibold capitalize px-2 transition ${
                        selectedProvider === provider
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 text-slate-700"
                      }`}
                    >
                      {provider} {cfg?.configured ? "✓" : ""}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={submitting || !shop}
                onClick={() => void handleInitiateCheckout()}
                className="w-full min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold px-4"
              >
                Create {selectedProvider.toUpperCase()} Checkout Reference
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: Central SaaS Admin Dashboard */}
        {activeTab === "platform" && user.role === "platform_admin" && (
          <div className="space-y-6">
            {overview && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500">Registered Shops</div>
                    <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                      {overview.metrics.totalShops}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500">Active Free Trials</div>
                    <div className="text-2xl font-extrabold font-mono text-emerald-700 mt-1">
                      {overview.metrics.trialingCount}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500">Paid Active</div>
                    <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
                      {overview.metrics.activeCount}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500">Expired / Suspended</div>
                    <div className="text-2xl font-extrabold font-mono text-rose-600 mt-1">
                      {overview.metrics.expiredCount + overview.metrics.suspendedCount}
                    </div>
                  </div>
                  <div className="col-span-2 lg:col-span-1 bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500">SaaS Revenue</div>
                    <div className="text-xl font-extrabold font-mono text-slate-900 mt-1">
                      {formatNpr(overview.metrics.totalRevenueNpr)}
                    </div>
                  </div>
                </div>

                {/* Generate Activation Keys */}
                <form
                  onSubmit={handleGenerateKeys}
                  className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
                >
                  <h2 className="font-bold text-slate-900">Generate Shop Activation Keys</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Quantity
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={genCount}
                        onChange={(e) => setGenCount(Number(e.target.value))}
                        className="w-full min-h-[38px] rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Duration (Days)
                      </label>
                      <select
                        value={genDays}
                        onChange={(e) => setGenDays(Number(e.target.value))}
                        className="w-full min-h-[38px] rounded-lg border border-slate-200 px-3 text-sm bg-white"
                      >
                        <option value={30}>30 Days (Monthly)</option>
                        <option value={90}>90 Days (Quarterly)</option>
                        <option value={365}>365 Days (Yearly)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Assign to Shop (Optional)
                      </label>
                      <select
                        value={genShopId}
                        onChange={(e) => setGenShopId(e.target.value)}
                        className="w-full min-h-[38px] rounded-lg border border-slate-200 px-3 text-sm bg-white"
                      >
                        <option value="">Any Shop</option>
                        {overview.shops.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.shopCode} · {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4"
                      >
                        Generate Keys
                      </button>
                    </div>
                  </div>

                  {overview.activationKeys.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {overview.activationKeys.slice(0, 9).map((k) => (
                        <div
                          key={k.id}
                          className="rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900 truncate">
                              {k.keyCode}
                            </div>
                            <div className="text-slate-500">
                              {k.durationDays}d · {k.status}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(k.keyCode).catch(() => {});
                              notify(`Copied ${k.keyCode}`);
                            }}
                            aria-label={`Copy ${k.keyCode}`}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </form>

                {/* Registered Marts Table */}
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="font-bold text-slate-900">Registered Marts &amp; Subscriptions</h2>
                    <span className="text-xs text-slate-500 font-mono">
                      {overview.shops.length} tenants
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-semibold">Shop</th>
                          <th className="text-left px-4 py-2.5 font-semibold">Owner</th>
                          <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                          <th className="text-left px-4 py-2.5 font-semibold">Expires</th>
                          <th className="text-right px-4 py-2.5 font-semibold">License Controls</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {overview.shops.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{s.name}</div>
                              <div className="text-xs text-slate-500 font-mono">
                                {s.shopCode} · {s.crNumber}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-slate-900">{s.ownerName}</div>
                              <div className="text-xs text-slate-500">{s.ownerEmail}</div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-xs font-semibold font-mono ${
                                  s.subscription.isAllowed
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-rose-50 text-rose-700"
                                }`}
                              >
                                {s.subscription.effectiveStatus} ({s.subscription.daysRemaining}d)
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs font-mono text-slate-600">
                              {s.subscription.expiresAt.slice(0, 10)}
                            </td>
                            <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleShopSubscriptionAction(s.id, "activate", 30)}
                                className="rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold px-2.5 py-1"
                              >
                                +30d Paid
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleShopSubscriptionAction(s.id, "extend_trial", 15)
                                }
                                className="rounded border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold px-2.5 py-1"
                              >
                                +15d Trial
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleShopSubscriptionAction(s.id, "suspend")}
                                className="rounded border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold px-2.5 py-1"
                              >
                                Suspend
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Pending Email Verifications */}
                {overview.pendingUsers.length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                    <h2 className="font-bold text-slate-900">Pending Owner Verifications</h2>
                    <div className="divide-y divide-slate-100">
                      {overview.pendingUsers.map((pu) => (
                        <div
                          key={pu.id}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <div>
                            <span className="font-semibold text-slate-900">{pu.name}</span>{" "}
                            <span className="text-slate-500">
                              ({pu.email} · {pu.phone})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleVerifyPendingUser(pu.id)}
                            className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 py-1.5"
                          >
                            Verify Email
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>
      {toastNode}
    </div>
  );
}
