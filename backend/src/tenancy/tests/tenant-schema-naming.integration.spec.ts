import { BusinessType, IndustryType } from '@nirvagam/shared';
import { TenantDatabaseService } from '../tenant-database.service';
import { TenantProvisioningService } from '../tenant-provisioning.service';

describe('Tenant Schema Naming Integration (nirvagam_test_db)', () => {
  let tenantDb: TenantDatabaseService;
  let provisioning: TenantProvisioningService;
  let createdSchema: string | null = null;
  let createdTenantId: string | null = null;

  beforeAll(async () => {
    tenantDb = new TenantDatabaseService();
    await tenantDb.onModuleInit();
    provisioning = new TenantProvisioningService(tenantDb);
  });

  afterAll(async () => {
    const pool = tenantDb.getPool();
    if (createdSchema) {
      await pool.query(`DROP SCHEMA IF EXISTS "${createdSchema}" CASCADE;`).catch(() => undefined);
    }
    if (createdTenantId) {
      await pool.query(`DELETE FROM platform.platform_audit_log WHERE target_id = $1;`, [createdTenantId]).catch(() => undefined);
      await pool.query(`DELETE FROM platform.tenants WHERE id = $1;`, [createdTenantId]).catch(() => undefined);
    }
    await tenantDb.onModuleDestroy();
  });

  it('creates a readable t_<slug>_<suffix> schema, registers it in platform.tenants, and queries it', async () => {
    const result = await provisioning.provisionBusiness({
      legalName: 'Acme Traders & Co. Pvt Ltd',
      tradeName: 'Acme Traders & Co.',
      businessType: BusinessType.PRIVATE_LIMITED,
      industry: IndustryType.RETAIL,
      addressLine1: '10 Test Ave',
      city: 'Chennai',
      state: 'Tamil Nadu',
      stateCode: '33',
      pincode: '600001',
      invoicePrefix: 'ACM-',
      currency: 'INR',
      branches: [],
      ownerName: 'Acme Owner',
      username: `acme.${Date.now()}@example.com`,
      temporaryPassword: 'TempPassword@123',
    });

    createdSchema = result.schemaName;
    createdTenantId = result.tenantId;

    expect(result.schemaName).toMatch(/^t_acme_traders_co_[0-9a-f]{4}$/);

    const pool = tenantDb.getPool();
    const pgSchema = await pool.query(
      `SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1`,
      [result.schemaName],
    );
    expect(pgSchema.rows).toHaveLength(1);

    const regRow = await pool.query(
      `SELECT id, display_name, schema_name FROM platform.tenants WHERE id = $1`,
      [result.tenantId],
    );
    expect(regRow.rows[0]).toEqual({
      id: result.tenantId,
      display_name: 'Acme Traders & Co.',
      schema_name: result.schemaName,
    });

    const businesses = await tenantDb.withTenant(
      {
        tenantId: result.tenantId,
        schemaName: result.schemaName,
        slug: result.slug,
        displayName: 'Acme Traders & Co.',
        status: 'active',
        roleKeys: ['BUSINESS_OWNER'],
        branchIds: result.defaultBranchId ? [result.defaultBranchId] : [],
        planLimits: { maxBranches: 1, maxUsers: 5, maxInvoicesPerMonth: 500, featureFlags: {} },
      },
      async (tx) => tx.query<{ trade_name: string }>(`SELECT trade_name FROM businesses`),
    );
    expect(businesses).toEqual([{ trade_name: 'Acme Traders & Co.' }]);
  }, 30000);
});
