export enum TenantStatus {
  ACTIVE = "ACTIVE",
  TRIALING = "TRIALING",
  PAST_DUE = "PAST_DUE",
  SUSPENDED = "SUSPENDED",
  CANCELLED = "CANCELLED",
}

export enum PlanTier {
  STARTER = "STARTER",
  BUSINESS = "BUSINESS",
  PROFESSIONAL = "PROFESSIONAL",
  ENTERPRISE = "ENTERPRISE",
}

export enum BusinessType {
  PROPRIETORSHIP = "PROPRIETORSHIP",
  PARTNERSHIP = "PARTNERSHIP",
  LLP = "LLP",
  PRIVATE_LIMITED = "PRIVATE_LIMITED",
  PUBLIC_LIMITED = "PUBLIC_LIMITED",
  INDIVIDUAL = "INDIVIDUAL",
  OTHER = "OTHER",
}

export enum IndustryType {
  RETAIL = "RETAIL",
  WHOLESALE = "WHOLESALE",
  SUPERMARKET = "SUPERMARKET",
  TEXTILE = "TEXTILE",
  GROCERY = "GROCERY",
  ELECTRICAL = "ELECTRICAL",
  HARDWARE = "HARDWARE",
  MEDICAL = "MEDICAL",
  RESTAURANT = "RESTAURANT",
  MANUFACTURING = "MANUFACTURING",
  DISTRIBUTOR = "DISTRIBUTOR",
  SERVICE = "SERVICE",
  TRADING = "TRADING",
  OTHER = "OTHER",
}

export enum UserRoleName {
  SUPER_ADMIN = "SUPER_ADMIN",
  PLATFORM_SUPER_ADMIN = "PLATFORM_SUPER_ADMIN",
  PLATFORM_SUPPORT_ADMIN = "PLATFORM_SUPPORT_ADMIN",
  PLATFORM_FINANCE_ADMIN = "PLATFORM_FINANCE_ADMIN",
  BUSINESS_OWNER = "BUSINESS_OWNER",
  BUSINESS_ADMIN = "BUSINESS_ADMIN",
  ACCOUNTANT = "ACCOUNTANT",
  MANAGER = "MANAGER",
  SALES_EXECUTIVE = "SALES_EXECUTIVE",
  CASHIER = "CASHIER",
  PURCHASE_MANAGER = "PURCHASE_MANAGER",
  INVENTORY_MANAGER = "INVENTORY_MANAGER",
  AUDITOR = "AUDITOR",
}

export interface SystemLevelRole {
  key: string;
  name: string;
  responsibilities: string;
  description: string;
}

export const SYSTEM_LEVEL_ROLES: SystemLevelRole[] = [
  {
    key: "PLATFORM_SUPER_ADMIN",
    name: "Platform Super Admin",
    responsibilities: "Manage entire SaaS platform",
    description:
      "Full administrative control over tenant organizations, schema provisioning, business profiles, and global system configurations.",
  },
  {
    key: "PLATFORM_SUPPORT_ADMIN",
    name: "Platform Support Admin",
    responsibilities: "Customer support and troubleshooting",
    description:
      "Investigates customer incidents, inspects tenant logs and workspace health, and diagnoses system errors without financial write access.",
  },
  {
    key: "PLATFORM_FINANCE_ADMIN",
    name: "Platform Finance Admin",
    responsibilities: "Subscription and payment management",
    description:
      "Oversees SaaS subscriptions, invoice reconciliation, plan limits, billing schedules, and payment gateway transactions.",
  },
];

export interface JwtPayload {
  sub: string;
  email: string;
  tenantId: string;
  businessId: string;
  branchId?: string;
  allowedBranchIds?: string[];
  isHeadOffice?: boolean;
  roles: string[];
  permissions: string[];
  platformAdmin?: boolean;
  mustChangePassword?: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  tenantId: string;
  businessId: string;
  branchId?: string;
  allowedBranchIds?: string[];
  isHeadOffice?: boolean;
  roles: string[];
  permissions: string[];
  platformAdmin?: boolean;
  mustChangePassword?: boolean;
}

export interface PaginationParams {
  page?: number | string;
  limit?: number | string;
  search?: string;
}

export interface GstCalculationOptions {
  pricesIncludeTax?: boolean;
  sellerRegisteredForGst?: boolean;
  otherCharges?: number;
  taxableCharges?: Array<GstTaxableChargeInput>;
  taxMode?: "GST" | "NONE";
}

export interface ApiResponse<T> {
  success: boolean;
  statusCode: number;
  data: T;
  meta?: unknown;
  message?: string;
}

