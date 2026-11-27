import React, { useState } from "react";
import type {
  Bill,
  InventoryProduct,
  PurchaseReturnRecord,
  SalesReturnRecord,
  SalesReturnType,
  Vendor,
} from "../../types/pos";
import { formatDate, formatNprPlain } from "../../utils/posMath";

interface ReturnsSectionProps {
  inventory: InventoryProduct[];
  bills: Bill[];
  vendors: Vendor[];
  salesReturns: SalesReturnRecord[];
  purchaseReturns: PurchaseReturnRecord[];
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
}

export function ReturnsSection({
  inventory,
  bills,
  vendors,
  salesReturns,
  purchaseReturns,
  onCreateSalesReturn,
  onCreatePurchaseReturn,
}: ReturnsSectionProps) {
  const [tab, setTab] = useState<"sales" | "purchase">("sales");

  // Sales return state
  const [origBillNo, setOrigBillNo] = useState(bills[0]?.billNo ?? "");
  const [srProductCode, setSrProductCode] = useState(inventory[0]?.code ?? "");
  const [srQty, setSrQty] = useState("1");
  const [srPrice, setSrPrice] = useState(String(inventory[0]?.price ?? 0));
  const [srType, setSrType] = useState<SalesReturnType>("Refund");
  const [srReason, setSrReason] = useState("");

  // Purchase return state
  const [prVendorId, setPrVendorId] = useState(vendors[0]?.id ?? "");
  const [prBillNo, setPrBillNo] = useState("");
  const [prProductCode, setPrProductCode] = useState(inventory[0]?.code ?? "");
  const [prQty, setPrQty] = useState("1");
  const [prCost, setPrCost] = useState(String(inventory[0]?.costPrice ?? 0));
  const [prReason, setPrReason] = useState("");

  const [error, setError] = useState("");

  const handleSrProductChange = (code: string) => {
    setSrProductCode(code);
    const prod = inventory.find((p) => p.code === code);
    if (prod) setSrPrice(String(prod.price));
  };

  const handlePrProductChange = (code: string) => {
    setPrProductCode(code);
    const prod = inventory.find((p) => p.code === code);
    if (prod) setPrCost(String(prod.costPrice));
  };

  const handleSubmitSalesReturn = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseInt(srQty, 10);
    const unitPrice = parseFloat(srPrice);
    if (!origBillNo.trim() || !srProductCode || !Number.isFinite(qty) || qty <= 0) {
      setError("Original Bill No, product, and positive quantity are required.");
      return;
    }
    setError("");
    onCreateSalesReturn({
      originalBillNo: origBillNo.trim(),
      productCode: srProductCode,
      qty,
      unitPrice: Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0,
      returnType: srType,
      reason: srReason.trim() || "Customer return",
    });
    setSrQty("1");
    setSrReason("");
  };

  const handleSubmitPurchaseReturn = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseInt(prQty, 10);
    const unitCost = parseFloat(prCost);
    if (!prVendorId || !prProductCode || !Number.isFinite(qty) || qty <= 0) {
      setError("Vendor, product, and positive return quantity are required.");
      return;
    }
    setError("");
    onCreatePurchaseReturn({
      vendorId: prVendorId,
      purchaseBillNo: prBillNo.trim() || "N/A",
      productCode: prProductCode,
      qty,
      unitCost: Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0,
      reason: prReason.trim() || "Damaged / expired stock return",
    });
    setPrQty("1");
    setPrBillNo("");
    setPrReason("");
  };

  return (
    <div className="space-y-4">
      {/* Sub-Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-900">Returns Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track customer refunds/exchanges and supplier return debit notes
          </p>
        </div>
        <div
          className="inline-flex bg-slate-100 p-1 rounded-lg self-start sm:self-auto"
          role="tablist"
          aria-label="Return type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "sales"}
            onClick={() => {
              setTab("sales");
              setError("");
            }}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition whitespace-nowrap ${
              tab === "sales"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Sales Returns ({salesReturns.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "purchase"}
            onClick={() => {
              setTab("purchase");
              setError("");
            }}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition whitespace-nowrap ${
              tab === "purchase"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Purchase Returns ({purchaseReturns.length})
          </button>
        </div>
      </div>

      {tab === "sales" ? (
        <>
          <form
            onSubmit={handleSubmitSalesReturn}
            className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
          >
            <h3 className="font-bold text-slate-900 text-sm">Record Customer Sales Return</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label htmlFor="sr-bill-no" className="block text-xs font-semibold text-slate-600 mb-1">
                  Original POS Bill No
                </label>
                <input
                  id="sr-bill-no"
                  list="pos-bill-options"
                  value={origBillNo}
                  onChange={(e) => setOrigBillNo(e.target.value)}
                  placeholder="INV-20261127-0001"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
                />
                <datalist id="pos-bill-options">
                  {bills.map((b) => (
                    <option key={b.billNo} value={b.billNo} />
                  ))}
                </datalist>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="sr-product" className="block text-xs font-semibold text-slate-600 mb-1">
                  Returned Item
                </label>
                <select
                  id="sr-product"
                  value={srProductCode}
                  onChange={(e) => handleSrProductChange(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                >
                  {inventory.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sr-qty" className="block text-xs font-semibold text-slate-600 mb-1">
                  Qty
                </label>
                <input
                  id="sr-qty"
                  type="number"
                  min="1"
                  value={srQty}
                  onChange={(e) => setSrQty(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="sr-type" className="block text-xs font-semibold text-slate-600 mb-1">
                  Resolution
                </label>
                <select
                  id="sr-type"
                  value={srType}
                  onChange={(e) => setSrType(e.target.value as SalesReturnType)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                >
                  <option value="Refund">Refund</option>
                  <option value="Exchange">Exchange</option>
                </select>
              </div>

              <div>
                <label htmlFor="sr-price" className="block text-xs font-semibold text-slate-600 mb-1">
                  Unit Price (Rs.)
                </label>
                <input
                  id="sr-price"
                  type="number"
                  min="0"
                  step="any"
                  value={srPrice}
                  onChange={(e) => setSrPrice(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label htmlFor="sr-reason" className="block text-xs font-semibold text-slate-600 mb-1">
                  Reason
                </label>
                <input
                  id="sr-reason"
                  value={srReason}
                  onChange={(e) => setSrReason(e.target.value)}
                  placeholder="e.g. Damaged packaging / wrong size"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 transition whitespace-nowrap"
                >
                  Save Sales Return
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
          </form>

          <section aria-label="Sales return history" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-sm">Sales Return History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Return ID</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Date</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Original Bill</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Item</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Qty</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Type</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Reason</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesReturns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">{r.id}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">{formatDate(r.date)}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-700">{r.originalBillNo}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{r.productName}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.qty}</td>
                      <td className="px-3 py-2.5 text-xs font-semibold text-slate-700">{r.returnType}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">{r.reason}</td>
                      <td className="px-4 py-2.5 text-right font-bold font-mono tabular-nums text-slate-900">
                        {formatNprPlain(r.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <>
          <form
            onSubmit={handleSubmitPurchaseReturn}
            className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
          >
            <h3 className="font-bold text-slate-900 text-sm">Record Vendor Purchase Return</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label htmlFor="pr-vendor" className="block text-xs font-semibold text-slate-600 mb-1">
                  Vendor
                </label>
                <select
                  id="pr-vendor"
                  value={prVendorId}
                  onChange={(e) => setPrVendorId(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="pr-product" className="block text-xs font-semibold text-slate-600 mb-1">
                  Item Returned to Vendor
                </label>
                <select
                  id="pr-product"
                  value={prProductCode}
                  onChange={(e) => handlePrProductChange(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                >
                  {inventory.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name} ({p.stock} in stock)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pr-qty" className="block text-xs font-semibold text-slate-600 mb-1">
                  Qty
                </label>
                <input
                  id="pr-qty"
                  type="number"
                  min="1"
                  value={prQty}
                  onChange={(e) => setPrQty(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="pr-cost" className="block text-xs font-semibold text-slate-600 mb-1">
                  Unit Cost (Rs.)
                </label>
                <input
                  id="pr-cost"
                  type="number"
                  min="0"
                  step="any"
                  value={prCost}
                  onChange={(e) => setPrCost(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="pr-bill" className="block text-xs font-semibold text-slate-600 mb-1">
                  Purchase Bill Ref
                </label>
                <input
                  id="pr-bill"
                  value={prBillNo}
                  onChange={(e) => setPrBillNo(e.target.value)}
                  placeholder="Optional bill no"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm font-mono text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="pr-reason" className="block text-xs font-semibold text-slate-600 mb-1">
                  Reason
                </label>
                <input
                  id="pr-reason"
                  value={prReason}
                  onChange={(e) => setPrReason(e.target.value)}
                  placeholder="e.g. Expired batch / damaged carton"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 transition whitespace-nowrap"
                >
                  Save Purchase Return
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
          </form>

          <section aria-label="Purchase return history" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-sm">Purchase Return History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Return ID</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Date</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Vendor</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Item</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Qty</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Reason</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Credit Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchaseReturns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">{r.id}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">{formatDate(r.date)}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">{r.vendorName}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{r.productName}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.qty}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">{r.reason}</td>
                      <td className="px-4 py-2.5 text-right font-bold font-mono tabular-nums text-emerald-700">
                        {formatNprPlain(r.totalCredit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
