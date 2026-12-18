import {
  buildSchemaName,
  POSTGRES_IDENTIFIER_REGEX,
  TENANT_SCHEMA_REGEX,
} from './tenant-schema-name.util';
import { validateSchemaName } from './tenant-database.service';

describe('buildSchemaName', () => {
  it('normalizes accents and replaces non-alphanumeric runs with underscores', () => {
    const name = buildSchemaName('Café Brûlée & Co.');
    expect(name).toMatch(/^t_cafe_brulee_co_[0-9a-f]{4}$/);
    expect(() => validateSchemaName(name)).not.toThrow();
  });

  it('trims leading/trailing underscores and collapses repeated symbols', () => {
    const name = buildSchemaName('  --- Acme Traders!! #1 --- ');
    expect(name).toMatch(/^t_acme_traders_1_[0-9a-f]{4}$/);
    expect(POSTGRES_IDENTIFIER_REGEX.test(name)).toBe(true);
  });

  it('truncates slugs to 40 characters and stays within PostgreSQL 63-char limit', () => {
    const longName = 'Sri Venkatachalapathy Super Mega Textiles and Garments Private Limited';
    const name = buildSchemaName(longName);
    const parts = name.match(/^t_([a-z0-9_]+)_([0-9a-f]{4})$/);
    expect(parts).not.toBeNull();
    expect(parts![1].length).toBeLessThanOrEqual(40);
    expect(name.length).toBeLessThanOrEqual(63);
    expect(TENANT_SCHEMA_REGEX.test(name)).toBe(true);
  });

  it('falls back to "tenant" for empty, symbol-only, or non-Latin names', () => {
    for (const input of ['', '   ', '!!!', 'தமிழ் கடை', '株式会社テスト']) {
      const name = buildSchemaName(input);
      expect(name).toMatch(/^t_tenant_[0-9a-f]{4}$/);
      expect(() => validateSchemaName(name)).not.toThrow();
    }
  });

  it('generates distinct random 4-character hex suffixes across calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) {
      seen.add(buildSchemaName('Acme Traders'));
    }
    expect(seen.size).toBeGreaterThan(20);
  });
});
