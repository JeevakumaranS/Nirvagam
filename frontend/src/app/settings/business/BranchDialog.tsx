'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, X, AlertTriangle } from 'lucide-react';
import { INDIAN_STATES } from '@/lib/indian-states';
import { validatePincodeForState } from '@/lib/indian-validation';
import {
  branchCode as validateBranchCode,
  gstin as validateGstinFormat,
  gstinMatchesState,
  extractPanFromGstin,
  pan as validatePan,
  panMatchesGstin,
  email as validateEmail,
  phone as validatePhone,
  normalizePhoneDigits,
  normalizeTitleCase,
  detectCityMismatchWarning,
  getStateNameByCode,
} from './validators';

export interface BranchFormValues {
  name: string;
  code: string;
  gstin: string;
  pan: string;
  phone: string;
  email: string;
  addressLine1: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  isHeadOffice: boolean;
}

export interface BranchDialogProps {
  isOpen: boolean;
  editingBranchId: string | null;
  initialValues: BranchFormValues;
  existingCodes: string[];
  existingHeadOffice?: { id: string; name: string } | null;
  operatingStateCode: string;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (normalizedValues: BranchFormValues) => Promise<void> | void;
  canManageHeadOffice?: boolean;
}

const CONTROL_BASE =
  'w-full h-11 px-3 text-[15px] bg-surface text-text-primary rounded-lg border border-border placeholder:text-text-tertiary transition-shadow focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface disabled:opacity-50 disabled:bg-surface-secondary';

