import {
  PRODUCT_MENU_ITEMS,
  computeStockStatus,
  formatInrCurrency,
  formatPriceRange,
  getPaginationPages,
  getParentGstDisplay,
  getParentStockStatus,
  getStockStatusLabel,
  getVariantStockStatus,
  isZeroGstRate,
  normalizeUnitLabel,
} from "./inventory-table-utils";

describe("Inventory Table Utilities", () => {
  describe("price formatter", () => {
    it("formats whole numbers without decimals and non-integers with exact 2 decimals", () => {
      expect(formatInrCurrency(44)).toBe("₹44");
      expect(formatInrCurrency(650)).toBe("₹650");
      expect(formatInrCurrency(650.0)).toBe("₹650");
      expect(formatInrCurrency(34.5)).toBe("₹34.50");
      expect(formatInrCurrency(8200.5)).toBe("₹8,200.50");
      expect(formatInrCurrency(12999.99)).toBe("₹12,999.99");
      expect(formatInrCurrency(123456)).toBe("₹1,23,456");
    });

    it("formats price ranges with en dash and collapses equal min/max to single value", () => {
      expect(formatPriceRange([])).toBe("—");
      expect(formatPriceRange([650])).toBe("₹650");
      expect(formatPriceRange([650, 650])).toBe("₹650");
      expect(formatPriceRange([11800, 22500])).toBe("₹11,800 – ₹22,500");
      expect(formatPriceRange([320.5, 980])).toBe("₹320.50 – ₹980");
    });
  });

  describe("stock status logic", () => {
    it("returns Out of stock when stock <= 0, Low stock when 0 < stock < reorderLevel, else In stock", () => {
      expect(computeStockStatus(0, 10)).toBe("OUT_OF_STOCK");
      expect(computeStockStatus(-2, 10)).toBe("OUT_OF_STOCK");
      expect(computeStockStatus(9, 10)).toBe("LOW_STOCK");
      expect(computeStockStatus(10, 10)).toBe("IN_STOCK");
      expect(computeStockStatus(14, 10)).toBe("IN_STOCK");
      expect(computeStockStatus(6, 0)).toBe("IN_STOCK");
      expect(computeStockStatus(6, null)).toBe("IN_STOCK");
    });

    it("evaluates per-product reorder levels accurately (Dry Pet Food vs Sofa Cum Bed)", () => {
      const dryPetFood = {
        id: "p1",
        hasVariants: false,
        totalStock: 14,
        minStockLevel: 20,
        variants: [{ id: "v1", name: "Standard", totalStock: 14, minStockLevel: 20 }],
      };
      const sofaCumBed = {
        id: "p2",
        hasVariants: false,
        totalStock: 6,
        minStockLevel: 4,
        variants: [{ id: "v2", name: "Standard", totalStock: 6, minStockLevel: 4 }],
      };

      expect(getParentStockStatus(dryPetFood)).toBe("LOW_STOCK");
      expect(getStockStatusLabel(getParentStockStatus(dryPetFood))).toBe("Low stock");
      expect(getParentStockStatus(sofaCumBed)).toBe("IN_STOCK");
      expect(getStockStatusLabel(getParentStockStatus(sofaCumBed))).toBe("In stock");
    });

    it("falls back to variant minStockLevel when product minStockLevel is unset", () => {
      const product = {
        id: "p3",
        hasVariants: false,
        totalStock: 3,
        minStockLevel: null,
        variants: [{ id: "v3", name: "Standard", totalStock: 3, minStockLevel: 5 }],
      };
      expect(getParentStockStatus(product)).toBe("LOW_STOCK");
      expect(getVariantStockStatus(product.variants[0], product)).toBe("LOW_STOCK");
    });
  });

  describe("GST column logic", () => {
    it("shows single rate with Inclusive or Exclusive subtext", () => {
      const product = {
        hasVariants: false,
        variants: [
          {
            name: "Standard",
            taxRate: { name: "18%", rate: 18 },
            isTaxInclusive: true,
          },
        ],
      };
      expect(getParentGstDisplay(product)).toEqual(
        expect.objectContaining({
          label: "18%",
          sub: "Inclusive",
          isMultiRate: false,
          isMixedInclusivity: false,
        }),
      );
    });

    it("shows Mixed when variants share a GST rate but differ in tax inclusivity", () => {
      const product = {
        hasVariants: true,
        variants: [
          {
            combinationKey: "S",
            attributes: [{ name: "Size", value: "S" }],
            taxRate: { name: "12%", rate: 12 },
            isTaxInclusive: true,
          },
          {
            combinationKey: "M",
            attributes: [{ name: "Size", value: "M" }],
            taxRate: { name: "12%", rate: 12 },
            isTaxInclusive: false,
          },
        ],
      };
      const gst = getParentGstDisplay(product);
      expect(gst.label).toBe("12%");
      expect(gst.sub).toBe("Mixed");
      expect(gst.isMixedInclusivity).toBe(true);
    });

    it("shows Multiple Rates with slab count and variant breakdown for multi-rate products", () => {
      const product = {
        hasVariants: true,
        variants: [
          {
            combinationKey: "S",
            attributes: [{ name: "Size", value: "S" }],
            taxRate: { name: "12%", rate: 12 },
            isTaxInclusive: false,
          },
          {
            combinationKey: "M",
            attributes: [{ name: "Size", value: "M" }],
            taxRate: { name: "12%", rate: 12 },
            isTaxInclusive: false,
          },
          {
            combinationKey: "L",
            attributes: [{ name: "Size", value: "L" }],
            taxRate: { name: "18%", rate: 18 },
            isTaxInclusive: false,
          },
          {
            combinationKey: "XL",
            attributes: [{ name: "Size", value: "XL" }],
            taxRate: { name: "18%", rate: 18 },
            isTaxInclusive: false,
          },
        ],
      };
      const gst = getParentGstDisplay(product);
      expect(gst.label).toBe("Multiple Rates");
      expect(gst.sub).toBe("2 GST slabs");
      expect(gst.isMultiRate).toBe(true);
      expect(gst.breakdownText).toBe("12%: S, M; 18%: L, XL");
    });
    it("hides Inclusive/Exclusive subtext for 0% GST rates", () => {
      expect(isZeroGstRate("GST 0% (Nil)", 0)).toBe(true);
      expect(isZeroGstRate("18%", 18)).toBe(false);
      const zeroProduct = {
        hasVariants: false,
        variants: [
          {
            name: "Standard",
            taxRate: { name: "GST 0% (Nil)", rate: 0 },
            isTaxInclusive: true,
          },
        ],
      };
      const gst = getParentGstDisplay(zeroProduct);
      expect(gst.label).toBe("GST 0% (Nil)");
      expect(gst.sub).toBe("");
    });
  });

  describe("unit normalization & actions menu", () => {
    it("normalizes PAC to PACK and keeps NOS as NOS", () => {
      expect(normalizeUnitLabel("PAC")).toBe("PACK");
      expect(normalizeUnitLabel("pac")).toBe("PACK");
      expect(normalizeUnitLabel("NOS")).toBe("NOS");
      expect(normalizeUnitLabel("KGS")).toBe("KG");
      expect(normalizeUnitLabel("")).toBe("PCS");
    });

    it("contains only non-duplicate dropdown actions in order without Edit Product or View Product", () => {
      const labels = PRODUCT_MENU_ITEMS.map((item) => item.label);
      expect(labels).toEqual([
        "View Stock Levels",
        "View Stock Movements",
        "Delete Product",
      ]);
      expect(labels).not.toContain("Edit Product");
      expect(labels).not.toContain("View Product");
    });
  });

  describe("pagination helper", () => {
    it("returns full range when totalPages <= 7 and ellipsis for larger counts", () => {
      expect(getPaginationPages(1, 1)).toEqual([1]);
      expect(getPaginationPages(2, 5)).toEqual([1, 2, 3, 4, 5]);
      expect(getPaginationPages(1, 12)).toEqual([1, 2, "ellipsis", 12]);
      expect(getPaginationPages(6, 12)).toEqual([1, "ellipsis", 5, 6, 7, "ellipsis", 12]);
      expect(getPaginationPages(12, 12)).toEqual([1, "ellipsis", 11, 12]);
    });
  });
});
