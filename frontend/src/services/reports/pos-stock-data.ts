import { apiFetch } from '@/lib/api';
import { ProductRecord } from './types';

type PosCatalogBalance = {
  branchId: string;
  quantity?: number | string;
  averageCost?: number | string;
};

type PosCatalogVariant = {
  id: string;
  name: string;
  sku?: string;
  retailPrice?: number | string | null;
  purchasePrice?: number | string;
  mrp?: number | string;
  minStockLevel?: number | string | null;
  taxRate?: { rate?: number | string };
  stockBalances?: PosCatalogBalance[];
  totalStock?: number | string;
};

type PosCatalogProduct = {
  id: string;
  name: string;
  sku: string;
  hasVariants?: boolean;
  category?: { name?: string } | null;
  unit?: { symbol?: string } | null;
  retailPrice?: number | string;
  purchasePrice?: number | string;
  mrp?: number | string;
  minStockLevel?: number | string | null;
  taxRate?: { rate?: number | string };
  totalStock?: number | string;
  variants?: PosCatalogVariant[];
};

type PosCatalogPage = {
  data?: PosCatalogProduct[];
  meta?: { totalPages?: number };
};

const roundPosStock = (value: number) => Number((Number(value) || 0).toFixed(3));

export async function getPosStockProducts(): Promise<ProductRecord[]> {
  const firstPage = await apiFetch<PosCatalogPage>(
    '/products/pos-catalog?limit=200&page=1',
  );
  const catalog = [...(firstPage.data || [])];
  const totalPages = Math.max(1, Number(firstPage.meta?.totalPages) || 1);

  for (let page = 2; page <= totalPages; page++) {
    const result = await apiFetch<PosCatalogPage>(
      `/products/pos-catalog?limit=200&page=${page}`,
    );
    catalog.push(...(result.data || []));
  }

  return catalog.flatMap((product) => {
    const variants = product.variants || [];
    const skuVariants: Array<PosCatalogVariant | undefined> =
      variants.length > 0 ? variants : [undefined];

    return skuVariants.map((variant) => {
      const balances = variant?.stockBalances || [];
      const branchStock = balances.reduce<Record<string, number>>((stock, balance) => {
        stock[balance.branchId] =
          (stock[balance.branchId] || 0) + Number(balance.quantity || 0);
        return stock;
      }, {});
      for (const branchId of Object.keys(branchStock)) {
        branchStock[branchId] = roundPosStock(branchStock[branchId]);
      }

      const rawStock = balances.length > 0
        ? balances.reduce((sum, balance) => sum + Number(balance.quantity || 0), 0)
        : Number(variant?.totalStock ?? product.totalStock ?? 0);
      const weightedCost = balances.reduce(
        (sum, balance) =>
          sum + Number(balance.quantity || 0) * Number(balance.averageCost || 0),
        0,
      );
      const stock = roundPosStock(rawStock);

      return {
        id: variant?.id || product.id,
        name:
          variant?.name && variant.name !== 'Standard'
            ? `${product.name} — ${variant.name}`
            : product.name,
        sku: variant?.sku || product.sku,
        isActive: true,
        category: product.category?.name || 'General',
        unit: product.unit?.symbol || 'PCS',
        salePrice: Number(
          variant?.retailPrice ?? product.retailPrice ?? product.mrp ?? 0,
        ),
        avgCost: rawStock
          ? weightedCost / rawStock
          : Number(variant?.purchasePrice ?? product.purchasePrice ?? 0),
        latestCost: Number(variant?.purchasePrice ?? product.purchasePrice ?? 0),
        taxRate: Number(variant?.taxRate?.rate ?? product.taxRate?.rate ?? 0),
        reorderLevel: Number(
          variant?.minStockLevel ?? product.minStockLevel ?? 0,
        ),
        trackExpiry: false,
        branchStock,
        totalStock: stock,
      };
    });
  });
}

export function getPosSkuStockCounts(products: ProductRecord[]) {
  const outOfStock = products.filter((product) => Number(product.totalStock || 0) <= 0).length;
  const lowStock = products.filter((product) => {
    const stock = Number(product.totalStock || 0);
    return stock > 0 && stock <= product.reorderLevel;
  }).length;

  return {
    totalSkus: products.length,
    inStock: products.length - lowStock - outOfStock,
    lowStock,
    outOfStock,
  };
}
