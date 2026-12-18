import { randomBytes } from 'crypto';

export const TENANT_SCHEMA_REGEX = /^t_[a-z0-9_]{6,60}$/;
export const POSTGRES_IDENTIFIER_REGEX = /^[a-z][a-z0-9_]{2,62}$/;

/**
 * Builds a human-readable, PostgreSQL-safe tenant schema name:
 *   t_<business_name_slug>_<4-char-hex-suffix>
 *
 * Total length is always between 8 and 47 characters (<= 63 char PG limit).
 */
export function buildSchemaName(businessName: string): string {
  const normalized = (businessName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/g, '');

  const slug = normalized || 'tenant';
  const suffix = randomBytes(2).toString('hex');
  return `t_${slug}_${suffix}`;
}
