import React, { useState } from "react";
import { Banknote, QrCode, X } from "lucide-react";
import { MART } from "../data/martData";
import type { PaymentMethod } from "../types/pos";
import { computeCashChange, formatNpr, getQuickCashAmounts } from "../utils/posMath";
import { Modal } from "./Modal";

interface CheckoutModalProps {
  total: number;
  payment: PaymentMethod;
  setPayment: (method: PaymentMethod) => void;
  onClose: () => void;
  onConfirm: (tendered: number) => void;
}

function CounterQrGraphic() {
  // Deterministic 11x11 visual QR matrix for counter Fonepay prompt
  const pattern = [
    "11110101111",
    "10010011001",
    "10110101011",
    "11110111111",
    "00010100000",
    "11011011010",
    "00101101101",
    "11110010101",
    "10010110011",
    "10110101100",
    "11110011011",
  ];

  return (
    <svg
      viewBox="0 0 110 110"
      className="w-32 h-32 mx-auto border border-slate-200 rounded-lg bg-white p-2"
      role="img"
      aria-label="Counter payment QR code"
    >
      {pattern.map((row, r) =>
        row.split("").map((cell, c) =>
          cell === "1" ? (
            <rect
              key={`${r}-${c}`}
              x={c * 10}
              y={r * 10}
              width="9"
              height="9"
              rx="1"
              fill="#0f172a"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export function CheckoutModal({
  total,
  payment,
  setPayment,
  onClose,
  onConfirm,
}: CheckoutModalProps) {
  const [tenderedInput, setTenderedInput] = useState("");
  const { tendered, change, isSufficient } = computeCashChange(total, tenderedInput);
  const canConfirm = payment === "QR" || isSufficient;
  const quickAmounts = getQuickCashAmounts(total);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    onConfirm(payment === "Cash" ? tendered : total);
  };

  return (
    <Modal onClose={onClose} titleId="checkout-modal-title" maxWidth="max-w-md">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <h3 id="checkout-modal-title" className="font-bold text-slate-900">
          Take Payment
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payment modal"
          className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="p-5 space-y-4">
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-center">
            <p className="text-xs font-semibold text-emerald-800">Amount Due</p>
            <p className="text-3xl font-extrabold text-emerald-700 tabular-nums mt-0.5">
              {formatNpr(total)}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-600 mb-2">Payment Method</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Payment method">
              <button
                type="button"
                onClick={() => setPayment("Cash")}
                aria-pressed={payment === "Cash"}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border-2 py-2.5 px-3 font-semibold text-sm transition whitespace-nowrap ${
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
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border-2 py-2.5 px-3 font-semibold text-sm transition whitespace-nowrap ${
                  payment === "QR"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>QR / Fonepay</span>
              </button>
            </div>
          </div>

          {payment === "Cash" ? (
            <div>
              <label
                htmlFor="cash-tendered-input"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Cash Received (Rs.)
              </label>
              <input
                id="cash-tendered-input"
                type="number"
                min="0"
                step="any"
                autoFocus
                value={tenderedInput}
                onChange={(e) => setTenderedInput(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border-2 border-slate-200 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 outline-none px-4 py-3 text-xl font-bold font-mono tabular-nums text-slate-900"
              />
              <div className="flex flex-wrap gap-2 mt-2.5">
                {quickAmounts.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTenderedInput(String(amt))}
                    className="min-h-[36px] text-xs rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-3 py-1.5 font-semibold text-slate-700 tabular-nums transition whitespace-nowrap"
                  >
                    {amt === Math.ceil(total) ? `Exact · ${amt}` : `Rs. ${amt}`}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex justify-between items-center rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5">
                <span className="text-sm font-semibold text-slate-600">
                  {isSufficient ? "Change to return" : "Balance remaining"}
                </span>
                <span
                  className={`text-lg font-extrabold tabular-nums font-mono ${
                    isSufficient ? "text-slate-900" : "text-rose-600"
                  }`}
                >
                  {isSufficient
                    ? formatNpr(change)
                    : formatNpr(Math.max(0, total - tendered))}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-5 text-center space-y-2.5">
              <CounterQrGraphic />
              <div>
                <p className="text-sm font-semibold text-slate-800">{MART.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fonepay · eSewa · Mobile Banking
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold py-2.5 px-4 text-slate-700 transition whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canConfirm}
            className="flex-1 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 transition whitespace-nowrap"
          >
            Confirm & Print
          </button>
        </div>
      </form>
    </Modal>
  );
}
