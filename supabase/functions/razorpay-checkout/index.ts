import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

/**
 * Razorpay checkout creator.
 * Body:
 *  - { kind: "subscription" }  → creates a Razorpay subscription using app_settings.razorpay_plan_id
 *  - { kind: "keys", pricing_id, quantity } → creates a Razorpay one-time order, plus a pending key_batches row
 *
 * Returns: { key_id, subscription_id?, order_id?, amount?, currency?, batch_id?, name }
 * Frontend then opens Razorpay Checkout (https://checkout.razorpay.com/v1/checkout.js)
 * and calls razorpay-verify on success.
 */

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function rzp(path: string, keyId: string, keySecret: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.description ?? d.error?.code ?? "razorpay_error");
  return d;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "not_authenticated" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: "not_authenticated" }, 401);

    const admin = createClient(url, service);
    const { data: settings } = await admin
      .from("app_settings")
      .select("site_name, razorpay_enabled, razorpay_key_id, razorpay_key_secret, razorpay_plan_id")
      .eq("id", 1)
      .maybeSingle();

    if (!settings?.razorpay_enabled) return json({ error: "Razorpay is disabled by admin." }, 503);
    const keyId = Deno.env.get("RAZORPAY_KEY_ID") || settings?.razorpay_key_id;
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET") || settings?.razorpay_key_secret;
    if (!keyId || !keySecret) return json({ error: "Razorpay is not configured." }, 503);

    const body = await req.json().catch(() => ({}));
    const kind = String(body.kind ?? "subscription");

    if (kind === "subscription") {
      if (!settings.razorpay_plan_id) return json({ error: "No Razorpay Plan ID configured." }, 503);
      const sub = await rzp("/subscriptions", keyId, keySecret, {
        method: "POST",
        body: JSON.stringify({
          plan_id: settings.razorpay_plan_id,
          total_count: 120,
          customer_notify: 1,
          notes: { user_id: u.user.id },
        }),
      });
      await admin.from("subscriptions").upsert(
        { user_id: u.user.id, provider: "razorpay", status: "inactive", plan: "razorpay", updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
      return json({
        key_id: keyId,
        subscription_id: sub.id,
        name: settings.site_name ?? "FlagsBattle",
        email: u.user.email,
      });
    }

    if (kind === "keys") {
      const pricingId = body.pricing_id as string | undefined;
      const quantity = Math.min(Math.max(parseInt(String(body.quantity ?? "0"), 10) || 0, 1), 1000);
      if (!pricingId || !quantity) return json({ error: "pricing_id and quantity required" }, 400);
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", u.user.id);
      const roleSet = new Set((roles ?? []).map((r) => r.role));
      if (!(roleSet.has("reseller") || roleSet.has("admin"))) return json({ error: "forbidden" }, 403);

      const { data: pricing } = await admin.from("key_pricing").select("*").eq("id", pricingId).maybeSingle();
      if (!pricing) return json({ error: "invalid_pricing" }, 400);
      const totalCents = pricing.price_cents * quantity;
      const currency = (pricing.currency || "usd").toLowerCase();

      const { data: batch, error: berr } = await admin.from("key_batches").insert({
        reseller_id: u.user.id, pricing_id: pricingId, duration_days: pricing.duration_days,
        quantity, unit_price_cents: pricing.price_cents, total_cents: totalCents,
        currency, provider: "razorpay", status: "pending",
        note: `Reseller bulk purchase via Razorpay (${quantity} × ${pricing.duration_days}d)`,
      }).select().single();
      if (berr || !batch) return json({ error: berr?.message ?? "batch_failed" }, 400);

      const order = await rzp("/orders", keyId, keySecret, {
        method: "POST",
        body: JSON.stringify({
          amount: totalCents, // Razorpay uses smallest unit
          currency: currency.toUpperCase(),
          receipt: batch.id.slice(0, 40),
          notes: { batch_id: batch.id, reseller_id: u.user.id },
        }),
      });
      await admin.from("key_batches").update({ provider_ref: order.id }).eq("id", batch.id);

      return json({
        key_id: keyId,
        order_id: order.id,
        amount: totalCents,
        currency: currency.toUpperCase(),
        batch_id: batch.id,
        name: settings.site_name ?? "FlagsBattle",
        email: u.user.email,
      });
    }

    return json({ error: "unknown_kind" }, 400);
  } catch (e) {
    console.error("razorpay-checkout failed", e);
    return json({ error: e instanceof Error ? e.message : "internal_error" }, 500);
  }
});