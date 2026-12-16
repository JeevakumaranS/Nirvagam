"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import {
  CashBankBookScreen,
  ChartOfAccountsScreen,
  GeneralLedgerScreen,
} from "@/components/books/AccountsScreens";
import { FinancialYearScreen } from "@/components/books/FinancialYearScreen";
import AccountingSetupPage from "@/app/settings/accounting-setup/page";
import {
  JournalEntriesScreen,
  PaymentsScreen,
  ReceiptsScreen,
} from "@/components/books/TransactionsScreens";
import {
  BankReconciliationScreen,
  PayablesScreen,
  ReceivablesScreen,
} from "@/components/books/PartyAndBankScreens";
import { AccountingWorkspaceLayout } from "@/components/books/AccountingWorkspaceLayout";

type SectionId = "accounts" | "transactions" | "cash_bank" | "parties" | "setup";
type ScreenId =
  | "coa"
  | "general_ledger"
  | "receipts"
  | "payments"
  | "journals"
  | "cash_bank_book"
  | "bank_reconciliation"
  | "receivables"
  | "payables"
  | "financial_periods"
  | "opening_balances";

interface NavItem {
  id: ScreenId;
  label: string;
  tag?: string;
}

interface NavSection {
  id: SectionId;
  label: string;
  items: NavItem[];
}

const SECTIONS: NavSection[] = [
  {
    id: "accounts",
    label: "Accounts",
    items: [
      { id: "coa", label: "Chart of Accounts" },
      { id: "general_ledger", label: "General Ledger" },
    ],
  },
  {
    id: "transactions",
    label: "Transactions",
    items: [
      { id: "receipts", label: "Income" },
      { id: "payments", label: "Payments" },
      { id: "journals", label: "Journal Entries", tag: "Advanced" },
    ],
  },
  {
    id: "cash_bank",
    label: "Cash & Bank",
    items: [
      { id: "cash_bank_book", label: "Cash & Bank Book" },
      { id: "bank_reconciliation", label: "Bank Reconciliation" },
    ],
  },
  {
    id: "parties",
    label: "Customers & Suppliers",
    items: [
      { id: "receivables", label: "Receivables" },
      { id: "payables", label: "Payables" },
    ],
  },
  {
    id: "setup",
    label: "Accounting Setup",
    items: [
      { id: "financial_periods", label: "FY & Period Locking" },
      { id: "opening_balances", label: "Opening Balances" },
    ],
  },
];

