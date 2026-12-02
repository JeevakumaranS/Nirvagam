'use client';

import React, { useEffect, useState } from 'react';
import { AccountingRole, Voucher, VoucherType } from '@/services/accounting/types';
import { AccountingState, canPerform } from '@/services/accounting/accounting.service';
import { loadAccountingSnapshot } from '@/services/accounting/accounting-api';
import { CoaView } from '@/components/accounting/views/CoaView';
import { LedgersView } from '@/components/accounting/views/LedgersView';
import { VouchersView } from '@/components/accounting/views/VouchersView';
import { ReceivablesPayablesView } from '@/components/accounting/views/ReceivablesPayablesView';
import { FinancialStatementsView } from '@/components/accounting/views/FinancialStatementsView';
import { BankReconciliationView } from '@/components/accounting/views/BankReconciliationView';
import { SetupAndGovernanceView } from '@/components/accounting/views/SetupAndGovernanceView';
import { VoucherForm } from '@/components/accounting/VoucherForm';
import { VoucherDetailModal } from '@/components/accounting/VoucherDetailModal';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth-context';
import {
  BookOpen,
  Building2,
  Calculator,
  CheckSquare,
  Coins,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Landmark,
  Layers,
  Lock,
  Receipt,
  Repeat,
  Scale,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';

type AccountingMenuId =
  | 'coa'
  | 'general-ledger'
  | 'cash-book'
  | 'bank-book'
  | 'journal-entries'
  | 'payment-vouchers'
  | 'receipt-vouchers'
  | 'contra-vouchers'
  | 'accounts-receivable'
  | 'accounts-payable'
  | 'customer-ledger'
  | 'supplier-ledger'
  | 'trial-balance'
  | 'profit-loss'
  | 'balance-sheet'
  | 'cash-flow'
  | 'bank-reconciliation'
  | 'opening-balances'
  | 'period-locking'
  | 'recon-health'
  | 'settings';

interface MenuGroup {
  label: string;
  items: Array<{ id: AccountingMenuId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const MENU_GROUPS: MenuGroup[] = [
  {
    label: 'Ledgers & Books',
    items: [
      { id: 'coa', label: 'Chart of Accounts', icon: FolderTree },
      { id: 'general-ledger', label: 'General Ledger', icon: BookOpen },
      { id: 'cash-book', label: 'Cash Book', icon: Wallet },
      { id: 'bank-book', label: 'Bank Book', icon: Landmark },
    ],
  },
  {
    label: 'Vouchers',
    items: [
      { id: 'journal-entries', label: 'Journal Entries', icon: FileText },
      { id: 'payment-vouchers', label: 'Payment Vouchers', icon: CreditCard },
      { id: 'receipt-vouchers', label: 'Receipt Vouchers', icon: Receipt },
      { id: 'contra-vouchers', label: 'Contra Vouchers', icon: Repeat },
    ],
  },
  {
    label: 'Parties & Ageing',
    items: [
      { id: 'accounts-receivable', label: 'Accounts Receivable', icon: Coins },
      { id: 'accounts-payable', label: 'Accounts Payable', icon: Layers },
      { id: 'customer-ledger', label: 'Customer Ledger', icon: Users },
      { id: 'supplier-ledger', label: 'Supplier Ledger', icon: Building2 },
    ],
  },
  {
    label: 'Financial Statements',
    items: [
      { id: 'trial-balance', label: 'Trial Balance', icon: Scale },
      { id: 'profit-loss', label: 'Profit & Loss', icon: Calculator },
      { id: 'balance-sheet', label: 'Balance Sheet', icon: FileSpreadsheet },
      { id: 'cash-flow', label: 'Cash Flow Statement', icon: CheckSquare },
    ],
  },
  {
    label: 'Control & Setup',
    items: [
      { id: 'bank-reconciliation', label: 'Bank Reconciliation', icon: Landmark },
      { id: 'opening-balances', label: 'Opening Balances', icon: Scale },
      { id: 'period-locking', label: 'FY & Period Locking', icon: Lock },
      { id: 'recon-health', label: 'Reconciliation Health', icon: ShieldCheck },
      { id: 'settings', label: 'Accounting Settings', icon: Settings },
    ],
  },
];

export default function AccountingPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [state, setState] = useState<AccountingState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeMenu, setActiveMenu] = useState<AccountingMenuId>('coa');
  const [branchId, setBranchId] = useState('ALL');
  const [ledgerAccountId, setLedgerAccountId] = useState<string | undefined>(undefined);

  const [voucherFormOpen, setVoucherFormOpen] = useState(false);
  const [voucherFormType, setVoucherFormType] = useState<VoucherType>('JOURNAL');
  const [editingDraft, setEditingDraft] = useState<Voucher | null>(null);
  const [correctionOfId, setCorrectionOfId] = useState<string | undefined>(undefined);
  const [viewingVoucher, setViewingVoucher] = useState<Voucher | null>(null);

  const loadBackendState = async () => {
    try {
      const snapshot = await loadAccountingSnapshot();
      setState(snapshot);
      setLoadError(null);
    } catch (error) {
      setState(null);
      setLoadError(error instanceof Error ? error.message : 'Unable to load accounting data from the server.');
    }
  };

  useEffect(() => {
    void loadBackendState();
    const menu = new URLSearchParams(window.location.search).get('menu') as AccountingMenuId | null;
    const validMenuIds: AccountingMenuId[] = [
      ...MENU_GROUPS.flatMap((group) => group.items.map((item) => item.id)),
    ];
    if (menu && validMenuIds.includes(menu)) {
      setActiveMenu(menu);
    }
  }, []);

  const selectMenu = (menu: AccountingMenuId) => {
    setActiveMenu(menu);
    const url = new URL(window.location.href);
    url.searchParams.set('menu', menu);
    window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  };

  if (!state) {
    if (loadError) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <div className="max-w-lg space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
            <h1 className="text-lg font-bold text-text-primary">Accounting data unavailable</h1>
            <p className="text-sm text-text-secondary">{loadError}</p>
            <button
              type="button"
              onClick={() => { void loadBackendState(); }}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const role: AccountingRole = (() => {
    const roles = user?.roles || [];
    if (roles.some((value) => ['SUPER_ADMIN', 'BUSINESS_OWNER', 'BUSINESS_ADMIN'].includes(value))) return 'ADMIN';
    if (roles.includes('ACCOUNTANT')) return 'ACCOUNTANT';
    if (roles.includes('MANAGER')) return 'MANAGER';
    return 'CASHIER';
  })();
  const actor = user ? `${user.firstName} ${user.lastName}`.trim() || user.email : 'Authenticated User';

  const openNewVoucher = (type: VoucherType) => {
    setEditingDraft(null);
    setCorrectionOfId(undefined);
    setVoucherFormType(type);
    setVoucherFormOpen(true);
  };

  const openVoucherById = (id: string) => {
    const found = state.vouchers.find((v) => v.id === id);
    if (found) setViewingVoucher(found);
  };

  const openLedgerForAccount = (accountId: string) => {
    setLedgerAccountId(accountId);
    setActiveMenu('general-ledger');
  };

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-[1440px] space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-text-primary">{t('page_accountingTitle')}</h1>
              <Badge variant="outline">{state.settings.inventoryMethod}</Badge>
            </div>
            <p className="text-xs text-text-secondary">
              {t('page_accountingSub')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-primary"
              aria-label="Filter Branch"
            >
              <option value="ALL">All Branches</option>
              {state.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <span className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary">
              {user?.roles?.[0] || 'Authenticated user'}
            </span>
          </div>
        </header>

        <div className="flex flex-col gap-4 lg:flex-row">
          <aside className="w-full shrink-0 lg:w-64">
            <nav className="rounded-xl border border-border bg-surface p-3 space-y-4">
              {MENU_GROUPS.map((grp) => (
                <div key={grp.label}>
                  <div className="mb-1.5 px-2 text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                    {grp.label}
                  </div>
                  <div className="space-y-0.5">
                    {grp.items.map((item) => {
                      const Icon = item.icon;
                      const active = activeMenu === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectMenu(item.id)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                            active
                              ? 'bg-accent text-white'
                              : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>

          <main className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-4 sm:p-5">
            {activeMenu === 'coa' && (
              <CoaView
                state={state}
                branchId={branchId}
                canManage={canPerform(role, 'MANAGE_COA')}
                onRefresh={() => { void loadBackendState(); }}
                onOpenLedger={openLedgerForAccount}
              />
            )}

            {activeMenu === 'general-ledger' && (
              <LedgersView
                mode="GENERAL"
                state={state}
                branchId={branchId}
                initialAccountId={ledgerAccountId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === 'cash-book' && (
              <LedgersView
                mode="CASH_BOOK"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === 'bank-book' && (
              <LedgersView
                mode="BANK_BOOK"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === 'customer-ledger' && (
              <LedgersView
                mode="CUSTOMER"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === 'supplier-ledger' && (
              <LedgersView
                mode="SUPPLIER"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}

            {activeMenu === 'journal-entries' && (
              <VouchersView
                title="Journal Entries"
                defaultType="JOURNAL"
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, 'CREATE_DRAFT')}
                canApprove={canPerform(role, 'POST_VOUCHER')}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'payment-vouchers' && (
              <VouchersView
                title="Payment Vouchers"
                defaultType="PAYMENT"
                allowedTypes={['PAYMENT']}
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, 'CREATE_DRAFT')}
                canApprove={canPerform(role, 'POST_VOUCHER')}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'receipt-vouchers' && (
              <VouchersView
                title="Receipt Vouchers"
                defaultType="RECEIPT"
                allowedTypes={['RECEIPT']}
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, 'CREATE_DRAFT')}
                canApprove={canPerform(role, 'POST_VOUCHER')}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'contra-vouchers' && (
              <VouchersView
                title="Contra Vouchers (Cash ↔ Bank)"
                defaultType="CONTRA"
                allowedTypes={['CONTRA']}
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, 'CREATE_DRAFT')}
                canApprove={canPerform(role, 'POST_VOUCHER')}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}

            {activeMenu === 'accounts-receivable' && (
              <ReceivablesPayablesView
                mode="AR"
                state={state}
                branchId={branchId}
                actor={actor}
                canPost={canPerform(role, 'POST_VOUCHER')}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'accounts-payable' && (
              <ReceivablesPayablesView
                mode="AP"
                state={state}
                branchId={branchId}
                actor={actor}
                canPost={canPerform(role, 'POST_VOUCHER')}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}

            {activeMenu === 'trial-balance' && (
              <FinancialStatementsView
                mode="TRIAL_BALANCE"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}
            {activeMenu === 'profit-loss' && (
              <FinancialStatementsView
                mode="PROFIT_LOSS"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}
            {activeMenu === 'balance-sheet' && (
              <FinancialStatementsView
                mode="BALANCE_SHEET"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}
            {activeMenu === 'cash-flow' && (
              <FinancialStatementsView
                mode="CASH_FLOW"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}

            {activeMenu === 'bank-reconciliation' && (
              <BankReconciliationView
                state={state}
                branchId={branchId}
                canReconcile={canPerform(role, 'BANK_RECONCILE')}
                canApprove={Boolean(user?.permissions.includes('accounting:approve') || user?.roles.some((value) => ['SUPER_ADMIN', 'BUSINESS_OWNER', 'BUSINESS_ADMIN'].includes(value)))}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}

            {activeMenu === 'opening-balances' && (
              <SetupAndGovernanceView
                mode="OPENING_BALANCES"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, 'MANAGE_OPENING')}
                canLockPeriod={canPerform(role, 'LOCK_PERIOD')}
                canEditSettings={canPerform(role, 'EDIT_SETTINGS')}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'period-locking' && (
              <SetupAndGovernanceView
                mode="PERIOD_LOCK"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, 'MANAGE_OPENING')}
                canLockPeriod={canPerform(role, 'LOCK_PERIOD')}
                canEditSettings={canPerform(role, 'EDIT_SETTINGS')}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'recon-health' && (
              <SetupAndGovernanceView
                mode="RECON_HEALTH"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, 'MANAGE_OPENING')}
                canLockPeriod={canPerform(role, 'LOCK_PERIOD')}
                canEditSettings={canPerform(role, 'EDIT_SETTINGS')}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
            {activeMenu === 'settings' && (
              <SetupAndGovernanceView
                mode="SETTINGS"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, 'MANAGE_OPENING')}
                canLockPeriod={canPerform(role, 'LOCK_PERIOD')}
                canEditSettings={canPerform(role, 'EDIT_SETTINGS')}
                onRefresh={() => { void loadBackendState(); }}
              />
            )}
          </main>
        </div>
      </div>

      {voucherFormOpen && (
        <VoucherForm
          open={voucherFormOpen}
          onClose={() => setVoucherFormOpen(false)}
          onSaved={() => { void loadBackendState(); }}
          defaultType={voucherFormType}
          editingDraft={editingDraft}
          correctionOfVoucherId={correctionOfId}
          actor={actor}
          canPost={canPerform(role, 'POST_VOUCHER')}
          accounts={state.accounts}
          branches={state.branches}
          financialYears={state.financialYears}
          customers={state.customers}
          suppliers={state.suppliers}
          departments={state.departments}
        />
      )}

      <VoucherDetailModal
        voucher={viewingVoucher}
        accounts={state.accounts}
        allVouchers={state.vouchers}
        branches={state.branches}
        canReverse={canPerform(role, 'REVERSE_VOUCHER')}
        actor={actor}
        onClose={() => setViewingVoucher(null)}
        onChanged={() => { void loadBackendState(); }}
        onSelectVoucher={(v) => setViewingVoucher(v)}
        onCreateCorrection={(reversed) => {
          setEditingDraft(null);
          setCorrectionOfId(reversed.id);
          setVoucherFormType(reversed.voucherType);
          setVoucherFormOpen(true);
        }}
      />
    </div>
  );
}
