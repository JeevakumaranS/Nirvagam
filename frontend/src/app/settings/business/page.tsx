'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/ui/toast';
import { Skeleton } from '@/components/ui/skeleton';
import { INDIAN_STATES } from '@/lib/indian-states';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Edit3,
  Eye,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  Upload,
} from 'lucide-react';
import { BranchDialog, BranchFormValues } from './BranchDialog';
import { Modal } from '@/components/ui/modal';
import {
  ENTITY_TYPE_OPTIONS,
  cin as validateCin,
  cinMatchesEntityType,
  detectCityMismatchWarning,
  email as validateEmail,
  extractPanFromGstin,
  extractStateCodeFromGstin,
  getEntityTypeLabel,
  getStateNameByCode,
  gstinMatchesState,
  normalizePhoneDigits,
  normalizeTitleCase,
  pan as validatePan,
  panMatchesGstin,
  phone as validatePhone,
} from './validators';

interface TaxSettings {
  gstRegistered: boolean;
  compositionScheme: boolean;
  eInvoicingEnabled: boolean;
  eWayBillEnabled: boolean;
}

interface ProfileSnapshot {
  legalName: string;
  tradeName: string;
  businessType: string;
  pan: string;
  cin: string;
  phone: string;
  email: string;
  state: string;
  stateCode: string;
  logoUrl: string;
  signatureUrl: string;
  taxSettings: TaxSettings;
}

interface FixItem {
  id: string;
  message: string;
  fieldId?: string;
  branch?: any;
}

const CONTROL_BASE =
  'w-full h-11 px-3 text-[15px] bg-surface text-text-primary rounded-lg border border-border placeholder:text-text-tertiary/50 transition-shadow focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background disabled:opacity-50 disabled:bg-surface-secondary';

function isEmptyFieldValue(value: unknown): boolean {
  return String(value ?? '').trim().length === 0;
}

function normalizeTaxSettings(raw: any): TaxSettings {
  const gstRegistered = Boolean(raw?.gstRegistered);
  const compositionScheme = gstRegistered && Boolean(raw?.compositionScheme);
  const eInvoicingEnabled =
    gstRegistered && !compositionScheme && Boolean(raw?.eInvoicingEnabled);
  const eWayBillEnabled = gstRegistered && Boolean(raw?.eWayBillEnabled);
  return {
    gstRegistered,
    compositionScheme,
    eInvoicingEnabled,
    eWayBillEnabled,
  };
}

function getProfileSnapshot(business: any): ProfileSnapshot {
  return {
    legalName: business?.legalName ?? '',
    tradeName: business?.tradeName ?? '',
    businessType: business?.businessType ?? 'PRIVATE_LIMITED',
    pan: business?.pan ?? '',
    cin: business?.cin ?? '',
    phone: normalizePhoneDigits(business?.phone ?? ''),
    email: business?.email ?? '',
    state: business?.state ?? 'Tamil Nadu',
    stateCode: String(business?.stateCode ?? '33').padStart(2, '0'),
    logoUrl: business?.logoUrl ?? '',
    signatureUrl: business?.signatureUrl ?? '',
    taxSettings: normalizeTaxSettings(business?.taxSettings),
  };
}

function emptyBranchForm(defaultStateCode = '33'): BranchFormValues {
  const code = defaultStateCode.padStart(2, '0');
  return {
    name: '',
    code: '',
    gstin: '',
    pan: '',
    phone: '',
    email: '',
    addressLine1: '',
    city: '',
    state: getStateNameByCode(code) || 'Tamil Nadu',
    stateCode: code,
    pincode: '',
    isHeadOffice: false,
  };
}

