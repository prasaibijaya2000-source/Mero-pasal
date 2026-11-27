import React, { useMemo, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { EXPENSE_CATEGORIES } from "../../data/martData";
import type { ExpenseCategory, ExpenseRecord } from "../../types/pos";
import {
  filterExpenses,
  summarizeExpensesByCategory,
  type ExpenseDateRange,
} from "../../utils/adminLogic";
import { formatDate, formatNpr, formatNprPlain } from "../../utils/posMath";

interface ExpensesSectionProps {
  expenses: ExpenseRecord[];
  onAddExpense: (params: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
    paymentMode: "Cash" | "QR / Bank";
  }) => void;
  onDeleteExpense: (id: string) => void;
}

export function ExpensesSection({
  expenses,
  onAddExpense,
  onDeleteExpense,
}: ExpensesSectionProps) {
  const todayIsoDate = new Date().toISOString().slice(0, 10);

  const [date, setDate] = useState(todayIsoDate);
  const [category, setCategory] = useState<ExpenseCategory>("Tea & Snacks");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<"Cash" | "QR / Bank">("Cash");
  const [formError, setFormError] = useState("");

  const [range, setRange] = useState<ExpenseDateRange>("all");
  const [catFilter, setCatFilter] = useState<"All" | ExpenseCategory>("All");
  const [query, setQuery] = useState("");

  const filtered = useMemo(
    () =>
      filterExpenses(expenses, {
        range,
        category: catFilter,
        query,
      }),
    [expenses, range, catFilter, query]
  );

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, e) => sum + e.amount, 0),
    [filtered]
  );

  const todayTotal = useMemo(
    () =>
      filterExpenses(expenses, { range: "today", category: "All" }).reduce(
        (sum, e) => sum + e.amount,
        0
      ),
    [expenses]
  );

  const categoryBreakdown = useMemo(
    () => summarizeExpensesByCategory(filtered),
    [filtered]
  );

  const topCategory = categoryBreakdown[0];

  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!description.trim()) {
      setFormError("Please enter an expense description.");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError("Amount must be greater than zero.");
      return;
    }

    setFormError("");
    onAddExpense({
      date: new Date(`${date}T10:30:00`).toISOString(),
      category,
      description: description.trim(),
      amount: numericAmount,
      paymentMode,
    });
    setDescription("");
    setAmount("");
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Filtered Period Expenses</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatNpr(filteredTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {filtered.length} entr{filtered.length === 1 ? "y" : "ies"} matched
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Today&apos;s Operational Spend</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-rose-700 mt-1.5">
            {formatNpr(todayTotal)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Counter cash &amp; bank payouts</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-semibold text-slate-500">Top Expense Category</p>
          <p className="text-lg font-extrabold text-slate-900 mt-1.5 truncate">
            {topCategory ? topCategory.category : "—"}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {topCategory
              ? `${formatNpr(topCategory.total)} (${topCategory.sharePercent}%)`
              : "No expenses in range"}
          </p>
        </div>
      </div>

      {/* Add Expense Form + Category Share */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <form
          onSubmit={handleCreateExpense}
          className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="font-bold text-slate-900">Record Daily Expense</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Log electricity, staff transport, tea/snacks, maintenance, and other shop costs
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="expense-date"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Date
              </label>
              <input
                id="expense-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="expense-category"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Category
              </label>
              <select
                id="expense-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="expense-amount"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Amount (Rs.)
              </label>
              <input
                id="expense-amount"
                type="number"
                min="1"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="250"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="expense-mode"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Payment Mode
              </label>
              <select
                id="expense-mode"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as "Cash" | "QR / Bank")}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
              >
                <option value="Cash">Cash</option>
                <option value="QR / Bank">QR / Bank</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label
                htmlFor="expense-desc"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Description / Note
              </label>
              <input
                id="expense-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Tea & snacks for counter shift or NEA meter charge"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none px-3 text-sm text-slate-900"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 transition whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Expense</span>
              </button>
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
        </form>

        {/* Category Breakdown Summary */}
        <section
          aria-label="Expense breakdown by category"
          className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5"
        >
          <h3 className="font-bold text-slate-900 text-sm mb-3">Category Summary</h3>
          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No expense entries in the selected filter.
            </p>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map((item) => (
                <div key={item.category}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">
                      {item.category}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700 shrink-0">
                      {formatNprPlain(item.total)} ({item.sharePercent}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded"
                      style={{ width: `${Math.max(4, item.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Expense Ledger Table */}
      <section
        aria-label="Expense tracker ledger"
        className="bg-white rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start">
            {(
              [
                { id: "today", label: "Today" },
                { id: "week", label: "7 Days" },
                { id: "month", label: "This Month" },
                { id: "all", label: "All Time" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                  range === opt.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                aria-label="Search expenses"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search note…"
                className="min-h-[38px] rounded-lg border border-slate-200 focus:border-emerald-600 outline-none pl-8 pr-3 text-xs text-slate-900"
              />
            </div>

            <select
              aria-label="Filter expenses by category"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as "All" | ExpenseCategory)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-600"
            >
              <option value="All">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Expense ID</th>
                <th className="text-left px-3 py-2.5 font-semibold">Date</th>
                <th className="text-left px-3 py-2.5 font-semibold">Category</th>
                <th className="text-left px-3 py-2.5 font-semibold">Description</th>
                <th className="text-left px-3 py-2.5 font-semibold">Mode</th>
                <th className="text-right px-3 py-2.5 font-semibold">Amount</th>
                <th className="px-3 py-2.5 w-12">
                  <span className="sr-only">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No expenses found for this date range or category.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                      {exp.id}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDate(exp.date)}
                    </td>
                    <td className="px-3 py-2.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {exp.category}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{exp.description}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {exp.paymentMode}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatNprPlain(exp.amount)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(exp.id)}
                        aria-label={`Delete expense ${exp.id}`}
                        className="h-8 w-8 inline-grid place-items-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200">
                <tr>
                  <td colSpan={5} className="px-4 py-2.5 text-xs font-bold text-slate-700">
                    Total ({filtered.length} entries)
                  </td>
                  <td className="px-3 py-2.5 text-right font-extrabold font-mono tabular-nums text-slate-900">
                    {formatNpr(filteredTotal)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}
