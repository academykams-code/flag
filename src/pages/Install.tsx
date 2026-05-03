import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, Trophy } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function Install() {
  const nav = useNavigate();
  const { toast } = useToast();
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [siteName, setSiteName] = useState("FlagsBattle");
  const [priceUsd, setPriceUsd] = useState("30");
  const [trialMinutes, setTrialMinutes] = useState("30");
  const [setupToken, setSetupToken] = useState("");

  useEffect(() => {
    document.title = "Install — FlagsBattle";
    supabase.rpc("is_installed").then(({ data }) => {
      if (data === true) nav("/", { replace: true });
      else setChecking(false);
    });
  }, [nav]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke("install", {
        body: {
          email,
          password,
          site_name: siteName,
          price_cents: Math.round(Number(priceUsd) * 100),
          trial_minutes: Number(trialMinutes),
          setup_token: setupToken,
        },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      toast({ title: "Installed!", description: "Sign in with your new admin account." });
      nav("/auth", { replace: true });
    } catch (err: any) {
      toast({ title: "Install failed", description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 overflow-y-auto">
      <Card className="w-full max-w-md p-8 panel-glass">
        <div className="flex items-center gap-2 mb-6">
          <Trophy className="text-primary h-6 w-6" />
          <h1 className="font-display text-2xl">First-Run Setup</h1>
        </div>
        <p className="text-sm text-muted-foreground mb-6">
          Create the admin account and configure your site. This page locks itself after install.
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label>Site name</Label>
            <Input value={siteName} onChange={(e) => setSiteName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Price (USD/mo)</Label>
              <Input type="number" min="1" step="1" value={priceUsd} onChange={(e) => setPriceUsd(e.target.value)} required />
            </div>
            <div>
              <Label>Trial (minutes)</Label>
              <Input type="number" min="0" value={trialMinutes} onChange={(e) => setTrialMinutes(e.target.value)} required />
            </div>
          </div>
          <div className="border-t border-border pt-4">
            <Label>Admin email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <Label>Admin password</Label>
            <Input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <div>
            <Label>Setup token</Label>
            <Input type="password" value={setupToken} onChange={(e) => setSetupToken(e.target.value)} required />
          </div>
          <Button type="submit" disabled={submitting} className="w-full bg-gradient-to-r from-primary to-accent">
            {submitting ? <Loader2 className="animate-spin h-4 w-4" /> : "Install"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
