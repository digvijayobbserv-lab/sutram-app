// Real public HTTPS research. All registration, authentication and owner writes are intercepted.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';

const origin='http://127.0.0.1:5248',app=origin+'/tool.html#/';
const proc=spawn(process.execPath,['scripts/serve.mjs','5248'],{windowsHide:true,stdio:'ignore',
  env:{...process.env,SUTRAM_AUTH_MODE:'production',SUPABASE_URL:origin,SUTRAM_ENVIRONMENT:'staging'}});
const id=crypto.randomUUID(),agencyId=crypto.randomUUID(),registrationId=crypto.randomUUID();
const email='applicant@example.invalid',password=crypto.randomUUID();
let registration,redirect,verified=false,approved=false,signup=false;
const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const errors=[];
async function fresh(owner=false){
 const page=await browser.newPage({serviceWorkers:'block'});
 page.setDefaultTimeout(82000);
 page.on('pageerror',e=>errors.push(e.name));
 await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   if(url.origin!==origin){errors.push('Unexpected external browser request');return route.abort()}
   const send=json=>route.fulfill({json});
   if(path==='/api/registration/research'){
     assert.equal(req.headers().authorization,undefined);
     assert.deepEqual(Object.keys(req.postDataJSON()),['url','manual']);
     return route.continue();
   }
   if(path==='/api/accounts/config')return send({mode:'production',environment:'staging',supabaseUrl:origin,anonKey:'test-only',operations:true});
   if(path==='/api/accounts/trial'){
     registration=req.postDataJSON();assert.ok(verified&&req.headers().authorization&&!('password' in registration));
     approved=true;return send({agencyId});
   }
   if(path==='/auth/v1/signup'){
     const body=req.postDataJSON();assert.equal(body.data.trial_admin,'Applicant');
     assert.equal(body.email,email);signup=true;redirect=url.searchParams.get('redirect_to');
     return send({identities:[{id}]});
   }
   if(path==='/auth/v1/token')return send({access_token:'test-only',refresh_token:'fake',user:{id,email:owner?'owner@example.invalid':email}});
   if(path==='/auth/v1/logout')return send({});
   if(path==='/api/accounts/me')return send({user:{id,email,trialAdmin:approved?undefined:'Applicant'},pilot:true,rights:approved?{[agencyId]:{modules:['projects','reports','finance','research','catalogue']}}:{},profile:{active:true,name:'Applicant'},platformOwner:owner,
     clients:[],pendingInvitations:[],agencies:!owner&&approved?[{agencyId,agencyName:registration.name,role:'super_admin',status:'active',agencyStatus:'Active'}]:[]});
   if(path==='/api/accounts/employees')return send({employees:[]});
   if(path==='/api/accounts/operations'&&req.method()==='GET')return send({result:[]});
   if(path==='/api/accounts/clients'&&req.method()==='GET')return send({clients:[]});
   if(path.startsWith('/api/')||path.startsWith('/auth/')||req.method()!=='GET'){
     errors.push('Unexpected API '+path);return route.abort();
   }
   return route.continue();
 });
 return page;
}
async function login(owner=false){
 const page=await fresh(owner);
 await page.goto(app+(owner?'product-owner/login':'login'));
 await page.fill('[name=email]',owner?'owner@example.invalid':email);
 await page.fill('[name=password]',password);
 await page.click('form[data-submit="acct.login"] button[type=submit]');
 return page;
}
try{
 const start=await fresh();
 await start.goto(app+'register');
 await start.fill('[name=administratorName]','Applicant');
 await start.fill('[name=administratorEmail]',email);
 await start.fill('[name=password]',password);
 await start.click('[data-submit="acct.newTrial"] button');
 await start.getByText('Check your email',{exact:true}).waitFor();
 assert.ok(signup);verified=true;
 const page=await fresh();
 const payload=Buffer.from(JSON.stringify({sub:id,email})).toString('base64url');
 await page.goto(redirect+'#access_token=x.'+payload+'.x&refresh_token=fake&type=signup');
 await page.fill('[name=website]','localhost');
 await page.click('[data-act="acct.registerManual"]');
 await page.locator('.bi-note').waitFor();
 await page.fill('[name=website]','www.shopify.com');
 await page.click('[data-act="acct.registerManual"]');
 await page.locator('[name=brandName]').waitFor();
 assert.equal(await page.inputValue('[name=brandName]'),'');
 await page.click('[data-act="acct.registerRestart"]');
 await page.fill('[name=website]','www.techmagnate.com');
 await page.click('[data-submit="acct.registerResearch"] button[type=submit]');
 await page.locator('[name=brandName]').waitFor();
 assert.equal(await page.inputValue('[name=brandName]'),'Techmagnate');
 assert.ok(await page.locator('.bi-proof a').count());
 await page.fill('[name=brandName]','Edited Agency');
 await page.click('[data-submit="acct.profileContinue"] button');
 await page.fill('[name=other]','SEO');
 await page.click('[data-submit="acct.register"] button[type=submit]');
 await page.waitForURL('**/overview');
 assert.equal(registration.name,'Edited Agency');
 assert.ok(approved);
 await page.reload();await page.locator('.cx-metrics').waitFor();
 const admin=await login();await admin.waitForURL('**/agency/'+agencyId+'/overview');
 await admin.locator('.cx-metrics').waitFor();
 console.log('PASS public website checks, simulated signup, callback, trial activation, refresh and independent login');
 const post=async (path,url)=>fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','x-sutram-registration':'1',...(path.startsWith('/api/ai/')?{'x-sutram-agency':'platform'}:{})},body:JSON.stringify({url})});
 assert.equal((await post('/api/ai/website-research','example.com')).status,401);
 for(const expected of [400,429])assert.equal((await post('/api/registration/research','https://localhost/')).status,expected);
 assert.deepEqual(errors,[]);
 console.log('PASS manual alternative, private endpoint protection, localhost rejection and quota');
}finally{await browser.close();proc.kill()}
