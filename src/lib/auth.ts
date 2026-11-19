import { clearNativeSession, getNativeSession, isNativeApp, setNativeSession } from '../../native/monotap';

export const ALLOWED_EMAIL_DOMAIN = 'ortigas-cainta.sti.edu.ph';
export function normalizeSchoolEmail(value: string) {
  const normalized = value.trim().toLowerCase();
  return normalized.includes('@') ? normalized : `${normalized}@${ALLOWED_EMAIL_DOMAIN}`;
}
export function isSchoolEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 254 || /[\u0000-\u001f\u007f]/.test(normalized)) return false;
  const parts = normalized.split('@');
  return parts.length === 2 && parts[0].length <= 64 &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(parts[0]) &&
    !parts[0].startsWith('.') && !parts[0].endsWith('.') && !parts[0].includes('..') &&
    parts[1] === ALLOWED_EMAIL_DOMAIN;
}
export type SubscriptionTier = 'free' | 'pro' | 'ultra';
export interface AuthUser { id: string; name: string; email: string; username?: string; role?: 'user' | 'admin' | 'monitor'; isTest?: boolean; tier?: SubscriptionTier; gradeYear?: string; section?: string }
export interface AuthSession { user: AuthUser; expiresAt: string }
export interface EmailChallenge { challengeId: string; email: string; kind: 'signup' | 'login'; expiresAt: number; resendAt: number }
export type AuthResult = AuthSession | EmailChallenge;
export function isEmailChallenge(result: AuthResult): result is EmailChallenge { return 'challengeId' in result; }
export function isAccountEmail(email: string) { return isSchoolEmail(email) || isSchoolEmail(email.trim().toLowerCase().replace(/@gmail\.com$/, `@${ALLOWED_EMAIL_DOMAIN}`)); }
export interface CallLocation { status: 'shared' | 'denied' | 'unavailable' | 'timeout'; latitude?: number; longitude?: number; accuracy?: number }
export interface CallAllowance { available: boolean; remaining: number; limit: number; bonusCalls?: number; serverNow: number; refreshAt: number | null; unlimited?: boolean; tier?: SubscriptionTier }
export interface AuthCapabilities { signup: boolean; login: boolean; verification: boolean; email: boolean; sms: false }

export class AuthError extends Error {
  constructor(message: string, public status: number, public callAccess?: CallAllowance) { super(message); }
}

const native = isNativeApp();
const apiBase = native ? 'https://monotapv2.pages.dev/api' : '/api';
export interface AdminUser extends AuthUser { username: string; role: 'user' | 'admin' | 'monitor'; isTest: boolean; createdAt: number; bonusCalls: number }
export interface AdminActivity { id: string; action: string; targetName: string; actorName: string; amount: number | null; reason: string; createdAt: number }
export interface AdminDashboard { stats: { accounts: number; admins: number; testAccounts: number; activeSessions: number; callsToday: number; bonusCalls: number }; recentActivity: AdminActivity[] }
export interface CallLocationReport { id: string; userName: string; username: string; email: string; createdAt: number; latitude: number | null; longitude: number | null; accuracy: number | null; locationStatus: CallLocation['status']; ip: string | null; city: string | null; region: string | null; country: string | null }
export interface DatabaseSection { section: string; columns: string[]; rows: Record<string, unknown>[]; page: number; total: number; hasMore: boolean }

// Keep compare-and-clear atomic with other storage work, including a newly verified session.
let nativeStorage = Promise.resolve();
function withNativeStorage<T>(operation: () => Promise<T>): Promise<T> {
  const result = nativeStorage.then(operation);
  nativeStorage = result.then(() => undefined, () => undefined);
  return result;
}
function readNativeToken() { return withNativeStorage(getNativeSession); }
function saveNativeToken(token: string) { return withNativeStorage(() => setNativeSession(token)); }
function clearNativeToken(token: string | null) {
  if (token === null) return Promise.resolve();
  return withNativeStorage(async () => {
    if (await getNativeSession() === token) await clearNativeSession();
  });
}

