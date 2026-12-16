// Isolated showcase only. No network, public invoice numbers, payment processing or send adapters.
import { addDays, monthEnd, monthOf, addMonths, sum } from './util.js';

function ensure(ok         , why       )             {
  if (!ok) throw new Error(why);
}

export function minor(input       )         {
  ensure(/^\d{1,11}(\.\d{1,2})?$/.test(input), 'Enter a non-negative amount with up to two decimal places.');
  const [whole, fraction = ''] = input.split('.');
  const n = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
  ensure(n <= 2_000_000_000_000, 'Amount exceeds the ledger limit.');
  return n;
}

// Match app.billing_check rounding, keeping products above 2^53 exact.
function rate(base       ,bps       ) {
  ensure(Number.isInteger(bps) && bps >= 0 && bps <= 10000, 'Check the contract rate.');
  return Number((BigInt(base)*BigInt(bps)+5000n)/10000n);
}
export function charges(base       , gstBps       ,tdsBps       ) {
  ensure(Number.isSafeInteger(base)&&base>0&&base<=1_000_000_000_000,'Invalid taxable amount.');
  const gst=rate(base,gstBps),tds=rate(base,tdsBps);
  return {base,gst,tds,gross:base+gst,net:base+gst-tds};
}

export const money=(n       )=>'INR '+(n/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});

// All PDF offsets use ASCII bytes. Escape every literal before composing text operators.
function pdf(title       ,rows         ){
  const literal=(s       )=>s.replace(/[^\x20-\x7e]/g,'?').replace(/[()\\]/g,'\\$&');
  const stream=['BT','/F1 22 Tf','44 780 Td','(SUTRAM) Tj','0 -42 Td','/F1 16 Tf','('+literal(title)+') Tj',
    '0 -34 Td','/F1 11 Tf','(SIMULATION ONLY   /   No tax or payment validity) Tj',
    ...rows.flatMap(row=>['0 -26 Td','('+literal(row.slice(0,85))+') Tj']),'ET',''].join('\n');
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
  let out='%PDF-1.4\n', refs='xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((obj,i)=>{
    refs+=String(out.length).padStart(10,'0')+' 00000 n \n';
    out+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  });
  return out+refs+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+out.length+'\n%%EOF\n';
}

                         
                                                   
                                                       
 
                                                          
                                                                                         
                                                            
                                                                
 
                                                                                                      
                                                                                 
                                                                                               
                                                                                                                          

export function canRead(s      ,p        ) {
  return ['trial','pilot'].includes(s.scenario) && s.projects.includes(p) &&
    (['Finance','Owner'].includes(s.role) || (s.role==='Client'&&p.id===(s.clientId||'books')));
}
export function retainer(p        ,at       ){
  if(at<p.start||at>p.end||p.model==='setup')return 0;
  return p.amendment&&p.amendment.effective<=at?p.amendment.fee:(p.amendment?.priorFee??p.fee);
}
function event(p        ,b     ,date       ,kind       ){
  const key=[date,b.id,kind].join(' | ');
  if(!p.events .includes(key)) p.events .push(key);
}
function approve(p        ,b     ,date       ) {
  ensure(b.draft&&!b.number&&b.draft<=date,'Select an eligible draft.');
  b.number='SIM-'+p.id+'-'+b.cycle.replaceAll('-','')+'-'+b.phase;
  b.issued=date;
  b.due=addDays(date,b.credit);
  // Simulated bank statement, independent of the client-provided UTR and receipt.
  const firstCash=Math.floor(b.net/2), firstTax=Math.floor(b.tds/2);
  for(const [cash,tds] of [[firstCash,firstTax],[b.net-firstCash,b.tds-firstTax]]){
    if(cash+tds===0)continue;
    b.credits.push({ref:'UTR-'+b.number+'-'+(b.credits.length+1),cash,tds,date});
  }
  event(p,b,date,'Finance approved '+b.number);
  event(p,b,date,'Portal copy available · notification held');
}

