import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface Row {
  id: string;
  email: string;
  display_name: string | null;
  status: string;
  trialEndsAt: string | null;
  isAdmin: boolean;
  isReseller: boolean;
}

export default function AdminUsers() {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>([]);

  const load = async () => {
    const { data } = await (supabase.rpc as any)("get_admin_user_list");
    const base = (data ?? []).map((p: any) => ({
        id: p.id,
        email: p.email ?? "—",
        display_name: p.display_name,
        status: p.status ?? "inactive",
        trialEndsAt: p.trial_ends_at ?? null,
        isAdmin: !!p.is_admin,
        isReseller: false,
      })) as Row[];
    const { data: roles } = await supabase.from("user_roles").select("user_id, role").eq("role", "reseller");
    const resellerSet = new Set((roles ?? []).map((r: any) => r.user_id));
    setRows(base.map((r) => ({ ...r, isReseller: resellerSet.has(r.id) })));
  };

  useEffect(() => {
    load();
  }, []);

  const grant = async (userId: string) => {
    const ends = new Date(Date.now() + 30 * 86400000).toISOString();
    await supabase.from("subscriptions").upsert({ user_id: userId, status: "active", current_period_end: ends });
    toast({ title: "Comp'd 30 days" });
    load();
  };
  const revoke = async (userId: string) => {
    await supabase.from("subscriptions").upsert({ user_id: userId, status: "canceled" });
    toast({ title: "Subscription canceled" });
    load();
  };

  const toggleRole = async (userId: string, role: "admin" | "reseller", grant: boolean) => {
    const { error } = await supabase.functions.invoke("keys-admin", {
      body: { action: "set_role", user_id: userId, role, grant },
    });
    if (error) toast({ title: "Failed", description: error.message, variant: "destructive" });
    else { toast({ title: grant ? "Role granted" : "Role removed" }); load(); }
  };

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Users</h1>
      <Card className="panel-glass overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground border-b border-border">
            <tr>
              <th className="text-left p-3">Email</th>
              <th className="text-left p-3">Status</th>
              <th className="text-left p-3">Trial ends</th>
              <th className="text-left p-3">Roles</th>
              <th className="text-right p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border/40">
                <td className="p-3">{r.email}</td>
                <td className="p-3">{r.status}</td>
                <td className="p-3">{r.trialEndsAt ? new Date(r.trialEndsAt).toLocaleDateString() : "—"}</td>
                <td className="p-3 space-x-1">
                  {r.isAdmin && <span className="text-xs px-2 py-0.5 rounded bg-primary/20 text-primary">admin</span>}
                  {r.isReseller && <span className="text-xs px-2 py-0.5 rounded bg-accent/20 text-accent">reseller</span>}
                  {!r.isAdmin && !r.isReseller && <span className="text-xs text-muted-foreground">user</span>}
                </td>
                <td className="p-3 text-right space-x-2">
                  <Button size="sm" variant="outline" onClick={() => grant(r.id)}>Grant 30d</Button>
                  <Button size="sm" variant="outline" onClick={() => revoke(r.id)}>Revoke</Button>
                  <Button size="sm" variant="outline" onClick={() => toggleRole(r.id, "reseller", !r.isReseller)}>
                    {r.isReseller ? "Remove reseller" : "Make reseller"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => toggleRole(r.id, "admin", !r.isAdmin)}>
                    {r.isAdmin ? "Remove admin" : "Make admin"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
