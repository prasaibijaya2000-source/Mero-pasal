import type {
  Bill,
  ExpenseCategory,
  ExpenseRecord,
  InventoryProduct,
  MartConfig,
  Product,
  ProductCategory,
  PurchaseRecord,
  PurchaseReturnRecord,
  SalesReturnRecord,
  StaffMember,
  Vendor,
  VendorPaymentRecord,
} from "../types/pos";

export const MART: MartConfig = {
  name: "SHREE GANESH MART",
  shortCode: "SG",
  address: "Lakeside Rd-6, Pokhara, Nepal",
  city: "Pokhara",
  phone: "061-460123",
  pan: "301234567",
};

export const ADMIN_DEMO_CREDENTIALS = {
  username: "admin",
  password: "password",
  pin: "2026",
  displayName: "Anita Gurung",
  role: "Store Admin",
} as const;

export const STAFF: StaffMember[] = [
  { id: "STF-001", name: "Sita Sharma", role: "Cashier" },
  { id: "STF-002", name: "Ramesh Thapa", role: "Cashier" },
  { id: "STF-003", name: "Anita Gurung", role: "Supervisor" },
];

export const CATEGORIES: ReadonlyArray<"All" | ProductCategory> = [
  "All",
  "Fresh",
  "Grocery",
  "Dairy",
  "Snacks",
  "Beverage",
  "Bakery",
  "Personal Care",
  "Household",
];

export const PRODUCT_CATEGORIES: ReadonlyArray<ProductCategory> = [
  "Fresh",
  "Grocery",
  "Dairy",
  "Snacks",
  "Beverage",
  "Bakery",
  "Personal Care",
  "Household",
];

export const EXPENSE_CATEGORIES: ReadonlyArray<ExpenseCategory> = [
  "Electricity",
  "Staff Transport",
  "Tea & Snacks",
  "Maintenance",
  "Rent & Utilities",
  "Packaging",
  "Other",
];

export const PRODUCTS: Product[] = [
  { code: "8901234500011", name: "Wai Wai Noodles 75g", price: 25, unit: "pkt", cat: "Snacks" },
  { code: "8901234500028", name: "Rara Noodles 80g", price: 30, unit: "pkt", cat: "Snacks" },
  { code: "8901234500035", name: "Basmati Rice 1kg", price: 185, unit: "kg", cat: "Grocery" },
  { code: "8901234500042", name: "Sona Mansuli Rice 5kg", price: 780, unit: "bag", cat: "Grocery" },
  { code: "8901234500059", name: "Toor Dal 1kg", price: 215, unit: "kg", cat: "Grocery" },
  { code: "8901234500066", name: "Mustard Oil 1L", price: 320, unit: "ltr", cat: "Grocery" },
  { code: "8901234500073", name: "Sunflower Oil 1L", price: 265, unit: "ltr", cat: "Grocery" },
  { code: "8901234500080", name: "Sugar 1kg", price: 105, unit: "kg", cat: "Grocery" },
  { code: "8901234500097", name: "Iodised Salt 1kg", price: 25, unit: "pkt", cat: "Grocery" },
  { code: "8901234500103", name: "Tokla Tea 200g", price: 175, unit: "pkt", cat: "Beverage" },
  { code: "8901234500110", name: "Nescafe Coffee 50g", price: 290, unit: "jar", cat: "Beverage" },
  { code: "8901234500127", name: "DDC Milk 500ml", price: 45, unit: "pkt", cat: "Dairy" },
  { code: "8901234500134", name: "Curd 500g", price: 80, unit: "cup", cat: "Dairy" },
  { code: "8901234500141", name: "Good Day Biscuit", price: 35, unit: "pkt", cat: "Snacks" },
  { code: "8901234500158", name: "Kurkure Masala 90g", price: 40, unit: "pkt", cat: "Snacks" },
  { code: "8901234500165", name: "Coca-Cola 500ml", price: 90, unit: "btl", cat: "Beverage" },
  { code: "8901234500172", name: "Mineral Water 1L", price: 30, unit: "btl", cat: "Beverage" },
  { code: "8901234500189", name: "Lifebuoy Soap 100g", price: 55, unit: "pc", cat: "Personal Care" },
  { code: "8901234500196", name: "Surf Excel 1kg", price: 320, unit: "pkt", cat: "Household" },
  { code: "8901234500202", name: "Colgate Toothpaste 100g", price: 145, unit: "pc", cat: "Personal Care" },
  { code: "8901234500219", name: "Eggs (per piece)", price: 20, unit: "pc", cat: "Fresh" },
  { code: "8901234500226", name: "Onion 1kg", price: 95, unit: "kg", cat: "Fresh" },
  { code: "8901234500233", name: "Potato 1kg", price: 70, unit: "kg", cat: "Fresh" },
  { code: "8901234500240", name: "Tomato 1kg", price: 85, unit: "kg", cat: "Fresh" },
  { code: "8901234500257", name: "Banana (per dozen)", price: 120, unit: "dz", cat: "Fresh" },
  { code: "8901234500264", name: "Fresh Bread 400g", price: 65, unit: "pc", cat: "Bakery" },
  { code: "8901234500271", name: "Matchbox (10 pcs)", price: 20, unit: "pkt", cat: "Household" },
  { code: "8901234500288", name: "Dettol Handwash 200ml", price: 195, unit: "btl", cat: "Personal Care" },
];

