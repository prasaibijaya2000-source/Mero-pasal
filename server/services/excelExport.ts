import type { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import { sanitizeCsvCell } from "../security";

export type ReportType = "sales" | "stock" | "expenses" | "vendors";

async function collectReportRows(prisma: PrismaClient, type: ReportType): Promise<{
  title: string;
  columns: Array<{ header: string; key: string; width: number }>;
  rows: Array<Record<string, string | number>>;
}> {
  if (type === "sales") {
    const bills = await prisma.saleBill.findMany({
      include: { items: true },
      orderBy: { date: "desc" },
    });
    return {
      title: "Sales Bills Report",
      columns: [
        { header: "Bill No", key: "billNo", width: 22 },
        { header: "Date & Time", key: "date", width: 22 },
        { header: "Cashier ID", key: "staffId", width: 12 },
        { header: "Cashier Name", key: "staffName", width: 18 },
        { header: "Item Count", key: "itemCount", width: 12 },
        { header: "Subtotal (Rs.)", key: "subtotal", width: 15 },
        { header: "Discount (Rs.)", key: "discount", width: 15 },
        { header: "Grand Total (Rs.)", key: "total", width: 16 },
        { header: "Payment Mode", key: "payment", width: 14 },
      ],
      rows: bills.map((b) => ({
        billNo: b.billNo,
        date: b.date.toISOString().replace("T", " ").slice(0, 19),
        staffId: b.staffId,
        staffName: b.staffName,
        itemCount: b.items.reduce((sum, item) => sum + item.qty, 0),
        subtotal: b.subtotal,
        discount: b.discount,
        total: b.total,
        payment: b.payment,
      })),
    };
  }

  if (type === "stock") {
    const products = await prisma.product.findMany({ orderBy: { id: "asc" } });
    return {
      title: "Inventory Stock Report",
      columns: [
        { header: "Barcode", key: "code", width: 18 },
        { header: "Product Name", key: "name", width: 28 },
        { header: "Category", key: "category", width: 16 },
        { header: "Unit", key: "unit", width: 10 },
        { header: "Cost Price (Rs.)", key: "costPrice", width: 16 },
        { header: "Selling Price (Rs.)", key: "price", width: 18 },
        { header: "Current Stock", key: "stock", width: 14 },
        { header: "Reorder Level", key: "reorderLevel", width: 14 },
        { header: "Stock Value (Rs.)", key: "stockValue", width: 16 },
        { header: "Supplier", key: "supplierName", width: 26 },
      ],
      rows: products.map((p) => ({
        code: p.code,
        name: p.name,
        category: p.category,
        unit: p.unit,
        costPrice: p.costPrice,
        price: p.price,
        stock: p.stock,
        reorderLevel: p.reorderLevel,
        stockValue: Number((p.stock * p.costPrice).toFixed(2)),
        supplierName: p.supplierName,
      })),
    };
  }

  if (type === "expenses") {
    const expenses = await prisma.expense.findMany({ orderBy: { date: "desc" } });
    return {
      title: "Operational Expenses Report",
      columns: [
        { header: "Expense ID", key: "id", width: 14 },
        { header: "Date", key: "date", width: 22 },
        { header: "Category", key: "category", width: 18 },
        { header: "Description", key: "description", width: 38 },
        { header: "Payment Mode", key: "paymentMode", width: 14 },
        { header: "Amount (Rs.)", key: "amount", width: 15 },
      ],
      rows: expenses.map((e) => ({
        id: e.id,
        date: e.date.toISOString().replace("T", " ").slice(0, 19),
        category: e.category,
        description: e.description,
        paymentMode: e.paymentMode,
        amount: e.amount,
      })),
    };
  }

  const vendors = await prisma.vendor.findMany({ orderBy: { id: "asc" } });
  return {
    title: "Vendor Khata Ledger Report",
    columns: [
      { header: "Vendor ID", key: "id", width: 12 },
      { header: "Vendor Name", key: "name", width: 28 },
      { header: "Phone", key: "phone", width: 16 },
      { header: "Address", key: "address", width: 24 },
      { header: "PAN", key: "pan", width: 14 },
      { header: "Total Purchased (Rs.)", key: "totalPurchased", width: 20 },
      { header: "Total Paid (Rs.)", key: "totalPaid", width: 18 },
      { header: "Pending Payable (Rs.)", key: "pendingBalance", width: 20 },
      { header: "Last Payment", key: "lastPaymentDate", width: 20 },
    ],
    rows: vendors.map((v) => ({
      id: v.id,
      name: v.name,
      phone: v.phone,
      address: v.address,
      pan: v.pan,
      totalPurchased: v.totalPurchased,
      totalPaid: v.totalPaid,
      pendingBalance: Math.max(0, v.totalPurchased - v.totalPaid),
      lastPaymentDate: v.lastPaymentDate
        ? v.lastPaymentDate.toISOString().slice(0, 10)
        : "—",
    })),
  };
}

export async function generateExcelReportBuffer(
  prisma: PrismaClient,
  type: ReportType
): Promise<Buffer> {
  const { title, columns, rows } = await collectReportRows(prisma, type);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Shree Ganesh Mart Admin";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(title.slice(0, 31));
  sheet.columns = columns;

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF059669" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 22;

  for (const row of rows) {
    sheet.addRow(row);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateCsvReportString(
  prisma: PrismaClient,
  type: ReportType
): Promise<string> {
  const { columns, rows } = await collectReportRows(prisma, type);
  const headerLine = columns.map((c) => sanitizeCsvCell(c.header)).join(",");
  const dataLines = rows.map((row) =>
    columns.map((c) => sanitizeCsvCell(row[c.key])).join(",")
  );
  return [headerLine, ...dataLines].join("\r\n");
}
