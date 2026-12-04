'use client';

import React, { useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyState,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatINR } from '@/components/accounting/format';
import { Edit2, Play, Plus, Power, Search, Trash2 } from 'lucide-react';

export interface IncomeCategoryRecord {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  group: string;
  isActive: boolean;
  isSystem: boolean;
  transactionCount?: number;
  invoiceCount?: number;
}

export interface RecurringIncomeRecord {
  id: string;
  title: string;
  categoryAccountId: string;
  categoryName: string;
  categoryCode: string;
  paymentAccountId: string;
  paymentAccountName: string;
  paymentAccountCode: string;
  paymentMode: string;
  amount: number;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  startDate: string;
  nextRunDate: string;
  lastGeneratedAt?: string | null;
  reference?: string | null;
  notes?: string | null;
  isActive: boolean;
}

export interface PaymentAccountOption {
  id: string;
  label: string;
  account: { id: string; code: string; name: string };
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function IncomeCategoriesView({
  categories,
  canManage,
  canDelete,
  onRefresh,
}: {
  categories: IncomeCategoryRecord[];
  canManage: boolean;
  canDelete: boolean;
  onRefresh: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] =
    useState<IncomeCategoryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.code || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q),
    );
  }, [categories, search]);

  const handleToggle = async (cat: IncomeCategoryRecord) => {
    if (cat.isSystem && cat.isActive) {
      toast({
        type: 'warning',
        title: 'System category is protected',
        message: 'System income accounts cannot be deactivated.',
      });
      return;
    }

    try {
      const action = cat.isActive ? 'deactivate' : 'activate';
      await apiFetch(`/accounting/chart-of-accounts/${cat.id}/${action}`, { method: 'POST' });
      toast({
        type: 'success',
        title: cat.isActive ? 'Category deactivated' : 'Category activated',
        message: cat.name,
      });
      await onRefresh();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Action failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleDelete = async () => {
    const cat = deleteTarget;
    if (!cat || !canDelete) return;
    if (cat.isSystem) {
      toast({
        type: 'warning',
        title: 'System category is protected',
        message: 'System income accounts cannot be deleted.',
      });
      return;
    }

    setDeleting(true);
    try {
      await apiFetch(`/accounting/chart-of-accounts/${cat.id}`, { method: 'DELETE' });
      toast({
        type: 'success',
        title: 'Income category deleted',
        message: cat.name,
      });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Unable to delete income category',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Income categories</h2>
            <p className="mt-0.5 text-[11px] text-text-tertiary">
              Manage active income accounts used to classify business earnings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Search income categories"
              placeholder="Search categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              prefixIcon={<Search className="h-3.5 w-3.5" />}
              className="w-56"
            />
          </div>
        </div>

        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Account code</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Transactions</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableEmptyState
                message={
                  search.trim()
                    ? 'No matching income categories.'
                    : 'No income categories yet. Add one from the Add Income form.'
                }
              />
            ) : (
              filtered.map((cat) => (
                <TableRow key={cat.id}>
                  <TableCell>
                    <div className="font-medium text-text-primary">{cat.name}</div>
                    {cat.isSystem && (
                      <span className="text-[10px] uppercase tracking-wider text-text-tertiary">
                        System
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono">{cat.code}</TableCell>
                  <TableCell className="text-text-secondary">{cat.description || '—'}</TableCell>
                  <TableCell className="text-right font-mono">{cat.transactionCount ?? 0}</TableCell>
                  <TableCell>
                    <Badge variant={cat.isActive ? 'success' : 'neutral'}>
                      {cat.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex items-center justify-center gap-1">
                      {canManage &&
                        (cat.isSystem && cat.isActive ? (
                          <span
                            className="text-xs text-text-tertiary"
                            title="System income accounts cannot be deactivated"
                          >
                            Protected
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggle(cat)}
                          >
                            {cat.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        ))}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-10 w-10 p-0"
                        aria-label={`Delete income category ${cat.name}`}
                        title={
                          !canDelete
                            ? 'Requires Business Owner role or accounting:edit permission'
                            : cat.isSystem
                              ? 'System income accounts cannot be deleted'
                              : 'Delete income category'
                        }
                        disabled={!canDelete || cat.isSystem || deleting}
                        onClick={() => setDeleteTarget(cat)}
                        icon={
                          <Trash2
                            className={`h-6 w-6 text-rose-500 ${
                              !canDelete || cat.isSystem
                                ? 'opacity-40'
                                : ''
                            }`}
                          />
                        }
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Delete income category?"
        description="Categories with transaction history cannot be deleted."
        maxWidth="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              Delete{" "}
              <span className="font-medium text-text-primary">
                {deleteTarget.name}
              </span>
              ?
            </p>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={deleting}
                onClick={() => void handleDelete()}
              >
                Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

export function RecurringIncomeView({
  records,
  categories,
  paymentOptions,
  canCreate,
  canEdit,
  onRefresh,
}: {
  records: RecurringIncomeRecord[];
  categories: IncomeCategoryRecord[];
  paymentOptions: PaymentAccountOption[];
  canCreate: boolean;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringIncomeRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [generatingId, setGeneratingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [categoryAccountId, setCategoryAccountId] = useState('');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [paymentMode, setPaymentMode] = useState('BANK');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories],
  );

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'ACTIVE') return records.filter((r) => r.isActive);
    if (statusFilter === 'INACTIVE') return records.filter((r) => !r.isActive);
    return records;
  }, [records, statusFilter]);

  const openModal = (rec?: RecurringIncomeRecord) => {
    setEditing(rec || null);
    setTitle(rec?.title || '');
    setCategoryAccountId(rec?.categoryAccountId || activeCategories[0]?.id || '');
    setPaymentAccountId(rec?.paymentAccountId || paymentOptions[0]?.account.id || '');
    setPaymentMode(rec?.paymentMode || paymentOptions[0]?.id || 'BANK');
    setAmount(rec ? String(rec.amount) : '');
    setFrequency(rec?.frequency || 'MONTHLY');
    setStartDate(rec?.startDate ? rec.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10));
    setReference(rec?.reference || '');
    setNotes(rec?.notes || '');
    setIsActive(rec ? rec.isActive : true);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const numericAmount = Number(amount);
    if (!title.trim() || !categoryAccountId || !paymentAccountId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast({ type: 'warning', title: 'Missing fields', message: 'Please fill in title, category, account, and valid amount.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        categoryAccountId,
        paymentAccountId,
        paymentMode,
        amount: numericAmount,
        frequency,
        startDate,
        nextRunDate: editing ? editing.nextRunDate.slice(0, 10) : startDate,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        isActive,
      };
      if (editing) {
        await apiFetch(`/accounting/recurring-incomes/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast({ type: 'success', title: 'Recurring income updated', message: title.trim() });
      } else {
        await apiFetch('/accounting/recurring-incomes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast({ type: 'success', title: 'Recurring income created', message: title.trim() });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Save failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rec: RecurringIncomeRecord) => {
    try {
      await apiFetch(`/accounting/recurring-incomes/${rec.id}/toggle`, { method: 'POST' });
      toast({
        type: 'success',
        title: rec.isActive ? 'Schedule paused' : 'Schedule activated',
        message: rec.title,
      });
      await onRefresh();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Unable to update status',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleGenerate = async (rec: RecurringIncomeRecord) => {
    setGeneratingId(rec.id);
    try {
      await apiFetch(`/accounting/recurring-incomes/${rec.id}/generate`, { method: 'POST' });
      toast({
        type: 'success',
        title: 'Income posted',
        message: `Generated journal entry for ${rec.title}.`,
      });
      await onRefresh();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Generation failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setGeneratingId(null);
    }
  };

  const handleDelete = async (rec: RecurringIncomeRecord) => {
    if (!window.confirm(`Delete recurring income “${rec.title}”?`)) return;
    try {
      await apiFetch(`/accounting/recurring-incomes/${rec.id}`, { method: 'DELETE' });
      toast({ type: 'success', title: 'Recurring income deleted', message: rec.title });
      await onRefresh();
    } catch (err) {
      toast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  return (
    <>
      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Recurring income</h2>
            <p className="mt-0.5 text-[11px] text-text-tertiary">
              Create and manage recurring income schedules (Daily, Weekly, Monthly, Yearly).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-8 items-center rounded-sm border border-border bg-surface-secondary p-0.5 text-xs">
              {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`h-7 rounded-[4px] px-2.5 font-medium transition-colors ${
                    statusFilter === tab
                      ? 'bg-surface text-text-primary shadow-subtle'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Inactive'}
                </button>
              ))}
            </div>

            {canCreate && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => openModal()}
              >
                Add Recurring Income
              </Button>
            )}
          </div>
        </div>

        <Table className="min-w-[900px]">
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Schedule</TableHead>
              <TableHead>Account</TableHead>
              <TableHead>Next Run</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRecords.length === 0 ? (
              <TableEmptyState
                message={
                  records.length === 0
                    ? 'No recurring income schedules yet. Click “Add Recurring Income” to create one.'
                    : 'No recurring income records match this status filter.'
                }
              />
            ) : (
              filteredRecords.map((rec) => (
                <TableRow key={rec.id}>
                  <TableCell>
                    <div className="font-medium text-text-primary">{rec.title}</div>
                    {rec.reference && (
                      <div className="font-mono text-[10px] text-text-tertiary">{rec.reference}</div>
                    )}
                  </TableCell>
                  <TableCell>{rec.categoryName}</TableCell>
                  <TableCell>
                    <Badge variant="accent">{rec.frequency}</Badge>
                  </TableCell>
                  <TableCell className="text-text-secondary">{rec.paymentAccountName}</TableCell>
                  <TableCell className="font-mono text-xs">{formatDate(rec.nextRunDate)}</TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    {formatINR(rec.amount)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={rec.isActive ? 'success' : 'neutral'}>
                      {rec.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {canCreate && rec.isActive && (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={generatingId === rec.id}
                          onClick={() => void handleGenerate(rec)}
                          icon={<Play className="h-3 w-3" />}
                        >
                          Generate
                        </Button>
                      )}
                      {canEdit && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openModal(rec)}
                            icon={<Edit2 className="h-3 w-3" />}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggle(rec)}
                            icon={<Power className="h-3 w-3" />}
                          >
                            {rec.isActive ? 'Pause' : 'Activate'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() => void handleDelete(rec)}
                            icon={<Trash2 className="h-3 w-3" />}
                          >
                            Delete
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>

      <Modal
        isOpen={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        title={editing ? 'Edit recurring income' : 'Add recurring income'}
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Title *"
              required
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly Retainer Fee"
            />
            <Select
              label="Income category *"
              required
              value={categoryAccountId}
              onChange={(e) => setCategoryAccountId(e.target.value)}
            >
              <option value="" disabled>
                Select category
              </option>
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Input
              label="Amount (₹) *"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
            <Select
              label="Schedule frequency *"
              required
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RecurringIncomeRecord['frequency'])}
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="YEARLY">Yearly</option>
            </Select>
            <Select
              label="Deposit / settlement account *"
              required
              value={paymentAccountId}
              onChange={(e) => {
                const nextId = e.target.value;
                setPaymentAccountId(nextId);
                const matched = paymentOptions.find((o) => o.account.id === nextId);
                if (matched) setPaymentMode(matched.id);
              }}
            >
              <option value="" disabled>
                Select account
              </option>
              {paymentOptions.map((o) => (
                <option key={o.id} value={o.account.id}>
                  {o.label}
                </option>
              ))}
            </Select>
            <CalendarPicker
              mode="date"
              label="Start date *"
              required
              value={startDate}
              onChange={setStartDate}
            />
            <Input
              label="Reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Optional reference"
            />
            <Select
              label="Status"
              value={isActive ? 'ACTIVE' : 'INACTIVE'}
              onChange={(e) => setIsActive(e.target.value === 'ACTIVE')}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </div>
          <Input
            label="Notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional description or notes"
          />
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editing ? 'Save Changes' : 'Create Schedule'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
