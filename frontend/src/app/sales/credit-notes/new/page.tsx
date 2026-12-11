"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SalesCreditNoteForm } from "@/components/sales/SalesCreditNoteForm";

function NewSalesCreditNoteInner() {
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get("invoiceId") || undefined;
  return <SalesCreditNoteForm initialInvoiceId={invoiceId} />;
}

export default function NewSalesCreditNotePage() {
  return (
    <Suspense fallback={<div className="p-6 text-[14px] text-text-secondary">Loading Credit Note form...</div>}>
      <NewSalesCreditNoteInner />
    </Suspense>
  );
}
