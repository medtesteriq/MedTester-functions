const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
const reply=(s,b)=>new Response(JSON.stringify(b),{status:s,headers});
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function claimedUid(auth){
 // Firestore receives and verifies the original bearer; this value only selects the path.
 try{const p=auth.slice(7).split('.')[1];const v=JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/'))).sub;
  return typeof v==='string'&&v.length>0&&v.length<=128&&!/[\/\u0000-\u001f]/u.test(v)?v:null;
 }catch{return null;}
}
export async function onRequest({env,request,params}) {
 const p=params.product, proj=env.FIREBASE_PROJECT_ID, pem=env.MT_LEASE_PKCS8;
 if(!['family','oncology'].includes(p))return reply(404,{error:'not_found'});
 if(request.method!=='GET')return reply(405,{error:'method'});
 if(!/^[-a-z0-9]{6,30}$/.test(proj||'')||proj==='medtester-iq'||!pem)return reply(503,{error:'staging_not_configured'});
 const auth=request.headers.get('Authorization')||'';
 if(!/^Bearer [A-Za-z0-9_.-]{40,12000}$/.test(auth))return reply(403,{error:'access_denied'});
 const uid=claimedUid(auth);if(!uid)return reply(403,{error:'access_denied'});
 try{
  const url='https://firestore.googleapis.com/v1/projects/'+proj+'/databases/(default)/documents/mt_members/'+encodeURIComponent(uid)+'/mt_grants/'+p;
  const r=await fetch(url,{headers:{Authorization:auth}});
  if(r.status===401||r.status===403)return reply(403,{error:'access_denied'});
  if(r.status===404)return reply(403,{error:'inactive'});
  if(!r.ok)return reply(503,{error:'service_unavailable'});
  const f=(await r.json()).fields||{}, expiresMs=Number(f.expiresMs?.integerValue), issuedMs=Date.now();
  if(f.product?.stringValue!==p||f.uid?.stringValue!==uid||!Number.isSafeInteger(expiresMs)||expiresMs<=issuedMs)return reply(403,{error:'inactive'});
  const bytes=Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g,'')),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const data=new TextEncoder().encode(JSON.stringify({issuer:'medtester-activation-v1',product:p,uid,issuedMs,expiresMs}));
  const sign=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,data);
  return reply(200,{lease:b64url(data)+'.'+b64url(new Uint8Array(sign))});
 }catch{return reply(503,{error:'service_unavailable'});}
}