async function request<T>(path: string, body?: Record<string, unknown>, explicitToken?: string | null, area: 'auth' | 'admin' = 'auth'): Promise<T> {
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (native) {
    const token = explicitToken !== undefined ? explicitToken : await readNativeToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let response: Response;
  try {
    response = await fetch(`${apiBase}/${area}/${path}`, {
      method: body ? 'POST' : 'GET', headers,
      credentials: native ? 'omit' : 'include', cache: 'no-store',
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error('Monotap could not connect. Check your internet connection and try again.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new AuthError(payload?.error || 'Monotap is temporarily unavailable. Please try again.', response.status,
    typeof payload?.remaining === 'number' ? payload as CallAllowance : undefined);
  if (!payload) throw new Error('Monotap returned an unexpected response. Please try again.');
  return payload as T;
}

export async function getSession(): Promise<AuthSession | null> {
  const token = native ? await readNativeToken() : undefined;
  try { return await request<AuthSession>('session', undefined, token); }
  catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      if (native) await clearNativeToken(token ?? null);
      return null;
    }
    throw error;
  }
}

export function getCapabilities() { return request<AuthCapabilities>('capabilities'); }

async function authenticate(path: 'login' | 'signup' | 'verify', data: Record<string, unknown>): Promise<AuthResult> {
  const result = await request<AuthResult & { token?: string }>(path, { ...data, ...(native ? { client: 'native' } : {}) });
  if (isEmailChallenge(result)) return result;
  if (native) {
    if (!result.token) throw new Error('Monotap could not save this session. Please log in again.');
    try { await saveNativeToken(result.token); }
    catch {
      await request('logout', {}, result.token).catch(() => {});
      throw new Error('Monotap could not securely save this session. Please log in again.');
    }
  }
  return { user: result.user, expiresAt: result.expiresAt };
}
export function login(email: string, password: string) {
  return authenticate('login', { email: normalizeSchoolEmail(email), password });
}
export function signup(name: string, email: string, password: string, gradeYear?: string, section?: string) {
  return authenticate('signup', { name: name.normalize('NFKC').trim().replace(/\s+/gu, ' '), email: normalizeSchoolEmail(email), password, ...(gradeYear ? { gradeYear } : {}), ...(section ? { section } : {}) });
}
export function requestEmailLogin(email: string) { return authenticate('login', { email: normalizeSchoolEmail(email), method: 'email' }); }
export async function verifyEmailCode(challengeId: string, code: string): Promise<AuthSession> {
  const result = await authenticate('verify', { challengeId, code });
  if (isEmailChallenge(result)) throw new Error('Verification did not finish. Please try again.');
  return result;
}
export function resendEmailCode(challengeId: string) { return request<EmailChallenge>('resend', { challengeId, ...(native ? { client: 'native' } : {}) }); }
export function getAdminDashboard() { return request<AdminDashboard>('dashboard', undefined, undefined, 'admin'); }
export function getAdminUsers(query = '') { return request<{ users: AdminUser[] }>(`users?q=${encodeURIComponent(query)}`, undefined, undefined, 'admin'); }
export function grantCalls(userId: string, amount: number, reason: string) { return request<{ ok: true; bonusCalls: number }>('call-grants', { userId, amount, reason }, undefined, 'admin'); }
export function grantCallsByEmail(email: string, amount: number, reason: string) { return request<{ ok: true; bonusCalls: number }>('call-grants', { email: normalizeSchoolEmail(email), amount, reason }, undefined, 'admin'); }
export function setUserTier(userId: string, tier: SubscriptionTier, reason: string) { return request<{ ok: true }>('subscriptions', { userId, tier, reason }, undefined, 'admin'); }
export function getCallLocations() { return request<{ locations: CallLocationReport[] }>('locations', undefined, undefined, 'admin'); }
export function getDatabaseSection(section: string, page = 1) { return request<DatabaseSection>(`database?section=${encodeURIComponent(section)}&page=${page}`, undefined, undefined, 'admin'); }
export function revokeUserSessions(userId: string, reason: string) { return request<{ ok: true; revoked: number }>('sessions/revoke', { userId, reason }, undefined, 'admin'); }
export function getCallAllowance() { return request<CallAllowance>('call-access'); }
export function consumeCallAllowance(location?: CallLocation, attemptId?: string) { return request<CallAllowance>('call-access/consume', { ...(location ? { location } : {}), ...(attemptId ? { attemptId } : {}) }); }
export async function logout() {
  const token = native ? await readNativeToken() : undefined;
  await request<{ ok: true }>('logout', {}, token);
  if (native) await clearNativeToken(token ?? null);
}
