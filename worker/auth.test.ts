import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const origin = 'https://monotap.example';
const domain = 'ortigas-cainta.sti.edu.ph';
const password = 'test-only-password-42';
const email = `valencia.447728@${domain}`;
const bindings = { APP_ORIGIN: origin, ALLOWED_EMAIL_DOMAIN: domain, AUTH_SECRET: 'integration-test-secret-with-at-least-32-characters' };
let mf: Miniflare;
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;
let script: string;
const deliveredCodes: string[] = [];
function createRuntime(overrides: Record<string, string> = {}, failEmail = false) {
  return new Miniflare(convertV4MiniflareOptions({
    modules: true, script, compatibilityDate: '2026-11-07', bindings: { ...bindings, ...overrides },
    d1Databases: ['AUTH_DB'], serviceBindings: { ASSETS: () => new Response('app asset') },
    outboundService: async request => {
      if (overrides.GMAIL_CLIENT_ID) {
        if (request.url === 'https://oauth2.googleapis.com/token') return failEmail ? new Response('Denied',{status:401}) : Response.json({ access_token:'mock-test-token' });
        if (request.url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
          const { raw } = await request.json() as {raw:string};
          const message = Buffer.from(raw,'base64url').toString('utf8');
          deliveredCodes.push(message.match(/\r\n(\d{6})\r\n/)![1]);
          return Response.json({ id:'mock-message' });
        }
      }
      throw new Error(`Unexpected outbound request: ${request.url}`);
    },
  }));
}
async function migrate(database: typeof db, files?: string[]) {
  for (const file of files ?? (await readdir('migrations')).filter(file => file.endsWith('.sql')).sort()) {
    const sql = await readFile(`migrations/${file}`, 'utf8');
    const statements = sql.replace(/^\s*--.*$/gm, '').match(/\s*CREATE\s+TRIGGER\b[\s\S]*?\bEND\s*;|[^;]+;/gi) ?? [];
    for (const statement of statements) await database.prepare(statement.trim()).run();
  }
}
async function post(path: string, data: unknown, headers: Record<string, string> = {}, runtime = mf) {
  return runtime.dispatchFetch(`${origin}/api/auth/${path}`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
}
async function signup(address = email, headers: Record<string, string> = {}) {
  const response = await post('signup', { email: address, name: 'Test Student', password, ...(headers.Origin ? { client: 'native' } : {}) }, headers);
  expect(response.status).toBe(200);
  return { response, payload: await response.json() as { user: { id: string; name: string; email: string }; token?: string; expiresAt: string } };
}
async function count(table: 'auth_users' | 'auth_sessions' | 'auth_challenges' | 'auth_call_uses') {
  return (await db.prepare(`SELECT count(*) AS count FROM ${table}`).first<{ count: number }>())!.count;
}
function webHeaders(response: Response) { return { Cookie: response.headers.get('Set-Cookie')!.split(';')[0] }; }
async function allowance(headers: Record<string, string>) { return mf.dispatchFetch(`${origin}/api/auth/call-access`, { headers: { Origin: origin, ...headers } }); }

beforeAll(async () => {
  const bundled = await build({ entryPoints: ['worker/index.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
  script = bundled.outputFiles[0].text;
  mf = createRuntime(); db = await mf.getD1Database('AUTH_DB');
  await migrate(db);
});
beforeEach(async () => { deliveredCodes.length=0; await db.batch(['auth_subscription_audit','auth_call_locations','auth_admin_audit', 'auth_call_bonus', 'auth_sessions', 'auth_challenges', 'auth_call_uses', 'auth_call_access', 'auth_users', 'auth_rate_limits'].map(table => db.prepare(`DELETE FROM ${table}`))); });
afterAll(async () => { await mf?.dispose(); });

describe('monitoring, call reporting and subscription entitlements',()=>{
  async function read(path:string,headers:Record<string,string>){return mf.dispatchFetch(`${origin}/api/admin/${path}`,{headers:{Origin:origin,...headers}});}
  async function mutate(path:string,headers:Record<string,string>,data:unknown){return mf.dispatchFetch(`${origin}/api/admin/${path}`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(data)});}
  async function staff(role:'admin'|'monitor'){
    const response=await post('signup',{email:role==='admin'?'admin1':'monitoringacc1',name:role==='admin'?'Admin1':'MonitoringAcc1',password});
    const payload=await response.json();
    await db.prepare(role==='admin'?"UPDATE auth_users SET role='admin',is_demo=1 WHERE id=?1":"UPDATE auth_users SET is_monitor=1,is_demo=1 WHERE id=?1").bind(payload.user.id).run();
    return {id:payload.user.id,headers:webHeaders(response)};
  }
  it('allows monitors to inspect sanitized records while every mutation remains administrator-only',async()=>{
    const monitor=await staff('monitor');
    const student=await signup();
    await post('call-access/consume',{},webHeaders(student.response));
    for(const section of ['accounts','calls','balances','sessions','audit','subscriptions','locations','rate-limits','challenges','legacy-access']){
      const response=await read(`database?section=${section}`,monitor.headers);
      expect(response.status).toBe(200);
      const text=JSON.stringify(await response.json());
      expect(text).not.toMatch(/password_hash|password_salt|token_hash|key_hash|code_hash|verification_id/);
    }
    expect((await read('dashboard',monitor.headers)).status).toBe(200);
    expect((await read('locations',monitor.headers)).status).toBe(200);
    for(const path of ['call-grants','sessions/revoke','subscriptions'])expect((await mutate(path,monitor.headers,{userId:student.payload.user.id,amount:2,tier:'ultra',reason:'Support request'})).status).toBe(403);
    const alias=await post('login',{email:'monitoracc1',password});
    expect((await alias.json()).user.role).toBe('monitor');
    expect((await read('database?section=passwords',monitor.headers)).status).toBe(400);
    for(const section of ['__proto__','constructor','toString'])expect((await read(`database?section=${section}`,monitor.headers)).status).toBe(400);
    expect((await read('database?section=accounts&page=0',monitor.headers)).status).toBe(400);
  });
  it('records shared location once per successful call attempt and does not double-charge retries',async()=>{
    const monitor=await staff('monitor');const student=await signup();const headers=webHeaders(student.response);
    const attemptId=crypto.randomUUID();
    const data={attemptId,location:{status:'shared',latitude:14.586,longitude:121.111,accuracy:18}};
    const first=await post('call-access/consume',data,{...headers,'CF-Connecting-IP':'192.0.2.20'});
    expect(first.status).toBe(200);expect((await first.json()).remaining).toBe(1);
    expect((await post('call-access/consume',data,headers)).status).toBe(200);
    expect(await count('auth_call_uses')).toBe(1);
    const {locations}=await (await read('locations',monitor.headers)).json();
    expect(locations).toHaveLength(1);
    expect(locations[0]).toMatchObject({id:attemptId,userName:'Test Student',locationStatus:'shared',latitude:14.586,longitude:121.111,accuracy:18,ip:'192.0.2.20'});
    expect(locations[0]).not.toHaveProperty('contact');
    expect((await post('call-access/consume',{location:{status:'denied'}},headers)).status).toBe(200);
    expect((await post('call-access/consume',{location:{status:'unavailable'}},headers)).status).toBe(429);
    expect(await db.prepare('SELECT count(*) AS count FROM auth_call_locations').first('count')).toBe(2);
  });
  it('rejects invalid coordinates before charging a call',async()=>{
    const student=await signup(),headers=webHeaders(student.response);
    for(const location of [{status:'shared',latitude:91,longitude:0,accuracy:1},{status:'shared',latitude:0,longitude:-181,accuracy:1},{status:'shared',latitude:0,longitude:0,accuracy:-1},{status:'shared',latitude:'14',longitude:121,accuracy:1},{status:'denied',latitude:0},{status:'secret'}]) expect((await post('call-access/consume',{location},headers)).status).toBe(400);
    expect(await count('auth_call_uses')).toBe(0);
  });
  it('grants calls by Gmail and changes the server-enforced tier with an audit record',async()=>{
    const admin=await staff('admin');
    const response=await post('signup',{email:'student@gmail.com',name:'Gmail Student',password,gradeYear:'Grade 12',section:'ICT A'});
    expect(response.status).toBe(200);const payload=await response.json(),headers=webHeaders(response);
    const grant=await mutate('call-grants',admin.headers,{email:'STUDENT@gmail.com',amount:3,reason:'Campus support'});
    expect(await grant.json()).toEqual({ok:true,bonusCalls:3});
    const changed=await mutate('subscriptions',admin.headers,{userId:payload.user.id,tier:'pro',reason:'Pro showcase'});
    expect(await changed.json()).toEqual({ok:true,tier:'pro'});
    expect(await (await allowance(headers)).json()).toMatchObject({tier:'pro',limit:10,remaining:13,unlimited:false});
    expect(await db.prepare('SELECT tier,grade_year,section FROM auth_users WHERE id=?1').bind(payload.user.id).first()).toEqual({tier:'pro',grade_year:'Grade 12',section:'ICT A'});
    expect((await read('users?q=student%40gmail.com',admin.headers)).status).toBe(200);
    expect(await db.prepare('SELECT count(*) FROM auth_subscription_audit').first('count(*)')).toBe(1);
  });
  it('enforces Pro allowance atomically during concurrent calls',async()=>{
    const student=await signup();await db.prepare("UPDATE auth_users SET tier='pro' WHERE id=?1").bind(student.payload.user.id).run();
    const responses=await Promise.all(Array.from({length:15},()=>post('call-access/consume',{},webHeaders(student.response))));
    expect(responses.filter(value=>value.status===200)).toHaveLength(10);expect(responses.filter(value=>value.status===429)).toHaveLength(5);
    expect(await count('auth_call_uses')).toBe(10);
  });
  it('reports the expiry that actually restores access after a tier downgrade',async()=>{
    const student=await signup();
    const headers=webHeaders(student.response);
    await db.prepare("UPDATE auth_users SET tier='pro' WHERE id=?1").bind(student.payload.user.id).run();
    for(let attempt=0;attempt<4;attempt++)expect((await post('call-access/consume',{},headers)).status).toBe(200);
    const calls=await db.prepare('SELECT id FROM auth_call_uses ORDER BY used_at,id').all<{id:string}>();
    const now=Date.now(),hour=60*60_000;
    await db.batch(calls.results.map((call,index)=>db.prepare('UPDATE auth_call_uses SET used_at=?1 WHERE id=?2').bind(now-(23-index)*hour,call.id)));
    await db.prepare("UPDATE auth_users SET tier='free' WHERE id=?1").bind(student.payload.user.id).run();
    expect(await (await allowance(headers)).json()).toMatchObject({tier:'free',limit:2,remaining:0,available:false,refreshAt:now+3*hour});
    await db.batch(calls.results.slice(0,2).map(call=>db.prepare('UPDATE auth_call_uses SET used_at=?1 WHERE id=?2').bind(now-25*hour,call.id)));
    expect(await (await allowance(headers)).json()).toMatchObject({remaining:0,available:false,refreshAt:now+3*hour});
    await db.prepare('UPDATE auth_call_uses SET used_at=?1 WHERE id=?2').bind(now-25*hour,calls.results[2].id).run();
    expect(await (await allowance(headers)).json()).toMatchObject({remaining:1,available:true,refreshAt:now+4*hour});
  });
  it('keeps the showcase account unlimited and reports every call',async()=>{
    const student=await signup();await db.prepare('UPDATE auth_users SET is_test=1 WHERE id=?1').bind(student.payload.user.id).run();
    const responses=await Promise.all(Array.from({length:35},()=>post('call-access/consume',{},webHeaders(student.response))));
    expect(responses.every(value=>value.status===200)).toBe(true);
    expect(await (await allowance(webHeaders(student.response))).json()).toMatchObject({tier:'ultra',unlimited:true,available:true,refreshAt:null});
    expect(await db.prepare('SELECT count(*) AS count FROM auth_call_locations').first('count')).toBe(35);
  });
});

describe('email verification',()=>{
  const gmail={GMAIL_CLIENT_ID:'mock-client',GMAIL_CLIENT_SECRET:'mock-secret',GMAIL_REFRESH_TOKEN:'mock-refresh',GMAIL_SENDER:'daviecrobar@gmail.com'};
  async function mailRuntime(failEmail=false){const runtime=createRuntime(gmail,failEmail);const database=await runtime.getD1Database('AUTH_DB');await migrate(database);return{runtime,database};}
  it('keeps signup pending until a correct code, saves enrollment, and prevents replay',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const started=await post('signup',{email,name:'Verified Student',password,gradeYear:'Grade 11',section:'ICT 1'}, {},runtime);
      const challenge=await started.json();expect(challenge).toHaveProperty('challengeId');expect(started.headers.get('Set-Cookie')).toBeNull();
      expect(await database.prepare('SELECT count(*) AS count FROM auth_users').first('count')).toBe(0);
      const stored=await database.prepare('SELECT code_hash FROM auth_challenges').first<{code_hash:string}>();expect(stored!.code_hash).toMatch(/^[a-f0-9]{64}$/);
      const verified=await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]}, {},runtime);
      expect(verified.status).toBe(200);expect((await verified.json()).user).toMatchObject({gradeYear:'Grade 11',section:'ICT 1',role:'user',tier:'free'});
      expect((await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]}, {},runtime)).status).toBe(400);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_sessions').first('count')).toBe(1);
    }finally{await runtime.dispose();}
  });
  it('requires a code for ordinary password login and supports passwordless email login',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const signupChallenge=await (await post('signup',{email,name:'Verified Student',password},{},runtime)).json();
      await post('verify',{challengeId:signupChallenge.challengeId,code:deliveredCodes.at(-1)},{},runtime);
      const passwordLogin=await post('login',{email,password},{},runtime);expect(passwordLogin.headers.get('Set-Cookie')).toBeNull();
      const challenge=await passwordLogin.json();expect(challenge.kind).toBe('login');
      const code=deliveredCodes.at(-1);
      expect((await post('verify',{challengeId:challenge.challengeId,code},{},runtime)).status).toBe(200);
      const emailLogin=await post('login',{email,method:'email'},{},runtime);expect(emailLogin.status).toBe(200);
      const emailChallenge=await emailLogin.json();expect((await post('verify',{challengeId:emailChallenge.challengeId,code:deliveredCodes.at(-1)},{},runtime)).status).toBe(200);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_sessions').first('count')).toBe(3);
    }finally{await runtime.dispose();}
  });
  it('enforces Unicode name uniqueness when competing email-verified signups finish',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const first=await (await post('signup',{email:'first@gmail.com',name:'Élodie',password},{},runtime)).json();
      const firstCode=deliveredCodes.at(-1);
      const second=await (await post('signup',{email:'second@gmail.com',name:'élodie',password},{},runtime)).json();
      const secondCode=deliveredCodes.at(-1);
      const responses=await Promise.all([
        post('verify',{challengeId:first.challengeId,code:firstCode},{},runtime),
        post('verify',{challengeId:second.challengeId,code:secondCode},{},runtime),
      ]);
      expect(responses.map(response=>response.status).sort()).toEqual([200,409]);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_users').first('count')).toBe(1);
      expect(await database.prepare('SELECT name_key FROM auth_users').first('name_key')).toBe('élodie');
      expect(await database.prepare('SELECT count(*) AS count FROM auth_sessions').first('count')).toBe(1);
    }finally{await runtime.dispose();}
  });
  it('locks attempts, respects resend cooldown, and invalidates the previous code on resend',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const challenge=await (await post('signup',{email,name:'Verified Student',password},{},runtime)).json();
      const wrong=deliveredCodes[0]==='000000'?'111111':'000000';
      for(let attempt=0;attempt<5;attempt++)expect((await post('verify',{challengeId:challenge.challengeId,code:wrong},{},runtime)).status).toBe(400);
      expect((await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]},{},runtime)).status).toBe(429);
      expect((await post('resend',{challengeId:challenge.challengeId},{},runtime)).status).toBe(429);
      await database.prepare('UPDATE auth_challenges SET last_sent_at=last_sent_at-61000').run();
      const resent=await post('resend',{challengeId:challenge.challengeId},{},runtime);expect(resent.status).toBe(200);const next=await resent.json();
      expect(next.challengeId).not.toBe(challenge.challengeId);
      expect((await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]},{},runtime)).status).toBe(400);
      expect((await post('verify',{challengeId:next.challengeId,code:deliveredCodes.at(-1)},{},runtime)).status).toBe(200);
    }finally{await runtime.dispose();}
  });
  it('does not create an account or retain a usable challenge when delivery fails',async()=>{
    const {runtime,database}=await mailRuntime(true);
    try{
      const response=await post('signup',{email,name:'Verified Student',password},{},runtime);
      expect(response.status).toBe(503);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_challenges').first('count')).toBe(0);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_users').first('count')).toBe(0);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_sessions').first('count')).toBe(0);
      expect(deliveredCodes).toHaveLength(0);
    }finally{await runtime.dispose();}
  });
  it('rejects expired codes and binds challenges to the session client',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const challenge=await (await post('signup',{email,name:'Verified Student',password,client:'native'},{Origin:'https://localhost'},runtime)).json();
      expect((await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]},{},runtime)).status).toBe(400);
      await database.prepare('UPDATE auth_challenges SET expires_at=0').run();
      expect((await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0],client:'native'},{Origin:'https://localhost'},runtime)).status).toBe(400);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_users').first('count')).toBe(0);
    }finally{await runtime.dispose();}
  });
  it('creates one session when a valid code is verified concurrently',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const challenge=await (await post('signup',{email,name:'Verified Student',password,role:'admin',isTest:true,isDemo:true,tier:'ultra'},{},runtime)).json();
      const responses=await Promise.all(Array.from({length:4},()=>post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]},{},runtime)));
      expect(responses.filter(response=>response.status===200)).toHaveLength(1);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_sessions').first('count')).toBe(1);
      expect(await database.prepare('SELECT role,is_test,is_demo,tier FROM auth_users').first()).toEqual({role:'user',is_test:0,is_demo:0,tier:'free'});
    }finally{await runtime.dispose();}
  });
  it('keeps provisioned demo password login available and revokes pending codes when passwords change',async()=>{
    const {runtime,database}=await mailRuntime();
    try{
      const challenge=await (await post('signup',{email,name:'Verified Student',password},{},runtime)).json();
      await post('verify',{challengeId:challenge.challengeId,code:deliveredCodes[0]},{},runtime);
      const pending=await (await post('login',{email,password},{},runtime)).json();
      await database.prepare("UPDATE auth_users SET password_hash=?1,is_demo=1").bind('a'.repeat(64)).run();
      expect((await post('verify',{challengeId:pending.challengeId,code:deliveredCodes.at(-1)},{},runtime)).status).toBe(400);
      expect(await database.prepare('SELECT count(*) AS count FROM auth_sessions').first('count')).toBe(0);
      const old=await database.prepare('SELECT password_hash,password_salt FROM auth_challenges').first();expect(old).toBeNull();
      const source=await signup();
      const credentials=await db.prepare('SELECT password_hash,password_salt FROM auth_users WHERE id=?1').bind(source.payload.user.id).first<{password_hash:string;password_salt:string}>();
      await database.prepare('UPDATE auth_users SET password_hash=?1,password_salt=?2').bind(credentials!.password_hash,credentials!.password_salt).run();
      const login=await post('login',{email,password},{},runtime);
      expect(login.status).toBe(200);expect(login.headers.get('Set-Cookie')).toContain('HttpOnly');
      expect(await login.json()).toHaveProperty('user');
    }finally{await runtime.dispose();}
  });
});

