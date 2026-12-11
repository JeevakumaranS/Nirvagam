"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { InvoiceType } from "@nirvagam/shared";
import { SalesDocumentForm } from "@/components/sales/SalesDocumentForm";

const TYPE_PARAM_MAP: Record<string, InvoiceType> = {
  tax_invoice: InvoiceType.TAX_INVOICE,
  bill_of_supply: InvoiceType.BILL_OF_SUPPLY,
  proforma: InvoiceType.PROFORMA,
  proforma_invoice: InvoiceType.PROFORMA,
  quotation: InvoiceType.QUOTATION,
  estimate: InvoiceType.QUOTATION,
  sales_order: InvoiceType.SALES_ORDER,
  delivery_challan: InvoiceType.DELIVERY_CHALLAN,
  credit_note: InvoiceType.CREDIT_NOTE,
  debit_note: InvoiceType.DEBIT_NOTE,
  sales_return: InvoiceType.SALES_RETURN,
  recurring_invoice: InvoiceType.RECURRING_INVOICE,
};

function NewSalesDocumentInner() {
  const searchParams = useSearchParams();
  const rawType = (searchParams.get("type") || "tax_invoice").toLowerCase();
  const initialType = TYPE_PARAM_MAP[rawType] || InvoiceType.TAX_INVOICE;
  const fromId = searchParams.get("from") || undefined;

  return <SalesDocumentForm initialType={initialType} sourceInvoiceId={fromId} />;
}

export default function NewSalesDocumentPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] p-6 text-[15px] text-text-secondary">
          Loading document form...
        </div>
      }
    >
      <NewSalesDocumentInner />
    </Suspense>
  );
}
