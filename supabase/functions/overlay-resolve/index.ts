import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { token } = await req.json().catch(() => ({}));
    if (!token || typeof token !== "string") {
      return new Response(JSON.stringify({ found: false }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("overlay_token", token)
      .maybeSingle();

    if (!profile) {
      return new Response(JSON.stringify({ found: false }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const uid = profile.id;
    const [{ data: sub }, { data: trial }, { data: roles }, { data: ugs }, { data: chatConn }] = await Promise.all([
      supabase.from("subscriptions").select("status").eq("user_id", uid).maybeSingle(),
      supabase.from("trials").select("ends_at").eq("user_id", uid).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", uid),
      supabase
        .from("user_game_settings")
        .select(
          "command_cooldown_seconds,spam_filter_enabled,spam_duplicate_window_seconds,spam_min_message_interval_seconds,blocked_words,blocked_commands,hit_sound,win_sound,hit_sound_url,win_sound_url,layout,theme,forced_mode",
        )
        .eq("user_id", uid)
        .maybeSingle(),
      supabase
        .from("user_chat_connections")
        .select("youtube_active,twitch_active,streamelements_active")
        .eq("user_id", uid)
        .maybeSingle(),
    ]);
    const isAdmin = roles?.some((r) => r.role === "admin") ?? false;
    const status = sub?.status ?? "inactive";
    const active = status === "active";
    const trialing = !!trial?.ends_at && new Date(trial.ends_at).getTime() > Date.now() && !active;
    const has_access = isAdmin || active || trialing;
    const chat_live = !!(chatConn?.youtube_active || chatConn?.twitch_active || chatConn?.streamelements_active);

    return new Response(
      JSON.stringify({
        found: true,
        user_id: uid,
        has_access,
        status,
        trial_ends_at: trial?.ends_at ?? null,
        user_game_settings: ugs ?? null,
        chat_live,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("overlay-resolve failed", err);
    return new Response(JSON.stringify({ found: false, error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