export function initFinance(s      ,p        ){
  if(!['trial','pilot'].includes(s.scenario)||!s.projects.includes(p)||!p.start||!p.end)return;
  const seed=!p.bills && s.scenario==='pilot' && ['books','academy'].includes(p.id);
  p.bills??=[]; p.events??=[];
  // First cycle through next month. Never infer renewals beyond the signed term.
  const last=addMonths(monthOf(s.today),1);
  for(let month=monthOf(p.start),i=0;month<=last&&month<=monthOf(p.end)&&i<240;i++,month=addMonths(month,1)){
    const cycle=i===0?p.start:month+'-01';
    const end=monthEnd(month)<p.end?monthEnd(month):p.end;
    const fee=retainer(p,cycle);
    const gate=p.billingGate??(p.id==='academy'?'Client acceptance of monthly report':'');
    const add=(phase       ,base       ,billOn       ,dependency='')=>{
      if(base===0)return;
      const id=p.id+'/'+month+'/'+phase;
      let b=p.bills .find(row=>row.id===id);
      if(!b||(!b.number&&b.base!==base)){
        const data={id,phase,cycle,billOn,dependency,credit:p.credit??7,gstBps:p.gst,tdsBps:p.tds,
          ...charges(base,p.gst,p.tds),credits:[]};
        if(b) {Object.assign(b,data);event(p,b,s.today,'Amendment recalculation');}
        else {b=data;p.bills .push(b);}
      }
      if(seed&&month<monthOf(s.today)&&dependency)b.gate=billOn;
      if(!b.draft&&billOn<=s.today&&(!dependency||b.gate)){
        b.draft=seed?billOn:s.today;
        event(p,b,b.draft,'Automatic draft');
        if(seed&&month<monthOf(s.today)){
          approve(p,b,billOn);
          const c=b.credits[0];
          c.submitted=c.verified=billOn;
          c.receipt='Historical fixture';
          event(p,b,billOn,'Synthetic opening collection '+c.ref);
        }
      }
    };
    const setup=i===0?(p.setup||0):0;
    if(p.model==='combined'&&setup) add('combined',fee+setup,cycle);
    else {
      add('setup',setup,cycle);
      if(p.model==='split'){
        const advance=rate(fee,p.split??5000);
        add('pre',advance,cycle);
        add('post',fee-advance,end,gate);
      } else if(p.model==='post'||p.model==='milestone')add(p.model,fee,end,gate);
      else if(['pre','combined'].includes(p.model))add('pre',fee,cycle);
    }
  }
}
export function balance(b     ){
  const confirmed=b.credits.filter(c=>c.verified);
  const cash=sum(confirmed,c=>c.cash),withheld=sum(confirmed,c=>c.tds);
  return {cash,withheld,outstanding:b.issued?b.gross-cash-withheld:0};
}
export function invoicePdf(p        ,b     ) {
  ensure(b.number&&b.issued&&b.due,'Awaiting Finance approval.');
  return pdf('Showcase invoice '+b.number,[
    'Client    '+p.name,'Service cycle    '+b.cycle+'    /    '+b.phase,'Published    '+b.issued,'Due    '+b.due,
    'Taxable    '+money(b.base),'GST '+(b.gstBps/100)+'%    '+money(b.gst),'Gross    '+money(b.gross),
    'Expected TDS '+(b.tdsBps/100)+'%    '+money(b.tds),'Net payable    '+money(b.net),
    'Only verified cash and withholding reduce the balance.','Synthetic example. Do not pay.']);
}
export function receiptPdf(c       ) {
  return pdf('Synthetic receipt', [c.ref,c.date,'Cash    '+money(c.cash),'Withholding    '+money(c.tds)]);
}
export function settleBill(s      ,p        ,b     ,action       ,c        ,submission                                                             ){
  ensure(canRead(s,p)&&p.bills?.includes(b),'Access denied.');
  const finance=s.role==='Finance';
  if(action==='approve'&&finance) return approve(p,b,s.today);
  if(action==='release'&&s.role==='Owner'&&b.dependency&&!b.gate){
    b.gate=s.today;
    event(p,b,s.today,'Owner confirmed contract gate');
    return initFinance(s,p);
  }
  ensure(c&&b.issued&&b.credits.includes(c)&&!c.verified,'Choose an outstanding transaction.');
  if(action==='submit'&&s.role==='Client'){
    ensure(!c.submitted&&submission&&submission.ref===c.ref&&submission.file===receiptPdf(c)&&submission.date===c.date&&
      submission.cash===c.cash&&submission.tds===c.tds,'Use the matching synthetic receipt, reference, date and amounts.');
    ensure(!s.projects.some(x=>x.bills?.some(i=>i.credits.some(v=>v.submitted&&v.ref===c.ref))),'Reference already submitted.');
    c.submitted=s.today;
    c.receipt='Validated synthetic receipt '+c.ref;
    return event(p,b,s.today,'Client submitted '+c.ref);
  }
  ensure(action==='verify'&&finance&&c.submitted&&c.receipt&&c.cash+c.tds<=balance(b).outstanding,'Independent statement match required.');
  c.verified=s.today;
  event(p,b,s.today,'Finance matched simulated bank credit '+c.ref);
}
export function financeAnswer(s      ,p        ){
  if(!canRead(s,p))return 'Finance access restricted.';
  const bills=p.bills||[];
  const due=sum(bills,b=>balance(b).outstanding);
  const eligible=bills.filter(b=>b.draft&&!b.issued);
  return p.name+' · '+money(due)+' outstanding'+(s.role==='Client'?'':
    ' · '+money(retainer(p,s.today))+' confirmed monthly retainer · '+eligible.length+' eligible drafts '+
    eligible.map(b=>b.phase+' '+b.cycle).join(', ')+' · '+bills.filter(b=>b.dependency&&!b.gate&&b.billOn<=s.today).length+' blocked');
}


//# sourceURL=src\core\showFinance.ts