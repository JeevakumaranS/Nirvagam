import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient as CommonPrismaClient } from '@prisma/common-client';

function buildCommonDatabaseUrl(): string {
  const raw = process.env.COMMON_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) {
    throw new Error('DATABASE_URL is required for common database access');
  }
  const url = new URL(raw);
  url.searchParams.set('schema', 'platform');
  if (!url.searchParams.has('connection_limit')) {
    url.searchParams.set('connection_limit', process.env.COMMON_CONNECTION_LIMIT || '5');
  }
  if (process.env.USE_PGBOUNCER === 'true' && !url.searchParams.has('pgbouncer')) {
    url.searchParams.set('pgbouncer', 'true');
  }
  return url.toString();
}

@Injectable()
export class CommonPrismaService
  extends CommonPrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super({
      datasources: { db: { url: buildCommonDatabaseUrl() } },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
