import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/tenant-client';
import { TenantContextStorage } from '../tenancy/tenant-context.storage';
import { validateSchemaName } from '../tenancy/tenant-database.service';

const MAX_TENANT_CLIENTS = Math.max(
  5,
  parseInt(process.env.TENANT_CLIENT_CACHE_MAX || '50', 10) || 50,
);
const DEFAULT_TENANT_CONNECTION_LIMIT = process.env.TENANT_CONNECTION_LIMIT || '3';

const BRANCH_SCOPED_MODELS = new Set([
  'Product',
  'ProductVariant',
  'StockBalance',
  'StockMovement',
  'Customer',
  'Supplier',
  'SalesInvoice',
  'PurchaseRequest',
  'PurchaseOrder',
  'Grn',
  'PurchaseInvoice',
  'PurchaseReturn',
  'PurchasePayment',
  'Payment',
  'Expense',
  'BankStatement',
  'JournalEntry',
  'ChartOfAccount',
  'OpeningBalanceBatch',
  'EWayBill',
  'RecurringIncome',
]);

const READ_AND_BULK_OPS = new Set([
  'findMany',
  'findFirst',
  'count',
  'aggregate',
  'groupBy',
  'updateMany',
  'deleteMany',
]);

function hasBranchFilter(where: any): boolean {
  if (!where || typeof where !== 'object') return false;
  if (where.branchId !== undefined) return true;
  if (where.branch && typeof where.branch === 'object') {
    if (where.branch.id !== undefined) return true;
    if (where.branch.is?.id !== undefined) return true;
  }
  if (Array.isArray(where.AND) && where.AND.some(hasBranchFilter)) return true;
  if (Array.isArray(where.OR) && where.OR.length > 0 && where.OR.every(hasBranchFilter)) return true;
  return false;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly tenantClients = new Map<string, PrismaClient>();

  constructor() {
    super();
    return new Proxy(this, {
      get: (target, property, receiver) => {
        const context = TenantContextStorage.tryGet();
        const targetValue = Reflect.get(target, property, target);
        if (property === 'constructor' || property === 'then') {
          return targetValue;
        }
        if (
          property === 'getClientForSchema' ||
          property === 'onModuleInit' ||
          property === 'onModuleDestroy' ||
          property === 'onApplicationBootstrap' ||
          property === 'onApplicationShutdown' ||
          property === 'beforeApplicationShutdown' ||
          property === '$connect' ||
          property === '$disconnect'
        ) {
          return typeof targetValue === 'function' ? targetValue.bind(target) : targetValue;
        }
        if (!context) {
          if (typeof property === 'symbol') {
            return targetValue;
          }
          throw new Error(
            'SECURITY VIOLATION: Prisma access requires an authenticated tenant context or an explicit tenant schema.'
          );
        }

        const client = target.getClientForSchema(context.schemaName);
        const value = Reflect.get(client, property, client);
        return typeof value === 'function' ? value.bind(client) : value;
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await Promise.all(Array.from(this.tenantClients.values(), (client) => client.$disconnect()));
    await this.$disconnect();
  }

  getClientForSchema(schemaName: string): PrismaClient {
    validateSchemaName(schemaName);
    const existing = this.tenantClients.get(schemaName);
    if (existing) {
      // Refresh LRU order (delete + re-insert moves key to most-recently-used)
      this.tenantClients.delete(schemaName);
      this.tenantClients.set(schemaName, existing);
      return existing;
    }

    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required for tenant database access');
    }
    const tenantUrl = new URL(connectionString);
    tenantUrl.searchParams.set('schema', schemaName);
    if (!tenantUrl.searchParams.has('connection_limit')) {
      tenantUrl.searchParams.set('connection_limit', DEFAULT_TENANT_CONNECTION_LIMIT);
    }
    if (process.env.USE_PGBOUNCER === 'true' && !tenantUrl.searchParams.has('pgbouncer')) {
      tenantUrl.searchParams.set('pgbouncer', 'true');
    }

    const baseClient = new PrismaClient({
      datasources: { db: { url: tenantUrl.toString() } },
    });
    const logger = this.logger;
    const extendedClient = baseClient.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }: any) {
            const ctx = TenantContextStorage.tryGet();
            if (
              ctx &&
              ctx.userId &&
              ctx.isHeadOffice === false &&
              model &&
              BRANCH_SCOPED_MODELS.has(model)
            ) {
              if (READ_AND_BULK_OPS.has(operation) && !hasBranchFilter(args?.where)) {
                logger.error(
                  `[BRANCH_ISOLATION_VIOLATION] Unscoped ${model}.${operation} blocked for user=${ctx.userId} schema=${schemaName} allowedBranches=${ctx.branchIds.join(',')}`,
                );
                throw new Error(
                  `SECURITY VIOLATION: Unscoped branch query blocked on ${model}.${operation}`,
                );
              }
              if (operation === 'create') {
                const dataBranchId = args?.data?.branchId || args?.data?.branch?.connect?.id;
                if (!dataBranchId || (ctx.branchIds.length > 0 && !ctx.branchIds.includes(dataBranchId))) {
                  logger.error(
                    `[BRANCH_ISOLATION_VIOLATION] Cross-branch ${model}.create blocked for user=${ctx.userId} targetBranch=${dataBranchId} allowedBranches=${ctx.branchIds.join(',')}`,
                  );
                  throw new Error(
                    `SECURITY VIOLATION: Cross-branch write blocked on ${model}.create`,
                  );
                }
              }
            }
            return query(args);
          },
        },
      },
    }) as unknown as PrismaClient;

    if (this.tenantClients.size >= MAX_TENANT_CLIENTS) {
      const oldestKey = this.tenantClients.keys().next().value;
      if (oldestKey) {
        const evicted = this.tenantClients.get(oldestKey);
        this.tenantClients.delete(oldestKey);
        if (evicted && typeof (evicted as any).$disconnect === 'function') {
          void (evicted as any).$disconnect().catch((err: unknown) => {
            this.logger.warn(`Failed disconnecting evicted client for ${oldestKey}: ${String(err)}`);
          });
        }
      }
    }
    this.tenantClients.set(schemaName, extendedClient);
    return extendedClient;
  }
}
