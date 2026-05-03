import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Trash2 } from "lucide-react";

interface Pricing { id: string; label: string; duration_days: number; price_cents: number; currency: string; active: boolean; sort_order: number; }
interface KeyRow { id: string; code: string; status: string; duration_days: number; reseller_id: string | null; redeemed_by: string | null; expires_at: string | null; created_at: string; }

export default function AdminKeys() {
  const { toast } = useToast();
  const [pricing, setPricing] = useState<Pricing[]>([]);
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [newTier, setNewTier] = useState({ label: "", duration_days: 30, price_cents: 1500 });

  const reload = async () => {
    const [{ data: p }, { data: k }] = await Promise.all([
      supabase.from("key_pricing").select("*").order("sort_order"),
      supabase.from("license_keys").select("id, code, status, duration_days, reseller_id, redeemed_by, expires_at, created_at").order("created_at", { ascending: false }).limit(500),
    ]);
    setPricing((p ?? []) as Pricing[]);
    setKeys((k ?? []) as KeyRow[]);
  };
  useEffect(() => { reload(); }, []);

  const savePricing = async (row: Pricing) => {
    const { error } = await supabase.from("key_pricing").update({
      label: row.label, duration_days: row.duration_days,
      price_cents: row.price_cents, active: row.active, sort_order: row.sort_order,
    }).eq("id", row.id);
    if (error) toast({ title: "Save failed", description: error.message, variant: "destructive" });
    else toast({ title: "Saved" });
    reload();
  };

  const addTier = async () => {
    if (!newTier.label) return;
    const { error } = await supabase.from("key_pricing").insert({
      label: newTier.label, duration_days: newTier.duration_days, price_cents: newTier.price_cents,
    });
    if (error) toast({ title: "Add failed", description: error.message, variant: "destructive" });
    else { setNewTier({ label: "", duration_days: 30, price_cents: 1500 }); reload(); }
  };

  const deleteTier = async (id: string) => {
    await supabase.from("key_pricing").delete().eq("id", id);
    reload();
  };

  const revoke = async (id: string) => {
    const { error } = await supabase.functions.invoke("keys-admin", { body: { action: "revoke_key", key_id: id } });
    if (error) toast({ title: "Revoke failed", description: error.message, variant: "destructive" });
    else { toast({ title: "Revoked" }); reload(); }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl">License keys</h1>

      <Card className="panel-glass p-6 space-y-4">
        <h2 className="font-display text-lg">Pricing tiers</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr><th className="text-left p-2">Label</th><th className="text-left p-2">Days</th><th className="text-left p-2">Price ¢</th><th className="text-left p-2">Order</th><th className="text-left p-2">Active</th><th></th></tr>
            </thead>
            <tbody>
              {pricing.map((p, i) => (
                <tr key={p.id} className="border-b border-border/40">
                  <td className="p-2"><Input value={p.label} onChange={(e) => setPricing(pricing.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} /></td>
                  <td className="p-2"><Input type="number" value={p.duration_days} onChange={(e) => setPricing(pricing.map((x, j) => j === i ? { ...x, duration_days: parseInt(e.target.value || "0", 10) } : x))} className="w-24" /></td>
                  <td className="p-2"><Input type="number" value={p.price_cents} onChange={(e) => setPricing(pricing.map((x, j) => j === i ? { ...x, price_cents: parseInt(e.target.value || "0", 10) } : x))} className="w-28" /></td>
                  <td className="p-2"><Input type="number" value={p.sort_order} onChange={(e) => setPricing(pricing.map((x, j) => j === i ? { ...x, sort_order: parseInt(e.target.value || "0", 10) } : x))} className="w-20" /></td>
                  <td className="p-2"><Switch checked={p.active} onCheckedChange={(v) => setPricing(pricing.map((x, j) => j === i ? { ...x, active: v } : x))} /></td>
                  <td className="p-2 text-right space-x-2">
                    <Button size="sm" variant="outline" onClick={() => savePricing(p)}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => deleteTier(p.id)}><Trash2 className="h-3 w-3" /></Button>
                  </td>
                </tr>
              ))}
              <tr>
                <td className="p-2"><Input placeholder="Label" value={newTier.label} onChange={(e) => setNewTier({ ...newTier, label: e.target.value })} /></td>
                <td className="p-2"><Input type="number" value={newTier.duration_days} onChange={(e) => setNewTier({ ...newTier, duration_days: parseInt(e.target.value || "0", 10) })} className="w-24" /></td>
                <td className="p-2"><Input type="number" value={newTier.price_cents} onChange={(e) => setNewTier({ ...newTier, price_cents: parseInt(e.target.value || "0", 10) })} className="w-28" /></td>
                <td colSpan={2}></td>
                <td className="p-2 text-right"><Button size="sm" onClick={addTier}>Add tier</Button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="panel-glass p-6">
        <h2 className="font-display text-lg mb-3">All keys (latest 500)</h2>
        <div className="overflow-x-auto max-h-[600px]">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr><th className="text-left p-2">Code</th><th className="text-left p-2">Status</th><th className="text-left p-2">Days</th><th className="text-left p-2">Reseller</th><th className="text-left p-2">Redeemed by</th><th className="text-left p-2">Expires</th><th></th></tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id} className="border-b border-border/40">
                  <td className="p-2 font-mono">{k.code}</td>
                  <td className="p-2">{k.status}</td>
                  <td className="p-2">{k.duration_days}</td>
                  <td className="p-2 font-mono text-xs">{k.reseller_id?.slice(0, 8) ?? "—"}</td>
                  <td className="p-2 font-mono text-xs">{k.redeemed_by?.slice(0, 8) ?? "—"}</td>
                  <td className="p-2">{k.expires_at ? new Date(k.expires_at).toLocaleDateString() : "—"}</td>
                  <td className="p-2 text-right">
                    {k.status === "unused" && <Button size="sm" variant="outline" onClick={() => revoke(k.id)}>Revoke</Button>}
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