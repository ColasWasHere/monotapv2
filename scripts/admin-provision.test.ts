import { describe, expect, it } from 'vitest';
import { normalizedNames, parseAdminArgs, parseWranglerResults, queryEnvironment } from './admin-provision.mjs';

describe('administrator provisioning safety', () => {
  it('captures successful Wrangler JSON privately and tolerates an informational banner', () => {
    expect(queryEnvironment()).toMatchObject({ WRANGLER_LOG: 'log', WRANGLER_WRITE_LOGS: 'false', WRANGLER_LOG_SANITIZE: 'true' });
    const json = '[{"results":[{"ok":1}],"success":true}]';
    expect(parseWranglerResults(json)).toEqual([{ ok: 1 }]);
    expect(parseWranglerResults('\u001b[32mWrangler [version]\u001b[0m\n' + json)).toEqual([{ ok: 1 }]);
    expect(() => parseWranglerResults('')).toThrow('Sensitive output was suppressed');
    expect(() => parseWranglerResults('[{"results":[],"success":false}]')).toThrow('Sensitive output was suppressed');
  });
  it('keeps canonical names unique while preserving all ids and choosing collision-free suffixes', () => {
    const users = [
      { id: '11111111-1111-4111-8111-111111111111', name: ' Ａｌｉｃｅ   Smith ', created_at: 1 },
      { id: '22222222-2222-4222-8222-222222222222', name: 'alice smith', created_at: 2 },
      { id: '33333333-3333-4333-8333-333333333333', name: 'alice smith [22222222-2222-4222-8222-222222222222]', created_at: 3 },
    ];
    const result = normalizedNames(users);
    expect(result.map(user => user.id)).toEqual(users.map(user => user.id));
    expect(result[0].name).toBe('Alice Smith');
    expect(new Set(result.map(user => user.nameKey)).size).toBe(3);
    expect(result[1].name).toContain('-1]');
    expect(result.every(user => user.name.length <= 80)).toBe(true);
    expect(normalizedNames(users)).toEqual(result);
  });
  it('bounds normalized legacy names and keeps legitimate unique names', () => {
    const users = [
      { id: '11111111-1111-4111-8111-111111111111', name: 'A'.repeat(80), created_at: 1 },
      { id: '22222222-2222-4222-8222-222222222222', name: 'a'.repeat(80), created_at: 2 },
      { id: '33333333-3333-4333-8333-333333333333', name: 'Unique Person', created_at: 3 },
    ];
    const result = normalizedNames(users);
    expect(result.every(user => user.name.length <= 80)).toBe(true);
    expect(result[2]).toMatchObject({ name: 'Unique Person', changed: false });
    expect(new Set(result.map(user => user.nameKey)).size).toBe(3);
  });
  it('defaults to review mode and only opts into explicit remote changes', () => {
    expect(parseAdminArgs([])).toMatchObject({ apply: false, normalizeNames: false });
    expect(parseAdminArgs(['--normalize-only', '--apply'])).toMatchObject({ apply: true, normalizeNames: true, normalizeOnly: true });
    expect(() => parseAdminArgs(['--password', 'secret'])).toThrow('Unknown option');
    expect(() => parseAdminArgs(['--apply', '--apply'])).toThrow('Duplicate');
    expect(() => parseAdminArgs(['--output'])).toThrow('requires a path');
  });
  it('supports fresh administrator/test usernames without repurposing existing accounts', () => {
    expect(parseAdminArgs(['--admin-username', 'monotap.owner', '--test-username', 'MONOTAP.QA'])).toMatchObject({ adminUsername: 'monotap.owner', testUsername: 'monotap.qa', apply: false });
    expect(() => parseAdminArgs(['--admin-username', 'same', '--test-username', 'SAME'])).toThrow('must be different');
    expect(() => parseAdminArgs(['--admin-username', 'person@example.com'])).toThrow('Provisioning usernames');
    expect(() => parseAdminArgs(['--test-username', 'a..b'])).toThrow('Provisioning usernames');
  });
});
