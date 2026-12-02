"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyState,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KpiCard } from "@/components/dashboard/kpi-card";
import {
  ExpenseCategoryBreakdown,
  TrendChart,
} from "@/components/dashboard/trend-chart";
import { ChartPoint, ExpenseCategoryItem } from "@/components/dashboard/types";
import { formatINR } from "@/components/accounting/format";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Plus,
  RefreshCw,
  Search,
  Wallet,
} from "lucide-react";
import {
  IncomeCategoriesView,
  IncomeCategoryRecord,
  RecurringIncomeRecord,
  RecurringIncomeView,
} from "./IncomeSectionViews";

type TransactionKind = "EXPENSE" | "INCOME";
export type ExpenseManagementView =
  | "OVERVIEW"
  | "TRANSACTIONS"
  | "CATEGORIES"
  | "RECURRING";
export type IncomeManagementView =
  | "OVERVIEW"
  | "TRANSACTIONS"
  | "CATEGORIES"
  | "RECURRING";
type AccountGroup = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
type PaymentStatus = "PAID" | "PARTIALLY_PAID" | "PENDING";

interface ChartAccount {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  group: AccountGroup;
  subGroup?: string | null;
  systemKey?: string | null;
  isCash?: boolean;
  isBank?: boolean;
  isExpenseCategory?: boolean;
}

interface JournalLine {
  id: string;
  accountId: string;
  debit: number | string;
  credit: number | string;
  notes?: string | null;
  account: ChartAccount;
}

interface JournalEntry {
  id: string;
  entryNumber: string;
  date: string;
  narration: string;
  reference?: string | null;
  isPosted: boolean;
  lines: JournalLine[];
}

interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

interface TransactionRow {
  kind: TransactionKind;
  entry: JournalEntry;
  amount: number;
  categories: string[];
  categoryAmounts: Array<{ name: string; amount: number }>;
  paidTo: string;
  settlementAccounts: string[];
  settledAmount: number;
  pendingAmount: number;
  paymentStatus: PaymentStatus;
}

interface CategorySpec {
  label: string;
  accountNames: string[];
}

interface CategoryOption extends CategorySpec {
  account: ChartAccount;
}

type PaymentMethod = "BANK" | "CASH" | "UPI";

const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: "BANK", label: "Business Bank" },
  { id: "CASH", label: "Cash on Hand" },
  { id: "UPI", label: "UPI" },
];

interface PaymentOption {
  id: PaymentMethod;
  label: string;
  account: ChartAccount;
}

interface TransactionForm {
  title: string;
  paidTo: string;
  categoryAccountId: string;
  date: string;
  amount: string;
  description: string;
  paymentMode: PaymentMethod | "";
  paymentAccountId: string;
  reference: string;
}

const INCOME_CATEGORIES: CategorySpec[] = [
  {
    label: "Sales Revenue",
    accountNames: ["Sales Revenue", "Sales", "Sales Income"],
  },
  {
    label: "Service Income",
    accountNames: ["Service Income", "Service Revenue", "Professional Fees"],
  },
  {
    label: "Other Income",
    accountNames: ["Other Income", "Miscellaneous Income", "Other Revenue"],
  },
];

const PAGE_SIZE = 10;
const JOURNAL_PAGE_SIZE = 100;
const JOURNAL_FETCH_CONCURRENCY = 5;

