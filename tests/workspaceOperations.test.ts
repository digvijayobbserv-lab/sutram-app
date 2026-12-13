import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

test('project capacity, recurrence, role authorization and delivery evidence', async (t) => {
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
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')&&!f.startsWith('008_')).sort()) {
    await run(readFileSync(dir+'/'+file,'utf8'));
  }
  const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const [a,b,,,c3,admin,other,staff,client,qa,finance,viewer]=Array.from({length:12},(_,i)=>id(i+1));
  const as=async (user:string)=>run(`reset role; set role authenticated; set request.jwt.claim.sub='${user}'`);
  const scalar=async (sql:string,params:unknown[]=[])=>Object.values((await db.query(sql,params)).rows[0] as object)[0];

  const command=async (cmd:string,p:string|null,d:object,agency=a)=>String(await scalar(
    'select public.op_command($1,$2,$3,$4)',[agency,p,cmd,JSON.stringify(d)]));
  for(const u of [admin,other,staff,client,qa,finance,viewer]) await run(`
    insert into auth.users values('${u}','${u}@example.invalid',now(),'{}');
    insert into account_profiles(user_id,name,email) values('${u}','Test','${u}@example.invalid');`);
  for(const [agency,owner] of [[a,admin],[b,other]]) await run(`
    insert into agencies(id,name,legal_name,website,country,time_zone,currency,owner_user_id)
    values('${agency}','${agency}','Synthetic','https://${agency}.invalid','IN','Asia/Kolkata','INR','${owner}');
    insert into agency_memberships(agency_id,user_id,role) values('${agency}','${owner}','super_admin');`);

  const p=id(30),q=id(31),w=id(32),closed=id(33),dependency=id(34);
  await run(`
    insert into public.clients(id,agency_id,name) values('${c3}','${a}','Test client');
    insert into public.op_projects(id,agency_id,client_id,name,status) values
      ('${p}','${a}','${c3}','One','active'),('${q}','${a}','${c3}','Two','active');
    insert into public.op_work(id,agency_id,project_id,title,kind,state,created_by) values
      ('${w}','${a}','${p}','Draft','task','open','${admin}'),
      ('${closed}','${a}','${p}','Done','task','approved','${admin}'),
      ('${dependency}','${a}','${p}','Wait','dependency','open','${admin}');
    insert into public.agency_memberships(agency_id,user_id,role) values
      ('${a}','${staff}','seo_exec'),('${a}','${qa}','qa_exec'),('${a}','${finance}','finance_exec');
    insert into platform_owners(user_id) values('${other}');
  `);

  const employee=id(50),file=id(51),contract=id(52),workflow=id(53);
  await run(`
    insert into app.onboarding_access values('${a}',true,null,array['projects','finance','research','catalogue','reports','reports']);
    update agency_memberships set role='cod' where user_id='${qa}';
    update agency_memberships set role='finance_lead' where user_id='${finance}';
    insert into employee_directory(id,agency_id,name,department,designation,source_key,user_id)
     values('${employee}','${a}','Synthetic','SEO','Editor','synthetic','${staff}');
    insert into op_files(id,agency_id,project_id,category,object_key,uploader)
     values('${file}','${a}','${p}','contract','${a}/${p}/contract/${file}','${admin}');
    insert into op_contracts(id,agency_id,project_id,file_id,effective_on,ends_on,terms)
     values('${contract}','${a}','${p}','${file}',current_date-2,current_date+60,'{}');
    insert into app.service_versions values('${a}','SEO',1,'[]','[{"key":"start"}]',now());
    insert into app.project_workflows values('${a}','${p}','${workflow}','${contract}','SEO',1,'{"name":"SEO"}','[{"key":"start"}]',now());
    update op_work set due_on=current_date+1,details='{"skills":"SEO","minutes":60,"deliverable":"Audit","qty":2}' where id='${w}';
    insert into app.workflow_occurrences values('${a}','${p}','${workflow}','start','${contract}','weekly',current_date+1,'${w}',60);
  `);
  const rpc=async(cmd:string,d:any={},project=p)=>await scalar('select public.workspace_command($1,$2,$3,$4)',[a,project,cmd,JSON.stringify(d)]) as any;
  await as(admin);
  for(const u of [staff,qa,finance]) await command('assign',p,{user_id:u,assignment:'Team'});
  const view=await rpc('view');
  assert.equal(view.delivery.length,1);
  assert.equal(view.delivery[0].verified,null);
  const day=view.delivery[0].due;
  const plan={id:employee,minutes:90,skills:'SEO',days:'1,2,3,4,5,6,7'};
  await assert.rejects(rpc('plan',{...plan,manager:employee}),/loop/);
  await rpc('plan',plan);
  await rpc('capacity',{id:employee,day,minutes:0});
  assert.equal((await rpc('allocate')).count,0);
  await rpc('capacity',{id:employee,day,minutes:90});
  assert.equal((await rpc('allocate')).count,1);
  assert.equal((await rpc('view',{day})).staff[0].free,30);
  const horizon=await scalar('select (current_date+15)::text');
  assert.equal((await rpc('repeat',{day:horizon})).count,2);
  assert.equal((await rpc('repeat',{day:horizon})).count,0);
  await as(qa);
  assert.equal((await rpc('view')).finance,false);
  await assert.rejects(rpc('view',{},q));
  await assert.rejects(rpc('plan',plan));
  await as(finance);
  assert.equal((await rpc('view')).finance,true);
  await assert.rejects(rpc('allocate'));
  await run(`reset role;
    insert into client_memberships(agency_id,client_id,user_id,role) values('${a}','${c3}','${client}','client_admin');
    insert into op_schedules(agency_id,project_id,contract_id,service_on,bill_on,phase,base_minor,gst_bps,tds_bps,credit_days,currency)
    values('${a}','${p}','${contract}',current_date,current_date-1,'pre',10000,1800,1000,10,'INR');`);
  const upload=async(category:string)=>{
    const key=await command('reserve',p,{category});
    await run(`insert into storage.objects values('sutram-operations','${a}/${p}/${category}/${key}')`);
    return key;
  };
  await as(staff);
  const evidence=await upload('evidence');
  const proof=await command('work',p,{kind:'evidence',title:'Audit proof',parent_id:w,file_id:evidence});
  await assert.rejects(command('work',p,{kind:'qa',title:'Self',parent_id:proof,decision:'approved'}));
  await as(qa);
  await command('work',p,{kind:'qa',title:'Independent',parent_id:proof,decision:'approved'});
  assert.ok((await rpc('view')).delivery.find((t:any)=>t.task===w).verified);
  await as(client);
  const portal=await rpc('view');
  assert.equal(portal.delivery.length,1);
  assert.equal(portal.staff,undefined);
  assert.equal(portal.pipeline,undefined);
  assert.equal(portal.invoices,null);
  const visibleProof=()=>scalar("select count(*)::int from op_files where id=$1",[evidence]);
  assert.equal(await visibleProof(),0);
  await assert.rejects(rpc('share',{id:w,file:evidence}));
  await as(admin);
  await rpc('share',{id:w,file:evidence});
  await rpc('report',{from:view.today,to:view.today});
  await as(client);
  assert.equal(await visibleProof(),1);
  await rpc('accept',{id:w});
  await assert.rejects(rpc('accept',{id:w}));
  await as(admin);
  const opportunity={id:w,service:'SEO',finding:'Synthetic audit',day:view.today,source:'https://example.invalid',scope:'One additional audit',revenue:5000,cost:2000,minutes:5};
  const created=await rpc('identify',opportunity);
  assert.equal((await rpc('view')).pipeline[0].contribution_minor,3000);
  await rpc('stage',{id:created.id,previous:'identified',stage:'review',pitch:'Hypothesis'});
  await assert.rejects(rpc('stage',{id:created.id,previous:'identified',stage:'won',pitch:'Stale'}));
  await rpc('drafts');
  const invoice=(await rpc('view')).invoices[0];
  assert.equal(invoice.gross_minor,11800);
  await assert.rejects(rpc('issue',{id:invoice.id}));
  await as(finance);
  const approval={id:invoice.id,file:await upload('invoice')};
  await rpc('issue',approval);
  await assert.rejects(rpc('issue',approval));
  await as(client);
  const receipt=await command('payment',p,{invoice_id:invoice.id,file_id:await upload('receipt'),reference:'Synthetic',paid_on:view.today,cash_minor:5000,tds_minor:500});
  assert.equal((await rpc('view')).invoices[0].balance,11800);
  await assert.rejects(command('verify_payment',p,{id:receipt}));
  await as(finance);
  await command('verify_payment',p,{id:receipt});
  assert.equal((await rpc('view')).invoices[0].balance,6300);
  await assert.rejects(command('verify_payment',p,{id:receipt}));
  await as(client);
  const excess=await command('payment',p,{invoice_id:invoice.id,file_id:await upload('receipt'),reference:'Extra',paid_on:view.today,cash_minor:0,tds_minor:501});
  await as(finance);
  await assert.rejects(command('verify_payment',p,{id:excess}),/Withholding/);
  await as(admin);
  await assert.rejects(rpc('stage',{id:created.id,previous:'review',stage:'won',pitch:'Skip stages'}));
  for(const [previous,stage] of [['review','ready'],['ready','pitched'],['pitched','negotiation'],['negotiation','won']])
    await rpc('stage',{id:created.id,previous,stage,pitch:'Proposal only'});
  assert.equal((await rpc('view')).invoices.length,1);
  await run('reset role');
  assert.equal(await scalar('select count(*)::int from op_contracts'),1);
  await assert.rejects(run(`insert into op_contracts(agency_id,project_id,file_id,effective_on,terms,supersedes)
   values('${a}','${p}','${file}',current_date+3,'{}','${contract}')`),/New signed/);
  const seed=async(freq:string,key:string)=>{
    const task=await scalar(`insert into op_work(agency_id,project_id,title,kind,created_by,due_on,details)
      values($1,$2,$3,'task',$4,current_date+1,'{"skills":"SEO","minutes":30,"after":["start"]}') returning id`,[a,p,key,admin]);
    await db.query('insert into app.workflow_occurrences values($1,$2,$3,$4,$5,$6,current_date+1,$7,30)',[a,p,workflow,key,contract,freq,task]);
    return task;
  };
  const event=await seed('event','event_sample');
  await seed('daily','daily_sample');
  await seed('monthly','monthly_sample');
  await seed('quarterly','quarterly_sample');
  await run(`update op_contracts set ends_on=current_date+120 where id='${contract}'`);
  const later=await scalar('select (current_date+95)::text');
  await as(admin);
  assert.equal((await rpc('repeat',{day:horizon,id:event,event:'Milestone 1'})).count,1);
  assert.equal((await rpc('repeat',{day:horizon,id:event,event:'Milestone 1'})).count,0);
  await rpc('repeat',{day:later});
  await run('reset role');
  for(const [frequency,expected] of [['daily',95],['quarterly',2],['monthly',4],['event',2]])
    assert.equal(await scalar('select count(*)::int from app.workflow_occurrences where frequency=$1',[frequency]),expected);
  await as(other);
  await assert.rejects(rpc('view'));
});
