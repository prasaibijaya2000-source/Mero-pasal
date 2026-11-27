import React from "react";
import { Printer, X } from "lucide-react";
import type { Bill, StaffMember } from "../types/pos";
import { computeEodSummary, formatNpr, formatNprPlain, formatTime } from "../utils/posMath";
import { Modal } from "./Modal";

interface EodModalProps {
  staff: StaffMember;
  bills: Bill[];
  onClose: () => void;
  onViewBill: (bill: Bill) => void;
}

export function EodModal({ staff, bills, onClose, onViewBill }: EodModalProps) {
  const summary = computeEodSummary(bills, staff.id);
  const dateLabel = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  return (
    <Modal onClose={onClose} titleId="eod-modal-title" maxWidth="max-w-2xl">
      <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between sticky top-0 bg-white z-10">
        <div>
          <h3 id="eod-modal-title" className="font-bold text-slate-900">
            End of Day — Shift Sales Report
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {staff.name} · {staff.role} · {dateLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close EOD report"
          className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        <div className="rounded-lg bg-slate-900 text-white px-5 py-4">
          <p className="text-xs font-medium text-slate-300">Total Collected Today</p>
          <p className="text-3xl font-extrabold tabular-nums font-mono mt-1">
            {formatNpr(summary.totalSales)}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3">
            <p className="text-xs text-slate-500 font-medium">Transactions</p>
            <p className="text-lg font-bold tabular-nums font-mono text-slate-900 mt-0.5">
              {summary.transactions.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3">
            <p className="text-xs text-slate-500 font-medium">Items Sold</p>
            <p className="text-lg font-bold tabular-nums font-mono text-slate-900 mt-0.5">
              {summary.itemsSold}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3">
            <p className="text-xs text-slate-500 font-medium">Cash</p>
            <p className="text-lg font-bold tabular-nums font-mono text-emerald-700 mt-0.5">
              {formatNprPlain(summary.cashTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3">
            <p className="text-xs text-slate-500 font-medium">QR / Digital</p>
            <p className="text-lg font-bold tabular-nums font-mono text-indigo-700 mt-0.5">
              {formatNprPlain(summary.qrTotal)}
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 flex justify-between text-sm">
          <span className="font-medium text-slate-600">Average bill value</span>
          <span className="font-bold text-slate-900 tabular-nums font-mono">
            {formatNpr(summary.avgBill)}
          </span>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-600 mb-2">
            Bills processed this shift
          </p>
          {summary.transactions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
              No transactions completed in this shift yet.
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-semibold">Bill No</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Time</th>
                    <th className="text-center px-3 py-2.5 font-semibold">Items</th>
                    <th className="text-left px-3 py-2.5 font-semibold">Payment</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.transactions.map((bill) => {
                    const count = bill.items.reduce((sum, item) => sum + item.qty, 0);
                    return (
                      <tr key={bill.billNo} className="hover:bg-slate-50 transition">
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => onViewBill(bill)}
                            className="font-mono text-xs font-semibold text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
                          >
                            {bill.billNo}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                          {formatTime(bill.date)}
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-700 tabular-nums">
                          {count}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`text-xs font-semibold ${
                              bill.payment === "Cash" ? "text-emerald-700" : "text-indigo-700"
                            }`}
                          >
                            {bill.payment}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums font-mono text-slate-900">
                          {formatNprPlain(bill.total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="px-5 py-4 border-t border-slate-200 flex gap-2.5 sticky bottom-0 bg-white">
        <button
          type="button"
          onClick={() => window.print()}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold py-2.5 px-4 text-slate-700 transition whitespace-nowrap"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Print Report</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex-1 min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 px-4 transition whitespace-nowrap"
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
