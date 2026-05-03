import { useEffect, useState, useSyncExternalStore } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { getAccessForUser, type AccessState } from "@/lib/access";
import { Paywall } from "./Paywall";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Plug, PlugZap, Save } from "lucide-react";
import {
  type ChatConfig,
  type ChatSourceId,
  type ChatStatus,
  DEFAULT_CFG,
  connectStreamElements,
  connectTwitch,
  connectYouTube,
  disconnect,
  getError,
  getStatus,
  hydrateFromServer,
  loadConfig,
  saveConfig,
  setOverlayToken,
  subscribe,
} from "@/game/chatPollers";

function usePollerStatus(source: ChatSourceId): { status: ChatStatus; error: string } {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => `${getStatus(source)}|${getError(source)}`,
    () => "idle|"
  );
  const [status, error] = snapshot.split("|") as [ChatStatus, string];
  return { status, error };
}

export default function ChatConnectPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [access, setAccess] = useState<AccessState | null>(null);
  const [cfg, setCfg] = useState<ChatConfig>(DEFAULT_CFG);

  const yt = usePollerStatus("youtube");
  const tw = usePollerStatus("twitch");
  const se = usePollerStatus("streamelements");

  useEffect(() => {
    if (!user) return;
    getAccessForUser(user.id).then(setAccess);
    let cancelled = false;
    hydrateFromServer(user.id).then(() => {
      if (!cancelled) setCfg(loadConfig());
    });
    supabase
      .from("profiles")
      .select("overlay_token")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data?.overlay_token) return;
        setOverlayToken(data.overlay_token);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const update = (patch: Partial<ChatConfig>) => {
    setCfg((c) => {
      const next = { ...c, ...patch };
      return next;
    });
  };

  const save = () => {
    saveConfig(cfg);
    toast({ title: "Saved", description: "Chat connection settings saved." });
  };

  if (!access)
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  if (!access.hasAccess) return <Paywall feature="chat connections" />;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl mb-1">Chat Connect</h1>
        <p className="text-sm text-muted-foreground">
          Plug in YouTube, Twitch, or StreamElements. Connections stay live across page refreshes
          and sign-outs until you disconnect them.
        </p>
      </div>

      <Card className="p-4 panel-glass flex items-center justify-between">
        <div>
          <Label className="text-sm">Auto-fallback</Label>
          <p className="text-xs text-muted-foreground">
            If a source errors, viewers can still use manual chat.
          </p>
        </div>
        <Switch
          checked={cfg.chatFallback}
          onCheckedChange={(v) => update({ chatFallback: v })}
        />
      </Card>

      <SourceCard
        title="YouTube Live"
        status={yt.status}
        error={yt.error}
        onSave={save}
        onConnect={() => connectYouTube(cfg)}
        onDisconnect={() => disconnect("youtube")}
      >
        <div>
          <Label className="text-xs uppercase text-muted-foreground">Live Video ID</Label>
          <Input
            value={cfg.ytVideoId}
            onChange={(e) => update({ ytVideoId: e.target.value })}
            placeholder="dQw4w9WgXcQ"
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs uppercase text-muted-foreground">YouTube Data API Key</Label>
          <Input
            type="password"
            value={cfg.ytApiKey}
            onChange={(e) => update({ ytApiKey: e.target.value })}
            placeholder="AIza..."
            className="mt-1"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Restrict your key by HTTP referrer in Google Cloud Console.
          </p>
        </div>
      </SourceCard>

      <SourceCard
        title="Twitch"
        status={tw.status}
        error={tw.error}
        onSave={save}
        onConnect={() => connectTwitch(cfg)}
        onDisconnect={() => disconnect("twitch")}
      >
        <div>
          <Label className="text-xs uppercase text-muted-foreground">Twitch Channel</Label>
          <Input
            value={cfg.twitchChannel}
            onChange={(e) => update({ twitchChannel: e.target.value })}
            placeholder="your_channel_login"
            className="mt-1"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Reads Twitch chat anonymously over IRC. No API key required.
          </p>
        </div>
      </SourceCard>

      <SourceCard
        title="StreamElements"
        status={se.status}
        error={se.error}
        onSave={save}
        onConnect={() => connectStreamElements(cfg)}
        onDisconnect={() => disconnect("streamelements")}
      >
        <div>
          <Label className="text-xs uppercase text-muted-foreground">Channel ID</Label>
          <Input
            value={cfg.seChannelId}
            onChange={(e) => update({ seChannelId: e.target.value })}
            placeholder="5f2de5dd9a474a2c2aaaaaaa"
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs uppercase text-muted-foreground">JWT Token</Label>
          <Input
            type="password"
            value={cfg.seToken}
            onChange={(e) => update({ seToken: e.target.value })}
            placeholder="eyJhbGciOi..."
            className="mt-1"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Relays Twitch + YouTube + Kick + Trovo chat through one socket.
          </p>
        </div>
      </SourceCard>
    </div>
  );
}

function SourceCard({
  title,
  status,
  error,
  onSave,
  onConnect,
  onDisconnect,
  children,
}: {
  title: string;
  status: ChatStatus;
  error: string;
  onSave: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  children: React.ReactNode;
}) {
  const statusColor =
    status === "live"
      ? "text-glow-cyan"
      : status === "error"
      ? "text-destructive"
      : "text-muted-foreground";
  const isActive = status === "live" || status === "connecting";
  return (
    <Card className="p-5 panel-glass space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg">{title}</h2>
        <span className={`text-xs uppercase tracking-wider ${statusColor}`}>{status}</span>
      </div>
      <div className="space-y-3">{children}</div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onSave}>
          <Save className="h-4 w-4 mr-1" /> Save
        </Button>
        <Button size="sm" onClick={onConnect} className="bg-gradient-to-r from-primary to-accent">
          <Plug className="h-4 w-4 mr-1" />
          {status === "live" ? "Reconnect" : "Save & Connect"}
        </Button>
        {isActive && (
          <Button variant="ghost" size="sm" onClick={onDisconnect}>
            <PlugZap className="h-4 w-4 mr-1" /> Disconnect
          </Button>
        )}
      </div>
    </Card>
  );
}
