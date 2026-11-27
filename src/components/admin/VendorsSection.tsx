import React, { useMemo, useState } from "react";
import { Banknote, Plus, X } from "lucide-react";
import type { KhataPaymentMode, Vendor, VendorPaymentRecord } from "../../types/pos";
import { formatDate, formatNpr, formatNprPlain } from "../../utils/posMath";
import { Modal } from "../Modal";

interface VendorsSectionProps {
  vendors: Vendor[];
  vendorPayments: VendorPaymentRecord[];
  onRecordPayment: (params: {
    vendorId: string;
    amount: number;
    mode: KhataPaymentMode;
    reference: string;
  }) => void;
  onAddVendor: (vendor: Omit<Vendor, "id" | "totalPurchased" | "totalPaid" | "lastPaymentDate">) => void;
}

export function VendorsSection({
  vendors,
  vendorPayments,
  onRecordPayment,
  onAddVendor,
}: VendorsSectionProps) {
  const [payingVendor, setPayingVendor] = useState<Vendor | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMode, setPayMode] = useState<KhataPaymentMode>("Cash");
  const [payRef, setPayRef] = useState("");

  const [showAddVendor, setShowAddVendor] = useState(false);
  const [vName, setVName] = useState("");
  const [vPhone, setVPhone] = useState("");
  const [vAddress, setVAddress] = useState("");
  const [vPan, setVPan] = useState("");

  const [ledgerVendorFilter, setLedgerVendorFilter] = useState("All");

  const totals = useMemo(() => {
    const totalPurchased = vendors.reduce((s, v) => s + v.totalPurchased, 0);
    const totalPaid = vendors.reduce((s, v) => s + v.totalPaid, 0);
    const totalPending = vendors.reduce(
      (s, v) => s + Math.max(0, v.totalPurchased - v.totalPaid),
      0
    );
    const dueCount = vendors.filter((v) => v.totalPurchased - v.totalPaid > 0).length;
    return { totalPurchased, totalPaid, totalPending, dueCount };
  }, [vendors]);

  const filteredPayments = useMemo(() => {
    if (ledgerVendorFilter === "All") return vendorPayments;
    return vendorPayments.filter((p) => p.vendorId === ledgerVendorFilter);
  }, [vendorPayments, ledgerVendorFilter]);

  const openPayModal = (vendor: Vendor) => {
    const pending = Math.max(0, vendor.totalPurchased - vendor.totalPaid);
    setPayingVendor(vendor);
    setPayAmount(pending > 0 ? String(pending) : "");
    setPayMode("Cash");
    setPayRef("");
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingVendor) return;
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    onRecordPayment({
      vendorId: payingVendor.id,
      amount: amt,
      mode: payMode,
      reference: payRef.trim() || "Counter Khata Payment",
    });
    setPayingVendor(null);
  };

  const handleCreateVendor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vName.trim()) return;
    onAddVendor({
      name: vName.trim(),
      phone: vPhone.trim() || "N/A",
      address: vAddress.trim() || "Pokhara",
      pan: vPan.trim() || "N/A",
    });
    setVName("");
    setVPhone("");
    setVAddress("");
    setVPan("");
    setShowAddVendor(false);
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Total Pending Khata Payable</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-rose-700 mt-1.5">
            {formatNpr(totals.totalPending)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Total Settled to Vendors</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1.5">
            {formatNpr(totals.totalPaid)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Vendors with Open Balance</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1.5">
            {totals.dueCount} / {vendors.length}
          </p>
        </div>
      </div>

      {/* Vendor Khata Table */}
      <section aria-label="Vendor credit khata table" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900">Vendor Credit (Khata) Ledger</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Accounts payable balances and supplier settlement tracking
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddVendor((prev) => !prev)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Vendor</span>
          </button>
        </div>

        {showAddVendor && (
          <form
            onSubmit={handleCreateVendor}
            className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end"
          >
            <div>
              <label htmlFor="vendor-name-input" className="block text-xs font-semibold text-slate-600 mb-1">
                Supplier Name
              </label>
              <input
                id="vendor-name-input"
                value={vName}
                onChange={(e) => setVName(e.target.value)}
                placeholder="Everest Agro Pvt Ltd"
                className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="vendor-phone-input" className="block text-xs font-semibold text-slate-600 mb-1">
                Phone
              </label>
              <input
                id="vendor-phone-input"
                value={vPhone}
                onChange={(e) => setVPhone(e.target.value)}
                placeholder="98560..."
                className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-mono text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="vendor-addr-input" className="block text-xs font-semibold text-slate-600 mb-1">
                Address
              </label>
              <input
                id="vendor-addr-input"
                value={vAddress}
                onChange={(e) => setVAddress(e.target.value)}
                placeholder="Pokhara"
                className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label htmlFor="vendor-pan-input" className="block text-xs font-semibold text-slate-600 mb-1">
                PAN
              </label>
              <input
                id="vendor-pan-input"
                value={vPan}
                onChange={(e) => setVPan(e.target.value)}
                placeholder="601..."
                className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-mono text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
            <button
              type="submit"
              className="min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 transition whitespace-nowrap"
            >
              Save Vendor
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Vendor</th>
                <th className="text-right px-3 py-2.5 font-semibold">Total Purchased</th>
                <th className="text-right px-3 py-2.5 font-semibold">Total Paid</th>
                <th className="text-right px-3 py-2.5 font-semibold">Pending Balance</th>
                <th className="text-left px-3 py-2.5 font-semibold">Last Payment</th>
                <th className="text-right px-4 py-2.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vendors.map((vendor) => {
                const pending = Math.max(0, vendor.totalPurchased - vendor.totalPaid);
                return (
                  <tr key={vendor.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{vendor.name}</div>
                      <div className="text-xs text-slate-500">
                        {vendor.phone} · {vendor.address} · PAN {vendor.pan}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {formatNprPlain(vendor.totalPurchased)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {formatNprPlain(vendor.totalPaid)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold font-mono tabular-nums">
                      <span className={pending > 0 ? "text-rose-700" : "text-slate-500"}>
                        {formatNprPlain(pending)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {vendor.lastPaymentDate ? formatDate(vendor.lastPaymentDate) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openPayModal(vendor)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap"
                      >
                        <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Record Payment</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment History */}
      <section aria-label="Vendor payment history" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h3 className="font-bold text-slate-900 text-sm">Khata Payment History</h3>
          <select
            aria-label="Filter payment history by vendor"
            value={ledgerVendorFilter}
            onChange={(e) => setLedgerVendorFilter(e.target.value)}
            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
          >
            <option value="All">All Vendors</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Payment ID</th>
                <th className="text-left px-3 py-2.5 font-semibold">Date</th>
                <th className="text-left px-3 py-2.5 font-semibold">Vendor</th>
                <th className="text-left px-3 py-2.5 font-semibold">Mode</th>
                <th className="text-left px-3 py-2.5 font-semibold">Reference</th>
                <th className="text-right px-4 py-2.5 font-semibold">Amount Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayments.map((pay) => (
                <tr key={pay.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                    {pay.id}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatDate(pay.date)}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-slate-800">{pay.vendorName}</td>
                  <td className="px-3 py-2.5 text-xs text-slate-700">{pay.mode}</td>
                  <td className="px-3 py-2.5 text-xs font-mono text-slate-600">{pay.reference}</td>
                  <td className="px-4 py-2.5 text-right font-bold font-mono tabular-nums text-emerald-700">
                    {formatNprPlain(pay.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment Modal */}
      {payingVendor && (
        <Modal onClose={() => setPayingVendor(null)} titleId="pay-khata-title" maxWidth="max-w-md">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 id="pay-khata-title" className="font-bold text-slate-900">
                Record Khata Payment
              </h3>
              <p className="text-xs text-slate-500">{payingVendor.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setPayingVendor(null)}
              aria-label="Close payment modal"
              className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleConfirmPayment} className="p-5 space-y-4">
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 flex justify-between text-sm">
              <span className="text-slate-600">Current Pending Balance</span>
              <span className="font-extrabold font-mono tabular-nums text-rose-700">
                {formatNpr(Math.max(0, payingVendor.totalPurchased - payingVendor.totalPaid))}
              </span>
            </div>

            <div>
              <label htmlFor="khata-pay-amount" className="block text-xs font-semibold text-slate-600 mb-1">
                Payment Amount (Rs.)
              </label>
              <input
                id="khata-pay-amount"
                type="number"
                min="1"
                step="any"
                autoFocus
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border-2 border-slate-200 focus:border-emerald-600 outline-none px-3 text-lg font-bold font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="khata-pay-mode" className="block text-xs font-semibold text-slate-600 mb-1">
                Payment Mode
              </label>
              <select
                id="khata-pay-mode"
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as KhataPaymentMode)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              >
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Fonepay QR">Fonepay QR</option>
              </select>
            </div>

            <div>
              <label htmlFor="khata-pay-ref" className="block text-xs font-semibold text-slate-600 mb-1">
                Reference / Receipt Note
              </label>
              <input
                id="khata-pay-ref"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g. NIBL-44102 or Cash voucher"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayingVendor(null)}
                className="flex-1 min-h-[42px] rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[42px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
