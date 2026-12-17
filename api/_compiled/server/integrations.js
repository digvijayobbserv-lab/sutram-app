                                    
                           
                            
                            
 

export function getIntegrationStatus(envMap                                    )                    {
  const teamsUrl = String(envMap.TEAMS_WEBHOOK_URL || '').trim();
  const resendKey = String(envMap.RESEND_API_KEY || '').trim();
  const googleId = String(envMap.GOOGLE_CLIENT_ID || '').trim();
  const googleSecret = String(envMap.GOOGLE_CLIENT_SECRET || '').trim();
  return {
    teamsConfigured: /^https:\/\/.+/i.test(teamsUrl),
    resendConfigured: resendKey.length > 0,
    googleConfigured: googleId.length > 0 && googleSecret.length > 0,
  };
}

export async function sendTeamsWebhook(opts   
                     
                 
                
                         
 )                                        {
  const url = String(opts.webhookUrl || '').trim();
  if (!/^https:\/\/.+/i.test(url)) {
    throw new Error('TEAMS_WEBHOOK_URL must be a valid https:// webhook URL.');
  }
  const doFetch = opts.fetcher || fetch;
  const payload = {
    '@type': 'MessageCard',
    '@context': 'https://schema.org/extensions',
    themeColor: 'E60000',
    summary: opts.title || 'Sutram Agency OS Alert',
    title: opts.title || 'Sutram Integration Connected',
    text: opts.text || 'Microsoft Teams webhook is active and connected to Sutram Agency OS.',
  };
  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Teams webhook failed (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
  }
  return { ok: true, status: res.status };
}

export async function sendResendEmail(opts   
                 
             
                
                   
                
                         
 )                                                {
  const apiKey = String(opts.apiKey || '').trim();
  if (!apiKey) throw new Error('RESEND_API_KEY is not configured.');
  const to = String(opts.to || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error('Provide a valid recipient email address.');
  }
  const doFetch = opts.fetcher || fetch;
  const res = await doFetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: String(opts.from || 'Sutram Agency OS <onboarding@resend.dev>').trim(),
      to: [to],
      subject: opts.subject || 'Sutram Agency OS — Resend Integration Verified',
      html:
        opts.html ||
        '<p><strong>Sutram Agency OS</strong> email delivery via <strong>Resend</strong> is active and verified.</p>',
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = (await res.json().catch(() => ({})))                                                     ;
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend API failed (${res.status})`);
  }
  return { ok: true, id: String(data.id || 'sent'), to };
}

export function buildGoogleOAuthUrl(opts   
                   
                      
                 
 )         {
  const clientId = String(opts.clientId || '').trim();
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID is not configured.');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: opts.redirectUri,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
    ].join(' '),
  });
  if (opts.state) params.set('state', opts.state);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleOAuthCode(opts   
                   
                       
               
                      
                         
 )                                                                               {
  if (!opts.clientId || !opts.clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required.');
  }
  if (!opts.code) throw new Error('Missing Google OAuth authorization code.');
  const doFetch = opts.fetcher || fetch;
  const body = new URLSearchParams({
    code: opts.code,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    redirect_uri: opts.redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await doFetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });
  const data = (await res.json().catch(() => ({})))     
                          
                   
                        
                               
                   
   ;
  if (!res.ok) {
    throw new Error(data.error_description || data.error || `Google OAuth token exchange failed (${res.status})`);
  }
  return {
    ok: true,
    scope: String(data.scope || ''),
    tokenType: String(data.token_type || 'Bearer'),
    accessToken: String(data.access_token || ''),
  };
}


//# sourceURL=server\integrations.ts