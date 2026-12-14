'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Voucher, VoucherStatus, VoucherType } from '@/services/accounting/types';
import { AccountingState } from '@/services/accounting/accounting.service';
import { apiFetch } from '@/lib/api';
import { approveJournal, loadVoucherPage } from '@/services/accounting/accounting-api';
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
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const [serverRows, setServerRows] = useState<Voucher[]>(state.vouchers);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const pageSize = 15;

  const sourceTypes = useMemo(() => {
    if (!allowedTypes) return undefined;
    const map: Record<VoucherType, string[]> = {
      RECEIPT: ['CUSTOMER_RECEIPT', 'BOOKS_RECEIPT_CUSTOMER', 'BOOKS_RECEIPT_INCOME', 'MANUAL_RECEIPT'],
      PAYMENT: ['SUPPLIER_PAYMENT', 'BOOKS_PAYMENT_SUPPLIER', 'BOOKS_PAYMENT_EXPENSE', 'BOOKS_PAYMENT_OTHER', 'MANUAL_PAYMENT'],
      CONTRA: ['MANUAL_CONTRA', 'BOOKS_FUND_TRANSFER'],
      JOURNAL: ['MANUAL_JOURNAL'],
      ADJUSTMENT: ['MANUAL_ADJUSTMENT'],
      OPENING: ['OPENING_BALANCE', 'OPENING_STOCK'],
      REVERSAL: ['REVERSAL'],
      EXPENSE: [], SALES: [], SALES_RETURN: [], PURCHASE: [], PURCHASE_RETURN: [], INCOME: [],
    };
    return allowedTypes.flatMap((type) => map[type]).filter(Boolean);
  }, [allowedTypes]);

  useEffect(() => {
    let cancelled = false;
    void loadVoucherPage({ page, limit: pageSize, status: statusFilter, search, branchId, sourceTypes })
      .then((result) => {
        if (!cancelled) {
          setLoadError('');
          setServerRows(result.data);
          setServerTotalPages(Math.max(1, result.meta?.totalPages || 1));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServerRows([]);
          setLoadError('Unable to load vouchers.');
        }
      });
    return () => { cancelled = true; };
  }, [branchId, page, pageSize, retryKey, search, sourceTypes, statusFilter]);

  const filtered = useMemo(() => {
    const list = serverRows.filter((v) => !allowedTypes || allowedTypes.includes(v.voucherType));
    return sortOrder === 'oldest' ? [...list].reverse() : list;
  }, [allowedTypes, serverRows, sortOrder]);

  const totalPages = serverTotalPages;
  const paged = filtered;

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
        <select
          aria-label="Sort vouchers"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
          className="accounting-native-select rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
        >
          <option value="newest">Newest to Oldest</option>
          <option value="oldest">Oldest to Newest</option>
        </select>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <span>{loadError}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => setRetryKey((key) => key + 1)}>Retry</Button>
        </div>
      )}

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
