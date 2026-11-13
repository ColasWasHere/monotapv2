import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { GMAIL_SENDER, isMain, readCredentialJson, secretPath, writeSecrets } from './auth-common.mjs';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

export function parseGmailArgs(args) {
  const options = { client: '.wrangler/google-oauth-client.json', output: '.wrangler/gmail-secrets.json', help: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (seen.has(arg)) throw new Error(`Duplicate option: ${arg}`);
    seen.add(arg);
    if (arg === '--help') options.help = true;
    else if (arg === '--client' || arg === '--output') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${arg} requires a path.`);
      options[arg.slice(2)] = args[++i];
    } else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

export function desktopClient(value) {
  const client = value?.installed;
  if (!client || typeof client.client_id !== 'string' || !/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(client.client_id) || typeof client.client_secret !== 'string' || !client.client_secret.trim() || client.client_secret.length > 4096 || /[\r\n\0]/.test(client.client_secret)) {
    throw new Error('Use the downloaded JSON for a Google OAuth Desktop app client.');
  }
  return { clientId: client.client_id, clientSecret: client.client_secret };
}

export function createPkce() {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url'), state: randomBytes(32).toString('base64url') };
}

export function authorizationUrl(clientId, redirectUri, pkce) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `openid email ${GMAIL_SCOPE}`,
    access_type: 'offline',
    prompt: 'consent',
    login_hint: GMAIL_SENDER,
    state: pkce.state,
    code_challenge: pkce.challenge,
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export async function openAuthorizationUrl(url, { platform = process.platform, spawnImpl = spawn, timeoutMs = 5000 } = {}) {
  let target;
  try { target = new URL(url); }
  catch { return false; }
  if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth' || target.username || target.password) return false;
  const command = {
    win32: ['rundll32.exe', ['url.dll,FileProtocolHandler', target.toString()]],
    darwin: ['open', [target.toString()]],
    linux: ['xdg-open', [target.toString()]],
  }[platform];
  if (!command) return false;
  return new Promise((resolveOpen) => {
    let timer;
    let finished = false;
    const finish = (opened) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolveOpen(opened);
    };
    try {
      // The URL is a single argument; no shell interprets its OAuth query parameters.
      const child = spawnImpl(command[0], command[1], { shell: false, stdio: 'ignore', windowsHide: true, detached: true });
      child.once('error', () => finish(false));
      child.once('exit', (code) => finish(code === 0));
      child.unref();
      // Some desktop launchers stay attached to the browser. Stop waiting without closing it.
      timer = setTimeout(() => finish(false), timeoutMs);
    } catch {
      finish(false);
    }
  });
}

export async function promptGmailAuthorization(url, { log = console.log, openBrowser = openAuthorizationUrl } = {}) {
  log(`Opening Google sign-in. Choose ${GMAIL_SENDER}. It requests permission to send verification email and confirm your account email. You can also open this link manually:`);
  log(url);
  let opened = false;
  try { opened = await openBrowser(url); }
  catch { /* Browser errors must not interrupt the manual sign-in flow. */ }
  if (!opened) log('If the browser did not open, copy the link above into your browser.');
}

function equalState(actual, expected) {
  const actualBytes = Buffer.from(actual ?? '');
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export async function startCallback(state, { timeoutMs = 300_000 } = {}) {
  let complete;
  let fail;
  let timer;
  let finished = false;
  const code = new Promise((resolveCode, rejectCode) => { complete = resolveCode; fail = rejectCode; });
  // Attach immediately so an early callback failure cannot cause an unhandled rejection.
  code.catch(() => {});
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 10_000, headersTimeout: 10_000 }, (request, response) => {
    const reply = (status, text) => {
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'", 'X-Content-Type-Options': 'nosniff' });
      response.end(text);
    };
    if (request.method !== 'GET' || !request.url || request.url.length > 8192) return reply(400, 'Invalid callback request.');
    let url;
    try { url = new URL(request.url, 'http://127.0.0.1'); }
    catch { return reply(400, 'Invalid callback request.'); }
    if (url.pathname !== '/oauth/callback') return reply(404, 'Not found.');
    if (url.searchParams.getAll('state').length !== 1 || !equalState(url.searchParams.get('state'), state)) return reply(400, 'OAuth state did not match. Try the sign-in link again.');
    if (finished) return reply(410, 'This sign-in attempt has finished.');
    if (url.searchParams.has('error')) {
      reply(400, 'Google authorization was not completed. You may close this tab.');
      finished = true;
      clearTimeout(timer);
      fail(new Error('Google authorization was denied or cancelled.'));
      server.close();
      return;
    }
    const authorizationCode = url.searchParams.get('code');
    if (url.searchParams.getAll('code').length !== 1 || !authorizationCode || authorizationCode.length > 4096) return reply(400, 'Missing authorization code.');
    reply(200, 'Google sign-in received. Return to the terminal to finish setup. You may close this tab.');
    finished = true;
    clearTimeout(timer);
    complete(authorizationCode);
    server.close();
  });
  server.maxHeadersCount = 20;
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', () => rejectListen(new Error('Could not start the local OAuth callback listener.')));
    server.listen(0, '127.0.0.1', resolveListen);
  });
  timer = setTimeout(() => {
    finished = true;
    fail(new Error('Google sign-in timed out. Run auth:gmail again.'));
    server.close();
    server.closeAllConnections();
  }, timeoutMs);
  const address = server.address();
  return {
    redirectUri: `http://127.0.0.1:${address.port}/oauth/callback`,
    code,
    close() {
      clearTimeout(timer);
      if (!finished) { finished = true; fail(new Error('Google sign-in was stopped.')); }
      server.close();
      server.closeAllConnections();
    },
  };
}

