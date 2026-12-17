"use client";

import React, { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { INDIAN_STATES } from "@/lib/indian-states";
import { validatePincodeForState } from "@/lib/indian-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { SearchableSelect } from "@/components/ui/searchable-select";

import {
  FORM_CONTROL_CLASS,
  Field,
  FormGrid,
  IndianPhoneInput,
} from "@/components/ui/form-primitives";

export { Field, FormGrid };

const CONTROL_CLASS = FORM_CONTROL_CLASS;
const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function FormSection({
  title,
  required = false,
  children,
}: {
  title: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 border-t border-border/70 pt-6 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold text-text-primary">
        {title}
        {required && (
          <span className="ml-1 text-danger" aria-hidden="true">
            *
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

const stateOptions = INDIAN_STATES.map((state) => ({
  value: state.code,
  label: state.name,
  sublabel: `GST code ${state.code}`,
  keywords: `${state.name} ${state.code}`,
}));

export function StateSelect({
  id,
  value,
  onChange,
  onBlur,
  describedBy,
  invalid = false,
  required = false,
  label = "State",
}: {
  id: string;
  value: string;
  onChange: (stateCode: string) => void;
  onBlur?: React.FocusEventHandler<HTMLButtonElement>;
  describedBy?: string;
  invalid?: boolean;
  required?: boolean;
  label?: string;
}) {
  return (
    <SearchableSelect
      id={id}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      aria-required={required}
      options={stateOptions}
      placeholder="e.g. Tamil Nadu"
      searchPlaceholder="e.g. Tamil Nadu"
      className={CONTROL_CLASS}
      searchInputClassName={CONTROL_CLASS}
    />
  );
}

function PartnerDialogFrame({
  isOpen,
  onClose,
  title,
  onSubmit,
  submitting,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  submitting: boolean;
  children: React.ReactNode;
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description="Partner details for billing and account records."
      maxWidth="lg"
      panelClassName="!max-h-[90dvh] flex flex-col overflow-hidden p-0"
      headerClassName="!items-start !px-6 !py-4"
      titleClassName="!text-sm"
      descriptionClassName="!mt-0.5 !truncate !text-sm !leading-5 !text-text-secondary"
      closeButtonClassName="mt-0.5 shrink-0"
      bodyClassName="!flex !min-h-0 !flex-col !overflow-hidden !p-0"
    >
      <form
        noValidate
        onSubmit={onSubmit}
        className="flex min-h-0 flex-col"
      >
        <div className="min-h-0 space-y-6 overflow-y-auto overscroll-contain px-6 pt-5 pb-6 [scrollbar-gutter:stable]">
          {children}
        </div>
        <footer className="shrink-0 border-t border-border bg-surface px-6 py-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="h-10 w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              className="h-10 w-full sm:w-auto"
            >
              {title.startsWith("Edit") ? "Save Changes" : "Save"}
            </Button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}

export interface BillingAddressForm {
  id: string;
  address: string;
  state: string;
  stateCode: string;
  city: string;
  pincode: string;
}

export interface CustomerPartnerFormData {
  name: string;
  phone: string;
  gstin: string;
  creditLimit: string;
  openingBalance: string;
  openingBalanceType: "DUE" | "ADVANCE";
  openingBalanceDate: string;
  billingAddresses: BillingAddressForm[];
}

export interface SupplierPartnerFormData {
  name: string;
  companyName: string;
  phone: string;
  gstin: string;
  addressStreet: string;
  city: string;
  state: string;
  stateCode: string;
  openingBalance: string;
  openingBalanceType: "DUE" | "ADVANCE";
  openingBalanceDate: string;
}

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

type FieldErrors = Record<string, string>;

function stateForCode(code: string) {
  return INDIAN_STATES.find((state) => state.code === code);
}

function isValidGstin(value: string) {
  return GSTIN_REGEX.test(value);
}

function focusFirstInvalid(errors: FieldErrors) {
  const firstInvalidId = Object.keys(errors).find((key) => errors[key]);
  if (!firstInvalidId) return;
  window.setTimeout(() => document.getElementById(firstInvalidId)?.focus(), 0);
}

function customerInitialValues(customer?: any) {
  const savedAddresses = Array.isArray(customer?.billingAddresses)
    ? customer.billingAddresses
    : [];
  const billingAddresses: BillingAddressForm[] = savedAddresses.length
    ? savedAddresses.map((address: any, index: number) => ({
        id: `billing-address-${index + 1}`,
        address: address.address || address.billingStreet || "",
        state: address.state || address.billingState || "",
        stateCode: address.stateCode || address.billingStateCode || "",
        city: address.city || (index === 0 ? customer.billingCity || "" : ""),
        pincode:
          address.pincode ||
          (index === 0 ? customer.billingPincode || "" : ""),
      }))
    : [
        {
          id: "billing-address-1",
          address: customer?.billingStreet || "",
          state: customer?.billingState || "",
          stateCode: customer?.billingStateCode || "",
          city: customer?.billingCity || "",
          pincode: customer?.billingPincode || "",
        },
      ];

  const rawOpening = Number(customer?.openingBalance ?? 0);
  return {
    name: customer?.name || "",
    phone: String(customer?.phone || "").replace(/\D/g, "").slice(-10),
    gstin: customer?.gstin || "",
    creditLimit: String(customer?.creditLimit ?? 0),
    openingBalance: String(Math.abs(rawOpening)),
    openingBalanceType: rawOpening < 0 ? ("ADVANCE" as const) : ("DUE" as const),
    openingBalanceDate: customer?.openingBalanceDate
      ? String(customer.openingBalanceDate).slice(0, 10)
      : todayIsoDate(),
    billingAddresses,
  };
}

function validateCustomer(
  form: CustomerPartnerFormData,
): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.name.trim()) errors["customer-name"] = "Customer name is required.";
  if (!/^\d{10}$/.test(form.phone)) {
    errors["customer-phone"] = "Enter a valid 10-digit number";
  }
  if (form.gstin && !isValidGstin(form.gstin)) {
    errors["customer-gstin"] = "Enter a valid 15-character GSTIN.";
  }
  const obNum = Number(form.openingBalance || 0);
  if (
    form.openingBalance !== "" &&
    (!Number.isFinite(obNum) || obNum < 0 || Math.abs(Math.round(obNum * 100) - obNum * 100) > 1e-6)
  ) {
    errors["customer-opening-balance"] = "Enter a valid non-negative amount (max 2 decimals).";
  } else if (obNum > 0 && !form.openingBalanceDate) {
    errors["customer-opening-balance-date"] = "As-of date is required.";
  }
  for (const address of form.billingAddresses) {
    if (!address.address.trim()) {
      errors[`customer-address-${address.id}`] = "Address is required.";
    }
    if (!address.stateCode || !address.state) {
      errors[`customer-state-${address.id}`] = "Select a state.";
    }
    const pincodeError = validatePincodeForState(
      address.pincode,
      address.stateCode,
      address.city,
      "Pincode",
    );
    if (pincodeError) {
      errors[`customer-pincode-${address.id}`] = pincodeError;
    }
  }
  return errors;
}

export function CustomerRegistrationDialog({
  isOpen,
  onClose,
  onSubmit,
  submitting = false,
  customer,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (form: CustomerPartnerFormData) => void | Promise<void>;
  submitting?: boolean;
  customer?: any;
}) {
  const [form, setForm] = useState(() => customerInitialValues(customer));
  const [errors, setErrors] = useState<FieldErrors>({});
  const nextAddressId = useRef(2);
  const [focusErrors, setFocusErrors] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initial = customerInitialValues(customer);
    setForm(initial);
    setErrors({});
    nextAddressId.current = initial.billingAddresses.length + 1;
    setFocusErrors(false);
  }, [customer, isOpen]);

  useEffect(() => {
    if (!focusErrors) return;
    focusFirstInvalid(errors);
    setFocusErrors(false);
  }, [errors, focusErrors]);

  const updateAddress = (id: string, patch: Partial<BillingAddressForm>) => {
    setForm((current) => ({
      ...current,
      billingAddresses: current.billingAddresses.map((address) =>
        address.id === id ? { ...address, ...patch } : address,
      ),
    }));
  };
  const clearError = (id: string) =>
    setErrors((current) => ({ ...current, [id]: "" }));
  const setFieldErrorFromBlur = (id: string) => {
    const nextErrors = validateCustomer(form);
    setErrors((current) => ({ ...current, [id]: nextErrors[id] || "" }));
  };

  const updateGstin = (value: string) => {
    const gstin = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
    setForm((current) => ({ ...current, gstin }));
    clearError("customer-gstin");
    const suggestedState = isValidGstin(gstin)
      ? stateForCode(gstin.slice(0, 2))
      : undefined;
    if (!suggestedState) return;
    setForm((current) => {
      if (!current.billingAddresses[0]) return current;
      const firstAddress = current.billingAddresses[0];
      if (firstAddress.state || firstAddress.stateCode) return current;
      return {
        ...current,
        billingAddresses: current.billingAddresses.map((address, index) =>
          index === 0
            ? {
                ...address,
                state: suggestedState.name,
                stateCode: suggestedState.code,
              }
            : address,
        ),
      };
    });
  };

  const handleSubmit: React.FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    const nextErrors = validateCustomer(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setFocusErrors(true);
      return;
    }
    void onSubmit({
      ...form,
      name: form.name.trim(),
      billingAddresses: form.billingAddresses.map((address) => ({
        ...address,
        address: address.address.trim(),
        city: address.city.trim(),
        pincode: address.pincode.trim(),
      })),
    });
  };

  const gstinStateCode = isValidGstin(form.gstin)
    ? form.gstin.slice(0, 2)
    : "";
  const firstAddress = form.billingAddresses[0];
  const stateWarning =
    gstinStateCode &&
    firstAddress?.stateCode &&
    gstinStateCode !== firstAddress.stateCode;

  return (
    <PartnerDialogFrame
      isOpen={isOpen}
      onClose={onClose}
      title={customer ? "Edit Customer" : "Register Customer (Debtor)"}
      onSubmit={handleSubmit}
      submitting={submitting}
    >
      <FormGrid>
        <Field
          id="customer-name"
          label="Customer name"
          required
          reserveErrorSpace
          error={errors["customer-name"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoFocus
              required
              maxLength={30}
              value={form.name}
              onChange={(event) => {
                setForm((current) => ({ ...current, name: event.target.value }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              placeholder="e.g. Ramesh Textiles"
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="customer-phone"
          label="Phone"
          required
          reserveErrorSpace
          error={errors["customer-phone"]}
        >
          {({ id, describedBy, invalid }) => (
            <IndianPhoneInput
              id={id}
              required
              value={form.phone}
              onChange={(phone) => {
                setForm((current) => ({ ...current, phone }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </Field>
        <Field
          id="customer-gstin"
          label="GSTIN"
          optional
          error={errors["customer-gstin"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              maxLength={15}
              value={form.gstin}
              onChange={(event) => updateGstin(event.target.value)}
              onBlur={() => setFieldErrorFromBlur(id)}
              placeholder="e.g. 33AAAAA0000A1Z5"
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </FormGrid>

      <FormSection title="Billing address" required>
        <div className="space-y-5">
          {form.billingAddresses.map((address, index) => {
            const addressId = `customer-address-${address.id}`;
            const stateId = `customer-state-${address.id}`;
            const cityId = `customer-city-${address.id}`;
            const pincodeId = `customer-pincode-${address.id}`;
            return (
              <div
                key={address.id}
                className={index > 0 ? "space-y-4 border-t border-border pt-5" : "space-y-4"}
              >
                {index > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-text-secondary">
                      Address {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          billingAddresses: current.billingAddresses.filter(
                            (item) => item.id !== address.id,
                          ),
                        }))
                      }
                      className="text-sm font-medium text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
                      aria-label={`Remove address ${index + 1}`}
                    >
                      Remove
                    </button>
                  </div>
                )}
                <FormGrid>
                  <Field
                    id={addressId}
                    label="Address line"
                    required
                    error={errors[addressId]}
                    className="sm:col-span-2"
                  >
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        required
                        maxLength={50}
                        value={address.address}
                        onChange={(event) => {
                          updateAddress(address.id, {
                            address: event.target.value,
                          });
                          clearError(id);
                        }}
                        onBlur={() => setFieldErrorFromBlur(id)}
                        placeholder="e.g. Door no., street, area"
                        className={CONTROL_CLASS}
                        aria-invalid={invalid}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>
                  <Field
                    id={stateId}
                    label="State"
                    required
                    error={errors[stateId]}
                  >
                    {({ id, describedBy, invalid }) => (
                      <StateSelect
                        id={id}
                        value={address.stateCode}
                        required
                        describedBy={describedBy}
                        invalid={invalid}
                        onBlur={() => setFieldErrorFromBlur(id)}
                        onChange={(stateCode) => {
                          const state = stateForCode(stateCode);
                          updateAddress(address.id, {
                            state: state?.name || "",
                            stateCode,
                          });
                          clearError(id);
                        }}
                      />
                    )}
                  </Field>
                  <Field id={`${stateId}-code`} label="State code">
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        value={address.stateCode}
                        readOnly
                        className={`${CONTROL_CLASS} bg-surface-secondary`}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>
                  <Field
                    id={cityId}
                    label="City"
                    optional
                  >
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        maxLength={30}
                        value={address.city}
                        onChange={(event) =>
                          updateAddress(address.id, {
                            city: event.target.value,
                          })
                        }
                        placeholder="e.g. Coimbatore"
                        className={CONTROL_CLASS}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>
                  <Field
                    id={pincodeId}
                    label="Pincode"
                    optional
                    error={errors[pincodeId]}
                  >
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        inputMode="numeric"
                        maxLength={6}
                        value={address.pincode}
                        onChange={(event) => {
                          updateAddress(address.id, {
                            pincode: event.target.value
                              .replace(/\D/g, "")
                              .slice(0, 6),
                          });
                          clearError(id);
                        }}
                        onBlur={() => setFieldErrorFromBlur(id)}
                        placeholder="e.g. 641012"
                        className={CONTROL_CLASS}
                        aria-invalid={invalid}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>
                </FormGrid>
              </div>
            );
          })}
        </div>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            const id = `billing-address-${nextAddressId.current++}`;
            setForm((current) => ({
              ...current,
              billingAddresses: [
                ...current.billingAddresses,
                {
                  id,
                  address: "",
                  state: "",
                  stateCode: "",
                  city: "",
                  pincode: "",
                },
              ],
            }));
          }}
          icon={<Plus className="h-4 w-4" />}
          className="w-full justify-start sm:w-auto"
        >
          Add another address
        </Button>
      </FormSection>

      {stateWarning && (
        <p role="status" className="text-sm text-warning">
          State differs from GSTIN state code
        </p>
      )}

      <FormGrid>
        <Field
          id="customer-credit-limit"
          label="Credit limit (₹)"
          optional
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="0 (no limit)"
              prefixIcon={<span className="text-sm text-text-secondary">₹</span>}
              value={form.creditLimit}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  creditLimit: event.target.value,
                }))
              }
              className={CONTROL_CLASS}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="customer-opening-balance"
          label="Opening balance (₹)"
          optional
          error={errors["customer-opening-balance"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              prefixIcon={<span className="text-sm text-text-secondary">₹</span>}
              value={form.openingBalance}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  openingBalance: event.target.value,
                }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="customer-opening-balance-type"
          label="Balance type"
          optional
        >
          {({ id, describedBy }) => (
            <select
              id={id}
              value={form.openingBalanceType}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  openingBalanceType: event.target.value as "DUE" | "ADVANCE",
                }))
              }
              aria-describedby={describedBy}
              className={`w-full rounded-lg border border-border bg-surface px-3 ${CONTROL_CLASS}`}
            >
              <option value="DUE">Receivable (Dr) — Customer owes us</option>
              <option value="ADVANCE">Advance (Cr) — Customer paid extra</option>
            </select>
          )}
        </Field>
        <Field
          id="customer-opening-balance-date"
          label="Opening balance as-of date"
          optional
          error={errors["customer-opening-balance-date"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              value={form.openingBalanceDate}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  openingBalanceDate: event.target.value,
                }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </FormGrid>
    </PartnerDialogFrame>
  );
}

function supplierInitialValues(supplier?: any): SupplierPartnerFormData {
  const gstin = supplier?.gstin || "";
  const gstinState = isValidGstin(gstin) ? stateForCode(gstin.slice(0, 2)) : undefined;
  const stateCode = supplier?.stateCode || gstinState?.code || "";
  const state = supplier?.state || stateForCode(stateCode)?.name || "";
  const rawOpening = Number(supplier?.openingBalance ?? 0);
  return {
    name: supplier?.name || "",
    companyName: supplier?.companyName || "",
    phone: String(supplier?.phone || "").replace(/\D/g, "").slice(-10),
    gstin,
    addressStreet: supplier?.addressStreet || "",
    city: supplier?.city || "",
    state,
    stateCode,
    openingBalance: String(Math.abs(rawOpening)),
    openingBalanceType: rawOpening < 0 ? ("ADVANCE" as const) : ("DUE" as const),
    openingBalanceDate: supplier?.openingBalanceDate
      ? String(supplier.openingBalanceDate).slice(0, 10)
      : todayIsoDate(),
  };
}

function validateSupplier(form: SupplierPartnerFormData): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.name.trim()) errors["supplier-name"] = "Supplier name is required.";
  if (!form.companyName.trim()) {
    errors["supplier-company"] = "Company name is required.";
  }
  if (!/^\d{10}$/.test(form.phone)) {
    errors["supplier-phone"] = "Enter a valid 10-digit number";
  }
  if (form.gstin && !isValidGstin(form.gstin)) {
    errors["supplier-gstin"] = "Enter a valid 15-character GSTIN.";
  }
  if (!form.state || !form.stateCode) {
    errors["supplier-state"] = "Select a state.";
  } else if (form.gstin && isValidGstin(form.gstin) && form.gstin.slice(0, 2) !== form.stateCode) {
    errors["supplier-state"] = "State must match the GSTIN state code.";
  }
  const obNum = Number(form.openingBalance || 0);
  if (
    form.openingBalance !== "" &&
    (!Number.isFinite(obNum) || obNum < 0 || Math.abs(Math.round(obNum * 100) - obNum * 100) > 1e-6)
  ) {
    errors["supplier-opening-balance"] = "Enter a valid non-negative amount (max 2 decimals).";
  } else if (obNum > 0 && !form.openingBalanceDate) {
    errors["supplier-opening-balance-date"] = "As-of date is required.";
  }
  return errors;
}

export function SupplierRegistrationDialog({
  isOpen,
  onClose,
  onSubmit,
  submitting = false,
  supplier,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (form: SupplierPartnerFormData) => void | Promise<void>;
  submitting?: boolean;
  supplier?: any;
}) {
  const [form, setForm] = useState(() => supplierInitialValues(supplier));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [focusErrors, setFocusErrors] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(supplierInitialValues(supplier));
    setErrors({});
    setFocusErrors(false);
  }, [isOpen, supplier]);

  useEffect(() => {
    if (!focusErrors) return;
    focusFirstInvalid(errors);
    setFocusErrors(false);
  }, [errors, focusErrors]);

  const clearError = (id: string) =>
    setErrors((current) => ({ ...current, [id]: "" }));
  const setFieldErrorFromBlur = (id: string) => {
    const nextErrors = validateSupplier(form);
    setErrors((current) => ({ ...current, [id]: nextErrors[id] || "" }));
  };

  const updateGstin = (value: string) => {
    const gstin = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
    setForm((current) => {
      const next = { ...current, gstin };
      if (
        !current.state &&
        !current.stateCode &&
        isValidGstin(gstin)
      ) {
        const state = stateForCode(gstin.slice(0, 2));
        if (state) {
          next.state = state.name;
          next.stateCode = state.code;
        }
      }
      return next;
    });
    clearError("supplier-gstin");
  };

  const handleSubmit: React.FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    const nextErrors = validateSupplier(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setFocusErrors(true);
      return;
    }
    void onSubmit({
      ...form,
      name: form.name.trim(),
      companyName: form.companyName.trim(),
      addressStreet: form.addressStreet.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      stateCode: form.stateCode.trim(),
    });
  };

  const gstinStateCode = isValidGstin(form.gstin) ? form.gstin.slice(0, 2) : "";
  const stateWarning =
    gstinStateCode && form.stateCode && gstinStateCode !== form.stateCode;

  return (
    <PartnerDialogFrame
      isOpen={isOpen}
      onClose={onClose}
      title={supplier ? "Edit Supplier" : "Register supplier (creditor)"}
      onSubmit={handleSubmit}
      submitting={submitting}
    >
      <FormGrid>
        <Field
          id="supplier-name"
          label="Supplier name"
          required
          error={errors["supplier-name"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoFocus
              required
              maxLength={50}
              value={form.name}
              onChange={(event) => {
                setForm((current) => ({ ...current, name: event.target.value }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              placeholder="e.g. Tirupur Cotton Mills"
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="supplier-company"
          label="Company name"
          required
          error={errors["supplier-company"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              required
              value={form.companyName}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  companyName: event.target.value,
                }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              placeholder="e.g. Tirupur Cotton Mills Pvt Ltd"
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="supplier-phone"
          label="Phone"
          required
          reserveErrorSpace
          error={errors["supplier-phone"]}
        >
          {({ id, describedBy, invalid }) => (
            <IndianPhoneInput
              id={id}
              required
              value={form.phone}
              onChange={(phone) => {
                setForm((current) => ({ ...current, phone }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </Field>
        <Field
          id="supplier-gstin"
          label="GSTIN"
          optional
          error={errors["supplier-gstin"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              maxLength={15}
              value={form.gstin}
              onChange={(event) => updateGstin(event.target.value)}
              onBlur={() => setFieldErrorFromBlur(id)}
              placeholder="e.g. 33AAAAA0000A1Z5"
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field id="supplier-address" label="Address" optional className="sm:col-span-2">
          {({ id, describedBy }) => (
            <Input
              id={id}
              maxLength={500}
              value={form.addressStreet}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  addressStreet: event.target.value,
                }))
              }
              placeholder="e.g. Tirupur Ring Road"
              className={CONTROL_CLASS}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field id="supplier-location" label="Location" optional className="sm:col-span-2">
          {({ id, describedBy }) => (
            <Input
              id={id}
              maxLength={30}
              value={form.city}
              onChange={(event) =>
                setForm((current) => ({ ...current, city: event.target.value }))
              }
              placeholder="e.g. Tirupur"
              className={CONTROL_CLASS}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="supplier-state"
          label="State"
          required
          error={errors["supplier-state"]}
        >
          {({ id, describedBy, invalid }) => (
            <StateSelect
              id={id}
              value={form.stateCode}
              required
              describedBy={describedBy}
              invalid={invalid}
              onBlur={() => setFieldErrorFromBlur(id)}
              onChange={(stateCode) => {
                const state = stateForCode(stateCode);
                setForm((current) => ({
                  ...current,
                  state: state?.name || "",
                  stateCode,
                }));
                clearError(id);
              }}
            />
          )}
        </Field>
        <Field id="supplier-state-code" label="State code">
          {({ id, describedBy }) => (
            <Input
              id={id}
              value={form.stateCode}
              readOnly
              className={`${CONTROL_CLASS} bg-surface-secondary`}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </FormGrid>

      {stateWarning && (
        <p role="status" className="text-sm text-warning">
          State differs from GSTIN state code
        </p>
      )}

      <FormGrid>
        <Field
          id="supplier-opening-balance"
          label="Opening balance (₹)"
          optional
          error={errors["supplier-opening-balance"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              prefixIcon={<span className="text-sm text-text-secondary">₹</span>}
              value={form.openingBalance}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  openingBalance: event.target.value,
                }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        <Field
          id="supplier-opening-balance-type"
          label="Balance type"
          optional
        >
          {({ id, describedBy }) => (
            <select
              id={id}
              value={form.openingBalanceType}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  openingBalanceType: event.target.value as "DUE" | "ADVANCE",
                }))
              }
              aria-describedby={describedBy}
              className={`w-full rounded-lg border border-border bg-surface px-3 ${CONTROL_CLASS}`}
            >
              <option value="DUE">Payable (Cr) — We owe supplier</option>
              <option value="ADVANCE">Advance (Dr) — We paid extra</option>
            </select>
          )}
        </Field>
        <Field
          id="supplier-opening-balance-date"
          label="Opening balance as-of date"
          optional
          error={errors["supplier-opening-balance-date"]}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              value={form.openingBalanceDate}
              onChange={(event) => {
                setForm((current) => ({
                  ...current,
                  openingBalanceDate: event.target.value,
                }));
                clearError(id);
              }}
              onBlur={() => setFieldErrorFromBlur(id)}
              className={CONTROL_CLASS}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </FormGrid>
    </PartnerDialogFrame>
  );
}
