import { relations } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  passwordHash: text("password_hash"),
  role: text("role").notNull().default("owner"), // 'platform_admin' | 'owner'
  emailVerified: boolean("email_verified").notNull().default(false),
  verificationTokenHash: text("verification_token_hash"),
  verificationExpiresAt: timestamp("verification_expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const shops = pgTable("shops", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  shopCode: text("shop_code").notNull().unique(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  phone: text("phone").notNull(),
  crNumber: text("cr_number").notNull(),
  logoUrl: text("logo_url").notNull().default(""),
  billFooter: text("bill_footer")
    .notNull()
    .default("Thank you for shopping! Goods once sold will not be taken back."),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id")
    .references(() => shops.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  planName: text("plan_name").notNull().default("30-Day Free Trial"),
  status: text("status").notNull().default("trialing"), // 'trialing' | 'active' | 'expired' | 'suspended'
  trialStartsAt: timestamp("trial_starts_at").defaultNow().notNull(),
  trialEndsAt: timestamp("trial_ends_at").notNull(),
  currentPeriodEndsAt: timestamp("current_period_ends_at"),
  lastPaymentProvider: text("last_payment_provider"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const activationKeys = pgTable("activation_keys", {
  id: serial("id").primaryKey(),
  keyCode: text("key_code").notNull().unique(),
  shopId: integer("shop_id").references(() => shops.id, { onDelete: "set null" }),
  durationDays: integer("duration_days").notNull().default(30),
  planLabel: text("plan_label").notNull().default("Monthly Pro"),
  status: text("status").notNull().default("unused"), // 'unused' | 'redeemed' | 'revoked'
  redeemedAt: timestamp("redeemed_at"),
  createdByEmail: text("created_by_email").notNull().default("platform"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const billingTransactions = pgTable("billing_transactions", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id")
    .references(() => shops.id, { onDelete: "cascade" })
    .notNull(),
  provider: text("provider").notNull(), // 'esewa' | 'khalti' | 'stripe' | 'activation_key' | 'manual'
  referenceId: text("reference_id").notNull().unique(),
  amountNpr: doublePrecision("amount_npr").notNull().default(0),
  currency: text("currency").notNull().default("NPR"),
  durationDays: integer("duration_days").notNull().default(30),
  status: text("status").notNull().default("completed"), // 'pending' | 'completed' | 'failed'
  paidAt: timestamp("paid_at").defaultNow().notNull(),
});

export const adminAccounts = pgTable(
  "admin_accounts",
  {
    id: serial("id").primaryKey(),
    shopId: integer("shop_id")
      .references(() => shops.id, { onDelete: "cascade" })
      .notNull(),
    username: text("username").notNull(),
    displayName: text("display_name").notNull(),
    role: text("role").notNull().default("Store Admin"),
    passwordHash: text("password_hash").notNull(),
    pinHash: text("pin_hash"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("admin_accounts_shop_username_idx").on(table.shopId, table.username),
  ]
);

export const staffMembers = pgTable(
  "staff_members",
  {
    id: serial("id").primaryKey(),
    shopId: integer("shop_id")
      .references(() => shops.id, { onDelete: "cascade" })
      .notNull(),
    staffCode: text("staff_code").notNull(),
    name: text("name").notNull(),
    role: text("role").notNull().default("Cashier"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("staff_members_shop_code_idx").on(table.shopId, table.staffCode),
  ]
);

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    shopId: integer("shop_id")
      .references(() => shops.id, { onDelete: "cascade" })
      .notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    price: doublePrecision("price").notNull(),
    costPrice: doublePrecision("cost_price").notNull(),
    unit: text("unit").notNull(),
    category: text("category").notNull(),
    stock: integer("stock").notNull().default(0),
    reorderLevel: integer("reorder_level").notNull().default(15),
    supplierName: text("supplier_name").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("products_shop_code_idx").on(table.shopId, table.code)]
);

export const vendors = pgTable(
  "vendors",
  {
    id: serial("id").primaryKey(),
    shopId: integer("shop_id")
      .references(() => shops.id, { onDelete: "cascade" })
      .notNull(),
    vendorCode: text("vendor_code").notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull(),
    pan: text("pan").notNull(),
    totalPurchased: doublePrecision("total_purchased").notNull().default(0),
    totalPaid: doublePrecision("total_paid").notNull().default(0),
    lastPaymentDate: timestamp("last_payment_date"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("vendors_shop_code_idx").on(table.shopId, table.vendorCode),
  ]
);

export const saleBills = pgTable(
  "sale_bills",
  {
    id: serial("id").primaryKey(),
    shopId: integer("shop_id")
      .references(() => shops.id, { onDelete: "cascade" })
      .notNull(),
    billNo: text("bill_no").notNull(),
    date: timestamp("date").defaultNow().notNull(),
    staffId: text("staff_id").notNull(),
    staffName: text("staff_name").notNull(),
    subtotal: doublePrecision("subtotal").notNull(),
    discount: doublePrecision("discount").notNull().default(0),
    total: doublePrecision("total").notNull(),
    payment: text("payment").notNull(),
    tendered: doublePrecision("tendered").notNull(),
    change: doublePrecision("change").notNull().default(0),
  },
  (table) => [
    uniqueIndex("sale_bills_shop_billno_idx").on(table.shopId, table.billNo),
  ]
);

export const saleBillItems = pgTable("sale_bill_items", {
  id: serial("id").primaryKey(),
  billId: integer("bill_id")
    .references(() => saleBills.id, { onDelete: "cascade" })
    .notNull(),
  productCode: text("product_code").notNull(),
  productName: text("product_name").notNull(),
  price: doublePrecision("price").notNull(),
  unit: text("unit").notNull(),
  qty: integer("qty").notNull(),
});

export const purchases = pgTable(
  "purchases",
  {
    id: serial("id").primaryKey(),
    shopId: integer("shop_id")
      .references(() => shops.id, { onDelete: "cascade" })
      .notNull(),
    purchaseCode: text("purchase_code").notNull(),
    billNo: text("bill_no").notNull(),
    date: timestamp("date").defaultNow().notNull(),
    vendorCode: text("vendor_code").notNull(),
    vendorName: text("vendor_name").notNull(),
    totalAmount: doublePrecision("total_amount").notNull(),
    paidAmount: doublePrecision("paid_amount").notNull().default(0),
    paymentStatus: text("payment_status").notNull(),
  },
  (table) => [
    uniqueIndex("purchases_shop_code_idx").on(table.shopId, table.purchaseCode),
  ]
);

export const purchaseLines = pgTable("purchase_lines", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id")
    .references(() => purchases.id, { onDelete: "cascade" })
    .notNull(),
  productCode: text("product_code").notNull(),
  productName: text("product_name").notNull(),
  qty: integer("qty").notNull(),
  buyingPrice: doublePrecision("buying_price").notNull(),
  unit: text("unit").notNull(),
});

export const salesReturns = pgTable("sales_returns", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id")
    .references(() => shops.id, { onDelete: "cascade" })
    .notNull(),
  returnCode: text("return_code").notNull(),
  date: timestamp("date").defaultNow().notNull(),
  originalBillNo: text("original_bill_no").notNull(),
  productCode: text("product_code").notNull(),
  productName: text("product_name").notNull(),
  qty: integer("qty").notNull(),
  unitPrice: doublePrecision("unit_price").notNull(),
  totalAmount: doublePrecision("total_amount").notNull(),
  returnType: text("return_type").notNull(),
  reason: text("reason").notNull(),
});

export const purchaseReturns = pgTable("purchase_returns", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id")
    .references(() => shops.id, { onDelete: "cascade" })
    .notNull(),
  returnCode: text("return_code").notNull(),
  date: timestamp("date").defaultNow().notNull(),
  vendorCode: text("vendor_code").notNull(),
  vendorName: text("vendor_name").notNull(),
  purchaseBillNo: text("purchase_bill_no").notNull(),
  productCode: text("product_code").notNull(),
  productName: text("product_name").notNull(),
  qty: integer("qty").notNull(),
  unitCost: doublePrecision("unit_cost").notNull(),
  totalCredit: doublePrecision("total_credit").notNull(),
  reason: text("reason").notNull(),
});

export const vendorPayments = pgTable("vendor_payments", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id")
    .references(() => shops.id, { onDelete: "cascade" })
    .notNull(),
  paymentCode: text("payment_code").notNull(),
  date: timestamp("date").defaultNow().notNull(),
  vendorCode: text("vendor_code").notNull(),
  vendorName: text("vendor_name").notNull(),
  amount: doublePrecision("amount").notNull(),
  mode: text("mode").notNull(),
  reference: text("reference").notNull(),
});

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id")
    .references(() => shops.id, { onDelete: "cascade" })
    .notNull(),
  expenseCode: text("expense_code").notNull(),
  date: timestamp("date").defaultNow().notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  amount: doublePrecision("amount").notNull(),
  paymentMode: text("payment_mode").notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  shops: many(shops),
}));

