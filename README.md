# NIRVAGAM: Universal Business Billing & Management SaaS

**Brand:** NIRVAGAM  
**Developed by:** DUROZEN TECHNOLOGIES PRIVATE LIMITED  
**CIN:** U62090TZ2026PTC038755  
**Target Market:** India MSMEs, Retail & Multi-Branch Enterprises  

Nirvagam is a multi-tenant, schema-per-tenant ERP, GST billing, inventory, POS, and double-entry accounting platform built for Indian MSMEs and multi-branch businesses. It isolates each tenant's operational data in its own PostgreSQL schema while managing platform registry, plans, and subscriptions in a shared `platform` schema.

---

## Features

- **Schema-per-Tenant & Branch Isolation**: Isolated PostgreSQL schema (`t_<hash>`) per business plus server-side branch scoping (`isHeadOffice` vs branch-locked users).
- **Sales, Billing & POS**: Tax invoices, quotations, proforma invoices, sales orders, delivery challans, credit/debit notes, GST inclusive/exclusive pricing, mock E-Way bill generation, and barcode-ready POS checkout.
- **Purchases & GRN**: Purchase requests, purchase orders, Goods Receipt Notes (GRN), direct/PO-linked purchase bills, debit/credit notes, supplier payments, and Input Tax Credit (ITC) tracking.
- **Inventory & Stock**: Multi-variant products, HSN codes, UOM units, opening stock, stock adjustments, Head Office inter-branch stock transfers, and low-stock alerts.
- **Double-Entry Accounting**: Per-branch Chart of Accounts, balanced Journal Entries ($\sum\text{Dr}=\sum\text{Cr}$), General Ledger, Trial Balance, Profit & Loss, Balance Sheet, Cash/Bank Book, Bank Reconciliation, and Opening Balances.
- **GST Compliance & Reports**: GSTR-1, GSTR-3B, Stock Summary, and Excel import/export jobs.
- **RBAC & Schema Customization**: Tenant-local roles/permissions and metadata-driven custom entities/fields (`schema_change_log`).

### Navigation & Sidebar Modules

| Group | Module Name | Route | Key Features |
|:---|:---|:---|:---|
| **Commercial** | **Dashboard** | `/dashboard` | Executive KPIs, MTD sales, receivables, cash/bank balance |
| **Commercial** | **Sales & Billing** | `/sales` | Sales document types, GST inclusive/exclusive pricing, payment tracking, returns, audited cancellations |
| **Commercial** | **POS Checkout** | `/pos` | Barcode scanning, instant cart, Cash/Card/UPI tenders, thermal slip |
| **Commercial** | **Purchases & GRN** | `/purchases` | Vendor bills, stock intake, Input Tax Credit (ITC) tracking |
| **Operations** | **Inventory & Stock** | `/inventory` | Stock balances, HSN codes, UOM units, low-stock reorder alerts |
| **Operations** | **Customers & Vendors** | `/partners` | Buyer directory (Debtors), Supplier directory (Creditors), credit limits |
| **Operations** | **Double-Entry Ledger** | `/accounting` | Chart of Accounts, balanced Journal Vouchers ($\sum\text{Dr}=\sum\text{Cr}$), Trial Balance |
| **Operations** | **Reports & Analytics** | `/reports` | Profit & Loss Statement, GSTR-1 & GSTR-3B tax data breakdown |
| **Organization** | **Business Profile** | `/settings/business` | Legal name, PAN, CIN, GSTINs, branch outlets, active FY |
| **Organization** | **Team Members** | `/team/users` | Staff directory, role permissions, branch assignments, onboarding |
| **Organization** | **Roles & Access** | `/settings/roles` | Granular permission matrix inspection (view, create, edit, delete, etc.) |

### Roles & RBAC

Roles, permissions, and user accounts are stored in each tenant's own schema. Changes to one tenant's roles do not affect any other tenant. The permission catalog includes `view`, `create`, `edit`, `delete`, `approve`, `cancel`, `export`, `print`, and `access_reports` actions, plus module feature permissions (such as `sales_invoice:manual_number` for manual invoice numbering).

---

## Project Structure

