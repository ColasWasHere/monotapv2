import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
  native: true,
  token: null as string | null,
  read: vi.fn<() => Promise<string | null>>(),
  save: vi.fn<(token: string) => Promise<void>>(),
  clear: vi.fn<() => Promise<void>>(),
}));

vi.mock('../../native/monotap', () => ({
  isNativeApp: () => storage.native,
  getNativeSession: storage.read,
  setNativeSession: storage.save,
  clearNativeSession: storage.clear,
}));

const session = {
  user: { id: 'user-1', name: 'Davie', email: 'davie@ortigas-cainta.sti.edu.ph' },
  expiresAt: '2026-12-01T00:00:00.000Z',
};
const fetchMock = vi.fn<typeof fetch>();
const response = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { 'Content-Type': 'application/json' },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  storage.native = true;
  storage.token = 'old-token';
  storage.read.mockImplementation(async () => storage.token);
  storage.save.mockImplementation(async (token) => { storage.token = token; });
  storage.clear.mockImplementation(async () => { storage.token = null; });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('native authentication storage', () => {
  it('preserves a newly authenticated token after an older session request expires', async () => {
    const expired = deferred<Response>();
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/session')
      ? expired.promise : response({ ...session, token: 'new-token' }));
    const auth = await import('./auth');
    const oldRequest = auth.getSession();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ Authorization: 'Bearer old-token' });

    expect(await auth.login('davie', 'test-password')).toEqual(session);
    expired.resolve(response({ error: 'Expired' }, 401));
    expect(await oldRequest).toBeNull();
    expect(storage.token).toBe('new-token');
    expect(storage.clear).not.toHaveBeenCalled();
  });

  it('preserves a newly authenticated token when an older logout finishes', async () => {
    const loggedOut = deferred<Response>();
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/logout')
      ? loggedOut.promise : response({ ...session, token: 'new-token' }));
    const auth = await import('./auth');
    const oldLogout = auth.logout();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    await auth.login('davie', 'test-password');

    loggedOut.resolve(response({ ok: true }));
    await oldLogout;
    expect(storage.token).toBe('new-token');
    expect(storage.clear).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer old-token' });
  });

  it('clears the captured token when that session is still current', async () => {
    fetchMock.mockResolvedValue(response({ error: 'Expired' }, 401));
    const auth = await import('./auth');
    expect(await auth.getSession()).toBeNull();
    expect(storage.token).toBeNull();
    expect(storage.clear).toHaveBeenCalledOnce();
  });

  it('uses a captured empty session without rereading a newer token', async () => {
    storage.read.mockImplementationOnce(async () => {
      storage.token = 'new-token';
      return null;
    });
    fetchMock.mockResolvedValue(response({ error: 'No session' }, 401));
    const auth = await import('./auth');
    expect(await auth.getSession()).toBeNull();
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({});
    expect(storage.read).toHaveBeenCalledOnce();
    expect(storage.clear).not.toHaveBeenCalled();
    expect(storage.token).toBe('new-token');
  });

  it('serializes compare-and-clear with a concurrent authenticated token write', async () => {
    const expired = deferred<Response>();
    const verified = deferred<Response>();
    const cleared = deferred<void>();
    storage.clear.mockImplementation(async () => {
      await cleared.promise;
      storage.token = null;
    });
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/session')
      ? expired.promise : verified.promise);
    const auth = await import('./auth');
    const oldRequest = auth.getSession();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const verification = auth.login('davie', 'test-password');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expired.resolve(response({ error: 'Expired' }, 401));
    await vi.waitFor(() => expect(storage.clear).toHaveBeenCalledOnce());
    verified.resolve(response({ ...session, token: 'new-token' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(storage.save).not.toHaveBeenCalled();

    cleared.resolve();
    expect(await oldRequest).toBeNull();
    expect(await verification).toEqual(session);
    expect(storage.token).toBe('new-token');
    expect(storage.save).toHaveBeenCalledWith('new-token');
  });

  it('revokes the newly issued token when secure persistence fails', async () => {
    storage.save.mockRejectedValueOnce(new Error('Keychain unavailable'));
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/login')
      ? response({ ...session, token: 'new-token' }) : response({ ok: true }));
    const auth = await import('./auth');
    await expect(auth.login('davie', 'test-password')).rejects.toThrow('securely save');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/logout$/);
    expect(fetchMock.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'Bearer new-token' });
    expect(storage.token).toBe('old-token');
    expect(storage.read).toHaveBeenCalledOnce();
    expect(storage.clear).not.toHaveBeenCalled();
  });

  it('still reports persistence failure if revoking the issued token fails', async () => {
    storage.save.mockRejectedValueOnce(new Error('Keychain unavailable'));
    fetchMock.mockResolvedValueOnce(response({ ...session, token: 'new-token' }))
      .mockRejectedValueOnce(new Error('Offline'));
    const auth = await import('./auth');
    await expect(auth.login('davie', 'test-password')).rejects.toThrow('securely save');
    expect(storage.token).toBe('old-token');
  });

  it('recovers the storage queue after a read failure', async () => {
    storage.read.mockRejectedValueOnce(new Error('Keystore unavailable'));
    fetchMock.mockResolvedValue(response(session));
    const auth = await import('./auth');
    await expect(auth.getSession()).rejects.toThrow('Keystore unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await auth.getSession()).toEqual(session);
    expect(storage.read).toHaveBeenCalledTimes(2);
  });

  it('recovers the storage queue after a write failure', async () => {
    storage.save.mockRejectedValueOnce(new Error('Keystore unavailable'));
    fetchMock.mockImplementation(async (url) => String(url).endsWith('/login')
      ? response({ ...session, token: 'new-token' }) : response({ ok: true }));
    const auth = await import('./auth');
    await expect(auth.login('davie', 'test-password')).rejects.toThrow('securely save');
    expect(await auth.login('davie', 'test-password')).toEqual(session);
    expect(storage.token).toBe('new-token');
    expect(storage.save).toHaveBeenCalledTimes(2);
  });

  it('preserves the stored token on network and server failures', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(response({ error: 'Service unavailable' }, 503));
    const auth = await import('./auth');
    await expect(auth.getSession()).rejects.toThrow('internet connection');
    await expect(auth.getSession()).rejects.toThrow('Service unavailable');
    expect(storage.token).toBe('old-token');
    expect(storage.clear).not.toHaveBeenCalled();
  });

  it('rejects native login responses that omit a session token', async () => {
    fetchMock.mockResolvedValue(response(session));
    const auth = await import('./auth');
    await expect(auth.login('davie', 'test-password')).rejects.toThrow('could not save');
    expect(storage.token).toBe('old-token');
    expect(storage.save).not.toHaveBeenCalled();
  });
});

