import test from 'node:test';
import assert from 'node:assert/strict';
import { initFinance, charges, minor, settleBill, receiptPdf, invoicePdf, balance, retainer, canRead } from '../src/core/showFinance.ts';

function fixture(){
  const p:any={id:'books',name:'Synthetic (Books)',model:'combined',start:'2026-10-01',end:'2027-01-31',
    fee:6000001,setup:100000,gst:1800,tds:500};
  const s={projects:[p],role:'Finance',scenario:'pilot',today:'2026-12-13',from:'2026-10-01',to:'2026-12-31'};
  initFinance(s,p);
  return {p,s};
}

test('Showcase simulates issuance once, PDF validity, separate receipt and statement checks',async()=>{
  const {s,p}=fixture();
  const b=p.bills[2];
  assert.equal(b.draft,'2026-12-01');
  assert.equal(p.bills[0].base,6100001);
  assert.equal(b.base,6000001);
  assert.throws(()=>invoicePdf(p,b));
  assert.throws(()=>settleBill({...s,role:'Owner'},p,b,'approve'));
  settleBill(s,p,b,'approve');
  assert.throws(()=>settleBill(s,p,b,'approve'));
  initFinance(s,p);
  assert.equal(p.events.filter((e:string)=>e.includes(b.id)&&e.includes('notification held')).length,1);
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc=getDocument({data:new TextEncoder().encode(invoicePdf(p,b)),verbosity:0});
  try{assert.equal((await doc.promise).numPages,1)}finally{await doc.destroy()}
  const client={...s,role:'Client'};
  assert.equal(canRead({...client,clientId:'academy'},p),false);
  assert.equal(canRead({...s,role:'Employee'},p),false);
  assert.equal(canRead(s,{...p}),false);
  for(const c of b.credits){
    const before=balance(b).outstanding;
    const payment={...c,file:receiptPdf(c)};
    assert.throws(()=>settleBill(s,p,b,'verify',c));
    assert.throws(()=>settleBill(client,p,b,'submit',c,{...payment,file:'untrusted'}));
    assert.throws(()=>settleBill(client,p,b,'submit',c,{...payment,cash:1}));
    settleBill(client,p,b,'submit',c,payment);
    assert.equal(balance(b).outstanding,before);
    assert.throws(()=>settleBill(client,p,b,'submit',c,payment));
    assert.throws(()=>settleBill(client,p,b,'verify',c));
    settleBill(s,p,b,'verify',c);
    assert.equal(balance(b).outstanding,before-c.cash-c.tds);
    assert.throws(()=>settleBill(s,p,b,'verify',c));
  }
  assert.equal(balance(b).outstanding,0);
  assert.equal(balance(b).withheld,b.tds);
});

test('Showcase gates only post phase and recalculates future unissued amendments',()=>{
  const {s}=fixture();
  const p:any={...s.projects[0],id:'academy',model:'split',setup:0,bills:undefined,events:undefined,start:'2026-12-01'};
  s.projects.push(p);
  initFinance(s,p);
  const [advance,post]=p.bills;
  assert.ok(advance.draft);
  assert.equal(advance.base+post.base,p.fee);
  s.today='2026-12-31';
  initFinance(s,p);
  assert.equal(post.draft,undefined);
  assert.throws(()=>settleBill(s,p,post,'release'));
  settleBill({...s,role:'Owner'},p,post,'release');
  assert.equal(post.draft,s.today);
  p.amendment={fee:8000000,effective:'2027-01-01'};
  initFinance(s,p);
  assert.equal(p.bills[2].base,4000000);
  assert.equal(retainer(p,s.today),6000001);
  assert.equal(retainer(p,'2027-01-01'),8000000);
  assert.equal(retainer(p,'2027-02-01'),0);
});

test('Exact minor units and basis points, including half-paise rounding',()=>{
  assert.equal(charges(999999999999,9999,5000).tds,500000000000);
  assert.equal(minor('100.01'),10001);
  assert.throws(()=>minor('1.234'));
  assert.throws(()=>charges(2,10001,0));
});
