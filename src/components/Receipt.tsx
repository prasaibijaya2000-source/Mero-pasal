import React from "react";
import ReactDOM from "react-dom";
import { MART } from "../data/martData";
import type { Bill, StaffMember } from "../types/pos";
import { isSafeDisplayImageUrl, type ShopBillConfig } from "../utils/api";
import { computeEodSummary, formatDate, formatNprPlain, formatTime } from "../utils/posMath";

interface PrintPortalProps {
  node: React.ReactNode;
}

export function PrintPortal({ node }: PrintPortalProps) {
  const host = typeof document !== "undefined" ? document.getElementById("print-root") : null;
  if (!host || !node) return null;
  return ReactDOM.createPortal(node, host);
}

interface ReceiptProps {
  bill: Bill;
  billConfig?: ShopBillConfig | null;
}

export function Receipt({ bill, billConfig }: ReceiptProps) {
  const dash = <div className="border-t border-dashed border-black my-1.5" />;
  const shopName = billConfig?.name || MART.name;
  const shopAddress = billConfig?.address || MART.address;
  const shopPhone = billConfig?.phone || MART.phone;
  const shopCr = billConfig?.crNumber || MART.pan;
  const footerText =
    billConfig?.billFooter || "Goods once sold will not be taken back.";
  const showLogo = isSafeDisplayImageUrl(billConfig?.logoUrl);

  return (
    <div
      className="receipt bg-white text-black mx-auto font-mono"
      style={{
        width: "80mm",
        padding: "5mm 4mm",
        fontSize: "11px",
        lineHeight: 1.4,
      }}
    >
      <div className="text-center">
        {showLogo && billConfig?.logoUrl && (
          <img
            src={billConfig.logoUrl}
            alt={`${shopName} logo`}
            className="h-10 w-auto max-w-[44mm] object-contain mx-auto mb-1"
          />
        )}
        <div className="text-[15px] font-extrabold tracking-wide">{shopName}</div>
        <div>{shopAddress}</div>
        <div>Tel: {shopPhone}</div>
        <div>PAN / CR: {shopCr}</div>
      </div>

      {dash}
      <div className="flex justify-between">
        <span>Bill No</span>
        <span className="tabular-nums">{bill.billNo}</span>
      </div>
      <div className="flex justify-between">
        <span>Date</span>
        <span className="tabular-nums">
          {formatDate(bill.date)} {formatTime(bill.date)}
        </span>
      </div>
      <div className="flex justify-between">
        <span>Cashier</span>
        <span>{bill.staffName}</span>
      </div>
      {dash}

      {bill.items.map((item, idx) => (
        <div key={`${item.code}-${idx}`} className="mb-1">
          <div className="break-words">{item.name}</div>
          <div className="flex justify-between tabular-nums">
            <span>
              {item.qty} {item.unit} x {item.price.toFixed(2)}
            </span>
            <span>{(item.qty * item.price).toFixed(2)}</span>
          </div>
        </div>
      ))}

      {dash}
      <div className="flex justify-between tabular-nums">
        <span>Subtotal</span>
        <span>{formatNprPlain(bill.subtotal)}</span>
      </div>
      {bill.discount > 0 && (
        <div className="flex justify-between tabular-nums">
          <span>Discount</span>
          <span>-{formatNprPlain(bill.discount)}</span>
        </div>
      )}
      {dash}
      <div className="flex justify-between text-[14px] font-extrabold tabular-nums">
        <span>TOTAL</span>
        <span>Rs. {formatNprPlain(bill.total)}</span>
      </div>
      {dash}
      <div className="flex justify-between">
        <span>Payment</span>
        <span>{bill.payment}</span>
      </div>
      {bill.payment === "Cash" && (
        <>
          <div className="flex justify-between tabular-nums">
            <span>Tendered</span>
            <span>{formatNprPlain(bill.tendered)}</span>
          </div>
          <div className="flex justify-between tabular-nums">
            <span>Change</span>
            <span>{formatNprPlain(bill.change)}</span>
          </div>
        </>
      )}
      {dash}

      <div className="text-center mt-1">
        <div className="font-bold">Thank you for shopping!</div>
        <div className="text-[10px] mt-0.5">{footerText}</div>
      </div>
    </div>
  );
}

interface EodPrintSlipProps {
  staff: StaffMember;
  bills: Bill[];
  billConfig?: ShopBillConfig | null;
}

export function EodPrintSlip({ staff, bills, billConfig }: EodPrintSlipProps) {
  const summary = computeEodSummary(bills, staff.id);
  const dash = <div className="border-t border-dashed border-black my-1.5" />;
  const shopName = billConfig?.name || MART.name;

  return (
    <div
      className="receipt bg-white text-black mx-auto font-mono"
      style={{
        width: "80mm",
        padding: "5mm 4mm",
        fontSize: "11px",
        lineHeight: 1.4,
      }}
    >
      <div className="text-center">
        <div className="text-[14px] font-extrabold">{shopName}</div>
        <div className="font-bold">EOD SALES REPORT</div>
        <div>{new Date().toLocaleString("en-GB")}</div>
      </div>
      {dash}
      <div className="flex justify-between">
        <span>Staff</span>
        <span>{staff.name}</span>
      </div>
      <div className="flex justify-between">
        <span>Staff ID</span>
        <span>{staff.id}</span>
      </div>
      {dash}
      <div className="flex justify-between tabular-nums">
        <span>Transactions</span>
        <span>{summary.transactions.length}</span>
      </div>
      <div className="flex justify-between tabular-nums">
        <span>Cash</span>
        <span>{formatNprPlain(summary.cashTotal)}</span>
      </div>
      <div className="flex justify-between tabular-nums">
        <span>QR / Digital</span>
        <span>{formatNprPlain(summary.qrTotal)}</span>
      </div>
      {dash}
      <div className="flex justify-between font-bold tabular-nums">
        <span>TOTAL COLLECTED</span>
        <span>Rs. {formatNprPlain(summary.totalSales)}</span>
      </div>
      {dash}
      {summary.transactions.map((bill) => (
        <div key={bill.billNo} className="flex justify-between tabular-nums">
          <span>
            {bill.billNo.slice(-4)} {formatTime(bill.date)}
          </span>
          <span>{formatNprPlain(bill.total)}</span>
        </div>
      ))}
      {dash}
      <div className="text-center mt-2">Signature: ________________</div>
    </div>
  );
}
