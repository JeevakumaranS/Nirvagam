"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PurchaseDocKind,
  PurchaseDocumentDrawer,
} from "@/components/purchases/purchase-document-drawer";

const SLUG_CONFIG: Record<
  string,
  { kind: PurchaseDocKind; backTab: string }
> = {
  request: { kind: "PR", backTab: "requests" },
  order: { kind: "PO", backTab: "orders" },
  grn: { kind: "GRN", backTab: "grns" },
  invoice: { kind: "INVOICE", backTab: "invoices" },
};

function PurchaseDocPageInner() {
  const params = useParams<{ docType: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();

  const slug = String(params?.docType || "invoice").toLowerCase();
  const config = SLUG_CONFIG[slug] || SLUG_CONFIG.invoice;
  const modeParam =
    searchParams.get("mode") === "AGAINST_PO_GRN"
      ? "AGAINST_PO_GRN"
      : "DIRECT";

  const [loading, setLoading] = useState(true);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [branchStateCode, setBranchStateCode] = useState("33");
  const [taxRegime, setTaxRegime] = useState<"GST" | "VAT">("GST");
  const [prefill, setPrefill] = useState<any>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = sessionStorage.getItem("nirvagam_purchase_prefill");
        if (raw) {
          setPrefill(JSON.parse(raw));
          sessionStorage.removeItem("nirvagam_purchase_prefill");
        }
      } catch {
        // ignore invalid prefill
      }
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [supRes, prodRes, taxRes] = await Promise.all([
          apiFetch("/suppliers").catch(() => ({ data: [] })),
          apiFetch("/products?limit=200").catch(() => ({ data: [] })),
          apiFetch("/sales/tax-context").catch(() => null),
        ]);
        if (cancelled) return;
        setSuppliers(Array.isArray(supRes) ? supRes : supRes?.data || []);
        setProducts(prodRes?.data || []);
        if (taxRes?.stateCode) setBranchStateCode(taxRes.stateCode);
        if (taxRes?.taxRegime) setTaxRegime(taxRes.taxRegime);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const goBack = () => {
    router.push(`/purchases?tab=${config.backTab}`);
  };

  if (loading) {
    return (
      <div className="w-full space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <PurchaseDocumentDrawer
      isOpen
      asPage
      onClose={goBack}
      onSaved={goBack}
      kind={config.kind}
      initialMode={modeParam}
      prefill={prefill}
      suppliers={suppliers}
      products={products}
      branchStateCode={branchStateCode}
      taxRegime={taxRegime}
    />
  );
}

export default function PurchaseDocumentPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <PurchaseDocPageInner />
    </Suspense>
  );
}
