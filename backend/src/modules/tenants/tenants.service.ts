import { Injectable, NotFoundException } from '@nestjs/common';
import { CommonPrismaService } from '../../prisma/common-prisma.service';
import { UpdateTenantDto } from './dto/update-tenant.dto';

@Injectable()
export class TenantsService {
  constructor(private commonPrisma: CommonPrismaService) {}

  async getCurrentTenant(tenantId: string) {
    const tenant = await this.commonPrisma.tenants.findUnique({
      where: { id: tenantId },
      include: {
        subscriptions: {
          include: { plans: true },
          orderBy: { created_at: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            business_profiles: true,
            tenant_memberships: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.display_name,
      displayName: tenant.display_name,
      schemaName: tenant.schema_name,
      status: tenant.status,
      config: tenant.config,
      metadata: tenant.metadata,
      createdAt: tenant.created_at,
      updatedAt: tenant.updated_at,
      subscriptions: tenant.subscriptions.map((s) => ({
        ...s,
        plan: s.plans,
      })),
      _count: {
        businesses: tenant._count.business_profiles,
        users: tenant._count.tenant_memberships,
      },
    };
  }

  async updateTenant(tenantId: string, dto: UpdateTenantDto) {
    const updated = await this.commonPrisma.tenants.update({
      where: { id: tenantId },
      data: {
        ...(dto.name && { display_name: dto.name }),
        updated_at: new Date(),
      },
    });
    return {
      ...updated,
      name: updated.display_name,
    };
  }
}
