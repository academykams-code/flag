import express from "express";
import { createAdminClient, getRequiredEnv } from "./supabase.js";
import { paypalCapture, paypalCheckout } from "./paypal.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", process.env.CORS_ORIGIN ?? "*");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type, apikey, x-client-info");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true }));
app.post("/functions/v1/paypal-checkout", paypalCheckout);
app.post("/functions/v1/paypal-capture", paypalCapture);

app.post("/functions/v1/overlay-resolve", async (req, res) => {
  try {
    const token = req.body?.token;
    if (!token || typeof token !== "string") return res.status(400).json({ found: false });

    const admin = createAdminClient();
    const { data: profile } = await admin.from("profiles").select("id").eq("overlay_token", token).maybeSingle();
    if (!profile) return res.json({ found: false });

    const [{ data: sub }, { data: trial }, { data: roles }] = await Promise.all([
      admin.from("subscriptions").select("status").eq("user_id", profile.id).maybeSingle(),
      admin.from("trials").select("ends_at").eq("user_id", profile.id).maybeSingle(),
      admin.from("user_roles").select("role").eq("user_id", profile.id),
    ]);
    const status = sub?.status ?? "inactive";
    const active = status === "active";
    const trialing = !!trial?.ends_at && new Date(trial.ends_at).getTime() > Date.now() && !active;
    const isAdmin = roles?.some((role) => role.role === "admin") ?? false;

    return res.json({
      found: true,
      user_id: profile.id,
      has_access: isAdmin || active || trialing,
      status,
      trial_ends_at: trial?.ends_at ?? null,
    });
  } catch (err) {
    console.error("overlay-resolve failed", err);
    return res.status(500).json({ found: false, error: "Internal server error" });
  }
});

app.post("/functions/v1/install", async (req, res) => {
  try {
    const admin = createAdminClient();
    const { data: settings } = await admin.from("app_settings").select("installed_at").eq("id", 1).maybeSingle();
    if (settings?.installed_at) return res.status(403).json({ error: "Already installed" });

    const installSecret = process.env.INSTALL_SECRET;
    const providedSecret = req.header("x-install-secret") ?? req.body?.setup_token;
    if (!installSecret || providedSecret !== installSecret) return res.status(403).json({ error: "Invalid setup token" });

    const { email, password, site_name, price_cents, trial_days, trial_minutes } = req.body ?? {};
    if (!email || !password || password.length < 8) return res.status(400).json({ error: "Invalid email or password (min 8 chars)" });

    const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !created?.user) return res.status(400).json({ error: error?.message ?? "User creation failed" });

    const userId = created.user.id;
    await admin.from("user_roles").upsert({ user_id: userId, role: "admin" });
    await admin.from("app_settings").upsert({
      id: 1,
      site_name: site_name || "FlagsBattle",
      price_cents: Number(price_cents) || 3000,
      trial_days: Number(trial_days) || 1,
      trial_minutes: Number(trial_minutes) || 30,
      installed_at: new Date().toISOString(),
    });
    await admin.from("audit_log").insert({
      actor_id: userId,
      action: "install",
      target: "app_settings",
      meta: { site_name, price_cents, trial_days, trial_minutes },
    });

    return res.json({ ok: true, user_id: userId });
  } catch (err) {
    console.error("install failed", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

getRequiredEnv("SUPABASE_URL");
getRequiredEnv("SUPABASE_ANON_KEY");
getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");

app.listen(port, () => {
  console.log(`Node function export listening on :${port}`);
});

export default app;