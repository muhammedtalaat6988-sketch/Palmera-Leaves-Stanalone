(() => {
  const cfg = window.APP_CONFIG;
  const client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  const show = id => ["authPanel","changePanel","homePanel"].forEach(x => $(x).classList.toggle("hidden", x !== id));
  const say = (id, text, ok=false) => { $(id).textContent = text; $(id).style.color = ok ? "#17634d" : "#a13d32"; };

  async function refresh() {
    const { data: { session } } = await client.auth.getSession();
    if (!session) { show("authPanel"); return; }
    const { data: profile } = await client.from("profiles").select("role,must_change_password").eq("id", session.user.id).maybeSingle();
    if (!profile || profile.must_change_password) { show("changePanel"); return; }
    $("userEmail").textContent = session.user.email || "";
    $("roleText").textContent = profile.role === "admin" ? "صلاحية: المدير العام" : "صلاحية: موظف";
    show("homePanel");
  }

  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault(); say("message","جارٍ تسجيل الدخول…",true);
    const { error } = await client.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
    if (error) { say("message","تعذر تسجيل الدخول: " + error.message); return; }
    await refresh();
  });

  $("changeForm").addEventListener("submit", async e => {
    e.preventDefault();
    const a = $("newPassword").value, b = $("confirmPassword").value;
    if (a.length < 8) return say("changeMessage","كلمة المرور يجب ألا تقل عن 8 أحرف.");
    if (a !== b) return say("changeMessage","كلمتا المرور غير متطابقتين.");
    const { data: { user } } = await client.auth.getUser();
    const { error: passError } = await client.auth.updateUser({ password: a });
    if (passError) return say("changeMessage",passError.message);
    const { error } = await client.from("profiles").update({ must_change_password:false }).eq("id", user.id);
    if (error) return say("changeMessage","تم تغيير كلمة المرور، لكن تعذر تحديث حالة الحساب. تواصل مع المدير.");
    say("changeMessage","تم تغيير كلمة المرور بنجاح.",true); await refresh();
  });

  $("logout").addEventListener("click", async () => { await client.auth.signOut(); await refresh(); });
  client.auth.onAuthStateChange(() => { setTimeout(refresh,0); });
  refresh();
})();