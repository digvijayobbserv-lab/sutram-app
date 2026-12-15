import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

test('workspace entitlement and plan changes enforce owner, expiry and tenant boundaries', async (t) => {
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
  await run(readFileSync('supabase/candidates/016_team_directory.sql','utf8'));
  const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const [a,b,,,c3,admin,other,staff,client,qa,finance,viewer]=Array.from({length:12},(_,i)=>id(i+1));
  const as=async (user:string)=>run(`reset role; set role authenticated; set request.jwt.claim.sub='${user}'`);
  const scalar=async (sql:string,params:unknown[]=[])=>Object.values((await db.query(sql,params)).rows[0] as object)[0];

  const applicant=id(70), apply=()=>scalar("select public.complete_trial($1,$2)",[applicant,JSON.stringify({
    name:'Synthetic',website:'https://trial.example.com',administrator_name:'Synthetic',
    administrator_email:'self@example.invalid',country:'IN',industry:'Marketing',services:['SEO'],
    currency:'INR',time_zone:'Asia/Kolkata',research_evidence:{manualReviewRequired:false}
  })]);
  await run(`insert into auth.users values('${applicant}','self@example.invalid',null,'{}');
    create or replace function auth.role() returns text language sql stable as $$ select current_setting('role') $$;
    set role service_role;`);
  await assert.rejects(apply());
  await run("reset role; update auth.users set email_confirmed_at=now(); set role authenticated;");
  await assert.rejects(apply());
  await run("set role service_role");
  const results=await Promise.allSettled([apply(),apply()]);
  const first=results.find(r=>r.status==='fulfilled');
  if(!first)throw Error(String((results[0] as any).reason));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const trial=(first.value as any).agencyId;
  await as(applicant);
  assert.ok((await scalar('select public.my_workspaces()') as any)[trial].modules.includes('finance'));
  await run('reset role');
  assert.equal(await scalar("select count(*)::int from clients where agency_id=$1",[trial]),0);
  const period=await db.query(`select s.current_period_start,s.current_period_end,o.until_date,
      (s.current_period_end-s.current_period_start=interval '336 hours'
       and o.until_date=((s.current_period_end-interval '1 microsecond') at time zone g.time_zone)::date) as valid_end
    from public.platform_subscriptions s join app.onboarding_access o using(agency_id)
    join public.agencies g on g.id=s.agency_id where s.agency_id=$1`,[trial]);
  assert.ok(period.rows[0].current_period_start);
  assert.ok(period.rows[0].valid_end);
  assert.equal(await scalar('select app.capacity($1,true)',[trial]),1);
  assert.equal(await scalar('select app.capacity($1,false)',[trial]),3);
  for(const change of ["status='suspended'","status='cancelled'","current_period_end=now()","current_period_start=now()+interval '1 day'","current_period_end=null"]){
    await run(`begin;update public.platform_subscriptions set ${change} where agency_id='${trial}'`);
    await as(applicant);
    assert.deepEqual(await scalar('select public.my_workspaces()'),{});
    await run('rollback;reset role');
  }
  await assert.rejects(scalar("select app.enrol_standard_trial($1,now())",[trial]));
  await run(`update app.onboarding_access set until_date=current_date-2 where agency_id='${trial}'`);
  await as(applicant);
  assert.deepEqual(await scalar('select public.my_workspaces()'),{});
  await run("reset role");
  const command=async (cmd:string,p:string|null,d:object,agency=a)=>String(await scalar(
    'select public.op_command($1,$2,$3,$4)',[agency,p,cmd,JSON.stringify(d)]));
  for(const u of [admin,other,staff,client,qa,finance,viewer]) await run(`
    insert into auth.users values('${u}','${u}@example.invalid',now(),'{}');
    insert into account_profiles(user_id,name,email) values('${u}','Test','${u}@example.invalid');`);
  for(const [agency,owner] of [[a,admin],[b,other]]) await run(`
    insert into agencies(id,name,legal_name,website,country,time_zone,currency,owner_user_id)
    values('${agency}','${agency}','Synthetic','https://${agency}.invalid','IN','Asia/Kolkata','INR','${owner}');
    insert into agency_memberships(agency_id,user_id,role) values('${agency}','${owner}','super_admin');`);

  await run(`insert into platform_owners(user_id) values('${other}');`);
  const configure=(d:any)=>scalar('select public.set_agency_subscription($1,$2)',[a,JSON.stringify(d)]);
  const access=()=>scalar('select public.my_workspaces()');
  const settings={plan:'Trial',status:'Active',enabled:true,modules:['projects','finance'],projects:2,pilot:false};
  await as(admin);
  const duration=(days:number|null)=>scalar('select public.trial_policy($1)',[days]);
  await assert.rejects(duration(20),/Product Owner/);
  await assert.rejects(configure(settings),/Product Owner/);
  assert.deepEqual(await access(),{});
  await as(other);
  assert.equal(await duration(null),14);
  await assert.rejects(duration(0));
  assert.equal(await duration(21),21);
  await run("reset role");
  assert.equal(await scalar("select current_period_end-current_period_start=interval '336 hours' from platform_subscriptions where agency_id=$1",[trial]),true);
  await as(other);
  await scalar('select public.set_agency_subscription($1,$2)',[trial,JSON.stringify({...settings,until:'2099-01-01'})]);
  assert.equal(await scalar("select date_trunc('milliseconds',current_period_start)=$2::timestamptz and (current_period_end at time zone 'Asia/Kolkata')::date=date '2099-01-01' and (current_period_start at time zone 'Asia/Kolkata')::time=(current_period_end at time zone 'Asia/Kolkata')::time from platform_subscriptions where agency_id=$1",[trial,period.rows[0].current_period_start]),true);
  await configure(settings);
  assert.deepEqual(await access(),{});
  await as(admin);
  assert.deepEqual(Object.keys(await access() as object),[a]);
  await run('reset role');
  const dirEmployee=id(93);
  await run(`insert into employee_directory(id,agency_id,name,department,designation,user_id,source_key)
   values('${dirEmployee}','${a}','Fictional','Delivery','Analyst','${staff}','a1');
   insert into app.staff_plan values('${a}','${dirEmployee}',null,array['seo'],480,array[1,2,3,4,5]);`);
  await assert.rejects(scalar("update employee_directory set manager_key='a1' where id=$1",[dirEmployee]),/cycle/);
  await as(other);
  const leave=(fraction:string)=>scalar("select public.team_leave($1,$2,'2027-01-04','2027-01-05',$3)",[a,dirEmployee,fraction]);
  await assert.rejects(leave('full'));
  await as(admin);
  await leave('half');
  await run('reset role');
  const free=()=>scalar("select app.free_minutes($1,$2,'2027-01-04','seo',null)",[a,staff]);
  assert.equal(await free(),240);
  await as(admin);await leave('full');await leave('half');await run('reset role');
  assert.equal(await free(),0);
  await as(admin);
  const c=await scalar("insert into clients(agency_id,name) values($1,'Test') returning id",[a]);
  await command('project',null,{client_id:c,name:'My project'});
  assert.equal(await scalar('select count(*)::int from op_projects'),1);
  await as(other);
  await configure({...settings,until:'2000-01-01'});
  await as(admin);
  assert.deepEqual(await access(),{});
  assert.equal(await scalar('select count(*)::int from op_projects'),0);
  await as(other);
  await assert.rejects(configure({...settings,plan:'Growth'}));
  await configure({...settings,plan:'Growth',paid:5});
  await run('reset role');
  assert.equal(await scalar('select plan from platform_subscriptions where agency_id=$1',[a]),'Growth');
  await t.test('verified registration starts with one client slot and zero operational rows',async()=>{
    const reg=id(501),user=id(502);
    await run(`insert into agency_registration_requests(id,name,legal_name,website,country,time_zone,currency,administrator_name,administrator_email)
      values('${reg}','Trial Studio','Synthetic LLC','https://trial.example.invalid','India','Asia/Kolkata','INR','Test','trial@example.invalid');
      insert into auth.users values('${user}','trial@example.invalid',null,'{"registration_id":"${reg}"}');
      create or replace function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role',true) $$;
      set request.jwt.claim.role='service_role';`);
    const activate=()=>scalar('select public.activate_agency_registration($1)',[reg]);
    await assert.rejects(activate(),/verified/);
    await run(`update auth.users set email_confirmed_at=now() where id='${user}'`);
    const trial=await activate();
    assert.equal(await scalar("select role from agency_memberships where agency_id=$1 and user_id=$2",[trial,user]),'super_admin');
    for(const table of ['clients','op_projects','op_work','op_contracts','op_invoices','op_payments'])
      assert.equal(await scalar('select count(*)::int from '+table+' where agency_id=$1',[trial]),0);
    assert.equal(await scalar('select app.capacity($1,true)',[trial]),1);
    assert.equal(await scalar('select app.capacity($1,false)',[trial]),3);
    await run('reset request.jwt.claim.role');
  });
  await as(admin);
  assert.equal(await scalar('select count(*)::int from op_projects'),1);
});
