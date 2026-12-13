import test from 'node:test';
import assert from 'node:assert/strict';
import {landing,destinations} from '../src/core/workspaces.ts';
import {remember} from '../server/remember.ts';
import {createAccountHandler} from '../server/accounts.ts';

const a='00000000-0000-4000-8000-000000000001',user=crypto.randomUUID();
const active={agencyId:a,agencyName:'Synthetic',agencyStatus:'Active',status:'active'};
const base:any={profile:{active:true},agencies:[],clients:[],pendingInvitations:[]};

test('verified memberships determine destinations independently of email or login hint',()=>{
  for(const [role,path] of Object.entries({super_admin:'overview',project_manager:'department',account_manager:'client-management',
    seo_tl:'department',seo_exec:'my-tasks',finance_exec:'finance',qa_exec:'my-tasks'})){
    assert.equal(landing({...base,agencies:[{...active,role}]}),'agency/'+a+'/'+path);
  }
  const client={...active,role:'client_admin',clientId:'c',clientStatus:'Active'};
  assert.equal(landing({...base,clients:[client]}),'portal/'+a+'/c');
  assert.equal(landing({...base,agencies:[{...active,role:'super_admin'}],clients:[client]}),'account');
  for(const value of [{status:'suspended'},{agencyStatus:'Suspended'},{clientStatus:'Inactive'}])
    assert.equal(destinations({...base,clients:[{...client,...value}]}).length,0);
  assert.equal(destinations({...base,profile:{active:false},clients:[client]}).length,0);
});

test('remembered sessions rotate through same-origin HttpOnly cookie and clear on sign-out',async()=>{
  const origin='https://app.example.test';
  const send=async()=>Response.json({user:{id:user},access_token:'dummy-session',refresh_token:'synthetic-rotated'});
  const ask=(action:string,site='same-origin')=>remember(new Request(origin+'/api/accounts/remember?action='+action,{
    method:'POST',headers:{origin,'sec-fetch-site':site,'x-sutram-session':'1','x-session-refresh':'initial',
      cookie:'sutram_refresh_https=synthetic-rotated'}}),'https://example.invalid','anon',send);
  assert.equal((await ask('renew','cross-site')).status,403);
  for(const action of ['start','renew']){
    const response=await ask(action);
    assert.equal(response.status,200);
    assert.match(response.headers.get('set-cookie')!,/HttpOnly; SameSite=Strict; Secure/);
    assert.doesNotMatch(await response.text(),/refresh_token|synthetic-rotated/);
  }
  assert.match((await ask('clear')).headers.get('set-cookie')!,/Max-Age=0/);
});
test('approved workspace mode checks membership on every operational request',async()=>{
  let enabled=false,reads=0;
  const service=createAccountHandler({SUTRAM_AUTH_MODE:'production',SUTRAM_OPERATIONS:'enabled',SUTRAM_ENVIRONMENT:'staging',
    SUTRAM_WORKSPACE_ACCESS:'approved',SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'server'},async(input,init)=>{
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer test-session');
    const path=new URL(String(input)).pathname;
    if(path.endsWith('/user'))return Response.json({id:user,email:'user@example.invalid'});
    if(path.endsWith('/my_workspaces'))return Response.json(enabled?{[a]:{modules:['projects']}}:{});
    reads++;return Response.json([]);
  });
  const load=()=>service.handle(new Request('https://app.invalid/api/accounts/operations?collection=projects&agency='+a,{headers:{authorization:'Bearer test-session'}}));
  assert.equal((await load()).status,403);
  enabled=true;assert.equal((await load()).status,200);
  enabled=false;assert.equal((await load()).status,403);
  assert.equal(reads,1);
});

test('scope reviews need an approved task, matching evidence, independent QA and a dated finding',async()=>{
  const {evidenceForExpansion}=await import('../src/pages/approvedScope.ts');
  const d={services:[{service:'SEO',items:[{name:'Articles',qty:2}]}],verified:true,finding:'Synthetic',source:'https://example.invalid',observed:'2026-12-01',terms:{validityConfirmed:true,start:'2026-12-01',end:'2026-12-31'}};
  const rows:any[]=[{kind:'task',id:'a',state:'approved',due_on:'2026-12-09',details:{service:'SEO',deliverable:'Articles',qty:2}},
    {kind:'evidence',id:'e',parent_id:'a',file_id:'f'},{kind:'qa',parent_id:'e',state:'approved'}];
  assert.equal(evidenceForExpansion(d,rows,'2026-12-13').length,1);
  assert.equal(evidenceForExpansion(d,rows.slice(0,2),'2026-12-13').length,0);
  assert.equal(evidenceForExpansion(d,rows,'2027-01-01').length,0);
});
