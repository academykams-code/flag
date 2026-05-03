import type { RequestHandler } from "express";
import { createAdminClient, requireUser } from "./supabase.js";

const PAYPAL_BASE = (mode: string) =>
  mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

async function getAccessToken(mode: string, clientId: string, clientSecret: string) {
  const res = await fetch(`${PAYPAL_BASE(mode)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = (await res.json()) as { access_token?: string; error_description?: string };
  if (!res.ok) throw new Error(data.error_description ?? "PayPal auth failed");
  return data.access_token as string;
}

export const paypalCheckout: RequestHandler = async (req, res) => {
  try {
    const auth = await requireUser(req.header("authorization"));
    if ("error" in auth) return res.status(auth.status ?? 401).json({ error: auth.error });

    const clientId = process.env.PAYPAL_CLIENT_ID;
    const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
    if (!clientId || !clientSecret) return res.status(503).json({ error: "PayPal is not configured. Admin must add credentials." });

    const admin = createAdminClient();
    const { data: settings } = await admin
      .from("app_settings")
      .select("paypal_enabled,paypal_plan_id,paypal_mode,site_name")
      .eq("id", 1)
      .maybeSingle();

    if (!settings?.paypal_enabled) return res.status(503).json({ error: "PayPal is disabled by admin." });
    if (!settings.paypal_plan_id) return res.status(503).json({ error: "No PayPal Plan ID configured. Admin → Payments." });

    const mode = settings.paypal_mode ?? "sandbox";
    const accessToken = await getAccessToken(mode, clientId, clientSecret);
    const origin = req.header("origin") ?? `${req.protocol}://${req.get("host")}`;

    const subRes = await fetch(`${PAYPAL_BASE(mode)}/v1/billing/subscriptions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": `${auth.user.id}-${Date.now()}`,
      },
      body: JSON.stringify({
        plan_id: settings.paypal_plan_id,
        custom_id: auth.user.id,
        subscriber: { email_address: auth.user.email ?? undefined },
        application_context: {
          brand_name: settings.site_name ?? "FlagsBattle",
          user_action: "SUBSCRIBE_NOW",
          return_url: `${origin}/app/subscription?paypal=success`,
          cancel_url: `${origin}/app/subscription?paypal=cancel`,
        },
      }),
    });
    const sub = (await subRes.json()) as { id?: string; message?: string; links?: Array<{ rel: string; href: string }> };
    if (!subRes.ok) {
      console.error("PayPal subscription creation failed", sub);
      return res.status(500).json({ error: sub.message ?? "PayPal error" });
    }

    const approveLink = (sub.links ?? []).find((l: { rel: string; href: string }) => l.rel === "approve")?.href;
    if (!approveLink) return res.status(500).json({ error: "No approval URL returned by PayPal." });

    await admin.from("subscriptions").upsert(
      { user_id: auth.user.id, provider: "paypal", paypal_sub_id: sub.id, status: "inactive" },
      { onConflict: "user_id" },
    );

    return res.json({ url: approveLink, subscription_id: sub.id });
  } catch (err) {
    console.error("paypal-checkout failed", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};

export const paypalCapture: RequestHandler = async (req, res) => {
  try {
    const auth = await requireUser(req.header("authorization"));
    if ("error" in auth) return res.status(auth.status ?? 401).json({ error: auth.error });

    const subscriptionId = req.body?.subscription_id;
    if (!subscriptionId) return res.status(400).json({ error: "Missing subscription_id" });

    const clientId = process.env.PAYPAL_CLIENT_ID;
    const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
    if (!clientId || !clientSecret) return res.status(503).json({ error: "PayPal not configured." });

    const admin = createAdminClient();
    const { data: settings } = await admin.from("app_settings").select("paypal_mode").eq("id", 1).maybeSingle();
    const mode = settings?.paypal_mode ?? "sandbox";
    const accessToken = await getAccessToken(mode, clientId, clientSecret);

    const paypalRes = await fetch(`${PAYPAL_BASE(mode)}/v1/billing/subscriptions/${subscriptionId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const sub = (await paypalRes.json()) as {
      message?: string;
      custom_id?: string;
      status?: string;
      billing_info?: { next_billing_time?: string };
    };
    if (!paypalRes.ok) return res.status(500).json({ error: sub.message ?? "PayPal error" });
    if (!sub.custom_id || sub.custom_id !== auth.user.id) return res.status(403).json({ error: "Subscription does not belong to user." });

    const status = String(sub.status ?? "").toUpperCase();
    const active = status === "ACTIVE" || status === "APPROVAL_PENDING";
    await admin.from("subscriptions").upsert(
      {
        user_id: auth.user.id,
        provider: "paypal",
        paypal_sub_id: subscriptionId,
        status: active ? "active" : "inactive",
        current_period_end: sub.billing_info?.next_billing_time ?? null,
        plan: "paypal",
      },
      { onConflict: "user_id" },
    );

    return res.json({ status, active });
  } catch (err) {
    console.error("paypal-capture failed", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};