export default function BusinessSettingsPage() {
  const [business, setBusiness] = useState<any>(null);
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState('');
  const [savedSnapshot, setSavedSnapshot] = useState<ProfileSnapshot | null>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [uploadErrors, setUploadErrors] = useState<{
    logoUrl?: string;
    signatureUrl?: string;
  }>({});
  const [saveAttempted, setSaveAttempted] = useState(false);

  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [branchSubmitting, setBranchSubmitting] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editingBranchBusinessId, setEditingBranchBusinessId] = useState<string | null>(null);
  const [branchForm, setBranchForm] = useState<BranchFormValues>(() => emptyBranchForm('33'));
  const [isCompanyDetailsOpen, setIsCompanyDetailsOpen] = useState(false);

  const formContainerRef = useRef<HTMLDivElement | null>(null);
  const { toast } = useToast();

  const currentSnapshot = useMemo(
    () => (business ? getProfileSnapshot(business) : null),
    [business],
  );

  const isDirty = useMemo(() => {
    if (!currentSnapshot || !savedSnapshot) return false;
    return JSON.stringify(currentSnapshot) !== JSON.stringify(savedSnapshot);
  }, [currentSnapshot, savedSnapshot]);

  const loadBusiness = useCallback(
    async (preferredBusinessId?: string) => {
      try {
        setLoading(true);
        const bizList = await apiFetch<any[]>('/businesses');
        const businessList = Array.isArray(bizList) ? bizList : [];
        setBusinesses(businessList);

        if (businessList.length > 0) {
          const selected =
            businessList.find(
              (item) => item.id === (preferredBusinessId || selectedBusinessId),
            ) || businessList[0];
          setSelectedBusinessId(selected.id);

          const fullBiz = await apiFetch<any>(`/businesses/${selected.id}`);
          const normalized = {
            ...fullBiz,
            phone: normalizePhoneDigits(fullBiz?.phone || ''),
            stateCode: String(fullBiz?.stateCode || '33').padStart(2, '0'),
            state:
              fullBiz?.state ||
              getStateNameByCode(fullBiz?.stateCode || '33') ||
              'Tamil Nadu',
            taxSettings: normalizeTaxSettings(fullBiz?.taxSettings),
          };
          setBusiness(normalized);
          setSavedSnapshot(getProfileSnapshot(normalized));

          const scopedBranches = Array.isArray(fullBiz?.branches)
            ? fullBiz.branches.map((b: any) => ({
                ...b,
                businessId: selected.id,
              }))
            : Array.isArray(selected.branches)
              ? selected.branches.map((b: any) => ({
                  ...b,
                  businessId: selected.id,
                }))
              : [];
          setBranches(scopedBranches);
        } else {
          setBusiness(null);
          setSavedSnapshot(null);
          setBranches([]);
        }
        setUploadErrors({});
        setSaveAttempted(false);
      } catch (err: any) {
        toast({
          type: 'error',
          title: 'Failed to load business',
          message: err?.message || 'Could not load business profile.',
        });
      } finally {
        setLoading(false);
      }
    },
    [selectedBusinessId, toast],
  );

  useEffect(() => {
    loadBusiness();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn on browser tab close / reload and in-app link navigation when dirty
  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      if (anchor.target === '_blank') return;
      const proceed = window.confirm(
        'You have unsaved changes. Leave this page without saving?',
      );
      if (!proceed) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, [isDirty]);

  const headOfficeBranch = useMemo(
    () =>
      branches.find((b) => b.isHeadOffice) ||
      branches.find((b) => b.gstin) ||
      null,
    [branches],
  );

  // The API returns all branches only for a head-office user. A normal branch
  // receives its own branch, so this is also safe to use for the UI controls.
  const canManageBusinessProfile = useMemo(
    () => branches.some((branch) => Boolean(branch.isHeadOffice)),
    [branches],
  );
  const canEditAssignedBranch = !canManageBusinessProfile && branches.length === 1;
  const canEditLegalEntity = canManageBusinessProfile;

  const headOfficeGstin = useMemo(
    () => String(headOfficeBranch?.gstin || '').trim().toUpperCase(),
    [headOfficeBranch],
  );

  const extractedHoPan = useMemo(
    () => extractPanFromGstin(headOfficeGstin),
    [headOfficeGstin],
  );

  // Field-level validations
  const fieldErrors = useMemo(() => {
    if (!business) return {} as Record<string, string>;
    const errors: Record<string, string> = {};
    const gstOn = Boolean(business.taxSettings?.gstRegistered);

    if (!String(business.legalName || '').trim()) {
      errors.legalName = 'Legal name is required.';
    }
    if (!String(business.tradeName || '').trim()) {
      errors.tradeName = 'Trade name is required.';
    }

    const emailRes = validateEmail(business.email || '', true);
    if (!emailRes.valid && emailRes.error) {
      errors.email = emailRes.error;
    }

    if (String(business.phone || '').trim()) {
      const phoneRes = validatePhone(business.phone, false);
      if (!phoneRes.valid && phoneRes.error) {
        errors.phone = phoneRes.error;
      }
    }

    const panRes = validatePan(business.pan || '', gstOn);
    if (!panRes.valid && panRes.error) {
      errors.pan = panRes.error;
    } else if (headOfficeGstin) {
      const panMatch = panMatchesGstin(business.pan || '', headOfficeGstin);
      if (!panMatch.valid && panMatch.error) {
        errors.pan = panMatch.error;
      }
    }

    const cinVal = String(business.cin || '').trim();
    if (cinVal) {
      const cinRes = validateCin(cinVal, false);
      if (!cinRes.valid && cinRes.error) {
        errors.cin = cinRes.error;
      } else {
        const typeMatch = cinMatchesEntityType(cinVal, business.businessType || '');
        if (!typeMatch.valid && typeMatch.error) {
          errors.businessType = typeMatch.error;
        }
      }
    }

    if (headOfficeGstin) {
      const stateMatch = gstinMatchesState(headOfficeGstin, business.stateCode || '');
      if (!stateMatch.valid && stateMatch.error) {
        errors.stateCode = stateMatch.error;
      }
    }

    return errors;
  }, [business, headOfficeGstin]);

  // Combined "Fix before you file GST" checklist (profile + branch issues)
  const fixItems = useMemo<FixItem[]>(() => {
    const items: FixItem[] = [];
    if (canManageBusinessProfile) {
      if (fieldErrors.legalName) {
        items.push({ id: 'legalName', message: fieldErrors.legalName, fieldId: 'field-legalName' });
      }
      if (fieldErrors.tradeName) {
        items.push({ id: 'tradeName', message: fieldErrors.tradeName, fieldId: 'field-tradeName' });
      }
      if (fieldErrors.businessType) {
        items.push({
          id: 'businessType',
          message: fieldErrors.businessType,
          fieldId: 'field-businessType',
        });
      }
      if (fieldErrors.stateCode) {
        items.push({ id: 'stateCode', message: fieldErrors.stateCode, fieldId: 'field-stateCode' });
      }
      if (fieldErrors.email) {
        items.push({ id: 'email', message: fieldErrors.email, fieldId: 'field-email' });
      }
      if (fieldErrors.phone) {
        items.push({ id: 'phone', message: fieldErrors.phone, fieldId: 'field-phone' });
      }
      if (fieldErrors.pan) {
        items.push({ id: 'pan', message: fieldErrors.pan, fieldId: 'field-pan' });
      }
      if (fieldErrors.cin) {
        items.push({ id: 'cin', message: fieldErrors.cin, fieldId: 'field-cin' });
      }
    }

    branches.forEach((b) => {
      const expectedCode = String(
        b.isHeadOffice ? business?.stateCode || b.stateCode : b.stateCode || business?.stateCode,
      ).padStart(2, '0');
      const bGstinState = extractStateCodeFromGstin(b.gstin);
      if (b.gstin && bGstinState && bGstinState !== expectedCode) {
        items.push({
          id: `branch-state-${b.id}`,
          message: `Branch "${b.name}" GSTIN (${b.gstin}) has state ${bGstinState}, expected ${expectedCode}.`,
          branch: b,
        });
      }
      const cityWarn = detectCityMismatchWarning(b.name, b.city);
      if (cityWarn) {
        items.push({
          id: `branch-city-${b.id}`,
          message: `${b.name}: ${cityWarn}`,
          branch: b,
        });
      }
    });

    return items;
  }, [fieldErrors, branches, business?.stateCode, canManageBusinessProfile]);

  const focusField = (fieldId: string) => {
    const el = document.getElementById(fieldId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => el.focus(), 120);
  };

  const openCompanyField = (fieldId: string) => {
    // Company fields are rendered inside the modal. Open it before looking up
    // the element, otherwise the checklist arrow appears to do nothing.
    setIsCompanyDetailsOpen(true);
    window.setTimeout(() => focusField(fieldId), 180);
  };

  const goToBranch = (branchId: string) => {
    const row = document.querySelector<HTMLElement>(`[data-branch-id="${branchId}"]`);
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const openBranchEditor = (branch: any) => {
    setEditingBranchId(branch.id);
    setEditingBranchBusinessId(branch.businessId || business?.id);
    setBranchForm({
      name: branch.name || '',
      code: branch.code || '',
      gstin: branch.gstin || '',
      pan: branch.pan || '',
      phone: normalizePhoneDigits(branch.phone || ''),
      email: branch.email || '',
      addressLine1: branch.addressLine1 || '',
      city: branch.city || '',
      state: branch.state || getStateNameByCode(branch.stateCode) || 'Tamil Nadu',
      stateCode: String(branch.stateCode || business?.stateCode || '33').padStart(2, '0'),
      pincode: branch.pincode || '',
      isHeadOffice: Boolean(branch.isHeadOffice),
    });
    setIsBranchModalOpen(true);
  };

  const openNewBranchForm = () => {
    setEditingBranchId(null);
    setEditingBranchBusinessId(business?.id || null);
    setBranchForm(emptyBranchForm(business?.stateCode || '33'));
    setIsBranchModalOpen(true);
  };

  const closeBranchForm = () => {
    setIsBranchModalOpen(false);
    setEditingBranchId(null);
    setEditingBranchBusinessId(null);
    setBranchForm(emptyBranchForm(business?.stateCode || '33'));
  };

  const handleSaveBranch = async (normalized: BranchFormValues) => {
    if (!business?.id) return;
    try {
      setBranchSubmitting(true);
      const branchBusinessId = editingBranchBusinessId || business.id;
      await apiFetch(
        editingBranchId
          ? `/businesses/${branchBusinessId}/branches/${editingBranchId}`
          : `/businesses/${branchBusinessId}/branches`,
        {
          method: editingBranchId ? 'PUT' : 'POST',
          body: JSON.stringify(normalized),
        },
      );

      toast({
        type: 'success',
        title: editingBranchId ? 'Branch updated' : 'Branch added',
        message: `${normalized.name} has been saved.`,
      });
      closeBranchForm();
      await loadBusiness(selectedBusinessId);
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Failed to save branch',
        message: err?.message || 'Unable to save branch.',
      });
    } finally {
      setBranchSubmitting(false);
    }
  };

  const handleDiscard = () => {
    if (!savedSnapshot || !business) return;
    setBusiness((prev: any) => ({
      ...prev,
      ...savedSnapshot,
      taxSettings: { ...savedSnapshot.taxSettings },
    }));
    setUploadErrors({});
    setSaveAttempted(false);
  };

  const handleSaveProfile = async () => {
    if (!business?.id || !canEditLegalEntity) return;
    setSaveAttempted(true);

    const firstInvalidKey = [
      'legalName',
      'tradeName',
      'businessType',
      'stateCode',
      'email',
      'phone',
      'pan',
      'cin',
    ].find((k) => Boolean(fieldErrors[k]));

    if (firstInvalidKey) {
      focusField(`field-${firstInvalidKey}`);
      toast({
        type: 'error',
        title: 'Cannot save yet',
        message: 'Fix the highlighted fields before saving',
      });
      return;
    }

    try {
      setSaving(true);
      const trimmedLegal = String(business.legalName || '').trim();
      const trimmedTrade = String(business.tradeName || '').trim();
      const cleanPan = String(business.pan || '').trim().toUpperCase();
      const cleanEmail = String(business.email || '').trim();
      const cleanPhone = normalizePhoneDigits(business.phone || '');
      const stateCode = String(business.stateCode || '33').padStart(2, '0');
      const stateName = getStateNameByCode(stateCode) || business.state;
      const cleanTax = normalizeTaxSettings(business.taxSettings);

      await apiFetch(`/businesses/${business.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          legalName: trimmedLegal,
          tradeName: trimmedTrade,
          businessType: business.businessType,
          pan: cleanPan || undefined,
          phone: cleanPhone || undefined,
          email: cleanEmail,
          state: stateName,
          stateCode,
          logoUrl: business.logoUrl || null,
          signatureUrl: business.signatureUrl || null,
          taxSettings: cleanTax,
        }),
      });

      const updatedBiz = {
        ...business,
        legalName: trimmedLegal,
        tradeName: trimmedTrade,
        pan: cleanPan,
        email: cleanEmail,
        phone: cleanPhone,
        state: stateName,
        stateCode,
        taxSettings: cleanTax,
      };
      setBusiness(updatedBiz);
      setSavedSnapshot(getProfileSnapshot(updatedBiz));
      setSaveAttempted(false);
      toast({
        type: 'success',
        title: 'Company details saved',
        message: 'Business information has been updated successfully.',
      });
      setIsCompanyDetailsOpen(false);
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Save failed',
        message: err?.message || 'Could not save changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = (field: 'logoUrl' | 'signatureUrl', file?: File) => {
    if (!file || !canEditLegalEntity) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setUploadErrors((prev) => ({
        ...prev,
        [field]: 'Choose a PNG, JPG, or WebP image.',
      }));
      return;
    }
    if (file.size > 1024 * 1024) {
      setUploadErrors((prev) => ({
        ...prev,
        [field]: 'File exceeds 1 MB. Choose a smaller image.',
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setUploadErrors((prev) => ({
          ...prev,
          [field]: 'Could not read the selected image.',
        }));
        return;
      }
      setUploadErrors((prev) => ({ ...prev, [field]: undefined }));
      setBusiness((current: any) => ({ ...current, [field]: reader.result }));
    };
    reader.onerror = () => {
      setUploadErrors((prev) => ({
        ...prev,
        [field]: 'Could not read the selected image.',
      }));
    };
    reader.readAsDataURL(file);
  };

  const updateTaxSetting = (key: keyof TaxSettings, value: boolean) => {
    if (!canEditLegalEntity) return;
    setBusiness((current: any) => {
      const next = { ...normalizeTaxSettings(current?.taxSettings), [key]: value };
      return {
        ...current,
        taxSettings: normalizeTaxSettings(next),
      };
    });
  };

  const gstRegistered = Boolean(business?.taxSettings?.gstRegistered);
  const compositionScheme = Boolean(business?.taxSettings?.compositionScheme);

  // Statutory card derived values
  const statutoryGstinStateCode = extractStateCodeFromGstin(headOfficeGstin);
  const statutoryGstinStateName = statutoryGstinStateCode
    ? getStateNameByCode(statutoryGstinStateCode)
    : undefined;
  const statutoryPan = extractPanFromGstin(headOfficeGstin);
  const statutoryMatchesOperating =
    Boolean(headOfficeGstin) &&
    statutoryGstinStateCode === String(business?.stateCode || '').padStart(2, '0');

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1040px] p-4 sm:p-6 space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-80 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div
      ref={formContainerRef}
      className="mx-auto w-full max-w-[1040px] p-4 sm:p-6 text-[15px] text-text-primary space-y-5"
    >
      <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-[22px] font-bold tracking-tight text-text-primary">
              Business Entity &amp; Branches
            </h1>
            {fixItems.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/35 bg-warning/15 px-2.5 py-0.5 text-[13px] font-semibold text-warning">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {fixItems.length} to fix
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/15 px-2.5 py-0.5 text-[13px] font-semibold text-success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Profile complete
              </span>
            )}
          </div>
        </div>

      </header>

      {/* Multi-business selector (if tenant has more than 1 business) */}
      {businesses.length > 1 && (
        <div className="max-w-sm">
          <label
            htmlFor="business-selector"
            className="block text-[14px] font-semibold text-text-primary mb-1.5"
          >
            Business profile
          </label>
          <div className="relative flex items-center">
            <select
              id="business-selector"
              value={selectedBusinessId}
              onChange={(e) => {
                if (
                  isDirty &&
                  !window.confirm('You have unsaved changes. Switch business profile without saving?')
                ) {
                  return;
                }
                const nextId = e.target.value;
                setSelectedBusinessId(nextId);
                loadBusiness(nextId);
              }}
              className={`${CONTROL_BASE} appearance-none pr-10 cursor-pointer`}
            >
              {businesses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.tradeName || item.legalName}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
          </div>
        </div>
      )}

      {/* Fix before you file GST panel */}
      {fixItems.length > 0 && (
        <section
          aria-labelledby="fix-gst-heading"
          className="rounded-xl border border-warning/40 bg-warning/10 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <h2 id="fix-gst-heading" className="text-[17px] font-semibold text-text-primary">
              Fix before you file GST ({fixItems.length})
            </h2>
          </div>
          <ul className="space-y-1.5">
            {fixItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (item.fieldId) {
                      openCompanyField(item.fieldId);
                    } else if (item.branch) {
                      if (canManageBusinessProfile || canEditAssignedBranch) {
                        openBranchEditor(item.branch);
                      } else {
                        goToBranch(item.branch.id);
                      }
                    }
                  }}
                  className="w-full min-h-[40px] rounded-lg px-3 py-2 text-left text-[14px] font-medium text-text-primary transition-colors hover:bg-warning/15 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background flex items-center justify-between gap-3"
                >
                  <span>{item.message}</span>
                  <span className="shrink-0 text-[13px] font-semibold text-accent">
                    {item.branch
                      ? canManageBusinessProfile || canEditAssignedBranch
                        ? 'Edit branch'
                        : 'View branch'
                      : 'Go to field'} →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Company details are visible to every branch but editable only by the head office. */}
      <>
          <section
            aria-labelledby="company-details-heading"
            className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle"
          >
            <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 id="company-details-heading" className="text-[17px] font-semibold text-text-primary">
                    Company details
                  </h2>
                  <p className="mt-1 text-[13px] text-text-secondary">
                    Legal, statutory and tax information for this business.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCompanyDetailsOpen(true)}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-[14px] font-semibold text-text-primary transition-colors hover:bg-surface-secondary focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                View company details
              </button>
            </div>
          </section>

          <Modal
            isOpen={isCompanyDetailsOpen}
            onClose={() => setIsCompanyDetailsOpen(false)}
            title="Company details"
            description={
              canEditLegalEntity
                ? 'Legal, statutory and tax information'
                : 'Read-only company information. Only the head office can edit these details.'
            }
            maxWidth="5xl"
            panelClassName="max-h-[calc(100dvh-1.5rem)]"
            bodyClassName="p-3 sm:p-5"
          >
      {!canEditLegalEntity && (
        <div className="mb-4 rounded-lg border border-accent/20 bg-accent-subtle/40 px-3 py-2.5 text-[13px] text-text-secondary">
          You are viewing company details for your business. Editing is restricted to the current head office branch.
        </div>
      )}
      {/* Legal Entity Information */}
      <section
        aria-labelledby="legal-entity-heading"
        className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle"
      >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-secondary/45 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 id="legal-entity-heading" className="text-[17px] font-semibold text-text-primary">
              Legal entity information
            </h2>
          </div>
          <span className="inline-flex items-center rounded-md border border-accent/25 bg-accent-subtle px-2.5 py-1 text-[13px] font-semibold text-accent">
            {getEntityTypeLabel(business?.businessType)}
          </span>
        </div>

        <fieldset disabled={!canEditLegalEntity} className="contents">
        <div className="p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-4">
            {/* Legal Name */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-legalName" className="text-[14px] font-semibold text-text-primary">
                Legal name <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="field-legalName"
                type="text"
                value={business?.legalName || ''}
                onChange={(e) => setBusiness({ ...business, legalName: e.target.value })}
                aria-invalid={Boolean(fieldErrors.legalName)}
                aria-describedby={
                  fieldErrors.legalName
                    ? 'error-legalName'
                    : isEmptyFieldValue(business?.legalName)
                      ? 'hint-legalName'
                      : undefined
                }
                className={`${CONTROL_BASE} ${
                  fieldErrors.legalName ? 'border-danger focus:ring-danger' : ''
                }`}
              />
              {fieldErrors.legalName ? (
                <p id="error-legalName" role="alert" className="text-sm text-danger">
                  {fieldErrors.legalName}
                </p>
              ) : isEmptyFieldValue(business?.legalName) ? (
                <p id="hint-legalName" className="text-[13px] text-text-secondary">
                  Registered name as per PAN and GST certificate.
                </p>
              ) : null}
            </div>

            {/* Trade Name */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-tradeName" className="text-[14px] font-semibold text-text-primary">
                Trade name <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="field-tradeName"
                type="text"
                value={business?.tradeName || ''}
                onChange={(e) => setBusiness({ ...business, tradeName: e.target.value })}
                aria-invalid={Boolean(fieldErrors.tradeName)}
                aria-describedby={
                  fieldErrors.tradeName
                    ? 'error-tradeName'
                    : isEmptyFieldValue(business?.tradeName)
                      ? 'hint-tradeName'
                      : undefined
                }
                className={`${CONTROL_BASE} ${
                  fieldErrors.tradeName ? 'border-danger focus:ring-danger' : ''
                }`}
              />
              {fieldErrors.tradeName ? (
                <p id="error-tradeName" role="alert" className="text-sm text-danger">
                  {fieldErrors.tradeName}
                </p>
              ) : isEmptyFieldValue(business?.tradeName) ? (
                <p id="hint-tradeName" className="text-[13px] text-text-secondary">
                  Brand or signboard name shown on invoices.
                </p>
              ) : null}
            </div>

            {/* Entity Type */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-businessType" className="text-[14px] font-semibold text-text-primary">
                Entity type <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <div className="relative flex items-center">
                <select
                  id="field-businessType"
                  value={business?.businessType || 'PRIVATE_LIMITED'}
                  onChange={(e) => setBusiness({ ...business, businessType: e.target.value })}
                  aria-invalid={Boolean(fieldErrors.businessType)}
                  aria-describedby={
                    fieldErrors.businessType
                      ? 'error-businessType'
                      : isEmptyFieldValue(business?.businessType)
                        ? 'hint-businessType'
                        : undefined
                  }
                  className={`${CONTROL_BASE} appearance-none pr-10 cursor-pointer ${
                    fieldErrors.businessType ? 'border-danger focus:ring-danger' : ''
                  }`}
                >
                  {ENTITY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
              </div>
              {fieldErrors.businessType ? (
                <p id="error-businessType" role="alert" className="text-sm text-danger">
                  {fieldErrors.businessType}
                </p>
              ) : isEmptyFieldValue(business?.businessType) ? (
                <p id="hint-businessType" className="text-[13px] text-text-secondary">
                  Must match your CIN classification (PTC or PLC).
                </p>
              ) : null}
            </div>

            {/* Operating State */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-stateCode" className="text-[14px] font-semibold text-text-primary">
                Operating state <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <div className="relative flex items-center">
                <select
                  id="field-stateCode"
                  value={String(business?.stateCode || '33').padStart(2, '0')}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    const nextName = getStateNameByCode(nextCode) || business?.state || '';
                    setBusiness({ ...business, stateCode: nextCode, state: nextName });
                  }}
                  aria-invalid={Boolean(fieldErrors.stateCode)}
                  aria-describedby={
                    fieldErrors.stateCode
                      ? 'error-stateCode'
                      : isEmptyFieldValue(business?.stateCode)
                        ? 'hint-stateCode'
                        : undefined
                  }
                  className={`${CONTROL_BASE} appearance-none pr-10 cursor-pointer ${
                    fieldErrors.stateCode ? 'border-danger focus:ring-danger' : ''
                  }`}
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
              </div>
              {fieldErrors.stateCode ? (
                <p id="error-stateCode" role="alert" className="text-sm text-danger">
                  {fieldErrors.stateCode}
                </p>
              ) : isEmptyFieldValue(business?.stateCode) ? (
                <p id="hint-stateCode" className="text-[13px] text-text-secondary">
                  Home state for GST place-of-supply calculations.
                </p>
              ) : null}
            </div>

            {/* Business Email */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-email" className="text-[14px] font-semibold text-text-primary">
                Business email <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="field-email"
                type="email"
                value={business?.email || ''}
                onChange={(e) => setBusiness({ ...business, email: e.target.value })}
                placeholder="accounts@company.in"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email
                    ? 'error-email'
                    : isEmptyFieldValue(business?.email)
                      ? 'hint-email'
                      : undefined
                }
                className={`${CONTROL_BASE} ${
                  fieldErrors.email ? 'border-danger focus:ring-danger' : ''
                }`}
              />
              {fieldErrors.email ? (
                <p id="error-email" role="alert" className="text-sm text-danger">
                  {fieldErrors.email}
                </p>
              ) : isEmptyFieldValue(business?.email) ? (
                <p id="hint-email" className="text-[13px] text-text-secondary">
                  Used on invoices and GST communication.
                </p>
              ) : null}
            </div>

            {/* Business Phone */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-phone" className="text-[14px] font-semibold text-text-primary">
                Business phone
              </label>
              <div className="relative flex items-center">
                <span className="pointer-events-none absolute left-3 text-[15px] font-medium text-text-secondary">
                  +91
                </span>
                <input
                  id="field-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={normalizePhoneDigits(business?.phone || '')}
                  onChange={(e) =>
                    setBusiness({ ...business, phone: normalizePhoneDigits(e.target.value) })
                  }
                  placeholder="9876543210"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={
                    fieldErrors.phone
                      ? 'error-phone'
                      : isEmptyFieldValue(business?.phone)
                        ? 'hint-phone'
                        : undefined
                  }
                  className={`${CONTROL_BASE} pl-12 font-mono ${
                    fieldErrors.phone ? 'border-danger focus:ring-danger' : ''
                  }`}
                />
              </div>
              {fieldErrors.phone ? (
                <p id="error-phone" role="alert" className="text-sm text-danger">
                  {fieldErrors.phone}
                </p>
              ) : isEmptyFieldValue(business?.phone) ? (
                <p id="hint-phone" className="text-[13px] text-text-secondary">
                  10-digit Indian mobile number starting with 6–9.
                </p>
              ) : null}
            </div>

            {/* PAN */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-pan" className="text-[14px] font-semibold text-text-primary">
                Permanent Account Number (PAN){' '}
                {gstRegistered && (
                  <span className="text-danger" aria-hidden="true">
                    *
                  </span>
                )}
              </label>
              <input
                id="field-pan"
                type="text"
                maxLength={10}
                value={business?.pan || ''}
                onChange={(e) =>
                  setBusiness({
                    ...business,
                    pan: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase(),
                  })
                }
                placeholder="ABCDE1234F"
                aria-invalid={Boolean(fieldErrors.pan)}
                aria-describedby={
                  fieldErrors.pan
                    ? 'error-pan'
                    : isEmptyFieldValue(business?.pan)
                      ? 'hint-pan'
                      : undefined
                }
                className={`${CONTROL_BASE} font-mono uppercase ${
                  fieldErrors.pan ? 'border-danger focus:ring-danger' : ''
                }`}
              />
              {fieldErrors.pan ? (
                <p id="error-pan" role="alert" className="text-sm text-danger">
                  {fieldErrors.pan}
                </p>
              ) : isEmptyFieldValue(business?.pan) ? (
                <p id="hint-pan" className="text-[13px] text-text-secondary">
                  Required when GST registered. Must match characters 3–12 of GSTIN.
                </p>
              ) : null}
              {!String(business?.pan || '').trim() && extractedHoPan && (
                <button
                  type="button"
                  onClick={() => setBusiness({ ...business, pan: extractedHoPan })}
                  className="self-start text-[13px] font-semibold text-accent hover:underline focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface rounded"
                >
                  Use PAN {extractedHoPan} from the head office GSTIN
                </button>
              )}
            </div>

            {/* CIN */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="field-cin" className="text-[14px] font-semibold text-text-primary">
                Corporate Identity Number (CIN)
              </label>
              <input
                id="field-cin"
                type="text"
                maxLength={21}
                value={business?.cin || ''}
                placeholder="U62090TZ2026PTC038755"
                readOnly
                aria-readonly="true"
                aria-invalid={Boolean(fieldErrors.cin)}
                aria-describedby={
                  fieldErrors.cin
                    ? 'error-cin'
                    : isEmptyFieldValue(business?.cin)
                      ? 'hint-cin'
                      : undefined
                }
                className={`${CONTROL_BASE} cursor-not-allowed bg-surface-secondary font-mono uppercase ${
                  fieldErrors.cin ? 'border-danger focus:ring-danger' : ''
                }`}
              />
              {fieldErrors.cin ? (
                <p id="error-cin" role="alert" className="text-sm text-danger">
                  {fieldErrors.cin}
                </p>
              ) : isEmptyFieldValue(business?.cin) ? (
                <p id="hint-cin" className="text-[13px] text-text-secondary">
                  Provided during business registration and cannot be edited here.
                </p>
              ) : null}
            </div>
          </div>

          {/* Upload Tiles */}
          <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-4">
            {/* Business Logo */}
            <div className="space-y-1.5">
              <p className="text-[14px] font-semibold text-text-primary">Business logo</p>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-surface-secondary/30 p-3.5 transition-colors hover:border-accent/60 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-surface">
                <label className="flex flex-1 cursor-pointer items-center gap-3.5 min-w-0">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface">
                    {business?.logoUrl ? (
                      <img
                        src={business.logoUrl}
                        alt="Business logo preview"
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Upload className="h-5 w-5 text-accent" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 space-y-0.5">
                    <span className="block text-[14px] font-semibold text-text-primary">
                      {business?.logoUrl ? 'Replace business logo' : 'Upload business logo'}
                    </span>
                    <span className="block text-[13px] text-text-secondary">
                      PNG, JPG or WebP, up to 1 MB
                    </span>
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Upload business logo"
                    className="sr-only"
                    onChange={(e) => {
                      handleImageUpload('logoUrl', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {business?.logoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setBusiness({ ...business, logoUrl: '' });
                      setUploadErrors((prev) => ({ ...prev, logoUrl: undefined }));
                    }}
                    className="min-h-[40px] shrink-0 rounded-md px-2.5 text-[13px] font-semibold text-danger hover:bg-danger/10 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
                  >
                    Remove
                  </button>
                )}
              </div>
              {uploadErrors.logoUrl && (
                <p role="alert" className="text-sm text-danger">
                  {uploadErrors.logoUrl}
                </p>
              )}
            </div>

            {/* Authorized Digital Signature */}
            <div className="space-y-1.5">
              <p className="text-[14px] font-semibold text-text-primary">
                Authorized digital signature
              </p>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-surface-secondary/30 p-3.5 transition-colors hover:border-accent/60 focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-surface">
                <label className="flex flex-1 cursor-pointer items-center gap-3.5 min-w-0">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface">
                    {business?.signatureUrl ? (
                      <img
                        src={business.signatureUrl}
                        alt="Digital signature preview"
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Upload className="h-5 w-5 text-accent" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 space-y-0.5">
                    <span className="block text-[14px] font-semibold text-text-primary">
                      {business?.signatureUrl
                        ? 'Replace digital signature'
                        : 'Upload digital signature'}
                    </span>
                    <span className="block text-[13px] text-text-secondary">
                      PNG, JPG or WebP, up to 1 MB
                    </span>
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Upload authorized digital signature"
                    className="sr-only"
                    onChange={(e) => {
                      handleImageUpload('signatureUrl', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {business?.signatureUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setBusiness({ ...business, signatureUrl: '' });
                      setUploadErrors((prev) => ({ ...prev, signatureUrl: undefined }));
                    }}
                    className="min-h-[40px] shrink-0 rounded-md px-2.5 text-[13px] font-semibold text-danger hover:bg-danger/10 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
                  >
                    Remove
                  </button>
                )}
              </div>
              {uploadErrors.signatureUrl && (
                <p role="alert" className="text-sm text-danger">
                  {uploadErrors.signatureUrl}
                </p>
              )}
            </div>
          </div>

          {/* Tax Settings */}
          <div className="rounded-xl border border-border bg-surface-secondary/35 p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-[17px] font-semibold text-text-primary">Tax settings</h3>
            </div>

            <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-3">
              {[
                {
                  key: 'gstRegistered' as const,
                  label: 'GST registered',
                  description: 'Enable GST tax columns, GSTR reports, and GSTIN validation.',
                  disabled: false,
                  disabledReason: '',
                },
                {
                  key: 'compositionScheme' as const,
                  label: 'Composition scheme',
                  description: 'Quarterly flat-rate tax scheme for eligible small businesses.',
                  disabled: !gstRegistered,
                  disabledReason: !gstRegistered ? 'Turn on GST registered first.' : '',
                },
                {
                  key: 'eInvoicingEnabled' as const,
                  label: 'E-invoicing enabled',
                  description: 'Generate IRN and signed QR codes for B2B invoices.',
                  disabled: !gstRegistered || compositionScheme,
                  disabledReason: !gstRegistered
                    ? 'Turn on GST registered first.'
                    : compositionScheme
                      ? 'Not available with the composition scheme.'
                      : '',
                },
                {
                  key: 'eWayBillEnabled' as const,
                  label: 'E-way bill enabled',
                  description: 'Generate transport e-way bills for goods movement.',
                  disabled: !gstRegistered,
                  disabledReason: !gstRegistered ? 'Turn on GST registered first.' : '',
                },
              ].map((item) => {
                const enabled = Boolean(business?.taxSettings?.[item.key]);
                return (
                  <div
                    key={item.key}
                    className={`rounded-lg border p-3.5 transition-colors ${
                      enabled
                        ? 'border-accent/40 bg-accent-subtle/40'
                        : 'border-border bg-surface'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-text-primary">{item.label}</p>
                        <p className="mt-0.5 text-[13px] text-text-secondary">
                          {item.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={item.label}
                        disabled={item.disabled}
                        onClick={() => updateTaxSetting(item.key, !enabled)}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface disabled:opacity-45 disabled:cursor-not-allowed ${
                          enabled ? 'bg-accent' : 'bg-text-tertiary/45'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                    {item.disabledReason && (
                      <p className="mt-2 text-[13px] font-medium text-warning">
                        {item.disabledReason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {saveAttempted && Object.keys(fieldErrors).length > 0 && (
            <p role="alert" className="text-sm font-medium text-danger">
              Some fields need attention. Fix the highlighted fields above before saving.
            </p>
          )}
        </div>
        </fieldset>
      </section>
            {canEditLegalEntity && (
            <div className="mt-4 flex flex-col-reverse justify-end gap-2 border-t border-border pt-4 sm:flex-row">
              <button
                type="button"
                onClick={handleDiscard}
                disabled={!isDirty || saving}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-[14px] font-medium text-text-primary transition-colors hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Discard
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={!isDirty || saving}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-accent px-5 text-[14px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
            )}
          </Modal>
      </>

      {!canManageBusinessProfile && branches[0] && (
        <section
          aria-labelledby="branch-details-heading"
          className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle"
        >
          <div className="flex flex-col gap-3 border-b border-border bg-surface-secondary/45 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                <Store className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 id="branch-details-heading" className="text-[17px] font-semibold leading-5 text-text-primary">
                  Branch details
                </h2>
                <p className="mt-1 text-[13px] leading-4 text-text-secondary">
                  Details for your assigned operating branch.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openBranchEditor(branches[0])}
              className="min-h-[40px] shrink-0 self-start inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-[14px] font-semibold text-text-primary transition-colors hover:bg-surface-secondary focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface sm:self-auto"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              Edit branch details
            </button>
          </div>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-5 px-5 py-5 sm:grid-cols-2 sm:px-6 sm:py-6">
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">Branch name</dt>
              <dd className="mt-1.5 break-words text-[15px] font-semibold text-text-primary">{branches[0].name}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">Branch code</dt>
              <dd className="mt-1.5 break-all font-mono text-[15px] font-semibold text-accent">{branches[0].code}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">GSTIN</dt>
              <dd className="mt-1.5 break-all font-mono text-[15px] text-text-primary">{branches[0].gstin || 'Not configured'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">PAN</dt>
              <dd className="mt-1.5 break-all font-mono text-[15px] text-text-primary">{branches[0].pan || 'Not configured'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">Branch email</dt>
              <dd className="mt-1.5 break-words text-[15px] text-text-primary">{branches[0].email || 'Not configured'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">Location</dt>
              <dd className="mt-1.5 break-words text-[15px] text-text-primary">
                {[branches[0].city, branches[0].state].filter(Boolean).join(', ') || 'Not configured'}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13px] font-semibold text-text-secondary">Address</dt>
              <dd className="mt-1.5 break-words text-[15px] text-text-primary">
                {branches[0].addressLine1 || 'Not configured'}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Branches Section */}
      {canManageBusinessProfile && (
      <section
        aria-labelledby="branches-heading"
        className="overflow-hidden rounded-xl border border-border bg-surface shadow-subtle"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border bg-surface-secondary/45 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent mt-0.5">
              <Store className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="branches-heading" className="text-[17px] font-semibold text-text-primary">
                Operating branches
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={openNewBranchForm}
            className="min-h-[40px] h-11 w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add branch
          </button>
        </div>

        {/* Desktop grid table (>= 900px) */}
        <div className="hidden min-[900px]:block">
          <div className="grid grid-cols-[minmax(0,1.6fr)_84px_minmax(0,1.4fr)_minmax(0,1.2fr)_116px_84px] items-center gap-3 border-b border-border bg-surface-secondary/25 px-6 py-3 text-[13px] font-semibold text-text-secondary">
            <div>Branch</div>
            <div>Code</div>
            <div>GSTIN</div>
            <div>Location</div>
            <div>Type</div>
            <div className="text-right">Edit</div>
          </div>

          {branches.length === 0 ? (
            <div className="px-6 py-8 text-center text-[15px] text-text-secondary">
              No branches configured yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {branches.map((b) => {
                const expectedCode = String(
                  b.isHeadOffice
                    ? business?.stateCode || b.stateCode
                    : b.stateCode || business?.stateCode,
                ).padStart(2, '0');
                const gstinState = extractStateCodeFromGstin(b.gstin);
                const hasStateMismatch =
                  Boolean(b.gstin) && Boolean(gstinState) && gstinState !== expectedCode;
                const cityWarn = detectCityMismatchWarning(b.name, b.city);

                return (
                  <div
                    key={b.id}
                    data-branch-id={b.id}
                    className="grid grid-cols-[minmax(0,1.6fr)_84px_minmax(0,1.4fr)_minmax(0,1.2fr)_116px_84px] items-center gap-3 px-6 py-3.5 text-[15px] hover:bg-surface-secondary/25 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-text-primary truncate">{b.name}</p>
                      <p
                        className="mt-0.5 truncate text-[13px] text-text-secondary"
                        title={b.email || undefined}
                      >
                        {b.email || 'No branch email'}
                      </p>
                      {cityWarn && (
                        <p className="mt-0.5 text-[13px] font-medium text-warning">
                          {cityWarn}
                        </p>
                      )}
                    </div>

                    <div className="font-mono font-semibold text-accent">{b.code}</div>

                    <div className="min-w-0 space-y-1">
                      <p className="font-mono text-[14px] text-text-primary truncate">
                        {b.gstin || (
                          <span className="font-sans text-text-secondary">No separate GSTIN</span>
                        )}
                      </p>
                      {hasStateMismatch && (
                        <span className="inline-flex items-center rounded-md border border-danger/35 bg-danger/10 px-2 py-0.5 text-[13px] font-semibold text-danger">
                          State {gstinState}, expected {expectedCode}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 text-text-secondary truncate">
                      {b.city}, {b.state}
                    </div>

                    <div>
                      {b.isHeadOffice ? (
                        <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-subtle px-2.5 py-0.5 text-[13px] font-semibold text-accent">
                          Head office
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-border bg-surface-secondary px-2.5 py-0.5 text-[13px] font-medium text-text-secondary">
                          Branch
                        </span>
                      )}
                    </div>

                    <div className="text-right">
                      <button
                        type="button"
                        onClick={() => openBranchEditor(b)}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 text-[14px] font-semibold text-accent transition-colors hover:bg-accent-subtle focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                        Edit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mobile / narrow cards (< 900px) */}
        <div className="min-[900px]:hidden divide-y divide-border">
          {branches.length === 0 ? (
            <div className="px-5 py-8 text-center text-[15px] text-text-secondary">
              No branches configured yet.
            </div>
          ) : (
            branches.map((b) => {
              const expectedCode = String(
                b.isHeadOffice
                  ? business?.stateCode || b.stateCode
                  : b.stateCode || business?.stateCode,
              ).padStart(2, '0');
              const gstinState = extractStateCodeFromGstin(b.gstin);
              const hasStateMismatch =
                Boolean(b.gstin) && Boolean(gstinState) && gstinState !== expectedCode;
              const cityWarn = detectCityMismatchWarning(b.name, b.city);

              return (
                <div key={b.id} data-branch-id={b.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[15px] font-semibold text-text-primary">{b.name}</p>
                      <p className="text-[13px] font-mono font-semibold text-accent">{b.code}</p>
                    </div>
                    {b.isHeadOffice ? (
                      <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-subtle px-2.5 py-0.5 text-[13px] font-semibold text-accent">
                        Head office
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-border bg-surface-secondary px-2.5 py-0.5 text-[13px] font-medium text-text-secondary">
                        Branch
                      </span>
                    )}
                  </div>

                  <dl className="grid grid-cols-1 gap-2 text-[14px]">
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">GSTIN</dt>
                      <dd className="font-mono text-text-primary">
                        {b.gstin || (
                          <span className="font-sans text-text-secondary">No separate GSTIN</span>
                        )}
                      </dd>
                      {hasStateMismatch && (
                        <span className="mt-1 inline-flex items-center rounded-md border border-danger/35 bg-danger/10 px-2 py-0.5 text-[13px] font-semibold text-danger">
                          State {gstinState}, expected {expectedCode}
                        </span>
                      )}
                    </div>
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">Branch email</dt>
                      <dd className="break-words text-text-primary">{b.email || 'Not configured'}</dd>
                    </div>
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">Location</dt>
                      <dd className="text-text-primary">
                        {b.city}, {b.state}
                      </dd>
                    </div>
                  </dl>

                  {cityWarn && (
                    <p className="text-[13px] font-medium text-warning">{cityWarn}</p>
                  )}

                  <button
                    type="button"
                    onClick={() => openBranchEditor(b)}
                    className="min-h-[40px] h-11 w-full inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-[15px] font-semibold text-text-primary transition-colors hover:bg-surface-secondary focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-surface"
                  >
                    <Edit3 className="h-4 w-4" aria-hidden="true" />
                    Edit
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
      )}

      {/* Financial Year & GST Statutory Registration Cards */}
      <div className="grid grid-cols-1 min-[720px]:grid-cols-2 gap-4">
        <section className="rounded-xl border border-border bg-surface p-5 shadow-subtle space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-text-primary">
              <Calendar className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Active financial year</span>
            </div>
            <span className="inline-flex items-center rounded-full border border-success/35 bg-success/15 px-2.5 py-0.5 text-[13px] font-semibold text-success">
              Open for posting
            </span>
          </div>
          <p className="font-mono text-[17px] font-bold text-text-primary">FY 2026-27</p>
          <p className="text-[13px] text-text-secondary">01 April 2026 to 31 March 2027</p>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5 shadow-subtle space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-text-primary">
              <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
              <span>GST statutory registration</span>
            </div>
            {headOfficeGstin &&
              (statutoryMatchesOperating ? (
                <span className="inline-flex items-center rounded-full border border-success/35 bg-success/15 px-2.5 py-0.5 text-[13px] font-semibold text-success">
                  Matches operating state
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-danger/35 bg-danger/10 px-2.5 py-0.5 text-[13px] font-semibold text-danger">
                  Does not match operating state
                </span>
              ))}
          </div>
          <p className="font-mono text-[17px] font-bold text-text-primary">
            {headOfficeGstin || 'No GSTIN configured'}
          </p>
          {headOfficeGstin ? (
            <p className="text-[13px] text-text-secondary">
              State: {statutoryGstinStateName || 'Unknown'} ({statutoryGstinStateCode}) • PAN:{' '}
              <span className="font-mono font-semibold text-text-primary">
                {statutoryPan || '—'}
              </span>
            </p>
          ) : (
            <p className="text-[13px] text-text-secondary">
              Add a GSTIN to the head office branch to display registration details.
            </p>
          )}
        </section>
      </div>

      {/* Add / Edit Branch Dialog */}
      {(canManageBusinessProfile || canEditAssignedBranch) && <BranchDialog
        isOpen={isBranchModalOpen}
        editingBranchId={editingBranchId}
        initialValues={branchForm}
        existingCodes={branches
          .filter((b) => b.id !== editingBranchId)
          .map((b) => String(b.code || '').toUpperCase())}
        existingHeadOffice={
          branches.find((b) => b.isHeadOffice)
            ? {
                id: branches.find((b) => b.isHeadOffice).id,
                name: branches.find((b) => b.isHeadOffice).name,
              }
            : null
        }
        operatingStateCode={String(business?.stateCode || '33').padStart(2, '0')}
        submitting={branchSubmitting}
        onClose={closeBranchForm}
        onSubmit={handleSaveBranch}
        canManageHeadOffice={canManageBusinessProfile}
      />}
    </div>
  );
}
