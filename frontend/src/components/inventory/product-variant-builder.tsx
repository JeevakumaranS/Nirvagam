"use client";

import React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";

export const emptyProductVariant = (taxRateId = "") => ({
  attributes: {},
  purchasePrice: "",
  mrp: "",
  retailPrice: "",
  minStockLevel: "",
  taxRateId,
  isTaxInclusive: false,
});

export function VariantPriceTaxFields({ variant, update, taxes, hsnTaxRateId }: any) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input
          label="Purchase price"
          type="number"
          min="0"
          value={variant.purchasePrice ?? ""}
          onChange={(event) =>
            update(
              "purchasePrice",
              event.target.value === "" ? "" : Number(event.target.value),
            )
          }
        />
        <Input
          label="MRP"
          type="number"
          min="0"
          value={variant.mrp ?? ""}
          onChange={(event) =>
            update(
              "mrp",
              event.target.value === "" ? "" : Number(event.target.value),
            )
          }
        />
        <Input
          label="Retail price"
          required
          type="number"
          min="0"
          value={variant.retailPrice ?? ""}
          onChange={(event) =>
            update(
              "retailPrice",
              event.target.value === "" ? "" : Number(event.target.value),
            )
          }
        />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select
          label={hsnTaxRateId ? "GST rate (from HSN)" : "GST rate *"}
          value={hsnTaxRateId || variant.taxRateId || ""}
          disabled={!taxes.length || Boolean(hsnTaxRateId)}
          onChange={(event) => update("taxRateId", event.target.value)}
        >
          <option value="">
            {taxes.length ? "Select GST rate" : "No GST rates configured"}
          </option>
          {taxes.map((tax: any) => (
            <option key={tax.id} value={tax.id}>
              {tax.name}
            </option>
          ))}
        </Select>
        <div className="space-y-1">
          <p className="text-xs font-medium text-text-primary">
            Tax calculation
          </p>
          <SegmentedControl<"exclusive" | "inclusive">
            ariaLabel="Tax calculation"
            fullWidth
            value={variant.isTaxInclusive ? "inclusive" : "exclusive"}
            onChange={(val) => update("isTaxInclusive", val === "inclusive")}
            options={[
              { value: "exclusive", label: "Tax exclusive" },
              { value: "inclusive", label: "Tax inclusive" },
            ]}
          />
          <p className="text-[11px] text-text-tertiary">
            {variant.isTaxInclusive
              ? "Retail price already includes GST"
              : "GST is added on top of retail price"}
          </p>
        </div>
      </div>
    </div>
  );
}

