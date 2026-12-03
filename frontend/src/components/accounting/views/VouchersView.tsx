'use client';

import React, { useMemo, useState } from 'react';
import { Voucher, VoucherStatus, VoucherType } from '@/services/accounting/types';
import { AccountingState } from '@/services/accounting/accounting.service';
import { apiFetch } from '@/lib/api';
import { approveJournal } from '@/services/accounting/accounting-api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { Download, Eye, Plus, Search, Trash2, Edit2 } from 'lucide-react';
import { exportToExcel, formatINR } from '../format';

interface VouchersViewProps {
  title: string;
  defaultType: VoucherType;
  allowedTypes?: VoucherType[];
  state: AccountingState;
  branchId: string;
  canCreate: boolean;
  canApprove: boolean;
  onNewVoucher: (type: VoucherType) => void;
  onEditDraft: (v: Voucher) => void;
  onViewVoucher: (v: Voucher) => void;
  onRefresh: () => void;
}

export function VouchersView({
  title,
  defaultType,
  allowedTypes,
  state,
  branchId,
  canCreate,
  canApprove,
  onNewVoucher,
  onEditDraft,
  onViewVoucher,
  onRefresh,
}: VouchersViewProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<VoucherStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.vouchers.filter((v) => {
      if (allowedTypes && !allowedTypes.includes(v.voucherType)) return false;
      if (branchId !== 'ALL' && v.branchId !== branchId) return false;
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (
        q &&
        !v.voucherNumber.toLowerCase().includes(q) &&
        !v.narration.toLowerCase().includes(q) &&
        !(v.sourceDocNumber || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.vouchers, allowedTypes, branchId, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleDeleteDraft = async (id: string) => {
    if (!window.confirm('Delete this draft voucher?')) return;
    try {
      await apiFetch(`/accounting/journals/${id}`, { method: 'DELETE' });
      toast({ title: 'Draft deleted', type: 'success' });
      onRefresh();
    } catch (err) {
      toast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to delete draft',
        type: 'error',
      });
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await approveJournal(id);
      toast({ title: 'Voucher posted to ledger', type: 'success' });
      onRefresh();
    } catch (err) {
      toast({ title: 'Approval failed', message: err instanceof Error ? err.message : 'Unable to approve voucher', type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="accounting-action-bar justify-between">
        <div>
          <h2 className="text-lg font-bold text-text-primary">{title}</h2>
          <p className="text-xs text-text-secondary">
            Double-entry vouchers • Posted entries are locked and corrected via Reversal.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              exportToExcel(
                `${title.toLowerCase().replace(/\s+/g, '-')}.xlsx`,
                ['Voucher #', 'Date', 'Type', 'Narration', 'Source Doc', 'Amount', 'Status'],
                filtered.map((v) => [
                  v.voucherNumber,
                  v.date,
                  v.voucherType,
                  v.narration,
                  v.sourceDocNumber || '',
                  v.lines.reduce((s, l) => s + l.debit, 0),
                  v.status,
                ]),
              )
            }
          >
            <Download className="mr-1.5 h-4 w-4" /> Export Excel
          </Button>
          {canCreate ? (
            <Button type="button" size="sm" variant="primary" className="whitespace-nowrap" onClick={() => onNewVoucher(defaultType)}>
              <Plus className="mr-1.5 h-4 w-4" /> Create {defaultType} Voucher
            </Button>
          ) : (
            <span className="rounded border border-border px-3 py-1.5 text-xs text-text-secondary">
              View-only access: voucher creation is disabled
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-tertiary" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search voucher #, narration, source..."
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as VoucherStatus | 'ALL');
            setPage(1);
          }}
          className="accounting-native-select rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
        >
          <option value="ALL">All Statuses</option>
          <option value="POSTED">Posted</option>
          <option value="DRAFT">Draft</option>
          <option value="PENDING_APPROVAL">Pending approval</option>
          <option value="REVERSED">Reversed</option>
        </select>
      </div>

      <div className="w-full min-w-0 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[900px] table-auto text-left text-sm">
          <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
            <tr>
              <th className="whitespace-nowrap px-3 py-2.5">Voucher #</th>
              <th className="whitespace-nowrap px-3 py-2.5">Date</th>
              <th className="whitespace-nowrap px-3 py-2.5">Type</th>
              <th className="whitespace-nowrap px-3 py-2.5">Narration</th>
              <th className="whitespace-nowrap px-3 py-2.5 text-right">Amount</th>
              <th className="whitespace-nowrap px-3 py-2.5">Status</th>
              <th className="whitespace-nowrap px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-text-tertiary">
                  No vouchers found.
                </td>
              </tr>
            ) : (
              paged.map((v) => {
                const amount = v.lines.reduce((s, l) => s + l.debit, 0);
                const variant =
                  v.status === 'POSTED'
                    ? 'success'
                    : v.status === 'REVERSED'
                      ? 'danger'
                      : 'warning';
                return (
                  <tr key={v.id} className="hover:bg-surface-secondary/40">
                    <td className="max-w-64 break-all px-3 py-2.5 font-mono text-xs font-semibold text-accent">
                      <button type="button" onClick={() => onViewVoucher(v)} title={v.voucherNumber} className="text-left hover:underline">
                        {v.voucherNumber}
                      </button>
                    </td>
                    <td className="min-w-32 whitespace-nowrap px-3 py-2.5 text-xs text-text-secondary">{v.date}</td>
                    <td className="min-w-36 px-3 py-2.5">
                      <Badge variant="outline">{v.voucherType}</Badge>
                    </td>
                    <td className="min-w-[22rem] max-w-[36rem] break-words px-3 py-2.5 text-text-primary">
                      <div className="break-words">{v.narration}</div>
                      {v.sourceDocNumber && (
                        <div className="text-xs text-text-tertiary">
                          Source: {v.sourceDocType} {v.sourceDocNumber}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-text-primary">
                      {formatINR(amount)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Badge variant={variant}>{v.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onViewVoucher(v)}
                          title="View & Audit Trail"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {v.status === 'DRAFT' && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onEditDraft(v)}
                              title="Edit Draft"
                            >
                              <Edit2 className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteDraft(v.id)}
                              title="Delete Draft"
                            >
                              <Trash2 className="h-4 w-4 text-rose-500" />
                            </Button>
                          </>
                        )}
                        {v.status === 'PENDING_APPROVAL' && canApprove && (
                          <Button type="button" variant="outline" size="sm" onClick={() => handleApprove(v.id)}>
                            Approve & Post
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-text-secondary">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Prev
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
