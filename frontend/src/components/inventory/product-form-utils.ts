export const LAST_UNIT_STORAGE_KEY = "nirvagam_last_unit_id";

export function sanitizeSku(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
}

export function generateSkuFromParts(categoryName: string, productName: string): string {
  const catCode = categoryName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 3);
  const nameWords = productName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const namePart =
    nameWords.length >= 2
      ? `${nameWords[0].slice(0, 4)}-${nameWords[1].slice(0, 3)}`
      : (nameWords[0] || "PROD").slice(0, 6);
  const suffix = String(Math.floor(100 + Math.random() * 900));
  return [catCode || "PRD", namePart, suffix].filter(Boolean).join("-");
}

export function computeEan13CheckDigit(first12Digits: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(first12Digits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

export function generateEan13Barcode(): string {
  const prefix = "890"; // India GS1 prefix
  let body = prefix;
  for (let i = 0; i < 9; i += 1) {
    body += String(Math.floor(Math.random() * 10));
  }
  const check = computeEan13CheckDigit(body);
  return `${body}${check}`;
}

export function isValidBarcode(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (!/^\d{8,14}$/.test(trimmed)) return false;
  if (trimmed.length === 13) {
    const expected = computeEan13CheckDigit(trimmed.slice(0, 12));
    return Number(trimmed[12]) === expected;
  }
  return true;
}

export function isValidHsnCode(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^\d{4}$|^\d{6}$|^\d{8}$/.test(trimmed);
}

export function formatMoneyOnBlur(value: string | number): string {
  if (value === "" || value === null || value === undefined) return "";
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return "";
  return num.toFixed(2);
}

export function computeMarginAndMarkup(
  purchaseRaw: unknown,
  retailRaw: unknown,
): { marginPct: number | null; markupPct: number | null } {
  const purchase = Number(purchaseRaw);
  const retail = Number(retailRaw);
  if (!Number.isFinite(purchase) || !Number.isFinite(retail) || retail <= 0) {
    return { marginPct: null, markupPct: null };
  }
  const marginPct = ((retail - purchase) / retail) * 100;
  const markupPct = purchase > 0 ? ((retail - purchase) / purchase) * 100 : null;
  return {
    marginPct: Math.round(marginPct * 10) / 10,
    markupPct: markupPct !== null ? Math.round(markupPct * 10) / 10 : null,
  };
}

export const PRODUCT_FIELD_SCHEMA = {
  name: { required: true },
  categoryId: { required: false },
  unitId: { required: true },
  sku: { required: true },
  barcode: { required: false },
  hsnCode: { required: false },
  purchasePrice: { required: false },
  mrp: { required: false },
  retailPrice: { required: true },
  minStockLevel: { required: false },
  imageUrl: { required: false },
  description: { required: false },
} as const;

export function getBarcodeCheckDigitWarning(value: string): string | undefined {
  const trimmed = String(value || "").trim();
  if (trimmed.length === 13 && /^\d{13}$/.test(trimmed) && !isValidBarcode(trimmed)) {
    return "Check digit doesn't match - double-check the barcode";
  }
  return undefined;
}

export interface ProductFormErrors {
  name?: string;
  unitId?: string;
  sku?: string;
  barcode?: string;
  hsnCode?: string;
  purchasePrice?: string;
  mrp?: string;
  retailPrice?: string;
  minStockLevel?: string;
}

export function validateProductForm(
  form: any,
  duplicateWarnings: { skuConflict?: string | null; barcodeConflict?: string | null } = {},
): ProductFormErrors {
  const errors: ProductFormErrors = {};
  if (PRODUCT_FIELD_SCHEMA.name.required && !String(form.name || "").trim()) {
    errors.name = "Enter a product name";
  }
  if (PRODUCT_FIELD_SCHEMA.unitId.required && !String(form.unitId || "").trim()) {
    errors.unitId = "Select a unit";
  }
  const sku = String(form.sku || "").trim();
  if (PRODUCT_FIELD_SCHEMA.sku.required && !sku) {
    errors.sku = "Enter a SKU";
  } else if (sku && !/^[A-Z0-9_-]+$/.test(sku)) {
    errors.sku = "SKU can use only A-Z, 0-9, - and _";
  } else if (duplicateWarnings.skuConflict) {
    errors.sku = duplicateWarnings.skuConflict;
  }

  if (!form.hasVariants) {
    const barcode = String(form.barcode || "").trim();
    if (PRODUCT_FIELD_SCHEMA.barcode.required && !barcode) {
      errors.barcode = "Enter 8-14 digits";
    } else if (barcode && !/^\d{8,14}$/.test(barcode)) {
      errors.barcode = "Enter 8-14 digits";
    } else if (duplicateWarnings.barcodeConflict) {
      errors.barcode = duplicateWarnings.barcodeConflict;
    }
  }

  const hsn = String(form.hsnCode || "").trim();
  if (hsn && !isValidHsnCode(hsn)) {
    errors.hsnCode = "Enter 4, 6 or 8 digits";
  }

  if (!form.hasVariants) {
    const std = form.variantDefaults || form.variants?.[0] || {};
    const purchase = std.purchasePrice === "" || std.purchasePrice == null ? null : Number(std.purchasePrice);
    const mrp = std.mrp === "" || std.mrp == null ? null : Number(std.mrp);
    const retail = std.retailPrice === "" || std.retailPrice == null ? null : Number(std.retailPrice);

    if (PRODUCT_FIELD_SCHEMA.purchasePrice.required && purchase === null) {
      errors.purchasePrice = "Enter an amount";
    } else if (purchase !== null && (!Number.isFinite(purchase) || purchase < 0)) {
      errors.purchasePrice = "Enter an amount";
    }
    if (PRODUCT_FIELD_SCHEMA.mrp.required && mrp === null) {
      errors.mrp = "Enter an amount";
    } else if (mrp !== null && (!Number.isFinite(mrp) || mrp < 0)) {
      errors.mrp = "Enter an amount";
    }
    if (PRODUCT_FIELD_SCHEMA.retailPrice.required && retail === null) {
      errors.retailPrice = "Enter an amount";
    } else if (retail !== null && (!Number.isFinite(retail) || retail < 0)) {
      errors.retailPrice = "Enter an amount";
    }
    if (mrp !== null && retail !== null && Number.isFinite(mrp) && Number.isFinite(retail) && mrp < retail) {
      errors.mrp = "MRP can't be lower than the retail price";
    }
  }

  if (!form.hasVariants && form.minStockLevel !== "" && form.minStockLevel != null) {
    const minStock = Number(form.minStockLevel);
    if (!Number.isFinite(minStock) || minStock < 0) {
      errors.minStockLevel = "Enter a valid stock level";
    }
  }

  return errors;
}
