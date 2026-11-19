import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, rmdir, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GMAIL_SENDER, SECRET_KEYS, parseJsonc, readCredentialJson, secretPath,
  validateSecrets, wranglerEnvironment, writeSecrets,
} from './auth-common.mjs';
import {
  EMAIL_SCOPE, GMAIL_SCOPE, authorizationUrl, createPkce, desktopClient,
  exchangeAuthorization, googleJson, openAuthorizationUrl, parseGmailArgs,
  promptGmailAuthorization, startCallback,
} from './auth-gmail-setup.mjs';
import { parseProvisionArgs, provision, provisioningPlan } from './auth-provision.mjs';

const fixturePrefix = 'monotap-auth-test-';
const fixtureRoots: string[] = [];
const callbacks: Array<{ close(): void }> = [];
const testSecrets = {
  GMAIL_CLIENT_ID: 'fixture.apps.googleusercontent.com',
  GMAIL_CLIENT_SECRET: 'fixture-client-secret',
  GMAIL_REFRESH_TOKEN: 'fixture-refresh-token',
  GMAIL_SENDER,
};
const testClient = { clientId: testSecrets.GMAIL_CLIENT_ID, clientSecret: testSecrets.GMAIL_CLIENT_SECRET };
const databaseId = '12345678-1234-1234-1234-123456789abc';
const testConfig = { name: 'monotap-fixture', d1_databases: [{ binding: 'AUTH_DB', database_name: 'monotap-auth-fixture' }] };

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), fixturePrefix));
  fixtureRoots.push(root);
  await mkdir(join(root, '.wrangler'));
  return root;
}

async function provisionFixture(config = testConfig, secrets: unknown = testSecrets) {
  const root = await fixture();
  await writeFile(join(root, 'wrangler.jsonc'), JSON.stringify(config));
  await writeFile(join(root, '.wrangler', 'gmail-secrets.json'), JSON.stringify(secrets));
  return root;
}

function googleResponse(value: unknown) {
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
}

function validToken(overrides: Record<string, unknown> = {}) {
  return { access_token: 'fixture-access-token', refresh_token: testSecrets.GMAIL_REFRESH_TOKEN, token_type: 'Bearer', scope: `openid email ${GMAIL_SCOPE}`, ...overrides };
}

function exchangeFetch(token: unknown = validToken(), identity: unknown = { email: GMAIL_SENDER, email_verified: true }) {
  return vi.fn().mockResolvedValueOnce(googleResponse(token)).mockResolvedValueOnce(googleResponse(identity));
}

