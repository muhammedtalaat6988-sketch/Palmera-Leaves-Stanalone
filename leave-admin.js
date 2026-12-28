(() => {
"use strict";
const cfg=window.APP_CONFIG,db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
const $=id=>document.getElementById(id);
let staff=[],types=[],requestRecords=[],activeRole="employee",initializedAdminUser=null,calendarCursor=new Date(),myLeaveBalanceCache=new Map();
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
 <div class="tabs leave-tabs" style="margin-top:24px"><button type="button" data-view="queue">الطلبات</button><button type="button" data-view="calendar">التقويم</button><button type="button" data-view="balances">الأرصدة</button><button type="button" data-view="transactions">حركات الأرصدة</button><button type="button" data-view="reports">التقارير</button><button type="button" data-view="audit">سجل المراجعة</button><button type="button" data-view="new">تسجيل طلب</button><button type="button" data-view="categories" id="categorySettingsTab">إعداد الأنواع</button></div>
 <div id="leaveMsg" class="message" role="status"></div>
 <section id="leaveNew"><h2>تسجيل طلب إجازة لموظف</h2><form id="leaveForm" class="form-grid">
 <label>الموظف<select id="leaveEmp" required><option value="">اختر الموظف</option></select></label>
 <label>نوع الإجازة<select id="leaveType" required><option value="">اختر النوع</option></select></label>
 <label>من تاريخ<input id="leaveFrom" type="date" required></label><label>إلى تاريخ<input id="leaveTo" type="date" required></label>
 <label>عدد الأيام<input id="leaveDays" type="number" min=".5" step=".5" required></label><label>السبب<input id="leaveReason" maxlength="500"></label><button class="wide" type="submit">حفظ الطلب</button></form></section>
 <section id="leaveQueue" class="hidden"><div class="report-head"><h2>طلبات الإجازة</h2><div class="report-actions"><button type="button" class="secondary" id="exportRequests">تصدير Excel</button><button type="button" class="secondary" id="printRequests">طباعة</button></div></div><div class="request-overview"><article><span>كل الطلبات</span><strong id="requestCountAll">—</strong></article><article><span>قيد المراجعة</span><strong id="requestCountPending">—</strong></article><article><span>تمت الموافقة</span><strong id="requestCountApproved">—</strong></article></div><div class="employee-tools request-tools"><label>بحث في الطلبات<input id="requestSearch" type="search" placeholder="اسم الموظف أو نوع الإجازة..." autocomplete="off"></label><label>حالة الطلب<select id="requestStatusFilter"><option value="all">كل الحالات</option><option value="pending">قيد المراجعة</option><option value="approved">مقبول</option><option value="rejected">مرفوض</option><option value="cancelled">ملغي</option></select></label></div><div id="leaveRequests" class="employee-list">جارٍ التحميل…</div></section>
 <section id="leaveCalendar" class="hidden"><div class="report-head"><div><h2>تقويم الإجازات</h2><p class="muted">الإجازات المعتمدة والطلبات قيد المراجعة في نطاق صلاحيتك.</p></div><div class="actions"><button type="button" class="secondary" id="calendarPrev">السابق</button><button type="button" class="secondary" id="calendarToday">اليوم</button><button type="button" class="secondary" id="calendarNext">التالي</button></div></div><div id="calendarMonthTitle" class="calendar-month-title"></div><div class="calendar-legend"><span><i class="approved-dot"></i> معتمدة</span><span><i class="pending-dot"></i> قيد المراجعة</span></div><div id="leaveCalendarGrid" class="leave-calendar-grid"></div></section>
 <section id="leaveBalances" class="hidden"><h2>إضافة رصيد إجازة يدويًا</h2>
 <p class="muted">كل إضافة تخص موظفًا واحدًا ونوع إجازة واحدًا. الرصيد يضاف إلى رصيده الحالي ولا يوجد استحقاق تلقائي.</p>
 <form id="balanceForm" class="form-grid">
 <label>الموظف<select id="balanceEmp" required><option value="">اختر الموظف</option></select></label>
 <label>نوع الإجازة<select id="balanceType" required><option value="">اختر النوع</option></select></label>
 <label>عدد الأيام المراد إضافتها<input id="balanceAmount" type="number" min=".01" max="3650" step=".01" placeholder="مثال: 21" required></label>
 <label class="wide">بيان الإضافة / ملاحظات<input id="balanceNote" maxlength="300" placeholder="مثال: رصيد سنوي معتمد لعام 2027"></label>
 <button class="wide" type="submit">إضافة الرصيد للموظف</button></form>
 <div class="report-head"><h2>كشف أرصدة الموظفين</h2><div class="report-actions"><button type="button" class="secondary" id="exportBalances">تصدير CSV لـ Excel</button><button type="button" class="secondary" id="printBalances">طباعة</button></div></div><div class="employee-tools"><label>بحث باسم الموظف أو القسم<input id="balanceSearch" type="search" placeholder="ابحث عن موظف..."></label><label>فئة الإجازة<select id="balanceCategoryFilter"><option value="all">كل الفئات</option></select></label></div><div id="balanceSummary" class="balance-summary"></div><div id="leaveBalanceRows" class="table-wrap">جارٍ التحميل…</div>
 <div class="panel-lite" style="margin-top:22px;padding:16px;border-radius:14px"><div class="report-head"><div><h3>كشف حساب موظف تفصيلي</h3><p class="muted">الأرصدة الحالية لكل أنواع الإجازات مع سجل كل إضافة وخصم وتسوية.</p></div></div><label>اختر الموظف<select id="balanceStatementEmp"><option value="">اختر الموظف</option></select></label><div id="balanceEmployeeStatement" class="table-wrap">اختر موظفًا لعرض كشف حسابه.</div></div></section><section id="leaveTransactions" class="hidden"><div class="report-head"><h2>سجل حركات الأرصدة</h2><div class="report-actions"><button type="button" class="secondary" id="exportTransactions">تصدير Excel</button><button type="button" class="secondary" id="printTransactions">طباعة</button></div></div><div id="leaveTransactionRows" class="employee-list">جارٍ التحميل…</div></section><section id="leaveCategories" class="hidden"><h2>إعداد أنواع الإجازات والاستحقاق الشهري</h2><p class="muted">تاريخ التعيين يحدد فئة 73 أو 82 فقط؛ يبدأ الاستحقاق من أول الشهر التالي لتاريخ إضافة الموظف، ولا يُحتسب بأثر رجعي.</p><div id="categorySettingsRows" class="employee-list">جارٍ التحميل…</div></section>
 <section id="leaveReports" class="hidden"><h2>مركز التقارير</h2><p class="muted">اختر التقرير المطلوب. ملفات التصدير بصيغة CSV المتوافقة مع Excel.</p><div class="report-cards"><article><h3>تقرير طلبات الإجازات</h3><p>الحالات والفترات والأقسام وأسباب الطلبات.</p><div class="actions"><button type="button" id="reportExportRequests">تصدير</button><button type="button" class="secondary" id="reportPrintRequests">طباعة</button></div></article><article><h3>تقرير أرصدة الإجازات</h3><p>الترحيل والاستحقاق والمستخدم والمتاح لكل موظف وفئة.</p><div class="actions"><button type="button" id="reportExportBalances">تصدير</button><button type="button" class="secondary" id="reportPrintBalances">طباعة</button></div></article><article><h3>تقرير حركات الأرصدة</h3><p>كل حركات الإضافة والخصم والتسويات المسجلة.</p><div class="actions"><button type="button" id="reportExportTransactions">تصدير</button><button type="button" class="secondary" id="reportPrintTransactions">طباعة</button></div></article></div></section>
 <section id="leaveAudit" class="hidden"><div class="report-head"><div><h2>سجل المراجعة والتغييرات</h2><p class="muted">آخر 200 عملية مسجلة على الموظفين والطلبات والأرصدة وإعدادات الإجازات.</p></div><button type="button" class="secondary" id="refreshAudit">تحديث السجل</button></div><div id="auditLogRows" class="audit-log-list">جارٍ تحميل السجل…</div></section>`;
 panel.append(panelHead,root);area.append(panel);
 const setPanel=open=>{panel.classList.toggle("hidden",!open);toggle.setAttribute("aria-expanded",String(open));toggle.querySelector(".shortcut-arrow").textContent=open?"⌃":"⌄";if(open)panel.scrollIntoView({behavior:"smooth",block:"start"});};
 toggle.addEventListener("click",()=>setPanel(panel.classList.contains("hidden")));close.addEventListener("click",()=>setPanel(false));
 $("dashboardViewRequests").addEventListener("click",()=>{setPanel(true);showView("queue");});
 const viewMap={new:"leaveNew",queue:"leaveQueue",calendar:"leaveCalendar",balances:"leaveBalances",transactions:"leaveTransactions",reports:"leaveReports",audit:"leaveAudit",categories:"leaveCategories"};
 const viewButtons=[...root.querySelectorAll("[data-view]")];
 const showView=view=>{Object.entries(viewMap).forEach(([key,id])=>$(id).classList.toggle("hidden",key!==view));viewButtons.forEach(button=>{const active=button.dataset.view===view;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));});if(view==="calendar")renderCalendar();if(view==="audit")loadAuditLogs();};
 viewButtons.forEach(button=>button.addEventListener("click",()=>showView(button.dataset.view)));
 showView("queue");
 $("leaveForm").addEventListener("submit",saveRequest);
 $("balanceForm").addEventListener("submit",saveBalance);
 $("requestSearch").addEventListener("input",renderRequests);
 $("requestStatusFilter").addEventListener("change",renderRequests);
 $("balanceSearch").addEventListener("input",renderBalancesTable);
 $("balanceCategoryFilter").addEventListener("change",renderBalancesTable);
 $("balanceStatementEmp").addEventListener("change",loadBalanceStatement);
 $("calendarPrev").addEventListener("click",()=>{calendarCursor=new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()-1,1);renderCalendar();});
 $("calendarNext").addEventListener("click",()=>{calendarCursor=new Date(calendarCursor.getFullYear(),calendarCursor.getMonth()+1,1);renderCalendar();});
 $("calendarToday").addEventListener("click",()=>{calendarCursor=new Date();renderCalendar();});
 $("refreshAudit").addEventListener("click",loadAuditLogs);
 $("reportExportRequests").addEventListener("click",()=>exportReport("requests"));
 $("reportPrintRequests").addEventListener("click",()=>printReport("requests"));
 $("reportExportBalances").addEventListener("click",()=>exportReport("balances"));
 $("reportPrintBalances").addEventListener("click",()=>printReport("balances"));
 $("reportExportTransactions").addEventListener("click",()=>exportReport("transactions"));
 $("reportPrintTransactions").addEventListener("click",()=>printReport("transactions"));
 $("exportRequests").addEventListener("click",()=>exportReport("requests"));
 $("printRequests").addEventListener("click",()=>printReport("requests"));
 $("exportBalances").addEventListener("click",()=>exportReport("balances"));
 $("printBalances").addEventListener("click",()=>printReport("balances"));
 $("exportTransactions").addEventListener("click",()=>exportReport("transactions"));
 $("printTransactions").addEventListener("click",()=>printReport("transactions"));
}
function fillEmployeeOptions(){
 ["leaveEmp","balanceEmp","balanceStatementEmp"].forEach(id=>{const el=$(id);if(!el)return;const selected=el.value;el.replaceChildren(new Option("اختر الموظف",""));staff.forEach(x=>{const o=new Option(x.full_name+(x.department?" · "+x.department:""),x.id);el.append(o);});if(staff.some(x=>x.id===selected))el.value=selected;});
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
 if(p.role==="admin"){
  const {data:ownEmployee,error:ownEmployeeError}=await db.from("employees").select("id").eq("auth_user_id",session.user.id).maybeSingle();
  if(ownEmployeeError)console.warn("Admin employee profile lookup failed:",ownEmployeeError);
  if(ownEmployee)await initEmployee(session.user);
 }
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
 types.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.code+" - "+x.name;$("leaveType").append(o);const b=o.cloneNode(true);$("balanceType").append(b);$("balanceCategoryFilter").append(new Option(x.code+" - "+x.name,x.id));});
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
 const [employees,categories,balances]=await Promise.all([
  db.from("employees").select("id,full_name,department").order("full_name"),
  db.from("leave_categories").select("id,code,name").eq("is_active",true).order("code"),
  db.from("employee_leave_balances").select("employee_id,category_id,carryover,accrued,used")
 ]);
 const error=employees.error||categories.error||balances.error;if(error)throw error;
 const map=new Map((balances.data||[]).map(x=>[x.employee_id+":"+x.category_id,x]));
 const rows=(employees.data||[]).flatMap(emp=>(categories.data||[]).map(cat=>{
  const x=map.get(emp.id+":"+cat.id)||{carryover:0,accrued:0,used:0};
  return [emp.full_name,emp.department,cat.code,cat.name,x.carryover,x.accrued,x.used,Number(x.carryover)+Number(x.accrued)-Number(x.used)];
 }));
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
function dateKey(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function renderCalendar(){
 const grid=$("leaveCalendarGrid");if(!grid)return;
 const y=calendarCursor.getFullYear(),m=calendarCursor.getMonth();
 $("calendarMonthTitle").textContent=new Intl.DateTimeFormat("ar-EG",{month:"long",year:"numeric"}).format(new Date(y,m,1));
 const weekdays=["السبت","الأحد","الإثنين","الثلاثاء","الأربعاء","الخميس","الجمعة"];
 grid.replaceChildren();
 weekdays.forEach(day=>{const h=document.createElement("div");h.className="calendar-weekday";h.textContent=day;grid.append(h);});
 const first=new Date(y,m,1),offset=(first.getDay()+1)%7,totalDays=new Date(y,m+1,0).getDate(),cells=Math.ceil((offset+totalDays)/7)*7;
 const today=dateKey(new Date());
 for(let i=0;i<cells;i++){
  const dayNum=i-offset+1,cell=document.createElement("div");cell.className="calendar-day";
  if(dayNum<1||dayNum>totalDays){cell.classList.add("calendar-empty");grid.append(cell);continue;}
  const key=dateKey(new Date(y,m,dayNum));if(key===today)cell.classList.add("is-today");
  const n=document.createElement("span");n.className="calendar-day-number";n.textContent=String(dayNum);cell.append(n);
  const events=requestRecords.filter(r=>(r.status==="approved"||r.status==="pending")&&r.start_date<=key&&r.end_date>=key);
  events.slice(0,3).forEach(r=>{const chip=document.createElement("div");chip.className="calendar-event "+(r.status==="approved"?"status-approved":"status-pending");chip.textContent=(r.employees?.full_name||"موظف")+" · "+(r.leave_categories?.name||"إجازة");chip.title=chip.textContent+" · "+r.start_date+" إلى "+r.end_date;cell.append(chip);});
  if(events.length>3){const more=document.createElement("small");more.className="calendar-more";more.textContent="+"+(events.length-3)+" أخرى";cell.append(more);}
  grid.append(cell);
 }
}
let currentUserId=null;
async function loadAuditLogs(){
 const box=$("auditLogRows");if(!box)return;box.textContent="جارٍ تحميل سجل المراجعة…";
 const {data:{user}}=await db.auth.getUser();currentUserId=user?.id||null;
 const [logs,employees]=await Promise.all([
  db.from("audit_logs").select("actor_id,action,entity_type,entity_id,employee_id,department,old_data,new_data,created_at").order("created_at",{ascending:false}).limit(200),
  db.from("employees").select("id,full_name,department")
 ]);
 if(logs.error){box.textContent="تعذر تحميل سجل المراجعة: "+logs.error.message;return;}
 const people=new Map((employees.data||[]).map(x=>[x.id,x.full_name]));
 box.replaceChildren();
 if(!logs.data?.length){box.textContent="لا توجد عمليات مسجلة حتى الآن.";return;}
 const actions={INSERT:"إضافة",UPDATE:"تعديل",DELETE:"حذف"};
 const entities={employees:"بيانات موظف",leave_requests:"طلب إجازة",employee_leave_balances:"رصيد إجازة",leave_balance_transactions:"حركة رصيد",leave_categories:"إعداد نوع إجازة"};
 const fields={full_name:"الاسم",department:"القسم",job_title:"المسمى الوظيفي",hire_date:"تاريخ التعيين",notes:"ملاحظات",is_active:"حالة الموظف",status:"حالة الطلب",decision_note:"ملاحظة القرار",start_date:"بداية الإجازة",end_date:"نهاية الإجازة",days:"عدد الأيام",carryover:"الرصيد المرحّل",accrued:"الرصيد المستحق",used:"الأيام المستخدمة",transaction_type:"نوع حركة الرصيد",amount:"قيمة الحركة",note:"ملاحظة الحركة",name:"اسم الفئة",annual_entitlement:"الاستحقاق السنوي",monthly_accrual:"الاستحقاق الشهري"};
 const status={pending:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض",cancelled:"ملغي"};
 logs.data.forEach(log=>{
  const row=document.createElement("article");row.className="audit-log-item";
  const head=document.createElement("div");head.className="audit-log-head";
  const title=document.createElement("strong");title.textContent=(actions[log.action]||log.action)+" · "+(entities[log.entity_type]||log.entity_type);
  const date=document.createElement("time");date.textContent=new Date(log.created_at).toLocaleString("ar-EG");
  head.append(title,date);
  const person=document.createElement("p");person.textContent=(log.employee_id?(people.get(log.employee_id)||"موظف محذوف"):"إعداد عام")+(log.department?" · "+log.department:"")+(log.actor_id?" · "+(log.actor_id===currentUserId?"بواسطة حسابك":"بواسطة مستخدم آخر"):" · عملية آلية");
  const old=log.old_data||{},fresh=log.new_data||{};
  const keys=[...new Set([...Object.keys(old),...Object.keys(fresh)])].filter(k=>JSON.stringify(old[k])!==JSON.stringify(fresh[k])&&fields[k]);
  const details=document.createElement("small");
  if(log.entity_type==="leave_requests"&&old.status!==fresh.status)details.textContent="تغيير الحالة: "+(status[old.status]||old.status||"جديد")+" ← "+(status[fresh.status]||fresh.status||"محذوف");
  else details.textContent=keys.length?"الحقول المتغيرة: "+keys.map(k=>fields[k]).join("، "):"تم تسجيل العملية.";
  row.append(head,person,details);box.append(row);
 });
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
 requestRecords=data||[];renderRequests();renderCalendar();
}
async function decide(r,status,button){
 button.disabled=true;
 const note=window.prompt(status==="approved"?"ملاحظة الموافقة (اختياري):":"اكتب سبب الرفض (إلزامي):","");
 if(note===null){button.disabled=false;return;}
 if(status==="rejected"&&!note.trim()){msg("يجب تسجيل سبب الرفض قبل إغلاق الطلب.");button.disabled=false;return;}
 const {error}=await db.rpc("review_leave_request",{p_request_id:r.id,p_approve:status==="approved",p_note:note.trim()||null});
 if(error){msg("تعذر مراجعة الطلب: "+error.message);button.disabled=false;return;}
 msg(status==="approved"?"تمت الموافقة وخصم الأيام وتسجيل الحركة معاً.":"تم رفض الطلب مع تسجيل السبب.");
 await loadRequests();await loadBalances();await loadTransactions();
}
async function saveBalance(ev){
 ev.preventDefault();
 const employee_id=$("balanceEmp").value,category_id=Number($("balanceType").value);
 const amount=Number($("balanceAmount").value),note=$("balanceNote").value.trim();
 if(!employee_id||!category_id||!Number.isFinite(amount)||amount<=0)return msg("اختر الموظف ونوع الإجازة وأدخل عدد أيام صحيح.");
 const button=$("balanceForm").querySelector('button[type="submit"]');button.disabled=true;
 const {error}=await db.rpc("add_employee_leave_balance",{p_employee_id:employee_id,p_category_id:category_id,p_amount:amount,p_note:note||null});
 button.disabled=false;
 if(error)return msg("تعذر إضافة الرصيد: "+error.message);
 $("balanceForm").reset();
 msg("تمت إضافة "+amount+" يوم للموظف وتسجيل الحركة بتاريخها.");await loadBalances();await loadTransactions();
 $("balanceStatementEmp").value=employee_id;await loadBalanceStatement();
}
let balanceRows=[];
async function loadBalances(){
 const box=$("leaveBalanceRows");if(!box)return;box.textContent="جارٍ تحميل الأرصدة…";
 const [e,c,b]=await Promise.all([
  db.from("employees").select("id,full_name,department,is_active").order("full_name"),
  db.from("leave_categories").select("id,code,name").eq("is_active",true).order("code"),
  db.from("employee_leave_balances").select("employee_id,category_id,carryover,accrued,used")
 ]);
 const error=e.error||c.error||b.error;if(error){box.textContent="تعذر تحميل الأرصدة: "+error.message;return;}
 const map=new Map((b.data||[]).map(x=>[x.employee_id+":"+x.category_id,x]));
 balanceRows=(e.data||[]).flatMap(emp=>(c.data||[]).map(cat=>{
  const x=map.get(emp.id+":"+cat.id)||{carryover:0,accrued:0,used:0};
  return {employee_id:emp.id,full_name:emp.full_name,department:emp.department,is_active:emp.is_active,category_id:cat.id,code:cat.code,name:cat.name,carryover:Number(x.carryover),accrued:Number(x.accrued),used:Number(x.used),available:Number(x.carryover)+Number(x.accrued)-Number(x.used)};
 }));
 renderBalancesTable();
 const statement=$("balanceStatementEmp");if(statement&&!statement.value&&staff.length)statement.value=staff[0].id;
 await loadBalanceStatement();
}
function renderBalancesTable(){
 const box=$("leaveBalanceRows");if(!box)return;
 const q=($("balanceSearch")?.value||"").trim().toLocaleLowerCase("ar"),cat=$("balanceCategoryFilter")?.value||"all";
 const rows=balanceRows.filter(x=>(cat==="all"||String(x.category_id)===cat)&&(x.full_name+" "+(x.department||"")).toLocaleLowerCase("ar").includes(q));
 const summary=$("balanceSummary");summary.replaceChildren();
 types.forEach(t=>{
  const group=balanceRows.filter(x=>x.category_id===t.id);
  const total=group.reduce((s,x)=>s+x.available,0);
  const card=document.createElement("article");card.className="balance-summary-card";
  const title=document.createElement("span");title.textContent=t.code+" · "+t.name;
  const value=document.createElement("strong");value.textContent=total.toLocaleString("ar-EG",{maximumFractionDigits:2})+" يوم متاح";
  const meta=document.createElement("small");meta.textContent="مرحل "+group.reduce((s,x)=>s+x.carryover,0)+" · مستحق "+group.reduce((s,x)=>s+x.accrued,0)+" · مستخدم "+group.reduce((s,x)=>s+x.used,0);
  card.append(title,value,meta);summary.append(card);
 });
 box.replaceChildren();
 if(!rows.length){box.textContent="لا توجد أرصدة مطابقة.";return;}
 const table=document.createElement("table");table.className="data-table";
 const headers=["الموظف","القسم","نوع الإجازة","المرحّل","المستحق","المستخدم","المتاح","الحالة"];
 const thead=document.createElement("thead"),tr=document.createElement("tr");headers.forEach(x=>{const th=document.createElement("th");th.textContent=x;tr.append(th);});thead.append(tr);table.append(thead);
 const tbody=document.createElement("tbody");
 rows.forEach(x=>{const row=document.createElement("tr");[x.full_name,x.department||"—",x.code+" · "+x.name,x.carryover,x.accrued,x.used,x.available,x.is_active?"نشط":"موقوف"].forEach((v,i)=>{const td=document.createElement("td");td.textContent=String(v);if(i>=3&&i<=6)td.className="numeric";row.append(td);});tbody.append(row);});
 table.append(tbody);box.append(table);
}


async function loadBalanceStatement(){
 const box=$("balanceEmployeeStatement"),employeeId=$("balanceStatementEmp")?.value;if(!box)return;
 if(!employeeId){box.textContent="اختر موظفًا لعرض كشف حسابه.";return;}
 box.textContent="جارٍ إعداد كشف الحساب…";
 const employee=staff.find(x=>x.id===employeeId);
 const rows=balanceRows.filter(x=>x.employee_id===employeeId);
 const {data,error}=await db.from("leave_balance_transactions")
  .select("transaction_type,amount,note,created_at,leave_categories(code,name)")
  .eq("employee_id",employeeId).order("created_at",{ascending:false}).limit(500);
 if(error){box.textContent="تعذر تحميل كشف الحساب: "+error.message;return;}
 box.replaceChildren();
 const heading=document.createElement("p");heading.textContent=(employee?.full_name||"الموظف")+" · "+(employee?.department||"");box.append(heading);
 const table=document.createElement("table");table.className="data-table";
 const head=document.createElement("thead"),hr=document.createElement("tr");
 ["نوع الإجازة","المرحل","الإضافات اليدوية","المستخدم","الرصيد المتاح"].forEach(v=>{const th=document.createElement("th");th.textContent=v;hr.append(th);});head.append(hr);table.append(head);
 const body=document.createElement("tbody");
 rows.forEach(x=>{const tr=document.createElement("tr");[x.code+" · "+x.name,x.carryover,x.accrued,x.used,x.available].forEach((v,i)=>{const td=document.createElement("td");td.textContent=String(v);if(i>0)td.className="numeric";tr.append(td);});body.append(tr);});
 table.append(body);box.append(table);
 const title=document.createElement("h4");title.textContent="تفاصيل الحركات";box.append(title);
 if(!data?.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="لا توجد حركات مسجلة لهذا الموظف.";box.append(empty);return;}
 const labels={opening:"رصيد افتتاحي",carryover:"ترحيل",accrual:"استحقاق",usage:"خصم إجازة",reversal:"عكس حركة",adjustment:"إضافة / تسوية"};
 const ledger=document.createElement("div");ledger.className="employee-list";
 data.forEach(x=>{const item=document.createElement("div");item.className="employee-item";item.textContent=(x.leave_categories?.code||"")+" · "+(labels[x.transaction_type]||x.transaction_type)+" · "+Number(x.amount).toLocaleString("ar-EG")+" يوم · "+(x.note||"بدون ملاحظة")+" · "+new Date(x.created_at).toLocaleString("ar-EG");ledger.append(item);});
 box.append(ledger);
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
  <div class="employee-portal-heading"><div><h2>حسابي الوظيفي</h2><p id="myEmployeeProfile" class="muted">جارٍ تحميل بيانات الموظف…</p></div><p id="myLeaveMsg" class="message" role="status"></p></div>
  <div class="tabs employee-portal-tabs"><button type="button" data-employee-view="overview" class="active">نظرة عامة</button><button type="button" data-employee-view="request" id="myLeaveRequestTab">تقديم طلب</button><button type="button" data-employee-view="requests">طلباتي</button><button type="button" data-employee-view="transactions">حركات رصيدي</button></div>
  <section id="myEmployeeOverview"><h3>أرصدة إجازاتي</h3><div id="myLeaveBalances" class="employee-balance-cards">جارٍ تحميل الأرصدة…</div></section>
  <section id="myEmployeeRequest" class="hidden"><h3>تقديم طلب إجازة</h3><form id="myLeaveForm" class="form-grid">
   <label>نوع الإجازة<select id="myLeaveType" required><option value="">اختر النوع</option></select></label>
   <label>من تاريخ<input id="myLeaveFrom" type="date" required></label><label>إلى تاريخ<input id="myLeaveTo" type="date" required></label>
   <label>عدد الأيام<input id="myLeaveDays" type="number" min=".5" step=".5" required></label>
   <p id="myLeaveBalanceHint" class="notice wide">اختر نوع الإجازة لعرض الرصيد المتاح.</p>
   <label class="wide">السبب<input id="myLeaveReason" maxlength="500"></label>
   <p class="muted wide">أدخل عدد الأيام وفق سياسة الإجازات المعتمدة بالشركة؛ لا يفترض النظام تلقائيًا أن كل أيام الفترة أيام عمل.</p>
   <button class="wide" type="submit">إرسال طلب الإجازة</button>
  </form></section>
  <section id="myEmployeeRequests" class="hidden"><h3>طلباتي السابقة</h3><div id="myLeaveRequests" class="employee-list">جارٍ التحميل…</div></section>
  <section id="myEmployeeTransactions" class="hidden"><h3>سجل حركات رصيدي</h3><div id="myLeaveTransactions" class="employee-list">جارٍ التحميل…</div></section>`;
 root.querySelectorAll("[data-employee-view]").forEach(button=>button.addEventListener("click",()=>{
  const view=button.dataset.employeeView;
  const map={overview:"myEmployeeOverview",request:"myEmployeeRequest",requests:"myEmployeeRequests",transactions:"myEmployeeTransactions"};
  Object.entries(map).forEach(([key,id])=>$(id).classList.toggle("hidden",key!==view));
  root.querySelectorAll("[data-employee-view]").forEach(b=>b.classList.toggle("active",b===button));
 }));
 const {data:employee,error:employeeError}=await db.from("employees").select("id,full_name,department,job_title,is_active").eq("auth_user_id",user.id).maybeSingle();
 if(employeeError||!employee){$("myLeaveMsg").textContent="حسابك غير مرتبط بملف موظف. راجع المدير العام."+(employeeError?" · "+employeeError.message:"");return;}
 root.dataset.employeeId=employee.id;
 $("myEmployeeProfile").textContent=employee.full_name+" · "+(employee.job_title||"")+(employee.department?" · قسم "+employee.department:"")+" · "+(employee.is_active?"موظف نشط":"الحساب موقوف");
 if(!employee.is_active){$("myLeaveRequestTab").classList.add("hidden");$("myLeaveRequestTab").disabled=true;$("myEmployeeRequest").classList.add("hidden");$("myLeaveMsg").textContent="حساب الموظف موقوف. يمكنك مراجعة بياناتك وطلباتك السابقة، ولا يمكن تقديم طلب جديد حتى إعادة التفعيل.";}
 const {data:categories,error:categoryError}=await db.from("leave_categories").select("id,code,name").eq("is_active",true).order("code");
 if(categoryError){$("myLeaveMsg").textContent="تعذر تحميل أنواع الإجازات: "+categoryError.message;return;}
 (categories||[]).forEach(x=>$("myLeaveType").append(new Option(x.code+" - "+x.name,x.id)));
 $("myLeaveType").addEventListener("change",updateMyLeaveBalanceHint);
 $("myLeaveDays").addEventListener("input",updateMyLeaveBalanceHint);
 if(!employee.is_active)$("myLeaveForm").querySelector("button[type=submit]").disabled=true;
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
function updateMyLeaveBalanceHint(){
 const categoryId=$("myLeaveType")?.value,available=myLeaveBalanceCache.get(categoryId)||0,days=Number($("myLeaveDays")?.value||0),hint=$("myLeaveBalanceHint");
 if(!hint)return;
 if(!categoryId){hint.textContent="اختر نوع الإجازة لعرض الرصيد المتاح.";return;}
 hint.textContent="الرصيد المتاح حاليًا: "+available.toLocaleString("ar-EG",{maximumFractionDigits:2})+" يوم."+(days>available?" العدد المدخل أكبر من رصيدك المتاح؛ راجع الإدارة قبل إرسال الطلب.":"");
}
async function loadMyLeaveData(employeeId){
 const [b,r,t,c]=await Promise.all([
  db.from("employee_leave_balances").select("category_id,carryover,accrued,used,leave_categories(code,name)").eq("employee_id",employeeId),
  db.from("leave_requests").select("id,start_date,end_date,days,status,reason,decision_note,created_at,leave_categories(code,name)").eq("employee_id",employeeId).order("created_at",{ascending:false}),
  db.from("leave_balance_transactions").select("transaction_type,amount,note,created_at,leave_categories(code,name)").eq("employee_id",employeeId).order("created_at",{ascending:false}).limit(200),
  db.from("leave_categories").select("code,name").eq("is_active",true).order("code")
 ]);
 const balances=$("myLeaveBalances");balances.replaceChildren();
 myLeaveBalanceCache=new Map((b.data||[]).map(x=>[String(x.category_id),Number(x.carryover)+Number(x.accrued)-Number(x.used)]));
 if(b.error){balances.textContent="تعذر تحميل الأرصدة: "+b.error.message;}
 else if(c.error){balances.textContent="تعذر تحميل أنواع الإجازات: "+c.error.message;}
 else {
  const byCode=new Map((b.data||[]).map(x=>[String(x.leave_categories?.code),x]));
  (c.data||[]).forEach(cat=>{
   const x=byCode.get(String(cat.code))||{carryover:0,accrued:0,used:0};
   const el=document.createElement("div");el.className="employee-item";
   const available=Number(x.carryover)+Number(x.accrued)-Number(x.used);
   const title=document.createElement("strong");title.textContent=cat.code+" · "+cat.name;
   const value=document.createElement("strong");value.textContent=available.toLocaleString("ar-EG",{maximumFractionDigits:2})+" يوم متاح";
   const meta=document.createElement("small");meta.textContent="مرحّل "+x.carryover+" · مستحق "+x.accrued+" · مستخدم "+x.used;
   el.append(title,value,meta);balances.append(el);
  });
  updateMyLeaveBalanceHint();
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