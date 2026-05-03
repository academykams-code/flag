import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export default function AdminPayments() {
  const { toast } = useToast();
  const [priceUsd, setPriceUsd] = useState("30");
  const [stripeEnabled, setStripeEnabled] = useState(true);
  const [stripePriceId, setStripePriceId] = useState("");
  const [stripeSecretKey, setStripeSecretKey] = useState("");
  const [paypalEnabled, setPaypalEnabled] = useState(false);
  const [paypalPlanId, setPaypalPlanId] = useState("");
  const [paypalMode, setPaypalMode] = useState<"sandbox" | "live">("sandbox");
  const [paypalClientId, setPaypalClientId] = useState("");
  const [paypalClientSecret, setPaypalClientSecret] = useState("");
  const [razorpayEnabled, setRazorpayEnabled] = useState(false);
  const [razorpayKeyId, setRazorpayKeyId] = useState("");
  const [razorpayKeySecret, setRazorpayKeySecret] = useState("");
  const [razorpayPlanId, setRazorpayPlanId] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("price_cents,stripe_enabled,stripe_price_id,stripe_secret_key,paypal_enabled,paypal_plan_id,paypal_mode,paypal_client_id,paypal_client_secret,razorpay_enabled,razorpay_key_id,razorpay_key_secret,razorpay_plan_id")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setPriceUsd(((data.price_cents ?? 3000) / 100).toString());
          setStripeEnabled(data.stripe_enabled !== false);
          setStripePriceId(data.stripe_price_id ?? "");
          setStripeSecretKey(data.stripe_secret_key ?? "");
          setPaypalEnabled(!!data.paypal_enabled);
          setPaypalPlanId(data.paypal_plan_id ?? "");
          setPaypalMode((data.paypal_mode as "sandbox" | "live") ?? "sandbox");
          setPaypalClientId(data.paypal_client_id ?? "");
          setPaypalClientSecret(data.paypal_client_secret ?? "");
          setRazorpayEnabled(!!data.razorpay_enabled);
          setRazorpayKeyId(data.razorpay_key_id ?? "");
          setRazorpayKeySecret(data.razorpay_key_secret ?? "");
          setRazorpayPlanId(data.razorpay_plan_id ?? "");
        }
        setLoading(false);
      });
  }, []);

  const save = async () => {
    const { error } = await supabase
      .from("app_settings")
      .update({
        price_cents: Math.round(Number(priceUsd) * 100),
        stripe_enabled: stripeEnabled,
        stripe_price_id: stripePriceId || null,
        stripe_secret_key: stripeSecretKey || null,
        paypal_enabled: paypalEnabled,
        paypal_plan_id: paypalPlanId || null,
        paypal_mode: paypalMode,
        paypal_client_id: paypalClientId || null,
        paypal_client_secret: paypalClientSecret || null,
        razorpay_enabled: razorpayEnabled,
        razorpay_key_id: razorpayKeyId || null,
        razorpay_key_secret: razorpayKeySecret || null,
        razorpay_plan_id: razorpayPlanId || null,
      })
      .eq("id", 1);
    toast(error ? { title: "Save failed", description: error.message, variant: "destructive" } : { title: "Saved" });
  };

  if (loading) return null;

  return (
    <div className="space-y-4 max-w-2xl">
      <h1 className="font-display text-2xl">Payments</h1>

      <Card className="p-6 panel-glass space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg">Stripe</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{stripeEnabled ? "Enabled" : "Disabled"}</span>
            <Switch checked={stripeEnabled} onCheckedChange={setStripeEnabled} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Lovable's built-in Stripe handles checkout — no key entry needed. Configure your subscription product in the Cloud
          dashboard, then paste the Price ID below.
        </p>
        <div>
          <Label>Monthly price (USD)</Label>
          <Input type="number" min="1" value={priceUsd} onChange={(e) => setPriceUsd(e.target.value)} />
        </div>
        <div>
          <Label>Stripe Price ID</Label>
          <Input value={stripePriceId} onChange={(e) => setStripePriceId(e.target.value)} placeholder="price_..." />
        </div>
        <div>
          <Label>Stripe Secret Key</Label>
          <Input
            type="password"
            autoComplete="off"
            value={stripeSecretKey}
            onChange={(e) => setStripeSecretKey(e.target.value)}
            placeholder="sk_live_... or sk_test_..."
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Stored securely in your backend. Used as a fallback when the STRIPE_SECRET_KEY environment secret isn't set.
          </p>
        </div>
      </Card>

      <Card className="p-6 panel-glass space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg">PayPal</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{paypalEnabled ? "Enabled" : "Disabled"}</span>
            <Switch checked={paypalEnabled} onCheckedChange={setPaypalEnabled} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Create a subscription Plan in your PayPal dashboard and paste its Plan ID below. Credentials
          (Client ID & Secret) are stored as project secrets.
        </p>
        <div>
          <Label>PayPal Plan ID</Label>
          <Input
            value={paypalPlanId}
            onChange={(e) => setPaypalPlanId(e.target.value)}
            placeholder="P-XXXXXXXXXXXXXXXXXXXXXXXX"
          />
        </div>
        <div>
          <Label>PayPal Client ID</Label>
          <Input
            value={paypalClientId}
            onChange={(e) => setPaypalClientId(e.target.value)}
            placeholder="AY..."
          />
        </div>
        <div>
          <Label>PayPal Client Secret</Label>
          <Input
            type="password"
            autoComplete="off"
            value={paypalClientSecret}
            onChange={(e) => setPaypalClientSecret(e.target.value)}
            placeholder="EH..."
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Used as a fallback when PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET environment secrets aren't set.
          </p>
        </div>
        <div>
          <Label>Mode</Label>
          <div className="flex gap-2 mt-1">
            <Button
              type="button"
              variant={paypalMode === "sandbox" ? "default" : "outline"}
              size="sm"
              onClick={() => setPaypalMode("sandbox")}
            >
              Sandbox
            </Button>
            <Button
              type="button"
              variant={paypalMode === "live" ? "default" : "outline"}
              size="sm"
              onClick={() => setPaypalMode("live")}
            >
              Live
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            Use Sandbox while testing. Switch to Live once you've created a live Plan in PayPal.
          </p>
        </div>
      </Card>

      <Card className="p-6 panel-glass space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg">Razorpay</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{razorpayEnabled ? "Enabled" : "Disabled"}</span>
            <Switch checked={razorpayEnabled} onCheckedChange={setRazorpayEnabled} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Create a Plan in your Razorpay dashboard for subscriptions, and paste the Plan ID below. Key ID is public; Key Secret
          is stored securely and never exposed to the browser.
        </p>
        <div>
          <Label>Razorpay Plan ID (subscriptions)</Label>
          <Input value={razorpayPlanId} onChange={(e) => setRazorpayPlanId(e.target.value)} placeholder="plan_..." />
        </div>
        <div>
          <Label>Razorpay Key ID</Label>
          <Input value={razorpayKeyId} onChange={(e) => setRazorpayKeyId(e.target.value)} placeholder="rzp_live_... or rzp_test_..." />
        </div>
        <div>
          <Label>Razorpay Key Secret</Label>
          <Input
            type="password"
            autoComplete="off"
            value={razorpayKeySecret}
            onChange={(e) => setRazorpayKeySecret(e.target.value)}
            placeholder="••••••••"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Used as a fallback when RAZORPAY_KEY_SECRET environment secret isn't set.
          </p>
        </div>
      </Card>

      <Button onClick={save} className="bg-gradient-to-r from-primary to-accent">Save changes</Button>
    </div>
  );
}
