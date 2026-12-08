'use client';

import React, { useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PurchaseCalculationSummary } from '../invoice/SummaryCard';

interface PoSummaryCardProps {
  calculation: PurchaseCalculationSummary | null;
  subtotalAmount: number;
  discountAmount: number;
  charges?: Array<{ name: string; amount: string }>;
  submitting: boolean;
  onCreatePrimary: () => void;
  onSaveDraft: () => void;
  onCancel: () => void;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function numberToIndianWords(num: number): string {
  const whole = Math.floor(Math.max(0, num));
  if (whole === 0) return 'Zero Rupees Only';
  const parts: string[] = [];
  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const hundred = Math.floor((whole % 1000) / 100);
  const rem = whole % 100;
  if (crore) parts.push(`${twoDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rem) parts.push(twoDigitsToWords(rem));
  const paise = Math.round((num - whole) * 100);
  const rupeesPart = `${parts.join(' ')} Rupee${whole === 1 ? '' : 's'}`;
  return paise > 0
    ? `${rupeesPart} and ${twoDigitsToWords(paise)} Paise Only`
    : `${rupeesPart} Only`;
}

export function PoSummaryCard({
  calculation,
  subtotalAmount,
  discountAmount,
  charges = [],
  submitting,
  onCreatePrimary,
  onSaveDraft,
  onCancel,
}: PoSummaryCardProps) {
  const [gstExpanded, setGstExpanded] = useState(false);
  const [chargesExpanded, setChargesExpanded] = useState(false);

  const totalTax = calculation
    ? calculation.taxRegime === 'VAT'
      ? Number(calculation.vatAmount || 0)
      : Number(calculation.cgstAmount || 0) +
        Number(calculation.sgstAmount || 0) +
        Number(calculation.igstAmount || 0)
    : 0;
  const extraCharges = Number(calculation?.additionalCharges || 0);
  const roundOff = Number(calculation?.roundOff || 0);
  const grandTotal = Number(calculation?.grandTotal || 0);

  const fmt = (n: number) =>
    `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <aside className="rounded-xl border border-border bg-surface p-6 shadow-card">
      <h2 className="font-heading text-lg font-semibold text-text-primary">Summary</h2>
      <div className="my-3 border-t border-border" />

      <div className="text-sm" data-summary-rows>
        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="subtotal">
          <span className="text-text-secondary">Subtotal (before tax)</span>
          <span
            className={`font-sans tabular-nums font-medium ${
              subtotalAmount === 0 ? 'text-text-tertiary' : 'text-text-primary'
            }`}
          >
            {fmt(subtotalAmount)}
          </span>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="discount">
          <span className="text-text-secondary">Discount</span>
          <span
            className={`font-sans tabular-nums font-medium ${
              discountAmount > 0 ? 'text-success' : 'text-text-tertiary'
            }`}
          >
            {discountAmount > 0 ? `- ${fmt(discountAmount)}` : fmt(0)}
          </span>
        </div>

        <div>
          <button
            type="button"
            aria-expanded={gstExpanded}
            data-summary-row="gst"
            onClick={() => setGstExpanded((v) => !v)}
            className="h-[40px] w-full flex items-center justify-between text-left group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="inline-flex items-center gap-1.5 text-text-secondary group-hover:text-text-primary">
              <span>{calculation?.taxRegime || 'GST'}</span>
              <span
                title="Goods and Services Tax calculated on your items"
                className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0"
              >
                <Info className="w-3.5 h-3.5 text-text-tertiary" />
              </span>
              <span className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0">
                <ChevronDown
                  className={`w-3.5 h-3.5 text-text-tertiary transition-transform duration-200 ${
                    gstExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </span>
            <span
              className={`font-sans tabular-nums font-medium ${
                totalTax === 0 ? 'text-text-tertiary' : 'text-text-primary'
              }`}
            >
              {fmt(totalTax)}
            </span>
          </button>

          <div
            className={
              gstExpanded
                ? 'pl-4 text-[13px] text-text-secondary'
                : 'hidden'
            }
          >
            {calculation ? (
              <>
                {calculation.taxRegime === 'VAT' ? (
                  <div className="h-[32px] flex items-center justify-between">
                    <span>VAT</span>
                    <span className="font-sans tabular-nums">{fmt(Number(calculation.vatAmount || 0))}</span>
                  </div>
                ) : calculation.isInterstate ? (
                  <div className="h-[32px] flex items-center justify-between">
                    <span>IGST</span>
                    <span className="font-sans tabular-nums">{fmt(Number(calculation.igstAmount || 0))}</span>
                  </div>
                ) : (
                  <>
                    <div className="h-[32px] flex items-center justify-between">
                      <span>CGST</span>
                      <span className="font-sans tabular-nums">{fmt(Number(calculation.cgstAmount || 0))}</span>
                    </div>
                    <div className="h-[32px] flex items-center justify-between">
                      <span>SGST</span>
                      <span className="font-sans tabular-nums">{fmt(Number(calculation.sgstAmount || 0))}</span>
                    </div>
                  </>
                )}
                {calculation.taxSummary.map((t, i) => (
                  <div key={`${t.rate}-${i}`} className="h-[32px] flex items-center justify-between text-text-tertiary">
                    <span>{t.rate}% on ₹{Number(t.taxable || 0).toLocaleString('en-IN')}</span>
                    <span className="font-sans tabular-nums">₹{Number(t.tax || 0).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </>
            ) : (
              <div className="h-[32px] flex items-center text-text-tertiary">No tax applied</div>
            )}
          </div>
        </div>

        <div>
          <button
            type="button"
            aria-expanded={chargesExpanded}
            data-summary-row="charges"
            onClick={() => setChargesExpanded((v) => !v)}
            className="h-[40px] w-full flex items-center justify-between text-left group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="inline-flex items-center gap-1.5 text-text-secondary group-hover:text-text-primary">
              <span>Extra Charges</span>
              <span className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0">
                <ChevronDown
                  className={`w-3.5 h-3.5 text-text-tertiary transition-transform duration-200 ${
                    chargesExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </span>
            <span
              className={`font-sans tabular-nums font-medium ${
                extraCharges === 0 ? 'text-text-tertiary' : 'text-text-primary'
              }`}
            >
              {fmt(extraCharges)}
            </span>
          </button>

          <div
            className={
              chargesExpanded
                ? 'pl-4 text-[13px] text-text-secondary'
                : 'hidden'
            }
          >
            {charges.filter((c) => Number(c.amount || 0) > 0 || c.name).length === 0 ? (
              <div className="h-[32px] flex items-center text-text-tertiary">No extra charges added</div>
            ) : (
              charges.map((ch, idx) => (
                <div key={`${ch.name}-${idx}`} className="h-[32px] flex items-center justify-between gap-2">
                  <span className="truncate">{ch.name || 'Extra Charge'}</span>
                  <span className="font-sans tabular-nums shrink-0">
                    {fmt(Number(ch.amount || 0))}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="h-[40px] flex items-center justify-between gap-3" data-summary-row="rounding">
          <span className="inline-flex items-center gap-1.5 text-text-secondary">
            <span>Rounding</span>
            <span
              title="Automatically rounds the final order total to the nearest whole rupee"
              className="h-5 w-5 p-0 inline-flex items-center justify-center shrink-0"
            >
              <Info className="w-3.5 h-3.5 text-text-tertiary" />
            </span>
          </span>
          <span
            className={`font-sans tabular-nums font-medium ${
              roundOff === 0 ? 'text-text-tertiary' : 'text-text-primary'
            }`}
          >
            {roundOff < 0 ? `- ${fmt(Math.abs(roundOff))}` : fmt(roundOff)}
          </span>
        </div>
      </div>

      <div className="my-3 border-t border-border" />

      <div className="flex items-baseline justify-between gap-3">
        <span className="font-heading text-base font-semibold text-text-primary">Total</span>
        <span className="font-heading text-3xl font-bold tabular-nums text-text-primary">
          {fmt(grandTotal)}
        </span>
      </div>

      <p className="mt-2 text-xs text-text-tertiary leading-relaxed">
        <span className="font-medium text-text-secondary">Amount in words: </span>
        {numberToIndianWords(grandTotal)}
      </p>

      <div className="mt-4 space-y-2.5">
        <Button
          type="button"
          variant="primary"
          size="lg"
          loading={submitting}
          onClick={onCreatePrimary}
          className="w-full min-h-[44px]"
        >
          Create Purchase Order
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="md"
          disabled={submitting}
          onClick={onSaveDraft}
          className="w-full min-h-[44px]"
        >
          Save as Draft
        </Button>

        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="w-full min-h-[40px] text-sm font-medium text-text-secondary hover:text-text-primary transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Cancel
        </button>
      </div>
    </aside>
  );
}
