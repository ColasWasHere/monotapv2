import { spawn } from 'node:child_process';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isMain, parseJsonc, PROJECT_ROOT, readCredentialJson, runWrangler, secretPath, wranglerEnvironment } from './auth-common.mjs';
import { parseWranglerResults } from './admin-provision.mjs';

export function validateFeatureAccounts(value) {
  const expected = {admin1:{name:'Admin1',role:'admin',isTest:false,tier:'ultra'},testacc1:{name:'Testacc1',role:'user',isTest:true,tier:'ultra'},monitoringacc1:{name:'MonitoringAcc1',role:'monitor',isTest:false,tier:'ultra'}};
  if (!value || !Array.isArray(value.accounts) || value.accounts.length!==3) throw new Error('The private credential file must contain the three requested accounts.');
  const seen=new Set();
  return value.accounts.map(account=>{
    const username=typeof account.username==='string' ? account.username.toLowerCase() : '';
    const metadata=expected[username];
    if(!metadata || seen.has(username) || typeof account.password!=='string' || account.password.length<1 || account.password.length>128 || /[\r\n\0]/.test(account.password)) throw new Error('Use the requested three usernames with valid private passwords.');
    seen.add(username);
    return {username,password:account.password,...metadata};
  });
}
function quote(value){return "'"+String(value).replaceAll("'","''")+"'";}
async function query(args,root){
  return new Promise((resolveQuery,reject)=>{
    const child=spawn(process.execPath,[resolve(root,'node_modules/wrangler/bin/wrangler.js'),...args],{cwd:root,env:{...wranglerEnvironment(),WRANGLER_LOG:'log'},windowsHide:true,shell:false,stdio:['ignore','pipe','ignore']});
    let output='';
    child.stdout.on('data',data=>{output+=data;if(output.length>2_000_000)child.kill();});
    const timeout=setTimeout(()=>{child.kill();reject(new Error('Database check timed out.'));},60_000);
    child.on('error',()=>{clearTimeout(timeout);reject(new Error('Could not start the database check.'));});
    child.on('close',code=>{clearTimeout(timeout);if(code!==0){reject(new Error('Database check failed; sensitive output was suppressed.'));return;}try{resolveQuery(parseWranglerResults(output));}catch(error){reject(error);}});
  });
}
export async function provisionFeatureAccounts({credentials='.wrangler/feature-accounts.json',config='wrangler.jsonc',apply=false,local=false,updateExisting=false},{root=PROJECT_ROOT,log=console.log}={}){
  const accounts=validateFeatureAccounts(await readCredentialJson(credentials,{root}));
  const settings=parseJsonc(await readFile(resolve(root,config),'utf8'));
  const domain=settings.vars?.ALLOWED_EMAIL_DOMAIN;
  if(typeof domain!=='string' || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain)) throw new Error('Configure a valid school email domain.');
  if(!apply){log('Reviewed the three requested account roles and tiers. Add --apply to provision their private passwords.');return;}
  const scope=local?'--local':'--remote';
  const sql=[];
  for(const account of accounts){
    const email=`${account.username}@${domain}`;
    const rows=await query(['d1','execute','AUTH_DB',scope,'--config',config,'--command',`SELECT id,name,role,is_monitor,is_test,is_demo,tier,password_hash,password_salt FROM auth_users WHERE email=${quote(email)}`,'--json'],root);
    const existing=rows[0];
    if(existing && !updateExisting){
      const hash=pbkdf2Sync(account.password,Buffer.from(existing.password_salt,'hex'),100000,32,'sha256').toString('hex');
      if(existing.name!==account.name || existing.role!==(account.role==='admin'?'admin':'user') || Boolean(existing.is_monitor)!==(account.role==='monitor') || Boolean(existing.is_test)!==account.isTest || !existing.is_demo || existing.tier!==account.tier || hash!==existing.password_hash) throw new Error('A requested username already exists with different credentials or permissions. Use --update-existing only to intentionally replace that named account.');
      continue;
    }
    const salt=randomBytes(16).toString('hex');
    const hash=pbkdf2Sync(account.password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex');
    const id=existing?.id ?? randomUUID();
    sql.push(`INSERT INTO auth_users(id,email,name,name_key,password_hash,password_salt,created_at,role,is_test,is_monitor,is_demo,tier) VALUES(${[id,email,account.name,account.name.toLowerCase(),hash,salt].map(quote).join(',')},${Date.now()},${quote(account.role==='admin'?'admin':'user')},${account.isTest?1:0},${account.role==='monitor'?1:0},1,${quote(account.tier)}) ON CONFLICT(email) DO UPDATE SET name=excluded.name,name_key=excluded.name_key,password_hash=excluded.password_hash,password_salt=excluded.password_salt,role=excluded.role,is_test=excluded.is_test,is_monitor=excluded.is_monitor,is_demo=excluded.is_demo,tier=excluded.tier;`);
  }
  if(sql.length){
    const path=await secretPath(`.wrangler/feature-provision-${randomUUID()}.sql`,{root,output:true});
    await writeFile(path,sql.join('\n')+'\n',{flag:'wx',mode:0o600});
    try{await runWrangler(['d1','execute','AUTH_DB',scope,'--config',config,'--file',path,'--yes'],{root});}finally{await unlink(path);}
  }
  log(`The administrator, Ultra showcase, and monitoring accounts are ready in ${local?'local':'remote'} D1. Passwords remain in the private credential file.`);
}
if(isMain(import.meta.url)){
  const args=process.argv.slice(2);
  const options={};
  try{
    for(let i=0;i<args.length;i++){
      if(args[i]==='--apply') options.apply=true;
      else if(args[i]==='--local') options.local=true;
      else if(args[i]==='--update-existing') options.updateExisting=true;
      else if(['--credentials','--config'].includes(args[i]) && args[i+1]) options[args[i].slice(2)]=args[++i];
      else throw new Error('Usage: node scripts/feature-provision.mjs [--apply] [--local] [--update-existing] [--credentials .wrangler/feature-accounts.json] [--config wrangler.jsonc]');
    }
    await provisionFeatureAccounts(options);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
