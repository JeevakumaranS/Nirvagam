"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AccountingRole,
  Voucher,
  VoucherType,
} from "@/services/accounting/types";
import {
  AccountingState,
  canPerform,
} from "@/services/accounting/accounting.service";
import { loadAccountingSnapshot } from "@/services/accounting/accounting-api";
import { CoaView } from "@/components/accounting/views/CoaView";
import { LedgersView } from "@/components/accounting/views/LedgersView";
import { VouchersView } from "@/components/accounting/views/VouchersView";
import { ReceivablesPayablesView } from "@/components/accounting/views/ReceivablesPayablesView";
import { FinancialStatementsView } from "@/components/accounting/views/FinancialStatementsView";
import { BankReconciliationView } from "@/components/accounting/views/BankReconciliationView";
import { SetupAndGovernanceView } from "@/components/accounting/views/SetupAndGovernanceView";
import { VoucherForm } from "@/components/accounting/VoucherForm";
import { VoucherDetailModal } from "@/components/accounting/VoucherDetailModal";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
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
} from "lucide-react";

type AccountingMenuId =
  | "coa"
  | "general-ledger"
  | "cash-book"
  | "bank-book"
  | "journal-entries"
  | "payment-vouchers"
  | "receipt-vouchers"
  | "contra-vouchers"
  | "accounts-receivable"
  | "accounts-payable"
  | "customer-ledger"
  | "supplier-ledger"
  | "trial-balance"
  | "profit-loss"
  | "balance-sheet"
  | "cash-flow"
  | "bank-reconciliation"
  | "opening-balances"
  | "period-locking"
  | "recon-health"
  | "settings";

interface MenuGroup {
  label: string;
  items: Array<{
    id: AccountingMenuId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const MENU_GROUPS: MenuGroup[] = [
  {
    label: "Ledgers & Books",
    items: [
      { id: "coa", label: "Chart of Accounts", icon: FolderTree },
      { id: "general-ledger", label: "General Ledger", icon: BookOpen },
      { id: "cash-book", label: "Cash Book", icon: Wallet },
      { id: "bank-book", label: "Bank Book", icon: Landmark },
    ],
  },
  {
    label: "Vouchers",
    items: [
      { id: "journal-entries", label: "Journal Entries", icon: FileText },
      { id: "payment-vouchers", label: "Payment Vouchers", icon: CreditCard },
      { id: "receipt-vouchers", label: "Receipt Vouchers", icon: Receipt },
      { id: "contra-vouchers", label: "Contra Vouchers", icon: Repeat },
    ],
  },
  {
    label: "Parties & Ageing",
    items: [
      { id: "accounts-receivable", label: "Accounts Receivable", icon: Coins },
      { id: "accounts-payable", label: "Accounts Payable", icon: Layers },
      { id: "customer-ledger", label: "Customer Ledger", icon: Users },
      { id: "supplier-ledger", label: "Supplier Ledger", icon: Building2 },
    ],
  },
  {
    label: "Financial Statements",
    items: [
      { id: "trial-balance", label: "Trial Balance", icon: Scale },
      { id: "profit-loss", label: "Profit & Loss", icon: Calculator },
      { id: "balance-sheet", label: "Balance Sheet", icon: FileSpreadsheet },
      { id: "cash-flow", label: "Cash Flow Statement", icon: CheckSquare },
    ],
  },
  {
    label: "Control & Setup",
    items: [
      {
        id: "bank-reconciliation",
        label: "Bank Reconciliation",
        icon: Landmark,
      },
      { id: "opening-balances", label: "Opening Balances", icon: Scale },
      { id: "period-locking", label: "FY & Period Locking", icon: Lock },
      { id: "recon-health", label: "Reconciliation Health", icon: ShieldCheck },
      { id: "settings", label: "Accounting Settings", icon: Settings },
    ],
  },
];

export default function AccountingPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<AccountingState | null>(null);
  const [activeMenu, setActiveMenu] = useState<AccountingMenuId>("coa");
  const [branchId, setBranchId] = useState("ALL");
  const [role, setRole] = useState<AccountingRole>("ADMIN");
  const [ledgerAccountId, setLedgerAccountId] = useState<string | undefined>(
    undefined,
  );

  const [voucherFormOpen, setVoucherFormOpen] = useState(false);
  const [voucherFormType, setVoucherFormType] =
    useState<VoucherType>("JOURNAL");
  const [editingDraft, setEditingDraft] = useState<Voucher | null>(null);
  const [correctionOfId, setCorrectionOfId] = useState<string | undefined>(
    undefined,
  );
  const [viewingVoucher, setViewingVoucher] = useState<Voucher | null>(null);

  const refresh = async () => {
    try {
      setState(await loadAccountingSnapshot());
    } catch (error) {
      console.error("Unable to load accounting data", error);
      setState(null);
    }
  };

  useEffect(() => {
    void refresh();
    const requestedMenu = new URLSearchParams(window.location.search).get(
      "menu",
    );
    if (
      requestedMenu === "expense-vouchers" ||
      requestedMenu === "income-management"
    ) {
      const type = requestedMenu === "income-management" ? "income" : "expense";
      router.replace(`/expense-income?type=${type}`);
      return;
    }

    const menu = requestedMenu as AccountingMenuId | null;
    const validMenuIds: AccountingMenuId[] = MENU_GROUPS.flatMap((group) =>
      group.items.map((item) => item.id),
    );
    if (menu && validMenuIds.includes(menu)) {
      setActiveMenu(menu);
    }
  }, [router]);

  const selectMenu = (menu: AccountingMenuId) => {
    setActiveMenu(menu);
    const url = new URL(window.location.href);
    url.searchParams.set("menu", menu);
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  };

  if (!state) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const actor = `${role} User`;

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
    setActiveMenu("general-ledger");
  };

