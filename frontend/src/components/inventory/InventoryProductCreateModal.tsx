"use client";

import React, { useEffect, useMemo, useState } from "react";
import { isUnitDecimalAllowed } from "@nirvagam/shared";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useBranchScope } from "@/lib/branch-context";
import { useToast } from "@/components/ui/toast";
import { ProductFormDialog } from "./product-form-dialog";
import { VariantBuilder, emptyProductVariant } from "./product-variant-builder";

interface InventoryProductCreateModalProps {
  open: boolean;
  initialName?: string;
  initialUnitSymbol?: string;
  initialTaxRate?: string;
  initialPurchasePrice?: string;
  onClose: () => void;
  onCreated: (created: any) => void;
}

export function InventoryProductCreateModal({
  open,
  initialName = "",
  initialUnitSymbol = "",
  initialTaxRate = "",
  initialPurchasePrice = "",
  onClose,
  onCreated,
}: InventoryProductCreateModalProps) {
  const { user } = useAuth();
  const { selectedBranchId } = useBranchScope();
  const { toast } = useToast();
  const isHeadOffice = Boolean(user?.isHeadOffice);

  const [units, setUnits] = useState<any[]>([]);
  const [taxes, setTaxes] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [gstRules, setGstRules] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState<any>({
    name: "",
    sku: "",
    barcode: "",
    hsnCode: "",
    description: "",
    minStockLevel: "",
    unitId: "",
    categoryId: "",
    taxRateId: "",
    isTaxInclusive: false,
    hasVariants: false,
    variants: [emptyProductVariant("")],
    attributeDefinitions: [],
    stockAllocations: [],
    branchIds: [],
  });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      apiFetch("/products/meta/units?activeOnly=true").catch(() => []),
      apiFetch("/products/meta/tax-rates?activeOnly=true").catch(() => []),
      apiFetch("/products/meta/categories?activeOnly=true").catch(() => []),
      apiFetch("/products/meta/hsn-rules").catch(() => []),
      apiFetch("/products/inventory/branches").catch(() => []),
    ]).then(([uRes, tRes, cRes, hRes, bRes]) => {
      if (cancelled) return;
      const uList = Array.isArray(uRes) ? uRes : [];
      const tList = Array.isArray(tRes) ? tRes : [];
      const cList = Array.isArray(cRes) ? cRes : [];
      const hList = Array.isArray(hRes) ? hRes : [];
      const bList = Array.isArray(bRes) ? bRes : [];

      setUnits(uList);
      setTaxes(tList);
      setCategories(cList);
      setGstRules(hList);
      setBranches(bList);

      const matchedUnit =
        uList.find(
          (u: any) =>
            initialUnitSymbol &&
            String(u.symbol || "").toLowerCase() === initialUnitSymbol.toLowerCase(),
        ) ||
        uList.find((u: any) => u.isDefault) ||
        uList[0];

      const matchedTax =
        tList.find(
          (t: any) =>
            initialTaxRate !== "" &&
            Number(t.rate) === Number(initialTaxRate),
        ) ||
        tList.find((t: any) => t.isDefault) ||
        tList[0];

      const defaultBranchIds =
        isHeadOffice &&
        selectedBranchId &&
        selectedBranchId !== "ALL" &&
        bList.some((b: any) => b.id === selectedBranchId)
          ? [selectedBranchId]
          : [];

      const defaultTaxId = matchedTax?.id || "";
      const initPrice =
        initialPurchasePrice !== "" && Number(initialPurchasePrice) > 0
          ? Number(initialPurchasePrice)
          : "";

      setForm({
        name: initialName.trim(),
        sku: "",
        barcode: "",
        hsnCode: "",
        description: "",
        minStockLevel: "",
        unitId: matchedUnit?.id || "",
        categoryId: "",
        taxRateId: defaultTaxId,
        isTaxInclusive: false,
        hasVariants: false,
        variants: [
          {
            ...emptyProductVariant(defaultTaxId),
            purchasePrice: initPrice,
          },
        ],
        attributeDefinitions: [],
        stockAllocations: [],
        branchIds: defaultBranchIds,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    initialName,
    initialUnitSymbol,
    initialTaxRate,
    initialPurchasePrice,
    isHeadOffice,
    selectedBranchId,
  ]);

  const selectedUnit = units.find((u: any) => u.id === form.unitId);
  const formUnitStep = isUnitDecimalAllowed(selectedUnit) ? "0.001" : "1";

  const hsnTaxRate = useMemo(() => {
    const cleanHsn = String(form.hsnCode || "").replace(/\D/g, "");
    if (cleanHsn.length < 4) return null;
    const rule = gstRules.find((r: any) => cleanHsn.startsWith(String(r.hsnCode || "")));
    if (!rule) return null;
    const tax = taxes.find((t: any) => Number(t.rate) === Number(rule.rate));
    return tax ? { rule, tax } : null;
  }, [form.hsnCode, gstRules, taxes]);

  const numberValue = (val: any) =>
    val === "" || val === null || val === undefined ? undefined : Number(val);

  const handleSave = async ({
    addAnother,
  }: {
    addAnother: boolean;
  }): Promise<boolean> => {
    try {
      setSubmitting(true);
      const productFields = { ...form };
      const activeVariants = form.hasVariants
        ? form.variants || []
        : [
            form.variantDefaults ||
              form.variants?.[0] ||
              emptyProductVariant(form.taxRateId),
          ];
      delete productFields.attributeDefinitions;
      delete productFields.variantDefaults;
      delete productFields.purchasePrice;
      delete productFields.mrp;
      delete productFields.retailPrice;
      delete productFields.isTaxInclusive;

      const payload = {
        ...productFields,
        categoryId: form.categoryId || undefined,
        unitId: form.unitId || undefined,
        barcode: form.hasVariants ? null : form.barcode || undefined,
        taxRateId: activeVariants?.[0]?.taxRateId || form.taxRateId || undefined,
        minStockLevel: numberValue(form.minStockLevel),
        variants: activeVariants.map((variant: any) => ({
          ...variant,
          purchasePrice: numberValue(variant.purchasePrice),
          mrp: numberValue(variant.mrp),
          retailPrice: numberValue(variant.retailPrice),
          minStockLevel: numberValue(variant.minStockLevel),
          taxRateId: variant.taxRateId || form.taxRateId || undefined,
          isTaxInclusive: Boolean(variant.isTaxInclusive),
        })),
        stockAllocations: [],
      };

      const res = await apiFetch<any>("/products", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const created = Array.isArray(res?.products) ? res.products[0] : res;
      toast({
        type: "success",
        title: "Product created",
        message: `${created?.name || form.name} added to catalog.`,
      });
      onCreated(created);
      if (addAnother) {
        const defaultTax =
          taxes.find((t: any) => t.isDefault) ||
          taxes.find((t: any) => Number(t.rate) === 18) ||
          taxes[0];
        const defaultTaxId = defaultTax?.id || "";
        const defaultUnit =
          units.find((u: any) => u.isDefault) || units[0];
        setForm({
          name: "",
          sku: "",
          barcode: "",
          hsnCode: "",
          description: "",
          minStockLevel: "",
          unitId: defaultUnit?.id || "",
          categoryId: "",
          taxRateId: defaultTaxId,
          isTaxInclusive: false,
          hasVariants: false,
          variants: [emptyProductVariant(defaultTaxId)],
          attributeDefinitions: [],
          stockAllocations: [],
          branchIds: form.branchIds || [],
        });
      } else {
        onClose();
      }
      return true;
    } catch (error: any) {
      toast({
        type: "error",
        title: "Could not create product",
        message: error?.message || "Unable to save product.",
      });
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ProductFormDialog
      open={open}
      mode="create"
      product={null}
      form={form}
      setForm={setForm}
      units={units}
      categories={categories}
      branches={branches}
      isHeadOffice={isHeadOffice}
      taxes={taxes}
      gstRules={gstRules}
      formUnitStep={formUnitStep}
      emptyVariant={emptyProductVariant}
      onClose={onClose}
      onSave={handleSave}
      submitting={submitting}
      variantBuilder={
        <VariantBuilder
          form={form}
          setForm={setForm}
          editing={false}
          product={null}
          branches={branches}
          taxes={taxes}
          formUnitStep={formUnitStep}
          hsnTaxRateId={hsnTaxRate?.tax.id}
        />
      }
    />
  );
}
