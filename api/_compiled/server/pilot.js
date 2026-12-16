import { analyzeContractText, reviewItems } from '../src/core/contractIntel.js';
import { services } from '../src/core/pilot.js';

import {businessResearch} from './registrationResearch.js';
import {WebsiteError} from '../src/core/businessWebsite.js';
import {homepage} from './businessCrawl.js';
import { getLlm } from './aiProvider.js';

const clauses={
  entity:/legal|client|between/i,dates:/commenc|effective|expir|term|start date|end date/i,
  scope:/monthly|thread|comment|article|deliverable|seo|geo|aeo|reddit/i,
  metrics:/kpi|target/i,fees:/retainer|fee|setup|set.up|inr|charge/i,
  taxes:/gst|tds/i,terms:/credit|payment|invoic|advance|milestone/i,
  responsibilities:/agency|client|approval|dependenc|responsib/i,contacts:/poc|contact|@/i
};
const commercialLabels                      ={
 'billing name':'Billing name','registered address':'Registered address','point of contact':'Point of contact',
 'client email':'Client email','billing email':'Billing email','client pan':'Client PAN','client gstin':'Client GSTIN',
 'agreement date':'Agreement date','contract duration':'Contract duration','setup fee':'Setup fee',
 'renewal':'Renewal','renewal terms':'Renewal','finance contact':'Finance contact','account manager':'Account manager'
};
export function inspectPages(pages         ) {
  const lines=pages.flatMap((page,i)=>page.split(/\r?\n/).map(line=>({page:i+1,line:line.trim().slice(0,400)})));
  const evidence=Object.fromEntries(Object.entries(clauses).map(([k,re])=>[k,lines.filter(x=>re.test(x.line)).slice(0,16)]));
  const extra                                              ={};
  for(const source of lines){
    const match=source.line.match(/^([a-z ]{3,32})\s*[:|]\s*(.+)$/i);
    if(!match)continue;
    const key=match[1].trim().toLowerCase().replace(/\s+/g,' ');
    if(!Object.hasOwn(commercialLabels,key))continue;
    const label=commercialLabels[key],id='term_'+label.toLowerCase().replaceAll(' ','_');
    const term=extra[id]??={label,values:[]};
    const value=match[2].trim();
    if(value&&!term.values.includes(value)&&term.values.length<8)term.values.push(value);
    const sources=evidence[label]??=[];
    if(sources.length<16)sources.push(source);
  }
  const dates=new Set(evidence.dates.filter(x=>/commenc|effective|start date/i.test(x.line)).map(x=>x.line.match(/\d[\d ./-]{5,}\d/)?.[0]).filter(Boolean));
  const fullText=pages.join('\n');
  const facts=analyzeContractText(fullText);
  const rates=[...new Set([
    ...[...fullText.matchAll(/\bTDS\b(?:\s+at)?\s*[:@-]?\s*(\d+(?:\.\d{1,2})?)\s*%/gi)].map(m=>Number(m[1])),
    ...[...fullText.matchAll(/\bTDS\b[\s\S]{0,160}?(?:@|at|rate(?:\s+of)?)\s*[:@-]?\s*(\d+(?:\.\d{1,2})?)\s*%/gi)].map(m=>Number(m[1])),
  ])];
  return {facts,tds:rates.length===1?rates[0]:null,tdsConflict:rates.length>1,review:reviewItems(facts),evidence,missing:Object.keys(evidence).filter(k=>!evidence[k].length),
    extra,conflict:dates.size>1,pages:pages.length};
}

