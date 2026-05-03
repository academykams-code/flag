import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

/**
 * Verifies Razorpay signatures and finalizes the purchase.
 * Body (subscription):
 *   { kind: "subscription", razorpay_payment_id, razorpay_subscription_id, razorpay_signature }
 * Body (keys):
 *   { kind: "keys", batch_id, razorpay_order_id, razorpay_payment_id, razorpay_signature }
 *
 * Signature spec (Razorpay docs):
 *   - subscription: HMAC_SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, key_secret)
 *   - order:        HMAC_SHA256(razorpay_order_id   + "|" + razorpay_payment_id,     key_secret)
 */

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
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
      .select("razorpay_key_secret")
      .eq("id", 1).maybeSingle();
    const secret = Deno.env.get("RAZORPAY_KEY_SECRET") || settings?.razorpay_key_secret;
    if (!secret) return json({ error: "Razorpay not configured" }, 503);

    const body = await req.json().catch(() => ({}));
    const kind = String(body.kind ?? "");

    if (kind === "subscription") {
      const pid = String(body.razorpay_payment_id ?? "");
      const sid = String(body.razorpay_subscription_id ?? "");
      const sig = String(body.razorpay_signature ?? "");
      if (!pid || !sid || !sig) return json({ error: "missing_fields" }, 400);
      const expected = await hmacSha256Hex(secret, `${pid}|${sid}`);
      if (expected !== sig) return json({ error: "invalid_signature" }, 400);

      // Activate subscription for ~31 days; will be refreshed on subsequent charges.
      const periodEnd = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString();
      await admin.from("subscriptions").upsert({
        user_id: u.user.id, provider: "razorpay", status: "active",
        plan: "razorpay", current_period_end: periodEnd, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      await admin.from("audit_log").insert({
        actor_id: u.user.id, action: "razorpay.subscription_active", target: sid,
        meta: { payment_id: pid },
      });
      return json({ ok: true, active: true });
    }

    if (kind === "keys") {
      const batchId = String(body.batch_id ?? "");
      const oid = String(body.razorpay_order_id ?? "");
      const pid = String(body.razorpay_payment_id ?? "");
      const sig = String(body.razorpay_signature ?? "");
      if (!batchId || !oid || !pid || !sig) return json({ error: "missing_fields" }, 400);
      const expected = await hmacSha256Hex(secret, `${oid}|${pid}`);
      if (expected !== sig) return json({ error: "invalid_signature" }, 400);

      const { data: batch } = await admin.from("key_batches").select("*").eq("id", batchId).maybeSingle();
      if (!batch) return json({ error: "batch_not_found" }, 404);
      if (batch.reseller_id !== u.user.id) return json({ error: "forbidden" }, 403);
      if (batch.provider_ref && batch.provider_ref !== oid) return json({ error: "order_mismatch" }, 400);
      if (batch.status === "paid") {
        const { data: existing } = await admin.from("license_keys").select("code").eq("batch_id", batchId);
        return json({ ok: true, codes: existing?.map((k) => k.code) ?? [] });
      }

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
        reseller_id: batch.reseller_id, batch_id: batch.id, kind: "purchase",
        amount_cents: batch.total_cents, currency: batch.currency,
        meta: { quantity: batch.quantity, duration_days: batch.duration_days, provider: "razorpay", payment_id: pid },
      });
      await admin.from("audit_log").insert({
        actor_id: u.user.id, action: "keys.purchase_capture", target: batch.id,
        meta: { provider: "razorpay", quantity: batch.quantity },
      });
      return json({ ok: true, codes: keys?.map((k) => k.code) ?? [] });
    }

    return json({ error: "unknown_kind" }, 400);
  } catch (e) {
    console.error("razorpay-verify failed", e);
    return json({ error: e instanceof Error ? e.message : "internal_error" }, 500);
  }
});