```text
Nirvagam/
├── backend/                          # NestJS 10 REST API, accounting engine & CLIs
│   ├── migrations/platform/          # Legacy ordered SQL migrations for platform schema
│   ├── prisma/
│   │   ├── common/                   # Common DB Prisma schema & migrations (platform schema)
│   │   └── tenant/                   # Per-tenant Prisma schema & baseline migration
│   ├── scripts/                      # Node ops scripts (baseline, drift check, migrate-all)
│   └── src/
│       ├── account-creation/         # Platform super-admin CLI (create-super-admin.ts)
│       ├── cli/                      # Tenant & inventory CLIs (tenant-cli.ts, inventory-seed.ts)
│       ├── common/                   # Guards, filters, branch-scope & shared utilities
│       ├── customization/            # Metadata-driven custom entities/fields & schema_change_log
│       ├── modules/                  # Domain modules (auth, sales, purchases, products, accounting, etc.)
│       ├── prisma/                   # PrismaService (tenant LRU) & CommonPrismaService (platform)
│       └── tenancy/                  # Tenant provisioning, migration, DB pool, and test guards
├── frontend/                         # Next.js 14 App Router UI (Tailwind CSS)
│   ├── src/app/                      # App Router pages (/dashboard, /sales, /pos, /purchases, etc.)
│   ├── src/components/               # Reusable UI & domain components
│   └── tests/                        # Playwright UI layout/scroll specs
├── packages/
│   └── shared/                       # @nirvagam/shared: TypeScript enums, DTOs, GST helpers
├── docs/
│   ├── adr/                          # Architecture Decision Records (multi-tenancy, customization)
│   └── runbooks/                     # Operational runbooks
├── e2e/                              # Root Playwright end-to-end specs
├── scripts/                          # Dev runner helper (start-backend-dev.js)
├── .env.example                      # Sample environment variables
└── package.json                      # Root npm workspaces & scripts
```

---

## Prerequisites

- **Node.js**: v20+ (`@types/node` `^20.12.12`)
- **npm**: v9+ (uses npm workspaces with hoisted root `node_modules/`)
- **PostgreSQL**: 16+ (tested with PostgreSQL 16 / 18)
- **Environment variables** (see [`.env.example`](.env.example) and [`backend/.env.test`](backend/.env.test)):
  - `DATABASE_URL` — PostgreSQL connection string (e.g. `postgresql://postgres:user@localhost:5432/nirvagam_db?schema=public`)
  - `DIRECT_DATABASE_URL` — Direct PostgreSQL URL without PgBouncer (used by Prisma CLI migrations; falls back to `DATABASE_URL`)
  - `PORT` — Backend HTTP port (default `4000`)
  - `NODE_ENV` — `development` | `test` | `production`
  - `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` — Auth token signing config
  - `NEXT_PUBLIC_API_URL` — Frontend API base URL (default `http://localhost:4000/api/v1`)
  - Optional pooling/cache tuning: `TENANT_CONNECTION_LIMIT` (default `3`), `TENANT_CLIENT_CACHE_MAX` (default `50`), `USE_PGBOUNCER` (`true` to append `pgbouncer=true`)

---

## Installation and Setup

```bash
# 1. Install workspace dependencies (hoisted to root node_modules)
npm install

# 2. Copy environment configuration and update credentials
cp .env.example .env
cp .env.example backend/.env

# 3. Build shared workspace package
npm run build:shared

# 4. Generate Prisma clients for both schemas
npx --prefix backend prisma generate --schema=backend/prisma/common/schema.prisma
npx --prefix backend prisma generate --schema=backend/prisma/tenant/schema.prisma

# 5. Apply common (platform) database migrations
npx --prefix backend prisma migrate deploy --schema=backend/prisma/common/schema.prisma

# 6. Create a platform super-admin account
npm run super-admin:create -- --email=admin@example.com --first-name=Platform --last-name=Admin

# 7. Start backend (http://localhost:4000, Swagger at /api/docs) and frontend (http://localhost:3000)
npm run dev
```

---

## Schemas

> **Note on schema count:** In PostgreSQL at runtime, `nirvagam_db` contains `platform`, `public`, and one `t_<hash>` schema per provisioned tenant. In the repository, the database structure is defined by **2 Prisma schemas** (plus their Prisma migrations and legacy `backend/migrations/platform/*.sql` scripts).

