import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export default function AdminOAuth() {
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("google_oauth_enabled")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => setEnabled(!!data?.google_oauth_enabled));
  }, []);

  const toggle = async (v: boolean) => {
    setEnabled(v);
    await supabase.from("app_settings").update({ google_oauth_enabled: v }).eq("id", 1);
    toast({ title: v ? "Google sign-in enabled" : "Google sign-in disabled" });
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <h1 className="font-display text-2xl">Google OAuth</h1>
      <Card className="p-6 panel-glass space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-base">Enable Google sign-in</Label>
            <p className="text-xs text-muted-foreground">Show "Continue with Google" on the auth page.</p>
          </div>
          <Switch checked={enabled} onCheckedChange={toggle} />
        </div>
        <div className="text-xs text-muted-foreground border-t border-border pt-3 space-y-2">
          <p>
            Google OAuth credentials (Client ID/Secret) are configured in the <strong>Lovable Cloud</strong> auth provider settings,
            not stored in the app database. Open the Cloud dashboard → Authentication → Providers → Google to paste your keys.
          </p>
          <p>
            Once configured there, flip the toggle above to expose the Google button on the public auth page.
          </p>
        </div>
      </Card>
    </div>
  );
}
