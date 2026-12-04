"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import {
  CashBankBookScreen,
  ChartOfAccountsScreen,
  GeneralLedgerScreen,
} from "@/components/books/AccountsScreens";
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

type SectionId = "accounts" | "transactions" | "cash_bank" | "parties";
type ScreenId =
  | "coa"
  | "general_ledger"
  | "receipts"
  | "payments"
  | "journals"
  | "cash_bank_book"
  | "bank_reconciliation"
  | "receivables"
  | "payables";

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
      { id: "receipts", label: "Receipts" },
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
];

export default function AccountingWorkspacePage() {
  const { user } = useAuth();
  const [expandedSections, setExpandedSections] = useState<SectionId[]>([
    "accounts",
    "transactions",
    "cash_bank",
    "parties",
  ]);
  const [activeSectionId, setActiveSectionId] = useState<SectionId>("accounts");
  const [activeScreenId, setActiveScreenId] = useState<ScreenId>("coa");
  const [prefillCustomerId, setPrefillCustomerId] = useState<string | null>(null);
  const [prefillSupplierId, setPrefillSupplierId] = useState<string | null>(null);

  const isAdminOrOwner = Boolean(
    user?.roles?.some((r) =>
      ["SUPER_ADMIN", "BUSINESS_OWNER", "BUSINESS_ADMIN", "ACCOUNTANT"].includes(r),
    ),
  );
  const canEdit = Boolean(
    isAdminOrOwner || user?.permissions?.includes("accounting:edit"),
  );
  const canCreate = Boolean(
    canEdit || user?.permissions?.includes("accounting:create"),
  );

  const activeSection =
    SECTIONS.find((s) => s.id === activeSectionId) || SECTIONS[0];

  const toggleSection = (id: SectionId) => {
    setExpandedSections((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    setActiveSectionId(id);
    const sec = SECTIONS.find((s) => s.id === id);
    if (sec && !sec.items.some((i) => i.id === activeScreenId)) {
      setActiveScreenId(sec.items[0].id);
    }
  };

  const selectScreen = (sectionId: SectionId, screenId: ScreenId) => {
    setActiveSectionId(sectionId);
    setActiveScreenId(screenId);
    if (!expandedSections.includes(sectionId)) {
      setExpandedSections((prev) => [...prev, sectionId]);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border/80 bg-white shadow-sm lg:flex-row dark:bg-surface">
      {/* Pane 1: Expandable Accounting Subsections (Ref Image Left Column) */}
      <aside className="w-full shrink-0 border-b border-border/80 bg-[#FAFAFC] p-2.5 lg:w-60 lg:border-b-0 lg:border-r dark:bg-surface-secondary/20">
        <div className="px-2.5 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
          Accounting
        </div>
        <nav className="space-y-1" aria-label="Accounting sections">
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
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectScreen(section.id, item.id)}
                          className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? "bg-[#2B7FFF] font-medium text-white shadow-sm"
                              : "text-text-secondary hover:bg-slate-100 hover:text-text-primary dark:hover:bg-surface-secondary/50"
                          }`}
                        >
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
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Pane 2: Active Screen Content */}
      <main className="min-w-0 flex-1 overflow-x-auto bg-white p-5 dark:bg-surface">
        {activeScreenId === "coa" && <ChartOfAccountsScreen canEdit={canEdit} />}
        {activeScreenId === "general_ledger" && <GeneralLedgerScreen />}
        {activeScreenId === "receipts" && (
          <ReceiptsScreen
            canCreate={canCreate}
            canReverse={canEdit}
            prefillCustomerId={prefillCustomerId}
            onPrefillConsumed={() => setPrefillCustomerId(null)}
          />
        )}
        {activeScreenId === "payments" && (
          <PaymentsScreen
            canCreate={canCreate}
            canReverse={canEdit}
            prefillSupplierId={prefillSupplierId}
            onPrefillConsumed={() => setPrefillSupplierId(null)}
          />
        )}
        {activeScreenId === "journals" && <JournalEntriesScreen canEdit={canEdit} />}
        {activeScreenId === "cash_bank_book" && <CashBankBookScreen />}
        {activeScreenId === "bank_reconciliation" && (
          <BankReconciliationScreen canEdit={canEdit} />
        )}
        {activeScreenId === "receivables" && (
          <ReceivablesScreen
            onReceivePayment={(customerId) => {
              setPrefillCustomerId(customerId);
              selectScreen("transactions", "receipts");
            }}
          />
        )}
        {activeScreenId === "payables" && (
          <PayablesScreen
            onMakePayment={(supplierId) => {
              setPrefillSupplierId(supplierId);
              selectScreen("transactions", "payments");
            }}
          />
        )}
      </main>
    </div>
  );
}
