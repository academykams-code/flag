import { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, RefreshCw, ExternalLink, Loader2, Pencil, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { getAccessForUser, type AccessState } from "@/lib/access";
import { GameEngine } from "@/game/engine";
import type { Settings } from "@/game/types";
import { setMuted } from "@/game/audio";
import { ControlPanel } from "@/components/arena/ControlPanel";
import { ManualChatBlock } from "@/components/arena/ManualChatBlock";
import { createOverlayBus, type OverlayBus } from "@/lib/overlayBus";
import { Paywall } from "./Paywall";
import { hydrateSettingsForUser, loadLayoutAndTheme, saveForcedMode, saveLayout, saveTheme } from "@/lib/gameSettings";
import { applyTheme, type ThemeId } from "@/lib/themes";

const DEFAULT_SETTINGS: Settings = {
  audio: true,
  arenaSize: 0.95,
  matchSpeed: 1.0,
  forcedMode: "auto",
  chatSource: "manual",
  ytVideoId: "",
  ytApiKey: "",
  seChannelId: "",
  seToken: "",
  twitchChannel: "",
  chatFallback: true,
  botCount: 8,
  wallBounce: 1.5,
  startingHp: 100,
};

const settingsKey = (uid: string) => `arena.settings.${uid}`;

export default function ArenaPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [token, setToken] = useState<string | null>(null);
  const [access, setAccess] = useState<AccessState | null>(null);
  const [loading, setLoading] = useState(true);

  const engineRef = useRef<GameEngine | null>(null);
  const settingsChannelRef = useRef<BroadcastChannel | null>(null);
  const commandChannelRef = useRef<BroadcastChannel | null>(null);
  const themeChannelRef = useRef<BroadcastChannel | null>(null);
  const busRef = useRef<OverlayBus | null>(null);

  const initial = useMemo<Settings>(() => {
    if (!user) return DEFAULT_SETTINGS;
    try {
      const raw = localStorage.getItem(settingsKey(user.id));
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  }, [user?.id]);
  const [settings, setSettings] = useState<Settings>(initial);
  const [engineReady, setEngineReady] = useState(false);
  const [editMode, setEditMode] = useState(false);

  const [serverTheme, setServerTheme] = useState<ThemeId | undefined>(undefined);

  useEffect(() => {
    const load = async () => {
      if (!user) return;
      const [{ data: prof }, acc, hydrated, lt] = await Promise.all([
        supabase.from("profiles").select("overlay_token").eq("id", user.id).maybeSingle(),
        getAccessForUser(user.id),
        hydrateSettingsForUser(user.id, initial),
        loadLayoutAndTheme(user.id),
      ]);
      setToken(prof?.overlay_token ?? null);
      const next = { ...hydrated };
      if (lt.layout && Object.keys(lt.layout).length > 0) next.layout = lt.layout;
      if (lt.forcedMode) next.forcedMode = lt.forcedMode;
      setSettings(next);
      if (lt.theme) {
        applyTheme(lt.theme);
        setServerTheme(lt.theme);
      }
      setAccess(acc);
      setLoading(false);
    };
    load();
  }, [user?.id]);

  // Track whether an incoming settings update is from the overlay (to avoid
  // echoing it back through the same channel and creating a loop).
  const suppressBroadcastRef = useRef(false);

  // Spin up a headless engine to drive the ControlPanel (state, champions, etc).
  // The visible preview is the live overlay iframe — settings are broadcast to it.
  useEffect(() => {
    if (!user || !access?.hasAccess) return;
    if (!engineRef.current) engineRef.current = new GameEngine(settings);
    // The visible preview is the live overlay iframe — it owns audio.
    // Mute this headless control-deck engine to avoid double hit/win sounds.
    setMuted(true);
    engineRef.current.updateSettings({ ...settings, audio: false });
    engineRef.current.start();
    const settingsCh = new BroadcastChannel(`flagsbattle.settings.${user.id}`);
    settingsCh.onmessage = (ev) => {
      const next = ev.data as Settings;
      if (!next) return;
      suppressBroadcastRef.current = true;
      setSettings(next);
    };
    settingsChannelRef.current = settingsCh;
    commandChannelRef.current = new BroadcastChannel(`flagsbattle.commands.${user.id}`);
    themeChannelRef.current = new BroadcastChannel(`flagsbattle.theme.${user.id}`);
    setEngineReady(true);
    return () => {
      engineRef.current?.destroy();
      engineRef.current = null;
      settingsChannelRef.current?.close();
      settingsChannelRef.current = null;
      commandChannelRef.current?.close();
      commandChannelRef.current = null;
      themeChannelRef.current?.close();
      themeChannelRef.current = null;
      setEngineReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access?.hasAccess, user?.id]);

  // Keep a live ref to settings so bus handlers always reply with the latest
  // values (e.g. when an OBS overlay refreshes and asks for current state).
  const settingsRef = useRef<Settings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Cross-process bus keyed by overlay token (works for OBS / external tabs).
  useEffect(() => {
    if (!token) return;
    const bus = createOverlayBus(token);
    busRef.current = bus;
    bus.on("settings", (p: any) => {
      const next = p as Settings;
      if (!next) return;
      suppressBroadcastRef.current = true;
      setSettings(next);
    });
    // When an overlay (OBS or preview) connects, it announces itself with
    // "hello". Reply with the current settings so it can hydrate the saved
    // layout immediately instead of waiting for the next change.
    bus.on("hello", () => {
      bus.send("settings", settingsRef.current);
    });
    return () => {
      bus.close();
      busRef.current = null;
    };
  }, [token]);

  // Persist + broadcast settings on change. Skip broadcast when the change
  // originated from the overlay (avoids echo loops); always persist.
  useEffect(() => {
    if (!user) return;
    try {
      localStorage.setItem(settingsKey(user.id), JSON.stringify(settings));
    } catch {}
    if (suppressBroadcastRef.current) {
      suppressBroadcastRef.current = false;
      return;
    }
    settingsChannelRef.current?.postMessage(settings);
    busRef.current?.send("settings", settings);
  }, [settings, user?.id]);

  // Persist layout to server (debounced) so it follows the user across devices.
  const lastSavedLayoutRef = useRef<string>("");
  useEffect(() => {
    if (!user) return;
    const layout = settings.layout ?? {};
    const serialized = JSON.stringify(layout);
    if (serialized === lastSavedLayoutRef.current) return;
    const t = window.setTimeout(() => {
      lastSavedLayoutRef.current = serialized;
      void saveLayout(user.id, layout);
    }, 500);
    return () => window.clearTimeout(t);
  }, [settings.layout, user?.id]);

  // Persist forced mode to server so it follows the user across devices.
  const lastSavedModeRef = useRef<string>("");
  useEffect(() => {
    if (!user) return;
    const mode = settings.forcedMode ?? "auto";
    if (mode === lastSavedModeRef.current) return;
    const t = window.setTimeout(() => {
      lastSavedModeRef.current = mode;
      void saveForcedMode(user.id, mode);
    }, 400);
    return () => window.clearTimeout(t);
  }, [settings.forcedMode, user?.id]);

  const url = token ? `${window.location.origin}/overlay/${token}` : "";
  const previewUrl = token ? `${url}${editMode ? "?edit=1" : ""}` : "";

  const resetLayout = () => {
    setSettings({ ...settings, layout: {} });
    toast({ title: "Layout reset" });
  };

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    toast({ title: "Copied!", description: "Paste into OBS as a Browser Source." });
  };

  const regenerate = async () => {
    if (!user) return;
    const newTok = crypto.randomUUID().replace(/-/g, "");
    const { error } = await supabase.from("profiles").update({ overlay_token: newTok }).eq("id", user.id);
    if (error) toast({ title: "Failed", description: error.message, variant: "destructive" });
    else {
      setToken(newTok);
      toast({ title: "Token regenerated" });
    }
  };

  if (loading)
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );

  if (!access?.hasAccess) return <Paywall feature="the arena" />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl mb-1">Arena</h1>
        <p className="text-sm text-muted-foreground">
          Live overlay preview, control deck, and manual chat — all in one place.
        </p>
      </div>

      {/* Overlay URL bar */}
      <Card className="p-4 panel-glass">
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Overlay URL</div>
        <div className="flex gap-2">
          <Input readOnly value={url} className="font-mono text-xs" />
          <Button onClick={copy} size="icon" variant="outline" title="Copy">
            <Copy className="h-4 w-4" />
          </Button>
          <Button onClick={() => window.open(url, "_blank")} size="icon" variant="outline" title="Open">
            <ExternalLink className="h-4 w-4" />
          </Button>
          <Button onClick={regenerate} size="icon" variant="outline" title="Regenerate">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </Card>

      {/* Preview + Control Deck */}
      <div className="flex gap-4 h-[calc(100vh-220px)] min-h-[600px]">
        <div className="flex-1 min-w-0 flex flex-col gap-2 bg-black/40 rounded-lg p-2 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-display">
              {editMode ? "Edit Mode — drag panels in preview" : "Live Preview"}
            </div>
            <div className="flex gap-1">
              {editMode && (
                <Button onClick={resetLayout} size="sm" variant="ghost" className="h-7 text-xs">
                  <RotateCcw className="h-3 w-3 mr-1" /> Reset
                </Button>
              )}
              <Button
                onClick={() => setEditMode((v) => !v)}
                size="sm"
                variant={editMode ? "default" : "outline"}
                className="h-7 text-xs"
              >
                <Pencil className="h-3 w-3 mr-1" /> {editMode ? "Done" : "Edit Layout"}
              </Button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-hidden">
            <div className="h-full aspect-[9/16] bg-black rounded overflow-hidden max-h-full">
              {previewUrl && (
                <iframe
                  key={editMode ? "edit" : "view"}
                  src={previewUrl}
                  className="w-full h-full block"
                  title="Overlay preview"
                />
              )}
            </div>
          </div>
        </div>
        {engineReady && engineRef.current && (
          <div className="w-[320px] flex-shrink-0 relative">
            <ControlPanel
              engine={engineRef.current}
              settings={settings}
              onSettingsChange={setSettings}
              onCommand={(cmd) => {
                // Only send via the realtime bus. The same-process BroadcastChannel
                // would cause toggle commands like "pause" to fire twice in the
                // preview iframe (once per channel) and cancel themselves out.
                busRef.current?.send("command", { cmd });
              }}
              theme={serverTheme}
              onThemeChange={(id) => {
                setServerTheme(id);
                themeChannelRef.current?.postMessage(id);
                busRef.current?.send("theme", { id });
                if (user) void saveTheme(user.id, id);
              }}
            />
          </div>
        )}
      </div>

      {/* Manual chat below */}
      {user && <ManualChatBlock userId={user.id} token={token} />}
    </div>
  );
}
