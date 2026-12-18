import { assertTestSchemaName } from './test-schema-guard';

describe('test-schema-guard', () => {
  it('allows schemas matching ^t_test_[a-z0-9_]{2,34}$', () => {
    expect(() => assertTestSchemaName('t_test_iso_aaaa')).not.toThrow();
    expect(() => assertTestSchemaName('t_test_conc_00000000')).not.toThrow();
  });

  it('throws if asked to create or drop real or non-test schemas', () => {
    expect(() => assertTestSchemaName('t_ed3ad69be497')).toThrow(/TEST SCHEMA GUARD/);
    expect(() => assertTestSchemaName('t_3407c8246975')).toThrow(/TEST SCHEMA GUARD/);
    expect(() => assertTestSchemaName('public')).toThrow(/TEST SCHEMA GUARD/);
    expect(() => assertTestSchemaName('platform')).toThrow(/TEST SCHEMA GUARD/);
  });
});
