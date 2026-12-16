import {load} from 'cheerio/slim';
import robotsParser from 'robots-parser';
import {parse} from 'tldts';
import {businessWebsite,domainKey,WebsiteError} from '../src/core/businessWebsite.js';
import {fetchPublicResource} from './websiteResearch.js';

export function homepage(input        ,initialHost        ){
  const url=businessWebsite(input);
  const parsed=parse(url.hostname,{allowPrivateDomains:true});
  if(!parsed.domain||!(parsed.isIcann||parsed.isPrivate)||parsed.isIp||
    (initialHost&&(!String(input).startsWith('https://')||domainKey(url.hostname)!==domainKey(initialHost))))
    throw new WebsiteError('Use a registered public business domain.');
  return url;
}
export function safeDestination(url    ,root    ){
  if(domainKey(url.hostname)!==domainKey(root.hostname)||url.protocol!=='https:'||url.username||url.password||
     url.port||url.search||url.pathname.length>220||!/^\/[a-z0-9_./~-]*$/i.test(url.pathname)||
     /(?:^|\/)(?:admin|login|api|auth|account|dashboard|logout|checkout|wp-admin|wp-json|private|\.well-known)(?:\/|$)/i.test(url.pathname))
     throw new WebsiteError('The site redirects outside its public domain or to an unsupported location.');
}
const tidy=(s       )=>s.replace(/\s+/g,' ').trim();
const agent='Sutram-Website-Research';
export function extractPage(html       ,url       ){
  const $=load(html);
  const title=tidy($('title').first().text()).slice(0,240);
  const meta=(name       )=>tidy($('meta[property="'+name+'"],meta[name="'+name+'"]').first().attr('content')||'').slice(0,420);
  const orgs      =[];
  const collect=(obj    ,depth=0)=>{
    if(depth>4||!obj||orgs.length>8)return;
    if(Array.isArray(obj)){obj.slice(0,25).forEach(x=>collect(x,depth+1));return;}
    if(typeof obj!=='object')return;
    if(/^(Organization|Corporation|LocalBusiness|ProfessionalService|EducationalOrganization|Store|SoftwareCompany|MedicalOrganization|Restaurant)$/i.test(String(obj['@type']))){
      try{if(!obj.url||domainKey(new URL(obj.url,url).hostname)===domainKey(new URL(url).hostname))orgs.push(obj);}catch{}
    }
    collect(obj['@graph'],depth+1);collect(obj.publisher,depth+1);
  };
  $('script[type="application/ld+json"]').slice(0,10).each((_,el)=>{
    const raw=$(el).text();if(raw.length<80000)try{collect(JSON.parse(raw))}catch{}
  });
  $('script,style,svg,iframe,template,noscript,[hidden],[aria-hidden=true],input,textarea').remove();
  const links=$('a[href]').slice(0,1200).toArray().map(el=>({href:$(el).attr('href') ,label:tidy($(el).text()).slice(0,90)}));
  const logo=orgs[0]?.logo;
  const logoUrl=(typeof logo==='string'?logo:logo?.url)||$('header img[alt*="logo" i],img[class*="logo"]').first().attr('src');
  $('nav,header,form').remove();
  const lines=$('h1,h2,h3,h4,p,li,summary,address,small,footer').slice(0,1000).toArray().map(el=>tidy($(el).text())).filter(x=>x&&x.length<850);
  const text=tidy($('body').text()||$.root().text()).slice(0,100000);
  return {url,title,description:meta('description')||meta('og:description'),name:meta('og:site_name')||meta('application-name'),
    heading:tidy($('h1').first().text()),links,lines,text,orgs,logoUrl,at:new Date().toISOString()};
}
                                                    