export const INITIAL_VENDORS: Vendor[] = [
  {
    id: "VND-001",
    name: "Annapurna Agro Traders",
    phone: "9856021144",
    address: "Prithvi Chowk, Pokhara",
    pan: "601458921",
    totalPurchased: 48500,
    totalPaid: 32000,
    lastPaymentDate: "2026-11-24T11:30:00.000Z",
  },
  {
    id: "VND-002",
    name: "Gandaki FMCG Distributors",
    phone: "9846033219",
    address: "Nayabazar, Pokhara",
    pan: "602881204",
    totalPurchased: 36200,
    totalPaid: 24200,
    lastPaymentDate: "2026-11-25T15:10:00.000Z",
  },
  {
    id: "VND-003",
    name: "Kaski Dairy & Fresh Farms",
    phone: "9806644510",
    address: "Hemja, Kaski",
    pan: "605112093",
    totalPurchased: 18400,
    totalPaid: 15400,
    lastPaymentDate: "2026-11-26T07:15:00.000Z",
  },
  {
    id: "VND-004",
    name: "Pokhara Hygiene & Household",
    phone: "9856087712",
    address: "Mahendrapul, Pokhara",
    pan: "604290881",
    totalPurchased: 22900,
    totalPaid: 22900,
    lastPaymentDate: "2026-11-23T16:40:00.000Z",
  },
];

const VENDOR_BY_CAT: Record<ProductCategory, string> = {
  Grocery: "Annapurna Agro Traders",
  Snacks: "Gandaki FMCG Distributors",
  Beverage: "Gandaki FMCG Distributors",
  Dairy: "Kaski Dairy & Fresh Farms",
  Fresh: "Kaski Dairy & Fresh Farms",
  Bakery: "Kaski Dairy & Fresh Farms",
  "Personal Care": "Pokhara Hygiene & Household",
  Household: "Pokhara Hygiene & Household",
};

const SEED_STOCK: Record<string, number> = {
  "8901234500011": 84,
  "8901234500028": 60,
  "8901234500035": 42,
  "8901234500042": 18,
  "8901234500059": 12,
  "8901234500066": 9,
  "8901234500073": 26,
  "8901234500080": 35,
  "8901234500097": 50,
  "8901234500103": 22,
  "8901234500110": 11,
  "8901234500127": 14,
  "8901234500134": 16,
  "8901234500141": 45,
  "8901234500158": 38,
  "8901234500165": 48,
  "8901234500172": 72,
  "8901234500189": 30,
  "8901234500196": 8,
  "8901234500202": 24,
  "8901234500219": 90,
  "8901234500226": 25,
  "8901234500233": 40,
  "8901234500240": 12,
  "8901234500257": 15,
  "8901234500264": 10,
  "8901234500271": 55,
  "8901234500288": 19,
};

export const INITIAL_INVENTORY: InventoryProduct[] = PRODUCTS.map((p) => ({
  ...p,
  costPrice: Math.max(10, Math.round(p.price * 0.8)),
  stock: SEED_STOCK[p.code] ?? 25,
  reorderLevel: 15,
  supplierName: VENDOR_BY_CAT[p.cat],
}));