describe('legacy website redirect', () => {
  it('redirects website paths and queries to the configured HTTPS origin, including double-slash paths', async () => {
    const runtime = createRuntime({ CANONICAL_ORIGIN: 'https://monotapv2.pages.dev' });
    try {
      for (const path of ['/', '/monotapmain.html?source=bookmark&name=a%20b', '//external.example/path?next=https%3A%2F%2Fexternal.example']) {
        const response = await runtime.dispatchFetch(`${origin}${path}`, { redirect: 'manual' });
        expect(response.status).toBe(308);
        expect(response.headers.get('Location')).toBe(`https://monotapv2.pages.dev${path}`);
      }
      const capabilities = await runtime.dispatchFetch(`${origin}/api/auth/capabilities`, { redirect: 'manual' });
      expect(capabilities.status).toBe(200);
      expect(capabilities.headers.get('Location')).toBeNull();
      expect(await capabilities.json()).toMatchObject({ signup: true, login: true, verification: false });
    } finally { await runtime.dispose(); }
  });
  it('serves assets when the redirect is unset or already at the canonical origin', async () => {
    expect(await (await mf.dispatchFetch(`${origin}/monotapmain.html`)).text()).toBe('app asset');
    const runtime = createRuntime({ CANONICAL_ORIGIN: origin });
    try {
      const response = await runtime.dispatchFetch(`${origin}/?from=canonical`, { redirect: 'manual' });
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('app asset');
    } finally { await runtime.dispose(); }
  });
  it.each(['not a URL', 'http://monotapv2.pages.dev', 'https://user:secret@monotapv2.pages.dev', 'https://monotapv2.pages.dev/path', 'https://monotapv2.pages.dev/?next=external', 'https://monotapv2.pages.dev/#section'])('ignores an invalid canonical origin configuration', async canonical => {
    const runtime = createRuntime({ CANONICAL_ORIGIN: canonical });
    try {
      const response = await runtime.dispatchFetch(`${origin}/`, { redirect: 'manual' });
      expect(response.status).toBe(200);
      expect(response.headers.get('Location')).toBeNull();
    } finally { await runtime.dispose(); }
  });
});

