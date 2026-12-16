import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { TenantDatabaseService } from '../../../tenancy/tenant-database.service';
import { JwtPayload, AuthUser } from '@nirvagam/shared';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private tenantDb: TenantDatabaseService
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'nirvagam_jwt_super_secret_key_production_grade_at_least_32_characters',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (payload.platformAdmin) {
      const identity = await this.tenantDb.withPlatform((tx) =>
        tx.queryOne<{
          id: string;
          email: string;
          first_name: string | null;
          last_name: string | null;
          status: string;
          role: string | null;
        }>(
          `SELECT i.id, i.email, i.first_name, i.last_name, i.status, pu.role
           FROM platform.identities i
           JOIN platform.platform_users pu ON pu.identity_id = i.id
           WHERE i.id = $1
           LIMIT 1;`,
          [payload.sub]
        )
      );

      if (!identity || identity.status !== 'ACTIVE') {
        throw new UnauthorizedException('Platform admin account not found or deactivated');
      }

      const roleName = identity.role || 'PLATFORM_SUPER_ADMIN';
      const permissions = roleName === 'SUPER_ADMIN' || roleName === 'PLATFORM_SUPER_ADMIN'
        ? ['*:*']
        : await this.tenantDb.withPlatform(async (tx) => {
            const rows = await tx.query<{ permission_key: string }>(
              `SELECT p.permission_key
               FROM platform.platform_role_permissions rpp
               JOIN platform.platform_roles r ON r.id = rpp.role_id
               JOIN platform.platform_permissions p ON p.id = rpp.permission_id
               WHERE r.role_key = $1`,
              [roleName],
            );
            return rows.map((row) => row.permission_key);
          });
      return {
        id: identity.id,
        email: identity.email,
        firstName: identity.first_name || '',
        lastName: identity.last_name || '',
        tenantId: '',
        businessId: '',
        roles: [roleName],
        permissions,
        platformAdmin: true,
      };
    }

    if (!payload.tenantId) {
      throw new UnauthorizedException('Tenant identity is missing from the access token');
    }

    const tenantRecord = await this.tenantDb.withPlatform((tx) =>
      tx.queryOne<{ id: string; schema_name: string; status: string }>(
        `SELECT id, schema_name, status
         FROM platform.tenants
         WHERE id::text = $1
         LIMIT 1;`,
        [payload.tenantId]
      )
    );
    if (!tenantRecord || tenantRecord.status !== 'active') {
      throw new UnauthorizedException('Tenant account is no longer active');
    }

    const tenantPrisma = this.prisma.getClientForSchema(tenantRecord.schema_name);
    const user = await tenantPrisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
        branchAssignments: {
          include: {
            branch: {
              select: { id: true, isHeadOffice: true, isActive: true },
            },
          },
        },
      },
    });

    if (!user || !user.isActive || user.tenantId !== tenantRecord.id) {
      throw new UnauthorizedException('User account not found or deactivated');
    }

    const roles: string[] = user.userRoles.map((ur) => ur.role.name);
    const permissionsSet = new Set<string>();

    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permissionsSet.add(`${rp.permission.resource}:${rp.permission.action}`);
      }
    }

    const activeAssignments = (user.branchAssignments || []).filter(
      (ba: any) => ba.branch?.isActive !== false,
    );
    const allowedBranchIds = activeAssignments.map((ba: any) => ba.branchId);
    const isHeadOffice =
      roles.some((r) => ['BUSINESS_OWNER', 'BUSINESS_ADMIN'].includes(r)) ||
      activeAssignments.some((ba: any) => Boolean(ba.branch?.isHeadOffice));

    const defaultAssignment = activeAssignments.find((ba: any) => ba.isDefault);
    const defaultBranchId = isHeadOffice
      ? defaultAssignment?.branchId || allowedBranchIds[0] || payload.branchId
      : defaultAssignment?.branchId || allowedBranchIds[0];

    const passwordState = await tenantPrisma.$queryRaw<Array<{ mustChangePassword: boolean }>>`
      SELECT must_change_password AS "mustChangePassword"
      FROM users
      WHERE id = ${user.id}::uuid;
    `;

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      tenantId: user.tenantId,
      businessId: payload.businessId,
      branchId: defaultBranchId,
      allowedBranchIds,
      isHeadOffice,
      roles,
      permissions: Array.from(permissionsSet),
      mustChangePassword: passwordState[0]?.mustChangePassword ?? false,
    };
  }
}