export enum AccountGroup {
  ASSET = "ASSET",
  LIABILITY = "LIABILITY",
  EQUITY = "EQUITY",
  INCOME = "INCOME",
  EXPENSE = "EXPENSE",
}

export enum StockMovementType {
  IN_PURCHASE = "IN_PURCHASE",
  OUT_SALE = "OUT_SALE",
  IN_TRANSFER = "IN_TRANSFER",
  OUT_TRANSFER = "OUT_TRANSFER",
  ADJUSTMENT_ADD = "ADJUSTMENT_ADD",
  ADJUSTMENT_SUB = "ADJUSTMENT_SUB",
  RETURN_IN_CREDIT_NOTE = "RETURN_IN_CREDIT_NOTE",
  RETURN_OUT_DEBIT_NOTE = "RETURN_OUT_DEBIT_NOTE",
}

export enum InvoiceType {
  TAX_INVOICE = "TAX_INVOICE",
  BILL_OF_SUPPLY = "BILL_OF_SUPPLY",
  NON_GST = "NON_GST",
  PROFORMA = "PROFORMA",
  QUOTATION = "QUOTATION",
  ESTIMATE = "ESTIMATE",
  SALES_ORDER = "SALES_ORDER",
  DELIVERY_CHALLAN = "DELIVERY_CHALLAN",
  CREDIT_NOTE = "CREDIT_NOTE",
  DEBIT_NOTE = "DEBIT_NOTE",
  SALES_RETURN = "SALES_RETURN",
  RECURRING_INVOICE = "RECURRING_INVOICE",
  POS_RECEIPT = "POS_RECEIPT",
}

export enum DebitNoteReasonCode {
  PRICE_INCREASE = "PRICE_INCREASE",
  ADDITIONAL_CHARGES = "ADDITIONAL_CHARGES",
  QUANTITY_SHORTFALL = "QUANTITY_SHORTFALL",
  TAX_RATE_CORRECTION = "TAX_RATE_CORRECTION",
  OTHER = "OTHER",
}

export enum SalesReturnReasonCode {
  DAMAGED_DEFECTIVE = "DAMAGED_DEFECTIVE",
  WRONG_ITEM_SUPPLIED = "WRONG_ITEM_SUPPLIED",
  QUALITY_ISSUE = "QUALITY_ISSUE",
  EXCESS_SUPPLY = "EXCESS_SUPPLY",
  CUSTOMER_CANCELLED = "CUSTOMER_CANCELLED",
  OTHER = "OTHER",
}

export enum SalesReturnItemCondition {
  RESALABLE = "RESALABLE",
  DAMAGED = "DAMAGED",
  SCRAP = "SCRAP",
}

export enum SalesReturnSettlementMethod {
  CREDIT_TO_ACCOUNT = "CREDIT_TO_ACCOUNT",
  REFUND_BANK = "REFUND_BANK",
  REFUND_CASH = "REFUND_CASH",
  KEEP_AS_CUSTOMER_CREDIT = "KEEP_AS_CUSTOMER_CREDIT",
}

export function getGstCreditNoteDeadline(invoiceDateInput: Date | string): string {
  const d = new Date(invoiceDateInput);
  if (Number.isNaN(d.getTime())) return "";
  const fyEndYear =
    d.getUTCMonth() >= 3 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  return `${fyEndYear}-11-30`;
}

export enum DocumentStatus {
  DRAFT = "DRAFT",
  POSTED = "POSTED",
  CANCELLED = "CANCELLED",
}

export enum PaymentStatus {
  UNPAID = "UNPAID",
  PARTIALLY_PAID = "PARTIALLY_PAID",
  PAID = "PAID",
}

export enum PaymentMode {
  CASH = "CASH",
  BANK_TRANSFER = "BANK_TRANSFER",
  UPI = "UPI",
  CARD = "CARD",
  CHEQUE = "CHEQUE",
  CREDIT = "CREDIT",
}

export enum RecurrenceFrequency {
  WEEKLY = "WEEKLY",
  MONTHLY = "MONTHLY",
  QUARTERLY = "QUARTERLY",
  YEARLY = "YEARLY",
}

export interface GstTaxCalculationItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  gstRate: number;
  isTaxInclusive?: boolean;
  cessRate?: number;
  cessFixedPerUnit?: number;
}

export interface GstTaxableChargeInput {
  name?: string;
  sacCode?: string;
  amount: number;
  discountAmount?: number;
  gstRate: number;
  isCompositeSupply?: boolean;
  isTaxInclusive?: boolean;
  cessRate?: number;
}

export interface GstSlabSummaryRow {
  gstRate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
}

