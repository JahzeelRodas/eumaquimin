import { describe, expect, it } from 'vitest';
import { buildQuery } from '@/lib/api-client';
import { humanizeCode } from '@/lib/format';

describe('utilidades de presentación', () => {
  it('construye query strings omitiendo valores vacíos', () => {
    expect(buildQuery({ page: 1, pageSize: 25, action: '', entityType: undefined })).toBe(
      '?page=1&pageSize=25',
    );
    expect(buildQuery({})).toBe('');
  });

  it('humaniza códigos técnicos', () => {
    expect(humanizeCode('auth.login.succeeded')).toBe('Auth Login Succeeded');
    expect(humanizeCode('audit-log_read')).toBe('Audit Log Read');
  });
});
