import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { CATEGORIES, PRODUCTS } from "../data/martData";
import type { Product, ProductCategory } from "../types/pos";
import { formatNprPlain } from "../utils/posMath";
import { Modal } from "./Modal";

interface CatalogModalProps {
  products?: Product[];
  itemCount: number;
  onSelectProduct: (product: Product) => void;
  onClose: () => void;
}

export function CatalogModal({
  products = PRODUCTS,
  itemCount,
  onSelectProduct,
  onClose,
}: CatalogModalProps) {
  const [activeCategory, setActiveCategory] = useState<"All" | ProductCategory>("Fresh");

  const visibleProducts = useMemo(() => {
    if (activeCategory === "All") return products;
    return products.filter((p) => p.cat === activeCategory);
  }, [products, activeCategory]);

  return (
    <Modal onClose={onClose} titleId="catalog-modal-title" maxWidth="max-w-2xl">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
        <div>
          <h3 id="catalog-modal-title" className="font-bold text-slate-900">
            Quick Tap Catalog
          </h3>
          <p className="text-xs text-slate-500">
            Tap items to add to bill · {itemCount} in cart
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick catalog"
          className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 text-slate-500 transition"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 sm:p-5">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 scrollbar-thin"
          role="tablist"
          aria-label="Product categories"
        >
          {CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveCategory(category)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  isActive
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {visibleProducts.map((product) => (
            <button
              key={product.code}
              type="button"
              onClick={() => onSelectProduct(product)}
              className="text-left rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/50 p-2.5 transition flex flex-col justify-between min-h-[72px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <div className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2">
                {product.name}
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-2 pt-1.5 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">per {product.unit}</span>
                <span className="text-xs font-bold font-mono tabular-nums text-emerald-700">
                  Rs. {formatNprPlain(product.price)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="px-5 py-3 border-t border-slate-200 flex justify-end sticky bottom-0 bg-white">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold px-5 py-2 transition whitespace-nowrap"
        >
          Done
        </button>
      </div>
    </Modal>
  );
}
