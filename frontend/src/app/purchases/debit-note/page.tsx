"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PurchaseDebitNoteForm } from "@/components/purchases/adjustments/PurchaseDebitNoteForm";

function Inner() {
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get("invoiceId") || undefined;
  return <PurchaseDebitNoteForm initialInvoiceId={invoiceId} />;
}

export default function NewPurchaseDebitNotePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-text-secondary">Loading...</div>}>
      <Inner />
    </Suspense>
  );
}
