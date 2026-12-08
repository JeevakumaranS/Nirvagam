import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ANY_PERMISSIONS_KEY,
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import { AuthUser, UserRoleName } from '@nirvagam/shared';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyRequiredPermissions = this.reflector.getAllAndOverride<string[]>(
      ANY_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (
      (!requiredPermissions || requiredPermissions.length === 0) &&
      (!anyRequiredPermissions || anyRequiredPermissions.length === 0)
    ) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<{ user: AuthUser }>();

    if (!user) {
      throw new ForbiddenException('User context missing');
    }

    if (user.roles.includes(UserRoleName.SUPER_ADMIN)) {
      return true;
    }

    const userPermissions = user.permissions || [];
    const hasAllPermissions =
      !requiredPermissions ||
      requiredPermissions.every((perm) => userPermissions.includes(perm));
    const hasAnyPermission =
      !anyRequiredPermissions ||
      anyRequiredPermissions.length === 0 ||
      anyRequiredPermissions.some((perm) => userPermissions.includes(perm));

    if (!hasAllPermissions || !hasAnyPermission) {
      const missingPermissions = [
        ...(hasAllPermissions ? [] : requiredPermissions || []),
        ...(hasAnyPermission
          ? []
          : [`one of: ${anyRequiredPermissions?.join(', ') || ''}`]),
      ];
      throw new ForbiddenException(
        `Missing required permissions: ${missingPermissions.join('; ')}`,
      );
    }

    return true;
  }
}
