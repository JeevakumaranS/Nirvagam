'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Minus, PauseCircle, Percent, Plus, ShoppingCart, Tag, Trash2 } from 'lucide-react';
import { CartTotals, computeLineBreakdown } from '@/services/pos/calculations';
import { PosCartItem, PosDiscountType } from '@/services/pos/types';
import { isUnitDecimalAllowed, roundQuantity } from '@nirvagam/shared';

interface CartProps {
  items: PosCartItem[];
  selectedIndex: number;
  lastAddedProductId: string | null;
  onSelectIndex: (idx: number) => void;
  onUpdateQty: (idx: number, nextQty: number) => void;
  onUpdateItemDiscount: (idx: number, type: PosDiscountType, value: number) => void;
  onRemoveItem: (idx: number) => void;
  billDiscountType: PosDiscountType;
  billDiscountValue: number;
  onBillDiscountChange: (type: PosDiscountType, value: number) => void;
  billDiscountInputRef: React.RefObject<HTMLInputElement>;
  cartContainerRef?: React.RefObject<HTMLDivElement>;
  totals: CartTotals;
  onHoldBill: () => void;
  onClearBill: () => void;
  onOpenPayment: () => void;
  canHold?: boolean;
  canCheckout?: boolean;
}

export function Cart({
  items,
  selectedIndex,
  lastAddedProductId,
  onSelectIndex,
  onUpdateQty,
  onUpdateItemDiscount,
  onRemoveItem,
  billDiscountType,
  billDiscountValue,
  onBillDiscountChange,
  billDiscountInputRef,
  cartContainerRef,
  totals,
  onHoldBill,
  onClearBill,
  onOpenPayment,
  canHold = true,
  canCheckout = true,
}: CartProps) {
  const [editingDiscountIdx, setEditingDiscountIdx] = useState<number | null>(null);
  const [gstExpanded, setGstExpanded] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    const targetProductId = items[selectedIndex]?.productId;
    if (!targetProductId) return;

    const raf = window.requestAnimationFrame(() => {
      const container = listContainerRef.current;
      const rowEl = rowRefs.current.get(targetProductId);
      if (!container || !rowEl) return;

      const cRect = container.getBoundingClientRect();
      const rRect = rowEl.getBoundingClientRect();
      if (rRect.top < cRect.top) {
        container.scrollBy({
          top: rRect.top - cRect.top - 4,
          behavior: 'smooth',
        });
      } else if (rRect.bottom > cRect.bottom) {
        container.scrollBy({
          top: rRect.bottom - cRect.bottom + 4,
          behavior: 'smooth',
        });
      }
    });

    return () => window.cancelAnimationFrame(raf);
  }, [items, selectedIndex, lastAddedProductId]);

  return (
    <div
      ref={cartContainerRef}
      tabIndex={-1}
      aria-label="Current bill cart"
      className="flex flex-col flex-1 min-h-0 focus:outline-none focus:ring-1 focus:ring-accent/40 rounded-lg"
    >
      {/* Cart Items List */}
      <div
        ref={listContainerRef}
        className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/60 pr-1"
      >
        {items.length === 0 ? (
          <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-6 text-text-tertiary">
            <ShoppingCart className="w-10 h-10 mb-2 opacity-30" />
            <p className="text-sm font-medium text-text-secondary">Cart is empty</p>
            <p className="text-xs mt-1">Scan a barcode or tap a product to start billing</p>
          </div>
        ) : (
          items.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            const isRecentlyAdded = item.productId === lastAddedProductId;
            const {
              unitTaxable,
              unitGst,
              unitFinal,
              lineDiscount: lineDisc,
              lineFinal: lineNet,
            } = computeLineBreakdown(item);
            const showDiscEditor = editingDiscountIdx === idx || item.discountValue > 0;

            return (
              <div
                key={item.productId}
                ref={(el) => {
                  if (el) rowRefs.current.set(item.productId, el);
                  else rowRefs.current.delete(item.productId);
                }}
                onClick={() => onSelectIndex(idx)}
                className={`px-2.5 py-1.5 transition-colors duration-150 cursor-pointer ${
                  isSelected
                    ? 'bg-[#EAF4FF] dark:bg-sky-950/40 border-l-2 border-l-[#3B82F6]'
                    : isRecentlyAdded
                    ? 'bg-success/10'
                    : 'hover:bg-surface-secondary/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5 min-w-0 flex-nowrap">
                  {/* Left: Name + original taxable price & GST */}
                  <div className="min-w-0 flex-1">
                    <div
                      className="text-[14px] font-semibold text-text-primary leading-tight truncate"
                      title={item.name}
                    >
                      {item.name}
                    </div>
                    <div
                      className="text-[11.5px] font-mono text-text-tertiary leading-tight truncate mt-0.5 tabular-nums"
                      title={`₹${unitTaxable.toFixed(2)} + GST ${item.taxRate}% (₹${unitGst.toFixed(2)}) = ₹${unitFinal.toFixed(2)} / ${item.unit}`}
                    >
                      ₹{unitTaxable.toFixed(2)} + GST {item.taxRate}% (₹{unitGst.toFixed(2)})
                    </div>
                  </div>

                  {/* Right: [Discount] [-] [Qty] [+] [Item Total] */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingDiscountIdx(editingDiscountIdx === idx ? null : idx);
                      }}
                      title="Item discount"
                      aria-label={`Discount for ${item.name}`}
                      className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        item.discountValue > 0
                          ? 'border-success/40 bg-success/10 text-success'
                          : 'border-border bg-surface text-text-secondary hover:text-text-primary hover:bg-surface-secondary'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                    </button>

                    <div className="inline-flex items-center rounded-md border border-border bg-surface overflow-hidden">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateQty(idx, item.qty - 1);
                        }}
                        aria-label={`Decrease quantity for ${item.name}`}
                        className="w-8 h-8 hover:bg-surface-secondary flex items-center justify-center text-text-primary active:scale-95 transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={
                          isUnitDecimalAllowed({
                            decimalPlaces: item.unitDecimalPlaces,
                            quantityType: item.unitQuantityType,
                          })
                            ? '0.001'
                            : '1'
                        }
                        max="9999"
                        step={
                          isUnitDecimalAllowed({
                            decimalPlaces: item.unitDecimalPlaces,
                            quantityType: item.unitQuantityType,
                          })
                            ? '0.001'
                            : '1'
                        }
                        value={item.qty}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.currentTarget.select();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') return;
                          const decimalAllowed = isUnitDecimalAllowed({
                            decimalPlaces: item.unitDecimalPlaces,
                            quantityType: item.unitQuantityType,
                          });
                          const parsed = Number(raw);
                          const val = decimalAllowed
                            ? roundQuantity(parsed)
                            : Math.floor(parsed);
                          if (!Number.isNaN(val)) {
                            onUpdateQty(
                              idx,
                              Math.min(9999, Math.max(decimalAllowed ? 0.001 : 1, val)),
                            );
                          }
                        }}
                        aria-label={`Quantity for ${item.name}`}
                        className="w-8 h-8 px-0.5 text-center font-mono text-xs font-bold border-x border-border bg-surface text-text-primary focus:outline-none focus:bg-accent/5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateQty(idx, item.qty + 1);
                        }}
                        aria-label={`Increase quantity for ${item.name}`}
                        className="w-8 h-8 hover:bg-surface-secondary flex items-center justify-center text-text-primary active:scale-95 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="min-w-[74px] text-right shrink-0">
                      <div className="text-[18px] font-bold font-mono text-text-primary tabular-nums leading-none">
                        ₹{lineNet.toFixed(2)}
                      </div>
                      {lineDisc > 0 && (
                        <div className="text-[11px] font-mono text-success tabular-nums leading-tight mt-0.5">
                          -₹{lineDisc.toFixed(2)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {showDiscEditor && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1.5 pt-1.5 border-t border-border/50 flex items-center gap-2"
                  >
                    <span className="text-[11px] font-medium text-text-secondary">Item Disc:</span>
                    <div className="inline-flex rounded-md border border-border bg-surface overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onUpdateItemDiscount(idx, 'PERCENT', item.discountValue)}
                        className={`px-2 py-0.5 text-[11px] font-semibold ${
                          item.discountType === 'PERCENT' ? 'bg-accent text-white' : 'text-text-secondary'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateItemDiscount(idx, 'FLAT', item.discountValue)}
                        className={`px-2 py-0.5 text-[11px] font-semibold ${
                          item.discountType === 'FLAT' ? 'bg-accent text-white' : 'text-text-secondary'
                        }`}
                      >
                        ₹
                      </button>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={item.discountType === 'PERCENT' ? 100 : item.qty * item.price}
                      step="0.01"
                      value={item.discountValue || ''}
                      placeholder="0"
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => {
                        const maxVal = item.discountType === 'PERCENT' ? 100 : item.qty * item.price;
                        const v = Math.min(maxVal, Math.max(0, Number(e.target.value) || 0));
                        onUpdateItemDiscount(idx, item.discountType, v);
                      }}
                      className="w-20 h-7 px-2 rounded-md border border-border bg-surface text-right font-mono text-xs"
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Summary & Action Buttons */}
      <div className="shrink-0 border-t border-border pt-3 mt-2 space-y-2.5">
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between text-text-secondary">
            <span>Subtotal ({items.reduce((s, i) => s + i.qty, 0)} items)</span>
            <span className="font-mono font-medium text-text-primary">₹{totals.subtotal.toFixed(2)}</span>
          </div>

          <div className="flex items-center justify-between gap-2 text-text-secondary">
            <div className="flex items-center gap-1.5">
              <span>Bill Discount (F6)</span>
              <div className="inline-flex rounded-md border border-border bg-surface overflow-hidden">
                <button
                  type="button"
                  onClick={() => onBillDiscountChange('PERCENT', billDiscountValue)}
                  aria-label="Percentage discount"
                  className={`px-2 py-0.5 text-[11px] font-semibold ${
                    billDiscountType === 'PERCENT' ? 'bg-accent text-white' : 'text-text-secondary'
                  }`}
                >
                  <Percent className="w-3 h-3 inline" />
                </button>
                <button
                  type="button"
                  onClick={() => onBillDiscountChange('FLAT', billDiscountValue)}
                  aria-label="Flat amount discount"
                  className={`px-2 py-0.5 text-[11px] font-semibold ${
                    billDiscountType === 'FLAT' ? 'bg-accent text-white' : 'text-text-secondary'
                  }`}
                >
                  ₹
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={billDiscountInputRef}
                type="number"
                min="0"
                max={billDiscountType === 'PERCENT' ? 100 : Math.max(0, totals.subtotal - totals.itemDiscountTotal)}
                step="0.01"
                value={billDiscountValue || ''}
                placeholder="0"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const maxBillDisc =
                    billDiscountType === 'PERCENT'
                      ? 100
                      : Math.max(0, totals.subtotal - totals.itemDiscountTotal);
                  const val = Math.min(maxBillDisc, Math.max(0, Number(e.target.value) || 0));
                  onBillDiscountChange(billDiscountType, val);
                }}
                aria-label="Bill discount value"
                className="w-20 h-8 px-2 rounded-lg border border-border bg-surface text-right font-mono text-xs text-text-primary focus:outline-none focus:border-accent"
              />
              <span className="font-mono text-success w-16 text-right">
                -₹{totals.discountTotal.toFixed(2)}
              </span>
            </div>
          </div>

          <div>
            <button
              type="button"
              aria-expanded={gstExpanded}
              onClick={() => setGstExpanded((v) => !v)}
              className="w-full flex items-center justify-between text-text-secondary hover:text-text-primary py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors"
            >
              <span className="inline-flex items-center gap-1">
                <span>GST</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-text-tertiary transition-transform duration-200 ${
                    gstExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
              <span className="font-mono text-text-primary tabular-nums">
                ₹{totals.taxTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </button>

            {gstExpanded && (
              <div className="mt-1 ml-1 pl-2.5 border-l-2 border-border/60 space-y-1 text-[11px] text-text-secondary">
                {totals.isInterState ? (
                  <div className="flex justify-between items-center">
                    <span>IGST</span>
                    <span className="font-mono text-text-primary tabular-nums">
                      ₹{totals.igstTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-center">
                      <span>CGST</span>
                      <span className="font-mono text-text-primary tabular-nums">
                        ₹{totals.cgstTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>SGST</span>
                      <span className="font-mono text-text-primary tabular-nums">
                        ₹{totals.sgstTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </>
                )}

                {totals.gstSlabs.length > 0 && (
                  <div className="border-t border-border/50 pt-1 mt-1 space-y-0.5">
                    {totals.gstSlabs.map((slab) => (
                      <div key={slab.rate} className="flex justify-between items-center text-text-tertiary">
                        <span>
                          {slab.rate}% on ₹
                          {slab.taxableValue.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <span className="font-mono text-text-secondary tabular-nums">
                          ₹{slab.taxAmount.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="flex justify-between text-text-secondary">
            <span>Round Off</span>
            <span className="font-mono text-text-primary">
              {totals.roundOff >= 0 ? `+₹${totals.roundOff.toFixed(2)}` : `-₹${Math.abs(totals.roundOff).toFixed(2)}`}
            </span>
          </div>
        </div>

        <div className="flex items-baseline justify-between py-2 px-3 rounded-xl bg-surface-secondary border border-border">
          <span className="text-sm font-bold uppercase tracking-wide text-text-secondary">Grand Total</span>
          <span className="text-3xl font-extrabold font-mono text-text-primary">
            ₹{totals.grandTotal.toFixed(2)}
          </span>
        </div>

        {confirmClear ? (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-danger/10 border border-danger/30">
            <span className="text-xs font-semibold text-danger">Clear entire bill?</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] px-3 rounded-lg border border-border bg-surface text-xs font-semibold text-text-primary"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearBill();
                  setConfirmClear(false);
                }}
                className="min-h-[40px] px-3 rounded-lg bg-danger text-white text-xs font-semibold"
              >
                Confirm Clear
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              disabled={items.length === 0 || !canHold}
              onClick={onHoldBill}
              className="col-span-1 min-h-[48px] px-2 rounded-xl border border-border bg-surface hover:bg-surface-secondary disabled:opacity-40 text-xs font-semibold text-text-primary flex flex-col items-center justify-center gap-0.5 transition-colors"
            >
              <PauseCircle className="w-4 h-4 text-warning" />
              <span>Hold (F8)</span>
            </button>
            <button
              type="button"
              disabled={items.length === 0 || !canCheckout}
              onClick={() => setConfirmClear(true)}
              className="col-span-1 min-h-[48px] px-2 rounded-xl border border-border bg-surface hover:bg-danger/10 disabled:opacity-40 text-xs font-semibold text-danger flex flex-col items-center justify-center gap-0.5 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              disabled={items.length === 0}
              onClick={onOpenPayment}
              className="col-span-2 min-h-[48px] px-4 rounded-xl bg-success hover:opacity-95 disabled:opacity-40 text-white text-base font-bold flex items-center justify-center gap-2 shadow-card transition-all active:scale-[0.98]"
            >
              <span>Pay (F9)</span>
              <span className="font-mono">₹{totals.grandTotal}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
