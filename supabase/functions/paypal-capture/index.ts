import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

// Verifies a PayPal subscription after the user returns from approval.
// If the subscription is ACTIVE/APPROVAL_PENDING we mark the user as active.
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

    const body = await req.json().catch(() => ({}));
    const subscriptionId = (body as { subscription_id?: string }).subscription_id;
    if (!subscriptionId) {
      return new Response(JSON.stringify({ error: "Missing subscription_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: settings } = await admin
      .from("app_settings")
      .select("paypal_mode,paypal_client_id,paypal_client_secret")
      .eq("id", 1)
      .maybeSingle();
    const clientId = Deno.env.get("PAYPAL_CLIENT_ID") || settings?.paypal_client_id;
    const clientSecret = Deno.env.get("PAYPAL_CLIENT_SECRET") || settings?.paypal_client_secret;
    if (!clientId || !clientSecret) {
      return new Response(JSON.stringify({ error: "PayPal not configured." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const mode = settings?.paypal_mode ?? "sandbox";

    const accessToken = await getAccessToken(mode, clientId, clientSecret);
    const res = await fetch(`${PAYPAL_BASE(mode)}/v1/billing/subscriptions/${subscriptionId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const sub = await res.json();
    if (!res.ok) {
      return new Response(JSON.stringify({ error: sub.message ?? "PayPal error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Confirm this subscription belongs to this user. Reject when custom_id is missing or mismatched.
    if (!sub.custom_id || sub.custom_id !== u.user.id) {
      return new Response(JSON.stringify({ error: "Subscription does not belong to user." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const status = String(sub.status ?? "").toUpperCase();
    const isActive = status === "ACTIVE" || status === "APPROVAL_PENDING";
    const periodEnd = sub.billing_info?.next_billing_time ?? null;

    await admin.from("subscriptions").upsert(
      {
        user_id: u.user.id,
        provider: "paypal",
        paypal_sub_id: subscriptionId,
        status: isActive ? "active" : "inactive",
        current_period_end: periodEnd,
        plan: "paypal",
      },
      { onConflict: "user_id" },
    );

    return new Response(JSON.stringify({ status, active: isActive }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("paypal-capture failed", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