| Schema / Path | Purpose | Key Models / Relationships |
|---|---|---|
| [`backend/prisma/common/schema.prisma`](backend/prisma/common/schema.prisma) | Shared `platform` schema (`@prisma/common-client`, `CommonPrismaService`) | `tenants` (slug, `schema_name`, status, `plan_id`), `plans`, `plan_limits`, `subscriptions`, `platform_users`, `platform_roles`, `platform_audit_log`, `business_profiles`, `business_branches`, `business_registration_logs` |
| [`backend/prisma/tenant/schema.prisma`](backend/prisma/tenant/schema.prisma) | Per-tenant isolated schema (`@prisma/tenant-client`, `PrismaService`) | 79 models across 9 sections: Organization (`Business`, `Branch`), Identity/RBAC (`User`, `Role`, `Permission`, `UserBranchAssignment`), Inventory (`Product`, `ProductVariant`, `StockBalance`, `StockMovement`, `Unit`, `TaxRate`), Partners (`Customer`, `Supplier`), Accounting (`ChartOfAccount`, `JournalEntry`, `JournalLine`, `FiscalPeriod`, `FinancialYear`, `BankStatement`, `OpeningBalanceBatch`), Sales (`SalesInvoice`, `SalesInvoiceItem`, `EWayBill`, `Payment`), Purchases (`PurchaseRequest`, `PurchaseOrder`, `Grn`, `PurchaseInvoice`, `PurchaseReturn`, `PurchasePayment`), Customization (`CustomEntity`, `CustomEntityRelation`, `CustomField`, `SchemaChangeLog`), and `AuditLog` / `ImportExportJob` |
| [`backend/prisma/common/migrations/0001_init_platform`](backend/prisma/common/migrations/0001_init_platform/migration.sql) | Baseline migration for `platform` schema | Creates all `platform` tables, enums, indexes, and FKs |
| [`backend/prisma/tenant/migrations/0001_init_from_pothys`](backend/prisma/tenant/migrations/0001_init_from_pothys/migration.sql) | Baseline migration for every new tenant schema | Creates all 79 tenant tables plus partial unique indexes (`branches_one_head_office_per_business`, `product_variants_branch_id_barcode_key`), expression GIN index (`product_variants_attribute_search_idx`), and 5 `CHECK` constraints |

**How they fit together:** Every request resolves the tenant from `platform.tenants` (`id`, editable `display_name`, immutable `schema_name` with a `UNIQUE` constraint), acquires a schema-scoped `@prisma/tenant-client` (`?schema=<schema_name>`) from `PrismaService` (bounded LRU cache), and executes queries isolated to that tenant's schema. `Business`, `User`, and `AuditLog` store `tenantId` as a plain UUID without cross-schema foreign keys.

### Tenant Schema Naming & Registry

- **Format:** `t_<business_name_slug>_<4-char-hex-suffix>` (e.g. `t_acme_traders_x7k2`), generated by [`buildSchemaName`](backend/src/tenancy/tenant-schema-name.util.ts).
- **Rules:** NFKD accent normalization, lowercase, non-`[a-z0-9]` runs collapsed to `_`, trimmed, slug truncated to 40 chars (falls back to `tenant` if empty/non-Latin), validated against `^t_[a-z0-9_]{6,60}$` (PostgreSQL 63-char limit).
- **Immutability:** `schema_name` in `platform.tenants` is immutable after creation; renaming `display_name` never renames the PostgreSQL schema.
- **Migrating legacy random schemas (`t_<hex>`):**
  ```bash
  # Preview old -> new schema mapping without modifying the database
  node backend/scripts/rename-tenant-schemas.js --dry-run

  # Apply renames in a per-tenant transaction (ALTER SCHEMA + UPDATE platform.tenants)
  node backend/scripts/rename-tenant-schemas.js --apply
  ```

---

## CLI

### a. Overview

Nirvagam provides three TypeScript CLIs under `backend/src/` (invoked via root or backend npm scripts) plus Node operational scripts under `backend/scripts/`:

