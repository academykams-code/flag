import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export default function AdminBranding() {
  const { toast } = useToast();
  const [siteName, setSiteName] = useState("");
  const [hero, setHero] = useState("");
  const [trialMinutes, setTrialMinutes] = useState("30");
  const [defaultCooldown, setDefaultCooldown] = useState("8");

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("site_name,hero_copy,trial_minutes,default_command_cooldown_seconds")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setSiteName(data.site_name ?? "");
          setHero(data.hero_copy ?? "");
          setTrialMinutes(String((data as any).trial_minutes ?? 30));
          setDefaultCooldown(String((data as any).default_command_cooldown_seconds ?? 8));
        }
      });
  }, []);

  const save = async () => {
    const { error } = await supabase
      .from("app_settings")
      .update({ site_name: siteName, hero_copy: hero, trial_minutes: Number(trialMinutes), default_command_cooldown_seconds: Number(defaultCooldown) })
      .eq("id", 1);
    toast(error ? { title: "Save failed", description: error.message, variant: "destructive" } : { title: "Saved" });
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <h1 className="font-display text-2xl">Branding</h1>
      <Card className="p-6 panel-glass space-y-4">
        <div>
          <Label>Site name</Label>
          <Input value={siteName} onChange={(e) => setSiteName(e.target.value)} />
        </div>
        <div>
          <Label>Hero headline</Label>
          <Textarea value={hero} onChange={(e) => setHero(e.target.value)} rows={3} />
        </div>
        <div>
          <Label>Trial length (minutes)</Label>
          <Input type="number" min="0" value={trialMinutes} onChange={(e) => setTrialMinutes(e.target.value)} />
        </div>
        <div>
          <Label>Default command cooldown (seconds)</Label>
          <Input type="number" min="0" max="120" value={defaultCooldown} onChange={(e) => setDefaultCooldown(e.target.value)} />
        </div>
        <Button onClick={save} className="bg-gradient-to-r from-primary to-accent">Save</Button>
      </Card>
    </div>
  );
}
