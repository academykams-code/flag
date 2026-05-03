import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";

export default function AccountPage() {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => setDisplayName(data?.display_name ?? ""));
  }, [user?.id]);

  const saveProfile = async () => {
    if (!user) return;
    const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", user.id);
    toast(error ? { title: "Save failed", description: error.message, variant: "destructive" } : { title: "Saved" });
  };

  const changePassword = async () => {
    if (password.length < 8) return;
    const { error } = await supabase.auth.updateUser({ password });
    setPassword("");
    toast(error ? { title: "Failed", description: error.message, variant: "destructive" } : { title: "Password updated" });
  };

  return (
    <div className="space-y-6 max-w-xl">
      <h1 className="font-display text-2xl">Account</h1>
      <Card className="p-6 panel-glass space-y-3">
        <div>
          <Label>Email</Label>
          <Input value={user?.email ?? ""} readOnly />
        </div>
        <div>
          <Label>Display name</Label>
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </div>
        <Button onClick={saveProfile}>Save profile</Button>
      </Card>
      <Card className="p-6 panel-glass space-y-3">
        <Label>New password</Label>
        <Input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button onClick={changePassword} disabled={password.length < 8}>Change password</Button>
      </Card>
      <Button variant="outline" onClick={signOut}>Sign out</Button>
    </div>
  );
}
