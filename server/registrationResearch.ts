import {isIP} from 'node:net';
import {fetchPublicResource,parsePage,validateResearchUrl} from './websiteResearch.ts';
import type {WebsiteResearch,ResearchField} from '../src/core/research.ts';

// No account client, model, session, URL parameters, or arbitrary resource fetches.
export function homepage(input:unknown, initialHost?:string){
  if(typeof input!=='string'||input.length>500||/[\s\\@?#]/.test(input.trim()))throw Error();
  const raw=input.trim();
  const url=validateResearchUrl(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
  const host=url.hostname;
  if(url.port||url.pathname!=='/'||isIP(host)||host.length>253||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)||
    /(^|\.)(localhost|localdomain|lan|home|arpa|onion|corp|intranet|supabase\.co|supabase\.com|googleapis\.com|metadata\.google\.internal)$/.test(host))throw Error();
  if(initialHost&&(url.protocol!=='https:'||host.replace(/^www\./,'')!==initialHost.replace(/^www\./,'')))throw Error();
  url.protocol='https:';
  return url;
}

export async function readHomepage(url:URL){
  const result=await fetchPublicResource(url,512000,{
    signal:AbortSignal.timeout(10000),
    check:next=>{homepage(next.href,url.hostname);}
  });
  if(!['text/html','application/xhtml+xml'].includes(result.contentType))throw Error();
  return {url:result.url,html:result.body.toString('utf8')};
}

export function suggestions(html:string,sourceUrl:string):WebsiteResearch{
  // Bound metadata tags before parsing. Never fetch images, follow links, or execute scripts.
  // Consume unterminated blocks up to EOF instead of rescanning them for each opening tag.
  const clean=html.replace(/<!--[\s\S]*?(?:-->|$)/g,' ')
    .replace(/<(script|style|template|noscript)\b[^<>]{0,1500}>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ');
  const tags=(clean.match(/<meta\b[^<>]{1,1000}>/gi)||[]).slice(0,40);
  const title=clean.match(/<title\b[^>]{0,200}>[^<]{1,300}<\/title>/i)?.[0]||'';
  const page=parsePage([title,...tags].join(' '),sourceUrl);
  const visible=clean.replace(/<[^<>]{0,1500}>/g,' ').replace(/\s+/g,' ').slice(0,40000);
  const text=[page.title,page.description,visible].join(' ');
  const missing={value:null,sourceQuote:'',confidence:'missing'} as const;
  function field(value?:string,quote=value):ResearchField{
    return value?.trim()?{value:value.trim().slice(0,150),sourceQuote:(quote||'').slice(0,240),confidence:'medium'}:missing;
  }
  const name=page.siteName||page.title.split(/\s+[|–—-]\s+/)[0];
  const legal=visible.match(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*)?([A-Z][\w &.,'-]{1,90}?\b(?:Private Limited|Pvt\.? Ltd|LLP|LLC|Limited|Inc|Ltd))\b/i);
  const industry=text.match(/\b(?:digital marketing|advertising|public relations|web design|content marketing|creative|branding) agency\b/i)?.[0];
  const country=text.match(/\b(?:India|United Kingdom|United States|Australia|Singapore|Canada|United Arab Emirates|New Zealand)\b/i)?.[0];
  const services=[...new Set((text.match(/\b(?:SEO|search engine optimization|generative engine optimization|answer engine optimization|Reddit marketing|content marketing|social media marketing|web design|paid media|PPC|branding)\b/gi)||[]).map(s=>s.toLowerCase()==='seo'?'SEO':s))].slice(0,10);
  if(!name&&!legal&&!industry&&!services.length)throw Error();
  return {sourceUrl,fetchedAt:new Date().toISOString(),brandName:field(name,page.siteName||page.title),
    legalName:field(legal?.[1],legal?.[0]),industry:field(industry),country:field(country),
    services:services.length?{value:services,sourceQuote:services.join(' • '),confidence:'medium'}:missing,
    description:missing,businessModel:missing,administratorName:missing,officialEmail:missing,
    city:missing,state:missing,phone:missing,logoUrl:missing,competitors:missing};
}

export function registrationResearch(read=readHomepage,clock=Date.now){
  const visitors=new Map<string,number[]>(),destinations=new Map<string,number[]>();
  let daily:number[]=[],active=0;
  return async(req:Request,ip:string)=>{
    const reply=(status:number,body:object)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
    if(req.method!=='POST')return reply(405,{error:'Use POST.'});
    const origin=new URL(req.url).origin;
    if(!ip||req.headers.get('origin')!==origin||req.headers.has('authorization')||
       req.headers.get('x-sutram-registration')!=='1'||req.headers.get('content-type')?.split(';')[0]!=='application/json')
      return reply(403,{error:'Open the registration page to research a website.'});
    const now=clock(),recent=(hits:number[]=[])=>hits.filter(t=>t>now-86400000);
    const limited=()=>reply(429,{error:'Research limit reached. Try again later.'});
    daily=recent(daily);
    const hits=recent(visitors.get(ip));
    if(active>=2||daily.length>=100||hits.length>=12||hits.filter(t=>t>now-60000).length>=3)return limited();
    for(const map of [visitors,destinations])for(const [key,times] of map)if(!recent(times).length)map.delete(key);
    daily.push(now);visitors.set(ip,[...hits,now]);
    active++;
    try{
      const reader=req.body?.getReader();
      if(!reader||Number(req.headers.get('content-length'))>1024)return reply(413,{error:'Submit one website.'});
      const timeout=AbortSignal.timeout(5000);
      const cancel=()=>{void reader.cancel().catch(()=>{});};
      timeout.addEventListener('abort',cancel,{once:true});
      let raw='',bytes=0;
      const decoder=new TextDecoder();
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        bytes+=value.length;
        if(bytes>1024){void reader.cancel().catch(()=>{});return reply(413,{error:'Submit one website.'});}
        raw+=decoder.decode(value,{stream:true});
      }
      timeout.removeEventListener('abort',cancel);
      if(timeout.aborted)throw Error();
      const body=JSON.parse(raw+decoder.decode());
      if(!body||Object.keys(body).length!==1)throw Error();
      const url=homepage(body.url);
      if(url.hostname===new URL(origin).hostname)throw Error();
      const key=url.hostname.replace(/^www\./,'');
      const requests=recent(destinations.get(key));
      if(requests.length>=15)return limited();
      destinations.set(key,[...requests,now]);
      try{
        const page=await read(url);
        return reply(200,{research:suggestions(page.html,homepage(page.url,url.hostname).href)});
      }catch{return reply(422,{error:'We could not read the public homepage. Check the address or try another website.'});}
    }catch{return reply(400,{error:'Enter a public homepage such as https://youragency.com without a path or query.'});}
    finally{active--;}
  };
}

export const handleRegistrationResearch=registrationResearch();
