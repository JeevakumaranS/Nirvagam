import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
  ENSURE_PRODUCT_RUNTIME_COLUMNS_SQL,
  getTenantSchemaMigrations,
} from "./tenant-schema-migrations";

describe("tenant schema migrations", () => {
  it("repairs the product runtime columns used by POS catalog queries", () => {
    expect(ENSURE_PRODUCT_RUNTIME_COLUMNS_SQL).toContain(
      'ADD COLUMN IF NOT EXISTS "batch_number" TEXT',
    );
  });

  it("strips transaction wrappers for execution without changing source checksums", () => {
    const name = "20261208_purchase_accounting_single_identity";
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === name,
    );
    const sourceSql = readFileSync(
      resolve(__dirname, "../../prisma/migrations", name, "migration.sql"),
      "utf8",
    ).replace(/\r\n/g, "\n");

    expect(migration).toBeDefined();
    expect(migration?.sql).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;\s*$/im);
    expect(migration?.checksum).toBe(
      createHash("sha256").update(sourceSql).digest("hex"),
    );
  });

  it("adds customization metadata tables to tenant schemas", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261127110000_customization_metadata",
    );

    expect(migration).toBeDefined();
    expect(migration?.sql).toContain('CREATE TABLE IF NOT EXISTS "custom_fields"');
    expect(migration?.sql).toContain('CREATE TABLE IF NOT EXISTS "schema_change_log"');
    expect(migration?.sql).toContain('CREATE TABLE IF NOT EXISTS "custom_entities"');
  });

  it("removes purchase charge categories while preserving named charges", () => {
    const migrations = getTenantSchemaMigrations();
    const customizationIndex = migrations.findIndex(
      (item) => item.name === "20261127110000_customization_metadata",
    );
    const chargeMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261127120000_remove_purchase_charge_categories",
    );
    const migration = migrations[chargeMigrationIndex];

    expect(chargeMigrationIndex).toBeGreaterThan(customizationIndex);
    expect(migration?.sql).toContain(
      "ALTER TABLE purchase_additional_charge_types RENAME TO purchase_additional_charges",
    );
    expect(migration?.sql.match(/DROP COLUMN IF EXISTS charge_type/g)).toHaveLength(3);
    expect(migration?.sql).toContain('DROP TYPE IF EXISTS "PurchaseChargeType"');
    expect(migration?.sql).toContain('RENAME TO "PurchaseChargeAllocationMethod"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS freight_amount');
  });

  it("adds calculated tax fields to GRNs", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261127130000_purchase_tax_rates_and_grn_tax",
    );

    expect(migration?.sql).toContain('ADD COLUMN IF NOT EXISTS "taxable_amount"');
    expect(migration?.sql).toContain('ADD COLUMN IF NOT EXISTS "grand_total"');
    expect(migration?.sql).toContain('ADD COLUMN IF NOT EXISTS "tax_rate"');
    expect(migration?.sql).toContain('ADD COLUMN IF NOT EXISTS "total_tax"');
  });

  it("repairs the purchase invoice-to-GRN table mapping without dropping legacy links", () => {
    const migrations = getTenantSchemaMigrations();
    const purchaseMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261126130000_module3_purchase_management",
    );
    const repairMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261128121000_fix_purchase_invoice_grn_mapping",
    );
    const migration = migrations[repairMigrationIndex];

    expect(repairMigrationIndex).toBeGreaterThan(purchaseMigrationIndex);
    expect(migration?.sql).toContain('CREATE TABLE IF NOT EXISTS "purchase_invoice_grn"');
    expect(migration?.sql).toContain('FROM "purchase_invoice_grns"');
    expect(migration?.sql).toContain('ON CONFLICT ("purchase_invoice_id", "grn_id") DO NOTHING');
    expect(migration?.sql).not.toContain('DROP TABLE "purchase_invoice_grns"');
  });

  it("adds the order-placed purchase order status", () => {
    const migrations = getTenantSchemaMigrations();
    const purchaseMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261126130000_module3_purchase_management",
    );
    const statusMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261128121800_add_order_placed_purchase_order_status",
    );

    expect(statusMigrationIndex).toBeGreaterThan(purchaseMigrationIndex);
    expect(migrations[statusMigrationIndex]?.sql).toContain(
      `ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'ORDER_PLACED'`,
    );
  });

  it("repairs the purchase invoice reference on payment allocations", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) =>
        item.name ===
        "20261202110000_repair_payment_allocation_purchase_invoice_id",
    );

    expect(migration?.sql).toContain(
      'ADD COLUMN IF NOT EXISTS "purchase_invoice_id" UUID',
    );
    expect(migration?.sql).toContain(
      'FOREIGN KEY ("purchase_invoice_id")',
    );
    expect(migration?.sql).toContain('REFERENCES "purchase_invoices"("id")');
  });

  it("removes per-item discounts from purchase document tables", () => {
    const migrations = getTenantSchemaMigrations();
    const statusMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261128121800_add_order_placed_purchase_order_status",
    );
    const discountMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261128140000_remove_purchase_item_discounts",
    );
    const migration = migrations[discountMigrationIndex];

    expect(discountMigrationIndex).toBeGreaterThan(statusMigrationIndex);
    expect(migration?.sql).toContain(
      'ALTER TABLE IF EXISTS "purchase_order_items"',
    );
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "discount_type"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "discount_value"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "discount_amount"');
    expect(migration?.sql).toContain(
      'ALTER TABLE IF EXISTS "purchase_invoice_items"',
    );
    expect(migration?.sql).toContain(
      'ALTER TABLE IF EXISTS "purchase_return_items"',
    );
  });

  it("includes member profile fields required by tenant user provisioning", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261125120000_user_member_profile_fields",
    );

    expect(migration).toBeDefined();
    expect(migration?.sql).toContain('ADD COLUMN "member_type"');
    expect(migration?.sql).toContain('ADD COLUMN "status"');
    expect(migration?.sql).toContain('ADD COLUMN "joining_date"');
    expect(migration?.sql).toContain('ADD COLUMN "reports_to_id"');
  });

  it("includes registration fields for newly provisioned tenant business profiles", () => {
    const migrations = getTenantSchemaMigrations();
    const memberFieldsIndex = migrations.findIndex(
      (item) => item.name === "20261125120000_user_member_profile_fields",
    );
    const registrationFieldsIndex = migrations.findIndex(
      (item) =>
        item.name === "20261125124000_business_registration_profile_fields",
    );
    const registrationFields = migrations[registrationFieldsIndex];

    expect(registrationFieldsIndex).toBeGreaterThan(memberFieldsIndex);
    expect(registrationFields?.sql).toContain('ADD COLUMN "district"');
    expect(registrationFields?.sql).toContain('ADD COLUMN "jurisdiction"');
  });

  it("removes the product reorder level from existing tenant schemas", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126100000_remove_product_reorder_level",
    );

    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "reorder_level"');
  });

  it("consolidates inventory at branch level before removing warehouse and tracking data", () => {
    const migrations = getTenantSchemaMigrations();
    const inventoryMigrationIndex = migrations.findIndex(
      (item) => item.name === "20261127150000_remove_warehouses_and_tracking",
    );
    const migration = migrations[inventoryMigrationIndex];

    const excelOnlyIndex = migrations.findIndex(
      (item) => item.name === "20261127151000_excel_only_import_export",
    );
    expect(excelOnlyIndex).toBeGreaterThan(inventoryMigrationIndex);
    expect(migration?.sql).toContain('SUM("quantity")');
    expect(migration?.sql).toContain('UPDATE "stock_movements"');
    expect(migration?.sql).toContain('DROP TABLE IF EXISTS "warehouses"');
    expect(migration?.sql).toContain('DROP TABLE IF EXISTS "stock_tracking_balances"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "serial_number"');
  });

  it("converts adjustment movement history before removing adjustment types", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) =>
        item.name === "20261126110200_remove_inventory_adjustment_operations",
    );

    expect(migration?.sql).toContain("SET \"type\" = 'MANUAL_IN'");
    expect(migration?.sql).toContain("SET \"type\" = 'MANUAL_OUT'");
    expect(migration?.sql).toContain('DROP TYPE "StockMovementType"');
    expect(migration?.sql).toContain("WHERE \"resource\" = 'stock_adjustment'");
  });

  it("removes product category and brand fields and tables", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) =>
        item.name === "20261126113200_remove_product_categories_and_brands",
    );

    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "category_id"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "brand_id"');
    expect(migration?.sql).toContain('DROP TABLE IF EXISTS "categories"');
    expect(migration?.sql).toContain('DROP TABLE IF EXISTS "brands"');
  });

  it("drops sales price columns from products and variants", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126113500_remove_sales_price_columns",
    );

    expect(migration?.sql).toContain(
      'ALTER TABLE "products"\n  DROP COLUMN IF EXISTS "sales_price"',
    );
    expect(migration?.sql).toContain(
      'ALTER TABLE "product_variants"\n  DROP COLUMN IF EXISTS "sales_price"',
    );
  });

  it("removes batch and expiry fields from tenant inventory data", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126120500_remove_batch_expiry_tracking",
    );

    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "batch_number"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "expiry_date"');
    expect(migration?.sql).toContain(
      "WHERE \"tracking_mode\" IN ('BATCH', 'EXPIRY')",
    );
    expect(migration?.sql).toContain('DELETE FROM "custom_fields"');
  });

  it("removes serial tracking fields from inventory and purchasing tables", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126135200_remove_serial_tracking",
    );

    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "tracking_mode"');
    expect(
      migration?.sql.match(/DROP COLUMN IF EXISTS "serial_number"/g),
    ).toHaveLength(3);
  });

  it("adds standard units, variant metadata and tracked stock balances", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) =>
        item.name === "20261126142200_add_dynamic_inventory_variants_and_units",
    );

    expect(migration?.sql).toContain("'Tablets', 'TBZ'");
    expect(migration?.sql).toContain('ADD COLUMN IF NOT EXISTS "has_variants"');
    expect(migration?.sql).toContain(
      'CREATE TABLE IF NOT EXISTS "stock_tracking_balances"',
    );
    expect(migration?.sql).toContain('"tracking_key"');
  });

  it("removes adjustment movement types and tracking data from tenant schemas", () => {
    const migrations = getTenantSchemaMigrations();
    const variantsIndex = migrations.findIndex(
      (item) =>
        item.name === "20261126142200_add_dynamic_inventory_variants_and_units",
    );
    const removalIndex = migrations.findIndex(
      (item) => item.name === "20261126150900_remove_adjustments_and_tracking",
    );
    const migration = migrations[removalIndex];

    expect(removalIndex).toBeGreaterThan(variantsIndex);
    expect(migration?.sql).toContain(
      "WHERE \"type\"::TEXT LIKE 'ADJUSTMENT_%'",
    );
    expect(migration?.sql).toContain(
      'DROP TABLE IF EXISTS "stock_tracking_balances"',
    );
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "tracking_mode"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "batch_number"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "expiry_date"');
    expect(migration?.sql).toContain('DROP COLUMN IF EXISTS "serial_number"');
    expect(migration?.sql).toContain("e.enumlabel NOT LIKE 'ADJUSTMENT_%'");
  });

  it("marks commonly used units for the product quick-select list", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126153500_add_unit_quick_select",
    );

    expect(migration?.sql).toContain(
      'ADD COLUMN IF NOT EXISTS "is_quick_select"',
    );
    expect(migration?.sql).toContain(
      "IN ('BDL', 'DOZ', 'MTR', 'KGS', 'LTR', 'PCS', 'UNT')",
    );
  });

  it("protects legacy built-in units from deletion", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126154000_reclassify_legacy_default_units",
    );

    expect(migration?.sql).toContain('SET "is_standard" = TRUE');
    expect(migration?.sql).toContain("('Gram', 'GRAM')");
    expect(migration?.sql).toContain("('Kilogram', 'KG')");
  });

  it("keeps only product quick-select units classified as standard", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) => item.name === "20261126154500_set_only_quick_units_as_standard",
    );

    expect(migration?.sql).toContain('SET "is_standard" = "is_quick_select"');
  });

  it("moves kilograms from the default units to the custom units list", () => {
    const migration = getTenantSchemaMigrations().find(
      (item) =>
        item.name === "20261126155000_remove_kilograms_from_quick_select",
    );

    expect(migration?.sql).toContain('SET "is_quick_select" = FALSE');
    expect(migration?.sql).toContain('"is_standard" = FALSE');
    expect(migration?.sql).toContain("WHERE \"symbol\" = 'KGS'");
  });
});
