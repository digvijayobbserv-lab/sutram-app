import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const user={id:randomUUID(),email:'synthetic@example.invalid'},agency=randomUUID();
const anon=randomUUID(),service=randomUUID();
const origin='http://127.0.0.1:5246';
let count=0;
const stub=createServer((req,res)=>{
  const path=new URL(req.url,origin).pathname;
  const send=data=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(path==='/auth/v1/token'){
    count++;
    return send({access_token:randomUUID(),refresh_token:randomUUID(),user});
  }
  if(path==='/auth/v1/user')return send(user);
  if(path.endsWith('/my_workspaces'))return send({[agency]:{modules:['projects']}});
  if(path.endsWith('/account_profiles'))return send([{active:true,name:'Test'}]);
  if(path.endsWith('/agency_memberships'))return send([{agency_id:agency,status:'active',role:'super_admin'}]);
  if(path.endsWith('/agencies'))return send([{id:agency,status:'Active',name:'Test agency'}]);
  return send([]);
});
await new Promise(resolve=>stub.listen(0,'127.0.0.1',resolve));
const proc=spawn(process.execPath,['scripts/serve.mjs','5246','--workspace'],{stdio:'ignore',windowsHide:true,
  env:{...process.env,SUTRAM_ENVIRONMENT:'staging',SUPABASE_URL:'http://127.0.0.1:'+stub.address().port,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service}});
const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try{
  const ctx=await browser.newContext();
  await ctx.route(origin+'/api/accounts/config',r=>r.fulfill({json:{mode:'production',operations:true,supabaseUrl:origin,anonKey:anon}}));
  await ctx.route(origin+'/auth/v1/**',r=>r.fulfill({json:{user,access_token:randomUUID(),refresh_token:randomUUID()}}));
  const open=async()=>{
    const page=await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(origin+'/tool.html#/login');
    return page;
  };
  const page=await open();
  await page.fill('[name=email]',user.email);
  await page.fill('[name=password]',randomUUID());
  await page.check('[name=remember]');
  await page.click('[type=submit]');
  await page.waitForURL('**/overview');
  assert.equal(await page.evaluate(()=>localStorage.getItem('sutram.auth.session.v1')===null),true);
  assert.equal((await ctx.cookies()).some(c=>c.httpOnly&&c.sameSite==='Strict'),true);
  await page.close();
  const another=await open();
  await another.waitForURL('**/overview');
  assert.equal(count,2);
  await another.click('[data-act="acct.signout"]');
  await another.waitForURL('**/login');
  assert.equal((await ctx.cookies()).length,0);
  const last=await open();
  await last.waitForSelector('[name=email]');
  assert.equal(count,2);
  console.log('PASS remembered device rotation, browser reopening and logout against local identity stub');
}finally{await browser.close();proc.kill();stub.close();}