export async function googleJson(url, options, { fetchImpl = fetch, timeoutMs = 15_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...options, signal: controller.signal, redirect: 'error' });
    if (!response.ok || !response.body || Number(response.headers.get('content-length') ?? 0) > 65_536) throw new Error();
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 65_536) { await reader.cancel(); throw new Error(); }
      chunks.push(value);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new Error('Google OAuth request failed. Check the Desktop client, consent configuration, and network connection. Response details were suppressed.');
  } finally {
    clearTimeout(timer);
  }
}

export async function exchangeAuthorization(client, authorizationCode, redirectUri, verifier, dependencies = {}) {
  const token = await googleJson(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: authorizationCode, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }),
  }, dependencies);
  if (typeof token.access_token !== 'string' || !token.access_token || /[\r\n\0]/.test(token.access_token) || typeof token.refresh_token !== 'string' || !token.refresh_token || typeof token.token_type !== 'string' || token.token_type.toLowerCase() !== 'bearer') {
    throw new Error('Google did not return the required access and refresh tokens. Grant consent again with the intended sender account.');
  }
  const granted = new Set(typeof token.scope === 'string' ? token.scope.split(/\s+/) : []);
  if (!granted.has(GMAIL_SCOPE) || !granted.has('openid') || !(granted.has('email') || granted.has(EMAIL_SCOPE))) throw new Error('Google did not grant Gmail send and email identity scopes.');
  const identity = await googleJson(USERINFO_URL, { headers: { Authorization: `Bearer ${token.access_token}` } }, dependencies);
  if (identity.email_verified !== true || typeof identity.email !== 'string' || identity.email.toLowerCase() !== GMAIL_SENDER) throw new Error(`Sign in with the verified Google account ${GMAIL_SENDER}.`);
  return { GMAIL_CLIENT_ID: client.clientId, GMAIL_CLIENT_SECRET: client.clientSecret, GMAIL_REFRESH_TOKEN: token.refresh_token, GMAIL_SENDER };
}

export async function setupGmail(options, { log = console.log } = {}) {
  const client = desktopClient(await readCredentialJson(options.client));
  await secretPath(options.output, { output: true });
  const pkce = createPkce();
  const callback = await startCallback(pkce.state);
  try {
    await promptGmailAuthorization(authorizationUrl(client.clientId, callback.redirectUri, pkce), { log });
    const authorizationCode = await callback.code;
    const secrets = await exchangeAuthorization(client, authorizationCode, callback.redirectUri, pkce.verifier);
    await writeSecrets(options.output, secrets);
    log(`Credentials saved to ${options.output}. No secrets were uploaded to Cloudflare.`);
    log('Next, review: npm run auth:provision -- --migrate --secrets .wrangler/gmail-secrets.json');
    log('External Google OAuth apps in Testing expire Gmail refresh tokens after seven days. Use an appropriate Production consent configuration for continued delivery.');
  } finally {
    callback.close();
  }
}

if (isMain(import.meta.url)) {
  try {
    const options = parseGmailArgs(process.argv.slice(2));
    if (options.help) console.log('Usage: npm run auth:gmail -- [--client .wrangler/google-oauth-client.json] [--output .wrangler/gmail-secrets.json]\nDownload an OAuth Desktop app client JSON and keep it in .wrangler/. Existing output files are never overwritten.');
    else await setupGmail(options);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
