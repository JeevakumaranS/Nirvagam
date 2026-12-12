"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { formatUnitQuantity } from "@nirvagam/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  LayoutGrid,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";

export type ProductsViewMode = "grouped" | "flat";
export type StockStatusKey = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

interface ProductsCatalogViewProps {
  products: any[];
  taxRates: any[];
  loading: boolean;
  error?: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  pageMeta: PaginationMeta;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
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

const formatMoney = (n: any) =>
  `₹${Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatRangeBound = (n: number) => {
  const num = Number(n || 0);
  const isWhole = Math.abs(num - Math.round(num)) < 0.005;
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  })}`;
};

const formatPriceRange = (values: number[]): string => {
  if (!values.length) return "—";
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (Math.abs(max - min) < 0.005) return formatMoney(min);
  return `${formatRangeBound(min)} – ${formatRangeBound(max)}`;
};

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

const getActiveVariants = (product: any): any[] => {
  const all = product.variants || [];
  if (product.hasVariants) {
    const combo = all.filter((v: any) => v.combinationKey);
    return combo.length ? combo : all;
  }
  const std = all.find((v: any) => v.name === "Standard");
  return std ? [std] : all.slice(0, 1);
};

const getVariantStockStatus = (variant: any, product: any): StockStatusKey => {
  const stock = Number(variant?.totalStock || 0);
  if (stock <= 0) return "OUT_OF_STOCK";
  const min = Number(variant?.minStockLevel ?? product?.minStockLevel ?? 0);
  if (variant?.isLowStock || (min > 0 && stock <= min)) return "LOW_STOCK";
  return "IN_STOCK";
};

const getParentStockStatus = (product: any): StockStatusKey => {
  const total = Number(product?.totalStock || 0);
  if (total <= 0) return "OUT_OF_STOCK";
  if (product.hasVariants) {
    const variants = getActiveVariants(product);
    const totalMin = variants.reduce(
      (sum: number, v: any) =>
        sum + Number(v.minStockLevel ?? product.minStockLevel ?? 0),
      0,
    );
    if (totalMin > 0 && total <= totalMin) return "LOW_STOCK";
    return "IN_STOCK";
  }
  const min = Number(product?.minStockLevel || 0);
  if (product?.isLowStock || (min > 0 && total <= min)) return "LOW_STOCK";
  return "IN_STOCK";
};

const StockStatusBadge = ({ status }: { status: StockStatusKey }) => {
  if (status === "OUT_OF_STOCK") {
    return (
      <Badge size="sm" variant="danger">
        Out of Stock
      </Badge>
    );
  }
  if (status === "LOW_STOCK") {
    return (
      <Badge size="sm" variant="warning">
        Low Stock
      </Badge>
    );
  }
  return (
    <Badge size="sm" variant="success">
      In Stock
    </Badge>
  );
};

const getParentGstDisplay = (product: any) => {
  const variants = getActiveVariants(product);
  const rates = variants
    .map((v: any) => v.taxRate?.name || (v.taxRate?.rate != null ? `${v.taxRate.rate}%` : null))
    .filter(Boolean);
  const unique = Array.from(new Set(rates));
  if (unique.length > 1) {
    return { label: "Multiple Rates", sub: `${unique.length} GST slabs` };
  }
  if (unique.length === 1) {
    const v = variants[0];
    return {
      label: unique[0] as string,
      sub: v?.isTaxInclusive ? "Inclusive" : "Exclusive",
    };
  }
  return {
    label: product.taxRate?.name || "—",
    sub: "",
  };
};