export interface GstCalculationResult {
  isInterState: boolean;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  totalTax: number;
  roundOffAmount: number;
  netTotal: number;
  productTaxable: number;
  productCgst: number;
  productSgst: number;
  productIgst: number;
  productTotalTax: number;
  freightTaxable: number;
  freightCgst: number;
  freightSgst: number;
  freightIgst: number;
  freightTotalTax: number;
  slabSummary: GstSlabSummaryRow[];
  items: Array<
    GstTaxCalculationItem & {
      taxableValue: number;
      cgstRate: number;
      cgstAmount: number;
      sgstRate: number;
      sgstAmount: number;
      igstRate: number;
      igstAmount: number;
      cessAmount: number;
      totalAmount: number;
    }
  >;
}

export function computeRoundOff(rawTotal: number): {
  roundOffAmount: number;
  netTotal: number;
} {
  const round2 = (value: number) =>
    Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
  const safeRaw = round2(rawTotal);
  const netTotal = Math.round(safeRaw);
  const roundOffAmount = round2(netTotal - safeRaw);
  return { roundOffAmount, netTotal };
}

export function calculateGstInvoice(
  businessStateCode: string,
  customerStateCode: string,
  items: GstTaxCalculationItem[],
  invoiceDiscount = 0,
  options: GstCalculationOptions = {},
): GstCalculationResult {
  const isInterState =
    businessStateCode.trim().toUpperCase() !==
    customerStateCode.trim().toUpperCase();
  const roundMoney = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const sellerRegistered = options.sellerRegisteredForGst !== false && options.taxMode !== "NONE";
  const lines = items.map((item) => {
    const discount = Math.max(0, item.discountAmount || 0);
    const rate = options.taxMode === "NONE" ? 0 : sellerRegistered ? Math.max(0, item.gstRate) : 0;
    const discountedPrice = Math.max(
      0,
      item.quantity * item.unitPrice - discount,
    );
    const itemPricesIncludeTax = item.isTaxInclusive ?? options.pricesIncludeTax;
    const taxableValue =
      itemPricesIncludeTax && rate > 0
        ? roundMoney(discountedPrice / (1 + rate / 100))
        : roundMoney(discountedPrice);

    return { item, rate, taxableValue };
  });
  const taxableBeforeInvoiceDiscount = lines.reduce(
    (sum, line) => sum + line.taxableValue,
    0,
  );
  const appliedInvoiceDiscount = Math.min(
    Math.max(0, invoiceDiscount),
    taxableBeforeInvoiceDiscount,
  );
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCess = 0;
  let allocatedInvoiceDiscount = 0;

  const slabMap = new Map<number, GstSlabSummaryRow>();
  const addToSlab = (
    rate: number,
    taxable: number,
    cgst: number,
    sgst: number,
    igst: number,
    cess: number,
  ) => {
    const existing = slabMap.get(rate) || {
      gstRate: rate,
      taxableValue: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      cessAmount: 0,
      totalTax: 0,
    };
    existing.taxableValue = roundMoney(existing.taxableValue + taxable);
    existing.cgstAmount = roundMoney(existing.cgstAmount + cgst);
    existing.sgstAmount = roundMoney(existing.sgstAmount + sgst);
    existing.igstAmount = roundMoney(existing.igstAmount + igst);
    existing.cessAmount = roundMoney(existing.cessAmount + cess);
    existing.totalTax = roundMoney(
      existing.cgstAmount + existing.sgstAmount + existing.igstAmount,
    );
    slabMap.set(rate, existing);
  };

  let principalSupplyRate = 0;
  let principalSupplyTaxable = -1;

  const calculatedItems = lines.map(
    ({ item, rate, taxableValue: initialTaxableValue }, index) => {
      const allocatedDiscount =
        index === lines.length - 1
          ? roundMoney(appliedInvoiceDiscount - allocatedInvoiceDiscount)
          : taxableBeforeInvoiceDiscount > 0
            ? roundMoney(
                (appliedInvoiceDiscount * initialTaxableValue) /
                  taxableBeforeInvoiceDiscount,
              )
            : 0;
      allocatedInvoiceDiscount += allocatedDiscount;
      const taxableValue = roundMoney(
        Math.max(0, initialTaxableValue - allocatedDiscount),
      );
      if (taxableValue > principalSupplyTaxable) {
        principalSupplyTaxable = taxableValue;
        principalSupplyRate = rate;
      }
      const cgstRate = isInterState ? 0 : rate / 2;
      const sgstRate = isInterState ? 0 : rate / 2;
      const igstRate = isInterState ? rate : 0;
      const cgstAmount = isInterState
        ? 0
        : roundMoney((taxableValue * cgstRate) / 100);
      const sgstAmount = isInterState
        ? 0
        : roundMoney((taxableValue * sgstRate) / 100);
      const igstAmount = isInterState
        ? roundMoney((taxableValue * igstRate) / 100)
        : 0;
      const cessAmount = sellerRegistered
        ? roundMoney(
            (taxableValue * Math.max(0, item.cessRate || 0)) / 100 +
              Math.max(0, item.quantity) * Math.max(0, item.cessFixedPerUnit || 0),
          )
        : 0;
      const totalItemTax = roundMoney(cgstAmount + sgstAmount + igstAmount);

      totalTaxable = roundMoney(totalTaxable + taxableValue);
      totalCgst = roundMoney(totalCgst + cgstAmount);
      totalSgst = roundMoney(totalSgst + sgstAmount);
      totalIgst = roundMoney(totalIgst + igstAmount);
      totalCess = roundMoney(totalCess + cessAmount);
      addToSlab(rate, taxableValue, cgstAmount, sgstAmount, igstAmount, cessAmount);

      return {
        ...item,
        taxableValue,
        cgstRate,
        cgstAmount,
        sgstRate,
        sgstAmount,
        igstRate,
        igstAmount,
        cessAmount,
        totalAmount: roundMoney(taxableValue + totalItemTax + cessAmount),
      };
    },
  );

  const productTaxable = roundMoney(totalTaxable);
  const productCgst = roundMoney(totalCgst);
  const productSgst = roundMoney(totalSgst);
  const productIgst = roundMoney(totalIgst);
  const productTotalTax = roundMoney(productCgst + productSgst + productIgst);

  let taxableChargeAmount = 0;
  let chargeCgst = 0;
  let chargeSgst = 0;
  let chargeIgst = 0;
  let chargeCess = 0;
  if (sellerRegistered && options.taxMode !== "NONE") {
    for (const charge of options.taxableCharges || []) {
      const rawAmount = roundMoney(
        Math.max(0, (charge.amount || 0) - (charge.discountAmount || 0)),
      );
      const rate = charge.isCompositeSupply
        ? principalSupplyRate
        : Math.max(0, charge.gstRate || 0);
      if (rawAmount <= 0) continue;
      if (rate <= 0 && !charge.isCompositeSupply && (charge.cessRate || 0) <= 0) {
        continue;
      }

      const amount =
        charge.isTaxInclusive && rate > 0
          ? roundMoney(rawAmount / (1 + rate / 100))
          : rawAmount;

      const cgstAmount = isInterState
        ? 0
        : roundMoney((amount * (rate / 2)) / 100);
      const sgstAmount = isInterState
        ? 0
        : roundMoney((amount * (rate / 2)) / 100);
      const igstAmount = isInterState
        ? roundMoney((amount * rate) / 100)
        : 0;
      const cessAmount = roundMoney(
        (amount * Math.max(0, charge.cessRate || 0)) / 100,
      );
      taxableChargeAmount = roundMoney(taxableChargeAmount + amount);
      chargeCgst = roundMoney(chargeCgst + cgstAmount);
      chargeSgst = roundMoney(chargeSgst + sgstAmount);
      chargeIgst = roundMoney(chargeIgst + igstAmount);
      chargeCess = roundMoney(chargeCess + cessAmount);
      addToSlab(rate, amount, cgstAmount, sgstAmount, igstAmount, cessAmount);
    }
  }

  totalTaxable = roundMoney(totalTaxable + taxableChargeAmount);
  totalCgst = roundMoney(totalCgst + chargeCgst);
  totalSgst = roundMoney(totalSgst + chargeSgst);
  totalIgst = roundMoney(totalIgst + chargeIgst);
  totalCess = roundMoney(totalCess + chargeCess);
  const untaxedAdditionalCharges = Math.max(
    0,
    roundMoney(Math.max(0, options.otherCharges || 0) - taxableChargeAmount),
  );
  const rawTotal = roundMoney(
    totalTaxable +
      totalCgst +
      totalSgst +
      totalIgst +
      totalCess +
      untaxedAdditionalCharges,
  );
  const { roundOffAmount, netTotal: roundedNetTotal } = computeRoundOff(rawTotal);
  const slabSummary = Array.from(slabMap.values())
    .filter((s) => s.taxableValue > 0 || s.totalTax > 0)
    .sort((a, b) => a.gstRate - b.gstRate);

  return {
    isInterState,
    totalTaxable,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    totalTax: roundMoney(totalCgst + totalSgst + totalIgst),
    roundOffAmount,
    netTotal: roundedNetTotal,
    productTaxable,
    productCgst,
    productSgst,
    productIgst,
    productTotalTax,
    freightTaxable: taxableChargeAmount,
    freightCgst: chargeCgst,
    freightSgst: chargeSgst,
    freightIgst: chargeIgst,
    freightTotalTax: roundMoney(chargeCgst + chargeSgst + chargeIgst),
    slabSummary,
    items: calculatedItems,
  };
}

