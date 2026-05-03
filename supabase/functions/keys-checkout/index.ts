import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

/**
 * Reseller key purchase checkout.
 * Body: { provider: "stripe" | "paypal", pricing_id: string, quantity: number }
 * Returns: { url } — redirect the reseller to the provider checkout page.
 *
 * On success the provider redirects back to /app/reseller?keys_checkout=success&session_id=...&provider=...
 * The frontend then calls keys-capture which verifies the payment and generates the keys.
 */

const PAYPAL_BASE = (mode: string) =>
  mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

async function paypalToken(mode: string, id: string, secret: string) {
  const r = await fetch(`${PAYPAL_BASE(mode)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error_description ?? "paypal_auth_failed");
  return d.access_token as string;
}

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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
    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", u.user.id);
    const roleSet = new Set((roles ?? []).map((r) => r.role));
    if (!(roleSet.has("reseller") || roleSet.has("admin"))) return json({ error: "forbidden" }, 403);

    const body = await req.json().catch(() => ({}));
    const provider = String(body.provider ?? "stripe");
    const pricingId = body.pricing_id as string | undefined;
    const quantity = Math.min(Math.max(parseInt(String(body.quantity ?? "0"), 10) || 0, 1), 1000);
    if (!pricingId || !quantity) return json({ error: "pricing_id and quantity required" }, 400);

    const { data: pricing } = await admin.from("key_pricing").select("*").eq("id", pricingId).maybeSingle();
    if (!pricing) return json({ error: "invalid_pricing" }, 400);

    const totalCents = pricing.price_cents * quantity;
    const currency = (pricing.currency || "usd").toLowerCase();
    const origin = req.headers.get("origin") ?? "";

    // Create a pending batch up-front so we can correlate the return.
    const { data: batch, error: berr } = await admin.from("key_batches").insert({
      reseller_id: u.user.id,
      pricing_id: pricingId,
      duration_days: pricing.duration_days,
      quantity,
      unit_price_cents: pricing.price_cents,
      total_cents: totalCents,
      currency,
      provider,
      status: "pending",
      note: `Reseller bulk purchase (${quantity} × ${pricing.duration_days}d)`,
    }).select().single();
    if (berr || !batch) return json({ error: berr?.message ?? "batch_failed" }, 400);

    const success = `${origin}/app/reseller?keys_checkout=success&batch_id=${batch.id}&provider=${provider}`;
    const cancel = `${origin}/app/reseller?keys_checkout=cancel&batch_id=${batch.id}`;

    if (provider === "stripe") {
      const { data: s } = await admin.from("app_settings").select("stripe_secret_key").eq("id", 1).maybeSingle();
      const key = Deno.env.get("STRIPE_SECRET_KEY") || s?.stripe_secret_key;
      if (!key) return json({ error: "Stripe is not configured." }, 503);
      const params = new URLSearchParams();
      params.append("mode", "payment");
      params.append("success_url", `${success}&session_id={CHECKOUT_SESSION_ID}`);
      params.append("cancel_url", cancel);
      params.append("client_reference_id", u.user.id);
      params.append("customer_email", u.user.email ?? "");
      params.append("line_items[0][quantity]", String(quantity));
      params.append("line_items[0][price_data][currency]", currency);
      params.append("line_items[0][price_data][unit_amount]", String(pricing.price_cents));
      params.append("line_items[0][price_data][product_data][name]",
        `License key — ${pricing.label} (${pricing.duration_days} days)`);
      params.append("metadata[batch_id]", batch.id);
      params.append("metadata[reseller_id]", u.user.id);

      const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });
      const session = await r.json();
      if (!r.ok) return json({ error: session.error?.message ?? "stripe_error" }, 500);
      await admin.from("key_batches").update({ provider_ref: session.id }).eq("id", batch.id);
      return json({ url: session.url });
    }

    if (provider === "paypal") {
      const { data: s } = await admin.from("app_settings").select("paypal_mode,site_name,paypal_client_id,paypal_client_secret").eq("id", 1).maybeSingle();
      const id = Deno.env.get("PAYPAL_CLIENT_ID") || s?.paypal_client_id;
      const secret = Deno.env.get("PAYPAL_CLIENT_SECRET") || s?.paypal_client_secret;
      if (!id || !secret) return json({ error: "PayPal not configured." }, 503);
      const mode = s?.paypal_mode ?? "sandbox";
      const token = await paypalToken(mode, id, secret);

      const r = await fetch(`${PAYPAL_BASE(mode)}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{
            custom_id: batch.id,
            description: `License keys (${quantity} × ${pricing.duration_days}d)`,
            amount: { currency_code: currency.toUpperCase(), value: (totalCents / 100).toFixed(2) },
          }],
          application_context: {
            brand_name: s?.site_name ?? "FlagsBattle",
            user_action: "PAY_NOW",
            return_url: success,
            cancel_url: cancel,
          },
        }),
      });
      const order = await r.json();
      if (!r.ok) return json({ error: order.message ?? "paypal_error" }, 500);
      const approve = (order.links ?? []).find((l: { rel: string; href: string }) => l.rel === "approve")?.href;
      if (!approve) return json({ error: "no_approve_link" }, 500);
      await admin.from("key_batches").update({ provider_ref: order.id }).eq("id", batch.id);
      return json({ url: approve });
    }

    return json({ error: "unknown_provider" }, 400);
  } catch (e) {
    console.error("keys-checkout failed", e);
    return json({ error: e instanceof Error ? e.message : "internal_error" }, 500);
  }
});