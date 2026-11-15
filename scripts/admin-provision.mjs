import { spawn } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMain, parseJsonc, PROJECT_ROOT, readCredentialJson, runWrangler, secretPath, wranglerEnvironment } from './auth-common.mjs';

export function parseAdminArgs(args) {
  const options = { apply: false, normalizeNames: false, normalizeOnly: false, config: 'wrangler.jsonc', output: '.wrangler/admin-accounts.json', adminUsername: 'monotap.admin', testUsername: 'monotap.test', help: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (seen.has(arg)) throw new Error(`Duplicate option: ${arg}`);
    seen.add(arg);
    if (arg === '--apply') options.apply = true;
    else if (arg === '--normalize-names') options.normalizeNames = true;
    else if (arg === '--normalize-only') { options.normalizeOnly = true; options.normalizeNames = true; }
    else if (arg === '--help') options.help = true;
    else if (['--config', '--output', '--admin-username', '--test-username'].includes(arg)) {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${arg} requires a path.`);
      const key = arg === '--admin-username' ? 'adminUsername' : arg === '--test-username' ? 'testUsername' : arg.slice(2);
      options[key] = args[++i];
    } else throw new Error(`Unknown option: ${arg}`);
  }
  for (const key of ['adminUsername', 'testUsername']) {
    options[key] = options[key].toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9.-]{0,38}[a-z0-9])?$/.test(options[key]) || options[key].includes('..')) throw new Error('Provisioning usernames must use 1–40 letters, digits, dots, or hyphens.');
  }
  if (options.adminUsername === options.testUsername) throw new Error('Administrator and test usernames must be different.');
  return options;
}
function canonicalName(value) { return value.normalize('NFKC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, ' ').trim().replace(/\s+/gu, ' ').slice(0, 80); }
export function normalizedNames(users) {
  const occupied = new Set(users.map(user => canonicalName(user.name).toLowerCase()));
  const assigned = new Set();
  return [...users].sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id)).map(user => {
    let name = canonicalName(user.name) || 'Account';
    if (assigned.has(name.toLowerCase())) {
      const suffix = ` [${user.id}]`;
      let candidate = `${name.slice(0, Math.max(1, 80 - suffix.length))}${suffix}`;
      let attempt = 1;
      while (occupied.has(candidate.toLowerCase()) || assigned.has(candidate.toLowerCase())) {
        const nextSuffix = ` [${user.id}-${attempt++}]`;
        candidate = `${name.slice(0, Math.max(1, 80 - nextSuffix.length))}${nextSuffix}`;
      }
      name = candidate;
    }
    assigned.add(name.toLowerCase());
    return { id: user.id, name, nameKey: name.toLowerCase(), changed: name !== user.name };
  });
}
function sqlString(value) { return "'" + String(value).replaceAll("'", "''") + "'"; }
export function queryEnvironment() {
  // Wrangler prints --json through its log-level output. Capture it privately;
  // WRANGLER_LOG=error would suppress successful JSON as well as ordinary logs.
  return { ...wranglerEnvironment(), WRANGLER_LOG: 'log' };
}
export function parseWranglerResults(output) {
  const clean = output.replace(/\x1b\[[0-9;]*m/g, '').trim();
  const starts = [0, ...Array.from(clean.matchAll(/\[/g), match => match.index)].filter((value, index, values) => values.indexOf(value) === index);
  for (const start of starts) {
    try {
      const response = JSON.parse(clean.slice(start));
      if (Array.isArray(response) && response.every(item => item.success === true && Array.isArray(item.results))) return response.flatMap(item => item.results);
    } catch { /* Some Wrangler versions include a banner before their JSON. */ }
  }
  throw new Error('D1 did not return valid JSON. Sensitive output was suppressed.');
}
function query(args, root) {
  return new Promise((resolveQuery, reject) => {
    const child = spawn(process.execPath, [resolve(root, 'node_modules/wrangler/bin/wrangler.js'), ...args], { cwd: root, env: queryEnvironment(), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    child.stdout.on('data', data => { output += data; if (output.length > 10_000_000) child.kill(); });
    const timer = setTimeout(() => { child.kill(); reject(new Error('The database query timed out.')); }, 120_000);
    child.on('error', () => { clearTimeout(timer); reject(new Error('Could not query D1. Check Wrangler login.')); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error('D1 query failed. Check Cloudflare login and database configuration.')); return; }
      try { resolveQuery(parseWranglerResults(output)); }
      catch (error) { reject(error); }
    });
  });
}
async function executeSql(sql, root, config) {
  await mkdir(resolve(root, '.wrangler'), { recursive: true, mode: 0o700 });
  const path = await secretPath(`.wrangler/admin-operation-${randomUUID()}.sql`, { root, output: true });
  await writeFile(path, sql, { flag: 'wx', mode: 0o600 });
  try { await runWrangler(['d1', 'execute', 'AUTH_DB', '--remote', '--config', config, '--file', path, '--yes'], { root }); }
  finally { await unlink(path); }
}
export async function provisionAdmin(options, { root = PROJECT_ROOT, log = console.log } = {}) {
  const config = resolve(root, options.config);
  const settings = parseJsonc(await readFile(config, 'utf8'));
  const domain = settings.vars?.ALLOWED_EMAIL_DOMAIN;
  if (typeof domain !== 'string' || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain) || settings.d1_databases?.filter(entry => entry.binding === 'AUTH_DB').length !== 1) throw new Error('Configure AUTH_DB and a valid school email domain first.');
  log(options.normalizeOnly ? 'Normalize existing account names without removing accounts.' : `Provision one administrator and one ordinary test account for ${domain}.`);
  if (!options.apply) { log('Review only. Add --apply to write the database and save generated passwords in the ignored .wrangler/ folder.'); return; }
  const queryDb = sql => query(['d1', 'execute', 'AUTH_DB', '--remote', '--config', config, '--command', sql, '--json'], root);
  if (options.normalizeNames) {
    const users = await queryDb('SELECT id,name,created_at FROM auth_users ORDER BY created_at,id');
    const columns = await queryDb('PRAGMA table_info(auth_users)');
    const hasKey = columns.some(column => column.name === 'name_key');
    const names = normalizedNames(users);
    if (names.length) {
      // Use temporary unique values before final updates so swaps cannot hit existing unique indexes.
      const prefix = `mt-${randomBytes(8).toString('hex')}-`;
      const temporary = names.map(user => `UPDATE auth_users SET name=${sqlString(prefix + user.id)}${hasKey ? `,name_key=${sqlString(prefix + user.id)}` : ''} WHERE id=${sqlString(user.id)};`);
      const final = names.map(user => `UPDATE auth_users SET name=${sqlString(user.name)}${hasKey ? `,name_key=${sqlString(user.nameKey)}` : ''} WHERE id=${sqlString(user.id)};`);
      await executeSql([...temporary, ...final].join('\n'), root, config);
    }
    log(`Normalized ${names.length} existing account names; ${names.filter(user => user.changed).length} display names changed. All account ids, credentials, and call balances were retained.`);
  }
  if (options.normalizeOnly) return;
  await mkdir(resolve(root, '.wrangler'), { recursive: true, mode: 0o700 });
  let credentials;
  try { credentials = await readCredentialJson(options.output, { root }); }
  catch (error) {
    if (!/does not exist/.test(error.message)) throw error;
    credentials = { createdAt: new Date().toISOString(), website: 'https://monotapv2.pages.dev', adminPage: 'https://monotapv2.pages.dev/admin', accounts: [
      { id: randomUUID(), username: options.adminUsername, email: `${options.adminUsername}@${domain}`, name: options.adminUsername === 'monotap.admin' ? 'Monotap Administrator' : `Monotap Administrator (${options.adminUsername})`, role: 'admin', isTest: false, password: randomBytes(24).toString('base64url') },
      { id: randomUUID(), username: options.testUsername, email: `${options.testUsername}@${domain}`, name: options.testUsername === 'monotap.test' ? 'Monotap Test Account' : `Monotap Test Account (${options.testUsername})`, role: 'user', isTest: true, password: randomBytes(24).toString('base64url') },
    ] };
    const path = await secretPath(options.output, { root, output: true });
    await writeFile(path, `${JSON.stringify(credentials, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  }
  if (!Array.isArray(credentials.accounts) || credentials.accounts.length !== 2 || !credentials.accounts.some(a => a.role === 'admin') || !credentials.accounts.some(a => a.role === 'user' && a.isTest === true)) throw new Error('Expected an administrator and ordinary test account in the credential file.');
  const sql = [];
  for (const account of credentials.accounts) {
    if (typeof account.password !== 'string' || account.password.length < 8 || account.password.length > 128 || typeof account.id !== 'string' || !/^[a-f0-9-]{36}$/.test(account.id) || account.email !== `${account.username}@${domain}` || ![options.adminUsername,options.testUsername].includes(account.username) || typeof account.name !== 'string' || canonicalName(account.name) !== account.name || account.role !== (account.username === options.adminUsername ? 'admin' : 'user') || account.isTest !== (account.username === options.testUsername)) throw new Error('The credential file must match the selected administrator/test usernames.');
    const existing = await queryDb(`SELECT id,role,is_test,password_hash,password_salt FROM auth_users WHERE email=${sqlString(account.email)}`);
    if (existing.length) {
      const row = existing[0];
      const hash = pbkdf2Sync(account.password, Buffer.from(row.password_salt, 'hex'), 100000, 32, 'sha256').toString('hex');
      if (row.id !== account.id || row.role !== account.role || Boolean(row.is_test) !== account.isTest || hash !== row.password_hash) throw new Error('An account already uses a reserved provisioning username. No existing account was promoted or overwritten.');
      continue;
    }
    const salt = randomBytes(16).toString('hex');
    const hash = pbkdf2Sync(account.password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex');
    sql.push(`INSERT INTO auth_users(id,email,name,name_key,password_hash,password_salt,created_at,role,is_test) VALUES(${[account.id,account.email,account.name,account.name.toLowerCase(),hash,salt].map(sqlString).join(',')},${Date.now()},${sqlString(account.role)},${account.isTest ? 1 : 0});`);
  }
  if (sql.length) await executeSql(sql.join('\n'), root, config);
  log(`Administrator and test accounts are ready. Passwords were saved only to ${options.output}; they were not printed or sent as command arguments.`);
}
if (isMain(import.meta.url)) {
  try {
    const options = parseAdminArgs(process.argv.slice(2));
    if (options.help) console.log('Usage: node scripts/admin-provision.mjs [--apply] [--normalize-names | --normalize-only] [--config wrangler.jsonc] [--output .wrangler/admin-accounts.json] [--admin-username monotap.admin] [--test-username monotap.test]\nBack up D1 first. --normalize-only works before or after migration 0005. Provisioning requires 0005. Choose a new output file when selecting different usernames.');
    else await provisionAdmin(options);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
