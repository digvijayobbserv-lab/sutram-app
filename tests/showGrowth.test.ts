import test from 'node:test';
import assert from 'node:assert/strict';
import {template,services} from '../src/core/pilot.ts';
import {suggest,recordGrowth,confirmGrowth,applyGrowth,growthAnswer,economics} from '../src/core/showGrowth.ts';

function fixture(){
  const service=template(services[0]);
  const p:any={name:'Synthetic',start:'2027-01-01',end:'2027-12-31',fee:2000000,tasks:[],
    services:[{...service,...service.packages[0],items:[{name:'Threads',qty:2},{name:'Comments',qty:10}]}],
    history:[{verified:true,metric:'responses',value:2,qty:2,item:'Threads',url:'https://example.test/a',date:'2027-01-10'}],
    research:{verified:true,finding:'Reviewed topic gap',date:'2027-01-14',url:'https://example.test/b'}};
  const s={role:'Owner',projects:[p],today:'2027-02-01'};
  return {s,p};
}

test('growth recommendations need a scoped role, measured results and reviewed evidence',()=>{
  const {s,p}=fixture();
  for(const role of ['Employee','Client','Product','Finance','COD']){
    assert.equal(growthAnswer({...s,role},p),'');
    assert.throws(()=>recordGrowth({...s,role},p,'upsell','Won',100,1));
  }
  assert.equal(suggest(s,{...p}),null);
  assert.deepEqual(suggest(s,p)?.items.map(v=>v.qty),[5,25]);
  assert.equal(suggest(s,p,'cross')?.service,'SEO');
  assert.deepEqual(suggest(s,p,'renewal')?.items.map(v=>v.qty),[3,13]);
  p.history[0].value=null;
  assert.equal(suggest(s,p),null);
  p.history[0].value=1;
  p.research.verified=false;
  assert.equal(suggest(s,p),null);
});

test('even a win leaves the ledger unchanged until an accepted effective amendment, applied once',()=>{
  const {s,p}=fixture();
  assert.throws(()=>recordGrowth(s,p,'upsell','Unrecognized',100,1));
  recordGrowth({...s,role:'Manager'},p,'upsell','Won',100001,50000);
  assert.equal(p.fee,2000000);
  const date='2027-03-01';
  assert.throws(()=>confirmGrowth({...s,role:'Manager'},p,'OK','Signed',date));
  assert.throws(()=>confirmGrowth(s,p,'','Signed',date));
  assert.throws(()=>confirmGrowth(s,p,'OK','Signed','2027-02-30'));
  confirmGrowth(s,p,'OK','Signed',date);
  assert.equal(p.fee,2000000);
  assert.equal(p.tasks.length,0);
  s.today=date;
  applyGrowth(s,p);
  applyGrowth(s,p);
  assert.equal(p.fee,2100001);
  assert.deepEqual(p.services[0].items.map(v=>v.qty),[5,25]);
  assert.deepEqual(p.tasks.map(t=>t.qty),[3,15]);
  assert.equal(p.amendment.priorScope[0].items[0].qty,2);
  assert.throws(()=>confirmGrowth(s,p,'OK','Signed',date));
});

test('cross sell introduces a new service and linked work with isolated keys',()=>{
  const {s,p}=fixture();
  recordGrowth(s,p,'cross','Won',100000,150000);
  confirmGrowth(s,p,'OK','Signed',s.today);
  assert.equal(p.services.length,2);
  const seen=new Set();
  for(const t of p.tasks){
    assert.ok(t.key.startsWith('amend_')&&!seen.has(t.key));
    assert.ok(t.after.every(k=>seen.has(k)));
    seen.add(t.key);
  }
  assert.deepEqual(economics(100000,150000),{monthly:100000,cost:150000,annual:1200000,contribution:-50000,margin:'-50.0%'});
  assert.throws(()=>economics(0,1));
});
