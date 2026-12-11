"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SalesDebitNoteForm } from "@/components/sales/SalesDebitNoteForm";

function NewSalesDebitNoteInner() {
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get("invoiceId") || undefined;
  return <SalesDebitNoteForm initialInvoiceId={invoiceId} />;
}

export default function NewSalesDebitNotePage() {
  return (
    <Suspense fallback={<div className="p-6 text-[14px] text-text-secondary">Loading Debit Note form...</div>}>
      <NewSalesDebitNoteInner />
    </Suspense>
  );
}
