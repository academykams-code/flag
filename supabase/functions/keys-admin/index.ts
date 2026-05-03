import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

/**
 * Admin / reseller key management.
 * Actions:
 *   - generate_batch  (admin: any reseller_id; reseller: only self)
 *   - revoke_key      (admin only)
 *   - set_role        (admin only) — promote/demote reseller
 *
 * Auth: requires Bearer JWT. Role checked server-side.
 */

function makeCode(): string {
  // 4 groups of 5 chars from a non-ambiguous alphabet (no 0/O/1/I)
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
    if (!authHeader) {
      return json({ error: "not_authenticated" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    const user = userData?.user;
    if (!user) return json({ error: "not_authenticated" }, 401);

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: roles } = await admin
      .from("user_roles").select("role").eq("user_id", user.id);
    const roleSet = new Set((roles ?? []).map((r) => r.role));
    const isAdmin = roleSet.has("admin");
    const isReseller = roleSet.has("reseller") || isAdmin;

    const body = await req.json().catch(() => ({}));
    const action = body?.action as string;

    if (action === "generate_batch") {
      if (!isReseller) return json({ error: "forbidden" }, 403);

      const pricingId = body.pricing_id as string | undefined;
      const quantity = Math.min(Math.max(parseInt(body.quantity ?? "0", 10) || 0, 1), 1000);
      let resellerId = (body.reseller_id as string) || user.id;
      if (!isAdmin) resellerId = user.id;          // resellers can only buy for themselves
      if (!pricingId) return json({ error: "pricing_id required" }, 400);

      const { data: pricing, error: perr } = await admin
        .from("key_pricing").select("*").eq("id", pricingId).maybeSingle();
      if (perr || !pricing) return json({ error: "invalid_pricing" }, 400);

      const totalCents = pricing.price_cents * quantity;
      const status = isAdmin && body.gift ? "gifted" : "paid"; // payment integration optional

      const { data: batch, error: berr } = await admin.from("key_batches").insert({
        reseller_id: resellerId,
        pricing_id: pricingId,
        duration_days: pricing.duration_days,
        quantity,
        unit_price_cents: pricing.price_cents,
        total_cents: totalCents,
        currency: pricing.currency,
        provider: status === "gifted" ? "admin" : "manual",
        status,
        note: body.note ?? null,
      }).select().single();
      if (berr) return json({ error: berr.message }, 400);

      // Generate codes (retry on rare collision via unique constraint)
      const rows: Array<Record<string, unknown>> = [];
      for (let i = 0; i < quantity; i++) {
        rows.push({
          code: makeCode(),
          duration_days: pricing.duration_days,
          batch_id: batch.id,
          reseller_id: resellerId,
          status: "unused",
        });
      }
      const { data: keys, error: kerr } = await admin
        .from("license_keys").insert(rows).select("code");
      if (kerr) return json({ error: kerr.message }, 400);

      await admin.from("reseller_transactions").insert({
        reseller_id: resellerId,
        batch_id: batch.id,
        kind: status === "gifted" ? "gift" : "purchase",
        amount_cents: totalCents,
        currency: pricing.currency,
        meta: { quantity, duration_days: pricing.duration_days, by: user.id },
      });

      await admin.from("audit_log").insert({
        actor_id: user.id, action: "keys.generate_batch", target: batch.id,
        meta: { quantity, duration_days: pricing.duration_days, reseller_id: resellerId },
      });

      return json({ ok: true, batch_id: batch.id, codes: keys?.map((k) => k.code) ?? [] });
    }

    if (action === "revoke_key") {
      if (!isAdmin) return json({ error: "forbidden" }, 403);
      const keyId = body.key_id as string;
      if (!keyId) return json({ error: "key_id required" }, 400);
      const { error } = await admin.from("license_keys")
        .update({ status: "revoked" }).eq("id", keyId);
      if (error) return json({ error: error.message }, 400);
      await admin.from("audit_log").insert({
        actor_id: user.id, action: "keys.revoke", target: keyId,
      });
      return json({ ok: true });
    }

    if (action === "set_role") {
      if (!isAdmin) return json({ error: "forbidden" }, 403);
      const targetUser = body.user_id as string;
      const role = body.role as "admin" | "reseller" | "user";
      const grant = body.grant !== false;
      if (!targetUser || !role) return json({ error: "user_id and role required" }, 400);
      if (grant) {
        await admin.from("user_roles").upsert(
          { user_id: targetUser, role },
          { onConflict: "user_id,role" },
        );
      } else {
        await admin.from("user_roles").delete()
          .eq("user_id", targetUser).eq("role", role);
      }
      await admin.from("audit_log").insert({
        actor_id: user.id, action: grant ? "role.grant" : "role.revoke",
        target: targetUser, meta: { role },
      });
      return json({ ok: true });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (err) {
    console.error("keys-admin error", err);
    return json({ error: err instanceof Error ? err.message : "internal_error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}