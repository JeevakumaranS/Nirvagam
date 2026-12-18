import { BusinessType, IndustryType } from '@nirvagam/shared';
import { execFileSync } from 'child_process';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { TenantDatabaseService } from './tenant-database.service';
import { seedTenantData } from './tenant-seed';

jest.mock('child_process', () => ({
  execFileSync: jest.fn(),
}));

const mockConnect = jest.fn().mockResolvedValue(undefined);
const mockDisconnect = jest.fn().mockResolvedValue(undefined);
jest.mock('@prisma/tenant-client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    $connect: mockConnect,
    $disconnect: mockDisconnect,
  })),
}));

jest.mock('./tenant-seed', () => ({
  seedTenantData: jest.fn().mockResolvedValue({
    businessId: 'business-id',
    defaultBranchId: 'branch-id',
    ownerUserId: 'owner-id',
    rolesSeeded: 1,
    permissionsSeeded: 10,
    coaAccountsSeeded: 29,
  }),
}));

const businessRegistration = {
  legalName: 'Example Business Ltd',
  tradeName: 'Example Business',
  businessType: BusinessType.PRIVATE_LIMITED,
  industry: IndustryType.RETAIL,
  cin: 'U62090TZ2026PTC038755',
  addressLine1: '1 Market Street',
  city: 'Chennai',
  state: 'Tamil Nadu',
  stateCode: '33',
  pincode: '600001',
  invoicePrefix: 'INV-',
  currency: 'INR',
  branches: [],
  ownerName: 'Jane Mary Doe',
  username: 'OWNER@EXAMPLE.COM',
  temporaryPassword: 'TemporaryPassword@123',
};

describe('TenantProvisioningService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/nirvagam';
  });

  function createService() {
    const insertedSlugs = new Set<string>();
    const queryImpl = jest.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes('SELECT id FROM platform.tenants WHERE slug') && params?.[0]) {
        if (insertedSlugs.has(String(params[0]))) {
          return { rows: [{ id: 'existing-id' }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO platform.tenants') && params?.[1]) {
        insertedSlugs.add(String(params[1]));
      }
      return { rows: [], rowCount: 1 };
    });
    let lockChain = Promise.resolve();
    const client = {
      query: jest.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('pg_advisory_xact_lock')) {
          let release!: () => void;
          const prev = lockChain;
          lockChain = new Promise<void>((r) => {
            release = r;
          });
          await prev;
          (client as any)._releaseLock = release;
        }
        if (sql === 'COMMIT;' || sql === 'ROLLBACK;') {
          (client as any)._releaseLock?.();
          (client as any)._releaseLock = undefined;
        }
        return queryImpl(sql, params);
      }),
      release: jest.fn(),
    };
    const pool = {
      connect: jest.fn().mockResolvedValue(client),
      query: queryImpl,
    };
    const tenantDb = { getPool: jest.fn().mockReturnValue(pool) };
    const service = new TenantProvisioningService(tenantDb as unknown as TenantDatabaseService);
    return { service, client, pool };
  }

  it('creates the schema, runs prisma migrate deploy, and seeds tenant data', async () => {
    const { service, client, pool } = createService();

    const result = await service.provisionBusiness(businessRegistration);

    expect(result.ownerEmail).toBe('owner@example.com');
    expect(result.schemaName).toMatch(/^t_example_business_[0-9a-f]{4}$/);
    expect(result.businessId).toBe('business-id');
    expect(result.defaultBranchId).toBe('branch-id');
    expect(client.query).toHaveBeenCalledWith('BEGIN;');
    expect(client.query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1));', [
      `provision:${result.slug}`,
    ]);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining(`CREATE SCHEMA "${result.schemaName}"`)
    );
    expect(execFileSync).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['migrate', 'deploy', '--schema']),
      expect.objectContaining({
        env: expect.objectContaining({
          DATABASE_URL: expect.stringContaining(`schema=${result.schemaName}`),
        }),
      })
    );
    expect(seedTenantData).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ownerEmail: 'owner@example.com',
        ownerFirstName: 'Jane',
        ownerLastName: 'Mary Doe',
      })
    );
    expect(mockDisconnect).toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledWith('COMMIT;');
  });

  it('passes branch PAN and head office tax identifiers to seedTenantData', async () => {
    const { service } = createService();

    await service.provisionBusiness({
      ...businessRegistration,
      branches: [
        {
          code: 'HQ',
          name: 'Head Office',
          isHeadOffice: true,
          gstin: '33ABCDE1234F1Z5',
          pan: 'ABCDE1234F',
          email: 'headoffice@gmail.com',
          addressLine1: '1 Market Street',
          city: 'Chennai',
          state: 'Tamil Nadu',
          stateCode: '33',
          pincode: '600001',
        },
      ],
    });

    expect(seedTenantData).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        pan: 'ABCDE1234F',
        gstin: '33ABCDE1234F1Z5',
        cin: 'U62090TZ2026PTC038755',
        branches: [
          expect.objectContaining({
            code: 'HQ',
            pan: 'ABCDE1234F',
            gstin: '33ABCDE1234F1Z5',
            email: 'headoffice@gmail.com',
          }),
        ],
      })
    );
  });

  it('drops the schema and rolls back the lock transaction if seeding fails', async () => {
    const { service, client, pool } = createService();
    (seedTenantData as jest.Mock).mockRejectedValueOnce(new Error('simulated seed failure'));

    await expect(service.provisionBusiness(businessRegistration)).rejects.toThrow(
      'simulated seed failure'
    );

    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('DROP SCHEMA IF EXISTS'));
    expect(mockDisconnect).toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledWith('ROLLBACK;');
  });

  it('serializes concurrent creation of the same tenant slug and rejects the second', async () => {
    const { service } = createService();
    const fixedDto = { ...businessRegistration, legalName: 'Concurrent Biz', tradeName: 'Concurrent Biz' };

    const [first, second] = await Promise.allSettled([
      service.provisionBusiness(fixedDto, undefined, { slug: 'concurrent-biz-fixed' }),
      service.provisionBusiness(fixedDto, undefined, { slug: 'concurrent-biz-fixed' }),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second.status).toBe('rejected');
    if (second.status === 'rejected') {
      expect(second.reason.message).toContain('already exists');
    }
  });
});