export type PurchaseDiscountType = "PERCENT" | "AMOUNT";
export type PurchaseChargeAllocationMethod = "VALUE" | "QUANTITY" | "WEIGHT";

export interface PurchaseCalculationLine {
  id: string;
  quantity: string;
  rate: string;
  weight?: string;
  lineDiscountType?: PurchaseDiscountType;
  lineDiscountValue?: string;
  taxRate: string;
  isTaxInclusive?: boolean;
}

export interface PurchaseCalculationCharge {
  name: string;
  amount: string;
  isTaxable: boolean;
  taxRate?: string;
  allocationMethod?: PurchaseChargeAllocationMethod;
  accountId?: string;
}

export interface PurchaseCalculationOptions {
  businessStateCode: string;
  supplierStateCode: string;
  pricesIncludeTax?: boolean;
  invoiceDiscountType?: PurchaseDiscountType;
  invoiceDiscountValue?: string;
  roundOff?: string;
  charges?: PurchaseCalculationCharge[];
}

export interface PurchaseCalculationLineResult {
  id: string;
  lineAmount: string;
  lineDiscount: string;
  taxableValue: string;
  invoiceDiscount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  allocatedCharges: string;
  landedCost: string;
  totalAmount: string;
  rule: Record<string, string>;
}

export interface PurchaseCalculationResult {
  isInterState: boolean;
  taxableAmount: string;
  discountAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  totalTax: string;
  additionalCharges: string;
  roundOff: string;
  grandTotal: string;
  taxSummary: Array<{ rate: string; taxable: string; tax: string }>;
  items: PurchaseCalculationLineResult[];
  rule: Record<string, unknown>;
}

