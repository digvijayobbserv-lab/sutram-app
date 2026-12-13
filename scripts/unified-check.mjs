import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';

const origin='http://127.0.0.1:5243';
const proc=spawn(process.execPath,['scripts/serve.mjs','5243','--rehearsal'],{windowsHide:true,stdio:'ignore'});
const instance=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const user={id:crypto.randomUUID(),email:'synthetic@example.invalid'};
const id=crypto.randomUUID(),cid=crypto.randomUUID();
const membership={agencyId:id,status:'active',agencyStatus:'Active',agencyName:'Studio',department:'SEO'};
const client={...membership,clientId:cid,clientName:'Sample',clientStatus:'Active',role:'client_admin'};
const entry=origin+'/tool.html#/';
const errors=[];
try{
  for(const [role,route] of Object.entries({super_admin:'overview',seo_tl:'department',account_manager:'client-management',
    cod:'department',finance_lead:'finance',finance_exec:'finance',seo_exec:'my-tasks',client_admin:cid,multi:'account',owner:'agencies',suspended:'login'})){
    const page=await instance.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(`${role}: ${e.stack||e.message}`));
    const agencies=['owner','client_admin'].includes(role)?[]:[{...membership,role:role==='multi'?'super_admin':role}];
    const clients=['multi','client_admin'].includes(role)?[client]:[];
    const payload={user,profile:{name:'Example',active:role!=='suspended'},platformOwner:role==='owner',agencies,clients,pilot:true,rights:{[id]:{modules:['projects','finance','reports']}},pendingInvitations:[]};
    await page.route(origin+'/**',async r=>{
      const path=new URL(r.request().url()).pathname;
      const send=json=>r.fulfill({json});
      if(path==='/api/accounts/config')return send({mode:'production',supabaseUrl:origin,anonKey:'anon',operations:true});
      if(path==='/auth/v1/token')return send({user,access_token:'synthetic',refresh_token:'synthetic'});
      if(path==='/auth/v1/logout')return send({});
      if(path==='/api/accounts/me')return send(payload);
      if(path==='/api/accounts/operations'&&r.request().url().includes('collection=projects'))
        return send({result:[{id,agency_id:id,client_id:cid,status:'active',name:'Synthetic project'}]});
      if(path==='/api/accounts/clients')return send({clients:[]});
      if(path==='/api/accounts/employees')return send({employees:[]});
      if(path==='/api/accounts/workspace')return send({result:{today:'2026-12-13',role,staff:[],work:[],delivery:[],invoices:[],finance:role==='finance_lead'}});
      if(path==='/api/accounts/agencies')return send({registrations:[],agencies:[]});
      if(path.startsWith('/api/accounts/'))return send({result:[],employees:[]});
      return r.continue();
    });
    await page.goto(entry+(role==='owner'?'product-owner/login':'client/login'));
    await page.locator('[name=email]').fill(user.email);
    await page.locator('[name=password]').fill('synthetic-session');
    await page.click('[data-act="acct.reveal"]');
    assert.equal(await page.locator('[name=password]').getAttribute('type'),'text');
    await page.click('[data-act="acct.reveal"]');
    await page.click('form[data-submit="acct.login"] button[type=submit]');
    if(role==='suspended'){
      await page.getByText(/account is suspended/).first().waitFor();
      assert.equal(await page.locator('[data-act="acct.signout"]').count(),0);
    }else{
      await page.waitForURL('**/'+route);
      if(role==='multi')await page.getByText('Choose a workspace').waitFor();
      await page.reload();
      await page.locator('[data-act="acct.signout"]').waitFor();
      if(!['owner','multi'].includes(role)){
        if(role==='super_admin'){
          await page.locator(`a[href="#/agency/${id}/ask"]`).click();
          await page.waitForURL('**/ask');
        }
        await page.locator('.workspace-form [name=question]').fill('What is outstanding?');
        await page.locator('.workspace-form[data-command=ask] button').click();
        await page.getByText('No authorized records for this question.').waitFor();
      }
      if(role!=='owner')assert.equal(await page.locator('a[href="#/platform/agencies"]').count(),0);
      await page.click('[data-act="acct.signout"]');
      await page.waitForURL('**/login');
      assert.equal(await page.evaluate(()=>!!sessionStorage.getItem('sutram.auth.session.v1')),false);
    }
    console.log('PASS synthetic membership',role);
    await page.close();
  }
  if(errors.length)console.error(errors.join('\n'));
  assert.deepEqual(errors,[]);
}finally{await instance.close();proc.kill()}
