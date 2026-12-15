import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPages} from '../server/pilot.ts';
import {contractFields} from '../src/core/clientReview.ts';
test('Only documented agreement terms populate review and competing values stay unresolved',()=>{
 const result=inspectPages(['Setup fee: INR 500\nRenewal: annual','Renewal terms: monthly\nAgency PAN: not the client']);
 const fields=contractFields(result);
 assert.equal(fields.term_setup_fee,'INR 500');
 assert.equal(fields.term_renewal,'');
 assert.ok(!Object.hasOwn(fields,'term_client_pan'));
 assert.deepEqual(result.evidence.Renewal.map(x=>x.page),[1,2]);
});
import {deliveryPulse,pulseCsv} from '../src/core/pulse.ts';
test('Pulse separates internal QA from contractual units and excludes future verification',()=>{
 const due='2026-12-08';
 const rows=Object.fromEntries(deliveryPulse([{kind:'task',state:'approved',due},{kind:'task',state:'complete',due},{kind:'dependency',state:'approved',due}],
 [{due,verified:due,quantity:2},{due,verified:'2026-12-11',quantity:3}], '2026-12-01','2026-12-10'));
 assert.equal(rows['QA approved'],1);assert.equal(rows['Awaiting QA'],1);assert.equal(rows['Verified units'],2);
 assert.equal(rows['Pending units'],3);assert.equal(rows['Verified on time'],2);
});
test('Pulse exports quote delimiters and neutralize formulas',()=>{
 assert.equal(pulseCsv([[' =1','a,"b']]),'"\' =1","a,""b"');
});
