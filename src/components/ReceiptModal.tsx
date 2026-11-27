import React from "react";
import { Printer, X } from "lucide-react";
import type { Bill } from "../types/pos";
import type { ShopBillConfig } from "../utils/api";
import { Modal } from "./Modal";
import { Receipt } from "./Receipt";

interface ReceiptModalProps {
  bill: Bill;
  billConfig?: ShopBillConfig | null;
  onClose: () => void;
}

export function ReceiptModal({ bill, billConfig, onClose }: ReceiptModalProps) {
  return (
    <Modal onClose={onClose} titleId="receipt-modal-title" maxWidth="max-w-md" zIndexClass="z-[60]">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 sticky top-0 bg-white">
        <div>
          <h3 id="receipt-modal-title" className="font-bold text-slate-900">
            Receipt Preview
          </h3>
          <p className="text-xs font-mono text-slate-500 tabular-nums">{bill.billNo}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close receipt preview"
          className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 bg-slate-100">
        <div className="shadow-sm border border-slate-200 inline-block w-full bg-white">
          <Receipt bill={bill} billConfig={billConfig} />
        </div>
      </div>

      <div className="p-4 border-t border-slate-200 flex gap-2.5 sticky bottom-0 bg-white">
        <button
          type="button"
          onClick={() => window.print()}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-2.5 transition whitespace-nowrap"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Print Receipt</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex-1 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 transition whitespace-nowrap"
        >
          New Sale
        </button>
      </div>
    </Modal>
  );
}