export function BranchDialog({
  isOpen,
  editingBranchId,
  initialValues,
  existingCodes,
  existingHeadOffice,
  operatingStateCode,
  submitting,
  onClose,
  onSubmit,
  canManageHeadOffice = true,
}: BranchDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState<BranchFormValues>(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setForm({
      ...initialValues,
      pan: initialValues.pan || extractPanFromGstin(initialValues.gstin) || '',
    });
    setErrors({});
    setTouched({});
  }, [initialValues, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      requestAnimationFrame(() => {
        firstInputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Focus trap inside <dialog>
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null);

    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const validateAll = (values: BranchFormValues): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!values.name.trim()) {
      next.name = 'Branch name is required.';
    }

    const codeRes = validateBranchCode(values.code, existingCodes);
    if (!codeRes.valid && codeRes.error) {
      next.code = codeRes.error;
    }

    if (values.gstin.trim()) {
      const gstinRes = validateGstinFormat(values.gstin, false);
      if (!gstinRes.valid && gstinRes.error) {
        next.gstin = gstinRes.error;
      } else {
        const expectedCode = values.isHeadOffice ? operatingStateCode : values.stateCode;
        const stateMatch = gstinMatchesState(values.gstin, expectedCode);
        if (!stateMatch.valid && stateMatch.error) {
          next.gstin = stateMatch.error;
        }
      }
    }

    if (values.pan.trim()) {
      const panRes = validatePan(values.pan, false);
      if (!panRes.valid && panRes.error) {
        next.pan = panRes.error;
      } else if (values.gstin.trim()) {
        const panMatch = panMatchesGstin(values.pan, values.gstin);
        if (!panMatch.valid && panMatch.error) next.pan = panMatch.error;
      }
    }

    if (!values.addressLine1.trim()) {
      next.addressLine1 = 'Street address is required.';
    }

    if (!values.city.trim()) {
      next.city = 'City is required.';
    }

    if (!values.stateCode.trim()) {
      next.stateCode = 'State is required.';
    }

    if (!values.pincode.trim()) {
      next.pincode = 'Pincode is required.';
    } else if (!/^\d{6}$/.test(values.pincode.trim())) {
      next.pincode = 'Enter a valid 6-digit pincode.';
    } else {
      const pinErr = validatePincodeForState(
        values.pincode,
        values.stateCode,
        values.city,
        'Pincode',
      );
      if (pinErr) next.pincode = pinErr;
    }

    if (values.phone.trim()) {
      const phoneRes = validatePhone(values.phone, false);
      if (!phoneRes.valid && phoneRes.error) {
        next.phone = phoneRes.error;
      }
    }

    if (values.email.trim()) {
      const emailRes = validateEmail(values.email, false);
      if (!emailRes.valid && emailRes.error) {
        next.email = emailRes.error;
      }
    }

    if (
      values.isHeadOffice &&
      existingHeadOffice &&
      existingHeadOffice.id !== editingBranchId
    ) {
      next.isHeadOffice = `Only one Head Office is allowed ("${existingHeadOffice.name}" is already Head Office).`;
    }

    return next;
  };

  const cityWarning = detectCityMismatchWarning(form.name, form.city);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validateAll(form);
    setErrors(validationErrors);
    setTouched({
      name: true,
      code: true,
      gstin: true,
      pan: true,
      addressLine1: true,
      city: true,
      stateCode: true,
      pincode: true,
      phone: true,
      email: true,
      isHeadOffice: true,
    });

    const firstErrorKey = Object.keys(validationErrors)[0];
    if (firstErrorKey) {
      const target = dialogRef.current?.querySelector<HTMLElement>(
        `[data-branch-field="${firstErrorKey}"]`,
      );
      target?.focus();
      return;
    }

    const stateName = getStateNameByCode(form.stateCode) || form.state.trim();
    await onSubmit({
      name: normalizeTitleCase(form.name),
      code: form.code.trim().toUpperCase(),
      gstin: form.gstin.trim().toUpperCase(),
      pan: form.pan.trim().toUpperCase(),
      phone: form.phone ? normalizePhoneDigits(form.phone) : '',
      email: form.email.trim().toLowerCase(),
      addressLine1: form.addressLine1.trim(),
      city: normalizeTitleCase(form.city),
      state: stateName,
      stateCode: form.stateCode.trim().padStart(2, '0'),
      pincode: form.pincode.trim(),
      isHeadOffice: form.isHeadOffice,
    });
  };

  const updateField = <K extends keyof BranchFormValues>(
    key: K,
    value: BranchFormValues[K],
  ) => {
    const updated = { ...form, [key]: value };
    setForm(updated);
    if (touched[key]) {
      setErrors(validateAll(updated));
    }
  };

  const updateGstin = (value: string) => {
    const gstin = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const extractedPan = extractPanFromGstin(gstin);
    setForm((current) => {
      const previousDerivedPan = extractPanFromGstin(current.gstin);
      const shouldSyncPan = !current.pan || current.pan === previousDerivedPan;
      const next = {
        ...current,
        gstin,
        ...(shouldSyncPan ? { pan: extractedPan || '' } : {}),
      };
      if (touched.gstin || touched.pan) setErrors(validateAll(next));
      return next;
    });
  };

  if (!isOpen) {
    return <dialog ref={dialogRef} className="hidden" aria-hidden="true" />;
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      onKeyDown={handleKeyDown}
      aria-labelledby="branch-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-xl border border-border bg-surface p-0 text-text-primary shadow-modal backdrop:bg-black/45"
    >
      <div className="flex items-start justify-between gap-4 border-b border-border bg-surface-secondary/50 px-5 py-4 sm:px-6">
        <div>
          <h3 id="branch-dialog-title" className="text-[17px] font-semibold text-text-primary">
            {editingBranchId ? 'Edit branch' : 'Add branch'}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-secondary hover:text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="max-h-[75vh] overflow-y-auto px-5 py-5 sm:px-6 space-y-5">
        {cityWarning && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-[13px] text-warning"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Data-quality warning:</strong> {cityWarning}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-4">
          {/* Branch Name */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="branch-name" className="text-[14px] font-semibold text-text-primary">
              Branch name <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={firstInputRef}
              id="branch-name"
              data-branch-field="name"
              type="text"
              value={form.name}
              onChange={(e) => updateField('name', e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, name: true }))}
              placeholder="e.g. Coimbatore Branch"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'branch-name-error' : 'branch-name-hint'}
              className={`${CONTROL_BASE} ${errors.name ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.name ? (
              <p id="branch-name-error" role="alert" className="text-sm text-danger">
                {errors.name}
              </p>
            ) : (
              <p id="branch-name-hint" className="text-[13px] text-text-secondary">
                Saved in consistent title case.
              </p>
            )}
          </div>

          {/* Branch Code */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="branch-code" className="text-[14px] font-semibold text-text-primary">
              Branch code <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="branch-code"
              data-branch-field="code"
              type="text"
              maxLength={5}
              value={form.code}
              onChange={(e) =>
                updateField('code', e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase())
              }
              onBlur={() => setTouched((t) => ({ ...t, code: true }))}
              placeholder="e.g. CBE"
              aria-invalid={Boolean(errors.code)}
              aria-describedby={errors.code ? 'branch-code-error' : 'branch-code-hint'}
              className={`${CONTROL_BASE} font-mono uppercase ${errors.code ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.code ? (
              <p id="branch-code-error" role="alert" className="text-sm text-danger">
                {errors.code}
              </p>
            ) : (
              <p id="branch-code-hint" className="text-[13px] text-text-secondary">
                Unique 2–5 uppercase letters.
              </p>
            )}
          </div>
        </div>

        {/* GSTIN */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="branch-gstin" className="text-[14px] font-semibold text-text-primary">
            Branch GSTIN
          </label>
          <input
            id="branch-gstin"
            data-branch-field="gstin"
            type="text"
            maxLength={15}
            value={form.gstin}
            onChange={(e) => updateGstin(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, gstin: true }))}
            placeholder="e.g. 33ABCDE1234F1Z5"
            aria-invalid={Boolean(errors.gstin)}
            aria-describedby={errors.gstin ? 'branch-gstin-error' : 'branch-gstin-hint'}
            className={`${CONTROL_BASE} font-mono uppercase ${errors.gstin ? 'border-danger focus:ring-danger' : ''}`}
          />
          {errors.gstin ? (
            <p id="branch-gstin-error" role="alert" className="text-sm text-danger">
              {errors.gstin}
            </p>
          ) : (
            <p id="branch-gstin-hint" className="text-[13px] text-text-secondary">
              Optional. Leave blank if this branch has no separate GSTIN.
            </p>
          )}
        </div>

        {/* PAN */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="branch-pan" className="text-[14px] font-semibold text-text-primary">
            Branch PAN
          </label>
          <input
            id="branch-pan"
            data-branch-field="pan"
            type="text"
            maxLength={10}
            value={form.pan}
            onChange={(e) =>
              updateField('pan', e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
            }
            onBlur={() => setTouched((t) => ({ ...t, pan: true }))}
            placeholder="e.g. ABCDE1234F"
            aria-invalid={Boolean(errors.pan)}
            aria-describedby={errors.pan ? 'branch-pan-error' : 'branch-pan-hint'}
            className={`${CONTROL_BASE} font-mono uppercase ${errors.pan ? 'border-danger focus:ring-danger' : ''}`}
          />
          {errors.pan ? (
            <p id="branch-pan-error" role="alert" className="text-sm text-danger">
              {errors.pan}
            </p>
          ) : (
            <p id="branch-pan-hint" className="text-[13px] text-text-secondary">
              Auto-filled from the branch GSTIN when available. You can edit it manually.
            </p>
          )}
        </div>

        {/* Street Address */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="branch-address" className="text-[14px] font-semibold text-text-primary">
            Street address <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            id="branch-address"
            data-branch-field="addressLine1"
            type="text"
            value={form.addressLine1}
            onChange={(e) => updateField('addressLine1', e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, addressLine1: true }))}
            placeholder="Cross Cut Road, Gandhipuram"
            aria-invalid={Boolean(errors.addressLine1)}
            aria-describedby={errors.addressLine1 ? 'branch-address-error' : 'branch-address-hint'}
            className={`${CONTROL_BASE} ${errors.addressLine1 ? 'border-danger focus:ring-danger' : ''}`}
          />
          {errors.addressLine1 ? (
            <p id="branch-address-error" role="alert" className="text-sm text-danger">
              {errors.addressLine1}
            </p>
          ) : (
            <p id="branch-address-hint" className="text-[13px] text-text-secondary">
              Printed on tax invoices and e-way bills for this branch.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-4">
          {/* City */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="branch-city" className="text-[14px] font-semibold text-text-primary">
              City <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="branch-city"
              data-branch-field="city"
              type="text"
              value={form.city}
              onChange={(e) => updateField('city', e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, city: true }))}
              placeholder="e.g. Tiruchirappalli"
              aria-invalid={Boolean(errors.city)}
              aria-describedby={errors.city ? 'branch-city-error' : 'branch-city-hint'}
              className={`${CONTROL_BASE} ${errors.city ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.city ? (
              <p id="branch-city-error" role="alert" className="text-sm text-danger">
                {errors.city}
              </p>
            ) : (
              <p id="branch-city-hint" className="text-[13px] text-text-secondary">
                City or town of the branch.
              </p>
            )}
          </div>

          {/* State */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="branch-state" className="text-[14px] font-semibold text-text-primary">
              State <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <div className="relative flex items-center">
              <select
                id="branch-state"
                data-branch-field="stateCode"
                value={form.stateCode}
                onChange={(e) => {
                  const code = e.target.value;
                  const stateName = getStateNameByCode(code) || '';
                  const updated = { ...form, stateCode: code, state: stateName };
                  setForm(updated);
                  setTouched((t) => ({ ...t, stateCode: true }));
                  setErrors(validateAll(updated));
                }}
                aria-invalid={Boolean(errors.stateCode)}
                aria-describedby={errors.stateCode ? 'branch-state-error' : 'branch-state-hint'}
                className={`${CONTROL_BASE} appearance-none pr-10 cursor-pointer ${errors.stateCode ? 'border-danger focus:ring-danger' : ''}`}
              >
                <option value="">Select state</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
            </div>
            {errors.stateCode ? (
              <p id="branch-state-error" role="alert" className="text-sm text-danger">
                {errors.stateCode}
              </p>
            ) : (
              <p id="branch-state-hint" className="text-[13px] text-text-secondary">
                Must match the first 2 digits of the branch GSTIN.
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-4">
          {/* Pincode */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="branch-pincode" className="text-[14px] font-semibold text-text-primary">
              Pincode <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              id="branch-pincode"
              data-branch-field="pincode"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={form.pincode}
              onChange={(e) => updateField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
              onBlur={() => setTouched((t) => ({ ...t, pincode: true }))}
              placeholder="620001"
              aria-invalid={Boolean(errors.pincode)}
              aria-describedby={errors.pincode ? 'branch-pincode-error' : 'branch-pincode-hint'}
              className={`${CONTROL_BASE} font-mono ${errors.pincode ? 'border-danger focus:ring-danger' : ''}`}
            />
            {errors.pincode ? (
              <p id="branch-pincode-error" role="alert" className="text-sm text-danger">
                {errors.pincode}
              </p>
            ) : (
              <p id="branch-pincode-hint" className="text-[13px] text-text-secondary">
                6-digit postal code for this state.
              </p>
            )}
          </div>

          {/* Branch Phone */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="branch-phone" className="text-[14px] font-semibold text-text-primary">
              Branch phone
            </label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3 text-[15px] font-medium text-text-secondary">
                +91
              </span>
              <input
                id="branch-phone"
                data-branch-field="phone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={normalizePhoneDigits(form.phone)}
                onChange={(e) => updateField('phone', normalizePhoneDigits(e.target.value))}
                onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                placeholder="9876543210"
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'branch-phone-error' : 'branch-phone-hint'}
                className={`${CONTROL_BASE} pl-12 font-mono ${errors.phone ? 'border-danger focus:ring-danger' : ''}`}
              />
            </div>
            {errors.phone ? (
              <p id="branch-phone-error" role="alert" className="text-sm text-danger">
                {errors.phone}
              </p>
            ) : (
              <p id="branch-phone-hint" className="text-[13px] text-text-secondary">
                Optional 10-digit mobile number.
              </p>
            )}
          </div>
        </div>

        {/* Branch Email */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="branch-email" className="text-[14px] font-semibold text-text-primary">
            Branch email
          </label>
          <input
            id="branch-email"
            data-branch-field="email"
            type="email"
            value={form.email}
            onChange={(e) => updateField('email', e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))}
            placeholder="branch@company.in"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'branch-email-error' : 'branch-email-hint'}
            className={`${CONTROL_BASE} ${errors.email ? 'border-danger focus:ring-danger' : ''}`}
          />
          {errors.email ? (
            <p id="branch-email-error" role="alert" className="text-sm text-danger">
              {errors.email}
            </p>
          ) : (
            <p id="branch-email-hint" className="text-[13px] text-text-secondary">
              Optional email address for this branch.
            </p>
          )}
        </div>

        {/* Head Office Switch */}
        {canManageHeadOffice && <div className="rounded-lg border border-border bg-surface-secondary/35 p-3.5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-semibold text-text-primary">Set as head office</p>
              <p className="text-[13px] text-text-secondary">
                Only one branch can be marked as the head office.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              data-branch-field="isHeadOffice"
              aria-checked={form.isHeadOffice}
              aria-label="Set as head office"
              onClick={() => {
                setTouched((t) => ({ ...t, isHeadOffice: true }));
                updateField('isHeadOffice', !form.isHeadOffice);
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface ${
                form.isHeadOffice ? 'bg-accent' : 'bg-text-tertiary/45'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  form.isHeadOffice ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
          {errors.isHeadOffice && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {errors.isHeadOffice}
            </p>
          )}
        </div>}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] h-11 rounded-lg border border-border bg-surface px-4 text-[15px] font-medium text-text-primary transition-colors hover:bg-surface-secondary focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[40px] h-11 rounded-lg bg-accent px-5 text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
          >
            {submitting ? 'Saving...' : 'Save branch'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