export function VariantBuilder({
  form,
  setForm,
  editing,
  product,
  branches,
  taxes,
  hsnTaxRateId,
  formUnitStep = "1",
}: any) {
  const { toast } = useToast();
  const definitions = form.attributeDefinitions || [];
  const variants = form.variants || [];
  const setDefinition = (index: number, key: string, value: string) => {
    setForm((current: any) => ({
      ...current,
      attributeDefinitions: current.attributeDefinitions.map(
        (definition: any, i: number) =>
          i === index ? { ...definition, [key]: value } : definition,
      ),
    }));
  };
  const combinationKey = (attributes: any) =>
    Object.entries(attributes || {})
      .sort(([a], [b]) =>
        a.localeCompare(b, undefined, { sensitivity: "base" }),
      )
      .map(
        ([key, value]) =>
          `${key.toLowerCase()}=${String(value).trim().toLowerCase()}`,
      )
      .join("&");
  const generate = () => {
    const parsed = definitions.map((definition: any) => ({
      name: String(definition.name || "").trim(),
      values: String(definition.values || "")
        .split(",")
        .map((value: string) => value.trim())
        .filter(Boolean),
    }));
    if (
      !parsed.length ||
      parsed.some(
        (definition: any) => !definition.name || !definition.values.length,
      )
    ) {
      toast({
        type: "warning",
        title: "Variant attributes required",
        message:
          "Enter each attribute name and at least one comma-separated value.",
      });
      return;
    }
    if (
      new Set(parsed.map((definition: any) => definition.name.toLowerCase()))
        .size !== parsed.length
    ) {
      toast({
        type: "warning",
        title: "Duplicate attribute",
        message: "Attribute names must be unique.",
      });
      return;
    }
    const combinations: any[] = [];
    const build = (index: number, attributes: any) => {
      if (index === parsed.length) {
        combinations.push(attributes);
        return;
      }
      const current = parsed[index];
      current.values.forEach((value: string) =>
        build(index + 1, { ...attributes, [current.name]: value }),
      );
    };
    build(0, {});
    const previous = new Map(
      variants.map((variant: any) => [
        combinationKey(variant.attributes),
        variant,
      ]),
    );
    const generated = combinations.map((attributes: any) => {
      const existing: any = previous.get(combinationKey(attributes));
      const suffix = Object.values(attributes)
        .join("-")
        .normalize("NFKD")
        .replace(/[^a-zA-Z0-9-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .toUpperCase();
      return (
        existing || {
          sku: `${String(form.sku || "PRODUCT").trim()}-${suffix}`,
          barcode: "",
          attributes,
          attributeSearch: Object.entries(attributes)
            .map(([key, value]) => `${key}: ${value}`)
            .join(" "),
          purchasePrice: Number(form.variantDefaults?.purchasePrice || 0),
          mrp: Number(form.variantDefaults?.mrp || 0),
          retailPrice: Number(form.variantDefaults?.retailPrice || 0),
          minStockLevel: Number(form.minStockLevel || 0),
          taxRateId:
            form.variantDefaults?.taxRateId ||
            form.taxRateId ||
            taxes.find((tax: any) => tax.isDefault)?.id ||
            taxes[0]?.id ||
            "",
          isTaxInclusive: Boolean(form.variantDefaults?.isTaxInclusive),
          imageUrl: "",
          isActive: true,
        }
      );
    });
    setForm((current: any) => ({
      ...current,
      attributeDefinitions: parsed.map((definition: any) => ({
        ...definition,
        values: definition.values.join(", "),
      })),
      variants: generated,
    }));
  };
  const updateVariant = (index: number, key: string, value: any) =>
    setForm((current: any) => ({
      ...current,
      variants: current.variants.map((variant: any, i: number) =>
        i === index ? { ...variant, [key]: value } : variant,
      ),
    }));
  const sourceBalances =
    product && !product.hasVariants
      ? (product.variants || [])
          .find((variant: any) => variant.name === "Standard")
          ?.stockBalances?.filter(
            (balance: any) => Number(balance.quantity) > 0,
          ) || []
      : [];
  const allocations = form.stockAllocations || [];
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {definitions.map((definition: any, index: number) => (
          <div
            key={index}
            className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
          >
            <Input
              label="Attribute name"
              value={definition.name}
              onChange={(event) =>
                setDefinition(index, "name", event.target.value)
              }
              placeholder="e.g. Size"
            />
            <Input
              label="Values (comma separated)"
              value={definition.values}
              onChange={(event) =>
                setDefinition(index, "values", event.target.value)
              }
              placeholder="e.g. Small, Medium, Large"
            />
            <Button
              type="button"
              size="sm"
              onClick={() =>
                setForm((current: any) => ({
                  ...current,
                  attributeDefinitions: current.attributeDefinitions.filter(
                    (_: any, i: number) => i !== index,
                  ),
                }))
              }
            >
              Remove
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              setForm((current: any) => ({
                ...current,
                attributeDefinitions: [
                  ...current.attributeDefinitions,
                  { name: "", values: "" },
                ],
              }))
            }
            icon={<Plus className="h-3.5 w-3.5" />}
          >
            Add attribute
          </Button>
          <Button type="button" size="sm" variant="primary" onClick={generate}>
            Generate combinations
          </Button>
        </div>
      </div>
      {variants.length > 0 && (
        <div className="space-y-3">
          <h5 className="text-xs font-medium text-text-primary">
            {variants.length} variant combinations
          </h5>
          {variants.map((variant: any, index: number) => (
            <div
              key={
                variant.id || `${combinationKey(variant.attributes)}-${index}`
              }
              className="space-y-3 rounded-lg border border-border bg-surface-secondary/30 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary">
                    {variant.attributeSearch ||
                      Object.entries(variant.attributes || {})
                        .map(([key, value]) => `${key}: ${value}`)
                        .join(" · ")}
                  </p>
                  <label className="mt-1 flex items-center gap-2 text-[11px] text-text-secondary">
                    <input
                      type="checkbox"
                      checked={variant.isActive !== false}
                      onChange={(event) =>
                        updateVariant(index, "isActive", event.target.checked)
                      }
                    />
                    Active
                  </label>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setForm((current: any) => ({
                      ...current,
                      variants: current.variants.filter(
                        (_: any, i: number) => i !== index,
                      ),
                    }))
                  }
                >
                  Remove
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  label="SKU"
                  required
                  value={variant.sku || ""}
                  onChange={(event) =>
                    updateVariant(index, "sku", event.target.value)
                  }
                />
                <Input
                  label="Barcode"
                  value={variant.barcode || ""}
                  onChange={(event) =>
                    updateVariant(index, "barcode", event.target.value)
                  }
                />
              </div>
              <VariantPriceTaxFields
                variant={variant}
                update={(key: string, value: any) =>
                  updateVariant(index, key, value)
                }
                taxes={taxes}
                hsnTaxRateId={hsnTaxRateId}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  label="Minimum stock"
                  type="number"
                  min="0"
                  step={formUnitStep}
                  value={variant.minStockLevel ?? ""}
                  onChange={(event) =>
                    updateVariant(
                      index,
                      "minStockLevel",
                      event.target.value === ""
                        ? ""
                        : Number(event.target.value),
                    )
                  }
                />
              </div>
              <Input
                label="Variant image URL (optional)"
                value={variant.imageUrl || ""}
                onChange={(event) =>
                  updateVariant(index, "imageUrl", event.target.value)
                }
              />
            </div>
          ))}
        </div>
      )}
      {editing && !product?.hasVariants && sourceBalances.length > 0 && (
        <div className="space-y-3 rounded-lg border border-warning/40 bg-warning-subtle/20 p-3">
          <div>
            <h5 className="text-xs font-semibold text-text-primary">
              Allocate existing stock
            </h5>
            <p className="mt-1 text-[11px] text-text-secondary">
              For each branch, allocations must add up to its current stock.
              Existing movement history is retained.
            </p>
          </div>
          {allocations.map((allocation: any, index: number) => (
            <div
              key={`${allocation.branchId}-${index}`}
              className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_auto]"
            >
              <Select
                label="Branch"
                value={allocation.branchId}
                onChange={(event) =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.map(
                      (item: any, i: number) =>
                        i === index
                          ? { ...item, branchId: event.target.value }
                          : item,
                    ),
                  }))
                }
              >
                <option value="">Select branch</option>
                {branches.map((branch: any) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Variant"
                value={allocation.sku}
                onChange={(event) =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.map(
                      (item: any, i: number) =>
                        i === index
                          ? { ...item, sku: event.target.value }
                          : item,
                    ),
                  }))
                }
              >
                <option value="">Select variant</option>
                {variants.map((variant: any) => (
                  <option key={variant.id || variant.sku} value={variant.sku}>
                    {variant.sku}
                  </option>
                ))}
              </Select>
              <Input
                label="Quantity"
                type="number"
                min="0"
                step={formUnitStep}
                value={allocation.quantity}
                onChange={(event) =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.map(
                      (item: any, i: number) =>
                        i === index
                          ? {
                              ...item,
                              quantity:
                                event.target.value === ""
                                  ? ""
                                  : Number(event.target.value),
                            }
                          : item,
                    ),
                  }))
                }
              />
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  setForm((current: any) => ({
                    ...current,
                    stockAllocations: current.stockAllocations.filter(
                      (_: any, i: number) => i !== index,
                    ),
                  }))
                }
              >
                Remove
              </Button>
            </div>
          ))}
          {sourceBalances.map(
            (balance: any) =>
              !allocations.some(
                (allocation: any) => allocation.branchId === balance.branchId,
              ) && (
                <div
                  key={balance.branchId}
                  className="text-[11px] text-text-secondary"
                >
                  {balance.branch?.name || "Branch"}: {Number(balance.quantity)}{" "}
                  units are not allocated.
                </div>
              ),
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              setForm((current: any) => ({
                ...current,
                stockAllocations: [
                  ...current.stockAllocations,
                  {
                    branchId: sourceBalances[0]?.branchId || "",
                    sku: "",
                    quantity: 0,
                  },
                ],
              }))
            }
          >
            Add allocation
          </Button>
        </div>
      )}
    </div>
  );
}
