"use client";

import React from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  Boxes,
  ChevronRight,
  Info,
  MoreHorizontal,
  Package,
  Pencil,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatUnitQuantity } from "@nirvagam/shared";
import { StockStatusKey, normalizeUnitLabel } from "./inventory-table-utils";

export function highlightQueryMatch(
  text: string | null | undefined,
  q: string,
): React.ReactNode {
  const str = String(text ?? "");
  if (!q || !str) return str;
  const idx = str.toLowerCase().indexOf(q);
  if (idx === -1) return str;
  return (
    <>
      {str.slice(0, idx)}
      <mark className="rounded bg-amber-200/70 px-0.5 text-text-primary dark:bg-amber-500/30">
        {str.slice(idx, idx + q.length)}
      </mark>
      {str.slice(idx + q.length)}
    </>
  );
}

export function SkuCell({
  sku,
  query = "",
  hasExpandableVariants = false,
  isExpanded = false,
  productName = "",
  onToggleExpand,
  isNested = false,
  stickyClassName = "",
}: {
  sku: string;
  query?: string;
  hasExpandableVariants?: boolean;
  isExpanded?: boolean;
  productName?: string;
  onToggleExpand?: () => void;
  isNested?: boolean;
  stickyClassName?: string;
}) {
  return (
    <td
      className={`px-2.5 py-3 align-middle font-mono text-xs font-medium text-accent ${
        isNested ? "border-l-2 border-l-accent/40" : ""
      } ${stickyClassName}`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {hasExpandableVariants && onToggleExpand ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand();
            }}
            aria-label={`Expand variants for ${productName}`}
            aria-expanded={isExpanded}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border/70 bg-white text-text-secondary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:bg-surface"
          >
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isExpanded ? "rotate-90" : ""
              }`}
            />
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center"
          >
            {isNested ? <span className="h-4 w-px bg-border" /> : null}
          </span>
        )}
        <span
          title={sku}
          className="block min-w-0 flex-1 truncate text-left group-hover:underline"
        >
          {highlightQueryMatch(sku, query)}
        </span>
      </div>
    </td>
  );
}

export function ProductCell({
  productName,
  imageUrl,
  secondaryLine,
  query = "",
  highlightSecondary = false,
  stickyClassName = "",
}: {
  productName: string;
  imageUrl?: string | null;
  secondaryLine?: string;
  query?: string;
  highlightSecondary?: boolean;
  stickyClassName?: string;
}) {
  return (
    <td className={`px-2.5 py-3 align-middle ${stickyClassName}`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={productName}
            className="h-8 w-8 shrink-0 rounded-md border border-border object-cover"
          />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-[#F8F8F6] text-text-secondary dark:bg-surface-secondary">
            <Package className="h-4 w-4" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div
            title={productName}
            className="block w-full truncate text-left text-sm font-medium text-text-primary group-hover:text-accent group-hover:underline"
          >
            {highlightQueryMatch(productName, query)}
          </div>
          {secondaryLine ? (
            <div
              title={secondaryLine}
              className="truncate text-xs text-text-secondary"
            >
              {highlightSecondary
                ? highlightQueryMatch(secondaryLine, query)
                : secondaryLine}
            </div>
          ) : null}
        </div>
      </div>
    </td>
  );
}

export function GstCell({
  label,
  sub,
  isMultiRate = false,
  breakdown = [],
  breakdownText = "",
  isPopoverOpen = false,
  onTogglePopover,
}: {
  label: string;
  sub?: string;
  isMultiRate?: boolean;
  breakdown?: Array<{ rateLabel: string; variantNames: string[] }>;
  breakdownText?: string;
  isPopoverOpen?: boolean;
  onTogglePopover?: () => void;
}) {
  return (
    <td className="px-2.5 py-3 align-middle whitespace-nowrap">
      <div className="relative flex items-center gap-1">
        <span className="truncate text-sm font-medium text-text-primary">
          {label}
        </span>
        {isMultiRate && breakdownText && onTogglePopover && (
          <button
            type="button"
            title={breakdownText}
            aria-label={`GST rate breakdown: ${breakdownText}`}
            aria-expanded={isPopoverOpen}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePopover();
            }}
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-surface-secondary hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Info className="h-3 w-3" />
          </button>
        )}
        {isPopoverOpen && breakdown.length > 0 && (
          <div
            role="tooltip"
            onClick={(e) => e.stopPropagation()}
            className="absolute left-0 top-full z-30 mt-1 w-56 whitespace-normal rounded-lg border border-border bg-white p-2.5 text-xs text-text-primary shadow-lg dark:bg-surface"
          >
            <p className="mb-1 font-semibold text-text-primary">GST breakdown</p>
            <ul className="space-y-1 text-text-secondary">
              {breakdown.map((entry) => (
                <li key={entry.rateLabel}>
                  <strong className="text-text-primary">{entry.rateLabel}:</strong>{" "}
                  {entry.variantNames.join(", ")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {sub ? (
        <div className="truncate text-xs text-text-secondary">{sub}</div>
      ) : null}
    </td>
  );
}

export function PriceCell({
  text,
  emphasized = false,
  warningTitle,
}: {
  text: string;
  emphasized?: boolean;
  warningTitle?: string;
}) {
  return (
    <td
      className={`px-2.5 py-3 align-middle whitespace-nowrap text-right font-mono tabular-nums text-xs ${
        emphasized ? "font-medium text-text-primary" : "text-text-secondary"
      }`}
    >
      <div className="inline-flex items-center justify-end gap-1">
        {warningTitle ? (
          <span title={warningTitle} className="inline-flex shrink-0 text-amber-500">
            <AlertTriangle className="h-3.5 w-3.5" />
          </span>
        ) : null}
        <span>{text}</span>
      </div>
    </td>
  );
}

export function StockCell({
  quantity,
  unit,
}: {
  quantity: unknown;
  unit: any;
}) {
  const unitLabel = normalizeUnitLabel(unit?.symbol);
  return (
    <td className="px-2.5 py-3 align-middle whitespace-nowrap text-right font-mono tabular-nums text-sm text-text-primary">
      <div className="inline-flex items-baseline justify-end gap-1">
        <span className="font-medium">
          {formatUnitQuantity(Number(quantity || 0), unit)}
        </span>
        <span className="whitespace-nowrap text-xs font-normal text-text-secondary">
          {unitLabel}
        </span>
      </div>
    </td>
  );
}

export function StatusBadge({
  status,
  isActive = true,
}: {
  status: StockStatusKey;
  isActive?: boolean;
}) {
  return (
    <td className="px-2.5 py-3 align-middle whitespace-nowrap text-center">
      {!isActive ? (
        <Badge size="sm" variant="neutral" className="min-w-[84px] justify-center">
          Inactive
        </Badge>
      ) : status === "OUT_OF_STOCK" ? (
        <Badge size="sm" variant="danger" className="min-w-[84px] justify-center">
          Out of stock
        </Badge>
      ) : status === "LOW_STOCK" ? (
        <Badge size="sm" variant="warning" className="min-w-[84px] justify-center">
          Low stock
        </Badge>
      ) : (
        <Badge size="sm" variant="success" className="min-w-[84px] justify-center">
          In stock
        </Badge>
      )}
    </td>
  );
}

export function RowActions({
  itemName,
  canEdit,
  isMenuOpen,
  menuPos,
  onEdit,
  onToggleMenu,
  onCloseMenu,
  onViewStockLevels,
  onViewStockMovements,
  onDelete,
  deleteLabel = "Delete Product",
  deleteDisabled = false,
  stickyClassName = "",
}: {
  itemName: string;
  canEdit: boolean;
  isMenuOpen: boolean;
  menuPos: { top: number; left: number; openUp: boolean } | null;
  onEdit: () => void;
  onToggleMenu: (rect: DOMRect) => void;
  onCloseMenu: () => void;
  onViewStockLevels: () => void;
  onViewStockMovements: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
  deleteDisabled?: boolean;
  stickyClassName?: string;
}) {
  return (
    <td
      onClick={(e) => e.stopPropagation()}
      className={`px-2.5 py-3 align-middle whitespace-nowrap text-right ${stickyClassName}`}
    >
      <div className="flex items-center justify-end gap-2">
        {canEdit && (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="h-8 px-3 text-sm whitespace-nowrap"
          >
            <Pencil className="mr-1.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Edit
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMenu(e.currentTarget.getBoundingClientRect());
          }}
          aria-label={`More actions for ${itemName}`}
          aria-expanded={isMenuOpen}
          aria-haspopup="menu"
          className="h-8 w-8 p-0"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>

        {isMenuOpen &&
          menuPos &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{
                top: menuPos.top,
                left: menuPos.left,
                transform: menuPos.openUp ? "translateY(-100%)" : undefined,
              }}
              className="fixed z-[var(--z-popover)] min-w-[220px] rounded-lg border border-border bg-white p-1 shadow-xl dark:bg-surface"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  onViewStockLevels();
                }}
                className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm text-text-primary hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Boxes className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" />
                View Stock Levels
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  onViewStockMovements();
                }}
                className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm text-text-primary hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Activity className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" />
                View Stock Movements
              </button>
              {onDelete && (
                <>
                  <div className="my-1 border-t border-border/60" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={deleteDisabled}
                    onClick={() => {
                      if (deleteDisabled) return;
                      onCloseMenu();
                      onDelete();
                    }}
                    className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger ${
                      deleteDisabled
                        ? "cursor-not-allowed text-text-tertiary opacity-50"
                        : "text-danger hover:bg-danger/10"
                    }`}
                  >
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {deleteLabel}
                  </button>
                </>
              )}
            </div>,
            document.body,
          )}
      </div>
    </td>
  );
}
