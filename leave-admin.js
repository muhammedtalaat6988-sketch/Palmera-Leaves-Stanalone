(() => {
"use strict";
const cfg=window.APP_CONFIG,db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
const $=id=>document.getElementById(id);
let staff=[],types=[],requestRecords=[],activeRole="employee",initializedAdminUser=null;
const msg=(s)=>{const el=$("leaveMsg");if(el)el.textContent=s;};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function mount(){
 const area=$("adminArea");if(!area||$("leaveManager"))return;
 const shortcuts=area.querySelector(".dashboard-shortcuts");if(!shortcuts)return;
 const toggle=document.createElement("button");toggle.type="button";toggle.className="shortcut-button";toggle.id="toggleLeaveManagement";toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-controls","leaveManagementPanel");
 toggle.innerHTML='<span class="shortcut-icon">📅</span><span><strong>إدارة الإجازات</strong><small>تسجيل الطلبات ومراجعتها وإدارة الأرصدة والتقارير</small></span><span class="shortcut-arrow">⌄</span>';shortcuts.append(toggle);
 const panel=document.createElement("section");panel.id="leaveManagementPanel";panel.className="employee-management hidden";
 const panelHead=document.createElement("div");panelHead.className="section-title";panelHead.innerHTML='<div><h2>إدارة الإجازات</h2><p class="muted">متابعة طلبات الإجازات والأرصدة وسجل الحركات.</p></div>';
 const close=document.createElement("button");close.type="button";close.className="secondary";close.textContent="إغلاق";close.id="closeLeaveManagement";panelHead.append(close);
 const root=document.createElement("div");root.id="leaveManager";root.innerHTML=`
 <div class="tabs" style="margin-top:24px"><button type="button" data-view="new">تسجيل طلب لموظف</button><button type="button" data-view="queue">مراجعة الطلبات</button><button type="button" data-view="balances">الأرصدة</button><button type="button" data-view="transactions">حركات الأرصدة</button><button type="button" data-view="categories" id="categorySettingsTab">إعداد أنواع الإجازات</button></div>
 <div id="leaveMsg" class="message" role="status"></div>
 <section id="leaveNew"><h2>تسجيل طلب إجازة لموظف</h2><form id="leaveForm" class="form-grid">
 <label>الموظف<select id="leaveEmp" required><option value="">اختر الموظف</option></select></label>
 <label>نوع الإجازة<select id="leaveType" required><option value="">اختر النوع</option></select></label>
 <label>من تاريخ<input id="leaveFrom" type="date" required></label><label>إلى تاريخ<input id="leaveTo" type="date" required></label>
 <label>عدد الأيام<input id="leaveDays" type="number" min=".5" step=".5" required></label><label>السبب<input id="leaveReason" maxlength="500"></label><button class="wide" type="submit">حفظ الطلب</button></form></section>
 <section id="leaveQueue" class="hidden"><div class="report-head"><h2>طلبات الإجازة</h2><div class="report-actions"><button type="button" class="secondary" id="exportRequests">تصدير Excel</button><button type="button" class="secondary" id="printRequests">طباعة</button></div></div><div class="request-overview"><article><span>كل الطلبات</span><strong id="requestCountAll">—</strong></article><article><span>قيد المراجعة</span><strong id="requestCountPending">—</strong></article><article><span>تمت الموافقة</span><strong id="requestCountApproved">—</strong></article></div><div class="employee-tools request-tools"><label>بحث في الطلبات<input id="requestSearch" type="search" placeholder="اسم الموظف أو نوع الإجازة..." autocomplete="off"></label><label>حالة الطلب<select id="requestStatusFilter"><option value="all">كل الحالات</option><option value="pending">قيد المراجعة</option><option value="approved">مقبول</option><option value="rejected">مرفوض</option><option value="cancelled">ملغي</option></select></label></div><div id="leaveRequests" class="employee-list">جارٍ التحميل…</div></section>
 <section id="leaveBalances" class="hidden"><h2>إعداد رصيد موظف</h2>
 <form id="balanceForm" class="form-grid">
 <label>الموظف<select id="balanceEmp" required><option value="">اختر الموظف</option></select></label>
 <label>نوع الإجازة<select id="balanceType" required><option value="">اختر النوع</option></select></label>
 <label>الرصيد المرحّل<input id="balanceCarry" type="number" min="0" step=".01" value="0" required></label>
 <label>الرصيد المستحق الحالي<input id="balanceAccrued" type="number" min="0" step=".01" value="0" required></label>
 <button class="wide" type="submit">حفظ الرصيد</button></form>
 <p class="muted">أدخل رصيد الترحيل فقط عند الحاجة. بعد ضبط الاستحقاق الشهري لكل فئة، يضيفه النظام تلقائيًا في أول كل شهر بدءًا من الشهر التالي لإضافة الموظف.</p>
 <div class="report-head"><h2>أرصدة الموظفين</h2><div class="report-actions"><button type="button" class="secondary" id="exportBalances">تصدير Excel</button><button type="button" class="secondary" id="printBalances">طباعة</button></div></div><div id="leaveBalanceRows" class="employee-list">جارٍ التحميل…</div></section><section id="leaveTransactions" class="hidden"><div class="report-head"><h2>سجل حركات الأرصدة</h2><div class="report-actions"><button type="button" class="secondary" id="exportTransactions">تصدير Excel</button><button type="button" class="secondary" id="printTransactions">طباعة</button></div></div><div id="leaveTransactionRows" class="employee-list">جارٍ التحميل…</div></section><section id="leaveCategories" class="hidden"><h2>إعداد أنواع الإجازات والاستحقاق الشهري</h2><p class="muted">الاستحقاق الشهري يبدأ من أول الشهر التالي لتاريخ إضافة الموظف. لا يُستخدم تاريخ التعيين.</p><div id="categorySettingsRows" class="employee-list">جارٍ التحميل…</div></section>`;
 panel.append(panelHead,root);area.append(panel);
 const setPanel=open=>{panel.classList.toggle("hidden",!open);toggle.setAttribute("aria-expanded",String(open));toggle.querySelector(".shortcut-arrow").textContent=open?"⌃":"⌄";if(open)panel.scrollIntoView({behavior:"smooth",block:"start"});};
 toggle.addEventListener("click",()=>setPanel(panel.classList.contains("hidden")));close.addEventListener("click",()=>setPanel(false));
 $("dashboardViewRequests").addEventListener("click",()=>{setPanel(true);showView("queue");});
 const viewMap={new:"leaveNew",queue:"leaveQueue",balances:"leaveBalances",transactions:"leaveTransactions",categories:"leaveCategories"};
 const viewButtons=[...root.querySelectorAll("[data-view]")];
 const showView=view=>{Object.entries(viewMap).forEach(([key,id])=>$(id).classList.toggle("hidden",key!==view));viewButtons.forEach(button=>{const active=button.dataset.view===view;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));});};
 viewButtons.forEach(button=>button.addEventListener("click",()=>showView(button.dataset.view)));
 showView("queue");
 $("leaveForm").addEventListener("submit",saveRequest);
 $("balanceForm").addEventListener("submit",saveBalance);
 $("requestSearch").addEventListener("input",renderRequests);
 $("requestStatusFilter").addEventListener("change",renderRequests);
 $("exportRequests").addEventListener("click",()=>exportReport("requests"));
 $("printRequests").addEventListener("click",()=>printReport("requests"));
 $("exportBalances").addEventListener("click",()=>exportReport("balances"));
 $("printBalances").addEventListener("click",()=>printReport("balances"));
 $("exportTransactions").addEventListener("click",()=>exportReport("transactions"));
 $("printTransactions").addEventListener("click",()=>printReport("transactions"));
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
 if(!p||p.must_change_password)return;
 if(p.role==="employee"){await initEmployee(session.user);return;}
 if(!["admin","department_manager"].includes(p.role))return;
 activeRole=p.role;
 if(initializedAdminUser===session.user.id){await Promise.all([refreshStaff(),loadRequests(),loadBalances(),loadTransactions()]);return;}
 initializedAdminUser=session.user.id;
 mount();
 const employeePanel=$("employeeManagementPanel"),employeeToggle=$("toggleEmployeeManagement");
 const setEmployeePanel=open=>{employeePanel.classList.toggle("hidden",!open);employeeToggle.setAttribute("aria-expanded",String(open));employeeToggle.querySelector(".shortcut-arrow").textContent=open?"⌃":"⌄";if(open)employeePanel.scrollIntoView({behavior:"smooth",block:"start"});};
 employeeToggle.addEventListener("click",()=>setEmployeePanel(employeePanel.classList.contains("hidden")));
 $("closeEmployeeManagement").addEventListener("click",()=>setEmployeePanel(false));
 $("categorySettingsTab").classList.toggle("hidden",activeRole!=="admin");
 const [e,c]=await Promise.all([
  db.from("employees").select("id,full_name,department").eq("is_active",true).order("full_name"),
  db.from("leave_categories").select("id,code,name,annual_entitlement,monthly_accrual").eq("is_active",true).order("code")
 ]);
 if(e.error||c.error){msg("لم يتم تشغيل جداول الإجازات بعد. يلزم تنفيذ ملف supabase/leave-management.sql في Supabase SQL Editor.");return;}
 staff=e.data||[];types=c.data||[];
 fillEmployeeOptions();
 $("leaveType").replaceChildren(new Option("اختر النوع",""));
 $("balanceType").replaceChildren(new Option("اختر النوع",""));
 types.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.code+" - "+x.name;$("leaveType").append(o);const b=o.cloneNode(true);$("balanceType").append(b);});
 await Promise.all([loadRequests(),loadBalances(),loadTransactions()]);
 if(activeRole==="admin") renderCategorySettings();
}

