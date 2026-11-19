import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMain, parseJsonc, PROJECT_ROOT, readCredentialJson, runWrangler, validateSecrets } from './auth-common.mjs';

export function parseProvisionArgs(args) {
  const options = { apply: false, migrate: false, secrets: undefined, config: 'wrangler.jsonc', help: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (seen.has(arg)) throw new Error(`Duplicate option: ${arg}`);
    seen.add(arg);
    if (arg === '--apply') options.apply = true;
    else if (arg === '--migrate') options.migrate = true;
    else if (arg === '--help') options.help = true;
    else if (arg === '--secrets' || arg === '--config') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${arg} requires a path.`);
      options[arg.slice(2)] = args[++i];
    } else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

export function provisioningPlan(config, options) {
  if (!config || typeof config !== 'object' || typeof config.name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(config.name)) {
    throw new Error('Wrangler must configure a valid Worker name.');
  }
  const bindings = config.d1_databases?.filter((entry) => entry?.binding === 'AUTH_DB');
  if (!bindings || bindings.length !== 1) throw new Error('Wrangler must configure exactly one AUTH_DB D1 binding.');
  const binding = bindings[0];
  if (typeof binding.database_name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(binding.database_name)) throw new Error('AUTH_DB must configure a valid database_name.');
  if (binding.database_id && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(binding.database_id)) throw new Error('AUTH_DB database_id must be a UUID.');
  return {
    worker: config.name,
    database: binding.database_name,
    databaseId: binding.database_id,
    create: !binding.database_id,
    migrate: options.migrate,
    uploadSecrets: Boolean(options.secrets),
  };
}

export async function provision(options, { root = PROJECT_ROOT, run = runWrangler, log = console.log } = {}) {
  const configPath = resolve(root, options.config);
  let source;
  try { source = await readFile(configPath, 'utf8'); }
  catch { throw new Error('Could not read the Wrangler configuration.'); }
  const settings = parseJsonc(source);
  const plan = provisioningPlan(settings, options);
  const secrets = options.secrets ? validateSecrets(await readCredentialJson(options.secrets, { root })) : undefined;
  const configuredSender = settings.vars?.GMAIL_SENDER;
  if (secrets && configuredSender !== undefined && configuredSender !== secrets.GMAIL_SENDER) {
    throw new Error('GMAIL_SENDER in Wrangler vars must match the private credential file.');
  }
  // Cloudflare cannot bind the same name as both a configured variable and a secret.
  const upload = secrets && configuredSender === secrets.GMAIL_SENDER
    ? Object.fromEntries(Object.entries(secrets).filter(([key]) => key !== 'GMAIL_SENDER'))
    : secrets;
  log(`Worker: ${plan.worker}`);
  log(plan.create ? `D1: create ${plan.database} in APAC and update AUTH_DB in the config.` : `D1: reuse ${plan.database} (${plan.databaseId}).`);
  log(`Remote migrations: ${plan.migrate ? 'apply pending migrations' : 'not selected'}.`);
  log(`Gmail secrets: ${upload ? `upload ${Object.keys(upload).join(', ')}` : 'not selected'}.`);
  if (!options.apply) {
    log('Review only. Add --apply to perform the selected remote actions. Secret upload creates and deploys a Worker version.');
    return plan;
  }
  if (plan.create) {
    await run(['d1', 'create', plan.database, '--location', 'apac', '--update-config', '--binding', 'AUTH_DB', '--config', configPath], { root });
    log('D1 database created and configuration updated.');
  }
  if (plan.migrate) {
    await run(['d1', 'migrations', 'apply', 'AUTH_DB', '--remote', '--config', configPath], { root });
    log('Remote D1 migrations applied.');
  }
  if (upload) {
    await run(['secret', 'bulk', '--name', plan.worker, '--config', configPath], { root, input: JSON.stringify(upload) });
    log('Gmail secrets uploaded.');
  }
  return plan;
}

if (isMain(import.meta.url)) {
  try {
    const options = parseProvisionArgs(process.argv.slice(2));
    if (options.help) console.log('Usage: npm run auth:provision -- [--migrate] [--secrets .wrangler/gmail-secrets.json] [--apply] [--config wrangler.jsonc]\nWithout --apply, this command only prints a review plan.');
    else await provision(options);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
