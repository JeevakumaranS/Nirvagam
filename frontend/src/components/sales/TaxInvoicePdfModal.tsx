'use client';

import React, { useEffect } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { amountInWordsINR } from '@/lib/indian-states';
import { AlertTriangle, Download, Printer, QrCode } from 'lucide-react';
import { InvoiceTemplatePrintRoot } from '@/components/invoice-templates/invoice-template-renderer';
import { useInvoiceTemplate } from '@/components/invoice-templates/use-invoice-template';
import { PosReceiptPrintView } from './PosReceiptPrintView';
import {
  computePrintDocumentData,
  DOCUMENT_NUMBER_LABELS,
  fmtINR,
  fmtPct,
  formatPrintDate,
  PrintSellerInfo,
} from './sales-print-utils';

interface TaxInvoicePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: any | null;
  seller?: PrintSellerInfo;
}

const SECTION_LABEL_CLS =
  'text-[9px] font-semibold uppercase tracking-[0.06em] text-slate-500';

const FRIENDLY_DOC_NAMES: Record<string, string> = {
  TAX_INVOICE: 'Tax Invoice',
  BILL_OF_SUPPLY: 'Bill of Supply',
  NON_GST: 'Non-GST Invoice',
  PROFORMA: 'Proforma Invoice',
  QUOTATION: 'Quotation',
  ESTIMATE: 'Estimate',
  SALES_ORDER: 'Sales Order',
  DELIVERY_CHALLAN: 'Delivery Challan',
  CREDIT_NOTE: 'Credit Note',
  DEBIT_NOTE: 'Debit Note',
  SALES_RETURN: 'Sales Return',
  RECURRING_INVOICE: 'Recurring Invoice',
  POS_RECEIPT: 'POS Receipt',
};