function amountOf(value: number | string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeAccountName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isLiquidAccount(account: ChartAccount): boolean {
  return (
    account.group === "ASSET" &&
    /cash|bank/i.test(`${account.subGroup || ""} ${account.name}`)
  );
}

function categoryOptionsFor(
  kind: TransactionKind,
  accounts: ChartAccount[],
): CategoryOption[] {
  if (kind === "EXPENSE") {
    return accounts
      .filter(
        (account) => account.group === "EXPENSE" && account.isExpenseCategory,
      )
      .map((account) => ({
        label: account.name,
        accountNames: [account.name],
        account,
      }));
  }

  const standardOptions = INCOME_CATEGORIES.flatMap((definition) => {
    const acceptedNames = new Set(
      definition.accountNames.map(normalizeAccountName),
    );
    const account = accounts.find(
      (candidate) =>
        candidate.group === "INCOME" &&
        acceptedNames.has(normalizeAccountName(candidate.name)),
    );
    return account ? [{ ...definition, account }] : [];
  });
  const standardAccountIds = new Set(
    standardOptions.map((option) => option.account.id),
  );
  const customOptions = accounts
    .filter(
      (account) =>
        account.group === "INCOME" && !standardAccountIds.has(account.id),
    )
    .map((account) => ({
      label: account.name,
      accountNames: [account.name],
      account,
    }));

  return [...standardOptions, ...customOptions];
}

function paymentOptionsFor(accounts: ChartAccount[]): PaymentOption[] {
  const businessBank =
    accounts.find((account) => account.systemKey === "BANK_DEFAULT") ||
    accounts.find((account) => account.isBank) ||
    accounts.find(
      (account) => account.name === "Business Bank" && isLiquidAccount(account),
    );
  const cashOnHand =
    accounts.find((account) => account.systemKey === "CASH_DEFAULT") ||
    accounts.find((account) => account.isCash) ||
    accounts.find(
      (account) => account.name === "Cash on Hand" && isLiquidAccount(account),
    );

  return [
    ...(businessBank
      ? [{ id: "BANK" as const, label: "Business Bank", account: businessBank }]
      : []),
    ...(cashOnHand
      ? [{ id: "CASH" as const, label: "Cash on Hand", account: cashOnHand }]
      : []),
    ...(businessBank
      ? [{ id: "UPI" as const, label: "UPI", account: businessBank }]
      : []),
  ];
}

function transactionFor(
  entry: JournalEntry,
  kind: TransactionKind,
): TransactionRow | null {
  const categoryLines = entry.lines.filter((line) =>
    kind === "EXPENSE"
      ? line.account.group === "EXPENSE" && amountOf(line.debit) > 0
      : line.account.group === "INCOME" && amountOf(line.credit) > 0,
  );

  if (categoryLines.length === 0) return null;

  const amount = categoryLines.reduce(
    (total, line) =>
      total + amountOf(kind === "EXPENSE" ? line.debit : line.credit),
    0,
  );
  const counterpartLines = entry.lines.filter((line) =>
    kind === "EXPENSE" ? amountOf(line.credit) > 0 : amountOf(line.debit) > 0,
  );
  const liquidCounterpartLines = counterpartLines.filter((line) =>
    isLiquidAccount(line.account),
  );
  const settledAmount = Math.min(
    amount,
    liquidCounterpartLines.reduce(
      (total, line) =>
        total + amountOf(kind === "EXPENSE" ? line.credit : line.debit),
      0,
    ),
  );
  const pendingAmount = Math.max(0, amount - settledAmount);
  const amountsByCategory = new Map<string, number>();
  for (const line of categoryLines) {
    const categoryAmount = amountOf(
      kind === "EXPENSE" ? line.debit : line.credit,
    );
    amountsByCategory.set(
      line.account.name,
      (amountsByCategory.get(line.account.name) || 0) + categoryAmount,
    );
  }

  return {
    kind,
    entry,
    amount,
    categories: Array.from(
      new Set(categoryLines.map((line) => line.account.name)),
    ),
    categoryAmounts: Array.from(
      amountsByCategory,
      ([name, categoryAmount]) => ({
        name,
        amount: categoryAmount,
      }),
    ),
    paidTo: transactionPayee(entry, kind),
    settlementAccounts: Array.from(
      new Set(liquidCounterpartLines.map((line) => line.account.name)),
    ),
    settledAmount,
    pendingAmount,
    paymentStatus:
      pendingAmount <= 0.005
        ? "PAID"
        : settledAmount > 0.005
          ? "PARTIALLY_PAID"
          : "PENDING",
  };
}

function transactionTitle(entry: JournalEntry): string {
  return entry.narration.split("\n", 1)[0].trim();
}

function transactionDescription(entry: JournalEntry): string {
  return entry.narration
    .split("\n")
    .slice(1)
    .filter((line) => !line.startsWith("Paid to: "))
    .map((line) => line.replace(/^Description: /, ""))
    .join("\n")
    .trim();
}

function transactionPayee(entry: JournalEntry, kind: TransactionKind): string {
  if (kind !== "EXPENSE") return "";
  return (
    entry.narration
      .split("\n")
      .find((line) => line.startsWith("Paid to: "))
      ?.slice("Paid to: ".length)
      .trim() || ""
  );
}

function formatDate(value: string): string {
  const datePart = value.slice(0, 10);
  const parsed = new Date(`${datePart}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? datePart
    : new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(parsed);
}

function currentDate(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function makeMonthlyTrend(rows: TransactionRow[]): ChartPoint[] {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    return {
      key,
      label: new Intl.DateTimeFormat("en-IN", { month: "short" }).format(month),
      amount: rows
        .filter((row) => row.entry.date.slice(0, 7) === key)
        .reduce((total, row) => total + row.amount, 0),
      previousAmount: 0,
    };
  });
}

function makeBreakdown(rows: TransactionRow[]): ExpenseCategoryItem[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    for (const category of row.categoryAmounts) {
      totals.set(
        category.name,
        (totals.get(category.name) || 0) + category.amount,
      );
    }
  }

  const grandTotal = Array.from(totals.values()).reduce(
    (total, amount) => total + amount,
    0,
  );
  return Array.from(totals.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: grandTotal > 0 ? Math.round((amount / grandTotal) * 100) : 0,
    }))
    .sort((left, right) => right.amount - left.amount);
}

async function loadAllJournals(): Promise<JournalEntry[]> {
  const firstPage = await apiFetch<PaginatedResponse<JournalEntry>>(
    "/accounting/journals",
    {
      params: { page: 1, limit: JOURNAL_PAGE_SIZE },
    },
  );
  const entries = [...(firstPage.data || [])];
  const totalPages = firstPage.meta?.totalPages || 1;

  for (let page = 2; page <= totalPages; page += JOURNAL_FETCH_CONCURRENCY) {
    const pageNumbers = Array.from(
      { length: Math.min(JOURNAL_FETCH_CONCURRENCY, totalPages - page + 1) },
      (_, index) => page + index,
    );
    const responses = await Promise.all(
      pageNumbers.map((pageNumber) =>
        apiFetch<PaginatedResponse<JournalEntry>>("/accounting/journals", {
          params: { page: pageNumber, limit: JOURNAL_PAGE_SIZE },
        }),
      ),
    );
    for (const response of responses) entries.push(...(response.data || []));
  }

  return entries.filter((entry) => entry.isPosted);
}

function emptyForm(
  kind: TransactionKind,
  accounts: ChartAccount[],
): TransactionForm {
  const categories = categoryOptionsFor(kind, accounts);
  const categoryAccountId =
    categories.find((category) => category.account)?.account?.id || "";
  const paymentOptions = paymentOptionsFor(accounts);
  const paymentOption =
    paymentOptions.find((option) => option.id === "BANK") ||
    paymentOptions.find((option) => option.id === "CASH");
  return {
    title: "",
    paidTo: "",
    categoryAccountId,
    date: currentDate(),
    amount: "",
    description: "",
    paymentMode: paymentOption?.id || "",
    paymentAccountId: paymentOption?.account.id || "",
    reference: "",
  };
}

function paymentStatusLabel(
  status: PaymentStatus,
  kind: TransactionKind,
): string {
  if (status === "PAID") return kind === "EXPENSE" ? "Paid" : "Received";
  if (status === "PARTIALLY_PAID") return "Partially settled";
  return "Pending";
}

function IncomeSourceBreakdown({ rows }: { rows: TransactionRow[] }) {
  const items = makeBreakdown(rows);
  return (
    <div className="h-full rounded-lg border border-border bg-surface p-4 shadow-subtle">
      <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-text-primary">
        Income by source
      </h3>
      {items.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-md border border-dashed border-border bg-surface-secondary/50 text-xs text-text-tertiary">
          No posted income in this period.
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {items.map((item) => (
            <div key={item.category} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-text-primary">
                  {item.category}
                </span>
                <span className="shrink-0 font-mono text-text-secondary">
                  {formatINR(item.amount)}{" "}
                  <span className="text-[10px] text-text-tertiary">
                    ({item.percentage}%)
                  </span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className="h-full rounded-full bg-accent/80"
                  style={{
                    width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ExpenseIncomeModule({
  initialKind = "EXPENSE",
  initialExpenseView = "OVERVIEW",
  initialIncomeView = "OVERVIEW",
}: {
  initialKind?: TransactionKind;
  initialExpenseView?: ExpenseManagementView;
  initialIncomeView?: IncomeManagementView;
}) {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [kind, setKind] = useState<TransactionKind>(initialKind);
  const [expenseView, setExpenseView] =
    useState<ExpenseManagementView>(initialExpenseView);
  const [incomeView, setIncomeView] =
    useState<IncomeManagementView>(initialIncomeView);
  const [incomeCategories, setIncomeCategories] = useState<
    IncomeCategoryRecord[]
  >([]);
  const [recurringIncomes, setRecurringIncomes] = useState<
    RecurringIncomeRecord[]
  >([]);
  const defaultsEnsuredRef = React.useRef(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [viewing, setViewing] = useState<TransactionRow | null>(null);
  const [form, setForm] = useState<TransactionForm>(() =>
    emptyForm("EXPENSE", []),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [categorySaving, setCategorySaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [chartAccounts, postedJournals, incCatsRes, recIncomesRes] =
        await Promise.all([
          apiFetch<ChartAccount[]>("/accounting/chart-of-accounts"),
          loadAllJournals(),
          apiFetch<IncomeCategoryRecord[]>(
            "/accounting/income-categories",
          ).catch(() => []),
          apiFetch<RecurringIncomeRecord[]>(
            "/accounting/recurring-incomes",
          ).catch(() => []),
        ]);
      setAccounts(Array.isArray(chartAccounts) ? chartAccounts : []);
      setJournals(postedJournals);
      setIncomeCategories(Array.isArray(incCatsRes) ? incCatsRes : []);
      setRecurringIncomes(Array.isArray(recIncomesRes) ? recIncomesRes : []);
      setHasLoaded(true);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Unable to load accounting data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (pathname.startsWith("/income-management")) {
      setKind("INCOME");
      if (pathname.endsWith("/transactions")) {
        setIncomeView("TRANSACTIONS");
      } else if (pathname.endsWith("/categories")) {
        setIncomeView("CATEGORIES");
      } else if (pathname.endsWith("/recurring")) {
        setIncomeView("RECURRING");
      } else {
        setIncomeView(initialIncomeView);
      }
    } else if (pathname.startsWith("/expense-management")) {
      setKind("EXPENSE");
      if (pathname.endsWith("/transactions")) {
        setExpenseView("TRANSACTIONS");
      } else if (pathname.endsWith("/categories")) {
        setExpenseView("CATEGORIES");
      } else if (pathname.endsWith("/recurring")) {
        setExpenseView("RECURRING");
      } else {
        setExpenseView(initialExpenseView);
      }
    } else if (
      new URLSearchParams(window.location.search).get("type") === "income"
    ) {
      setKind("INCOME");
      setIncomeView(initialIncomeView);
    } else {
      setKind(initialKind);
      setExpenseView(initialExpenseView);
      setIncomeView(initialIncomeView);
    }
  }, [pathname, initialKind, initialExpenseView, initialIncomeView]);

  useEffect(() => {
    void load();
  }, [load]);

  const canPost = Boolean(
    user &&
    (user.roles.includes("SUPER_ADMIN") ||
      user.roles.includes("BUSINESS_OWNER") ||
      user.permissions.includes("accounting:create")),
  );
  const canManageCategories = Boolean(
    user &&
    (user.roles.includes("SUPER_ADMIN") ||
      user.roles.includes("BUSINESS_OWNER") ||
      user.permissions.includes("accounting:create")),
  );

  useEffect(() => {
    if (
      kind === "INCOME" &&
      canManageCategories &&
      !defaultsEnsuredRef.current
    ) {
      defaultsEnsuredRef.current = true;
      apiFetch<IncomeCategoryRecord[]>(
        "/accounting/income-categories/ensure-defaults",
        {
          method: "POST",
        },
      )
        .then((cats) => {
          if (Array.isArray(cats)) setIncomeCategories(cats);
        })
        .catch(() => {
          // Non-fatal if already ensured or lacks permission
        });
    }
  }, [kind, canManageCategories]);

  const expenseRows = useMemo(
    () =>
      journals
        .map((entry) => transactionFor(entry, "EXPENSE"))
        .filter((row): row is TransactionRow => row !== null),
    [journals],
  );
  const incomeRows = useMemo(
    () =>
      journals
        .map((entry) => transactionFor(entry, "INCOME"))
        .filter((row): row is TransactionRow => row !== null),
    [journals],
  );
  const rows = kind === "EXPENSE" ? expenseRows : incomeRows;
  const categoryOptions = useMemo(
    () => categoryOptionsFor(kind, accounts),
    [kind, accounts],
  );
  const availableCategoryOptions = categoryOptions.filter(
    (option) => option.account,
  );
  const paymentOptions = useMemo(() => paymentOptionsFor(accounts), [accounts]);

  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return rows.filter((row) => {
      const rowDate = row.entry.date.slice(0, 10);
      const matchesSearch =
        !normalizedSearch ||
        [
          row.entry.entryNumber,
          row.entry.narration,
          row.entry.reference || "",
          row.categories.join(" "),
          row.paidTo,
          row.settlementAccounts.join(" "),
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      const matchesCategory =
        !categoryFilter || row.categories.includes(categoryFilter);
      const matchesPayment =
        !paymentFilter || row.paymentStatus === paymentFilter;
      const matchesFrom = !fromDate || rowDate >= fromDate;
      const matchesTo = !toDate || rowDate <= toDate;
      return (
        matchesSearch &&
        matchesCategory &&
        matchesPayment &&
        matchesFrom &&
        matchesTo
      );
    });
  }, [rows, search, categoryFilter, paymentFilter, fromDate, toDate]);

  useEffect(() => {
    setPage(1);
  }, [kind, search, categoryFilter, paymentFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const visibleRows = filteredRows.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const totalAmount = rows.reduce((total, row) => total + row.amount, 0);
  const settledAmount = rows.reduce(
    (total, row) => total + row.settledAmount,
    0,
  );
  const pendingAmount = rows.reduce(
    (total, row) => total + row.pendingAmount,
    0,
  );
  const today = currentDate();
  const todayAmount = expenseRows
    .filter((row) => row.entry.date.slice(0, 10) === today)
    .reduce((total, row) => total + row.amount, 0);
  const thisMonthAmount = expenseRows
    .filter((row) => row.entry.date.slice(0, 7) === today.slice(0, 7))
    .reduce((total, row) => total + row.amount, 0);
  const monthlyTrend = useMemo(() => makeMonthlyTrend(rows), [rows]);
  const breakdown = useMemo(() => makeBreakdown(expenseRows), [expenseRows]);
  const expenseCategories = useMemo(
    () =>
      categoryOptionsFor("EXPENSE", accounts).filter((option) =>
        option.label
          .toLowerCase()
          .includes(categorySearch.trim().toLowerCase()),
      ),
    [accounts, categorySearch],
  );
  const openNewTransaction = () => {
    setForm(emptyForm(kind, accounts));
    setFormError(null);
    setFormOpen(true);
  };

  const createExpenseCategory = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (categorySaving) return;

    setCategorySaving(true);
    try {
      const category = await apiFetch<ChartAccount>(
        "/accounting/expense-categories",
        {
          method: "POST",
          body: JSON.stringify({
            name: categoryName.trim(),
            description: categoryDescription.trim() || undefined,
          }),
        },
      );
      setAccounts((current) => {
        const existingIndex = current.findIndex(
          (account) => account.id === category.id,
        );
        if (existingIndex < 0) return [...current, category];
        return current.map((account) =>
          account.id === category.id ? category : account,
        );
      });
      setForm((current) => ({ ...current, categoryAccountId: category.id }));
      setCategoryName("");
      setCategoryDescription("");
      setCategorySearch("");
      setCategoryFormOpen(false);
      toast({
        type: "success",
        title: "Expense category added",
        message: category.name,
      });
    } catch (error) {
      toast({
        type: "error",
        title: "Unable to add expense category",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setCategorySaving(false);
    }
  };

  const createIncomeCategory = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (categorySaving) return;
    if (!canManageCategories) {
      toast({
        type: "error",
        title: "Permission required",
        message: "You need accounting:create permission to add an income category.",
      });
      return;
    }

    setCategorySaving(true);
    try {
      const categories = await apiFetch<IncomeCategoryRecord[]>(
        "/accounting/income-categories",
        {
          method: "POST",
          body: JSON.stringify({
            name: categoryName.trim(),
            description: categoryDescription.trim() || undefined,
          }),
        },
      );
      const addedCategory = categories.find(
        (category) =>
          category.name.toLowerCase() === categoryName.trim().toLowerCase(),
      );
      if (!addedCategory) {
        throw new Error("The new income category was not returned by the server.");
      }

      setIncomeCategories(categories);
      const newAccount: ChartAccount = {
        id: addedCategory.id,
        code: addedCategory.code,
        name: addedCategory.name,
        description: addedCategory.description,
        group: "INCOME",
      };
      setAccounts((current) =>
        current.some((account) => account.id === newAccount.id)
          ? current.map((account) =>
              account.id === newAccount.id ? newAccount : account,
            )
          : [...current, newAccount],
      );
      setForm((current) => ({
        ...current,
        categoryAccountId: addedCategory.id,
      }));
      setCategoryName("");
      setCategoryDescription("");
      setCategoryFormOpen(false);
      toast({
        type: "success",
        title: "Income category added",
        message: addedCategory.name,
      });
    } catch (error) {
      toast({
        type: "error",
        title: "Unable to add income category",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setCategorySaving(false);
    }
  };

  const submitTransaction = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!canPost) {
      setFormError(
        "Your account does not have permission to post accounting journals.",
      );
      return;
    }
    if (!form.title.trim()) {
      setFormError(
        `${kind === "EXPENSE" ? "Expense" : "Income"} title is required.`,
      );
      return;
    }
    if (kind === "EXPENSE" && !form.paidTo.trim()) {
      setFormError("Paid To / Vendor is required.");
      return;
    }
    if (
      !form.categoryAccountId ||
      !form.paymentMode ||
      !form.paymentAccountId
    ) {
      setFormError("Select an available category and payment method first.");
      return;
    }

    const parsedAmount = Number(form.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    const amount = Math.round(parsedAmount * 100) / 100;
    if (Math.abs(amount - parsedAmount) > 0.000001) {
      setFormError("Amount can have no more than two decimal places.");
      return;
    }
    if (
      !form.date ||
      Number.isNaN(new Date(`${form.date}T00:00:00`).getTime())
    ) {
      setFormError("Choose a valid transaction date.");
      return;
    }

    const categoryAccount = accounts.find(
      (account) => account.id === form.categoryAccountId,
    );
    const paymentOption = paymentOptions.find(
      (option) => option.id === form.paymentMode,
    );
    const paymentAccount = paymentOption?.account;
    if (
      !categoryAccount ||
      !paymentAccount ||
      paymentAccount.id !== form.paymentAccountId ||
      !isLiquidAccount(paymentAccount)
    ) {
      setFormError(
        "Selected ledger accounts are no longer available. Refresh and try again.",
      );
      return;
    }

    const narration = [
      form.title.trim(),
      ...(kind === "EXPENSE" && form.paidTo.trim()
        ? [`Paid to: ${form.paidTo.trim()}`]
        : []),
      ...(form.paymentMode === "UPI" ? ["Payment method: UPI"] : []),
      ...(form.description.trim()
        ? [`Description: ${form.description.trim()}`]
        : []),
    ].join("\n");
    const categoryLine = {
      accountId: categoryAccount.id,
      debit: kind === "EXPENSE" ? amount : 0,
      credit: kind === "INCOME" ? amount : 0,
      notes: form.title.trim(),
    };
    const paymentLine = {
      accountId: paymentAccount.id,
      debit: kind === "INCOME" ? amount : 0,
      credit: kind === "EXPENSE" ? amount : 0,
      notes: `${form.title.trim()}${form.paymentMode === "UPI" ? " — UPI" : ""}`,
    };
    const totalDebit = categoryLine.debit + paymentLine.debit;
    const totalCredit = categoryLine.credit + paymentLine.credit;
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      setFormError("The journal is not balanced. No transaction was posted.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/accounting/journals", {
        method: "POST",
        body: JSON.stringify({
          narration,
          date: form.date,
          reference: form.reference.trim() || undefined,
          lines: [categoryLine, paymentLine],
        }),
      });
      toast({
        type: "success",
        title: kind === "EXPENSE" ? "Expense saved" : "Income posted",
        message: "A balanced journal entry was created.",
      });
      setFormOpen(false);
      await load();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to post transaction.";
      setFormError(message);
      toast({ type: "error", title: "Unable to post transaction", message });
    } finally {
      setSaving(false);
    }
  };

  const tabItems = [
    {
      id: "EXPENSE",
      label: "Expense",
      count: expenseRows.length,
      icon: <ArrowDownRight className="h-3.5 w-3.5" />,
    },
    {
      id: "INCOME",
      label: "Income",
      count: incomeRows.length,
      icon: <ArrowUpRight className="h-3.5 w-3.5" />,
    },
  ];
  const expenseNavigation: Array<{
    id: ExpenseManagementView;
    label: string;
    href: string;
  }> = [
    {
      id: "OVERVIEW",
      label: "Expense Overview",
      href: "/expense-management/overview",
    },
    {
      id: "TRANSACTIONS",
      label: "Expense Transactions",
      href: "/expense-management/transactions",
    },
    {
      id: "CATEGORIES",
      label: "Expense Categories",
      href: "/expense-management/categories",
    },
    {
      id: "RECURRING",
      label: "Recurring Expenses",
      href: "/expense-management/recurring",
    },
  ];
  const incomeNavigation: Array<{
    id: IncomeManagementView;
    label: string;
    href: string;
  }> = [
    {
      id: "OVERVIEW",
      label: "Income Overview",
      href: "/income-management/overview",
    },
    {
      id: "TRANSACTIONS",
      label: "Income Transactions",
      href: "/income-management/transactions",
    },
    {
      id: "CATEGORIES",
      label: "Income Categories",
      href: "/income-management/categories",
    },
    {
      id: "RECURRING",
      label: "Recurring Income",
      href: "/income-management/recurring",
    },
  ];
  const selectExpenseView = (view: ExpenseManagementView, href: string) => {
    setExpenseView(view);
    if (pathname !== href) {
      window.history.pushState(null, "", href);
    }
  };
  const selectIncomeView = (view: IncomeManagementView, href: string) => {
    setIncomeView(view);
    if (pathname !== href) {
      window.history.pushState(null, "", href);
    }
  };
  const submitDisabled =
    saving ||
    authLoading ||
    !canPost ||
    availableCategoryOptions.length === 0 ||
    paymentOptions.length === 0;
  const canCreateInCurrentView =
    (kind === "EXPENSE" &&
      (expenseView === "OVERVIEW" || expenseView === "TRANSACTIONS")) ||
    (kind === "INCOME" &&
      (incomeView === "OVERVIEW" || incomeView === "TRANSACTIONS"));
  const isExpenseOverview = kind === "EXPENSE" && expenseView === "OVERVIEW";
  const isExpenseTransactions =
    kind === "EXPENSE" && expenseView === "TRANSACTIONS";
  const isIncomeOverview = kind === "INCOME" && incomeView === "OVERVIEW";
  const isIncomeTransactions =
    kind === "INCOME" && incomeView === "TRANSACTIONS";
  const postingBlockReason = !canPost
    ? "Posting requires accounting:create permission."
    : paymentOptions.length === 0
      ? "Business Bank or Cash on Hand is not configured in the Chart of Accounts."
      : availableCategoryOptions.length === 0
        ? `Add an ${kind.toLowerCase()} category before posting.`
        : undefined;

  if (!hasLoaded && loading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="mx-auto max-w-[1440px] space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-text-primary">
              Expense &amp; Income
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              {kind === "EXPENSE"
                ? "Review spending and posted expense activity."
                : "Review revenue, receipts, and outstanding income."}
            </p>
          </div>
          <div className="flex shrink-0 gap-2 self-start sm:self-auto">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void load()}
              disabled={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
            {canCreateInCurrentView && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={openNewTransaction}
                disabled={authLoading || saving}
                title={postingBlockReason}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Add {kind === "EXPENSE" ? "Expense" : "Income"}
              </Button>
            )}
          </div>
        </header>

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-xs text-text-primary">
            <div className="flex min-w-0 items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div>
                <p className="font-semibold">
                  Accounting data could not be loaded
                </p>
                <p className="mt-0.5 break-words text-text-secondary">
                  {loadError}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void load()}
              loading={loading}
            >
              Retry
            </Button>
          </div>
        )}

        {!loadError && accounts.length === 0 && (
          <div className="rounded-lg border border-warning/30 bg-warning/5 px-4 py-3 text-xs text-text-secondary">
            No active Chart of Accounts were returned. Configure ledger accounts
            before posting transactions.
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="inline-flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-md border border-border bg-surface-secondary p-1"
            role="tablist"
            aria-label="Income and expense"
          >
            {tabItems.map((tab) => (
              <button
                key={tab.id}
                id={`expense-income-tab-${tab.id.toLowerCase()}`}
                type="button"
                role="tab"
                aria-selected={kind === tab.id}
                aria-controls="expense-income-panel"
                onClick={() => {
                  const nextKind = tab.id as TransactionKind;
                  setKind(nextKind);
                  setCategoryFilter("");
                  setPaymentFilter("");
                  router.push(
                    nextKind === "INCOME"
                      ? "/income-management/overview"
                      : "/expense-management/overview",
                  );
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-[5px] px-3 py-2 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  kind === tab.id
                    ? "bg-surface text-text-primary shadow-subtle"
                    : "text-text-secondary hover:bg-surface/40 hover:text-text-primary"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span className="rounded-full bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-tertiary">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
          {postingBlockReason && (
            <p className="max-w-xl text-left text-[11px] text-text-tertiary sm:text-right">
              {postingBlockReason}
            </p>
          )}
        </div>

        <section
          id="expense-income-panel"
          role="tabpanel"
          aria-labelledby={`expense-income-tab-${kind.toLowerCase()}`}
          aria-label={kind === "EXPENSE" ? "Expenses" : "Income"}
          className="space-y-5"
        >
          {kind === "EXPENSE" && (
            <nav
              aria-label="Expense section"
              className="flex flex-wrap gap-1 border-b border-border"
            >
              {expenseNavigation.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectExpenseView(item.id, item.href)}
                  aria-current={expenseView === item.id ? "page" : undefined}
                  className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                    expenseView === item.id
                      ? "border-accent text-accent"
                      : "border-transparent text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          {kind === "INCOME" && (
            <nav
              aria-label="Income section"
              className="flex flex-wrap gap-1 border-b border-border"
            >
                {incomeNavigation.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectIncomeView(item.id, item.href)}
                    aria-current={incomeView === item.id ? "page" : undefined}
                    className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                      incomeView === item.id
                        ? "border-accent text-accent"
                        : "border-transparent text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
            </nav>
          )}

          {kind === "INCOME" && incomeView === "CATEGORIES" ? (
            <IncomeCategoriesView
              categories={
                incomeCategories.length > 0
                  ? incomeCategories
                  : accounts
                      .filter((a) => a.group === "INCOME")
                      .map((a) => ({
                        id: a.id,
                        code: a.code,
                        name: a.name,
                        description: a.description,
                        group: a.group,
                        isActive: true,
                        isSystem: false,
                        transactionCount: 0,
                      }))
              }
              canManage={canManageCategories}
              onRefresh={load}
            />
          ) : kind === "INCOME" && incomeView === "RECURRING" ? (
            <RecurringIncomeView
              records={recurringIncomes}
              categories={
                incomeCategories.length > 0
                  ? incomeCategories
                  : accounts
                      .filter((a) => a.group === "INCOME")
                      .map((a) => ({
                        id: a.id,
                        code: a.code,
                        name: a.name,
                        description: a.description,
                        group: a.group,
                        isActive: true,
                        isSystem: false,
                      }))
              }
              paymentOptions={paymentOptions}
              canCreate={canPost}
              canEdit={canManageCategories}
              onRefresh={load}
            />
          ) : kind === "EXPENSE" && expenseView === "CATEGORIES" ? (
            <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
                <div>
                  <h2 className="text-sm font-semibold text-text-primary">
                    Expense categories
                  </h2>
                  <p className="mt-0.5 text-[11px] text-text-tertiary">
                    Add and manage the categories used to record your expenses.
                  </p>
                </div>
                <Input
                  aria-label="Search expense categories"
                  placeholder="Search categories..."
                  value={categorySearch}
                  onChange={(event) => setCategorySearch(event.target.value)}
                  prefixIcon={<Search className="h-3.5 w-3.5" />}
                  className="max-w-xs"
                />
              </div>
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Account code</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {expenseCategories.length === 0 ? (
                    <TableEmptyState
                      message={
                        categorySearch.trim()
                          ? "No matching expense categories."
                          : "No custom expense categories yet. Add one to use it on the expense form."
                      }
                    />
                  ) : (
                    expenseCategories.map((category) => (
                      <TableRow key={category.account.id}>
                        <TableCell className="font-medium">
                          {category.account.name}
                        </TableCell>
                        <TableCell className="font-mono">
                          {category.account.code}
                        </TableCell>
                        <TableCell>
                          {category.account.description || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="success">Active</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </section>
          ) : kind === "EXPENSE" && expenseView === "RECURRING" ? (
            <div className="rounded-lg border border-warning/30 bg-warning/5 px-4 py-4">
              <h2 className="text-sm font-semibold text-text-primary">
                Recurring expenses are unavailable
              </h2>
              <p className="mt-1 text-xs text-text-secondary">
                The backend has no recurring-expense model or API for listing,
                creating, editing, pausing or resuming schedules. No schedules
                are simulated or stored in the browser.
              </p>
            </div>
          ) : (
            <>
              {(isIncomeOverview || isExpenseOverview) && (
                <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {kind === "EXPENSE" ? (
                    <>
                      <KpiCard
                        title="TOTAL EXPENSES"
                        value={formatINR(totalAmount)}
                        detail="All posted expense journal lines"
                        icon={ArrowDownRight}
                      />
                      <KpiCard
                        title="THIS MONTH'S EXPENSES"
                        value={formatINR(thisMonthAmount)}
                        detail="Posted expense entries this month"
                        icon={Wallet}
                        tone="positive"
                      />
                      <KpiCard
                        title="TODAY'S EXPENSES"
                        value={formatINR(todayAmount)}
                        detail="Posted expense entries today"
                        icon={Clock3}
                      />
                    </>
                  ) : (
                    <>
                      <KpiCard
                        title="TOTAL INCOME"
                        value={formatINR(totalAmount)}
                        detail="Posted income journal lines"
                        icon={ArrowUpRight}
                        tone="positive"
                      />
                      <KpiCard
                        title="RECEIVED AMOUNT"
                        value={formatINR(settledAmount)}
                        detail="Received through cash or bank"
                        icon={Wallet}
                      />
                      <KpiCard
                        title="OUTSTANDING AMOUNT"
                        value={formatINR(pendingAmount)}
                        tooltip="Posted income balances without a matching cash or bank debit."
                        detail="Unsettled posted balances"
                        icon={Clock3}
                      />
                    </>
                  )}
                </div>
              )}

              {(isIncomeOverview || isExpenseOverview) && (
                <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
                  <div className="h-full">
                    <TrendChart
                    title={
                      kind === "EXPENSE"
                        ? "Monthly expense trend"
                        : "Income trends"
                    }
                    data={monthlyTrend}
                    accentColor={kind === "EXPENSE" ? "danger" : "success"}
                    showComparison={false}
                    currentLabel="Posted"
                    previousLabel="Previous"
                    emptyMessage={`No posted ${kind.toLowerCase()} entries in the last six months.`}
                    formatCurrency={formatINR}
                    />
                  </div>
                  {kind === "EXPENSE" ? (
                    <div className="h-full">
                      <ExpenseCategoryBreakdown
                        title="Expenses by category"
                        categories={breakdown}
                        emptyMessage="No posted expenses to break down."
                        formatCurrency={formatINR}
                      />
                    </div>
                  ) : (
                    <div className="h-full">
                      <IncomeSourceBreakdown rows={incomeRows} />
                    </div>
                  )}
                </div>
              )}

              <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-subtle">
                <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-text-primary">
                      {isExpenseOverview
                        ? "Recent expense transactions"
                        : isIncomeOverview
                          ? "Recent income transactions"
                          : kind === "EXPENSE"
                            ? "Expense transactions"
                            : "Income transactions"}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-text-tertiary">
                      {isExpenseOverview
                        ? `${Math.min(5, expenseRows.length)} recent of ${expenseRows.length} posted expenses`
                        : isIncomeOverview
                          ? `${Math.min(5, incomeRows.length)} recent of ${incomeRows.length} posted income entries`
                          : `${filteredRows.length} posted ${kind.toLowerCase()} ${filteredRows.length === 1 ? "entry" : "entries"}`}
                    </p>
                  </div>
                  {isExpenseOverview ? (
                    <button
                      type="button"
                      onClick={() =>
                        selectExpenseView(
                          "TRANSACTIONS",
                          "/expense-management/transactions",
                        )
                      }
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      View all transactions
                    </button>
                  ) : isIncomeOverview ? (
                    <button
                      type="button"
                      onClick={() =>
                        selectIncomeView(
                          "TRANSACTIONS",
                          "/income-management/transactions",
                        )
                      }
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      View all transactions
                    </button>
                  ) : kind === "INCOME" ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={openNewTransaction}
                      disabled={authLoading || saving}
                      title={postingBlockReason}
                      icon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Add New Income
                    </Button>
                  ) : null}
                </div>

                {(isExpenseTransactions || isIncomeTransactions) && (
                  <div className="grid grid-cols-1 gap-2 border-b border-border bg-surface-secondary/30 p-3 sm:grid-cols-2 xl:grid-cols-6">
                    <Input
                      aria-label="Search transactions"
                      placeholder="Search title, ID, vendor, account..."
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      prefixIcon={<Search className="h-3.5 w-3.5" />}
                      className="xl:col-span-2"
                    />
                    <Select
                      aria-label="Filter by category"
                      value={categoryFilter}
                      onChange={(event) =>
                        setCategoryFilter(event.target.value)
                      }
                    >
                      <option value="">All categories</option>
                      {Array.from(
                        new Set(rows.flatMap((row) => row.categories)),
                      )
                        .sort()
                        .map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                    </Select>
                    <Select
                      aria-label="Filter by payment status"
                      value={paymentFilter}
                      onChange={(event) => setPaymentFilter(event.target.value)}
                    >
                      <option value="">All payment statuses</option>
                      <option value="PAID">
                        {kind === "EXPENSE" ? "Paid" : "Received"}
                      </option>
                      <option value="PARTIALLY_PAID">Partially settled</option>
                      <option value="PENDING">Pending</option>
                    </Select>
                    <Input
                      type="date"
                      aria-label="From date"
                      value={fromDate}
                      onChange={(event) => setFromDate(event.target.value)}
                    />
                    <Input
                      type="date"
                      aria-label="To date"
                      value={toDate}
                      min={fromDate || undefined}
                      onChange={(event) => setToDate(event.target.value)}
                    />
                  </div>
                )}

                {loading && hasLoaded ? (
                  <div className="space-y-2 p-4">
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                  </div>
                ) : (
                  <div className="w-full overflow-x-auto">
                    <Table
                      className={
                        kind === "EXPENSE"
                          ? "min-w-[1120px]"
                          : "min-w-[920px]"
                      }
                    >
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          {kind === "EXPENSE" ? "Expense Number" : "Income ID"}
                        </TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>
                          {kind === "EXPENSE" ? "Description" : "Income title"}
                        </TableHead>
                        <TableHead>
                          {kind === "EXPENSE"
                            ? "Category"
                            : "Category / source"}
                        </TableHead>
                        {kind === "EXPENSE" && (
                          <TableHead>Paid To / Vendor</TableHead>
                        )}
                        <TableHead>
                          {kind === "EXPENSE"
                            ? "Payment method / account"
                            : "Cash / bank account"}
                        </TableHead>
                        <TableHead>Payment status</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(isExpenseOverview
                        ? expenseRows.slice(0, 5)
                        : isIncomeOverview
                          ? incomeRows.slice(0, 5)
                          : visibleRows
                      ).length === 0 ? (
                        <TableEmptyState
                          message={
                            rows.length === 0
                              ? `No posted ${kind.toLowerCase()} transactions are available from the accounting API.`
                              : "No transactions match these filters."
                          }
                        />
                      ) : (
                        (isExpenseOverview
                          ? expenseRows.slice(0, 5)
                          : isIncomeOverview
                            ? incomeRows.slice(0, 5)
                            : visibleRows
                        ).map((row) => (
                          <TableRow key={`${row.kind}-${row.entry.id}`}>
                            <TableCell className="font-mono font-medium text-accent">
                              {row.entry.entryNumber}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(row.entry.date)}
                            </TableCell>
                            <TableCell className="max-w-[220px] truncate font-medium">
                              {transactionTitle(row.entry)}
                            </TableCell>
                            <TableCell className="max-w-[180px] truncate">
                              {row.categories.join(", ")}
                            </TableCell>
                            {kind === "EXPENSE" && (
                              <TableCell className="max-w-[180px] truncate">
                                {row.paidTo || "Not recorded"}
                              </TableCell>
                            )}
                            <TableCell className="max-w-[180px] truncate text-text-secondary">
                              {row.settlementAccounts.join(", ") ||
                                "Not recorded"}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  row.paymentStatus === "PAID"
                                    ? "success"
                                    : row.paymentStatus === "PARTIALLY_PAID"
                                      ? "warning"
                                      : "outline"
                                }
                              >
                                {paymentStatusLabel(row.paymentStatus, kind)}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right font-mono font-semibold">
                              {formatINR(row.amount)}
                            </TableCell>
                            <TableCell>
                              <Badge variant="success">Posted</Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setViewing(row)}
                                  icon={<Eye className="h-3.5 w-3.5" />}
                                >
                                  View
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                    </Table>
                  </div>
                )}

                {!isExpenseOverview && !isIncomeOverview && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-[11px] text-text-secondary">
                    <span>
                      Showing{" "}
                      {filteredRows.length === 0
                        ? 0
                        : (page - 1) * PAGE_SIZE + 1}
                      –{Math.min(page * PAGE_SIZE, filteredRows.length)} of{" "}
                      {filteredRows.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setPage((current) => Math.max(1, current - 1))
                        }
                        disabled={page <= 1}
                        aria-label="Previous page"
                        icon={<ChevronLeft className="h-3.5 w-3.5" />}
                      >
                        Previous
                      </Button>
                      <span className="tabular-nums">
                        Page {page} of {totalPages}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setPage((current) =>
                            Math.min(totalPages, current + 1),
                          )
                        }
                        disabled={page >= totalPages}
                        aria-label="Next page"
                        icon={<ChevronRight className="h-3.5 w-3.5" />}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </section>
      </div>

      <Modal
        isOpen={formOpen}
        onClose={() => {
          if (!saving) {
            setFormOpen(false);
          }
        }}
        title={kind === "EXPENSE" ? "Add Expense" : "Add New Income"}
        maxWidth="2xl"
      >
        <form
          onSubmit={submitTransaction}
          className="max-h-[calc(100vh-12rem)] space-y-4 overflow-y-auto"
        >
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <Input
              label={kind === "EXPENSE" ? "Expense name *" : "Income title *"}
              required
              maxLength={180}
              value={form.title}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
              placeholder={
                kind === "EXPENSE"
                  ? "e.g. Office rent"
                  : "e.g. Consulting service"
              }
            />
            {kind === "EXPENSE" && (
              <Input
                label="Paid To / Vendor *"
                required
                maxLength={180}
                value={form.paidTo}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    paidTo: event.target.value,
                  }))
                }
                placeholder="Who received this payment?"
              />
            )}
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  label={`${kind === "EXPENSE" ? "Expense" : "Income"} category *`}
                  required
                  value={form.categoryAccountId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      categoryAccountId: event.target.value,
                    }))
                  }
                >
                  <option value="" disabled>
                    Select a category
                  </option>
                  {categoryOptions.map((option) => (
                    <option key={option.account.id} value={option.account.id}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
              {kind === "EXPENSE" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => {
                    if (!canManageCategories) {
                      toast({
                        type: "error",
                        title: "Permission required",
                        message: "You need accounting:create permission to add an expense category.",
                      });
                      return;
                    }
                    setCategoryName("");
                    setCategoryDescription("");
                    setCategoryFormOpen(true);
                  }}
                  icon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add Category
                </Button>
              )}
              {kind === "INCOME" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => {
                    if (!canManageCategories) {
                      toast({
                        type: "error",
                        title: "Permission required",
                        message: "You need accounting:create permission to add an income category.",
                      });
                      return;
                    }
                    setCategoryName("");
                    setCategoryDescription("");
                    setCategoryFormOpen(true);
                  }}
                  icon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add Category
                </Button>
              )}
            </div>
            <Input
              label={`${kind === "EXPENSE" ? "Expense" : "Income"} date *`}
              type="date"
              required
              value={form.date}
              onChange={(event) =>
                setForm((current) => ({ ...current, date: event.target.value }))
              }
            />
            <Input
              label="Amount (₹) *"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={form.amount}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  amount: event.target.value,
                }))
              }
              placeholder="0.00"
            />
            <Select
              label={kind === "EXPENSE" ? "Payment method *" : "Received via *"}
              required
              value={form.paymentMode}
              onChange={(event) => {
                const paymentOption = paymentOptions.find(
                  (option) => option.id === event.target.value,
                );
                setForm((current) => ({
                  ...current,
                  paymentMode: paymentOption?.id || "",
                  paymentAccountId: paymentOption?.account.id || "",
                }));
              }}
            >
              <option value="" disabled>
                Select a payment method
              </option>
              {PAYMENT_METHODS.map((method) => (
                <option key={method.id} value={method.id}>
                  {method.label}
                </option>
              ))}
            </Select>
            <Input
              label="Payment reference"
              maxLength={100}
              value={form.reference}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  reference: event.target.value,
                }))
              }
              placeholder="Optional"
            />
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-text-secondary">
              Description
            </span>
            <textarea
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              rows={3}
              maxLength={1000}
              className="w-full rounded-sm border border-border bg-surface px-2.5 py-2 text-xs text-text-primary placeholder:text-text-tertiary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/35"
              placeholder="Optional transaction details"
            />
          </label>

          {(availableCategoryOptions.length === 0 ||
            paymentOptions.length === 0) && (
            <p className="text-xs text-warning">
              {availableCategoryOptions.length === 0 &&
              paymentOptions.length === 0
                ? "Add an expense category and bank or cash account to continue."
                : availableCategoryOptions.length === 0
                  ? "Add an expense category to continue."
                  : "Add a bank or cash account to continue."}
            </p>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-xs text-danger"
            >
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={submitDisabled}>
              {kind === "EXPENSE" ? "Save Expense" : "Post Income"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={categoryFormOpen}
        onClose={() => {
          if (!categorySaving) setCategoryFormOpen(false);
        }}
        title={kind === "EXPENSE" ? "Add expense category" : "Add income category"}
        description={
          kind === "EXPENSE"
            ? "Create a category for organizing your business expenses."
            : "Create a category for classifying your business income."
        }
        maxWidth="md"
      >
        <form
          onSubmit={
            kind === "EXPENSE" ? createExpenseCategory : createIncomeCategory
          }
          className="space-y-4"
        >
          <Input
            label="Category name *"
            required
            maxLength={100}
            autoFocus
            value={categoryName}
            onChange={(event) => setCategoryName(event.target.value)}
            placeholder="e.g. Internet, Rent, or Staff Meals"
          />
          <Input
            label="Description"
            maxLength={250}
            value={categoryDescription}
            onChange={(event) => setCategoryDescription(event.target.value)}
            placeholder="Optional details about this category"
          />
          <p className="text-xs text-text-secondary">
            This category will be available on the {kind.toLowerCase()} form
            and added to your {kind.toLowerCase()} accounts.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={categorySaving}
              onClick={() => setCategoryFormOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={categorySaving}
              disabled={!categoryName.trim()}
            >
              Add Category
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={
          viewing
            ? `${viewing.entry.entryNumber} — Transaction details`
            : "Transaction details"
        }
        description="Posted accounting entries are read-only."
        maxWidth="xl"
      >
        {viewing && <TransactionDetails transaction={viewing} />}
      </Modal>
    </div>
  );
}

function TransactionDetails({ transaction }: { transaction: TransactionRow }) {
  const totalDebit = transaction.entry.lines.reduce(
    (total, line) => total + amountOf(line.debit),
    0,
  );
  const totalCredit = transaction.entry.lines.reduce(
    (total, line) => total + amountOf(line.credit),
    0,
  );
  const isBalanced = Math.abs(totalDebit - totalCredit) <= 0.01;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
        <div>
          <p className="text-text-tertiary">Title</p>
          <p className="mt-1 font-medium text-text-primary">
            {transactionTitle(transaction.entry)}
          </p>
        </div>
        {transaction.kind === "EXPENSE" && (
          <div>
            <p className="text-text-tertiary">Paid To / Vendor</p>
            <p className="mt-1 font-medium text-text-primary">
              {transaction.paidTo || "Not recorded"}
            </p>
          </div>
        )}
        <div>
          <p className="text-text-tertiary">Date</p>
          <p className="mt-1 font-medium text-text-primary">
            {formatDate(transaction.entry.date)}
          </p>
        </div>
        <div>
          <p className="text-text-tertiary">Category / source</p>
          <p className="mt-1 font-medium text-text-primary">
            {transaction.categories.join(", ")}
          </p>
        </div>
        <div>
          <p className="text-text-tertiary">Reference</p>
          <p className="mt-1 font-medium text-text-primary">
            {transaction.entry.reference || "—"}
          </p>
        </div>
        {transactionDescription(transaction.entry) && (
          <div className="sm:col-span-2">
            <p className="text-text-tertiary">Description</p>
            <p className="mt-1 whitespace-pre-wrap font-medium text-text-primary">
              {transactionDescription(transaction.entry)}
            </p>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[440px] text-left text-xs">
          <thead className="bg-surface-secondary text-[10px] uppercase tracking-wide text-text-secondary">
            <tr>
              <th className="px-3 py-2">Account</th>
              <th className="px-3 py-2 text-right">Debit</th>
              <th className="px-3 py-2 text-right">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {transaction.entry.lines.map((line) => (
              <tr key={line.id}>
                <td className="px-3 py-2 text-text-primary">
                  <span className="font-mono text-text-tertiary">
                    {line.account.code}
                  </span>
                  {" — "}
                  {line.account.name}
                </td>
                <td className="px-3 py-2 text-right font-mono">
                  {formatINR(amountOf(line.debit))}
                </td>
                <td className="px-3 py-2 text-right font-mono">
                  {formatINR(amountOf(line.credit))}
                </td>
              </tr>
            ))}
            <tr className="bg-surface-secondary/50 font-semibold">
              <td className="px-3 py-2">Total</td>
              <td className="px-3 py-2 text-right font-mono">
                {formatINR(totalDebit)}
              </td>
              <td className="px-3 py-2 text-right font-mono">
                {formatINR(totalCredit)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Badge variant={isBalanced ? "success" : "danger"}>
          {isBalanced ? "Balanced journal" : "Balance discrepancy"}
        </Badge>
        <Badge variant="success">Posted — read only</Badge>
      </div>
    </div>
  );
}
