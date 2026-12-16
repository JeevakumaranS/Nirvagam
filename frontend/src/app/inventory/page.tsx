"use client";
import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { formatUnitQuantity, isUnitDecimalAllowed } from "@nirvagam/shared";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { DataTablePagination } from "@/components/ui/DataTablePagination";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Collapse } from "@/components/ui/collapse";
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
import {
  InventorySortField,
  ProductsCatalogView,
  ProductsViewMode,
  SortOrder,
} from "@/components/inventory/products-catalog-view";
import { formatInrCurrency } from "@/components/inventory/inventory-table-utils";
import { ProductFormDialog } from "@/components/inventory/product-form-dialog";
import { LAST_UNIT_STORAGE_KEY } from "@/components/inventory/product-form-utils";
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
const money = (n: any) => formatInrCurrency(n);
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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialTabParam = searchParams.get("tab");
  const initialTab: Tab =
    initialTabParam === "products" ||
    initialTabParam === "levels" ||
    initialTabParam === "movements" ||
    initialTabParam === "transfers" ||
    initialTabParam === "overview"
      ? initialTabParam
      : "overview";
  const initialPage = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  const initialLimitRaw = Number(searchParams.get("limit") || PAGE_SIZE);
  const initialLimit = [10, 25, 50, 100].includes(initialLimitRaw)
    ? initialLimitRaw
    : PAGE_SIZE;
  const initialSortByParam = searchParams.get("sortBy");
  const initialSortBy: InventorySortField =
    initialSortByParam === "sku" ||
    initialSortByParam === "name" ||
    initialSortByParam === "purchasePrice" ||
    initialSortByParam === "mrp" ||
    initialSortByParam === "retailPrice" ||
    initialSortByParam === "totalStock"
      ? initialSortByParam
      : "sku";
  const initialSortOrder: SortOrder =
    searchParams.get("sortOrder") === "desc" ? "desc" : "asc";
  const initialViewMode: ProductsViewMode =
    searchParams.get("view") === "flat" ? "flat" : "grouped";
  const initialSearch = searchParams.get("search") || "";

  const [tab, setTab] = useState<Tab>(initialTab);
  const [products, setProducts] = useState<any[]>([]);
  const [inventoryVariants, setInventoryVariants] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [isProductsFetching, setIsProductsFetching] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const lastPushedParamsRef = useRef<string | null>(null);
  const productsCacheRef = useRef<
    Map<string, { fetchedAt: number; data: any[]; meta: PaginationMeta }>
  >(new Map());
  const PRODUCTS_STALE_TIME_MS = 30_000;
  const [pageSizes, setPageSizes] = useState<Record<PaginatedList, number>>({
    products: initialTab === "products" ? initialLimit : PAGE_SIZE,
    levels: initialTab === "levels" ? initialLimit : PAGE_SIZE,
    movements: initialTab === "movements" ? initialLimit : PAGE_SIZE,
    transfers: initialTab === "transfers" ? initialLimit : PAGE_SIZE,
  });
  const [sortBy, setSortBy] = useState<InventorySortField>(initialSortBy);
  const [sortOrder, setSortOrder] = useState<SortOrder>(initialSortOrder);
  const [viewMode, setViewMode] = useState<ProductsViewMode>(initialViewMode);
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch.trim());
  const [modal, setModal] = useState<
    "product" | "operation" | "transfer" | null
  >(null);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [deleteTargetProduct, setDeleteTargetProduct] = useState<any>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [units, setUnits] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const addProductTriggerRef = useRef<HTMLButtonElement | null>(null);
  const { toast } = useToast();
  const [transferMovements, setTransferMovements] = useState<any[]>([]);
  const [pages, setPages] = useState<Record<PaginatedList, number>>({
    products: initialTab === "products" ? initialPage : 1,
    levels: initialTab === "levels" ? initialPage : 1,
    movements: initialTab === "movements" ? initialPage : 1,
    transfers: initialTab === "transfers" ? initialPage : 1,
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
  const loadMeta = useCallback(async () => {
    try {
      const [br, u, t, cat] = await Promise.all([
        apiFetch("/products/inventory/branches"),
        apiFetch("/products/meta/units"),
        apiFetch("/products/meta/tax-rates"),
        apiFetch("/products/meta/categories").catch(() => []),
      ]);
      setBranches(br || []);
      setUnits(u || []);
      setTaxRates(t || []);
      setCategories(Array.isArray(cat) ? cat : cat?.data || []);
      setForm((x: any) => {
        if (x.unitId) return x;
        const rememberedUnitId =
          typeof window !== "undefined"
            ? localStorage.getItem(LAST_UNIT_STORAGE_KEY)
            : null;
        const validRememberedUnit =
          rememberedUnitId && (u || []).some((unit: any) => unit.id === rememberedUnitId)
            ? rememberedUnitId
            : null;
        const taxRateId =
          t?.find((tax: any) => tax.isDefault)?.id || t?.[0]?.id || "";
        return {
          ...x,
          unitId:
            validRememberedUnit ||
            u?.find((unit: any) => unit.isDefault)?.id ||
            u?.[0]?.id ||
            "",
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
    } catch {
      // Secondary metadata failure should not block product listing
    }
  }, []);

  const load = useCallback(async () => {
    productsCacheRef.current.clear();
    unfilteredCacheRef.current = null;
    if (tab === "products") {
      setLoadError(null);
      try {
        const p = await apiFetch("/products", {
          params: {
            search: debouncedSearch,
            page: pages.products,
            limit: pageSizes.products,
            sortBy,
            sortOrder,
          },
          skipCache: true,
        });
        const rows = p?.data || [];
        const meta = p?.meta || { ...emptyPaginationMeta };
        setProducts(rows);
        setPageMeta((prev) => ({ ...prev, products: meta }));
        const key = `${debouncedSearch}|${pages.products}|${pageSizes.products}|${sortBy}|${sortOrder}`;
        productsCacheRef.current.set(key, { fetchedAt: Date.now(), data: rows, meta });
      } catch (e: any) {
        setLoadError(e.message || "Unable to load inventory");
      } finally {
        setLoading(false);
        setIsProductsFetching(false);
      }
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const [o, b, m, tr] = await Promise.all([
        apiFetch("/products/inventory/overview"),
        apiFetch("/products/inventory/balances", {
          params: { search: debouncedSearch, page: pages.levels, limit: pageSizes.levels },
        }),
        apiFetch("/products/inventory/movements", {
          params: { search: debouncedSearch, page: pages.movements, limit: pageSizes.movements },
        }),
        apiFetch("/products/inventory/movements", {
          params: {
            search: debouncedSearch,
            page: pages.transfers,
            limit: pageSizes.transfers,
            transfersOnly: true,
          },
        }),
      ]);
      setOverview(o || {});
      setBalances(b?.data || []);
      setMovements(m?.data || []);
      setTransferMovements(tr?.data || []);
      setPageMeta((prev) => ({
        ...prev,
        levels: b?.meta || { ...emptyPaginationMeta },
        movements: m?.meta || { ...emptyPaginationMeta },
        transfers: tr?.meta || { ...emptyPaginationMeta },
      }));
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
  }, [tab, debouncedSearch, pages.products, pages.levels, pages.movements, pages.transfers, pageSizes.products, pageSizes.levels, pageSizes.movements, pageSizes.transfers, sortBy, sortOrder, toast]);
  const hasLoadedRef = useRef(false);
  const fullCatalogLoadedRef = useRef(false);
  const searchSeqRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const unfilteredCacheRef = useRef<{
    page: number;
    limit: number;
    sortKey: string;
    data: any[];
    meta: PaginationMeta;
  } | null>(null);

  useEffect(() => {
    const activeList: PaginatedList = tab === "overview" ? "products" : tab;
    const activePage = pages[activeList];
    const activeLimit = pageSizes[activeList];
    const params = new URLSearchParams();
    if (tab !== "overview") params.set("tab", tab);
    if (activePage > 1) params.set("page", String(activePage));
    if (activeLimit !== PAGE_SIZE) params.set("limit", String(activeLimit));
    if (tab === "products" || sortBy !== "sku" || sortOrder !== "asc") {
      params.set("sortBy", sortBy);
      params.set("sortOrder", sortOrder);
    }
    if (viewMode === "flat") params.set("view", "flat");
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    const qs = params.toString();
    const signature = `${tab}|${activePage}|${activeLimit}|${sortBy}|${sortOrder}|${viewMode}|${debouncedSearch.trim()}`;
    if (lastPushedParamsRef.current === signature) return;
    lastPushedParamsRef.current = signature;
    const nextUrl = qs ? `${pathname}?${qs}` : pathname;
    startTransition(() => {
      router.replace(nextUrl, { scroll: false });
    });
  }, [tab, pages, pageSizes, sortBy, sortOrder, viewMode, debouncedSearch, pathname, router]);

  useEffect(() => {
    const urlTabRaw = searchParams.get("tab");
    const urlTab: Tab =
      urlTabRaw === "products" ||
      urlTabRaw === "levels" ||
      urlTabRaw === "movements" ||
      urlTabRaw === "transfers" ||
      urlTabRaw === "overview"
        ? urlTabRaw
        : "overview";
    const activeList: PaginatedList = urlTab === "overview" ? "products" : urlTab;
    const urlSearch = searchParams.get("search") || "";
    const urlPage = Math.max(1, Number(searchParams.get("page") || 1) || 1);
    const rawLimitParam = searchParams.get("limit");
    const urlLimitRaw = Number(rawLimitParam || PAGE_SIZE);
    const isValidLimit = !rawLimitParam || [10, 25, 50, 100].includes(urlLimitRaw);
    const urlLimit = [10, 25, 50, 100].includes(urlLimitRaw) ? urlLimitRaw : PAGE_SIZE;
    const urlSortByRaw = searchParams.get("sortBy");
    const urlSortBy: InventorySortField =
      urlSortByRaw === "sku" ||
      urlSortByRaw === "name" ||
      urlSortByRaw === "purchasePrice" ||
      urlSortByRaw === "mrp" ||
      urlSortByRaw === "retailPrice" ||
      urlSortByRaw === "totalStock"
        ? urlSortByRaw
        : "sku";
    const urlSortOrder: SortOrder = searchParams.get("sortOrder") === "desc" ? "desc" : "asc";
    const urlViewMode: ProductsViewMode = searchParams.get("view") === "flat" ? "flat" : "grouped";
    const signature = `${urlTab}|${urlPage}|${urlLimit}|${urlSortBy}|${urlSortOrder}|${urlViewMode}|${urlSearch.trim()}`;
    if (lastPushedParamsRef.current === null) {
      if (isValidLimit) {
        lastPushedParamsRef.current = signature;
        return;
      }
      // Invalid ?limit= in initial URL: trigger URL normalization on next render
      lastPushedParamsRef.current = "";
    }
    if (lastPushedParamsRef.current === signature) return;
    lastPushedParamsRef.current = signature;
    setTab((prev) => (prev === urlTab ? prev : urlTab));
    setSearch((prev) => (prev === urlSearch ? prev : urlSearch));
    setDebouncedSearch((prev) => (prev === urlSearch.trim() ? prev : urlSearch.trim()));
    setPages((prev) => (prev[activeList] === urlPage ? prev : { ...prev, [activeList]: urlPage }));
    setPageSizes((prev) => (prev[activeList] === urlLimit ? prev : { ...prev, [activeList]: urlLimit }));
    setSortBy((prev) => (prev === urlSortBy ? prev : urlSortBy));
    setSortOrder((prev) => (prev === urlSortOrder ? prev : urlSortOrder));
    setViewMode((prev) => (prev === urlViewMode ? prev : urlViewMode));
  }, [searchParams]);

  useEffect(() => {
    const trimmed = search.trim();
    const delayMs = tab === "products" ? 0 : 320;
    if (delayMs === 0) {
      setDebouncedSearch((prev) => (prev === trimmed ? prev : trimmed));
      return;
    }
    const timer = setTimeout(() => setDebouncedSearch(trimmed), delayMs);
    return () => clearTimeout(timer);
  }, [search, tab]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useAutoRefresh(load, { refreshOnFocus: false, matchEndpoints: ["/products"] });

  useEffect(() => {
    const query = debouncedSearch.trim();
    if (tab === "products") {
      const cacheKey = `${query}|${pages.products}|${pageSizes.products}|${sortBy}|${sortOrder}`;
      const cached = productsCacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.fetchedAt < PRODUCTS_STALE_TIME_MS) {
        setProducts(cached.data);
        setPageMeta((prev) => ({ ...prev, products: cached.meta }));
        setLoading(false);
        setIsProductsFetching(false);
        return;
      }

      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const seq = ++searchSeqRef.current;
      if (hasLoadedRef.current) {
        setIsProductsFetching(true);
      }
      apiFetch("/products", {
        params: {
          search: query,
          page: pages.products,
          limit: pageSizes.products,
          sortBy,
          sortOrder,
        },
        signal: controller.signal,
      })
        .then((p) => {
          if (seq !== searchSeqRef.current) return;
          hasLoadedRef.current = true;
          const rows = p?.data || [];
          const meta = p?.meta || { ...emptyPaginationMeta };
          setProducts(rows);
          setPageMeta((prev) => ({ ...prev, products: meta }));
          const clamped = Math.min(pages.products, Math.max(1, meta.totalPages || 1));
          if (clamped !== pages.products) {
            setPages((current) => ({ ...current, products: clamped }));
          }
          productsCacheRef.current.set(cacheKey, {
            fetchedAt: Date.now(),
            data: rows,
            meta,
          });
        })
        .catch((err: any) => {
          if (err?.name === "AbortError" || seq !== searchSeqRef.current) return;
          setLoadError(err?.message || "Unable to load products");
        })
        .finally(() => {
          if (seq === searchSeqRef.current) {
            setLoading(false);
            setIsProductsFetching(false);
          }
        });
      return () => controller.abort();
    }

    if (tab === "overview") {
      if (!hasLoadedRef.current) {
        hasLoadedRef.current = true;
      }
      apiFetch("/products/inventory/overview")
        .then((o) => setOverview(o || {}))
        .catch(() => undefined)
        .finally(() => setLoading(false));
      return;
    }

    const endpoint =
      tab === "levels"
        ? { url: "/products/inventory/balances", key: "levels" as const, page: pages.levels, limit: pageSizes.levels, extra: {} }
        : tab === "movements"
          ? { url: "/products/inventory/movements", key: "movements" as const, page: pages.movements, limit: pageSizes.movements, extra: {} }
          : tab === "transfers"
            ? { url: "/products/inventory/movements", key: "transfers" as const, page: pages.transfers, limit: pageSizes.transfers, extra: { transfersOnly: true } }
            : null;
    if (!endpoint) return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const seq = ++searchSeqRef.current;
    apiFetch(endpoint.url, {
      params: { search: query, page: endpoint.page, limit: endpoint.limit, ...endpoint.extra },
      signal: controller.signal,
    })
      .then((res) => {
        if (seq !== searchSeqRef.current) return;
        if (endpoint.key === "levels") setBalances(res?.data || []);
        else if (endpoint.key === "movements") setMovements(res?.data || []);
        else setTransferMovements(res?.data || []);
        if (res?.meta) {
          setPageMeta((prev) => ({ ...prev, [endpoint.key]: res.meta }));
          const clamped = Math.min(endpoint.page, Math.max(1, res.meta.totalPages || 1));
          if (clamped !== endpoint.page) {
            setPages((current) => ({ ...current, [endpoint.key]: clamped }));
          }
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [
    debouncedSearch,
    tab,
    pages.products,
    pages.levels,
    pages.movements,
    pages.transfers,
    pageSizes.products,
    pageSizes.levels,
    pageSizes.movements,
    pageSizes.transfers,
    sortBy,
    sortOrder,
  ]);
  useEffect(() => {
    if (tab !== "products" || modal === "operation" || modal === "transfer") {
      void loadInventoryVariants();
    }
  }, [tab, modal]);
  const handleProductSearchChange = useCallback((val: string) => {
    setSearch(val);
    setPages((current) => (current.products === 1 ? current : { ...current, products: 1 }));
  }, []);
  const handleProductSortChange = useCallback(
    (nextField: InventorySortField, nextOrder: SortOrder) => {
      setSortBy(nextField);
      setSortOrder(nextOrder);
    },
    [],
  );
  const handleProductPageChange = useCallback((page: number) => {
    setPages((current) => ({ ...current, products: page }));
  }, []);
  const handleProductPageSizeChange = useCallback((size: number) => {
    setPageSizes((current) => ({ ...current, products: size }));
    setPages((current) => ({ ...current, products: 1 }));
  }, []);
  const handleViewModeChange = useCallback((nextMode: ProductsViewMode) => {
    setViewMode((prev) => (prev === nextMode ? prev : nextMode));
    setPages((current) => (current.products === 1 ? current : { ...current, products: 1 }));
  }, []);

  const changePage = (list: PaginatedList, page: number) =>
    setPages((current) => ({ ...current, [list]: page }));
  const changePageSize = (list: PaginatedList, size: number) => {
    setPageSizes((current) => ({ ...current, [list]: size }));
    setPages((current) => ({ ...current, [list]: 1 }));
  };
  const variants = inventoryVariants;
  const submit = async (
    url: string,
    body: any,
    title: string,
    method = "POST",
    options: { addAnother?: boolean } = {},
  ): Promise<boolean> => {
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
        const activeVariants = body.hasVariants
          ? body.variants || []
          : [body.variantDefaults || body.variants?.[0] || emptyVariant(body.taxRateId)];
        delete productFields.attributeDefinitions;
        delete productFields.variantDefaults;
        delete productFields.purchasePrice;
        delete productFields.mrp;
        delete productFields.retailPrice;
        delete productFields.isTaxInclusive;
        payload = {
          ...productFields,
          barcode: body.hasVariants ? null : body.barcode,
          taxRateId: activeVariants?.[0]?.taxRateId || body.taxRateId,
          minStockLevel: numberValue(body.minStockLevel),
          variants: activeVariants.map((variant: any) => ({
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
        const defaultTaxId =
          taxRates.find((tax: any) => tax.isDefault)?.id ||
          taxRates[0]?.id ||
          "";
        setForm({
          name: "",
          sku: "",
          barcode: "",
          hsnCode: "",
          description: "",
          minStockLevel: "",
          categoryId: options.addAnother ? body.categoryId || "" : "",
          unitId: options.addAnother
            ? body.unitId
            : units.find((unit: any) => unit.isDefault)?.id || units[0]?.id || "",
          taxRateId: defaultTaxId,
          isTaxInclusive: false,
          hasVariants: false,
          variants: [emptyVariant(defaultTaxId)],
          attributeDefinitions: [],
          stockAllocations: [],
        });
        setEditingProduct(null);
        await loadInventoryVariants();
      }
      if (!options.addAnother) {
        setModal(null);
      }
      load();
      return true;
    } catch (e: any) {
      toast({ type: "error", title: "Operation failed", message: e.message });
      return false;
    } finally {
      setSubmitting(false);
    }
  };
  const numberValue = (value: any, fallback = 0) =>
    value === "" || value === undefined || value === null
      ? fallback
      : Number(value);
  const saveProduct = async (opts: { addAnother?: boolean } = {}): Promise<boolean> => {
    if (!form.name.trim() || !form.sku.trim()) {
      toast({
        type: "warning",
        title: "Required fields",
        message: "Product name and SKU are required.",
      });
      return false;
    }
    if (!form.unitId) {
      toast({
        type: "warning",
        title: "Metadata required",
        message: "Select a unit before saving.",
      });
      return false;
    }
    if (form.hasVariants && !form.variants.length) {
      toast({
        type: "warning",
        title: "Variants required",
        message: "Generate at least one product variant.",
      });
      return false;
    }
    if (form.hasVariants) {
      const missingVariantField = (form.variants || []).find(
        (v: any) =>
          !String(v.sku || "").trim() ||
          v.retailPrice === "" ||
          v.retailPrice == null,
      );
      if (missingVariantField) {
        toast({
          type: "warning",
          title: "Required variant fields",
          message: "SKU and Retail price are required for every variant.",
        });
        return false;
      }
    }
    if (
      (form.variants || []).some(
        (variant: any) => !variant.taxRateId && !form.taxRateId,
      )
    ) {
      toast({
        type: "warning",
        title: "GST rate required",
        message: "Select a GST rate for each product variant.",
      });
      return false;
    }
    return submit(
      editingProduct ? `/products/${editingProduct.id}` : "/products",
      form,
      editingProduct ? "Product updated" : "Product created",
      editingProduct ? "PATCH" : "POST",
      opts,
    );
  };
  const handleDeleteProduct = (product: any) => {
    setDeleteTargetProduct(product);
  };
  const confirmDeleteProduct = async () => {
    if (!deleteTargetProduct) return;
    try {
      setDeletingProduct(true);
      await apiFetch(`/products/${deleteTargetProduct.id}`, { method: "DELETE" });
      if (selectedProduct?.id === deleteTargetProduct.id) setSelectedProduct(null);
      toast({ title: "Product deleted", type: "success" });
      setDeleteTargetProduct(null);
      load();
    } catch (error: any) {
      toast({ title: "Delete failed", message: error.message, type: "error" });
    } finally {
      setDeletingProduct(false);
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
            ref={addProductTriggerRef}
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

      <div className="min-w-0 overflow-x-auto overflow-y-hidden">
        <Tabs
          tabs={tabs}
          activeTab={tab}
          onChange={(id) => setTab(id as Tab)}
          className="w-full overflow-x-auto overflow-y-hidden whitespace-nowrap"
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
            const lowStockSkus = Number(overview.lowStockSkus || 0);
            const outOfStockSkus = Number(overview.outOfStockSkus || 0);
            const inStockSkus = Number(
              overview.inStockSkus ??
                Math.max(0, totalVariants - lowStockSkus - outOfStockSkus),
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
              totalVariants > 0 ? (inStockSkus / totalVariants) * 100 : 0;
            const lowPct =
              totalVariants > 0 ? (lowStockSkus / totalVariants) * 100 : 0;
            const outPct =
              totalVariants > 0 ? (outOfStockSkus / totalVariants) * 100 : 0;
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
                      lowStockSkus > 0
                        ? "border-amber-200/90 bg-amber-50/40 hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/20"
                        : "border-border bg-surface hover:border-amber-300/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Low Stock SKUs
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100/80 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                        <AlertTriangle className="h-4 w-4" />
                      </span>
                    </div>
                    <div
                      className={`mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight ${
                        lowStockSkus > 0
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-text-primary"
                      }`}
                    >
                      {lowStockSkus.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[12px] text-text-tertiary">
                      Active SKUs at or below min level
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab("products")}
                    className={`group rounded-xl border p-4 text-left shadow-sm transition-all hover:shadow-md ${
                      outOfStockSkus > 0
                        ? "border-rose-200/90 bg-rose-50/40 hover:border-rose-300 dark:border-rose-900/60 dark:bg-rose-950/20"
                        : "border-border bg-surface hover:border-rose-300/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-medium text-text-secondary">
                        Out of Stock SKUs
                      </span>
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100/80 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
                        <PackageX className="h-4 w-4" />
                      </span>
                    </div>
                    <div
                      className={`mt-2 font-heading text-2xl font-bold tabular-nums tracking-tight ${
                        outOfStockSkus > 0
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-text-primary"
                      }`}
                    >
                      {outOfStockSkus.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[12px] text-text-tertiary">
                      Active SKUs needing immediate restock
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
                        In Stock SKUs:{" "}
                        <strong className="tabular-nums text-text-primary">
                          {inStockSkus}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-text-secondary">
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                        Low Stock SKUs:{" "}
                        <strong className="tabular-nums text-text-primary">
                          {lowStockSkus}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-text-secondary">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                        Out of Stock SKUs:{" "}
                        <strong className="tabular-nums text-text-primary">
                          {outOfStockSkus}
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
                        title={`In Stock: ${inStockSkus}`}
                      />
                    )}
                    {lowPct > 0 && (
                      <div
                        className="bg-amber-500 transition-all"
                        style={{ width: `${lowPct}%` }}
                        title={`Low Stock: ${lowStockSkus}`}
                      />
                    )}
                    {outPct > 0 && (
                      <div
                        className="bg-rose-500 transition-all"
                        style={{ width: `${outPct}%` }}
                        title={`Out of Stock: ${outOfStockSkus}`}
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
              isFetching={isProductsFetching}
              isSearchFetching={isProductsFetching && Boolean(debouncedSearch.trim())}
              error={loadError}
              search={search}
              onSearchChange={handleProductSearchChange}
              sortBy={sortBy}
              sortOrder={sortOrder}
              onSortChange={handleProductSortChange}
              pageMeta={pageMeta.products}
              pageSize={pageSizes.products}
              onPageChange={handleProductPageChange}
              onPageSizeChange={handleProductPageSizeChange}
              viewMode={viewMode}
              onViewModeChange={handleViewModeChange}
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
                pageSize={pageSizes.levels}
                onPageChange={(page) => changePage("levels", page)}
                onPageSizeChange={(size) => changePageSize("levels", size)}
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
                pageSize={tab === "transfers" ? pageSizes.transfers : pageSizes.movements}
                onPageChange={(page) =>
                  changePage(
                    tab === "transfers" ? "transfers" : "movements",
                    page,
                  )
                }
                onPageSizeChange={(size) =>
                  changePageSize(
                    tab === "transfers" ? "transfers" : "movements",
                    size,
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
        categories={categories}
        taxes={taxRates}
        branches={branches}
        product={editingProduct}
        submit={saveProduct}
        submitting={submitting}
        editing={Boolean(editingProduct)}
        triggerRef={addProductTriggerRef}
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
      <Modal
        isOpen={Boolean(deleteTargetProduct)}
        onClose={() => {
          if (!deletingProduct) setDeleteTargetProduct(null);
        }}
        title="Delete Product"
        description={
          deleteTargetProduct
            ? `Are you sure you want to delete "${deleteTargetProduct.name}" (${deleteTargetProduct.sku})? This action cannot be undone.`
            : ""
        }
        maxWidth="sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={deletingProduct}
            onClick={() => setDeleteTargetProduct(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={deletingProduct}
            onClick={confirmDeleteProduct}
          >
            Delete Product
          </Button>
        </div>
      </Modal>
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
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  meta: PaginationMeta;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  return (
    <DataTablePagination
      currentPage={meta.page}
      pageSize={pageSize}
      totalRecords={meta.total}
      totalPages={meta.totalPages}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      recordLabel="inventory records"
    />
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

function ProductModal({
  open,
  close,
  form,
  setForm,
  units,
  categories = [],
  taxes,
  branches,
  product,
  submit,
  submitting,
  editing,
  triggerRef,
}: any) {
  const { user } = useAuth();
  const selectedFormUnit = units.find((u: any) => u.id === form.unitId);
  const formUnitStep = isUnitDecimalAllowed(selectedFormUnit) ? "0.001" : "1";
  const [gstRules, setGstRules] = useState<any[]>([]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void gstService
      .loadFromApi()
      .then((loaded) => {
        if (active) setGstRules(loaded.rules || []);
      })
      .catch(() => {
        if (active) setGstRules([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const hsnTaxRate = useMemo(() => {
    const code = String(form.hsnCode || "").trim();
    if (!code) return null;
    const rule = gstRules
      .filter(
        (item: any) =>
          item.ruleType === "TAX_RATE" &&
          item.status === "ACTIVE" &&
          item.hsnOrSacPattern &&
          item.taxRatePercent != null &&
          code.startsWith(String(item.hsnOrSacPattern)),
      )
      .sort(
        (a: any, b: any) =>
          String(b.hsnOrSacPattern).length - String(a.hsnOrSacPattern).length,
      )[0];
    if (!rule) return null;
    const tax = taxes.find(
      (item: any) => Math.abs(Number(item.rate) - Number(rule.taxRatePercent)) < 0.001,
    );
    return tax ? { tax, rule } : null;
  }, [form.hsnCode, gstRules, taxes]);

  const isHeadOfficeUser = Boolean(
    (user as any)?.isHeadOffice ||
      user?.roles?.some((r: string) =>
        ["BUSINESS_OWNER", "BUSINESS_ADMIN"].includes(r),
      ),
  );
  return (
    <ProductFormDialog
      open={open}
      mode={editing ? "edit" : "create"}
      product={product}
      form={form}
      setForm={setForm}
      units={units}
      categories={categories}
      branches={branches}
      isHeadOffice={isHeadOfficeUser}
      taxes={taxes}
      gstRules={gstRules}
      formUnitStep={formUnitStep}
      emptyVariant={emptyVariant}
      onClose={close}
      onSave={submit}
      submitting={submitting}
      triggerRef={triggerRef}
      variantBuilder={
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
      }
    />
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
          required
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
        <div className="space-y-1">
          <p className="text-xs font-medium text-text-primary">
            Tax calculation
          </p>
          <SegmentedControl<"exclusive" | "inclusive">
            ariaLabel="Tax calculation"
            fullWidth
            value={variant.isTaxInclusive ? "inclusive" : "exclusive"}
            onChange={(val) => update("isTaxInclusive", val === "inclusive")}
            options={[
              { value: "exclusive", label: "Tax exclusive" },
              { value: "inclusive", label: "Tax inclusive" },
            ]}
          />
          <p className="text-[11px] text-text-tertiary">
            {variant.isTaxInclusive
              ? "Retail price already includes GST"
              : "GST is added on top of retail price"}
          </p>
        </div>
      </div>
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