const DECIMAL_SCALE = 100n;
const THREE_SCALE = 1000n;

function decimalToUnits(
  value: string | number | undefined,
  scale: bigint,
): bigint {
  const raw = String(value ?? "0").trim();
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  const digits = fraction
    .padEnd(Number(scale.toString().length - 1), "0")
    .slice(0, Number(scale.toString().length - 1));
  const result = BigInt(whole || "0") * scale + BigInt(digits || "0");
  return negative ? -result : result;
}

function unitsToDecimal(value: bigint, scale: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / scale;
  const fraction = absolute % scale;
  if (fraction === 0n) return `${negative ? "-" : ""}${whole}`;
  const places = Number(scale.toString().length - 1);
  return `${negative ? "-" : ""}${whole}.${fraction.toString().padStart(places, "0").replace(/0+$/, "")}`;
}

function money(value: bigint): string {
  return unitsToDecimal(roundToMoney(value), DECIMAL_SCALE);
}

function roundToMoney(value: bigint): bigint {
  return value;
}

function roundDivision(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  if (numerator >= 0n) return (numerator + denominator / 2n) / denominator;
  return -((-numerator + denominator / 2n) / denominator);
}

function multiplyDecimal(
  a: bigint,
  b: bigint,
  aScale: bigint,
  bScale: bigint,
): bigint {
  return (a * b) / ((aScale * bScale) / DECIMAL_SCALE);
}

function percentOf(value: bigint, percent: bigint): bigint {
  return roundDivision(value * percent, 100n * DECIMAL_SCALE);
}

