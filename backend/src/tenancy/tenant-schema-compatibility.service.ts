import { Injectable, Logger } from '@nestjs/common';
import { TenantDatabaseService, quoteIdent, validateSchemaName } from './tenant-database.service';
import {
  ENSURE_PRODUCT_RUNTIME_COLUMNS_SQL,
  ENSURE_SALES_INVOICE_RUNTIME_COLUMNS_SQL,
} from './tenant-schema-migrations';

@Injectable()
export class TenantSchemaCompatibilityService {
  private readonly logger = new Logger(TenantSchemaCompatibilityService.name);
  private readonly ready = new Map<string, Promise<void>>();

  constructor(private readonly tenantDb: TenantDatabaseService) {}

  ensure(schemaName: string): Promise<void> {
    validateSchemaName(schemaName);
    const existing = this.ready.get(schemaName);
    if (existing) return existing;

    const repair = this.repair(schemaName).catch((error) => {
      this.ready.delete(schemaName);
      throw error;
    });
    this.ready.set(schemaName, repair);
    return repair;
  }

  private async repair(schemaName: string): Promise<void> {
    const client = await this.tenantDb.getPool().connect();
    try {
      await client.query('BEGIN;');
      await client.query(`SET LOCAL search_path TO ${quoteIdent(schemaName)};`);
      await client.query(ENSURE_SALES_INVOICE_RUNTIME_COLUMNS_SQL);
      await client.query(ENSURE_PRODUCT_RUNTIME_COLUMNS_SQL);
      await client.query('COMMIT;');
      this.logger.log(`Tenant schema compatibility verified [${schemaName}]`);
    } catch (error) {
      await client.query('ROLLBACK;').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