| Command / Script | Entry Point | Purpose |
|---|---|---|
| `npm run tenant:provision` | `backend/src/cli/tenant-cli.ts` (`provision`) | Provision a new tenant schema, apply `0001_init_from_pothys`, seed defaults, and register in `platform.tenants` |
| `npm run tenant:migrate` | `backend/src/cli/tenant-cli.ts` (`migrate`) | Run pending tenant Prisma migrations across one or all tenants |
| `npm run super-admin:create` | `backend/src/account-creation/create-super-admin.ts` | Create or promote a platform super-admin in `platform.platform_users` |
| `npm run inventory:seed --workspace=@nirvagam/backend` | `backend/src/cli/inventory-seed.ts` | Seed 3 development textile products into an existing tenant business |
| `node backend/scripts/baseline-existing-tenants.js` | `backend/scripts/baseline-existing-tenants.js` | Dry-run (default) or `--apply` baseline `prisma migrate resolve` for common & existing tenants |
| `node backend/scripts/check-tenant-drift.js` | `backend/scripts/check-tenant-drift.js` | Report schema drift (`missingObjects`, `knownLegacyExtras`, `unknownExtras`) across tenants |
| `node backend/scripts/migrate-all-tenants.js` | `backend/scripts/migrate-all-tenants.js` | Run `prisma migrate deploy` across active tenants |
| `node backend/scripts/rename-tenant-schemas.js` | `backend/scripts/rename-tenant-schemas.js` | Rename legacy `t_<hex>` schemas to `t_<slug>_<suffix>` (`--dry-run` / `--apply`) |

### b. How the CLI Was Created

- **Argument parsing:** Pure Node.js `process.argv.slice(2)` helpers (`requiredOption` / `getOption`) with `readline` for interactive masked password prompts—no external CLI framework (`commander`/`yargs`) is used.
- **NestJS integration:** `tenant-cli.ts` and `create-super-admin.ts` boot a headless NestJS application context via `NestFactory.createApplicationContext(AppModule)` so they reuse `TenantProvisioningService`, `TenantMigrationService`, and `TenantDatabaseService`.
- **Exposure:** Scripts are wired in [`backend/package.json`](backend/package.json) using `ts-node` and re-exported in root [`package.json`](package.json) (no `bin` field is configured).

#### Adding a New Command to `tenant-cli.ts`

1. Add a new `else if (command === '<your-command>')` branch in [`backend/src/cli/tenant-cli.ts`](backend/src/cli/tenant-cli.ts).
2. Resolve any NestJS service you need with `app.get(YourService)` and parse flags using `requiredOption(args, 'flag')` or `args.includes('--flag')`.
3. Update the `Usage:` help string in the `else` branch of `tenant-cli.ts`.
4. (Optional) Add a forwarding script in [`backend/package.json`](backend/package.json) and root [`package.json`](package.json).

### c. Installation and Linking

No separate global installation (`npm link`) is required. After running `npm install` at the repository root:

```bash
# Run from repo root via npm workspaces:
npm run tenant:migrate -- --dry-run

# Or run directly from backend/ with ts-node:
npx --prefix backend ts-node backend/src/cli/tenant-cli.ts migrate --dry-run
```

### d. Usage

#### 1. `tenant:provision`

Creates an isolated tenant schema, runs `prisma migrate deploy`, seeds roles/permissions/COA/FY/periods/tax rates/units/series, and registers the tenant in `platform.tenants`.

- **Syntax:**
  ```bash
  TENANT_OWNER_PASSWORD=<password> npm run tenant:provision -- \
    --slug=<slug> --name=<name> --email=<email> \
    --first-name=<first> --last-name=<last> \
    --address-line1=<addr> --city=<city> --state=<state> --state-code=<code> --pincode=<pin>
  ```
- **Required flags:** `--slug`, `--name`, `--email`, `--first-name`, `--last-name`, `--address-line1`, `--city`, `--state`, `--state-code`, `--pincode`, plus env var `TENANT_OWNER_PASSWORD`.
- **Example:**
  ```bash
  TENANT_OWNER_PASSWORD="TempPassword@123" npm run tenant:provision -- \
    --slug=acme-retail --name="Acme Retail" --email=owner@acme.example.com \
    --first-name=Ravi --last-name=Kumar \
    --address-line1="12 Anna Salai" --city=Chennai --state="Tamil Nadu" --state-code=33 --pincode=600002
  ```
  Sample output:
  ```text
  🚀 Provisioning Tenant: [slug=acme-retail, name=Acme Retail, email=owner@acme.example.com]

  ✅ Provisioning Complete!
  {
    "tenantId": "...",
    "slug": "acme-retail",
    "schemaName": "t_...",
    "status": "active"
  }
  ```

