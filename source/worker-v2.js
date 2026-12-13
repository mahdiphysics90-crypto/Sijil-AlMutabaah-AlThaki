// SmartSchool License Worker v2 - aligned with SmartSchool RSA-SHA256 verifier
// Cloudflare Worker secrets required:
// ADMIN_USERNAME, ADMIN_PASSWORD_HASH (saltBase64Url.hashBase64Url using PBKDF2-SHA256/310000),
// SESSION_HMAC_SECRET (32+ random bytes as text), RSA_PRIVATE_KEY (PKCS#8 PEM).
// Endpoints: POST /admin/login, POST /issue, GET /public-key
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};
const SESSION_SECONDS = 4 * 60 * 60;
const PBKDF2_ITERATIONS = 310000;
const enc = new TextEncoder();
function json(data, status=200) { return new Response(JSON.stringify(data), {status, headers}); }
function b64url(bytes) { let s=''; for (const b of new Uint8Array(bytes)) s+=String.fromCharCode(b); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,''); }
function fromB64url(s) { const b=s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4); const bin=atob(b); const out=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i); return out; }
function pemToArrayBuffer(pem) { const clean=String(pem).replace(/-----BEGIN PRIVATE KEY-----/g,'').replace(/-----END PRIVATE KEY-----/g,'').replace(/\s/g,''); const bin=atob(clean); const out=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i); return out.buffer; }
function canonicalize(obj) { const out={}; for(const k of Object.keys(obj).sort()) out[k]=obj[k]; return JSON.stringify(out); }
async function passwordMatches(password, stored) {
  const parts=String(stored||'').split('.'); if(parts.length!==2)return false;
  const salt=fromB64url(parts[0]), expected=fromB64url(parts[1]);
  const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const actual=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:PBKDF2_ITERATIONS},material,expected.length*8));
  if(actual.length!==expected.length)return false; let diff=0; for(let i=0;i<actual.length;i++)diff|=actual[i]^expected[i]; return diff===0;
}
async function hmacKey(secret) { return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']); }
async function issueSession(username,secret) {
  const now=Math.floor(Date.now()/1000);
  const head=b64url(enc.encode(JSON.stringify({alg:'HS256',typ:'JWT'})));
  const body=b64url(enc.encode(JSON.stringify({sub:username,iat:now,exp:now+SESSION_SECONDS,aud:'SmartSchoolLicenseManager'})));
  const input=head+'.'+body; const sig=await crypto.subtle.sign('HMAC',await hmacKey(secret),enc.encode(input)); return input+'.'+b64url(sig);
}
async function verifySession(token,secret) {
  try { const p=String(token).split('.'); if(p.length!==3)return false; const input=p[0]+'.'+p[1];
    if(!await crypto.subtle.verify('HMAC',await hmacKey(secret),fromB64url(p[2]),enc.encode(input)))return false;
    const payload=JSON.parse(new TextDecoder().decode(fromB64url(p[1])));
    return payload.aud==='SmartSchoolLicenseManager' && typeof payload.sub==='string' && payload.exp>Math.floor(Date.now()/1000);
  } catch { return false; }
}
async function signingKey(env) { return crypto.subtle.importKey('pkcs8',pemToArrayBuffer(env.RSA_PRIVATE_KEY),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']); }
async function signPayload(raw,env) { return b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',await signingKey(env),enc.encode(raw))); }
async function publicKeyPem(env) {
  const privateKey=await signingKey(env);
  // Re-import as extractable only to derive its matching public key; private material is never returned.
  const privateExtractable=await crypto.subtle.importKey('pkcs8',pemToArrayBuffer(env.RSA_PRIVATE_KEY),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},true,['sign']);
  const jwk=await crypto.subtle.exportKey('jwk',privateExtractable);
  const publicJwk={kty:jwk.kty,n:jwk.n,e:jwk.e,alg:'RS256',ext:true,key_ops:['verify']};
  const pub=await crypto.subtle.importKey('jwk',publicJwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},true,['verify']);
  const spki=await crypto.subtle.exportKey('spki',pub);
  const b64=btoa(String.fromCharCode(...new Uint8Array(spki)));
  return '-----BEGIN PUBLIC KEY-----\n'+b64.match(/.{1,64}/g).join('\n')+'\n-----END PUBLIC KEY-----';
}
export default {
 async fetch(request,env) {
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  const url=new URL(request.url);
  if(url.pathname==='/public-key' && request.method==='GET') {
    if(!env.RSA_PRIVATE_KEY)return json({ok:false,error:'RSA_PRIVATE_KEY secret is missing.'},500);
    try{return json({ok:true,publicKeyPem:await publicKeyPem(env)});}catch{return json({ok:false,error:'Unable to derive public key.'},500);}
  }
  if(request.method!=='POST')return json({ok:false,error:'Use POST.'},405);
  if(url.pathname==='/admin/login') {
    let body; try{body=await request.json();}catch{return json({ok:false,error:'Invalid JSON body.'},400);}
    const username=String(body.username||''),password=String(body.password||'');
    if(!env.ADMIN_USERNAME||!env.ADMIN_PASSWORD_HASH||!env.SESSION_HMAC_SECRET)return json({ok:false,error:'Admin authentication secrets are not configured.'},500);
    if(username.length>120||password.length>300||username!==env.ADMIN_USERNAME||!(await passwordMatches(password,env.ADMIN_PASSWORD_HASH)))return json({ok:false,error:'Invalid username or password.'},401);
    return json({ok:true,token:await issueSession(username,env.SESSION_HMAC_SECRET),expiresIn:SESSION_SECONDS});
  }
  if(url.pathname==='/issue') {
    const auth=request.headers.get('Authorization')||'',token=auth.startsWith('Bearer ')?auth.slice(7):'';
    if(!env.SESSION_HMAC_SECRET||!(await verifySession(token,env.SESSION_HMAC_SECRET)))return json({ok:false,error:'Unauthorized. Please sign in again.'},401);
    if(!env.RSA_PRIVATE_KEY)return json({ok:false,error:'RSA_PRIVATE_KEY secret is missing.'},500);
    let body;try{body=await request.json();}catch{return json({ok:false,error:'Invalid JSON body.'},400);}
    const schoolName=String(body.schoolName||'').trim(),deviceId=String(body.deviceId||'').trim().toUpperCase(),plan=String(body.plan||'').trim().toUpperCase();
    if(!schoolName||schoolName.length>160)return json({ok:false,error:'schoolName is required (max 160 characters).'},400);
    if(!/^DEV-[0-9A-F]{8}-[0-9A-F]{8}$/.test(deviceId))return json({ok:false,error:'deviceId format is invalid.'},400);
    if(plan!=='PERMANENT'&&plan!=='ANNUAL')return json({ok:false,error:'plan must be PERMANENT or ANNUAL.'},400);
    const now=Date.now();
    const payload={product:'SmartSchool',deviceId,plan,licId:'SS-'+crypto.randomUUID().toUpperCase(),schoolName,issuedAt:now,expiresAt:plan==='ANNUAL'?now+365*86400000:null,maxSchools:0};
    const rawPayload=canonicalize(payload);
    try { const signature=await signPayload(rawPayload,env); const tokenOut='SS20.'+b64url(enc.encode(rawPayload))+'.'+signature; return json({ok:true,token:tokenOut,payload}); }
    catch{return json({ok:false,error:'RSA signing failed. Verify RSA_PRIVATE_KEY is the matching PKCS#8 private key.'},500);}
  }
  return json({ok:false,error:'Not found.'},404);
 }
};
