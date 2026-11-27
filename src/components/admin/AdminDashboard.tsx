import React, { useEffect, useState } from "react";
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Package,
  RotateCcw,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { MART } from "../../data/martData";
import type {
  AdminSection,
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
} from "../../types/pos";
import type { BackupStatusResponse, LanInfoResponse } from "../../utils/api";
import { PrintPortal } from "../Receipt";
import {
  BarcodeLabelSheet,
  BarcodePrintModal,
  type BarcodePrintConfig,
} from "./BarcodePrintModal";
import { ExpensesSection } from "./ExpensesSection";
import { InventorySection } from "./InventorySection";
import { OverviewSection } from "./OverviewSection";
import { PurchasesSection } from "./PurchasesSection";
import { ReturnsSection } from "./ReturnsSection";
import { VendorsSection } from "./VendorsSection";

interface AdminDashboardProps {
  admin: AdminUser;
  inventory: InventoryProduct[];
  bills: Bill[];
  vendors: Vendor[];
  purchases: PurchaseRecord[];
  salesReturns: SalesReturnRecord[];
  purchaseReturns: PurchaseReturnRecord[];
  vendorPayments: VendorPaymentRecord[];
  expenses: ExpenseRecord[];
  onAddProduct: (product: InventoryProduct) => void;
  onAdjustStock: (code: string, nextStock: number) => void;
  onCreatePurchase: (params: {
    billNo: string;
    vendorId: string;
    items: PurchaseItem[];
    paidAmount: number;
    paymentStatus: PurchasePaymentStatus;
    date: string;
  }) => void;
  onCreateSalesReturn: (params: {
    originalBillNo: string;
    productCode: string;
    qty: number;
    unitPrice: number;
    returnType: SalesReturnType;
    reason: string;
  }) => void;
  onCreatePurchaseReturn: (params: {
    vendorId: string;
    purchaseBillNo: string;
    productCode: string;
    qty: number;
    unitCost: number;
    reason: string;
  }) => void;
  onRecordVendorPayment: (params: {
    vendorId: string;
    amount: number;
    mode: KhataPaymentMode;
    reference: string;
  }) => void;
  onAddVendor: (
    vendor: Omit<Vendor, "id" | "totalPurchased" | "totalPaid" | "lastPaymentDate">
  ) => void;
  onAddExpense: (params: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMode: "Cash" | "QR / Bank";
  }) => void;
  onDeleteExpense: (id: string) => void;
  lanInfo?: LanInfoResponse | null;
  backupStatus?: BackupStatusResponse | null;
  onExportReport?: (type: "sales" | "stock" | "expenses" | "vendors") => Promise<void>;
  onRunBackup?: () => Promise<void>;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "overview", label: "Dashboard Home", icon: LayoutDashboard },
  { id: "inventory", label: "Inventory & Barcodes", icon: Package },
  { id: "purchases", label: "Purchases", icon: ShoppingBag },
  { id: "returns", label: "Returns", icon: RotateCcw },
  { id: "vendors", label: "Vendor Khata", icon: Users },
  { id: "expenses", label: "Expenses", icon: Wallet },
];

export function AdminDashboard({
  admin,
  inventory,
  bills,
  vendors,
  purchases,
  salesReturns,
  purchaseReturns,
  vendorPayments,
  expenses,
  onAddProduct,
  onAdjustStock,
  onCreatePurchase,
  onCreateSalesReturn,
  onCreatePurchaseReturn,
  onRecordVendorPayment,
  onAddVendor,
  onAddExpense,
  onDeleteExpense,
  lanInfo,
  backupStatus,
  onExportReport,
  onRunBackup,
  onLogout,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [printProduct, setPrintProduct] = useState<InventoryProduct | null>(null);
  const [barcodeConfig, setBarcodeConfig] = useState<BarcodePrintConfig | null>(null);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];

  const handleSelectSection = (next: AdminSection) => {
    setSection(next);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      <div className="px-4 h-16 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white grid place-items-center font-extrabold text-sm shrink-0">
            {MART.shortCode}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm text-white truncate">{MART.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{MART.city} · Admin</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden h-8 w-8 grid place-items-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Admin sections" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSection(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`w-full min-h-[42px] flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition text-left ${
                isActive
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-1.5 shrink-0">
        <a
          href="/"
          className="w-full min-h-[40px] flex items-center gap-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-2 text-xs font-semibold transition"
        >
          <Network className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>LAN App Launcher</span>
        </a>
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[40px] flex items-center gap-2.5 rounded-lg text-slate-300 hover:bg-rose-950/70 hover:text-rose-200 px-3 py-2 text-xs font-semibold transition"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full shadow-2xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-9 w-9 grid place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Admin Panel
              </div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
              <span className="font-semibold text-slate-800">{admin.name}</span>
              <span aria-hidden="true">·</span>
              <span>{admin.role}</span>
            </div>
            <a
              href="/"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 text-slate-700 text-xs font-semibold px-3 py-1.5 transition whitespace-nowrap"
            >
              <Network className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span className="hidden sm:inline">LAN Apps</span>
            </a>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs font-semibold px-2.5 sm:px-3 py-1.5 transition whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 max-w-7xl w-full mx-auto">
          {section === "overview" && (
            <OverviewSection
              inventory={inventory}
              bills={bills}
              vendors={vendors}
              expenses={expenses}
              onNavigate={setSection}
              onPrintBarcode={(product) => setPrintProduct(product)}
              lanInfo={lanInfo}
              backupStatus={backupStatus}
              onExportReport={onExportReport}
              onRunBackup={onRunBackup}
            />
          )}

          {section === "inventory" && (
            <InventorySection
              inventory={inventory}
              vendors={vendors}
              onAddProduct={onAddProduct}
              onAdjustStock={onAdjustStock}
              onPrintBarcode={(product) => setPrintProduct(product)}
            />
          )}

          {section === "purchases" && (
            <PurchasesSection
              inventory={inventory}
              vendors={vendors}
              purchases={purchases}
              onCreatePurchase={onCreatePurchase}
            />
          )}

          {section === "returns" && (
            <ReturnsSection
              inventory={inventory}
              bills={bills}
              vendors={vendors}
              salesReturns={salesReturns}
              purchaseReturns={purchaseReturns}
              onCreateSalesReturn={onCreateSalesReturn}
              onCreatePurchaseReturn={onCreatePurchaseReturn}
            />
          )}

          {section === "vendors" && (
            <VendorsSection
              vendors={vendors}
              vendorPayments={vendorPayments}
              onRecordPayment={onRecordVendorPayment}
              onAddVendor={onAddVendor}
            />
          )}

          {section === "expenses" && (
            <ExpensesSection
              expenses={expenses}
              onAddExpense={onAddExpense}
              onDeleteExpense={onDeleteExpense}
            />
          )}
        </main>
      </div>

      {printProduct && (
        <BarcodePrintModal
          product={printProduct}
          onConfigChange={setBarcodeConfig}
          onClose={() => {
            setPrintProduct(null);
            setBarcodeConfig(null);
          }}
        />
      )}

      <PrintPortal
        node={barcodeConfig ? <BarcodeLabelSheet config={barcodeConfig} /> : null}
      />
    </div>
  );
}
