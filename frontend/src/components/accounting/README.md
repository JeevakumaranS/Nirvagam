# Accounting Module (Double-Entry Engine, Expenses & Income)

## Architecture

1. **Domain Models (`frontend/src/services/accounting/types.ts`)**
   - `AccountGroup`, `Account`, `JournalLine`, `Voucher`, `AccountingPeriod`, `FinancialYear`, `Department`, `ExpenseCategory`, `ExpenseIncomeRecord`, `RecurringRule`, `ApprovalRule`, `BankStatementLine`, `OpenBillRecord`, `AccountingSettings`.
2. **Pure Double-Entry Posting Engine (`frontend/src/services/accounting/posting-engine.ts`)**
   - Enforces balanced `Total Debit === Total Credit` (reports exact difference when unbalanced).
   - Enforces single-sided positive lines (never both Dr and Cr on one line).
   - Enforces active accounts, mandatory date/branch/FY, and locked period/closed FY blocks.
   - Provides configurable automatic posting templates for Sales (Cash/Credit/GST/Split POS + Perpetual/Periodic COGS), Sales Returns, Purchases (ITC Eligible / Blocked Credit / Reverse Charge), Expenses, and Income.
3. **Service Layer (`frontend/src/services/accounting/accounting.service.ts`, `accounting-api.ts`)**
   - The Double-Entry Ledger reads its chart of accounts and posted journals from the tenant-scoped backend API; the backend accounting service is authoritative for balance validation, posting, period locks, idempotency, reversals, and reports.
   - The local service remains as a compatibility layer for legacy accounting views that have not yet moved to their backend endpoints. It starts empty and contains no seeded ledger/sample records.
   - POS durable checkout is not yet available in the backend; POS browser bills are not treated as accounting data. A future POS adapter must call the Sales API so invoice, stock and journal posting remain one transaction.
4. **UI Components & Views (`frontend/src/components/accounting/`)**
   - Reuses `@/components/reports/AgeingTable` for AR/AP ageing.
   - Implements all 21 Accounting sub-menu views, including FY/Period Locking, Reconciliation Health, and Accounting Settings in `frontend/src/app/accounting/page.tsx`.
