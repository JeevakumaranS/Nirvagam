import { HttpException } from '@nestjs/common';
import {
  buildBranchWhereFilter,
  requireBranchScope,
  resolveBranchScope,
  resolveWriteBranchId,
} from '../../common/utils/branch-scope.util';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';

describe('Global Branch Scope (Head Office & Branch Isolation)', () => {
  const hoUser: any = {
    id: 'ho-1',
    tenantId: 't-1',
    businessId: 'biz-1',
    branchId: 'branch-ho',
    isHeadOffice: true,
    roles: ['BUSINESS_OWNER'],
    permissions: ['*:*'],
  };

  const salemUser: any = {
    id: 'u-salem',
    tenantId: 't-1',
    businessId: 'biz-1',
    branchId: '11111111-1111-4111-8111-111111111111',
    allowedBranchIds: ['11111111-1111-4111-8111-111111111111'],
    isHeadOffice: false,
    roles: ['MANAGER'],
    permissions: ['sales:view'],
  };

  const SALEM_ID = '11111111-1111-4111-8111-111111111111';
  const TRICHY_ID = '22222222-2222-4222-8222-222222222222';

  it('1-3: HO defaults to All Branches (empty filter) and filters strictly when X-Branch-ID / requestedBranchId is Salem', () => {
    const allScope = resolveBranchScope(hoUser);
    expect(allScope.isHeadOffice).toBe(true);
    expect(buildBranchWhereFilter(allScope)).toEqual({});

    const hoWithSalemHeader = { ...hoUser, requestedBranchId: SALEM_ID };
    const salemScope = requireBranchScope(hoWithSalemHeader);
    expect(salemScope.isHeadOffice).toBe(true);
    expect(salemScope.allowedBranchIds).toEqual([SALEM_ID]);
    expect(buildBranchWhereFilter(salemScope)).toEqual({ branchId: SALEM_ID });
  });

  it('5: Creating a record while Salem is selected saves under Salem automatically', () => {
    const hoWithSalemHeader = { ...hoUser, requestedBranchId: SALEM_ID };
    expect(resolveWriteBranchId(hoWithSalemHeader)).toBe(SALEM_ID);
  });

  it('6: TenantResolverGuard rejects direct API calls from a branch user for another branch', async () => {
    const guard = new TenantResolverGuard(
      {
        withTenant: jest.fn(async (_ctx: any, fn: any) =>
          fn({
            queryOne: jest.fn(async () => ({ id: salemUser.id })),
          }),
        ),
      } as any,
      {
        getTenant: jest.fn(async () => ({
          id: 't-1',
          schemaName: 't_test',
          slug: 'test',
          displayName: 'Test',
          status: 'active',
          metadata: {},
          planLimits: { maxBranches: 5, maxUsers: 10, maxInvoicesPerMonth: 1000, featureFlags: {} },
        })),
      } as any,
    );

    const ctx: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          path: '/api/v1/sales',
          headers: { 'x-branch-id': TRICHY_ID },
          query: {},
          user: { ...salemUser },
          ip: '127.0.0.1',
        }),
      }),
    };

    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException);
  });

  it('6b: TenantResolverGuard attaches validated requestedBranchId for Head Office users', async () => {
    const guard = new TenantResolverGuard(
      {
        withTenant: jest.fn(async (_ctx: any, fn: any) =>
          fn({
            queryOne: jest.fn(async (sql: string) =>
              sql.includes('FROM branches') ? { id: SALEM_ID } : { id: hoUser.id },
            ),
          }),
        ),
      } as any,
      {
        getTenant: jest.fn(async () => ({
          id: 't-1',
          schemaName: 't_test',
          slug: 'test',
          displayName: 'Test',
          status: 'active',
          metadata: {},
          planLimits: { maxBranches: 5, maxUsers: 10, maxInvoicesPerMonth: 1000, featureFlags: {} },
        })),
      } as any,
    );

    const req: any = {
      path: '/api/v1/sales',
      headers: { 'x-branch-id': SALEM_ID },
      query: {},
      user: { ...hoUser },
      ip: '127.0.0.1',
    };
    const ctx: any = {
      switchToHttp: () => ({ getRequest: () => req }),
    };

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user.requestedBranchId).toBe(SALEM_ID);
  });
});