export function calculatePurchaseDocument(
  lines: PurchaseCalculationLine[],
  options: PurchaseCalculationOptions,
): PurchaseCalculationResult {
  const isInterState =
    options.businessStateCode.trim().toUpperCase() !==
      options.supplierStateCode.trim().toUpperCase();
  const calculatedLines: PurchaseCalculationLineResult[] = [];
  let totalTaxable = 0n;
  let totalLineDiscounts = 0n;
  let totalCgst = 0n;
  let totalSgst = 0n;
  let totalIgst = 0n;

  const preDiscountTaxables: bigint[] = [];
  const grossAmounts: bigint[] = [];
  const quantities: bigint[] = [];
  const weights: bigint[] = [];

  for (const line of lines) {
    const quantity = decimalToUnits(line.quantity, THREE_SCALE);
    const rate = decimalToUnits(line.rate, DECIMAL_SCALE);
    const gross = roundDivision(quantity * rate, THREE_SCALE);
    let lineDiscount = 0n;
    if (line.lineDiscountType === "PERCENT") {
      const percent = decimalToUnits(
        line.lineDiscountValue || "0",
        DECIMAL_SCALE,
      );
      lineDiscount = percentOf(gross, percent);
    } else {
      lineDiscount = decimalToUnits(
        line.lineDiscountValue || "0",
        DECIMAL_SCALE,
      );
    }
    lineDiscount = lineDiscount > gross ? gross : lineDiscount;
    let net = gross - lineDiscount;
    const taxRate = decimalToUnits(line.taxRate, DECIMAL_SCALE);
    if ((line.isTaxInclusive ?? options.pricesIncludeTax) && taxRate > 0n) {
      net = roundDivision(net * 10000n, 10000n + taxRate);
    }
    grossAmounts.push(gross);
    preDiscountTaxables.push(net);
    quantities.push(quantity);
    weights.push(decimalToUnits(line.weight || "0", THREE_SCALE));
    totalLineDiscounts += lineDiscount;
  }

  const beforeInvoiceDiscount = preDiscountTaxables.reduce(
    (sum, value) => sum + value,
    0n,
  );
  const invoiceValue = decimalToUnits(
    options.invoiceDiscountValue || "0",
    DECIMAL_SCALE,
  );
  let invoiceDiscount =
    options.invoiceDiscountType === "PERCENT"
      ? percentOf(beforeInvoiceDiscount, invoiceValue)
      : invoiceValue;
  invoiceDiscount =
    invoiceDiscount > beforeInvoiceDiscount
      ? beforeInvoiceDiscount
      : invoiceDiscount;

  const lineTaxables: bigint[] = [];
  let allocatedDiscount = 0n;
  preDiscountTaxables.forEach((initialTaxable, index) => {
    const invoiceLineDiscount =
      index === preDiscountTaxables.length - 1
        ? invoiceDiscount - allocatedDiscount
        : beforeInvoiceDiscount > 0n
          ? roundDivision(
              invoiceDiscount * initialTaxable,
              beforeInvoiceDiscount,
            )
          : 0n;
    allocatedDiscount += invoiceLineDiscount;
    const taxableValue = initialTaxable - invoiceLineDiscount;
    lineTaxables.push(taxableValue);
    totalTaxable += taxableValue;
  });

  // Step 5 & 6: Additional charges and allocation to item landed cost
  const charges = options.charges || [];
  let chargeTax = 0n;
  let additionalCharges = 0n;
  const lineAllocatedCharges = new Array<bigint>(lines.length).fill(0n);
  const taxSummaryMap = new Map<string, { taxable: bigint; tax: bigint }>();

  const totalQty = quantities.reduce((s, q) => s + q, 0n);
  const totalWeight = weights.reduce((s, w) => s + w, 0n);

  const allocateAmount = (
    amount: bigint,
    method: "VALUE" | "QUANTITY" | "WEIGHT",
    target: bigint[],
  ) => {
    if (lines.length === 0 || amount === 0n) return;
    let basis: bigint[];
    let basisSum: bigint;
    if (method === "QUANTITY" && totalQty > 0n) {
      basis = quantities;
      basisSum = totalQty;
    } else if (method === "WEIGHT" && totalWeight > 0n) {
      basis = weights;
      basisSum = totalWeight;
    } else {
      basis = lineTaxables;
      basisSum = totalTaxable;
    }

    let allocated = 0n;
    for (let i = 0; i < lines.length; i++) {
      const share =
        i === lines.length - 1
          ? amount - allocated
          : basisSum > 0n
            ? roundDivision(amount * basis[i], basisSum)
            : roundDivision(amount, BigInt(lines.length));
      allocated += share;
      target[i] += share;
    }
  };

  for (const charge of charges) {
    const amount = decimalToUnits(charge.amount, DECIMAL_SCALE);
    additionalCharges += amount;
    allocateAmount(
      amount,
      charge.allocationMethod || "VALUE",
      lineAllocatedCharges,
    );

    if (charge.isTaxable) {
      const chargeTaxRate = decimalToUnits(
        charge.taxRate || "0",
        DECIMAL_SCALE,
      );
      const thisChargeTax = roundDivision(amount * chargeTaxRate, 10000n);
      chargeTax += thisChargeTax;
      const key = unitsToDecimal(chargeTaxRate, DECIMAL_SCALE);
      const existing = taxSummaryMap.get(key) || { taxable: 0n, tax: 0n };
      existing.taxable += amount;
      existing.tax += thisChargeTax;
      taxSummaryMap.set(key, existing);
    }
  }

  preDiscountTaxables.forEach((initialTaxable, index) => {
    const line = lines[index];
    const gross = grossAmounts[index];
    const quantity = quantities[index];
    const taxableValue = lineTaxables[index];

    let lineDiscount = 0n;
    if (line.lineDiscountType === "PERCENT") {
      lineDiscount = percentOf(
        gross,
        decimalToUnits(line.lineDiscountValue || "0", DECIMAL_SCALE),
      );
    } else {
      lineDiscount = decimalToUnits(
        line.lineDiscountValue || "0",
        DECIMAL_SCALE,
      );
    }
    lineDiscount = lineDiscount > gross ? gross : lineDiscount;

    const invoiceLineDiscount = initialTaxable - taxableValue;
    const taxRate = decimalToUnits(line.taxRate, DECIMAL_SCALE);
    const taxAmount = roundDivision(taxableValue * taxRate, 10000n);

    let cgst = 0n;
    let sgst = 0n;
    let igst = 0n;
    if (isInterState) {
      igst = taxAmount;
      totalIgst += igst;
    } else {
      cgst = roundDivision(taxAmount, 2n);
      sgst = taxAmount - cgst;
      totalCgst += cgst;
      totalSgst += sgst;
    }

    const totalLandedLine =
      taxableValue + lineAllocatedCharges[index];
    const landedUnitCost = roundDivision(
      totalLandedLine * THREE_SCALE,
      quantity || THREE_SCALE,
    );

    const key = unitsToDecimal(taxRate, DECIMAL_SCALE);
    const existing = taxSummaryMap.get(key) || { taxable: 0n, tax: 0n };
    existing.taxable += taxableValue;
    existing.tax += taxAmount;
    taxSummaryMap.set(key, existing);

    calculatedLines.push({
      id: line.id,
      lineAmount: money(gross),
      lineDiscount: money(lineDiscount),
      taxableValue: money(taxableValue),
      invoiceDiscount: money(invoiceLineDiscount),
      cgstAmount: money(cgst),
      sgstAmount: money(sgst),
      igstAmount: money(igst),
      taxAmount: money(taxAmount),
      allocatedCharges: money(lineAllocatedCharges[index]),
      landedCost: money(landedUnitCost),
      totalAmount: money(taxableValue + taxAmount),
      rule: {
        pricesIncludeTax: String(options.pricesIncludeTax === true),
        taxRate: unitsToDecimal(taxRate, DECIMAL_SCALE),
        lineDiscountType: line.lineDiscountType || "AMOUNT",
      },
    });
  });

  if (chargeTax > 0n) {
    if (isInterState) {
      totalIgst += chargeTax;
    } else {
      const cgst = roundDivision(chargeTax, 2n);
      totalCgst += cgst;
      totalSgst += chargeTax - cgst;
    }
  }

  const rawGrand =
    totalTaxable +
    totalCgst +
    totalSgst +
    totalIgst +
    additionalCharges;
  const roundOff = decimalToUnits(options.roundOff || "0", DECIMAL_SCALE);
  const grandTotal = rawGrand + roundOff;

  return {
    isInterState,
    taxableAmount: money(totalTaxable),
    discountAmount: money(totalLineDiscounts + invoiceDiscount),
    cgstAmount: money(totalCgst),
    sgstAmount: money(totalSgst),
    igstAmount: money(totalIgst),
    totalTax: money(totalCgst + totalSgst + totalIgst),
    additionalCharges: money(additionalCharges),
    roundOff: money(roundOff),
    grandTotal: money(grandTotal),
    taxSummary: Array.from(taxSummaryMap.entries()).map(([rate, value]) => ({
      rate,
      taxable: money(value.taxable),
      tax: money(value.tax),
    })),
    items: calculatedLines,
    rule: {
      pricesIncludeTax: options.pricesIncludeTax === true,
      invoiceDiscountType: options.invoiceDiscountType || "AMOUNT",
      invoiceDiscountValue: options.invoiceDiscountValue || "0",
      chargeCount: charges.length,
      chargeAllocationMethod: charges[0]?.allocationMethod || "VALUE",
    },
  };
}

