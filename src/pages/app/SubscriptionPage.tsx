import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { getAccessForUser, type AccessState } from "@/lib/access";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Clock, AlertCircle, XCircle } from "lucide-react";
import { RedeemKeyCard } from "./RedeemKeyCard";
import { openRazorpay, type RazorpayHandlerResponse } from "@/lib/razorpay";

export default function SubscriptionPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [access, setAccess] = useState<AccessState | null>(null);
  const [price, setPrice] = useState({
    price_cents: 3000,
    currency: "usd",
    site_name: "FlagsBattle",
    paypal_enabled: false,
    stripe_enabled: true,
    razorpay_enabled: false,
  });
  const [busy, setBusy] = useState<"stripe" | "paypal" | "razorpay" | null>(null);

  const refreshAccess = async () => {
    if (user) setAccess(await getAccessForUser(user.id));
  };

  useEffect(() => {
    refreshAccess();
    (supabase.rpc as any)("get_public_app_settings")
      .then(({ data }: { data?: Array<typeof price> }) => data?.[0] && setPrice(data[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Capture PayPal subscription on return
  useEffect(() => {
    const paypalStatus = params.get("paypal");
    const subscriptionId = params.get("subscription_id");
    if (paypalStatus === "success" && subscriptionId) {
      (async () => {
        try {
          const { data, error } = await supabase.functions.invoke("paypal-capture", {
            body: { subscription_id: subscriptionId },
          });
          if (error) throw error;
          if ((data as { active?: boolean })?.active) {
            toast({ title: "PayPal subscription active!" });
          } else {
            toast({ title: "PayPal pending", description: "Your subscription is awaiting activation." });
          }
          await refreshAccess();
        } catch (err) {
          const message = err instanceof Error ? err.message : "Unknown error";
          toast({ title: "PayPal capture failed", description: message, variant: "destructive" });
        } finally {
          params.delete("paypal");
          params.delete("subscription_id");
          params.delete("ba_token");
          params.delete("token");
          setParams(params, { replace: true });
        }
      })();
    } else if (paypalStatus === "cancel") {
      toast({ title: "PayPal checkout cancelled" });
      params.delete("paypal");
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get("paypal"), params.get("subscription_id")]);

  const subscribeStripe = async () => {
    setBusy("stripe");
    try {
      const { data, error } = await supabase.functions.invoke("stripe-checkout", { body: {} });
      if (error) throw error;
      const url = (data as { url?: string })?.url;
      if (url) window.open(url, "_blank");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      toast({ title: "Checkout error", description: message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const subscribePaypal = async () => {
    setBusy("paypal");
    try {
      const { data, error } = await supabase.functions.invoke("paypal-checkout", { body: {} });
      if (error) throw error;
      const url = (data as { url?: string })?.url;
      if (url) window.location.href = url;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      toast({ title: "PayPal error", description: message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const subscribeRazorpay = async () => {
    setBusy("razorpay");
    try {
      const { data, error } = await supabase.functions.invoke("razorpay-checkout", {
        body: { kind: "subscription" },
      });
      if (error) throw error;
      const d = data as { key_id: string; subscription_id: string; name: string; email?: string };
      await openRazorpay({
        key: d.key_id,
        name: d.name,
        description: `${price.site_name} Pro subscription`,
        email: d.email,
        subscription_id: d.subscription_id,
        onSuccess: async (r: RazorpayHandlerResponse) => {
          try {
            const { error: vErr } = await supabase.functions.invoke("razorpay-verify", {
              body: { kind: "subscription", ...r },
            });
            if (vErr) throw vErr;
            toast({ title: "Razorpay subscription active!" });
            await refreshAccess();
          } catch (e) {
            toast({ title: "Verification failed", description: e instanceof Error ? e.message : "unknown", variant: "destructive" });
          }
        },
        onDismiss: () => setBusy(null),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      toast({ title: "Razorpay error", description: message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  if (!access) return null;
  const trialSecondsLeft = access.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(access.trialEndsAt).getTime() - Date.now()) / 1000))
    : 0;
  const trialMinutesLeft = Math.ceil(trialSecondsLeft / 60);
  const periodEndDate = access.periodEnd ? new Date(access.periodEnd) : null;
  const fmtDate = (d: Date) =>
    d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const statusLabel: Record<typeof access.effectiveStatus, string> = {
    admin: "Admin (unlimited)",
    active: "Active",
    trialing: `Trial — ${trialMinutesLeft} minute(s) left`,
    expired: "Expired",
    inactive: "Not active",
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl mb-1">Subscription</h1>
        <p className="text-sm text-muted-foreground">Manage your {price.site_name} Pro plan.</p>
      </div>

      <Card className="p-6 panel-glass">
        <div className="flex items-center gap-3 mb-3">
          {access.effectiveStatus === "active" || access.effectiveStatus === "admin" ? (
            <CheckCircle2 className="h-6 w-6 text-primary" />
          ) : access.effectiveStatus === "trialing" ? (
            <Clock className="h-6 w-6 text-accent" />
          ) : access.effectiveStatus === "expired" ? (
            <XCircle className="h-6 w-6 text-destructive" />
          ) : (
            <AlertCircle className="h-6 w-6 text-muted-foreground" />
          )}
          <div>
            <div className="font-display text-lg">{statusLabel[access.effectiveStatus]}</div>
            <div className="text-xs text-muted-foreground">
              Status: {access.effectiveStatus}
              {periodEndDate && (access.effectiveStatus === "active" || access.effectiveStatus === "expired") && (
                <>
                  {" · "}
                  {access.effectiveStatus === "expired" ? "Ended" : "Renews / ends"}: {fmtDate(periodEndDate)}
                </>
              )}
              {access.effectiveStatus === "trialing" && access.trialEndsAt && (
                <> · Trial ends: {fmtDate(new Date(access.trialEndsAt))}</>
              )}
            </div>
          </div>
        </div>
        {!access.active && !access.isAdmin && (
          <div className="flex flex-wrap gap-2">
            {price.stripe_enabled && (
              <Button
                onClick={subscribeStripe}
                disabled={busy !== null}
                className="bg-gradient-to-r from-primary to-accent"
              >
                {busy === "stripe" ? "Opening checkout..." : `Pay with Card — $${(price.price_cents / 100).toFixed(0)}/mo`}
              </Button>
            )}
            {price.paypal_enabled && (
              <Button
                onClick={subscribePaypal}
                disabled={busy !== null}
                variant="outline"
                className="border-[#FFC439] text-[#003087] bg-[#FFC439] hover:bg-[#FFB72A] hover:text-[#003087]"
              >
                {busy === "paypal" ? "Redirecting..." : "Pay with PayPal"}
              </Button>
            )}
            {price.razorpay_enabled && (
              <Button
                onClick={subscribeRazorpay}
                disabled={busy !== null}
                variant="outline"
                className="border-[#3395FF] text-white bg-[#3395FF] hover:bg-[#1E73D6]"
              >
                {busy === "razorpay" ? "Opening..." : "Pay with Razorpay"}
              </Button>
            )}
            {!price.stripe_enabled && !price.paypal_enabled && !price.razorpay_enabled && (
              <p className="text-sm text-muted-foreground">No payment methods are enabled. Please contact the administrator.</p>
            )}
          </div>
        )}
      </Card>
      <RedeemKeyCard onRedeemed={refreshAccess} />
    </div>
  );
}
