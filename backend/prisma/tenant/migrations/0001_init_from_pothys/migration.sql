-- CreateEnum
CREATE TYPE "BusinessType" AS ENUM ('PROPRIETORSHIP', 'PARTNERSHIP', 'LLP', 'PRIVATE_LIMITED', 'PUBLIC_LIMITED', 'INDIVIDUAL', 'OTHER');

-- CreateEnum
CREATE TYPE "IndustryType" AS ENUM ('RETAIL', 'WHOLESALE', 'SUPERMARKET', 'TEXTILE', 'GROCERY', 'ELECTRICAL', 'HARDWARE', 'MEDICAL', 'RESTAURANT', 'MANUFACTURING', 'DISTRIBUTOR', 'SERVICE', 'TRADING', 'OTHER');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('MANUAL_IN', 'MANUAL_OUT', 'IN_PURCHASE', 'OUT_SALE', 'IN_TRANSFER', 'OUT_TRANSFER', 'RETURN_IN_CREDIT_NOTE', 'RETURN_OUT_DEBIT_NOTE');

-- CreateEnum
CREATE TYPE "AccountGroup" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "JournalEntryStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'POSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "OpeningBalanceBatchStatus" AS ENUM ('DRAFT', 'FINALIZED', 'REVERSED');

-- CreateEnum
CREATE TYPE "BankStatementStatus" AS ENUM ('IMPORTED', 'FINALIZED', 'REOPENED');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('TAX_INVOICE', 'BILL_OF_SUPPLY', 'NON_GST', 'PROFORMA', 'POS_RECEIPT', 'QUOTATION', 'ESTIMATE', 'SALES_ORDER', 'DELIVERY_CHALLAN', 'CREDIT_NOTE', 'DEBIT_NOTE', 'SALES_RETURN', 'RECURRING_INVOICE');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');

-- CreateEnum
CREATE TYPE "RecurrenceFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "PurchaseRequestStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CONVERTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'CLOSED', 'CANCELLED', 'ORDER_PLACED');

-- CreateEnum
CREATE TYPE "GrnStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseInvoiceMode" AS ENUM ('DIRECT', 'AGAINST_PO_GRN');

-- CreateEnum
CREATE TYPE "PurchaseInvoiceStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseReturnStatus" AS ENUM ('DRAFT', 'APPROVED', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchasePaymentStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchasePaymentType" AS ENUM ('BILL_PAYMENT', 'ADVANCE', 'RETURN_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "ApprovalRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SENT_BACK', 'DELEGATED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'AMOUNT');

-- CreateEnum
CREATE TYPE "PurchaseChargeAllocationMethod" AS ENUM ('VALUE', 'QUANTITY', 'WEIGHT');

-- CreateEnum
CREATE TYPE "InventoryCostingMethod" AS ENUM ('WAC', 'FIFO');

-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('CUSTOMER_RECEIPT', 'SUPPLIER_DISBURSEMENT');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'CHEQUE', 'CREDIT');

-- CreateEnum
CREATE TYPE "ImportExportJobKind" AS ENUM ('IMPORT', 'EXPORT');

