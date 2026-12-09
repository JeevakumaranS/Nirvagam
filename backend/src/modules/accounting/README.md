# Accounting Financial Year Integration

The Accounting module now resolves a Financial Year from each accounting date, stores the resolved FY on Accounting-created journals and opening-balance batches, blocks posting into locked periods or closed financial years, and supports FY-aware ledgers and financial statements.

## Preserved integration dependency

Sales and Purchases were intentionally not modified. Some existing workflows in those modules create `journal_entries` directly, while other workflows delegate to Accounting's `createBalancedJournal` primitive. Direct creation paths may therefore leave `financial_year_id` null and may bypass Accounting's FY/period validation and closed-period protection:

- `backend/src/modules/sales/sales.service.ts`
- `backend/src/modules/purchases/services/purchase-core.service.ts`

This is an explicit remaining limitation of the approved Accounting-only scope. The database migration keeps the FY relation nullable for backward compatibility, and the Accounting reports continue to include legacy journals by date. No claim is made that all Sales/Purchases-originated journals are FY-associated or protected by Accounting period locks until those modules are approved for integration changes.
