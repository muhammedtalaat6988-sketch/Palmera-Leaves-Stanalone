import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return reply({ error: "يلزم تسجيل الدخول." }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const token = authHeader.slice(7);
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: userData, error: userError } = await caller.auth.getUser(token);
  if (userError || !userData.user) return reply({ error: "جلسة الدخول غير صالحة." }, 401);

  const { data: profile, error: profileError } = await admin
    .from("profiles").select("role,managed_department").eq("id", userData.user.id).maybeSingle();
  if (profileError || !profile || !["admin", "department_manager"].includes(profile.role)) {
    return reply({ error: "ليس لديك صلاحية حذف الموظفين." }, 403);
  }

  let body: { employee_id?: string };
  try { body = await req.json(); } catch { return reply({ error: "بيانات الطلب غير صحيحة." }, 400); }
  const employeeId = body.employee_id;
  if (!employeeId || typeof employeeId !== "string") return reply({ error: "رقم الموظف مطلوب." }, 400);

  const { data: employee, error: employeeError } = await admin
    .from("employees").select("id,full_name,department,auth_user_id").eq("id", employeeId).maybeSingle();
  if (employeeError) return reply({ error: "تعذر قراءة بيانات الموظف: " + employeeError.message }, 500);
  if (!employee) return reply({ error: "الموظف غير موجود أو تم حذفه بالفعل." }, 404);
  if (employee.auth_user_id === userData.user.id) return reply({ error: "لا يمكن حذف حسابك الحالي من داخله. اطلب من المدير العام تنفيذ الإجراء عند الحاجة." }, 403);
  if (employee.auth_user_id) {
    const { data: targetProfile, error: targetProfileError } = await admin.from("profiles").select("role").eq("id", employee.auth_user_id).maybeSingle();
    if (targetProfileError) return reply({ error: "تعذر التحقق من صلاحية الحساب المرتبط: " + targetProfileError.message }, 500);
    if (profile.role === "department_manager" && targetProfile?.role !== "employee") return reply({ error: "لا يمكن لرئيس القسم حذف حساب بصلاحية إدارية." }, 403);
  }

  if (profile.role === "department_manager" && employee.department !== profile.managed_department) {
    return reply({ error: "لا يمكنك حذف موظف خارج قسمك." }, 403);
  }

  // Explicit permanent deletion: requests are removed first because their FK is RESTRICT.
  const { error: requestsError } = await admin.from("leave_requests").delete().eq("employee_id", employee.id);
  if (requestsError) return reply({ error: "تعذر حذف طلبات الموظف، ولم يتم حذف ملفه: " + requestsError.message }, 500);

  const { error: deleteEmployeeError } = await admin.from("employees").delete().eq("id", employee.id);
  if (deleteEmployeeError) return reply({ error: "تعذر حذف ملف الموظف: " + deleteEmployeeError.message }, 500);

  if (employee.auth_user_id) {
    const { error: authDeleteError } = await admin.auth.admin.deleteUser(employee.auth_user_id);
    if (authDeleteError) {
      return reply({
        success: true,
        warning: "تم حذف ملف الموظف وبيانات الإجازات، لكن تعذر حذف حساب تسجيل الدخول: " + authDeleteError.message,
        employee_name: employee.full_name,
      });
    }
  }

  return reply({ success: true, employee_name: employee.full_name });
});
