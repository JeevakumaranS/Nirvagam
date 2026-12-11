"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { SupplierCreditNoteForm } from "@/components/purchases/adjustments/SupplierCreditNoteForm";

function Inner() {
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get("invoiceId") || undefined;
  return <SupplierCreditNoteForm initialInvoiceId={invoiceId} />;
}

export default function NewSupplierCreditNotePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-text-secondary">Loading...</div>}>
      <Inner />
    </Suspense>
  );
}
