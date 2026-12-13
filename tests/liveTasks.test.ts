import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountHandler } from '../server/accounts.ts';
import { taskAccess, taskRows, taskPanel, taskAction } from '../src/pages/liveTasks.ts';

function fixtures(role='seo_exec'){
  const agency={agencyId:'agency',agencyStatus:'Active',status:'active',role};
  const me:any={pilot:true,user:{id:'worker'},profile:{active:true},agencies:[agency]};
  const projects=[{id:'p',agency_id:'agency',status:'active'}];
  const task={id:'t',kind:'task',project_id:'p',agency_id:'agency',title:'<synthetic>',state:'open',assignee:'worker'};
  const work:any[]=[task,{...task,agency_id:'other',id:'wrong'},{...task,id:'other',assignee:'different'}];
  const writes:any[]=[];
  const repo:any={
    list:async(table:string,opts:any)=>table==='projects'?projects:table==='work'?work.filter(t=>t.kind===opts.kind):[],
    upload:async(...args:any[])=>{writes.push(args);return 'file-id'},
    write:async(...args:any[])=>writes.push(args)
  };
  const rows=()=>taskRows(me,'agency',async()=>[{name:'Synthetic',user_id:'worker',designation:'Analyst'}],repo);
  return {me,task,work,writes,repo,rows};
}

test('live tasks require the pilot flag and active membership and only submit evidence against owned work',async()=>{
  const {me,repo,rows,writes}=fixtures();
  assert.equal(taskAccess(me,'other'),undefined);
  await assert.rejects(taskRows({...me,pilot:false},'agency',async()=>[],repo));
  await assert.rejects(taskRows({...me,profile:{active:false}},'agency',async()=>[],repo));
  const data=await rows();
  assert.deepEqual(data.mine.map(t=>t.id),['t']);
  const panel=taskPanel(data).s;
  assert.match(panel,/Submit evidence/);
  assert.doesNotMatch(panel,/Independent QC|<synthetic>|Assign to team/);
  const values=new FormData();
  values.set('title','Synthetic screenshot');
  values.set('file',new Blob(['synthetic'],{type:'image/png'}));
  await assert.rejects(taskAction(data,'submit','wrong',values,repo));
  await assert.rejects(taskAction(data,'review','t',values,repo));
  assert.equal(writes.length,0);
  await taskAction(data,'submit','t',values,repo);
  assert.deepEqual(writes[0].slice(0,2),['p','evidence']);
  assert.deepEqual(writes[1],['work',{kind:'evidence',parent_id:'t',title:'Synthetic screenshot',file_id:'file-id'},'p']);
});

test('review requires a pending independent submission and cannot replay a recorded decision',async()=>{
  const {rows,repo,work,task,writes}=fixtures('qa_exec');
  task.state='complete';
  const submission={...task,kind:'evidence',id:'e',file_id:'file',parent_id:'t',created_by:'other'};
  work.push(submission,{...submission,id:'self',created_by:'worker'});
  const data=await rows();
  assert.deepEqual(data.pending.map(t=>t.id),['e']);
  assert.match(taskPanel(data).s,/Download private evidence/);
  const values=new FormData();
  values.set('title','Revise');values.set('decision','rework');
  await assert.rejects(taskAction(data,'review','self',values,repo));
  await taskAction(data,'review','e',values,repo);
  assert.deepEqual(writes,[['work',{kind:'qa',parent_id:'e',title:'Revise',decision:'rework'},'p']]);
  work.push({...submission,id:'decision',kind:'qa',parent_id:'e'});
  await assert.rejects(taskAction(await rows(),'review','e',values,repo));
});

test('super admins can link active staff and assign work only inside the project team',async()=>{
  const {rows,writes,repo}=fixtures('super_admin');
  const data=await rows();
  const values=new FormData();
  values.set('member','worker');values.set('duty','Analysis');values.set('due','2027-01-01');values.set('title','Check');
  await taskAction(data,'assign','p',values,repo);
  await assert.rejects(taskAction(data,'task','p',values,repo));
  data.team.push({id:'team',agency_id:'agency',project_id:'p',user_id:'worker',active:true});
  await taskAction(data,'task','p',values,repo);
  assert.equal(writes[0][0],'assign');
  assert.equal(writes[1][1].assignee,'worker');
});

test('assignment UI requires opted-in admin and uses the cached previous assignee',async()=>{
  const {rows,repo,me,task}=fixtures('super_admin');
  const values=new FormData();
  values.set('member','next');
  values.set('previous','forged');
  const sent:any[]=[];
  const send=async<T>(path:string,init?:any)=>{sent.push([path,init]);return {} as T;};
  const disabled=await rows();
  assert.doesNotMatch(taskPanel(disabled).s,/Save assignment/);
  await assert.rejects(taskAction(disabled,'reassign','t',values,repo,send));
  me.taskAssignment=true;
  const data=await rows();
  assert.match(taskPanel(data).s,/Save assignment/);
  await assert.rejects(taskAction(data,'reassign','t',values,repo,send));
  data.team.push({id:'team',agency_id:'agency',project_id:'p',user_id:'next',active:true});
  await taskAction(data,'reassign','t',values,repo,send);
  assert.deepEqual(sent,[['/task-assignment',{method:'POST',body:{a:'agency',p:'p',task:'t',member:'next',previous:'worker'}}]]);
  task.state='approved';
  assert.ok(!(await rows()).assignable.some(t=>t.id==='t'));
  me.agencies[0].role='qa_exec';
  assert.equal((await rows()).assignable.length,0);
});

test('assignment API denies default, non-staging and non-pilot calls, preserves null previous and uses session JWT',async()=>{
  const [actor,a,p,task,member]=Array.from({length:5},()=>crypto.randomUUID());
  const env={SUTRAM_AUTH_MODE:'production',SUTRAM_ENVIRONMENT:'staging',SUTRAM_OPERATIONS:'enabled',
    SUTRAM_PILOT_USERS:actor,SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service'};
  const args={a,p,task,member,previous:null};
  const calls:any[]=[];
  const fetcher:typeof fetch=async(input,init)=>{
    if(String(input).endsWith('/auth/v1/user'))return Response.json({id:actor,email:'test@example.invalid'});
    calls.push({path:new URL(String(input)).pathname,auth:new Headers(init?.headers).get('authorization'),body:JSON.parse(String(init?.body))});
    return Response.json(task);
  };
  const enabled={SUTRAM_TASK_ASSIGNMENT:'enabled'};
  const post=async(config:object,body:object=args)=>createAccountHandler({...env,...config},fetcher).handle(
    new Request('https://example.invalid/api/accounts/task-assignment',{method:'POST',headers:{Authorization:'Bearer test-session','Content-Type':'application/json'},body:JSON.stringify(body)}));
  for(const config of [{},{...enabled,SUTRAM_ENVIRONMENT:'production'},{...enabled,SUTRAM_PILOT_USERS:''},{...enabled,SUTRAM_OPERATIONS:''}])
    assert.equal((await post(config)).status,403);
  for(const invalid of [{task:[]},{previous:undefined},{member:actor,previous:actor},{a:'no'}])
    assert.equal((await post(enabled,{...args,...invalid})).status,400);
  assert.equal(calls.length,0);
  assert.equal((await post(enabled,{...args,actor:'ignored'})).status,200);
  assert.deepEqual(calls,[{path:'/rest/v1/rpc/assign_reviewed_task',auth:'Bearer test-session',body:args}]);
});
