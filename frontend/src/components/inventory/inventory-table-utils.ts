export type StockStatusKey = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export type InventorySortField =
  | "sku"
  | "name"
  | "purchasePrice"
  | "mrp"
  | "retailPrice"
  | "totalStock";

export type SortOrder = "asc" | "desc";

const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInrCurrency(value: unknown): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return inrWholeFormatter.format(0);
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  const normalized = Math.abs(rounded) < 0.005 ? 0 : rounded;
  if (Math.abs(normalized - Math.round(normalized)) < 0.005) {
    return inrWholeFormatter.format(Math.round(normalized));
  }
  return inrDecimalFormatter.format(normalized);
}

const UNIT_LABEL_MAP: Record<string, string> = {
  PAC: "PACK",
  PACK: "PACK",
  PCS: "PCS",
  NOS: "NOS",
  UNT: "UNIT",
  UNIT: "UNIT",
  KGS: "KG",
  KG: "KG",
  GMS: "G",
  MGS: "MG",
  LTR: "LTR",
  MLT: "ML",
  MTR: "M",
  CMS: "CM",
  FT: "FT",
  SQM: "SQM",
  SQF: "SQF",
  BOX: "BOX",
  CTN: "CTN",
  BAG: "BAG",
  BTL: "BTL",
  ROL: "ROL",
  BDL: "BDL",
  PRS: "PRS",
  DOZ: "DOZ",
  SET: "SET",
  TBZ: "TAB",
};

export function normalizeUnitLabel(symbol?: string | null): string {
  const raw = String(symbol || "").trim().toUpperCase();
  if (!raw) return "PCS";
  return UNIT_LABEL_MAP[raw] || raw;
}

export const PRODUCT_MENU_ITEMS = [
  { id: "stock-levels", label: "View Stock Levels" },
  { id: "stock-movements", label: "View Stock Movements" },
  { id: "delete", label: "Delete Product", destructive: true },
] as const;

export function formatPriceRange(values: number[]): string {
  if (!values.length) return "—";
  const finite = values.filter((n) => Number.isFinite(n));
  if (!finite.length) return "—";
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  if (Math.abs(max - min) < 0.005) return formatInrCurrency(min);
  return `${formatInrCurrency(min)} – ${formatInrCurrency(max)}`;
}

export function getActiveVariants(product: any): any[] {
  const all = product?.variants || [];
  if (product?.hasVariants) {
    const combo = all.filter((v: any) => v.combinationKey);
    return combo.length ? combo : all;
  }
  const std = all.find((v: any) => v.name === "Standard");
  return std ? [std] : all.slice(0, 1);
}

export function computeStockStatus(
  stockRaw: unknown,
  reorderLevelRaw?: unknown,
): StockStatusKey {
  const stock = Number(stockRaw ?? 0);
  if (!Number.isFinite(stock) || stock <= 0) return "OUT_OF_STOCK";
  const reorderLevel = Number(reorderLevelRaw ?? 0);
  if (Number.isFinite(reorderLevel) && reorderLevel > 0 && stock < reorderLevel) {
    return "LOW_STOCK";
  }
  return "IN_STOCK";
}

export function getVariantStockStatus(variant: any, product: any): StockStatusKey {
  const stock = Number(variant?.totalStock ?? 0);
  const reorderLevel = variant?.minStockLevel ?? product?.minStockLevel ?? 0;
  return computeStockStatus(stock, reorderLevel);
}

export function getParentStockStatus(product: any): StockStatusKey {
  const total = Number(product?.totalStock ?? 0);
  if (total <= 0) return "OUT_OF_STOCK";
  const variants = getActiveVariants(product);
  if (product?.hasVariants) {
    const totalMin = variants.reduce(
      (sum: number, v: any) =>
        sum + Number(v.minStockLevel ?? product.minStockLevel ?? 0),
      0,
    );
    return computeStockStatus(total, totalMin);
  }
  const reorderLevel = product?.minStockLevel ?? variants[0]?.minStockLevel ?? 0;
  return computeStockStatus(total, reorderLevel);
}

export function getStockStatusLabel(status: StockStatusKey): string {
  if (status === "OUT_OF_STOCK") return "Out of stock";
  if (status === "LOW_STOCK") return "Low stock";
  return "In stock";
}

export interface GstDisplayInfo {
  label: string;
  sub: string;
  isMultiRate: boolean;
  isMixedInclusivity: boolean;
  breakdown: Array<{ rateLabel: string; variantNames: string[] }>;
  breakdownText: string;
}

function formatVariantShortLabel(variant: any): string {
  if (Array.isArray(variant?.attributes) && variant.attributes.length > 0) {
    return variant.attributes
      .map((a: any) => a.value || a.name)
      .filter(Boolean)
      .join("/");
  }
  return String(variant?.attributeSearch || variant?.name || variant?.sku || "Variant").trim();
}

export function isZeroGstRate(
  rateLabel?: string | null,
  rateValue?: number | null,
): boolean {
  if (rateValue != null && Number.isFinite(Number(rateValue))) {
    return Number(rateValue) === 0;
  }
  const clean = String(rateLabel || "").trim().toUpperCase();
  if (!clean) return false;
  return /\b0(\.0+)?%/.test(clean) || clean.includes("NIL");
}

