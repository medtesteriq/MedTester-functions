const products=new Set(['family','oncology']);
const response=(status,data)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff'
}});
const denied=()=>response(403,{error:'access_denied'});
const field=(doc,name)=>doc?.fields?.[name];
const plain=(doc,name)=>field(doc,name)?.stringValue||'';
const safePart=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(s)&&s!=='.'&&s!=='..';
async function bodyBytes(req,max){
 if(Number(req.headers.get('content-length'))>max||!req.body)throw Error('invalid');
 const r=req.body.getReader();let out=new Uint8Array(max),n=0;
 try{
  while(true){const {value,done}=await r.read();if(done)break;
   if(n+value.byteLength>max){await r.cancel();throw Error('invalid');}
   out.set(value,n);n+=value.byteLength;
  }
 }finally{r.releaseLock();}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out.slice(0,n)));
}
function claimedUid(auth){
 // Authorization is enforced by Firestore, not by this unverified payload.
 try{
  const p=auth.slice(7).split('.')[1];
  const c=JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/')));
  return typeof c.sub==='string'&&c.sub.length<=128&&!/[\/\u0000-\u001f]/u.test(c.sub)?c.sub:null;
 }catch{return null;}
}
export async function onRequest({request,env,params}){
 const project=env.FIREBASE_PROJECT_ID;
 // This preview must use a separate staging project (never the live project).
 if(typeof project!=='string'||!/^[-a-z0-9]{6,30}$/.test(project)||project==='medtester-iq')return response(503,{error:'staging_not_configured'});
 const [p,q,...extra]=params.route||[];
 if(!products.has(p)||!safePart(q)||extra.length)return response(404,{error:'not_found'});
 const db='projects/'+project+'/databases/(default)/documents', base='https://firestore.googleapis.com/v1/'+db;
 const auth=request.headers.get('Authorization')||'';
 const method=request.method;
 if(!['GET','POST'].includes(method))return response(405,{error:'method'});
 const opts=a=>a?{Authorization:a}:{};
 try{
  const flag=await fetch(base+'/mt_discussion_settings/'+p);
  if(flag.status!==404&&!flag.ok)return response(503,{error:'service_unavailable'});
  const enabled=flag.ok&&field(await flag.json(),'enabled')?.booleanValue===true;
  if(q==='settings'&&method==='GET')return response(200,{enabled});
  const adminRoute=q==='admin-threads'||q==='admin-posts';
  if(!enabled&&!adminRoute)return response(409,{error:'discussion_disabled'});
  if(!/^Bearer [A-Za-z0-9_.-]{40,12000}$/.test(auth))return denied();
  const args=new URL(request.url).searchParams;
  const postData=d=>({id:d.name.split('/').pop(),name:plain(d,'name'),text:plain(d,'text'),createdAt:field(d,'createdAt')?.timestampValue||null});
  async function page(path,params={}){
   const next=args.get('cursor');
   if(next&&next.length>1500)return response(400,{error:'invalid_cursor'});
   const query=new URLSearchParams({pageSize:'30',...params});
   if(next)query.set('pageToken',next);
   const r=await fetch(base+'/'+path+'?'+query,{headers:opts(auth)});
   if(r.status===401||r.status===403)return denied();
   if(r.status===400)return response(400,{error:'invalid_cursor'});
   if(!r.ok)return response(503,{error:'service_unavailable'});
   return await r.json();
  }
  if(adminRoute||q==='mine'){
   if(method!=='GET')return response(405,{error:'method'});
   if(q==='admin-threads'){
    const prefix=db+'/mt_discussions/'+p+'/threads/';
    const parse=name=>{
     if(typeof name!=='string'||!name.startsWith(prefix))return null;
     const [key,kind,post,...rest]=name.slice(prefix.length).split('/');
     return kind==='posts'&&!rest.length&&safePart(key)&&safePart(post)?key:null;
    };
    const cursor=args.get('cursor');
    if(cursor&&!parse(cursor))return response(400,{error:'invalid_cursor'});
    const query={from:[{collectionId:'posts',allDescendants:true}],select:{fields:[{fieldPath:'__name__'}]},
     orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:31};
    if(cursor)query.startAt={values:[{referenceValue:cursor}],before:false};
    const r=await fetch(base+'/mt_discussions/'+p+':runQuery',{method:'POST',
     headers:{...opts(auth),'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:query})});
    if(r.status===401||r.status===403)return denied();
    if(!r.ok)return response(503,{error:'service_unavailable'});
    const names=(await r.json()).map(x=>x.document?.name).filter(x=>parse(x));
    return response(200,{threads:[...new Set(names.slice(0,30).map(parse))].map(key=>({key})),
     cursor:names.length>30?names[29]:null});
   }
   if(q==='admin-posts'){
    // The admin-only parent document lookup also covers old threads whose parent is not materialized.
    const key=args.get('key');
    if(!safePart(key))return response(400,{error:'invalid_question'});
    const check=await fetch(base+'/mt_discussions/'+p+'/threads/'+encodeURIComponent(key),{headers:opts(auth)});
    if(check.status===401||check.status===403)return denied();
    if(check.status!==404&&!check.ok)return response(503,{error:'service_unavailable'});
    const out=await page('mt_discussions/'+p+'/threads/'+encodeURIComponent(key)+'/posts',{orderBy:'createdAt desc'});
    if(out instanceof Response)return out;
    return response(200,{posts:(out.documents||[]).map(postData),cursor:out.nextPageToken||null});
   }
   const uid=claimedUid(auth);if(!uid)return denied();
   const out=await page('mt_members/'+encodeURIComponent(uid)+'/mt_discussion_history/'+p+'/threads',{orderBy:'lastAt desc'});
   if(out instanceof Response)return out;
   return response(200,{threads:(out.documents||[]).map(d=>({key:d.name.split('/').pop(),lastAt:field(d,'lastAt')?.timestampValue||null})),cursor:out.nextPageToken||null});
  }
  const collection='mt_discussions/'+p+'/threads/'+encodeURIComponent(q)+'/posts';
  if(method==='GET'){
   const r=await fetch(base+'/'+collection+'?pageSize=30&orderBy=createdAt%20desc',{headers:opts(auth)});
   if(r.status===401||r.status===403)return denied();
   if(!r.ok)return response(503,{error:'service_unavailable'});
   const posts=(await r.json()).documents||[];
   return response(200,{posts:posts.map(postData)});
  }
  if(!/^application\/json(?:[;\s]|$)/i.test(request.headers.get('content-type')||''))return response(415,{error:'type'});
  const payload=await bodyBytes(request,4096).catch(()=>null);
  if(typeof payload?.text!=='string')return response(400,{error:'invalid_text'});
  const value=payload.text.trim();if(!value||[...value].length>700)return response(400,{error:'invalid_text'});
  const uid=claimedUid(auth);if(!uid)return denied();
  const o=await fetch(base+'/mt_members/'+encodeURIComponent(uid)+'/mt_orders/'+p,{headers:opts(auth)});
  if(!o.ok)return o.status===401||o.status===403||o.status===404?denied():response(503,{error:'service_unavailable'});
  const name=plain(await o.json(),'username');if(!name)return denied();
  const id=crypto.randomUUID();
  const thread=db+'/mt_discussions/'+p+'/threads/'+encodeURIComponent(q);
  const history=db+'/mt_members/'+encodeURIComponent(uid)+'/mt_discussion_history/'+p+'/threads/'+encodeURIComponent(q);
  const stamp=(path)=>({update:{name:path,fields:{lastPost:{stringValue:id}}},
   updateTransforms:[{fieldPath:'lastAt',setToServerValue:'REQUEST_TIME'}]});
  const f=await fetch(base+':commit',{method:'POST',headers:{...opts(auth),'Content-Type':'application/json'},body:JSON.stringify({writes:[{
   update:{name:db+'/'+collection+'/'+id,fields:{uid:{stringValue:uid},name:{stringValue:name},text:{stringValue:value}}},
   currentDocument:{exists:false},updateTransforms:[{fieldPath:'createdAt',setToServerValue:'REQUEST_TIME'}]
  },stamp(thread),stamp(history)]})});
  if(f.status===401||f.status===403)return denied();
  if(!f.ok)return response(503,{error:'service_unavailable'});
  return response(201,{id});
 }catch{return response(503,{error:'service_unavailable'});}
}
