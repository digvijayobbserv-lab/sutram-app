import test from 'node:test';
import assert from 'node:assert/strict';
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null},configurable:true});
const {insights}=await import('../src/pages/liveInsights.ts');
test('client projections exclude sibling clients, unpublished reports and internal finance',async()=>{
  const data:any={
    projects:[{id:'one',client_id:'c'},{id:'two',client_id:'sibling'}],
    work:[{kind:'report',state:'published'},{kind:'report',state:'open'},{kind:'task',state:'approved'}],
    balances:[{id:'invoice'},{id:'draft'}],
    invoices:[{id:'invoice',state:'historical'},{id:'draft',state:'draft'}]
  };
  const repo:any={list:async (k:string)=>data[k].map((r:any)=>({agency_id:'tenant',project_id:'one',...r}))};
  const result=await insights('tenant','c',repo);
  assert.equal(result.length,1);
  assert.equal(result[0].work.length,1);
  assert.equal(result[0].balances.length,1);
  assert.equal(result[0].invoices.length,1);
  await assert.rejects(insights('foreign','c',repo),/tenant/);
});
