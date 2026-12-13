import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {template} from '../src/core/pilot.ts';
const proc=spawn(process.execPath,['scripts/serve.mjs','5198','--rehearsal'],{windowsHide:true,stdio:'ignore'});
const origin='http://127.0.0.1:5198',a=crypto.randomUUID(),p=crypto.randomUUID();
const user={id:crypto.randomUUID(),email:'test@example.invalid'};
let published;
let b,review={draft:{terms:{},file:crypto.randomUUID(),services:[],tasks:[]},revision:0};
try {
  b=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  const page=await b.newPage();
  page.setDefaultTimeout(5000);
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,145))});
  await page.route(origin+'/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    const send=json=>route.fulfill({json});
    if(path==='/api/accounts/config')return send({mode:'production',supabaseUrl:origin,anonKey:'test',operations:true});
    if(path==='/auth/v1/token')return send({user,access_token:'test',refresh_token:'test'});
    if(path==='/api/accounts/me')return send({user,profile:{active:true,name:"Synthetic"},pilot:true,agencies:[{agencyId:a,role:'super_admin',agencyName:'Test',status:'active',agencyStatus:'Active'}],clients:[],pendingInvitations:[]});
    if(path==='/api/accounts/operations')return send({result:[{id:p,name:'Test project',status:'draft'}]});
    if(path==='/api/accounts/clients')return send({clients:[]});
    if(path==='/api/accounts/pilot'){
      const {cmd,d}=req.postDataJSON();
      if(cmd==='snapshot')return send({result:{modules:['finance','catalogue','projects','research'],catalogue:[{...template('Reddit Marketing'),version:1}]}});
      if(cmd==='catalogue'){published=d;return send({result:2})}
      if(cmd==='save')review={draft:d.draft,revision:review.revision+1};
      if(cmd==='recommend')return send({result:{strategy:'Review',method:'Template fallback'}});
      if(cmd==='approve')assert.equal(review.draft.confirmed,true);
      return send({result:review});
    }
    if(path.startsWith('/api/'))return route.abort();
    return route.continue();
  });
  await page.goto(origin+'/tool.html#/login');
  await page.fill('[name=email]',user.email);
  await page.fill('[name=password]','test');
  await page.click('form[data-submit="acct.login"] button[type=submit]');
  await page.waitForURL('**/overview');
  await page.goto(origin+'/tool.html#/agency/'+a+'/projects');
  const publish=page.locator('form[data-name=SEO]');
  await publish.locator('..').locator('summary').first().click();
  await publish.locator('[name=items0]').fill('Technical reviews = 2');
  await publish.locator('[name=extra]').fill('Custom');
  await publish.locator('button').click();
  await page.waitForTimeout(300);
  assert.equal(published.packages.length,2);
  assert.equal(published.packages[0].items[0].qty,2);
  await page.click('[data-act="pilot.open"]');
  async function run(key){
    const rev=review.revision;
    await page.click('[data-key="'+key+'"]');
    await page.getByText('revision '+(rev+1)).first().waitFor();
  }
  await run('add');
  for(const [k,v] of Object.entries({qty0_0:3,qty0_1:40,start:'2027-01-01',end:'2027-12-31',legal:'Synthetic'}))
    await page.fill('[name='+k+']',String(v));
  await run('recommend');
  assert.equal(review.draft.terms.start,'2027-01-01');
  await run('generate');
  assert.equal(review.draft.tasks.at(-1).qty,40);
  await run('new');
  await page.locator('details').filter({hasText:'New internal task'}).locator('summary').click();
  await run('remove'+(review.draft.tasks.length-1));
  await page.check('[name=validityConfirmed]');
  await page.check('[name=confirmed]');
  await page.click('[data-key=approve]');
  await page.locator('[data-act="pilot.open"]').waitFor();
  assert.equal(review.draft.confirmed,true);
  console.log('Synthetic editor passed');
}finally{await b?.close();proc.kill()}
