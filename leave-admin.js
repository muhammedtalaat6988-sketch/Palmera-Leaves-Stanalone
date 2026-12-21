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
 <section id="leaveBalances" class="hidden"><h2>إعداد رصيد موظف</h2>
 <form id="balanceForm" class="form-grid">
 <label>الموظف<select id="balanceEmp" required><option value="">اختر الموظف</option></select></label>
 <label>نوع الإجازة<select id="balanceType" required><option value="">اختر النوع</option></select></label>
 <label>الرصيد المرحّل<input id="balanceCarry" type="number" min="0" step=".01" value="0" required></label>
 <label>الرصيد المستحق الحالي<input id="balanceAccrued" type="number" min="0" step=".01" value="0" required></label>
 <button class="wide" type="submit">حفظ الرصيد</button></form>
 <p class="muted">أدخل الترحيل والاستحقاق الفعليين. لا يحسب النظام استحقاقًا تلقائيًا قبل ضبط قواعد كل فئة.</p>
 <h2>أرصدة الموظفين</h2><div id="leaveBalanceRows" class="employee-list">جارٍ التحميل…</div></section>`;
 area.append(root);
 root.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>{["new","queue","balances"].forEach(v=>$("leave"+({new:"New",queue:"Queue",balances:"Balances"}[v])).classList.toggle("hidden",v!==b.dataset.view));}));
 $("leaveForm").addEventListener("submit",saveRequest);
 $("balanceForm").addEventListener("submit",saveBalance);
}
function fillEmployeeOptions(){
 ["leaveEmp","balanceEmp"].forEach(id=>{const el=$(id);if(!el)return;const selected=el.value;el.replaceChildren(new Option("اختر الموظف",""));staff.forEach(x=>{const o=new Option(x.full_name+(x.department?" · "+x.department:""),x.id);el.append(o);});if(staff.some(x=>x.id===selected))el.value=selected;});
}
async function refreshStaff(){
 const {data,error}=await db.from("employees").select("id,full_name,department").eq("is_active",true).order("full_name");
 if(error){msg("تعذر تحديث قائمة الموظفين: "+error.message);return;}staff=data||[];fillEmployeeOptions();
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
 fillEmployeeOptions();
 types.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.code+" - "+x.name;$("leaveType").append(o);const b=o.cloneNode(true);$("balanceType").append(b);});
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
 const {error}=await db.rpc("review_leave_request",{p_request_id:r.id,p_approve:status==="approved",p_note:null});
 if(error){msg("تعذر مراجعة الطلب: "+error.message);button.disabled=false;return;}
 msg(status==="approved"?"تمت الموافقة وخصم الأيام وتسجيل الحركة معاً.":"تم رفض الطلب.");
 await loadRequests();await loadBalances();
}
async function saveBalance(ev){
 ev.preventDefault();
 const employee_id=$("balanceEmp").value,category_id=Number($("balanceType").value);
 const carryover=Number($("balanceCarry").value),accrued=Number($("balanceAccrued").value);
 if(carryover<0||accrued<0)return msg("لا يمكن إدخال رصيد سالب.");
 const {data:existing,error:findError}=await db.from("employee_leave_balances").select("id,carryover,accrued,used").eq("employee_id",employee_id).eq("category_id",category_id).maybeSingle();
 if(findError)return msg("تعذر قراءة الرصيد: "+findError.message);
 let result;
 if(existing){
  result=await db.from("employee_leave_balances").update({carryover,accrued,updated_at:new Date().toISOString()}).eq("id",existing.id);
 }else{
  result=await db.from("employee_leave_balances").insert({employee_id,category_id,carryover,accrued,used:0});
 }
 if(result.error)return msg("تعذر حفظ الرصيد: "+result.error.message);
 const {data:{user}}=await db.auth.getUser();
 const carryDelta=carryover-Number(existing?.carryover||0), accruedDelta=accrued-Number(existing?.accrued||0);
 const movements=[];
 if(carryDelta!==0)movements.push({employee_id,category_id,transaction_type:"adjustment",amount:carryDelta,note:"تعديل الرصيد المرحّل",created_by:user.id});
 if(accruedDelta!==0)movements.push({employee_id,category_id,transaction_type:"adjustment",amount:accruedDelta,note:"تعديل الرصيد المستحق",created_by:user.id});
 if(movements.length){
  const {error:logError}=await db.from("leave_balance_transactions").insert(movements);
  if(logError)return msg("تم حفظ الرصيد لكن تعذر تسجيل الحركة: "+logError.message);
 }
 $("balanceForm").reset();$("balanceCarry").value="0";$("balanceAccrued").value="0";
 msg("تم حفظ الرصيد.");await loadBalances();
}
async function loadBalances(){
 const box=$("leaveBalanceRows");if(!box)return;box.textContent="جارٍ تحميل الأرصدة…";
 const {data,error}=await db.from("employee_leave_balances").select("carryover,accrued,used,employees(full_name),leave_categories(code,name)").order("employee_id");
 if(error){box.textContent="تعذر تحميل الأرصدة: "+error.message;return;}box.replaceChildren();
 if(!data?.length){box.textContent="لا توجد أرصدة مسجلة.";return;}
 data.forEach(b=>{const el=document.createElement("div");el.className="employee-item";const available=Number(b.carryover)+Number(b.accrued)-Number(b.used);el.innerHTML=`<div><strong>${esc(b.employees?.full_name)} · فئة ${esc(b.leave_categories?.code)}</strong><small>ترحيل: ${esc(b.carryover)} · مستحق: ${esc(b.accrued)} · مستخدم: ${esc(b.used)} · متاح: ${available}</small></div>`;box.append(el);});
}
window.addEventListener("palmera:employees-updated",refreshStaff);
db.auth.onAuthStateChange(()=>setTimeout(init,100));init();
})();