export const shopsRelations = relations(shops, ({ one, many }) => ({
  owner: one(users, {
    fields: [shops.ownerId],
    references: [users.id],
  }),
  subscription: one(subscriptions, {
    fields: [shops.id],
    references: [subscriptions.shopId],
  }),
  activationKeys: many(activationKeys),
  billingTransactions: many(billingTransactions),
  staffMembers: many(staffMembers),
  products: many(products),
  vendors: many(vendors),
  saleBills: many(saleBills),
  purchases: many(purchases),
  expenses: many(expenses),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  shop: one(shops, {
    fields: [subscriptions.shopId],
    references: [shops.id],
  }),
}));

export const saleBillsRelations = relations(saleBills, ({ many }) => ({
  items: many(saleBillItems),
}));

export const saleBillItemsRelations = relations(saleBillItems, ({ one }) => ({
  bill: one(saleBills, {
    fields: [saleBillItems.billId],
    references: [saleBills.id],
  }),
}));

export const purchasesRelations = relations(purchases, ({ many }) => ({
  items: many(purchaseLines),
}));

export const purchaseLinesRelations = relations(purchaseLines, ({ one }) => ({
  purchase: one(purchases, {
    fields: [purchaseLines.purchaseId],
    references: [purchases.id],
  }),
}));
