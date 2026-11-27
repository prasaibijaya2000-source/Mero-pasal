import { desc, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { db } from "../../src/db/index.ts";
import { expenses, products, saleBills, vendors } from "../../src/db/schema.ts";
import { sanitizeCsvCell } from "../security";

export type ReportType = "sales" | "stock" | "expenses" | "vendors";

interface TableExportData {
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

async function loadReportRows(
  shopId: number,
  type: ReportType
): Promise<TableExportData> {
  if (type === "sales") {
    const bills = await db
      .select()
      .from(saleBills)
      .where(eq(saleBills.shopId, shopId))
      .orderBy(desc(saleBills.date));
    return {
      sheetName: "Sales Bills",
      headers: [
        "Bill No",
        "Date",
        "Cashier ID",
        "Cashier Name",
        "Subtotal (NPR)",
        "Discount (NPR)",
        "Total (NPR)",
        "Payment Mode",
      ],
      rows: bills.map((b) => [
        b.billNo,
        b.date.toISOString().slice(0, 16).replace("T", " "),
        b.staffId,
        b.staffName,
        b.subtotal,
        b.discount,
        b.total,
        b.payment,
      ]),
    };
  }

  if (type === "stock") {
    const items = await db
      .select()
      .from(products)
      .where(eq(products.shopId, shopId))
      .orderBy(products.name);
    return {
      sheetName: "Inventory Stock",
      headers: [
        "Barcode",
        "Product Name",
        "Category",
        "Unit",
        "Stock Qty",
        "Reorder Level",
        "Cost Price (NPR)",
        "Selling Price (NPR)",
        "Supplier",
      ],
      rows: items.map((p) => [
        p.code,
        p.name,
        p.category,
        p.unit,
        p.stock,
        p.reorderLevel,
        p.costPrice,
        p.price,
        p.supplierName,
      ]),
    };
  }

  if (type === "expenses") {
    const expRows = await db
      .select()
      .from(expenses)
      .where(eq(expenses.shopId, shopId))
      .orderBy(desc(expenses.date));
    return {
      sheetName: "Expenses",
      headers: ["Expense ID", "Date", "Category", "Description", "Mode", "Amount (NPR)"],
      rows: expRows.map((e) => [
        e.expenseCode,
        e.date.toISOString().slice(0, 10),
        e.category,
        e.description,
        e.paymentMode,
        e.amount,
      ]),
    };
  }

  const vendorRows = await db
    .select()
    .from(vendors)
    .where(eq(vendors.shopId, shopId))
    .orderBy(vendors.name);
  return {
    sheetName: "Vendor Khata",
    headers: [
      "Vendor ID",
      "Vendor Name",
      "Phone",
      "PAN",
      "Address",
      "Total Purchased (NPR)",
      "Total Paid (NPR)",
      "Pending Payable (NPR)",
    ],
    rows: vendorRows.map((v) => [
      v.vendorCode,
      v.name,
      v.phone,
      v.pan,
      v.address,
      v.totalPurchased,
      v.totalPaid,
      Math.max(0, v.totalPurchased - v.totalPaid),
    ]),
  };
}

export async function generateExcelReportBuffer(
  shopId: number,
  type: ReportType
): Promise<Buffer> {
  const data = await loadReportRows(shopId, type);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Mart POS SaaS";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(data.sheetName);
  const headerRow = sheet.addRow(data.headers);
  headerRow.font = { bold: true };
  for (const row of data.rows) {
    sheet.addRow(row);
  }

  sheet.columns.forEach((col) => {
    col.width = 20;
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateCsvReportString(
  shopId: number,
  type: ReportType
): Promise<string> {
  const data = await loadReportRows(shopId, type);
  const lines = [
    data.headers.map(sanitizeCsvCell).join(","),
    ...data.rows.map((r) => r.map(sanitizeCsvCell).join(",")),
  ];
  return lines.join("\n");
}
