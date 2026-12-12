import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ANY_PERMISSIONS_KEY, POS_PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { PermissionsGuard } from './permissions.guard';

describe('PermissionsGuard', () => {
  const contextFor = (user: { roles: string[]; permissions: string[] }) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as ExecutionContext;

  it('enforces explicit permissions for business owners', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['customer:create']),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() =>
      guard.canActivate(contextFor({ roles: ['BUSINESS_OWNER'], permissions: [] }))
    ).toThrow(ForbiddenException);
  });

  it('allows requests when all required permissions are granted', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['customer:view']),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(
      guard.canActivate(contextFor({ roles: ['BUSINESS_ADMIN'], permissions: ['customer:view'] }))
    ).toBe(true);
  });

  it('allows a request when any one of the declared alternative permissions is granted', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ANY_PERMISSIONS_KEY
          ? ['purchase_order:view', 'sales_invoice:create']
          : undefined,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(
      guard.canActivate(
        contextFor({
          roles: ['BUSINESS_ADMIN'],
          permissions: ['sales_invoice:create'],
        }),
      ),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contextFor({ roles: ['BUSINESS_ADMIN'], permissions: ['sales_invoice:view'] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('requires POS terminal access in addition to the requested POS feature', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === POS_PERMISSIONS_KEY ? ['checkout'] : undefined,
      ),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() => guard.canActivate(contextFor({ roles: ['BUSINESS_ADMIN'], permissions: ['pos:checkout'] })))
      .toThrow(ForbiddenException);
    expect(guard.canActivate(contextFor({
      roles: ['BUSINESS_ADMIN'],
      permissions: ['pos:access_terminal', 'pos:checkout'],
    }))).toBe(true);
  });
});