describe('simple school-account authentication', () => {
  it('signs up immediately and accepts short, full, uppercase, and padded usernames', async () => {
    const { response, payload } = await signup('  VALENCIA.447728  ');
    expect(payload.user.email).toBe(email);
    expect(await count('auth_users')).toBe(1);
    expect(await count('auth_sessions')).toBe(1);
    expect(await count('auth_challenges')).toBe(0);
    const login = await post('login', { email: `  VALENCIA.447728@${domain.toUpperCase()}  `, password });
    expect(login.status).toBe(200);
    expect((await login.json()).user).toEqual(payload.user);
    expect(response.headers.get('Set-Cookie')).toContain('HttpOnly; Secure; SameSite=Lax');
  });
  it.each([`student@sub.${domain}`, `student@${domain}.evil.com`])('rejects another domain: %s', async address => {
    expect((await post('signup', { email: address, name: 'Student', password })).status).toBe(403);
  });
  it.each(['', 'a..b', '.ab', 'ab.', `a@@${domain}`, `${'x'.repeat(65)}@${domain}`, 'a b', 'a\0b'])('rejects malformed username: %s', async address => {
    expect((await post('signup', { email: address, name: 'Student', password })).status).toBe(400);
  });
  it('requires name and passwords, rejects duplicates, and checks login credentials', async () => {
    expect((await post('signup', { email, name: '', password })).status).toBe(400);
    expect((await post('signup', { email, name: 'Student', password: 'short' })).status).toBe(400);
    await signup();
    expect((await post('signup', { email: 'valencia.447728', name: 'Student', password })).status).toBe(409);
    expect((await post('login', { email, password: 'wrong-password' })).status).toBe(401);
    expect((await post('login', { email: 'unknown.447729', password })).status).toBe(401);
    expect(await count('auth_sessions')).toBe(1);
  });
  it('rejects enrollment fields that exceed their limits after Unicode normalization',async()=>{
    for(const enrollment of [{gradeYear:'ﬃ'.repeat(20)},{section:'ﬃ'.repeat(25)}]){
      const response=await post('signup',{email:'enrollment@gmail.com',name:'Enrollment Student',password,...enrollment});
      expect(response.status).toBe(400);
      expect(await count('auth_users')).toBe(0);
      expect(await count('auth_sessions')).toBe(0);
    }
  });
  it('creates one account and session when duplicate signup requests race', async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => post('signup', { email, name: 'Student', password })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect(await count('auth_users')).toBe(1); expect(await count('auth_sessions')).toBe(1);
  });
  it('advertises password fallback and disables email codes without mail configuration', async () => {
    expect(await (await mf.dispatchFetch(`${origin}/api/auth/capabilities`)).json()).toEqual({ signup: true, login: true, verification: false, email: false, sms: false });
    for (const path of ['verify', 'resend']) expect((await post(path, { challengeId: 'legacy', code: '123456' })).status).toBe(503);
    const unavailable = createRuntime({ AUTH_SECRET: '' });
    try { expect(await (await unavailable.dispatchFetch(`${origin}/api/auth/capabilities`)).json()).toMatchObject({ signup: false, login: false, verification: false }); }
    finally { await unavailable.dispose(); }
  });
});

