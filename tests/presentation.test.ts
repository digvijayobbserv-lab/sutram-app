import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,activate,project,performance} from '../src/core/presentation.ts';
test('trial and pilot enforce separate limits',()=>{
  const trial=fresh('trial'), pilot=fresh('pilot');
  activate(trial,project('academy',trial.today));
  assert.throws(()=>activate(trial,project('books',trial.today)),/upgrade/);
  activate(pilot,project('search',pilot.today));
  assert.throws(()=>activate(pilot,{id:'four'}),/upgrade/);
  trial.role='Employee';
  assert.throws(()=>activate(trial,{id:'four'}),/Owner/);
});
test('prorated verified delivery excludes internal tasks, missing values and unverified observations',()=>{
  const s=fresh('pilot'),p=s.projects[0];
  p.history.push({date:s.today,item:'Comments',qty:88,verified:false});
  const r=performance(p,s.from,s.today);
  assert.equal(r.health,'Off Track');
  assert.equal(r.rows[1].expected,4);
  assert.equal(r.rows[1].actual,1);
  assert.equal(r.rows[0].actual,null);
});
