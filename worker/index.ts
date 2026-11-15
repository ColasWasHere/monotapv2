import { equalHash, hmac, passwordHash, randomHex, sha256 } from './crypto';


const COOKIE = '__Host-monotap_session';
const NATIVE_ORIGINS = new Set(['https://localhost', 'capacitor://localhost']);

const SESSION_LIFETIME = 7 * 24 * 60 * 60_000;

const CALL_REFRESH = 24 * 60 * 60_000;
type Database = D1DatabaseSession;
type AuthEnv = Env & { AUTH_SECRET: string; CANONICAL_ORIGIN?: string };
interface UserRow { id: string; email: string; name: string; username: string; role: 'user' | 'admin'; is_test: number; password_hash: string; password_salt: string }

interface SessionRow { id: string; name: string; email: string; username: string; role: 'user' | 'admin'; is_test: number; expires_at: number }
interface CallAccess { available: boolean; remaining: number; limit: number; serverNow: number; refreshAt: number | null; bonusCalls: number }
class HttpError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number, public callAccess?: CallAccess) { super(message); }
}
function json(value: unknown, status = 200, extra?: HeadersInit): Response {
  const headers = new Headers(extra);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(value), { status, headers });
}
function originKind(request: Request, env: AuthEnv): 'web' | 'native' {
  const origin = request.headers.get('Origin');
  if (origin && NATIVE_ORIGINS.has(origin)) return 'native';
  if (origin === env.APP_ORIGIN || !origin) return 'web';
  throw new HttpError(403, 'This origin is not allowed.');
}
function cors(response: Response, request: Request, env: AuthEnv): Response {
  const origin = request.headers.get('Origin');
  response.headers.append('Vary', 'Origin');
  if (origin && (origin === env.APP_ORIGIN || NATIVE_ORIGINS.has(origin))) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    if (origin === env.APP_ORIGIN) response.headers.set('Access-Control-Allow-Credentials', 'true');
  }
  return response;
}
async function body(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'Send a JSON request.');
  }
  if (Number(request.headers.get('Content-Length')) > 4096) throw new HttpError(413, 'Request is too large.');
  if (!request.body) throw new HttpError(400, 'A JSON request is required.');
  const reader = request.body.getReader();
  let length = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 4096) { await reader.cancel(); throw new HttpError(413, 'Request is too large.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)); }
  catch { throw new HttpError(400, 'Send valid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new HttpError(400, 'Send a JSON object.');
  return parsed as Record<string, unknown>;
}
function field(data: Record<string, unknown>, key: string, min: number, max: number, trim = true): string {
  if (typeof data[key] !== 'string') throw new HttpError(400, `Enter a valid ${key}.`);
  const value = trim ? data[key].trim() : data[key];
  if (value.length < min || value.length > max || (trim && /[\u0000-\u001f\u007f]/.test(value))) {
    throw new HttpError(400, `Enter a valid ${key}.`);
  }
  return value;
}
function allowedEmail(data: Record<string, unknown>, env: AuthEnv): string {
  const input = field(data, 'email', 1, 254).toLowerCase();
  const email = input.includes('@') ? input : input + '@' + env.ALLOWED_EMAIL_DOMAIN.toLowerCase();
  const parts = email.split('@');
  if (parts.length !== 2 || parts[0].length > 64 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(parts[0]) || parts[0].startsWith('.') || parts[0].endsWith('.') || parts[0].includes('..')) {
    throw new HttpError(400, 'Enter a valid school email.');
  }
  if (parts[1] !== env.ALLOWED_EMAIL_DOMAIN.toLowerCase()) throw new HttpError(403, `Use your @${env.ALLOWED_EMAIL_DOMAIN} school email.`);
  return email;
}
function accountName(data: Record<string, unknown>): string {
  const name = field(data, 'name', 1, 80).normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(name)) throw new HttpError(400, 'Enter a valid name.');
  return name;
}
async function rateLimit(db: Database, env: AuthEnv, request: Request, action: string, email?: string): Promise<void> {
  const now = Date.now();
  const window = action === 'signup' || action === 'resend' ? 60 * 60_000 : 15 * 60_000;
  const start = Math.floor(now / window) * window;
  const ipLimits: Record<string, number> = { login: 20, signup: 10, resend: 10, verify: 60, admin: 100 };
  const emailLimits: Record<string, number> = { login: 8, signup: 5, admin: 50 };
  const subjects = [{ value: `ip:${request.headers.get('CF-Connecting-IP') || 'local'}`, limit: ipLimits[action] }];
  if (email) subjects.push({ value: `email:${email}`, limit: emailLimits[action] });
  const keys = await Promise.all(subjects.map(subject => hmac(env.AUTH_SECRET, `rate:${action}:${subject.value}`)));
  const results = await db.batch<{ count: number }>(keys.map(key => db.prepare(
    'INSERT INTO auth_rate_limits(key_hash,window_start,count,expires_at) VALUES(?1,?2,1,?3) ON CONFLICT(key_hash,window_start) DO UPDATE SET count=count+1 RETURNING count'
  ).bind(key, start, start + window)));
  if (results.some((result, index) => result.results[0].count > subjects[index].limit)) {
    throw new HttpError(429, 'Too many requests. Please try again later.', Math.ceil((start + window - now) / 1000));
  }
}
function sessionPayload(row: SessionRow) {
  return { user: { id: row.id, name: row.name, email: row.email, username: row.username, role: row.role, isTest: Boolean(row.is_test) }, expiresAt: new Date(row.expires_at).toISOString() };
}
async function authenticate(request: Request, data: Record<string, unknown>, env: AuthEnv, db: Database, client: 'web' | 'native', kind: 'signup' | 'login'): Promise<Response> {
  if ((client === 'native' && data.client !== 'native') || (client === 'web' && data.client !== undefined)) throw new HttpError(400, 'The session client is invalid.');
  const email = allowedEmail(data, env);
  await rateLimit(db, env, request, kind, email);
  const password = field(data, 'password', 8, 128, false);
  const name = kind === 'signup' ? accountName(data) : null;
  const user = await db.prepare('SELECT id,email,name,username,role,is_test,password_hash,password_salt FROM auth_users WHERE email=?1').bind(email).first<UserRow>();
  if (kind === 'signup' && user) throw new HttpError(409, 'This account already exists. Please log in.');
  if (name && await db.prepare('SELECT id FROM auth_users WHERE name_key=?1').bind(name.toLowerCase()).first()) throw new HttpError(409, 'This name is already taken. Choose a unique account name.');
  const salt = user?.password_salt ?? randomHex(16);
  const hash = await passwordHash(password, salt);
  if (kind === 'login' && (!user || !equalHash(hash, user.password_hash))) throw new HttpError(401, 'The username or password is incorrect.');
  const now = Date.now();
  const userId = user?.id ?? crypto.randomUUID();
  const token = randomHex();
  const tokenHash = await sha256(token);
  const expiresAt = now + SESSION_LIFETIME;
  const statements: D1PreparedStatement[] = [];
  if (kind === 'signup') statements.push(db.prepare(`INSERT INTO auth_users(id,email,name,name_key,password_hash,password_salt,password_iterations,created_at)
    VALUES(?1,?2,?3,?4,?5,?6,100000,?7) ON CONFLICT DO NOTHING`).bind(userId, email, name, name!.toLowerCase(), hash, salt, now));
  // Validate credentials inside the session insert, including concurrent password updates.
  statements.push(db.prepare(`INSERT INTO auth_sessions(token_hash,user_id,client,created_at,expires_at)
    SELECT ?1,id,?2,?3,?4 FROM auth_users WHERE id=?5 AND password_hash=?6 AND password_salt=?7`).bind(tokenHash, client, now, expiresAt, userId, hash, salt));
  statements.push(db.prepare('SELECT u.id,u.name,u.email,u.username,u.role,u.is_test,s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=?1').bind(tokenHash));
  const results = await db.batch<SessionRow>(statements);
  const saved = results.at(-1)!.results[0];
  if (!saved) throw new HttpError(kind === 'signup' ? 409 : 401, kind === 'signup' ? 'This username or name is already taken.' : 'The account changed. Please log in again.');
  if (client === 'native') return json({ ...sessionPayload(saved), token });
  return json(sessionPayload(saved), 200, { 'Set-Cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_LIFETIME / 1000}` });
}
function sessionToken(request: Request, client: 'web' | 'native'): { token: string | null; client: 'web' | 'native' } {
  const authorization = request.headers.get('Authorization');
  if (client === 'native' || (!request.headers.get('Origin') && authorization)) {
    const token = authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1] ?? null;
    return { token, client: 'native' };
  }
  const token = request.headers.get('Cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? null;
  return { token: token && /^[a-f0-9]{64}$/.test(token) ? token : null, client: 'web' };
}
async function session(request: Request, db: Database, client: 'web' | 'native'): Promise<Response> {
  const saved = sessionToken(request, client);
  if (!saved.token) throw new HttpError(401, 'Please log in to continue.');
  const hash = await sha256(saved.token);
  const row = await db.prepare(`SELECT u.id,u.name,u.email,u.username,u.role,u.is_test,s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
    WHERE s.token_hash=?1 AND s.expires_at>?2 AND s.client=?3`).bind(hash, Date.now(), saved.client).first<SessionRow>();
  if (!row) throw new HttpError(401, 'Your session has expired. Please log in again.');
  return json(sessionPayload(row));
}
async function logout(request: Request, db: Database, client: 'web' | 'native'): Promise<Response> {
  const saved = sessionToken(request, client);
  if (saved.token) await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?1 AND client=?2').bind(await sha256(saved.token), saved.client).run();
  return json({ ok: true }, 200, client === 'web' ? { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` } : undefined);
}
async function callAccess(request: Request, db: Database, client: 'web' | 'native', consume = false): Promise<Response> {
  const saved = sessionToken(request, client);
  if (!saved.token) throw new HttpError(401, 'Please log in to continue.');
  const hash = await sha256(saved.token);
  const now = Date.now();
  let consumed = false;
  if (consume) {
    // Selection, quota check, and the bonus-decrement trigger share one atomic write.
    const used = await db.prepare(`INSERT INTO auth_call_uses(id,user_id,used_at,source)
      SELECT ?1,s.user_id,?3,CASE WHEN (SELECT count(*) FROM auth_call_uses a WHERE a.user_id=s.user_id AND a.source='daily' AND a.used_at>?5)<2 THEN 'daily' ELSE 'bonus' END
      FROM auth_sessions s WHERE s.token_hash=?2 AND s.expires_at>?3 AND s.client=?4
      AND ((SELECT count(*) FROM auth_call_uses a WHERE a.user_id=s.user_id AND a.source='daily' AND a.used_at>?5)<2
        OR coalesce((SELECT remaining FROM auth_call_bonus b WHERE b.user_id=s.user_id),0)>0) RETURNING id`
    ).bind(crypto.randomUUID(), hash, now, saved.client, now - CALL_REFRESH).first<{ id: string }>();
    consumed = Boolean(used);
  }
  const checkedAt = Date.now();
  const row = await db.prepare(`SELECT count(a.id) AS used, min(a.used_at) AS first_used_at,coalesce(b.remaining,0) AS bonus_calls FROM auth_sessions s
    LEFT JOIN auth_call_uses a ON a.user_id=s.user_id AND a.source='daily' AND a.used_at>?4
    LEFT JOIN auth_call_bonus b ON b.user_id=s.user_id
    WHERE s.token_hash=?1 AND s.expires_at>?2 AND s.client=?3 GROUP BY s.user_id`
  ).bind(hash, checkedAt, saved.client, checkedAt - CALL_REFRESH).first<{ used: number; first_used_at: number | null; bonus_calls: number }>();
  if (!row) throw new HttpError(401, 'Your session has expired. Please log in again.');
  const remaining = Math.max(0, 2 - row.used) + row.bonus_calls;
  const access: CallAccess = { available: remaining > 0, remaining, limit: 2, bonusCalls: row.bonus_calls, serverNow: checkedAt, refreshAt: row.first_used_at === null ? null : row.first_used_at + CALL_REFRESH };
  if (consume && !consumed) throw new HttpError(429, 'Both daily calls have been used. Each call refreshes 24 hours after use.', Math.max(1, Math.ceil(((access.refreshAt ?? checkedAt) - checkedAt) / 1000)), access);
  return json(access);
}
async function requireAdmin(request: Request, db: Database, client: 'web' | 'native'): Promise<{ row: SessionRow; hash: string; client: 'web' | 'native' }> {
  const saved = sessionToken(request, client);
  if (!saved.token) throw new HttpError(401, 'Please log in to continue.');
  const hash = await sha256(saved.token);
  const row = await db.prepare(`SELECT u.id,u.name,u.email,u.username,u.role,u.is_test,s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
    WHERE s.token_hash=?1 AND s.expires_at>?2 AND s.client=?3`).bind(hash, Date.now(), saved.client).first<SessionRow>();
  if (!row) throw new HttpError(401, 'Your session has expired. Please log in again.');
  if (row.role !== 'admin') throw new HttpError(403, 'This page is only available to administrators.');
  return { row, hash, client: saved.client };
}
async function adminRead(request: Request, db: Database, client: 'web' | 'native', url: URL): Promise<Response> {
  await requireAdmin(request, db, client);
  if (url.pathname === '/api/admin/users') {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length > 80) throw new HttpError(400, 'Keep the account search under 80 characters.');
    // instr performs a literal search; user wildcard characters have no special meaning.
    const result = await db.prepare(`SELECT u.id,u.name,u.email,u.username,u.role,u.is_test AS isTest,u.created_at AS createdAt,coalesce(b.remaining,0) AS bonusCalls
      FROM auth_users u LEFT JOIN auth_call_bonus b ON b.user_id=u.id
      WHERE ?1='' OR instr(lower(u.name),lower(?1))>0 OR instr(u.username,lower(?1))>0
      ORDER BY u.created_at DESC,u.id LIMIT 100`).bind(q).all();
    return json({ users: result.results.map(row => ({ ...row, isTest: Boolean(row.isTest) })) });
  }
  if (url.pathname !== '/api/admin/dashboard') throw new HttpError(404, 'This API endpoint does not exist.');
  const now = Date.now();
  const today = Math.floor((now + 8 * 60 * 60_000) / CALL_REFRESH) * CALL_REFRESH - 8 * 60 * 60_000;
  const results = await db.batch([
    db.prepare(`SELECT count(*) AS accounts,sum(role='admin') AS admins,sum(is_test=1) AS testAccounts,
      (SELECT count(*) FROM auth_sessions WHERE expires_at>?1) AS activeSessions,
      (SELECT count(*) FROM auth_call_uses WHERE used_at>=?2) AS callsToday,
      (SELECT coalesce(sum(remaining),0) FROM auth_call_bonus) AS bonusCalls FROM auth_users`).bind(now, today),
    db.prepare(`SELECT a.id,a.action,a.amount,a.reason,a.created_at AS createdAt,actor.name AS actorName,target.name AS targetName
      FROM auth_admin_audit a JOIN auth_users actor ON actor.id=a.actor_id JOIN auth_users target ON target.id=a.target_id ORDER BY a.created_at DESC,a.id LIMIT 20`),
  ]);
  return json({ stats: results[0].results[0], recentActivity: results[1].results });
}
async function adminMutation(request: Request, data: Record<string, unknown>, env: AuthEnv, db: Database, client: 'web' | 'native', path: string): Promise<Response> {
  const admin = await requireAdmin(request, db, client);
  await rateLimit(db, env, request, 'admin', admin.row.email);
  const userId = field(data, 'userId', 1, 80);
  const reason = field(data, 'reason', 3, 200);
  const target = await db.prepare('SELECT id,role FROM auth_users WHERE id=?1').bind(userId).first<{ id: string; role: string }>();
  if (!target) throw new HttpError(404, 'This account does not exist.');
  const id = crypto.randomUUID();
  const now = Date.now();
  if (path === '/api/admin/call-grants') {
    if (typeof data.amount !== 'number' || !Number.isInteger(data.amount) || data.amount < 1 || data.amount > 100) throw new HttpError(400, 'Grant between 1 and 100 extra call uses.');
    // Recheck the administrator's live role/session inside the write. The audit trigger adds the balance atomically.
    const created = await db.prepare(`INSERT INTO auth_admin_audit(id,actor_id,target_id,action,amount,reason,created_at)
      SELECT ?1,s.user_id,?4,'call-grant',?5,?6,?7 FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
      WHERE s.token_hash=?2 AND s.client=?3 AND s.expires_at>?7 AND u.role='admin'
      AND EXISTS(SELECT 1 FROM auth_users WHERE id=?4)
      AND coalesce((SELECT remaining FROM auth_call_bonus WHERE user_id=?4),0)+?5<=1000 RETURNING id`
    ).bind(id, admin.hash, admin.client, userId, data.amount, reason, now).first();
    if (!created) {
      await requireAdmin(request, db, client);
      throw new HttpError(409, 'This account cannot hold more than 1,000 extra call uses.');
    }
    const bonus = await db.prepare('SELECT remaining FROM auth_call_bonus WHERE user_id=?1').bind(userId).first<{ remaining: number }>();
    return json({ ok: true, bonusCalls: bonus!.remaining });
  }
  if (path === '/api/admin/sessions/revoke') {
    if (target.role === 'admin') throw new HttpError(400, 'Administrator sessions cannot be revoked here.');
    const results = await db.batch([
      db.prepare(`INSERT INTO auth_admin_audit(id,actor_id,target_id,action,amount,reason,created_at)
        SELECT ?1,s.user_id,?4,'sessions-revoke',0,?5,?6 FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
        WHERE s.token_hash=?2 AND s.client=?3 AND s.expires_at>?6 AND u.role='admin'
        AND EXISTS(SELECT 1 FROM auth_users WHERE id=?4 AND role='user') RETURNING id`).bind(id, admin.hash, admin.client, userId, reason, now),
      db.prepare('DELETE FROM auth_sessions WHERE user_id=?1 AND EXISTS(SELECT 1 FROM auth_admin_audit WHERE id=?2)').bind(userId, id),
    ]);
    if (!results[0].results.length) {
      await requireAdmin(request, db, client);
      throw new HttpError(409, 'The account changed. Refresh and try again.');
    }
    return json({ ok: true, revoked: results[1].meta.changes });
  }
  throw new HttpError(404, 'This API endpoint does not exist.');
}
async function cleanup(db: D1Database): Promise<void> {
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?1').bind(now),
    db.prepare('DELETE FROM auth_challenges WHERE created_at<=?1').bind(now - 60 * 60_000),
    db.prepare('DELETE FROM auth_rate_limits WHERE expires_at<=?1').bind(now),
    db.prepare('DELETE FROM auth_call_uses WHERE used_at<=?1').bind(now - CALL_REFRESH),
  ]);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      if (env.CANONICAL_ORIGIN) {
        let canonical: URL | undefined;
        try { canonical = new URL(env.CANONICAL_ORIGIN); } catch { /* Ignore invalid deployment configuration. */ }
        if (canonical?.protocol === 'https:' && !canonical.username && !canonical.password &&
          canonical.pathname === '/' && !canonical.search && !canonical.hash && canonical.origin !== url.origin) {
          // Assign the path instead of resolving it, so a //host path cannot change the trusted origin.
          canonical.pathname = url.pathname;
          canonical.search = url.search;
          return Response.redirect(canonical.href, 308);
        }
      }
      return env.ASSETS.fetch(request);
    }
    let response: Response;
    try {
      const client = originKind(request, env);
      if (request.method === 'OPTIONS') {
        if (!request.headers.get('Origin')) throw new HttpError(403, 'An origin is required.');
        const method = request.headers.get('Access-Control-Request-Method');
        const headers = request.headers.get('Access-Control-Request-Headers')?.split(',').map(value => value.trim().toLowerCase()) ?? [];
        if (!['GET', 'POST'].includes(method ?? '') || headers.some(header => !['content-type', 'authorization'].includes(header))) throw new HttpError(403, 'This request is not allowed.');
        response = new Response(null, { status: 204, headers: { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '600' } });
      } else {
        const configured = Boolean(env.AUTH_SECRET && env.AUTH_SECRET.length >= 32 && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(env.ALLOWED_EMAIL_DOMAIN) && env.APP_ORIGIN);
        if (request.method === 'GET' && url.pathname === '/api/auth/capabilities') return cors(json({ signup: configured, login: configured, verification: false, email: false, sms: false }), request, env);
        if (!configured) throw new HttpError(503, 'Authentication is not configured.');
        const db = env.AUTH_DB.withSession('first-primary');
        if (request.method === 'GET' && url.pathname === '/api/auth/session') response = await session(request, db, client);
        else if (request.method === 'GET' && url.pathname === '/api/auth/call-access') response = await callAccess(request, db, client);
        else if (request.method === 'GET' && url.pathname.startsWith('/api/admin/')) response = await adminRead(request, db, client, url);
        else if (request.method === 'POST') {
          if (!request.headers.get('Origin')) throw new HttpError(403, 'An origin is required.');
          const data = await body(request);
          switch (url.pathname) {
            case '/api/auth/login': response = await authenticate(request, data, env, db, client, 'login'); break;
            case '/api/auth/signup': response = await authenticate(request, data, env, db, client, 'signup'); break;
            case '/api/auth/logout': response = await logout(request, db, client); break;
            case '/api/auth/call-access/consume': response = await callAccess(request, db, client, true); break;
            case '/api/admin/call-grants':
            case '/api/admin/sessions/revoke': response = await adminMutation(request, data, env, db, client, url.pathname); break;
            default: throw new HttpError(404, 'This API endpoint does not exist.');
          }
        } else throw new HttpError(url.pathname.startsWith('/api/auth/') ? 405 : 404, 'This request is not supported.');
        if (crypto.getRandomValues(new Uint8Array(1))[0] < 8) {
          ctx.waitUntil(cleanup(env.AUTH_DB).catch(() => { console.error(JSON.stringify({ event: 'auth_cleanup_failed' })); }));
        }
      }
    } catch (error) {
      if (error instanceof HttpError) response = json({ error: error.message, ...error.callAccess }, error.status, error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : undefined);
      else { console.error(JSON.stringify({ event: 'auth_request_failed' })); response = json({ error: 'Monotap is temporarily unavailable. Please try again.' }, 500); }
    }
    return cors(response, request, env);
  },
} satisfies ExportedHandler<AuthEnv>;

