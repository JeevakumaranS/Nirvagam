import * as fs from "fs";
import * as path from "path";
import {
  PRODUCT_FIELD_SCHEMA,
  computeMarginAndMarkup,
  formatMoneyOnBlur,
  generateEan13Barcode,
  generateSkuFromParts,
  getBarcodeCheckDigitWarning,
  isValidBarcode,
  isValidHsnCode,
  sanitizeSku,
  validateProductForm,
} from "./product-form-utils";

describe("ProductFormDialog — Validation, Smart Generation & Structure", () => {
  it("sanitizes and generates SKUs from category and product name", () => {
    expect(sanitizeSku("shirt wht@001!")).toBe("SHIRTWHT001");
    const generated = generateSkuFromParts("Apparel", "Cotton Shirt White");
    expect(generated).toMatch(/^APP-COTT-SHI-\d{3}$/);
  });

  it("generates valid EAN-13 barcodes and warns on check-digit mismatch without blocking save", () => {
    const code = generateEan13Barcode();
    expect(code).toMatch(/^890\d{10}$/);
    expect(isValidBarcode(code)).toBe(true);
    expect(getBarcodeCheckDigitWarning(code)).toBeUndefined();

    // Corrupt last check digit -> warning only, validateProductForm allows save
    const badCheckDigit = `${code.slice(0, 12)}${(Number(code[12]) + 1) % 10}`;
    expect(isValidBarcode(badCheckDigit)).toBe(false);
    expect(getBarcodeCheckDigitWarning(badCheckDigit)).toBe(
      "Check digit doesn't match - double-check the barcode",
    );

    const errWithBadCheck = validateProductForm({
      name: "Cotton Shirt",
      unitId: "u1",
      sku: "SHIRT-001",
      barcode: badCheckDigit,
      hasVariants: false,
      variantDefaults: { retailPrice: "150" },
    });
    expect(errWithBadCheck.barcode).toBeUndefined();
  });

  it("validates 4/6/8-digit HSN codes and formats money on blur with margin/markup", () => {
    expect(isValidHsnCode("6205")).toBe(true);
    expect(isValidHsnCode("620520")).toBe(true);
    expect(isValidHsnCode("62052000")).toBe(true);
    expect(isValidHsnCode("620")).toBe(false);
    expect(isValidHsnCode("62052")).toBe(false);

    expect(formatMoneyOnBlur("120")).toBe("120.00");
    expect(formatMoneyOnBlur("-5")).toBe("");
    expect(computeMarginAndMarkup(80, 100)).toEqual({
      marginPct: 20,
      markupPct: 25,
    });
  });

  it("enforces schema-driven required fields and plain-language error messages", () => {
    expect(PRODUCT_FIELD_SCHEMA.name.required).toBe(true);
    expect(PRODUCT_FIELD_SCHEMA.unitId.required).toBe(true);
    expect(PRODUCT_FIELD_SCHEMA.sku.required).toBe(true);
    expect(PRODUCT_FIELD_SCHEMA.retailPrice.required).toBe(true);
    expect(PRODUCT_FIELD_SCHEMA.barcode.required).toBe(false);
    expect(PRODUCT_FIELD_SCHEMA.purchasePrice.required).toBe(false);
    expect(PRODUCT_FIELD_SCHEMA.mrp.required).toBe(false);

    // Empty required fields
    const errMissing = validateProductForm({
      name: "",
      unitId: "",
      sku: "",
      barcode: "",
      hasVariants: false,
      variantDefaults: { purchasePrice: "", mrp: "", retailPrice: "" },
    });
    expect(errMissing.name).toBe("Enter a product name");
    expect(errMissing.unitId).toBe("Select a unit");
    expect(errMissing.sku).toBe("Enter a SKU");
    expect(errMissing.retailPrice).toBe("Enter an amount");
    expect(errMissing.barcode).toBeUndefined();
    expect(errMissing.purchasePrice).toBeUndefined();
    expect(errMissing.mrp).toBeUndefined();

    // Invalid SKU / barcode / HSN / MRP < retail
    const errInvalid = validateProductForm(
      {
        name: "Cotton Shirt",
        unitId: "u1",
        sku: "BAD SKU!",
        barcode: "1234",
        hsnCode: "620",
        hasVariants: false,
        variantDefaults: {
          purchasePrice: "100",
          mrp: "120",
          retailPrice: "150",
        },
      },
      {},
    );
    expect(errInvalid.sku).toBe("SKU can use only A-Z, 0-9, - and _");
    expect(errInvalid.barcode).toBe("Enter 8-14 digits");
    expect(errInvalid.hsnCode).toBe("Enter 4, 6 or 8 digits");
    expect(errInvalid.mrp).toBe("MRP can't be lower than the retail price");

    // Duplicate SKU conflict
    const errDup = validateProductForm(
      {
        name: "Cotton Shirt",
        unitId: "u1",
        sku: "SHIRT-001",
        hasVariants: false,
        variantDefaults: { retailPrice: "150" },
      },
      { skuConflict: "SKU already used by Old Shirt" },
    );
    expect(errDup.sku).toBe("SKU already used by Old Shirt");

    // When hasVariants is true, hidden standard pricing & barcode errors do not block save
    const errWithVariants = validateProductForm(
      {
        name: "Cotton Shirt",
        unitId: "u1",
        sku: "SHIRT-001",
        hasVariants: true,
        barcode: "123",
        variantDefaults: { mrp: "100", retailPrice: "150" },
      },
      { barcodeConflict: "Barcode already used by X" },
    );
    expect(errWithVariants.mrp).toBeUndefined();
    expect(errWithVariants.barcode).toBeUndefined();
  });

  it("removes static hints, derives required flags from schema, and scrolls/focuses first invalid field", () => {
    const dialogSource = fs.readFileSync(
      path.join(__dirname, "product-form-dialog.tsx"),
      "utf8",
    );
    const primitivesSource = fs.readFileSync(
      path.join(__dirname, "..", "ui", "form-primitives.tsx"),
      "utf8",
    );
    const partnerSource = fs.readFileSync(
      path.join(__dirname, "..", "partners", "PartnerRegistrationDialogs.tsx"),
      "utf8",
    );

    // The four static hint strings are absent from dialogSource
    expect(dialogSource).not.toContain('hint="Uppercase');
    expect(dialogSource).not.toContain("EAN-13 / UPC digits (scanner ready)");
    expect(dialogSource).not.toContain('hint="4, 6, or 8 digits"');
    expect(dialogSource).not.toContain("Auto-detected from HSN rule");
    expect(partnerSource).not.toContain("hint=");

    // Only the dynamic Tax calculation hint remains
    expect(dialogSource).toContain("GST is added on top of retail price");
    expect(dialogSource).toContain("Retail price already includes GST");
    expect(dialogSource).toContain("No tax applies at 0%");

    const modalSource = fs.readFileSync(
      path.join(__dirname, "..", "ui", "modal.tsx"),
      "utf8",
    );

    // Schema-driven required flags & first-invalid scroll/focus
    expect(dialogSource).toContain("PRODUCT_FIELD_SCHEMA");
    expect(dialogSource).toContain("scrollIntoView");
    expect(dialogSource).toContain(
      "min-h-0 overflow-y-auto overscroll-contain px-6 pt-5 pb-6 [scrollbar-gutter:stable]",
    );
    expect(dialogSource).not.toContain("h-dvh");
    expect(dialogSource).not.toMatch(/min-h-\[/);

    // No scroll-driven header shadow, no gradient fade overlays, plain 1px borders
    expect(dialogSource).not.toContain("onScroll");
    expect(dialogSource).not.toContain("canScrollUp");
    expect(dialogSource).not.toContain("canScrollDown");
    expect(dialogSource).not.toContain("bg-gradient-to-");
    expect(dialogSource).toContain("border-t border-border bg-surface px-6 py-4");
    expect(modalSource).toContain("border-b border-border/70");
    expect(partnerSource).toContain(
      "min-h-0 space-y-6 overflow-y-auto overscroll-contain px-6 pt-5 pb-6 [scrollbar-gutter:stable]",
    );

    // No min-h-5 or absolute error positioning in Field
    expect(primitivesSource).not.toContain("min-h-5");
    expect(primitivesSource).not.toContain("absolute");
    expect(primitivesSource).toContain("scroll-mt-6");
  });
});