#### 2. `tenant:migrate`

Applies pending migrations from `backend/prisma/tenant/migrations/` across registered tenants.

- **Syntax:**
  ```bash
  npm run tenant:migrate -- [--tenant=<id|slug>] [--concurrency=N] [--dry-run]
  ```
- **Flags:**
  - `--tenant=<id|slug>` (optional): Target a single tenant instead of all active tenants.
  - `--concurrency=N` (default `5`): Max parallel tenant migrations.
  - `--dry-run` (default `false`): Report pending migrations without applying them.
- **Example:**
  ```bash
  npm run tenant:migrate -- --dry-run --concurrency=3
  ```
  Sample output:
  ```text
  🔄 Running Tenant Migrations (Concurrency=3, DryRun=true)...

  📊 Migration Report:
  Total Tenants Checked: 2
  Migrated: 0
  Skipped (Up-to-date): 2
  Failed: 0
  ```

#### 3. `super-admin:create`

Creates or promotes a platform super-admin in `platform.platform_users`.

- **Syntax:**
  ```bash
  npm run super-admin:create -- [--email=<email>] [--first-name=<name>] [--last-name=<name>] [--help]
  ```
- **Flags & defaults:** `--email` (prompted if omitted), `--first-name` (default `Platform`), `--last-name` (default `Administrator`), `--help` / `-h`. Prompts for password interactively without echo, or reads `SUPER_ADMIN_PASSWORD` (min 8 chars).

#### 4. `inventory:seed` (dev only)

Seeds 3 sample textile products into an existing tenant business (`NODE_ENV !== 'production'`).

- **Syntax:**
  ```bash
  BUSINESS_ID=<business-uuid> npm run inventory:seed --workspace=@nirvagam/backend
  ```

### e. Configuration

| Variable / File | Used By | Default / Notes |
|---|---|---|
| `.env` / `backend/.env` | All CLIs & backend | Loaded by NestJS `ConfigModule` / `dotenv` |
| `DATABASE_URL` | All CLIs & scripts | PostgreSQL connection URL |
| `DIRECT_DATABASE_URL` | `tenant:provision`, `tenant:migrate`, `backend/scripts/*` | Direct non-PgBouncer URL; falls back to `DATABASE_URL` |
| `TENANT_OWNER_PASSWORD` | `tenant:provision` | Required temporary password for the initial owner |
| `SUPER_ADMIN_PASSWORD` | `super-admin:create` | Optional non-interactive password (min 8 characters) |
| `BUSINESS_ID` | `inventory:seed` | Required target `businesses.id` UUID |

---

## Development

```bash
# Build workspaces
npm run build:shared
npm run build:backend
npm run build:frontend
npm run build                     # shared + backend + frontend

# Typecheck
npx --prefix backend tsc -p backend/tsconfig.json --noEmit
npx --prefix frontend tsc -p frontend/tsconfig.json --noEmit

# Tests
npm --prefix backend test         # runs jest --runInBand against nirvagam_test_db (backend/.env.test)
npm --prefix frontend test        # runs Jest with jsdom

# Lint frontend
npm --prefix frontend run lint
```

> **Note on backend tests:** Jest uses [`backend/.env.test`](backend/.env.test) (`nirvagam_test_db`) and [`test-schema-guard.ts`](backend/src/tenancy/tests/test-schema-guard.ts), which refuses to run against `nirvagam_db` or create/drop any schema not matching `^t_test_`.

---

## Business Onboarding (UI)

Sign in as the platform super admin and register a business from `/platform/businesses` (or via `tenant:provision`). Registration creates the isolated schema, tenant tables, seeded defaults, business owner account, and tenant-local roles atomically. The owner signs in from `/login` and is prompted to change their temporary password on first sign-in. Public self-registration is disabled.

---

## Contributing, License & Contact

- **Developer:** DUROZEN TECHNOLOGIES PRIVATE LIMITED (CIN: `U62090TZ2026PTC038755`)
- **License:** No `LICENSE` file is currently present in the repository. *(TODO: Add license and contribution guidelines if opening the repository.)*
