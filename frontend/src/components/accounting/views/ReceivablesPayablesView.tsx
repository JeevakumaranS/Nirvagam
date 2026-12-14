'use client';

import React, { useMemo, useState } from 'react';
import { OpenBillRecord, PaymentMethod } from '@/services/accounting/types';
import { AccountingState } from '@/services/accounting/accounting.service';
import { settleBill } from '@/services/accounting/accounting-api';
import { AgeingTable } from '@/components/reports/AgeingTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { formatINR } from '../format';

interface ReceivablesPayablesViewProps {
  mode: 'AR' | 'AP';
  state: AccountingState;
  branchId: string;
  actor: string;
  canPost: boolean;
  /**
   * Sales and POS receipts are posted by their source modules. Keep the
   * receivable visible in Accounting, but do not offer a second settlement
   * action for it.
   */
  showSettlementAction?: boolean;
  onRefresh: () => void;
  onOpenPartyLedger: (partyId: string) => void;
}

export function ReceivablesPayablesView({
  mode,
  state,
  branchId,
  actor,
  canPost,
  showSettlementAction = true,
  onRefresh,
  onOpenPartyLedger,
}: ReceivablesPayablesViewProps) {
  const { toast } = useToast();
  const [settlingBill, setSettlingBill] = useState<OpenBillRecord | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('BANK');
  const [bankAccountId, setBankAccountId] = useState('');

  const partyType = mode === 'AR' ? 'CUSTOMER' : 'SUPPLIER';
  const parties = mode === 'AR' ? state.customers : state.suppliers;
  const bankAccounts = state.accounts.filter((a) => a.isBank);

  const { ageingRows, openBills } = useMemo(() => {
    const bills = state.openBills.filter((bill) => bill.partyType === partyType && Math.abs(bill.total - bill.paid) > 0.005 && (branchId === 'ALL' || bill.branchId === branchId));
    const buckets = new Map<string, { id: string; name: string; total: number; current: number; d31_60: number; d61_90: number; d90Plus: number }>();
    const today = Date.now();
    for (const bill of bills) {
      const outstanding = bill.total - bill.paid;
      const party = parties.find((item) => item.id === bill.partyId);
      const overdue = Math.max(0, Math.floor((today - new Date(bill.dueDate).getTime()) / 86400000));
      const row = buckets.get(bill.partyId) || { id: bill.partyId, name: party?.name || bill.partyId, total: 0, current: 0, d31_60: 0, d61_90: 0, d90Plus: 0 };
      row.total += outstanding;
      if (outstanding < 0 || overdue <= 30) row.current += outstanding; else if (overdue <= 60) row.d31_60 += outstanding; else if (overdue <= 90) row.d61_90 += outstanding; else row.d90Plus += outstanding;
      buckets.set(bill.partyId, row);
    }
    return {
      ageingRows: [...buckets.values()],
      openBills: [...bills].sort(
        (left, right) =>
          right.date.localeCompare(left.date) ||
          right.billNumber.localeCompare(left.billNumber),
      ),
    };
  }, [partyType, branchId, state, parties]);

  const totalOutstanding = openBills.reduce((s, b) => s + (b.total - b.paid), 0);
  const canSettle = canPost && showSettlementAction;

  const handleSettle = async () => {
    if (!settlingBill) return;
    try {
      const amount = Number(settleAmount || 0);
      const outstanding = settlingBill.total - settlingBill.paid;
      if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding) throw new Error('Settlement amount exceeds the outstanding balance');
      if (method !== 'CASH' && !bankAccountId) throw new Error('Select a bank account');
      await settleBill({ billId: settlingBill.id, partyType: settlingBill.partyType, partyId: settlingBill.partyId, amount, method, bankAccountId, idempotencyKey: typeof crypto !== 'undefined' ? crypto.randomUUID() : undefined, date: new Date().toISOString().slice(0, 10) });
      toast({
        title: mode === 'AR' ? 'Receipt posted to ledger' : 'Payment posted to ledger',
        type: 'success',
      });
      setSettlingBill(null);
      onRefresh();
    } catch (err) {
      toast({
        title: 'Settlement Error',
        message: err instanceof Error ? err.message : 'Unable to record settlement',
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="accounting-action-bar justify-between">
        <div>
          <h2 className="text-lg font-bold text-text-primary">
            {mode === 'AR' ? 'Accounts Receivable' : 'Accounts Payable'}
          </h2>
          <p className="text-xs text-text-secondary">
          </p>
        </div>
        <div className="rounded-lg border border-border bg-surface px-4 py-2 text-right">
          <div className="text-xs text-text-secondary">Total Outstanding</div>
          <div className="font-mono text-base font-bold text-accent">
            {formatINR(totalOutstanding)}
          </div>
        </div>
      </div>

      <AgeingTable rows={ageingRows} />

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <div className="border-b border-border bg-surface-secondary/60 px-4 py-2.5 text-sm font-semibold text-text-primary">
          Open {mode === 'AR' ? 'Customer Invoices' : 'Supplier Bills'} ({openBills.length})
        </div>
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
            <tr>
              <th className="px-3 py-2">Bill #</th>
              <th className="px-3 py-2">{mode === 'AR' ? 'Customer' : 'Supplier'}</th>
              <th className="px-3 py-2">Bill Date</th>
              <th className="px-3 py-2">Due Date</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-right">Paid</th>
              <th className="px-3 py-2 text-right">Balance</th>
              {canSettle && <th className="px-3 py-2 text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {openBills.length === 0 ? (
              <tr>
                <td colSpan={canSettle ? 8 : 7} className="px-4 py-6 text-center text-sm text-text-tertiary">
                  No open bills pending settlement.
                </td>
              </tr>
            ) : (
              openBills.map((b) => {
                const partyName = parties.find((p) => p.id === b.partyId)?.name || b.partyId;
                const bal = Math.round((b.total - b.paid) * 100) / 100;
                return (
                  <tr key={b.id} className="hover:bg-surface-secondary/40">
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-text-primary">
                      {b.billNumber}
                    </td>
                    <td className="px-3 py-2 text-text-primary">
                      <button
                        type="button"
                        onClick={() => onOpenPartyLedger(b.partyId)}
                        title={`Open ${mode === 'AR' ? 'customer' : 'supplier'} ledger`}
                        className="text-left text-text-primary hover:underline"
                      >
                        {partyName}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-xs text-text-secondary">{b.date}</td>
                    <td className="px-3 py-2 text-xs text-text-secondary">{b.dueDate}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatINR(b.total)}</td>
                    <td className="px-3 py-2 text-right font-mono text-emerald-600">
                      {formatINR(b.paid)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-rose-500">
                      {formatINR(bal)}
                    </td>
                    {canSettle && (
                      <td className="px-3 py-2 text-right">
                        {bal > 0.005 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSettlingBill(b);
                              setSettleAmount(String(bal));
                              setBankAccountId(bankAccounts[0]?.id || '');
                            }}
                          >
                            {mode === 'AR' ? 'Record Receipt' : 'Record Payment'}
                          </Button>
                        ) : (
                          <span className="text-xs font-medium text-emerald-600">Credit</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={!!settlingBill}
        onClose={() => setSettlingBill(null)}
        title={mode === 'AR' ? 'Record Customer Receipt' : 'Record Supplier Payment'}
        maxWidth="sm"
      >
        <div className="space-y-3">
          <div className="text-xs text-text-secondary">
            Bill: <strong>{settlingBill?.billNumber}</strong>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Amount (₹)</label>
            <Input
              type="number"
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Payment Mode
            </label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              <option value="CASH">Cash</option>
              <option value="BANK">Bank Transfer / NEFT</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </div>
          {method !== 'CASH' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Bank Account
              </label>
              <select
                value={bankAccountId}
                onChange={(e) => setBankAccountId(e.target.value)}
                className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
              >
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSettlingBill(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleSettle}>
              Post {mode === 'AR' ? 'Receipt' : 'Payment'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
