// Loopback-only browser acceptance with an in-memory transport and real local PDF extraction.
import assert from 'node:assert/strict';
import {extract} from '../server/pilot.ts';
import {template} from '../src/core/pilot.ts';
import {readFile} from 'node:fs/promises';

export async function clientCheck(page,app,id,demo,shot){
 const c=crypto.randomUUID(),project=crypto.randomUUID(),storage=crypto.randomUUID();
 const pdf=await readFile('samples/contracts/brightpaw-signed-seo-agreement.pdf');
 const failPdf=page.viewportSize().width<500;
 let revision=0,created=0,extractions=0,web=0,draft,active=false;
 const root=app+'agency/'+id;
 const pilot={used:0,clients:1,modules:['projects','finance','research'],catalogue:[{...template('SEO'),version:1}]};
 await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),path=u.pathname;
   if(u.origin!==new URL(app).origin)return route.abort();
   const send=json=>route.fulfill({json});
   const result=result=>send({result});
   if(path.startsWith('/storage/v1/object/sutram-operations/')){
     assert.ok(req.postDataBuffer().equals(pdf));return send({});
   }
   if(path==='/api/accounts/pilot'){
     if(u.searchParams.has('preview')){
       if(++extractions===1&&failPdf)return route.fulfill({status:422,json:{error:'Unreadable synthetic PDF'}});
       return result(await extract(req.postDataBuffer()));
     }
     const {cmd,d}=req.postDataJSON();
     if(cmd==='snapshot')return result(pilot);
     if(cmd==='research'){
       if(++web===1&&!failPdf)return route.fulfill({status:422,json:{error:'Temporary robots.txt timeout'}});
       return result({profile:{companyName:demo.brandName,overview:demo.description,industry:demo.industry,productsServices:demo.services,business:demo.business},category:'Marketing',source:demo.sourceUrl});
     }
     if(cmd==='recommend')return result({priorities:['Audit search intent'],strategy:'Check search intent'});
     if(cmd==='save'){
       assert.equal(d.revision,revision);
       draft=d.draft;revision++;return result({draft,revision});
     }
     if(cmd==='load')return result({draft,revision});
     if(cmd==='approve'){
       assert.ok(draft.confirmed&&draft.terms.financeConfirmed&&draft.tasks.length);active=true;return result(storage);
     }
   }
   if(path==='/api/accounts/clients'){
     if(req.method()==='POST'){created++;return send({client:{id:c}})}
     return send({clients:created?[{id:c,name:'Reviewed company',status:'Active'}]:[]});
   }
   if(path==='/api/accounts/workspace')return result({role:'super_admin',staff:[]});
   if(path==='/api/accounts/operations'){
     if(req.method()==='POST')return result(req.postDataJSON().command==='project'?project:storage);
     if(u.searchParams.get('collection')==='projects'&&draft)return result([{agency_id:id,client_id:c,id:project,name:'Test scope',status:active?'active':'draft'}]);
     return result([]);
   }
   return route.fallback();
 });
 await page.goto(root+'/clients');
 const btn=page.getByRole('button',{name:'Analyze Client',exact:true});
 await btn.waitFor();await page.locator('.cx-portfolio').first().waitFor();
 assert.equal(await page.locator('.intake input').count(),2);await shot('after');
 await page.fill('.intake [name=url]',demo.sourceUrl);
 await page.locator('.intake input[type=file]').setInputFiles({name:'signed.pdf',mimeType:'application/pdf',buffer:pdf});
 await btn.click();
 await page.getByText(failPdf?'Unreadable synthetic PDF':'Temporary robots.txt timeout',{exact:false}).waitFor();
 if(failPdf)await page.fill('[name=industry]','Retained field');
 else assert.equal(await page.inputValue('[name=gst]'),'18');
 await page.getByText('Retry missing analysis',{exact:true}).click();
 await page.locator('[name=gst]').waitFor();await page.locator('[name=industry]').waitFor();
 if(failPdf)assert.equal(await page.inputValue('[name=industry]'),'Retained field');
 assert.equal(web,failPdf?1:2);assert.equal(extractions,failPdf?2:1);assert.equal(created,0);
 await page.fill('.intake [name=name]','Reviewed company');
 await shot('review');
 await page.getByText('Save draft and review scope',{exact:true}).click();
 await page.locator('[data-submit="pilot.save"]').waitFor();
 assert.equal(draft.review.name,'Reviewed company');assert.equal(draft.file,storage);
 assert.equal(draft.terms.gst,'1800');assert.equal(created,1);
 await page.reload();await page.locator('[data-act="pilot.open"]').first().click();
 await page.locator('[name=use0]').check();await page.click('[data-key=add]');
 await page.locator('[name=qty0_0]').waitFor();
 await page.check('[name=scopeChecked]');await page.click('[data-key=generate]');
 await page.locator('[data-key=approve]').waitFor();
 assert.ok(draft.tasks.some(j=>j.deliverable&&j.qty===8));
 for(const k of ['validityConfirmed','financeConfirmed','confirmed'])await page.check('[name='+k+']');
 await page.click('[data-key=approve]');await page.waitForURL(root+'/clients/'+c);
 await page.getByText('Business Intelligence',{exact:true}).first().waitFor();
 assert.ok(active);assert.equal(created,1);
}
