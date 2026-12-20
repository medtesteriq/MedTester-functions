export const PRODUCTS = {family: 'طب الأسرة', oncology: 'الأورام'};
export const TERMS = {1:'شهر واحد',6:'٦ أشهر',12:'سنة كاملة'};
export const durations=[1,6,12];
export function addMonths(start, months){
 const d=new Date(start), day=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
 const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);
 d.setUTCDate(Math.min(day,last.getUTCDate()));return d.valueOf();
}
export const nameStatus = {pending:'بانتظار المراجعة',approved:'تمت الموافقة',rejected:'مرفوض'};
export const money = n => new Intl.NumberFormat('ar-IQ').format(n)+' د.ع';
export const date = n => n ? new Intl.DateTimeFormat('ar-IQ',{dateStyle:'medium',timeZone:'Asia/Baghdad'}).format(new Date(n)) : '—';
export const el = (tag, text='', cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
export function status(node,text,err=false){node.textContent=text;node.classList.toggle('error',err);}
export function cleanUsername(input){
 const s=typeof input==='string'?input.normalize('NFC').trim():'';
 if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}._-]*$/u.test(s)||[...s].length<3||[...s].length>32)
   throw Error('اكتب اسم مستخدم من ٣ إلى ٣٢ حرف أو رقم، بدون مسافات.');
 return s;
}
export function safeImage(data){return typeof data==='string' && data.length<=350000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data);}
export async function raster(file, {qr=false}={}){
 if(!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>8*1024*1024) throw Error('اختار صورة JPG أو PNG أو WebP بحجم ما يتجاوز ٨ ميغابايت.');
 let image;try{image=await createImageBitmap(file);}catch{throw Error('تعذر قراءة الصورة. جرّب ملف ثاني.');}
 try{
  if(image.width*image.height>32000000 || !image.width || !image.height)throw Error('أبعاد الصورة أكبر من المسموح.');
  const factor=Math.min(1,(qr?800:1200)/Math.max(image.width,image.height));const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(image.width*factor));c.height=Math.max(1,Math.round(image.height*factor));const ctx=c.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
  const data=qr?c.toDataURL('image/png'):c.toDataURL('image/jpeg',.75);
  if(!safeImage(data)||(qr && data.length>180000))throw Error(qr?'صورة QR كبيرة. استخدم صورة أوضح وأبسط.':'الوصل كبير بعد المعالجة. قص الحواف الزائدة وحاول مرة ثانية.');
  return data;
 }finally{image.close();}
}
export function readable(e){if(e?.code==='permission-denied')return 'ما عندك صلاحية لهالإجراء.';if(e?.code?.startsWith('auth/'))return 'تعذر تسجيل الدخول. راجع البريد وكلمة المرور أو جرّب الاستعادة.';return e?.message&&!e.code?e.message:'تعذر إكمال العملية. تأكد من الاتصال وحاول مرة ثانية.';}
