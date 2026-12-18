import { Pool } from 'pg';

const TEST_SCHEMA_REGEX = /^t_test_[a-z0-9_]{2,34}$/;

export function assertTestSchemaName(schemaName: string): void {
  if (!TEST_SCHEMA_REGEX.test(schemaName)) {
    throw new Error(
      `TEST SCHEMA GUARD: Refusing to create or drop schema "${schemaName}". Test schemas must match ^t_test_[a-z0-9_]{2,34}$.`,
    );
  }
}

export async function safeCreateTestSchema(pool: Pool, schemaName: string): Promise<void> {
  assertTestSchemaName(schemaName);
  await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}";`);
}

export async function safeDropTestSchema(pool: Pool, schemaName: string): Promise<void> {
  assertTestSchemaName(schemaName);
  await pool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE;`);
}
