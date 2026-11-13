import { spawn } from 'node:child_process';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
export const GMAIL_SENDER = 'daviecrobar@gmail.com';
export const SECRET_KEYS = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER'];

export function parseJsonc(source) {
  let stripped = '';
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      stripped += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') {
      quoted = true;
      stripped += char;
    } else if (char === '/' && source[i + 1] === '/') {
      stripped += ' ';
      while (i + 1 < source.length && source[i + 1] !== '\n') i++;
    } else if (char === '/' && source[i + 1] === '*') {
      stripped += ' ';
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') stripped += '\n';
        i++;
      }
      if (i >= source.length) throw new Error('Invalid Wrangler JSONC configuration.');
      i++;
    } else stripped += char;
  }
  let clean = '';
  quoted = false;
  escaped = false;
  for (let i = 0; i < stripped.length; i++) {
    const char = stripped[i];
    if (!quoted && char === ',') {
      let next = i + 1;
      while (/\s/.test(stripped[next] ?? '') && next < stripped.length) next++;
      if (stripped[next] === '}' || stripped[next] === ']') continue;
    }
    clean += char;
    if (quoted && escaped) escaped = false;
    else if (quoted && char === '\\') escaped = true;
    else if (char === '"') quoted = !quoted;
  }
  try {
    return JSON.parse(clean);
  } catch {
    throw new Error('Invalid Wrangler JSONC configuration.');
  }
}

function isWithin(root, target) {
  const child = relative(root, target);
  return child !== '' && child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

export async function secretPath(input, { root = PROJECT_ROOT, output = false } = {}) {
  const project = await realpath(root);
  const storage = resolve(project, '.wrangler');
  if (output) await mkdir(storage, { recursive: true, mode: 0o700 });
  let actualStorage;
  try { actualStorage = await realpath(storage); }
  catch { throw new Error('Create .wrangler/ and keep credential files inside it.'); }
  if (actualStorage !== storage) throw new Error('.wrangler/ must not link outside the project.');
  const target = resolve(project, input);
  if (!isWithin(storage, target)) throw new Error('Credential files must be inside the ignored .wrangler/ directory.');
  if (output) {
    // Require an existing parent so no symlinked directory can be followed while creating it.
    const parent = await realpath(dirname(target));
    if (parent !== storage && !isWithin(storage, parent)) throw new Error('Credential directory points outside .wrangler/.');
    try {
      await stat(target);
      throw new Error('Output credential file already exists. Choose another --output path.');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return target;
  }
  let actual;
  try { actual = await realpath(target); }
  catch { throw new Error('Credential file does not exist inside .wrangler/.'); }
  if (!isWithin(storage, actual)) throw new Error('Credential file points outside .wrangler/.');
  if (!(await stat(actual)).isFile()) throw new Error('Credential path must be a regular file.');
  return actual;
}

export async function readCredentialJson(path, options) {
  const safePath = await secretPath(path, options);
  if ((await stat(safePath)).size > 65_536) throw new Error('Credential file is too large.');
  try { return JSON.parse(await readFile(safePath, 'utf8')); }
  catch { throw new Error('Credential file must contain valid JSON.'); }
}

export function validateSecrets(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object with the four Gmail secret keys.');
  const keys = Object.keys(value);
  if (keys.length !== SECRET_KEYS.length || keys.some((key) => !SECRET_KEYS.includes(key))) throw new Error('Only the four Gmail secret keys are allowed.');
  for (const key of SECRET_KEYS) {
    if (typeof value[key] !== 'string' || !value[key].trim() || value[key].length > 4096 || /[\r\n\0]/.test(value[key])) {
      throw new Error(`Invalid ${key}; values must be nonempty strings. Null values are not allowed.`);
    }
  }
  if (value.GMAIL_SENDER !== GMAIL_SENDER) throw new Error(`GMAIL_SENDER must be ${GMAIL_SENDER}.`);
  return Object.fromEntries(SECRET_KEYS.map((key) => [key, value[key]]));
}

export async function writeSecrets(path, secrets, options) {
  const safePath = await secretPath(path, { ...options, output: true });
  await writeFile(safePath, `${JSON.stringify(validateSecrets(secrets), null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return safePath;
}

export function wranglerEnvironment(env = process.env) {
  return {
    ...env,
    WRANGLER_LOG: 'error',
    WRANGLER_LOG_SANITIZE: 'true',
    WRANGLER_WRITE_LOGS: 'false',
    WRANGLER_SEND_METRICS: 'false',
  };
}

export function runWrangler(args, { input, root = PROJECT_ROOT } = {}) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(process.execPath, [resolve(root, 'node_modules/wrangler/bin/wrangler.js'), ...args], {
      cwd: root,
      env: wranglerEnvironment(),
      shell: false,
      windowsHide: true,
      // Secrets never appear in arguments, terminal output, or Wrangler log files.
      stdio: [input === undefined ? 'ignore' : 'pipe', 'ignore', 'ignore'],
    });
    const timer = setTimeout(() => { child.kill(); reject(new Error('Wrangler operation timed out. Check Cloudflare credentials and try again.')); }, 180_000);
    child.on('error', () => { clearTimeout(timer); reject(new Error('Could not start the installed Wrangler CLI. Run npm ci first.')); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolveRun();
      else reject(new Error('Wrangler operation failed. Check Cloudflare login, account permissions, and configuration. Sensitive command output was suppressed.'));
    });
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

export function isMain(moduleUrl) {
  return Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(moduleUrl);
}