export default function AccountingWorkspacePage() {
  const { user } = useAuth();
  const [expandedSections, setExpandedSections] = useState<SectionId[]>([
    "accounts",
    "transactions",
    "cash_bank",
    "parties",
    "setup",
  ]);
  const [activeSectionId, setActiveSectionId] = useState<SectionId>("accounts");
  const [activeScreenId, setActiveScreenId] = useState<ScreenId>("coa");
  const [prefillCustomerId, setPrefillCustomerId] = useState<string | null>(null);
  const [prefillSupplierId, setPrefillSupplierId] = useState<string | null>(null);
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null);

  const isAdminOrOwner = Boolean(
    user?.roles?.some((r) =>
      ["SUPER_ADMIN", "BUSINESS_OWNER", "BUSINESS_ADMIN", "ACCOUNTANT"].includes(r),
    ),
  );
  const hasAccounting = (permission: string) =>
    isAdminOrOwner || Boolean(user?.permissions?.includes(`accounting:${permission}`));
  const canAccountCreate = hasAccounting("account_create");
  const canEntryCreate = hasAccounting("entry_create");
  const canPayPayables = hasAccounting("payables_pay");
  const canEntryEdit = hasAccounting("entry_edit");
  const canEntryDelete = hasAccounting("entry_delete");
  const canEntryReverse = hasAccounting("entry_reverse");
  const canFinancialYearCreate = hasAccounting("financial_year_create");
  const canExportPrint = hasAccounting("export_print");

  const activeSection =
    SECTIONS.find((s) => s.id === activeSectionId) || SECTIONS[0];

  const selectScreen = (sectionId: SectionId, screenId: ScreenId) => {
    setActiveSectionId(sectionId);
    setActiveScreenId(screenId);
    if (!expandedSections.includes(sectionId)) {
      setExpandedSections((prev) => [...prev, sectionId]);
    }

    const url = new URL(window.location.href);
    url.searchParams.set("screen", screenId);
    if (screenId !== "general_ledger") {
      url.searchParams.delete("account");
      setLedgerAccountId(null);
    }
    if (window.location.search !== url.search) {
      window.history.pushState({}, "", `${url.pathname}${url.search}`);
    }
  };

  const toggleSection = (id: SectionId) => {
    const section = SECTIONS.find((item) => item.id === id);
    const nextScreen = section?.items.find((item) => item.id === activeScreenId)
      ? activeScreenId
      : section?.items[0]?.id;

    setExpandedSections((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );

    if (nextScreen && nextScreen !== activeScreenId) {
      selectScreen(id, nextScreen);
    } else {
      setActiveSectionId(id);
    }
  };

  const openLedgerForAccount = (accountId: string) => {
    setLedgerAccountId(accountId);
    selectScreen("accounts", "general_ledger");
    const url = new URL(window.location.href);
    url.searchParams.set("screen", "general_ledger");
    url.searchParams.set("account", accountId);
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  };

  useEffect(() => {
    const syncScreenFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const requestedScreen = params.get("screen") as ScreenId | null;
      const screen = SECTIONS.flatMap((section) => section.items).find(
        (item) => item.id === requestedScreen,
      );
      const nextScreen = screen?.id || "coa";
      const nextSection = SECTIONS.find((section) =>
        section.items.some((item) => item.id === nextScreen),
      ) || SECTIONS[0];

      setActiveSectionId(nextSection.id);
      setActiveScreenId(nextScreen);
      setLedgerAccountId(params.get("account"));
      setExpandedSections((current) =>
        current.includes(nextSection.id) ? current : [...current, nextSection.id],
      );
    };

    syncScreenFromUrl();
    window.addEventListener("popstate", syncScreenFromUrl);
    return () => window.removeEventListener("popstate", syncScreenFromUrl);
  }, []);

  return (
    <AccountingWorkspaceLayout
      navigation={
        <>
      {/* Pane 1: Expandable Accounting Subsections (Ref Image Left Column) */}
        <div className="px-2.5 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
          Accounting
        </div>
        <nav className="min-h-0 space-y-1 overflow-visible p-2.5 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain" aria-label="Accounting sections">
          {SECTIONS.map((section) => {
            const isExpanded = expandedSections.includes(section.id);
            const isSectionActive = activeSectionId === section.id;
            return (
              <div key={section.id} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    isSectionActive
                      ? "bg-slate-100 text-text-primary dark:bg-surface-secondary"
                      : "text-text-secondary hover:bg-slate-100/70 hover:text-text-primary dark:hover:bg-surface-secondary/50"
                  }`}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
                  )}
                  <span className="truncate">{section.label}</span>
                </button>

                {isExpanded && (
                  <div className="space-y-0.5 pl-4">
                    {section.items.map((item) => {
                      const isActive = activeScreenId === item.id;
                      const itemContent = (
                        <>
                          <span className="truncate">{item.label}</span>
                          {item.tag && (
                            <span
                              className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                isActive
                                  ? "bg-white/20 text-white"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                              }`}
                            >
                              {item.tag}
                            </span>
                          )}
                        </>
                      );
                      const className = `flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                        isActive
                          ? "bg-[#2B7FFF] font-medium text-white shadow-sm"
                          : "text-text-secondary hover:bg-slate-100 hover:text-text-primary dark:hover:bg-surface-secondary/50"
                      }`;

                      return (
                        <button key={item.id} type="button" onClick={() => selectScreen(section.id, item.id)} className={className}>
                          {itemContent}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        </>
      }
    >
      {/* Pane 2: Active Screen Content */}
      <div className="p-5">
        {activeScreenId === "coa" && (
          <ChartOfAccountsScreen canCreate={canAccountCreate} canEdit={canEntryEdit} canDelete={canEntryDelete} canExportPrint={canExportPrint} onOpenLedger={openLedgerForAccount} />
        )}
        {activeScreenId === "general_ledger" && (
          <GeneralLedgerScreen initialAccountId={ledgerAccountId || undefined} canExportPrint={canExportPrint} />
        )}
        {activeScreenId === "receipts" && (
          <ReceiptsScreen
            canCreate={canEntryCreate}
            canReverse={canEntryReverse}
            canExportPrint={canExportPrint}
            prefillCustomerId={prefillCustomerId}
            onPrefillConsumed={() => setPrefillCustomerId(null)}
          />
        )}
        {activeScreenId === "payments" && (
          <PaymentsScreen
            canCreate={canEntryCreate || canPayPayables}
            canReverse={canEntryReverse}
            canExportPrint={canExportPrint}
            prefillSupplierId={prefillSupplierId}
            onPrefillConsumed={() => setPrefillSupplierId(null)}
          />
        )}
        {activeScreenId === "journals" && <JournalEntriesScreen canEdit={canEntryEdit} canCreate={canEntryCreate} canReverse={canEntryReverse} canExportPrint={canExportPrint} />}
        {activeScreenId === "cash_bank_book" && <CashBankBookScreen canExportPrint={canExportPrint} />}
        {activeScreenId === "bank_reconciliation" && (
          <BankReconciliationScreen canEdit={canEntryEdit} canExportPrint={canExportPrint} />
        )}
        {activeScreenId === "receivables" && (
          <ReceivablesScreen canExportPrint={canExportPrint} />
        )}
        {activeScreenId === "payables" && (
          <PayablesScreen
            canPay={canPayPayables}
            canExportPrint={canExportPrint}
            onMakePayment={(supplierId) => {
              setPrefillSupplierId(supplierId);
              selectScreen("transactions", "payments");
            }}
          />
        )}
        {activeScreenId === "financial_periods" && <FinancialYearScreen canCreate={canFinancialYearCreate} canEdit={canEntryEdit} canDelete={canEntryDelete} />}
        {activeScreenId === "opening_balances" && <AccountingSetupPage embedded />}
      </div>
    </AccountingWorkspaceLayout>
  );
}
