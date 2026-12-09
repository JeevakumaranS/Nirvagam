'use client';

import React from 'react';
import { LayoutGrid, List, PackageSearch } from 'lucide-react';
import { PosProduct } from '@/services/pos/types';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

interface ProductGridProps {
  products: PosProduct[];
  loading: boolean;
  viewMode: 'grid' | 'list';
  onViewModeChange: (mode: 'grid' | 'list') => void;
  onSelectProduct: (product: PosProduct) => void;
  onResetFilters: () => void;
}

function getStockBadge(product: PosProduct) {
  if (product.stock <= 0) {
    return { label: 'Out of stock', variant: 'danger' as const };
  }
  if (product.stock <= product.lowStockThreshold) {
    return { label: `Low (${product.stock})`, variant: 'warning' as const };
  }
  return { label: `In stock (${product.stock})`, variant: 'success' as const };
}

export function ProductGrid({
  products,
  loading,
  viewMode,
  onViewModeChange,
  onSelectProduct,
  onResetFilters,
}: ProductGridProps) {
  const productCount = new Set(
    products.map((product) => product.parentProductId || product.id),
  ).size;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center justify-between mb-2 shrink-0">
        <span className="text-xs font-medium text-text-secondary">
          {loading
            ? 'Loading products...'
            : `${products.length} item${products.length === 1 ? '' : 's'} from ${productCount} product${productCount === 1 ? '' : 's'}`}
        </span>
        <div className="inline-flex rounded-xl border border-border bg-surface p-0.5">
          <button
            type="button"
            onClick={() => onViewModeChange('grid')}
            aria-label="Grid view"
            aria-pressed={viewMode === 'grid'}
            className={`min-h-[36px] min-w-[40px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
              viewMode === 'grid' ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span className="hidden sm:inline">Grid</span>
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('list')}
            aria-label="Compact list view"
            aria-pressed={viewMode === 'list'}
            className={`min-h-[36px] min-w-[40px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
              viewMode === 'list' ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <List className="w-4 h-4" />
            <span className="hidden sm:inline">List</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="p-3 rounded-xl border border-border bg-surface space-y-2.5">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <div className="flex justify-between items-center pt-1">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center p-6 rounded-xl border border-dashed border-border bg-surface/50">
            <PackageSearch className="w-10 h-10 text-text-tertiary mb-2" />
            <p className="text-sm font-semibold text-text-primary">No matching products</p>
            <p className="text-xs text-text-secondary mt-1 mb-3">
              Try a different product name, SKU, barcode, or clear your category filter.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[44px] px-4 rounded-xl bg-accent text-white text-xs font-semibold hover:bg-accent-hover transition-colors"
            >
              Show All Products
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 pb-2">
            {products.map((product) => {
              const badge = getStockBadge(product);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className="group min-h-[104px] p-3 rounded-xl border border-border bg-surface text-left flex flex-col justify-between transition-all hover:border-accent hover:shadow-card active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  <div>
                    <div className="text-sm font-semibold text-text-primary line-clamp-2 leading-snug group-hover:text-accent transition-colors">
                      {product.name}
                    </div>
                    <div className="text-[11px] font-mono text-text-tertiary mt-1">
                      {product.sku} • {product.taxRate}% tax
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pt-2.5 mt-auto">
                    <span className="text-base font-bold font-mono text-text-primary">
                      ₹{product.price}
                    </span>
                    <Badge size="sm" variant={badge.variant}>
                      {badge.label}
                    </Badge>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1.5 pb-2">
            {products.map((product) => {
              const badge = getStockBadge(product);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className="w-full min-h-[52px] px-3.5 py-2 rounded-xl border border-border bg-surface text-left flex items-center justify-between gap-3 transition-all hover:border-accent hover:bg-surface-secondary/50 active:scale-[0.995] focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-text-primary truncate">{product.name}</div>
                    <div className="text-[11px] font-mono text-text-tertiary">
                      {product.sku} • {product.barcode} • {product.taxRate}% tax
                    </div>
                  </div>
                  <Badge size="sm" variant={badge.variant}>
                    {badge.label}
                  </Badge>
                  <span className="text-base font-bold font-mono text-text-primary shrink-0 w-20 text-right">
                    ₹{product.price}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
