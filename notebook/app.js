(()=>{
"use strict";
const cfg=window.APP_CONFIG,db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
const $=id=>document.getElementById(id);let user=null,tenantId=null,profile=null,employees=[],moves=[];
const today=()=>new Date().toLocaleDateString("en-CA");
const fmt=n=>Number(n||0).toLocaleString("ar-EG",{maximumFractionDigits:2});
const dateAr=d=>d?new Date(d+"T12:00:00").toLocaleDateString("ar-EG"):"";
const say=(id,msg,ok=false)=>{const el=$(id);el.textContent=msg;el.className="message"+(ok?" ok":"");};
const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sums=id=>{const m=moves.filter(x=>x.employee_id===id);const total=t=>m.filter(x=>x.movement_type===t).reduce((a,x)=>a+Number(x.days),0);const annual=total("annual_add"),holiday=total("holiday_add"),leave=total("leave"),absence=total("absence");return {annual,holiday,leave,absence,remaining:annual-leave-absence,total:annual+holiday-leave-absence};};
function nav(page){document.querySelectorAll(".nav button").forEach(b=>b.classList.toggle("active",b.dataset.page===page));document.querySelectorAll(".page").forEach(p=>p.classList.toggle("hidden",p.id!=="page-"+page));if(page==="statement")renderStatement();if(page==="employees")renderEmployees();if(page==="backup")showLastBackup();}
document.querySelectorAll(".nav button").forEach(b=>b.addEventListener("click",()=>nav(b.dataset.page)));
$("movementType").addEventListener("change",()=>{const ranged=["leave","absence"].includes($("movementType").value);$("dateFields").classList.toggle("hidden",!ranged);$("startDate").required=ranged;$("endDate").required=ranged;});
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();say("loginMessage","جارٍ تسجيل الدخول…",true);const {data,error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)return say("loginMessage","تعذر الدخول: "+error.message);user=data.user;await openApp();});
$("forgotToggle").addEventListener("click",()=>{$("forgotForm").classList.toggle("hidden");$("forgotEmail").value=$("email").value.trim();});
$("forgotForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("forgotEmail").value.trim();say("forgotMessage","جارٍ إرسال رابط الاستعادة…",true);const redirectTo="https://muhammedtalaat6988-sketch.github.io/Palmera-Leaves-Stanalone/notebook/reset.html";const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo});if(error)return say("forgotMessage","تعذر إرسال الرابط: "+error.message);say("forgotMessage","تم طلب إرسال رابط الاستعادة. راجع بريدك الوارد والرسائل غير المرغوب فيها.",true);});
$("signupToggle").addEventListener("click",()=>{$("signupForm").classList.toggle("hidden");$("signupEmail").value=$("email").value.trim();});
$("signupForm").addEventListener("submit",async e=>{e.preventDefault();const email=$("signupEmail").value.trim(),password=$("signupPassword").value,confirm=$("signupConfirm").value;if(password.length<8)return say("signupMessage","كلمة المرور يجب ألا تقل عن 8 أحرف.");if(password!==confirm)return say("signupMessage","كلمتا المرور غير متطابقتين.");const button=$("signupForm").querySelector("button[type=submit]");button.disabled=true;say("signupMessage","جارٍ إنشاء حسابك…",true);const {data,error}=await db.auth.signUp({email,password,options:{emailRedirectTo:"https://muhammedtalaat6988-sketch.github.io/Palmera-Leaves-Stanalone/notebook/"}});button.disabled=false;if(error)return say("signupMessage","تعذر إنشاء الحساب: "+error.message);if(data.session){user=data.user;await openApp();return;}say("signupMessage","تم إنشاء الحساب. افتح رسالة التأكيد في بريدك الإلكتروني، ثم ارجع وسجّل الدخول.",true);$("signupForm").reset();});
$("logout").addEventListener("click",async()=>{await db.auth.signOut();location.reload();});
async function openApp(){if(!user){profile=null;tenantId=null;$("loginView").classList.remove("hidden");$("appView").classList.add("hidden");$("logout").classList.add("hidden");return;}const {data:p,error:pe}=await db.from("profiles").select("tenant_id").eq("id",user.id).single();if(pe||!p){alert("تعذر تحميل صلاحيات الحساب: "+(pe?.message||"الملف الشخصي غير موجود"));return;}profile=p;tenantId=p.tenant_id||user.id;$("loginView").classList.add("hidden");$("appView").classList.remove("hidden");$("logout").classList.remove("hidden");$("welcomeName").textContent="مرحبًا بك";$("todayLabel").textContent=dateAr(today());await refresh();}
async function refresh(){const requests=[db.from("memo_employees").select("id,full_name,job_title,category,department,auth_user_id,created_at").order("full_name"),db.from("memo_movements").select("id,employee_id,movement_type,days,movement_date,start_date,end_date,note").order("movement_date",{ascending:false})];const results=await Promise.all(requests);const e=results[0],m=results[1];if(e.error||m.error){alert("تعذر تحميل البيانات: "+(e.error||m.error).message);return;}employees=e.data||[];moves=m.data||[];fillEmployees();renderHome();renderEmployees();renderStatement();}
function fillEmployees(){const sel=$("movementEmployee"),old=sel.value;sel.replaceChildren(new Option("اختر الموظف",""));employees.forEach(x=>sel.add(new Option(x.full_name+" · فئة "+x.category,x.id)));if(employees.some(x=>x.id===old))sel.value=old;}
function activeMovement(emp){const d=today();return moves.find(m=>m.employee_id===emp.id&&["leave","absence"].includes(m.movement_type)&&m.start_date<=d&&m.end_date>=d);}
function renderHome(){const available=[],away=[];employees.forEach(emp=>{const active=activeMovement(emp);(active?away:available).push({emp,active});});$("totalCount").textContent=employees.length;$("availableCount").textContent=available.length;$("leaveCount").textContent=away.filter(x=>x.active.movement_type==="leave").length;$("absenceCount").textContent=away.filter(x=>x.active.movement_type==="absence").length;$("availableListCount").textContent=available.length;$("awayListCount").textContent=away.length;
const person=(x,awayMode=false)=>{const s=sums(x.emp.id),status=x.active?.movement_type==="absence"?"غياب":x.active?"في إجازة":"موجود";return '<div class="person"><div class="person-info"><strong>'+escapeHtml(x.emp.full_name)+'</strong><small>'+escapeHtml(x.emp.job_title)+' · فئة '+x.emp.category+' · المتبقي '+fmt(s.remaining)+' يوم</small></div><span class="person-status '+(x.active?.movement_type==="absence"?"status-absence":awayMode?"status-leave":"status-ok")+'">'+status+'</span></div>';};
$("availableList").innerHTML=available.length?available.map(x=>person(x)).join(""):'<div class="empty">لا يوجد موظفون مسجلون.</div>';$("awayList").innerHTML=away.length?away.map(x=>person(x,true)+'<small class="muted">حتى '+dateAr(x.active.end_date)+'</small>').join(""):'<div class="empty">لا يوجد موظفون في إجازة أو غياب اليوم.</div>';}
function renderEmployees(){const q=($("employeeSearch").value||"").trim().toLowerCase();const rows=employees.filter(x=>(x.full_name+" "+x.job_title).toLowerCase().includes(q));$("employeesCount").textContent=employees.length+" موظف";$("employeeList").innerHTML=rows.length?rows.map(x=>{const s=sums(x.id);return '<div class="person"><div class="person-info"><strong>'+escapeHtml(x.full_name)+'</strong><small>'+escapeHtml(x.job_title)+' · فئة '+x.category+' · المتبقي '+fmt(s.remaining)+' يوم</small></div><button class="person-status status-ok" data-employee="'+x.id+'" type="button">حساب الموظف</button></div>';}).join(""):'<div class="empty">لا توجد نتائج.</div>';document.querySelectorAll("[data-employee]").forEach(b=>b.addEventListener("click",()=>{$("movementEmployee").value=b.dataset.employee;nav("movement");}));}
$("employeeSearch").addEventListener("input",renderEmployees);
$("employeeForm").addEventListener("submit",async e=>{e.preventDefault();const department=$("employeeDepartment").value.trim();if(!department)return say("employeeMessage","اكتب اسم القسم.");const row={owner_id:tenantId,full_name:$("employeeName").value.trim(),job_title:$("employeeJob").value.trim(),department,category:Number($("employeeCategory").value)};const {error}=await db.from("memo_employees").insert(row);if(error)return say("employeeMessage","تعذر حفظ الموظف: "+error.message);$("employeeForm").reset();$("employeeCategory").value="73";say("employeeMessage","تمت إضافة الموظف بنجاح.",true);await refresh();});
$("movementForm").addEventListener("submit",async e=>{e.preventDefault();const type=$("movementType").value,days=Number($("movementDays").value),emp=$("movementEmployee").value;if(!emp||!days||days<=0)return say("movementMessage","اختر الموظف وأدخل عدد أيام صحيح.");const range=["leave","absence"].includes(type),from=$("startDate").value,to=$("endDate").value;if(range&&(!from||!to||to<from))return say("movementMessage","حدد فترة صحيحة للحركة.");const s=sums(emp);if(["leave","absence"].includes(type)&&days>s.remaining)return say("movementMessage","الرصيد السنوي المتبقي غير كافٍ لهذا الخصم.");const row={owner_id:tenantId,employee_id:emp,movement_type:type,days,movement_date:range?from:today(),start_date:range?from:null,end_date:range?to:null,note:$("movementNote").value.trim()};const {error}=await db.from("memo_movements").insert(row);if(error)return say("movementMessage","تعذر حفظ الحركة: "+error.message);$("movementForm").reset();$("dateFields").classList.add("hidden");say("movementMessage","تم حفظ الحركة وتحديث الرصيد.",true);await refresh();});
function renderStatement(){const rows=employees.map(emp=>({emp,s:sums(emp.id)}));$("statementRows").innerHTML=rows.length?rows.map(({emp,s})=>'<tr><td>'+escapeHtml(emp.full_name)+'</td><td>'+emp.category+'</td><td>'+fmt(s.annual)+'</td><td>'+fmt(s.holiday)+'</td><td>'+fmt(s.leave)+'</td><td>'+fmt(s.absence)+'</td><td class="balance-positive">'+fmt(s.total)+'</td></tr>').join(""):'<tr><td colspan="7">لا يوجد موظفون بعد.</td></tr>';const total=rows.reduce((a,x)=>{a.annual+=x.s.annual;a.holiday+=x.s.holiday;a.leave+=x.s.leave;a.absence+=x.s.absence;a.remaining+=x.s.total;return a;},{annual:0,holiday:0,leave:0,absence:0,remaining:0});$("statementTotal").textContent="إجمالي المتبقي: "+fmt(total.remaining)+" يوم · الإجازات: "+fmt(total.leave)+" · الغياب: "+fmt(total.absence);const month=$("statementMonth").value||today().slice(0,7);const monthly=moves.filter(m=>m.movement_date.startsWith(month));const labels={annual_add:"إضافة رصيد سنوي",holiday_add:"بدل أعياد",leave:"إجازة",absence:"غياب"};$("monthlyMovementRows").innerHTML=monthly.length?monthly.map(m=>{const emp=employees.find(x=>x.id===m.employee_id);return '<tr><td>'+escapeHtml(emp?.full_name||"موظف")+'</td><td>'+labels[m.movement_type]+'</td><td>'+fmt(m.days)+'</td><td>'+dateAr(m.movement_date)+'</td></tr>';}).join(""):'<tr><td colspan="4">لا توجد حركات في هذا الشهر.</td></tr>';$("statementTotal").textContent+=" · حركات الشهر: "+monthly.length;}
$("statementMonth").addEventListener("change",renderStatement);
$("printStatement").addEventListener("click",()=>{renderStatement();window.print();});

function backupStatus(message,ok=false){const el=$("backupMessage");el.textContent=message;el.className="message"+(ok?" ok":"");}
function showLastBackup(){const key="ijazati:lastBackup:"+tenantId;const saved=localStorage.getItem(key);$("lastBackupLabel").textContent=saved?"آخر نسخة تم تنزيلها على هذا الجهاز: "+new Date(saved).toLocaleString("ar-EG"):"لم يتم إنشاء نسخة احتياطية على هذا الجهاز بعد.";}
$("createBackup").addEventListener("click",async()=>{
  const button=$("createBackup");button.disabled=true;backupStatus("جارٍ تجهيز النسخة الاحتياطية…",true);
  try{
    const [er,mr]=await Promise.all([
      db.from("memo_employees").select("*").eq("owner_id",tenantId).order("full_name"),
      db.from("memo_movements").select("*").eq("owner_id",tenantId).order("movement_date")
    ]);
    if(er.error||mr.error)throw new Error((er.error||mr.error).message);
    const backup={format:"ijazati-memo-backup",format_version:1,created_at:new Date().toISOString(),tenant_id:tenantId,employees:er.data||[],movements:mr.data||[]};
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="ijazati-backup-"+today()+".json";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
    localStorage.setItem("ijazati:lastBackup:"+tenantId,backup.created_at);showLastBackup();
    backupStatus("تم تنزيل النسخة بنجاح. احتفظ بالملف في مكان آمن، ويمكنك رفعه إلى Google Drive.",true);
  }catch(err){backupStatus("تعذر إنشاء النسخة: "+err.message);}
  finally{button.disabled=false;}
});
$("openDrive").addEventListener("click",()=>{window.open("https://drive.google.com/drive/u/0/my-drive","_blank","noopener");});
$("backupFileInput").addEventListener("change",async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{
    if(file.size>20*1024*1024)throw new Error("حجم الملف أكبر من 20 ميجابايت.");
    const backup=JSON.parse(await file.text());
    if(backup.format!=="ijazati-memo-backup"||backup.format_version!==1)throw new Error("هذا الملف ليس نسخة احتياطية معتمدة من إجازاتي.");
    if(backup.tenant_id!==tenantId)throw new Error("هذه النسخة تخص مفكرة مدير عام آخر، ولا يمكن استعادتها هنا.");
    if(!Array.isArray(backup.employees)||!Array.isArray(backup.movements)||backup.employees.length>10000||backup.movements.length>100000)throw new Error("بيانات النسخة غير سليمة أو تتجاوز الحد المسموح.");
    const ids=new Set();
    for(const emp of backup.employees){if(!emp.id||emp.owner_id!==tenantId||ids.has(emp.id))throw new Error("بيانات الموظفين في النسخة غير سليمة.");ids.add(emp.id);}
    for(const move of backup.movements){if(!move.id||move.owner_id!==tenantId||!ids.has(move.employee_id))throw new Error("توجد حركة غير مرتبطة بموظف صحيح في النسخة.");}
    if(!window.confirm("سيتم دمج "+backup.employees.length+" موظف و"+backup.movements.length+" حركة مع بيانات مفكرتك الحالية. لن يتم حذف أي بيانات حالية. هل تريد المتابعة؟"))return;
    backupStatus("جارٍ استعادة النسخة…",true);
    const {data,error}=await db.rpc("restore_memo_backup",{p_employees:backup.employees,p_movements:backup.movements});
    if(error)throw error;
    await refresh();
    backupStatus("تمت الاستعادة بنجاح. الموظفون: "+(data?.employees_restored??backup.employees.length)+" · الحركات: "+(data?.movements_restored??backup.movements.length),true);
  }catch(err){backupStatus("تعذرت الاستعادة: "+(err.message||"خطأ غير معروف"));}
  finally{e.target.value="";}
});
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
db.auth.getSession().then(({data})=>{user=data.session?.user||null;openApp();});db.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;if(!user)openApp();});
})();