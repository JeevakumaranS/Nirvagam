'use client';

import React, { useState } from 'react';
import {
  Account,
  Department,
  FinancialYear,
  JournalLine,
  PartySummary,
  Voucher,
  VoucherType,
} from '@/services/accounting/types';
import { apiFetch } from '@/lib/api';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { JournalLinesGrid } from './JournalLinesGrid';
import { useToast } from '@/components/ui/toast';

interface VoucherFormProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultType: VoucherType;
  editingDraft?: Voucher | null;
  correctionOfVoucherId?: string;
  actor: string;
  canPost: boolean;
  accounts: Account[];
  branches: Array<{ id: string; name: string }>;
  financialYears: FinancialYear[];
  customers: PartySummary[];
  suppliers: PartySummary[];
  departments: Department[];
}

export function VoucherForm({
  open,
  onClose,
  onSaved,
  defaultType,
  editingDraft,
  correctionOfVoucherId,
  actor,
  canPost,
  accounts,
  branches,
  financialYears,
  customers,
  suppliers,
  departments,
}: VoucherFormProps) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const activeFy = financialYears.find((f) => f.isActive) || financialYears[0];

  const [voucherType, setVoucherType] = useState<VoucherType>(
    editingDraft?.voucherType || defaultType,
  );
  const [date, setDate] = useState(
    editingDraft?.date || new Date().toISOString().slice(0, 10),
  );
  const [branchId, setBranchId] = useState(editingDraft?.branchId || branches[0]?.id || '');
  const [financialYearId, setFinancialYearId] = useState(
    editingDraft?.financialYearId || activeFy?.id || '',
  );
  const [narration, setNarration] = useState(editingDraft?.narration || '');
  const [sourceDocNumber, setSourceDocNumber] = useState(editingDraft?.sourceDocNumber || '');
  const [lines, setLines] = useState<JournalLine[]>(
    editingDraft?.lines || [
      { id: 'jl-1', accountId: '', debit: 0, credit: 0 },
      { id: 'jl-2', accountId: '', debit: 0, credit: 0 },
    ],
  );

  const handleAction = async (mode: 'DRAFT' | 'POST') => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const payload = {
        id: editingDraft?.id,
        voucherType,
        date,
        financialYearId,
        branchId,
        narration: narration.trim() || `${voucherType} entry`,
        sourceDocNumber: sourceDocNumber.trim() || undefined,
        correctionOfVoucherId,
        lines,
      };
      const sourceType = voucherType === 'RECEIPT' ? 'CUSTOMER_RECEIPT' : voucherType === 'PAYMENT' ? 'SUPPLIER_PAYMENT' : `MANUAL_${voucherType}`;
      const endpoint = editingDraft?.id ? `/accounting/journals/${editingDraft.id}` : '/accounting/journals';
      const idempotencyKey = typeof crypto !== 'undefined' ? crypto.randomUUID() : undefined;
      const normalizedLines = payload.lines.map((line) => ({ accountId: line.accountId, debit: line.debit, credit: line.credit, notes: line.narration, partyType: line.partyType, partyId: line.partyId }));
      if (mode === 'POST' && !editingDraft?.id && (voucherType === 'RECEIPT' || voucherType === 'PAYMENT')) {
        const money = normalizedLines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
        if (!Number.isFinite(money) || money <= 0) throw new Error('Enter a valid voucher amount');
        if (voucherType === 'RECEIPT') {
          const deposit = normalizedLines.find((line) => line.debit > 0 && accounts.find((account) => account.id === line.accountId && (account.isCash || account.isBank)));
          const counterpart = normalizedLines.find((line) => line.credit > 0 && line.accountId !== deposit?.accountId);
          const depositAccount = accounts.find((account) => account.id === deposit?.accountId);
          if (!deposit || !counterpart || !depositAccount) throw new Error('Receipt requires a Cash/Bank debit and a credit account');
          const customerLine = counterpart.partyType === 'CUSTOMER' ? counterpart : undefined;
          await apiFetch('/books/receipts', { method: 'POST', body: JSON.stringify({ receiptType: customerLine ? 'CUSTOMER_PAYMENT' : 'OTHER_INCOME', date: payload.date, amount: money, mode: depositAccount.isCash ? 'CASH' : 'BANK_TRANSFER', accountId: deposit.accountId, customerId: customerLine?.partyId, incomeAccountId: customerLine ? undefined : counterpart.accountId, notes: payload.narration, idempotencyKey }) });
        } else {
          const source = normalizedLines.find((line) => line.credit > 0 && accounts.find((account) => account.id === line.accountId && (account.isCash || account.isBank)));
          const target = normalizedLines.find((line) => line.debit > 0 && line.accountId !== source?.accountId);
          const sourceAccount = accounts.find((account) => account.id === source?.accountId);
          if (!source || !target || !sourceAccount) throw new Error('Payment requires a debit account and a Cash/Bank credit');
          const supplierLine = target.partyType === 'SUPPLIER' ? target : undefined;
          await apiFetch('/books/payments', { method: 'POST', body: JSON.stringify({ paymentType: supplierLine ? 'SUPPLIER_PAYMENT' : 'EXPENSE', date: payload.date, amount: money, mode: sourceAccount.isCash ? 'CASH' : 'BANK_TRANSFER', fromAccountId: source.accountId, supplierId: supplierLine?.partyId, targetAccountId: supplierLine ? undefined : target.accountId, notes: payload.narration, idempotencyKey }) });
        }
      } else {
        await apiFetch(endpoint, {
          method: editingDraft?.id ? 'PATCH' : 'POST',
          body: JSON.stringify({ narration: payload.narration, date: payload.date, branchId: payload.branchId, reference: payload.sourceDocNumber, sourceType, status: mode === 'POST' ? 'POSTED' : 'DRAFT', lines: normalizedLines }),
        });
      }
      toast({ title: mode === 'DRAFT' ? 'Draft saved' : 'Voucher posted to ledger', type: 'success' });
      onSaved();
      onClose();
    } catch (err) {
      toast({
        title: 'Validation Error',
        message: err instanceof Error ? err.message : 'Unable to save voucher',
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={
        editingDraft
          ? `Edit Draft ${editingDraft.voucherNumber}`
          : correctionOfVoucherId
            ? 'New Correction Voucher'
            : `New ${voucherType} Voucher`
      }
      maxWidth="xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Voucher Type
            </label>
            <select
              value={voucherType}
              onChange={(e) => setVoucherType(e.target.value as VoucherType)}
              className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              <option value="JOURNAL">Journal</option>
              <option value="PAYMENT">Payment</option>
              <option value="RECEIPT">Income</option>
              <option value="CONTRA">Contra (Cash/Bank)</option>
              <option value="ADJUSTMENT">Adjustment</option>
              <option value="OPENING">Opening</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Accounting Date *
            </label>
            <CalendarPicker
              mode="date"
              value={date}
              onChange={setDate}
              aria-label="Accounting date"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Branch *</label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Financial Year *
            </label>
            <select
              value={financialYearId}
              onChange={(e) => setFinancialYearId(e.target.value)}
              className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              {financialYears.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} {f.isClosed ? '(Closed)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Narration *
            </label>
            <Input
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder="Describe the transaction..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Reference / Source Doc
            </label>
            <Input
              value={sourceDocNumber}
              onChange={(e) => setSourceDocNumber(e.target.value)}
              placeholder="e.g. INV-1023 / CHQ-441"
            />
          </div>
        </div>

        <JournalLinesGrid
          lines={lines}
          accounts={accounts}
          customers={customers}
          suppliers={suppliers}
          departments={departments}
          voucherType={voucherType}
          onChange={setLines}
        />

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="outline" loading={isSubmitting} onClick={() => handleAction('DRAFT')}>
            Save as Draft
          </Button>
          {canPost && (
            <Button type="button" loading={isSubmitting} onClick={() => handleAction('POST')}>
              Post Voucher
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
