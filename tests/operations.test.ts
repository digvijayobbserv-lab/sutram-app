import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

test('disposable PostgreSQL operational policies and workflows', async (t) => {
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
  const [a,b,c,c2,c3,admin,other,staff,client,qa,finance,viewer]=Array.from({length:12},(_,i)=>id(i+1));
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
  await run(`reset role;
    insert into clients(id,agency_id,name) values('${c}','${a}','First'),('${c2}','${a}','Second'),('${c3}','${b}','Third');
    insert into agency_memberships(agency_id,user_id,role) values('${a}','${staff}','seo_exec'),('${a}','${qa}','qa_exec'),('${a}','${finance}','finance_exec');
    insert into client_memberships(agency_id,client_id,user_id,role) values('${a}','${c}','${client}','client_admin'),('${a}','${c2}','${viewer}','client_viewer');`);
  await as(admin);
  const create=(client_id:string,status='active')=>command('project',null,{name:'Synthetic',client_id,status});
  const p=await create(c);
  const second=await create(c2);
  await create(c2);
  await assert.rejects(create(c),/limit reached/);
  const fourth=await create(c,'draft');
  await assert.rejects(command('status',fourth,{status:'active'}),/limit reached/);
  await command('status',second,{status:'hold'});
  await command('status',fourth,{status:'active'});
  await assert.rejects(create(c3,'draft'),/foreign key/);
  await assert.rejects(db.query("update op_projects set status='draft'"),/permission denied/);
  await assert.rejects(db.query('select app.billing_check()'),/permission denied/);
  await assert.rejects(command('assign',p,{user_id:other,assignment:'QA'}));
  for(const user_id of [staff,qa,finance]) await command('assign',p,{user_id,assignment:'Assigned'});
  await as(other);
  assert.equal(await count('op_projects'),0);
  await assert.rejects(command('status',p,{status:'hold'}));
  await as(staff);
  assert.equal(await count('op_projects'),1);
  assert.equal(await count('clients'),1);
  assert.equal(await count('op_team'),1);
  await assert.rejects(command('work',second,{kind:'task',title:'Outside'}));
  await assert.rejects(command('reserve',p,{category:'contract'}));
  await as(admin);
  await run(`reset role; update app.project_limits set max_active=4 where plan='Trial'`);
  await as(admin);
  await command('status',second,{status:'active'});
  assert.equal(await count("op_projects where status='active'"),4);
  await command('status',second,{status:'hold'});
  await run("reset role; update app.project_limits set max_active=3 where plan='Trial'");
  await as(admin);
  const work=(kind:string,data:object={})=>command('work',p,{kind,title:'Test',...data});
  const upload=async (category:string,project=p)=>{
    const file=await command('reserve',project,{category});
    const key=[a,project,category,file].join('/');
    await db.query("insert into storage.objects values('sutram-operations',$1)",[key]);
    return file;
  };
  const date='2025-01-01';
  const sow=await work('sow',{details:{quantity:4}});
  const plan=await work('monthly_plan',{parent_id:sow,period_start:date});
  const task=await work('task',{parent_id:plan,assignee:staff});
  await work('backlog',{parent_id:task,assignee:staff});
  const dep=await work('dependency');
  await work('dependency');
  await work('weekly_history',{period_start:date,details:{source:'synthetic test',approved:1}});
  await work('monthly_history',{period_start:date,details:{source:'synthetic test',approved:2}});
  await work('report',{period_start:date,publish:true});
  await work('report',{period_start:date});
  await assert.rejects(command('work',second,{kind:'task',parent_id:task,title:'Cross-project'}));
  await assert.rejects(command('work',second,{kind:'task',assignee:staff,title:'Wrong team'}));
  await as(staff);
  const evidence=await work('evidence',{parent_id:task,file_id:await upload('evidence')});
  await assert.rejects(work('qa',{parent_id:evidence,decision:'approved'}));
  await as(qa);
  await work('qa',{parent_id:evidence,decision:'approved'});
  assert.equal(await scalar("select state from op_work where kind='task'"),'approved');
  await assert.rejects(work('qa',{parent_id:evidence,decision:'rework'}));
  await as(admin);
  const contractFile=await upload('contract');
  const contract=await command('contract',p,{effective_on:date,terms:{model:'split'},file_id:contractFile});
  const schedule={contract_id:contract,service_on:date,bill_on:date,phase:'pre',base_minor:6000000,gst_bps:1800,tds_bps:1000,credit_days:7};
  await command('schedule',p,schedule);
  assert.equal(await count('op_invoices'),1,'unrelated dependencies never block pre-billing');
  assert.equal(Number(await scalar('select gross_minor from op_invoices')),7080000);
  assert.equal(await scalar('select due_on-invoice_on from op_invoices'),7);
  await assert.rejects(command('schedule',p,schedule));
  await assert.rejects(command('schedule',p,{...schedule,phase:'post',dependencies:[task]}));
  await command('schedule',p,{...schedule,phase:'post',dependencies:[dep]});
  assert.equal(await count('op_invoices'),1);
  await command('complete',p,{id:dep});
  assert.equal(await count('op_invoices'),2);
  await command('schedule',p,{...schedule,phase:'setup',bill_on:'2099-01-01'});
  await run('reset role; select app.billing_check(); select app.billing_check()');
  assert.equal(await count('op_invoices'),2);
  assert.equal(await count('op_outbox'),2);
  // Simulate a scheduled run after the missed setup date, without using a live scheduler.
  await run("update op_schedules set bill_on='2025-01-01' where phase='setup'");
  assert.equal(await scalar('select app.billing_check()'),1);
  assert.equal(await scalar('select app.billing_check()'),0);
  assert.equal(await count('op_outbox'),3);
  await as(admin);
  const amended={effective_on:'2025-02-01',terms:{model:'amended'},file_id:contractFile};
  await assert.rejects(command('contract',p,amended));
  const version=await command('contract',p,{...amended,supersedes:contract});
  await assert.rejects(command('schedule',p,{...schedule,service_on:'2025-03-01'}));
  const historical=await command('historical_invoice',p,{...schedule,service_on:'2025-03-01',bill_on:'2025-03-01',
    contract_id:version,external_no:'TEST-001',verified:true,file_id:await upload('invoice')});
  await command('schedule',p,{...schedule,service_on:'2025-04-01',contract_id:version});
  await command('contract',p,{...amended,effective_on:'2025-04-01',supersedes:version});
  assert.equal(await scalar("select state from op_invoices where service_on='2025-04-01'"),'review');
  assert.equal(await scalar("select count(*)::int from op_outbox where event='finance.review'"),1);
  await as(staff);
  for(const table of ['op_invoices','op_audit','op_contracts','op_balances','op_outbox']) assert.equal(await count(table),0);
  await assert.rejects(command('schedule',p,schedule));
  assert.equal(await count('storage.objects'),1);
  await as(other);
  for (const table of ['op_invoices','op_work','op_files','op_audit','op_contracts','storage.objects'])
    assert.equal(await count(table + (table === 'storage.objects' ? '' : " where agency_id='" + a + "'")),0,table);
  assert.equal(await count('op_audit'),1,'other agency sees its own client creation');
  await as(viewer);
  assert.equal(await count('op_invoices'),0);
  assert.equal(await count('storage.objects'),0);
  await as(client);
  assert.equal(await count('op_work'),1,'only published reports');
  assert.equal(await count('op_team'),0);
  assert.equal(await count('op_invoices'),1,'no draft leakage');
  assert.equal(await count('storage.objects'),1);
  await assert.rejects(db.query("insert into storage.objects values('sutram-operations','arbitrary')"));
  await assert.rejects(command('reserve',p,{category:'invoice'}));
  const payment={invoice_id:historical,reference:'SYNTHETIC',paid_on:'2025-03-07',cash_minor:6480000,tds_minor:600000,file_id:await upload('receipt')};
  const receipt=await command('payment',p,payment);
  assert.equal(Number(await scalar('select outstanding_minor from op_balances')),7080000);
  await assert.rejects(command('payment',p,payment));
  await assert.rejects(command('verify_payment',p,{id:receipt}));
  await as(finance);
  await command('verify_payment',p,{id:receipt});
  assert.equal(Number(await scalar('select outstanding_minor from op_balances')),0);
  assert.equal(Number(await scalar('select withheld_minor from op_balances')),600000);
  await assert.rejects(command('verify_payment',p,{id:receipt}));
  await as(admin);
  assert.ok(Number(await count('op_audit'))>20);
  await assert.rejects(db.query('delete from op_audit'));
  await command('assign',p,{user_id:staff,active:false,assignment:'Ended'});
  await as(staff);
  assert.equal(await count('op_work'),0);
  assert.equal(await count('storage.objects'),0);
  await run(`reset role; update account_profiles set active=false where user_id='${admin}'`);
  await as(admin);
  assert.equal(await count('op_projects'),0);
  await assert.rejects(command('status',p,{status:'active'}));
  await run('reset role; set role anon');
  assert.equal(await count('storage.objects'),0);
  await assert.rejects(count('op_projects'));

});