export function getParentGstDisplay(product: any): GstDisplayInfo {
  const variants = getActiveVariants(product);
  const byRate = new Map<string, string[]>();
  const inclusivitySet = new Set<boolean>();
  let allZeroRate = true;
  let hasAnyRate = false;

  variants.forEach((v: any) => {
    const rateVal = v?.taxRate?.rate ?? product?.taxRate?.rate ?? null;
    const rateLabel =
      v?.taxRate?.name ||
      (v?.taxRate?.rate != null ? `${Number(v.taxRate.rate)}%` : null) ||
      product?.taxRate?.name ||
      (product?.taxRate?.rate != null ? `${Number(product.taxRate.rate)}%` : null);
    if (rateLabel) {
      hasAnyRate = true;
      if (!isZeroGstRate(rateLabel, rateVal)) {
        allZeroRate = false;
      }
      const list = byRate.get(rateLabel) || [];
      list.push(formatVariantShortLabel(v));
      byRate.set(rateLabel, list);
    }
    if (typeof v?.isTaxInclusive === "boolean") {
      inclusivitySet.add(v.isTaxInclusive);
    }
  });

  if (inclusivitySet.size === 0 && typeof product?.isTaxInclusive === "boolean") {
    inclusivitySet.add(product.isTaxInclusive);
  }

  const isZero = hasAnyRate && allZeroRate;
  const isMixedInclusivity = !isZero && inclusivitySet.size > 1;
  const inclusivityText = isZero
    ? ""
    : isMixedInclusivity
      ? "Mixed"
      : inclusivitySet.has(true)
        ? "Inclusive"
        : inclusivitySet.has(false)
          ? "Exclusive"
          : "";

  const uniqueRates = Array.from(byRate.keys());
  const breakdown = Array.from(byRate.entries()).map(([rateLabel, variantNames]) => ({
    rateLabel,
    variantNames,
  }));
  const breakdownText = breakdown
    .map((b) => `${b.rateLabel}: ${b.variantNames.join(", ")}`)
    .join("; ");

  if (uniqueRates.length > 1) {
    return {
      label: "Multiple Rates",
      sub: isMixedInclusivity
        ? `${uniqueRates.length} GST slabs · Mixed`
        : `${uniqueRates.length} GST slabs`,
      isMultiRate: true,
      isMixedInclusivity,
      breakdown,
      breakdownText,
    };
  }

  if (uniqueRates.length === 1) {
    return {
      label: uniqueRates[0],
      sub: inclusivityText,
      isMultiRate: false,
      isMixedInclusivity,
      breakdown,
      breakdownText,
    };
  }

  return {
    label: product?.taxRate?.name || "—",
    sub: inclusivityText,
    isMultiRate: false,
    isMixedInclusivity,
    breakdown,
    breakdownText: "",
  };
}

export function getPaginationPages(
  currentPage: number,
  totalPages: number,
): Array<number | "ellipsis"> {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

export interface ProductColumnDef {
  key: string;
  label: string;
  sortable: boolean;
  sortField?: InventorySortField;
  align: "left" | "right" | "center";
  width: string;
}

export const PRODUCT_COLUMNS: ProductColumnDef[] = [
  { key: "sku", label: "SKU", sortable: true, sortField: "sku", align: "left", width: "w-[198px]" },
  { key: "name", label: "Product", sortable: true, sortField: "name", align: "left", width: "min-w-[200px]" },
  { key: "gst", label: "GST", sortable: false, align: "left", width: "w-[112px]" },
  { key: "purchasePrice", label: "Purchase", sortable: true, sortField: "purchasePrice", align: "right", width: "w-[152px]" },
  { key: "mrp", label: "MRP", sortable: true, sortField: "mrp", align: "right", width: "w-[150px]" },
  { key: "retailPrice", label: "Retail", sortable: true, sortField: "retailPrice", align: "right", width: "w-[152px]" },
  { key: "totalStock", label: "Stock", sortable: true, sortField: "totalStock", align: "right", width: "w-[96px]" },
  { key: "status", label: "Status", sortable: false, align: "center", width: "w-[104px]" },
  { key: "actions", label: "Actions", sortable: false, align: "right", width: "w-[124px]" },
];

export function getNextSortState(
  currentSortBy: InventorySortField,
  currentSortOrder: SortOrder,
  clickedField: InventorySortField,
): { sortBy: InventorySortField; sortOrder: SortOrder } {
  if (currentSortBy === clickedField) {
    return {
      sortBy: clickedField,
      sortOrder: currentSortOrder === "asc" ? "desc" : "asc",
    };
  }
  return { sortBy: clickedField, sortOrder: "asc" };
}

export function getColumnAriaSort(
  column: ProductColumnDef,
  sortBy: InventorySortField,
  sortOrder: SortOrder,
): "ascending" | "descending" | "none" | undefined {
  if (!column.sortable) return undefined;
  if (column.sortField !== sortBy) return "none";
  return sortOrder === "asc" ? "ascending" : "descending";
}