export function createSeedData(now: Date = new Date()) {
  const todayIso = now.toISOString();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const dateKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}`;

  const bills: Bill[] = [
    {
      billNo: `INV-${dateKey}-0001`,
      date: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
      staffId: "STF-001",
      staffName: "Sita Sharma",
      items: [
        { code: "8901234500035", name: "Basmati Rice 1kg", price: 185, unit: "kg", qty: 2 },
        { code: "8901234500066", name: "Mustard Oil 1L", price: 320, unit: "ltr", qty: 1 },
        { code: "8901234500011", name: "Wai Wai Noodles 75g", price: 25, unit: "pkt", qty: 4 },
      ],
      subtotal: 790,
      discount: 20,
      total: 770,
      payment: "Cash",
      tendered: 1000,
      change: 230,
    },
    {
      billNo: `INV-${dateKey}-0002`,
      date: new Date(now.getTime() - 45 * 60 * 1000).toISOString(),
      staffId: "STF-002",
      staffName: "Ramesh Thapa",
      items: [
        { code: "8901234500127", name: "DDC Milk 500ml", price: 45, unit: "pkt", qty: 3 },
        { code: "8901234500264", name: "Fresh Bread 400g", price: 65, unit: "pc", qty: 2 },
        { code: "8901234500219", name: "Eggs (per piece)", price: 20, unit: "pc", qty: 12 },
      ],
      subtotal: 505,
      discount: 0,
      total: 505,
      payment: "QR",
      tendered: 505,
      change: 0,
    },
  ];

  const purchases: PurchaseRecord[] = [
    {
      id: "PUR-1001",
      billNo: "SUP-2083-412",
      date: yesterday,
      vendorId: "VND-001",
      vendorName: "Annapurna Agro Traders",
      items: [
        { code: "8901234500035", name: "Basmati Rice 1kg", qty: 30, buyingPrice: 148, unit: "kg" },
        { code: "8901234500042", name: "Sona Mansuli Rice 5kg", qty: 15, buyingPrice: 625, unit: "bag" },
      ],
      totalAmount: 13815,
      paidAmount: 8000,
      paymentStatus: "Partial",
    },
    {
      id: "PUR-1002",
      billNo: "GFD-8891",
      date: todayIso,
      vendorId: "VND-002",
      vendorName: "Gandaki FMCG Distributors",
      items: [
        { code: "8901234500011", name: "Wai Wai Noodles 75g", qty: 100, buyingPrice: 20, unit: "pkt" },
        { code: "8901234500165", name: "Coca-Cola 500ml", qty: 48, buyingPrice: 72, unit: "btl" },
      ],
      totalAmount: 5456,
      paidAmount: 0,
      paymentStatus: "Credit",
    },
  ];

  const salesReturns: SalesReturnRecord[] = [
    {
      id: "SR-301",
      date: yesterday,
      originalBillNo: `INV-${dateKey}-0001`,
      productCode: "8901234500011",
      productName: "Wai Wai Noodles 75g",
      qty: 2,
      unitPrice: 25,
      totalAmount: 50,
      returnType: "Exchange",
      reason: "Torn outer packet",
    },
  ];

  const purchaseReturns: PurchaseReturnRecord[] = [
    {
      id: "PR-201",
      date: twoDaysAgo,
      vendorId: "VND-002",
      vendorName: "Gandaki FMCG Distributors",
      purchaseBillNo: "GFD-8710",
      productCode: "8901234500158",
      productName: "Kurkure Masala 90g",
      qty: 10,
      unitCost: 32,
      totalCredit: 320,
      reason: "Damaged carton on delivery",
    },
  ];

  const vendorPayments: VendorPaymentRecord[] = [
    {
      id: "PAY-501",
      date: yesterday,
      vendorId: "VND-001",
      vendorName: "Annapurna Agro Traders",
      amount: 8000,
      mode: "Bank Transfer",
      reference: "NIBL-99281",
    },
    {
      id: "PAY-502",
      date: twoDaysAgo,
      vendorId: "VND-003",
      vendorName: "Kaski Dairy & Fresh Farms",
      amount: 5400,
      mode: "Fonepay QR",
      reference: "FP-441209",
    },
  ];

  const expenses: ExpenseRecord[] = [
    {
      id: "EXP-401",
      date: todayIso,
      category: "Tea & Snacks",
      description: "Morning staff tea & biscuits",
      amount: 240,
      paymentMode: "Cash",
    },
    {
      id: "EXP-402",
      date: todayIso,
      category: "Staff Transport",
      description: "Delivery van fuel / Lakeside pickup",
      amount: 650,
      paymentMode: "Cash",
    },
    {
      id: "EXP-403",
      date: yesterday,
      category: "Electricity",
      description: "NEA monthly counter & cold-fridge bill",
      amount: 3450,
      paymentMode: "QR / Bank",
    },
    {
      id: "EXP-404",
      date: twoDaysAgo,
      category: "Maintenance",
      description: "Barcode printer thermal roll & cleaning",
      amount: 850,
      paymentMode: "Cash",
    },
  ];

  return {
    bills,
    purchases,
    salesReturns,
    purchaseReturns,
    vendorPayments,
    expenses,
  };
}
