// Supabase still issues and rotates all sessions. Only the refresh token lives in the persistent cookie.
export async function remember(req        ,base       ,anon       ,send             ){
  const fail=(status       )=>Response.json({error:'Session unavailable.'},{status,headers:{'Cache-Control':'no-store'}});
  if(req.method!=='POST'||req.headers.get('x-sutram-session')!=='1'||req.headers.get('sec-fetch-site')!=='same-origin')return fail(403);
  const origin=req.headers.get('origin');
  if(!origin)return fail(403);
  const url=new URL(origin);
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.host!==(req.headers.get('host')||new URL(req.url).host)||(!loopback&&url.protocol!=='https:'))return fail(403);
  const name='sutram_refresh_'+(url.port||'https');
  const reply=(status       ,body       ,token='')=>Response.json(body,{status,headers:{
    'Cache-Control':'no-store',
    'Set-Cookie':name+'='+encodeURIComponent(token)+'; Max-Age='+(token?604800:0)+'; Path=/api/accounts/remember; HttpOnly; SameSite=Strict'+(url.protocol==='https:'?'; Secure':'')
  }});
  const action=new URL(req.url).searchParams.get('action');
  if(action==='clear')return reply(200,{ok:true});
  const current=req.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(name+'='));
  const refresh=action==='start'?req.headers.get('x-session-refresh'):action==='renew'&&current?decodeURIComponent(current.slice(name.length+1)):null;
  if(!refresh||refresh.length>2048)return fail(401);
  const res=await send(base+'/auth/v1/token?grant_type=refresh_token',{method:'POST',redirect:'error',cache:'no-store',
    headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:refresh})});
  if(!res.ok)return res.status<500?reply(401,{error:'Session expired.'}):fail(503);
  const data=await res.json();
  if(!data.user?.id||!data.access_token||!data.refresh_token)return fail(503);
  return reply(200,{access_token:data.access_token,expires_in:data.expires_in,expires_at:data.expires_at,user:{id:data.user.id,email:data.user.email}},data.refresh_token);
}


//# sourceURL=server\remember.ts