export function TaxInvoicePdfModal({
  isOpen,
  onClose,
  invoice,
  seller,
}: TaxInvoicePdfModalProps) {
  const isPosReceipt = invoice?.invoiceType === 'POS_RECEIPT';
  const {
    templateId,
    customTemplate,
    loading: templateLoading,
    error: templateError,
  } = useInvoiceTemplate(Boolean(isOpen && invoice && !isPosReceipt));

  const data = invoice ? computePrintDocumentData(invoice, seller) : null;
  const companyName =
    seller?.name || invoice?.branch?.name || 'Company';

  // Set meaningful PDF/print file title while preview is open
  useEffect(() => {
    if (!isOpen || !data) return;
    const prevTitle = document.title;
    const friendlyType =
      FRIENDLY_DOC_NAMES[data.invoiceType] || data.docTitle;
    document.title = `${friendlyType} ${data.displayDocNumber} - ${companyName}`;
    return () => {
      document.title = prevTitle;
    };
  }, [isOpen, data, companyName]);

  if (!invoice || !data) return null;

  const {
    config,
    isCreditNote,
    isDebitNote,
    adjustmentReason,
    originalInvoiceNumber,
    originalInvoiceDateFormatted,
    settledAmount,
    availableCreditBalance,
    docTitle,
    displayDocNumber,
    dueDateFormatted,
    invoiceDateFormatted,
    sellerStateCode,
    sellerStateName,
    posCode,
    posName,
    isInterState,
    sellerGstinDisplay,
    sellerPan,
    sellerAddress,
    displayBillingAddress,
    rawShippingAddress,
    showShipTo,
    itemRows,
    freightCharges,
    hasAnyChargeDiscount,
    groupedUnitQtySummary,
    taxSlabs,
    itemsSubtotalBeforeDiscount,
    chargesTaxableSum,
    grossTaxableValue,
    effectiveDiscount,
    discountPctLabel,
    totalTaxableValue,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    totalTax,
    grandTotal,
    roundOff,
    paidAmount,
    balanceDue,
    requestedAdvance,
    balanceAfterAdvance,
    validationWarnings,
  } = data;

  const deliveryMeta = (invoice.deliveryMetadata || {}) as Record<string, any>;
  const deliveryAck = deliveryMeta.acknowledgement as Record<string, any> | undefined;
  const hasIrn = Boolean(invoice.irn && invoice.irnStatus === 'GENERATED');
  const rateHeaderLabel = config.showTaxColumns ? 'Rate (excl.)' : 'Rate';

  // Total 190mm usable width across all table variants
  const renderItemsColgroup = () => {
    if (!config.showTaxColumns) {
      // 8 columns (no CGST/SGST/IGST)
      return (
        <colgroup>
          <col style={{ width: '8mm' }} />
          <col style={{ width: '64mm' }} />
          <col style={{ width: '18mm' }} />
          <col style={{ width: '18mm' }} />
          <col style={{ width: '22mm' }} />
          <col style={{ width: '16mm' }} />
          <col style={{ width: '22mm' }} />
          <col style={{ width: '22mm' }} />
        </colgroup>
      );
    }
    if (isInterState) {
      // 10 columns (IGST % + Amt)
      return (
        <colgroup>
          <col style={{ width: '6mm' }} />
          <col style={{ width: '44mm' }} />
          <col style={{ width: '15mm' }} />
          <col style={{ width: '15mm' }} />
          <col style={{ width: '20mm' }} />
          <col style={{ width: '14mm' }} />
          <col style={{ width: '22mm' }} />
          <col style={{ width: '11mm' }} />
          <col style={{ width: '19mm' }} />
          <col style={{ width: '24mm' }} />
        </colgroup>
      );
    }
    // 12 columns (CGST %/Amt + SGST %/Amt)
    return (
      <colgroup>
        <col style={{ width: '6mm' }} />
        <col style={{ width: '38mm' }} />
        <col style={{ width: '14mm' }} />
        <col style={{ width: '14mm' }} />
        <col style={{ width: '18mm' }} />
        <col style={{ width: '13mm' }} />
        <col style={{ width: '18mm' }} />
        <col style={{ width: '9mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '9mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '21mm' }} />
      </colgroup>
    );
  };

  // Extra Charges colgroup: exact same 190mm total & right-side tax/total column widths as Items table
  const renderChargesColgroup = () => {
    const qtyHidden = true; // Charges have no unit quantity
    const dropDisc = !hasAnyChargeDiscount;
    if (!config.showTaxColumns) {
      // Items non-tax: # (8) + Item (64) + HSN (18) + Qty (18) + Rate (22) + Disc (16) + Taxable (22) + Total (22)
      const chargeWidth = 8 + 64 + (qtyHidden ? 18 : 0);
      const amountWidth = 22 + (dropDisc ? 16 : 0);
      return (
        <colgroup>
          <col style={{ width: `${chargeWidth}mm` }} />
          <col style={{ width: '18mm' }} />
          <col style={{ width: `${amountWidth}mm` }} />
          {!dropDisc && <col style={{ width: '16mm' }} />}
          <col style={{ width: '22mm' }} />
          <col style={{ width: '22mm' }} />
        </colgroup>
      );
    }
    if (isInterState) {
      // Items IGST: # (6) + Item (44) + HSN (15) + Qty (15) + Rate (20) + Disc (14) + Taxable (22) + IGST% (11) + IGST Amt (19) + Total (24)
      const chargeWidth = 6 + 44 + (qtyHidden ? 15 : 0);
      const amountWidth = 20 + (dropDisc ? 14 : 0);
      return (
        <colgroup>
          <col style={{ width: `${chargeWidth}mm` }} />
          <col style={{ width: '15mm' }} />
          <col style={{ width: `${amountWidth}mm` }} />
          {!dropDisc && <col style={{ width: '14mm' }} />}
          <col style={{ width: '22mm' }} />
          <col style={{ width: '11mm' }} />
          <col style={{ width: '19mm' }} />
          <col style={{ width: '24mm' }} />
        </colgroup>
      );
    }
    // Items CGST+SGST: # (6) + Item (38) + HSN (14) + Qty (14) + Rate (18) + Disc (13) + Taxable (18) + C% (9) + CAmt (15) + S% (9) + SAmt (15) + Total (21)
    const chargeWidth = 6 + 38 + (qtyHidden ? 14 : 0);
    const amountWidth = 18 + (dropDisc ? 13 : 0);
    return (
      <colgroup>
        <col style={{ width: `${chargeWidth}mm` }} />
        <col style={{ width: '14mm' }} />
        <col style={{ width: `${amountWidth}mm` }} />
        {!dropDisc && <col style={{ width: '13mm' }} />}
        <col style={{ width: '18mm' }} />
        <col style={{ width: '9mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '9mm' }} />
        <col style={{ width: '15mm' }} />
        <col style={{ width: '21mm' }} />
      </colgroup>
    );
  };

  const handlePrint = async () => {
    try {
      if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
        await (document as any).fonts.ready;
      }
    } catch {
      // ignore font readiness errors
    }
    window.print();
  };

  const sellerPhone = seller?.phone || invoice.branch?.phone;
  const sellerEmail = seller?.email || invoice.branch?.email;
  const sellerWebsite = seller?.website;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${FRIENDLY_DOC_NAMES[data.invoiceType] || docTitle} — ${displayDocNumber}`}
      maxWidth={isPosReceipt ? 'md' : '5xl'}
      bodyClassName={
        isPosReceipt
          ? 'bg-slate-100/75 p-4 print:bg-white print:p-0'
          : 'bg-slate-100/75 p-4 sm:p-6 print:bg-white print:p-0'
      }
    >
      {isPosReceipt ? (
        <PosReceiptPrintView
          data={data}
          invoice={invoice}
          seller={seller}
          onPrint={handlePrint}
        />
      ) : templateLoading ? (
        <div className="py-16 text-center text-xs text-text-secondary bg-white rounded-lg border border-slate-200">
          Loading saved invoice template...
        </div>
      ) : templateError ? (
        <div
          role="alert"
          className="py-8 px-4 text-center text-sm text-danger bg-white rounded-lg border border-danger/30"
        >
          Could not load the saved invoice template: {templateError}
        </div>
      ) : (
        <InvoiceTemplatePrintRoot
          templateId={isPosReceipt ? null : templateId}
          customCss={customTemplate?.css}
        >
          <div className="space-y-3 font-sans">
            <div className="flex items-center justify-end gap-2 print:hidden">
              <Button
                size="sm"
                variant="secondary"
                onClick={handlePrint}
                icon={<Printer className="h-3.5 w-3.5" />}
              >
                Print
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={handlePrint}
                icon={<Download className="h-3.5 w-3.5" />}
              >
                Save as PDF
              </Button>
            </div>

            {validationWarnings.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 print:hidden"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>Document Data Warnings ({validationWarnings.length})</span>
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                  {validationWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div
              className={`rounded-xl border border-slate-200 bg-white p-5 text-slate-900 text-[11px] space-y-3.5 print:border-0 print:p-0 ${
                isPosReceipt ? '' : 'invoice-template-document-page'
              }`}
            >
              {/* A. Header: Left = Logo & Seller Info | Right = Large Document Title & Meta */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-3">
                <div className="min-w-0 flex-1 flex items-start gap-3">
                  {seller?.logoUrl && (
                    <img
                      src={seller.logoUrl}
                      alt={`${companyName} logo`}
                      className="h-12 w-12 shrink-0 rounded object-contain border border-slate-200 bg-white p-0.5"
                    />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[15px] font-bold tracking-tight text-slate-900 leading-snug">
                      {companyName}
                    </div>
                    {sellerAddress && (
                      <div className="text-[10.5px] text-slate-600 leading-snug">
                        {sellerAddress}
                      </div>
                    )}
                    {(sellerPhone || sellerEmail || sellerWebsite) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-600">
                        {sellerPhone && <span>Phone: {sellerPhone}</span>}
                        {sellerEmail && <span>Email: {sellerEmail}</span>}
                        {sellerWebsite && <span>Web: {sellerWebsite}</span>}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5 text-[10.5px] text-slate-700">
                      {sellerGstinDisplay && (
                        <span>
                          <span className={SECTION_LABEL_CLS}>GSTIN: </span>
                          <strong className="font-mono text-slate-900">
                            {sellerGstinDisplay}
                          </strong>
                        </span>
                      )}
                      {sellerPan && (
                        <span>
                          <span className={SECTION_LABEL_CLS}>PAN: </span>
                          <strong className="font-mono text-slate-900">
                            {sellerPan}
                          </strong>
                        </span>
                      )}
                      <span>
                        <span className={SECTION_LABEL_CLS}>State: </span>
                        <strong>
                          {sellerStateName} ({sellerStateCode})
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-start gap-3 text-right">
                  {hasIrn && (
                    <div className="flex flex-col items-center rounded border border-slate-300 bg-slate-50 p-1.5 text-[8.5px] text-slate-600">
                      <QrCode className="h-9 w-9 text-slate-800" />
                      <span className="mt-0.5 font-mono">IRN Verified</span>
                    </div>
                  )}
                  <div className="space-y-0.5 text-[10.5px]">
                    <div className="invoice-template-title text-[18px] font-extrabold uppercase tracking-tight text-slate-900 leading-none pb-1">
                      {docTitle}
                    </div>
                    <div>
                      <span className={SECTION_LABEL_CLS}>
                        {DOCUMENT_NUMBER_LABELS[data.invoiceType] || 'Document No.'}:{' '}
                      </span>
                      <strong className="font-mono text-slate-900">
                        {displayDocNumber}
                      </strong>
                    </div>
                    {(isCreditNote || isDebitNote) && originalInvoiceNumber && (
                      <div>
                        <span className={SECTION_LABEL_CLS}>Original Invoice: </span>
                        <strong className="font-mono text-slate-900">
                          {originalInvoiceNumber}
                        </strong>
                        {originalInvoiceDateFormatted && (
                          <span className="text-slate-600">
                            {' '}({originalInvoiceDateFormatted})
                          </span>
                        )}
                      </div>
                    )}
                    {(isCreditNote || isDebitNote) && adjustmentReason && (
                      <div>
                        <span className={SECTION_LABEL_CLS}>Reason: </span>
                        <span className="font-medium text-slate-900">
                          {adjustmentReason}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className={SECTION_LABEL_CLS}>Date: </span>
                      <span className="tabular-nums font-medium">
                        {invoiceDateFormatted}
                      </span>
                    </div>
                    {config.showDueDate && (
                      <div>
                        <span className={SECTION_LABEL_CLS}>
                          {config.dueDateLabel}:{' '}
                        </span>
                        <span className="tabular-nums font-medium">
                          {dueDateFormatted}
                        </span>
                      </div>
                    )}
                    {config.showReverseCharge && (
                      <div>
                        <span className={SECTION_LABEL_CLS}>Reverse Charge: </span>
                        <span className="font-medium">
                          {invoice.isRcm ? 'Yes' : 'No'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* B. Bill To / Ship To / Place of Supply */}
              <div
                className={`grid grid-cols-1 gap-3 border-b border-slate-300 pb-3 ${
                  showShipTo ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                }`}
              >
                <div className="space-y-0.5">
                  <div className={SECTION_LABEL_CLS}>
                    {config.isDeliveryChallan ? 'Customer / Consignee' : 'Bill To'}
                  </div>
                  <div className="text-[12px] font-bold text-slate-900">
                    {invoice.customer?.companyName || invoice.customer?.name || 'Customer'}
                  </div>
                  <div className="text-[10.5px] text-slate-600">
                    {config.isDeliveryChallan
                      ? deliveryMeta.deliveryAddress || displayBillingAddress || '—'
                      : displayBillingAddress || '—'}
                  </div>
                  {invoice.customer?.phone && (
                    <div className="text-[10.5px] text-slate-600">
                      Phone: {invoice.customer.phone}
                    </div>
                  )}
                  {!config.isBillOfSupply && (
                    <div className="pt-0.5 text-[10.5px]">
                      <span className={SECTION_LABEL_CLS}>GSTIN: </span>
                      <span className="font-mono font-semibold text-slate-800">
                        {invoice.customer?.gstin || 'Unregistered (B2C)'}
                      </span>
                    </div>
                  )}
                </div>

                {showShipTo && (
                  <div className="space-y-0.5">
                    <div className={SECTION_LABEL_CLS}>Ship To</div>
                    <div className="text-[12px] font-bold text-slate-900">
                      {invoice.customer?.companyName || invoice.customer?.name || 'Customer'}
                    </div>
                    <div className="text-[10.5px] text-slate-600">
                      {rawShippingAddress}
                    </div>
                  </div>
                )}

                {config.isDeliveryChallan ? (
                  <div className="space-y-0.5 text-[10.5px] text-slate-700">
                    <div className={SECTION_LABEL_CLS}>Transportation Details</div>
                    <div>
                      Reason: <strong>{deliveryMeta.reasonForTransportation || '—'}</strong>
                    </div>
                    <div>
                      Method: <strong>{deliveryMeta.deliveryMethod || '—'}</strong>
                    </div>
                    {deliveryMeta.transporterName && (
                      <div>Transporter: {deliveryMeta.transporterName}</div>
                    )}
                    {deliveryMeta.vehicleNumber && (
                      <div>
                        Vehicle: <span className="font-mono">{deliveryMeta.vehicleNumber}</span>
                      </div>
                    )}
                    {deliveryMeta.ewayBillNumber && (
                      <div>
                        E-Way Bill: <span className="font-mono">{deliveryMeta.ewayBillNumber}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-0.5 sm:text-right text-[10.5px]">
                    <div className={SECTION_LABEL_CLS}>Place of Supply</div>
                    <div className="font-semibold text-slate-900">
                      {posName} ({posCode})
                    </div>
                    {config.showTaxColumns && (
                      <div className="text-slate-600">
                        Supply Type:{' '}
                        <strong>
                          {isInterState
                            ? 'Inter-State (IGST)'
                            : 'Intra-State (CGST + SGST)'}
                        </strong>
                      </div>
                    )}
                    {config.isProforma && (
                      <div className="text-slate-600 italic">Not a tax invoice</div>
                    )}
                  </div>
                )}
              </div>

              {/* C. Items Table */}
              {config.isDeliveryChallan ? (
                <div className="invoice-table-scroll overflow-x-auto">
                  <table className="invoice-template-table w-full table-fixed border-collapse text-left text-[8pt]">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-700 text-[7.5pt]">
                        <th className="p-[2mm]">#</th>
                        <th className="p-[2mm]">Product</th>
                        <th className="p-[2mm] text-center">HSN</th>
                        <th className="p-[2mm] text-center whitespace-nowrap">Qty</th>
                        <th className="p-[2mm]">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {itemRows.map((row, idx) => (
                        <tr key={row.key}>
                          <td className="p-[2mm] tabular-nums">{idx + 1}</td>
                          <td className="invoice-item-cell p-[2mm] font-medium">{row.name}</td>
                          <td className="p-[2mm] text-center whitespace-nowrap">{row.hsn}</td>
                          <td className="p-[2mm] text-center tabular-nums whitespace-nowrap font-semibold">
                            {row.qty} {row.unit}
                          </td>
                          <td className="p-[2mm] text-slate-600">
                            {deliveryMeta.itemDescriptions?.[invoice.items?.[idx]?.variantId] || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="invoice-table-scroll overflow-x-auto">
                    <table className="invoice-template-table w-full table-fixed border-collapse border border-slate-300 text-left text-[8pt]">
                      {renderItemsColgroup()}
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-800 text-[7.5pt]">
                          <th rowSpan={config.showTaxColumns ? 2 : 1} className="border-r border-slate-200 p-[2mm] align-middle">
                            #
                          </th>
                          <th rowSpan={config.showTaxColumns ? 2 : 1} className="border-r border-slate-200 p-[2mm] align-middle">
                            Item
                          </th>
                          <th rowSpan={config.showTaxColumns ? 2 : 1} className="border-r border-slate-200 p-[2mm] text-center align-middle">
                            HSN
                          </th>
                          <th
                            rowSpan={config.showTaxColumns ? 2 : 1}
                            className="border-r border-slate-200 p-[2mm] text-center align-middle"
                          >
                            Qty
                          </th>
                          <th
                            rowSpan={config.showTaxColumns ? 2 : 1}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            {rateHeaderLabel}
                          </th>
                          <th
                            rowSpan={config.showTaxColumns ? 2 : 1}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            Disc
                          </th>
                          <th
                            rowSpan={config.showTaxColumns ? 2 : 1}
                            className="border-r border-slate-200 p-[2mm] text-right align-middle"
                          >
                            Taxable
                          </th>
                          {config.showTaxColumns &&
                            (isInterState ? (
                              <th
                                colSpan={2}
                                className="border-b border-r border-slate-200 px-[2mm] py-1 text-center"
                              >
                                IGST
                              </th>
                            ) : (
                              <>
                                <th
                                  colSpan={2}
                                  className="border-b border-r border-slate-200 px-[2mm] py-1 text-center"
                                >
                                  CGST
                                </th>
                                <th
                                  colSpan={2}
                                  className="border-b border-r border-slate-200 px-[2mm] py-1 text-center"
                                >
                                  SGST
                                </th>
                              </>
                            ))}
                          <th rowSpan={config.showTaxColumns ? 2 : 1} className="p-[2mm] text-right align-middle">
                            Total
                          </th>
                        </tr>
                        {config.showTaxColumns && (
                          <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-700 text-[7.5pt]">
                            {isInterState ? (
                              <>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  Amt
                                </th>
                              </>
                            ) : (
                              <>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  Amt
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 px-[1.5mm] py-1 text-right">
                                  Amt
                                </th>
                              </>
                            )}
                          </tr>
                        )}
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {itemRows.map((row, idx) => (
                          <tr key={row.key}>
                            <td className="border-r border-slate-200 p-[2mm] tabular-nums align-top">
                              {idx + 1}
                            </td>
                            <td className="invoice-item-cell border-r border-slate-200 p-[2mm] align-top">
                              <div className="line-clamp-2 font-medium text-slate-900 leading-tight">
                                {row.name}
                              </div>
                              {row.sku && (
                                <div className="mt-0.5 text-[7pt] text-slate-500">
                                  {row.sku}
                                </div>
                              )}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-center whitespace-nowrap align-top">
                              {row.hsn}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-center tabular-nums whitespace-nowrap align-top">
                              {row.qty} {row.unit}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              {fmtINR(row.baseRate)}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              <div>{fmtINR(row.disc)}</div>
                              {row.disc > 0 && row.discPct > 0 && (
                                <div className="text-[6.5pt] text-slate-500">
                                  ({fmtPct(row.discPct)})
                                </div>
                              )}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                              {fmtINR(row.taxable)}
                            </td>
                            {config.showTaxColumns &&
                              (isInterState ? (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtPct(row.igstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtINR(row.igst)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtPct(row.cgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtINR(row.cgst)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtPct(row.sgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap align-top">
                                    {fmtINR(row.sgst)}
                                  </td>
                                </>
                              ))}
                            <td className="p-[2mm] text-right tabular-nums whitespace-nowrap font-semibold text-slate-900 align-top">
                              {fmtINR(row.lineTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-500">
                    <span>
                      {config.showTaxColumns
                        ? `All rates are GST-exclusive. Taxable = Rate × Qty − Disc.${
                            effectiveDiscount > 0 && discountPctLabel
                              ? ` Bill discount of ${discountPctLabel} is allocated to items.`
                              : ''
                          }`
                        : `Taxable = Rate × Qty − Disc.${
                            effectiveDiscount > 0 && discountPctLabel
                              ? ` Bill discount of ${discountPctLabel} is allocated to items.`
                              : ''
                          }`}
                    </span>
                    <span className="tabular-nums font-medium text-slate-600">
                      Total Items: {itemRows.length}
                      {groupedUnitQtySummary ? ` (${groupedUnitQtySummary})` : ''}
                    </span>
                  </div>
                </div>
              )}

              {/* D. Extra Charges Table (aligned with Items table, dropping empty Qty & zero-Disc) */}
              {!config.isDeliveryChallan && freightCharges.length > 0 && (
                <div>
                  <div className={`mb-1 ${SECTION_LABEL_CLS}`}>Extra Charges</div>
                  <div className="invoice-table-scroll overflow-x-auto">
                    <table className="invoice-template-table w-full table-fixed border-collapse border border-slate-300 text-left text-[8pt]">
                      {renderChargesColgroup()}
                      <thead>
                        <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-800 text-[7.5pt]">
                          <th className="border-r border-slate-200 p-[2mm]">Charge</th>
                          <th className="border-r border-slate-200 p-[2mm] text-center">SAC</th>
                          <th className="border-r border-slate-200 p-[2mm] text-right">Amount</th>
                          {hasAnyChargeDiscount && (
                            <th className="border-r border-slate-200 p-[2mm] text-right">Disc</th>
                          )}
                          <th className="border-r border-slate-200 p-[2mm] text-right">Taxable</th>
                          {config.showTaxColumns &&
                            (isInterState ? (
                              <>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  IGST %
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  Amt
                                </th>
                              </>
                            ) : (
                              <>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  Amt
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  %
                                </th>
                                <th className="border-r border-slate-200 p-[2mm] text-right">
                                  Amt
                                </th>
                              </>
                            ))}
                          <th className="p-[2mm] text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {freightCharges.map((c) => (
                          <tr key={c.id}>
                            <td className="border-r border-slate-200 p-[2mm] font-medium text-slate-900 whitespace-nowrap">
                              {c.label}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-center whitespace-nowrap">
                              {c.sacCode}
                            </td>
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(Number(c.amount ?? c.taxableAmount))}
                            </td>
                            {hasAnyChargeDiscount && (
                              <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                {fmtINR(Number(c.discountAmount || 0))}
                              </td>
                            )}
                            <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                              {fmtINR(c.taxableAmount)}
                            </td>
                            {config.showTaxColumns &&
                              (isInterState ? (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtPct(c.igstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(c.igstAmount)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtPct(c.cgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(c.cgstAmount)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtPct(c.sgstRate)}
                                  </td>
                                  <td className="border-r border-slate-200 p-[2mm] text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(c.sgstAmount)}
                                  </td>
                                </>
                              ))}
                            <td className="p-[2mm] text-right tabular-nums whitespace-nowrap font-semibold text-slate-900">
                              {fmtINR(c.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Lower Section */}
              {config.isDeliveryChallan ? (
                <div className="invoice-no-break grid grid-cols-1 gap-4 border-t border-slate-300 pt-3 text-xs sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className={SECTION_LABEL_CLS}>Delivery Instructions</div>
                    <div className="text-slate-700">
                      {deliveryMeta.deliveryInstructions || invoice.notes || '—'}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className={SECTION_LABEL_CLS}>Delivery Acknowledgement</div>
                    {deliveryAck ? (
                      <>
                        <div>
                          Status:{' '}
                          <strong>
                            {String(deliveryAck.deliveryStatus).replace(/_/g, ' ')}
                          </strong>
                        </div>
                        <div>
                          Received By: <strong>{deliveryAck.receivedBy}</strong> (
                          {formatPrintDate(deliveryAck.receivedDate)})
                        </div>
                      </>
                    ) : (
                      <div className="text-slate-500">Pending Acknowledgement</div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="invoice-no-break grid grid-cols-1 gap-5 border-t border-slate-300 pt-3 sm:grid-cols-2">
                  {/* Left: Amount in Words, Tax Summary by Rate, Bank Details + UPI, Terms, Notes */}
                  <div className="space-y-3">
                    <div>
                      <div className={SECTION_LABEL_CLS}>Amount in Words</div>
                      <div className="mt-0.5 text-[10.5px] font-semibold text-slate-900">
                        {amountInWordsINR(Math.abs(grandTotal))}
                        {isCreditNote ? ' (Credit)' : ''}
                      </div>
                    </div>

                    {config.showTaxColumns && taxSlabs.length > 0 && (
                      <div className="invoice-no-break">
                        <div className={`mb-1 ${SECTION_LABEL_CLS}`}>
                          Tax Summary by Rate
                        </div>
                        <table className="w-full border-collapse border border-slate-300 text-left text-[8pt]">
                          <thead>
                            <tr className="border-b border-slate-300 bg-slate-100 font-semibold text-slate-700 text-[7.5pt]">
                              <th className="border-r border-slate-200 px-2 py-1">Rate</th>
                              <th className="border-r border-slate-200 px-2 py-1 text-right">
                                Taxable
                              </th>
                              {isInterState ? (
                                <th className="border-r border-slate-200 px-2 py-1 text-right">
                                  IGST
                                </th>
                              ) : (
                                <>
                                  <th className="border-r border-slate-200 px-2 py-1 text-right">
                                    CGST
                                  </th>
                                  <th className="border-r border-slate-200 px-2 py-1 text-right">
                                    SGST
                                  </th>
                                </>
                              )}
                              <th className="px-2 py-1 text-right">Total Tax</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {taxSlabs.map((slab) => (
                              <tr key={slab.gstRate}>
                                <td className="border-r border-slate-200 px-2 py-1 tabular-nums">
                                  {fmtPct(slab.gstRate)}
                                </td>
                                <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                  {fmtINR(slab.taxable)}
                                </td>
                                {isInterState ? (
                                  <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(slab.igst)}
                                  </td>
                                ) : (
                                  <>
                                    <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                      {fmtINR(slab.cgst)}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                      {fmtINR(slab.sgst)}
                                    </td>
                                  </>
                                )}
                                <td className="px-2 py-1 text-right tabular-nums whitespace-nowrap font-medium">
                                  {fmtINR(slab.totalTax)}
                                </td>
                              </tr>
                            ))}
                            <tr className="border-t border-slate-300 bg-slate-50 font-semibold">
                              <td className="border-r border-slate-200 px-2 py-1">Total</td>
                              <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                {fmtINR(totalTaxableValue)}
                              </td>
                              {isInterState ? (
                                <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                  {fmtINR(totalIgst)}
                                </td>
                              ) : (
                                <>
                                  <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(totalCgst)}
                                  </td>
                                  <td className="border-r border-slate-200 px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                    {fmtINR(totalSgst)}
                                  </td>
                                </>
                              )}
                              <td className="px-2 py-1 text-right tabular-nums whitespace-nowrap">
                                {fmtINR(totalTax)}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {config.showBankSection && seller?.bankDetails && (
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className={SECTION_LABEL_CLS}>Bank Details</div>
                          <div className="mt-0.5 text-[10px] text-slate-600 whitespace-pre-line">
                            {seller.bankDetails}
                          </div>
                        </div>
                        {seller.showUpiQr && seller.upiId && (
                          <div className="flex flex-col items-center rounded border border-slate-300 bg-slate-50 p-1.5 text-[8px] text-slate-600 shrink-0">
                            <QrCode className="h-10 w-10 text-slate-800" />
                            <span className="mt-0.5 font-mono">{seller.upiId}</span>
                          </div>
                        )}
                      </div>
                    )}
                    {invoice.terms && String(invoice.terms).trim() && (
                      <div>
                        <div className={SECTION_LABEL_CLS}>Terms &amp; Conditions</div>
                        <div className="mt-0.5 text-[10px] text-slate-600 whitespace-pre-line">
                          {invoice.terms}
                        </div>
                      </div>
                    )}
                    {invoice.notes && String(invoice.notes).trim() && (
                      <div>
                        <div className={SECTION_LABEL_CLS}>Notes</div>
                        <div className="mt-0.5 text-[10px] text-slate-600 whitespace-pre-line">
                          {invoice.notes}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right: Totals Panel */}
                  <div className="invoice-no-break space-y-1 text-[10.5px]">
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-600">
                        Items Subtotal (taxable, before discount)
                      </span>
                      <span className="tabular-nums font-medium whitespace-nowrap">
                        {fmtINR(itemsSubtotalBeforeDiscount)}
                      </span>
                    </div>
                    {chargesTaxableSum > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-600">Extra Charges (taxable)</span>
                        <span className="tabular-nums font-medium whitespace-nowrap">
                          {fmtINR(chargesTaxableSum)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 text-slate-800">
                      <span>Gross Taxable Value</span>
                      <span className="tabular-nums font-medium whitespace-nowrap">
                        {fmtINR(grossTaxableValue)}
                      </span>
                    </div>
                    {effectiveDiscount > 0 && (
                      <div className="flex justify-between gap-4 text-emerald-700">
                        <span>
                          Less: Discount{discountPctLabel ? ` (${discountPctLabel})` : ''}
                        </span>
                        <span className="tabular-nums font-medium whitespace-nowrap">
                          −{fmtINR(effectiveDiscount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold text-slate-900">
                      <span>Total Taxable Value</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {fmtINR(totalTaxableValue)}
                      </span>
                    </div>

                    {config.showTaxColumns && !isInterState && (
                      <>
                        {taxSlabs
                          .filter((s) => Math.abs(s.cgst) > 0.001)
                          .map((s) => (
                            <div
                              key={`cgst-${s.gstRate}`}
                              className="flex justify-between gap-4 text-slate-600"
                            >
                              <span>
                                CGST @{fmtPct(s.gstRate / 2)} on {fmtINR(s.taxable)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                {fmtINR(s.cgst)}
                              </span>
                            </div>
                          ))}
                        <div className="flex justify-between gap-4 font-medium text-slate-800">
                          <span>Total CGST</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(totalCgst)}
                          </span>
                        </div>
                        {taxSlabs
                          .filter((s) => Math.abs(s.sgst) > 0.001)
                          .map((s) => (
                            <div
                              key={`sgst-${s.gstRate}`}
                              className="flex justify-between gap-4 text-slate-600"
                            >
                              <span>
                                SGST @{fmtPct(s.gstRate / 2)} on {fmtINR(s.taxable)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                {fmtINR(s.sgst)}
                              </span>
                            </div>
                          ))}
                        <div className="flex justify-between gap-4 font-medium text-slate-800">
                          <span>Total SGST</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(totalSgst)}
                          </span>
                        </div>
                      </>
                    )}

                    {config.showTaxColumns && isInterState && (
                      <>
                        {taxSlabs
                          .filter((s) => Math.abs(s.igst) > 0.001)
                          .map((s) => (
                            <div
                              key={`igst-${s.gstRate}`}
                              className="flex justify-between gap-4 text-slate-600"
                            >
                              <span>
                                IGST @{fmtPct(s.gstRate)} on {fmtINR(s.taxable)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                {fmtINR(s.igst)}
                              </span>
                            </div>
                          ))}
                        <div className="flex justify-between gap-4 font-medium text-slate-800">
                          <span>Total IGST</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(totalIgst)}
                          </span>
                        </div>
                      </>
                    )}

                    {config.showTaxColumns && totalCess > 0 && (
                      <div className="flex justify-between gap-4 font-medium text-slate-800">
                        <span>Total Cess</span>
                        <span className="tabular-nums whitespace-nowrap">
                          {fmtINR(totalCess)}
                        </span>
                      </div>
                    )}

                    {config.showTaxColumns && (
                      <div className="flex justify-between gap-4 border-t border-slate-200 pt-1 font-semibold text-slate-900">
                        <span>Total Tax</span>
                        <span className="tabular-nums whitespace-nowrap">
                          {fmtINR(totalTax)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between gap-4 text-slate-600">
                      <span>Round off</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {roundOff < 0 ? `−${fmtINR(Math.abs(roundOff))}` : fmtINR(roundOff)}
                      </span>
                    </div>

                    <div className="invoice-template-total flex justify-between gap-4 rounded bg-slate-100 px-2 py-1.5 text-[12.5px] font-bold text-slate-900 border border-slate-300">
                      <span>{config.totalLabel}</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {fmtINR(grandTotal)}
                      </span>
                    </div>

                    {config.showAdvanceBlock && (
                      <>
                        <div className="flex justify-between gap-4 text-slate-600">
                          <span>Advance Requested</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(requestedAdvance)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 text-slate-600">
                          <span>Advance Received</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(paidAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 font-bold text-slate-900">
                          <span>BALANCE AFTER ADVANCE</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(balanceAfterAdvance)}
                          </span>
                        </div>
                      </>
                    )}

                    {config.showPaymentBlock && isCreditNote && (
                      <>
                        <div className="flex justify-between gap-4 text-slate-600">
                          <span>Credit Applied / Settled</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(settledAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 font-bold text-slate-900">
                          <span>AVAILABLE CREDIT BALANCE</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(availableCreditBalance)}
                          </span>
                        </div>
                      </>
                    )}

                    {config.showPaymentBlock && !isCreditNote && (
                      <>
                        <div className="flex justify-between gap-4 text-slate-600">
                          <span>Paid</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(paidAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 font-bold text-slate-900">
                          <span>BALANCE DUE</span>
                          <span className="tabular-nums whitespace-nowrap">
                            {fmtINR(balanceDue)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* G. Footer: Declaration + Signature Block */}
              <div className="invoice-no-break flex flex-wrap items-end justify-between gap-4 border-t border-slate-300 pt-3 text-[9.5px] text-slate-500">
                <div className="max-w-lg space-y-1">
                  {(seller?.declaration || config.defaultDeclaration) && (
                    <p>{seller?.declaration || config.defaultDeclaration}</p>
                  )}
                  <div className="text-[8.5px] text-slate-400">Page 1 of 1</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[9.5px] font-semibold text-slate-800">
                    For {companyName}
                  </div>
                  <div className="h-[20mm] flex items-center justify-end gap-2">
                    {seller?.stampUrl && (
                      <img
                        src={seller.stampUrl}
                        alt="Company stamp"
                        className="max-h-[18mm] object-contain"
                      />
                    )}
                    {seller?.signatureUrl && (
                      <img
                        src={seller.signatureUrl}
                        alt="Authorised signature"
                        className="max-h-[18mm] object-contain"
                      />
                    )}
                  </div>
                  <span className="border-t border-slate-400 pt-1 font-semibold text-slate-800">
                    Authorised Signatory
                  </span>
                </div>
              </div>
            </div>
          </div>
        </InvoiceTemplatePrintRoot>
      )}
    </Modal>
  );
}
