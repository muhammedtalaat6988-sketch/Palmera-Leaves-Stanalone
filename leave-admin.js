(() => {
"use strict";
const cfg=window.APP_CONFIG,db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
const $=id=>document.getElementById(id);
let staff=[],types=[];
const msg=(s)=>{const el=$("leaveMsg");if(el)el.textContent=s;};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function mount(){
 const area=$("adminArea");if(!area||$("leaveManager"))return;
 const root=document.createElement("section");root.id="leaveManager";root.innerHTML=`
 <div class="tabs" style="margin-top:24px"><button type="button" data-view="new">طلب إجازة</button><button type="button" data-view="queue">مراجعة الطلبات</button><button type="button" data-view="balances">الأرصدة</button></div>
 <div id="leaveMsg" class="message" role="status"></div>
 <section id="leaveNew"><h2>تسجيل طلب إجازة لموظف</h2><form id="leaveForm" class="form-grid">
 <label>الموظف<select id="leaveEmp" required><option value="">اختر الموظف</option></select></label>
 <label>نوع الإجازة<select id="leaveType" required><option value="">اختر النوع</option></select></label>
 <label>من تاريخ<input id="leaveFrom" type="date" required></label><label>إلى تاريخ<input id="leaveTo" type="date" required></label>
 <label>عدد الأيام<input id="leaveDays" type="number" min=".5" step=".5" required></label><label>السبب<input id="leaveReason" maxlength="500"></label><button class="wide" type="submit">حفظ الطلب</button></form></section>
 <section id="leaveQueue" class="hidden"><h2>طلبات الإجازة</h2><div id="leaveRequests" class="employee-list">جارٍ التحميل…</div></section>
 <section id="leaveBalances" class="hidden"><h2>أرصدة الموظفين</h2><div id="leaveBalanceRows" class="employee-list">جارٍ التحميل…</div></section>`;
 area.append(root);
 root.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>{["new","queue","balances"].forEach(v=>$("leave"+({new:"New",queue:"Queue",balances:"Balances"}[v])).classList.toggle("hidden",v!==b.dataset.view));}));
 $("leaveForm").addEventListener("submit",saveRequest);
}
async function init(){
 const {data:{session}}=await db.auth.getSession();if(!session)return;
 const {data:p}=await db.from("profiles").select("role,must_change_password").eq("id",session.user.id).maybeSingle();
 if(!p||p.role!=="admin"||p.must_change_password)return;
 mount();
 const [e,c]=await Promise.all([
  db.from("employees").select("id,full_name,department").eq("is_active",true).order("full_name"),
  db.from("leave_categories").select("id,code,name").eq("is_active",true).order("code")
 ]);
 if(e.error||c.error){msg("لم يتم تشغيل جداول الإجازات بعد. يلزم تنفيذ ملف supabase/leave-management.sql في Supabase SQL Editor.");return;}
 staff=e.data||[];types=c.data||[];
 staff.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.full_name+(x.department?" · "+x.department:"");$("leaveEmp").append(o);});
 types.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.code+" - "+x.name;$("leaveType").append(o);});
 await Promise.all([loadRequests(),loadBalances()]);
}
async function saveRequest(ev){
 ev.preventDefault();const from=$("leaveFrom").value,to=$("leaveTo").value,days=Number($("leaveDays").value);
 if(to<from)return msg("تاريخ النهاية يجب ألا يسبق البداية.");
 if(!days||days<=0)return msg("أدخل عدد أيام صحيح.");
 const {data:{user}}=await db.auth.getUser();
 const {error}=await db.from("leave_requests").insert({employee_id:$("leaveEmp").value,category_id:Number($("leaveType").value),start_date:from,end_date:to,days,reason:$("leaveReason").value.trim()||null,requested_by:user.id});
 if(error)return msg("تعذر حفظ الطلب: "+error.message);
 $("leaveForm").reset();msg("تم تسجيل الطلب بنجاح.");await loadRequests();
}
async function loadRequests(){
 const box=$("leaveRequests");if(!box)return;box.textContent="جارٍ تحميل الطلبات…";
 const {data,error}=await db.from("leave_requests").select("id,employee_id,category_id,start_date,end_date,days,reason,status,employees(full_name),leave_categories(code,name)").order("created_at",{ascending:false});
 if(error){box.textContent="تعذر تحميل الطلبات: "+error.message;return;}box.replaceChildren();
 if(!data?.length){box.textContent="لا توجد طلبات حتى الآن.";return;}
 data.forEach(r=>{const el=document.createElement("article");el.className="request-item";
 const status=({pending:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض",cancelled:"ملغي"})[r.status]||r.status;
 el.innerHTML=`<strong>${esc(r.employees?.full_name)} · ${esc(r.leave_categories?.name)}</strong><small>${esc(r.start_date)} إلى ${esc(r.end_date)} · ${esc(r.days)} يوم · ${esc(r.reason||"بدون سبب")}</small><span>${status}</span>`;
 if(r.status==="pending"){const actions=document.createElement("div");actions.className="actions";[["موافقة","approved"],["رفض","rejected"]].forEach(([label,state])=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.className=state==="rejected"?"secondary":"";b.onclick=()=>decide(r,state,b);actions.append(b);});el.append(actions);}box.append(el);
 });
}
async function decide(r,status,button){
 button.disabled=true;
 if(status==="approved"){
  const {data:b,error}=await db.from("employee_leave_balances").select("id,carryover,accrued,used").eq("employee_id",r.employee_id).eq("category_id",r.category_id).maybeSingle();
  if(error||!b){msg("لا يوجد رصيد مُعد لهذا الموظف ونوع الإجازة.");button.disabled=false;return;}
  const available=Number(b.carryover)+Number(b.accrued)-Number(b.used);
  if(available<Number(r.days)){msg("الرصيد المتاح غير كافٍ. المتاح: "+available+" يوم.");button.disabled=false;return;}
  const {error:be}=await db.from("employee_leave_balances").update({used:Number(b.used)+Number(r.days),updated_at:new Date().toISOString()}).eq("id",b.id);
  if(be){msg("تعذر تحديث الرصيد: "+be.message);button.disabled=false;return;}
  const {error:te}=await db.from("leave_balance_transactions").insert({employee_id:r.employee_id,category_id:r.category_id,request_id:r.id,transaction_type:"usage",amount:Number(r.days),note:"خصم إجازة معتمدة"});
  if(te){msg("حدث خطأ في تسجيل حركة الرصيد؛ راجع الرصيد قبل اعتماد طلب آخر: "+te.message);button.disabled=false;return;}
 }
 const {data:{user}}=await db.auth.getUser();
 const {error}=await db.from("leave_requests").update({status,decided_by:user.id,decided_at:new Date().toISOString()}).eq("id",r.id).eq("status","pending");
 if(error){msg("تعذر تحديث حالة الطلب: "+error.message+"؛ راجع الرصيد إذا كانت الموافقة.");button.disabled=false;return;}
 msg(status==="approved"?"تمت الموافقة وخصم الأيام.":"تم رفض الطلب.");await loadRequests();await loadBalances();
}
async function loadBalances(){
 const box=$("leaveBalanceRows");if(!box)return;box.textContent="جارٍ تحميل الأرصدة…";
 const {data,error}=await db.from("employee_leave_balances").select("carryover,accrued,used,employees(full_name),leave_categories(code,name)").order("employee_id");
 if(error){box.textContent="تعذر تحميل الأرصدة: "+error.message;return;}box.replaceChildren();
 if(!data?.length){box.textContent="لا توجد أرصدة مسجلة.";return;}
 data.forEach(b=>{const el=document.createElement("div");el.className="employee-item";const available=Number(b.carryover)+Number(b.accrued)-Number(b.used);el.innerHTML=`<div><strong>${esc(b.employees?.full_name)} · فئة ${esc(b.leave_categories?.code)}</strong><small>ترحيل: ${esc(b.carryover)} · مستحق: ${esc(b.accrued)} · مستخدم: ${esc(b.used)} · متاح: ${available}</small></div>`;box.append(el);});
}
db.auth.onAuthStateChange(()=>setTimeout(init,100));init();
})();