-- CreateEnum
CREATE TYPE "ImportExportJobStatus" AS ENUM ('VALIDATING', 'READY', 'QUEUED', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "businesses" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tenant_id" UUID NOT NULL,
    "legal_name" TEXT NOT NULL,
    "trade_name" TEXT NOT NULL,
    "business_type" "BusinessType" NOT NULL DEFAULT 'PROPRIETORSHIP',
    "industry" "IndustryType" NOT NULL DEFAULT 'RETAIL',
    "pan" TEXT,
    "tan" TEXT,
    "cin" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "logo_url" TEXT,
    "signature_url" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "address_line1" TEXT NOT NULL,
    "address_line2" TEXT,
    "city" TEXT NOT NULL,
    "district" TEXT,
    "state" TEXT NOT NULL,
    "state_code" TEXT NOT NULL,
    "jurisdiction" TEXT,
    "pincode" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'India',
    "invoice_template" TEXT NOT NULL DEFAULT 'MODERN_CLASSIC',
    "enabled_modules" JSONB NOT NULL DEFAULT '["sales", "purchase", "inventory", "accounting", "pos", "gst"]',
    "tax_settings" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "businesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_invoice_templates" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "file_format" TEXT NOT NULL,
    "css" TEXT NOT NULL,
    "configuration" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_invoice_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "is_head_office" BOOLEAN NOT NULL DEFAULT false,
    "gstin" TEXT,
    "pan" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address_line1" TEXT NOT NULL,
    "address_line2" TEXT,
    "city" TEXT NOT NULL,
    "district" TEXT,
    "state" TEXT NOT NULL,
    "state_code" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "owner_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gst_registrations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "gstin" TEXT NOT NULL,
    "legal_name" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "state_code" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gst_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_periods" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "financial_year_id" UUID,
    "name" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fiscal_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_years" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "closed_at" TIMESTAMP(3),
    "closed_by" UUID,
    "close_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_years_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_settings" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "inventory_method" TEXT NOT NULL DEFAULT 'PERPETUAL',
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "approval_required" BOOLEAN NOT NULL DEFAULT false,
    "allow_backdated_posting" BOOLEAN NOT NULL DEFAULT false,
    "default_cash_account_id" UUID,
    "default_bank_account_id" UUID,
    "account_mappings" JSONB NOT NULL DEFAULT '{}',
    "cash_flow_classifications" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID,
    "document_type" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 4,
    "suffix" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tenant_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "phone" TEXT,
    "avatar_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "team" TEXT,
    "designation" TEXT,
    "member_type" TEXT NOT NULL DEFAULT 'EMPLOYEE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "joining_date" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "reports_to_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "resource" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_branch_assignments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "user_branch_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "rate" DECIMAL(5,2) NOT NULL,
    "cgst_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "sgst_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "igst_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "decimal_places" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_standard" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_quick_select" BOOLEAN NOT NULL DEFAULT false,
    "quantity_type" TEXT NOT NULL DEFAULT 'WHOLE',
    "uqc_code" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "parent_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_additional_charges" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_additional_charge_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "category_id" UUID,
    "brand_id" UUID,
    "unit_id" UUID NOT NULL,
    "tax_rate_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "hsn_code" TEXT,
    "batch_number" TEXT,
    "serial_number" TEXT,
    "manufacturing_date" TIMESTAMP(3),
    "expiry_date" TIMESTAMP(3),
    "description" TEXT,
    "has_variants" BOOLEAN NOT NULL DEFAULT false,
    "purchase_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "mrp" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "wholesale_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "retail_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "min_stock_level" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "image_url" TEXT,
    "is_tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "product_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "tax_rate_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "attributes" JSONB,
    "attribute_search" TEXT,
    "combination_key" TEXT,
    "batch_number" TEXT,
    "serial_number" TEXT,
    "manufacturing_date" TIMESTAMP(3),
    "expiry_date" TIMESTAMP(3),
    "purchase_price" DECIMAL(15,2) NOT NULL,
    "mrp" DECIMAL(15,2) NOT NULL,
    "retail_price" DECIMAL(15,2),
    "sales_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "over_receipt_tolerance" DECIMAL(5,2),
    "min_stock_level" DECIMAL(14,3),
    "image_url" TEXT,
    "is_tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "company_name" TEXT,
    "email" TEXT,
    "phone" TEXT NOT NULL,
    "gstin" TEXT,
    "pan" TEXT,
    "billing_street" TEXT NOT NULL,
    "billing_city" TEXT NOT NULL,
    "billing_state" TEXT NOT NULL,
    "billing_state_code" TEXT NOT NULL,
    "billing_pincode" TEXT NOT NULL,
    "billing_addresses" JSONB NOT NULL DEFAULT '[]',
    "shipping_street" TEXT,
    "shipping_city" TEXT,
    "shipping_state" TEXT,
    "shipping_state_code" TEXT,
    "shipping_pincode" TEXT,
    "credit_limit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit_period_days" INTEGER NOT NULL DEFAULT 30,
    "opening_balance" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "company_name" TEXT,
    "email" TEXT,
    "phone" TEXT NOT NULL,
    "gstin" TEXT,
    "pan" TEXT,
    "address_street" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "state_code" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "credit_period_days" INTEGER NOT NULL DEFAULT 30,
    "opening_balance" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit_limit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "rating" DECIMAL(3,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_balances" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "average_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "remaining_quantity" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(15,2) NOT NULL,
    "total_cost" DECIMAL(15,2) NOT NULL,
    "reference_id" UUID,
    "reference_document_type" TEXT,
    "performed_by_id" UUID,
    "reason" TEXT,
    "idempotency_key" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chart_of_accounts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" "AccountGroup" NOT NULL,
    "sub_group" TEXT,
    "description" TEXT,
    "system_key" TEXT,
    "parent_id" UUID,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_cash" BOOLEAN NOT NULL DEFAULT false,
    "is_bank" BOOLEAN NOT NULL DEFAULT false,
    "is_expense_category" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "financial_year_id" UUID,
    "entry_number" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "narration" TEXT NOT NULL,
    "reference" TEXT,
    "branch_id" UUID NOT NULL,
    "source_type" TEXT,
    "source_id" UUID,
    "purchase_invoice_id" UUID,
    "grn_id" UUID,
    "idempotency_key" TEXT,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversal_of_id" UUID,
    "reversed_by_id" UUID,
    "created_by" UUID,
    "approved_by" UUID,
    "posted_by" UUID,
    "is_posted" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "journal_entry_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "party_type" TEXT,
    "party_id" UUID,
    "purchase_invoice_id" UUID,
    "grn_id" UUID,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opening_balance_batches" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "financial_year_id" UUID,
    "branch_id" UUID NOT NULL,
    "opening_date" TIMESTAMP(3) NOT NULL,
    "status" "OpeningBalanceBatchStatus" NOT NULL DEFAULT 'DRAFT',
    "journal_entry_id" UUID,
    "created_by" UUID,
    "finalized_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "opening_balance_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opening_balance_lines" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "batch_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "party_type" TEXT,
    "party_id" UUID,

    CONSTRAINT "opening_balance_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_statements" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "statement_start" TIMESTAMP(3) NOT NULL,
    "statement_end" TIMESTAMP(3) NOT NULL,
    "opening_balance" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "closing_balance" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "import_hash" TEXT NOT NULL,
    "status" "BankStatementStatus" NOT NULL DEFAULT 'IMPORTED',
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_statement_lines" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "statement_id" UUID NOT NULL,
    "transaction_date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "reference" TEXT,
    "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "running_balance" DECIMAL(15,2),
    "line_hash" TEXT NOT NULL,
    "matched_journal_entry_id" UUID,
    "is_matched" BOOLEAN NOT NULL DEFAULT false,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statement_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "income_account_id" UUID,
    "journal_entry_id" UUID,
    "related_invoice_id" UUID,
    "invoice_type" "InvoiceType" NOT NULL DEFAULT 'TAX_INVOICE',
    "recurrence_frequency" "RecurrenceFrequency",
    "invoice_number" TEXT NOT NULL,
    "invoice_date" TIMESTAMP(3) NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "document_status" "DocumentStatus" NOT NULL DEFAULT 'POSTED',
    "payment_status" "PaymentStatus",
    "is_recurring_active" BOOLEAN,
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "product_gst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "freight_gst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "additional_charges" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "additional_charge_lines" JSONB,
    "prices_include_tax" BOOLEAN NOT NULL DEFAULT false,
    "round_off" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "requested_advance" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "billing_address" TEXT,
    "delivery_metadata" JSONB,
    "notes" TEXT,
    "terms" TEXT,
    "reason_code" TEXT,
    "return_status" TEXT,
    "settlement_method" TEXT,
    "settlement_status" TEXT,
    "settled_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "gst_adjustment_eligible" BOOLEAN NOT NULL DEFAULT true,
    "physical_return" BOOLEAN NOT NULL DEFAULT false,
    "stock_disposition" TEXT,
    "return_branch_id" UUID,
    "return_date" TIMESTAMPTZ(6),
    "irn" TEXT,
    "ack_no" TEXT,
    "ack_date" TIMESTAMPTZ(6),
    "signed_qr_code" TEXT,
    "irn_status" TEXT,
    "eway_bill_no" TEXT,
    "eway_bill_date" TIMESTAMPTZ(6),
    "eway_bill_valid_upto" TIMESTAMPTZ(6),
    "eway_bill_status" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eway_bills" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "source_document_type" TEXT NOT NULL,
    "source_document_id" UUID NOT NULL,
    "sample_reference_number" TEXT NOT NULL,
    "generation_mode" TEXT NOT NULL DEFAULT 'MOCK',
    "status" TEXT NOT NULL DEFAULT 'SAMPLE_GENERATED',
    "document_snapshot" JSONB NOT NULL,
    "transport_details" JSONB NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eway_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "sales_invoice_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "description" TEXT,
    "unit_name" TEXT,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(15,2) NOT NULL,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxable_value" DECIMAL(15,2) NOT NULL,
    "gst_rate" DECIMAL(5,2) NOT NULL,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(15,2) NOT NULL,
    "returned_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "item_condition" TEXT,

    CONSTRAINT "sales_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_settings" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "costing_method" "InventoryCostingMethod" NOT NULL DEFAULT 'WAC',
    "enable_grn_accrual" BOOLEAN NOT NULL DEFAULT true,
    "block_return_on_insufficient_stock" BOOLEAN NOT NULL DEFAULT true,
    "default_over_receipt_tolerance" DECIMAL(5,2) NOT NULL DEFAULT 5,
    "max_attachment_size_mb" INTEGER NOT NULL DEFAULT 25,
    "allowed_attachment_mime_types" JSONB NOT NULL DEFAULT '["application/pdf","image/jpeg","image/png","image/webp","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-excel"]',
    "accounts_payable_account_id" UUID,
    "purchase_account_id" UUID,
    "inventory_account_id" UUID,
    "grn_clearing_account_id" UUID,
    "price_variance_account_id" UUID,
    "discount_received_account_id" UUID,
    "freight_account_id" UUID,
    "other_charges_account_id" UUID,
    "input_cgst_account_id" UUID,
    "input_sgst_account_id" UUID,
    "input_igst_account_id" UUID,
    "supplier_advance_account_id" UUID,
    "default_bank_account_id" UUID,
    "default_cash_account_id" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doc_sequences" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "doc_type" TEXT NOT NULL,
    "fy" TEXT NOT NULL,
    "last_no" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "doc_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_requests" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "chain_id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID,
    "request_number" TEXT NOT NULL,
    "doc_no" TEXT,
    "request_date" TIMESTAMP(3) NOT NULL,
    "department" TEXT,
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "status" "PurchaseRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_request_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_request_id" UUID NOT NULL,
    "variant_id" UUID,
    "item_name" TEXT,
    "unit" TEXT DEFAULT 'PCS',
    "description" TEXT,
    "quantity" DECIMAL(15,3) NOT NULL,
    "required_date" TIMESTAMP(3),
    "preferred_rate" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "chain_id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_request_id" UUID,
    "order_number" TEXT NOT NULL,
    "doc_no" TEXT,
    "order_date" TIMESTAMP(3) NOT NULL,
    "expected_date" TIMESTAMP(3),
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "over_receipt_tolerance" DECIMAL(5,2) NOT NULL DEFAULT 5,
    "prices_include_tax" BOOLEAN NOT NULL DEFAULT false,
    "invoice_discount_type" "DiscountType",
    "invoice_discount_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "additional_charges" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculation_rule" JSONB NOT NULL DEFAULT '{}',
    "tax_summary" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "terms" TEXT,
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_order_id" UUID NOT NULL,
    "source_pr_item_id" UUID,
    "variant_id" UUID,
    "item_name" TEXT,
    "unit" TEXT DEFAULT 'PCS',
    "description" TEXT,
    "quantity" DECIMAL(15,3) NOT NULL,
    "received_quantity" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "invoiced_quantity" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "over_receipt_tolerance" DECIMAL(5,2),
    "unit_rate" DECIMAL(15,4) NOT NULL,
    "taxable_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_charges" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_order_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "is_taxable" BOOLEAN NOT NULL DEFAULT false,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "allocation_method" "PurchaseChargeAllocationMethod",
    "account_id" UUID,

    CONSTRAINT "purchase_order_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grn" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "chain_id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_order_id" UUID,
    "grn_number" TEXT NOT NULL,
    "doc_no" TEXT,
    "grn_date" TIMESTAMP(3) NOT NULL,
    "delivery_date" TIMESTAMP(3),
    "status" "GrnStatus" NOT NULL DEFAULT 'DRAFT',
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "posted_at" TIMESTAMP(3),
    "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "journal_entry_id" UUID,
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "grn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grn_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "grn_id" UUID NOT NULL,
    "variant_id" UUID,
    "item_name" TEXT,
    "unit" TEXT DEFAULT 'PCS',
    "purchase_order_item_id" UUID,
    "quantity" DECIMAL(15,3) NOT NULL,
    "invoiced_quantity" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "rejected_quantity" DECIMAL(15,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(15,4) NOT NULL,
    "landed_cost" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxable_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "grn_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoices" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "chain_id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_order_id" UUID,
    "grn_id" UUID,
    "journal_entry_id" UUID,
    "invoice_number" TEXT NOT NULL,
    "doc_no" TEXT,
    "supplier_bill_number" TEXT NOT NULL,
    "invoice_date" TIMESTAMP(3) NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "mode" "PurchaseInvoiceMode" NOT NULL DEFAULT 'DIRECT',
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "status" "PurchaseInvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "prices_include_tax" BOOLEAN NOT NULL DEFAULT false,
    "invoice_discount_type" "DiscountType",
    "invoice_discount_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "additional_charges" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "balance_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculation_rule" JSONB NOT NULL DEFAULT '{}',
    "tax_summary" JSONB NOT NULL DEFAULT '{}',
    "idempotency_key" TEXT,
    "posted_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "notes" TEXT,
    "terms" TEXT,
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "custom_data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "purchase_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_grn" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_invoice_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,

    CONSTRAINT "purchase_invoice_grn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_invoice_id" UUID NOT NULL,
    "variant_id" UUID,
    "item_name" TEXT,
    "unit" TEXT DEFAULT 'PCS',
    "grn_item_id" UUID,
    "purchase_order_item_id" UUID,
    "description" TEXT,
    "unit_rate" DECIMAL(15,4) NOT NULL,
    "quantity" DECIMAL(15,3) NOT NULL,
    "discount_type" "DiscountType" NOT NULL DEFAULT 'AMOUNT',
    "discount_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxable_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "landed_cost" DECIMAL(15,4) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_charges" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_invoice_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "is_taxable" BOOLEAN NOT NULL DEFAULT false,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "allocation_method" "PurchaseChargeAllocationMethod",
    "account_id" UUID,

    CONSTRAINT "purchase_invoice_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "journal_entry_id" UUID,
    "posted_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "return_number" TEXT NOT NULL,
    "return_date" TIMESTAMP(3) NOT NULL,
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "status" "PurchaseReturnStatus" NOT NULL DEFAULT 'DRAFT',
    "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculation_rule" JSONB NOT NULL DEFAULT '{}',
    "tax_summary" JSONB NOT NULL DEFAULT '{}',
    "reason" TEXT,
    "note_type" TEXT NOT NULL DEFAULT 'PURCHASE_DEBIT_NOTE',
    "reason_code" TEXT,
    "reference_number" TEXT,
    "remarks" TEXT,
    "supplier_note_number" TEXT,
    "supplier_note_date" TIMESTAMPTZ(6),
    "attachment_url" TEXT,
    "physical_return" BOOLEAN NOT NULL DEFAULT false,
    "return_warehouse_id" UUID,
    "dispatch_date" TIMESTAMPTZ(6),
    "transporter_details" TEXT,
    "settlement_method" TEXT,
    "settlement_status" TEXT NOT NULL DEFAULT 'UNSETTLED',
    "settled_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "gst_adjustment_eligible" BOOLEAN NOT NULL DEFAULT true,
    "round_off" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_return_id" UUID NOT NULL,
    "variant_id" UUID,
    "item_name" TEXT,
    "unit" TEXT DEFAULT 'PCS',
    "hsn_code" TEXT,
    "invoice_item_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_rate" DECIMAL(15,4) NOT NULL,
    "discount_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxable_value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_payments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "payment_number" TEXT NOT NULL,
    "payment_date" TIMESTAMP(3) NOT NULL,
    "currency_code" TEXT NOT NULL DEFAULT 'INR',
    "payment_type" "PurchasePaymentType" NOT NULL DEFAULT 'BILL_PAYMENT',
    "mode" "PaymentMode" NOT NULL DEFAULT 'BANK_TRANSFER',
    "amount" DECIMAL(15,2) NOT NULL,
    "allocated_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "unallocated_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" "PurchasePaymentStatus" NOT NULL DEFAULT 'DRAFT',
    "bank_account_id" UUID,
    "journal_entry_id" UUID,
    "reference" TEXT,
    "notes" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancellation_reason" TEXT,
    "idempotency_key" TEXT,
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_payment_allocations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "purchase_payment_id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "purchase_payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "in_app_notifications" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "document_type" TEXT,
    "document_id" UUID,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "in_app_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_rules" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID,
    "department" TEXT,
    "document_type" TEXT NOT NULL,
    "min_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "max_amount" DECIMAL(15,2),
    "levels" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approval_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "document_type" TEXT NOT NULL,
    "document_id" UUID NOT NULL,
    "rule_id" UUID,
    "status" "ApprovalRequestStatus" NOT NULL DEFAULT 'PENDING',
    "current_level" INTEGER NOT NULL DEFAULT 1,
    "requested_by" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_history" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "approval_request_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "level" INTEGER NOT NULL,
    "reason" TEXT,
    "delegated_to" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_attachments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "document_type" TEXT NOT NULL,
    "document_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "checksum" TEXT,
    "uploaded_by" UUID NOT NULL,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_number_series" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "document_type" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "current_number" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 4,
    "suffix" TEXT,
    "reset_period" TEXT NOT NULL DEFAULT 'YEAR',
    "reset_year" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_number_series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "branch_id" UUID NOT NULL,
    "type" "PaymentType" NOT NULL,
    "customer_id" UUID,
    "supplier_id" UUID,
    "mode" "PaymentMode" NOT NULL DEFAULT 'CASH',
    "amount" DECIMAL(15,2) NOT NULL,
    "payment_date" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "payment_id" UUID NOT NULL,
    "sales_invoice_id" UUID,
    "purchase_invoice_id" UUID,
    "amount" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "branch_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "expense_date" TIMESTAMP(3) NOT NULL,
    "payment_mode" "PaymentMode" NOT NULL DEFAULT 'CASH',
    "gstin" TEXT,
    "tax_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "receipt_url" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_incomes" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category_account_id" UUID NOT NULL,
    "payment_account_id" UUID NOT NULL,
    "payment_mode" TEXT NOT NULL DEFAULT 'BANK',
    "amount" DECIMAL(15,2) NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT 'MONTHLY',
    "start_date" TIMESTAMP(3) NOT NULL,
    "next_run_date" TIMESTAMP(3) NOT NULL,
    "last_generated_at" TIMESTAMP(3),
    "reference" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_incomes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "tenant_id" UUID NOT NULL,
    "business_id" UUID,
    "branch_id" UUID,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "diff" JSONB,
    "ip_address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_export_jobs" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "business_id" UUID NOT NULL,
    "branch_id" UUID,
    "created_by_id" UUID NOT NULL,
    "kind" "ImportExportJobKind" NOT NULL,
    "operation" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "mode" TEXT,
    "status" "ImportExportJobStatus" NOT NULL DEFAULT 'VALIDATING',
    "file_name" TEXT,
    "storage_key" TEXT,
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "processed_rows" INTEGER NOT NULL DEFAULT 0,
    "success_rows" INTEGER NOT NULL DEFAULT 0,
    "failed_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "validation" JSONB,
    "result" JSONB,
    "error_message" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "import_export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_entities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" VARCHAR(50) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "plural_label" VARCHAR(100) NOT NULL,
    "table_name" VARCHAR(63) NOT NULL,
    "icon" VARCHAR(50) NOT NULL DEFAULT 'Layers',
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_entities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_entity_relations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "from_entity" VARCHAR(50) NOT NULL,
    "to_entity" VARCHAR(50) NOT NULL,
    "relation_type" VARCHAR(30) NOT NULL DEFAULT 'many_to_one',
    "on_delete" VARCHAR(20) NOT NULL DEFAULT 'restrict',
    "field_name" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_entity_relations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_fields" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entity_key" VARCHAR(50) NOT NULL,
    "field_key" VARCHAR(50) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "datatype" VARCHAR(30) NOT NULL,
    "storage" VARCHAR(20) NOT NULL DEFAULT 'jsonb',
    "required" BOOLEAN NOT NULL DEFAULT false,
    "unique_field" BOOLEAN NOT NULL DEFAULT false,
    "default_value" TEXT,
    "validation" JSONB NOT NULL DEFAULT '{}',
    "visible_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "editable_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "show_in_list" BOOLEAN NOT NULL DEFAULT true,
    "show_in_print" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schema_change_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "change_type" VARCHAR(50) NOT NULL,
    "target" VARCHAR(100) NOT NULL,
    "before_state" JSONB,
    "after_state" JSONB,
    "ddl_sql" TEXT,
    "status" VARCHAR(30) NOT NULL DEFAULT 'APPLIED',
    "requested_by" UUID,
    "approved_by" UUID,
    "applied_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rollback_sql" TEXT,
    "error" TEXT,

    CONSTRAINT "schema_change_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_invoice_templates_business_id_created_at_idx" ON "business_invoice_templates"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "branches_owner_id_idx" ON "branches"("owner_id");

-- CreateIndex
CREATE INDEX "idx_branches_custom_data" ON "branches" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "branches_business_id_code_key" ON "branches"("business_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "gst_registrations_gstin_key" ON "gst_registrations"("gstin");

-- CreateIndex
CREATE INDEX "fiscal_periods_business_id_financial_year_id_start_date_idx" ON "fiscal_periods"("business_id", "financial_year_id", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_periods_business_id_name_key" ON "fiscal_periods"("business_id", "name");

-- CreateIndex
CREATE INDEX "financial_years_business_id_start_date_end_date_idx" ON "financial_years"("business_id", "start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "financial_years_business_id_name_key" ON "financial_years"("business_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_settings_business_id_key" ON "accounting_settings"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_sequences_business_id_branch_id_document_type_key" ON "document_sequences"("business_id", "branch_id", "document_type");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_resource_action_key" ON "permissions"("resource", "action");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_id_permission_id_key" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_key" ON "user_roles"("user_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_branch_assignments_user_id_branch_id_key" ON "user_branch_assignments"("user_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "units_business_id_symbol_key" ON "units"("business_id", "symbol");

-- CreateIndex
CREATE UNIQUE INDEX "categories_business_id_slug_key" ON "categories"("business_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "brands_business_id_name_key" ON "brands"("business_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_additional_charge_types_business_id_name_key" ON "purchase_additional_charges"("business_id", "name");

-- CreateIndex
CREATE INDEX "idx_products_custom_data" ON "products" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "products_branch_id_sku_key" ON "products"("branch_id", "sku");

-- CreateIndex
CREATE INDEX "product_variants_branch_id_is_active_idx" ON "product_variants"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "idx_product_variants_custom_data" ON "product_variants" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_product_id_combination_key_key" ON "product_variants"("product_id", "combination_key");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_branch_id_sku_key" ON "product_variants"("branch_id", "sku");

-- CreateIndex
CREATE INDEX "customers_business_id_branch_id_idx" ON "customers"("business_id", "branch_id");

-- CreateIndex
CREATE INDEX "idx_customers_custom_data" ON "customers" USING GIN ("custom_data");

-- CreateIndex
CREATE INDEX "suppliers_business_id_branch_id_idx" ON "suppliers"("business_id", "branch_id");

-- CreateIndex
CREATE INDEX "idx_suppliers_custom_data" ON "suppliers" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "stock_balances_branch_id_variant_id_key" ON "stock_balances"("branch_id", "variant_id");

-- CreateIndex
CREATE INDEX "stock_movements_branch_id_idx" ON "stock_movements"("branch_id");

-- CreateIndex
CREATE INDEX "stock_movements_created_at_idx" ON "stock_movements"("created_at");

-- CreateIndex
CREATE INDEX "stock_movements_variant_id_idx" ON "stock_movements"("variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_branch_id_idempotency_key_key" ON "stock_movements"("branch_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_idempotency_key" ON "stock_movements"("idempotency_key");

-- CreateIndex
CREATE INDEX "chart_of_accounts_business_id_parent_id_idx" ON "chart_of_accounts"("business_id", "parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "chart_of_accounts_branch_id_code_key" ON "chart_of_accounts"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "chart_of_accounts_branch_id_system_key_key" ON "chart_of_accounts"("branch_id", "system_key");

-- CreateIndex
CREATE INDEX "journal_entries_business_id_date_status_idx" ON "journal_entries"("business_id", "date", "status");

-- CreateIndex
CREATE INDEX "journal_entries_business_id_branch_id_date_idx" ON "journal_entries"("business_id", "branch_id", "date");

-- CreateIndex
CREATE INDEX "journal_entries_business_id_financial_year_id_date_idx" ON "journal_entries"("business_id", "financial_year_id", "date");

-- CreateIndex
CREATE INDEX "journal_entries_business_id_source_type_source_id_idx" ON "journal_entries"("business_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "idx_journal_entries_purchase_invoice_id" ON "journal_entries"("purchase_invoice_id");

-- CreateIndex
CREATE INDEX "idx_journal_entries_grn_id" ON "journal_entries"("grn_id");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_branch_id_entry_number_key" ON "journal_entries"("branch_id", "entry_number");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_branch_id_idempotency_key_key" ON "journal_entries"("branch_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "journal_lines_party_type_party_id_idx" ON "journal_lines"("party_type", "party_id");

-- CreateIndex
CREATE INDEX "idx_journal_lines_purchase_invoice_id" ON "journal_lines"("purchase_invoice_id");

-- CreateIndex
CREATE INDEX "idx_journal_lines_grn_id" ON "journal_lines"("grn_id");

-- CreateIndex
CREATE UNIQUE INDEX "opening_balance_batches_journal_entry_id_key" ON "opening_balance_batches"("journal_entry_id");

-- CreateIndex
CREATE INDEX "opening_balance_batches_business_status_idx" ON "opening_balance_batches"("business_id", "status");

-- CreateIndex
CREATE INDEX "opening_balance_batches_business_id_financial_year_id_idx" ON "opening_balance_batches"("business_id", "financial_year_id");

-- CreateIndex
CREATE UNIQUE INDEX "opening_balance_batches_business_branch_date_key" ON "opening_balance_batches"("business_id", "branch_id", "opening_date");

-- CreateIndex
CREATE INDEX "opening_balance_lines_account_idx" ON "opening_balance_lines"("account_id");

-- CreateIndex
CREATE INDEX "bank_statements_branch_id_idx" ON "bank_statements"("branch_id");

-- CreateIndex
CREATE INDEX "bank_statements_account_period_idx" ON "bank_statements"("business_id", "bank_account_id", "statement_start", "statement_end");

-- CreateIndex
CREATE UNIQUE INDEX "bank_statements_business_id_branch_id_bank_account_id_start_end" ON "bank_statements"("business_id", "branch_id", "bank_account_id", "statement_start", "statement_end", "import_hash");

-- CreateIndex
CREATE UNIQUE INDEX "bank_statements_import_key" ON "bank_statements"("business_id", "bank_account_id", "statement_start", "statement_end", "import_hash");

-- CreateIndex
CREATE INDEX "bank_statement_lines_statement_date_idx" ON "bank_statement_lines"("statement_id", "transaction_date");

-- CreateIndex
CREATE INDEX "bank_statement_lines_matched_journal_idx" ON "bank_statement_lines"("matched_journal_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_statement_lines_statement_id_line_hash_key" ON "bank_statement_lines"("statement_id", "line_hash");

-- CreateIndex
CREATE INDEX "sales_invoices_related_invoice_id_idx" ON "sales_invoices"("related_invoice_id");

-- CreateIndex
CREATE INDEX "sales_invoices_eway_bill_no_idx" ON "sales_invoices"("eway_bill_no");

-- CreateIndex
CREATE INDEX "sales_invoices_irn_idx" ON "sales_invoices"("irn");

-- CreateIndex
CREATE INDEX "sales_invoices_income_account_id_idx" ON "sales_invoices"("income_account_id");

-- CreateIndex
CREATE INDEX "idx_sales_invoices_custom_data" ON "sales_invoices" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_branch_id_invoice_number_key" ON "sales_invoices"("branch_id", "invoice_number");

-- CreateIndex
CREATE INDEX "eway_bills_branch_id_idx" ON "eway_bills"("branch_id");

-- CreateIndex
CREATE INDEX "eway_bills_organization_id_source_document_id_generated_at_idx" ON "eway_bills"("organization_id", "source_document_id", "generated_at");

-- CreateIndex
CREATE INDEX "eway_bills_organization_id_status_idx" ON "eway_bills"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "eway_bills_organization_id_sample_reference_number_key" ON "eway_bills"("organization_id", "sample_reference_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_settings_business_id_key" ON "purchase_settings"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "doc_sequences_business_branch_type_fy_key" ON "doc_sequences"("business_id", "branch_id", "doc_type", "fy");

-- CreateIndex
CREATE INDEX "purchase_requests_lookup_idx" ON "purchase_requests"("business_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "purchase_requests_chain_id_idx" ON "purchase_requests"("chain_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_requests_branch_request_number_key" ON "purchase_requests"("branch_id", "request_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_requests_branch_id_doc_no_key" ON "purchase_requests"("branch_id", "doc_no");

-- CreateIndex
CREATE INDEX "purchase_orders_lookup_idx" ON "purchase_orders"("business_id", "branch_id", "status", "supplier_id");

-- CreateIndex
CREATE INDEX "purchase_orders_purchase_request_id_idx" ON "purchase_orders"("purchase_request_id");

-- CreateIndex
CREATE INDEX "purchase_orders_chain_id_idx" ON "purchase_orders"("chain_id");

-- CreateIndex
CREATE INDEX "idx_purchase_orders_custom_data" ON "purchase_orders" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_branch_order_number_key" ON "purchase_orders"("branch_id", "order_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_branch_id_doc_no_key" ON "purchase_orders"("branch_id", "doc_no");

-- CreateIndex
CREATE INDEX "purchase_order_items_source_pr_item_id_idx" ON "purchase_order_items"("source_pr_item_id");

-- CreateIndex
CREATE INDEX "grn_lookup_idx" ON "grn"("business_id", "branch_id", "status", "supplier_id");

-- CreateIndex
CREATE INDEX "grn_purchase_order_id_idx" ON "grn"("purchase_order_id");

-- CreateIndex
CREATE INDEX "grn_chain_id_idx" ON "grn"("chain_id");

-- CreateIndex
CREATE INDEX "idx_grn_custom_data" ON "grn" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "grn_branch_number_key" ON "grn"("branch_id", "grn_number");

-- CreateIndex
CREATE UNIQUE INDEX "grn_branch_id_doc_no_key" ON "grn"("branch_id", "doc_no");

-- CreateIndex
CREATE INDEX "grn_items_purchase_order_item_id_idx" ON "grn_items"("purchase_order_item_id");

-- CreateIndex
CREATE INDEX "purchase_invoices_lookup_idx" ON "purchase_invoices"("business_id", "branch_id", "status", "supplier_id");

-- CreateIndex
CREATE INDEX "purchase_invoices_purchase_order_id_idx" ON "purchase_invoices"("purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_invoices_grn_id_idx" ON "purchase_invoices"("grn_id");

-- CreateIndex
CREATE INDEX "purchase_invoices_chain_id_idx" ON "purchase_invoices"("chain_id");

-- CreateIndex
CREATE INDEX "idx_purchase_invoices_custom_data" ON "purchase_invoices" USING GIN ("custom_data");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_number_key" ON "purchase_invoices"("branch_id", "invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_branch_id_doc_no_key" ON "purchase_invoices"("branch_id", "doc_no");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_branch_id_idempotency_key_key" ON "purchase_invoices"("branch_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_idempotency_key" ON "purchase_invoices"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_supplier_bill_key" ON "purchase_invoices"("branch_id", "supplier_bill_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoice_grn_purchase_invoice_id_grn_id_key" ON "purchase_invoice_grn"("purchase_invoice_id", "grn_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_items_grn_item_id_idx" ON "purchase_invoice_items"("grn_item_id");

-- CreateIndex
CREATE INDEX "purchase_invoice_items_purchase_order_item_id_idx" ON "purchase_invoice_items"("purchase_order_item_id");

-- CreateIndex
CREATE INDEX "purchase_returns_purchase_invoice_id_idx" ON "purchase_returns"("purchase_invoice_id");

-- CreateIndex
CREATE INDEX "purchase_returns_note_type_idx" ON "purchase_returns"("note_type");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_number_key" ON "purchase_returns"("branch_id", "return_number");

-- CreateIndex
CREATE INDEX "idx_purchase_payments_journal_entry_id" ON "purchase_payments"("journal_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_payments_number_key" ON "purchase_payments"("branch_id", "payment_number");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_payments_branch_id_idempotency_key_key" ON "purchase_payments"("branch_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_payments_idempotency_key" ON "purchase_payments"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_payment_allocations_unique" ON "purchase_payment_allocations"("purchase_payment_id", "purchase_invoice_id");

-- CreateIndex
CREATE INDEX "in_app_notifications_branch_id_idx" ON "in_app_notifications"("branch_id");

-- CreateIndex
CREATE INDEX "approval_rules_lookup_idx" ON "approval_rules"("business_id", "branch_id", "document_type", "is_active");

-- CreateIndex
CREATE INDEX "approval_requests_lookup_idx" ON "approval_requests"("business_id", "branch_id", "document_type", "status");

-- CreateIndex
CREATE INDEX "purchase_attachments_lookup_idx" ON "purchase_attachments"("business_id", "branch_id", "document_type", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_number_series_unique" ON "document_number_series"("business_id", "branch_id", "document_type");

-- CreateIndex
CREATE UNIQUE INDEX "payments_branch_id_idempotency_key_key" ON "payments"("branch_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "expenses_branch_id_idx" ON "expenses"("branch_id");

-- CreateIndex
CREATE INDEX "recurring_incomes_business_id_is_active_idx" ON "recurring_incomes"("business_id", "is_active");

-- CreateIndex
CREATE INDEX "recurring_incomes_branch_id_idx" ON "recurring_incomes"("branch_id");

-- CreateIndex
CREATE INDEX "audit_logs_branch_id_idx" ON "audit_logs"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_export_jobs_idempotency_key_key" ON "import_export_jobs"("idempotency_key");

-- CreateIndex
CREATE INDEX "import_export_jobs_business_id_created_at_idx" ON "import_export_jobs"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "import_export_jobs_business_id_status_idx" ON "import_export_jobs"("business_id", "status");

-- CreateIndex
CREATE INDEX "import_export_jobs_branch_id_idx" ON "import_export_jobs"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "custom_entities_key_key" ON "custom_entities"("key");

-- CreateIndex
CREATE UNIQUE INDEX "custom_entities_table_name_key" ON "custom_entities"("table_name");

-- CreateIndex
CREATE INDEX "idx_custom_entities_status" ON "custom_entities"("status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_custom_entity_rel" ON "custom_entity_relations"("from_entity", "field_name");

-- CreateIndex
CREATE INDEX "idx_custom_fields_entity" ON "custom_fields"("entity_key", "status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_entity_field" ON "custom_fields"("entity_key", "field_key");

-- CreateIndex
CREATE INDEX "idx_schema_change_log_target" ON "schema_change_log"("target", "applied_at" DESC);

-- AddForeignKey
ALTER TABLE "business_invoice_templates" ADD CONSTRAINT "business_invoice_templates_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gst_registrations" ADD CONSTRAINT "gst_registrations_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_periods" ADD CONSTRAINT "fiscal_periods_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_periods" ADD CONSTRAINT "fiscal_periods_financial_year_id_fkey" FOREIGN KEY ("financial_year_id") REFERENCES "financial_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_years" ADD CONSTRAINT "financial_years_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_cash_account_fkey" FOREIGN KEY ("default_cash_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_bank_account_fkey" FOREIGN KEY ("default_bank_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_reports_to_id_fkey" FOREIGN KEY ("reports_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branch_assignments" ADD CONSTRAINT "user_branch_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branch_assignments" ADD CONSTRAINT "user_branch_assignments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_additional_charges" ADD CONSTRAINT "purchase_additional_charge_types_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "tax_rates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_financial_year_id_fkey" FOREIGN KEY ("financial_year_id") REFERENCES "financial_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balance_batches" ADD CONSTRAINT "opening_balance_batches_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balance_batches" ADD CONSTRAINT "opening_balance_batches_financial_year_id_fkey" FOREIGN KEY ("financial_year_id") REFERENCES "financial_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balance_batches" ADD CONSTRAINT "opening_balance_batches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balance_batches" ADD CONSTRAINT "opening_balance_batches_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balance_lines" ADD CONSTRAINT "opening_balance_lines_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "opening_balance_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balance_lines" ADD CONSTRAINT "opening_balance_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statement_lines" ADD CONSTRAINT "bank_statement_lines_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "bank_statements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_income_account_id_fkey" FOREIGN KEY ("income_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_related_invoice_id_fkey" FOREIGN KEY ("related_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "sales_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doc_sequences" ADD CONSTRAINT "doc_sequences_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_supplier_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_request_fkey" FOREIGN KEY ("purchase_request_id") REFERENCES "purchase_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_variant_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_order_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_variant_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_charges" ADD CONSTRAINT "purchase_order_charges_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn" ADD CONSTRAINT "grn_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn" ADD CONSTRAINT "grn_supplier_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn" ADD CONSTRAINT "grn_order_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn_items" ADD CONSTRAINT "grn_items_grn_fkey" FOREIGN KEY ("grn_id") REFERENCES "grn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn_items" ADD CONSTRAINT "grn_items_variant_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_supplier_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_order_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_grn" ADD CONSTRAINT "purchase_invoice_grn_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "purchase_invoice_grn" ADD CONSTRAINT "purchase_invoice_grn_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grn"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_invoice_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_items" ADD CONSTRAINT "purchase_invoice_items_variant_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_charges" ADD CONSTRAINT "purchase_invoice_charges_invoice_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_invoice_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_return_fkey" FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_variant_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_payments" ADD CONSTRAINT "purchase_payments_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_payments" ADD CONSTRAINT "purchase_payments_supplier_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_payments" ADD CONSTRAINT "purchase_payments_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_payment_allocations" ADD CONSTRAINT "purchase_payment_allocations_payment_fkey" FOREIGN KEY ("purchase_payment_id") REFERENCES "purchase_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_payment_allocations" ADD CONSTRAINT "purchase_payment_allocations_invoice_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "in_app_notifications" ADD CONSTRAINT "in_app_notifications_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_rules" ADD CONSTRAINT "approval_rules_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_history" ADD CONSTRAINT "approval_history_request_fkey" FOREIGN KEY ("approval_request_id") REFERENCES "approval_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_attachments" ADD CONSTRAINT "purchase_attachments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_number_series" ADD CONSTRAINT "document_number_series_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_incomes" ADD CONSTRAINT "recurring_incomes_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_incomes" ADD CONSTRAINT "recurring_incomes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_incomes" ADD CONSTRAINT "recurring_incomes_category_account_id_fkey" FOREIGN KEY ("category_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_incomes" ADD CONSTRAINT "recurring_incomes_payment_account_id_fkey" FOREIGN KEY ("payment_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_export_jobs" ADD CONSTRAINT "import_export_jobs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_export_jobs" ADD CONSTRAINT "import_export_jobs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_export_jobs" ADD CONSTRAINT "import_export_jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 1. Partial unique indexes (Prisma does not support WHERE clauses on @@unique/@@index)
DROP INDEX IF EXISTS "branches_one_head_office_per_business";
CREATE UNIQUE INDEX "branches_one_head_office_per_business"
  ON "branches" ("business_id")
  WHERE ("is_head_office" = true);

-- Replace standard unique index with partial unique index so NULL barcodes do not collide per branch
DROP INDEX IF EXISTS "product_variants_branch_id_barcode_key";
CREATE UNIQUE INDEX "product_variants_branch_id_barcode_key"
  ON "product_variants" ("branch_id", "barcode")
  WHERE ("barcode" IS NOT NULL);

-- 2. Expression GIN index on product_variants.attribute_search
CREATE INDEX IF NOT EXISTS "product_variants_attribute_search_idx"
  ON "product_variants" USING gin (to_tsvector('simple'::regconfig, COALESCE("attribute_search", ''::text)));

-- 3. Check constraints (enforced at DB level, not modeled by Prisma)
ALTER TABLE "bank_statement_lines"
  ADD CONSTRAINT "bank_statement_lines_amounts_check"
  CHECK ((debit >= (0)::numeric) AND (credit >= (0)::numeric) AND (NOT ((debit > (0)::numeric) AND (credit > (0)::numeric))));

ALTER TABLE "import_export_jobs"
  ADD CONSTRAINT "import_export_jobs_excel_only_format"
  CHECK (format = 'xlsx'::text);

ALTER TABLE "import_export_jobs"
  ADD CONSTRAINT "import_export_jobs_import_only_kind"
  CHECK (kind = 'IMPORT'::"ImportExportJobKind");

ALTER TABLE "journal_lines"
  ADD CONSTRAINT "journal_lines_amounts_check"
  CHECK ((debit >= (0)::numeric) AND (credit >= (0)::numeric) AND (NOT ((debit > (0)::numeric) AND (credit > (0)::numeric))) AND ((debit > (0)::numeric) OR (credit > (0)::numeric)));

ALTER TABLE "opening_balance_lines"
  ADD CONSTRAINT "opening_balance_lines_amounts_check"
  CHECK ((debit >= (0)::numeric) AND (credit >= (0)::numeric) AND (NOT ((debit > (0)::numeric) AND (credit > (0)::numeric))) AND ((debit > (0)::numeric) OR (credit > (0)::numeric)));
