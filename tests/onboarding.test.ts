import { services, template, generate } from '../src/core/pilot.ts';
import { inspectPages, recommend } from '../server/pilot.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

test('reviewed onboarding, tenant boundaries, rollback and schedules', async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(async () => { await db.close(); });
  const run = async (sql: string) => {
    try { await db.exec(sql); } catch (e: any) { throw Error([e.message,e.detail,e.where,e.position].join(' ')); }
  };
  await run(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    grant usage on schema auth,storage to authenticated,anon,service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant all on storage.objects to authenticated,anon;
    create policy unrelated_legacy_policy on storage.objects for all using(true) with check(true);
  `);
  const dir='supabase/production_migrations';
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    await run(readFileSync(dir+'/'+file,'utf8'));
  }
  const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const [a,b,,,c3,admin,other,staff,client,qa,finance,viewer]=Array.from({length:12},(_,i)=>id(i+1));
  const as=async (user:string)=>run(`reset role; set role authenticated; set request.jwt.claim.sub='${user}'`);
  const scalar=async (sql:string,params:unknown[]=[])=>Object.values((await db.query(sql,params)).rows[0] as object)[0];
  const count=(table:string)=>scalar('select count(*)::int from '+table);
  const command=async (cmd:string,p:string|null,d:object,agency=a)=>String(await scalar(
    'select public.op_command($1,$2,$3,$4)',[agency,p,cmd,JSON.stringify(d)]));
  for(const u of [admin,other,staff,client,qa,finance,viewer]) await run(`
    insert into auth.users values('${u}','${u}@example.invalid',now(),'{}');
    insert into account_profiles(user_id,name,email) values('${u}','Test','${u}@example.invalid');`);
  for(const [agency,owner] of [[a,admin],[b,other]]) await run(`
    insert into agencies(id,name,legal_name,website,country,time_zone,currency,owner_user_id)
    values('${agency}','${agency}','Synthetic','https://${agency}.invalid','IN','Asia/Kolkata','INR','${owner}');
    insert into agency_memberships(agency_id,user_id,role) values('${agency}','${owner}','super_admin');`);
  await as(admin);
  for(const table of ['clients','employee_directory','op_projects','op_work','op_invoices','op_payments','op_audit'])
    assert.equal(await count(table),0);
  const configure=(pilot:boolean,projects:number|null)=>db.query('select public.configure_capacity($1,$2,$3,99)',[a,pilot,projects]);
  await assert.rejects(configure(true,10),/Product Owner/);
  const addClient=(key:string)=>scalar('insert into clients(agency_id,name) values($1,$2) returning id',[a,key]).then(String);
  await assert.rejects(run(`insert into clients(agency_id,name) values('${a}','One'),('${a}','Two')`),/client limit/);
  assert.equal(await count('clients'),0);
  const c=await addClient('First');
  await assert.rejects(addClient('Second'),/client limit/);
  await run(`reset role; insert into platform_owners(user_id) values('${other}')`);

  const rpc=(cmd:string,d:any={},p:string|null=null)=>scalar('select public.pilot_request($1,$2,$3,$4)',[a,p,cmd,JSON.stringify(d)]);
  await as(other);
  const access={enabled:true,status:'Active',modules:['projects','catalogue','finance','research'],pilot:true,projects:3};
  await rpc('configure',access);
  await assert.rejects(rpc('snapshot'));
  await as(admin);
  await assert.rejects(rpc('configure',access));
  const purchase=async(service:string)=>{
    const v=template(service);
    return {...v.packages[0],package:'Standard',service,version:await rpc('catalogue',v),stages:v.stages};
  };
  const [reddit,seo,geo]=await Promise.all(services.slice(0,3).map(purchase));
  for(const [i,scope] of [[reddit],[reddit],[seo,geo]].entries()) {
    const client_id=i?await addClient('Synthetic '+i):c;
    const p=await command('project',null,{client_id,name:'Draft '+i});
    await assert.rejects(command('status',p,{status:'active'}));
    const file=await command('reserve',p,{category:'contract'});
    await db.query("insert into storage.objects values('sutram-operations',$1)",[[a,p,'contract',file].join('/')]);
    if(i<2) reddit.items.forEach((item,j)=>item.qty=[[3,40],[5,25]][i][j]);
    const terms={start:'2026-01-01',end:'2099-01-01',legal:'Synthetic',fee:6000001,setup:i===1?50000:0,
      model:i===1?'combined':'split',split:5000,credit:10,advance:'2026-01-01',post:'2026-01-31',
      gst:1800,tds:i*100,validityConfirmed:true,financeConfirmed:false,dependency:'Signed approval'};
    const draft:any={file,terms,services:scope,strategy:'Synthetic '+i,confirmed:true};
    draft.tasks=generate(draft);
    assert.equal(draft.tasks.filter(j=>j.title==='Content QC').length,1);
    const save=(revision:number)=>rpc('save',{revision,draft},p);
    draft.review={purchased:scope.map(x=>x.service).join(', '),approval:'Check synthetic contract'};
    await save(0);
    const restored=await rpc('load',{},p);
    assert.deepEqual(restored.draft.review,draft.review);
    assert.deepEqual(restored.draft.tasks,JSON.parse(JSON.stringify(draft.tasks)));
    await assert.rejects(save(0));
    await assert.rejects(rpc('approve',{revision:1},p),/commercial/);
    terms.financeConfirmed=true;
    draft.tasks.at(-1).qty++;
    await save(1);
    await assert.rejects(rpc('approve',{revision:2},p),/quantities/);
    draft.tasks.at(-1).qty--;
    await save(2);
    let current=await rpc('approve',{revision:3},p);
    assert.equal(await scalar('select status from op_projects where id=$1',[p]),'active');
    await assert.rejects(rpc('approve',{revision:3},p));
    assert.equal(await scalar('select sum(base_minor)::int from op_schedules where project_id=$1',[p]),terms.fee+terms.setup);
    assert.equal(await scalar("select count(*)::int from op_invoices where state<>'draft'"),0);
    assert.equal(await count('op_invoices'),i===2?2:1);
    if(i===2) for(const [index,model] of ['pre','post','setup','milestone'].entries()){
      const revision=3+2*index;
      assert.equal(await rpc('amend',{revision},p),current);
      const start=(2080+index)+'-01-01';
      Object.assign(terms,{model,start,advance:start,post:start,setup:model==='setup'?10000:0,fee:model==='setup'?0:80001});
      draft.file=await command('reserve',p,{category:'contract'});
      await db.query("insert into storage.objects values('sutram-operations',$1)",[[a,p,'contract',draft.file].join('/')]);
      draft.supersedes=current;
      draft.tasks=generate(draft);
      await save(revision+1);
      current=await rpc('approve',{revision:revision+2},p);
      assert.equal(await scalar('select phase from op_schedules where contract_id=$1',[current]),model);
      assert.equal(await scalar('select supersedes from op_contracts where id=$1',[current]),draft.supersedes);
    }
  }
  await assert.rejects(addClient('Fourth'));
  await as(other);
  await rpc('configure',{...access,until:'2000-01-01'});
  await as(admin);
  await assert.rejects(rpc('snapshot'));
});

test('local conflict detection and labelled fallback',async()=>{
  assert.equal(inspectPages(['Effective 2026-01-01','Annexure commencement 2026-02-01']).conflict,true);
  assert.match((await recommend(['SEO'],{})).method,/fallback/);
});

test('pilot API requires explicit staging enrolment and forwards the user JWT',async()=>{
  const {createAccountHandler}=await import('../server/accounts.ts');
  const id='00000000-0000-4000-8000-000000000001';
  const env={SUTRAM_AUTH_MODE:'production',SUTRAM_ENVIRONMENT:'staging',SUTRAM_OPERATIONS:'enabled',
    SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',SUTRAM_PILOT_USERS:id};
  let calls=0;
  const send=async(path:any,init:any)=>{
    if(String(path).endsWith('/user'))return Response.json({id,email:'user@example.invalid'});
    calls++;
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer synthetic');
    assert.equal(new URL(path).pathname,'/rest/v1/rpc/pilot_request');
    return Response.json({used:0});
  };
  const check=(overrides:object)=>createAccountHandler({...env,...overrides},send).handle(
    new Request('https://example.invalid/api/accounts/pilot',{method:'POST',body:JSON.stringify({a:id,cmd:'snapshot'}),
    headers:{Authorization:'Bearer synthetic','Content-Type':'application/json'}}));
  for(const config of [{SUTRAM_PILOT_USERS:''},{SUTRAM_ENVIRONMENT:'production'},{SUTRAM_OPERATIONS:''}])
    assert.equal((await check(config)).status,403);
  assert.equal(calls,0);
  assert.equal((await check({})).status,200);
  assert.equal(calls,1);
});

test('Gemini request excludes arbitrary values and rejects unknown priority indices',async t=>{
  let request='';
  t.mock.method(globalThis,'fetch',async (_url,init)=>{
    request=init.body;
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"order":[0,1,999]}'}]}}]});
  });
  const rec=await recommend(['SEO','synthetic-private'],{AI_PROVIDER:'gemini',GEMINI_API_KEY:'test-only'},'synthetic-private');
  assert.match(request,/SEO/);
  assert.doesNotMatch(request,/synthetic-private/);
  assert.match(rec.method,/fallback/);
});

test('combined search work retains service-specific dependencies',()=>{
  const selected=services.slice(1).map(name=>{
    const v=template(name);
    return {...v,...v.packages[0]};
  });
  const tasks=generate({services:selected,terms:{start:'2027-01-01',end:'2027-12-31'},strategy:'Synthetic'});
  const schema=tasks.find(t=>t.title==='Schema recommendations');
  for(const name of ['GEO strategy','AEO strategy']){
    const prerequisite=tasks.find(t=>t.title===name);
    assert.ok(schema.after.includes(prerequisite.key));
    assert.ok(tasks.indexOf(prerequisite)<tasks.indexOf(schema));
  }
  assert.equal(tasks.filter(t=>t.title==='Approved publishing').length,1);
});
