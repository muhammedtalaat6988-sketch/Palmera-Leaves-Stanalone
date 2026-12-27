(() => {
  const cfg=window.APP_CONFIG, client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY,{auth:{experimental:{passkey:true}}});
  const $=id=>document.getElementById(id);
  const normalizeDepartment=value=>String(value??"").normalize("NFC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/\s+/g," ").trim().replace(/[أإآ]/g,"ا").replace(/ه$/,"ة");
  let installPrompt=null;
  const installButton=$("installApp");
  if(installButton)installButton.classList.add("hidden");
  if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(error=>console.warn("Service worker registration failed:",error)));}
  window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();installPrompt=event;if(installButton){installButton.textContent="تثبيت التطبيق على الجهاز";installButton.classList.remove("hidden");}});
  window.addEventListener("appinstalled",()=>{installPrompt=null;if(installButton)installButton.classList.add("hidden");if($("installMessage"))$("installMessage").textContent="تم تثبيت تطبيق بالميرا على جهازك.";});
  if(installButton)installButton.addEventListener("click",async()=>{
    if(installPrompt){installPrompt.prompt();const choice=await installPrompt.userChoice;installPrompt=null;if($("installMessage"))$("installMessage").textContent=choice?.outcome==="accepted"?"جارٍ تثبيت التطبيق…":"يمكنك تثبيته لاحقًا من قائمة المتصفح.";return;}
    if($("installMessage"))$("installMessage").textContent="من قائمة المتصفح ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». إذا لم يظهر الخيار، افتح الرابط في Google Chrome وحدّث الصفحة بعد قليل.";
  });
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
      const matchesText=(String(emp.full_name||"")+" "+String(emp.department||"")+" "+String(emp.job_title||"")).toLocaleLowerCase("ar").includes(query);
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
      if(emp.job_title){const job=document.createElement("small");job.textContent=emp.job_title;info.append(job);}
      const actions=document.createElement("div"); actions.className="actions";
      const edit=document.createElement("button");edit.type="button";edit.className="secondary";edit.textContent="تعديل البيانات";
      edit.addEventListener("click",()=>{
        const existing=item.querySelector(".employee-edit-form");if(existing){existing.remove();return;}
        const form=document.createElement("form");form.className="employee-edit-form";
        const makeField=(labelText,id,type,value)=>{const label=document.createElement("label");label.textContent=labelText;const input=document.createElement(type==="textarea"?"textarea":"input");if(type!=="textarea")input.type=type;input.id=id;input.value=value??"";if(type==="textarea")input.rows=2;label.append(input);form.append(label);return input;};
        const nameInput=makeField("اسم الموظف","editName","text",emp.full_name);
        const deptInput=makeField("القسم","editDepartment","text",emp.department);
        const jobInput=makeField("المسمى الوظيفي","editJobTitle","text",emp.job_title);
        const hireInput=makeField("تاريخ التعيين","editHireDate","date",emp.hire_date);
        const notesInput=makeField("ملاحظات","editNotes","textarea",emp.notes);
        if(currentProfile?.role==="department_manager"){deptInput.readOnly=true;deptInput.value=currentProfile.managed_department||emp.department||"";}
        const save=document.createElement("button");save.type="submit";save.textContent="حفظ التعديلات";
        const cancel=document.createElement("button");cancel.type="button";cancel.className="secondary";cancel.textContent="إلغاء";cancel.addEventListener("click",()=>form.remove());
        const feedback=document.createElement("p");feedback.className="message";feedback.setAttribute("role","status");
        form.append(save,cancel,feedback);
        form.addEventListener("submit",async ev=>{
          ev.preventDefault();if(!nameInput.value.trim()||!deptInput.value.trim()){feedback.textContent="الاسم والقسم مطلوبان.";return;}
          if(currentProfile?.role==="department_manager"&&deptInput.value.trim()!==currentProfile.managed_department){feedback.textContent="لا يمكن نقل موظف خارج قسمك.";return;}
          save.disabled=true;
          const {error}=await client.from("employees").update({full_name:nameInput.value.trim(),department:deptInput.value.trim(),job_title:jobInput.value.trim()||null,hire_date:hireInput.value||null,notes:notesInput.value.trim()||null}).eq("id",emp.id);
          if(error){feedback.textContent="تعذر الحفظ: "+error.message;save.disabled=false;return;}
          say("employeeMessage","تم تحديث بيانات الموظف.",true);window.dispatchEvent(new Event("palmera:employees-updated"));await loadEmployees();
        });
        item.append(form);
      });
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
      actions.append(edit,btn,del);item.append(info,actions);list.append(item);
    });
  }
  async function loadEmployees(){
    const list=$("employeeList");if(list)list.textContent="جارٍ تحميل الموظفين…";
    const {data,error}=await client.from("employees").select("id,full_name,department,is_active,job_title,hire_date,notes").order("created_at",{ascending:false});
    if(error){if(list)list.textContent="تعذر تحميل الموظفين: "+error.message;return;}
    employeeRecords=data||[];
    renderEmployees();
  }
  function exportEmployees(){
    const rows=employeeRecords.map(x=>[x.full_name,x.department,x.job_title||"",x.hire_date||"",x.is_active?"نشط":"موقوف"]);
    const csv="\uFEFF"+[["اسم الموظف","القسم","المسمى الوظيفي","تاريخ التعيين","حالة الحساب"],...rows].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="قائمة-موظفي-بالميرا.csv";document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  }
  $("employeeSearch").addEventListener("input",renderEmployees);
  $("employeeStatusFilter").addEventListener("change",renderEmployees);
  $("exportEmployees").addEventListener("click",exportEmployees);
  async function enablePasskey(){
    const button=$("enablePasskey");button.disabled=true;
    say("passkeyMessage","جارٍ إعداد البصمة أو قفل الشاشة على هذا الجهاز…",true);
    try{const {data,error}=await client.auth.registerPasskey();if(error)throw error;say("passkeyMessage","تم تفعيل مفتاح الدخول على هذا الجهاز بنجاح.",true);}
    catch(error){const msg=error?.message||"تعذر تفعيل مفتاح الدخول.";say("passkeyMessage",msg.includes("passkey_disabled")?"يلزم تفعيل Passkeys أولاً من إعدادات المصادقة في Supabase.":msg);}
    finally{button.disabled=false;}
  }
  async function loginWithPasskey(){
    const button=$("passkeyLogin");button.disabled=true;say("message","جارٍ التحقق بالبصمة أو قفل الشاشة…",true);
    try{const {error}=await client.auth.signInWithPasskey();if(error)throw error;await refresh();}
    catch(error){const msg=error?.message||"تعذر تسجيل الدخول بمفتاح الجهاز.";say("message",msg.includes("passkey_disabled")?"تسجيل الدخول بالبصمة غير مفعّل على الخادم بعد.":msg);}
    finally{button.disabled=false;}
  }
  async function refresh(){
    try {
      const {data:{session}}=await client.auth.getSession();
      if(!session){currentProfile=null;show("authPanel");return;}
      const {data:profile,error}=await client.from("profiles").select("role,managed_department,must_change_password").eq("id",session.user.id).maybeSingle();
      if(error){currentProfile=null;show("homePanel");$("adminArea").classList.add("hidden");$("employeeNotice").classList.add("hidden");$("roleText").textContent="تعذر قراءة صلاحيات الحساب: "+error.message;return;}
      $("cancelChangePassword").classList.toggle("hidden",!profile||!!profile.must_change_password);
      if(!profile||profile.must_change_password){show("changePanel");return;}
      currentProfile=profile;
      const canManage=profile.role==="admin"||profile.role==="department_manager";
      const managerRole=profile.role==="department_manager";
      show("homePanel");
      $("adminArea").classList.toggle("hidden",!canManage);
      $("employeeNotice").classList.toggle("hidden",canManage);
      $("employeeForm").classList.toggle("hidden",!canManage);
      const employeeArea=$("employeeLeaveArea");
      if(employeeArea)employeeArea.classList.toggle("hidden",!["employee","admin"].includes(profile.role));
      $("userEmail").textContent=session.user.email||"";
      $("roleText").textContent=profile.role==="admin"?"صلاحية: المدير العام":managerRole?"صلاحية: رئيس قسم "+(profile.managed_department||""):"صلاحية: موظف";
      let displayName=session.user.user_metadata?.full_name||session.user.user_metadata?.name||"";
      try {
        const {data:employeeProfile}=await client.from("employees").select("full_name").eq("auth_user_id",session.user.id).maybeSingle();
        if(employeeProfile?.full_name)displayName=employeeProfile.full_name;
      } catch(nameError) { console.warn("Employee display name lookup failed:",nameError); }
      if(!displayName)displayName=profile.role==="admin"?"المدير العام":managerRole?"رئيس قسم "+(profile.managed_department||"الزراعة"):"الموظف";
      $("welcomeName").textContent="مرحباً، "+displayName;
      const deptInput=$("employeeDepartment");
      $("employeeRoleLabel").classList.toggle("hidden",managerRole);
      $("employeeRole").value=managerRole?"employee":$("employeeRole").value;
      $("employeeRole").disabled=managerRole;
      if(managerRole){
        deptInput.value=profile.managed_department||"الزراعة";
        deptInput.readOnly=true;
        deptInput.setAttribute("aria-readonly","true");
      } else {
        deptInput.readOnly=false;
        deptInput.removeAttribute("aria-readonly");
      }
      window.dispatchEvent(new Event("palmera:session-ready"));
      if(canManage)await loadEmployees();
    } catch(error) {
      console.error("Palmera session refresh failed:",error);
      show("homePanel");
      const canManage=!!currentProfile&&["admin","department_manager"].includes(currentProfile.role);
      const area=$("adminArea");
      if(area)area.classList.toggle("hidden",!canManage);
      if($("employeeNotice"))$("employeeNotice").classList.toggle("hidden",canManage);
      if($("employeeForm"))$("employeeForm").classList.toggle("hidden",!canManage);
      if($("roleText"))$("roleText").textContent="حدث خطأ أثناء تحميل لوحة التحكم: "+(error?.message||"خطأ غير معروف");
    }
  }
  $("enablePasskey").addEventListener("click",enablePasskey);
  $("passkeyLogin").addEventListener("click",loginWithPasskey);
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
    const full_name=$("employeeName").value.trim();let department=$("employeeDepartment").value.trim();
    const job_title=$("employeeJobTitle").value.trim(),hire_date=$("employeeHireDate").value||null,notes=$("employeeNotes").value.trim();
    const email=$("employeeEmail").value.trim(),password=$("employeePassword").value;
    const role=currentProfile?.role==="department_manager"?"employee":$("employeeRole").value;
    const opening={73:Number($("carry73").value||0),82:Number($("carry82").value||0),96:Number($("carry96").value||0)};
    if(!full_name||!department||!email||password.length<8)return say("employeeMessage","أكمل البيانات وتأكد أن كلمة المرور 8 أحرف على الأقل.");
    if(currentProfile?.role==="department_manager"&&normalizeDepartment(department)!==normalizeDepartment(currentProfile.managed_department))return say("employeeMessage","يمكنك إضافة موظفين داخل قسمك فقط.");if(currentProfile?.role==="department_manager")department=currentProfile.managed_department;
    if(Object.values(opening).some(v=>!Number.isFinite(v)||v<0))return say("employeeMessage","أرصدة الترحيل يجب أن تكون أرقامًا غير سالبة.");
    if(role==="department_manager"&&normalizeDepartment(department)!==normalizeDepartment("الزراعة"))return say("employeeMessage","صلاحية رئيس قسم الزراعة مخصصة لقسم الزراعة فقط.");if(role==="department_manager")department="الزراعة";
    const {data,error}=await client.functions.invoke("create-employee-account",{body:{full_name,department,job_title,hire_date,notes,email,password,role}});
    if(error)return say("employeeMessage","تعذر إنشاء الحساب: "+error.message);
    if(data?.error)return say("employeeMessage",data.error);
    const openingBalances=Object.fromEntries(Object.entries(opening).filter(([,amount])=>amount>0).map(([code,amount])=>[code,String(amount)]));
    if(Object.keys(openingBalances).length){
      const {error:balanceError}=await client.rpc("set_employee_initial_balances",{p_employee_id:data.employee_id,p_balances:openingBalances});
      if(balanceError){
        const {data:rollback,error:rollbackError}=await client.functions.invoke("delete-employee",{body:{employee_id:data.employee_id}});
        if(rollbackError||rollback?.error)return say("تم إنشاء الحساب لكن فشل حفظ الأرصدة، وتعذر التراجع الآلي. أوقف الحساب وراجع المدير العام فورًا.");
        return say("فشل حفظ الأرصدة الافتتاحية، وتم التراجع عن إنشاء الموظف والحساب.");
      }
    }
    $("employeeForm").reset();["carry73","carry82","carry96"].forEach(id=>$(id).value="0");if(currentProfile?.role==="department_manager")$("employeeDepartment").value=currentProfile.managed_department||"الزراعة";
    say("employeeMessage","تم إنشاء حساب الموظف وربطه بملفه وحفظ أرصدة الترحيل المدخلة. يجب تغيير كلمة المرور عند أول دخول.",true);
    window.dispatchEvent(new Event("palmera:employees-updated"));await loadEmployees();
  });
  $("changePasswordAction").addEventListener("click",()=>show("changePanel"));
  $("cancelChangePassword").addEventListener("click",refresh);
  $("logout").addEventListener("click",async()=>{await client.auth.signOut();await refresh();});
  client.auth.onAuthStateChange(()=>{setTimeout(refresh,0);});refresh();
})();