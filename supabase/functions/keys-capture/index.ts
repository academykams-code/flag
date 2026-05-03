import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

/**
 * Verifies the provider payment for a pending batch and, on success,
 * generates the license keys. Idempotent — safe to call repeatedly.
 * Body: { batch_id: string, provider: "stripe"|"paypal", session_id?: string, order_id?: string, token?: string }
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

function makeCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = new Uint8Array(20);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < 20; i++) {
    out += alphabet[buf[i] % alphabet.length];
    if (i % 5 === 4 && i !== 19) out += "-";
  }
  return out;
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
    const body = await req.json().catch(() => ({}));
    const batchId = body.batch_id as string | undefined;
    if (!batchId) return json({ error: "batch_id required" }, 400);

    const { data: batch } = await admin.from("key_batches").select("*").eq("id", batchId).maybeSingle();
    if (!batch) return json({ error: "batch_not_found" }, 404);
    if (batch.reseller_id !== u.user.id) return json({ error: "forbidden" }, 403);
    if (batch.status === "paid") {
      const { data: existing } = await admin.from("license_keys")
        .select("code").eq("batch_id", batchId);
      return json({ ok: true, codes: existing?.map((k) => k.code) ?? [] });
    }

    const provider = String(body.provider ?? batch.provider);
    let paid = false;

    if (provider === "stripe") {
      const { data: s } = await admin.from("app_settings").select("stripe_secret_key").eq("id", 1).maybeSingle();
      const key = Deno.env.get("STRIPE_SECRET_KEY") || s?.stripe_secret_key;
      if (!key) return json({ error: "Stripe not configured" }, 503);
      const sessionId = (body.session_id as string) || batch.provider_ref;
      if (!sessionId) return json({ error: "session_id required" }, 400);
      const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${key}` },
      });
      const session = await r.json();
      if (!r.ok) return json({ error: session.error?.message ?? "stripe_error" }, 500);
      paid = session.payment_status === "paid" && session.metadata?.batch_id === batchId;
    } else if (provider === "paypal") {
      const { data: s } = await admin.from("app_settings").select("paypal_mode,paypal_client_id,paypal_client_secret").eq("id", 1).maybeSingle();
      const id = Deno.env.get("PAYPAL_CLIENT_ID") || s?.paypal_client_id;
      const secret = Deno.env.get("PAYPAL_CLIENT_SECRET") || s?.paypal_client_secret;
      if (!id || !secret) return json({ error: "PayPal not configured" }, 503);
      const mode = s?.paypal_mode ?? "sandbox";
      const token = await paypalToken(mode, id, secret);
      const orderId = (body.order_id as string) || (body.token as string) || batch.provider_ref;
      if (!orderId) return json({ error: "order_id required" }, 400);
      // Capture order
      const cap = await fetch(`${PAYPAL_BASE(mode)}/v2/checkout/orders/${orderId}/capture`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      const capData = await cap.json();
      // 422 ORDER_ALREADY_CAPTURED → fall back to GET
      if (!cap.ok && cap.status !== 422) {
        // Verify by GET in case already captured
        const g = await fetch(`${PAYPAL_BASE(mode)}/v2/checkout/orders/${orderId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const gData = await g.json();
        paid = g.ok && gData.status === "COMPLETED" && gData.purchase_units?.[0]?.custom_id === batchId;
      } else {
        paid = (capData.status === "COMPLETED") && capData.purchase_units?.[0]?.custom_id === batchId;
      }
    } else {
      return json({ error: "unknown_provider" }, 400);
    }

    if (!paid) return json({ error: "payment_not_confirmed" }, 402);

    // Generate keys atomically (best-effort)
    const rows: Array<Record<string, unknown>> = [];
    for (let i = 0; i < batch.quantity; i++) {
      rows.push({
        code: makeCode(),
        duration_days: batch.duration_days,
        batch_id: batch.id,
        reseller_id: batch.reseller_id,
        status: "unused",
      });
    }
    const { data: keys, error: kerr } = await admin.from("license_keys").insert(rows).select("code");
    if (kerr) return json({ error: kerr.message }, 400);

    await admin.from("key_batches").update({ status: "paid", updated_at: new Date().toISOString() }).eq("id", batch.id);

    await admin.from("reseller_transactions").insert({
      reseller_id: batch.reseller_id,
      batch_id: batch.id,
      kind: "purchase",
      amount_cents: batch.total_cents,
      currency: batch.currency,
      meta: { quantity: batch.quantity, duration_days: batch.duration_days, provider },
    });
    await admin.from("audit_log").insert({
      actor_id: u.user.id, action: "keys.purchase_capture", target: batch.id,
      meta: { provider, quantity: batch.quantity },
    });

    return json({ ok: true, codes: keys?.map((k) => k.code) ?? [] });
  } catch (e) {
    console.error("keys-capture failed", e);
    return json({ error: e instanceof Error ? e.message : "internal_error" }, 500);
  }
});