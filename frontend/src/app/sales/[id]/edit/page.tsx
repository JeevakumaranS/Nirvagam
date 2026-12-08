"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SalesDocumentForm } from "@/components/sales/SalesDocumentForm";

export default function EditSalesDocumentPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = String(params?.id || "");
  const [loading, setLoading] = useState(true);
  const [draftDoc, setDraftDoc] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const res = await apiFetch(`/sales/invoices/${id}`);
        const doc = res?.data || res;
        if (cancelled) return;
        const isDraft =
          doc?.documentStatus === "DRAFT" || doc?.status === "DRAFT";
        if (!isDraft) {
          setError("Only draft documents can be edited.");
          return;
        }
        setDraftDoc(doc);
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || "Failed to load draft document.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-8 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error || !draftDoc) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-12 text-center space-y-4">
        <h1 className="font-heading text-xl font-semibold text-text-primary">
          {error || "Draft not found"}
        </h1>
        <div className="flex justify-center gap-3">
          {id && (
            <Button
              type="button"
              variant="primary"
              onClick={() => router.push(`/sales/${id}`)}
            >
              View Document
            </Button>
          )}
          <Link href="/sales">
            <Button type="button" variant="secondary">
              Back to Sales
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return <SalesDocumentForm draftDoc={draftDoc} />;
}
