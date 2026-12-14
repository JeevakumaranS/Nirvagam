"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { formatUnitQuantity, isUnitDecimalAllowed } from "@nirvagam/shared";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmptyState,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth-context";
import {
  AlertTriangle,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Layers,
  Package,
  PackageX,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ImportExportActions } from "@/components/import-export/import-export-actions";
import { ProductsCatalogView } from "@/components/inventory/products-catalog-view";
import { gstService } from "@/services/gst/gst.service";

type Tab =
  | "overview"
  | "products"
  | "levels"
  | "movements"
  | "transfers";
type PaginatedList = "products" | "levels" | "movements" | "transfers";
type PaginationMeta = {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
};
const PAGE_SIZE = 10;
const emptyPaginationMeta: PaginationMeta = {
  total: 0,
  page: 1,
  limit: PAGE_SIZE,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};
const tabs = [
  "overview",
  "products",
  "levels",
  "movements",
  "transfers",
].map((id) => ({
  id,
  label: id === "levels" ? "Stock Levels" : id[0].toUpperCase() + id.slice(1),
}));
const money = (n: any) =>
  `₹ ${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const standardVariant = (product: any) =>
  (product.variants || []).find((variant: any) => variant.name === "Standard");
const emptyVariant = (taxRateId = "") => ({
  attributes: {},
  purchasePrice: "",
  mrp: "",
  retailPrice: "",
  minStockLevel: "",
  taxRateId,
  isTaxInclusive: false,
});

export default function InventoryPage() {
  const { user } = useAuth();
  const isInventoryAdmin = Boolean(user?.roles?.some((role) => ["SUPER_ADMIN", "BUSINESS_OWNER", "BUSINESS_ADMIN"].includes(role)));
  const canCreateProducts = isInventoryAdmin || Boolean(user?.permissions?.includes("inventory:product_create"));
  const canEditProducts = isInventoryAdmin || Boolean(user?.permissions?.includes("inventory:product_edit"));
  const canDeleteProducts = isInventoryAdmin || Boolean(user?.permissions?.includes("inventory:product_delete"));
  const canAdjustStock = isInventoryAdmin || Boolean(user?.permissions?.includes("inventory:stock_adjust"));
  const canTransferStock = isInventoryAdmin || Boolean(user?.permissions?.includes("inventory:stock_transfer"));
  const canImportExportStock = isInventoryAdmin || Boolean(user?.permissions?.includes("inventory:stock_import_export"));
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("overview");
  const [products, setProducts] = useState<any[]>([]);
  const [inventoryVariants, setInventoryVariants] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [productPageSize, setProductPageSize] = useState(PAGE_SIZE);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<
    "product" | "operation" | "transfer" | null
  >(null);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [units, setUnits] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const { toast } = useToast();
  const [transferMovements, setTransferMovements] = useState<any[]>([]);
  const [pages, setPages] = useState<Record<PaginatedList, number>>({
    products: 1,
    levels: 1,
    movements: 1,
    transfers: 1,
  });
  const [pageMeta, setPageMeta] = useState<
    Record<PaginatedList, PaginationMeta>
  >({
    products: { ...emptyPaginationMeta },
    levels: { ...emptyPaginationMeta },
    movements: { ...emptyPaginationMeta },
    transfers: { ...emptyPaginationMeta },
  });
  const [form, setForm] = useState<any>({
    name: "",
    sku: "",
    barcode: "",
    hsnCode: "",
    description: "",
    minStockLevel: "",
    unitId: "",
    taxRateId: "",
    isTaxInclusive: false,
    hasVariants: false,
    variants: [emptyVariant()],
    attributeDefinitions: [],
    stockAllocations: [],
  });
  const [operation, setOperation] = useState<any>({
    type: "IN",
    variantId: "",
    branchId: "",
    quantity: 1,
    unitCost: 0,
    reason: "",
    reference: "",
  });
  const [transfer, setTransfer] = useState<any>({
    variantId: "",
    fromBranchId: "",
    toBranchId: "",
    quantity: 1,
    reason: "",
  });
  const [expandedProducts, setExpandedProducts] = useState<string[]>([]);
  const refreshUnits = useCallback(async () => {
    try {
      const data = await apiFetch("/products/meta/units");
      setUnits(Array.isArray(data) ? data : []);
    } catch (error: any) {
      toast({
        type: "error",
        title: "Unable to refresh units",
        message: error.message,
      });
    }
  }, [toast]);
  const loadInventoryVariants = async () => {
    try {
      const data = await apiFetch("/products/inventory/variants");
      setInventoryVariants(data || []);
    } catch (error: any) {
      toast({
        type: "error",
        title: "Unable to load inventory variants",
        message: error.message,
      });
    }
  };
  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [p, o, b, m, tr, br, u, t] = await Promise.all([
        apiFetch("/products", {
          params: { search: debouncedSearch, page: pages.products, limit: productPageSize },
        }),
        apiFetch("/products/inventory/overview"),
        apiFetch("/products/inventory/balances", {
          params: { search: debouncedSearch, page: pages.levels, limit: PAGE_SIZE },
        }),
        apiFetch("/products/inventory/movements", {
          params: { search: debouncedSearch, page: pages.movements, limit: PAGE_SIZE },
        }),
        apiFetch("/products/inventory/movements", {
          params: {
            search: debouncedSearch,
            page: pages.transfers,
            limit: PAGE_SIZE,
            transfersOnly: true,
          },
        }),
        apiFetch("/products/inventory/branches"),
        apiFetch("/products/meta/units"),
        apiFetch("/products/meta/tax-rates"),
      ]);
      setProducts(p?.data || []);
      if (!debouncedSearch) {
        unfilteredCacheRef.current = {
          page: pages.products,
          limit: productPageSize,
          data: p?.data || [],
          meta: p?.meta || { ...emptyPaginationMeta },
        };
      }
      setOverview(o || {});
      setBalances(b?.data || []);
      setMovements(m?.data || []);
      setTransferMovements(tr?.data || []);
      setPageMeta({
        products: p?.meta || { ...emptyPaginationMeta },
        levels: b?.meta || { ...emptyPaginationMeta },
        movements: m?.meta || { ...emptyPaginationMeta },
        transfers: tr?.meta || { ...emptyPaginationMeta },
      });
      setBranches(br || []);
      setUnits(u || []);
      setTaxRates(t || []);
      if (!form.unitId)
        setForm((x: any) => {
          const taxRateId =
            t?.find((tax: any) => tax.isDefault)?.id || t?.[0]?.id || "";
          return {
            ...x,
            unitId:
              u?.find((unit: any) => unit.isDefault)?.id || u?.[0]?.id || "",
            taxRateId,
            variants: x.variants.length
              ? x.variants.map((variant: any, index: number) =>
                  index === 0 && !variant.taxRateId
                    ? { ...variant, taxRateId }
                    : variant,
                )
              : [emptyVariant(taxRateId)],
          };
        });
    } catch (e: any) {
      setLoadError(e.message || "Unable to load inventory");
      toast({
        type: "error",
        title: "Inventory failed to load",
        message: e.message,
      });
    } finally {
      setLoading(false);
    }
  };
  const hasLoadedRef = useRef(false);
  const fullCatalogLoadedRef = useRef(false);
  const searchSeqRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const unfilteredCacheRef = useRef<{
    page: number;
    limit: number;
    data: any[];
    meta: PaginationMeta;
  } | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const trimmed = search.trim();
    if (
      !trimmed &&
      tab === "products" &&
      unfilteredCacheRef.current &&
      unfilteredCacheRef.current.page === pages.products &&
      unfilteredCacheRef.current.limit === productPageSize
    ) {
      searchAbortRef.current?.abort();
      searchSeqRef.current += 1;
      setProducts(unfilteredCacheRef.current.data);
      setPageMeta((prev) => ({ ...prev, products: unfilteredCacheRef.current!.meta }));
      setDebouncedSearch("");
      return;
    }
    const timer = setTimeout(() => setDebouncedSearch(trimmed), 150);
    return () => clearTimeout(timer);
  }, [search, tab, pages.products, productPageSize]);
  useAutoRefresh(load);

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      load();
      return;
    }
    const query = debouncedSearch.trim();
    if (tab === "products") {
      // Only skip the network call if we still hold the complete unfiltered catalog in memory.
      if (
        fullCatalogLoadedRef.current &&
        pages.products === 1 &&
        pageMeta.products.total <= productPageSize
      ) {
        return;
      }
      if (
        !query &&
        unfilteredCacheRef.current &&
        unfilteredCacheRef.current.page === pages.products &&
        unfilteredCacheRef.current.limit === productPageSize
      ) {
        searchAbortRef.current?.abort();
        searchSeqRef.current += 1;
        setProducts(unfilteredCacheRef.current.data);
        setPageMeta((prev) => ({ ...prev, products: unfilteredCacheRef.current!.meta }));
        return;
      }
      if (query) fullCatalogLoadedRef.current = false;
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const seq = ++searchSeqRef.current;
      apiFetch("/products", {
        params: { search: query, page: pages.products, limit: productPageSize },
        signal: controller.signal,
      })
        .then((p) => {
          if (seq !== searchSeqRef.current) return;
          setProducts(p?.data || []);
          if (p?.meta) setPageMeta((prev) => ({ ...prev, products: p.meta }));
          if (!query) {
            unfilteredCacheRef.current = {
              page: pages.products,
              limit: productPageSize,
              data: p?.data || [],
              meta: p?.meta || { ...emptyPaginationMeta },
            };
          }
          fullCatalogLoadedRef.current =
            !query &&
            pages.products === 1 &&
            Boolean(p?.meta && p.meta.total <= productPageSize);
        })
        .catch(() => undefined);
      return () => controller.abort();
    }
    const endpoint =
      tab === "levels"
        ? { url: "/products/inventory/balances", key: "levels" as const, page: pages.levels, extra: {} }
        : tab === "movements"
          ? { url: "/products/inventory/movements", key: "movements" as const, page: pages.movements, extra: {} }
          : tab === "transfers"
            ? { url: "/products/inventory/movements", key: "transfers" as const, page: pages.transfers, extra: { transfersOnly: true } }
            : null;
    if (!endpoint) return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const seq = ++searchSeqRef.current;
    apiFetch(endpoint.url, {
      params: { search: query, page: endpoint.page, limit: PAGE_SIZE, ...endpoint.extra },
      signal: controller.signal,
    })
      .then((res) => {
        if (seq !== searchSeqRef.current) return;
        if (endpoint.key === "levels") setBalances(res?.data || []);
        else if (endpoint.key === "movements") setMovements(res?.data || []);
        else setTransferMovements(res?.data || []);
        if (res?.meta) setPageMeta((prev) => ({ ...prev, [endpoint.key]: res.meta }));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [debouncedSearch, pages, productPageSize, tab]);
  useEffect(() => {
    loadInventoryVariants();
  }, []);
  useEffect(() => {
    window.addEventListener("focus", refreshUnits);
    return () => window.removeEventListener("focus", refreshUnits);
  }, [refreshUnits]);
  const changePage = (list: PaginatedList, page: number) =>
    setPages((current) => ({ ...current, [list]: page }));
  const variants = inventoryVariants;
  const submit = async (
    url: string,
    body: any,
    title: string,
    method = "POST",
  ) => {
    try {
      setSubmitting(true);
      let payload =
        url === "/products/inventory/operations"
          ? {
              ...body,
              quantity: numberValue(body.quantity),
              unitCost: numberValue(body.unitCost),
            }
          : url === "/products/inventory/transfers"
            ? { ...body, quantity: numberValue(body.quantity) }
            : body;
      if (url === "/products" || method === "PATCH") {
        const productFields = { ...body };
        delete productFields.attributeDefinitions;
        delete productFields.variantDefaults;
        delete productFields.purchasePrice;
        delete productFields.mrp;
        delete productFields.retailPrice;
        delete productFields.isTaxInclusive;
        payload = {
          ...productFields,
          taxRateId: body.variants?.[0]?.taxRateId || body.taxRateId,
          minStockLevel: numberValue(body.minStockLevel),
          variants: (body.variants || []).map((variant: any) => ({
            ...variant,
            purchasePrice: numberValue(variant.purchasePrice),
            mrp: numberValue(variant.mrp),
            retailPrice: numberValue(variant.retailPrice),
            minStockLevel: numberValue(variant.minStockLevel),
            taxRateId: variant.taxRateId || body.taxRateId,
            isTaxInclusive: Boolean(variant.isTaxInclusive),
          })),
          stockAllocations: (body.stockAllocations || []).map(
            (allocation: any) => ({
              ...allocation,
              quantity: numberValue(allocation.quantity),
            }),
          ),
        };
      }
      await apiFetch(url, { method, body: JSON.stringify(payload) });
      toast({
        type: "success",
        title,
        message:
          url === "/products" || method === "PATCH"
            ? "Product details saved."
            : "Balances and movement history updated.",
      });
      if (url === "/products" || method === "PATCH") {
        setForm({
          name: "",
          sku: "",
          barcode: "",
          hsnCode: "",
          description: "",
          minStockLevel: "",
          unitId:
            units.find((unit: any) => unit.isDefault)?.id || units[0]?.id || "",
          taxRateId:
            taxRates.find((tax: any) => tax.isDefault)?.id ||
            taxRates[0]?.id ||
            "",
          isTaxInclusive: false,
          hasVariants: false,
          variants: [
            emptyVariant(
              taxRates.find((tax: any) => tax.isDefault)?.id ||
                taxRates[0]?.id ||
                "",
            ),
          ],
          attributeDefinitions: [],
          stockAllocations: [],
        });
        setEditingProduct(null);
        await loadInventoryVariants();
      }
      setModal(null);
      load();
    } catch (e: any) {
      toast({ type: "error", title: "Operation failed", message: e.message });
    } finally {
      setSubmitting(false);
    }
  };
  const numberValue = (value: any, fallback = 0) =>
    value === "" || value === undefined || value === null
      ? fallback
      : Number(value);
  const saveProduct = (e: any) => {
    e.preventDefault();
    if (!form.name.trim() || !form.sku.trim())
      return toast({
        type: "warning",
        title: "Required fields",
        message: "Product name and SKU are required.",
      });
    if (!form.unitId)
      return toast({
        type: "warning",
        title: "Metadata required",
        message: "Select a unit before saving.",
      });
    if (form.hasVariants && !form.variants.length)
      return toast({
        type: "warning",
        title: "Variants required",
        message: "Generate at least one product variant.",
      });
    if (
      (form.variants || []).some(
        (variant: any) => !variant.taxRateId && !form.taxRateId,
      )
    )
      return toast({
        type: "warning",
        title: "GST rate required",
        message: "Select a GST rate for each product variant.",
      });
    submit(
      editingProduct ? `/products/${editingProduct.id}` : "/products",
      form,
      editingProduct ? "Product updated" : "Product created",
      editingProduct ? "PATCH" : "POST",
    );
  };
  const handleDeleteProduct = async (product: any) => {
    if (!window.confirm(`Delete "${product.name}" (${product.sku})?`)) return;
    try {
      await apiFetch(`/products/${product.id}`, { method: "DELETE" });
      if (selectedProduct?.id === product.id) setSelectedProduct(null);
      toast({ title: "Product deleted", type: "success" });
      load();
    } catch (error: any) {
      toast({ title: "Delete failed", message: error.message, type: "error" });
    }
  };
  const openEditProduct = (product: any) => {
    setSelectedProduct(null);
    setEditingProduct(product);
    const variantRows = (product.variants || [])
      .filter((variant: any) => variant.combinationKey)
      .map((variant: any) => {
        const {
          taxRate,
          stockBalances,
          totalStock,
          isLowStock,
          isOutOfStock,
          ...editable
        } = variant;
        return {
          ...editable,
          taxRateId: variant.taxRateId || taxRate?.id || product.taxRateId || "",
          isTaxInclusive: variant.isTaxInclusive ?? product.isTaxInclusive ?? false,
          purchasePrice: Number(variant.purchasePrice || 0),
          mrp: Number(variant.mrp || 0),
          retailPrice: Number(variant.retailPrice || 0),
          minStockLevel: Number(variant.minStockLevel || 0),
        };
      });
    const attributeNames = Array.from(
      new Set(
        variantRows.flatMap((variant: any) =>
          Object.keys(variant.attributes || {}),
        ),
      ),
    );
    const attributeDefinitions = attributeNames.map((name: any) => ({
      name,
      values: Array.from(
        new Set(
          variantRows
            .map((variant: any) => variant.attributes?.[name])
            .filter(Boolean),
        ),
      ).join(", "),
    }));
    const standard = (product.variants || []).find(
      (variant: any) => variant.name === "Standard",
    );
    let standardVariant = emptyVariant(product.taxRateId || "");
    if (standard) {
      const {
        taxRate,
        stockBalances,
        totalStock,
        isLowStock,
        isOutOfStock,
        ...editable
      } = standard;
      standardVariant = {
        ...emptyVariant(
          standard.taxRateId || standard.taxRate?.id || product.taxRateId || "",
        ),
        ...editable,
        taxRateId:
          standard.taxRateId || standard.taxRate?.id || product.taxRateId || "",
        isTaxInclusive:
          standard.isTaxInclusive ?? product.isTaxInclusive ?? false,
      };
    }
    const stockAllocations = product.hasVariants
      ? []
      : (standard?.stockBalances || [])
          .filter((balance: any) => Number(balance.quantity) > 0)
          .map((balance: any) => ({
            branchId: balance.branchId,
            sku: "",
            quantity: Number(balance.quantity),
          }));
    setForm({
      name: product.name || "",
      sku: product.sku || "",
      barcode: product.barcode || "",
      hsnCode: product.hsnCode || "",
      description: product.description || "",
      minStockLevel: Number(product.minStockLevel || 0),
      unitId: product.unitId || "",
      taxRateId: product.taxRateId || "",
      isTaxInclusive: product.isTaxInclusive ?? false,
      imageUrl: product.imageUrl || "",
      hasVariants: Boolean(product.hasVariants),
      variants: product.hasVariants ? variantRows : [standardVariant],
      attributeDefinitions,
      stockAllocations,
    });
    setModal("product");
  };
  const stat = (label: string, value: any, icon: any, tone = "text-accent") => (
    <Card className="h-full">
      <CardContent className="flex min-h-[88px] items-center gap-3 p-4">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-subtle ${tone}`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-[11px] leading-tight text-text-secondary">
            {label}
          </div>
          <div className="mt-1 truncate text-lg font-semibold text-text-primary">
            {value}
          </div>
        </div>
      </CardContent>
    </Card>
  );
  const showSearch = ["levels", "movements", "transfers"].includes(
    tab,
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text-primary">
            {t("page_inventoryTitle")}
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            {t("page_inventorySub")}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 self-start sm:self-auto">
          {tab === "products" && <ImportExportActions operation="catalog" canImport={canImportExportStock} onComplete={load} />}
          {canCreateProducts && <Button
            size="sm"
            variant="secondary"
            onClick={load}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Refresh
          </Button>}
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setEditingProduct(null);
              setForm({
                name: "",
                sku: "",
                barcode: "",
                hsnCode: "",
                description: "",
                minStockLevel: "",
                unitId:
                  units.find((unit: any) => unit.isDefault)?.id ||
                  units[0]?.id ||
                  "",
                taxRateId:
                  taxRates.find((tax: any) => tax.isDefault)?.id ||
                  taxRates[0]?.id ||
                  "",
                isTaxInclusive: false,
                hasVariants: false,
                variants: [
                  emptyVariant(
                    taxRates.find((tax: any) => tax.isDefault)?.id ||
                      taxRates[0]?.id ||
                      "",
                  ),
                ],
                attributeDefinitions: [],
                stockAllocations: [],
              });
              setModal("product");
            }}
            icon={<Plus className="h-3.5 w-3.5" />}
          >
            Add Product
          </Button>
        </div>
      </header>

      <div className="min-w-0 overflow-hidden">
        <Tabs
          tabs={tabs}
          activeTab={tab}
          onChange={(id) => setTab(id as Tab)}
          className="w-full overflow-x-auto whitespace-nowrap"
        />
      </div>

      {showSearch && (
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full max-w-sm">
            <Input
              placeholder="Search products, SKU or barcode..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPages({
                  products: 1,
                  levels: 1,
                  movements: 1,
                  transfers: 1,
                });
              }}
            />
          </div>
          {(tab === "movements" || tab === "transfers") && ((tab === "transfers" ? canTransferStock : canAdjustStock) && <Button
              size="sm"
              variant="primary"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => {
                if (tab === "transfers") {
                  setModal("transfer");
                } else {
                  setOperation({ ...operation, type: "IN" });
                  setModal("operation");
                }
              }}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              {tab === "transfers" ? "Transfer stock" : "Record movement"}
            </Button>)}
        </div>
      )}

      {loading && tab !== "products" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-[88px] w-full" />
            <Skeleton className="h-[88px] w-full" />
            <Skeleton className="h-[88px] w-full" />
            <Skeleton className="h-[88px] w-full" />
          </div>
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <div className="min-w-0">
          {tab === "overview" && (() => {
            const totalProducts = Number(overview.totalProducts || 0);
            const totalVariants = Number(overview.totalVariants || 0);
            const totalStockQuantity = Number(overview.totalStockQuantity || 0);
            const lowStockProducts = Number(overview.lowStockProducts || 0);
            const outOfStockProducts = Number(overview.outOfStockProducts || 0);
            const inStockProducts = Number(
              overview.inStockProducts ??
                Math.max(0, totalProducts - lowStockProducts - outOfStockProducts),
            );
            const unitBreakdown: any[] = Array.isArray(overview.stockUnitBreakdown)
              ? overview.stockUnitBreakdown
              : [];
            const topUnitsSummary =
              unitBreakdown.length > 0
                ? unitBreakdown
                    .slice(0, 2)
                    .map(
                      (u) =>
                        `${formatUnitQuantity(u.quantity, u)} ${u.symbol}`,
                    )
                    .join(" · ")
                : "Across all warehouses";
            const inPct =
              totalProducts > 0 ? (inStockProducts / totalProducts) * 100 : 0;
            const lowPct =
              totalProducts > 0 ? (lowStockProducts / totalProducts) * 100 : 0;
            const outPct =
              totalProducts > 0 ? (outOfStockProducts / totalProducts) * 100 : 0;
            const formattedTotalQty = Number.isInteger(totalStockQuantity)
              ? totalStockQuantity.toLocaleString("en-IN")
              : totalStockQuantity
                  .toFixed(3)
                  .replace(/\.?0+$/, "");

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="group rounded-xl border border-border bg-surface p-4 shadow-sm transition-all hover:border-blue-300/80 hover:shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Total Products
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                        <Package className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight text-text-primary">
                      {totalProducts.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[12px] text-text-tertiary">
                      Active catalog items
                    </div>
                  </div>

                  <div className="group rounded-xl border border-border bg-surface p-4 shadow-sm transition-all hover:border-violet-300/80 hover:shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Total Variants
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-400">
                        <Layers className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight text-text-primary">
                      {totalVariants.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[12px] text-text-tertiary">
                      {overview.variantProductsCount
                        ? `${overview.variantProductsCount} multi-variant products`
                        : "Active SKUs tracked"}
                    </div>
                  </div>

                  <div className="group rounded-xl border border-border bg-surface p-4 shadow-sm transition-all hover:border-emerald-300/80 hover:shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Total Stock Quantity
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                        <Boxes className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight text-text-primary">
                      {formattedTotalQty}
                    </div>
                    <div
                      className="mt-1 truncate text-[12px] text-text-tertiary"
                      title={unitBreakdown
                        .map(
                          (u) =>
                            `${formatUnitQuantity(u.quantity, u)} ${u.symbol}`,
                        )
                        .join(" · ")}
                    >
                      {topUnitsSummary}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setTab("products")}
                    className={`group rounded-xl border p-4 text-left shadow-sm transition-all hover:shadow-md ${
                      lowStockProducts > 0
                        ? "border-amber-200/90 bg-amber-50/40 hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/20"
                        : "border-border bg-surface hover:border-amber-300/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Low Stock
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100/80 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                        <AlertTriangle className="h-4 w-4" />
                      </span>
                    </div>
                    <div
                      className={`mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight ${
                        lowStockProducts > 0
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-text-primary"
                      }`}
                    >
                      {lowStockProducts.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[12px] text-text-tertiary">
                      At or below min level
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab("products")}
                    className={`group rounded-xl border p-4 text-left shadow-sm transition-all hover:shadow-md ${
                      outOfStockProducts > 0
                        ? "border-rose-200/90 bg-rose-50/40 hover:border-rose-300 dark:border-rose-900/60 dark:bg-rose-950/20"
                        : "border-border bg-surface hover:border-rose-300/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Out of Stock
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100/80 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
                        <PackageX className="h-4 w-4" />
                      </span>
                    </div>
                    <div
                      className={`mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight ${
                        outOfStockProducts > 0
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-text-primary"
                      }`}
                    >
                      {outOfStockProducts.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[12px] text-text-tertiary">
                      Needs immediate restock
                    </div>
                  </button>
                </div>

                <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-[13px]">
                      <span className="font-semibold text-text-primary">
                        Stock Health
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-text-secondary">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                        In Stock:{" "}
                        <strong className="tabular-nums text-text-primary">
                          {inStockProducts}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-text-secondary">
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                        Low Stock:{" "}
                        <strong className="tabular-nums text-text-primary">
                          {lowStockProducts}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-text-secondary">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                        Out of Stock:{" "}
                        <strong className="tabular-nums text-text-primary">
                          {outOfStockProducts}
                        </strong>
                      </span>
                    </div>
                    <div className="text-[13px] text-text-secondary">
                      Inventory Valuation:{" "}
                      <span className="font-heading text-[15px] font-bold tabular-nums text-text-primary">
                        {money(overview.inventoryValuation)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                    {inPct > 0 && (
                      <div
                        className="bg-emerald-500 transition-all"
                        style={{ width: `${inPct}%` }}
                        title={`In Stock: ${inStockProducts}`}
                      />
                    )}
                    {lowPct > 0 && (
                      <div
                        className="bg-amber-500 transition-all"
                        style={{ width: `${lowPct}%` }}
                        title={`Low Stock: ${lowStockProducts}`}
                      />
                    )}
                    {outPct > 0 && (
                      <div
                        className="bg-rose-500 transition-all"
                        style={{ width: `${outPct}%` }}
                        title={`Out of Stock: ${outOfStockProducts}`}
                      />
                    )}
                  </div>
                </div>

                <Card className="overflow-hidden">
                  <CardHeader>
                    <CardTitle>Recent stock movements</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <MovementTable rows={overview.recentMovements || []} />
                  </CardContent>
                </Card>
              </div>
            );
          })()}

          {tab === "products" && (
            <ProductsCatalogView
              products={products}
              taxRates={taxRates}
              loading={loading}
              error={loadError}
              search={search}
              onSearchChange={(val) => {
                setSearch(val);
                setPages((current) => ({ ...current, products: 1 }));
              }}
              pageMeta={pageMeta.products}
              pageSize={productPageSize}
              onPageChange={(page) => changePage("products", page)}
              onPageSizeChange={(size) => setProductPageSize(size)}
              onRetry={load}
              onAddProduct={() => {
                setEditingProduct(null);
                setForm({
                  name: "",
                  sku: "",
                  barcode: "",
                  hsnCode: "",
                  description: "",
                  minStockLevel: "",
                  unitId:
                    units.find((unit: any) => unit.isDefault)?.id ||
                    units[0]?.id ||
                    "",
                  taxRateId:
                    taxRates.find((tax: any) => tax.isDefault)?.id ||
                    taxRates[0]?.id ||
                    "",
                  isTaxInclusive: false,
                  hasVariants: false,
                  variants: [
                    emptyVariant(
                      taxRates.find((tax: any) => tax.isDefault)?.id ||
                        taxRates[0]?.id ||
                        "",
                    ),
                  ],
                  attributeDefinitions: [],
                  stockAllocations: [],
                });
                setModal("product");
              }}
              canCreate={canCreateProducts}
              canEdit={canEditProducts}
              onViewProduct={(product) => setSelectedProduct(product)}
              onEditProduct={(product) => openEditProduct(product)}
              onDeleteProduct={canDeleteProducts ? handleDeleteProduct : undefined}
              onViewStockLevels={(q) => {
                setSearch(q);
                setTab("levels");
              }}
              onViewStockMovements={(q) => {
                setSearch(q);
                setTab("movements");
              }}
            />
          )}

          {tab === "levels" && (
            <div className="space-y-3">
              <Table className="min-w-[720px] table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[38%]">Product</TableHead>
                    <TableHead className="w-[22%]">Branch</TableHead>
                    <TableHead className="w-[14%] whitespace-nowrap text-right">
                      Quantity
                    </TableHead>
                    <TableHead className="w-[13%] whitespace-nowrap text-right">
                      Average cost
                    </TableHead>
                    <TableHead className="w-[13%] whitespace-nowrap text-right">
                      Valuation
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {balances.length ? (
                    balances.map((balance) => (
                      <TableRow key={balance.id}>
                        <TableCell>
                          <div className="font-medium">
                            {balance.variant.product.name}
                          </div>
                          <div className="text-[11px] text-text-tertiary">
                            {balance.variant.sku}
                          </div>
                          {balance.variant.attributeSearch && (
                            <div className="text-[10px] text-text-tertiary">
                              {balance.variant.attributeSearch}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="truncate">{balance.branch.name}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono">
                          {Number(balance.quantity)}{" "}
                          {balance.variant.product.unit?.symbol}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          {money(balance.averageCost)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-semibold">
                          {money(
                            Number(balance.quantity) *
                              Number(balance.averageCost),
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableEmptyState message="No stock balances found." />
                  )}
                </TableBody>
              </Table>
              <Pagination
                meta={pageMeta.levels}
                onPageChange={(page) => changePage("levels", page)}
              />
            </div>
          )}

          {(tab === "movements" || tab === "transfers") && (
            <div className="space-y-3">
              <MovementTable
                rows={tab === "transfers" ? transferMovements : movements}
              />
              <Pagination
                meta={
                  tab === "transfers" ? pageMeta.transfers : pageMeta.movements
                }
                onPageChange={(page) =>
                  changePage(
                    tab === "transfers" ? "transfers" : "movements",
                    page,
                  )
                }
              />
            </div>
          )}

        </div>
      )}

      <ProductModal
        open={modal === "product"}
        close={() => {
          setModal(null);
          setEditingProduct(null);
        }}
        form={form}
        setForm={setForm}
        units={units}
        taxes={taxRates}
        branches={branches}
        product={editingProduct}
        submit={saveProduct}
        submitting={submitting}
        editing={Boolean(editingProduct)}
      />
      <ProductDetailsModal
        product={selectedProduct}
        close={() => setSelectedProduct(null)}
        edit={canEditProducts ? openEditProduct : undefined}
      />
      <OperationModal
        open={modal === "operation"}
        close={() => setModal(null)}
        data={operation}
        setData={setOperation}
        variants={variants}
        branches={branches}
        submit={(event: any) => {
          if (!canAdjustStock) return;
          event.preventDefault();
          submit(
            "/products/inventory/operations",
            operation,
            "Stock movement recorded",
          );
        }}
        submitting={submitting}
      />
      <TransferModal
        open={modal === "transfer"}
        close={() => setModal(null)}
        data={transfer}
        setData={setTransfer}
        variants={variants}
        branches={branches}
        submit={(event: any) => {
          if (!canTransferStock) return;
          event.preventDefault();
          submit(
            "/products/inventory/transfers",
            transfer,
            "Stock transferred",
          );
        }}
        submitting={submitting}
      />
    </div>
  );
}
function MovementTable({ rows }: { rows: any[] }) {
  return (
    <Table className="min-w-[820px] table-fixed">
      <TableHeader>
        <TableRow>
          <TableHead className="w-[16%] whitespace-nowrap">Date</TableHead>
          <TableHead className="w-[25%]">Product</TableHead>
          <TableHead className="w-[16%]">Branch</TableHead>
          <TableHead className="w-[12%] whitespace-nowrap">Type</TableHead>
          <TableHead className="w-[9%] whitespace-nowrap text-right">Qty</TableHead>
          <TableHead className="w-[22%]">Reason / reference</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows?.length ? (
          rows.map((movement) => (
            <TableRow key={movement.id}>
              <TableCell className="whitespace-nowrap">
                {new Date(movement.createdAt).toLocaleString()}
              </TableCell>
              <TableCell className="max-w-0">
                <div className="truncate">{movement.variant?.product?.name || "—"}</div>
                <div className="text-[11px] text-text-tertiary">
                  {movement.variant?.sku || ""}
                </div>
                {movement.variant?.attributeSearch && (
                  <div className="text-[10px] text-text-tertiary">
                    {movement.variant.attributeSearch}
                  </div>
                )}
              </TableCell>
              <TableCell>{movement.branch?.name || "—"}</TableCell>
              <TableCell className="whitespace-nowrap">
                <Badge
                  size="sm"
                  variant={
                    String(movement.type).includes("OUT") ? "danger" : "success"
                  }
                >
                  {movement.type}
                </Badge>
              </TableCell>
              <TableCell className="whitespace-nowrap text-right font-mono">
                {Number(movement.quantity)}
              </TableCell>
              <TableCell>{movement.reason || movement.notes || "—"}</TableCell>
            </TableRow>
          ))
        ) : (
          <TableEmptyState message="No stock movements found." />
        )}
      </TableBody>
    </Table>
  );
}

function Pagination({
  meta,
  onPageChange,
}: {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
}) {
  const firstRecord = meta.total ? (meta.page - 1) * meta.limit + 1 : 0;
  const lastRecord = Math.min(meta.page * meta.limit, meta.total);
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-text-secondary">
        Showing {firstRecord}-{lastRecord} of {meta.total}
      </p>
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <Button
          size="sm"
          variant="secondary"
          disabled={!meta.hasPrevPage}
          onClick={() => onPageChange(meta.page - 1)}
          icon={<ChevronLeft className="h-3.5 w-3.5" />}
        >
          Previous
        </Button>
        <span className="min-w-[5rem] text-center text-xs text-text-secondary">
          Page {meta.page} of {meta.totalPages}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={!meta.hasNextPage}
          onClick={() => onPageChange(meta.page + 1)}
          icon={<ChevronRight className="h-3.5 w-3.5" />}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function Field({ form, setForm, k, label, type = "text", step, min }: any) {
  return (
    <Input
      label={label}
      type={type}
      step={step}
      min={min}
      value={form[k] ?? ""}
      onChange={(e: any) =>
        setForm({
          ...form,
          [k]:
            type === "number"
              ? e.target.value === ""
                ? ""
                : Number(e.target.value)
              : e.target.value,
        })
      }
    />
  );
}
function UnitPicker({ units, value, onChange }: any) {
  const selectableUnits = units.filter(
    (unit: any) => unit.isActive || unit.id === value,
  );

  return (
    <div className="space-y-1">
      <Select
        id="product-unit-picker"
        label="Unit *"
        value={value || ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select a unit</option>
        {selectableUnits.map((unit: any) => (
          <option key={unit.id} value={unit.id}>
            {unit.symbol} - {unit.name}
            {!unit.isActive ? " (inactive)" : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}

function ProductModal({
  open,
  close,
  form,
  setForm,
  units,
  taxes,
  branches,
  product,
  submit,
  submitting,
  editing,
}: any) {
  const { toast } = useToast();
  const selectedFormUnit = units.find((u: any) => u.id === form.unitId);
  const formUnitStep = isUnitDecimalAllowed(selectedFormUnit) ? "0.001" : "1";
  const [gstRules, setGstRules] = useState<any[]>([]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void gstService.loadFromApi().then((loaded) => {
      if (active) setGstRules(loaded.rules || []);
    }).catch(() => {
      if (active) setGstRules([]);
    });
    return () => { active = false; };
  }, [open]);
  const hsnTaxRate = useMemo(() => {
    const code = String(form.hsnCode || '').trim();
    if (!code) return null;
    const rule = gstRules
      .filter((item: any) => item.ruleType === 'TAX_RATE' && item.status === 'ACTIVE' && item.hsnOrSacPattern && item.taxRatePercent != null && code.startsWith(String(item.hsnOrSacPattern)))
      .sort((a: any, b: any) => String(b.hsnOrSacPattern).length - String(a.hsnOrSacPattern).length)[0];
    if (!rule) return null;
    const tax = taxes.find((item: any) => Math.abs(Number(item.rate) - Number(rule.taxRatePercent)) < 0.001);
    return tax ? { tax, rule } : null;
  }, [form.hsnCode, gstRules, taxes]);
  useEffect(() => {
    const taxRateId = hsnTaxRate?.tax.id;
    if (!taxRateId) return;
    setForm((current: any) => ({
      ...current,
      taxRateId,
      variantDefaults: { ...(current.variantDefaults || current.variants?.[0] || {}), taxRateId },
      variants: (current.variants || []).map((variant: any) => ({ ...variant, taxRateId })),
    }));
  }, [hsnTaxRate?.tax.id, setForm]);
  const updateHsnCode = (hsnCode: string) => {
    setForm((current: any) => {
      const next = { ...current, hsnCode };
      const code = hsnCode.trim();
      const rule = gstRules
        .filter((item: any) => item.ruleType === 'TAX_RATE' && item.status === 'ACTIVE' && item.hsnOrSacPattern && item.taxRatePercent != null && code.startsWith(String(item.hsnOrSacPattern)))
        .sort((a: any, b: any) => String(b.hsnOrSacPattern).length - String(a.hsnOrSacPattern).length)[0];
      const tax = rule ? taxes.find((item: any) => Math.abs(Number(item.rate) - Number(rule.taxRatePercent)) < 0.001) : null;
      if (!tax) return next;
      return {
        ...next,
        taxRateId: tax.id,
        variantDefaults: { ...(current.variantDefaults || current.variants?.[0] || {}), taxRateId: tax.id },
        variants: (current.variants || []).map((variant: any) => ({ ...variant, taxRateId: tax.id })),
      };
    });
  };
  const handleImageUpload = (file?: File) => {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 1024 * 1024
    ) {
      toast({
        type: "error",
        title: "Unsupported file",
        message: "Please choose a PNG, JPEG, or WebP image up to 1 MB.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast({
          type: "error",
          title: "Upload failed",
          message: "The selected image could not be read.",
        });
        return;
      }
      setForm((current: any) => ({ ...current, imageUrl: reader.result }));
    };
    reader.onerror = () =>
      toast({
        type: "error",
        title: "Upload failed",
        message: "The selected image could not be read.",
      });
    reader.readAsDataURL(file);
  };
  return (
    <Modal
      isOpen={open}
      onClose={close}
      title={editing ? "Edit inventory product" : "Create inventory product"}
      description={
        editing
          ? "Update the product master details."
          : "Product master details."
      }
      maxWidth="3xl"
    >
      <form
        onSubmit={submit}
        className="flex max-h-[calc(100dvh-12rem)] flex-col"
      >
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="space-y-3">
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <div>
                <h4 className="text-sm font-semibold text-text-primary">
                  Product details
                </h4>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field
                    form={form}
                    setForm={setForm}
                    k="name"
                    label="Product name *"
                  />
                </div>
                <Field form={form} setForm={setForm} k="sku" label="SKU *" />
                {!form.hasVariants && (
                  <Field
                    form={form}
                    setForm={setForm}
                    k="barcode"
                    label="Barcode"
                  />
                )}
                <div>
                  <Input label="HSN code" value={form.hsnCode || ""} onChange={(event) => updateHsnCode(event.target.value)} placeholder="Enter HSN code" />
                  <p className={`mt-1 text-[11px] ${hsnTaxRate ? "text-success" : "text-text-tertiary"}`}>
                    {hsnTaxRate ? `GST ${Number(hsnTaxRate.tax.rate)}% selected from HSN rule.` : "Leave blank or use a code without a rule to choose GST manually."}
                  </p>
                </div>
                <UnitPicker
                  units={units}
                  value={form.unitId}
                  onChange={(unitId: string) =>
                    setForm((current: any) => ({ ...current, unitId }))
                  }
                />
              </div>
            </section>

            <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
              <div>
                <h4 className="text-sm font-semibold text-text-primary">
                  Product variants
                </h4>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 py-3">
                <p className="text-xs text-text-secondary">
                  This product comes in multiple options
                </p>
                <Switch
                  checked={Boolean(form.hasVariants)}
                  disabled={Boolean(product?.hasVariants)}
                  onChange={(hasVariants: boolean) =>
                    setForm((current: any) => ({
                      ...current,
                      hasVariants,
                      barcode: hasVariants ? "" : current.barcode,
                      variantDefaults: hasVariants
                        ? current.variants?.[0]
                        : current.variantDefaults,
                      variants: hasVariants
                        ? []
                        : [
                            current.variantDefaults ||
                              current.variants?.[0] ||
                              emptyVariant(current.taxRateId),
                          ],
                    }))
                  }
                  label={form.hasVariants ? "On" : "Off"}
                />
              </div>
              {form.hasVariants && (
                <VariantBuilder
                  form={form}
                  setForm={setForm}
                  editing={editing}
                  product={product}
                  branches={branches}
                  taxes={taxes}
                  formUnitStep={formUnitStep}
                  hsnTaxRateId={hsnTaxRate?.tax.id}
                />
              )}
              {!form.hasVariants && (
                <StandardVariantFields
                  form={form}
                  setForm={setForm}
                  taxes={taxes}
                  hsnTaxRateId={hsnTaxRate?.tax.id}
                />
              )}
            </section>

            <details open={editing} className="rounded-xl border border-border bg-surface">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-text-primary marker:hidden">Optional product settings <span className="ml-1 text-xs font-normal text-text-tertiary">Stock, image and description</span></summary>
              <div className="grid grid-cols-1 items-stretch gap-3 border-t border-border p-4 md:grid-cols-2">
              <section className="space-y-3 rounded-lg border border-border bg-surface-secondary/20 p-3">
                <div>
                  <h4 className="text-sm font-semibold text-text-primary">
                    Stock threshold
                  </h4>
                </div>
                {!form.hasVariants && (
                  <Field
                    form={form}
                    setForm={setForm}
                    k="minStockLevel"
                    label="Minimum stock"
                    type="number"
                    min="0"
                    step={formUnitStep}
                  />
                )}
                {form.hasVariants && (
                  <p className="rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-secondary">
                    Minimum stock is configured separately for each variant.
                  </p>
                )}
              </section>

              <section className="space-y-3 rounded-lg border border-border bg-surface-secondary/20 p-3">
                <div>
                  <h4 className="text-sm font-semibold text-text-primary">
                    Product image
                  </h4>
                </div>
                <div className="flex min-h-[104px] flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <label className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-border bg-surface-secondary hover:border-accent">
                      {form.imageUrl ? (
                        <img
                          src={form.imageUrl}
                          alt="Product image preview"
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <Upload className="h-5 w-5 text-text-tertiary" />
                      )}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        aria-label="Upload product image"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          handleImageUpload(file);
                        }}
                      />
                    </label>
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-text-primary">
                        Click the preview to upload or replace
                      </p>
                      <p className="text-[11px] text-text-tertiary">
                        PNG, JPG, or WebP · Max size: 1 MB
                      </p>
                    </div>
                  </div>
                  {form.imageUrl && (
                    <button
                      type="button"
                      className="self-start text-[11px] font-medium text-danger hover:underline sm:self-center"
                      onClick={() =>
                        setForm((current: any) => ({
                          ...current,
                          imageUrl: "",
                        }))
                      }
                    >
                      Remove image
                    </button>
                  )}
                </div>
              </section>
              <section className="space-y-3 rounded-lg border border-border bg-surface-secondary/20 p-3 md:col-span-2">
                <h4 className="text-sm font-semibold text-text-primary">Description</h4>
                <Field
                  form={form}
                  setForm={setForm}
                  k="description"
                  label="Product description"
                />
              </section>
              </div>

            </details>
          </div>
        </div>
        <div className="mt-4 flex shrink-0 justify-end gap-2 border-t border-border bg-surface pt-3">
          <Button type="button" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {editing ? "Save changes" : "Save product"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function VariantPriceTaxFields({ variant, update, taxes, hsnTaxRateId }: any) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input
          label="Purchase price"
          type="number"
          min="0"
          value={variant.purchasePrice ?? ""}
          onChange={(event) =>
            update(
              "purchasePrice",
              event.target.value === "" ? "" : Number(event.target.value),
            )
          }
        />
        <Input
          label="MRP"
          type="number"
          min="0"
          value={variant.mrp ?? ""}
          onChange={(event) =>
            update(
              "mrp",
              event.target.value === "" ? "" : Number(event.target.value),
            )
          }
        />
        <Input
          label="Retail price"
          type="number"
          min="0"
          value={variant.retailPrice ?? ""}
          onChange={(event) =>
            update(
              "retailPrice",
              event.target.value === "" ? "" : Number(event.target.value),
            )
          }
        />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select
          label={hsnTaxRateId ? "GST rate (from HSN)" : "GST rate *"}
          value={hsnTaxRateId || variant.taxRateId || ""}
          disabled={!taxes.length || Boolean(hsnTaxRateId)}
          onChange={(event) => update("taxRateId", event.target.value)}
        >
          <option value="">
            {taxes.length ? "Select GST rate" : "No GST rates configured"}
          </option>
          {taxes.map((tax: any) => (
            <option key={tax.id} value={tax.id}>
              {tax.name}
            </option>
          ))}
        </Select>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2">
          <div>
            <p className="text-xs font-medium text-text-primary">
              Inclusive GST
            </p>
            <p className="mt-0.5 text-[11px] text-text-tertiary">
              {variant.isTaxInclusive
                ? "Variant price includes GST."
                : "GST is exclusive of variant price."}
            </p>
          </div>
          <Switch
            checked={Boolean(variant.isTaxInclusive)}
            onChange={(isTaxInclusive: boolean) =>
              update("isTaxInclusive", isTaxInclusive)
            }
            label={variant.isTaxInclusive ? "On" : "Off"}
          />
        </div>
      </div>
    </div>
  );
}

function StandardVariantFields({ form, setForm, taxes, hsnTaxRateId }: any) {
  const variant = form.variants?.[0] || emptyVariant(form.taxRateId);
  const update = (key: string, value: any) =>
    setForm((current: any) => {
      const standard = current.variants?.[0] || emptyVariant(current.taxRateId);
      return {
        ...current,
        variants: [{ ...standard, [key]: value }, ...current.variants.slice(1)],
      };
    });

  return (
    <div className="space-y-3 rounded-md border border-border bg-surface px-3 py-3">
      <div>
        <h5 className="text-xs font-semibold text-text-primary">
          Standard variant
        </h5>
        <p className="mt-0.5 text-[11px] text-text-tertiary">
          Configure the price and GST for this product’s standard variant.
        </p>
      </div>
      <VariantPriceTaxFields
        variant={variant}
        update={update}
        taxes={taxes}
        hsnTaxRateId={hsnTaxRateId}
      />
    </div>
  );
}

function VariantBuilder({
  form,
  setForm,
  editing,
  product,
  branches,
  taxes,
  hsnTaxRateId,
  formUnitStep = "1",
}: any) {
  const { toast } = useToast();
  const definitions = form.attributeDefinitions || [];
  const variants = form.variants || [];
  const setDefinition = (index: number, key: string, value: string) => {
    setForm((current: any) => ({
      ...current,
      attributeDefinitions: current.attributeDefinitions.map(
        (definition: any, i: number) =>
          i === index ? { ...definition, [key]: value } : definition,
      ),
    }));
  };
  const combinationKey = (attributes: any) =>
    Object.entries(attributes || {})
      .sort(([a], [b]) =>
        a.localeCompare(b, undefined, { sensitivity: "base" }),
      )
      .map(
        ([key, value]) =>
          `${key.toLowerCase()}=${String(value).trim().toLowerCase()}`,
      )
      .join("&");
  const generate = () => {
    const parsed = definitions.map((definition: any) => ({
      name: String(definition.name || "").trim(),
      values: String(definition.values || "")
        .split(",")
        .map((value: string) => value.trim())
        .filter(Boolean),
    }));
    if (
      !parsed.length ||
      parsed.some(
        (definition: any) => !definition.name || !definition.values.length,
      )
    ) {
      toast({
        type: "warning",
        title: "Variant attributes required",
        message:
          "Enter each attribute name and at least one comma-separated value.",
      });
      return;
    }
    if (
      new Set(parsed.map((definition: any) => definition.name.toLowerCase()))
        .size !== parsed.length
    ) {
      toast({
        type: "warning",
        title: "Duplicate attribute",
        message: "Attribute names must be unique.",
      });
      return;
    }
    const combinations: any[] = [];
    const build = (index: number, attributes: any) => {
      if (index === parsed.length) {
        combinations.push(attributes);
        return;
      }
      const current = parsed[index];
      current.values.forEach((value: string) =>
        build(index + 1, { ...attributes, [current.name]: value }),
      );
    };
    build(0, {});
    const previous = new Map(
      variants.map((variant: any) => [
        combinationKey(variant.attributes),
        variant,
      ]),
    );
    const generated = combinations.map((attributes: any) => {
      const existing: any = previous.get(combinationKey(attributes));
      const suffix = Object.values(attributes)
        .join("-")
        .normalize("NFKD")
        .replace(/[^a-zA-Z0-9-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .toUpperCase();
      return (
        existing || {
          sku: `${String(form.sku || "PRODUCT").trim()}-${suffix}`,
          barcode: "",
          attributes,
          attributeSearch: Object.entries(attributes)
            .map(([key, value]) => `${key}: ${value}`)
            .join(" "),
          purchasePrice: Number(form.variantDefaults?.purchasePrice || 0),
          mrp: Number(form.variantDefaults?.mrp || 0),
          retailPrice: Number(form.variantDefaults?.retailPrice || 0),
          minStockLevel: Number(form.minStockLevel || 0),
          taxRateId:
            form.variantDefaults?.taxRateId ||
            form.taxRateId ||
            taxes.find((tax: any) => tax.isDefault)?.id ||
            taxes[0]?.id ||
            "",
          isTaxInclusive: Boolean(form.variantDefaults?.isTaxInclusive),
          imageUrl: "",
          isActive: true,
        }
      );
    });
    setForm((current: any) => ({
      ...current,
      attributeDefinitions: parsed.map((definition: any) => ({
        ...definition,
        values: definition.values.join(", "),
      })),
      variants: generated,
    }));
  };
  const updateVariant = (index: number, key: string, value: any) =>
    setForm((current: any) => ({
      ...current,
      variants: current.variants.map((variant: any, i: number) =>
        i === index ? { ...variant, [key]: value } : variant,
      ),
    }));
  const sourceBalances =
    product && !product.hasVariants
      ? (product.variants || [])
          .find((variant: any) => variant.name === "Standard")
          ?.stockBalances?.filter(
            (balance: any) => Number(balance.quantity) > 0,
          ) || []
      : [];
  const allocations = form.stockAllocations || [];
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {definitions.map((definition: any, index: number) => (
          <div
            key={index}
            className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
          >
            <Input
              label="Attribute name"
              value={definition.name}
              onChange={(event) =>
                setDefinition(index, "name", event.target.value)
              }
              placeholder="e.g. Size"
            />
            <Input
              label="Values (comma separated)"
              value={definition.values}
              onChange={(event) =>
                setDefinition(index, "values", event.target.value)
              }
              placeholder="e.g. Small, Medium, Large"
            />
            <Button
              type="button"
              size="sm"
              onClick={() =>
                setForm((current: any) => ({
                  ...current,
                  attributeDefinitions: current.attributeDefinitions.filter(
                    (_: any, i: number) => i !== index,
                  ),
                }))
              }
            >
              Remove
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              setForm((current: any) => ({
                ...current,
                attributeDefinitions: [
                  ...current.attributeDefinitions,
                  { name: "", values: "" },
                ],
              }))
            }
            icon={<Plus className="h-3.5 w-3.5" />}
          >
            Add attribute
          </Button>
          <Button type="button" size="sm" variant="primary" onClick={generate}>
            Generate combinations
          </Button>
        </div>
      </div>
      {variants.length > 0 && (
        <div className="space-y-3">
          <h5 className="text-xs font-medium text-text-primary">
            {variants.length} variant combinations
          </h5>
          {variants.map((variant: any, index: number) => (
            <div
              key={
                variant.id || `${combinationKey(variant.attributes)}-${index}`
              }
              className="space-y-3 rounded-lg border border-border bg-surface-secondary/30 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">
                    {variant.attributeSearch ||
                      Object.entries(variant.attributes || {})
                        .map(([key, value]) => `${key}: ${value}`)
                        .join(" · ")}
                  </p>
                  <label className="mt-1 flex items-center gap-2 text-[11px] text-text-secondary">
                    <input
                      type="checkbox"
                      checked={variant.isActive !== false}
                      onChange={(event) =>
                        updateVariant(index, "isActive", event.target.checked)
                      }
                    />
                    Active
                  </label>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setForm((current: any) => ({
                      ...current,
                      variants: current.variants.filter(
                        (_: any, i: number) => i !== index,
                      ),
                    }))
                  }
                >
                  Remove
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  label="SKU"
                  required
                  value={variant.sku || ""}
                  onChange={(event) =>
                    updateVariant(index, "sku", event.target.value)
                  }
                />
                <Input
                  label="Barcode"
                  value={variant.barcode || ""}
                  onChange={(event) =>
                    updateVariant(index, "barcode", event.target.value)
                  }
                />
              </div>
              <VariantPriceTaxFields
                variant={variant}
                update={(key: string, value: any) =>
                  updateVariant(index, key, value)
                }
                taxes={taxes}
                hsnTaxRateId={hsnTaxRateId}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  label="Minimum stock"
                  type="number"
                  min="0"
                  step={formUnitStep}
                  value={variant.minStockLevel ?? ""}
                  onChange={(event) =>
                    updateVariant(
                      index,
                      "minStockLevel",
                      event.target.value === ""
                        ? ""
                        : Number(event.target.value),
                    )
                  }
                />
              </div>
              <Input
                label="Variant image URL (optional)"
                value={variant.imageUrl || ""}
                onChange={(event) =>
                  updateVariant(index, "imageUrl", event.target.value)
                }
              />
            </div>
          ))}
        </div>
      )}
      {editing && !product?.hasVariants && sourceBalances.length > 0 && (
        <div className="space-y-3 rounded-lg border border-warning/40 bg-warning-subtle/20 p-3">
          <div>
            <h5 className="text-xs font-semibold text-text-primary">
              Allocate existing stock
            </h5>
            <p className="mt-1 text-[11px] text-text-secondary">
              For each branch, allocations must add up to its current stock.
              Existing movement history is retained.
            </p>
          </div>
          {allocations.map((allocation: any, index: number) => (
            <div
              key={`${allocation.branchId}-${index}`}
              className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_auto]"
            >
              <Select
                label="Branch"
                value={allocation.branchId}
                onChange={(event) =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.map(
                      (item: any, i: number) =>
                        i === index
                          ? { ...item, branchId: event.target.value }
                          : item,
                    ),
                  }))
                }
              >
                <option value="">Select branch</option>
                {branches.map((branch: any) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Variant"
                value={allocation.sku}
                onChange={(event) =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.map(
                      (item: any, i: number) =>
                        i === index
                          ? { ...item, sku: event.target.value }
                          : item,
                    ),
                  }))
                }
              >
                <option value="">Select variant</option>
                {variants.map((variant: any) => (
                  <option key={variant.id || variant.sku} value={variant.sku}>
                    {variant.sku}
                  </option>
                ))}
              </Select>
              <Input
                label="Quantity"
                type="number"
                min="0"
                step={formUnitStep}
                value={allocation.quantity}
                onChange={(event) =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.map(
                      (item: any, i: number) =>
                        i === index
                          ? {
                              ...item,
                              quantity:
                                event.target.value === ""
                                  ? ""
                                  : Number(event.target.value),
                            }
                          : item,
                    ),
                  }))
                }
              />
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.filter(
                      (_: any, i: number) => i !== index,
                    ),
                  }))
                }
              >
                Remove
              </Button>
            </div>
          ))}
          {sourceBalances.map(
            (balance: any) =>
              !allocations.some(
                (allocation: any) => allocation.branchId === balance.branchId,
              ) && (
                <div
                  key={balance.branchId}
                  className="text-[11px] text-text-secondary"
                >
                  {balance.branch?.name || "Branch"}: {Number(balance.quantity)}{" "}
                  units are not allocated.
                </div>
              ),
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              setForm((current: any) => ({
                ...current,
                stockAllocations: [
                  ...current.stockAllocations,
                  {
                    branchId: sourceBalances[0]?.branchId || "",
                    sku: "",
                    quantity: 0,
                  },
                ],
              }))
            }
          >
            Add allocation
          </Button>
        </div>
      )}
    </div>
  );
}

function ProductDetailsModal({ product, close, edit }: any) {
  const standard = product && standardVariant(product);
  const formatDate = (value: any) => {
    if (!value) return "—";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime())
      ? String(value)
      : parsed.toLocaleDateString("en-IN", {
          year: "numeric",
          month: "short",
          day: "2-digit",
        });
  };
  const detail = (label: string, value: any) => (
    <div className="min-w-0">
      <dt className="text-[11px] text-text-tertiary">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-text-primary">
        {value || "—"}
      </dd>
    </div>
  );
  return (
    <Modal
      isOpen={Boolean(product)}
      onClose={close}
      title={product?.name || "Product details"}
      description="Product information and current stock."
      maxWidth="2xl"
    >
      {product && (
        <>
          <dl className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {detail("SKU", product.sku)}
            {!product.hasVariants && detail("Barcode", product.barcode)}
            {detail("HSN code", product.hsnCode)}
            {detail("Unit", product.unit?.name || product.unit?.symbol)}
            {!product.hasVariants && detail("GST rate", standard?.taxRate?.name)}
            {!product.hasVariants &&
              detail(
                "GST pricing",
                standard?.isTaxInclusive ? "GST inclusive" : "GST exclusive",
              )}
            {!product.hasVariants &&
              detail("Purchase price", money(standard?.purchasePrice))}
            {!product.hasVariants && detail("MRP", money(standard?.mrp))}
            {!product.hasVariants &&
              detail("Retail price", money(standard?.retailPrice))}
            {!product.hasVariants &&
              detail("Batch number", standard?.batchNumber || product.batchNumber)}
            {!product.hasVariants &&
              detail("Serial number", standard?.serialNumber || product.serialNumber)}
            {!product.hasVariants &&
              detail(
                "Manufacturing date",
                formatDate(standard?.manufacturingDate || product.manufacturingDate),
              )}
            {!product.hasVariants &&
              detail(
                "Expiry date",
                formatDate(standard?.expiryDate || product.expiryDate),
              )}
            {detail(
              "Minimum stock",
              `${formatUnitQuantity(product.minStockLevel || 0, product.unit)} ${product.unit?.symbol || ""}`,
            )}
            {detail(
              "Current stock",
              `${formatUnitQuantity(product.totalStock || 0, product.unit)} ${product.unit?.symbol || ""}`,
            )}
            {detail("Status", product.isActive ? "Active" : "Inactive")}
            {product.description && (
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-[11px] text-text-tertiary">Description</dt>
                <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-text-primary">
                  {product.description}
                </dd>
              </div>
            )}
          </dl>
          {product.hasVariants && (product.variants || []).length > 0 && (
            <div className="mt-5 border-t border-border pt-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Variants — Batch &amp; Serial Details
              </h4>
              <div className="max-h-56 overflow-x-auto overflow-y-auto rounded-lg border border-border">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead className="border-b border-border bg-surface-secondary text-[11px] font-semibold text-text-secondary">
                    <tr>
                      <th className="px-3 py-2">Variant</th>
                      <th className="px-3 py-2">Batch Number</th>
                      <th className="px-3 py-2">Serial Number</th>
                      <th className="px-3 py-2">Mfg Date</th>
                      <th className="px-3 py-2">Expiry Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {(product.variants || []).map((v: any) => (
                      <tr key={v.id || v.sku}>
                        <td className="px-3 py-2">
                          <div className="font-mono text-[11px] font-medium text-accent">
                            {v.sku}
                          </div>
                          <div className="text-[11px] text-text-tertiary">
                            {v.attributeSearch || v.name || "Variant"}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-text-primary">
                          {v.batchNumber || "—"}
                        </td>
                        <td className="px-3 py-2 text-text-primary">
                          {v.serialNumber || "—"}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-text-primary">
                          {formatDate(v.manufacturingDate)}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-text-primary">
                          {formatDate(v.expiryDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2 border-t border-border pt-3">
            <Button onClick={close}>Close</Button>
            <Button variant="primary" onClick={() => edit(product)}>
              Edit product
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

function OperationModal({
  open,
  close,
  data,
  setData,
  variants,
  branches,
  submit,
  submitting,
}: any) {
  const selectedVariant = variants.find(
    (variant: any) => variant.id === data.variantId,
  );
  return (
    <Modal
      isOpen={open}
      onClose={close}
      title="Record stock movement"
      description="Record stock IN or OUT against a branch."
      maxWidth="lg"
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Operation"
            value={data.type}
            onChange={(e) => setData({ ...data, type: e.target.value })}
          >
            <option value="IN">Stock IN</option>
            <option value="OUT">Stock OUT</option>
          </Select>
          <Select
            label="Branch"
            required
            value={data.branchId}
            onChange={(e) => setData({ ...data, branchId: e.target.value })}
          >
            <option value="">Select branch</option>
            {branches.map((branch: any) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} · {branch.code}
              </option>
            ))}
          </Select>
        </div>
        <Select
          label="Product"
          required
          value={data.variantId}
          onChange={(e) => setData({ ...data, variantId: e.target.value })}
        >
          <option value="">Select product</option>
          {variants.map((variant: any) => (
            <option key={variant.id} value={variant.id}>
              {variant.productName} ·{" "}
              {variant.attributeSearch ? `${variant.attributeSearch} · ` : ""}
              {variant.sku}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Quantity *"
            type="number"
            min={isUnitDecimalAllowed(selectedVariant?.unit) ? "0.001" : "1"}
            step={
              isUnitDecimalAllowed(selectedVariant?.unit) ? "0.001" : "1"
            }
            required
            value={data.quantity}
            onChange={(e) => setData({ ...data, quantity: e.target.value })}
          />
          <Input
            label="Unit cost"
            type="number"
            min="0"
            step="0.01"
            value={data.unitCost}
            onChange={(e) => setData({ ...data, unitCost: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Reason"
            value={data.reason}
            onChange={(e) => setData({ ...data, reason: e.target.value })}
          />
          <Input
            label="Reference"
            value={data.reference}
            onChange={(e) => setData({ ...data, reference: e.target.value })}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            Record movement
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TransferModal({
  open,
  close,
  data,
  setData,
  variants,
  branches,
  submit,
  submitting,
}: any) {
  const selectedVariant = variants.find(
    (variant: any) => variant.id === data.variantId,
  );
  return (
    <Modal
      isOpen={open}
      onClose={close}
      title="Transfer stock"
      description="Moves stock between branches without changing business-wide stock."
      maxWidth="lg"
    >
      <form onSubmit={submit} className="space-y-4">
        <Select
          label="Product"
          required
          value={data.variantId}
          onChange={(e) => setData({ ...data, variantId: e.target.value })}
        >
          <option value="">Select product</option>
          {variants.map((variant: any) => (
            <option key={variant.id} value={variant.id}>
              {variant.productName} ·{" "}
              {variant.attributeSearch ? `${variant.attributeSearch} · ` : ""}
              {variant.sku}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="From branch"
            required
            value={data.fromBranchId}
            onChange={(e) => setData({ ...data, fromBranchId: e.target.value })}
          >
            <option value="">Select branch</option>
            {branches.map((branch: any) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} · {branch.code}
              </option>
            ))}
          </Select>
          <Select
            label="To branch"
            required
            value={data.toBranchId}
            onChange={(e) => setData({ ...data, toBranchId: e.target.value })}
          >
            <option value="">Select branch</option>
            {branches.map((branch: any) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} · {branch.code}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Quantity *"
            type="number"
            min={isUnitDecimalAllowed(selectedVariant?.unit) ? "0.001" : "1"}
            step={
              isUnitDecimalAllowed(selectedVariant?.unit) ? "0.001" : "1"
            }
            required
            value={data.quantity}
            onChange={(e) => setData({ ...data, quantity: e.target.value })}
          />
          <Input
            label="Reason / reference"
            value={data.reason}
            onChange={(e) => setData({ ...data, reason: e.target.value })}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            Transfer stock
          </Button>
        </div>
      </form>
    </Modal>
  );
}
