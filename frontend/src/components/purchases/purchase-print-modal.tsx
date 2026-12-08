'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Printer } from 'lucide-react';
import { PoPrintDocument } from './po-print-document';
import { PurchaseVoucherPrintDocument } from './purchase-voucher-print-document';
import { InvoiceTemplateFrame } from '@/components/invoice-templates/invoice-template-renderer';
import { useInvoiceTemplate } from '@/components/invoice-templates/use-invoice-template';

interface PurchasePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentType: 'PO' | 'GRN' | 'INVOICE';
  documentId: string | null;
}

export function PurchasePrintModal({ isOpen, onClose, documentType, documentId }: PurchasePrintModalProps) {
  const {
    templateId,
    customTemplate,
    loading: templateLoading,
    error: templateError,
  } = useInvoiceTemplate(isOpen);
  const [data, setData] = useState<any>(null);
  const [orderDetail, setOrderDetail] = useState<any>(null);
  const [prDetail, setPrDetail] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !documentId) return;
    let active = true;
    setLoading(true);
    setOrderDetail(null);
    setPrDetail(null);

    const printPromise = apiFetch(`/purchases/print/${documentType}/${documentId}`);
    const detailPromise =
      documentType === 'PO'
        ? apiFetch(`/purchases/orders/${documentId}`).catch(() => null)
        : Promise.resolve(null);

    Promise.all([printPromise, detailPromise])
      .then(([printRes, poRes]) => {
        if (!active) return;
        setData(printRes);
        setOrderDetail(poRes);
        const prId =
          poRes?.purchaseRequestId ||
          printRes?.document?.purchaseRequestId ||
          printRes?.conversionTrail?.purchaseRequest?.id;
        if (documentType === 'PO' && prId) {
          apiFetch(`/purchases/requests/${prId}`)
            .then((prRes) => {
              if (active) setPrDetail(prRes);
            })
            .catch(() => undefined);
        }
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, documentType, documentId]);

  const doc = data?.document;
  const business = data?.business;

  const titles: Record<string, string> = {
    PO: 'PURCHASE ORDER',
    GRN: 'GOODS RECEIVED NOTE (GRN)',
    INVOICE: 'PURCHASE INVOICE / VENDOR BILL',
  };

  if (documentType === 'PO') {
    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Print ${titles.PO}`}
        maxWidth="5xl"
        bodyClassName="bg-slate-100/75 p-4 sm:p-6 print:bg-white print:p-0"
      >
        {loading || templateLoading ? (
          <div className="py-16 text-center text-xs text-text-secondary bg-white rounded-lg border border-slate-200">
            Loading printable Purchase Order and saved template...
          </div>
        ) : templateError ? (
          <div role="alert" className="py-8 px-4 text-center text-sm text-danger bg-white rounded-lg border border-danger/30">
            Could not load the saved invoice template: {templateError}
          </div>
        ) : !doc ? (
          <div className="py-16 text-center text-xs text-text-tertiary bg-white rounded-lg border border-slate-200">
            Unable to load document for printing.
          </div>
        ) : (
          <div className="space-y-4 print:space-y-0">
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="text-xs text-slate-600">
                A4 Print Preview · <span className="font-semibold text-slate-800">2 Pages</span> (Purchase Order &amp; Conversion Trail)
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => window.print()}
                icon={<Printer className="w-3.5 h-3.5" />}
              >
                Print / Save PDF
              </Button>
            </div>

            <InvoiceTemplateFrame templateId={templateId} customCss={customTemplate?.css}>
              <PoPrintDocument
                business={business}
                doc={doc}
                orderDetail={orderDetail}
                prDetail={prDetail}
                conversionTrail={data?.conversionTrail}
              />
            </InvoiceTemplateFrame>
          </div>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Print ${titles[documentType] || documentType}`}
      maxWidth="5xl"
      bodyClassName="bg-slate-100/75 p-4 sm:p-6 print:bg-white print:p-0"
    >
      <div className="max-h-[82vh] overflow-y-auto pr-1">
        {loading || templateLoading ? (
          <div className="py-16 text-center text-xs text-text-secondary bg-white rounded-lg border border-slate-200">
            Loading printable voucher and saved template...
          </div>
        ) : templateError ? (
          <div role="alert" className="py-8 px-4 text-center text-sm text-danger bg-white rounded-lg border border-danger/30">
            Could not load the saved invoice template: {templateError}
          </div>
        ) : !doc ? (
          <div className="py-16 text-center text-xs text-text-tertiary bg-white rounded-lg border border-slate-200">
            Unable to load document for printing.
          </div>
        ) : (
          <div className="space-y-4 print:space-y-0">
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="text-xs text-slate-600">
                A4 Print Preview ·{' '}
                <span className="font-semibold text-slate-800">
                  {data?.conversionTrail ? '2 Pages' : '1 Page'}
                </span>
                {data?.conversionTrail ? ' (Document & Conversion Trail)' : ''}
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => window.print()}
                icon={<Printer className="w-3.5 h-3.5" />}
              >
                Print / Save PDF
              </Button>
            </div>

            <InvoiceTemplateFrame templateId={templateId} customCss={customTemplate?.css}>
              <div className="po-print-a4-root space-y-6 print:space-y-0">
                <PurchaseVoucherPrintDocument
                  documentType={documentType}
                  business={business}
                  doc={doc}
                />

          {/* Page 2: Visual Conversion & Source Trail */}
          {data?.conversionTrail && (
            <div
              className="purchase-print-a4-page w-full max-w-[210mm] min-h-[297mm] mx-auto bg-white border border-slate-200/90 rounded-lg shadow-md p-6 sm:p-[12mm_14mm] space-y-5 text-xs text-slate-900"
            >
              <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    Page 2 · Document Conversion Trail
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                    Procurement Flow for {doc.docNo || doc.orderNumber || doc.grnNumber || doc.invoiceNumber}
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500">PR → PO → GRN → Purchase Invoice</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 print:grid-cols-4 gap-3 items-stretch">
                {/* Stage 1: PR */}
                <div
                  className={`rounded-lg border p-3 space-y-1.5 ${
                    data.conversionTrail.purchaseRequest
                      ? 'border-blue-200 bg-blue-50/50'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    1. Purchase Request
                  </div>
                  {data.conversionTrail.purchaseRequest ? (
                    <>
                      <div className="font-mono font-bold text-slate-900">
                        {data.conversionTrail.purchaseRequest.docNo || data.conversionTrail.purchaseRequest.requestNumber}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {new Date(data.conversionTrail.purchaseRequest.requestDate).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold border border-slate-200">
                        {data.conversionTrail.purchaseRequest.status}
                      </span>
                    </>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic">Not created via PR</div>
                  )}
                </div>

                {/* Stage 2: PO */}
                <div
                  className={`rounded-lg border p-3 space-y-1.5 ${
                    data.conversionTrail.purchaseOrder
                      ? 'border-blue-200 bg-blue-50/50'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    2. Purchase Order
                  </div>
                  {data.conversionTrail.purchaseOrder ? (
                    <>
                      <div className="font-mono font-bold text-slate-900">
                        {data.conversionTrail.purchaseOrder.docNo || data.conversionTrail.purchaseOrder.orderNumber}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {new Date(data.conversionTrail.purchaseOrder.orderDate).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="font-mono font-semibold text-slate-800">
                        ₹ {Number(data.conversionTrail.purchaseOrder.grandTotal || 0).toFixed(2)}
                      </div>
                      <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold border border-slate-200">
                        {data.conversionTrail.purchaseOrder.status}
                      </span>
                    </>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic">Direct (No PO)</div>
                  )}
                </div>

                {/* Stage 3: GRN */}
                <div
                  className={`rounded-lg border p-3 space-y-1.5 ${
                    documentType === 'GRN'
                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                      : data.conversionTrail.grns?.length
                        ? 'border-blue-200 bg-blue-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    3. Goods Received (GRN)
                  </div>
                  {data.conversionTrail.grns?.length ? (
                    <div className="space-y-2">
                      {data.conversionTrail.grns.map((g: any) => (
                        <div key={g.id} className="border-b border-slate-200/70 pb-1 last:border-0 last:pb-0">
                          <div className="font-mono font-bold text-slate-900">{g.docNo || g.grnNumber}</div>
                          <div className="text-[11px] text-slate-600">
                            {new Date(g.grnDate).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}{' '}
                            · ₹ {Number(g.grandTotal || 0).toFixed(2)}
                          </div>
                          <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold border border-slate-200">
                            {g.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic">No GRN linked</div>
                  )}
                </div>

                {/* Stage 4: Purchase Invoice */}
                <div
                  className={`rounded-lg border p-3 space-y-1.5 ${
                    documentType === 'INVOICE'
                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                      : data.conversionTrail.invoices?.length
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    4. Purchase Invoice
                  </div>
                  {data.conversionTrail.invoices?.length ? (
                    <div className="space-y-2">
                      {data.conversionTrail.invoices.map((inv: any) => (
                        <div key={inv.id} className="border-b border-slate-200/70 pb-1 last:border-0 last:pb-0">
                          <div className="font-mono font-bold text-slate-900">{inv.docNo || inv.invoiceNumber}</div>
                          <div className="text-[11px] text-slate-600">
                            {new Date(inv.invoiceDate).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}{' '}
                            · ₹ {Number(inv.grandTotal || 0).toFixed(2)}
                          </div>
                          <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold border border-slate-200">
                            {inv.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic">Not invoiced yet</div>
                  )}
                </div>
              </div>
            </div>
          )}
            </div>
            </InvoiceTemplateFrame>
          </div>
        )}
      </div>
    </Modal>
  );
}
