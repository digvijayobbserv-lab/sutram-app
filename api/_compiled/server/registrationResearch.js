import {homepage,crawl,extractPage,issue} from './businessCrawl.js';
import {assemble,enrich,legacy} from './businessProfile.js';
import {domainKey,WebsiteError} from '../src/core/businessWebsite.js';
                                                             
export {homepage};

export function suggestions(html       ,url       ){
  return legacy(assemble([extractPage(html,url)]),url);
}
const cache=new Map                                                  ();
function cached(site    ){
  const entry=cache.get(site.hostname);
  return entry&&entry.expires>Date.now()?entry.research:undefined;
}
export async function businessResearch(site    ,progress=(n       )=>{},manual=false){
  progress(0);
  const hit=!manual&&cached(site);
  if(hit)return hit;
  const result=await crawl(site,progress,manual);
  progress(3);
  const profile=assemble(manual?[]:result.pages,result.limited,result.logoDataUrl);
  profile.manual=manual||result.restricted;
  progress(4);
  if(!profile.manual)await enrich(profile,result.pages);
  progress(5);
  const research=legacy(profile,site.href);
  if(!profile.manual){
    if(cache.size>=32)cache.delete(cache.keys().next().value );
    cache.set(site.hostname,{expires:Date.now()+900000,research});
  }
  return research;
}
let checking=0;
let checks                          =[];
export async function validateForRegistration(site    ,manual        ){
  const now=Date.now(),host=domainKey(site.hostname);
  checks=checks.filter(c=>now-c.at<3600000);
  if(checks.length>=100||checks.filter(c=>c.host===host).length>=12)throw new WebsiteError('Website check limit reached. Retry later.');
  if(checking>=2)throw new WebsiteError('Website checks are busy. Please retry shortly.');
  checks.push({host,at:now});checking++;
  try{
    const prior=manual?undefined:cached(site)?.business;
    const {pages,restricted,limited}=await crawl(site,undefined,manual||!!prior);
    const profile=(!restricted&&prior)||assemble(pages,limited);
    const {logoDataUrl,...business}=profile;
    return {manualReviewRequired:restricted,business};
  }finally{checking--}
}

export function registrationResearch(read                                               ,clock=Date.now){
  const visitors=new Map                 (),destinations=new Map                 ();
  let daily         =[],active=0;
  return async(req        ,ip       )=>{
    const reply=(status       ,body       )=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
    if(req.method!=='POST')return reply(405,{error:'Use POST.'});
    const origin=new URL(req.url).origin;
    if(!ip||req.headers.get('origin')!==origin||req.headers.has('authorization')||
       req.headers.get('x-sutram-registration')!=='1'||req.headers.get('content-type')?.split(';')[0]!=='application/json')
      return reply(403,{error:'Open the registration page to research a website.'});
    const now=clock(),recent=(hits         =[])=>hits.filter(t=>t>now-86400000);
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
      if(!body||Object.keys(body).some(k=>k!=='url'&&k!=='manual')||('manual' in body&&typeof body.manual!=='boolean'))throw Error();
      const url=homepage(body.url);
      if(url.hostname===new URL(origin).hostname)throw Error();
      const key=url.hostname.replace(/^www\./,'');
      const requests=recent(destinations.get(key));
      if(requests.length>=15)return limited();
      destinations.set(key,[...requests,now]);
      const run=async(progress                  )=>{
        if(!read)return businessResearch(url,progress,body.manual===true);
        const page=await read(url);
        return suggestions(page.html,homepage(page.url,url.hostname).href);
      };
      if(req.headers.get('accept')==='application/x-ndjson'){
        active++;
        const stream=new ReadableStream({
          async start(controller){
            const send=(obj       )=>{if(controller.desiredSize!==null)controller.enqueue(new TextEncoder().encode(JSON.stringify(obj)+'\n'));};
            try{send({research:await run(stage=>send({stage}))});}
            catch(e){send({error:issue(e)});}
            finally{active--;if(controller.desiredSize!==null)controller.close();}
          }
        });
        return new Response(stream,{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'}});
      }
      try{return reply(200,{research:await run()});}
      catch(e){return reply(422,{error:issue(e)});}
    }catch(e){return reply(400,{error:e instanceof WebsiteError?e.message:'Enter one public company homepage.'});}
    finally{active--;}
  };
}

export const handleRegistrationResearch=registrationResearch();


//# sourceURL=server\registrationResearch.ts