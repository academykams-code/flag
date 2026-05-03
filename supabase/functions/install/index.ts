import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Refuse if already installed
    const { data: settings } = await supabase
      .from("app_settings")
      .select("installed_at")
      .eq("id", 1)
      .maybeSingle();
    if (settings?.installed_at) {
      return new Response(JSON.stringify({ error: "Already installed" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const installSecret = Deno.env.get("INSTALL_SECRET");
    const providedSecret = req.headers.get("x-install-secret") ?? body?.setup_token;
    if (!installSecret || providedSecret !== installSecret) {
      return new Response(JSON.stringify({ error: "Invalid setup token" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { email, password, site_name, price_cents, trial_days, trial_minutes } = body ?? {};
    if (!email || !password || password.length < 8) {
      return new Response(JSON.stringify({ error: "Invalid email or password (min 8 chars)" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create admin user
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createErr || !created?.user) {
      return new Response(JSON.stringify({ error: createErr?.message ?? "User creation failed" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const uid = created.user.id;

    // Promote to admin
    await supabase.from("user_roles").upsert({ user_id: uid, role: "admin" });

    // Save settings + lock install (upsert in case row missing)
    await supabase
      .from("app_settings")
      .upsert({
        id: 1,
        site_name: site_name || "FlagsBattle",
        price_cents: Number(price_cents) || 3000,
        trial_days: Number(trial_days) || 1,
        trial_minutes: Number(trial_minutes) || 30,
        installed_at: new Date().toISOString(),
      });

    await supabase.from("audit_log").insert({
      actor_id: uid,
      action: "install",
      target: "app_settings",
      meta: { site_name, price_cents, trial_days, trial_minutes },
    });

    return new Response(JSON.stringify({ ok: true, user_id: uid }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("install failed", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
