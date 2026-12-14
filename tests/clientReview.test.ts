import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCanvas} from '@napi-rs/canvas';
import {extract,inspectPages} from '../server/pilot.ts';
import {contractFields,websiteFields,reviewedItems,proposeTeam,hundredths} from '../src/core/clientReview.ts';

test('combined sources retain independent scope and exact commercial units',async()=>{
 const doc=await extract(readFileSync('samples/contracts/brightpaw-signed-seo-agreement.pdf'));
 assert.equal(doc.pages,2);
 const v={...contractFields(doc),...websiteFields({profile:{companyName:{value:'Shop'},industry:{value:'Retail'},productsServices:{value:['Pet food']},overview:{value:null},business:{facts:{country:{values:[]}}}}})};
 assert.equal(v.offers,'Pet food');assert.ok(!v.purchased.includes('Pet food'));
 assert.match(v.purchased,/SEO/);assert.equal(hundredths(v.fee),'15000000');
 assert.equal(hundredths(v.gst),'1800');assert.equal(hundredths(v.tds),null);
 assert.equal(hundredths('0.09'),'9');assert.throws(()=>hundredths('0.008'));
 const items=reviewedItems(doc.facts.deliverables.map(x=>({...x,quantity:String(x.quantity)})));
 assert.equal(items[0].qty,8);assert.equal(items[3].frequency,'weekly');
 assert.throws(()=>reviewedItems([{name:'work',quantity:'1',quantityPeriod:'unknown'}]));
 assert.equal(inspectPages(['TDS at 2%']).tds,2);
 assert.equal(inspectPages(['TDS at 2%\nTDS at 5%']).tdsConflict,true);
});
test('local OCR reads synthetic scanned contract text',async()=>{
 const c=createCanvas(960,240),ctx=c.getContext('2d');
 ctx.fillStyle='white';ctx.fillRect(0,0,960,240);ctx.fillStyle='black';ctx.font='42px Arial';
 ctx.fillText('Client: Sample Studio',40,85);ctx.fillText('Monthly retainer INR 15000',40,165);
 const r=await extract(c.toBuffer('image/png'));
 assert.match(r.evidence.fees.map(x=>x.line).join(' '),/15000/);
});
test('proposals honor authorized project roster, skills and daily capacity',()=>{
 const staff=[{user:'x',name:'Ineligible',skills:['seo'],free:120},{user:'y',name:'Available',skills:['design'],free:45}];
 const job={minutes:30,skills:'Design'};
 assert.deepEqual(proposeTeam([job,job],staff),['Available','No eligible team member']);
});

test('preview validates agency access before reading a real synthetic PDF and rejects non-PDF bodies',async()=>{
 const {createAccountHandler}=await import('../server/accounts.ts');
 const id='00000000-0000-4000-8000-000000000001';
 const env={SUTRAM_AUTH_MODE:'production',SUTRAM_ENVIRONMENT:'staging',SUTRAM_OPERATIONS:'enabled',
   SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',SUTRAM_WORKSPACE_ACCESS:'approved'};
 const handler=createAccountHandler(env,async(path:any,init:any)=>{
   if(String(path).endsWith('/user'))return Response.json({id,email:'qa@example.invalid',email_confirmed_at:'2026-01-01'});
   assert.equal(new Headers(init.headers).get('authorization'),'Bearer synthetic');
   if(String(path).endsWith('/my_workspaces'))return Response.json({[id]:{modules:['projects']}});
   assert.ok(String(path).endsWith('/pilot_request'));
   assert.equal(JSON.parse(init.body).cmd,'snapshot');
   return Response.json({modules:['projects']});
 });
 const pdf=readFileSync('samples/contracts/brightpaw-signed-seo-agreement.pdf');
 const preview=(a:string,body:Buffer,token='Bearer synthetic')=>handler.handle(new Request(
   'https://example.invalid/api/accounts/pilot?preview='+a,{method:'POST',body,headers:{Authorization:token,'Content-Type':'application/pdf'}}));
 assert.equal((await preview(id,pdf,'')).status,401);
 assert.equal((await preview(crypto.randomUUID(),pdf)).status,403);
 assert.equal((await preview(id,Buffer.from('Not a PDF'))).status,415);
 const res=await preview(id,pdf);
 assert.equal(res.status,200);
 assert.equal((await res.json()).result.facts.monthlyFee.value,150000);
});
