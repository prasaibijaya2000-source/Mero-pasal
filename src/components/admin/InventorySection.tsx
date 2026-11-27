import React, { useMemo, useState } from "react";
import { Barcode, Plus, RefreshCw, Search } from "lucide-react";
import { CATEGORIES, PRODUCT_CATEGORIES } from "../../data/martData";
import type { InventoryProduct, ProductCategory, Vendor } from "../../types/pos";
import { generateEan13Barcode, getStockStatus, type StockStatus } from "../../utils/adminLogic";
import { formatNprPlain } from "../../utils/posMath";

interface InventorySectionProps {
  inventory: InventoryProduct[];
  vendors: Vendor[];
  onAddProduct: (product: InventoryProduct) => void;
  onAdjustStock: (code: string, nextStock: number) => void;
  onPrintBarcode: (product: InventoryProduct) => void;
}

export function InventorySection({
  inventory,
  vendors,
  onAddProduct,
  onAdjustStock,
  onPrintBarcode,
}: InventorySectionProps) {
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form state
  const [name, setName] = useState("");
  const [cat, setCat] = useState<ProductCategory>("Grocery");
  const [unit, setUnit] = useState("pkt");
  const [costPrice, setCostPrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [initialQty, setInitialQty] = useState("20");
  const [reorderLevel, setReorderLevel] = useState("15");
  const [supplierName, setSupplierName] = useState(vendors[0]?.name ?? "");
  const [barcode, setBarcode] = useState(() =>
    generateEan13Barcode(inventory.map((i) => i.code))
  );
  const [formError, setFormError] = useState("");

  // Live stock filter state
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<"All" | ProductCategory>("All");
  const [statusFilter, setStatusFilter] = useState<"All" | StockStatus>("All");

  const filteredInventory = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inventory.filter((item) => {
      if (catFilter !== "All" && item.cat !== catFilter) return false;
      const status = getStockStatus(item.stock, item.reorderLevel);
      if (statusFilter !== "All" && status !== statusFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.code.toLowerCase().includes(q) &&
        !item.supplierName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [inventory, query, catFilter, statusFilter]);

  const handleRegenerateCode = () => {
    setBarcode(generateEan13Barcode(inventory.map((i) => i.code)));
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedCode = barcode.trim();
    const cost = parseFloat(costPrice);
    const sell = parseFloat(sellingPrice);
    const qty = parseInt(initialQty, 10);
    const reorder = parseInt(reorderLevel, 10);

    if (!trimmedName || !trimmedCode) {
      setFormError("Product name and barcode are required.");
      return;
    }
    if (inventory.some((item) => item.code === trimmedCode)) {
      setFormError(`Barcode "${trimmedCode}" already exists in inventory.`);
      return;
    }
    if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(sell) || sell <= 0) {
      setFormError("Cost price and selling price must be greater than zero.");
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      setFormError("Initial quantity must be zero or greater.");
      return;
    }

    const newProduct: InventoryProduct = {
      code: trimmedCode,
      name: trimmedName,
      cat,
      unit: unit.trim() || "pc",
      costPrice: cost,
      price: sell,
      stock: qty,
      reorderLevel: Number.isFinite(reorder) && reorder >= 0 ? reorder : 15,
      supplierName: supplierName.trim() || "Counter Direct",
    };

    onAddProduct(newProduct);
    setName("");
    setCostPrice("");
    setSellingPrice("");
    setInitialQty("20");
    setFormError("");
    setBarcode(
      generateEan13Barcode([...inventory.map((i) => i.code), trimmedCode])
    );
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-900">Inventory & Barcode Center</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live stock levels synced with POS Counter · Generate and print thermal barcode labels
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 py-2 transition whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showAddForm ? "Hide Entry Form" : "New Product / Stock Entry"}</span>
        </button>
      </div>

      {/* New Product / Stock Entry Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateProduct}
          className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="font-bold text-slate-900 text-sm">Add New Product to Stock</h3>
            <span className="text-xs text-slate-500">Auto-syncs with POS Scanner</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="new-product-name"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Product Name
              </label>
              <input
                id="new-product-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Himalayan Honey 500g"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 outline-none px-3 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="new-product-cat"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Category
              </label>
              <select
                id="new-product-cat"
                value={cat}
                onChange={(e) => setCat(e.target.value as ProductCategory)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-product-unit"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Unit
              </label>
              <select
                id="new-product-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              >
                {["pkt", "kg", "bag", "ltr", "pc", "btl", "jar", "cup", "dz"].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-product-cost"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Cost Price (Rs.)
              </label>
              <input
                id="new-product-cost"
                type="number"
                min="0"
                step="any"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="420"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="new-product-sell"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Selling Price (Rs.)
              </label>
              <input
                id="new-product-sell"
                type="number"
                min="0"
                step="any"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="550"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="new-product-qty"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Initial Quantity
              </label>
              <input
                id="new-product-qty"
                type="number"
                min="0"
                value={initialQty}
                onChange={(e) => setInitialQty(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="new-product-reorder"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Reorder Alert Level
              </label>
              <input
                id="new-product-reorder"
                type="number"
                min="0"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-product-supplier"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Supplier Name
              </label>
              <select
                id="new-product-supplier"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name}
                  </option>
                ))}
                <option value="Counter Direct">Counter Direct</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-product-barcode"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Barcode (EAN-13 / Code-128)
              </label>
              <div className="flex gap-2">
                <input
                  id="new-product-barcode"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="flex-1 min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
                />
                <button
                  type="button"
                  onClick={handleRegenerateCode}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Auto</span>
                </button>
              </div>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
            >
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] rounded-lg border border-slate-200 hover:bg-slate-50 px-4 text-sm font-semibold text-slate-700 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-5 text-sm font-semibold transition whitespace-nowrap"
            >
              Save Product to Stock
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters + Stock Live Table */}
      <section
        aria-label="Live inventory table"
        className="bg-white rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row gap-3 md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              aria-label="Search stock by name, barcode, or supplier"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, barcode, or supplier…"
              className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as "All" | ProductCategory)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === "All" ? "All Categories" : c}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {(["All", "In Stock", "Low Stock", "Out of Stock"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                    statusFilter === status
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Product / Barcode</th>
                <th className="text-left px-3 py-2.5 font-semibold">Category</th>
                <th className="text-left px-3 py-2.5 font-semibold">Supplier</th>
                <th className="text-right px-3 py-2.5 font-semibold">Cost</th>
                <th className="text-right px-3 py-2.5 font-semibold">Selling</th>
                <th className="text-right px-3 py-2.5 font-semibold">Stock</th>
                <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                <th className="text-right px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInventory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No inventory items match your filters.
                  </td>
                </tr>
              ) : (
                filteredInventory.map((item) => {
                  const status = getStockStatus(item.stock, item.reorderLevel);
                  return (
                    <tr key={item.code} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5">
                          {item.code} · {item.unit}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {item.cat}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">
                        {item.supplierName}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatNprPlain(item.costPrice)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatNprPlain(item.price)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{item.stock}</span>
                          <button
                            type="button"
                            onClick={() => onAdjustStock(item.code, item.stock + 5)}
                            aria-label={`Add 5 stock for ${item.name}`}
                            className="rounded border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 transition"
                          >
                            +5
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            status === "Out of Stock"
                              ? "text-rose-700"
                              : status === "Low Stock"
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPrintBarcode(item)}
                          aria-label={`Print barcode for ${item.name}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition whitespace-nowrap"
                        >
                          <Barcode className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Print Barcode</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
