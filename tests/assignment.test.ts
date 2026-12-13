import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

test('reviewed task assignment scopes, stale requests and audit', async (t) => {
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
  const assign=(member:string|null,previous:string|null=null,task=w,project=p,agency=a)=>
    scalar('select public.assign_reviewed_task($1,$2,$3,$4,$5)',[agency,project,task,member,previous]);
  for(const role of ['anon','service_role']) {
    await run('reset role; set role '+role);
    await assert.rejects(assign(staff),/permission denied/);
  }
  await as(admin);
  for(const u of [staff,qa]) await command('assign',p,{user_id:u,assignment:'Team'});
  await command('assign',q,{user_id:finance,assignment:'Other'});
  await assert.rejects(assign(staff),/unavailable/);
  await run(`reset role; insert into app.onboarding_access values('${a}',true,null,array['projects'])`);
  for(const u of [other,staff,client]) {
    await as(u);
    await assert.rejects(assign(staff),/unavailable/);
  }
  await as(admin);
  await assert.rejects(assign(staff,null,w,p,b));
  await assert.rejects(assign(other));
  await assert.rejects(assign(finance));
  await assert.rejects(assign(null));
  await assert.rejects(assign(staff,null,w,q));
  await assert.rejects(assign(staff,null,closed));
  await assert.rejects(assign(staff,null,dependency));
  await assert.rejects(run(`update public.op_work set assignee='${staff}'`),/permission denied/);
  // PGlite serializes statements. Both writers submit the same initial assignee token.
  const attempts=await Promise.allSettled([assign(staff),assign(qa)]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
  const winner=String(await scalar('select assignee from public.op_work where id=$1',[w]));
  const next=winner===staff?qa:staff;
  await assert.rejects(assign(winner));
  await assert.rejects(assign(winner,winner));
  await run(`reset role; update op_work set state='rework' where id='${w}'`);
  await as(admin);
  assert.equal(await assign(next,winner),w);
  await assert.rejects(assign(next,winner));
  assert.equal(await scalar(`select count(*)::int from op_audit where entity='op_work' and record_id=$1
    and actor=$2 and action='UPDATE' and previous->>'assignee' is distinct from snapshot->>'assignee'`,[w,admin]),2);
  for(const change of [
    `update op_team set active=false where user_id='${winner}'`,
    `update agency_memberships set status='suspended' where user_id='${winner}'`,
    `update account_profiles set active=false where user_id='${winner}'`,
    `update account_profiles set active=false where user_id='${admin}'`,
    `update app.onboarding_access set until_date='2000-01-01'`,
    `update app.onboarding_access set modules='{}'`,
    `update op_projects set status='hold' where id='${p}'`
  ]) {
    await run('reset role; begin; '+change);
    await as(admin);
    await assert.rejects(assign(winner,next),/unavailable/);
    await run('rollback');
  }
});
