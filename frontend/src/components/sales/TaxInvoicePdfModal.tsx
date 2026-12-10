'use client';

import React from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { amountInWordsINR, INDIAN_STATES } from '@/lib/indian-states';
import { Printer, Download, QrCode } from 'lucide-react';
import { InvoiceTemplatePrintRoot } from '@/components/invoice-templates/invoice-template-renderer';
import { useInvoiceTemplate } from '@/components/invoice-templates/use-invoice-template';
import { buildFreightChargeRows } from './sales-tax-breakdown';

interface TaxInvoicePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: any | null;
  seller?: {
    name?: string;
    gstin?: string;
    address?: string;
    stateCode?: string;
    bankDetails?: string;
    declaration?: string;
  };
}

const DOCUMENT_TITLES: Record<string, string> = {
  TAX_INVOICE: 'TAX INVOICE',
  BILL_OF_SUPPLY: 'BILL OF SUPPLY',
  NON_GST: 'NON-GST INVOICE',
  PROFORMA: 'PROFORMA INVOICE',
  QUOTATION: 'QUOTATION',
  ESTIMATE: 'ESTIMATE',
  SALES_ORDER: 'SALES ORDER',
  DELIVERY_CHALLAN: 'DELIVERY CHALLAN',
  CREDIT_NOTE: 'CREDIT NOTE',
  DEBIT_NOTE: 'DEBIT NOTE',
  SALES_RETURN: 'SALES RETURN',
  RECURRING_INVOICE: 'RECURRING INVOICE',
  POS_RECEIPT: 'POS RECEIPT',
};

