import test from 'node:test';
import assert from 'node:assert/strict';
import {homepage,registrationResearch} from '../server/registrationResearch.ts';

const origin='https://sutram.example';
const request=(body:any,headers:Record<string,string>={})=>new Request(origin+'/api/registration/research',{
  method:'POST',headers:{origin,'content-type':'application/json','x-sutram-registration':'1',...headers},body:JSON.stringify(body)
});
const page={url:'https://example.com/',html:'<meta property="og:site_name" content="Sample Studio"><title>Sample Studio</title><p>We are a digital marketing agency headquartered in Mumbai, India. We offer SEO and branding.</p><script>private content</script><p>Copyright 2026 Sample Studio LLC</p>'};

test('registration suggests editable public facts with sources and no contact or credential fields populated',async()=>{
 const handle=registrationResearch(async()=>page);
 const res=await handle(request({url:'example.com'}),'one');
 assert.equal(res.status,200);
 const {research:r}=await res.json();
 assert.equal(r.brandName.value,'Sample Studio');
 assert.equal(r.legalName.value,'Sample Studio LLC');
 assert.match(r.country.sourceQuote,/India/);
 assert.deepEqual(r.services.value,['SEO','branding']);
 assert.equal(r.sourceUrl,page.url);
 assert.equal(r.officialEmail.value,null);
 assert.doesNotMatch(JSON.stringify(r),/private content|apiKey|administratorEmail/);
});
test('registration refuses private, non-homepage and cross-site inputs before making requests',async()=>{
 for(const input of ['localhost','http://127.0.0.1','https://[::1]','file:///home','https://example.com:8080/','https://example.com/path','https://example.com/?key=1','https://user@example.com','https://studio.supabase.co','https://metadata.google.internal'])
   assert.throws(()=>homepage(input));
 assert.throws(()=>homepage('https://different.com/','example.com'));
 assert.throws(()=>homepage('http://example.com/','example.com'));
 assert.equal(homepage('https://www.example.com/','example.com').hostname,'www.example.com');
 let count=0;const handler=registrationResearch(async()=>{count++;return page});
 assert.equal((await handler(request({url:page.url,agencyId:'private'}),'a')).status,400);
 assert.equal((await handler(request({url:page.url},{origin:'https://another.example'}),'a')).status,403);
 assert.equal((await handler(request({url:page.url},{authorization:'Bearer fake'}),'a')).status,403);
 assert.equal((await handler(request({url:'a'.repeat(2000)}),'a')).status,413);
 assert.equal(count,0);
});
test('registration quotas bound per-IP, destination, aggregate and concurrent research',async()=>{
 let now=1,count=0;
 const handler=registrationResearch(async url=>{count++;return {...page,url:url.href}},()=>now);
 const run=async(ip:string,url=page.url)=>(await handler(request({url}),ip)).status;
 for(let i=0;i<12;i++){
   if(i%3===0)now+=61000;
   assert.equal(await run('one'),200);
   if(i%3===2)assert.equal(await run('one'),429);
 }
 now+=61000;
 assert.equal(await run('one'),429);
 for(let i=0;i<3;i++)assert.equal(await run('two'),200);
 assert.equal(await run('three'),429);
 for(let i=0;i<84;i++)assert.equal(await run('visitor'+i,'https://site'+i+'.com/'),200);
 assert.equal(await run('last','https://other.com/'),429);
 assert.equal(count,99);
 now+=86400001;
 assert.equal(await run('one'),200);
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve});
 const slow=registrationResearch(async()=>{await gate;return page});
 const pending=['x','y'].map(ip=>slow(request({url:page.url}),ip));
 assert.equal((await slow(request({url:page.url}),'z')).status,429);
 release();await Promise.all(pending);
});
test('registration never relays upstream errors or raw pages',async()=>{
 const handler=registrationResearch(async()=>{throw Error('sensitive details')});
 const result=await handler(request({url:page.url}),'one');
 assert.equal(result.status,422);
 assert.doesNotMatch(await result.text(),/sensitive details/);
});