describe('web authentication', () => {
  it('uses the authenticated cookie for protected admin tools and preserves role data', async () => {
    storage.native = false;
    const admin = { ...session, user: { ...session.user, role: 'admin', username: 'davie', isTest: false } };
    fetchMock.mockResolvedValueOnce(response(admin))
      .mockResolvedValueOnce(response({ users: [] }))
      .mockResolvedValueOnce(response({ ok: true, bonusCalls: 4 }));
    const auth = await import('./auth');
    expect((await auth.getSession())?.user.role).toBe('admin');
    await auth.getAdminUsers('a+b & name');
    await auth.grantCalls('user-2', 4, 'School support');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/admin/users?q=a%2Bb%20%26%20name');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/admin/call-grants');
    expect(fetchMock.mock.calls[2][1]?.credentials).toBe('include');
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toEqual({ userId: 'user-2', amount: 4, reason: 'School support' });
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('surfaces a server denial from admin endpoints without accepting a role override', async () => {
    storage.native = false;
    fetchMock.mockResolvedValue(response({ error: 'Admin access required.' }, 403));
    const auth = await import('./auth');
    await expect(auth.getAdminDashboard()).rejects.toMatchObject({ status: 403 });
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({});
  });

  it('uses cookies without accessing native storage', async () => {
    storage.native = false;
    fetchMock.mockResolvedValueOnce(response(session))
      .mockResolvedValueOnce(response(session))
      .mockResolvedValueOnce(response({ ok: true }));
    const auth = await import('./auth');
    expect(await auth.getSession()).toEqual(session);
    expect(await auth.login('davie', 'test-password')).toEqual(session);
    await auth.logout();
    expect(storage.read).not.toHaveBeenCalled();
    expect(storage.save).not.toHaveBeenCalled();
    expect(storage.clear).not.toHaveBeenCalled();
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toMatch(/^\/api\/auth\//);
      expect(init?.credentials).toBe('include');
      expect(init?.headers).not.toHaveProperty('Authorization');
      expect(init?.cache).toBe('no-store');
    }
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ email: 'davie@ortigas-cainta.sti.edu.ph', password: 'test-password' });
  });
});

describe('school email validation', () => {
  it('normalizes short school usernames and preserves full email domains for validation', async () => {
    const { normalizeSchoolEmail, isSchoolEmail } = await import('./auth');
    expect(normalizeSchoolEmail('  VALENCIA.447728  ')).toBe('valencia.447728@ortigas-cainta.sti.edu.ph');
    expect(normalizeSchoolEmail(' STUDENT@GMAIL.COM ')).toBe('student@gmail.com');
    expect(isSchoolEmail(normalizeSchoolEmail('student@gmail.com'))).toBe(false);
    expect(isSchoolEmail(normalizeSchoolEmail(''))).toBe(false);
  });
  it('accepts the configured domain, surrounding spaces, and a 64-character local part', async () => {
    const { isSchoolEmail } = await import('./auth');
    for (const email of ['  DAVIE@ORTIGAS-CAINTA.STI.EDU.PH  ', 'first.last+tag@ortigas-cainta.sti.edu.ph', `${'a'.repeat(64)}@ortigas-cainta.sti.edu.ph`]) {
      expect(isSchoolEmail(email)).toBe(true);
    }
  });

  it('rejects malformed, oversized, non-ASCII, and other-domain emails', async () => {
    const { isSchoolEmail } = await import('./auth');
    for (const email of ['', '@ortigas-cainta.sti.edu.ph', 'a..b@ortigas-cainta.sti.edu.ph', '.a@ortigas-cainta.sti.edu.ph',
      'a.@ortigas-cainta.sti.edu.ph', 'a@@ortigas-cainta.sti.edu.ph', 'a@sti.edu.ph', 'a@sub.ortigas-cainta.sti.edu.ph',
      'a@ortigas-cainta.sti.edu.ph.evil.test', 'a b@ortigas-cainta.sti.edu.ph', 'davié@ortigas-cainta.sti.edu.ph',
      'a\0b@ortigas-cainta.sti.edu.ph', 'a\nb@ortigas-cainta.sti.edu.ph', `${'a'.repeat(65)}@ortigas-cainta.sti.edu.ph`]) {
      expect(isSchoolEmail(email), email).toBe(false);
    }
  });
});

