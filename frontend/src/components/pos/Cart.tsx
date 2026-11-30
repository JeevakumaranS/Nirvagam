'use client';

import React, { useState } from 'react';
import { Minus, PauseCircle, Percent, Plus, ShoppingCart, Tag, Trash2 } from 'lucide-react';
import { CartTotals, computeLineDiscount, computeLineNet } from '@/services/pos/calculations';
import { PosCartItem, PosDiscountType } from '@/services/pos/types';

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
}: CartProps) {
  const [editingDiscountIdx, setEditingDiscountIdx] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div
      ref={cartContainerRef}
      tabIndex={-1}
      aria-label="Current bill cart"
      className="flex flex-col flex-1 min-h-0 focus:outline-none focus:ring-2 focus:ring-accent/30 rounded-lg"
    >
      {/* Cart Items List */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/60 pr-1">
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
            const lineDisc = computeLineDiscount(item);
            const lineNet = computeLineNet(item);
            const showDiscEditor = editingDiscountIdx === idx || item.discountValue > 0;

            return (
              <div
                key={item.productId}
                onClick={() => onSelectIndex(idx)}
                className={`p-2.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-accent/10 border-l-4 border-l-accent'
                    : isRecentlyAdded
                    ? 'bg-success/10'
                    : 'hover:bg-surface-secondary/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-text-primary leading-snug truncate">
                      {item.name}
                    </div>
                    <div className="text-xs font-mono text-text-tertiary mt-0.5">
                      ₹{item.price} / {item.unit} • GST {item.taxRate}%
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-bold font-mono text-text-primary">
                      ₹{lineNet.toFixed(2)}
                    </div>
                    {lineDisc > 0 && (
                      <div className="text-[11px] font-mono text-success">
                        -₹{lineDisc.toFixed(2)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 mt-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateQty(idx, item.qty - 1);
                      }}
                      aria-label={`Decrease quantity for ${item.name}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-border bg-surface hover:bg-surface-secondary flex items-center justify-center text-text-primary active:scale-95"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min="1"
                      max="9999"
                      step="1"
                      value={item.qty}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.select();
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') return;
                        const val = Math.floor(Number(raw));
                        if (!Number.isNaN(val)) {
                          onUpdateQty(idx, Math.min(9999, Math.max(1, val)));
                        }
                      }}
                      aria-label={`Quantity for ${item.name}`}
                      className="w-14 min-h-[44px] px-1 text-center font-mono text-sm font-bold rounded-xl border border-border bg-surface text-text-primary focus:outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateQty(idx, item.qty + 1);
                      }}
                      aria-label={`Increase quantity for ${item.name}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-border bg-surface hover:bg-surface-secondary flex items-center justify-center text-text-primary active:scale-95"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingDiscountIdx(editingDiscountIdx === idx ? null : idx);
                      }}
                      aria-label={`Discount for ${item.name}`}
                      className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1 ${
                        item.discountValue > 0
                          ? 'border-success/40 bg-success/10 text-success'
                          : 'border-border bg-surface text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Disc</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveItem(idx);
                      }}
                      aria-label={`Remove ${item.name}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-border bg-surface hover:bg-danger/10 text-danger flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {showDiscEditor && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2 pt-2 border-t border-border/50 flex items-center gap-2"
                  >
                    <span className="text-[11px] font-medium text-text-secondary">Item Disc:</span>
                    <div className="inline-flex rounded-lg border border-border bg-surface overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onUpdateItemDiscount(idx, 'PERCENT', item.discountValue)}
                        className={`px-2 py-1 text-xs font-semibold ${
                          item.discountType === 'PERCENT' ? 'bg-accent text-white' : 'text-text-secondary'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateItemDiscount(idx, 'FLAT', item.discountValue)}
                        className={`px-2 py-1 text-xs font-semibold ${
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
                      className="w-20 h-8 px-2 rounded-lg border border-border bg-surface text-right font-mono text-xs"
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

          <div className="flex justify-between text-text-secondary">
            <span>Tax (GST)</span>
            <span className="font-mono text-text-primary">₹{totals.taxTotal.toFixed(2)}</span>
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
              disabled={items.length === 0}
              onClick={onHoldBill}
              className="col-span-1 min-h-[48px] px-2 rounded-xl border border-border bg-surface hover:bg-surface-secondary disabled:opacity-40 text-xs font-semibold text-text-primary flex flex-col items-center justify-center gap-0.5 transition-colors"
            >
              <PauseCircle className="w-4 h-4 text-warning" />
              <span>Hold (F8)</span>
            </button>
            <button
              type="button"
              disabled={items.length === 0}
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
