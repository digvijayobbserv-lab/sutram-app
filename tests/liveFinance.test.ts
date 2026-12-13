import test from 'node:test';
import assert from 'node:assert/strict';
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null}, configurable:true});
const { loadLedger, liveFinance } = await import('../src/pages/liveFinance.ts');

test('Live ledger reads paginated scoped rows and fails closed on inconsistent data',async()=>{
  const seen:string[]=[];
  const ledger=await loadLedger('A',{list:async(collection,options={})=>{
    seen.push(collection);
    if(collection==='work')assert.equal(options.kind,'dependency');
    return collection==='schedules'?Array.from({length:options.offset?1:100},(_,i)=>({agency_id:'A',id:String((options.offset||0)+i)})):[];
  }});
  assert.equal(ledger.schedules.length,101);
  assert.equal(seen.filter(x=>x==='schedules').length,2);
  await assert.rejects(loadLedger('A',{list:async()=>[{agency_id:'B',id:'other'}]}),/Inconsistent/);
  const error=String(liveFinance('A',()=>({status:'error',error:'Sensitive text'})));
  assert.doesNotMatch(error,/Sensitive text/);
});

test('Live Finance displays only official balance totals and escapes untrusted labels',()=>{
  const data={projects:[{id:'P',name:'<script>bad()</script>'}],
    schedules:[{id:'S',project_id:'P',gst_bps:1800,tds_bps:500,currency:'INR',base_minor:11000}],
    gates:[{schedule_id:'S',project_id:'P',dependency_id:'G'}],dependencies:[{id:'G',state:'open',title:'Approval'}],
    invoices:[{id:'I',project_id:'P',currency:'INR',state:'draft',gross_minor:50000}],
    balances:[{id:'paid',project_id:'P',currency:'INR',gross_minor:10000,received_minor:8000,withheld_minor:500,outstanding_minor:1500},
      {id:'other',project_id:'P',currency:'USD',gross_minor:9000,received_minor:100,withheld_minor:100,outstanding_minor:8800}]};
  const output=String(liveFinance('A',()=>({status:'ready',data})));
  assert.match(output,/INR 100\.00/);
  assert.match(output,/USD 88\.00/);
  assert.match(output,/INR 15\.00/);
  assert.match(output,/Blocked · Approval/);
  assert.match(output,/18% \/ 5%/);
  assert.doesNotMatch(output,/INR 600\.00|<script>|data-e=|data-submit=/);
});
