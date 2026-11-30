# Reports Module

A unified, extensible business reporting module covering **Sales**, **Purchase**, **Financial**, **Inventory**, and **Other** (GST, Cashier, Shift) reports.

## Architecture & Folder Structure

```text
frontend/src/
├── app/reports/
│   ├── page.tsx                  # Reports Home (search, recently viewed, grouped sections)
│   └── [reportId]/page.tsx       # Dynamic report screen loads tenant data + ReportsService
├── services/reports/
│   ├── types.ts                  # Report, filter, chart, column, and shared dataset types
│   ├── date-utils.ts             # Date range presets (Today..This FY), period formatting, ageing buckets
│   ├── report-registry.ts        # Central report registry, descriptions, and review decisions
│   ├── live-dataset.ts           # Tenant-scoped report data fetched from the backend
│   └── reports.service.ts        # Shared calculation & aggregation layer
└── components/reports/
    ├── ReportLayout.tsx          # Standard report template (breadcrumbs, filters, cards, chart, table, export/print)
    ├── FilterBar.tsx             # Responsive filter bar (collapses to drawer on mobile)
    ├── DateRangePicker.tsx       # Date presets + custom range picker
    ├── SummaryCards.tsx          # Top KPI summary cards
    ├── ChartWidget.tsx           # Bar, Line, and Pie/Donut SVG/CSS charts
    ├── AgeingTable.tsx           # 0–30, 31–60, 61–90, 90+ day ageing summary
    ├── ReportTable.tsx           # Sortable, searchable, paginated table with totals & source click-through
    ├── ExportMenu.tsx            # CSV, Excel (.xls), and PDF (Print) export
    └── SourceDocumentModal.tsx   # Click-through viewer for invoices, purchase bills, returns, and vouchers
```

## How Reports Are Calculated

All calculations live in [reports.service.ts](../../services/reports/reports.service.ts) and read from the tenant-scoped snapshot fetched from `GET /reports/dataset`. The backend maps report data from branches, catalog, invoices, payments, stock balances/movements, expenses, and accounting tables.

- **Shared Helpers**: `summarizeSaleBill()` and `summarizePurchaseBill()` compute gross, discount, tax, net, paid, and balance consistently across Sales, Purchase, Tax, Cashier, and Ageing reports.
- **Accounting Consistency**: `getTrialBalance()`, `getProfitAndLoss()`, `getBalanceSheet()`, `getCashFlow()`, `getGeneralLedger()`, `getCashBook()`, and `getBankBook()` all derive from the same `journalEntries` and `accounts` chart.
- **Ageing Engine**: `getAgingBucket()` in [date-utils.ts](../../services/reports/date-utils.ts) powers `Outstanding Purchases`, `Accounts Payable`, and `Accounts Receivable`.
- Cashier attribution, shift sessions, and batch expiry dates are not stored in the current database schema. Those views no longer display generated sample data.

## How to Add a New Report

1. Add the report definition to `REPORT_REGISTRY` in [report-registry.ts](../../services/reports/report-registry.ts).
2. Implement the aggregation method in [reports.service.ts](../../services/reports/reports.service.ts) returning a `ReportResult`, and add its `case` to `ReportsService.runReport()`.
3. (Optional) If the report needs a custom filter control, add it in [FilterBar.tsx](file:///e:/Projects/Nirvagam/frontend/src/components/reports/FilterBar.tsx).

`GET /reports/dataset` requires report-view permission and scopes transactional data to the authenticated business and branch. Extend its table projections when the schema gains additional report sources such as POS shifts or expiry batches.
