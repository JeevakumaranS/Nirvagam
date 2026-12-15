'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, DataTableColumn } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { InvoiceTemplatesPanel } from '@/components/invoice-templates/invoice-templates-panel';
import {
  FileText,
  Plus,
  Receipt,
  Ruler,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface UnitRecord {
  id: string;
  symbol: string;
  name: string;
  decimalPlaces: number;
  isActive: boolean;
}

interface AdditionalChargeRecord {
  id: string;
  name: string;
  isActive: boolean;
}

type SettingsTab = 'units' | 'charges' | 'invoiceTemplates';
type StatusFilter = 'all' | 'enabled' | 'disabled';

function CatalogToolbar({
  title,
  counts,
  search,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  statusFilter,
  onStatusFilterChange,
  filterAriaLabel,
}: {
  title: string;
  counts: { total: number; enabled: number; disabled: number };
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchAriaLabel: string;
  statusFilter: StatusFilter;
  onStatusFilterChange: (value: StatusFilter) => void;
  filterAriaLabel: string;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-card">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary/50 px-3 py-1.5 text-xs">
            <span className="text-text-secondary">Total</span>
            <span className="font-semibold tabular-nums text-text-primary">
              {counts.total}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-1.5 text-xs">
            <span className="font-medium text-success">Enabled</span>
            <span className="font-semibold tabular-nums text-success">
              {counts.enabled}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-secondary/50 px-3 py-1.5 text-xs">
            <span className="text-text-secondary">Disabled</span>
            <span className="font-semibold tabular-nums text-text-primary">
              {counts.disabled}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full min-w-0 sm:max-w-xs">
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAriaLabel}
            className="!h-auto min-h-[2.25rem] py-1.5 !text-xs"
            prefixIcon={<Search className="h-3.5 w-3.5" />}
            suffixIcon={
              search ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="rounded p-0.5 text-text-tertiary hover:text-text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
          />
        </div>

        <div
          role="group"
          aria-label={filterAriaLabel}
          className="inline-flex w-full shrink-0 items-center rounded-lg border border-border bg-surface-secondary/60 p-0.5 sm:w-auto"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'enabled', label: 'Enabled' },
              { id: 'disabled', label: 'Disabled' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={statusFilter === opt.id}
              onClick={() => onStatusFilterChange(opt.id)}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-all sm:flex-initial ${
                statusFilter === opt.id
                  ? 'bg-surface text-text-primary shadow-subtle'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CustomizationPage() {
  const { toast } = useToast();

  // Units state
  const [units, setUnits] = useState<UnitRecord[]>([]);
  const [newUnit, setNewUnit] = useState({ symbol: '', name: '', decimalPlaces: '0' });
  const [isAddUnitOpen, setIsAddUnitOpen] = useState(false);
  const [savingUnit, setSavingUnit] = useState(false);
  const [unitFormError, setUnitFormError] = useState('');
  const [unitSearch, setUnitSearch] = useState('');
  const [unitStatusFilter, setUnitStatusFilter] = useState<StatusFilter>('all');
  const [unitPage, setUnitPage] = useState(1);
  const [unitPageSize, setUnitPageSize] = useState(10);

  // Additional charges state
  const [additionalCharges, setAdditionalCharges] = useState<AdditionalChargeRecord[]>([]);
  const [newCharge, setNewCharge] = useState({ name: '' });
  const [isAddChargeOpen, setIsAddChargeOpen] = useState(false);
  const [savingCharge, setSavingCharge] = useState(false);
  const [chargeFormError, setChargeFormError] = useState('');
  const [chargeSearch, setChargeSearch] = useState('');
  const [chargeStatusFilter, setChargeStatusFilter] = useState<StatusFilter>('all');
  const [chargePage, setChargePage] = useState(1);
  const [chargePageSize, setChargePageSize] = useState(10);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<SettingsTab>('units');
  const tabIdPrefix = useId();

  useEffect(() => {
    Promise.all([loadUnits(), loadAdditionalCharges()]).finally(() => {
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'invoice-templates') {
      setActiveTab('invoiceTemplates');
    }
  }, []);

  async function loadAdditionalCharges() {
    try {
      const res = await apiFetch('/purchases/additional-charges');
      setAdditionalCharges(Array.isArray(res) ? res : []);
    } catch {}
  }

  async function handleToggleAdditionalCharge(id: string, isActive: boolean) {
    try {
      await apiFetch(`/purchases/additional-charges/${id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      });
      setAdditionalCharges((prev) => prev.map((c) => (c.id === id ? { ...c, isActive } : c)));
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Unable to update charge',
        message: err?.message || 'Failed to update charge',
      });
    }
  }

  function openAddChargeModal() {
    setChargeFormError('');
    setNewCharge({ name: '' });
    setIsAddChargeOpen(true);
  }

  function closeAddChargeModal() {
    if (savingCharge) return;
    setIsAddChargeOpen(false);
    setChargeFormError('');
  }

  async function handleCreateAdditionalCharge(e: React.FormEvent) {
    e.preventDefault();
    if (!newCharge.name.trim()) return;
    setSavingCharge(true);
    setChargeFormError('');
    try {
      await apiFetch('/purchases/additional-charges', {
        method: 'POST',
        body: JSON.stringify({
          name: newCharge.name.trim(),
        }),
      });
      setNewCharge({ name: '' });
      setIsAddChargeOpen(false);
      await loadAdditionalCharges();
      toast({
        type: 'success',
        title: 'Custom charge added',
      });
    } catch (err: any) {
      setChargeFormError(err?.message || 'Failed to create charge');
    } finally {
      setSavingCharge(false);
    }
  }

  async function handleDeleteAdditionalCharge(id: string) {
    try {
      await apiFetch(`/purchases/additional-charges/${id}`, { method: 'DELETE' });
      setAdditionalCharges((prev) => prev.filter((c) => c.id !== id));
      toast({
        type: 'success',
        title: 'Additional charge deleted',
      });
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Unable to delete charge',
        message: err?.message || 'Failed to delete charge',
      });
    }
  }

  async function loadUnits() {
    try {
      const res = await apiFetch('/products/meta/units');
      setUnits(Array.isArray(res) ? res : []);
    } catch {}
  }

  async function handleToggleUnit(id: string, isActive: boolean) {
    try {
      await apiFetch(`/products/meta/units/${id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      });
      setUnits((prev) => prev.map((u) => (u.id === id ? { ...u, isActive } : u)));
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Unable to update unit',
        message: err?.message || 'Failed to update unit',
      });
    }
  }

  function openAddUnitModal() {
    setUnitFormError('');
    setNewUnit({ symbol: '', name: '', decimalPlaces: '0' });
    setIsAddUnitOpen(true);
  }

  function closeAddUnitModal() {
    if (savingUnit) return;
    setIsAddUnitOpen(false);
    setUnitFormError('');
  }

  async function handleCreateCustomUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!newUnit.symbol.trim() || !newUnit.name.trim()) return;
    setSavingUnit(true);
    setUnitFormError('');
    try {
      await apiFetch('/products/meta/units', {
        method: 'POST',
        body: JSON.stringify({
          symbol: newUnit.symbol.trim().toUpperCase(),
          name: newUnit.name.trim(),
          decimalPlaces: Number(newUnit.decimalPlaces || 0),
        }),
      });
      setNewUnit({ symbol: '', name: '', decimalPlaces: '0' });
      setIsAddUnitOpen(false);
      await loadUnits();
      toast({
        type: 'success',
        title: 'Custom unit added',
      });
    } catch (err: any) {
      setUnitFormError(err?.message || 'Failed to create unit');
    } finally {
      setSavingUnit(false);
    }
  }

  async function handleDeleteUnit(id: string) {
    try {
      await apiFetch(`/products/meta/units/${id}`, { method: 'DELETE' });
      setUnits((prev) => prev.filter((u) => u.id !== id));
      toast({
        type: 'success',
        title: 'Unit deleted',
      });
    } catch (err: any) {
      toast({
        type: 'error',
        title: 'Unable to delete unit',
        message: err?.message || 'Failed to delete unit',
      });
    }
  }

  const unitCounts = useMemo(() => {
    const total = units.length;
    const enabled = units.filter((u) => u.isActive).length;
    return { total, enabled, disabled: total - enabled };
  }, [units]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return units.filter((u) => {
      if (unitStatusFilter === 'enabled' && !u.isActive) return false;
      if (unitStatusFilter === 'disabled' && u.isActive) return false;
      if (!q) return true;
      return u.symbol.toLowerCase().includes(q) || u.name.toLowerCase().includes(q);
    });
  }, [units, unitSearch, unitStatusFilter]);

  const totalUnitPages = Math.max(1, Math.ceil(filteredUnits.length / unitPageSize));
  const safeUnitPage = Math.min(unitPage, totalUnitPages);

  useEffect(() => {
    setUnitPage(1);
  }, [unitSearch, unitStatusFilter, unitPageSize]);

  useEffect(() => {
    if (unitPage > totalUnitPages) setUnitPage(totalUnitPages);
  }, [unitPage, totalUnitPages]);

  const paginatedUnits = useMemo(() => {
    const start = (safeUnitPage - 1) * unitPageSize;
    return filteredUnits.slice(start, start + unitPageSize);
  }, [filteredUnits, safeUnitPage, unitPageSize]);

  const chargeCounts = useMemo(() => {
    const total = additionalCharges.length;
    const enabled = additionalCharges.filter((c) => c.isActive).length;
    return { total, enabled, disabled: total - enabled };
  }, [additionalCharges]);

  const filteredCharges = useMemo(() => {
    const q = chargeSearch.trim().toLowerCase();
    return additionalCharges.filter((c) => {
      if (chargeStatusFilter === 'enabled' && !c.isActive) return false;
      if (chargeStatusFilter === 'disabled' && c.isActive) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q);
    });
  }, [additionalCharges, chargeSearch, chargeStatusFilter]);

  const totalChargePages = Math.max(1, Math.ceil(filteredCharges.length / chargePageSize));
  const safeChargePage = Math.min(chargePage, totalChargePages);

  useEffect(() => {
    setChargePage(1);
  }, [chargeSearch, chargeStatusFilter, chargePageSize]);

  useEffect(() => {
    if (chargePage > totalChargePages) setChargePage(totalChargePages);
  }, [chargePage, totalChargePages]);

  const paginatedCharges = useMemo(() => {
    const start = (safeChargePage - 1) * chargePageSize;
    return filteredCharges.slice(start, start + chargePageSize);
  }, [filteredCharges, safeChargePage, chargePageSize]);

  const unitColumns: DataTableColumn<UnitRecord>[] = [
    {
      key: 'symbol',
      header: 'Symbol',
      headerClassName: '!h-10 !py-2 w-32',
      cellClassName: '!py-2.5',
      render: (u) => (
        <span className="inline-flex items-center rounded-md border border-border bg-surface-secondary/70 px-2 py-0.5 font-mono text-xs font-semibold text-accent">
          {u.symbol}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Unit Name',
      headerClassName: '!h-10 !py-2',
      cellClassName: '!py-2.5',
      render: (u) => (
        <span className="break-words font-medium text-text-primary">{u.name}</span>
      ),
    },
    {
      key: 'decimalPlaces',
      header: 'Decimal Places',
      align: 'center',
      numeric: true,
      headerClassName: '!h-10 !py-2 w-36',
      cellClassName: '!py-2.5 !text-center',
      render: (u) => (
        <span className="font-mono text-xs tabular-nums text-text-secondary">
          {u.decimalPlaces}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      headerClassName: '!h-10 !py-2 w-32',
      cellClassName: '!py-2.5',
      render: (u) => (
        <Badge variant={u.isActive ? 'success' : 'neutral'} size="sm">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              u.isActive ? 'bg-success' : 'bg-text-tertiary'
            }`}
          />
          {u.isActive ? 'Enabled' : 'Disabled'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      headerClassName: '!h-10 !py-2 w-36',
      cellClassName: '!py-2.5',
      render: (u) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Switch
            checked={Boolean(u.isActive)}
            onChange={(val) => handleToggleUnit(u.id, val)}
            className="!min-h-0"
          />
          <button
            type="button"
            onClick={() => handleDeleteUnit(u.id)}
            aria-label={`Delete unit ${u.name}`}
            title={`Delete ${u.name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const chargeColumns: DataTableColumn<AdditionalChargeRecord>[] = [
    {
      key: 'name',
      header: 'Charge Name',
      headerClassName: '!h-10 !py-2',
      cellClassName: '!py-2.5',
      render: (c) => (
        <span className="break-words font-medium text-text-primary">{c.name}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      headerClassName: '!h-10 !py-2 w-32',
      cellClassName: '!py-2.5',
      render: (c) => (
        <Badge variant={c.isActive ? 'success' : 'neutral'} size="sm">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              c.isActive ? 'bg-success' : 'bg-text-tertiary'
            }`}
          />
          {c.isActive ? 'Enabled' : 'Disabled'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      headerClassName: '!h-10 !py-2 w-36',
      cellClassName: '!py-2.5',
      render: (c) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Switch
            checked={Boolean(c.isActive)}
            onChange={(val) => handleToggleAdditionalCharge(c.id, val)}
            className="!min-h-0"
          />
          <button
            type="button"
            onClick={() => handleDeleteAdditionalCharge(c.id)}
            aria-label={`Delete charge ${c.name}`}
            title={`Delete ${c.name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64 rounded-lg" />
        <Skeleton className="h-11 w-full max-w-lg rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  const unitsTabId = `${tabIdPrefix}-tab-units`;
  const chargesTabId = `${tabIdPrefix}-tab-charges`;
  const templatesTabId = `${tabIdPrefix}-tab-templates`;

  return (
    <div className="min-w-0 space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-text-primary [text-wrap:balance]">
            {activeTab === 'invoiceTemplates' ? 'Invoice Templates' : 'Settings'}
          </h2>
        </div>

        {activeTab === 'units' && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openAddUnitModal}
            icon={<Plus className="h-3.5 w-3.5" />}
            className="self-start sm:self-auto"
          >
            Add Custom Unit
          </Button>
        )}

        {activeTab === 'charges' && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openAddChargeModal}
            icon={<Plus className="h-3.5 w-3.5" />}
            className="self-start sm:self-auto"
          >
            Add Custom Charge
          </Button>
        )}
      </div>

      {/* Single-Row Scrollable Tab Navigation */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border bg-surface-secondary/70 p-1 [scrollbar-width:thin]"
      >
        <button
          id={unitsTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'units'}
          onClick={() => setActiveTab('units')}
          className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            activeTab === 'units'
              ? 'bg-surface text-accent shadow-subtle border border-border/70 after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-accent'
              : 'text-text-secondary hover:text-text-primary border border-transparent'
          }`}
        >
          <Ruler className="h-3.5 w-3.5 shrink-0" />
          <span>Units of Measure</span>
          <span className="rounded-full bg-surface-secondary px-1.5 py-0.5 text-[11px] tabular-nums text-text-secondary">
            {unitCounts.enabled}/{unitCounts.total}
          </span>
        </button>

        <button
          id={chargesTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'charges'}
          onClick={() => setActiveTab('charges')}
          className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            activeTab === 'charges'
              ? 'bg-surface text-accent shadow-subtle border border-border/70 after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-accent'
              : 'text-text-secondary hover:text-text-primary border border-transparent'
          }`}
        >
          <Receipt className="h-3.5 w-3.5 shrink-0" />
          <span>Additional Charges</span>
          <span className="rounded-full bg-surface-secondary px-1.5 py-0.5 text-[11px] tabular-nums text-text-secondary">
            {chargeCounts.enabled}/{chargeCounts.total}
          </span>
        </button>

        <button
          id={templatesTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'invoiceTemplates'}
          onClick={() => setActiveTab('invoiceTemplates')}
          className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            activeTab === 'invoiceTemplates'
              ? 'bg-surface text-accent shadow-subtle border border-border/70 after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-accent'
              : 'text-text-secondary hover:text-text-primary border border-transparent'
          }`}
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span>Invoice Templates</span>
        </button>
      </div>

      {/* TAB 1: UNITS OF MEASURE */}
      {activeTab === 'units' && (
        <section
          role="tabpanel"
          aria-labelledby={unitsTabId}
          className="min-w-0 space-y-4"
        >
          <CatalogToolbar
            title="Measurement Units"
            counts={unitCounts}
            search={unitSearch}
            onSearchChange={setUnitSearch}
            searchPlaceholder="Search by symbol or unit name..."
            searchAriaLabel="Search measurement units"
            statusFilter={unitStatusFilter}
            onStatusFilterChange={setUnitStatusFilter}
            filterAriaLabel="Filter units by status"
          />

          <DataTable
            columns={unitColumns}
            data={paginatedUnits}
            keyExtractor={(u) => u.id}
            emptyTitle="No measurement units found"
            emptyMessage={
              unitSearch || unitStatusFilter !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Add a custom unit to get started.'
            }
            emptyAction={
              unitSearch || unitStatusFilter !== 'all'
                ? {
                    label: 'Reset Filters',
                    onClick: () => {
                      setUnitSearch('');
                      setUnitStatusFilter('all');
                    },
                  }
                : {
                    label: 'Add Custom Unit',
                    onClick: openAddUnitModal,
                    icon: <Plus className="h-3.5 w-3.5" />,
                  }
            }
            renderMobileCard={(u) => (
              <div className="space-y-3 rounded-xl border border-border bg-surface p-3.5 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-md border border-border bg-surface-secondary/70 px-2 py-0.5 font-mono text-xs font-semibold text-accent">
                        {u.symbol}
                      </span>
                      <Badge variant={u.isActive ? 'success' : 'neutral'} size="sm">
                        {u.isActive ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                    <p className="break-words text-sm font-medium text-text-primary">{u.name}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Switch
                      checked={Boolean(u.isActive)}
                      onChange={(val) => handleToggleUnit(u.id, val)}
                      className="!min-h-0"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteUnit(u.id)}
                      aria-label={`Delete unit ${u.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-tertiary hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border/60 pt-2 text-xs">
                  <span className="text-text-secondary">Decimal Places</span>
                  <span className="font-mono font-medium tabular-nums text-text-primary">
                    {u.decimalPlaces}
                  </span>
                </div>
              </div>
            )}
            pagination={{
              page: safeUnitPage,
              pageSize: unitPageSize,
              total: filteredUnits.length,
              onPageChange: setUnitPage,
              onPageSizeChange: setUnitPageSize,
              pageSizeOptions: [10, 25, 50, 100],
            }}
          />
        </section>
      )}

      {/* TAB 2: ADDITIONAL CHARGES */}
      {activeTab === 'charges' && (
        <section
          role="tabpanel"
          aria-labelledby={chargesTabId}
          className="min-w-0 space-y-4"
        >
          <CatalogToolbar
            title="Additional Charges"
            counts={chargeCounts}
            search={chargeSearch}
            onSearchChange={setChargeSearch}
            searchPlaceholder="Search by charge name..."
            searchAriaLabel="Search additional charges"
            statusFilter={chargeStatusFilter}
            onStatusFilterChange={setChargeStatusFilter}
            filterAriaLabel="Filter additional charges by status"
          />

          <DataTable
            columns={chargeColumns}
            data={paginatedCharges}
            keyExtractor={(c) => c.id}
            emptyTitle="No additional charges found"
            emptyMessage={
              chargeSearch || chargeStatusFilter !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Add a custom charge to get started.'
            }
            emptyAction={
              chargeSearch || chargeStatusFilter !== 'all'
                ? {
                    label: 'Reset Filters',
                    onClick: () => {
                      setChargeSearch('');
                      setChargeStatusFilter('all');
                    },
                  }
                : {
                    label: 'Add Custom Charge',
                    onClick: openAddChargeModal,
                    icon: <Plus className="h-3.5 w-3.5" />,
                  }
            }
            renderMobileCard={(c) => (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-card">
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm font-medium text-text-primary">{c.name}</p>
                  <Badge variant={c.isActive ? 'success' : 'neutral'} size="sm">
                    {c.isActive ? 'Enabled' : 'Disabled'}
                  </Badge>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Switch
                    checked={Boolean(c.isActive)}
                    onChange={(val) => handleToggleAdditionalCharge(c.id, val)}
                    className="!min-h-0"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteAdditionalCharge(c.id)}
                    aria-label={`Delete charge ${c.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-tertiary hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
            pagination={{
              page: safeChargePage,
              pageSize: chargePageSize,
              total: filteredCharges.length,
              onPageChange: setChargePage,
              onPageSizeChange: setChargePageSize,
              pageSizeOptions: [10, 25, 50, 100],
            }}
          />
        </section>
      )}

      {/* TAB 3: INVOICE TEMPLATES */}
      {activeTab === 'invoiceTemplates' && (
        <section
          role="tabpanel"
          aria-labelledby={templatesTabId}
          className="min-w-0"
        >
          <InvoiceTemplatesPanel />
        </section>
      )}

      {/* ADD CUSTOM UNIT MODAL */}
      <Modal
        isOpen={isAddUnitOpen}
        onClose={closeAddUnitModal}
        title="Add Custom Unit"
        description="Define an additional measurement unit specific to your business."
        maxWidth="sm"
      >
        <form onSubmit={handleCreateCustomUnit} className="space-y-4">
          {unitFormError && (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {unitFormError}
            </div>
          )}

          <Input
            label="Unit Symbol *"
            placeholder="e.g. BUNDLE, DOZEN, SQFT"
            value={newUnit.symbol}
            onChange={(e) => setNewUnit({ ...newUnit, symbol: e.target.value })}
            className="!h-auto min-h-[2.5rem] py-2 !text-sm uppercase"
            autoFocus
            required
          />

          <Input
            label="Unit Name *"
            placeholder="e.g. Bundle, Dozen, Square Feet"
            value={newUnit.name}
            onChange={(e) => setNewUnit({ ...newUnit, name: e.target.value })}
            className="!h-auto min-h-[2.5rem] py-2 !text-sm"
            required
          />

          <Input
            label="Decimal Places"
            type="number"
            min="0"
            max="3"
            value={newUnit.decimalPlaces}
            onChange={(e) => setNewUnit({ ...newUnit, decimalPlaces: e.target.value })}
            hint="Enter 0 for whole units, or up to 3 decimals."
            className="!h-auto min-h-[2.5rem] py-2 !text-sm"
          />

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={closeAddUnitModal}
              disabled={savingUnit}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={savingUnit}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              Add Custom Unit
            </Button>
          </div>
        </form>
      </Modal>

      {/* ADD CUSTOM CHARGE MODAL */}
      <Modal
        isOpen={isAddChargeOpen}
        onClose={closeAddChargeModal}
        title="Add Custom Charge"
        description="Define an additional charge specific to your business."
        maxWidth="sm"
      >
        <form onSubmit={handleCreateAdditionalCharge} className="space-y-4">
          {chargeFormError && (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {chargeFormError}
            </div>
          )}

          <Input
            label="Charge Name *"
            placeholder="e.g. Packaging, Toll, Insurance"
            value={newCharge.name}
            onChange={(e) => setNewCharge({ name: e.target.value })}
            className="!h-auto min-h-[2.5rem] py-2 !text-sm"
            autoFocus
            required
          />

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={closeAddChargeModal}
              disabled={savingCharge}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={savingCharge}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              Add Custom Charge
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
