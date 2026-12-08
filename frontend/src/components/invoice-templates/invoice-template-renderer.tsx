'use client';

import React from 'react';

export const INVOICE_TEMPLATE_OPTIONS = [
  {
    id: 'MODERN_CLASSIC',
    name: 'Modern Classic',
    description: 'Balanced navy headings and crisp blue accents.',
  },
  {
    id: 'ELEGANT_BLUE',
    name: 'Elegant Blue',
    description: 'Refined blue stationery with a polished finish.',
  },
  {
    id: 'MINIMAL_GREY',
    name: 'Minimal Grey',
    description: 'A restrained monochrome layout with clear spacing.',
  },
  {
    id: 'PROFESSIONAL_DARK',
    name: 'Professional Dark',
    description: 'Confident charcoal headers with high-contrast detail.',
  },
  {
    id: 'CORPORATE_CLEAN',
    name: 'Corporate Clean',
    description: 'A clean teal-accented design for business documents.',
  },
] as const;

export type BuiltInInvoiceTemplateId = (typeof INVOICE_TEMPLATE_OPTIONS)[number]['id'];
export type CustomInvoiceTemplateId = `CUSTOM:${string}`;
export type InvoiceTemplateId = BuiltInInvoiceTemplateId | CustomInvoiceTemplateId;
export const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplateId = 'MODERN_CLASSIC';

export function isInvoiceTemplateId(value: unknown): value is InvoiceTemplateId {
  return (
    typeof value === 'string' &&
    (INVOICE_TEMPLATE_OPTIONS.some((template) => template.id === value) ||
      /^CUSTOM:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))
  );
}