export function checkBusiness(p         ){
  const intro=[p.title,p.heading,p.description,p.text.slice(0,750)].join(' ');
  if(/domain (?:name )?(?:is |has )?(?:for sale|expired|parked)|buy this domain|domain parking|this domain (?:may be|is) for sale|renew this domain|website has expired|sedo domain|parked free|domain is registered at/i.test(intro))
    throw new WebsiteError('This domain appears parked, expired or for sale. Enter an active company website.');
  if(/access denied|just a moment|checking your browser|verify you are human|captcha challenge|enable javascript to (?:run|continue)/i.test(intro))return false;
  if(/index of \/|default web site page|^example domain\b|welcome to nginx|apache2 .*default page|under construction|site coming soon/i.test(intro)||
    !p.title&&!p.name&&!p.heading||p.text.length<65||
    !(p.orgs.length||/\b(?:agency|services?|solutions?|our team|products?|about us|contact|software|clients?|customers?|company|shop|business|industries|platform|store|book now|patients|enterprise|pricing|manufactur\w+)\b/i.test(intro+' '+p.text.slice(0,7000))))
    throw new WebsiteError('We could not identify an active business homepage. Check your official domain.');
  return true;
}
const categories=[/about|our-company|who-we-are/,/contact|locations/,/faq|frequently-asked/,/privacy/,/terms|legal/,/industries|sectors/,/services\/?$|solutions\/?$/,/seo|marketing|service|solutions|products/,/portfolio|case-stud/,/company|our-story|our-team/];
export const issue=(e    )=>{
 if(e instanceof WebsiteError||e?.name==='ResearchError')return e.message;
 if(/certificate|cert_|tls|ssl|self.signed/i.test(e.code+' '+e.message))return 'The HTTPS certificate could not be verified.';
 if(/resolve|address/.test(e.message))return 'The domain did not resolve to a safe public address.';
 if(/redirect/.test(e.message))return 'Too many redirects. Check the final website address.';
 if(e.httpStatus)return 'The website returned HTTP '+e.httpStatus+'. Check your domain or retry later.';
 return 'The website could not be reached securely. Check the address or retry later.';
};
// Cache only a temporary refusal. Never reuse an old permission to crawl.
const robotsCooldown=new Map               ();
const timedOut=(e    )=>e.status===504||e.name==='TimeoutError'||/did not respond within/.test(e.message);
export async function crawl(site    ,progress=(stage       )=>{},manual=false,fetcher=fetchPublicResource){
 const signal=AbortSignal.timeout(manual?24000:56000);
 const limited         =[],pages           =[];
 let requests=0,bytes=0,reserved=0,blocked=false;
 const policies=new Map                                        ();
 const policy=(url    )=>policies.get(url.origin);
 async function get(target    ,kind                             ){
   const seen=new Set        ();
   const max=Math.min(kind==='html'?3000000:kind==='logo'?95000:250000,8000000-bytes-reserved);
   if(max<=0||blocked)throw new WebsiteError('Research budget reached.');
   const deadline=AbortSignal.any([signal,AbortSignal.timeout(12500)]);
   const check=(next    )=>{
    safeDestination(next,site);
    if(++requests>18||seen.has(next.href))throw new WebsiteError('Repeated redirect or website request limit reached.');
    seen.add(next.href);
    if(kind==='robots'){
      if(next.pathname!=='/robots.txt')throw new WebsiteError('Unexpected robots redirect.');
    }else if(!policy(next)||policy(next) .getCrawlDelay(agent)||policy(next) .isAllowed(next.href,agent)===false)throw new WebsiteError('Crawling is restricted for this page.');
   };
   reserved+=max;
   try{
    const r=await fetcher(target,max,{check,signal:deadline});
    bytes+=r.body.length;
    if(kind==='html'&&!['text/html','application/xhtml+xml'].includes(r.contentType))throw new WebsiteError('The address does not return an HTML website.');
    return r;
   }catch(e    ){if(e.httpStatus===429)blocked=true;throw e;}
   finally{reserved-=max;}
 }
 async function robotsFor(url    ){
   const target=new URL('/robots.txt',url);
   try{
     if(fetcher===fetchPublicResource&&(robotsCooldown.get(url.origin)||0)>Date.now())
       throw new WebsiteError('The last robots.txt check timed out. Wait one minute before retrying.');
     const r=await get(target,'robots').catch(async error=>{
       if(!timedOut(error)||signal.aborted||blocked||url.origin!==site.origin)throw error;
       return get(target,'robots');
     });
     if(r.contentType==='text/html')throw new WebsiteError('Unable to confirm crawling rules.');
     const rules=robotsParser(r.url,r.body.toString().trim());
     policies.set(new URL(r.url).origin,rules);policies.set(url.origin,rules);
   }catch(e    ){
     if(timedOut(e)){
       if(fetcher===fetchPublicResource){
         if(robotsCooldown.size>=256)robotsCooldown.delete(robotsCooldown.keys().next().value );
         robotsCooldown.set(url.origin,Date.now()+60000);
       }
       throw new WebsiteError('The website did not return its crawl rules (robots.txt) in time. Wait one minute and retry. No pages were read.');
     }
     if(![404,410].includes(e.httpStatus))throw e;
     policies.set(url.origin,robotsParser(target.href,''));
   }
 }
 const restricted=()=>({pages,limited:['Automated access restricted. The Product Owner must review this domain.'],restricted:true,logoDataUrl:''});
 try{
   await robotsFor(site);
   if(policy(site) .isAllowed(site.href,agent)===false||policy(site) .getCrawlDelay(agent))return restricted();
   const alternate=new URL(site);alternate.hostname=site.hostname.startsWith('www.')?domainKey(site.hostname):'www.'+site.hostname;
   if(!policy(alternate))try{await robotsFor(alternate)}catch{}
   const first=await get(site,'html');
   const home=extractPage(first.body.toString(),first.url);
   if(!checkBusiness(home))return restricted();
   pages.push(home);
 }catch(e    ){if([401,403,429].includes(e.httpStatus))return restricted();throw new WebsiteError(issue(e));}
 if(manual)return {pages,limited,restricted:false,logoDataUrl:''};
 progress(1);
 const home=pages[0];
 const candidates=new Map               ();
 const add=(href       )=>{
   try{
     const u=new URL(href,home.url);u.hash='';safeDestination(u,site);
     if(!policy(u)||policy(u) .isAllowed(u.href,agent)===false||policy(u) .getCrawlDelay(agent)||u.href===home.url)return;
     const group=categories.findIndex(re=>re.test(u.pathname.toLowerCase()));
     if(group>=0&&!/\/blog-|\/tag-|\/news-|\/recall-|\/actionworks\//i.test(u.pathname)&&!/\.(?:pdf|jpg|png|xml|zip)$|\/(?:blog|tag|author|news)\//i.test(u.pathname))candidates.set(u.href,group);
   }catch{}
 };
 home.links.forEach(l=>add(l.href));
 try{
   const sitemap=policy(new URL(home.url)) .getSitemaps()[0]||'/sitemap.xml';
   let xml=await get(new URL(sitemap,home.url),'xml');
   const locs=(body       )=>load(body.toString(),{xmlMode:true})('loc').slice(0,400).toArray().map(el=>(el.children[0]       )?.data).filter(Boolean);
   const child=locs(xml.body).find(x=>/page[-_]sitemap.*xml/i.test(x));
   if(child)xml=await get(new URL(child,home.url),'xml');
   locs(xml.body).forEach(add);
 }catch{limited.push('Sitemap unavailable or outside crawl policy.');}
 const ordered=[...candidates].sort(([a,i],[b,j])=>i-j||a.length-b.length);
 const groups=new Set        ();
 const priority=[0,1,2,7,6,3,4,5,8,9];
 const first=ordered.filter(([,i])=>!groups.has(i)&&groups.add(i)).sort((a,b)=>priority.indexOf(a[1])-priority.indexOf(b[1]));
 const queue=[...new Set([...first,...ordered].map(([u])=>u))].slice(0,10);
 progress(2);
 async function worker(){
   while(queue.length&&!signal.aborted&&!blocked&&bytes<3700000&&requests<17){
     const url=queue.shift() ;
     try{
       const r=await get(new URL(url),'html');
       if(!pages.some(p=>p.url===r.url))pages.push(extractPage(r.body.toString(),r.url));
     }catch{limited.push('Page unavailable: '+new URL(url).pathname);}
   }
 }
 await Promise.all([worker(),worker()]);
 if(queue.length||signal.aborted||blocked)limited.push('Partial results. The crawl stopped at the access, time or request limit.');
 let logoDataUrl='';
 if(home.logoUrl&&!signal.aborted)try{
   const r=await get(new URL(home.logoUrl,home.url),'logo');
   if((r.contentType==='image/png'&&r.body.subarray(0,8).toString('hex')==='89504e470d0a1a0a')||
      (r.contentType==='image/jpeg'&&r.body[0]===255&&r.body[1]===216))
       logoDataUrl='data:'+r.contentType+';base64,'+r.body.toString('base64');
 }catch{}
 return {pages,limited,restricted:false,logoDataUrl};
}


//# sourceURL=server\businessCrawl.ts