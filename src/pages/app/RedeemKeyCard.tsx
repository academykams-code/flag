import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { KeyRound } from "lucide-react";

export function RedeemKeyCard({ onRedeemed }: { onRedeemed?: () => void }) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!code.trim()) return;
    setBusy(true);
    try {
      const { data, error } = await (supabase.rpc as any)("redeem_license_key", { _code: code.trim() });
      if (error) throw error;
      const res = data as { ok: boolean; error?: string; expires_at?: string };
      if (!res?.ok) {
        toast({ title: "Could not redeem key", description: res?.error ?? "unknown", variant: "destructive" });
      } else {
        toast({ title: "Key redeemed", description: `Access until ${new Date(res.expires_at!).toLocaleString()}` });
        setCode("");
        onRedeemed?.();
      }
    } catch (e) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "unknown", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6 panel-glass space-y-3">
      <div className="flex items-center gap-2">
        <KeyRound className="h-5 w-5 text-primary" />
        <h2 className="font-display text-lg">Redeem a license key</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Have a key from a reseller? Enter it here to activate or extend your subscription.
      </p>
      <div className="flex gap-2">
        <Input
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          className="font-mono uppercase"
        />
        <Button onClick={submit} disabled={busy || !code.trim()}>
          {busy ? "Redeeming…" : "Redeem"}
        </Button>
      </div>
    </Card>
  );
}