export function isCustomInvoiceTemplateId(value: string): value is CustomInvoiceTemplateId {
  return /^CUSTOM:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

interface TemplateProps {
  children: React.ReactNode;
}

function TemplateSurface({
  templateId,
  customCss,
  children,
}: TemplateProps & { templateId: InvoiceTemplateId; customCss?: string }) {
  const isCustomTemplate = isCustomInvoiceTemplateId(templateId);
  return (
    <div className="invoice-template-surface" data-invoice-template={templateId}>
      {isCustomTemplate && customCss && <style>{customCss}</style>}
      {children}
    </div>
  );
}

export function ModernClassicTemplate({ children }: TemplateProps) {
  return <TemplateSurface templateId="MODERN_CLASSIC">{children}</TemplateSurface>;
}

export function ElegantBlueTemplate({ children }: TemplateProps) {
  return <TemplateSurface templateId="ELEGANT_BLUE">{children}</TemplateSurface>;
}

export function MinimalGreyTemplate({ children }: TemplateProps) {
  return <TemplateSurface templateId="MINIMAL_GREY">{children}</TemplateSurface>;
}

export function ProfessionalDarkTemplate({ children }: TemplateProps) {
  return <TemplateSurface templateId="PROFESSIONAL_DARK">{children}</TemplateSurface>;
}

export function CorporateCleanTemplate({ children }: TemplateProps) {
  return <TemplateSurface templateId="CORPORATE_CLEAN">{children}</TemplateSurface>;
}

const TEMPLATE_COMPONENTS: Record<BuiltInInvoiceTemplateId, React.ComponentType<TemplateProps>> = {
  MODERN_CLASSIC: ModernClassicTemplate,
  ELEGANT_BLUE: ElegantBlueTemplate,
  MINIMAL_GREY: MinimalGreyTemplate,
  PROFESSIONAL_DARK: ProfessionalDarkTemplate,
  CORPORATE_CLEAN: CorporateCleanTemplate,
};

export function InvoiceTemplateFrame({
  templateId,
  customCss,
  children,
}: TemplateProps & { templateId: InvoiceTemplateId; customCss?: string }) {
  if (isCustomInvoiceTemplateId(templateId)) {
    return (
      <TemplateSurface templateId={templateId} customCss={customCss}>
        {children}
      </TemplateSurface>
    );
  }

  const Template = TEMPLATE_COMPONENTS[templateId];
  return <Template>{children}</Template>;
}

export function InvoiceTemplatePrintRoot({
  templateId,
  customCss,
  children,
}: TemplateProps & { templateId: InvoiceTemplateId | null; customCss?: string }) {
  if (!templateId) return <>{children}</>;

  return (
    <div className="invoice-document-print-root">
      <InvoiceTemplateFrame templateId={templateId} customCss={customCss}>
        {children}
      </InvoiceTemplateFrame>
    </div>
  );
}

export function InvoiceTemplateSample({ compact = false }: { compact?: boolean }) {
  return (
    <section
      className={`invoice-template-document-page invoice-template-sample ${
        compact
          ? 'p-3 text-[8px] min-h-[220px]'
          : 'mx-auto w-full max-w-[190mm] min-h-[260mm] p-6 sm:p-10 text-[11px]'
      }`}
    >
      <header className="flex items-start justify-between gap-3 border-b-2 border-slate-800 pb-3">
        <div className="min-w-0">
          <div className="invoice-template-accent-label text-[9px] font-bold uppercase tracking-[0.16em]">
            NIRVAGAM ERP
          </div>
          <h2 className={`font-bold text-slate-900 ${compact ? 'text-sm' : 'text-xl'}`}>
            Meridian Office Supply
          </h2>
          <p className="mt-1 text-slate-500">
            42 Cathedral Road, Chennai, Tamil Nadu 600086
          </p>
          {!compact && (
            <p className="mt-1 text-slate-500">GSTIN: 33AABCM1234F1Z5 · accounts@meridian.example</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <div className="invoice-template-title font-bold tracking-wider">TAX INVOICE</div>
          <div className="mt-1 font-mono font-semibold">INV-2026-1208</div>
          <div className="mt-0.5 text-slate-500">08 Dec 2026</div>
        </div>
      </header>

      <div className={`invoice-template-card mt-4 grid grid-cols-2 gap-3 rounded-md border p-3 ${compact ? 'mt-2 p-2' : ''}`}>
        <div>
          <div className="invoice-template-accent-label text-[9px] font-bold uppercase">Bill To</div>
          <div className="mt-1 font-semibold">Northstar Retail Pvt Ltd</div>
          <div className="text-slate-500">Coimbatore, Tamil Nadu</div>
          {!compact && <div className="mt-1 text-slate-500">GSTIN: 33AABCN5678G1Z2</div>}
        </div>
        <div className="text-right">
          <div className="invoice-template-accent-label text-[9px] font-bold uppercase">Invoice Details</div>
          <div className="mt-1">Due: 07 Jan 2027</div>
          <div className="text-slate-500">Place of Supply: Tamil Nadu</div>
        </div>
      </div>

      <table className={`invoice-template-table mt-4 w-full table-fixed border-collapse ${compact ? 'mt-2' : ''}`}>
        <thead>
          <tr>
            <th className="p-2 text-left">Item</th>
            <th className="p-2 text-right">Qty</th>
            <th className="p-2 text-right">Rate</th>
            <th className="p-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-b border-slate-200 p-2">A4 Copier Paper — 75 GSM</td>
            <td className="border-b border-slate-200 p-2 text-right">20 Reams</td>
            <td className="border-b border-slate-200 p-2 text-right">₹ 285.00</td>
            <td className="border-b border-slate-200 p-2 text-right">₹ 5,700.00</td>
          </tr>
          <tr>
            <td className="border-b border-slate-200 p-2">Blue Ballpoint Pen — Pack of 10</td>
            <td className="border-b border-slate-200 p-2 text-right">5 Pack</td>
            <td className="border-b border-slate-200 p-2 text-right">₹ 120.00</td>
            <td className="border-b border-slate-200 p-2 text-right">₹ 600.00</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-4 flex justify-end">
        <div className="invoice-template-card w-full max-w-[240px] rounded-md border p-3">
          <div className="flex justify-between text-slate-500"><span>Taxable Amount</span><span>₹ 6,300.00</span></div>
          {!compact && <div className="mt-1 flex justify-between text-slate-500"><span>CGST + SGST</span><span>₹ 567.00</span></div>}
          <div className="invoice-template-total mt-2 flex justify-between border-t-2 pt-2 font-bold">
            <span>Grand Total (INR)</span><span>₹ 6,867.00</span>
          </div>
        </div>
      </div>

      {!compact && (
        <footer className="mt-8 flex justify-between border-t border-slate-200 pt-4 text-slate-500">
          <span>Thank you for your business.</span>
          <span className="text-right font-semibold text-slate-700">Authorised Signatory</span>
        </footer>
      )}
    </section>
  );
}
