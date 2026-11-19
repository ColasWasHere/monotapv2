import { equalHash, hmac, passwordHash, randomHex, sha256, verificationCode } from './crypto';
import { emailConfigured, sendVerificationEmail } from './email';


const COOKIE = '__Host-monotap_session';
const NATIVE_ORIGINS = new Set(['https://localhost', 'capacitor://localhost']);

const SESSION_LIFETIME = 7 * 24 * 60 * 60_000;

const CALL_REFRESH = 24 * 60 * 60_000;
type Database = D1DatabaseSession;
type AuthEnv = Env & { AUTH_SECRET: string; CANONICAL_ORIGIN?: string; GMAIL_CLIENT_ID?: string; GMAIL_CLIENT_SECRET?: string; GMAIL_REFRESH_TOKEN?: string };
type Tier = 'free' | 'pro' | 'ultra';
const PLAN_LIMITS: Record<Tier, number> = { free: 2, pro: 10, ultra: 30 };
const USER_COLUMNS = "u.id,u.name,u.email,u.username,CASE WHEN u.role='admin' THEN 'admin' WHEN u.is_monitor=1 THEN 'monitor' ELSE 'user' END AS role,u.is_test,u.is_demo,u.tier,u.grade_year,u.section";
interface UserRow { id: string; email: string; name: string; username: string; role: 'user' | 'admin' | 'monitor'; is_test: number; is_demo: number; tier: Tier; grade_year: string; section: string; password_hash: string; password_salt: string }