const DOCUMENT_NUMBER_LABELS: Record<string, string> = {
  TAX_INVOICE: 'Invoice #',
  BILL_OF_SUPPLY: 'Invoice #',
  NON_GST: 'Invoice #',
  PROFORMA: 'Proforma #',
  QUOTATION: 'Quotation #',
  ESTIMATE: 'Estimate #',
  SALES_ORDER: 'Order #',
  DELIVERY_CHALLAN: 'Challan #',
  CREDIT_NOTE: 'Credit Note #',
  DEBIT_NOTE: 'Debit Note #',
  SALES_RETURN: 'Sales Return #',
  RECURRING_INVOICE: 'Invoice #',
  POS_RECEIPT: 'Invoice #',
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
  } = useInvoiceTemplate(
    Boolean(isOpen && invoice && !isPosReceipt),
  );
  if (!invoice) return null;

  const isBillOfSupply = invoice.invoiceType === 'BILL_OF_SUPPLY' || invoice.invoiceType === 'NON_GST';
  const isProforma = invoice.invoiceType === 'PROFORMA';
  const isDeliveryChallan = invoice.invoiceType === 'DELIVERY_CHALLAN';
  const deliveryMeta = (invoice.deliveryMetadata || {}) as Record<string, any>;
  const deliveryAck = deliveryMeta.acknowledgement as Record<string, any> | undefined;
  const docTitle =
    DOCUMENT_TITLES[invoice.invoiceType] ||
    String(invoice.invoiceType || 'TAX INVOICE').replace(/_/g, ' ');
  const items: any[] = invoice.items || [];
  const isInterState = Number(invoice.igstAmount || 0) > 0;
  const posCode = invoice.customer?.shippingStateCode || invoice.customer?.billingStateCode || seller?.stateCode || '33';
  const posName = INDIAN_STATES.find((s) => s.code === posCode)?.name || posCode;
  const firstCustomerAddress = Array.isArray(invoice.customer?.billingAddresses)
    ? invoice.customer.billingAddresses[0]
    : null;
  const fallbackBillingAddress =
    invoice.customer?.billingAddress ||
    [
      invoice.customer?.billingStreet || firstCustomerAddress?.street || firstCustomerAddress?.addressLine1 || firstCustomerAddress?.address,
      invoice.customer?.billingCity || firstCustomerAddress?.city,
      invoice.customer?.billingState || firstCustomerAddress?.state,
      invoice.customer?.billingPincode || firstCustomerAddress?.pincode,
    ]
      .filter(Boolean)
      .join(', ');
  const displayBillingAddress = invoice.billingAddress || fallbackBillingAddress || '—';

  // Keep freight/extra-charge tax separate and visible, including legacy invoices
  // that only stored a lump-sum additionalCharges value.
  const freightCharges = buildFreightChargeRows(invoice, {
    isInterState,
    isTaxExempt: isBillOfSupply,
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${docTitle} — ${invoice.invoiceNumber}`}
      maxWidth={isPosReceipt ? '3xl' : '5xl'}
      bodyClassName={isPosReceipt ? undefined : 'bg-slate-100/75 p-4 sm:p-6 print:bg-white print:p-0'}
    >
      {!isPosReceipt && templateLoading ? (
        <div className="py-16 text-center text-xs text-text-secondary bg-white rounded-lg border border-slate-200">
          Loading saved invoice template...
        </div>
      ) : !isPosReceipt && templateError ? (
        <div role="alert" className="py-8 px-4 text-center text-sm text-danger bg-white rounded-lg border border-danger/30">
          Could not load the saved invoice template: {templateError}
        </div>
      ) : (
      <InvoiceTemplatePrintRoot
        templateId={isPosReceipt ? null : templateId}
        customCss={customTemplate?.css}
      >
      <div className="space-y-4">
        <div className="flex items-center justify-end gap-2 print:hidden">
          <Button size="sm" variant="secondary" onClick={handlePrint} icon={<Printer className="h-3.5 w-3.5" />}>
            Print
          </Button>
          <Button size="sm" variant="primary" onClick={handlePrint} icon={<Download className="h-3.5 w-3.5" />}>
            Save as PDF
          </Button>
        </div>

        <div className={`rounded-xl border border-border bg-white p-6 text-slate-900 text-xs space-y-4 print:border-0 print:p-0 ${isPosReceipt ? '' : 'invoice-template-document-page'}`}>
          {/* Header */}
          <div className="flex items-start justify-between border-b border-slate-300 pb-3">
            <div>
              <div className="invoice-template-title text-lg font-extrabold tracking-tight text-slate-900">{docTitle}</div>
              <div className="mt-1 font-bold text-sm">{seller?.name || invoice.branch?.name || 'Nirvagam Business'}</div>
              <div className="text-slate-600">{seller?.address || invoice.branch?.address || 'Registered Business Address'}</div>
              <div className="mt-0.5 font-mono">
                GSTIN: <strong>{seller?.gstin || invoice.branch?.gstin || 'Configured in Business Profile'}</strong> • State: {seller?.stateCode || invoice.branch?.stateCode || '33'}
              </div>
            </div>
            <div className="text-right space-y-1">
              {['TAX_INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE'].includes(invoice.invoiceType) && (
                <div className="inline-flex h-16 w-16 flex-col items-center justify-center rounded border border-dashed border-slate-400 text-[9px] text-slate-500">
                  <QrCode className="h-7 w-7 text-slate-400" />
                  <span>IRN QR</span>
                </div>
              )}
              <div className="font-mono text-[11px]">
                <div>{DOCUMENT_NUMBER_LABELS[invoice.invoiceType] || 'Document #'}: <strong>{invoice.invoiceNumber}</strong></div>
                <div>Date: {String(invoice.invoiceDate).slice(0, 10)}</div>
                <div>Due: {String(invoice.dueDate).slice(0, 10)}</div>
              </div>
            </div>
          </div>

          {/* Buyer & Place of Supply / Delivery Info */}
          <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-500">
                {isDeliveryChallan ? 'Customer / Consignee' : 'Bill To'}
              </div>
              <div className="font-bold text-slate-900">{invoice.customer?.name}</div>
              <div className="text-slate-600">
                {isDeliveryChallan
                  ? deliveryMeta.deliveryAddress || displayBillingAddress
                  : displayBillingAddress}
              </div>
              {invoice.customer?.phone && isDeliveryChallan && (
                <div className="text-slate-600">Mobile: {invoice.customer.phone}</div>
              )}
              <div className="font-mono mt-0.5">GSTIN: {invoice.customer?.gstin || 'Unregistered (B2C)'}</div>
            </div>
            {isDeliveryChallan ? (
              <div className="space-y-0.5 text-slate-700">
                <div className="text-[10px] font-bold uppercase text-slate-500">Transportation Details</div>
                <div>Reason: <strong>{deliveryMeta.reasonForTransportation || '—'}</strong></div>
                <div>Delivery Method: <strong>{deliveryMeta.deliveryMethod || '—'}</strong></div>
                {deliveryMeta.transporterName && <div>Transporter: {deliveryMeta.transporterName}</div>}
                {deliveryMeta.vehicleNumber && <div>Vehicle #: <span className="font-mono">{deliveryMeta.vehicleNumber}</span></div>}
                {deliveryMeta.ewayBillNumber && <div>E-Way Bill #: <span className="font-mono">{deliveryMeta.ewayBillNumber}</span></div>}
              </div>
            ) : (
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Place of Supply</div>
                <div className="font-semibold text-slate-900">{posName} ({posCode})</div>
                <div className="text-slate-600">Supply Type: {isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}</div>
                <div className="text-slate-600">Status: <strong>{invoice.status}</strong></div>
              </div>
            )}
          </div>

          {/* Line Items */}
          {isDeliveryChallan ? (
            <table className="invoice-template-table w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 font-semibold">
                  <th className="p-2">#</th>
                  <th className="p-2">Product</th>
                  <th className="p-2">HSN Code</th>
                  <th className="p-2">Unit</th>
                  <th className="p-2 text-right">Quantity</th>
                  <th className="p-2">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td className="p-2">{idx + 1}</td>
                    <td className="p-2 font-medium">{item.variant?.product?.name || item.variant?.name || 'Item'}</td>
                    <td className="p-2 font-mono">{item.variant?.product?.hsnCode || '—'}</td>
                    <td className="p-2 font-mono">{item.unitName || item.variant?.product?.unit?.symbol || '—'}</td>
                    <td className="p-2 text-right font-mono font-semibold">{Number(item.quantity)}</td>
                    <td className="p-2 text-slate-600">{deliveryMeta.itemDescriptions?.[item.variantId] || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="invoice-template-table w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 font-semibold">
                  <th className="p-2">#</th>
                  <th className="p-2">Item</th>
                  <th className="p-2">HSN</th>
                  <th className="p-2 text-right">Qty</th>
                  <th className="p-2 text-right">Rate</th>
                  <th className="p-2 text-right">Disc</th>
                  {!isBillOfSupply && <th className="p-2 text-right">Taxable</th>}
                  {!isBillOfSupply && <th className="p-2 text-right">GST %</th>}
                  {!isBillOfSupply && (isInterState
                    ? <th className="p-2 text-right">IGST % / Amt</th>
                    : <>
                      <th className="p-2 text-right">CGST % / Amt</th>
                      <th className="p-2 text-right">SGST % / Amt</th>
                    </>)}
                  <th className="p-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item, idx) => {
                  const gstRate = Number(item.gstRate || 0);
                  const cgstRate = gstRate / 2;
                  const sgstRate = gstRate / 2;
                  const cgst = Number(item.cgstAmount || 0);
                  const sgst = Number(item.sgstAmount || 0);
                  const igst = Number(item.igstAmount || 0);
                  return (
                    <tr key={item.id || idx}>
                      <td className="p-2">{idx + 1}</td>
                      <td className="p-2 font-medium">{item.variant?.product?.name || item.variant?.name || 'Item'}</td>
                      <td className="p-2 font-mono">{item.variant?.product?.hsnCode || '—'}</td>
                      <td className="p-2 text-right font-mono">{Number(item.quantity)} {item.unitName || ''}</td>
                      <td className="p-2 text-right font-mono">₹{Number(item.unitPrice).toFixed(2)}</td>
                      <td className="p-2 text-right font-mono">₹{Number(item.discountAmount || 0).toFixed(2)}</td>
                      {!isBillOfSupply && <td className="p-2 text-right font-mono">₹{Number(item.taxableValue).toFixed(2)}</td>}
                      {!isBillOfSupply && <td className="p-2 text-right font-mono">{gstRate.toFixed(2)}%</td>}
                      {!isBillOfSupply && (isInterState
                        ? <td className="p-2 text-right font-mono">{gstRate.toFixed(2)}% / ₹{igst.toFixed(2)}</td>
                        : <>
                          <td className="p-2 text-right font-mono">{cgstRate.toFixed(2)}% / ₹{cgst.toFixed(2)}</td>
                          <td className="p-2 text-right font-mono">{sgstRate.toFixed(2)}% / ₹{sgst.toFixed(2)}</td>
                        </>)}
                      <td className="p-2 text-right font-mono font-semibold">₹{Number(item.totalAmount).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {!isDeliveryChallan && freightCharges.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-bold uppercase text-slate-500">
                Freight / Extra Charges GST Breakdown
              </div>
              <table className="invoice-template-table w-full border border-slate-200 text-[10px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="p-1.5 text-left">Charge</th>
                    <th className="p-1.5 text-right">Amount</th>
                    <th className="p-1.5 text-right">GST %</th>
                    {isInterState ? (
                      <th className="p-1.5 text-right">IGST % / Amount</th>
                    ) : (
                      <>
                        <th className="p-1.5 text-right">CGST % / Amount</th>
                        <th className="p-1.5 text-right">SGST % / Amount</th>
                      </>
                    )}
                    <th className="p-1.5 text-right">Charge Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {freightCharges.map((charge) => (
                    <tr key={charge.id}>
                      <td className="p-1.5 font-medium">{charge.label}</td>
                      <td className="p-1.5 text-right font-mono">₹{charge.taxableAmount.toFixed(2)}</td>
                      <td className="p-1.5 text-right font-mono">{charge.gstRate.toFixed(2)}%</td>
                      {isInterState ? (
                        <td className="p-1.5 text-right font-mono">{charge.igstRate.toFixed(2)}% / ₹{charge.igstAmount.toFixed(2)}</td>
                      ) : (
                        <>
                          <td className="p-1.5 text-right font-mono">{charge.cgstRate.toFixed(2)}% / ₹{charge.cgstAmount.toFixed(2)}</td>
                          <td className="p-1.5 text-right font-mono">{charge.sgstRate.toFixed(2)}% / ₹{charge.sgstAmount.toFixed(2)}</td>
                        </>
                      )}
                      <td className="p-1.5 text-right font-mono font-semibold">₹{charge.totalAmount.toFixed(2)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 font-semibold">
                    <td className="p-1.5">Total Freight / Charges</td>
                    <td className="p-1.5 text-right font-mono">₹{freightCharges.reduce((sum, charge) => sum + charge.taxableAmount, 0).toFixed(2)}</td>
                    <td className="p-1.5" />
                    {isInterState ? (
                      <td className="p-1.5 text-right font-mono">₹{freightCharges.reduce((sum, charge) => sum + charge.igstAmount, 0).toFixed(2)}</td>
                    ) : (
                      <>
                        <td className="p-1.5 text-right font-mono">₹{freightCharges.reduce((sum, charge) => sum + charge.cgstAmount, 0).toFixed(2)}</td>
                        <td className="p-1.5 text-right font-mono">₹{freightCharges.reduce((sum, charge) => sum + charge.sgstAmount, 0).toFixed(2)}</td>
                      </>
                    )}
                    <td className="p-1.5 text-right font-mono">₹{freightCharges.reduce((sum, charge) => sum + charge.totalAmount, 0).toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Totals & Amount in Words (hidden for Delivery Challan) */}
          {isDeliveryChallan ? (
            <div className="grid grid-cols-2 gap-4 border-t border-slate-300 pt-3 text-xs">
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">Delivery Instructions</div>
                <div className="text-slate-700">{deliveryMeta.deliveryInstructions || invoice.notes || '—'}</div>
                {deliveryMeta.internalRemarks && (
                  <div className="text-slate-500">Remarks: {deliveryMeta.internalRemarks}</div>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-500">Delivery Acknowledgement</div>
                {deliveryAck ? (
                  <>
                    <div>Status: <strong>{String(deliveryAck.deliveryStatus).replace(/_/g, ' ')}</strong></div>
                    <div>Received By: <strong>{deliveryAck.receivedBy}</strong> ({deliveryAck.receivedDate})</div>
                    <div>Received Qty: <span className="font-mono">{deliveryAck.receivedQuantity}</span></div>
                    {deliveryAck.receiverSignature && <div>Signature / Proof: {deliveryAck.receiverSignature}</div>}
                  </>
                ) : (
                  <div className="text-slate-500">Pending Acknowledgement</div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 border-t border-slate-300 pt-3">
            <div className="space-y-2">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Amount in Words</div>
                <div className="font-semibold text-slate-900">{amountInWordsINR(Number(invoice.grandTotal))}</div>
              </div>
              {seller?.bankDetails && (
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Bank Details</div>
                  <div className="text-slate-600">{seller.bankDetails}</div>
                </div>
              )}
              {invoice.notes && (
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Notes / Declaration</div>
                  <div className="text-slate-600">{invoice.notes}</div>
                </div>
              )}
            </div>
            <div className="space-y-1 font-mono text-right">
              <div className="flex justify-between">
                <span>{isBillOfSupply ? 'Subtotal:' : 'Taxable Value:'}</span>
                <span>₹{Number(invoice.taxableAmount).toFixed(2)}</span>
              </div>
              {!isBillOfSupply && Number(invoice.cgstAmount) > 0 && (
                <div className="flex justify-between"><span>CGST:</span><span>₹{Number(invoice.cgstAmount).toFixed(2)}</span></div>
              )}
              {!isBillOfSupply && Number(invoice.sgstAmount) > 0 && (
                <div className="flex justify-between"><span>SGST:</span><span>₹{Number(invoice.sgstAmount).toFixed(2)}</span></div>
              )}
              {!isBillOfSupply && Number(invoice.igstAmount) > 0 && (
                <div className="flex justify-between"><span>IGST:</span><span>₹{Number(invoice.igstAmount).toFixed(2)}</span></div>
              )}
              {Number(invoice.additionalCharges) > 0 && (
                <div className="flex justify-between"><span>Freight / Charges:</span><span>₹{Number(invoice.additionalCharges).toFixed(2)}</span></div>
              )}
              {Number(invoice.roundOff) !== 0 && (
                <div className="flex justify-between"><span>Round-Off:</span><span>₹{Number(invoice.roundOff).toFixed(2)}</span></div>
              )}
              <div className="invoice-template-total flex justify-between border-t border-slate-300 pt-1 text-sm font-bold">
                <span>{isProforma ? 'Estimated Total:' : 'Grand Total:'}</span>
                <span>₹{Number(invoice.grandTotal).toFixed(2)}</span>
              </div>
              {isProforma ? (
                <>
                  {Number(invoice.requestedAdvance || 0) > 0 && (() => {
                    const estTotal = Number(invoice.grandTotal || 0);
                    const reqAdv = Number(invoice.requestedAdvance || 0);
                    const advPct = estTotal > 0 ? (reqAdv / estTotal) * 100 : 0;
                    const advPctText = Number.isInteger(advPct) ? advPct.toFixed(0) : advPct.toFixed(1);
                    return (
                      <>
                        <div className="flex justify-between text-amber-700 font-semibold">
                          <span>Advance Requested ({advPctText}%):</span>
                          <span>₹{reqAdv.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-slate-900">
                          <span>Balance Payable:</span>
                          <span>₹{Math.max(0, estTotal - reqAdv).toFixed(2)}</span>
                        </div>
                      </>
                    );
                  })()}
                  {Number(invoice.paidAmount || 0) > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Advance Paid:</span>
                      <span>₹{Number(invoice.paidAmount || 0).toFixed(2)}</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>Paid:</span>
                    <span>₹{Number(invoice.paidAmount || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Balance Due:</span>
                    <span>₹{Math.max(0, Number(invoice.grandTotal) - Number(invoice.paidAmount || 0)).toFixed(2)}</span>
                  </div>
                </>
              )}
            </div>
          </div>
          )}

          <div className="flex items-end justify-between border-t border-slate-300 pt-4 text-[10px] text-slate-500">
            <span>
              {seller?.declaration ||
                (isBillOfSupply
                  ? 'Supply of exempted/nil-rated goods or services. No GST charged.'
                  : 'Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.')}
            </span>
            <span className="font-semibold text-slate-800">Authorised Signatory</span>
          </div>
        </div>
      </div>
      </InvoiceTemplatePrintRoot>
      )}
    </Modal>
  );
}
