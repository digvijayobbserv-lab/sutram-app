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
   if(path==='/api/accounts/registrations'){
     registration=req.postDataJSON();assert.ok(!('password' in registration));
     return send({registrationId});
   }
   if(path==='/auth/v1/signup'){
     const body=req.postDataJSON();assert.equal(body.data.registration_id,registrationId);
     assert.equal(body.email,email);signup=true;redirect=url.searchParams.get('redirect_to');
     return send({identities:[{id}]});
   }
   if(path==='/api/accounts/registrations/'+registrationId+'/claim'){
     assert.ok(signup&&req.headers().authorization);verified=true;return send({ok:true});
   }
   if(path==='/auth/v1/token')return send({access_token:'test-only',refresh_token:'fake',user:{id,email:owner?'owner@example.invalid':email}});
   if(path==='/auth/v1/logout')return send({});
   if(path==='/api/accounts/me')return send({user:{id,email},profile:{active:true,name:'Applicant'},platformOwner:owner,
     clients:[],pendingInvitations:[],agencies:!owner&&approved?[{agencyId,agencyName:registration.name,role:'super_admin',status:'active',agencyStatus:'Active'}]:[]});
   if(owner&&path==='/api/accounts/agencies')return send({agencies:[],registrations:approved?[]:[{id:registrationId,name:registration.name,status:verified?'email_verified':'awaiting_email',created_at:new Date().toISOString()}]});
   if(owner&&path==='/api/accounts/activate-registration'){
     assert.ok(verified);assert.equal(req.postDataJSON().registrationId,registrationId);approved=true;return send({ok:true});
   }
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
 const page=await fresh();
 assert.equal(proc.exitCode,null);
 await page.goto(app+'register');
 await page.getByText(/one active client/).first().waitFor();
 await page.fill('[name=website]','www.techmagnate.com');
 const response=page.waitForResponse(r=>r.url().endsWith('/registration/research'));
 await page.click('form[data-submit="acct.registerResearch"] button[type=submit]');
 assert.equal((await response).status(),200);
 await page.waitForSelector('[data-act="acct.profileContinue"]');
 assert.equal(await page.locator('.bi-title h2').innerText(),'Techmagnate');
 assert.ok((await page.locator('.bi-proof a').first().getAttribute('href')).startsWith('https://www.techmagnate.com/'));
 await page.click('[data-act="acct.profileContinue"]');
 const form=page.locator('form[data-submit="acct.register"]');
 assert.equal(await form.locator('[name=name]').inputValue(),'Techmagnate');
 for(const [name,value] of Object.entries({name:'Edited Agency',legalName:'Synthetic LLC',country:'India',timeZone:'Asia/Kolkata',currency:'INR',administratorName:'Applicant',administratorEmail:email,password,confirmPassword:password}))
    await form.locator('[name='+name+']').fill(value);
 await form.locator('[name=consent]').check();
 await form.locator('button[type=submit]').click();
 await page.getByText('Check your email',{exact:true}).waitFor();
 assert.equal(registration.name,'Edited Agency');
 assert.equal(registration.reviewedWebsite,'https://www.techmagnate.com/');
 console.log('PASS anonymous HTTPS research, editable source-backed suggestions and intercepted signup');
 const verify=await fresh();
 const payload=Buffer.from(JSON.stringify({sub:id,email})).toString('base64url');
 await verify.goto(redirect+'#access_token=x.'+payload+'.x&refresh_token=fake&type=signup');
 await verify.waitForURL('**/account');
 assert.ok(verified&&!approved);
 const pending=await login();await pending.getByText(/No active workspace/).first().waitFor();
 const owner=await login(true);
 await owner.click('[data-act="acct.activate"]');
 await owner.click('button[form="confirm-form"]');
 await owner.getByText('No pending registrations',{exact:true}).waitFor();
 assert.ok(approved);
 const admin=await login();await admin.waitForURL('**/agency/'+agencyId+'/overview');
 await admin.getByText('Agency workspace',{exact:true}).waitFor();
 console.log('PASS simulated email callback, pending denial, private owner approval and unified Super Admin login');
 const manual=await fresh();await manual.goto(app+'register');
 await manual.fill('[name=website]','localhost');
 await manual.click('[data-act="acct.registerManual"]');
 await manual.locator('.bi-note').waitFor();
 await manual.fill('[name=website]','www.shopify.com');
 await manual.click('[data-act="acct.registerManual"]');
 await manual.click('[data-act="acct.profileContinue"]');
 assert.equal(await manual.locator('form[data-submit="acct.register"] [name=website]').inputValue(),'https://www.shopify.com/');
 assert.equal(await manual.locator('[name=name]').inputValue(),'');
 const post=async (path,url)=>fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','x-sutram-registration':'1',...(path.startsWith('/api/ai/')?{'x-sutram-agency':'platform'}:{})},body:JSON.stringify({url})});
 assert.equal((await post('/api/ai/website-research','example.com')).status,401);
 for(const expected of [400,429])assert.equal((await post('/api/registration/research','https://localhost/')).status,expected);
 assert.deepEqual(errors,[]);
 console.log('PASS manual alternative, private endpoint protection, localhost rejection and quota');
}finally{await browser.close();proc.kill()}
