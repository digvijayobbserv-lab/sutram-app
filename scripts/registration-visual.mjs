import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const before=process.argv.includes('--before');
const base='http://127.0.0.1:5267',app=base+'/tool.html#/';
const server=spawn(process.execPath,['scripts/serve.mjs','5267','--rehearsal'],{stdio:'ignore',windowsHide:true});
const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const id=crypto.randomUUID(),user={id,email:'admin@example.invalid'};
const demo=before?(await import('../server/registrationResearch.ts')).suggestions('<title>Northstar Studio</title>Digital marketing agency in India offering SEO and content marketing.','https://northstar.com/'):existsSync('node_modules/.cache/sutram-profile.json')?JSON.parse(readFileSync('node_modules/.cache/sutram-profile.json','utf8')):
 (await import('../server/registrationResearch.ts')).suggestions('<title>Northstar Studio</title><p>We are a digital marketing agency headquartered in Mumbai, India. We offer SEO and content marketing.</p>','https://northstar.com/');
const folder='docs/registration-qa/'+(before?'before':'after');
mkdirSync(folder,{recursive:true});
try{
 for(const [tag,width,height] of [['desktop',1440,960],['mobile',390,844],['tablet',768,1024],['laptop',1280,800]]){
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
 page.setDefaultTimeout(6500);
 const errors=[];page.on('pageerror',e=>errors.push(e.name));
 let resolve;const hold=new Promise(r=>resolve=r);
 await page.route('**/*',async r=>{
   const url=new URL(r.request().url()),p=url.pathname;
   if(url.origin!==base)return r.abort();
   const send=json=>r.fulfill({json});
   if(p==='/api/accounts/config')return send({mode:'production',environment:'staging',anonKey:'test',supabaseUrl:base,operations:true});
   if(p==='/api/registration/research'){await hold;return send({research:demo,stage:'ready'})}
   if(p==='/auth/v1/token')return send({access_token:'fixture',refresh_token:'fixture',user});
   if(p==='/api/accounts/me')return send({user,profile:{active:true,name:'Sample Admin'},agencies:[{agencyId:id,agencyName:'Northstar Studio',role:'super_admin',agencyStatus:'Active',status:'active'}],clients:[],pendingInvitations:[],rights:{[id]:{modules:['finance','projects','reports']}},pilot:true});
   if(p.startsWith('/api/accounts/'))return send({result:[],clients:[],employees:[]});
   if(p.startsWith('/api/'))return r.abort();
   return r.continue();
 });
 async function shot(name){
   await page.waitForTimeout(220);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(overflow)console.log(tag,name,'overflow',overflow);
   if(!before)assert.equal(overflow,0);
   if(['desktop','mobile'].includes(tag))await page.screenshot({path:folder+'/'+tag+'-'+name+'.png',fullPage:true,animations:'disabled'});
 }
 await page.goto(app+'login');await page.locator('#signin-email').waitFor();await shot('login');
 await page.goto(app+'register');await page.waitForSelector('[name=website]');await shot('website');
 await page.fill('[name=website]',demo.sourceUrl);await page.click('[data-submit="acct.registerResearch"] button[type=submit]');await shot('loading');resolve();
 if(before){await page.waitForSelector('[data-submit="acct.register"]');await shot('profile');await page.locator('[name=administratorName]').scrollIntoViewIfNeeded();}
 else{await page.waitForSelector('[data-act="acct.profileContinue"]');await shot('profile');await page.click('[data-act="acct.profileContinue"]');}
 await page.waitForSelector('[data-submit="acct.register"]');await shot('agency');
 if(!before){
   await page.click('[data-act="acct.registerRestart"]');
   await page.fill('[name=website]','invalid@website.org');
   await page.click('[data-submit="acct.registerResearch"] button[type=submit]');
   await page.locator('[role=alert].bi-note').waitFor();
   assert.equal(await page.locator('.bi-summary,[data-submit="acct.register"]').count(),0);
 }
 await page.goto(app+'login');await page.fill('#signin-email',user.email);await page.fill('#signin-password',crypto.randomUUID());await page.click('[data-submit="acct.login"] button[type=submit]');
 await page.waitForURL('**/overview');await page.waitForSelector('[data-act="acct.signout"]');await shot('dashboard');
 assert.deepEqual(errors,[]);await page.close();console.log('PASS',tag);
 }
}finally{await browser.close();server.kill()}