export interface UnitDecimalConfig {
  decimalPlaces?: number | null;
  quantityType?: string | null;
}

export function getUnitMaxDecimals(unit?: UnitDecimalConfig | null): number {
  if (!unit) return 0;
  const type = String(unit.quantityType || "").toUpperCase();
  const dp = Number(unit.decimalPlaces ?? 0);
  if (type === "WHOLE") return 0;
  if (type === "DECIMAL") return dp > 0 ? Math.min(3, dp) : 3;
  return dp > 0 ? Math.min(3, dp) : 0;
}

export function isUnitDecimalAllowed(unit?: UnitDecimalConfig | null): boolean {
  return getUnitMaxDecimals(unit) > 0;
}

export function roundQuantity(qty: number, decimals = 3): number {
  if (!Number.isFinite(qty)) return 0;
  const factor = 10 ** Math.max(0, Math.min(3, decimals));
  return Math.round((qty + Number.EPSILON) * factor) / factor;
}

export function countDecimalPlaces(value: number | string): number {
  const str = String(value ?? "").trim();
  if (!str) return 0;
  const num = Number(str);
  if (!Number.isFinite(num)) return 0;
  const normalized = num.toString().toLowerCase();
  if (normalized.includes("e-")) {
    const [, exp] = normalized.split("e-");
    const mantissa = normalized.split("e-")[0].split(".")[1] || "";
    return Number(exp) + mantissa.length;
  }
  if (normalized.includes("e+")) return 0;
  const parts = normalized.split(".");
  return parts[1] ? parts[1].length : 0;
}

