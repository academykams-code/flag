import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { DEFAULT_USER_GAME_SETTINGS, fromUserGameSettingsRow, mergeUserGameSettings, toUserGameSettingsRow } from "@/game/userSettings";
import type { CommandType, UserGameSettings } from "@/game/types";
import { Loader2, Save, ShieldCheck, Volume2 } from "lucide-react";

const COMMANDS: CommandType[] = ["boost", "shield", "heal", "flag"];

export default function SettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [settings, setSettings] = useState<UserGameSettings>(DEFAULT_USER_GAME_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [blockedWordsText, setBlockedWordsText] = useState("");

  useEffect(() => {
    if (!user) return;
    supabase
      .from("user_game_settings")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        const next = fromUserGameSettingsRow(data);
        setSettings(next);
        setBlockedWordsText(next.blockedWords.join("\n"));
        setLoading(false);
      });
  }, [user?.id]);

  const blockedWords = useMemo(
    () => blockedWordsText.split(/[\n,]/).map((w) => w.trim()).filter(Boolean),
    [blockedWordsText],
  );

  const update = (patch: Partial<UserGameSettings>) => {
    setSettings((prev) => mergeUserGameSettings(prev, patch));
  };

  const save = async () => {
    if (!user) return;
    setSaving(true);
    const payload = toUserGameSettingsRow({ ...settings, blockedWords }, user.id);
    const { error } = await supabase.from("user_game_settings").upsert(payload, { onConflict: "user_id" });
    setSaving(false);
    if (error) toast({ title: "Save failed", description: error.message, variant: "destructive" });
    else toast({ title: "Settings saved", description: "Your overlay will use these filters and audio choices." });
  };

  const toggleCommand = (cmd: CommandType) => {
    update({
      blockedCommands: settings.blockedCommands.includes(cmd)
        ? settings.blockedCommands.filter((c) => c !== cmd)
        : [...settings.blockedCommands, cmd],
    });
  };

  if (loading) {
    return <div className="flex items-center justify-center p-12"><Loader2 className="animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl mb-1">Settings</h1>
        <p className="text-sm text-muted-foreground">Manage spam protection, command cooldowns, and game audio for your overlay.</p>
      </div>

      <Card className="p-5 panel-glass space-y-5">
        <div className="flex items-center gap-2 font-display text-sm uppercase tracking-wider text-glow-cyan">
          <ShieldCheck className="h-4 w-4" /> Spam filters
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label>Enable spam filter</Label>
            <p className="text-xs text-muted-foreground">Blocks repeated messages, rapid messages, blocked words, and disabled commands.</p>
          </div>
          <Switch checked={settings.spamFilterEnabled} onCheckedChange={(v) => update({ spamFilterEnabled: v })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label>Command cooldown (seconds)</Label>
            <Input type="number" min="0" max="120" value={settings.commandCooldownSeconds} onChange={(e) => update({ commandCooldownSeconds: Number(e.target.value) })} />
          </div>
          <div>
            <Label>Duplicate window (seconds)</Label>
            <Input type="number" min="0" max="120" value={settings.spamDuplicateWindowSeconds} onChange={(e) => update({ spamDuplicateWindowSeconds: Number(e.target.value) })} />
          </div>
          <div>
            <Label>Min message interval</Label>
            <Input type="number" min="0" max="30" step="0.1" value={settings.spamMinMessageIntervalSeconds} onChange={(e) => update({ spamMinMessageIntervalSeconds: Number(e.target.value) })} />
          </div>
        </div>
        <div>
          <Label>Blocked words</Label>
          <Textarea value={blockedWordsText} onChange={(e) => setBlockedWordsText(e.target.value)} placeholder="one word per line" className="mt-1" />
        </div>
        <div>
          <Label>Blocked commands</Label>
          <div className="flex flex-wrap gap-2 mt-2">
            {COMMANDS.map((cmd) => {
              const active = settings.blockedCommands.includes(cmd);
              return (
                <Button key={cmd} type="button" size="sm" variant={active ? "default" : "outline"} onClick={() => toggleCommand(cmd)}>
                  !{cmd}
                </Button>
              );
            })}
          </div>
        </div>
      </Card>

      <Card className="p-5 panel-glass space-y-4">
        <div className="flex items-center gap-2 font-display text-sm uppercase tracking-wider text-glow-magenta">
          <Volume2 className="h-4 w-4" /> Audio
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label>Announce winner (Text-to-Speech)</Label>
            <p className="text-xs text-muted-foreground">Uses your browser's voice to say "[winner] wins!" at the end of each match.</p>
          </div>
          <Switch checked={settings.winnerTtsEnabled !== false} onCheckedChange={(v) => update({ winnerTtsEnabled: v })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>Hit sound URL</Label>
            <Input
              type="url"
              placeholder="https://example.com/hit.mp3"
              value={settings.hitSoundUrl ?? ""}
              onChange={(e) => update({ hitSoundUrl: e.target.value })}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">Played when fighters collide. Direct, CORS-enabled audio URL (mp3/wav/ogg). Leave blank for default.</p>
          </div>
          <div>
            <Label>Ring bounce sound URL</Label>
            <Input
              type="url"
              placeholder="https://example.com/bounce.mp3"
              value={settings.ringBounceSoundUrl ?? ""}
              onChange={(e) => update({ ringBounceSoundUrl: e.target.value })}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">Played when a fighter bounces off the arena ring. Leave blank for default.</p>
          </div>
          <div className="sm:col-span-2">
            <Label>Win sound URL</Label>
            <Input
              type="url"
              placeholder="https://example.com/win.mp3"
              value={settings.winSoundUrl ?? ""}
              onChange={(e) => update({ winSoundUrl: e.target.value })}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">Played when a match ends. Leave blank for default.</p>
          </div>
        </div>
      </Card>

      <Button onClick={save} disabled={saving} className="bg-gradient-to-r from-primary to-accent">
        {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />} Save settings
      </Button>
    </div>
  );
}
