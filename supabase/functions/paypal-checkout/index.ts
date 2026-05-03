import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

// Creates a PayPal subscription and returns the approval URL the user must
// visit to authorize the recurring payment. The plan ID and mode (sandbox/live)
// are read from app_settings; credentials come from project secrets.
const PAYPAL_BASE = (mode: string) =>
  mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

async function getAccessToken(mode: string, clientId: string, clientSecret: string) {
  const res = await fetch(`${PAYPAL_BASE(mode)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description ?? "PayPal auth failed");
  return data.access_token as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: u } = await supabase.auth.getUser();
    if (!u?.user) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: settings } = await admin
      .from("app_settings")
      .select("paypal_enabled,paypal_plan_id,paypal_mode,site_name,paypal_client_id,paypal_client_secret")
      .eq("id", 1)
      .maybeSingle();

    const clientId = Deno.env.get("PAYPAL_CLIENT_ID") || settings?.paypal_client_id;
    const clientSecret = Deno.env.get("PAYPAL_CLIENT_SECRET") || settings?.paypal_client_secret;
    if (!clientId || !clientSecret) {
      return new Response(
        JSON.stringify({ error: "PayPal is not configured. Admin must add credentials." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!settings?.paypal_enabled) {
      return new Response(JSON.stringify({ error: "PayPal is disabled by admin." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!settings.paypal_plan_id) {
      return new Response(JSON.stringify({ error: "No PayPal Plan ID configured. Admin → Payments." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const mode = settings.paypal_mode ?? "sandbox";
    const accessToken = await getAccessToken(mode, clientId, clientSecret);
    const origin = req.headers.get("origin") ?? "";

    const subRes = await fetch(`${PAYPAL_BASE(mode)}/v1/billing/subscriptions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": `${u.user.id}-${Date.now()}`,
      },
      body: JSON.stringify({
        plan_id: settings.paypal_plan_id,
        custom_id: u.user.id,
        subscriber: { email_address: u.user.email ?? undefined },
        application_context: {
          brand_name: settings.site_name ?? "FlagsBattle",
          user_action: "SUBSCRIBE_NOW",
          return_url: `${origin}/app/subscription?paypal=success`,
          cancel_url: `${origin}/app/subscription?paypal=cancel`,
        },
      }),
    });
    const sub = await subRes.json();
    if (!subRes.ok) {
      console.error("PayPal subscription creation failed", sub);
      return new Response(JSON.stringify({ error: sub.message ?? "PayPal error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const approveLink = (sub.links ?? []).find((l: { rel: string; href: string }) => l.rel === "approve")?.href;
    if (!approveLink) {
      return new Response(JSON.stringify({ error: "No approval URL returned by PayPal." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Pre-record subscription so we can correlate the return.
    await admin.from("subscriptions").upsert(
      {
        user_id: u.user.id,
        provider: "paypal",
        paypal_sub_id: sub.id,
        status: "inactive",
      },
      { onConflict: "user_id" },
    );

    return new Response(JSON.stringify({ url: approveLink, subscription_id: sub.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("paypal-checkout failed", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
