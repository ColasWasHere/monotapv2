import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Live checks print only outcomes. Credentials and session tokens stay in memory.
const credentialPath = process.argv[2] ?? '.wrangler/admin-v21-accounts.json';
const credentials = JSON.parse(await readFile(credentialPath, 'utf8'));
const origin = 'https://monotapv2.pages.dev';
const accounts = Object.fromEntries(credentials.accounts.map(account => [account.role === 'admin' ? 'admin' : 'test', account]));
const sessions = [];
async function api(path, { data, session, client = 'web' } = {}) {
  const headers = { Origin: client === 'native' ? 'https://localhost' : origin };
  if (data) headers['Content-Type'] = 'application/json';
  if (session?.client === 'native') headers.Authorization = `Bearer ${session.token}`;
  if (session?.client === 'web') headers.Cookie = session.cookie;
  const response = await fetch(origin + path, { method: data ? 'POST' : 'GET', headers, body: data ? JSON.stringify(data) : undefined });
  let value;
  try { value = await response.json(); } catch { value = null; }
  return { response, value };
}
async function login(account, client) {
  const result = await api('/api/auth/login', { data: { email: account.username, password: account.password, ...(client === 'native' ? { client } : {}) }, client });
  assert.equal(result.response.status, 200, 'live login');
  assert.equal(result.value.user.role, account.role, 'server account role');
  assert.equal(result.value.user.username, account.username, 'school username');
  const session = { client, token: result.value.token, cookie: result.response.headers.get('set-cookie')?.split(';')[0] };
  if (client === 'web') assert.ok(/HttpOnly; Secure; SameSite=Lax/.test(result.response.headers.get('set-cookie') ?? ''), 'secure session cookie');
  sessions.push(session);
  return session;
}
try {
  const admin = await login(accounts.admin, 'web');
  const testWeb = await login(accounts.test, 'web');
  const testNative = await login(accounts.test, 'native');
  assert.equal((await api('/api/admin/dashboard')).response.status, 401, 'signed-out administrator denial');
  for (const session of [testWeb, testNative]) {
    assert.equal((await api('/api/admin/dashboard', { session, client: session.client })).response.status, 403, 'ordinary account admin denial');
    assert.equal((await api('/api/admin/call-grants', { session, client: session.client, data: { userId: accounts.test.id, amount: 1, reason: 'Unauthorized test' } })).response.status, 403, 'ordinary account write denial');
  }
  const dashboard = await api('/api/admin/dashboard', { session: admin });
  assert.equal(dashboard.response.status, 200);
  assert.ok(dashboard.value.stats.admins >= 1 && dashboard.value.stats.testAccounts >= 1);
  const users = await api('/api/admin/users?q=' + encodeURIComponent(accounts.test.username), { session: admin });
  assert.equal(users.response.status, 200);
  const testUser = users.value.users.find(user => user.id === accounts.test.id);
  assert.ok(testUser?.isTest && testUser.role === 'user');
  assert.ok(!('password_hash' in testUser));
  const before = await api('/api/auth/call-access', { session: testWeb });
  const grant = await api('/api/admin/call-grants', { session: admin, data: { userId: accounts.test.id, amount: 1, reason: 'Release verification: shared call allowance' } });
  assert.equal(grant.response.status, 200, 'live call giver');
  for (const session of [testWeb, testNative]) {
    const allowance = await api('/api/auth/call-access', { session, client: session.client });
    assert.equal(allowance.value.remaining, before.value.remaining + 1, 'cross-device grant');
  }
  const audit = await api('/api/admin/dashboard', { session: admin });
  assert.ok(audit.value.recentActivity.some(item => item.action === 'call-grant' && item.reason === 'Release verification: shared call allowance'));
  for (const duplicate of [
    { email: accounts.test.username.toUpperCase(), name: 'Release Unique Name' },
    { email: `release-check-${Date.now()}`, name: '  ' + accounts.admin.name.toUpperCase() + '  ' },
  ]) {
    const result = await api('/api/auth/signup', { data: { ...duplicate, password: accounts.test.password } });
    assert.equal(result.response.status, 409, 'live duplicate account rejection');
  }
  const revoke = await api('/api/admin/sessions/revoke', { session: admin, data: { userId: accounts.test.id, reason: 'Release verification: session revocation' } });
  assert.equal(revoke.response.status, 200);
  for (const session of [testWeb, testNative]) assert.equal((await api('/api/auth/session', { session, client: session.client })).response.status, 401, 'revoked session');
  const adminRedirect = await fetch(origin + '/admin', { redirect: 'manual' });
  assert.equal(adminRedirect.status, 302, 'admin route redirect');
  assert.equal(new URL(adminRedirect.headers.get('location'), origin).hash, '#/admin', 'admin destination retained');
  const page = await fetch(origin + '/admin');
  assert.equal(page.status, 200, 'admin route shell');
  assert.match(await page.text(), /monotapmain-/);
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  for (const name of ['monotap-original-logo.png', 'monotap-android.apk']) {
    const response = await fetch(origin + '/downloads/' + name);
    assert.equal(response.status, 200, 'published download');
    assert.equal(digest(new Uint8Array(await response.arrayBuffer())), digest(await readFile('public/downloads/' + name)), 'published file identity');
  }
  console.log('PASS: secure web/native login, unique account names/usernames, admin read/write denial, audited call grant across devices, session revocation, admin route, and matching APK/logo downloads. No calls were placed or consumed.');
} finally {
  for (const session of sessions) await api('/api/auth/logout', { session, client: session.client, data: {} }).catch(() => {});
}
