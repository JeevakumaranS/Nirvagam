"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ChevronDown, Loader2, Sparkles, Upload } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import {
  FORM_CONTROL_CLASS,
  Field,
  FormGrid,
  FormSection,
} from "@/components/ui/form-primitives";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import {
  LAST_UNIT_STORAGE_KEY,
  PRODUCT_FIELD_SCHEMA,
  ProductFormErrors,
  formatMoneyOnBlur,
  generateEan13Barcode,
  generateSkuFromParts,
  getBarcodeCheckDigitWarning,
  sanitizeSku,
  validateProductForm,
} from "./product-form-utils";

export interface ProductFormDialogProps {
  open: boolean;
  mode: "create" | "edit";
  product?: any | null;
  form: any;
  setForm: React.Dispatch<React.SetStateAction<any>>;
  units: any[];
  categories?: any[];
  branches?: any[];
  isHeadOffice?: boolean;
  taxes: any[];
  gstRules: any[];
  formUnitStep?: string;
  emptyVariant: (taxRateId?: string) => any;
  onClose: () => void;
  onSave: (options: { addAnother: boolean }) => Promise<boolean>;
  submitting: boolean;
  variantBuilder: React.ReactNode;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function ProductFormDialog({
  open,
  mode,
  product,
  form,
  setForm,
  units,
  categories = [],
  branches = [],
  isHeadOffice = false,
  taxes,
  gstRules,
  formUnitStep = "1",
  emptyVariant,
  onClose,
  onSave,
  submitting,
  variantBuilder,
  triggerRef,
}: ProductFormDialogProps) {
  const editing = mode === "edit";
  const { toast } = useToast();
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const skuInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const hsnInputRef = useRef<HTMLInputElement | null>(null);
  const purchaseInputRef = useRef<HTMLInputElement | null>(null);
  const mrpInputRef = useRef<HTMLInputElement | null>(null);
  const retailInputRef = useRef<HTMLInputElement | null>(null);
  const minStockInputRef = useRef<HTMLInputElement | null>(null);
  const unitContainerRef = useRef<HTMLDivElement | null>(null);
  const standardRegionRef = useRef<HTMLDivElement | null>(null);
  const builderRegionRef = useRef<HTMLDivElement | null>(null);

  const [optionalOpen, setOptionalOpen] = useState(editing);
  const [confirmToggleOffOpen, setConfirmToggleOffOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [manualTaxSelected, setManualTaxSelected] = useState(false);
  const [duplicateWarnings, setDuplicateWarnings] = useState<{
    skuConflict?: string | null;
    barcodeConflict?: string | null;
  }>({});
  const initialSnapshotRef = useRef<string>("");

  const buildSnapshot = useCallback((f: any) => {
    try {
      return JSON.stringify({
        name: f.name || "",
        categoryId: f.categoryId || "",
        unitId: f.unitId || "",
        sku: f.sku || "",
        barcode: f.barcode || "",
        hsnCode: f.hsnCode || "",
        hasVariants: Boolean(f.hasVariants),
        minStockLevel: f.minStockLevel ?? "",
        description: f.description || "",
        imageUrl: f.imageUrl || "",
        variantDefaults: f.variantDefaults || {},
        variants: f.variants || [],
      });
    } catch {
      return "";
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setOptionalOpen(editing);
    setTouched({});
    setSubmitted(false);
    setManualTaxSelected(editing);
    setDuplicateWarnings({});
    setConfirmDiscardOpen(false);
    setConfirmToggleOffOpen(false);
    initialSnapshotRef.current = buildSnapshot(form);
    const timer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, product?.id]);

  useEffect(() => {
    if (!open || editing || branches.length !== 1) return;
    const onlyBranchId = branches[0]?.id;
    const currentBranchIds = Array.isArray(form.branchIds) ? form.branchIds : [];
    if (!onlyBranchId || currentBranchIds.includes(onlyBranchId)) return;
    setForm((current: any) => ({
      ...current,
      branchIds: [onlyBranchId],
    }));
  }, [open, editing, branches, form.branchIds]);

  const isDirty = useMemo(() => {
    if (!open || !initialSnapshotRef.current) return false;
    return buildSnapshot(form) !== initialSnapshotRef.current;
  }, [open, form, buildSnapshot]);

  const hsnTaxRate = useMemo(() => {
    const code = String(form.hsnCode || "").trim();
    if (!code) return null;
    const rule = gstRules
      .filter(
        (item: any) =>
          item.ruleType === "TAX_RATE" &&
          item.status === "ACTIVE" &&
          item.hsnOrSacPattern &&
          item.taxRatePercent != null &&
          code.startsWith(String(item.hsnOrSacPattern)),
      )
      .sort(
        (a: any, b: any) =>
          String(b.hsnOrSacPattern).length - String(a.hsnOrSacPattern).length,
      )[0];
    if (!rule) return null;
    const tax = taxes.find(
      (item: any) =>
        Math.abs(Number(item.rate) - Number(rule.taxRatePercent)) < 0.001,
    );
    return tax ? { rule, tax } : null;
  }, [form.hsnCode, gstRules, taxes]);

  const checkDuplicate = useCallback(
    async (field: "sku" | "barcode", value: string) => {
      const trimmed = value.trim();
      if (!trimmed) {
        setDuplicateWarnings((prev) => ({
          ...prev,
          [field === "sku" ? "skuConflict" : "barcodeConflict"]: null,
        }));
        return;
      }
      try {
        const res = await apiFetch("/products", {
          params: { search: trimmed, limit: 10 },
        });
        const list: any[] = res?.data || [];
        const conflict = list.find((p) => {
          if (editing && product?.id && p.id === product.id) return false;
          if (field === "sku") {
            return (
              String(p.sku || "").toUpperCase() === trimmed.toUpperCase() ||
              (p.variants || []).some(
                (v: any) =>
                  String(v.sku || "").toUpperCase() === trimmed.toUpperCase(),
              )
            );
          }
          return (
            String(p.barcode || "") === trimmed ||
            (p.variants || []).some(
              (v: any) => String(v.barcode || "") === trimmed,
            )
          );
        });
        setDuplicateWarnings((prev) => ({
          ...prev,
          [field === "sku" ? "skuConflict" : "barcodeConflict"]: conflict
            ? `${field === "sku" ? "SKU" : "Barcode"} already used by ${conflict.name}`
            : null,
        }));
      } catch {
        // ignore network errors on background uniqueness check
      }
    },
    [editing, product?.id],
  );

  // Debounced SKU uniqueness check
  useEffect(() => {
    if (!open) return;
    const sku = String(form.sku || "").trim();
    if (!sku) {
      setDuplicateWarnings((prev) => ({ ...prev, skuConflict: null }));
      return;
    }
    const timer = window.setTimeout(() => {
      void checkDuplicate("sku", sku);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [open, form.sku, checkDuplicate]);

  // Debounced Barcode uniqueness check
  useEffect(() => {
    if (!open || form.hasVariants) return;
    const barcode = String(form.barcode || "").trim();
    if (!barcode) {
      setDuplicateWarnings((prev) => ({ ...prev, barcodeConflict: null }));
      return;
    }
    const timer = window.setTimeout(() => {
      void checkDuplicate("barcode", barcode);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [open, form.barcode, form.hasVariants, checkDuplicate]);

  const updateHsnCode = (rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, "").slice(0, 8);
    setForm((current: any) => {
      const next = { ...current, hsnCode: digitsOnly };
      const rule = gstRules
        .filter(
          (item: any) =>
            item.ruleType === "TAX_RATE" &&
            item.status === "ACTIVE" &&
            item.hsnOrSacPattern &&
            item.taxRatePercent != null &&
            digitsOnly.startsWith(String(item.hsnOrSacPattern)),
        )
        .sort(
          (a: any, b: any) =>
            String(b.hsnOrSacPattern).length - String(a.hsnOrSacPattern).length,
        )[0];
      const tax = rule
        ? taxes.find(
            (item: any) =>
              Math.abs(Number(item.rate) - Number(rule.taxRatePercent)) < 0.001,
          )
        : null;
      const existingStdTaxId =
        current.variantDefaults?.taxRateId || current.taxRateId;
      if (!tax || (manualTaxSelected && existingStdTaxId)) {
        return next;
      }
      return {
        ...next,
        taxRateId: tax.id,
        variantDefaults: {
          ...(current.variantDefaults || current.variants?.[0] || {}),
          taxRateId: tax.id,
        },
        variants: (current.variants || []).map((variant: any) => ({
          ...variant,
          taxRateId: variant.taxRateId || tax.id,
        })),
      };
    });
  };

  const standardVariant =
    form.variantDefaults || form.variants?.[0] || emptyVariant(form.taxRateId);

  const updateStandardField = (key: string, value: any) => {
    if (key === "taxRateId") setManualTaxSelected(true);
    setForm((current: any) => {
      const std =
        current.variantDefaults ||
        current.variants?.[0] ||
        emptyVariant(current.taxRateId);
      const nextStd = { ...std, [key]: value };
      return {
        ...current,
        ...(key === "taxRateId" ? { taxRateId: value } : {}),
        variantDefaults: nextStd,
        variants: current.hasVariants
          ? current.variants
          : [nextStd, ...(current.variants || []).slice(1)],
      };
    });
  };

  const handleImageUpload = (file?: File) => {
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 1024 * 1024
    ) {
      toast({
        type: "error",
        title: "Unsupported file",
        message: "Please choose a PNG, JPG, or WebP image up to 1 MB.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      setForm((current: any) => ({ ...current, imageUrl: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const applyToggleVariants = (
    nextHasVariants: boolean,
    discardExistingVariants = false,
  ) => {
    setForm((current: any) => {
      const seededStandard =
        current.variantDefaults ||
        current.variants?.[0] ||
        emptyVariant(current.taxRateId);
      if (nextHasVariants) {
        const existingGenerated = (current.variants || []).filter(
          (v: any) =>
            Boolean(v.combinationKey) || (current.variants || []).length > 1,
        );
        return {
          ...current,
          hasVariants: true,
          variantDefaults: seededStandard,
          variants: existingGenerated.length > 0 ? current.variants : [],
        };
      }
      return {
        ...current,
        hasVariants: false,
        variantDefaults: seededStandard,
        attributeDefinitions: discardExistingVariants
          ? []
          : current.attributeDefinitions,
        variants: [seededStandard],
      };
    });
  };

  const existingVariantCount =
    (form.variants || []).filter((v: any) => Boolean(v.combinationKey))
      .length || (form.attributeDefinitions || []).length;

  const handleToggleVariants = (nextHasVariants: boolean) => {
    if (!nextHasVariants && existingVariantCount > 0) {
      setConfirmToggleOffOpen(true);
      return;
    }
    applyToggleVariants(nextHasVariants);
  };

  const allErrors = useMemo(
    () => validateProductForm(form, duplicateWarnings),
    [form, duplicateWarnings],
  );

  const visibleError = (key: keyof ProductFormErrors) =>
    submitted || touched[key] ? allErrors[key] : undefined;

  const selectedStdTax = taxes.find(
    (t: any) => t.id === (standardVariant.taxRateId || form.taxRateId),
  );
  const isZeroGst = selectedStdTax ? Number(selectedStdTax.rate) === 0 : false;

  const barcodeCheckWarning = !form.hasVariants
    ? getBarcodeCheckDigitWarning(form.barcode || "")
    : undefined;
  const retailBelowPurchaseWarning =
    standardVariant.purchasePrice !== "" &&
    standardVariant.retailPrice !== "" &&
    Number(standardVariant.retailPrice) < Number(standardVariant.purchasePrice)
      ? "Retail price is below Purchase price."
      : undefined;

  const focusAndScroll = (el: HTMLElement | null | undefined) => {
    if (!el) return;
    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    el.focus();
  };

  const focusFirstInvalidField = (errors: ProductFormErrors) => {
    const order: Array<{
      key: keyof ProductFormErrors;
      focus: () => void;
      inOptional?: boolean;
    }> = [
      { key: "name", focus: () => focusAndScroll(nameInputRef.current) },
      {
        key: "unitId",
        focus: () => {
          const btn = unitContainerRef.current?.querySelector("button, input");
          if (btn instanceof HTMLElement) focusAndScroll(btn);
        },
      },
      { key: "sku", focus: () => focusAndScroll(skuInputRef.current) },
      { key: "barcode", focus: () => focusAndScroll(barcodeInputRef.current) },
      { key: "hsnCode", focus: () => focusAndScroll(hsnInputRef.current) },
      { key: "purchasePrice", focus: () => focusAndScroll(purchaseInputRef.current) },
      { key: "mrp", focus: () => focusAndScroll(mrpInputRef.current) },
      { key: "retailPrice", focus: () => focusAndScroll(retailInputRef.current) },
      {
        key: "minStockLevel",
        focus: () => focusAndScroll(minStockInputRef.current),
        inOptional: true,
      },
    ];
    const match = order.find((item) => Boolean(errors[item.key]));
    if (!match) return;
    if (match.inOptional && !optionalOpen) {
      setOptionalOpen(true);
      window.setTimeout(() => match.focus(), 80);
    } else {
      match.focus();
    }
  };

  const handleCloseRequest = () => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
    if (triggerRef?.current) {
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    }
  };

  const selectedBranchIds: string[] = Array.isArray(form.branchIds)
    ? form.branchIds
    : [];
  const canSelectBranches = isHeadOffice || branches.length > 1;
  const branchSelectionError =
    !editing && canSelectBranches && branches.length > 0 && (submitted || touched.branchIds) && selectedBranchIds.length === 0
      ? "Select at least one branch"
      : undefined;

  const submitWithMode = async (addAnother: boolean) => {
    setSubmitted(true);
    const errors = validateProductForm(form, duplicateWarnings);
    if (
      !editing &&
      canSelectBranches &&
      branches.length > 0 &&
      selectedBranchIds.length === 0
    ) {
      return;
    }
    if (Object.keys(errors).length > 0) {
      focusFirstInvalidField(errors);
      return;
    }
    if (form.unitId && typeof window !== "undefined") {
      try {
        localStorage.setItem(LAST_UNIT_STORAGE_KEY, form.unitId);
      } catch {
        // ignore storage errors
      }
    }
    const ok = await onSave({ addAnother });
    if (ok && addAnother) {
      setTouched({});
      setSubmitted(false);
      setManualTaxSelected(false);
      setDuplicateWarnings({});
      window.setTimeout(() => {
        initialSnapshotRef.current = buildSnapshot(form);
        nameInputRef.current?.focus();
      }, 60);
    } else if (ok && !addAnother && triggerRef?.current) {
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    }
  };

  const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void submitWithMode(false);
    }
  };

  const unitOptions = useMemo(
    () =>
      units.map((u: any) => ({
        value: u.id,
        label: `${u.symbol} - ${u.name}`,
      })),
    [units],
  );

  const categoryOptions = useMemo(
    () => [
      { value: "", label: "Uncategorized" },
      ...categories.map((c: any) => ({ value: c.id, label: c.name })),
    ],
    [categories],
  );

  return (
    <>
      <Modal
        isOpen={open}
        onClose={handleCloseRequest}
        title={editing ? "Edit product" : "Add product"}
        description={
          editing
            ? "Update product details, pricing, tax and stock."
            : "Create a product and set its price, tax and stock details."
        }
        maxWidth="3xl"
        panelClassName="max-h-[90dvh] flex flex-col overflow-hidden p-0"
        bodyClassName="min-h-0 flex flex-col overflow-hidden !p-0"
        titleClassName="!text-lg !font-semibold"
        descriptionClassName="!text-xs !text-text-secondary"
        headerClassName="!px-6 !py-4"
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submitWithMode(false);
          }}
          onKeyDown={handleFormKeyDown}
          className="flex min-h-0 flex-col"
        >
          <div className="min-h-0 overflow-y-auto overscroll-contain px-6 pt-5 pb-6 [scrollbar-gutter:stable] [contain:paint] [overflow-anchor:auto]">
            <div className="space-y-6">
              <FormGrid>
                <Field
                  id="product-name"
                  label="Product name"
                  required={PRODUCT_FIELD_SCHEMA.name.required}
                  optional={!PRODUCT_FIELD_SCHEMA.name.required}
                  error={visibleError("name")}
                  className="sm:col-span-2"
                >
                  {({ id, describedBy, invalid }) => (
                    <Input
                      ref={nameInputRef}
                      id={id}
                      value={form.name || ""}
                      placeholder="e.g. Cotton Shirt - White"
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={FORM_CONTROL_CLASS}
                      onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                      onChange={(e) =>
                        setForm((c: any) => ({ ...c, name: e.target.value }))
                      }
                    />
                  )}
                </Field>

                {!editing && branches.length > 0 && (
                  <Field
                    id="product-branches"
                    label="Branches"
                    required
                    error={branchSelectionError}
                    className="sm:col-span-2"
                  >
                    <div className="flex flex-wrap gap-2">
                      {branches.map((branch: any) => {
                        const checked = selectedBranchIds.includes(branch.id);
                        return (
                          <button
                            key={branch.id}
                            type="button"
                            aria-pressed={checked}
                            disabled={!canSelectBranches || branches.length === 1}
                            onClick={() => {
                              if (!canSelectBranches || branches.length === 1) return;
                              setTouched((t) => ({ ...t, branchIds: true }));
                              setForm((c: any) => {
                                const current: string[] = Array.isArray(c.branchIds)
                                  ? c.branchIds
                                  : [];
                                const next = current.includes(branch.id)
                                  ? current.filter((id) => id !== branch.id)
                                  : [...current, branch.id];
                                return { ...c, branchIds: next };
                              });
                            }}
                            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70 ${
                              checked
                                ? "border-accent bg-accent/10 text-accent"
                                : "border-border bg-surface text-text-secondary hover:text-text-primary"
                            }`}
                          >
                            <span>{branch.name}</span>
                            {branch.code ? (
                              <span className="font-mono text-[11px] opacity-75">
                                ({branch.code})
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                )}

                <Field
                  id="product-category"
                  label="Category"
                  required={PRODUCT_FIELD_SCHEMA.categoryId.required}
                  optional={!PRODUCT_FIELD_SCHEMA.categoryId.required}
                >
                  <SearchableSelect
                    value={form.categoryId || ""}
                    options={categoryOptions}
                    placeholder="Select category"
                    searchPlaceholder="Search category..."
                    className={FORM_CONTROL_CLASS}
                    searchInputClassName={FORM_CONTROL_CLASS}
                    onChange={(categoryId) =>
                      setForm((c: any) => ({ ...c, categoryId }))
                    }
                  />
                </Field>

                <div ref={unitContainerRef}>
                  <Field
                    id="product-unit"
                    label="Unit"
                    required={PRODUCT_FIELD_SCHEMA.unitId.required}
                    optional={!PRODUCT_FIELD_SCHEMA.unitId.required}
                    error={visibleError("unitId")}
                  >
                    {({ describedBy, invalid }) => (
                      <SearchableSelect
                        value={form.unitId || ""}
                        options={unitOptions}
                        placeholder="Select unit"
                        searchPlaceholder="Search unit..."
                        aria-invalid={invalid}
                        aria-describedby={describedBy}
                        className={FORM_CONTROL_CLASS}
                        searchInputClassName={FORM_CONTROL_CLASS}
                        onChange={(unitId) => {
                          setTouched((t) => ({ ...t, unitId: true }));
                          setForm((c: any) => ({ ...c, unitId }));
                        }}
                      />
                    )}
                  </Field>
                </div>

                <Field
                  id="product-sku"
                  label="SKU"
                  required={PRODUCT_FIELD_SCHEMA.sku.required}
                  optional={!PRODUCT_FIELD_SCHEMA.sku.required}
                  labelTooltip="Uppercase A-Z, 0-9, - and _"
                  error={visibleError("sku")}
                >
                  {({ id, describedBy, invalid }) => (
                    <Input
                      ref={skuInputRef}
                      id={id}
                      value={form.sku || ""}
                      placeholder="e.g. SHIRT-WHT-001"
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={`${FORM_CONTROL_CLASS} font-mono`}
                      onBlur={() => {
                        setTouched((t) => ({ ...t, sku: true }));
                        void checkDuplicate("sku", form.sku || "");
                      }}
                      onChange={(e) =>
                        setForm((c: any) => ({
                          ...c,
                          sku: sanitizeSku(e.target.value),
                        }))
                      }
                      suffixIcon={
                        <button
                          type="button"
                          title="Generate SKU from category & name"
                          aria-label="Generate SKU"
                          onClick={() => {
                            const cat =
                              categories.find((c) => c.id === form.categoryId)
                                ?.name || "";
                            const nextSku = generateSkuFromParts(
                              cat,
                              form.name || "",
                            );
                            setForm((c: any) => ({ ...c, sku: nextSku }));
                            setTouched((t) => ({ ...t, sku: true }));
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium text-accent hover:bg-accent/10"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Generate</span>
                        </button>
                      }
                    />
                  )}
                </Field>

                <Field
                  id="product-barcode"
                  label="Barcode"
                  required={PRODUCT_FIELD_SCHEMA.barcode.required && !form.hasVariants}
                  optional={!PRODUCT_FIELD_SCHEMA.barcode.required}
                  error={visibleError("barcode")}
                  warning={barcodeCheckWarning}
                >
                  {({ id, describedBy, invalid }) => (
                    <Input
                      ref={barcodeInputRef}
                      id={id}
                      value={form.barcode || ""}
                      disabled={Boolean(form.hasVariants)}
                      placeholder={
                        form.hasVariants
                          ? "Set per variant"
                          : "e.g. 8901234567890"
                      }
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={`${FORM_CONTROL_CLASS} font-mono`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                        }
                      }}
                      onBlur={() => {
                        setTouched((t) => ({ ...t, barcode: true }));
                        if (!form.hasVariants) {
                          void checkDuplicate("barcode", form.barcode || "");
                        }
                      }}
                      onChange={(e) =>
                        setForm((c: any) => ({
                          ...c,
                          barcode: e.target.value.replace(/\D/g, ""),
                        }))
                      }
                      suffixIcon={
                        !form.hasVariants ? (
                          <button
                            type="button"
                            title="Generate EAN-13 barcode"
                            aria-label="Generate barcode"
                            onClick={() => {
                              const code = generateEan13Barcode();
                              setForm((c: any) => ({ ...c, barcode: code }));
                              setTouched((t) => ({ ...t, barcode: true }));
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium text-accent hover:bg-accent/10"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Generate</span>
                          </button>
                        ) : undefined
                      }
                    />
                  )}
                </Field>

                <Field
                  id="product-hsn"
                  label="HSN code"
                  required={PRODUCT_FIELD_SCHEMA.hsnCode.required}
                  optional={!PRODUCT_FIELD_SCHEMA.hsnCode.required}
                  labelTooltip="4, 6 or 8 digits"
                  error={visibleError("hsnCode")}
                >
                  {({ id, describedBy, invalid }) => (
                    <Input
                      ref={hsnInputRef}
                      id={id}
                      value={form.hsnCode || ""}
                      inputMode="numeric"
                      placeholder="e.g. 6205"
                      aria-invalid={invalid}
                      aria-describedby={describedBy}
                      className={`${FORM_CONTROL_CLASS} font-mono`}
                      onBlur={() =>
                        setTouched((t) => ({ ...t, hsnCode: true }))
                      }
                      onChange={(e) => updateHsnCode(e.target.value)}
                    />
                  )}
                </Field>

                <Field
                  id="product-gst-chip"
                  label="GST preview"
                >
                  <div
                    id="product-gst-chip"
                    className="flex h-10 items-center rounded-md bg-surface-secondary/70 px-3 text-sm"
                  >
                    {hsnTaxRate ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        GST {Number(hsnTaxRate.tax.rate)}%
                      </span>
                    ) : (
                      <span className="text-text-secondary">
                        No rule found - choose GST manually
                      </span>
                    )}
                  </div>
                </Field>
              </FormGrid>

              {/* Variants Toggle + Pricing / Builder */}
              <FormSection
                title="Pricing & variants"
                description="Set single pricing or configure multiple product options."
              >
                <div>
                  <SegmentedControl<"single" | "multiple">
                    id="product-variant-mode"
                    ariaLabel="Pricing mode"
                    ariaControls="standard-variant-region variant-builder-region"
                    disabled={Boolean(product?.hasVariants)}
                    value={form.hasVariants ? "multiple" : "single"}
                    onChange={(nextMode) =>
                      handleToggleVariants(nextMode === "multiple")
                    }
                    options={[
                      { value: "single", label: "Single item" },
                      { value: "multiple", label: "Multiple options" },
                    ]}
                  />
                </div>
                <div ref={standardRegionRef}>
                  <Collapse
                    id="standard-variant-region"
                    ariaLabelledBy="standard-variant-heading"
                    open={!form.hasVariants}
                  >
                    <div className="space-y-5">
                      <FormGrid className="sm:grid-cols-3">
                        <Field
                          id="std-purchase-price"
                          label="Purchase price"
                          required={PRODUCT_FIELD_SCHEMA.purchasePrice.required}
                          optional={!PRODUCT_FIELD_SCHEMA.purchasePrice.required}
                          error={visibleError("purchasePrice")}
                        >
                          {({ id, describedBy, invalid }) => (
                            <Input
                              ref={purchaseInputRef}
                              id={id}
                              type="text"
                              inputMode="decimal"
                              prefixIcon={
                                <span className="text-xs font-medium text-text-secondary">
                                  ₹
                                </span>
                              }
                              value={standardVariant.purchasePrice ?? ""}
                              placeholder="0.00"
                              aria-invalid={invalid}
                              aria-describedby={describedBy}
                              className={`${FORM_CONTROL_CLASS} tabular-nums`}
                              onBlur={() => {
                                setTouched((t) => ({
                                  ...t,
                                  purchasePrice: true,
                                }));
                                updateStandardField(
                                  "purchasePrice",
                                  formatMoneyOnBlur(
                                    standardVariant.purchasePrice,
                                  ),
                                );
                              }}
                              onChange={(e) =>
                                updateStandardField(
                                  "purchasePrice",
                                  e.target.value.replace(/[^0-9.]/g, ""),
                                )
                              }
                            />
                          )}
                        </Field>

                        <Field
                          id="std-mrp"
                          label="MRP"
                          required={PRODUCT_FIELD_SCHEMA.mrp.required}
                          optional={!PRODUCT_FIELD_SCHEMA.mrp.required}
                          error={visibleError("mrp")}
                        >
                          {({ id, describedBy, invalid }) => (
                            <Input
                              ref={mrpInputRef}
                              id={id}
                              type="text"
                              inputMode="decimal"
                              prefixIcon={
                                <span className="text-xs font-medium text-text-secondary">
                                  ₹
                                </span>
                              }
                              value={standardVariant.mrp ?? ""}
                              placeholder="0.00"
                              aria-invalid={invalid}
                              aria-describedby={describedBy}
                              className={`${FORM_CONTROL_CLASS} tabular-nums`}
                              onBlur={() => {
                                setTouched((t) => ({ ...t, mrp: true }));
                                updateStandardField(
                                  "mrp",
                                  formatMoneyOnBlur(standardVariant.mrp),
                                );
                              }}
                              onChange={(e) =>
                                updateStandardField(
                                  "mrp",
                                  e.target.value.replace(/[^0-9.]/g, ""),
                                )
                              }
                            />
                          )}
                        </Field>

                        <Field
                          id="std-retail-price"
                          label="Retail price"
                          required={PRODUCT_FIELD_SCHEMA.retailPrice.required}
                          optional={!PRODUCT_FIELD_SCHEMA.retailPrice.required}
                          error={visibleError("retailPrice")}
                          warning={retailBelowPurchaseWarning}
                        >
                          {({ id, describedBy, invalid }) => (
                            <Input
                              ref={retailInputRef}
                              id={id}
                              type="text"
                              inputMode="decimal"
                              prefixIcon={
                                <span className="text-xs font-medium text-text-secondary">
                                  ₹
                                </span>
                              }
                              value={standardVariant.retailPrice ?? ""}
                              placeholder="0.00"
                              aria-invalid={invalid}
                              aria-describedby={describedBy}
                              className={`${FORM_CONTROL_CLASS} tabular-nums`}
                              onBlur={() => {
                                setTouched((t) => ({
                                  ...t,
                                  retailPrice: true,
                                }));
                                updateStandardField(
                                  "retailPrice",
                                  formatMoneyOnBlur(
                                    standardVariant.retailPrice,
                                  ),
                                );
                              }}
                              onChange={(e) =>
                                updateStandardField(
                                  "retailPrice",
                                  e.target.value.replace(/[^0-9.]/g, ""),
                                )
                              }
                            />
                          )}
                        </Field>
                      </FormGrid>

                      <FormGrid>
                        <Field id="std-gst-rate" label="GST rate">
                          <Select
                            id="std-gst-rate"
                            className={FORM_CONTROL_CLASS}
                            value={
                              standardVariant.taxRateId || form.taxRateId || ""
                            }
                            disabled={!taxes.length}
                            onChange={(e) =>
                              updateStandardField("taxRateId", e.target.value)
                            }
                          >
                            <option value="">
                              {taxes.length
                                ? "Select GST rate"
                                : "No GST rates configured"}
                            </option>
                            {taxes.map((tax: any) => (
                              <option key={tax.id} value={tax.id}>
                                {tax.name}
                              </option>
                            ))}
                          </Select>
                        </Field>

                        {!isZeroGst ? (
                          <Field
                            id="std-tax-inclusive"
                            label="Tax calculation"
                            hint={
                              standardVariant.isTaxInclusive
                                ? "Retail price already includes GST"
                                : "GST is added on top of retail price"
                            }
                          >
                            <SegmentedControl<"exclusive" | "inclusive">
                              id="std-tax-inclusive"
                              ariaLabel="Tax calculation"
                              fullWidth
                              value={
                                standardVariant.isTaxInclusive
                                  ? "inclusive"
                                  : "exclusive"
                              }
                              onChange={(val) =>
                                updateStandardField(
                                  "isTaxInclusive",
                                  val === "inclusive",
                                )
                              }
                              options={[
                                { value: "exclusive", label: "Tax exclusive" },
                                { value: "inclusive", label: "Tax inclusive" },
                              ]}
                            />
                          </Field>
                        ) : (
                          <Field
                            id="std-tax-inclusive"
                            label="Tax calculation"
                          >
                            <div className="flex h-10 items-center text-xs text-text-tertiary">
                              No tax applies at 0%
                            </div>
                          </Field>
                        )}
                      </FormGrid>
                    </div>
                  </Collapse>
                </div>

                <div ref={builderRegionRef}>
                  <Collapse
                    id="variant-builder-region"
                    ariaLabelledBy="variant-builder-heading"
                    open={Boolean(form.hasVariants)}
                  >
                    {variantBuilder}
                  </Collapse>
                </div>
              </FormSection>

              {/* Optional settings (collapsible) */}
              <section className="border-t border-border/70 pt-6">
                <button
                  type="button"
                  aria-expanded={optionalOpen}
                  onClick={() => setOptionalOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                >
                  <div>
                    <h4 className="text-sm font-semibold text-text-primary">
                      Optional settings
                    </h4>
                    <p className="mt-1 text-sm text-text-secondary">
                      Minimum stock threshold, product image and description
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-text-secondary transition-transform duration-200 ${
                      optionalOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                <Collapse open={optionalOpen}>
                  <div className="pt-4">
                    <FormGrid>
                      {!form.hasVariants ? (
                        <Field
                          id="product-min-stock"
                          label="Minimum stock"
                          required={PRODUCT_FIELD_SCHEMA.minStockLevel.required}
                          optional={!PRODUCT_FIELD_SCHEMA.minStockLevel.required}
                          error={visibleError("minStockLevel")}
                        >
                          {({ id, describedBy, invalid }) => (
                            <Input
                              ref={minStockInputRef}
                              id={id}
                              type="number"
                              min="0"
                              step={formUnitStep}
                              value={form.minStockLevel ?? ""}
                              placeholder="0"
                              aria-invalid={invalid}
                              aria-describedby={describedBy}
                              className={FORM_CONTROL_CLASS}
                              onBlur={() =>
                                setTouched((t) => ({
                                  ...t,
                                  minStockLevel: true,
                                }))
                              }
                              onChange={(e) =>
                                setForm((c: any) => ({
                                  ...c,
                                  minStockLevel: e.target.value,
                                }))
                              }
                            />
                          )}
                        </Field>
                      ) : (
                        <Field
                          id="product-min-stock-info"
                          label="Minimum stock"
                          optional
                        >
                          <div className="flex h-10 items-center rounded-lg border border-border bg-surface-secondary/40 px-3 text-xs text-text-secondary">
                            Set per variant above
                          </div>
                        </Field>
                      )}

                      <Field
                        id="product-image"
                        label="Product image"
                        required={PRODUCT_FIELD_SCHEMA.imageUrl.required}
                        optional={!PRODUCT_FIELD_SCHEMA.imageUrl.required}
                      >
                        <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-border bg-surface px-2.5">
                          <label className="flex cursor-pointer items-center gap-2 text-xs text-text-primary hover:text-accent">
                            {form.imageUrl ? (
                              <img
                                src={form.imageUrl}
                                alt="Product preview"
                                className="h-6 w-6 rounded object-cover"
                              />
                            ) : (
                              <Upload className="h-4 w-4 text-text-tertiary" />
                            )}
                            <span>
                              {form.imageUrl ? "Replace image" : "Upload image"}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              aria-label="Upload product image"
                              className="sr-only"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                handleImageUpload(file);
                              }}
                            />
                          </label>
                          {form.imageUrl && (
                            <button
                              type="button"
                              className="text-xs font-medium text-danger hover:underline"
                              onClick={() =>
                                setForm((c: any) => ({ ...c, imageUrl: "" }))
                              }
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </Field>

                      <Field
                        id="product-description"
                        label="Description"
                        optional
                        className="sm:col-span-2"
                      >
                        <Input
                          id="product-description"
                          value={form.description || ""}
                          placeholder="Short notes or specifications"
                          className={FORM_CONTROL_CLASS}
                          onChange={(e) =>
                            setForm((c: any) => ({
                              ...c,
                              description: e.target.value,
                            }))
                          }
                        />
                      </Field>
                    </FormGrid>
                  </div>
                </Collapse>
              </section>
            </div>
          </div>

          {/* Full-bleed pinned footer */}
          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-surface px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseRequest}
              className="h-10 w-full sm:w-auto"
            >
              Cancel
            </Button>
            {!editing && (
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={() => void submitWithMode(true)}
                className="h-10 w-full sm:w-auto"
              >
                {submitting && (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                )}
                Save & add another
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={submitting}
              className="h-10 w-full sm:w-auto"
            >
              {editing ? "Save changes" : "Save product"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={confirmToggleOffOpen}
        onClose={() => setConfirmToggleOffOpen(false)}
        title="Remove variants?"
        description={`Switching off will remove ${existingVariantCount} ${
          existingVariantCount === 1 ? "variant" : "variants"
        }. Continue?`}
        maxWidth="sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmToggleOffOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setConfirmToggleOffOpen(false);
              applyToggleVariants(false, true);
            }}
          >
            Remove variants
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        title="Discard changes?"
        description="You have unsaved changes. Closing now will discard them."
        maxWidth="sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmDiscardOpen(false)}
          >
            Keep editing
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setConfirmDiscardOpen(false);
              onClose();
              if (triggerRef?.current) {
                window.setTimeout(() => triggerRef.current?.focus(), 0);
              }
            }}
          >
            Discard changes
          </Button>
        </div>
      </Modal>
    </>
  );
}