function renderCategorySettings(){
 const box=$("categorySettingsRows");if(!box)return;box.replaceChildren();
 types.forEach(x=>{
  const row=document.createElement("article");row.className="request-item";
  const title=document.createElement("strong");title.textContent="الفئة "+x.code;
  const name=document.createElement("label");name.textContent="اسم النوع";
  const nameInput=document.createElement("input");nameInput.value=x.name;nameInput.maxLength=100;name.append(nameInput);
  const annual=document.createElement("label");annual.textContent="الاستحقاق السنوي";
  const annualInput=document.createElement("input");annualInput.type="number";annualInput.min="0";annualInput.step=".01";annualInput.value=x.annual_entitlement;annual.append(annualInput);
  const monthly=document.createElement("label");monthly.textContent="الاستحقاق الشهري";
  const monthlyInput=document.createElement("input");monthlyInput.type="number";monthlyInput.min="0";monthlyInput.step=".0001";monthlyInput.value=x.monthly_accrual;monthly.append(monthlyInput);
  const save=document.createElement("button");save.type="button";save.textContent="حفظ إعدادات الفئة";
  save.addEventListener("click",async()=>{
   const av=Number(annualInput.value),mv=Number(monthlyInput.value),nm=nameInput.value.trim();
   if(!nm||av<0||mv<0||!Number.isFinite(av)||!Number.isFinite(mv)){msg("راجع اسم الفئة وقيم الاستحقاق.");return;}
   save.disabled=true;
   const {error}=await db.from("leave_categories").update({name:nm,annual_entitlement:av,monthly_accrual:mv}).eq("id",x.id);
   save.disabled=false;
   if(error){msg("تعذر حفظ إعدادات الفئة: "+error.message);return;}
   x.name=nm;x.annual_entitlement=av;x.monthly_accrual=mv;
   msg("تم حفظ إعدادات الفئة "+x.code+".");
   const opts=document.querySelectorAll("#leaveType option,#balanceType option,#myLeaveType option");
   opts.forEach(o=>{if(o.value===String(x.id))o.textContent=x.code+" - "+nm;});
  });
  row.append(title,name,annual,monthly,save);box.append(row);
 });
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

function csvCell(value){return '"'+String(value??"").replace(/"/g,'""')+'"';}
function downloadCsv(filename,headers,rows){
 const csv="\uFEFF"+[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
}
async function reportData(kind){
 if(kind==="requests"){
  const {data,error}=await db.from("leave_requests").select("start_date,end_date,days,reason,status,employees(full_name,department),leave_categories(code,name)").order("created_at",{ascending:false});
  if(error)throw error;
  const rows=(data||[]).map(x=>[x.employees?.full_name,x.employees?.department,x.leave_categories?.code,x.leave_categories?.name,x.start_date,x.end_date,x.days,({pending:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض",cancelled:"ملغي"})[x.status]||x.status,x.reason||""]);
  return {title:"تقرير طلبات الإجازات",headers:["الموظف","القسم","كود الفئة","نوع الإجازة","من تاريخ","إلى تاريخ","عدد الأيام","الحالة","السبب"],rows};
 }
 if(kind==="transactions"){
  const {data,error}=await db.from("leave_balance_transactions").select("transaction_type,amount,note,created_at,employees(full_name,department),leave_categories(code,name)").order("created_at",{ascending:false}).limit(500);
  if(error)throw error;
  const labels={opening:"رصيد افتتاحي",carryover:"ترحيل",accrual:"استحقاق",usage:"خصم إجازة",reversal:"عكس حركة",adjustment:"تسوية"};
  return {title:"تقرير حركات أرصدة الإجازات",headers:["الموظف","القسم","نوع الإجازة","نوع الحركة","الكمية","الملاحظة","التاريخ"],rows:(data||[]).map(x=>[x.employees?.full_name,x.employees?.department,x.leave_categories?.name,labels[x.transaction_type]||x.transaction_type,x.amount,x.note,new Date(x.created_at).toLocaleString("ar-EG")])};
 }
 const {data,error}=await db.from("employee_leave_balances").select("carryover,accrued,used,employees(full_name,department),leave_categories(code,name)").order("employee_id");
 if(error)throw error;
 const rows=(data||[]).map(x=>[x.employees?.full_name,x.employees?.department,x.leave_categories?.code,x.leave_categories?.name,x.carryover,x.accrued,x.used,Number(x.carryover)+Number(x.accrued)-Number(x.used)]);
 return {title:"تقرير أرصدة الإجازات",headers:["الموظف","القسم","كود الفئة","نوع الإجازة","الرصيد المرحّل","الرصيد المستحق","المستخدم","المتاح"],rows};
}
async function exportReport(kind){
 try{const r=await reportData(kind);downloadCsv(({requests:"طلبات-الإجازات.csv",balances:"أرصدة-الإجازات.csv",transactions:"حركات-أرصدة-الإجازات.csv"})[kind]||"تقرير-الإجازات.csv",r.headers,r.rows);msg("تم تجهيز ملف Excel بصيغة CSV وبدعم اللغة العربية.");}
 catch(e){msg("تعذر تصدير التقرير: "+e.message);}
}
async function printReport(kind){
 const w=window.open("","_blank");
 if(!w){msg("اسمح بفتح النوافذ المنبثقة للطباعة ثم حاول مرة أخرى.");return;}
 w.document.write("<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><title>جارٍ تجهيز التقرير</title><body style='font-family:Tahoma,Arial;padding:24px'>جارٍ تجهيز التقرير للطباعة…</body></html>");
 try{
  const r=await reportData(kind),table="<table><thead><tr>"+r.headers.map(x=>"<th>"+esc(x)+"</th>").join("")+"</tr></thead><tbody>"+r.rows.map(row=>"<tr>"+row.map(x=>"<td>"+esc(x)+"</td>").join("")+"</tr>").join("")+"</tbody></table>";
  w.document.open();
  w.document.write("<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><title>"+esc(r.title)+"</title><style>body{font-family:Tahoma,Arial;padding:24px;color:#17312d}h1{font-size:22px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #999;padding:7px;text-align:right}th{background:#e9f1ec}@media print{body{padding:0}tr{break-inside:avoid}}</style><h1>"+esc(r.title)+"</h1><p>تاريخ الطباعة: "+new Date().toLocaleDateString("ar-EG")+"</p>"+table+"<script>window.onload=()=>window.print()<\\/script></html>");
  w.document.close();msg("تم فتح نسخة الطباعة.");
 }catch(e){w.close();msg("تعذرت الطباعة: "+e.message);}
}
function renderRequests(){
 const box=$("leaveRequests");if(!box)return;
 const query=($("requestSearch")?.value||"").trim().toLocaleLowerCase("ar");
 const statusFilter=$("requestStatusFilter")?.value||"all";
 const count=status=>requestRecords.filter(x=>status==="all"||x.status===status).length;
 $("requestCountAll").textContent=String(requestRecords.length);
 $("requestCountPending").textContent=String(count("pending"));
 $("requestCountApproved").textContent=String(count("approved"));
 if($("dashboardPendingCount"))$("dashboardPendingCount").textContent=String(count("pending"));
 if($("dashboardApprovedCount"))$("dashboardApprovedCount").textContent=String(count("approved"));
 const dashboardList=$("dashboardPendingList");
 if(dashboardList){
  dashboardList.replaceChildren();
  const pending=requestRecords.filter(x=>x.status==="pending").slice(0,5);
  if(!pending.length){const empty=document.createElement("p");empty.className="empty-state";empty.textContent="لا توجد طلبات معلقة حاليًا.";dashboardList.append(empty);}
  pending.forEach(r=>{
   const item=document.createElement("article");item.className="dashboard-pending-item";
   const details=document.createElement("div");
   const name=document.createElement("strong");name.textContent=r.employees?.full_name||"موظف";
   const meta=document.createElement("small");meta.textContent=(r.leave_categories?.name||"إجازة")+" · "+r.start_date+" إلى "+r.end_date+" · "+r.days+" يوم";
   details.append(name,meta);
   const action=document.createElement("button");action.type="button";action.className="secondary";action.textContent="مراجعة";action.addEventListener("click",()=>{$("dashboardViewRequests").click();});
   item.append(details,action);dashboardList.append(item);
  });
 }
 const labels={pending:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض",cancelled:"ملغي"};
 const rows=requestRecords.filter(r=>{
  const hay=[r.employees?.full_name,r.leave_categories?.name,r.reason,r.start_date,r.end_date].join(" ").toLocaleLowerCase("ar");
  return hay.includes(query)&&(statusFilter==="all"||r.status===statusFilter);
 });
 box.replaceChildren();
 if(!rows.length){const empty=document.createElement("p");empty.className="empty-state";empty.textContent=requestRecords.length?"لا توجد طلبات مطابقة للبحث أو الحالة المحددة.":"لا توجد طلبات حتى الآن.";box.append(empty);return;}
 rows.forEach(r=>{
  const el=document.createElement("article");el.className="request-item";
  const status=labels[r.status]||r.status;
  el.innerHTML=`<strong>${esc(r.employees?.full_name)} · ${esc(r.leave_categories?.name)}</strong><small>${esc(r.start_date)} إلى ${esc(r.end_date)} · ${esc(r.days)} يوم · ${esc(r.reason||"بدون سبب")}</small><span>${status}</span>`;
  if(r.status==="pending"){
   const actions=document.createElement("div");actions.className="actions";
   [["موافقة","approved"],["رفض","rejected"]].forEach(([label,state])=>{
    const b=document.createElement("button");b.type="button";b.textContent=label;b.className=state==="rejected"?"secondary":"";
    b.onclick=()=>decide(r,state,b);actions.append(b);
   });
   el.append(actions);
  }
  box.append(el);
 });
}
async function loadRequests(){
 const box=$("leaveRequests");if(!box)return;box.textContent="جارٍ تحميل الطلبات…";
 const {data,error}=await db.from("leave_requests").select("id,employee_id,category_id,start_date,end_date,days,reason,status,employees(full_name),leave_categories(code,name)").order("created_at",{ascending:false});
 if(error){box.textContent="تعذر تحميل الطلبات: "+error.message;return;}
 requestRecords=data||[];renderRequests();
}
async function decide(r,status,button){
 button.disabled=true;
 const note=window.prompt(status==="approved"?"ملاحظة الموافقة (اختياري):":"سبب الرفض (اختياري):","");
 const {error}=await db.rpc("review_leave_request",{p_request_id:r.id,p_approve:status==="approved",p_note:note||null});
 if(error){msg("تعذر مراجعة الطلب: "+error.message);button.disabled=false;return;}
 msg(status==="approved"?"تمت الموافقة وخصم الأيام وتسجيل الحركة معاً.":"تم رفض الطلب.");
 await loadRequests();await loadBalances();await loadTransactions();
}
async function saveBalance(ev){
 ev.preventDefault();
 const employee_id=$("balanceEmp").value,category_id=Number($("balanceType").value);
 const carryover=Number($("balanceCarry").value),accrued=Number($("balanceAccrued").value);
 if(carryover<0||accrued<0)return msg("لا يمكن إدخال رصيد سالب.");
 const {error}=await db.rpc("set_employee_leave_balance",{p_employee_id:employee_id,p_category_id:category_id,p_carryover:carryover,p_accrued:accrued});
 if(error)return msg("تعذر حفظ الرصيد: "+error.message);
 $("balanceForm").reset();$("balanceCarry").value="0";$("balanceAccrued").value="0";
 msg("تم حفظ الرصيد وتسجيل حركاته معاً.");await loadBalances();
}
async function loadBalances(){
 const box=$("leaveBalanceRows");if(!box)return;box.textContent="جارٍ تحميل الأرصدة…";
 const {data,error}=await db.from("employee_leave_balances").select("carryover,accrued,used,employees(full_name),leave_categories(code,name)").order("employee_id");
 if(error){box.textContent="تعذر تحميل الأرصدة: "+error.message;return;}box.replaceChildren();
 if(!data?.length){box.textContent="لا توجد أرصدة مسجلة.";return;}
 data.forEach(b=>{const el=document.createElement("div");el.className="employee-item";const available=Number(b.carryover)+Number(b.accrued)-Number(b.used);el.innerHTML=`<div><strong>${esc(b.employees?.full_name)} · فئة ${esc(b.leave_categories?.code)}</strong><small>ترحيل: ${esc(b.carryover)} · مستحق: ${esc(b.accrued)} · مستخدم: ${esc(b.used)} · متاح: ${available}</small></div>`;box.append(el);});
}


async function loadTransactions(){
 const box=$("leaveTransactionRows");if(!box)return;box.textContent="جارٍ تحميل سجل الحركات…";
 const {data,error}=await db.from("leave_balance_transactions").select("transaction_type,amount,note,created_at,employees(full_name),leave_categories(code,name)").order("created_at",{ascending:false}).limit(500);
 if(error){box.textContent="تعذر تحميل سجل الحركات: "+error.message;return;}
 box.replaceChildren();if(!data?.length){box.textContent="لا توجد حركات رصيد مسجلة.";return;}
 const labels={opening:"رصيد افتتاحي",carryover:"ترحيل",accrual:"استحقاق",usage:"خصم إجازة",reversal:"عكس حركة",adjustment:"تسوية"};
 data.forEach(x=>{const el=document.createElement("div");el.className="employee-item";const d=new Date(x.created_at).toLocaleString("ar-EG");el.textContent=(x.employees?.full_name||"")+" · "+(x.leave_categories?.name||"")+" · "+(labels[x.transaction_type]||x.transaction_type)+" · "+x.amount+" يوم · "+(x.note||"بدون ملاحظة")+" · "+d;box.append(el);});
}

async function initEmployee(user){
 let root=$("employeeLeaveArea");
 if(!root){
  root=document.createElement("section");root.id="employeeLeaveArea";root.className="panel";
  $("homePanel").append(root);
 }
 if(root.dataset.ready==="1"&&root.dataset.userId===user.id){if(root.dataset.employeeId)await loadMyLeaveData(root.dataset.employeeId);return;}
 root.dataset.ready="1";root.dataset.userId=user.id;
 root.innerHTML=`
  <h2>حسابي الوظيفي</h2><div id="myEmployeeProfile" class="notice">جارٍ تحميل بيانات الموظف…</div><h2>خدمات الإجازات</h2><p id="myLeaveMsg" class="message" role="status"></p>
  <form id="myLeaveForm" class="form-grid">
   <label>نوع الإجازة<select id="myLeaveType" required><option value="">اختر النوع</option></select></label>
   <label>من تاريخ<input id="myLeaveFrom" type="date" required></label>
   <label>إلى تاريخ<input id="myLeaveTo" type="date" required></label>
   <label>عدد الأيام<input id="myLeaveDays" type="number" min=".5" step=".5" required></label>
   <label class="wide">السبب<input id="myLeaveReason" maxlength="500"></label>
   <button class="wide" type="submit">إرسال طلب الإجازة</button>
  </form>
  <h2>أرصدة إجازاتي</h2><div id="myLeaveBalances" class="employee-list">جارٍ التحميل…</div>
  <h2>طلباتي السابقة</h2><div id="myLeaveRequests" class="employee-list">جارٍ التحميل…</div><h2>سجل حركات رصيدي</h2><div id="myLeaveTransactions" class="employee-list">جارٍ التحميل…</div>`;
 const {data:employee,error:employeeError}=await db.from("employees").select("id,full_name,department,job_title,is_active").eq("auth_user_id",user.id).maybeSingle();
 if(employeeError||!employee){$("myLeaveMsg").textContent="حسابك غير مرتبط بملف موظف. راجع المدير العام."+(employeeError?" · "+employeeError.message:"");return;}
 root.dataset.employeeId=employee.id;
 $("myEmployeeProfile").textContent=employee.full_name+" · "+(employee.job_title||"")+(employee.department?" · قسم "+employee.department:"")+" · "+(employee.is_active?"موظف نشط":"الحساب موقوف");
 const {data:categories,error:categoryError}=await db.from("leave_categories").select("id,code,name").eq("is_active",true).order("code");
 if(categoryError){$("myLeaveMsg").textContent="تعذر تحميل أنواع الإجازات: "+categoryError.message;return;}
 (categories||[]).forEach(x=>$("myLeaveType").append(new Option(x.code+" - "+x.name,x.id)));
 $("myLeaveForm").addEventListener("submit",async ev=>{
  ev.preventDefault();
  const from=$("myLeaveFrom").value,to=$("myLeaveTo").value,days=Number($("myLeaveDays").value);
  if(to<from){$("myLeaveMsg").textContent="تاريخ النهاية يجب ألا يسبق البداية.";return;}
  if(!days||days<=0){$("myLeaveMsg").textContent="أدخل عدد أيام صحيح.";return;}
  const {error}=await db.from("leave_requests").insert({
   employee_id:employee.id,category_id:Number($("myLeaveType").value),
   start_date:from,end_date:to,days,reason:$("myLeaveReason").value.trim()||null,requested_by:user.id
  });
  if(error){$("myLeaveMsg").textContent="تعذر إرسال الطلب: "+error.message;return;}
  $("myLeaveForm").reset();$("myLeaveMsg").textContent="تم إرسال طلبك للمدير للمراجعة.";await loadMyLeaveData(employee.id);
 });
 await loadMyLeaveData(employee.id);
}
async function loadMyLeaveData(employeeId){
 const [b,r,t,c]=await Promise.all([
  db.from("employee_leave_balances").select("carryover,accrued,used,leave_categories(code,name)").eq("employee_id",employeeId),
  db.from("leave_requests").select("id,start_date,end_date,days,status,reason,decision_note,created_at,leave_categories(code,name)").eq("employee_id",employeeId).order("created_at",{ascending:false}),
  db.from("leave_balance_transactions").select("transaction_type,amount,note,created_at,leave_categories(code,name)").eq("employee_id",employeeId).order("created_at",{ascending:false}).limit(200),
  db.from("leave_categories").select("code,name").eq("is_active",true).order("code")
 ]);
 const balances=$("myLeaveBalances");balances.replaceChildren();
 if(b.error){balances.textContent="تعذر تحميل الأرصدة: "+b.error.message;}
 else if(c.error){balances.textContent="تعذر تحميل أنواع الإجازات: "+c.error.message;}
 else {
  const byCode=new Map((b.data||[]).map(x=>[String(x.leave_categories?.code),x]));
  (c.data||[]).forEach(cat=>{
   const x=byCode.get(String(cat.code))||{carryover:0,accrued:0,used:0};
   const el=document.createElement("div");el.className="employee-item";
   const available=Number(x.carryover)+Number(x.accrued)-Number(x.used);
   el.textContent=cat.code+" - "+cat.name+" · متاح "+available+" · مرحّل "+x.carryover+" · مستحق "+x.accrued+" · مستخدم "+x.used;
   balances.append(el);
  });
 }
 const requests=$("myLeaveRequests");requests.replaceChildren();
 if(r.error){requests.textContent="تعذر تحميل الطلبات: "+r.error.message;}
 else if(!r.data?.length){requests.textContent="لم ترسل طلبات بعد.";}
 else r.data.forEach(x=>{
  const el=document.createElement("div");el.className="employee-item";
  const state=({pending:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض",cancelled:"ملغي"})[x.status]||x.status;
  const info=document.createElement("div");
  info.textContent=(x.leave_categories?.name||"إجازة")+" · "+x.start_date+" إلى "+x.end_date+" · "+x.days+" يوم · "+state+(x.decision_note?" · ملاحظة الإدارة: "+x.decision_note:"");
  el.append(info);
  if(x.status==="pending"){
   const cancel=document.createElement("button");cancel.type="button";cancel.className="secondary";cancel.textContent="إلغاء الطلب";
   cancel.addEventListener("click",async()=>{
    cancel.disabled=true;
    const {error}=await db.rpc("cancel_own_leave_request",{p_request_id:x.id});
    if(error){$("myLeaveMsg").textContent="تعذر إلغاء الطلب: "+error.message;cancel.disabled=false;return;}
    $("myLeaveMsg").textContent="تم إلغاء الطلب.";await loadMyLeaveData(employeeId);
   });
   el.append(cancel);
  }
  requests.append(el);
 });
 const ledger=$("myLeaveTransactions");ledger.replaceChildren();
 if(t.error){ledger.textContent="تعذر تحميل الحركات: "+t.error.message;}
 else if(!t.data?.length){ledger.textContent="لا توجد حركات رصيد مسجلة حتى الآن.";}
 else t.data.forEach(x=>{
  const el=document.createElement("div");el.className="employee-item";
  const labels={opening:"رصيد افتتاحي",carryover:"ترحيل",accrual:"استحقاق",usage:"خصم إجازة",reversal:"عكس حركة",adjustment:"تسوية"};
  el.textContent=(x.leave_categories?.name||"فئة")+" · "+(labels[x.transaction_type]||x.transaction_type)+" · "+x.amount+" يوم · "+(x.note||"بدون ملاحظة")+" · "+new Date(x.created_at).toLocaleDateString("ar-EG");
  ledger.append(el);
 });
}
window.addEventListener("palmera:employees-updated",refreshStaff);
window.addEventListener("palmera:session-ready",()=>setTimeout(init,0));
db.auth.onAuthStateChange(()=>setTimeout(init,100));init();
})();