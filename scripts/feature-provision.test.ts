import {describe,expect,it} from 'vitest';
import {validateFeatureAccounts} from './feature-provision.mjs';
describe('feature account provisioning',()=>{
  const accounts=[{username:'Admin1',password:'private-test-admin'},{username:'Testacc1',password:'private-test-showcase'},{username:'MonitoringAcc1',password:'private-test-monitor'}];
  it('derives permissions and showcase entitlement from the requested usernames',()=>{
    expect(validateFeatureAccounts({accounts:[...accounts].reverse()})).toMatchObject([{username:'monitoringacc1',role:'monitor',tier:'ultra',isTest:false},{username:'testacc1',role:'user',tier:'ultra',isTest:true},{username:'admin1',role:'admin',tier:'ultra',isTest:false}]);
  });
  it('rejects omitted, duplicated or unrelated privileged identities',()=>{
    for(const value of [{accounts:accounts.slice(1)},{accounts:[accounts[0],accounts[0],accounts[2]]},{accounts:[...accounts.slice(0,2),{username:'other',password:'secret'}]},{accounts:[...accounts.slice(0,2),{username:'MonitoringAcc1',password:''}]}]) expect(()=>validateFeatureAccounts(value)).toThrow();
  });
});
