import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountHandler } from '../server/accounts.ts';
import { configureAuth } from '../src/data/authClient.ts';
import { operationalRepository } from '../src/data/operations.ts';

const agency = '00000000-0000-4000-8000-000000000001';
const project = '00000000-0000-4000-8000-000000000002';
const env = {
  SUTRAM_AUTH_MODE:'production', SUTRAM_OPERATIONS:'enabled',
  SUPABASE_URL:'https://test.invalid', SUPABASE_ANON_KEY:'test-anon', SUPABASE_SERVICE_ROLE_KEY:'test-service',
};
const request = (query: string, body?: unknown, token='test-session') =>
  new Request('https://test.invalid/api/accounts/operations?agency='+agency+query, {
    method: body ? 'POST' : 'GET', headers:{ Authorization:'Bearer '+token,'Content-Type':'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

test('operations fail closed for disabled deployments and unauthenticated callers',async()=>{
  const off = createAccountHandler({...env,SUTRAM_OPERATIONS:''}, async()=>{ throw Error('unexpected network'); });
  assert.equal((await off.handle(request(''))).status,503);
  const api=createAccountHandler(env,async()=>new Response(null,{status:401}));
  for (const token of ['test-anon','test-service','expired'])
    assert.equal((await api.handle(request('',undefined,token))).status,401);
  configureAuth({mode:'local'});
  await assert.rejects(operationalRepository(agency).list('projects'),/unavailable/);
});

test('operations transport uses the verified session and allowlisted routes only',async()=>{
  const calls: { url: URL; headers: Headers; body: any }[]=[];
  const api=createAccountHandler(env,async(input,init)=>{
    const url=new URL(String(input));
    calls.push({url,headers:new Headers(init?.headers),body:init?.body ? JSON.parse(String(init.body)):null});
    return Response.json(url.pathname==='/auth/v1/user'?{id:agency,email:'test@example.invalid'}:[]);
  });
  for(const path of ['&collection=account_profiles','&collection=work&project=invalid','&collection=audit&offset=-1'])
    assert.equal((await api.handle(request(path))).status,400);
  assert.equal((await api.handle(request('&project='+project,{command:'issue',data:{}}))).status,400);
  assert.equal(calls.filter(c=>c.url.pathname!=='/auth/v1/user').length,0);
  assert.equal((await api.handle(request('&collection=work&kind=task&mine=true&project='+project))).status,200);
  const read=calls.at(-1)!.url;
  assert.equal(read.pathname,'/rest/v1/op_work');
  assert.equal(read.searchParams.get('agency_id'),'eq.'+agency);
  assert.equal(read.searchParams.get('project_id'),'eq.'+project);
  assert.equal(read.searchParams.get('assignee'),'eq.'+agency);
  const data={status:'active'};
  assert.equal((await api.handle(request('&project='+project,{command:'status',data,actor:'spoof'}))).status,200);
  assert.equal(calls.at(-1)!.url.pathname,'/rest/v1/rpc/op_command');
  assert.deepEqual(calls.at(-1)!.body,{a:agency,p:project,cmd:'status',d:data});
  for(const c of calls) {
    assert.equal(c.headers.get('Authorization'),'Bearer test-session');
    assert.equal(c.headers.get('apikey'),'test-anon');
  }
});

test('database error details are not returned to the browser',async()=>{
  const api=createAccountHandler(env,async input=>String(input).endsWith('/auth/v1/user')
    ? Response.json({id:agency,email:'test@example.invalid'})
    : Response.json({code:'23505',message:'synthetic private value'},{status:409}));
  const res=await api.handle(request('&project='+project,{command:'schedule',data:{}}));
  assert.equal(res.status,409);
  assert.doesNotMatch(await res.text(),/synthetic private/);
});

test('private file transfers use the session, reserved key and no overwrite', async t => {
  const g = globalThis as any;
  const session = { accessToken:'synthetic', refreshToken:'synthetic', expiresAt:Date.now()/1000+7200, userId:agency };
  const original = globalThis.fetch;
  const saved = [g.localStorage,g.sessionStorage];
  t.after(() => { globalThis.fetch=original; [g.localStorage,g.sessionStorage]=saved; });
  g.localStorage=g.sessionStorage={getItem:()=>JSON.stringify(session)};
  configureAuth({mode:'production',operations:true,supabaseUrl:'https://test.invalid',anonKey:'test-anon'});
  const fileId = '00000000-0000-4000-8000-000000000003';
  const calls:string[]=[];
  globalThis.fetch=async (input,init)=>{
    const url=String(input);
    calls.push(url);
    const headers=new Headers(init?.headers);
    assert.equal(headers.get('Authorization'),'Bearer synthetic');
    if (url.startsWith('/api/accounts/operations?')) {
      assert.deepEqual(JSON.parse(String(init?.body)),{command:'reserve',data:{category:'contract'}});
      return Response.json({result:fileId});
    }
    assert.equal(headers.get('apikey'),'test-anon');
    const objectPath='sutram-operations/'+agency+'/'+project+'/contract/'+fileId;
    const upload=init?.method==='POST';
    assert.equal(url,'https://test.invalid/storage/v1/object/'+(upload?'':'authenticated/')+objectPath);
    if (upload) assert.equal(headers.get('x-upsert'),'false');
    return new Response('synthetic');
  };
  const repo=operationalRepository(agency);
  await assert.rejects(repo.upload(project,'contract',new Blob(['test'],{type:'text/plain'})));
  assert.equal(calls.length,0);
  const id=await repo.upload(project,'contract',new Blob(['synthetic'],{type:'application/pdf'}));
  assert.equal(id,fileId);
  assert.equal(await (await repo.download(project,'contract',id)).text(),'synthetic');
  assert.equal(calls.length,3);
});
