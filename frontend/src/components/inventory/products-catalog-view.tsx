"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatUnitQuantity } from "@nirvagam/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DataTablePagination } from "@/components/ui/DataTablePagination";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  InventorySortField,
  PRODUCT_COLUMNS,
  ProductColumnDef,
  SortOrder,
  StockStatusKey,
  formatInrCurrency,
  formatPriceRange,
  getActiveVariants,
  getColumnAriaSort,
  getNextSortState,
  getParentGstDisplay,
  getParentStockStatus,
  getStockStatusLabel,
  getVariantStockStatus,
  isZeroGstRate,
  normalizeUnitLabel,
} from "./inventory-table-utils";
import {
  GstCell,
  PriceCell,
  ProductCell,
  RowActions,
  SkuCell,
  StatusBadge,
  StockCell,
} from "./products-table-cells";

export type ProductsViewMode = "grouped" | "flat";
export type { InventorySortField, SortOrder, StockStatusKey };

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export { PRODUCT_COLUMNS };
export type { ProductColumnDef };

export interface SortableHeaderProps {
  column: ProductColumnDef;
  sortBy: InventorySortField;
  sortOrder: SortOrder;
  onSort: (field: InventorySortField) => void;
  className?: string;
}

export function SortableHeader({
  column,
  sortBy,
  sortOrder,
  onSort,
  className = "",
}: SortableHeaderProps) {
  const isActive = Boolean(column.sortField && sortBy === column.sortField);
  const ariaSort = getColumnAriaSort(column, sortBy, sortOrder);
  const alignClass =
    column.align === "right"
      ? "text-right"
      : column.align === "center"
        ? "text-center"
        : "text-left";
  const flexAlign =
    column.align === "right"
      ? "justify-end"
      : column.align === "center"
        ? "justify-center"
        : "justify-start";

  const icon = !isActive ? (
    <ArrowUpDown className="h-3 w-3 text-text-tertiary" aria-hidden="true" />
  ) : sortOrder === "asc" ? (
    <ArrowUp className="h-3 w-3 text-accent" aria-hidden="true" />
  ) : (
    <ArrowDown className="h-3 w-3 text-accent" aria-hidden="true" />
  );

  return (
    <th
      aria-sort={ariaSort}
      className={`px-2.5 py-2.5 whitespace-nowrap ${alignClass} ${className}`}
    >
      {column.sortable && column.sortField ? (
        <button
          type="button"
          onClick={() => onSort(column.sortField!)}
          className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded ${flexAlign}`}
        >
          <span>{column.label}</span>
          {icon}
        </button>
      ) : (
        <span>{column.label}</span>
      )}
    </th>
  );
}

interface ProductsCatalogViewProps {
  products: any[];
  taxRates: any[];
  loading: boolean;
  isFetching?: boolean;
  isSearchFetching?: boolean;
  error?: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  sortBy: InventorySortField;
  sortOrder: SortOrder;
  onSortChange: (field: InventorySortField, order: SortOrder) => void;
  pageMeta: PaginationMeta;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  viewMode?: ProductsViewMode;
  onViewModeChange?: (mode: ProductsViewMode) => void;
  onRetry: () => void;
  onAddProduct: () => void;
  canCreate?: boolean;
  canEdit?: boolean;
  onViewProduct: (product: any) => void;
  onEditProduct: (product: any) => void;
  onDeleteProduct?: (product: any) => void;
  onViewStockLevels: (skuOrSearch: string) => void;
  onViewStockMovements: (skuOrSearch: string) => void;
}

const formatVariantAttributes = (variant: any): string => {
  if (Array.isArray(variant?.attributes) && variant.attributes.length > 0) {
    return variant.attributes
      .map((a: any) => `${a.name || a.attributeName}: ${a.value}`)
      .filter(Boolean)
      .join(" · ");
  }
  const raw = String(variant?.attributeSearch || variant?.name || "Variant").trim();
  return raw.replace(/\s*[,|/]\s*/g, " · ");
};

const StockStatusBadge = ({ status }: { status: StockStatusKey }) => {
  const label = getStockStatusLabel(status);
  if (status === "OUT_OF_STOCK") {
    return (
      <Badge size="sm" variant="danger" className="min-w-[84px] justify-center whitespace-nowrap">
        {label}
      </Badge>
    );
  }
  if (status === "LOW_STOCK") {
    return (
      <Badge size="sm" variant="warning" className="min-w-[84px] justify-center whitespace-nowrap">
        {label}
      </Badge>
    );
  }
  return (
    <Badge size="sm" variant="success" className="min-w-[84px] justify-center whitespace-nowrap">
      {label}
    </Badge>
  );
};

function matchesVariantQuery(variant: any, q: string): boolean {
  if (!q) return false;
  return (
    String(variant?.sku || "").toLowerCase().includes(q) ||
    String(variant?.barcode || "").toLowerCase().includes(q) ||
    String(variant?.attributeSearch || variant?.name || "").toLowerCase().includes(q)
  );
}

export function ProductsCatalogView({
  products,
  taxRates,
  loading,
  isFetching = false,
  isSearchFetching = false,
  error,
  search,
  onSearchChange,
  sortBy,
  sortOrder,
  onSortChange,
  pageMeta,
  pageSize,
  onPageChange,
  onPageSizeChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  onRetry,
  onAddProduct,
  canCreate = true,
  canEdit = true,
  onViewProduct,
  onEditProduct,
  onDeleteProduct,
  onViewStockLevels,
  onViewStockMovements,
}: ProductsCatalogViewProps) {
  const [internalViewMode, setInternalViewMode] = useState<ProductsViewMode>("grouped");
  const viewMode = controlledViewMode ?? internalViewMode;
  const setViewMode = (nextMode: ProductsViewMode) => {
    if (onViewModeChange) onViewModeChange(nextMode);
    else setInternalViewMode(nextMode);
  };
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [openGstId, setOpenGstId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [gstFilter, setGstFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);
  const [searchInput, setSearchInput] = useState(search);
  const searchDebounceRef = useRef<number | null>(null);
  const lastCommittedSearchRef = useRef(search);

  useEffect(() => {
    if (search !== lastCommittedSearchRef.current) {
      lastCommittedSearchRef.current = search;
      setSearchInput(search);
    }
  }, [search]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) window.clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const commitSearch = (nextVal: string, immediate = false) => {
    setSearchInput(nextVal);
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    if (immediate) {
      lastCommittedSearchRef.current = nextVal;
      onSearchChange(nextVal);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      searchDebounceRef.current = null;
      lastCommittedSearchRef.current = nextVal;
      onSearchChange(nextVal);
    }, 320);
  };

  // Close action menus and GST popovers on outside click or scroll
  useEffect(() => {
    if (!openMenuId && !openGstId) return;
    const close = () => {
      setOpenMenuId(null);
      setOpenGstId(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [openMenuId, openGstId]);

  // Unique category options derived from loaded catalog
  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    products.forEach((p) => {
      names.add(p.category?.name || "Uncategorized");
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const isPending = searchInput.trim() !== search.trim() || isFetching;
  const activeQuery = search.trim().toLowerCase();

  // Auto-expand parents whose variants match the active search query, and collapse when cleared
  useEffect(() => {
    if (!activeQuery || viewMode !== "grouped") {
      setExpandedIds([]);
      return;
    }
    const matchedParents = products
      .filter((p) => {
        if (!p.hasVariants) return false;
        const variants = getActiveVariants(p);
        return variants.some((v) => matchesVariantQuery(v, activeQuery));
      })
      .map((p) => p.id);
    setExpandedIds(matchedParents);
  }, [activeQuery, products, viewMode]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (typeFilter === "SIMPLE" && p.hasVariants) return false;
      if (typeFilter === "VARIABLE" && !p.hasVariants) return false;

      const catName = p.category?.name || "Uncategorized";
      if (categoryFilter !== "ALL" && catName !== categoryFilter) return false;

      const variants = getActiveVariants(p);
      if (gstFilter !== "ALL") {
        const matchesGst =
          p.taxRateId === gstFilter ||
          variants.some((v) => v.taxRateId === gstFilter);
        if (!matchesGst) return false;
      }

      if (stockFilter !== "ALL") {
        const pStatus = getParentStockStatus(p);
        if (pStatus !== stockFilter) return false;
      }

      if (q) {
        const parentMatches =
          String(p.name || "").toLowerCase().includes(q) ||
          String(p.sku || "").toLowerCase().includes(q) ||
          String(p.barcode || "").toLowerCase().includes(q);
        const variantMatches = variants.some(
          (v) =>
            String(v.sku || "").toLowerCase().includes(q) ||
            String(v.barcode || "").toLowerCase().includes(q) ||
            String(v.attributeSearch || v.name || "").toLowerCase().includes(q),
        );
        if (!parentMatches && !variantMatches) return false;
      }

      return true;
    });

    return list;
  }, [products, search, typeFilter, categoryFilter, gstFilter, stockFilter]);

  const flatRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows: Array<{ product: any; variant: any }> = [];
    filteredProducts.forEach((product) => {
      const variants = getActiveVariants(product);
      variants.forEach((variant) => {
        if (gstFilter !== "ALL" && variant.taxRateId !== gstFilter) return;
        if (stockFilter !== "ALL") {
          const vStatus = getVariantStockStatus(variant, product);
          if (vStatus !== stockFilter) return;
        }
        if (q) {
          const matchesParent =
            String(product.name || "").toLowerCase().includes(q) ||
            String(product.sku || "").toLowerCase().includes(q) ||
            String(product.barcode || "").toLowerCase().includes(q);
          const matchesVariant =
            String(variant.sku || "").toLowerCase().includes(q) ||
            String(variant.barcode || "").toLowerCase().includes(q) ||
            String(variant.attributeSearch || variant.name || "")
              .toLowerCase()
              .includes(q);
          if (!matchesParent && !matchesVariant) return;
        }
        rows.push({ product, variant });
      });
    });

    const dir = sortOrder === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "sku") {
        cmp = String(a.variant.sku || a.product.sku || "").localeCompare(
          String(b.variant.sku || b.product.sku || ""),
        );
      } else if (sortBy === "name") {
        const aName = a.product.hasVariants
          ? String(a.variant.attributeSearch || a.variant.name || a.product.name || "")
          : String(a.product.name || "");
        const bName = b.product.hasVariants
          ? String(b.variant.attributeSearch || b.variant.name || b.product.name || "")
          : String(b.product.name || "");
        cmp = aName.localeCompare(bName);
      } else if (sortBy === "purchasePrice") {
        cmp = Number(a.variant.purchasePrice || 0) - Number(b.variant.purchasePrice || 0);
      } else if (sortBy === "mrp") {
        cmp = Number(a.variant.mrp || 0) - Number(b.variant.mrp || 0);
      } else if (sortBy === "retailPrice") {
        cmp = Number(a.variant.retailPrice || 0) - Number(b.variant.retailPrice || 0);
      } else if (sortBy === "totalStock") {
        cmp = Number(a.variant.totalStock || 0) - Number(b.variant.totalStock || 0);
      }
      if (cmp !== 0) return cmp * dir;
      return (
        String(a.variant.sku || "").localeCompare(String(b.variant.sku || "")) ||
        String(a.variant.id || "").localeCompare(String(b.variant.id || ""))
      );
    });
    return rows;
  }, [filteredProducts, gstFilter, stockFilter, search, sortBy, sortOrder]);

  const isSearchSpinnerActive = searchInput.trim() !== search.trim() || isSearchFetching;

  const handleHeaderSort = (field: InventorySortField) => {
    const next = getNextSortState(sortBy, sortOrder, field);
    onSortChange(next.sortBy, next.sortOrder);
    onPageChange(1);
  };

  const hasActiveFilters =
    Boolean(search.trim()) ||
    categoryFilter !== "ALL" ||
    gstFilter !== "ALL" ||
    stockFilter !== "ALL" ||
    typeFilter !== "ALL" ||
    sortBy !== "sku" ||
    sortOrder !== "asc";

  const clearFilters = () => {
    onSearchChange("");
    onSortChange("sku", "asc");
    onPageChange(1);
    setCategoryFilter("ALL");
    setGstFilter("ALL");
    setStockFilter("ALL");
    setTypeFilter("ALL");
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const openMenuAt = (menuKey: string, rect: DOMRect) => {
    if (openMenuId === menuKey) {
      setOpenMenuId(null);
      return;
    }
    const menuWidth = 224;
    const menuHeight = 156;
    const collisionPadding = 12;
    const openUp =
      window.innerHeight - rect.bottom < menuHeight + collisionPadding &&
      rect.top > menuHeight + collisionPadding;
    setMenuPos({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(
        collisionPadding,
        Math.min(
          window.innerWidth - menuWidth - collisionPadding,
          rect.right - menuWidth,
        ),
      ),
      openUp,
    });
    setOpenMenuId(menuKey);
  };

  return (
    <div className="space-y-3">
      {/* Compact ERP Toolbar */}
      <div className="rounded-xl border border-border/80 bg-[#FAFAF8] p-3 dark:bg-surface-secondary/30">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex-1 min-w-[220px] max-w-md">
            <Input
              aria-label="Search products by name, SKU, or barcode"
              placeholder="Search by product name, SKU, or barcode..."
              value={searchInput}
              onChange={(e) => commitSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  commitSearch(searchInput, true);
                }
              }}
              prefixIcon={<Search className="h-3.5 w-3.5" />}
              suffixIcon={
                isSearchSpinnerActive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-text-tertiary" aria-label="Searching" />
                ) : searchInput ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => commitSearch("", true)}
                    className="rounded p-0.5 text-text-tertiary hover:text-text-primary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
              className="bg-white dark:bg-surface"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Grouped / Flat View Switcher */}
            <div
              role="group"
              aria-label="Product listing view mode"
              className="inline-flex rounded-lg border border-border bg-white p-0.5 dark:bg-surface"
            >
              <button
                type="button"
                onClick={() => setViewMode("grouped")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === "grouped"
                    ? "bg-slate-900 text-white dark:bg-accent"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Grouped
              </button>
              <button
                type="button"
                onClick={() => setViewMode("flat")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === "flat"
                    ? "bg-slate-900 text-white dark:bg-accent"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Flat
              </button>
            </div>
          </div>
        </div>

        {/* Filter & Sort Row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
          <div className="w-36">
            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { value: "ALL", label: "All Categories" },
                ...categoryOptions.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
          <div className="w-32">
            <Select
              aria-label="Filter by GST rate"
              value={gstFilter}
              onChange={(e) => setGstFilter(e.target.value)}
              options={[
                { value: "ALL", label: "All GST" },
                ...taxRates.map((tr) => ({
                  value: tr.id,
                  label: tr.name || `${tr.rate}%`,
                })),
              ]}
            />
          </div>
          <div className="w-36">
            <Select
              aria-label="Filter by stock status"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              options={[
                { value: "ALL", label: "All Stock" },
                { value: "IN_STOCK", label: "In Stock" },
                { value: "LOW_STOCK", label: "Low Stock" },
                { value: "OUT_OF_STOCK", label: "Out of Stock" },
              ]}
            />
          </div>
          <div className="w-32">
            <Select
              aria-label="Filter by product type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              options={[
                { value: "ALL", label: "All Types" },
                { value: "SIMPLE", label: "Simple" },
                { value: "VARIABLE", label: "Variable" },
              ]}
            />
          </div>
          <div className="min-w-[215px]">
            <Select
              aria-label="Sort products"
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split(":") as [
                  InventorySortField,
                  SortOrder,
                ];
                onSortChange(field, order);
                onPageChange(1);
              }}
              options={[
                { value: "sku:asc", label: "SKU: A → Z" },
                { value: "sku:desc", label: "SKU: Z → A" },
                { value: "name:asc", label: "Product: A → Z" },
                { value: "name:desc", label: "Product: Z → A" },
                { value: "totalStock:desc", label: "Stock: High → Low" },
                { value: "totalStock:asc", label: "Stock: Low → High" },
                { value: "retailPrice:desc", label: "Retail: High → Low" },
                { value: "retailPrice:asc", label: "Retail: Low → High" },
              ]}
            />
          </div>

          {hasActiveFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={clearFilters}
              className="h-8 px-2.5 text-xs text-text-secondary hover:text-text-primary"
            >
              <X className="mr-1 h-3.5 w-3.5" />
              Clear Filters
            </Button>
          )}
        </div>
      </div>

      {/* Loading / Error / Empty / Table States */}
      {loading && products.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-border/80 bg-white p-4 dark:bg-surface">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-danger/30 bg-white px-6 py-12 text-center dark:bg-surface">
          <AlertCircle className="h-8 w-8 text-danger" />
          <h3 className="mt-3 text-sm font-semibold text-text-primary">
            Unable to load products
          </h3>
          <p className="mt-1 max-w-md text-xs text-text-secondary">{error}</p>
          <Button
            size="sm"
            variant="primary"
            className="mt-4"
            onClick={onRetry}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Retry
          </Button>
        </div>
      ) : (viewMode === "grouped" ? filteredProducts.length === 0 : flatRows.length === 0) ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white px-6 py-12 text-center dark:bg-surface">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-secondary text-text-tertiary">
            <Package className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-text-primary">
            No products found
          </h3>
          <p className="mt-1 max-w-sm text-xs text-text-secondary">
            {hasActiveFilters
              ? "No products match your current search or filter criteria."
              : "Add your first product to start tracking inventory, pricing, and GST."}
          </p>
          <div className="mt-4 flex items-center gap-2">
            {hasActiveFilters && (
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                Clear Filters
              </Button>
            )}
            {canCreate && <Button
              size="sm"
              variant="primary"
              onClick={onAddProduct}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              Add Product
            </Button>}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Table */}
          <div className={`hidden md:block rounded-xl border border-border/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-surface transition-opacity duration-150 motion-reduce:transition-none ${isPending ? "opacity-60 pointer-events-none" : "opacity-100"}`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1296px] table-fixed border-collapse text-left text-xs">
                <colgroup>
                  {PRODUCT_COLUMNS.map((col) => (
                    <col key={col.key} className={col.width} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-20 border-b border-border bg-[#F8F8F6] text-[11px] font-semibold uppercase tracking-wider text-text-secondary dark:bg-surface-secondary">
                  <tr>
                    {PRODUCT_COLUMNS.map((col, idx) => (
                      <SortableHeader
                        key={col.key}
                        column={col}
                        sortBy={sortBy}
                        sortOrder={sortOrder}
                        onSort={handleHeaderSort}
                        className={
                          col.key === "sku"
                            ? "rounded-tl-xl max-xl:sticky max-xl:left-0 max-xl:z-30 max-xl:bg-[#F8F8F6] dark:max-xl:bg-surface-secondary"
                            : col.key === "name"
                              ? "max-xl:sticky max-xl:left-[198px] max-xl:z-30 max-xl:bg-[#F8F8F6] dark:max-xl:bg-surface-secondary"
                              : idx === PRODUCT_COLUMNS.length - 1
                                ? "rounded-tr-xl max-xl:sticky max-xl:right-0 max-xl:z-30 max-xl:bg-[#F8F8F6] dark:max-xl:bg-surface-secondary"
                                : ""
                        }
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {viewMode === "grouped"
                    ? filteredProducts.map((product) => {
                        const variants = getActiveVariants(product);
                        const matchingVariants = activeQuery
                          ? variants.filter((v) => matchesVariantQuery(v, activeQuery))
                          : variants;
                        const visibleVariants =
                          activeQuery && matchingVariants.length > 0
                            ? matchingVariants
                            : variants;
                        const hasExpandableVariants =
                          Boolean(product.hasVariants) && variants.length > 1;
                        const isExpanded =
                          hasExpandableVariants && expandedIds.includes(product.id);
                        const gstInfo = getParentGstDisplay(product);
                        const purchasePrices = variants
                          .map((v) => Number(v.purchasePrice || 0))
                          .filter((n) => Number.isFinite(n));
                        const mrps = variants
                          .map((v) => Number(v.mrp || 0))
                          .filter((n) => Number.isFinite(n));
                        const retailPrices = variants
                          .map((v) => Number(v.retailPrice || 0))
                          .filter((n) => Number.isFinite(n));
                        const hasRetailExceedsMrp = variants.some(
                          (v) =>
                            Number(v.mrp || 0) > 0 &&
                            Number(v.retailPrice || 0) > Number(v.mrp || 0),
                        );
                        const purchaseRangeText = formatPriceRange(purchasePrices);
                        const mrpRangeText = formatPriceRange(mrps);
                        const retailRangeText = formatPriceRange(retailPrices);
                        const parentStatus = getParentStockStatus(product);
                        const parentMenuKey = `p-${product.id}`;
                        const isMenuOpen = openMenuId === parentMenuKey;
                        const parentSecondaryLine = product.hasVariants
                          ? [
                              `${variants.length} ${variants.length === 1 ? "variant" : "variants"}`,
                              product.category?.name,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : [product.barcode, product.category?.name]
                              .filter(Boolean)
                              .join(" · ");

                        return (
                          <React.Fragment key={product.id}>
                            <tr
                              tabIndex={0}
                              onClick={() => onViewProduct(product)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && e.target === e.currentTarget) {
                                  onViewProduct(product);
                                }
                              }}
                              className={`group min-h-[72px] cursor-pointer transition-colors hover:bg-[#FAFAF8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:hover:bg-surface-secondary/30 ${
                                isMenuOpen
                                  ? "bg-surface-secondary/60"
                                  : "bg-white dark:bg-surface"
                              }`}
                            >
                              <SkuCell
                                sku={product.sku}
                                query={activeQuery}
                                hasExpandableVariants={hasExpandableVariants}
                                isExpanded={isExpanded}
                                productName={product.name}
                                onToggleExpand={() => toggleExpand(product.id)}
                                stickyClassName="max-xl:sticky max-xl:left-0 max-xl:z-10 max-xl:bg-white dark:max-xl:bg-surface"
                              />
                              <ProductCell
                                productName={product.name}
                                imageUrl={product.imageUrl}
                                secondaryLine={parentSecondaryLine}
                                query={activeQuery}
                                highlightSecondary={!product.hasVariants}
                                stickyClassName="max-xl:sticky max-xl:left-[198px] max-xl:z-10 max-xl:bg-white dark:max-xl:bg-surface"
                              />
                              <GstCell
                                label={gstInfo.label}
                                sub={gstInfo.sub}
                                isMultiRate={gstInfo.isMultiRate}
                                breakdown={gstInfo.breakdown}
                                breakdownText={gstInfo.breakdownText}
                                isPopoverOpen={openGstId === product.id}
                                onTogglePopover={() =>
                                  setOpenGstId((prev) =>
                                    prev === product.id ? null : product.id,
                                  )
                                }
                              />
                              <PriceCell text={purchaseRangeText} />
                              <PriceCell text={mrpRangeText} />
                              <PriceCell
                                text={retailRangeText}
                                emphasized
                                warningTitle={
                                  hasRetailExceedsMrp
                                    ? "Retail price exceeds MRP"
                                    : undefined
                                }
                              />
                              <StockCell
                                quantity={product.totalStock}
                                unit={product.unit}
                              />
                              <StatusBadge status={parentStatus} />
                              <RowActions
                                itemName={product.name}
                                canEdit={canEdit}
                                isMenuOpen={isMenuOpen}
                                menuPos={menuPos}
                                onEdit={() => onEditProduct(product)}
                                onToggleMenu={(rect) => openMenuAt(parentMenuKey, rect)}
                                onCloseMenu={() => setOpenMenuId(null)}
                                onViewStockLevels={() => onViewStockLevels(product.sku)}
                                onViewStockMovements={() =>
                                  onViewStockMovements(product.sku)
                                }
                                onDelete={
                                  onDeleteProduct
                                    ? () => onDeleteProduct(product)
                                    : undefined
                                }
                                stickyClassName="max-xl:sticky max-xl:right-0 max-xl:z-10 max-xl:bg-white dark:max-xl:bg-surface"
                              />
                            </tr>

                            {/* Nested Expandable Variant Rows */}
                            {isExpanded &&
                              visibleVariants.map((variant, vIdx) => {
                                const vStatus = getVariantStockStatus(
                                  variant,
                                  product,
                                );
                                const vGstLabel =
                                  variant.taxRate?.name ||
                                  (variant.taxRate?.rate != null
                                    ? `${variant.taxRate.rate}%`
                                    : "—");
                                const vIsZeroGst = isZeroGstRate(
                                  vGstLabel,
                                  variant.taxRate?.rate,
                                );
                                const vGstSub = vIsZeroGst
                                  ? ""
                                  : variant.isTaxInclusive
                                    ? "Inclusive"
                                    : "Exclusive";
                                const vRetailExceedsMrp =
                                  Number(variant.mrp || 0) > 0 &&
                                  Number(variant.retailPrice || 0) >
                                    Number(variant.mrp || 0);
                                const vMenuKey = `v-${variant.id || `${product.id}-${vIdx}`}`;
                                const vMenuOpen = openMenuId === vMenuKey;
                                const attrText = formatVariantAttributes(variant);
                                const variantSecondary = [
                                  attrText,
                                  variant.barcode || product.barcode,
                                ]
                                  .filter(Boolean)
                                  .join(" · ");
                                return (
                                  <tr
                                    key={variant.id || `${product.id}-${vIdx}`}
                                    onClick={() => onViewProduct(product)}
                                    className="group min-h-[72px] cursor-pointer bg-[#F6F6F3] transition-colors hover:bg-[#EFEFEA] dark:bg-surface-secondary/50 dark:hover:bg-surface-secondary/70"
                                  >
                                    <SkuCell
                                      sku={variant.sku || product.sku}
                                      query={activeQuery}
                                      isNested
                                      stickyClassName="max-xl:sticky max-xl:left-0 max-xl:z-10 max-xl:bg-[#F6F6F3] dark:max-xl:bg-surface-secondary/50"
                                    />
                                    <ProductCell
                                      productName={product.name}
                                      imageUrl={variant.imageUrl || product.imageUrl}
                                      secondaryLine={variantSecondary}
                                      query={activeQuery}
                                      highlightSecondary
                                      stickyClassName="max-xl:sticky max-xl:left-[198px] max-xl:z-10 max-xl:bg-[#F6F6F3] dark:max-xl:bg-surface-secondary/50"
                                    />
                                    <GstCell label={vGstLabel} sub={vGstSub} />
                                    <PriceCell
                                      text={formatInrCurrency(variant.purchasePrice)}
                                    />
                                    <PriceCell text={formatInrCurrency(variant.mrp)} />
                                    <PriceCell
                                      text={formatInrCurrency(variant.retailPrice)}
                                      emphasized
                                      warningTitle={
                                        vRetailExceedsMrp
                                          ? "Retail price exceeds MRP"
                                          : undefined
                                      }
                                    />
                                    <StockCell
                                      quantity={variant.totalStock}
                                      unit={product.unit}
                                    />
                                    <StatusBadge
                                      status={vStatus}
                                      isActive={variant.isActive !== false}
                                    />
                                    <RowActions
                                      itemName={variant.sku || product.name}
                                      canEdit={canEdit}
                                      isMenuOpen={vMenuOpen}
                                      menuPos={menuPos}
                                      onEdit={() => onEditProduct(product)}
                                      onToggleMenu={(rect) =>
                                        openMenuAt(vMenuKey, rect)
                                      }
                                      onCloseMenu={() => setOpenMenuId(null)}
                                      onViewStockLevels={() =>
                                        onViewStockLevels(variant.sku || product.sku)
                                      }
                                      onViewStockMovements={() =>
                                        onViewStockMovements(variant.sku || product.sku)
                                      }
                                      onDelete={
                                        onDeleteProduct
                                          ? () => onDeleteProduct(product)
                                          : undefined
                                      }
                                      deleteLabel={
                                        product.hasVariants
                                          ? "Delete variant"
                                          : "Delete Product"
                                      }
                                      deleteDisabled={
                                        Boolean(product.hasVariants) &&
                                        variants.length <= 1
                                      }
                                      stickyClassName="max-xl:sticky max-xl:right-0 max-xl:z-10 max-xl:bg-[#F6F6F3] dark:max-xl:bg-surface-secondary/50"
                                    />
                                  </tr>
                                );
                              })}
                          </React.Fragment>
                        );
                      })
                    : flatRows.map(({ product, variant }) => {
                        const activeVariants = getActiveVariants(product);
                        const vStatus = getVariantStockStatus(variant, product);
                        const vGstLabel =
                          variant.taxRate?.name ||
                          (variant.taxRate?.rate != null
                            ? `${variant.taxRate.rate}%`
                            : "—");
                        const vIsZeroGst = isZeroGstRate(
                          vGstLabel,
                          variant.taxRate?.rate,
                        );
                        const vGstSub = vIsZeroGst
                          ? ""
                          : variant.isTaxInclusive
                            ? "Inclusive"
                            : "Exclusive";
                        const vRetailExceedsMrp =
                          Number(variant.mrp || 0) > 0 &&
                          Number(variant.retailPrice || 0) > Number(variant.mrp || 0);
                        const flatMenuKey = `flat-${variant.id || `${product.id}-${variant.sku}`}`;
                        const isMenuOpen = openMenuId === flatMenuKey;
                        const barcodeVal = variant.barcode || product.barcode;
                        const flatSecondaryLine = product.hasVariants
                          ? [formatVariantAttributes(variant), barcodeVal]
                              .filter(Boolean)
                              .join(" · ")
                          : [barcodeVal, product.category?.name]
                              .filter(Boolean)
                              .join(" · ");

                        return (
                          <tr
                            key={variant.id || `${product.id}-${variant.sku}`}
                            tabIndex={0}
                            onClick={() => onViewProduct(product)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && e.target === e.currentTarget) {
                                onViewProduct(product);
                              }
                            }}
                            className={`group min-h-[72px] cursor-pointer transition-colors hover:bg-[#FAFAF8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:hover:bg-surface-secondary/30 ${
                              isMenuOpen
                                ? "bg-surface-secondary/60"
                                : "bg-white dark:bg-surface"
                            }`}
                          >
                            <SkuCell
                              sku={variant.sku || product.sku}
                              query={activeQuery}
                              stickyClassName="max-xl:sticky max-xl:left-0 max-xl:z-10 max-xl:bg-white dark:max-xl:bg-surface"
                            />
                            <ProductCell
                              productName={product.name}
                              imageUrl={variant.imageUrl || product.imageUrl}
                              secondaryLine={flatSecondaryLine}
                              query={activeQuery}
                              highlightSecondary
                              stickyClassName="max-xl:sticky max-xl:left-[198px] max-xl:z-10 max-xl:bg-white dark:max-xl:bg-surface"
                            />
                            <GstCell label={vGstLabel} sub={vGstSub} />
                            <PriceCell
                              text={formatInrCurrency(variant.purchasePrice)}
                            />
                            <PriceCell text={formatInrCurrency(variant.mrp)} />
                            <PriceCell
                              text={formatInrCurrency(variant.retailPrice)}
                              emphasized
                              warningTitle={
                                vRetailExceedsMrp
                                  ? "Retail price exceeds MRP"
                                  : undefined
                              }
                            />
                            <StockCell
                              quantity={variant.totalStock}
                              unit={product.unit}
                            />
                            <StatusBadge
                              status={vStatus}
                              isActive={variant.isActive !== false}
                            />
                            <RowActions
                              itemName={
                                product.hasVariants
                                  ? `${product.name} (${formatVariantAttributes(variant)})`
                                  : product.name
                              }
                              canEdit={canEdit}
                              isMenuOpen={isMenuOpen}
                              menuPos={menuPos}
                              onEdit={() => onEditProduct(product)}
                              onToggleMenu={(rect) => openMenuAt(flatMenuKey, rect)}
                              onCloseMenu={() => setOpenMenuId(null)}
                              onViewStockLevels={() =>
                                onViewStockLevels(variant.sku || product.sku)
                              }
                              onViewStockMovements={() =>
                                onViewStockMovements(variant.sku || product.sku)
                              }
                              onDelete={
                                onDeleteProduct
                                  ? () => onDeleteProduct(product)
                                  : undefined
                              }
                              deleteLabel={
                                product.hasVariants
                                  ? "Delete variant"
                                  : "Delete Product"
                              }
                              deleteDisabled={
                                Boolean(product.hasVariants) &&
                                activeVariants.length <= 1
                              }
                              stickyClassName="max-xl:sticky max-xl:right-0 max-xl:z-10 max-xl:bg-white dark:max-xl:bg-surface"
                            />
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-2.5 md:hidden">
            {viewMode === "grouped"
              ? filteredProducts.map((product) => {
                  const variants = getActiveVariants(product);
                  const isExpanded =
                    product.hasVariants && expandedIds.includes(product.id);
                  const retailPrices = variants.map((v) =>
                    Number(v.retailPrice || 0),
                  );
                  const parentStatus = getParentStockStatus(product);

                  return (
                    <div
                      key={product.id}
                      className="rounded-xl border border-border/80 bg-white p-3 dark:bg-surface"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-medium text-accent">
                              {product.sku}
                            </span>
                            <StockStatusBadge status={parentStatus} />
                          </div>
                          <button
                            type="button"
                            onClick={() => onViewProduct(product)}
                            className="mt-1 block truncate text-left text-sm font-semibold text-text-primary"
                          >
                            {product.name}
                          </button>
                          <div className="mt-0.5 text-[11px] text-text-tertiary">
                            {product.hasVariants
                              ? `${variants.length} variants`
                              : product.barcode || "Simple product"}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-xs font-semibold text-text-primary">
                            {formatUnitQuantity(product.totalStock, product.unit)}{" "}
                            {product.unit?.symbol || ""}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-text-secondary">
                            {formatPriceRange(retailPrices)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2">
                        {product.hasVariants ? (
                          <button
                            type="button"
                            onClick={() => toggleExpand(product.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-accent"
                          >
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                isExpanded ? "rotate-180" : ""
                              }`}
                            />
                            {isExpanded ? "Hide variants" : "Show variants"}
                          </button>
                        ) : (
                          <span className="text-[11px] text-text-tertiary">
                            {getParentGstDisplay(product).label}
                          </span>
                        )}
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onViewProduct(product)}
                            className="h-7 px-2 text-xs"
                          >
                            View
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onEditProduct(product)}
                            className="h-7 px-2.5 text-xs"
                          >
                            Edit
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-2 space-y-1.5 border-t border-border/60 pt-2">
                          {variants.map((variant, vIdx) => (
                            <div
                              key={variant.id || `${product.id}-m-${vIdx}`}
                              className="flex items-center justify-between rounded-lg border border-border/60 bg-[#F6F6F3] px-2.5 py-2 text-xs dark:bg-surface-secondary/50"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-text-primary truncate">
                                  {variant.attributeSearch || variant.name}
                                </div>
                                <div className="font-mono text-[10px] text-accent">
                                  {variant.sku}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right font-mono">
                                  <div className="text-[11px] font-semibold">
                                    {formatUnitQuantity(variant.totalStock, product.unit)}{" "}
                                    {product.unit?.symbol || ""}
                                  </div>
                                  <div className="text-[10px] text-text-secondary">
                                    {formatInrCurrency(variant.retailPrice)}
                                  </div>
                                </div>
                                <StockStatusBadge
                                  status={getVariantStockStatus(variant, product)}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              : flatRows.map(({ product, variant }) => (
                  <div
                    key={variant.id || `${product.id}-${variant.sku}`}
                    className="rounded-xl border border-border/80 bg-white p-3 dark:bg-surface"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium text-accent">
                            {variant.sku || product.sku}
                          </span>
                          <StockStatusBadge
                            status={getVariantStockStatus(variant, product)}
                          />
                        </div>
                        <div className="mt-1 text-sm font-semibold text-text-primary">
                          {product.hasVariants
                            ? variant.attributeSearch || variant.name
                            : product.name}
                        </div>
                        {product.hasVariants && (
                          <div className="text-[11px] text-text-tertiary">
                            {product.name}
                          </div>
                        )}
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-xs font-semibold">
                          {formatUnitQuantity(variant.totalStock, product.unit)}{" "}
                          {product.unit?.symbol || ""}
                        </div>
                        <div className="text-[11px] text-text-secondary">
                          {formatInrCurrency(variant.retailPrice)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
          </div>

          <DataTablePagination
            currentPage={pageMeta.page}
            pageSize={pageSize}
            totalRecords={pageMeta.total}
            totalPages={pageMeta.totalPages}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            recordLabel="products"
            showPageNumbers
            className="mt-4 border-border/80"
          />
        </>
      )}
    </div>
  );
}
