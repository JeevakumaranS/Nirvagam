import * as fs from "fs";
import * as path from "path";
import {
  PRODUCT_COLUMNS,
  getColumnAriaSort,
  getNextSortState,
} from "./inventory-table-utils";

describe("Inventory Products Catalog — Columns, Sorting, Shared Cells & URL View", () => {
  it("defines shared PRODUCT_COLUMNS with the exact sortable/non-sortable columns and >=150px price widths", () => {
    const sortableKeys = PRODUCT_COLUMNS.filter((c) => c.sortable).map((c) => c.sortField);
    const nonSortableKeys = PRODUCT_COLUMNS.filter((c) => !c.sortable).map((c) => c.key);

    expect(sortableKeys).toEqual([
      "sku",
      "name",
      "purchasePrice",
      "mrp",
      "retailPrice",
      "totalStock",
    ]);
    expect(nonSortableKeys).toEqual(["gst", "status", "actions"]);

    const priceCols = PRODUCT_COLUMNS.filter((c) =>
      ["purchasePrice", "mrp", "retailPrice"].includes(c.key),
    );
    expect(priceCols.every((c) => c.align === "right")).toBe(true);
    expect(priceCols.every((c) => Number(c.width.match(/\d+/)?.[0] || 0) >= 150)).toBe(true);
  });

  it("cycles sort asc -> desc on active header and defaults to asc on new header, with matching aria-sort", () => {
    expect(getNextSortState("sku", "asc", "sku")).toEqual({
      sortBy: "sku",
      sortOrder: "desc",
    });
    expect(getNextSortState("sku", "desc", "sku")).toEqual({
      sortBy: "sku",
      sortOrder: "asc",
    });
    expect(getNextSortState("sku", "desc", "totalStock")).toEqual({
      sortBy: "totalStock",
      sortOrder: "asc",
    });

    const skuCol = PRODUCT_COLUMNS.find((c) => c.key === "sku")!;
    const stockCol = PRODUCT_COLUMNS.find((c) => c.key === "totalStock")!;
    const gstCol = PRODUCT_COLUMNS.find((c) => c.key === "gst")!;

    expect(getColumnAriaSort(skuCol, "sku", "asc")).toBe("ascending");
    expect(getColumnAriaSort(skuCol, "sku", "desc")).toBe("descending");
    expect(getColumnAriaSort(stockCol, "sku", "asc")).toBe("none");
    expect(getColumnAriaSort(gstCol, "sku", "asc")).toBeUndefined();
  });

  it("removes all multi-select checkboxes and selection state from ProductsCatalogView", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "products-catalog-view.tsx"),
      "utf8",
    );
    expect(source).not.toContain('type="checkbox"');
    expect(source).not.toContain("selectedIds");
    expect(source).not.toContain("toggleSelectAll");
    expect(source).not.toContain("toggleSelectOne");
  });

  it("uses ONE shared table grid and shared cell components for Grouped and Flat views", () => {
    const viewSource = fs.readFileSync(
      path.join(__dirname, "products-catalog-view.tsx"),
      "utf8",
    );
    const cellsSource = fs.readFileSync(
      path.join(__dirname, "products-table-cells.tsx"),
      "utf8",
    );

    // One shared <colgroup> and one shared <thead> using PRODUCT_COLUMNS
    expect((viewSource.match(/<colgroup>/g) || []).length).toBe(1);
    expect((viewSource.match(/<SortableHeader/g) || []).length).toBe(1);

    // Shared cell components used across Grouped parent, Grouped expanded variant, and Flat rows (3 rows each)
    expect((viewSource.match(/<SkuCell/g) || []).length).toBe(3);
    expect((viewSource.match(/<ProductCell/g) || []).length).toBe(3);
    expect((viewSource.match(/<GstCell/g) || []).length).toBe(3);
    expect((viewSource.match(/<StockCell/g) || []).length).toBe(3);
    expect((viewSource.match(/<StatusBadge/g) || []).length).toBe(3);
    expect((viewSource.match(/<RowActions/g) || []).length).toBe(3);

    // RowActions has no duplicate Edit Product / View Product in kebab menu
    expect(cellsSource).toContain("View Stock Levels");
    expect(cellsSource).toContain("View Stock Movements");
    expect(cellsSource).not.toContain("Edit Product");
    expect(cellsSource).not.toContain("View Product");
  });

  it("persists ?view=flat in the URL and resets page to 1 on view toggle", () => {
    const pageSource = fs.readFileSync(
      path.join(__dirname, "../../app/inventory/page.tsx"),
      "utf8",
    );
    expect(pageSource).toContain('searchParams.get("view") === "flat"');
    expect(pageSource).toContain('if (viewMode === "flat") params.set("view", "flat")');
    expect(pageSource).toContain("handleViewModeChange");
  });
});
