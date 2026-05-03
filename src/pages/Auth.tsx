import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Trophy, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";

export default function AuthPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { toast } = useToast();
  const { session } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">(params.get("mode") === "signup" ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [asReseller, setAsReseller] = useState(params.get("role") === "reseller");
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = `${mode === "signup" ? "Sign up" : "Login"} — FlagsBattle`;
  }, [mode]);

  useEffect(() => {
    (supabase.rpc as any)("get_public_app_settings")
      .then(({ data }: { data?: Array<{ google_oauth_enabled: boolean }> }) => setGoogleEnabled(!!data?.[0]?.google_oauth_enabled));
  }, []);

  useEffect(() => {
    if (session) nav("/app", { replace: true });
  }, [session, nav]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/app`,
            data: asReseller ? { signup_role: "reseller" } : undefined,
          },
        });
        if (error) throw error;
        toast({
          title: "Welcome!",
          description: asReseller
            ? "Reseller account created. Check your email if confirmation is required."
            : "Trial started. Check your email if confirmation is required.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err: any) {
      toast({ title: "Auth error", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/app` },
    });
    if (error) toast({ title: "Google sign-in error", description: error.message, variant: "destructive" });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 overflow-y-auto">
      <Card className="w-full max-w-md p-8 panel-glass">
        <Link to="/" className="flex items-center gap-2 mb-6 text-primary">
          <Trophy className="h-6 w-6" />
          <span className="font-display text-xl">FlagsBattle</span>
        </Link>
        <h1 className="font-display text-2xl mb-1">{mode === "signup" ? "Create your account" : "Welcome back"}</h1>
        <p className="text-sm text-muted-foreground mb-6">
          {mode === "signup" ? "Start your free trial — no credit card required." : "Sign in to your dashboard."}
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <Label>Password</Label>
            <Input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {mode === "signup" && (
            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
              <input
                type="checkbox"
                checked={asReseller}
                onChange={(e) => setAsReseller(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Sign up as a reseller (sell license keys)
            </label>
          )}
          <Button type="submit" disabled={busy} className="w-full bg-gradient-to-r from-primary to-accent">
            {busy ? <Loader2 className="animate-spin h-4 w-4" /> : mode === "signup" ? "Sign up" : "Login"}
          </Button>
        </form>
        {googleEnabled && (
          <>
            <div className="my-4 text-center text-xs text-muted-foreground">— or —</div>
            <Button variant="outline" className="w-full" onClick={google}>
              Continue with Google
            </Button>
          </>
        )}
        <div className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "signup" ? (
            <>
              Have an account?{" "}
              <button onClick={() => setMode("login")} className="text-primary hover:underline">
                Login
              </button>
            </>
          ) : (
            <>
              New here?{" "}
              <button onClick={() => setMode("signup")} className="text-primary hover:underline">
                Sign up
              </button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
