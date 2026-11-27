import React from "react";
import { Play, Trash2, X } from "lucide-react";
import type { HeldBill } from "../types/pos";
import { calculateCartTotals, formatNpr, formatTime } from "../utils/posMath";
import { Modal } from "./Modal";

interface HeldBillsModalProps {
  heldBills: HeldBill[];
  onResume: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function HeldBillsModal({
  heldBills,
  onResume,
  onDelete,
  onClose,
}: HeldBillsModalProps) {
  return (
    <Modal onClose={onClose} titleId="held-bills-title" maxWidth="max-w-lg">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
        <div>
          <h3 id="held-bills-title" className="font-bold text-slate-900">
            Held Bills
          </h3>
          <p className="text-xs text-slate-500">
            Resume a parked customer basket or discard it
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close held bills"
          className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-5">
        {heldBills.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
            No held bills right now. Use Hold Bill on an active cart to park it.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
            {heldBills.map((held) => {
              const totals = calculateCartTotals(held.items, held.discountInput);
              const previewNames = held.items
                .slice(0, 3)
                .map((i) => `${i.name} (${i.qty})`)
                .join(", ");

              return (
                <div
                  key={held.id}
                  className="p-3.5 bg-white flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">
                        {formatTime(held.heldAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {totals.itemCount} item{totals.itemCount !== 1 ? "s" : ""}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        {formatNpr(totals.grandTotal)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 truncate mt-1">
                      {previewNames}
                      {held.items.length > 3 ? ` +${held.items.length - 3} more` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResume(held.id)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-1.5 transition whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(held.id)}
                      aria-label={`Discard held bill from ${formatTime(held.heldAt)}`}
                      className="min-h-[38px] min-w-[38px] grid place-items-center rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
