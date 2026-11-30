# Reports Module

A unified, extensible business reporting module covering **Sales**, **Purchase**, **Financial**, **Inventory**, and **Other** (GST, Cashier, Shift) reports.

## Architecture & Folder Structure

```text
frontend/src/
├── app/reports/
│   ├── page.tsx                  # Reports Home (search, recently viewed, 5 grouped sections, review summary)
│   └── [reportId]/page.tsx       # Dynamic report screen powered by ReportLayout + ReportsService
├── services/reports/
│   ├── types.ts                  # Report, filter, chart, column, and shared dataset types
│   ├── date-utils.ts             # Date range presets (Today..This FY), period formatting, ageing buckets
│   ├── report-registry.ts        # Central registry of all 30 reports, descriptions, and review decisions
│   ├── mock-dataset.ts           # Cohesive 6-month dataset across 3 branches + live POS localStorage merge
│   └── reports.service.ts        # Single calculation & aggregation layer (zero duplicate math)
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

All calculations live in [reports.service.ts](file:///e:/Projects/Nirvagam/frontend/src/services/reports/reports.service.ts) and read from `getSharedDataset()` in [mock-dataset.ts](file:///e:/Projects/Nirvagam/frontend/src/services/reports/mock-dataset.ts):

- **Shared Helpers**: `summarizeSaleBill()` and `summarizePurchaseBill()` compute gross, discount, tax, net, paid, and balance consistently across Sales, Purchase, Tax, Cashier, and Ageing reports.
- **Accounting Consistency**: `getTrialBalance()`, `getProfitAndLoss()`, `getBalanceSheet()`, `getCashFlow()`, `getGeneralLedger()`, `getCashBook()`, and `getBankBook()` all derive from the same `journalEntries` and `accounts` chart.
- **Ageing Engine**: `getAgingBucket()` in [date-utils.ts](file:///e:/Projects/Nirvagam/frontend/src/services/reports/date-utils.ts) powers `Outstanding Purchases`, `Accounts Payable`, and `Accounts Receivable`.
- **Live POS Integration**: `getSharedDataset()` automatically merges any newly completed POS bills or returns stored in `nirvagam_pos_bills_v2` (`localStorage`) so POS activity reflects immediately in Reports.

## How to Add a New Report

1. Add the report definition to `REPORT_REGISTRY` in [report-registry.ts](file:///e:/Projects/Nirvagam/frontend/src/services/reports/report-registry.ts).
2. Implement the aggregation method in [reports.service.ts](file:///e:/Projects/Nirvagam/frontend/src/services/reports/reports.service.ts) returning a `ReportResult`, and add its `case` to `ReportsService.runReport()`.
3. (Optional) If the report needs a custom filter control, add it in [FilterBar.tsx](file:///e:/Projects/Nirvagam/frontend/src/components/reports/FilterBar.tsx).

## Connecting the Real Backend

Replace `getSharedDataset()` (or individual methods in `ReportsService`) with `apiFetch('/reports/...')` / `apiFetch('/accounting/...')` calls matching the `ReportResult` shape. Because all UI components only consume `ReportResult`, zero UI changes are required.
