import {api} from './backend.js';
import {PRODUCTS,TERMS,money,date,el,status,raster,safeImage,readable,nameStatus,cleanUsername} from './common.js';
const $=id=>document.getElementById(id), apply=$('apply'), login=$('login');
const demo=api.demo;
$('banner').hidden=!demo;
if(demo){for(const f of [apply,login]){f.elements.email.placeholder='learner@example.com';f.elements.password.autocomplete='off';f.elements.password.placeholder='كلمة وهمية فقط';}}
let product=null, chosen=null, current=null, generation=0, step='specialties', returnTo='specialties';
const surface=['specialties','plans','checkout','access'];
function showStep(next, focus){
 for(const id of surface)$(id).hidden=id!==next;
 step=next;
 if(focus)$(focus).focus();
}
function chooseSpecialty(){
 ++generation;product=null;chosen=null;current=null;apply.reset();showStep('specialties','specialties-title');
}
async function plans(){
 const turn=++generation;chosen=null;current=null;showStep('plans','plans-title');
 $('specialty-name').textContent=PRODUCTS[product];
 const cards=$('cards');cards.replaceChildren(el('p','جاري تحميل الخطط…'));
 try{const cfg=await api.getConfig(product);if(turn!==generation)return;current=cfg;cards.replaceChildren();
 for(const n of [1,6,12]){
  const c=el('article','','card plan'+(n===6?' plan-featured':'')), price=cfg.prices[n]||0, button=el('button','اختيار '+TERMS[n]);
  button.disabled=!(price>0 && (cfg.wallet||safeImage(cfg.qr)));button.addEventListener('click',()=>checkout(n));
  c.append(el('h2',TERMS[n]),el('strong',price?money(price):'غير متاحة'),button);
  if(price&&button.disabled)c.append(el('p','الطلبات موقوفة مؤقتاً.','hint'));cards.append(c);
 }}catch(e){if(turn===generation)cards.replaceChildren(el('p',readable(e),'error'));}
}
function checkout(n){
 chosen={product,months:n,config:current};showStep('checkout','checkout-title');
 $('summary').textContent=PRODUCTS[product]+' • '+TERMS[n]+' • '+money(current.prices[n]);
 const t=$('transfer');t.replaceChildren();const cfg=current;
 if(cfg.provider)t.append(el('p',cfg.provider));
 if(cfg.wallet){const number=el('bdi',cfg.wallet);const copy=el('button','نسخ رقم المحفظة','outline'), result=el('p');result.setAttribute('role','status');
 copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(cfg.wallet);result.textContent='تم النسخ.';}catch{result.textContent='تگدر تحدد الرقم وتنسخه يدوياً.';}};t.append(el('p','رقم الحساب أو المحفظة'),number,el('br'),copy,result);}
 if(safeImage(cfg.qr)){const im=el('img','','preview');im.alt='QR التحويل';im.src=cfg.qr;const dl=el('a','تنزيل QR','btn outline');dl.href=cfg.qr;dl.download='MedTester-transfer.png';t.append(im,dl);}
 status($('submit-status'),'');credentials();
}
function credentials(){
 const authed=!!api.current();$('credentials').hidden=authed;$('logout').hidden=!authed;login.hidden=authed;
 for(const k of ['email','password'])apply.elements[k].required=!authed;
}
async function account(){
 credentials();const a=$('account');a.replaceChildren();if(!api.current())return;
 for(const r of await api.account()){
  const box=el('div','','account-item'), active=r.grant?.expiresMs>Date.now();
  box.append(el('strong',PRODUCTS[r.product]),el('p',active?'مفعّل إلى '+date(r.grant.expiresMs):'لا يوجد اشتراك مفعّل'),el('p',r.order?'آخر طلب: '+(nameStatus[r.order.status]||'—'):'لا يوجد طلب'));
  a.append(box);
 }
}
document.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>{product=b.dataset.app;plans();});
$('back').onclick=()=>{apply.reset();plans();};
$('back-specialty').onclick=chooseSpecialty;
$('account-back').onclick=()=>showStep(returnTo,{specialties:'specialties-title',plans:'plans-title',checkout:'checkout-title'}[returnTo]);
apply.onsubmit=async e=>{
 e.preventDefault();const selected=chosen;if(!selected)return;
 const b=apply.querySelector('button[type=submit]');b.disabled=true;
 try{
  const username=cleanUsername(apply.elements.username.value);
  const receipt=await raster(apply.elements.receipt.files[0]);
  if(!api.current()){
   const email=apply.elements.email.value.trim(), pw=apply.elements.password.value;
   if(demo)await api.login(email,pw);
   else {try{await api.login(email,pw);}catch(e){if(!['auth/invalid-credential','auth/user-not-found'].includes(e.code))throw e;try{await api.register(email,pw);}catch(r){if(r.code==='auth/email-already-in-use')throw Error('هذا البريد مسجّل. تأكد من كلمة المرور أو استخدم الاستعادة.');throw r;}}}
  }
  await api.submit(selected.product,selected.months,selected.config,receipt,username);
  status($('submit-status'),'وصل الطلب: بانتظار المراجعة.');apply.reset();await account();
 }catch(err){credentials();status($('submit-status'),readable(err),true);}
 finally{b.disabled=false;apply.elements.password.value='';}
};
login.onsubmit=async e=>{e.preventDefault();try{await api.login(login.elements.email.value.trim(),login.elements.password.value);await account();status($('login-status'),'تم تسجيل الدخول.');}catch(err){status($('login-status'),readable(err),true);}finally{login.elements.password.value='';}};
$('reset').onclick=async()=>{try{if(!login.elements.email.reportValidity())return;await api.reset(login.elements.email.value.trim());status($('login-status'),demo?'الاستعادة غير مفعّلة بالمعاينة.':'إذا كان البريد مسجّلاً، راجع بريدك لرابط الاستعادة.');}catch(e){status($('login-status'),readable(e),true);}};
$('logout').onclick=async()=>{await api.logout();await account();status($('login-status'),'تم تسجيل الخروج.');};
$('account-link').onclick=e=>{
 e.preventDefault();
 if(step!=='access')returnTo=step;
 showStep('access','account-title');
 account().catch(e=>status($('login-status'),readable(e),true));
};
showStep('specialties');

