'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface TaxSummaryEntry {
  rate: number;
  taxable: string;
  tax: string;
}

export interface PurchaseCalculationSummary {
  subtotal?: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  vatAmount: string;
  isInterstate: boolean;
  taxRegime: string;
  taxSummary: TaxSummaryEntry[];
  additionalCharges: string;
  roundOff: string;
  grandTotal: string;
}

interface SummaryCardProps {
  calculation: PurchaseCalculationSummary | null;
  subtotalAmount: number;
  discountAmount: number;
  submitting: boolean;
  isLinkedInvoice: boolean;
  onSavePrimary: () => void;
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

export function SummaryCard({
  calculation,
  subtotalAmount,
  discountAmount,
  submitting,
  isLinkedInvoice,
  onSavePrimary,
  onSaveDraft,
  onCancel,
}: SummaryCardProps) {
  const [gstExpanded, setGstExpanded] = useState(false);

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
    <aside className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <h2 className="text-base font-semibold text-text-primary">Summary</h2>
      </div>

      <div className="space-y-2.5 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">Subtotal</span>
          <span className="font-mono tabular-nums text-text-primary">{fmt(subtotalAmount)}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-text-secondary">Discount</span>
          <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {discountAmount > 0 ? `- ${fmt(discountAmount)}` : fmt(0)}
          </span>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setGstExpanded((v) => !v)}
            className="flex w-full min-h-[40px] items-center justify-between text-left group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="inline-flex items-center gap-1.5 text-text-secondary group-hover:text-text-primary">
              <span>{calculation?.taxRegime || 'GST'}</span>
              <span title="Goods and Services Tax calculated on your items">
                <Info className="w-3.5 h-3.5 text-text-tertiary" />
              </span>
              {gstExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-text-tertiary" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-text-tertiary" />
              )}
            </span>
            <span className="font-mono tabular-nums text-text-primary">{fmt(totalTax)}</span>
          </button>

          {gstExpanded && calculation && (
            <div className="rounded-lg bg-surface-secondary/60 px-3 py-2 text-xs space-y-1 text-text-secondary">
              {calculation.taxRegime === 'VAT' ? (
                <div className="flex justify-between">
                  <span>VAT</span>
                  <span className="font-mono tabular-nums">{fmt(Number(calculation.vatAmount || 0))}</span>
                </div>
              ) : calculation.isInterstate ? (
                <div className="flex justify-between">
                  <span>IGST</span>
                  <span className="font-mono tabular-nums">{fmt(Number(calculation.igstAmount || 0))}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span>CGST</span>
                    <span className="font-mono tabular-nums">{fmt(Number(calculation.cgstAmount || 0))}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST</span>
                    <span className="font-mono tabular-nums">{fmt(Number(calculation.sgstAmount || 0))}</span>
                  </div>
                </>
              )}
              {calculation.taxSummary.map((t, i) => (
                <div key={`${t.rate}-${i}`} className="flex justify-between text-[11px] text-text-tertiary pt-0.5">
                  <span>{t.rate}% on ₹{t.taxable}</span>
                  <span className="font-mono tabular-nums">₹{t.tax}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-text-secondary">Extra Charges</span>
          <span className="font-mono tabular-nums text-text-primary">{fmt(extraCharges)}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-text-secondary">
            <span>Round Off</span>
            <span title="Automatically rounds the final bill to the nearest whole rupee">
              <Info className="w-3.5 h-3.5 text-text-tertiary" />
            </span>
          </span>
          <span className="font-mono tabular-nums text-text-primary">
            {roundOff < 0 ? `- ${fmt(Math.abs(roundOff))}` : fmt(roundOff)}
          </span>
        </div>

        <div className="border-t border-border pt-3 flex items-baseline justify-between">
          <span className="text-base font-semibold text-text-primary">Total Payable</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-text-primary">
            {fmt(grandTotal)}
          </span>
        </div>

        <p className="text-xs text-text-tertiary leading-relaxed">
          <span className="font-medium text-text-secondary">Amount in words: </span>
          {numberToIndianWords(grandTotal)}
        </p>
      </div>

      <div className="space-y-2 pt-2">
        <Button
          type="button"
          variant="primary"
          loading={submitting}
          onClick={onSavePrimary}
          className="w-full h-11 text-sm font-semibold rounded-lg"
        >
          {isLinkedInvoice ? 'Generate Invoice' : 'Save Purchase Invoice'}
        </Button>

        {!isLinkedInvoice && (
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={onSaveDraft}
            className="w-full h-10 text-sm rounded-lg"
          >
            Save as Draft
          </Button>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="w-full min-h-[40px] h-10 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors rounded-lg"
        >
          Cancel
        </button>
      </div>

      <div className="rounded-lg bg-surface-secondary/50 border border-border/60 p-3 text-xs text-text-secondary leading-relaxed">
        <p className="font-medium text-text-primary mb-0.5">What happens when I save?</p>
        <p>
          Stock will increase for these items and the amount will be added to your supplier&apos;s payable balance.
        </p>
      </div>
    </aside>
  );
}
