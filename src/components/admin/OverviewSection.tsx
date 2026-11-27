import React, { useState } from "react";
import {
  AlertTriangle,
  Barcode,
  Download,
  HardDriveDownload,
  Network,
  Package,
  ReceiptText,
  Store,
  Wallet,
} from "lucide-react";
import type { AdminSection, Bill, ExpenseRecord, InventoryProduct, Vendor } from "../../types/pos";
import { computeDashboardOverview } from "../../utils/adminLogic";
import type { BackupStatusResponse, LanInfoResponse } from "../../utils/api";
import { formatNpr, formatNprPlain, formatTime } from "../../utils/posMath";

interface OverviewSectionProps {
  inventory: InventoryProduct[];
  bills: Bill[];
  vendors: Vendor[];
  expenses: ExpenseRecord[];
  onNavigate: (section: AdminSection) => void;
  onPrintBarcode: (product: InventoryProduct) => void;
  lanInfo?: LanInfoResponse | null;
  backupStatus?: BackupStatusResponse | null;
  onExportReport?: (type: "sales" | "stock" | "expenses" | "vendors") => Promise<void>;
  onRunBackup?: () => Promise<void>;
}

export function OverviewSection({
  inventory,
  bills,
  vendors,
  expenses,
  onNavigate,
  onPrintBarcode,
  lanInfo,
  backupStatus,
  onExportReport,
  onRunBackup,
}: OverviewSectionProps) {
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [busyBackup, setBusyBackup] = useState(false);

  const overview = computeDashboardOverview({ inventory, bills, vendors, expenses });
  const recentBills = bills.slice(0, 6);

  const handleExport = async (type: "sales" | "stock" | "expenses" | "vendors") => {
    if (!onExportReport) return;
    setBusyExport(type);
    try {
      await onExportReport(type);
    } finally {
      setBusyExport(null);
    }
  };

  const handleBackup = async () => {
    if (!onRunBackup) return;
    setBusyBackup(true);
    try {
      await onRunBackup();
    } finally {
      setBusyBackup(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Today&apos;s Sales Live</span>
            <ReceiptText className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {formatNpr(overview.todaySalesTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {overview.todaySalesCount} bill{overview.todaySalesCount !== 1 ? "s" : ""} · Cash{" "}
            {formatNprPlain(overview.todayCashTotal)} · QR {formatNprPlain(overview.todayQrTotal)}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Active Stock</span>
            <Package className="h-4 w-4 text-slate-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {overview.totalStockUnits.toLocaleString("en-IN")} units
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {overview.totalSkus} SKUs ·{" "}
            <span
              className={
                overview.lowStockCount + overview.outOfStockCount > 0
                  ? "text-amber-700 font-semibold"
                  : ""
              }
            >
              {overview.lowStockCount + overview.outOfStockCount} need restock
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Vendors</span>
            <Store className="h-4 w-4 text-slate-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {overview.totalVendors} suppliers
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            Khata payable{" "}
            <span className="font-semibold text-rose-700">
              {formatNpr(overview.totalPendingPayable)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Today&apos;s Expenses</span>
            <Wallet className="h-4 w-4 text-slate-600" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {formatNpr(overview.todayExpensesTotal)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {overview.todayExpensesCount} operational entr
            {overview.todayExpensesCount === 1 ? "y" : "ies"} today
          </div>
        </div>
      </div>

      {/* Operational Splits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Low Stock Alerts */}
        <section
          aria-label="Low stock alerts"
          className="bg-white rounded-xl border border-slate-200 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
              <h2 className="font-bold text-slate-900 text-sm">Low Stock Alerts</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("purchases")}
              className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
            >
              Record Purchase
            </button>
          </div>

          {overview.lowStockItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              All items are stocked above their reorder levels.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2 font-semibold">Item</th>
                    <th className="text-right px-3 py-2 font-semibold">Stock</th>
                    <th className="text-right px-4 py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.lowStockItems.slice(0, 6).map((item) => (
                    <tr key={item.code} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500">
                          {item.supplierName} · Reorder at {item.reorderLevel}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <span
                          className={`font-bold ${
                            item.stock <= 0 ? "text-rose-700" : "text-amber-700"
                          }`}
                        >
                          {item.stock} {item.unit}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onPrintBarcode(item)}
                          aria-label={`Print barcode for ${item.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition whitespace-nowrap"
                        >
                          <Barcode className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Label</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Live Counter Sales */}
        <section
          aria-label="Recent POS counter sales"
          className="bg-white rounded-xl border border-slate-200 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 text-sm">Live Counter Sales</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              Inventory cost value {formatNpr(overview.inventoryCostValue)}
            </span>
          </div>

          {recentBills.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No POS bills recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2 font-semibold">Bill No</th>
                    <th className="text-left px-3 py-2 font-semibold">Cashier</th>
                    <th className="text-left px-3 py-2 font-semibold">Mode</th>
                    <th className="text-right px-4 py-2 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentBills.map((bill) => (
                    <tr key={bill.billNo} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {bill.billNo}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {formatTime(bill.date)} ·{" "}
                          {bill.items.reduce((sum, i) => sum + i.qty, 0)} items
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{bill.staffName}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`text-xs font-semibold ${
                            bill.payment === "Cash" ? "text-emerald-700" : "text-indigo-700"
                          }`}
                        >
                          {bill.payment}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold font-mono tabular-nums text-slate-900">
                        {formatNprPlain(bill.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* LAN Terminals, Excel Export & Database Backup */}
      {(lanInfo || onExportReport || onRunBackup) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {lanInfo && (
            <section
              aria-label="LAN server network details"
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Network className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <h2 className="font-bold text-slate-900 text-sm">
                    LAN / Wi-Fi Counter Access
                  </h2>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {lanInfo.host}:{lanInfo.port}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Open this URL on cashier computers connected via LAN cable or Wi-Fi:
              </p>
              <div className="space-y-1.5">
                {lanInfo.posUrls.map((url) => (
                  <div
                    key={url}
                    className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-800 break-all"
                  >
                    {url}
                  </div>
                ))}
              </div>
            </section>
          )}

          {(onExportReport || onRunBackup) && (
            <section
              aria-label="Excel reports and backups"
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Download className="h-4 w-4 text-slate-700 shrink-0" aria-hidden="true" />
                  <h2 className="font-bold text-slate-900 text-sm">
                    Excel Reports (.xlsx) &amp; Backup
                  </h2>
                </div>
                {backupStatus && (
                  <span className="text-xs font-mono text-slate-500">
                    Cloud Sync: {backupStatus.cloudSyncEnabled ? "Enabled" : "Local Only"}
                  </span>
                )}
              </div>

              {onExportReport && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: "sales", label: "Sales" },
                      { id: "stock", label: "Stock" },
                      { id: "expenses", label: "Expenses" },
                      { id: "vendors", label: "Khata" },
                    ] as const
                  ).map((rep) => (
                    <button
                      key={rep.id}
                      type="button"
                      disabled={busyExport !== null}
                      onClick={() => handleExport(rep.id)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-2.5 text-xs font-semibold text-slate-700 transition whitespace-nowrap disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{busyExport === rep.id ? "Exporting…" : `${rep.label} .xlsx`}</span>
                    </button>
                  ))}
                </div>
              )}

              {onRunBackup && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">
                    {backupStatus?.logs?.[0]
                      ? `Last backup: ${backupStatus.logs[0].filename} (${backupStatus.logs[0].status})`
                      : "Save a point-in-time snapshot archive from this server."}
                  </div>
                  <button
                    type="button"
                    disabled={busyBackup}
                    onClick={handleBackup}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 text-xs font-semibold transition whitespace-nowrap disabled:opacity-50"
                  >
                    <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{busyBackup ? "Backing up…" : "Backup Snapshot"}</span>
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
