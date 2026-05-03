import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";

export default function AdminOverview() {
  const [stats, setStats] = useState({ total: 0, active: 0, trialing: 0, mrrCents: 0 });

  useEffect(() => {
    (async () => {
      const [{ count: total }, { count: active }, { count: trialing }, { data: settings }] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("subscriptions").select("*", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("subscriptions").select("*", { count: "exact", head: true }).eq("status", "trialing"),
        supabase.from("app_settings").select("price_cents").eq("id", 1).maybeSingle(),
      ]);
      setStats({
        total: total ?? 0,
        active: active ?? 0,
        trialing: trialing ?? 0,
        mrrCents: (active ?? 0) * (settings?.price_cents ?? 0),
      });
    })();
  }, []);

  const cards = [
    { l: "Total users", v: stats.total },
    { l: "Active subs", v: stats.active },
    { l: "Trial users", v: stats.trialing },
    { l: "MRR", v: `$${(stats.mrrCents / 100).toFixed(2)}` },
  ];

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl">Overview</h1>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {cards.map((c) => (
          <Card key={c.l} className="p-6 panel-glass">
            <div className="text-xs uppercase text-muted-foreground">{c.l}</div>
            <div className="font-display text-3xl mt-1 text-glow-magenta">{c.v}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}
