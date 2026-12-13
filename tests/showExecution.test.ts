import test from 'node:test';
import assert from 'node:assert/strict';
import {allocate, bandwidth, choices, decide, distribute, initExecution, nextCycle, waiting} from '../src/core/showExecution.ts';
import {generate, template} from '../src/core/pilot.ts';
import {execution} from '../src/pages/showExecution.ts';

function setup(){
  const v=template('Reddit Marketing');
  const services=[{...v,...v.packages[0]}];
  const terms={start:'2027-01-01',end:'2027-12-31'};
  const p:any={id:'show',services,tasks:generate({services,terms,strategy:'Synthetic'}),...terms};
  const s:any={today:terms.start,projects:[p],role:'Owner'};
  initExecution(s,p);
  return {p,s};
}

test('showcase assignment enforces workload across projects, availability, membership and skill',()=>{
  const {p,s}=setup();
  const t=p.tasks[0];
  const u=s.staff[0];
  p.team=[u.name];
  assert.equal(choices(s,p,t)[0].userId,u.name);
  const other={...p,id:'other',tasks:[{...t,minutes:460,assignee:u.name}]};
  s.projects.push(other);
  allocate(s,p,t);
  assert.ok(t.shortage);
  assert.throws(()=>allocate(s,p,t,u.name));
  assert.match(bandwidth(s),/Rae 32\.3h/);
  other.tasks[0].state='approved';
  u.available=false;
  assert.deepEqual(choices(s,p,t),[]);
  u.available=true;
  u.skills=['unrelated'];
  assert.deepEqual(choices(s,p,t),[]);
  p.team=[];
  assert.deepEqual(choices(s,p,t),[]);
  s.role='Employee';
  assert.throws(()=>distribute(s,p));
});

test('review authority, evidence, rework, client publication, dependency and recurrence boundaries',()=>{
  const {p,s}=setup();
  distribute(s,p);
  const [t,next]=p.tasks;
  assert.equal(s.employee,t.assignee);
  assert.deepEqual(waiting(p,next),[t.key]);
  s.role='Employee';
  assert.match(execution(s,p).s,/Submit evidence/);
  assert.throws(()=>decide(s,p,next,'submit','Synthetic'));
  assert.throws(()=>decide(s,p,t,'submit',''));
  decide(s,p,t,'submit','First sample');
  s.role='Manager';
  assert.throws(()=>decide(s,p,t,'verify',''));
  s.role='Client';
  assert.doesNotMatch(execution(s,p).s,/First sample/);
  s.role='COD';
  decide(s,p,t,'verify','');
  s.role='Client';
  assert.match(execution(s,p).s,/First sample/);
  decide(s,p,t,'reject','Needs changes');
  assert.equal(t.reworks,1);
  s.role='Employee';
  decide(s,p,t,'submit','Revision');
  s.role='COD';
  decide(s,p,t,'verify','');
  s.role='Client';
  decide(s,p,t,'accept','');
  assert.equal(t.verifiedOn,s.today);
  assert.throws(()=>decide(s,p,t,'accept',''));
  assert.deepEqual(waiting(p,next),[]);
  s.role='COD';
  nextCycle(s,p);
  const repeated=p.tasks.at(-1);
  assert.equal(repeated.due,'2027-02-01');
  assert.equal(repeated.state,'open');
  assert.equal(repeated.proof,undefined);
  assert.throws(()=>nextCycle(s,p));
});
