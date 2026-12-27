import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async (req: Request) => {
  if (req.method==="OPTIONS") return new Response("ok",{headers:cors});
  const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
  if(req.method!=="POST") return respond({error:"Method not allowed"},405);
  try {
    const authHeader=req.headers.get("Authorization");
    if(!authHeader?.startsWith("Bearer ")) return respond({error:"يلزم تسجيل الدخول"},401);
    const url=Deno.env.get("SUPABASE_URL")!, anonKey=Deno.env.get("SUPABASE_ANON_KEY")!, serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if(!serviceKey) return respond({error:"إعدادات إنشاء الحسابات غير مكتملة على الخادم"},500);
    const caller=createClient(url,anonKey,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:ud,error:ue}=await caller.auth.getUser();
    if(ue||!ud.user) return respond({error:"جلسة الدخول غير صالحة"},401);
    const {data:profile,error:pe}=await caller.from("profiles").select("role,managed_department").eq("id",ud.user.id).maybeSingle();
    if(pe||!profile||!["admin","department_manager"].includes(profile.role)) return respond({error:"ليس لديك صلاحية إنشاء الموظفين"},403);
    const body=await req.json();
    const normalizeDepartment=(value:string)=>String(value??"").normalize("NFC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/\s+/g," ").trim().replace(/[أإآ]/g,"ا").replace(/ه$/,"ة");
    const full_name=String(body.full_name??"").trim(); let department=String(body.department??"").trim();
    const job_title=String(body.job_title??"").trim(), hire_date=body.hire_date?String(body.hire_date):null, notes=String(body.notes??"").trim();
    const email=String(body.email??"").trim().toLowerCase(), password=String(body.password??"");
    const role=profile.role==="admin"?(body.role==="department_manager"?"department_manager":"employee"):"employee";
    if(!full_name||full_name.length>120||!department||department.length>100||job_title.length>120||notes.length>1000||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||(hire_date&&!/^\d{4}-\d{2}-\d{2}$/.test(hire_date)))
      return respond({error:"راجع الاسم والقسم والمسمى الوظيفي وتاريخ التعيين والبريد وكلمة المرور (8 أحرف على الأقل)"},400);
    if(profile.role==="department_manager"&&normalizeDepartment(department)!==normalizeDepartment(profile.managed_department)) return respond({error:"يمكنك إنشاء موظفين داخل قسمك فقط"},403);
    if(profile.role==="department_manager") department=profile.managed_department;
    if(role==="department_manager"&&normalizeDepartment(department)!==normalizeDepartment("الزراعة")) return respond({error:"رئيس القسم مخصص لقسم الزراعة فقط"},400);
    if(role==="department_manager") department="الزراعة";
    const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:matches,error:me}=await admin.from("employees").select("id,auth_user_id").eq("full_name",full_name).eq("department",department).limit(3);
    if(me) return respond({error:"تعذر البحث عن ملف موظف سابق: "+me.message},500);
    if((matches??[]).some((x:any)=>x.auth_user_id)) return respond({error:"يوجد بالفعل حساب مرتبط بموظف بنفس الاسم والقسم. راجع قائمة الموظفين ولا تنشئ نسخة مكررة."},409);
    if((matches??[]).length>1) return respond({error:"يوجد أكثر من ملف موظف بنفس الاسم والقسم دون حساب. راجع السجلات قبل إنشاء الحساب."},409);
    const {data:created,error:ce}=await admin.auth.admin.createUser({email,password,email_confirm:true});
    if(ce||!created.user) return respond({error:ce?.message??"تعذر إنشاء الحساب"},400);
    const uid=created.user.id;
    const {error:upe}=await admin.from("profiles").update({role,managed_department:role==="department_manager"?department:null,must_change_password:true}).eq("id",uid);
    if(upe){await admin.auth.admin.deleteUser(uid);return respond({error:"تعذر ضبط صلاحية الحساب: "+upe.message},500);}
    let employeeId:string;
    if(matches?.length===1){
      employeeId=matches[0].id;
      const patch:Record<string,unknown>={auth_user_id:uid,is_active:true};
      if(job_title) patch.job_title=job_title;
      if(hire_date) patch.hire_date=hire_date;
      if(notes) patch.notes=notes;
      const {error:linkError}=await admin.from("employees").update(patch).eq("id",employeeId);
      if(linkError){await admin.auth.admin.deleteUser(uid);return respond({error:"تعذر ربط الحساب بملف الموظف: "+linkError.message},500);}
    } else if((matches?.length??0)>1){
      await admin.auth.admin.deleteUser(uid);
      return respond({error:"يوجد أكثر من ملف موظف بنفس الاسم والقسم دون حساب. راجع السجلات قبل إنشاء الحساب."},409);
    } else {
      const {data:employee,error:ee}=await admin.from("employees").insert({auth_user_id:uid,full_name,department,job_title:job_title||null,hire_date,notes:notes||null,is_active:true}).select("id").single();
      if(ee||!employee){await admin.auth.admin.deleteUser(uid);return respond({error:"تعذر ربط الحساب بملف الموظف: "+(ee?.message??"unknown")},500);}
      employeeId=employee.id;
    }
    return respond({success:true,employee_id:employeeId,user_id:uid});
  } catch(error){return respond({error:error instanceof Error?error.message:"حدث خطأ غير متوقع"},500);}
});