export async function extract(bytes       ) {
  if(!bytes.length || bytes.length>26214400) throw Error('File size');
  let worker    , loading    ;
  const pages         =[];
  async function scan(image       ) {
    if(!worker) {
      const {createWorker}=await import('tesseract.js');
      const {default:eng}=await import('@tesseract.js-data/eng');
      worker=await createWorker('eng',1,{langPath:eng.langPath,cacheMethod:'none',gzip:true});
    }
    const text=(await worker.recognize(image)).data.text;
    if(!text.trim())throw Error('OCR empty');
    return text;
  }
  try {
    if(bytes.subarray(0,5).toString()!=='%PDF-') return inspectPages([await scan(bytes)]);
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    loading=getDocument({data:new Uint8Array(bytes),verbosity:0,isEvalSupported:false,maxImageSize:16000000});
    const pdf=await loading.promise;
    if(pdf.numPages>40) throw Error('Page limit');
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      let text=(await page.getTextContent()).items.map((v    )=>(v.str||'')+(v.hasEOL?'\n':' ')).join('');
      if(text.trim().length<45) {
        const {createCanvas}=await import('@napi-rs/canvas');
        const viewport=page.getViewport({scale:2});
        if(viewport.width*viewport.height>16000000) throw Error('Page size');
        const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
        await page.render({canvasContext:canvas.getContext('2d'),viewport}       ).promise;
        text=await scan(canvas.toBuffer('image/png'));
      }
      pages.push(text);
      page.cleanup();
    }
    return inspectPages(pages);
  } finally {await worker?.terminate(); await loading?.destroy();}
}

export async function research(url       ) {
  const r=await businessResearch(homepage(url));
  if(r.business?.manual||!r.business?.sources.length)throw new WebsiteError('This website restricts automated research. Check the official domain before retrying.');
  const {brandName:companyName,description:overview,services:productsServices,industry}=r;
  const socialLinks={value:r.business?.facts.social.values||[]};
  const text=r.business?.facts.customers.values.join(' ')||'';
  const category=industries.find(i=>new RegExp(i,'i').test(industry.value||''))||'Unclassified';
  return {source:r.sourceUrl,observed:r.fetchedAt,category,
    profile:{companyName,overview,productsServices,socialLinks,industry,business:r.business,
      suggestedIndustry:category,audience:/students?|learners?/i.test(text)?'Learners (unverified)':/businesses|enterprises/i.test(text)?'Organizations (unverified)':'Unavailable',
      competitors:'Unavailable without reviewed sources',sentiment:'Unavailable without reviewed sources'}};
}

const industries=['Education','Retail','Healthcare','Software','Publishing','Marketing','Finance','Travel','Unclassified'];
export async function recommend(names         ,env=process.env,category='Unclassified') {
  const industry=industries.find(x=>x===category)||'Unclassified';
  const selected=services.filter(s=>names.includes(s));
  const choices=['Audit public competitor pages','Review audience questions and sentiment','Map search intent and gaps',
    'Check community rules and disclosure','Check indexing and structured data','Evaluate citation accuracy'];
  const allowed=choices.filter((_,i)=>i<3 || (i===3?selected.includes(services[0]):selected.some(s=>s!==services[0])));
  try {
    const {client,provider}=await getLlm(env);
    if(client && provider==='gemini' && selected.length) {
      const {data}=await client.json     ('Prioritize three distinct research tasks. Return only their zero-based indices.',[],
        JSON.stringify({services:selected,industry,options:allowed}),{type:'object',properties:{order:{type:'array',items:{type:'integer'}}},required:['order']},{fast:true});
      if(Array.isArray(data.order)&&data.order.length===3&&new Set(data.order).size===3&&data.order.every((i       )=>Number.isInteger(i)&&allowed[i]))
        return {method:'Gemini recommendation',priorities:data.order.map((i       )=>allowed[i]),strategy:data.order.map((i       )=>allowed[i]).join('. ')};
      console.warn('[client-analysis] Gemini invalid priority indices');
    }
  } catch (e    ) {
    console.warn('[client-analysis] Gemini',Number.isInteger(e?.status)?e.status:'unavailable');
  }
  return {method:'Template fallback',strategy:allowed.join('. ')};
}


//# sourceURL=server\pilot.ts