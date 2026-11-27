import { eq, sql } from "drizzle-orm";
import {
  createSeedData,
  INITIAL_INVENTORY,
  INITIAL_VENDORS,
  MART,
  STAFF,
} from "../data/martData.ts";
import { addDays, TRIAL_DAYS } from "../utils/saasLogic.ts";
import { db } from "./index.ts";
import {
  expenses,
  products,
  purchaseLines,
  purchaseReturns,
  purchases,
  saleBillItems,
  saleBills,
  salesReturns,
  shops,
  staffMembers,
  subscriptions,
  users,
  vendorPayments,
  vendors,
} from "./schema.ts";

export function isPlatformAdminEmail(email: string): boolean {
  const configured = (
    process.env.PLATFORM_ADMIN_EMAIL || "prasaibijaya2000@gmail.com"
  )
    .trim()
    .toLowerCase();
  return email.trim().toLowerCase() === configured;
}

export async function getOrCreateFirebaseUser(params: {
  uid: string;
  email: string;
  name: string;
}) {
  try {
    const cleanEmail = params.email.trim().toLowerCase();
    const role = isPlatformAdminEmail(cleanEmail) ? "platform_admin" : "owner";

    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existingByEmail[0]) {
      const updated = await db
        .update(users)
        .set({
          uid: params.uid,
          name: existingByEmail[0].name || params.name,
          emailVerified: true,
          role: existingByEmail[0].role === "platform_admin" ? "platform_admin" : role,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return updated[0];
    }

    const upserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: cleanEmail,
        name: params.name.trim() || cleanEmail.split("@")[0] || "Shop Owner",
        phone: "",
        role,
        emailVerified: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          emailVerified: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    return upserted[0];
  } catch (error) {
    console.error("Failed to upsert Firebase user:", error);
    throw new Error("Database query failed. Please try again later.", {
      cause: error,
    });
  }
}

export async function seedShopStarterData(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db,
  shopId: number,
  includeHistory: boolean = false
): Promise<void> {
  try {
    await tx.insert(staffMembers).values(
      STAFF.map((s) => ({
        shopId,
        staffCode: s.id,
        name: s.name,
        role: s.role,
        active: true,
      }))
    );

    await tx.insert(products).values(
      INITIAL_INVENTORY.map((p) => ({
        shopId,
        code: p.code,
        name: p.name,
        price: p.price,
        costPrice: p.costPrice,
        unit: p.unit,
        category: p.cat,
        stock: p.stock,
        reorderLevel: p.reorderLevel,
        supplierName: p.supplierName,
      }))
    );

    await tx.insert(vendors).values(
      INITIAL_VENDORS.map((v) => ({
        shopId,
        vendorCode: v.id,
        name: v.name,
        phone: v.phone,
        address: v.address,
        pan: v.pan,
        totalPurchased: includeHistory ? v.totalPurchased : 0,
        totalPaid: includeHistory ? v.totalPaid : 0,
        lastPaymentDate:
          includeHistory && v.lastPaymentDate ? new Date(v.lastPaymentDate) : null,
      }))
    );

    if (!includeHistory) {
      return;
    }

    const seed = createSeedData(new Date());

    for (const bill of seed.bills) {
      const insertedBill = await tx
        .insert(saleBills)
        .values({
          shopId,
          billNo: bill.billNo,
          date: new Date(bill.date),
          staffId: bill.staffId,
          staffName: bill.staffName,
          subtotal: bill.subtotal,
          discount: bill.discount,
          total: bill.total,
          payment: bill.payment,
          tendered: bill.tendered,
          change: bill.change,
        })
        .returning();

      if (insertedBill[0] && bill.items.length > 0) {
        await tx.insert(saleBillItems).values(
          bill.items.map((item) => ({
            billId: insertedBill[0].id,
            productCode: item.code,
            productName: item.name,
            price: item.price,
            unit: item.unit,
            qty: item.qty,
          }))
        );
      }
    }

    for (const p of seed.purchases) {
      const insertedPurchase = await tx
        .insert(purchases)
        .values({
          shopId,
          purchaseCode: p.id,
          billNo: p.billNo,
          date: new Date(p.date),
          vendorCode: p.vendorId,
          vendorName: p.vendorName,
          totalAmount: p.totalAmount,
          paidAmount: p.paidAmount,
          paymentStatus: p.paymentStatus,
        })
        .returning();

      if (insertedPurchase[0] && p.items.length > 0) {
        await tx.insert(purchaseLines).values(
          p.items.map((item) => ({
            purchaseId: insertedPurchase[0].id,
            productCode: item.code,
            productName: item.name,
            qty: item.qty,
            buyingPrice: item.buyingPrice,
            unit: item.unit,
          }))
        );
      }
    }

    if (seed.salesReturns.length > 0) {
      await tx.insert(salesReturns).values(
        seed.salesReturns.map((r) => ({
          shopId,
          returnCode: r.id,
          date: new Date(r.date),
          originalBillNo: r.originalBillNo,
          productCode: r.productCode,
          productName: r.productName,
          qty: r.qty,
          unitPrice: r.unitPrice,
          totalAmount: r.totalAmount,
          returnType: r.returnType,
          reason: r.reason,
        }))
      );
    }

    if (seed.purchaseReturns.length > 0) {
      await tx.insert(purchaseReturns).values(
        seed.purchaseReturns.map((r) => ({
          shopId,
          returnCode: r.id,
          date: new Date(r.date),
          vendorCode: r.vendorId,
          vendorName: r.vendorName,
          purchaseBillNo: r.purchaseBillNo,
          productCode: r.productCode,
          productName: r.productName,
          qty: r.qty,
          unitCost: r.unitCost,
          totalCredit: r.totalCredit,
          reason: r.reason,
        }))
      );
    }

    if (seed.vendorPayments.length > 0) {
      await tx.insert(vendorPayments).values(
        seed.vendorPayments.map((pay) => ({
          shopId,
          paymentCode: pay.id,
          date: new Date(pay.date),
          vendorCode: pay.vendorId,
          vendorName: pay.vendorName,
          amount: pay.amount,
          mode: pay.mode,
          reference: pay.reference,
        }))
      );
    }

    if (seed.expenses.length > 0) {
      await tx.insert(expenses).values(
        seed.expenses.map((exp) => ({
          shopId,
          expenseCode: exp.id,
          date: new Date(exp.date),
          category: exp.category,
          description: exp.description,
          amount: exp.amount,
          paymentMode: exp.paymentMode,
        }))
      );
    }
  } catch (error) {
    console.error("Failed to seed shop starter data:", error);
    throw new Error("Database operation failed while initializing shop catalog.", {
      cause: error,
    });
  }
}

let defaultDemoShopPromise: Promise<number> | null = null;

export async function ensureDefaultShopExists(): Promise<number> {
  if (!defaultDemoShopPromise) {
    defaultDemoShopPromise = ensureDefaultShopInternal().catch((err) => {
      defaultDemoShopPromise = null;
      throw err;
    });
  }
  return defaultDemoShopPromise;
}

async function ensureDefaultShopInternal(): Promise<number> {
  try {
    const existing = await db
      .select()
      .from(shops)
      .where(eq(shops.shopCode, "MART-1001"))
      .limit(1);

    if (existing[0]) {
      return existing[0].id;
    }

    const existingAny = await db.select().from(shops).limit(1);
    if (existingAny[0]) {
      return existingAny[0].id;
    }

    const platformEmail = (
      process.env.PLATFORM_ADMIN_EMAIL || "prasaibijaya2000@gmail.com"
    )
      .trim()
      .toLowerCase();

    return await db.transaction(async (tx) => {
      const existingCheck = await tx
        .select()
        .from(shops)
        .where(eq(shops.shopCode, "MART-1001"))
        .limit(1);
      if (existingCheck[0]) {
        return existingCheck[0].id;
      }

      const ownerUpsert = await tx
        .insert(users)
        .values({
          uid: `system:${platformEmail}`,
          email: platformEmail,
          name: "Platform Owner",
          phone: MART.phone,
          role: "platform_admin",
          emailVerified: true,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { updatedAt: new Date() },
        })
        .returning();

      const ownerId = ownerUpsert[0].id;
      const now = new Date();
      const insertedShop = await tx
        .insert(shops)
        .values({
          ownerId,
          shopCode: "MART-1001",
          name: MART.name,
          address: MART.address,
          phone: MART.phone,
          crNumber: MART.pan,
          logoUrl: "",
          billFooter: "Thank you for shopping! Goods once sold will not be taken back.",
          isActive: true,
        })
        .returning();

      const shopId = insertedShop[0].id;

      await tx.insert(subscriptions).values({
        shopId,
        planName: "30-Day Free Trial",
        status: "trialing",
        trialStartsAt: now,
        trialEndsAt: addDays(now, TRIAL_DAYS),
      });

      await seedShopStarterData(tx, shopId, true);
      return shopId;
    });
  } catch (error) {
    console.error("Failed to ensure default shop exists:", error);
    throw new Error("Database query failed. Please try again later.", {
      cause: error,
    });
  }
}

export async function generateNextShopCode(): Promise<string> {
  try {
    const countRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(shops);
    const nextNum = 1001 + (countRes[0]?.count ?? 0);
    return `MART-${nextNum}`;
  } catch (error) {
    console.error("Failed to compute next shop code:", error);
    throw new Error("Database query failed. Please try again later.", {
      cause: error,
    });
  }
}