  return (
    <div className="accounting-shell min-h-screen bg-background px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1600px] space-y-4">
        <header className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 shadow-subtle sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-xl font-bold text-text-primary">
                {t("page_accountingTitle")}
              </h1>
              <Badge variant="outline">{state.settings.inventoryMethod}</Badge>
            </div>
            <p className="text-xs text-text-secondary">
              {t("page_accountingSub")}
            </p>
          </div>

          <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-2">
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="accounting-native-select h-9 min-w-0 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary"
              aria-label="Filter Branch"
            >
              <option value="ALL">All Branches</option>
              {state.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AccountingRole)}
              className="accounting-native-select h-9 min-w-0 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text-primary"
              aria-label="Simulated Role"
            >
              <option value="ADMIN">Role: Admin</option>
              <option value="ACCOUNTANT">Role: Accountant</option>
              <option value="MANAGER">Role: Manager</option>
              <option value="CASHIER">Role: Cashier</option>
            </select>
          </div>
        </header>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <aside className="w-full shrink-0 lg:sticky lg:top-4 lg:w-64">
            <nav className="accounting-navigation grid grid-cols-1 gap-4 rounded-xl border border-border bg-surface p-3 shadow-subtle sm:grid-cols-2 lg:max-h-[calc(100vh-2rem)] lg:grid-cols-1 lg:overflow-y-auto">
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
                          className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                            active
                              ? "bg-accent text-white"
                              : "text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="min-w-0 truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>

          <main className="accounting-content min-w-0 flex-1 rounded-xl border border-border bg-surface p-4 shadow-subtle sm:p-5">
            {activeMenu === "coa" && (
              <CoaView
                state={state}
                branchId={branchId}
                canManage={canPerform(role, "MANAGE_COA")}
                onRefresh={refresh}
                onOpenLedger={openLedgerForAccount}
              />
            )}

