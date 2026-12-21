(() => {
  const cfg=window.APP_CONFIG, client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
  const $=id=>document.getElementById(id);
  const panels=["authPanel","changePanel","homePanel"];
  const show=id=>panels.forEach(x=>$(x).classList.toggle("hidden",x!==id));
  const say=(id,msg,ok=false)=>{ $(id).textContent=msg; $(id).style.color=ok?"#17634d":"#a13d32"; };
  let currentProfile=null, employeeRecords=[];
  function renderEmployees(){
    const list=$("employeeList");if(!list)return;
    const query=($("employeeSearch")?.value||"").trim().toLocaleLowerCase("ar");
    const status=$("employeeStatusFilter")?.value||"all";
    const active=employeeRecords.filter(x=>x.is_active).length;
    $("employeeTotal").textContent=String(employeeRecords.length);
    $("employeeActive").textContent=String(active);
    $("employeeInactive").textContent=String(employeeRecords.length-active);
    if($("dashboardEmployeeCount"))$("dashboardEmployeeCount").textContent=String(employeeRecords.length);
    if($("dashboardActiveCount"))$("dashboardActiveCount").textContent=String(active);
    const visible=employeeRecords.filter(emp=>{
      const matchesText=(String(emp.full_name||"")+" "+String(emp.department||"")).toLocaleLowerCase("ar").includes(query);
      const matchesStatus=status==="all"||(status==="active"&&emp.is_active)||(status==="inactive"&&!emp.is_active);
      return matchesText&&matchesStatus;
    });
    list.replaceChildren();
    if(!visible.length){const empty=document.createElement("p");empty.className="empty-state";empty.textContent=employeeRecords.length?"لا توجد نتائج مطابقة للبحث أو التصفية.":"لا يوجد موظفون مضافون حتى الآن.";list.append(empty);return;}
    visible.forEach(emp=>{
      const item=document.createElement("div"); item.className="employee-item";
      const info=document.createElement("div");
      const name=document.createElement("strong"); name.textContent=emp.full_name;
      const meta=document.createElement("small"); meta.textContent=(emp.department||"بدون قسم")+" · "+(emp.is_active?"نشط":"موقوف");
      info.append(name,meta);
      const actions=document.createElement("div"); actions.className="actions";
      const btn=document.createElement("button"); btn.type="button"; btn.className="secondary"; btn.textContent=emp.is_active?"إيقاف":"تفعيل";
      btn.addEventListener("click",async()=>{
        btn.disabled=true;
        const {error}=await client.from("employees").update({is_active:!emp.is_active}).eq("id",emp.id);
        if(error) say("employeeMessage","تعذر تحديث الموظف: "+error.message); else {say("employeeMessage","تم تحديث حالة الموظف.",true);window.dispatchEvent(new Event("palmera:employees-updated"));loadEmployees();}
      });
      const del=document.createElement("button"); del.type="button"; del.className="danger"; del.textContent="حذف نهائي";
      del.addEventListener("click",async()=>{
        const warning="تنبيه: سيتم حذف الموظف «"+emp.full_name+"» نهائيًا، بما في ذلك حساب الدخول وطلبات الإجازة والأرصدة وحركات الرصيد. لا يمكن التراجع عن الحذف.\n\nهل أنت متأكد؟";
        if(!window.confirm(warning))return;
        del.disabled=true;btn.disabled=true;say("employeeMessage","جارٍ حذف الموظف وبياناته…",true);
        const {data,error}=await client.functions.invoke("delete-employee",{body:{employee_id:emp.id}});
        if(error){say("employeeMessage","تعذر حذف الموظف: "+error.message);del.disabled=false;btn.disabled=false;return;}
        if(data?.error){say("employeeMessage",data.error);del.disabled=false;btn.disabled=false;return;}
        if(data?.warning){say("employeeMessage",data.warning);await loadEmployees();return;}
        say("employeeMessage","تم حذف الموظف «"+(data?.employee_name||emp.full_name)+"» وحساب الدخول وبيانات الإجازات نهائيًا.",true);
        window.dispatchEvent(new Event("palmera:employees-updated"));await loadEmployees();
      });
      actions.append(btn,del);item.append(info,actions);list.append(item);
    });
  }
  async function loadEmployees(){
    const list=$("employeeList");if(list)list.textContent="جارٍ تحميل الموظفين…";
    const {data,error}=await client.from("employees").select("id,full_name,department,is_active").order("created_at",{ascending:false});
    if(error){if(list)list.textContent="تعذر تحميل الموظفين: "+error.message;return;}
    employeeRecords=data||[];
    renderEmployees();
  }
  function exportEmployees(){
    const rows=employeeRecords.map(x=>[x.full_name,x.department,x.is_active?"نشط":"موقوف"]);
    const csv="\uFEFF"+[["اسم الموظف","القسم","حالة الحساب"],...rows].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="قائمة-موظفي-بالميرا.csv";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  }
  $("employeeSearch").addEventListener("input",renderEmployees);
  $("employeeStatusFilter").addEventListener("change",renderEmployees);
  $("exportEmployees").addEventListener("click",exportEmployees);
  async function refresh(){
    const {data:{session}}=await client.auth.getSession();
    if(!session){currentProfile=null;show("authPanel");return;}
    const {data:profile,error}=await client.from("profiles").select("role,managed_department,must_change_password").eq("id",session.user.id).maybeSingle();
    if(error){show("homePanel");$("roleText").textContent="تعذر قراءة صلاحيات الحساب: "+error.message;return;}
    $("cancelChangePassword").classList.toggle("hidden",!profile||!!profile.must_change_password);
    if(!profile||profile.must_change_password){show("changePanel");return;}
    currentProfile=profile; const employeeArea=$("employeeLeaveArea"); if(employeeArea) employeeArea.classList.toggle("hidden",profile.role!=="employee"); $("userEmail").textContent=session.user.email||"";
    $("roleText").textContent=profile.role==="admin"?"صلاحية: المدير العام":profile.role==="department_manager"?"صلاحية: رئيس قسم "+(profile.managed_department||""):"صلاحية: موظف";
    show("homePanel");
    window.dispatchEvent(new Event("palmera:session-ready"));
    const canManage=profile.role==="admin"||profile.role==="department_manager";
    $("adminArea").classList.toggle("hidden",!canManage);
    $("employeeNotice").classList.toggle("hidden",canManage);
    const deptInput=$("employeeDepartment");
    $("employeeForm").classList.toggle("hidden",profile.role!=="admin");
    if(profile.role==="department_manager"){
      deptInput.value=profile.managed_department||"الزراعة";
      deptInput.readOnly=true;
      deptInput.setAttribute("aria-readonly","true");
    } else {
      deptInput.readOnly=false;
      deptInput.removeAttribute("aria-readonly");
    }
    if(canManage) await loadEmployees();
  }
  $("loginForm").addEventListener("submit",async e=>{
    e.preventDefault();say("message","جارٍ تسجيل الدخول…",true);
    const {error}=await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
    if(error){say("message","تعذر تسجيل الدخول: "+error.message);return;} await refresh();
  });
  $("changeForm").addEventListener("submit",async e=>{
    e.preventDefault();const a=$("newPassword").value,b=$("confirmPassword").value;
    if(a.length<8)return say("changeMessage","كلمة المرور يجب ألا تقل عن 8 أحرف.");
    if(a!==b)return say("changeMessage","كلمتا المرور غير متطابقتين.");
    const {data:{user}}=await client.auth.getUser();
    const {error:pe}=await client.auth.updateUser({password:a});if(pe)return say("changeMessage",pe.message);
    const {error}=await client.from("profiles").update({must_change_password:false}).eq("id",user.id);
    if(error)return say("changeMessage","تم تغيير كلمة المرور، لكن تعذر تحديث حالة الحساب: "+error.message);
    say("changeMessage","تم تغيير كلمة المرور بنجاح.",true);await refresh();
  });
  $("employeeForm").addEventListener("submit",async e=>{
    e.preventDefault();say("employeeMessage","جارٍ حفظ الموظف…",true);
    const full_name=$("employeeName").value.trim(),department=$("employeeDepartment").value.trim();
    const email=$("employeeEmail").value.trim(),password=$("employeePassword").value;
    const role=$("employeeRole").value;
    const opening={73:Number($("carry73").value||0),82:Number($("carry82").value||0),96:Number($("carry96").value||0)};
    if(!full_name||!department||!email||password.length<8)return say("employeeMessage","أكمل البيانات وتأكد أن كلمة المرور 8 أحرف على الأقل.");
    if(Object.values(opening).some(v=>!Number.isFinite(v)||v<0))return say("employeeMessage","أرصدة الترحيل يجب أن تكون أرقامًا غير سالبة.");
    if(role==="department_manager"&&department!=="الزراعة")return say("employeeMessage","صلاحية رئيس قسم الزراعة مخصصة لقسم الزراعة فقط.");
    const {data,error}=await client.functions.invoke("create-employee-account",{body:{full_name,department,email,password,role}});
    if(error)return say("employeeMessage","تعذر إنشاء الحساب: "+error.message);
    if(data?.error)return say("employeeMessage",data.error);
    const {data:categories,error:categoryError}=await client.from("leave_categories").select("id,code").in("code",[73,82,96]);
    if(categoryError)return say("employeeMessage","تم إنشاء الحساب، لكن تعذر تحميل فئات الترحيل: "+categoryError.message);
    for(const category of categories||[]){
      const amount=opening[category.code]||0;
      if(amount===0)continue;
      const {error:balanceError}=await client.rpc("set_employee_leave_balance",{p_employee_id:data.employee_id,p_category_id:category.id,p_carryover:amount,p_accrued:0});
      if(balanceError)return say("employeeMessage","تم إنشاء الحساب، لكن تعذر حفظ ترحيل الفئة "+category.code+": "+balanceError.message);
    }
    $("employeeForm").reset();["carry73","carry82","carry96"].forEach(id=>$(id).value="0");
    say("employeeMessage","تم إنشاء حساب الموظف وربطه بملفه وحفظ أرصدة الترحيل المدخلة. يجب تغيير كلمة المرور عند أول دخول.",true);
    window.dispatchEvent(new Event("palmera:employees-updated"));await loadEmployees();
  });
  $("changePasswordAction").addEventListener("click",()=>show("changePanel"));
  $("cancelChangePassword").addEventListener("click",refresh);
  $("logout").addEventListener("click",async()=>{await client.auth.signOut();await refresh();});
  client.auth.onAuthStateChange(()=>{setTimeout(refresh,0);});refresh();
})();