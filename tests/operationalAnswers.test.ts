import test from 'node:test';
import assert from 'node:assert/strict';
import {askWorkspace,compareDelivery,money} from '../src/core/operationalAnswers.ts';

test('calendar comparisons distinguish due cohorts from later verified deliveries',()=>{
 const item={task:'a',title:'Audit',quantity:2,accepted:false,due:'2024-02-29',verified:'2024-03-01'};
 const [march,feb]=compareDelivery([item,{...item,task:'b',due:'2024-03-01',verified:null}],'2024-03-01','2024-03-31',true);
 assert.equal(feb.from,'2024-02-01');
 assert.equal(feb.to,'2024-02-29');
 assert.equal(feb.verified,0);
 assert.equal(march.contracted,2);
 assert.equal(march.completed,2);
 assert.equal(march.verified,0);
 assert.throws(()=>compareDelivery([],'2026-02-01','2026-01-01'));
});
test('Ask Sutram uses only supplied project projections and refuses unsupported facts',()=>{
 const portal={delivery:[{title:'Audit',quantity:1,verified:'2026-01-03'}]};
 for(const question of ['employees','billing','workload','growth','retainer','keyword rankings'])
   assert.match(askWorkspace(portal,question),/No authorized records/);
 assert.match(askWorkspace(portal,'contract delivery'),/Audit/);
 assert.equal(money('INR',null),'Unavailable');
 assert.equal(money('INR',Number.MAX_SAFE_INTEGER+1),'Unavailable');
 const work=[{kind:'task',title:'Revise',state:'rework'},{kind:'task',title:'Review',state:'complete'}];
 assert.equal(askWorkspace({work},'QC'),'Review');
 assert.equal(askWorkspace({work},'rework'),'Revise');
});
test('financial questions distinguish a draft from an overdue verified balance',()=>{
 const ledger={today:'2026-12-13',invoices:[{state:'draft',currency:'INR',due_on:'2026-12-01'},
   {external_no:'INV-SAMPLE',currency:'INR',balance:7500,collected:2500,due_on:'2026-12-12'}]};
 const [draft,issued]=askWorkspace(ledger,'Outstanding invoices').split('\n');
 assert.doesNotMatch(draft,/Overdue/);
 assert.match(issued,/Collected INR 25.00 Outstanding INR 75.00 Overdue/);
});