describe('sessions and request boundaries', () => {
  it('uses HttpOnly cookies, persists token hashes, separates clients, and logs out', async () => {
    const { response, payload } = await signup();
    expect(payload.token).toBeUndefined();
    const cookie = response.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/^__Host-monotap_session=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800$/);
    const token = cookie.match(/=([a-f0-9]{64})/)![1];
    expect(await db.prepare('SELECT token_hash,client FROM auth_sessions').first()).toEqual({ token_hash: createHash('sha256').update(token).digest('hex'), client: 'web' });
    const session = await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: { Origin: origin, ...webHeaders(response) } });
    expect(session.status).toBe(200); expect(await session.json()).toEqual(payload); expect(session.headers.get('Cache-Control')).toBe('no-store');
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: { Origin: 'https://localhost', Authorization: `Bearer ${token}` } })).status).toBe(401);
    const logout = await post('logout', {}, webHeaders(response)); expect(logout.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: webHeaders(response) })).status).toBe(401);
  });
  it('uses native Bearer tokens and never accepts them as web cookies', async () => {
    const { response, payload } = await signup(email, { Origin: 'https://localhost' });
    expect(payload.token).toMatch(/^[a-f0-9]{64}$/); expect(response.headers.get('Set-Cookie')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://localhost'); expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: { Authorization: `Bearer ${payload.token}` } })).status).toBe(200);
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: { Origin: origin, Cookie: `__Host-monotap_session=${payload.token}` } })).status).toBe(401);
    expect((await post('login', { email, password }, { Origin: 'https://localhost' })).status).toBe(400);
    expect((await post('login', { email, password, client: 'native' })).status).toBe(400);
    const login = await post('login', { email: 'valencia.447728', password, client: 'native' }, { Origin: 'capacitor://localhost' });
    expect(login.status).toBe(200); expect((await login.json()).token).toMatch(/^[a-f0-9]{64}$/);
    await post('logout', {}, { Origin: 'https://localhost', Authorization: `Bearer ${payload.token}` });
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: { Authorization: `Bearer ${payload.token}` } })).status).toBe(401);
  });
  it('rejects expired sessions and revokes every session after password changes', async () => {
    const { response } = await signup();
    await db.prepare('UPDATE auth_sessions SET expires_at=?1').bind(Date.now() - 1).run();
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { headers: webHeaders(response) })).status).toBe(401);
    const login = await post('login', { email, password }); expect(login.status).toBe(200);
    await db.prepare('UPDATE auth_users SET password_hash=?1').bind('a'.repeat(64)).run();
    expect(await count('auth_sessions')).toBe(0);
  });
  it('enforces canonical per-account rate limits across email forms and different IPs', async () => {
    for (let i = 0; i < 8; i++) expect((await post('login', { email: i % 2 ? 'valencia.447728' : email.toUpperCase(), password }, { 'CF-Connecting-IP': `192.0.2.${i + 1}` })).status).toBe(401);
    const limited = await post('login', { email, password }, { 'CF-Connecting-IP': '192.0.2.99' });
    expect(limited.status).toBe(429); expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await db.prepare('SELECT key_hash FROM auth_rate_limits').all<{ key_hash: string }>()).results.every(row => /^[a-f0-9]{64}$/.test(row.key_hash))).toBe(true);
  });
  it('requires trusted origins, valid JSON, a bounded body, and allowed preflight methods', async () => {
    expect((await post('signup', { email, password, name: 'Student' }, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await mf.dispatchFetch(`${origin}/api/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status).toBe(403);
    expect((await mf.dispatchFetch(`${origin}/api/auth/logout`, { method: 'POST', headers: { Origin: origin }, body: '{}' })).status).toBe(415);
    expect((await post('logout', [])).status).toBe(400); expect((await post('logout', { extra: 'x'.repeat(4100) })).status).toBe(413);
    const options = await mf.dispatchFetch(`${origin}/api/auth/session`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'Authorization' } });
    expect(options.status).toBe(204); expect(options.headers.get('Access-Control-Allow-Credentials')).toBe('true');
    expect((await mf.dispatchFetch(`${origin}/api/auth/session`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'DELETE' } })).status).toBe(403);
    expect(await (await mf.dispatchFetch(`${origin}/`)).text()).toBe('app asset');
  });
});

describe('two rolling daily calls', () => {
  it('allows exactly two concurrent uses shared across web and native sessions', async () => {
    const { response } = await signup(); const cookie = webHeaders(response);
    const native = await post('login', { email, password, client: 'native' }, { Origin: 'https://localhost' });
    const token = (await native.json()).token;
    const nativeHeaders = { Origin: 'https://localhost', Authorization: `Bearer ${token}` };
    expect(await (await allowance(cookie)).json()).toMatchObject({ available: true, remaining: 2, limit: 2, refreshAt: null });
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => post('call-access/consume', {}, i % 2 ? nativeHeaders : cookie)));
    expect(results.filter(r => r.status === 200)).toHaveLength(2); expect(results.filter(r => r.status === 429)).toHaveLength(4);
    expect(await count('auth_call_uses')).toBe(2);
    const denied = results.find(r => r.status === 429)!;
    expect(await denied.json()).toMatchObject({ available: false, remaining: 0, limit: 2 }); expect(Number(denied.headers.get('Retry-After'))).toBeGreaterThan(86000);
    const headers = webHeaders(await post('login', { email, password }));
    expect(await (await allowance(headers)).json()).toMatchObject({ available: false, remaining: 0 });
  });
  it('refreshes each used call 24 hours later and blocks unauthenticated or expired sessions', async () => {
    expect((await allowance({})).status).toBe(401); expect((await post('call-access/consume', {})).status).toBe(401);
    const { response } = await signup(); const cookie = webHeaders(response);
    const first = await post('call-access/consume', {}, cookie);
    expect(await first.json()).toMatchObject({ available: true, remaining: 1, limit: 2 });
    await post('call-access/consume', {}, cookie);
    const uses = (await db.prepare('SELECT id FROM auth_call_uses ORDER BY used_at,id').all<{ id: string }>()).results;
    await db.prepare('UPDATE auth_call_uses SET used_at=?1 WHERE id=?2').bind(Date.now() - 24 * 60 * 60_000 - 1, uses[0].id).run();
    expect(await (await allowance(cookie)).json()).toMatchObject({ available: true, remaining: 1 });
    expect((await post('call-access/consume', {}, cookie)).status).toBe(200); expect((await post('call-access/consume', {}, cookie)).status).toBe(429);
    await db.prepare('UPDATE auth_sessions SET expires_at=?1').bind(Date.now() - 1).run();
    expect((await post('call-access/consume', {}, cookie)).status).toBe(401);
  });
  it('preserves previous one-call usage when upgrading the schema', async () => {
    const runtime = createRuntime();
    try {
      const database = await runtime.getD1Database('AUTH_DB');
      await migrate(database, ['0001_auth.sql', '0002_password_revocation.sql', '0003_call_access.sql']);
      await database.prepare('INSERT INTO auth_users(id,email,name,password_hash,password_salt,created_at) VALUES(?1,?2,?3,?4,?5,?6)').bind('legacy-user', email, 'Student', 'a'.repeat(64), 'b'.repeat(32), Date.now()).run();
      const usedAt = Date.now(); await database.prepare('INSERT INTO auth_call_access(user_id,last_used_at) VALUES(?1,?2)').bind('legacy-user', usedAt).run();
      await migrate(database, ['0004_two_daily_calls.sql']);
      expect(await database.prepare('SELECT user_id,used_at FROM auth_call_uses').first()).toEqual({ user_id: 'legacy-user', used_at: usedAt });
    } finally { await runtime.dispose(); }
  });
});

describe('unique account names and administrator authorization', () => {
  async function adminRequest(path: string, headers: Record<string, string>, data?: unknown) {
    return mf.dispatchFetch(`${origin}/api/admin/${path}`, { method: data === undefined ? 'GET' : 'POST', headers: { Origin: origin, ...headers, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  }
  async function adminAccount() {
    const response = await post('signup', { email: 'monotap.admin', name: 'Monotap Administrator', password });
    const payload = await response.json();
    await db.prepare("UPDATE auth_users SET role='admin' WHERE id=?1").bind(payload.user.id).run();
    return { id: payload.user.id as string, headers: webHeaders(response) };
  }
  it('preserves legacy users and call records while disambiguating existing duplicate names', async () => {
    const runtime = createRuntime();
    try {
      const database = await runtime.getD1Database('AUTH_DB');
      await migrate(database, ['0001_auth.sql', '0002_password_revocation.sql', '0003_call_access.sql', '0004_two_daily_calls.sql']);
      for (const [id, address, name] of [['first', `first@${domain}`, 'Student'], ['second', `second@${domain}`, ' student ']]) {
        await database.prepare('INSERT INTO auth_users(id,email,name,password_hash,password_salt,created_at) VALUES(?1,?2,?3,?4,?5,?6)').bind(id, address, name, 'a'.repeat(64), 'b'.repeat(32), 1).run();
      }
      await database.prepare("INSERT INTO auth_call_uses(id,user_id,used_at) VALUES('saved-use','first',42)").run();
      await migrate(database, ['0005_unique_accounts_admin.sql']);
      const users = (await database.prepare('SELECT id,name,name_key,username,role,is_test FROM auth_users ORDER BY id').all()).results;
      expect(users).toHaveLength(2);
      expect(users[0]).toMatchObject({ id: 'first', name: 'Student', name_key: 'student', username: 'first', role: 'user', is_test: 0 });
      expect(users[1]).toMatchObject({ id: 'second', name: 'student [second]', username: 'second', role: 'user', is_test: 0 });
      expect(await database.prepare("SELECT user_id,used_at,source FROM auth_call_uses WHERE id='saved-use'").first()).toEqual({ user_id: 'first', used_at: 42, source: 'daily' });
    } finally { await runtime.dispose(); }
  });
  it('normalizes Unicode, case, and whitespace before enforcing a race-safe unique name', async () => {
    const results = await Promise.all([
      post('signup', { email: 'person.one', name: ' Ａｌｉｃｅ  Ｓｍｉｔｈ ', password }),
      post('signup', { email: 'person.two', name: 'alice smith', password }),
      post('signup', { email: 'person.three', name: 'ALICE   SMITH', password }),
    ]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409, 409]);
    expect(await count('auth_users')).toBe(1);
    expect(await count('auth_sessions')).toBe(1);
    expect(await db.prepare('SELECT name_key,role,is_test FROM auth_users').first()).toEqual({ name_key: 'alice smith', role: 'user', is_test: 0 });
  });
  it('ignores forged roles and test markers at signup and blocks ordinary accounts on every admin endpoint', async () => {
    const response = await post('signup', { email, name: 'Normal Person', password, role: 'admin', isTest: true });
    expect(await response.clone().json()).toMatchObject({ user: { username: 'valencia.447728', role: 'user', isTest: false } });
    const headers = webHeaders(response);
    for (const path of ['dashboard', 'users?q=']) {
      expect((await adminRequest(path, {})).status).toBe(401);
      expect((await adminRequest(path, headers)).status).toBe(403);
    }
    for (const path of ['call-grants', 'sessions/revoke']) expect((await adminRequest(path, headers, { userId: 'invented', amount: 2, reason: 'Support request' })).status).toBe(403);
    expect(await db.prepare('SELECT count(*) AS count FROM auth_admin_audit').first('count')).toBe(0);
  });
  it('rechecks role changes and expired native administrator sessions', async () => {
    const admin = await adminAccount();
    const login = await post('login', { email: 'monotap.admin', password, client: 'native' }, { Origin: 'capacitor://localhost' });
    const nativeHeaders = { Origin: 'capacitor://localhost', Authorization: `Bearer ${(await login.json()).token}` };
    expect((await adminRequest('dashboard', nativeHeaders)).status).toBe(200);
    await db.prepare("UPDATE auth_users SET role='user' WHERE id=?1").bind(admin.id).run();
    expect((await adminRequest('dashboard', admin.headers)).status).toBe(403);
    expect((await adminRequest('call-grants', nativeHeaders, { userId: admin.id, amount: 1, reason: 'Support request' })).status).toBe(403);
    await db.prepare('UPDATE auth_sessions SET expires_at=0').run();
    expect((await adminRequest('dashboard', nativeHeaders)).status).toBe(401);
  });
  it('grants extra uses atomically, audits the grant, and shares extras across concurrent clients', async () => {
    const admin = await adminAccount();
    const student = await signup();
    const grant = await adminRequest('call-grants', admin.headers, { userId: student.payload.user.id, amount: 3, reason: 'Student support request' });
    expect(grant.status).toBe(200);
    expect(await grant.json()).toEqual({ ok: true, bonusCalls: 3 });
    const cookie = webHeaders(student.response);
    const nativeLogin = await post('login', { email, password, client: 'native' }, { Origin: 'https://localhost' });
    const nativeHeaders = { Origin: 'https://localhost', Authorization: `Bearer ${(await nativeLogin.json()).token}` };
    expect(await (await allowance(cookie)).json()).toMatchObject({ remaining: 5, limit: 2, bonusCalls: 3 });
    const results = await Promise.all(Array.from({ length: 9 }, (_, i) => post('call-access/consume', {}, i % 2 ? cookie : nativeHeaders)));
    expect(results.filter(r => r.status === 200)).toHaveLength(5);
    expect(results.filter(r => r.status === 429)).toHaveLength(4);
    expect(await db.prepare('SELECT remaining FROM auth_call_bonus').first('remaining')).toBe(0);
    expect(await db.prepare("SELECT count(*) FROM auth_call_uses WHERE source='daily'").first('count(*)')).toBe(2);
    const dashboard = await (await adminRequest('dashboard', admin.headers)).json();
    expect(dashboard.stats).toMatchObject({ accounts: 2, admins: 1, testAccounts: 0, callsToday: 5, bonusCalls: 0 });
    expect(dashboard.recentActivity).toHaveLength(1);
    expect(dashboard.recentActivity[0]).toMatchObject({ actorName: 'Monotap Administrator', targetName: 'Test Student', action: 'call-grant', amount: 3, reason: 'Student support request' });
    const users = await (await adminRequest('users?q=valencia', admin.headers)).json();
    expect(users.users).toHaveLength(1);
    expect(users.users[0]).toMatchObject({ isTest: false, bonusCalls: 0, username: 'valencia.447728' });
    expect(users.users[0]).not.toHaveProperty('password_hash');
    expect((await (await adminRequest('users?q=%25', admin.headers)).json()).users).toHaveLength(0);
  });
  it('validates grants, prevents exceeding the bonus cap during races, and safely revokes only user sessions', async () => {
    const admin = await adminAccount(); const student = await signup(); const userId = student.payload.user.id;
    for (const amount of [0, -1, 101, 1.5, '3']) expect((await adminRequest('call-grants', admin.headers, { userId, amount, reason: 'Support request' })).status).toBe(400);
    expect((await adminRequest('call-grants', admin.headers, { userId, amount: 1, reason: 'x' })).status).toBe(400);
    expect((await adminRequest('call-grants', admin.headers, { userId: 'missing', amount: 1, reason: 'Support request' })).status).toBe(404);
    await db.prepare('INSERT INTO auth_call_bonus(user_id,remaining) VALUES(?1,995)').bind(userId).run();
    const grants = await Promise.all(Array.from({ length: 4 }, () => adminRequest('call-grants', admin.headers, { userId, amount: 3, reason: 'Support request' })));
    expect(grants.filter(r => r.status === 200)).toHaveLength(1);
    expect(grants.filter(r => r.status === 409)).toHaveLength(3);
    expect(await db.prepare('SELECT remaining FROM auth_call_bonus').first('remaining')).toBe(998);
    expect((await adminRequest('sessions/revoke', admin.headers, { userId: admin.id, reason: 'Support request' })).status).toBe(400);
    const revoked = await adminRequest('sessions/revoke', admin.headers, { userId, reason: 'Student requested sign out' });
    expect(await revoked.json()).toEqual({ ok: true, revoked: 1 });
    expect((await allowance(webHeaders(student.response))).status).toBe(401);
    expect((await adminRequest('dashboard', admin.headers)).status).toBe(200);
  });
});