export function validateUnitQuantity(
  quantity: number | string,
  unit?: UnitDecimalConfig | null,
  fieldLabel = "Quantity",
): string | null {
  const num = Number(quantity);
  if (!Number.isFinite(num)) {
    return `${fieldLabel} must be a valid number`;
  }
  const maxDecimals = getUnitMaxDecimals(unit);
  if (maxDecimals === 0) {
    if (!Number.isInteger(num)) {
      return "The selected unit only allows whole-number quantities";
    }
    return null;
  }
  if (countDecimalPlaces(num) > maxDecimals) {
    return `${fieldLabel} supports at most ${maxDecimals} decimal places for this unit`;
  }
  return null;
}

export function formatUnitQuantity(
  quantity: number | string | null | undefined,
  unit?: UnitDecimalConfig | null,
): string {
  const num = Number(quantity ?? 0);
  if (!Number.isFinite(num)) return "0";
  const maxDecimals = getUnitMaxDecimals(unit);
  if (maxDecimals === 0) {
    return String(Math.round(num));
  }
  return roundQuantity(num, maxDecimals)
    .toFixed(maxDecimals)
    .replace(/\.?0+$/, "");
}

export const CREDIT_NOTE_FULL_REVERSAL_ERROR =
  "A credit note cannot cover all items on the invoice. At least one item must remain. To reverse the entire invoice, please cancel the invoice instead.";

export interface CreditNoteQtyLineInput {
  id: string;
  invoicedQty: number;
  previouslyCreditedQty?: number;
  currentCreditQty?: number;
}

export interface CreditNoteQtyValidationResult {
  valid: boolean;
  error: string | null;
  totalRemainingQty: number;
  perLine: Array<{
    id: string;
    invoicedQty: number;
    previouslyCreditedQty: number;
    currentCreditQty: number;
    availableQty: number;
    remainingQty: number;
    exceedsAvailable: boolean;
  }>;
}

export function validateCreditNoteRemainingQuantity(
  lines: CreditNoteQtyLineInput[],
): CreditNoteQtyValidationResult {
  const perLine = lines.map((line) => {
    const invoicedQty = roundQuantity(Math.max(0, Number(line.invoicedQty || 0)), 3);
    const previouslyCreditedQty = roundQuantity(
      Math.max(0, Number(line.previouslyCreditedQty || 0)),
      3,
    );
    const currentCreditQty = roundQuantity(
      Math.max(0, Number(line.currentCreditQty || 0)),
      3,
    );
    const availableQty = roundQuantity(
      Math.max(0, invoicedQty - previouslyCreditedQty),
      3,
    );
    const exceedsAvailable = currentCreditQty > availableQty + 1e-6;
    const remainingQty = roundQuantity(
      Math.max(0, availableQty - currentCreditQty),
      3,
    );
    return {
      id: line.id,
      invoicedQty,
      previouslyCreditedQty,
      currentCreditQty,
      availableQty,
      remainingQty,
      exceedsAvailable,
    };
  });

  const totalRemainingQty = roundQuantity(
    perLine.reduce((sum, l) => sum + l.remainingQty, 0),
    3,
  );

  if (perLine.some((l) => l.exceedsAvailable)) {
    return {
      valid: false,
      error:
        "Returned quantity exceeds the unreturned quantity on the original invoice",
      totalRemainingQty,
      perLine,
    };
  }

  if (perLine.length > 0 && totalRemainingQty <= 1e-6) {
    return {
      valid: false,
      error: CREDIT_NOTE_FULL_REVERSAL_ERROR,
      totalRemainingQty,
      perLine,
    };
  }

  return {
    valid: true,
    error: null,
    totalRemainingQty,
    perLine,
  };
}



