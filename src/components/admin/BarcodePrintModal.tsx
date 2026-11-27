import React, { useMemo, useState } from "react";
import { Printer, X } from "lucide-react";
import { MART } from "../../data/martData";
import type { InventoryProduct } from "../../types/pos";
import { buildBarcodeBars } from "../../utils/adminLogic";
import { formatNprPlain } from "../../utils/posMath";
import { Modal } from "../Modal";

export type BarcodeLabelType = "code128" | "qr";

export interface BarcodePrintConfig {
  product: InventoryProduct;
  labelType: BarcodeLabelType;
  copies: number;
  showPrice: boolean;
  showStoreName: boolean;
}

function Code128Svg({ code }: { code: string }) {
  const widths = useMemo(() => buildBarcodeBars(code), [code]);
  const totalWidth = widths.reduce((sum, w) => sum + w, 0);

  let x = 0;
  const rects: Array<{ x: number; width: number }> = [];
  widths.forEach((w, idx) => {
    if (idx % 2 === 0) {
      rects.push({ x, width: w });
    }
    x += w;
  });

  return (
    <svg
      viewBox={`0 0 ${totalWidth} 36`}
      className="w-full max-w-[180px] h-10 mx-auto"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Code 128 barcode for ${code}`}
    >
      <rect x="0" y="0" width={totalWidth} height="36" fill="#ffffff" />
      {rects.map((rect, idx) => (
        <rect
          key={idx}
          x={rect.x}
          y="0"
          width={rect.width}
          height="36"
          fill="#000000"
        />
      ))}
    </svg>
  );
}

function ProductQrSvg({ code }: { code: string }) {
  const size = 9;
  const cells = useMemo(() => {
    const grid: boolean[][] = [];
    for (let r = 0; r < size; r += 1) {
      const row: boolean[] = [];
      for (let c = 0; c < size; c += 1) {
        const isCorner =
          (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
        if (isCorner) {
          const innerCorner =
            (r === 1 && c === 1) ||
            (r === 1 && c === size - 2) ||
            (r === size - 2 && c === 1);
          const borderCorner =
            r === 0 || r === 2 || c === 0 || c === 2 || c === size - 1 || c === size - 3 || r === size - 1 || r === size - 3;
          row.push(innerCorner || borderCorner);
        } else {
          const charCode = code.charCodeAt((r * size + c) % code.length);
          row.push((charCode + r * 7 + c * 3) % 2 === 0);
        }
      }
      grid.push(row);
    }
    return grid;
  }, [code]);

  return (
    <svg
      viewBox={`0 0 ${size * 10} ${size * 10}`}
      className="w-16 h-16 mx-auto"
      role="img"
      aria-label={`QR code for ${code}`}
    >
      <rect x="0" y="0" width={size * 10} height={size * 10} fill="#ffffff" />
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c * 10}
              y={r * 10}
              width="9"
              height="9"
              fill="#000000"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export function BarcodeLabelSheet({ config }: { config: BarcodePrintConfig }) {
  const labels = Array.from({ length: config.copies }, (_, idx) => idx);
  return (
    <div
      className="receipt bg-white text-black mx-auto font-mono"
      style={{
        width: "80mm",
        padding: "3mm",
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        {labels.map((idx) => (
          <div
            key={idx}
            className="border border-dashed border-slate-400 p-2 text-center bg-white"
            style={{ breakInside: "avoid" }}
          >
            {config.showStoreName && (
              <div className="text-[8px] font-bold tracking-wide truncate">
                {MART.name}
              </div>
            )}
            <div className="text-[9px] font-bold truncate mt-0.5">
              {config.product.name}
            </div>
            <div className="my-1">
              {config.labelType === "code128" ? (
                <Code128Svg code={config.product.code} />
              ) : (
                <ProductQrSvg code={config.product.code} />
              )}
            </div>
            <div className="text-[8px] tracking-wider tabular-nums">
              {config.product.code}
            </div>
            {config.showPrice && (
              <div className="text-[10px] font-extrabold mt-0.5 tabular-nums">
                Rs. {formatNprPlain(config.product.price)} / {config.product.unit}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface BarcodePrintModalProps {
  product: InventoryProduct;
  onConfigChange: (config: BarcodePrintConfig) => void;
  onClose: () => void;
}

export function BarcodePrintModal({
  product,
  onConfigChange,
  onClose,
}: BarcodePrintModalProps) {
  const [labelType, setLabelType] = useState<BarcodeLabelType>("code128");
  const [copies, setCopies] = useState(4);
  const [showPrice, setShowPrice] = useState(true);
  const [showStoreName, setShowStoreName] = useState(true);

  const currentConfig: BarcodePrintConfig = useMemo(
    () => ({
      product,
      labelType,
      copies,
      showPrice,
      showStoreName,
    }),
    [product, labelType, copies, showPrice, showStoreName]
  );

  React.useEffect(() => {
    onConfigChange(currentConfig);
  }, [currentConfig, onConfigChange]);

  return (
    <Modal onClose={onClose} titleId="barcode-print-title" maxWidth="max-w-lg" zIndexClass="z-[60]">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
        <div>
          <h3 id="barcode-print-title" className="font-bold text-slate-900">
            Thermal Barcode Label Printer
          </h3>
          <p className="text-xs text-slate-500">
            {product.name} · <span className="font-mono">{product.code}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close barcode printer"
          className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1.5">Symbology</p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setLabelType("code128")}
                className={`min-h-[38px] rounded-lg border text-xs font-semibold transition whitespace-nowrap ${
                  labelType === "code128"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Code-128
              </button>
              <button
                type="button"
                onClick={() => setLabelType("qr")}
                className={`min-h-[38px] rounded-lg border text-xs font-semibold transition whitespace-nowrap ${
                  labelType === "qr"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                QR Label
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="barcode-copies-select"
              className="block text-xs font-semibold text-slate-600 mb-1.5"
            >
              Sticker Count
            </label>
            <select
              id="barcode-copies-select"
              value={copies}
              onChange={(e) => setCopies(Number(e.target.value))}
              className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600"
            >
              {[1, 2, 4, 6, 8, 12].map((count) => (
                <option key={count} value={count}>
                  {count} label{count > 1 ? "s" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showStoreName}
              onChange={(e) => setShowStoreName(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span>Include Store Name</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showPrice}
              onChange={(e) => setShowPrice(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span>Include Selling Price (Rs.)</span>
          </label>
        </div>

        <div className="rounded-lg bg-slate-100 p-4 border border-slate-200">
          <p className="text-xs font-medium text-slate-500 mb-2 text-center">
            80mm Thermal Roll Preview (2-Column Sticker Layout)
          </p>
          <div className="shadow-sm border border-slate-200 bg-white inline-block w-full">
            <BarcodeLabelSheet config={currentConfig} />
          </div>
        </div>
      </div>

      <div className="px-5 py-4 border-t border-slate-200 flex gap-2.5 sticky bottom-0 bg-white">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 min-h-[42px] rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700 transition whitespace-nowrap"
        >
          Close
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold px-4 transition whitespace-nowrap"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Print Labels</span>
        </button>
      </div>
    </Modal>
  );
}
