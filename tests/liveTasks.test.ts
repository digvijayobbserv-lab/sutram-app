import test from 'node:test';
import assert from 'node:assert/strict';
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