export function ProductsCatalogView({
  products,
  taxRates,
  loading,
  error,
  search,
  onSearchChange,
  pageMeta,
  pageSize,
  onPageChange,
  onPageSizeChange,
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
  const [viewMode, setViewMode] = useState<ProductsViewMode>("grouped");
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [gstFilter, setGstFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<
    | "name_asc"
    | "name_desc"
    | "stock_desc"
    | "stock_asc"
    | "price_desc"
    | "price_asc"
    | "sku_asc"
  >("name_asc");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  // Close action menus on outside click or scroll
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [openMenuId]);

  // Unique category options derived from loaded catalog
  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    products.forEach((p) => {
      names.add(p.category?.name || "Uncategorized");
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [products]);

  // Auto-expand parents whose variants match the active search query
  useEffect(() => {
    const q = search.trim().toLowerCase();
    if (!q || viewMode !== "grouped") return;
    const matchedParents = products
      .filter((p) => {
        if (!p.hasVariants) return false;
        const variants = getActiveVariants(p);
        return variants.some(
          (v) =>
            String(v.sku || "").toLowerCase().includes(q) ||
            String(v.barcode || "").toLowerCase().includes(q) ||
            String(v.attributeSearch || v.name || "").toLowerCase().includes(q),
        );
      })
      .map((p) => p.id);
    if (matchedParents.length > 0) {
      setExpandedIds((prev) => Array.from(new Set([...prev, ...matchedParents])));
    }
  }, [search, products, viewMode]);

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

    return [...list].sort((a, b) => {
      const aVariants = getActiveVariants(a);
      const bVariants = getActiveVariants(b);
      const aPrice = aVariants[0]?.retailPrice ?? 0;
      const bPrice = bVariants[0]?.retailPrice ?? 0;
      switch (sortBy) {
        case "name_desc":
          return String(b.name || "").localeCompare(String(a.name || ""));
        case "stock_desc":
          return Number(b.totalStock || 0) - Number(a.totalStock || 0);
        case "stock_asc":
          return Number(a.totalStock || 0) - Number(b.totalStock || 0);
        case "price_desc":
          return Number(bPrice) - Number(aPrice);
        case "price_asc":
          return Number(aPrice) - Number(bPrice);
        case "sku_asc":
          return String(a.sku || "").localeCompare(String(b.sku || ""));
        case "name_asc":
        default:
          return String(a.name || "").localeCompare(String(b.name || ""));
      }
    });
  }, [products, search, typeFilter, categoryFilter, gstFilter, stockFilter, sortBy]);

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

    return rows.sort((a, b) => {
      switch (sortBy) {
        case "name_desc":
          return String(b.product.name || "").localeCompare(
            String(a.product.name || ""),
          );
        case "stock_desc":
          return (
            Number(b.variant.totalStock || 0) -
            Number(a.variant.totalStock || 0)
          );
        case "stock_asc":
          return (
            Number(a.variant.totalStock || 0) -
            Number(b.variant.totalStock || 0)
          );
        case "price_desc":
          return (
            Number(b.variant.retailPrice || 0) -
            Number(a.variant.retailPrice || 0)
          );
        case "price_asc":
          return (
            Number(a.variant.retailPrice || 0) -
            Number(b.variant.retailPrice || 0)
          );
        case "sku_asc":
          return String(a.variant.sku || "").localeCompare(
            String(b.variant.sku || ""),
          );
        case "name_asc":
        default:
          return String(a.product.name || "").localeCompare(
            String(b.product.name || ""),
          );
      }
    });
  }, [filteredProducts, gstFilter, stockFilter, search, sortBy]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    categoryFilter !== "ALL" ||
    gstFilter !== "ALL" ||
    stockFilter !== "ALL" ||
    typeFilter !== "ALL" ||
    sortBy !== "name_asc";

  const clearFilters = () => {
    onSearchChange("");
    onPageChange(1);
    setCategoryFilter("ALL");
    setGstFilter("ALL");
    setStockFilter("ALL");
    setTypeFilter("ALL");
    setSortBy("name_asc");
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const renderParentActionsMenu = (product: any) => {
    const isOpen = openMenuId === `p-${product.id}`;
    return (
      <div className="relative inline-flex items-center justify-end gap-1">
        {canEdit && <Button
          size="sm"
          variant="secondary"
          onClick={() => onEditProduct(product)}
          className="h-7 px-2.5 text-xs"
        >
          <Pencil className="mr-1 h-3 w-3" />
          Edit
        </Button>}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isOpen) {
              setOpenMenuId(null);
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const menuWidth = 192;
            const menuHeight = 220;
            const openUp =
              window.innerHeight - rect.bottom < menuHeight &&
              rect.top > menuHeight;
            setMenuPos({
              top: openUp ? rect.top - 6 : rect.bottom + 6,
              left: Math.max(
                8,
                Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth),
              ),
              openUp,
            });
            setOpenMenuId(`p-${product.id}`);
          }}
          aria-label={`More actions for ${product.name}`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/80 bg-white text-text-secondary hover:bg-surface-secondary hover:text-text-primary dark:bg-surface"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
        {isOpen &&
          menuPos &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                top: menuPos.top,
                left: menuPos.left,
                transform: menuPos.openUp ? "translateY(-100%)" : undefined,
              }}
              className="fixed z-[9999] w-48 rounded-lg border border-border bg-white p-1 shadow-xl dark:bg-surface"
            >
              {canEdit && <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onViewProduct(product);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-surface-secondary"
              >
                <Eye className="h-3.5 w-3.5 text-text-secondary" />
                View Product
              </button>}
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onEditProduct(product);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-surface-secondary"
              >
                <Pencil className="h-3.5 w-3.5 text-text-secondary" />
                {product.hasVariants ? "Edit & Manage Variants" : "Edit Product"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onViewStockLevels(product.sku || product.name);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-surface-secondary"
              >
                <Boxes className="h-3.5 w-3.5 text-text-secondary" />
                View Stock Levels
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  onViewStockMovements(product.sku || product.name);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-surface-secondary"
              >
                <Activity className="h-3.5 w-3.5 text-text-secondary" />
                View Stock Movements
              </button>
              {onDeleteProduct && (
                <>
                  <div className="my-1 border-t border-border/60" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onDeleteProduct(product);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Product
                  </button>
                </>
              )}
            </div>,
            document.body,
          )}
      </div>
    );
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
              value={search}
              onChange={(e) => {
                onSearchChange(e.target.value);
                onPageChange(1);
              }}
              prefixIcon={<Search className="h-3.5 w-3.5" />}
              suffixIcon={
                search ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      onSearchChange("");
                      onPageChange(1);
                    }}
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
          <div className="w-44">
            <Select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              options={[
                { value: "name_asc", label: "Sort: Name (A–Z)" },
                { value: "name_desc", label: "Sort: Name (Z–A)" },
                { value: "stock_desc", label: "Sort: Stock (High–Low)" },
                { value: "stock_asc", label: "Sort: Stock (Low–High)" },
                { value: "price_desc", label: "Sort: Price (High–Low)" },
                { value: "price_asc", label: "Sort: Price (Low–High)" },
                { value: "sku_asc", label: "Sort: SKU (A–Z)" },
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
      {loading ? (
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
          <div className="hidden md:block overflow-hidden rounded-xl border border-border/80 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-surface">
            <div className="max-h-[640px] overflow-x-auto overflow-y-auto [scrollbar-gutter:stable]">
              {viewMode === "grouped" ? (
                <table className="w-full min-w-[1478px] table-fixed border-collapse text-left text-xs">
                  <colgroup>
                    <col className="w-[48px]" />
                    <col className="w-[200px]" />
                    <col className="w-[260px]" />
                    <col className="w-[130px]" />
                    <col className="w-[150px]" />
                    <col className="w-[150px]" />
                    <col className="w-[170px]" />
                    <col className="w-[110px]" />
                    <col className="w-[120px]" />
                    <col className="w-[140px]" />
                  </colgroup>
                  <thead className="sticky top-0 z-10 border-b border-border bg-[#F8F8F6] text-[11px] font-semibold uppercase tracking-wider text-text-secondary dark:bg-surface-secondary">
                    <tr>
                      <th className="px-3 py-2.5 text-center" aria-label="Expand" />
                      <th className="px-4 py-2.5 whitespace-nowrap">SKU</th>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">GST</th>
                      <th className="px-4 py-2.5 whitespace-nowrap text-right">
                        Purchase Price
                      </th>
                      <th className="px-4 py-2.5 whitespace-nowrap text-right">
                        MRP
                      </th>
                      <th className="px-4 py-2.5 whitespace-nowrap text-right">
                        Retail Price
                      </th>
                      <th className="px-4 py-2.5 whitespace-nowrap text-right">
                        Total Stock
                      </th>
                      <th className="px-4 py-2.5 whitespace-nowrap text-center">
                        Status
                      </th>
                      <th className="px-4 py-2.5 whitespace-nowrap text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredProducts.map((product) => {
                      const variants = getActiveVariants(product);
                      const isExpanded =
                        product.hasVariants && expandedIds.includes(product.id);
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

                      return (
                        <React.Fragment key={product.id}>
                          <tr className="group transition-colors hover:bg-[#FAFAF8] dark:hover:bg-surface-secondary/30">
                            <td className="px-3 py-2.5 text-center">
                              {product.hasVariants ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(product.id)}
                                  aria-label={`${isExpanded ? "Collapse" : "Expand"} variants for ${product.name}`}
                                  aria-expanded={isExpanded}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-border/70 bg-white text-text-secondary transition-colors hover:border-accent hover:text-accent dark:bg-surface"
                                >
                                  <ChevronRight
                                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                                      isExpanded ? "rotate-90" : ""
                                    }`}
                                  />
                                </button>
                              ) : (
                                <span className="inline-block h-1.5 w-1.5 rounded-full bg-border" />
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-xs font-medium text-accent">
                              <button
                                type="button"
                                onClick={() => onViewProduct(product)}
                                title={product.sku}
                                className="block w-full truncate text-left hover:underline"
                              >
                                {product.sku}
                              </button>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {product.imageUrl ? (
                                  <img
                                    src={product.imageUrl}
                                    alt={product.name}
                                    className="h-8 w-8 shrink-0 rounded-md border border-border object-cover"
                                  />
                                ) : (
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-[#F8F8F6] text-text-tertiary dark:bg-surface-secondary">
                                    <Package className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => onViewProduct(product)}
                                    className="block truncate text-left font-medium text-text-primary hover:text-accent hover:underline"
                                  >
                                    {product.name}
                                  </button>
                                  <div className="flex items-center gap-1.5 text-[11px] text-text-tertiary">
                                    {product.hasVariants ? (
                                      <span>
                                        {variants.length}{" "}
                                        {variants.length === 1
                                          ? "variant"
                                          : "variants"}
                                      </span>
                                    ) : (
                                      <span>
                                        {product.barcode || "Simple product"}
                                      </span>
                                    )}
                                    {product.category?.name && (
                                      <>
                                        <span>·</span>
                                        <span className="truncate">
                                          {product.category.name}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <div className="truncate font-medium text-text-primary">
                                {gstInfo.label}
                              </div>
                              {gstInfo.sub && (
                                <div className="truncate text-[10px] text-text-tertiary">
                                  {gstInfo.sub}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono tabular-nums text-text-secondary">
                              <span className="block truncate" title={purchaseRangeText}>
                                {purchaseRangeText}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono tabular-nums text-text-secondary">
                              <span className="block truncate" title={mrpRangeText}>
                                {mrpRangeText}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-right font-mono tabular-nums font-medium text-text-primary">
                              <div className="inline-flex max-w-full items-center justify-end gap-1.5">
                                {hasRetailExceedsMrp && (
                                  <span
                                    title="Retail price exceeds MRP"
                                    className="inline-flex shrink-0 text-amber-500"
                                  >
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                  </span>
                                )}
                                <span className="truncate" title={retailRangeText}>
                                  {retailRangeText}
                                </span>
                              </div>
                            </td>
                            <td className="pl-6 pr-4 py-2.5 whitespace-nowrap text-right font-mono tabular-nums text-text-primary">
                              <div className="inline-flex min-w-[90px] items-baseline justify-end gap-1">
                                <span className="font-medium">
                                  {formatUnitQuantity(product.totalStock, product.unit)}
                                </span>
                                <span className="text-[11px] font-normal text-text-tertiary">
                                  {product.unit?.symbol || "pcs"}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-center">
                              <StockStatusBadge status={parentStatus} />
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-right">
                              {renderParentActionsMenu(product)}
                            </td>
                          </tr>

                          {/* Nested Expandable Variant Rows */}
                          {isExpanded &&
                            variants.map((variant, vIdx) => {
                              const vStatus = getVariantStockStatus(
                                variant,
                                product,
                              );
                              const vGstLabel =
                                variant.taxRate?.name ||
                                (variant.taxRate?.rate != null
                                  ? `${variant.taxRate.rate}%`
                                  : "—");
                              const sameGstAsParent =
                                gstInfo.label !== "Multiple Rates" &&
                                vGstLabel === gstInfo.label;
                              const vRetailExceedsMrp =
                                Number(variant.mrp || 0) > 0 &&
                                Number(variant.retailPrice || 0) > Number(variant.mrp || 0);
                              const vMenuKey = `v-${variant.id || `${product.id}-${vIdx}`}`;
                              const vMenuOpen = openMenuId === vMenuKey;
                              const attrText = formatVariantAttributes(variant);
                              return (
                                <tr
                                  key={variant.id || `${product.id}-${vIdx}`}
                                  className="bg-[#F6F6F3] transition-colors hover:bg-[#EFEFEA] dark:bg-surface-secondary/50 dark:hover:bg-surface-secondary/70"
                                >
                                  <td className="px-3 py-2 text-center">
                                    <div className="mx-auto h-5 w-px bg-border" />
                                  </td>
                                  <td className="border-l-2 border-l-accent/40 px-4 py-2 font-mono text-xs text-accent">
                                    <span className="block truncate" title={variant.sku}>
                                      {variant.sku}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2">
                                    <div className="min-w-0 pl-2">
                                      <div
                                        className="truncate text-xs font-medium text-text-primary"
                                        title={attrText}
                                      >
                                        {attrText}
                                      </div>
                                      <div className="truncate font-mono text-[10px] text-text-tertiary">
                                        {variant.barcode
                                          ? `Barcode: ${variant.barcode}`
                                          : "No barcode"}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-2 whitespace-nowrap text-[11px] text-text-secondary">
                                    {sameGstAsParent ? (
                                      <span className="text-text-tertiary">—</span>
                                    ) : (
                                      <>
                                        <div className="truncate">{vGstLabel}</div>
                                        <div className="text-[10px] text-text-tertiary">
                                          {variant.isTaxInclusive
                                            ? "Inclusive"
                                            : "Exclusive"}
                                        </div>
                                      </>
                                    )}
                                  </td>
                                  <td className="px-4 py-2 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-text-secondary">
                                    <span className="block truncate" title={formatMoney(variant.purchasePrice)}>
                                      {formatMoney(variant.purchasePrice)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-text-secondary">
                                    <span className="block truncate" title={formatMoney(variant.mrp)}>
                                      {formatMoney(variant.mrp)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2 whitespace-nowrap text-right font-mono tabular-nums text-[11px] font-medium text-text-primary">
                                    <div className="inline-flex max-w-full items-center justify-end gap-1.5">
                                      {vRetailExceedsMrp && (
                                        <span
                                          title="Retail price exceeds MRP"
                                          className="inline-flex shrink-0 text-amber-500"
                                        >
                                          <AlertTriangle className="h-3.5 w-3.5" />
                                        </span>
                                      )}
                                      <span className="truncate" title={formatMoney(variant.retailPrice)}>
                                        {formatMoney(variant.retailPrice)}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="pl-6 pr-4 py-2 whitespace-nowrap text-right font-mono tabular-nums text-xs text-text-primary">
                                    <div className="inline-flex min-w-[90px] items-baseline justify-end gap-1">
                                      <span className="font-medium">
                                        {formatUnitQuantity(variant.totalStock, product.unit)}
                                      </span>
                                      <span className="text-[11px] font-normal text-text-tertiary">
                                        {product.unit?.symbol || "pcs"}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-2 whitespace-nowrap text-center">
                                    {!variant.isActive ? (
                                      <Badge size="sm" variant="neutral">
                                        Inactive
                                      </Badge>
                                    ) : (
                                      <StockStatusBadge status={vStatus} />
                                    )}
                                  </td>
                                  <td className="px-4 py-2 whitespace-nowrap text-right">
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => onEditProduct(product)}
                                        className="h-6 px-2 text-[11px]"
                                      >
                                        <Pencil className="mr-1 h-3 w-3" />
                                        Edit
                                      </Button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (vMenuOpen) {
                                            setOpenMenuId(null);
                                            return;
                                          }
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          const menuWidth = 176;
                                          const menuHeight = 140;
                                          const openUp =
                                            window.innerHeight - rect.bottom < menuHeight &&
                                            rect.top > menuHeight;
                                          setMenuPos({
                                            top: openUp ? rect.top - 6 : rect.bottom + 6,
                                            left: Math.max(
                                              8,
                                              Math.min(
                                                window.innerWidth - menuWidth - 8,
                                                rect.right - menuWidth,
                                              ),
                                            ),
                                            openUp,
                                          });
                                          setOpenMenuId(vMenuKey);
                                        }}
                                        aria-label={`More actions for ${variant.sku}`}
                                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border/80 bg-white text-text-secondary hover:bg-surface-secondary hover:text-text-primary dark:bg-surface"
                                      >
                                        <MoreHorizontal className="h-3.5 w-3.5" />
                                      </button>
                                      {vMenuOpen &&
                                        menuPos &&
                                        typeof document !== "undefined" &&
                                        createPortal(
                                          <div
                                            onClick={(e) => e.stopPropagation()}
                                            style={{
                                              top: menuPos.top,
                                              left: menuPos.left,
                                              transform: menuPos.openUp
                                                ? "translateY(-100%)"
                                                : undefined,
                                            }}
                                            className="fixed z-[9999] w-44 rounded-lg border border-border bg-white p-1 shadow-xl dark:bg-surface"
                                          >
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenMenuId(null);
                                                onViewStockLevels(variant.sku);
                                              }}
                                              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-surface-secondary"
                                            >
                                              <Boxes className="h-3.5 w-3.5 text-text-secondary" />
                                              View Stock Levels
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenMenuId(null);
                                                onViewStockMovements(variant.sku);
                                              }}
                                              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-text-primary hover:bg-surface-secondary"
                                            >
                                              <Activity className="h-3.5 w-3.5 text-text-secondary" />
                                              View Stock Movements
                                            </button>
                                          </div>,
                                          document.body,
                                        )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                /* Flat View Table */
                <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-border bg-[#F8F8F6] text-[11px] font-semibold uppercase tracking-wider text-text-secondary dark:bg-surface-secondary">
                    <tr>
                      <th className="w-[14%] px-3 py-2.5 whitespace-nowrap">SKU</th>
                      <th className="w-[24%] px-3 py-2.5">Variant / Product</th>
                      <th className="w-[12%] px-3 py-2.5 whitespace-nowrap">
                        Barcode
                      </th>
                      <th className="w-[10%] px-3 py-2.5 whitespace-nowrap">GST</th>
                      <th className="w-[9%] px-3 py-2.5 whitespace-nowrap text-right">
                        Purchase
                      </th>
                      <th className="w-[8%] px-3 py-2.5 whitespace-nowrap text-right">
                        MRP
                      </th>
                      <th className="w-[9%] px-3 py-2.5 whitespace-nowrap text-right">
                        Retail
                      </th>
                      <th className="w-[7%] px-3 py-2.5 whitespace-nowrap text-right">
                        Stock
                      </th>
                      <th className="w-[8%] px-3 py-2.5 whitespace-nowrap text-center">
                        Status
                      </th>
                      <th className="w-[9%] px-3 py-2.5 whitespace-nowrap text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {flatRows.map(({ product, variant }) => {
                      const vStatus = getVariantStockStatus(variant, product);
                      return (
                        <tr
                          key={variant.id || `${product.id}-${variant.sku}`}
                          className="transition-colors hover:bg-[#FAFAF8] dark:hover:bg-surface-secondary/30"
                        >
                          <td className="px-3 py-2.5 whitespace-nowrap font-mono text-xs font-medium text-accent">
                            {variant.sku || product.sku}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-text-primary">
                              {product.hasVariants
                                ? variant.attributeSearch || variant.name
                                : product.name}
                            </div>
                            <div className="text-[11px] text-text-tertiary">
                              {product.hasVariants
                                ? `${product.name} · ${product.sku}`
                                : "Simple product"}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-text-secondary">
                            {variant.barcode || product.barcode || "—"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-text-secondary">
                            <div>{variant.taxRate?.name || "—"}</div>
                            <div className="text-[10px] text-text-tertiary">
                              {variant.isTaxInclusive
                                ? "Inclusive"
                                : "Exclusive"}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right font-mono text-text-secondary">
                            {formatMoney(variant.purchasePrice)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right font-mono text-text-secondary">
                            {formatMoney(variant.mrp)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right font-mono font-medium text-text-primary">
                            {formatMoney(variant.retailPrice)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right font-mono font-semibold text-text-primary">
                            {formatUnitQuantity(variant.totalStock, product.unit)}{" "}
                            <span className="text-[10px] font-normal text-text-tertiary">
                              {product.unit?.symbol || ""}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-center">
                            {!variant.isActive ? (
                              <Badge size="sm" variant="neutral">
                                Inactive
                              </Badge>
                            ) : (
                              <StockStatusBadge status={vStatus} />
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => onEditProduct(product)}
                                className="h-7 px-2 text-xs"
                              >
                                Edit
                              </Button>
                              <button
                                type="button"
                                title="View Stock Movements"
                                onClick={() =>
                                  onViewStockMovements(variant.sku || product.sku)
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded border border-border/70 text-text-secondary hover:bg-surface-secondary hover:text-accent"
                              >
                                <Activity className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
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
                                    {formatMoney(variant.retailPrice)}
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
                          {formatMoney(variant.retailPrice)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
          </div>

          {/* Pagination & Rows per page */}
          <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-[#FAFAF8] px-3 py-2 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between dark:bg-surface-secondary/30">
            <div className="flex items-center gap-2">
              <span>
                Page <strong className="text-text-primary">{pageMeta.page}</strong>{" "}
                of <strong className="text-text-primary">{pageMeta.totalPages}</strong>{" "}
                · {pageMeta.total} total products
              </span>
              <div className="w-28">
                <Select
                  aria-label="Rows per page"
                  value={String(pageSize)}
                  onChange={(e) => {
                    onPageSizeChange(Number(e.target.value));
                    onPageChange(1);
                  }}
                  options={[
                    { value: "10", label: "10 / page" },
                    { value: "25", label: "25 / page" },
                    { value: "50", label: "50 / page" },
                    { value: "100", label: "100 / page" },
                  ]}
                />
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={!pageMeta.hasPrevPage}
                onClick={() => onPageChange(pageMeta.page - 1)}
                className="h-7 px-2 text-xs bg-white dark:bg-surface"
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!pageMeta.hasNextPage}
                onClick={() => onPageChange(pageMeta.page + 1)}
                className="h-7 px-2 text-xs bg-white dark:bg-surface"
              >
                Next
                <ChevronRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
