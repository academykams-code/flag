import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Navigate, useSearchParams } from "react-router-dom";
import { Copy } from "lucide-react";
import { openRazorpay, type RazorpayHandlerResponse } from "@/lib/razorpay";

interface Pricing { id: string; label: string; duration_days: number; price_cents: number; currency: string; }
interface KeyRow { id: string; code: string; status: string; duration_days: number; redeemed_at: string | null; expires_at: string | null; created_at: string; }
interface Batch { id: string; quantity: number; duration_days: number; total_cents: number; status: string; created_at: string; }

type Provider = "stripe" | "paypal" | "razorpay";

export default function ResellerPage() {
  const { user, isAdmin, isReseller, loading } = useAuth();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [pricing, setPricing] = useState<Pricing[]>([]);
  const [pricingId, setPricingId] = useState<string>("");
  const [qty, setQty] = useState(10);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<Provider>("stripe");
  const [enabled, setEnabled] = useState({ stripe: true, paypal: false, razorpay: false });
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [summary, setSummary] = useState<{ total_keys: number; unused: number; redeemed: number; revoked: number } | null>(null);

  const reload = async () => {
    const [{ data: p }, { data: k }, { data: b }, { data: s }, { data: settings }] = await Promise.all([
      (supabase.rpc as any)("get_active_key_pricing"),
      supabase.from("license_keys").select("id, code, status, duration_days, redeemed_at, expires_at, created_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("key_batches").select("id, quantity, duration_days, total_cents, status, created_at").order("created_at", { ascending: false }),
      (supabase.rpc as any)("get_reseller_summary", { _reseller: null }),
      (supabase.rpc as any)("get_public_app_settings"),
    ]);
    setPricing(p ?? []);
    if (!pricingId && p?.length) setPricingId(p[0].id);
    setKeys(k ?? []);
    setBatches(b ?? []);
    setSummary(s ?? null);
    const row = settings?.[0];
    if (row) {
      const next = {
        stripe: row.stripe_enabled !== false,
        paypal: !!row.paypal_enabled,
        razorpay: !!row.razorpay_enabled,
      };
      setEnabled(next);
      // Make sure selected provider is actually enabled.
      setProvider((curr) => (next[curr] ? curr : (["stripe", "paypal", "razorpay"] as Provider[]).find((x) => next[x]) ?? curr));
    }
  };

  useEffect(() => { if (user) reload(); /* eslint-disable-next-line */ }, [user?.id]);

  // Handle return from Stripe / PayPal checkout.
  useEffect(() => {
    const status = params.get("keys_checkout");
    const batchId = params.get("batch_id");
    const prov = params.get("provider") as "stripe" | "paypal" | null;
    if (!status || !batchId) return;
    if (status === "cancel") {
      toast({ title: "Checkout cancelled", variant: "destructive" });
      setParams({}, { replace: true });
      return;
    }
    if (status === "success") {
      const sessionId = params.get("session_id") ?? undefined;
      const orderId = params.get("token") ?? params.get("orderID") ?? undefined;
      (async () => {
        try {
          const { data, error } = await supabase.functions.invoke("keys-capture", {
            body: {
              batch_id: batchId,
              provider: prov ?? "stripe",
              session_id: sessionId,
              order_id: orderId,
              token: orderId,
            },
          });
          if (error) throw error;
          toast({ title: "Payment confirmed", description: `${(data as any)?.codes?.length ?? 0} keys generated.` });
          reload();
        } catch (e) {
          toast({ title: "Capture failed", description: e instanceof Error ? e.message : "unknown", variant: "destructive" });
        } finally {
          setParams({}, { replace: true });
        }
      })();
    }
    // eslint-disable-next-line
  }, [params.get("keys_checkout")]);

  if (loading) return null;
  if (!isReseller) return <Navigate to="/app" replace />;

  const buy = async () => {
    if (!pricingId) return;
    setBusy(true);
    try {
      if (provider === "razorpay") {
        const { data, error } = await supabase.functions.invoke("razorpay-checkout", {
          body: { kind: "keys", pricing_id: pricingId, quantity: qty },
        });
        if (error) throw error;
        const d = data as { key_id: string; order_id: string; amount: number; currency: string; batch_id: string; name: string; email?: string };
        await openRazorpay({
          key: d.key_id,
          name: d.name,
          description: `License keys (${qty} × ${selectedPrice?.duration_days ?? 0}d)`,
          email: d.email,
          amount: d.amount,
          currency: d.currency,
          order_id: d.order_id,
          onSuccess: async (r: RazorpayHandlerResponse) => {
            try {
              const { data: vData, error: vErr } = await supabase.functions.invoke("razorpay-verify", {
                body: { kind: "keys", batch_id: d.batch_id, ...r },
              });
              if (vErr) throw vErr;
              toast({ title: "Payment confirmed", description: `${(vData as any)?.codes?.length ?? 0} keys generated.` });
              reload();
            } catch (e) {
              toast({ title: "Verification failed", description: e instanceof Error ? e.message : "unknown", variant: "destructive" });
            } finally {
              setBusy(false);
            }
          },
          onDismiss: () => setBusy(false),
        });
        return;
      }
      const { data, error } = await supabase.functions.invoke("keys-checkout", {
        body: { provider, pricing_id: pricingId, quantity: qty },
      });
      if (error) throw error;
      const url = (data as { url?: string } | null)?.url;
      if (!url) throw new Error("No checkout URL returned");
      window.location.href = url;
    } catch (e) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "unknown", variant: "destructive" });
      setBusy(false);
    }
  };

  const giftBatch = async () => {
    if (!pricingId || !isAdmin) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("keys-admin", {
        body: { action: "generate_batch", pricing_id: pricingId, quantity: qty, gift: true },
      });
      if (error) throw error;
      toast({ title: "Batch gifted", description: `${(data as any)?.codes?.length ?? 0} keys generated.` });
      reload();
    } catch (e) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "unknown", variant: "destructive" });
    } finally { setBusy(false); }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast({ title: "Copied", description: code });
  };

  const selectedPrice = pricing.find((p) => p.id === pricingId);
  const unitPrice = selectedPrice ? (selectedPrice.price_cents / 100).toFixed(2) : "0";
  const totalPrice = selectedPrice ? ((selectedPrice.price_cents * qty) / 100).toFixed(2) : "0";

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl mb-1">Reseller dashboard</h1>
        <p className="text-sm text-muted-foreground">Purchase keys in bulk and distribute them to your customers.</p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Total keys" value={summary.total_keys} />
          <Stat label="Unused" value={summary.unused} />
          <Stat label="Redeemed" value={summary.redeemed} />
          <Stat label="Revoked" value={summary.revoked} />
        </div>
      )}

      <Card className="p-6 panel-glass space-y-4">
        <h2 className="font-display text-lg">Buy keys</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Plan</label>
            <Select value={pricingId} onValueChange={setPricingId}>
              <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {pricing.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label} — ${(p.price_cents / 100).toFixed(2)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Quantity</label>
            <Input type="number" min={1} max={1000} value={qty} onChange={(e) => setQty(Math.max(1, parseInt(e.target.value || "1", 10)))} className="w-32" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Pay with</label>
            <Select value={provider} onValueChange={(v) => setProvider(v as Provider)}>
              <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {enabled.stripe && <SelectItem value="stripe">Stripe</SelectItem>}
                {enabled.paypal && <SelectItem value="paypal">PayPal</SelectItem>}
                {enabled.razorpay && <SelectItem value="razorpay">Razorpay</SelectItem>}
              </SelectContent>
            </Select>
          </div>
          <div className="text-sm">
            <div className="text-muted-foreground">Unit ${unitPrice} × {qty}</div>
            <div className="font-display text-lg">Total ${totalPrice}</div>
          </div>
          <Button onClick={buy} disabled={busy || !pricingId || !enabled[provider]}>
            {busy ? "Processing…" : `Checkout with ${provider === "stripe" ? "Stripe" : provider === "paypal" ? "PayPal" : "Razorpay"}`}
          </Button>
          {isAdmin && (
            <Button variant="outline" onClick={giftBatch} disabled={busy || !pricingId}>
              Gift (admin)
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Keys are generated automatically once payment is confirmed.
        </p>
      </Card>

      <Card className="p-6 panel-glass">
        <h2 className="font-display text-lg mb-3">Recent batches</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr><th className="text-left p-2">Date</th><th className="text-left p-2">Qty</th><th className="text-left p-2">Days</th><th className="text-left p-2">Total</th><th className="text-left p-2">Status</th></tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id} className="border-b border-border/40">
                  <td className="p-2">{new Date(b.created_at).toLocaleString()}</td>
                  <td className="p-2">{b.quantity}</td>
                  <td className="p-2">{b.duration_days}</td>
                  <td className="p-2">${(b.total_cents / 100).toFixed(2)}</td>
                  <td className="p-2">{b.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-6 panel-glass">
        <h2 className="font-display text-lg mb-3">Your keys</h2>
        <div className="overflow-x-auto max-h-[500px]">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr><th className="text-left p-2">Code</th><th className="text-left p-2">Days</th><th className="text-left p-2">Status</th><th className="text-left p-2">Redeemed</th><th className="text-left p-2">Expires</th><th></th></tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id} className="border-b border-border/40">
                  <td className="p-2 font-mono">{k.code}</td>
                  <td className="p-2">{k.duration_days}</td>
                  <td className="p-2">{k.status}</td>
                  <td className="p-2">{k.redeemed_at ? new Date(k.redeemed_at).toLocaleDateString() : "—"}</td>
                  <td className="p-2">{k.expires_at ? new Date(k.expires_at).toLocaleDateString() : "—"}</td>
                  <td className="p-2 text-right">
                    <Button size="sm" variant="ghost" onClick={() => copyCode(k.code)}><Copy className="h-3 w-3" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4 panel-glass">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-display text-2xl">{value}</div>
    </Card>
  );
}