async function localCallback(callback: { redirectUri: string }, params: Record<string, string>, options: { method?: string; path?: string } = {}) {
  const url = new URL(callback.redirectUri);
  if (options.path) url.pathname = options.path;
  url.search = new URLSearchParams(params).toString();
  return new Promise<{ status: number; text: string; headers: Record<string, unknown> }>((resolveRequest, reject) => {
    const req = request(url, { method: options.method ?? 'GET', agent: false }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { text += chunk; });
      response.on('end', () => resolveRequest({ status: response.statusCode!, text, headers: response.headers }));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

beforeEach(() => {
  // All Google requests must be injected mocks. Only node:http loopback requests are allowed.
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected external request in an auth script test.'); }));
});

afterEach(async () => {
  for (const callback of callbacks.splice(0)) callback.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const root of fixtureRoots.splice(0)) {
    const target = resolve(root);
    if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(fixturePrefix)) {
      throw new Error('Refusing to remove a path outside the auth test fixtures.');
    }
    await rm(target, { recursive: true, force: true });
  }
});

describe('credential files and JSONC', () => {
  it('preserves quoted URLs, comment markers, escapes and commas while stripping JSONC syntax', () => {
    const value = { url: 'https://example.test/a//b', comment: '/* quoted */', escaped: 'a\\"b', comma: ',}', entries: [1, 2] };
    const source = `// configuration\n${JSON.stringify(value).replace('"entries":[1,2]', '"entries":[1,2,]')} /* trailing comment */`;
    expect(parseJsonc(source)).toEqual(value);
    expect(parseJsonc('{ /* a\ncomment */ "enabled": true, }')).toEqual({ enabled: true });
  });

  it.each(['{', '{"a":1 /* unfinished', '{"a":1,,}', '{"a":"unterminated}', 'null trailing'])('rejects malformed JSONC: %s', (source) => {
    expect(() => parseJsonc(source)).toThrow('Invalid Wrangler JSONC configuration.');
  });

  it('accepts exactly the intended four Gmail secret values', () => {
    expect(validateSecrets(testSecrets)).toEqual(testSecrets);
    expect(Object.keys(validateSecrets(testSecrets))).toEqual(SECRET_KEYS);
    expect(validateSecrets(testSecrets)).not.toBe(testSecrets);
  });

  it.each([null, [], {}, { ...testSecrets, OTHER: 'extra' }, { GMAIL_CLIENT_ID: 'missing-other-keys' }])('rejects an invalid secret shape', (value) => {
    expect(() => validateSecrets(value)).toThrow(/four Gmail secret keys/);
  });

  it.each([null, 42, '', '   ', 'a\nb', 'a\rb', 'a\0b', 'a'.repeat(4097)])('rejects an invalid secret value', (value) => {
    expect(() => validateSecrets({ ...testSecrets, GMAIL_REFRESH_TOKEN: value })).toThrow('Invalid GMAIL_REFRESH_TOKEN');
  });

  it('rejects a different sender and permits the length boundary', () => {
    expect(() => validateSecrets({ ...testSecrets, GMAIL_SENDER: 'someone@example.test' })).toThrow(`GMAIL_SENDER must be ${GMAIL_SENDER}.`);
    expect(validateSecrets({ ...testSecrets, GMAIL_REFRESH_TOKEN: 'a'.repeat(4096) }).GMAIL_REFRESH_TOKEN).toHaveLength(4096);
  });

  it('reads only regular credential files within .wrangler', async () => {
    const root = await fixture();
    const file = join(root, '.wrangler', 'client.json');
    await writeFile(file, '{"installed":{}}');
    expect(await secretPath('.wrangler/client.json', { root })).toBe(file);
    expect(await readCredentialJson(file, { root })).toEqual({ installed: {} });
    await expect(secretPath('.wrangler', { root })).rejects.toThrow(/inside the ignored/);
    await mkdir(join(root, '.wrangler', 'directory'));
    await expect(secretPath('.wrangler/directory', { root })).rejects.toThrow('regular file');
    await expect(secretPath('.wrangler/missing.json', { root })).rejects.toThrow('does not exist');
  });

  it('rejects paths outside storage including traversal and absolute paths', async () => {
    const root = await fixture();
    await writeFile(join(root, 'outside.json'), '{}');
    for (const path of ['outside.json', '.wrangler/../outside.json', join(root, 'outside.json')]) {
      await expect(secretPath(path, { root })).rejects.toThrow('inside the ignored .wrangler/');
      await expect(secretPath(path, { root, output: true })).rejects.toThrow('inside the ignored .wrangler/');
    }
  });

  it('rejects input and output directory junctions that escape storage', async () => {
    const root = await fixture();
    const outside = await fixture();
    await writeFile(join(outside, 'credential.json'), '{}');
    await symlink(outside, join(root, '.wrangler', 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
    await expect(secretPath('.wrangler/linked/credential.json', { root })).rejects.toThrow('points outside .wrangler/');
    await expect(secretPath('.wrangler/linked/output.json', { root, output: true })).rejects.toThrow('points outside .wrangler/');
  });

  it('rejects a junction replacing the storage directory', async () => {
    const root = await fixture();
    const outside = await fixture();
    await rmdir(join(root, '.wrangler'));
    await symlink(outside, join(root, '.wrangler'), process.platform === 'win32' ? 'junction' : 'dir');
    await expect(secretPath('.wrangler/output.json', { root, output: true })).rejects.toThrow('.wrangler/ must not link outside');
  });

  it('writes secrets without overwriting an existing file', async () => {
    const root = await fixture();
    const file = await writeSecrets('.wrangler/output.json', testSecrets, { root });
    const initial = await readFile(file, 'utf8');
    expect(JSON.parse(initial)).toEqual(testSecrets);
    await expect(writeSecrets('.wrangler/output.json', { ...testSecrets, GMAIL_REFRESH_TOKEN: 'new-token' }, { root })).rejects.toThrow('already exists');
    expect(await readFile(file, 'utf8')).toBe(initial);
  });

  it('creates storage for output but requires existing nested parents', async () => {
    const root = await fixture();
    await rmdir(join(root, '.wrangler'));
    expect(await writeSecrets('.wrangler/output.json', testSecrets, { root })).toBe(join(root, '.wrangler', 'output.json'));
    await expect(writeSecrets('.wrangler/missing/output.json', testSecrets, { root })).rejects.toThrow();
  });

  it('rejects invalid and oversized JSON without including file content in errors', async () => {
    const root = await fixture();
    await writeFile(join(root, '.wrangler', 'invalid.json'), 'fixture-secret-not-json');
    await writeFile(join(root, '.wrangler', 'large.json'), ' '.repeat(65537));
    await expect(readCredentialJson('.wrangler/invalid.json', { root })).rejects.toThrow('Credential file must contain valid JSON.');
    await expect(readCredentialJson('.wrangler/large.json', { root })).rejects.toThrow('Credential file is too large.');
  });

  it('forces Wrangler output, logging and metrics protections while preserving environment', () => {
    expect(wranglerEnvironment({ PATH: 'fixture-path', WRANGLER_LOG: 'debug', WRANGLER_WRITE_LOGS: 'true' })).toEqual({
      PATH: 'fixture-path', WRANGLER_LOG: 'error', WRANGLER_LOG_SANITIZE: 'true', WRANGLER_WRITE_LOGS: 'false', WRANGLER_SEND_METRICS: 'false',
    });
  });
});

describe('Gmail OAuth setup', () => {
  it('parses defaults and explicit credential paths', () => {
    expect(parseGmailArgs([])).toEqual({ client: '.wrangler/google-oauth-client.json', output: '.wrangler/gmail-secrets.json', help: false });
    expect(parseGmailArgs(['--client', '.wrangler/client.json', '--output', '.wrangler/output.json', '--help'])).toEqual({ client: '.wrangler/client.json', output: '.wrangler/output.json', help: true });
  });

  it.each([['--client'], ['--output', '--help'], ['--unknown'], ['--help', '--help'], ['--client', 'a', '--client', 'b']])('rejects ambiguous Gmail arguments', (args) => {
    expect(() => parseGmailArgs(args)).toThrow();
  });

  it('accepts only a Desktop OAuth client with safe credentials', () => {
    expect(desktopClient({ installed: { client_id: testClient.clientId, client_secret: testClient.clientSecret } })).toEqual(testClient);
    for (const value of [null, { web: { client_id: testClient.clientId, client_secret: 'fixture' } }, { installed: { client_id: 'invalid', client_secret: 'fixture' } }, { installed: { client_id: testClient.clientId, client_secret: '\nfixture' } }]) {
      expect(() => desktopClient(value)).toThrow('Google OAuth Desktop app client');
    }
  });

  it('generates unpredictable PKCE values and binds the consent URL to the sender and loopback callback', () => {
    const pkce = createPkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pkce.state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pkce.challenge).toBe(createHash('sha256').update(pkce.verifier).digest('base64url'));
    expect(createPkce().state).not.toBe(pkce.state);
    const redirectUri = 'http://127.0.0.1:12345/oauth/callback';
    const url = new URL(authorizationUrl(testClient.clientId, redirectUri, pkce));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: testClient.clientId, redirect_uri: redirectUri, response_type: 'code', access_type: 'offline', prompt: 'consent', login_hint: GMAIL_SENDER, state: pkce.state, code_challenge: pkce.challenge, code_challenge_method: 'S256' });
    expect(new Set(url.searchParams.get('scope')!.split(' '))).toEqual(new Set(['openid', 'email', GMAIL_SCOPE]));
    expect(url.toString()).not.toContain(testClient.clientSecret);
  });

  it('keeps the callback open after invalid local requests and accepts one valid code', async () => {
    const callback = await startCallback('fixture-state', { timeoutMs: 3000 });
    callbacks.push(callback);
    expect(new URL(callback.redirectUri).hostname).toBe('127.0.0.1');
    expect((await localCallback(callback, { state: 'wrong', code: 'fixture-code' })).status).toBe(400);
    expect((await localCallback(callback, { state: 'fixture-state', code: 'fixture-code' }, { method: 'POST' })).status).toBe(400);
    expect((await localCallback(callback, { state: 'fixture-state', code: 'fixture-code' }, { path: '/other' })).status).toBe(404);
    expect((await localCallback(callback, { state: 'fixture-state' })).status).toBe(400);
    const response = await localCallback(callback, { state: 'fixture-state', code: 'fixture-code' });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toBe("default-src 'none'");
    expect(response.text).not.toContain('fixture-code');
    await expect(callback.code).resolves.toBe('fixture-code');
  });

  it('rejects duplicate state and code parameters without completing the callback', async () => {
    const callback = await startCallback('fixture-state', { timeoutMs: 3000 });
    callbacks.push(callback);
    const url = new URL(callback.redirectUri);
    for (const query of ['state=fixture-state&state=fixture-state&code=x', 'state=fixture-state&code=x&code=y']) {
      url.search = query;
      const response = await new Promise<number>((resolveRequest, reject) => {
        const req = request(url, { agent: false }, (res) => { res.resume(); res.on('end', () => resolveRequest(res.statusCode!)); });
        req.on('error', reject);
        req.end();
      });
      expect(response).toBe(400);
    }
    await localCallback(callback, { state: 'fixture-state', code: 'accepted' });
    await expect(callback.code).resolves.toBe('accepted');
  });

  it('handles denied consent, cancellation and timeout without hanging', async () => {
    const denied = await startCallback('fixture-state', { timeoutMs: 3000 });
    callbacks.push(denied);
    expect((await localCallback(denied, { state: 'fixture-state', error: 'access_denied' })).status).toBe(400);
    await expect(denied.code).rejects.toThrow('denied or cancelled');
    const cancelled = await startCallback('fixture-state', { timeoutMs: 3000 });
    callbacks.push(cancelled);
    cancelled.close();
    await expect(cancelled.code).rejects.toThrow('was stopped');
    const expired = await startCallback('fixture-state', { timeoutMs: 10 });
    callbacks.push(expired);
    await expect(expired.code).rejects.toThrow('timed out');
  });

  it('parses bounded Google JSON while preventing redirects and supplying an abort signal', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(googleResponse({ ok: true }));
    await expect(googleJson('https://fixture.test', { method: 'POST' }, { fetchImpl })).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith('https://fixture.test', expect.objectContaining({ method: 'POST', redirect: 'error', signal: expect.any(AbortSignal) }));
  });

  it.each([null, [], 1, 'plain text'])('rejects non-object Google JSON', async (value) => {
    await expect(googleJson('https://fixture.test', {}, { fetchImpl: vi.fn().mockResolvedValue(googleResponse(value)) })).rejects.toThrow('Response details were suppressed.');
  });

  it('redacts provider, transport and parse errors', async () => {
    for (const fetchImpl of [vi.fn().mockRejectedValue(new Error('fixture-private-provider-data')), vi.fn().mockResolvedValue(new Response('fixture-private-provider-data', { status: 400 })), vi.fn().mockResolvedValue(new Response('fixture-private-provider-data'))]) {
      await expect(googleJson('https://fixture.test', {}, { fetchImpl })).rejects.toThrow('Google OAuth request failed. Check the Desktop client, consent configuration, and network connection. Response details were suppressed.');
    }
  });

  it('rejects declared and streamed oversized Google responses and cancels an overflowing stream', async () => {
    const declared = new Response('{}', { headers: { 'Content-Length': '65537' } });
    await expect(googleJson('https://fixture.test', {}, { fetchImpl: vi.fn().mockResolvedValue(declared) })).rejects.toThrow('Google OAuth request failed');
    const cancel = vi.fn();
    const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(65537)); }, cancel });
    await expect(googleJson('https://fixture.test', {}, { fetchImpl: vi.fn().mockResolvedValue(new Response(body)) })).rejects.toThrow('Google OAuth request failed');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('aborts a stalled Google request and returns a redacted timeout failure', async () => {
    const fetchImpl = vi.fn((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('fixture-transport-details')), { once: true });
    }));
    await expect(googleJson('https://fixture.test', {}, { fetchImpl, timeoutMs: 10 })).rejects.toThrow('Google OAuth request failed');
    expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('exchanges the PKCE code, checks verified identity and returns only the four secrets', async () => {
    const fetchImpl = exchangeFetch(validToken({ scope: `openid ${EMAIL_SCOPE} ${GMAIL_SCOPE}`, token_type: 'BEARER' }), { email: GMAIL_SENDER.toUpperCase(), email_verified: true });
    await expect(exchangeAuthorization(testClient, 'fixture-code', 'http://127.0.0.1:12345/oauth/callback', 'fixture-verifier', { fetchImpl })).resolves.toEqual(testSecrets);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [tokenUrl, options] = fetchImpl.mock.calls[0];
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    expect(options.method).toBe('POST');
    expect(Object.fromEntries(options.body)).toEqual({ code: 'fixture-code', client_id: testClient.clientId, client_secret: testClient.clientSecret, redirect_uri: 'http://127.0.0.1:12345/oauth/callback', grant_type: 'authorization_code', code_verifier: 'fixture-verifier' });
    expect(fetchImpl.mock.calls[1]).toEqual(['https://openidconnect.googleapis.com/v1/userinfo', expect.objectContaining({ headers: { Authorization: 'Bearer fixture-access-token' } })]);
  });

  it.each([{ access_token: '' }, { access_token: 'unsafe\nheader' }, { refresh_token: '' }, { token_type: 'Basic' }, { token_type: undefined }, { token_type: 42 }, { token_type: {} }])('rejects incomplete or unsafe tokens before identity lookup', async (overrides) => {
    const fetchImpl = exchangeFetch(validToken(overrides));
    await expect(exchangeAuthorization(testClient, 'fixture-code', 'http://127.0.0.1:12345/oauth/callback', 'fixture-verifier', { fetchImpl })).rejects.toThrow('required access and refresh tokens');
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it.each([GMAIL_SCOPE, 'openid email', `email ${GMAIL_SCOPE}`, `openid ${GMAIL_SCOPE}`, undefined])('requires both Gmail send and identity scopes', async (scope) => {
    const fetchImpl = exchangeFetch(validToken({ scope }));
    await expect(exchangeAuthorization(testClient, 'fixture-code', 'http://127.0.0.1:12345/oauth/callback', 'fixture-verifier', { fetchImpl })).rejects.toThrow('Gmail send and email identity scopes');
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it.each([{ email: 'someone@example.test', email_verified: true }, { email: GMAIL_SENDER, email_verified: false }, { email: GMAIL_SENDER, email_verified: 'true' }, { email_verified: true }])('rejects an unverified or unintended sender identity', async (identity) => {
    await expect(exchangeAuthorization(testClient, 'fixture-code', 'http://127.0.0.1:12345/oauth/callback', 'fixture-verifier', { fetchImpl: exchangeFetch(validToken(), identity) })).rejects.toThrow(`verified Google account ${GMAIL_SENDER}`);
  });
});

describe('Gmail browser opening', () => {
  const url = authorizationUrl(testClient.clientId, 'http://127.0.0.1:12345/oauth/callback', {
    state: 'fixture-state', challenge: 'fixture-challenge',
  });

  function browserProcess() {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
    const spawnImpl = vi.fn(() => child);
    return { child, spawnImpl };
  }

  it.each([
    ['win32', 'rundll32.exe', ['url.dll,FileProtocolHandler', url]],
    ['darwin', 'open', [url]],
    ['linux', 'xdg-open', [url]],
  ])('opens on %s with structured arguments and no shell', async (platform, executable, args) => {
    const { child, spawnImpl } = browserProcess();
    const opened = openAuthorizationUrl(url, { platform, spawnImpl });
    expect(spawnImpl).toHaveBeenCalledExactlyOnceWith(executable, args, {
      shell: false, stdio: 'ignore', windowsHide: true, detached: true,
    });
    expect(child.unref).toHaveBeenCalledOnce();
    child.emit('exit', 0);
    await expect(opened).resolves.toBe(true);
  });

  it.each([
    'not a URL', 'file:///C:/private', 'https://example.test/o/oauth2/v2/auth',
    'http://accounts.google.com/o/oauth2/v2/auth',
    'https://accounts.google.com/another-path',
    'https://user:password@accounts.google.com/o/oauth2/v2/auth',
  ])('does not dispatch an untrusted target: %s', async (target) => {
    const { spawnImpl } = browserProcess();
    await expect(openAuthorizationUrl(target, { platform: 'win32', spawnImpl })).resolves.toBe(false);
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it('passes shell metacharacters only as part of the URL argument', async () => {
    const target = new URL(url);
    target.searchParams.set('state', 'fixture & echo $(private) `private` "quoted"');
    const { child, spawnImpl } = browserProcess();
    const opened = openAuthorizationUrl(target.toString(), { platform: 'win32', spawnImpl });
    expect(spawnImpl.mock.calls[0][1]).toEqual(['url.dll,FileProtocolHandler', target.toString()]);
    expect(spawnImpl.mock.calls[0][2].shell).toBe(false);
    child.emit('exit', 0);
    await expect(opened).resolves.toBe(true);
  });

  it('returns a manual fallback when the platform has no supported opener', async () => {
    const { spawnImpl } = browserProcess();
    await expect(openAuthorizationUrl(url, { platform: 'unsupported', spawnImpl })).resolves.toBe(false);
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it('handles synchronous and asynchronous spawn failures without leaking their details', async () => {
    const spawnImpl = vi.fn(() => { throw new Error('fixture-private-process-details'); });
    await expect(openAuthorizationUrl(url, { spawnImpl })).resolves.toBe(false);
    const failed = browserProcess();
    const opened = openAuthorizationUrl(url, { spawnImpl: failed.spawnImpl });
    failed.child.emit('error', new Error('fixture-private-process-details'));
    await expect(opened).resolves.toBe(false);
    failed.child.emit('exit', 0);
  });

  it.each([1, null])('handles a failed or signalled opener exit: %s', async (exitCode) => {
    const { child, spawnImpl } = browserProcess();
    const opened = openAuthorizationUrl(url, { spawnImpl });
    child.emit('exit', exitCode);
    await expect(opened).resolves.toBe(false);
  });

  it('stops waiting for a stalled opener without killing the browser or exposing a late error', async () => {
    const { child, spawnImpl } = browserProcess();
    await expect(openAuthorizationUrl(url, { spawnImpl, timeoutMs: 10 })).resolves.toBe(false);
    expect(child.kill).not.toHaveBeenCalled();
    expect(() => child.emit('error', new Error('fixture-late-process-details'))).not.toThrow();
  });

  it.each([true, false, 'throws'])('keeps the manual link and callback flow available when the opener result is %s', async (result) => {
    const log = vi.fn();
    const openBrowser = vi.fn(async (target) => {
      expect(log.mock.calls[1]).toEqual([target]);
      if (result === 'throws') throw new Error('fixture-private-process-details');
      return result;
    });
    await expect(promptGmailAuthorization(url, { log, openBrowser })).resolves.toBeUndefined();
    expect(openBrowser).toHaveBeenCalledExactlyOnceWith(url);
    expect(log.mock.calls[0][0]).toContain(GMAIL_SENDER);
    expect(log.mock.calls[1]).toEqual([url]);
    expect(log.mock.calls.flat().join('\n')).not.toContain('fixture-private-process-details');
    expect(log.mock.calls.flat().join('\n').includes('If the browser did not open')).toBe(result !== true);
  });
});

describe('auth provisioning', () => {
  it('defaults to review mode and parses selected actions', () => {
    expect(parseProvisionArgs([])).toEqual({ apply: false, migrate: false, secrets: undefined, config: 'wrangler.jsonc', help: false });
    expect(parseProvisionArgs(['--apply', '--migrate', '--secrets', '.wrangler/gmail-secrets.json', '--config', 'custom.jsonc', '--help'])).toEqual({ apply: true, migrate: true, secrets: '.wrangler/gmail-secrets.json', config: 'custom.jsonc', help: true });
  });

  it.each([['--secrets'], ['--config', '--apply'], ['--unknown'], ['--apply', '--apply'], ['--secrets', 'a', '--secrets', 'b']])('rejects ambiguous provisioning arguments', (args) => {
    expect(() => parseProvisionArgs(args)).toThrow();
  });

  it('plans a new database or reuses a validated database UUID', () => {
    const options = parseProvisionArgs(['--migrate', '--secrets', '.wrangler/gmail-secrets.json']);
    expect(provisioningPlan(testConfig, options)).toEqual({ worker: 'monotap-fixture', database: 'monotap-auth-fixture', databaseId: undefined, create: true, migrate: true, uploadSecrets: true });
    expect(provisioningPlan({ ...testConfig, d1_databases: [{ ...testConfig.d1_databases[0], database_id: databaseId }] }, options)).toMatchObject({ create: false, databaseId });
  });

  it.each([null, {}, { ...testConfig, name: 'invalid_worker' }, { ...testConfig, d1_databases: [] }, { ...testConfig, d1_databases: [...testConfig.d1_databases, ...testConfig.d1_databases] }, { ...testConfig, d1_databases: [{ binding: 'AUTH_DB', database_name: '../invalid' }] }, { ...testConfig, d1_databases: [{ ...testConfig.d1_databases[0], database_id: 'invalid' }] }])('rejects invalid Worker and database configurations', (config) => {
    expect(() => provisioningPlan(config, parseProvisionArgs([]))).toThrow();
  });

  it('reviews all selected actions without invoking the runner or logging secret values', async () => {
    const root = await provisionFixture();
    const run = vi.fn();
    const log = vi.fn();
    const plan = await provision(parseProvisionArgs(['--migrate', '--secrets', '.wrangler/gmail-secrets.json']), { root, run, log });
    expect(plan).toMatchObject({ create: true, migrate: true, uploadSecrets: true });
    expect(run).not.toHaveBeenCalled();
    const output = log.mock.calls.flat().join('\n');
    expect(output).toContain('Review only.');
    expect(output).toContain(SECRET_KEYS.join(', '));
    expect(output).not.toContain(testSecrets.GMAIL_CLIENT_SECRET);
    expect(output).not.toContain(testSecrets.GMAIL_REFRESH_TOKEN);
  });

  it('applies creation, migrations and secret upload in order with credentials only on stdin', async () => {
    const root = await provisionFixture();
    const run = vi.fn().mockResolvedValue(undefined);
    const log = vi.fn();
    await provision(parseProvisionArgs(['--apply', '--migrate', '--secrets', '.wrangler/gmail-secrets.json']), { root, run, log });
    const configPath = join(root, 'wrangler.jsonc');
    expect(run.mock.calls).toEqual([
      [['d1', 'create', 'monotap-auth-fixture', '--location', 'apac', '--update-config', '--binding', 'AUTH_DB', '--config', configPath], { root }],
      [['d1', 'migrations', 'apply', 'AUTH_DB', '--remote', '--config', configPath], { root }],
      [['secret', 'bulk', '--name', 'monotap-fixture', '--config', configPath], { root, input: JSON.stringify(testSecrets) }],
    ]);
    expect(JSON.stringify(run.mock.calls.map(([args]) => args))).not.toContain(testSecrets.GMAIL_CLIENT_SECRET);
    expect(log.mock.calls.flat().join('\n')).not.toContain(testSecrets.GMAIL_REFRESH_TOKEN);
  });

  it('skips creation for an existing database and skips unselected actions', async () => {
    const root = await provisionFixture({ ...testConfig, d1_databases: [{ ...testConfig.d1_databases[0], database_id: databaseId }] });
    const run = vi.fn().mockResolvedValue(undefined);
    await provision(parseProvisionArgs(['--apply']), { root, run, log: vi.fn() });
    expect(run).not.toHaveBeenCalled();
    await provision(parseProvisionArgs(['--apply', '--migrate']), { root, run, log: vi.fn() });
    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0][0].slice(0, 3)).toEqual(['d1', 'migrations', 'apply']);
  });

  it('reuses the configured sender variable and uploads only the three credential secrets', async () => {
    const config = { ...testConfig, vars: { GMAIL_SENDER }, d1_databases: [{ ...testConfig.d1_databases[0], database_id: databaseId }] };
    const root = await provisionFixture(config);
    const run = vi.fn().mockResolvedValue(undefined);
    const log = vi.fn();
    await provision(parseProvisionArgs(['--apply', '--secrets', '.wrangler/gmail-secrets.json']), { root, run, log });
    const { GMAIL_SENDER: _sender, ...credentials } = testSecrets;
    expect(run.mock.calls).toEqual([
      [['secret', 'bulk', '--name', 'monotap-fixture', '--config', join(root, 'wrangler.jsonc')], { root, input: JSON.stringify(credentials) }],
    ]);
    expect(JSON.parse(await readFile(join(root, '.wrangler', 'gmail-secrets.json'), 'utf8'))).toEqual(testSecrets);
    expect(log.mock.calls.flat().join('\n')).toContain(Object.keys(credentials).join(', '));
    expect(log.mock.calls.flat().join('\n')).not.toContain(testSecrets.GMAIL_REFRESH_TOKEN);
  });

  it('rejects a conflicting configured sender before any remote action', async () => {
    const config = { ...testConfig, vars: { GMAIL_SENDER: 'conflicting@example.test' } };
    const root = await provisionFixture(config);
    const run = vi.fn();
    await expect(provision(parseProvisionArgs(['--apply', '--migrate', '--secrets', '.wrangler/gmail-secrets.json']), { root, run, log: vi.fn() })).rejects.toThrow('GMAIL_SENDER in Wrangler vars must match the private credential file.');
    expect(run).not.toHaveBeenCalled();
  });

  it('validates every secret before any selected remote action', async () => {
    const root = await provisionFixture(testConfig, { ...testSecrets, GMAIL_REFRESH_TOKEN: null });
    const run = vi.fn();
    const log = vi.fn();
    await expect(provision(parseProvisionArgs(['--apply', '--migrate', '--secrets', '.wrangler/gmail-secrets.json']), { root, run, log })).rejects.toThrow('Invalid GMAIL_REFRESH_TOKEN');
    expect(run).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it.each([1, 2])('halts subsequent remote actions when action %i fails', async (failedAction) => {
    const root = await provisionFixture();
    const run = vi.fn();
    for (let i = 1; i < failedAction; i++) run.mockResolvedValueOnce(undefined);
    run.mockRejectedValueOnce(new Error('fixture runner failed'));
    await expect(provision(parseProvisionArgs(['--apply', '--migrate', '--secrets', '.wrangler/gmail-secrets.json']), { root, run, log: vi.fn() })).rejects.toThrow('fixture runner failed');
    expect(run).toHaveBeenCalledTimes(failedAction);
  });
});
