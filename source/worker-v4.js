// SmartSchool License Manager Worker v4.2
// Required Cloudflare bindings/secrets:
// KV namespace binding: LICENSES
// Secrets: SS_LICENSE_ADMIN_TOKEN (32+ chars), SS_RSA_PRIVATE_KEY (PKCS#8 PEM)
// Public endpoints: GET /health, GET /public-key, POST /admin/login, POST /license-status
// Admin endpoints: POST /issue, GET /licenses, POST /revoke, POST /admin/payment-settings
// Public endpoint: GET /payment-settings
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const SESSION_SECONDS=4*60*60, enc=new TextEncoder();
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:CORS});}
function b64url(bytes){let s="";for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");}
function fromB64url(v){const s=String(v).replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-v.length%4)%4);const b=atob(s),o=new Uint8Array(b.length);for(let i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o;}
function pemToArrayBuffer(p){const s=String(p||"").replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g,"").replace(/\s/g,"");const b=atob(s),o=new Uint8Array(b.length);for(let i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o.buffer;}
function equalText(a,b){const x=enc.encode(String(a)),y=enc.encode(String(b));if(x.length!==y.length)return false;let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;}
async function sessionKey(s){const m=await crypto.subtle.digest("SHA-256",enc.encode("SmartSchoolLicenseManager.Session.v1|"+s));return crypto.subtle.importKey("raw",m,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
async function makeSession(s){const n=Math.floor(Date.now()/1000),h=b64url(enc.encode(JSON.stringify({alg:"HS256",typ:"JWT"}))),p=b64url(enc.encode(JSON.stringify({sub:"admin",iat:n,exp:n+SESSION_SECONDS,aud:"SmartSchoolLicenseManager"}))),v=h+"."+p,sig=await crypto.subtle.sign("HMAC",await sessionKey(s),enc.encode(v));return v+"."+b64url(sig);}
async function verifySession(t,s){try{const a=String(t||"").split(".");if(a.length!==3)return false;const input=a[0]+"."+a[1],ok=await crypto.subtle.verify("HMAC",await sessionKey(s),fromB64url(a[2]),enc.encode(input));if(!ok)return false;const p=JSON.parse(new TextDecoder().decode(fromB64url(a[1])));return p.aud==="SmartSchoolLicenseManager"&&p.sub==="admin"&&p.exp>Math.floor(Date.now()/1000);}catch{return false;}}
async function admin(request,env){const s=String(env.SS_LICENSE_ADMIN_TOKEN||""),a=request.headers.get("Authorization")||"";return s.length>=32&&a.startsWith("Bearer ")&&await verifySession(a.slice(7),s);}
async function signingKey(env){if(!env.SS_RSA_PRIVATE_KEY)throw Error("Missing signing key");return crypto.subtle.importKey("pkcs8",pemToArrayBuffer(env.SS_RSA_PRIVATE_KEY),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);}
function publicKeyPem(){return `-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAsdbCg9nSqat1d7Iktk7e\nxu1DGvBZ5JzYsClTr5HqO17GTnDB0kBL985NG6ucNZO1HI45wBR99lw29Zmp5UlY\nxrQBL0VXdqVcSwy3zJ+hgVmqzfPYFSr1KuefMl2BXmcH3mZi0YQgQOyhtsD8Bs8v\nHsrX38TmY0YwrFbunWcObcer5KcT8CcST0K4yU7MU/M0zIFiNiqM3B6mHb1quSif\nxZben/hzWKfhoHQlUHH9MO1LhSp27CfVysvNT5F1wx6vuHsnIC56MO1FZNj5w+L8\nBggc18we5Fd4aXGFyEosVRxaIbWHkOHHv7UnEn5D7Il3uCKpFRT+P2Iibz/T/srS\nwQIDAQAB\n-----END PUBLIC KEY-----`;}
async function readJson(req){try{return await req.json();}catch{return null;}}
export default {async fetch(request,env){if(request.method==="OPTIONS")return new Response(null,{status:204,headers:CORS});const u=new URL(request.url),p=u.pathname;
 if(p==="/health"&&request.method==="GET")return json({ok:true,service:"SmartSchool License Manager",version:"4.2",registry:Boolean(env.LICENSES)});
 if(p==="/public-key"&&request.method==="GET")return json({ok:true,publicKeyPem:publicKeyPem()});
 if(p==="/payment-settings"&&request.method==="GET"){
   if(!env.LICENSES)return json({ok:false,error:"سجل الإعدادات غير مربوط."},503);
   const saved=await env.LICENSES.get("settings:payment","json");
   const settings=saved&&saved.settings?saved.settings:{accountName:"",bankName:"",accountNumber:"",whatsapp:""};
   const prices=saved&&saved.prices?saved.prices:{annual:15000,permanent:25000,currency:"IQD"};
   return json({ok:true,settings,prices,updatedAt:saved?.updatedAt||null});
 }
 if(p==="/admin/payment-settings"&&request.method==="POST"){
   if(!(await admin(request,env)))return json({ok:false,error:"انتهت جلسة المسؤول أو لم يتم تسجيل الدخول."},401);
   if(!env.LICENSES)return json({ok:false,error:"سجل الإعدادات غير مربوط."},503);
   const b=await readJson(request)||{},v=b.settings||{},q=b.prices||{};
   const accountName=String(v.accountName||"").trim().slice(0,100),bankName=String(v.bankName||"").trim().slice(0,100);
   const accountNumber=String(v.accountNumber||"").replace(/\D/g,"");
   const whatsapp=String(v.whatsapp||"").replace(/\D/g,"");
   const annual=Number(q.annual),permanent=Number(q.permanent);
   if(accountNumber&&!/^\d{10}$/.test(accountNumber))return json({ok:false,error:"رقم الحساب يجب أن يتكون من 10 أرقام."},400);
   if(whatsapp&&!/^\d{10,15}$/.test(whatsapp))return json({ok:false,error:"رقم واتساب غير صحيح."},400);
   if(!Number.isSafeInteger(annual)||annual<1||annual>100000000||!Number.isSafeInteger(permanent)||permanent<1||permanent>100000000)return json({ok:false,error:"أسعار الاشتراكات غير صحيحة."},400);
   const record={settings:{accountName,bankName,accountNumber,whatsapp},prices:{annual,permanent,currency:"IQD"},updatedAt:Date.now()};
   await env.LICENSES.put("settings:payment",JSON.stringify(record));
   return json({ok:true,message:"تم حفظ إعدادات الدفع والأسعار مركزياً.",...record});
 }
 if(p==="/admin/login"&&request.method==="POST"){const b=await readJson(request)||{},secret=String(env.SS_LICENSE_ADMIN_TOKEN||"");if(secret.length<32)return json({ok:false,error:"SS_LICENSE_ADMIN_TOKEN غير مضبوط أو أقصر من 32 حرفاً."},500);if(String(b.username||"")!=="admin"||!equalText(b.password||"",secret))return json({ok:false,error:"اسم المستخدم أو كلمة المرور غير صحيحة."},401);return json({ok:true,token:await makeSession(secret),expiresIn:SESSION_SECONDS});}
 if(p==="/license-status"&&request.method==="POST"){if(!env.LICENSES)return json({ok:false,error:"سجل التراخيص غير مربوط. أضف KV binding باسم LICENSES."},503);const b=await readJson(request)||{},id=String(b.licId||"");if(!/^SS-[A-F0-9-]{20,}$/i.test(id))return json({ok:false,error:"معرف الترخيص غير صحيح."},400);const rec=await env.LICENSES.get("license:"+id,"json");if(!rec)return json({ok:true,found:false,active:true,legacy:true});const device=String(b.deviceId||"").toUpperCase();const match=device===String(rec.deviceId||"").toUpperCase();const active=match&&rec.status!=="REVOKED"&&(!rec.expiresAt||Date.now()<=rec.expiresAt);return json({ok:true,found:true,active,status:rec.status,reason:!match?"DEVICE_MISMATCH":rec.status==="REVOKED"?"REVOKED":(!active?"EXPIRED":null)});}
 if(p==="/issue"&&request.method==="POST"){if(!(await admin(request,env)))return json({ok:false,error:"انتهت جلسة المسؤول أو لم يتم تسجيل الدخول."},401);if(!env.LICENSES)return json({ok:false,error:"أضف KV binding باسم LICENSES أولاً."},503);const b=await readJson(request)||{},schoolName=String(b.schoolName||"").trim(),deviceId=String(b.deviceId||"").trim().toUpperCase(),plan=String(b.plan||"").trim().toUpperCase();if(!schoolName||schoolName.length>160)return json({ok:false,error:"أدخل اسم المدرسة بحد أقصى 160 حرفاً."},400);if(!/^DEV-[0-9A-F]{8}-[0-9A-F]{8}$/.test(deviceId))return json({ok:false,error:"صيغة معرف الجهاز غير صحيحة."},400);if(!["ANNUAL","PERMANENT"].includes(plan))return json({ok:false,error:"نوع الترخيص غير صحيح."},400);const now=Date.now(),payload={product:"SmartSchool",deviceId,plan,licId:"SS-"+crypto.randomUUID().toUpperCase(),schoolName,issuedAt:now,expiresAt:plan==="ANNUAL"?now+365*86400000:null,maxSchools:0};const sorted=JSON.stringify(Object.fromEntries(Object.keys(payload).sort().map(k=>[k,payload[k]]))),segment=b64url(enc.encode(sorted));try{const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",await signingKey(env),enc.encode(segment));const token="SS20."+segment+"."+b64url(sig);await env.LICENSES.put("license:"+payload.licId,JSON.stringify({...payload,status:"ISSUED",deviceCount:1,maxDevices:1,tokenIssuedAt:now}));return json({ok:true,token,payload});}catch(e){return json({ok:false,error:"فشل إصدار الترخيص أو حفظه في KV."},500);}}
 if(p==="/licenses"&&request.method==="GET"){if(!(await admin(request,env)))return json({ok:false,error:"Unauthorized"},401);if(!env.LICENSES)return json({ok:false,error:"أضف KV binding باسم LICENSES."},503);const items=[];let cursor;do{const page=await env.LICENSES.list({prefix:"license:",cursor,limit:1000});for(const k of page.keys){const v=await env.LICENSES.get(k.name,"json");if(v)items.push(v);}cursor=page.list_complete?undefined:page.cursor;if(items.length>=1000)break;}while(cursor);items.sort((a,b)=>(b.issuedAt||0)-(a.issuedAt||0));return json({ok:true,licenses:items.slice(0,1000),truncated:items.length>1000});}
 if(p==="/revoke"&&request.method==="POST"){if(!(await admin(request,env)))return json({ok:false,error:"Unauthorized"},401);if(!env.LICENSES)return json({ok:false,error:"أضف KV binding باسم LICENSES."},503);const b=await readJson(request)||{},id=String(b.licId||"");if(!id)return json({ok:false,error:"رقم الترخيص مطلوب."},400);const key="license:"+id,rec=await env.LICENSES.get(key,"json");if(!rec)return json({ok:false,error:"الترخيص غير موجود في السجل المركزي."},404);rec.status="REVOKED";rec.revokedAt=Date.now();rec.revokeReason=String(b.reason||"").slice(0,300);await env.LICENSES.put(key,JSON.stringify(rec));return json({ok:true,licId:id,status:"REVOKED"});}
 return json({ok:false,error:"Not found."},404);
}};