            {activeMenu === "general-ledger" && (
              <LedgersView
                mode="GENERAL"
                state={state}
                branchId={branchId}
                initialAccountId={ledgerAccountId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === "cash-book" && (
              <LedgersView
                mode="CASH_BOOK"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === "bank-book" && (
              <LedgersView
                mode="BANK_BOOK"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === "customer-ledger" && (
              <LedgersView
                mode="CUSTOMER"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}
            {activeMenu === "supplier-ledger" && (
              <LedgersView
                mode="SUPPLIER"
                state={state}
                branchId={branchId}
                onSelectVoucherId={openVoucherById}
              />
            )}

            {activeMenu === "journal-entries" && (
              <VouchersView
                title="Journal Entries"
                defaultType="JOURNAL"
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, "CREATE_DRAFT")}
                canApprove={canPerform(role, "POST_VOUCHER")}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "payment-vouchers" && (
              <VouchersView
                title="Payment Vouchers"
                defaultType="PAYMENT"
                allowedTypes={["PAYMENT"]}
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, "CREATE_DRAFT")}
                canApprove={canPerform(role, "POST_VOUCHER")}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "receipt-vouchers" && (
              <VouchersView
                title="Receipt Vouchers"
                defaultType="RECEIPT"
                allowedTypes={["RECEIPT"]}
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, "CREATE_DRAFT")}
                canApprove={canPerform(role, "POST_VOUCHER")}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "contra-vouchers" && (
              <VouchersView
                title="Contra Vouchers (Cash ↔ Bank)"
                defaultType="CONTRA"
                allowedTypes={["CONTRA"]}
                state={state}
                branchId={branchId}
                canCreate={canPerform(role, "CREATE_DRAFT")}
                canApprove={canPerform(role, "POST_VOUCHER")}
                onNewVoucher={openNewVoucher}
                onEditDraft={(v) => {
                  setEditingDraft(v);
                  setVoucherFormOpen(true);
                }}
                onViewVoucher={setViewingVoucher}
                onRefresh={refresh}
              />
            )}

            {activeMenu === "accounts-receivable" && (
              <ReceivablesPayablesView
                mode="AR"
                state={state}
                branchId={branchId}
                actor={actor}
                canPost={canPerform(role, "POST_VOUCHER")}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "accounts-payable" && (
              <ReceivablesPayablesView
                mode="AP"
                state={state}
                branchId={branchId}
                actor={actor}
                canPost={canPerform(role, "POST_VOUCHER")}
                onRefresh={refresh}
              />
            )}

            {activeMenu === "trial-balance" && (
              <FinancialStatementsView
                mode="TRIAL_BALANCE"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}
            {activeMenu === "profit-loss" && (
              <FinancialStatementsView
                mode="PROFIT_LOSS"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}
            {activeMenu === "balance-sheet" && (
              <FinancialStatementsView
                mode="BALANCE_SHEET"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}
            {activeMenu === "cash-flow" && (
              <FinancialStatementsView
                mode="CASH_FLOW"
                state={state}
                branchId={branchId}
                onOpenLedger={openLedgerForAccount}
              />
            )}

            {activeMenu === "bank-reconciliation" && (
              <BankReconciliationView
                state={state}
                branchId={branchId}
                canReconcile={canPerform(role, "BANK_RECONCILE")}
                canApprove={canPerform(role, "POST_VOUCHER")}
                onRefresh={refresh}
              />
            )}

            {activeMenu === "opening-balances" && (
              <SetupAndGovernanceView
                mode="OPENING_BALANCES"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, "MANAGE_OPENING")}
                canLockPeriod={canPerform(role, "LOCK_PERIOD")}
                canEditSettings={canPerform(role, "EDIT_SETTINGS")}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "period-locking" && (
              <SetupAndGovernanceView
                mode="PERIOD_LOCK"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, "MANAGE_OPENING")}
                canLockPeriod={canPerform(role, "LOCK_PERIOD")}
                canEditSettings={canPerform(role, "EDIT_SETTINGS")}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "recon-health" && (
              <SetupAndGovernanceView
                mode="RECON_HEALTH"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, "MANAGE_OPENING")}
                canLockPeriod={canPerform(role, "LOCK_PERIOD")}
                canEditSettings={canPerform(role, "EDIT_SETTINGS")}
                onRefresh={refresh}
              />
            )}
            {activeMenu === "settings" && (
              <SetupAndGovernanceView
                mode="SETTINGS"
                state={state}
                branchId={branchId}
                actor={actor}
                canManageOpening={canPerform(role, "MANAGE_OPENING")}
                canLockPeriod={canPerform(role, "LOCK_PERIOD")}
                canEditSettings={canPerform(role, "EDIT_SETTINGS")}
                onRefresh={refresh}
              />
            )}
          </main>
        </div>
      </div>

      {voucherFormOpen && (
        <VoucherForm
          open={voucherFormOpen}
          onClose={() => setVoucherFormOpen(false)}
          onSaved={refresh}
          defaultType={voucherFormType}
          editingDraft={editingDraft}
          correctionOfVoucherId={correctionOfId}
          actor={actor}
          canPost={canPerform(role, "POST_VOUCHER")}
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
        canReverse={canPerform(role, "REVERSE_VOUCHER")}
        actor={actor}
        onClose={() => setViewingVoucher(null)}
        onChanged={refresh}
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
