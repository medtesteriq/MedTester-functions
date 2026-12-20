import {stagingFirebase} from './config.js';
import {PRODUCTS,addMonths,cleanUsername} from './common.js';
const blank={prices:{'1':0,'6':0,'12':0},provider:'',wallet:'',qr:''};
const demoDefaults={family:{...blank,prices:{'1':5000,'6':15000,'12':25000},provider:'بيانات للمعاينة فقط',wallet:'DEMO-NOT-PAYABLE'},oncology:{...blank,prices:{'1':5000,'6':15000,'12':25000},provider:'بيانات للمعاينة فقط',wallet:'DEMO-NOT-PAYABLE'}};
function visibleConfig(c){
 return {prices:c.prices,provider:c.provider,wallet:c.showWallet===false?'':c.wallet,qr:c.showQR===false?'':c.qr};
}
function data(){return JSON.parse(localStorage.getItem('medtester.preview.v1')||'null')||{config:demoDefaults,orders:{},grants:{}};}
const persist = d => localStorage.setItem('medtester.preview.v1',JSON.stringify(d));
let session=null;
function demoMember(email){
 email=email.toLowerCase().trim();
 if(!/^[-+._a-z0-9]+@example\.com$/.test(email))throw Error('للمعاينة استخدم بريد ينتهي بـ example.com وكلمة مرور وهمية.');
 return {uid:email,email,admin:false,verified:true};
}
function requestRecord(u,p,t,c,receipt,username){return {uid:u.uid,email:u.email,username:cleanUsername(username),product:p,months:t,price:c.prices[t],receipt,status:'pending',createdMs:Date.now()};}
function makeDemo(){
 return {
  demo:true,current:()=>session,
  login:async email=>session=demoMember(email),
  register:async email=>session=demoMember(email),
  adminLogin:async()=>session={uid:'demo-admin',admin:true,verified:true},
  demoAdmin:async()=>session={uid:'demo-admin',admin:true,verified:true},
  logout:async()=>{session=null;},
  reset:async()=>{},
  getConfig:async p=>visibleConfig(data().config[p]||blank),
  getAdminConfig:async p=>{if(!session?.admin)throw Error('دخول الإدارة مطلوب.');return data().config[p]||blank;},
  getDiscussion:async p=>!!data().discussion?.[p],
  saveDiscussion:async(p,v)=>{if(!session?.admin)throw Error('دخول الإدارة مطلوب.');const d=data();d.discussion={...d.discussion,[p]:v===true};persist(d);},
  saveConfig:async(p,c)=>{if(!session?.admin)throw Error('دخول الإدارة مطلوب.');const d=data();d.config[p]=c;persist(d);},
  account:async()=>{if(!session||session.admin)return [];const d=data();return Object.keys(PRODUCTS).map(p=>({product:p,order:d.orders[session.uid+'|'+p],grant:d.grants[session.uid+'|'+p]}));},
  submit:async(p,t,c,receipt,username)=>{if(!session||session.admin)throw Error('سجّل الدخول بحساب معاينة.');const d=data(), key=session.uid+'|'+p, now=visibleConfig(d.config[p]);if(!(now.wallet||now.qr)||!(c.prices[t]>0)||c.prices[t]!==now.prices[t]||c.wallet!==now.wallet||c.qr!==now.qr||c.provider!==now.provider)throw Error('تغيّرت تفاصيل الخطة. ارجع للخطة وافتحها من جديد.');if(d.orders[key]?.status==='pending')throw Error('عندك طلب قيد المراجعة لهذا التطبيق.');d.orders[key]=requestRecord(session,p,t,c,receipt,username);persist(d);},
  orders:async()=>{if(!session?.admin)throw Error('دخول الإدارة مطلوب.');return Object.entries(data().orders).map(([key,d])=>({...d,key}));},
  review:async(key,decision)=>{if(!session?.admin)throw Error('دخول الإدارة مطلوب.');const d=data(), a=d.orders[key];if(a?.status!=='pending')throw Error('هذا الطلب تمت مراجعته من قبل.');if(decision==='approved'){const n=Date.now();d.grants[key]={uid:a.uid,product:a.product,expiresMs:addMonths(Math.max(n,d.grants[key]?.expiresMs||n),a.months)};}d.orders[key]={...a,status:decision,reviewedMs:Date.now()};persist(d);}
 };
}
async function makeFirebase(config){
 if(config.projectId==='medtester-iq'||!config.projectId)throw Error('استخدم مشروع Firebase تجريبي منفصل.');
 const root='https://www.gstatic.com/firebasejs/10.14.1/';
 const [A,H,F]=await Promise.all([import(root+'firebase-app.js'),import(root+'firebase-auth.js'),import(root+'firebase-firestore.js')]);
 const app=A.initializeApp(config), auth=H.getAuth(app), db=F.getFirestore(app);
 await H.setPersistence(auth,H.inMemoryPersistence);
 const user=()=>auth.currentUser, plan=p=>F.doc(db,'mt_catalog',p), order=(u,p)=>F.doc(db,'mt_members',u,'mt_orders',p), grant=(u,p)=>F.doc(db,'mt_members',u,'mt_grants',p);
 const signed=()=>{const u=user();if(!u)throw Error('سجّل دخولك أولاً.');return u;};
 const row=s=>s.exists()?s.data():null;
 return {
  demo:false,current:user,
  login:async (email,pw)=> (await H.signInWithEmailAndPassword(auth,email,pw)).user,
  register:async(email,pw)=>{const u=(await H.createUserWithEmailAndPassword(auth,email,pw)).user;await H.sendEmailVerification(u);return u;},
   adminLogin: async (email, pw) => {
     const u = (await H.signInWithEmailAndPassword(auth, email, pw)).user;
     let keepSession = false;
     try {
       const {claims} = await H.getIdTokenResult(u, true);
       if (claims.medtesterAdmin !== true) throw Error('صلاحية الأدمن غير موجودة لهذا الحساب.');
       if (!u.emailVerified) {
         if (!window.confirm('تريد نرسل رابط توثيق البريد؟')) throw Error('وثّق البريد أولاً حتى تدخل للإدارة.');
         try { await H.sendEmailVerification(u); }
         catch { throw Error('ما تم إرسال الرابط. انتظر شوي وجرّب مرة ثانية.'); }
         throw Error('انرسل رابط التوثيق. افتحه من Gmail، بعدها سجّل دخول مرة ثانية.');
       }
       keepSession = true;
       return u;
     } finally {
       if (!keepSession) await H.signOut(auth);
     }
   },
  adminDiscussion:async (product, thread, cursor) => {
   if(!Object.hasOwn(PRODUCTS,product))throw Error('اختصاص غير صالح.');
   const u=signed(), {claims,token}=await H.getIdTokenResult(u);
   if(!u.emailVerified||claims.medtesterAdmin!==true)throw Error('دخول الإدارة مطلوب.');
   const q=new URLSearchParams();
   if(thread)q.set('key',thread);
   if(cursor)q.set('cursor',cursor);
   const r=await fetch('/api/discussion/'+product+'/'+(thread?'admin-posts':'admin-threads')+'?'+q,{
    headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'
   });
   if(r.status===403)throw Error('ما عندك صلاحية لقراءة النقاشات.');
   if(!r.ok)throw Error('تعذّر تحميل النقاشات. جرّب تحديث القائمة.');
   return r.json();
  },
  logout:()=>H.signOut(auth),
  reset:email=>H.sendPasswordResetEmail(auth,email),
  getConfig:async p=>row(await F.getDoc(plan(p)))||blank,
  getAdminConfig:async p=>{const base=row(await F.getDoc(plan(p)))||{...blank,prices:{'1':5000,'6':15000,'12':25000}};const privateInfo=row(await F.getDoc(F.doc(db,'mt_checkout_private',p)));return {...base,...privateInfo};},
  saveConfig:async(p,c)=>{
   const b=F.writeBatch(db);
   b.set(F.doc(db,'mt_checkout_private',p),{wallet:c.wallet,qr:c.qr,showWallet:c.showWallet!==false,showQR:c.showQR!==false});
   b.set(plan(p),visibleConfig(c));await b.commit();
  },
  getDiscussion:async p=>row(await F.getDoc(F.doc(db,'mt_discussion_settings',p)))?.enabled===true,
  saveDiscussion:(p,v)=>F.setDoc(F.doc(db,'mt_discussion_settings',p),{enabled:v===true,updatedAt:F.serverTimestamp()}),
  account:async()=>{const u=signed();return Promise.all(Object.keys(PRODUCTS).map(async p=>({product:p,order:row(await F.getDoc(order(u.uid,p))),grant:row(await F.getDoc(grant(u.uid,p)))})));},
  submit:async(p,t,c,receipt,username)=>{
   const u=signed();await H.reload(u);await H.getIdToken(u,true);
   if(!u.emailVerified)throw Error('أكّد البريد من رسالة Firebase، وبعدها أعد المحاولة.');
   await F.runTransaction(db,async tx=>{const current=row(await tx.get(plan(p))), ref=order(u.uid,p), prior=row(await tx.get(ref));
    if(!current||!(current.wallet||current.qr)||!(c.prices[t]>0)||c.prices[t]!==current.prices[t]||c.wallet!==current.wallet||c.qr!==current.qr||c.provider!==current.provider)throw Error('تغيّرت تفاصيل التحويل. افتح الخطة من جديد.');
    if(prior?.status==='pending')throw Error('يوجد طلب بانتظار المراجعة لهذا التطبيق.');
    tx.set(ref,{...requestRecord(u,p,t,c,receipt,username),createdAt:F.serverTimestamp()});
   });
  },
  orders:async()=>{const query=F.query(F.collectionGroup(db,'mt_orders'),F.orderBy('createdAt','desc'),F.limit(100));const s=await F.getDocs(query);return s.docs.map(d=>({...d.data(),key:d.ref.path}));},
  review:async(key,decision)=>{
   if(!/^mt_members\/[^/]+\/mt_orders\/(family|oncology)$/.test(key)||!['approved','rejected'].includes(decision))throw Error('طلب غير صالح.');
   await F.runTransaction(db,async tx=>{const ref=F.doc(db,key),a=row(await tx.get(ref));
    if(a?.status!=='pending')throw Error('هذا الطلب تمت مراجعته.');
    if(decision==='approved'){const g=grant(a.uid,a.product),previous=row(await tx.get(g)),n=Date.now();
     tx.set(g,{uid:a.uid,product:a.product,expiresMs:addMonths(Math.max(n,previous?.expiresMs||n),a.months),updatedAt:F.serverTimestamp()});}
    tx.update(ref,{status:decision,reviewedAt:F.serverTimestamp()});
   });
  }
 };
}
export const api=stagingFirebase?await makeFirebase(stagingFirebase):makeDemo();
