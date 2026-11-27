import React, { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type {
  InventoryProduct,
  PurchaseItem,
  PurchasePaymentStatus,
  PurchaseRecord,
  Vendor,
} from "../../types/pos";
import { formatDate, formatNpr, formatNprPlain } from "../../utils/posMath";

interface PurchasesSectionProps {
  inventory: InventoryProduct[];
  vendors: Vendor[];
  purchases: PurchaseRecord[];
  onCreatePurchase: (params: {
    billNo: string;
    vendorId: string;
    items: PurchaseItem[];
    paidAmount: number;
    paymentStatus: PurchasePaymentStatus;
    date: string;
  }) => void;
}

export function PurchasesSection({
  inventory,
  vendors,
  purchases,
  onCreatePurchase,
}: PurchasesSectionProps) {
  const todayIsoDate = new Date().toISOString().slice(0, 10);

  const [billNo, setBillNo] = useState(`SUP-${Math.floor(1000 + Math.random() * 9000)}`);
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [purchaseDate, setPurchaseDate] = useState(todayIsoDate);
  const [paymentStatus, setPaymentStatus] = useState<PurchasePaymentStatus>("Credit");
  const [paidAmountInput, setPaidAmountInput] = useState("");

  const [selectedCode, setSelectedCode] = useState(inventory[0]?.code ?? "");
  const [lineQty, setLineQty] = useState("10");
  const [lineCost, setLineCost] = useState(String(inventory[0]?.costPrice ?? 0));
  const [draftItems, setDraftItems] = useState<PurchaseItem[]>([]);
  const [formError, setFormError] = useState("");

  // History filters
  const [vendorFilter, setVendorFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const handleProductPick = (code: string) => {
    setSelectedCode(code);
    const prod = inventory.find((p) => p.code === code);
    if (prod) {
      setLineCost(String(prod.costPrice));
    }
  };

  const handleAddLine = () => {
    const product = inventory.find((p) => p.code === selectedCode);
    const qty = parseInt(lineQty, 10);
    const buyingPrice = parseFloat(lineCost);
    if (!product || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(buyingPrice) || buyingPrice <= 0) {
      setFormError("Choose a valid product, quantity (>0), and buying price (>0).");
      return;
    }

    setFormError("");
    setDraftItems((prev) => {
      const existing = prev.find((i) => i.code === product.code);
      if (existing) {
        return prev.map((i) =>
          i.code === product.code ? { ...i, qty: i.qty + qty, buyingPrice } : i
        );
      }
      return [
        ...prev,
        {
          code: product.code,
          name: product.name,
          qty,
          buyingPrice,
          unit: product.unit,
        },
      ];
    });
  };

  const draftTotal = draftItems.reduce((sum, item) => sum + item.qty * item.buyingPrice, 0);
  const pendingLineQty = parseInt(lineQty, 10);
  const pendingLineCost = parseFloat(lineCost);
  const effectiveTotal =
    draftItems.length > 0
      ? draftTotal
      : (Number.isFinite(pendingLineQty) && pendingLineQty > 0 ? pendingLineQty : 0) *
        (Number.isFinite(pendingLineCost) && pendingLineCost > 0 ? pendingLineCost : 0);

  const handleSubmitPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!billNo.trim() || !vendorId) {
      setFormError("Supplier Bill No and Vendor are required.");
      return;
    }

    // If cashier didn't click "+ Add Line" yet, include the current selected line cleanly
    let itemsToSave = draftItems;
    if (itemsToSave.length === 0) {
      const product = inventory.find((p) => p.code === selectedCode);
      const qty = parseInt(lineQty, 10);
      const buyingPrice = parseFloat(lineCost);
      if (!product || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(buyingPrice) || buyingPrice <= 0) {
        setFormError("Add at least one item to the purchase bill.");
        return;
      }
      itemsToSave = [
        {
          code: product.code,
          name: product.name,
          qty,
          buyingPrice,
          unit: product.unit,
        },
      ];
    }

    const finalTotal = itemsToSave.reduce((s, i) => s + i.qty * i.buyingPrice, 0);
    const paid =
      paymentStatus === "Paid"
        ? finalTotal
        : paymentStatus === "Credit"
        ? 0
        : parseFloat(paidAmountInput) || 0;

    onCreatePurchase({
      billNo: billNo.trim(),
      vendorId,
      items: itemsToSave,
      paidAmount: paid,
      paymentStatus,
      date: new Date(`${purchaseDate}T10:00:00`).toISOString(),
    });

    setDraftItems([]);
    setPaidAmountInput("");
    setBillNo(`SUP-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormError("");
  };

  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchases.filter((p) => {
      if (vendorFilter !== "All" && p.vendorId !== vendorFilter) return false;
      const pDay = p.date.slice(0, 10);
      if (dateFrom && pDay < dateFrom) return false;
      if (dateTo && pDay > dateTo) return false;
      if (
        q &&
        !p.billNo.toLowerCase().includes(q) &&
        !p.vendorName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [purchases, vendorFilter, dateFrom, dateTo, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Purchase Entry Form */}
      <form
        onSubmit={handleSubmitPurchase}
        className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="font-bold text-slate-900">Purchase Entry</h2>
            <p className="text-xs text-slate-500">
              Recording a purchase automatically updates live inventory and Vendor Khata balance
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <span className="text-xs text-slate-500 mr-2">Bill Total</span>
            <span className="text-lg font-extrabold text-emerald-700">
              {formatNpr(effectiveTotal)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="purchase-bill-no" className="block text-xs font-semibold text-slate-600 mb-1">
              Supplier Bill No
            </label>
            <input
              id="purchase-bill-no"
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="purchase-vendor" className="block text-xs font-semibold text-slate-600 mb-1">
              Vendor Name
            </label>
            <select
              id="purchase-vendor"
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
            >
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="purchase-date" className="block text-xs font-semibold text-slate-600 mb-1">
              Purchase Date
            </label>
            <input
              id="purchase-date"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="purchase-payment-status" className="block text-xs font-semibold text-slate-600 mb-1">
              Payment Mode
            </label>
            <select
              id="purchase-payment-status"
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as PurchasePaymentStatus)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
            >
              <option value="Credit">Credit (Khata)</option>
              <option value="Paid">Paid in Full</option>
              <option value="Partial">Partial Payment</option>
            </select>
          </div>
        </div>

        {paymentStatus === "Partial" && (
          <div className="max-w-xs">
            <label htmlFor="purchase-paid-amount" className="block text-xs font-semibold text-slate-600 mb-1">
              Paid Now (Rs.)
            </label>
            <input
              id="purchase-paid-amount"
              type="number"
              min="0"
              value={paidAmountInput}
              onChange={(e) => setPaidAmountInput(e.target.value)}
              placeholder="0"
              className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
            />
          </div>
        )}

        {/* Line Item Adder */}
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-5">
            <label htmlFor="purchase-item-select" className="block text-xs font-semibold text-slate-600 mb-1">
              Item
            </label>
            <select
              id="purchase-item-select"
              value={selectedCode}
              onChange={(e) => handleProductPick(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
            >
              {inventory.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({p.stock} {p.unit} in stock)
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="purchase-item-qty" className="block text-xs font-semibold text-slate-600 mb-1">
              Quantity
            </label>
            <input
              id="purchase-item-qty"
              type="number"
              min="1"
              value={lineQty}
              onChange={(e) => setLineQty(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-emerald-600"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="purchase-item-cost" className="block text-xs font-semibold text-slate-600 mb-1">
              Buying Price (Rs.)
            </label>
            <input
              id="purchase-item-cost"
              type="number"
              min="0"
              step="any"
              value={lineCost}
              onChange={(e) => setLineCost(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-emerald-600"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={handleAddLine}
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3 transition whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Item</span>
            </button>
          </div>
        </div>

        {draftItems.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Item</th>
                  <th className="text-right px-3 py-2 font-semibold">Qty</th>
                  <th className="text-right px-3 py-2 font-semibold">Buying Rate</th>
                  <th className="text-right px-3 py-2 font-semibold">Subtotal</th>
                  <th className="px-2 py-2 w-10">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftItems.map((item) => (
                  <tr key={item.code}>
                    <td className="px-3 py-2 font-semibold text-slate-900">{item.name}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {item.qty} {item.unit}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatNprPlain(item.buyingPrice)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold font-mono tabular-nums">
                      {formatNprPlain(item.qty * item.buyingPrice)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${item.name} from draft`}
                        onClick={() =>
                          setDraftItems((prev) => prev.filter((x) => x.code !== item.code))
                        }
                        className="h-8 w-8 grid place-items-center rounded text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
          >
            {formError}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-5 py-2 transition whitespace-nowrap"
          >
            Save Purchase & Restock Inventory
          </button>
        </div>
      </form>

      {/* Purchase History Table */}
      <section
        aria-label="Purchase data history"
        className="bg-white rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h3 className="font-bold text-slate-900">Purchase Data History</h3>

          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Search purchases by bill no or vendor"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Bill No or vendor…"
              className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs text-slate-900 outline-none focus:border-emerald-600"
            />
            <select
              aria-label="Filter purchases by vendor"
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              <option value="All">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <input
              aria-label="Filter from date"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs font-mono text-slate-700 outline-none focus:border-emerald-600"
            />
            <input
              aria-label="Filter to date"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs font-mono text-slate-700 outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Bill No</th>
                <th className="text-left px-3 py-2.5 font-semibold">Date</th>
                <th className="text-left px-3 py-2.5 font-semibold">Vendor</th>
                <th className="text-left px-3 py-2.5 font-semibold">Items</th>
                <th className="text-left px-3 py-2.5 font-semibold">Payment</th>
                <th className="text-right px-4 py-2.5 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No purchase bills match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                      {p.billNo}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDate(p.date)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-800">{p.vendorName}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {p.items.map((i) => `${i.name} (${i.qty})`).join(", ")}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          p.paymentStatus === "Paid"
                            ? "text-emerald-700"
                            : p.paymentStatus === "Partial"
                            ? "text-amber-700"
                            : "text-rose-700"
                        }`}
                      >
                        {p.paymentStatus}
                      </span>
                      {p.paymentStatus === "Partial" && (
                        <span className="text-slate-500 ml-1 tabular-nums">
                          ({formatNprPlain(p.paidAmount)} paid)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatNprPlain(p.totalAmount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
