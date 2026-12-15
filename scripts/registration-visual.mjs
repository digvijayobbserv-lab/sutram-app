import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:5267',app=base+'/tool.html#/';
const server=spawn(process.execPath,['scripts/serve.mjs','5267','--rehearsal'],{stdio:'ignore',windowsHide:true});
const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const id=crypto.randomUUID(),email='admin@example.invalid',user={id,email};
const demo=(await import('../server/registrationResearch.ts')).suggestions('<title>Northstar Studio</title><p>We are a digital marketing agency headquartered in Mumbai, India. We offer SEO and content marketing.</p>','https://northstar.com/');
const folder=process.env.SUTRAM_REGISTRATION_QA_DIR||'docs/registration-qa/fast-track';
mkdirSync(folder,{recursive:true});
try{
 for(const [tag,width,height] of [['desktop-1366',1366,768],['desktop-1920',1920,1080],['tablet',768,1024],['mobile',390,844]]){
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
 let redirect,activated=false;
 page.setDefaultTimeout(6500);
 const errors=[];page.on('pageerror',e=>errors.push(e.name));
 let resolve;const hold=new Promise(r=>resolve=r);
 await page.route('**/*',async r=>{
   const url=new URL(r.request().url()),p=url.pathname;
   if(url.origin!==base)return r.abort();
   const send=json=>r.fulfill({json});
   if(p==='/api/accounts/config')return send({mode:'production',environment:'staging',anonKey:'test',supabaseUrl:base,operations:true});
   if(p==='/api/registration/research'){await hold;return send({research:demo,stage:'ready'})}
   if(p==='/auth/v1/signup'){redirect=url.searchParams.get('redirect_to');return send({identities:[{id}]})}
   if(p==='/auth/v1/token')return send({access_token:'fixture',refresh_token:'fixture',user});
   if(p==='/api/accounts/trial'){assert.equal(r.request().postDataJSON().administratorName,'Updated Admin');activated=true;return send({agencyId:id})}
   if(p==='/api/accounts/me')return send({user:{...user,trialAdmin:activated?undefined:'Applicant'},profile:{active:true,name:'Sample Admin'},agencies:activated?[{agencyId:id,agencyName:'Northstar Studio',role:'super_admin',agencyStatus:'Active',status:'active'}]:[],clients:[],pendingInvitations:[],rights:activated?{[id]:{modules:['finance','projects','reports']}}:{},pilot:true});
   if(p==='/api/accounts/clients')return send({clients:[]});
   if(p==='/api/accounts/employees')return send({employees:[]});
   if(p.startsWith('/api/accounts/'))return send({result:[]});
   if(p.startsWith('/api/'))return r.abort();
   return r.continue();
 });
 async function shot(name){
   await page.waitForTimeout(220);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(overflow)console.log(tag,name,'overflow',overflow);
   assert.equal(overflow,0);
   if(tag.startsWith('desktop-')&&name==='dashboard'){
     assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight),0);
     assert.ok(await page.locator('.empty').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
   }
   await page.screenshot({path:folder+'/'+tag+'-'+name+'.png',fullPage:true,animations:'disabled'});
 }
 await page.goto(app+'login');await page.locator('#signin-email').waitFor();await shot('login');
 await page.goto(app+'register');await page.locator('[name=administratorName]').waitFor();await shot('signup');
 await page.fill('[name=administratorName]','Sample Admin');await page.fill('[name=administratorEmail]',email);await page.fill('[name=password]',crypto.randomUUID());
 await page.click('[data-submit="acct.newTrial"] button[type=submit]');await page.getByText('Check your email',{exact:true}).waitFor();await shot('verification');
 assert.ok(redirect?.startsWith(base+'/tool.html'));
 await page.goto(app+'login');await page.fill('#signin-email',email);await page.fill('#signin-password','synthetic-password');
 await page.click('form[data-submit="acct.login"] button[type=submit]');await page.waitForURL('**/register');
 await page.locator('[name=website]').waitFor();await shot('website');
 await page.fill('[name=website]',demo.sourceUrl);await page.click('[data-submit="acct.registerResearch"] button[type=submit]');await shot('loading');resolve();
 await page.waitForSelector('[data-submit="acct.profileContinue"]');await shot('profile');
 await page.fill('[name=administratorName]','Updated Admin');
 await page.click('[data-submit="acct.profileContinue"] button[type=submit]');
 await page.waitForSelector('[data-submit="acct.register"]');await shot('agency');
 await page.fill('[name=other]','SEO');await page.click('[data-submit="acct.register"] button[type=submit]');
 await page.waitForURL('**/overview');await page.waitForSelector('[data-act="acct.signout"]');await shot('dashboard');
 for(const [route,title] of [['calendar','Team Calendar'],['reports','Agency Pulse'],['workflows','Project workflow'],['qa-centre','Evidence review and rework']]){
   await page.goto(app+'agency/'+id+'/'+route);
   await page.getByText(title,{exact:true}).first().waitFor({timeout:7000});
   await shot(route);
 }
 await page.goto(app+'agency/'+id+'/overview');
 if(process.env.SUTRAM_INTAKE_QA==='1')await (await import('./client-intake-check.mjs')).clientCheck(page,app,id,demo,shot);
 assert.deepEqual(errors,[]);await page.close();console.log('PASS',tag);
 }
}finally{await browser.close();server.kill()}
