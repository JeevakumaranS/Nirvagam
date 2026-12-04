'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AttachmentItem, PaymentMethod } from '@/services/accounting/types';
import { AccountingState, accountingService } from '@/services/accounting/accounting.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Modal } from '@/components/ui/modal';
import { ApprovalTimeline } from '../ApprovalTimeline';
import { AttachmentUploader } from '../AttachmentUploader';
import { useToast } from '@/components/ui/toast';
import { formatINR, exportToExcel } from '../format';
import { Plus, Download, Check, X, Play, Pause, AlertTriangle, ExternalLink } from 'lucide-react';

interface ExpenseIncomeViewProps {
  kind: 'EXPENSE' | 'INCOME';
  state: AccountingState;
  branchId: string;
  actor: string;
  canApprove: boolean;
  canPost: boolean;
  onRefresh: () => void;
}

export function ExpenseIncomeView({
  kind,
  state,
  branchId,
  actor,
  canApprove,
  canPost,
  onRefresh,
}: ExpenseIncomeViewProps) {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<'LIST' | 'RECURRING' | 'CATEGORIES' | 'DEPARTMENTS' | 'RULES'>('LIST');
  const [showNew, setShowNew] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [categoryId, setCategoryId] = useState(state.expenseCategories[0]?.id || 'cat-rent');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [gstApplicable, setGstApplicable] = useState(true);
  const [gstRate, setGstRate] = useState(18);
  const [isInterState, setIsInterState] = useState(false);
  const [itcEligible, setItcEligible] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('BANK');
  const [departmentId, setDepartmentId] = useState(state.departments[0]?.id || 'dep-ops');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);

  const [newDeptName, setNewDeptName] = useState('');
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleThreshold, setNewRuleThreshold] = useState('5000');

  const records = useMemo(
    () =>
      state.expenseIncomeRecords.filter(
        (r) => r.kind === kind && (branchId === 'ALL' || r.branchId === branchId),
      ),
    [state.expenseIncomeRecords, kind, branchId],
  );

  const baseNum = Number(amount || 0);
  const taxTotal = gstApplicable ? Math.round((baseNum * gstRate) / 100 * 100) / 100 : 0;
  const cgst = gstApplicable && !isInterState ? Math.round((taxTotal / 2) * 100) / 100 : 0;
  const sgst = gstApplicable && !isInterState ? Math.round((taxTotal - cgst) * 100) / 100 : 0;
  const igst = gstApplicable && isInterState ? taxTotal : 0;
  const grandTotal = Math.round((baseNum + taxTotal) * 100) / 100;

  const duplicate = partyName.trim()
    ? accountingService.findDuplicateExpense(partyName, date, grandTotal)
    : undefined;

  const selectedRecord = state.expenseIncomeRecords.find((r) => r.id === selectedId) || null;

  const handleSave = (action: 'DRAFT' | 'SUBMIT' | 'POST_NOW') => {
    try {
      const cat = state.expenseCategories.find((c) => c.id === categoryId) || state.expenseCategories[0];
      const incomeAcc = state.accounts.find((a) => a.id === 'acc-4100') || state.accounts[0];
      accountingService.saveExpenseIncome(
        {
          kind,
          date,
          categoryId: kind === 'EXPENSE' ? cat.id : 'cat-other-inc',
          categoryName: kind === 'EXPENSE' ? cat.name : 'Other Income',
          accountId: kind === 'EXPENSE' ? cat.accountId : incomeAcc.id,
          partyName: partyName.trim() || (kind === 'EXPENSE' ? 'Vendor' : 'Customer'),
          amount: baseNum,
          gstApplicable,
          gstRate: gstApplicable ? gstRate : 0,
          isInterState,
          cgst,
          sgst,
          igst,
          itcEligible: kind === 'EXPENSE' ? itcEligible : false,
          totalAmount: grandTotal,
          paymentMethod,
          bankAccountId: paymentMethod === 'CASH' ? 'acc-1000' : 'acc-1010',
          branchId: branchId === 'ALL' ? 'br-main' : branchId,
          departmentId,
          notes,
          attachments,
          paidAmount: paymentMethod === 'CREDIT' ? 0 : grandTotal,
        },
        action,
        actor,
      );
      toast({ title: `${kind === 'EXPENSE' ? 'Expense' : 'Income'} saved`, type: 'success' });
      setShowNew(false);
      setPartyName('');
      setAmount('');
      setNotes('');
      setAttachments([]);
      onRefresh();
    } catch (err) {
      toast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to save record',
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-text-primary">
            {kind === 'EXPENSE' ? 'Expense Management' : 'Income Management'}
          </h2>
          <p className="text-xs text-text-secondary">
            {kind === 'EXPENSE'
              ? 'Configured categories, GST/ITC split, duplicate check, approvals & recurring.'
              : 'Track non-POS / non-invoice miscellaneous income with GST & ledger posting.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {kind === 'EXPENSE' && (
            <Link
              href="/reports/expense-summary"
              className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-surface-secondary"
            >
              Expense Report <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              exportToExcel(
                `${kind.toLowerCase()}-list.xlsx`,
                ['Voucher #', 'Date', 'Category', 'Party', 'Base', 'GST', 'Total', 'Status'],
                records.map((r) => [
                  r.voucherNumber,
                  r.date,
                  r.categoryName,
                  r.partyName,
                  r.amount,
                  r.cgst + r.sgst + r.igst,
                  r.totalAmount,
                  r.status,
                ]),
              )
            }
          >
            <Download className="mr-1.5 h-4 w-4" /> Excel
          </Button>
          <Button type="button" size="sm" onClick={() => setShowNew(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> New {kind === 'EXPENSE' ? 'Expense' : 'Income'}
          </Button>
        </div>
      </div>

      {kind === 'EXPENSE' && (
        <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
          {(
            [
              ['LIST', 'Expense Vouchers'],
              ['RECURRING', 'Recurring Rules'],
              ['CATEGORIES', 'Categories (13)'],
              ['DEPARTMENTS', 'Departments'],
              ['RULES', 'Approval Rules'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === key
                  ? 'bg-accent text-white'
                  : 'bg-surface-secondary text-text-secondary hover:text-text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {subTab === 'LIST' && (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
              <tr>
                <th className="px-3 py-2.5">Voucher #</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Party / Vendor</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-surface-secondary/40">
                  <td className="px-3 py-2 font-mono text-xs font-semibold text-accent">
                    <button type="button" onClick={() => setSelectedId(r.id)} className="hover:underline">
                      {r.voucherNumber}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-xs text-text-secondary">{r.date}</td>
                  <td className="px-3 py-2 text-text-primary">{r.categoryName}</td>
                  <td className="px-3 py-2 text-text-primary">{r.partyName}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">
                    {formatINR(r.totalAmount)}
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      variant={
                        r.status === 'POSTED'
                          ? 'success'
                          : r.status === 'REJECTED'
                            ? 'danger'
                            : r.status === 'PENDING_APPROVAL'
                              ? 'warning'
                              : 'outline'
                      }
                    >
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      {canApprove && r.status === 'PENDING_APPROVAL' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              accountingService.approveOrRejectExpense(r.id, 'APPROVED', actor);
                              toast({ title: 'Expense approved', type: 'success' });
                              onRefresh();
                            }}
                            title="Approve"
                          >
                            <Check className="h-4 w-4 text-emerald-500" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              accountingService.approveOrRejectExpense(r.id, 'REJECTED', actor, 'Rejected by approver');
                              toast({ title: 'Expense rejected', type: 'info' });
                              onRefresh();
                            }}
                            title="Reject"
                          >
                            <X className="h-4 w-4 text-rose-500" />
                          </Button>
                        </>
                      )}
                      {canPost && (r.status === 'APPROVED' || r.status === 'DRAFT') && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            accountingService.postApprovedExpenseIncome(r.id, actor);
                            toast({ title: 'Posted to ledger', type: 'success' });
                            onRefresh();
                          }}
                        >
                          Post
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'RECURRING' && (
        <div className="space-y-2">
          {state.recurringRules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm"
            >
              <div>
                <div className="font-semibold text-text-primary">{rule.title}</div>
                <div className="text-xs text-text-secondary">
                  {rule.frequency} • {formatINR(rule.amount)} • Generated: {rule.generatedCount}x
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={rule.isPaused ? 'warning' : 'success'}>
                  {rule.isPaused ? 'Paused' : 'Active'}
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    accountingService.toggleRecurringPause(rule.id);
                    onRefresh();
                  }}
                >
                  {rule.isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    try {
                      accountingService.runRecurringRuleNow(rule.id, actor);
                      toast({ title: 'Recurring voucher generated', type: 'success' });
                      onRefresh();
                    } catch (err) {
                      toast({
                        title: 'Blocked',
                        message: err instanceof Error ? err.message : 'Unable to run',
                        type: 'error',
                      });
                    }
                  }}
                >
                  Run Now
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'CATEGORIES' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {state.expenseCategories.map((c) => (
            <div key={c.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <div className="font-semibold text-text-primary">{c.name}</div>
              <div className="mt-1 text-xs text-text-secondary">
                Default GST: {c.defaultGstRate}% • ITC:{' '}
                {c.defaultItcEligible ? 'Eligible' : 'Blocked'}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'DEPARTMENTS' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={newDeptName}
              onChange={(e) => setNewDeptName(e.target.value)}
              placeholder="New department name..."
              className="max-w-xs"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (!newDeptName.trim()) return;
                accountingService.saveDepartment(newDeptName);
                setNewDeptName('');
                toast({ title: 'Department added', type: 'success' });
                onRefresh();
              }}
            >
              Add Department
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {state.departments.map((d) => (
              <Badge key={d.id} variant="outline">
                {d.name}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {subTab === 'RULES' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              value={newRuleName}
              onChange={(e) => setNewRuleName(e.target.value)}
              placeholder="Rule name..."
              className="max-w-xs"
            />
            <Input
              type="number"
              value={newRuleThreshold}
              onChange={(e) => setNewRuleThreshold(e.target.value)}
              placeholder="Threshold ₹"
              className="w-36"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (!newRuleName.trim()) return;
                accountingService.saveApprovalRule({
                  name: newRuleName,
                  thresholdAmount: Number(newRuleThreshold || 5000),
                  categoryIds: [],
                  isActive: true,
                });
                setNewRuleName('');
                toast({ title: 'Approval rule added', type: 'success' });
                onRefresh();
              }}
            >
              Add Rule
            </Button>
          </div>
          {state.approvalRules.map((r) => (
            <div key={r.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <strong>{r.name}</strong> — Requires approval above {formatINR(r.thresholdAmount)}
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={showNew}
        onClose={() => setShowNew(false)}
        title={`New ${kind === 'EXPENSE' ? 'Expense' : 'Income'} Voucher`}
        maxWidth="lg"
      >
        <div className="space-y-3">
          {duplicate && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Possible duplicate detected: {duplicate.voucherNumber} ({duplicate.partyName},{' '}
              {formatINR(duplicate.totalAmount)}) on {duplicate.date}.
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">Date</label>
              <CalendarPicker
                mode="date"
                value={date}
                onChange={setDate}
                aria-label="Voucher date"
              />
            </div>
            {kind === 'EXPENSE' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-text-secondary">
                  Category
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => {
                    const c = state.expenseCategories.find((x) => x.id === e.target.value);
                    setCategoryId(e.target.value);
                    if (c) {
                      setGstRate(c.defaultGstRate);
                      setGstApplicable(c.defaultGstRate > 0);
                      setItcEligible(c.defaultItcEligible);
                    }
                  }}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                >
                  {state.expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                {kind === 'EXPENSE' ? 'Vendor / Payee' : 'Payer'}
              </label>
              <Input value={partyName} onChange={(e) => setPartyName(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Base Amount (₹)
              </label>
              <Input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Payment Mode
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
              >
                <option value="BANK">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="CREDIT">Unpaid (Payable/Receivable)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Department
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
              >
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface-secondary/40 p-3 text-xs">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={gstApplicable}
                onChange={(e) => setGstApplicable(e.target.checked)}
              />
              GST Applicable
            </label>
            {gstApplicable && (
              <>
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value))}
                  className="rounded border border-border bg-surface px-2 py-1"
                >
                  <option value={5}>5%</option>
                  <option value={12}>12%</option>
                  <option value={18}>18%</option>
                  <option value={28}>28%</option>
                </select>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={isInterState}
                    onChange={(e) => setIsInterState(e.target.checked)}
                  />
                  Inter-state (IGST)
                </label>
                {kind === 'EXPENSE' && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={itcEligible}
                      onChange={(e) => setItcEligible(e.target.checked)}
                    />
                    ITC Eligible
                  </label>
                )}
              </>
            )}
            <span className="ml-auto font-mono font-bold text-text-primary">
              Grand Total: {formatINR(grandTotal)}
            </span>
          </div>

          <AttachmentUploader attachments={attachments} onChange={setAttachments} />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowNew(false)}>
              Cancel
            </Button>
            <Button type="button" variant="outline" onClick={() => handleSave('DRAFT')}>
              Save Draft
            </Button>
            <Button type="button" onClick={() => handleSave('POST_NOW')}>
              Submit / Post
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!selectedRecord}
        onClose={() => setSelectedId(null)}
        title={selectedRecord ? `${selectedRecord.voucherNumber} — Approval History` : ''}
        maxWidth="md"
      >
        {selectedRecord && (
          <div className="space-y-3">
            <div className="text-sm">
              <strong>{selectedRecord.categoryName}</strong> • {selectedRecord.partyName} •{' '}
              {formatINR(selectedRecord.totalAmount)}
            </div>
            <ApprovalTimeline items={selectedRecord.approvalHistory} />
          </div>
        )}
      </Modal>
    </div>
  );
}
