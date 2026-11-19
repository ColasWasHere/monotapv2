interface GmailEnv { GMAIL_CLIENT_ID?: string; GMAIL_CLIENT_SECRET?: string; GMAIL_REFRESH_TOKEN?: string; GMAIL_SENDER?: string }
export function emailConfigured(env: GmailEnv) {
  return Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN && env.GMAIL_SENDER === 'daviecrobar@gmail.com');
}
export async function sendVerificationEmail(env: GmailEnv, email: string, code: string) {
  if (!emailConfigured(env)) throw new Error('Email is not configured.');
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:env.GMAIL_CLIENT_ID!,client_secret:env.GMAIL_CLIENT_SECRET!,refresh_token:env.GMAIL_REFRESH_TOKEN!,grant_type:'refresh_token'}),
    signal:AbortSignal.timeout(15_000),
  });
  const token = await tokenResponse.json() as {access_token?:string};
  if (!tokenResponse.ok || !token.access_token) throw new Error('Email authorization failed.');
  const message = [`From: Monotap <${env.GMAIL_SENDER}>`,`To: ${email}`,'Subject: Your Monotap verification code','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','','Your Monotap verification code is:',code,'','This code expires in 10 minutes. Never share it with anyone.','If you did not request this code, ignore this email.'].join('\r\n');
  const bytes = new TextEncoder().encode(message);
  const raw = btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const sent = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method:'POST',headers:{Authorization:`Bearer ${token.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({raw}),signal:AbortSignal.timeout(15_000),
  });
  if (!sent.ok) throw new Error('Email delivery failed.');
}
