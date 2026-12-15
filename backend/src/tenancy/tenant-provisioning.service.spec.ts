import { BusinessType, IndustryType } from '@nirvagam/shared';
import { TenantProvisioningService } from './tenant-provisioning.service';
import { TenantDatabaseService } from './tenant-database.service';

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
  financialYearStart: '2026-04-01',
  financialYearEnd: '2027-03-31',
  invoicePrefix: 'INV-',
  currency: 'INR',
  branches: [],
  ownerName: 'Jane Mary Doe',
  username: 'OWNER@EXAMPLE.COM',
  temporaryPassword: 'TemporaryPassword@123',
};

describe('TenantProvisioningService', () => {
  function createService(failAtUserInsert = false) {
    const client = {
      query: jest.fn(async (sql: string, _params?: unknown[]) => {
        if (failAtUserInsert && sql.includes('INSERT INTO users')) {
          throw new Error('simulated user creation failure');
        }
        if (sql.includes('INSERT INTO businesses')) {
          return { rows: [{ id: 'business-id' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO branches')) {
          return { rows: [{ id: 'branch-id' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO users')) {
          return { rows: [{ id: 'owner-id' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO roles')) {
          return { rows: [{ id: 'owner-role-id' }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO permissions')) {
          return { rows: [], rowCount: 10 };
        }
        return { rows: [], rowCount: 1 };
      }),
      release: jest.fn(),
    };
    const pool = { connect: jest.fn().mockResolvedValue(client) };
    const tenantDb = { getPool: jest.fn().mockReturnValue(pool) };
    const service = new TenantProvisioningService(tenantDb as unknown as TenantDatabaseService);
    return { service, client };
  }

  it('creates the schema, tenant tables, and owner in one transaction', async () => {
    const { service, client } = createService();

    const result = await service.provisionBusiness(businessRegistration);

    expect(result.ownerEmail).toBe('owner@example.com');
    expect(client.query).toHaveBeenCalledWith('BEGIN;');
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining('CREATE SCHEMA'));
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE branches SET owner_id'),
      ['owner-id', 'branch-id']
    );
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO users'),
      expect.arrayContaining(['Jane', 'Mary Doe'])
    );
    expect(client.query).toHaveBeenCalledWith('COMMIT;');
  });

  it('stores branch PAN and uses the head office tax identifiers for the business', async () => {
    const { service, client } = createService();

    await service.provisionBusiness({
      ...businessRegistration,
      branches: [{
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
      }],
    });

    const businessInsert = client.query.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO businesses')
    );
    expect(businessInsert?.[1]).toContain('ABCDE1234F');
    expect(businessInsert?.[1]).toContain('U62090TZ2026PTC038755');
    const gstinInsert = client.query.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO gst_registrations')
    );
    expect(gstinInsert?.[1]).toContain('33ABCDE1234F1Z5');
    const branchInsert = client.query.mock.calls.find(([sql]) =>
      sql.includes('INSERT INTO branches')
    );
    expect(branchInsert?.[0]).toContain('gstin, pan, email, address_line1');
    expect(branchInsert?.[1]).toEqual(expect.arrayContaining([
      '33ABCDE1234F1Z5',
      'ABCDE1234F',
      'headoffice@gmail.com',
    ]));
  });

  it('rolls back the entire schema and registration if owner creation fails', async () => {
    const { service, client } = createService(true);

    await expect(service.provisionBusiness(businessRegistration)).rejects.toThrow(
      'simulated user creation failure'
    );

    expect(client.query).toHaveBeenCalledWith('ROLLBACK;');
    expect(client.query).not.toHaveBeenCalledWith('COMMIT;');
  });
});