interface SessionRow extends Omit<UserRow, 'password_hash' | 'password_salt'> { expires_at: number }
interface CallAccess { available: boolean; remaining: number; limit: number; serverNow: number; refreshAt: number | null; bonusCalls: number; unlimited: boolean; tier: Tier }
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
    throw new HttpError(400, 'Enter a valid email.');
  }
  if (parts[1] !== env.ALLOWED_EMAIL_DOMAIN.toLowerCase() && parts[1] !== 'gmail.com') throw new HttpError(403, `Use your @${env.ALLOWED_EMAIL_DOMAIN} school email or Gmail.`);
  return email;
}
function accountName(data: Record<string, unknown>): string {
  const name = field(data, 'name', 1, 80).normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(name)) throw new HttpError(400, 'Enter a valid name.');
  return name;
}
function enrollmentField(data: Record<string, unknown>, key: string, max: number): string {
  if (data[key] === undefined) return '';
  const value = field(data, key, 1, max).normalize('NFKC');
  if (value.length > max) throw new HttpError(400, `Enter a valid ${key}.`);
  return value;
}
async function rateLimit(db: Database, env: AuthEnv, request: Request, action: string, email?: string): Promise<void> {
  const now = Date.now();
  const window = action === 'signup' || action === 'resend' ? 60 * 60_000 : 15 * 60_000;
  const start = Math.floor(now / window) * window;
  const ipLimits: Record<string, number> = { login: 20, signup: 10, resend: 10, verify: 60, admin: 100 };
  const emailLimits: Record<string, number> = { login: 8, signup: 5, resend: 10, verify: 20, admin: 50 };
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
  return { user: { id: row.id, name: row.name, email: row.email, username: row.username, role: row.role, isTest: Boolean(row.is_test), tier: row.is_test ? 'ultra' : row.tier, gradeYear: row.grade_year, section: row.section }, expiresAt: new Date(row.expires_at).toISOString() };
}
async function authenticate(request: Request, data: Record<string, unknown>, env: AuthEnv, db: Database, client: 'web' | 'native', kind: 'signup' | 'login'): Promise<Response> {
  if ((client === 'native' && data.client !== 'native') || (client === 'web' && data.client !== undefined)) throw new HttpError(400, 'The session client is invalid.');
  let email = allowedEmail(data, env);
  if (kind === 'login' && email === `monitoracc1@${env.ALLOWED_EMAIL_DOMAIN}`) email = `monitoringacc1@${env.ALLOWED_EMAIL_DOMAIN}`;
  await rateLimit(db, env, request, kind, email);
  if (kind === 'login' && data.method === 'email') {
    if (!emailConfigured(env)) throw new HttpError(503,'Email codes are not available yet. Use your password to log in.');
    const existing = await db.prepare(`SELECT ${USER_COLUMNS},u.password_hash,u.password_salt FROM auth_users u WHERE email=?1`).bind(email).first<UserRow>();
    if (!existing) {
      const now = Date.now();
      return json({challengeId:crypto.randomUUID(),email,kind:'login',expiresAt:now+10*60_000,resendAt:now+60_000});
    }
    return startChallenge(request,env,db,client,{email,kind,userId:existing.id,name:null,hash:existing.password_hash,salt:existing.password_salt,gradeYear:'',section:''});
  }
  const password = field(data, 'password', kind === 'signup' ? 8 : 1, 128, false);
  const name = kind === 'signup' ? accountName(data) : null;
  const user = await db.prepare(`SELECT ${USER_COLUMNS},u.password_hash,u.password_salt FROM auth_users u WHERE email=?1`).bind(email).first<UserRow>();
  if (kind === 'signup' && user) throw new HttpError(409, 'This account already exists. Please log in.');
  if (name && await db.prepare('SELECT id FROM auth_users WHERE name_key=?1').bind(name.toLowerCase()).first()) throw new HttpError(409, 'This name is already taken. Choose a unique account name.');
  const salt = user?.password_salt ?? randomHex(16);
  const hash = await passwordHash(password, salt);
  if (kind === 'login' && (!user || !equalHash(hash, user.password_hash))) throw new HttpError(401, 'The username or password is incorrect.');
  if (emailConfigured(env) && !user?.is_demo) return startChallenge(request,env,db,client,{email,kind,userId:user?.id ?? null,name,hash,salt,gradeYear:kind==='signup' ? enrollmentField(data,'gradeYear',40) : '',section:kind==='signup' ? enrollmentField(data,'section',60) : ''});
  const now = Date.now();
  const userId = user?.id ?? crypto.randomUUID();
  const token = randomHex();
  const tokenHash = await sha256(token);
  const expiresAt = now + SESSION_LIFETIME;
  const statements: D1PreparedStatement[] = [];
  if (kind === 'signup') statements.push(db.prepare(`INSERT INTO auth_users(id,email,name,name_key,password_hash,password_salt,password_iterations,created_at,grade_year,section)
    VALUES(?1,?2,?3,?4,?5,?6,100000,?7,?8,?9) ON CONFLICT DO NOTHING`).bind(userId, email, name, name!.toLowerCase(), hash, salt, now, enrollmentField(data,'gradeYear',40), enrollmentField(data,'section',60)));
  // Validate credentials inside the session insert, including concurrent password updates.
  statements.push(db.prepare(`INSERT INTO auth_sessions(token_hash,user_id,client,created_at,expires_at)
    SELECT ?1,id,?2,?3,?4 FROM auth_users WHERE id=?5 AND password_hash=?6 AND password_salt=?7`).bind(tokenHash, client, now, expiresAt, userId, hash, salt));
  statements.push(db.prepare(`SELECT ${USER_COLUMNS},s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=?1`).bind(tokenHash));
  const results = await db.batch<SessionRow>(statements);
  const saved = results.at(-1)!.results[0];
  if (!saved) throw new HttpError(kind === 'signup' ? 409 : 401, kind === 'signup' ? 'This username or name is already taken.' : 'The account changed. Please log in again.');
  if (client === 'native') return json({ ...sessionPayload(saved), token });
  return json(sessionPayload(saved), 200, { 'Set-Cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_LIFETIME / 1000}` });
}
interface ChallengeRow {id:string;email:string;kind:'signup'|'login';user_id:string|null;signup_name:string|null;password_hash:string;password_salt:string;code_hash:string;attempts:number;created_at:number;expires_at:number;last_sent_at:number;state:string;consumed_at:number|null;grade_year:string;section:string;client:'web'|'native'}
function challengePayload(row:Pick<ChallengeRow,'id'|'email'|'kind'|'expires_at'|'last_sent_at'>) {
  return {challengeId:row.id,email:row.email,kind:row.kind,expiresAt:row.expires_at,resendAt:row.last_sent_at+60_000};
}
async function startChallenge(_request: Request,env:AuthEnv,db:Database,client:'web'|'native',details:{email:string;kind:'signup'|'login';userId:string|null;name:string|null;hash:string;salt:string;gradeYear:string;section:string},resending=false):Promise<Response> {
  const now=Date.now();
  const previous = await db.prepare('SELECT last_sent_at FROM auth_challenges WHERE email=?1 AND consumed_at IS NULL').bind(details.email).first<{last_sent_at:number}>();
  if(previous && previous.last_sent_at+60_000>now) throw new HttpError(429,'Wait one minute before requesting another code.',Math.ceil((previous.last_sent_at+60_000-now)/1000));
  const id=crypto.randomUUID();
  const code=verificationCode();
  const codeHash=await hmac(env.AUTH_SECRET,`verify:${id}:${code}`);
  const expiresAt=now+10*60_000;
  const inserted=await db.prepare(`INSERT INTO auth_challenges(id,email,kind,user_id,signup_name,password_hash,password_salt,code_hash,attempts,created_at,expires_at,last_sent_at,state,consumed_at,verification_id,grade_year,section,client)
    VALUES(?1,?2,?3,?4,?5,?6,?7,?8,0,?9,?10,?9,'sending',NULL,NULL,?11,?12,?13)
    ON CONFLICT(email) DO UPDATE SET id=excluded.id,kind=excluded.kind,user_id=excluded.user_id,signup_name=excluded.signup_name,password_hash=excluded.password_hash,password_salt=excluded.password_salt,code_hash=excluded.code_hash,attempts=0,created_at=excluded.created_at,expires_at=excluded.expires_at,last_sent_at=excluded.last_sent_at,state='sending',consumed_at=NULL,verification_id=NULL,grade_year=excluded.grade_year,section=excluded.section,client=excluded.client
    WHERE auth_challenges.last_sent_at<=?9-60000 OR auth_challenges.consumed_at IS NOT NULL RETURNING id`).bind(id,details.email,details.kind,details.userId,details.name,details.hash,details.salt,codeHash,now,expiresAt,details.gradeYear,details.section,client).first();
  if(!inserted) throw new HttpError(429,'Wait one minute before requesting another code.',60);
  try { await sendVerificationEmail(env,details.email,code); }
  catch { await db.prepare("DELETE FROM auth_challenges WHERE id=?1 AND state='sending'").bind(id).run(); throw new HttpError(503,'The verification email could not be sent. Please try again later.'); }
  const ready=await db.prepare("UPDATE auth_challenges SET state='ready' WHERE id=?1 AND state='sending' RETURNING id").bind(id).first();
  if(!ready) throw new HttpError(409,'This code request changed. Request a new code.');
  return json({...challengePayload({id,email:details.email,kind:details.kind,expires_at:expiresAt,last_sent_at:now}),...(resending ? {resent:true}: {})});
}
async function verifyChallenge(request:Request,data:Record<string,unknown>,env:AuthEnv,db:Database,client:'web'|'native',resend=false):Promise<Response> {
  if((client==='native' && data.client!=='native') || (client==='web' && data.client!==undefined)) throw new HttpError(400,'The session client is invalid.');
  if(!emailConfigured(env)) throw new HttpError(503,'Email codes are not configured.');
  const id=field(data,'challengeId',36,36);
  const challenge=await db.prepare('SELECT * FROM auth_challenges WHERE id=?1 AND client=?2').bind(id,client).first<ChallengeRow>();
  if(!challenge || challenge.state!=='ready' || challenge.consumed_at!==null || challenge.expires_at<=Date.now()) throw new HttpError(400,'This code has expired or has already been used. Request a new code.');
  await rateLimit(db,env,request,resend?'resend':'verify',challenge.email);
  if(resend) return startChallenge(request,env,db,client,{email:challenge.email,kind:challenge.kind,userId:challenge.user_id,name:challenge.signup_name,hash:challenge.password_hash,salt:challenge.password_salt,gradeYear:challenge.grade_year,section:challenge.section},true);
  const code=field(data,'code',6,6);
  if(!/^\d{6}$/.test(code)) throw new HttpError(400,'Enter the six-digit code.');
  const attempted=await db.prepare("UPDATE auth_challenges SET attempts=attempts+1 WHERE id=?1 AND client=?2 AND state='ready' AND consumed_at IS NULL AND expires_at>?3 AND attempts<5 RETURNING attempts").bind(id,client,Date.now()).first<{attempts:number}>();
  if(!attempted) throw new HttpError(429,'Too many incorrect codes. Request a new code.');
  const expected=await hmac(env.AUTH_SECRET,`verify:${id}:${code}`);
  if(!equalHash(expected,challenge.code_hash)) throw new HttpError(400,'The code is incorrect. Please try again.');
  const now=Date.now(),verificationId=crypto.randomUUID(),userId=challenge.user_id ?? crypto.randomUUID(),token=randomHex(),tokenHash=await sha256(token),expiresAt=now+SESSION_LIFETIME;
  const statements=[db.prepare("UPDATE auth_challenges SET consumed_at=?3,verification_id=?4 WHERE id=?1 AND client=?2 AND state='ready' AND consumed_at IS NULL AND expires_at>?3 AND code_hash=?5 AND attempts<=5 RETURNING id").bind(id,client,now,verificationId,expected)];
  if(challenge.kind==='signup') statements.push(db.prepare(`INSERT INTO auth_users(id,email,name,name_key,password_hash,password_salt,password_iterations,created_at,grade_year,section)
    SELECT ?1,email,signup_name,?5,password_hash,password_salt,100000,?4,grade_year,section FROM auth_challenges WHERE id=?2 AND verification_id=?3 ON CONFLICT DO NOTHING`).bind(userId,id,verificationId,now,challenge.signup_name!.toLowerCase()));
  statements.push(db.prepare(`INSERT INTO auth_sessions(token_hash,user_id,client,created_at,expires_at)
    SELECT ?1,u.id,?2,?3,?4 FROM auth_users u JOIN auth_challenges c ON c.email=u.email
    WHERE c.id=?5 AND c.verification_id=?6 AND u.id=?7 AND u.password_hash=c.password_hash AND u.password_salt=c.password_salt`).bind(tokenHash,client,now,expiresAt,id,verificationId,userId));
  statements.push(db.prepare(`SELECT ${USER_COLUMNS},s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=?1`).bind(tokenHash));
  const results=await db.batch<SessionRow>(statements);
  const saved=results.at(-1)!.results[0];
  if(!saved) throw new HttpError(409,'This account or code changed. Request a new code.');
  return client==='native' ? json({...sessionPayload(saved),token}) : json(sessionPayload(saved),200,{'Set-Cookie':`${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_LIFETIME/1000}`});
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
  const row = await db.prepare(`SELECT ${USER_COLUMNS},s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
    WHERE s.token_hash=?1 AND s.expires_at>?2 AND s.client=?3`).bind(hash, Date.now(), saved.client).first<SessionRow>();
  if (!row) throw new HttpError(401, 'Your session has expired. Please log in again.');
  return json(sessionPayload(row));
}
async function logout(request: Request, db: Database, client: 'web' | 'native'): Promise<Response> {
  const saved = sessionToken(request, client);
  if (saved.token) await db.prepare('DELETE FROM auth_sessions WHERE token_hash=?1 AND client=?2').bind(await sha256(saved.token), saved.client).run();
  return json({ ok: true }, 200, client === 'web' ? { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` } : undefined);
}
function callLocation(data: Record<string, unknown>) {
  const location = data.location;
  if (location === undefined) return { status: 'unavailable', latitude: null, longitude: null, accuracy: null };
  if (!location || typeof location !== 'object' || Array.isArray(location)) throw new HttpError(400, 'Send a valid call location.');
  const value = location as Record<string, unknown>;
  if (!['shared','denied','unavailable','timeout'].includes(String(value.status))) throw new HttpError(400, 'Send a valid location status.');
  if (value.status !== 'shared') {
    if (value.latitude !== undefined || value.longitude !== undefined || value.accuracy !== undefined) throw new HttpError(400, 'Coordinates require shared location status.');
    return { status: String(value.status), latitude: null, longitude: null, accuracy: null };
  }
  if (typeof value.latitude !== 'number' || !Number.isFinite(value.latitude) || Math.abs(value.latitude)>90 || typeof value.longitude !== 'number' || !Number.isFinite(value.longitude) || Math.abs(value.longitude)>180 || typeof value.accuracy !== 'number' || !Number.isFinite(value.accuracy) || value.accuracy<0 || value.accuracy>10_000_000) throw new HttpError(400, 'Send valid latitude, longitude and accuracy.');
  return { status: 'shared', latitude: value.latitude, longitude: value.longitude, accuracy: value.accuracy };
}
async function callAccess(request: Request, db: Database, client: 'web' | 'native', consume = false, data: Record<string, unknown> = {}): Promise<Response> {
  const saved = sessionToken(request, client);
  if (!saved.token) throw new HttpError(401, 'Please log in to continue.');
  const hash = await sha256(saved.token);
  const now = Date.now();
  const dailyLimit = "CASE u.tier WHEN 'pro' THEN 10 WHEN 'ultra' THEN 30 ELSE 2 END";
  let consumed = false;
  if (consume) {
    const location = callLocation(data);
    const id = data.attemptId === undefined ? crypto.randomUUID() : field(data,'attemptId',36,36);
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) throw new HttpError(400, 'Send a valid call attempt id.');
    // Selection, quota check, and the bonus-decrement trigger share one atomic write.
    const cf = request.cf;
    const metadata = (value: unknown, max=100) => typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,max) : null;
    const result = await db.batch([
      db.prepare(`INSERT INTO auth_call_uses(id,user_id,used_at,source)
        SELECT ?1,s.user_id,?3,CASE WHEN u.is_test=1 OR (SELECT count(*) FROM auth_call_uses a WHERE a.user_id=s.user_id AND a.source='daily' AND a.used_at>?5)<${dailyLimit} THEN 'daily' ELSE 'bonus' END
        FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=?2 AND s.expires_at>?3 AND s.client=?4
        AND (u.is_test=1 OR (SELECT count(*) FROM auth_call_uses a WHERE a.user_id=s.user_id AND a.source='daily' AND a.used_at>?5)<${dailyLimit}
          OR coalesce((SELECT remaining FROM auth_call_bonus b WHERE b.user_id=s.user_id),0)>0) ON CONFLICT(id) DO NOTHING RETURNING id`
      ).bind(id, hash, now, saved.client, now - CALL_REFRESH),
      db.prepare(`INSERT INTO auth_call_locations(id,user_id,created_at,latitude,longitude,accuracy,location_status,ip,city,region,country)
        SELECT a.id,a.user_id,a.used_at,?5,?6,?7,?8,?9,?10,?11,?12 FROM auth_call_uses a JOIN auth_sessions s ON s.user_id=a.user_id
        WHERE a.id=?1 AND s.token_hash=?2 AND s.expires_at>?3 AND s.client=?4 ON CONFLICT(id) DO NOTHING`).bind(id,hash,now,saved.client,location.latitude,location.longitude,location.accuracy,location.status,metadata(request.headers.get('CF-Connecting-IP'),64),metadata(cf?.city),metadata(cf?.region),metadata(cf?.country)),
      db.prepare(`SELECT a.id FROM auth_call_uses a JOIN auth_sessions s ON s.user_id=a.user_id WHERE a.id=?1 AND s.token_hash=?2 AND s.expires_at>?3 AND s.client=?4`).bind(id,hash,now,saved.client),
    ]);
    consumed = Boolean(result[2].results.length);
  }
  const checkedAt = Date.now();
  // After a downgrade, several older uses may need to expire before a call becomes available.
  const row = await db.prepare(`WITH allowance_user AS (
      SELECT u.id,u.tier,u.is_test,coalesce(b.remaining,0) AS bonus_calls FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
      LEFT JOIN auth_call_bonus b ON b.user_id=s.user_id WHERE s.token_hash=?1 AND s.expires_at>?2 AND s.client=?3
    ), rolling_calls AS (
      SELECT a.used_at,row_number() OVER (ORDER BY a.used_at,a.id) AS position,count(*) OVER () AS used
      FROM auth_call_uses a JOIN allowance_user u ON u.id=a.user_id WHERE a.source='daily' AND a.used_at>?4
    )
    SELECT coalesce(a.used,0) AS used,a.used_at AS next_refresh_at,u.bonus_calls,u.tier,u.is_test
    FROM allowance_user u LEFT JOIN rolling_calls a ON a.position=max(1,a.used-(${dailyLimit})+1)`
  ).bind(hash, checkedAt, saved.client, checkedAt - CALL_REFRESH).first<{ used: number; next_refresh_at: number | null; bonus_calls: number; tier: Tier; is_test: number }>();
  if (!row) throw new HttpError(401, 'Your session has expired. Please log in again.');
  const tier = row.is_test ? 'ultra' : row.tier;
  const limit = PLAN_LIMITS[tier];
  const unlimited = Boolean(row.is_test);
  const remaining = Math.max(0, limit - row.used) + row.bonus_calls;
  const access: CallAccess = { available: unlimited || remaining > 0, remaining, limit, bonusCalls: row.bonus_calls, unlimited, tier, serverNow: checkedAt, refreshAt: unlimited || row.next_refresh_at === null ? null : row.next_refresh_at + CALL_REFRESH };
  if (consume && !consumed) throw new HttpError(429, 'Your call allowance has been used. Each call refreshes 24 hours after use.', Math.max(1, Math.ceil(((access.refreshAt ?? checkedAt) - checkedAt) / 1000)), access);
  return json(access);
}
async function requireAdmin(request: Request, db: Database, client: 'web' | 'native', readOnly = false): Promise<{ row: SessionRow; hash: string; client: 'web' | 'native' }> {
  const saved = sessionToken(request, client);
  if (!saved.token) throw new HttpError(401, 'Please log in to continue.');
  const hash = await sha256(saved.token);
  const row = await db.prepare(`SELECT ${USER_COLUMNS},s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
    WHERE s.token_hash=?1 AND s.expires_at>?2 AND s.client=?3`).bind(hash, Date.now(), saved.client).first<SessionRow>();
  if (!row) throw new HttpError(401, 'Your session has expired. Please log in again.');
  if (row.role !== 'admin' && !(readOnly && row.role === 'monitor')) throw new HttpError(403, readOnly ? 'This page is only available to administrators and monitoring accounts.' : 'Only administrators can make this change.');
  return { row, hash, client: saved.client };
}
async function adminRead(request: Request, db: Database, client: 'web' | 'native', url: URL): Promise<Response> {
  await requireAdmin(request, db, client, true);
  if (url.pathname === '/api/admin/locations') {
    const locations = await db.prepare(`SELECT l.id,u.name AS userName,u.username,u.email,l.created_at AS createdAt,l.latitude,l.longitude,l.accuracy,l.location_status AS locationStatus,l.ip,l.city,l.region,l.country FROM auth_call_locations l JOIN auth_users u ON u.id=l.user_id ORDER BY l.created_at DESC,l.id DESC LIMIT 100`).all();
    return json({ locations: locations.results });
  }
  if (url.pathname === '/api/admin/database') return databaseRead(db,url);
  if (url.pathname === '/api/admin/users') {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length > 80) throw new HttpError(400, 'Keep the account search under 80 characters.');
    // instr performs a literal search; user wildcard characters have no special meaning.
    const result = await db.prepare(`SELECT ${USER_COLUMNS},u.is_test AS isTest,u.created_at AS createdAt,coalesce(b.remaining,0) AS bonusCalls
      FROM auth_users u LEFT JOIN auth_call_bonus b ON b.user_id=u.id
      WHERE ?1='' OR instr(lower(u.name),lower(?1))>0 OR instr(u.username,lower(?1))>0 OR instr(lower(u.email),lower(?1))>0
      ORDER BY u.created_at DESC,u.id LIMIT 100`).bind(q).all();
    return json({ users: result.results.map(({is_test: _test,is_demo: _demo,grade_year,section,...row}) => ({ ...row, tier: row.isTest ? 'ultra' : row.tier, isTest: Boolean(row.isTest),gradeYear:grade_year,section })) });
  }
  if (url.pathname !== '/api/admin/dashboard') throw new HttpError(404, 'This API endpoint does not exist.');
  const now = Date.now();
  const today = Math.floor((now + 8 * 60 * 60_000) / CALL_REFRESH) * CALL_REFRESH - 8 * 60 * 60_000;
  const results = await db.batch([
    db.prepare(`SELECT count(*) AS accounts,sum(role='admin') AS admins,sum(is_monitor=1) AS monitors,sum(is_test=1) AS testAccounts,
      (SELECT count(*) FROM auth_sessions WHERE expires_at>?1) AS activeSessions,
      (SELECT count(*) FROM auth_call_uses WHERE used_at>=?2) AS callsToday,
      (SELECT coalesce(sum(remaining),0) FROM auth_call_bonus) AS bonusCalls FROM auth_users`).bind(now, today),
    db.prepare(`SELECT a.id,a.action,a.amount,a.reason,a.created_at AS createdAt,actor.name AS actorName,target.name AS targetName
      FROM (SELECT id,actor_id,target_id,action,amount,reason,created_at FROM auth_admin_audit UNION ALL SELECT id,actor_id,target_id,'subscription-'||tier AS action,0 AS amount,reason,created_at FROM auth_subscription_audit) a JOIN auth_users actor ON actor.id=a.actor_id JOIN auth_users target ON target.id=a.target_id ORDER BY a.created_at DESC,a.id LIMIT 20`),
  ]);
  return json({ stats: results[0].results[0], recentActivity: results[1].results });
}
async function databaseRead(db: Database,url: URL): Promise<Response> {
  const sections: Record<string,{table:string;select:string;order:string;columns:string[]}> = {
    accounts:{table:'auth_users',select:"id,name,email,username,CASE WHEN role='admin' THEN 'admin' WHEN is_monitor=1 THEN 'monitor' ELSE 'user' END AS role,CASE WHEN is_test=1 THEN 'ultra' ELSE tier END AS tier,is_test AS isTest,grade_year AS gradeYear,section,created_at AS createdAt",order:'created_at DESC,id',columns:['id','name','email','username','role','tier','isTest','gradeYear','section','createdAt']},
    calls:{table:'auth_call_uses',select:'id,user_id AS userId,used_at AS usedAt,source',order:'used_at DESC,id',columns:['id','userId','usedAt','source']},
    balances:{table:'auth_call_bonus',select:'user_id AS userId,remaining',order:'user_id',columns:['userId','remaining']},
    sessions:{table:'auth_sessions',select:'user_id AS userId,client,created_at AS createdAt,expires_at AS expiresAt',order:'created_at DESC',columns:['userId','client','createdAt','expiresAt']},
    audit:{table:'auth_admin_audit',select:'id,actor_id AS actorId,target_id AS targetId,action,amount,reason,created_at AS createdAt',order:'created_at DESC,id',columns:['id','actorId','targetId','action','amount','reason','createdAt']},
    subscriptions:{table:'auth_subscription_audit',select:'id,actor_id AS actorId,target_id AS targetId,tier,reason,created_at AS createdAt',order:'created_at DESC,id',columns:['id','actorId','targetId','tier','reason','createdAt']},
    locations:{table:'auth_call_locations',select:'id,user_id AS userId,created_at AS createdAt,latitude,longitude,accuracy,location_status AS locationStatus,ip,city,region,country',order:'created_at DESC,id',columns:['id','userId','createdAt','latitude','longitude','accuracy','locationStatus','ip','city','region','country']},
    'rate-limits':{table:'auth_rate_limits',select:'window_start AS windowStart,count,expires_at AS expiresAt',order:'window_start DESC',columns:['windowStart','count','expiresAt']},
    challenges:{table:'auth_challenges',select:'id,email,kind,attempts,created_at AS createdAt,expires_at AS expiresAt,state,consumed_at AS consumedAt',order:'created_at DESC,id',columns:['id','email','kind','attempts','createdAt','expiresAt','state','consumedAt']},
    'legacy-access':{table:'auth_call_access',select:'user_id AS userId,last_used_at AS lastUsedAt',order:'last_used_at DESC',columns:['userId','lastUsedAt']},
  };
  const section = url.searchParams.get('section') ?? 'accounts';
  const definition = Object.hasOwn(sections,section) ? sections[section] : undefined;
  if (!definition) throw new HttpError(400,'Choose a supported database section.');
  const page = Number(url.searchParams.get('page') ?? 1);
  if (!Number.isInteger(page) || page<1 || page>100_000) throw new HttpError(400,'Choose a valid database page.');
  const [count,rows] = await db.batch<Record<string, unknown>>([db.prepare(`SELECT count(*) AS total FROM ${definition.table}`),db.prepare(`SELECT ${definition.select} FROM ${definition.table} ORDER BY ${definition.order} LIMIT 50 OFFSET ?1`).bind((page-1)*50)]);
  const total = Number(count.results[0].total);
  return json({section,columns:definition.columns,rows:rows.results,page,total,hasMore:page*50<total});
}
async function adminMutation(request: Request, data: Record<string, unknown>, env: AuthEnv, db: Database, client: 'web' | 'native', path: string): Promise<Response> {
  const admin = await requireAdmin(request, db, client);
  await rateLimit(db, env, request, 'admin', admin.row.email);
  if (data.userId !== undefined && data.email !== undefined) throw new HttpError(400,'Choose an account id or email, rather than both.');
  const byEmail = data.email !== undefined ? allowedEmail(data,env) : null;
  const requestedId = byEmail ? null : field(data, 'userId', 1, 80);
  const reason = field(data, 'reason', 3, 200);
  const target = await db.prepare(byEmail ? 'SELECT id,role,is_test FROM auth_users WHERE email=?1' : 'SELECT id,role,is_test FROM auth_users WHERE id=?1').bind(byEmail ?? requestedId).first<{ id: string; role: string; is_test: number }>();
  if (!target) throw new HttpError(404, 'This account does not exist.');
  const userId = target.id;
  const id = crypto.randomUUID();
  const now = Date.now();
  if (path === '/api/admin/subscriptions') {
    if (!['free','pro','ultra'].includes(String(data.tier))) throw new HttpError(400,'Choose Free, Pro or Ultra.');
    if (target.is_test && data.tier !== 'ultra') throw new HttpError(400,'Showcase accounts keep Ultra access.');
    const result = await db.prepare(`INSERT INTO auth_subscription_audit(id,actor_id,target_id,tier,reason,created_at)
      SELECT ?1,s.user_id,?4,?5,?6,?7 FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
      WHERE s.token_hash=?2 AND s.client=?3 AND s.expires_at>?7 AND u.role='admin'
      AND EXISTS(SELECT 1 FROM auth_users WHERE id=?4 AND (is_test=0 OR ?5='ultra')) RETURNING id`).bind(id,admin.hash,admin.client,userId,data.tier,reason,now).first();
    if (!result) { await requireAdmin(request,db,client); throw new HttpError(409,'The account changed. Refresh and try again.'); }
    return json({ok:true,tier:data.tier});
  }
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
    db.prepare('DELETE FROM auth_call_locations WHERE created_at<=?1').bind(now - 30 * CALL_REFRESH),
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
        if (request.method === 'GET' && url.pathname === '/api/auth/capabilities') return cors(json({ signup: configured, login: configured, verification: configured && emailConfigured(env), email: configured && emailConfigured(env), sms: false }), request, env);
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
            case '/api/auth/verify': response = await verifyChallenge(request,data,env,db,client); break;
            case '/api/auth/resend': response = await verifyChallenge(request,data,env,db,client,true); break;
            case '/api/auth/logout': response = await logout(request, db, client); break;
            case '/api/auth/call-access/consume': response = await callAccess(request, db, client, true, data); break;
            case '/api/admin/call-grants':
            case '/api/admin/subscriptions':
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

