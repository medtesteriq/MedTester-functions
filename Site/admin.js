import {api} from './backend.js';
import {PRODUCTS,TERMS,money,date,el,status,raster,safeImage,readable,nameStatus} from './common.js';
const $=id=>document.getElementById(id), login=$('login'), s=$('settings'), info=$('status');
$('banner').hidden=!api.demo;$('demo-login').hidden=!api.demo;
for(const k of ['email','password'])login.elements[k].required=!api.demo;
let savedQR='', selected='', settingGeneration=0;
const ds=$('discussion-settings'), dsStatus=$('discussion-save-status');
let discussionGeneration=0, discussionLoaded='';
async function loadDiscussion(){
 const v=++discussionGeneration,p=ds.elements.app.value,b=ds.querySelector('button');b.disabled=true;discussionLoaded='';
 const enabled=await api.getDiscussion(p);if(v!==discussionGeneration)return;
 ds.elements.enabled.checked=enabled;discussionLoaded=p;b.disabled=false;
}
ds.elements.app.onchange=()=>loadDiscussion().catch(e=>status(dsStatus,readable(e),true));
ds.onsubmit=async e=>{
 e.preventDefault();const p=ds.elements.app.value;if(p!==discussionLoaded)return;
 const b=ds.querySelector('button');b.disabled=true;ds.elements.app.disabled=true;
 try{await api.saveDiscussion(p,ds.elements.enabled.checked);status(dsStatus,'انحفظ إعداد النقاش لـ'+PRODUCTS[p]+'.');}
 catch(err){status(dsStatus,readable(err),true);}
 finally{b.disabled=false;ds.elements.app.disabled=false;}
};
async function config(){
 const g=++settingGeneration,p=s.elements.app.value;selected='';s.querySelector('button').disabled=true;
 const c=await api.getAdminConfig(p);if(g!==settingGeneration)return;
 for(const n of [1,6,12])s.elements['m'+n].value=c.prices[n]||0;
 for(const k of ['provider','wallet'])s.elements[k].value=c[k]||'';
 s.elements.qr.value='';s.elements.removeQR.checked=false;savedQR=c.qr||'';
 s.elements.showWallet.checked=c.showWallet!==false;s.elements.showQR.checked=c.showQR!==false;
 selected=p;s.querySelector('button').disabled=false;showQR(savedQR);
}
function showQR(q){const image=$('qr-preview');image.hidden=!safeImage(q);if(!image.hidden)image.src=q;else image.removeAttribute('src');}
async function orders(){
 const list=$('orders');list.replaceChildren(el('p','جاري التحميل…'));
 const rows=await api.orders(), filter=$('filter').value;
 const selected=rows.filter(o=>filter==='all'||o.status===filter).sort((a,b)=>b.createdMs-a.createdMs);
 list.replaceChildren();if(!selected.length)list.append(el('p','ماكو طلبات مطابقة.'));
 for(const o of selected){
  const article=el('article','','order');article.append(el('strong',o.username||'بدون اسم مستخدم'),el('p',o.email||'—','muted'),el('p',[PRODUCTS[o.product]||'—',TERMS[o.months]||'—',money(o.price),nameStatus[o.status]||'—',date(o.createdMs)].join(' · ')));
  const action=el('div','','actions');
  if(safeImage(o.receipt)){const v=el('button','عرض الوصل','outline');v.onclick=()=>{$('receipt').querySelector('img').src=o.receipt;$('receipt').showModal();};action.append(v);}
  if(o.status==='pending')for(const [value,label] of [['approved','موافقة'],['rejected','رفض']]){
   const b=el('button',label,value==='rejected'?'outline':'');
   b.onclick=async()=>{if(!window.confirm(label+' طلب '+(PRODUCTS[o.product]||'')+'؟'))return;[...action.querySelectorAll('button')].forEach(x=>x.disabled=true);
    try{await api.review(o.key,value);await orders();status(info,'تم حفظ القرار.');}catch(e){status(info,readable(e),true);[...action.querySelectorAll('button')].forEach(x=>x.disabled=false);}
   };action.append(b);
  }
  article.append(action);list.append(article);
 }
}
async function openPanel(){
 $('panel').hidden=false;login.hidden=true;$('logout').hidden=false;
 await Promise.all([config(),orders(),loadDiscussion()]);
}
login.onsubmit=async e=>{e.preventDefault();try{await api.adminLogin(login.elements.email.value.trim(),login.elements.password.value);await openPanel();}catch(err){status(info,readable(err),true);}finally{login.elements.password.value='';}};
$('demo-login').onclick=async()=>{try{await api.demoAdmin();await openPanel();}catch(e){status(info,readable(e),true);}};
$('logout').onclick=async()=>{await api.logout();$('panel').hidden=true;login.hidden=false;$('logout').hidden=true;$('orders').replaceChildren();status(info,'تم تسجيل الخروج.');};
for(const k of ['filter','refresh'])$(k).addEventListener(k==='filter'?'change':'click',()=>orders().catch(e=>status(info,readable(e),true)));
s.elements.app.onchange=()=>config().catch(e=>status($('save-status'),readable(e),true));
s.onsubmit=async e=>{
 e.preventDefault();if(!selected||s.elements.app.value!==selected)return;
 const p=selected, b=s.querySelector('button');b.disabled=true;s.elements.app.disabled=true;
 try{
  const qr=s.elements.qr.files[0]?await raster(s.elements.qr.files[0],{qr:true}):s.elements.removeQR.checked?'':savedQR;
  const prices=Object.fromEntries([1,6,12].map(n=>[n,Number(s.elements['m'+n].value)]));
  const c={prices,provider:s.elements.provider.value.trim(),wallet:s.elements.wallet.value.trim(),qr,showWallet:s.elements.showWallet.checked,showQR:s.elements.showQR.checked};
  await api.saveConfig(p,c);await config();status($('save-status'),'انحفظت إعدادات '+PRODUCTS[p]+'.');
 }catch(err){status($('save-status'),readable(err),true);}
 finally{b.disabled=false;s.elements.app.disabled=false;}
};
