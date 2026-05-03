import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

// Stripe-checkout placeholder. Built-in Stripe is enabled via Lovable's
// payments tool; once the merchant claims the account and a price is configured,
// this function creates a checkout session for the logged-in user.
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
      .select("stripe_price_id,price_cents,currency,site_name,stripe_secret_key,stripe_enabled")
      .eq("id", 1)
      .maybeSingle();

    if (settings && settings.stripe_enabled === false) {
      return new Response(JSON.stringify({ error: "Stripe is disabled by admin." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") || settings?.stripe_secret_key;
    if (!stripeKey) {
      return new Response(
        JSON.stringify({
          error: "Stripe is not yet configured. The admin must enable built-in Stripe payments and set a price ID.",
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!settings?.stripe_price_id) {
      return new Response(
        JSON.stringify({ error: "No Stripe Price ID configured. Admin → Payments." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const origin = req.headers.get("origin") ?? "";
    const params = new URLSearchParams();
    params.append("mode", "subscription");
    params.append("line_items[0][price]", settings.stripe_price_id);
    params.append("line_items[0][quantity]", "1");
    params.append("success_url", `${origin}/app/subscription?status=success`);
    params.append("cancel_url", `${origin}/app/subscription?status=cancel`);
    params.append("customer_email", u.user.email ?? "");
    params.append("client_reference_id", u.user.id);

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });
    const session = await res.json();
    if (!res.ok) {
      return new Response(JSON.stringify({ error: session.error?.message ?? "Stripe error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ url: session.url }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("stripe-checkout failed", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
