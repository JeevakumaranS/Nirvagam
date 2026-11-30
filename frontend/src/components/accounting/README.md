# Accounting Module (Double-Entry Engine, Expenses & Income)

## Architecture

1. **Domain Models (`frontend/src/services/accounting/types.ts`)**
   - `AccountGroup`, `Account`, `JournalLine`, `Voucher`, `AccountingPeriod`, `FinancialYear`, `Department`, `ExpenseCategory`, `ExpenseIncomeRecord`, `RecurringRule`, `ApprovalRule`, `BankStatementLine`, `OpenBillRecord`, `AccountingSettings`.
2. **Pure Double-Entry Posting Engine (`frontend/src/services/accounting/posting-engine.ts`)**
   - Enforces balanced `Total Debit === Total Credit` (reports exact difference when unbalanced).
   - Enforces single-sided positive lines (never both Dr and Cr on one line).
   - Enforces active accounts, mandatory date/branch/FY, and locked period/closed FY blocks.
   - Provides configurable automatic posting templates for Sales (Cash/Credit/GST/Split POS + Perpetual/Periodic COGS), Sales Returns, Purchases (ITC Eligible / Blocked Credit / Reverse Charge), Expenses, and Income.
3. **Service Layer (`frontend/src/services/accounting/accounting.service.ts`)**
   - Central `accountingService` is the single entry point for posting vouchers, managing COA, running Trial Balance / P&L / Balance Sheet / Cash Flow / Ledgers, AR/AP ageing settlements, Bank Reconciliation, Expenses & Income approvals, Recurring rules, and Reconciliation Health tie-outs.
   - Uses `localStorage` (`nirvagam_accounting_state_v1`) in the browser and an in-memory fallback in Node/Jest, so all methods can be swapped cleanly to REST/GraphQL API calls.
4. **UI Components & Views (`frontend/src/components/accounting/`)**
   - Reuses `@/components/reports/AgeingTable` for AR/AP ageing.
   - Implements all 20 Accounting sub-menu views plus FY/Period Locking, Reconciliation Health, and Accounting Settings in `frontend/src/app/accounting/page.tsx`.
