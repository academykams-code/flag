import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { GameEngine } from "@/game/engine";
import type { LayoutBox, LayoutMap, Settings } from "@/game/types";
import { ArenaCanvas } from "@/components/arena/ArenaCanvas";
import { ArenaHud } from "@/components/arena/ArenaHud";
import { DraggablePanel, DEFAULT_LAYOUT } from "@/components/arena/DraggablePanel";
import { setMuted } from "@/game/audio";
import { supabase } from "@/integrations/supabase/client";
import { applyTheme, loadTheme, type ThemeId } from "@/lib/themes";
import { createOverlayBus, type OverlayBus } from "@/lib/overlayBus";
import { Loader2, Lock, ZoomIn, ZoomOut, Maximize2, Unlock } from "lucide-react";
import { fromUserGameSettingsRow } from "@/game/userSettings";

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

export default function Overlay() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const editable = searchParams.get("edit") === "1";
  const [status, setStatus] = useState<"loading" | "ok" | "denied" | "notfound">("loading");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [userId, setUserId] = useState<string | null>(null);
  const [resolved, setResolved] = useState<{ ugs: any; layout: any; theme: ThemeId | null } | null>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [chatLive, setChatLive] = useState(false);
  const busRef = useRef<OverlayBus | null>(null);
  const settingsBcRef = useRef<BroadcastChannel | null>(null);
  const chatChannelRef = useRef<BroadcastChannel | null>(null);
  const settingsChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    document.body.classList.add("app-locked");
    return () => document.body.classList.remove("app-locked");
  }, []);

  useEffect(() => {
    if (!token) return;
    supabase.functions
      .invoke("overlay-resolve", { body: { token } })
      .then(({ data, error }) => {
        if (error || !data) return setStatus("notfound");
        const d = data as any;
        if (!d.found) return setStatus("notfound");
        setUserId(d.user_id);
        const ugs = d.user_game_settings ?? null;
        setResolved({
          ugs,
          layout: ugs?.layout ?? null,
          theme: (ugs?.theme as ThemeId) ?? null,
        });
        setChatLive(!!d.chat_live);
        applyTheme((ugs?.theme as ThemeId) ?? loadTheme());
        if (!d.has_access) return setStatus("denied");
        setStatus("ok");
      });
  }, [token]);

  useEffect(() => {
    if (status !== "ok" || !userId || !token) return;
    // Hydrate from streamer's saved settings if running in same browser (preview iframe).
    let initial = DEFAULT_SETTINGS;
    try {
      const raw = localStorage.getItem(`arena.settings.${userId}`);
      if (raw) initial = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {}
    // Apply server-resolved layout + user game settings (works even when not signed in).
    if (resolved?.layout && Object.keys(resolved.layout).length > 0) {
      initial = { ...initial, layout: resolved.layout };
    }
    const userGameSettings = fromUserGameSettingsRow(resolved?.ugs);
    initial = { ...initial, userGameSettings };
    // Server-side forced mode wins over localStorage so opening the overlay
    // in OBS or another browser still respects the saved mode.
    const serverForced = resolved?.ugs?.forced_mode;
    if (serverForced === "auto" || serverForced === "normal" || serverForced === "lightning" || serverForced === "chaos") {
      initial = { ...initial, forcedMode: serverForced };
    }
    setSettings(initial);

    const eng = new GameEngine(initial);
    setMuted(!initial.audio);
    eng.updateSettings(initial);
    eng.start();
    setEngine(eng);

    // --- Same-browser bridge (fast preview iframe path) ---
    const chatCh = new BroadcastChannel(`flagsbattle.chat.${userId}`);
    chatCh.onmessage = (ev) => {
      const { username, text, avatarUrl } = ev.data || {};
      if (username && text) eng.handleChat(username, avatarUrl ?? null, text);
    };
    chatChannelRef.current = chatCh;

    const settingsCh = new BroadcastChannel(`flagsbattle.settings.${userId}`);
    settingsCh.onmessage = (ev) => {
      const next = ev.data as Settings;
      if (!next) return;
      setSettings(next);
      setMuted(!next.audio);
      eng.updateSettings(next);
    };
    settingsChannelRef.current = settingsCh;

    const commandCh = new BroadcastChannel(`flagsbattle.commands.${userId}`);
    commandCh.onmessage = (ev) => {
      const cmd = ev.data as string;
      if (cmd === "pause") eng.pause();
      else if (cmd === "skip") eng.skipMatch();
      else if (cmd === "reset") eng.resetSession();
      else if (cmd === "shift") eng.forceModeShift();
      else if (cmd === "resetChampions") eng.resetChampions();
    };

    const themeCh = new BroadcastChannel(`flagsbattle.theme.${userId}`);
    themeCh.onmessage = (ev) => {
      const id = ev.data as ThemeId;
      if (id) applyTheme(id);
    };

    // --- Cross-process bridge (OBS browser source / external tab) ---
    const bus = createOverlayBus(token);
    busRef.current = bus;
    settingsBcRef.current = settingsCh;
    bus.on("chat", (p: any) => {
      if (p?.username && p?.text) eng.handleChat(p.username, p.avatarUrl ?? null, p.text);
    });
    bus.on("settings", (p: any) => {
      const next = p as Settings;
      if (!next) return;
      setSettings(next);
      setMuted(!next.audio);
      eng.updateSettings(next);
    });
    bus.on("command", (p: any) => {
      const cmd = p?.cmd as string;
      if (cmd === "pause") eng.pause();
      else if (cmd === "skip") eng.skipMatch();
      else if (cmd === "reset") eng.resetSession();
      else if (cmd === "shift") eng.forceModeShift();
      else if (cmd === "resetChampions") eng.resetChampions();
    });
    bus.on("theme", (p: any) => {
      if (p?.id) applyTheme(p.id);
    });
    bus.on("chatStatus", (p: any) => {
      if (typeof p?.live === "boolean") setChatLive(p.live);
    });

    // Ask the dashboard for current settings (incl. saved layout) so OBS
    // refreshes always pick up the latest layout instead of falling back to
    // defaults until the next mode change.
    bus.send("hello", { token });

    return () => {
      eng.destroy();
      setEngine(null);
      chatCh.close();
      settingsCh.close();
      commandCh.close();
      themeCh.close();
      bus.close();
      busRef.current = null;
      settingsBcRef.current = null;
    };
  }, [status, userId, token]);

  // When in edit mode, propagate layout edits back through both channels so
  // the dashboard preview AND any OBS instance update live.
  const handleLayoutChange = (layout: LayoutMap) => {
    const next = { ...settings, layout };
    setSettings(next);
    settingsBcRef.current?.postMessage(next);
    busRef.current?.send("settings", next);
  };

  const arenaBox: LayoutBox = settings.layout?.arena ?? DEFAULT_LAYOUT.arena;
  const updateArenaBox = (b: LayoutBox) => {
    handleLayoutChange({ ...(settings.layout ?? {}), arena: b });
  };

  const [zoom, setZoom] = useState(1);
  const [locked, setLocked] = useState(false);
  const effectiveEditable = editable && !locked;

  if (status === "loading")
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );

  if (status !== "ok")
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background text-foreground">
        <div className="text-center max-w-sm p-6 panel-glass rounded-xl">
          <Lock className="h-10 w-10 mx-auto mb-3 text-primary" />
          <h2 className="font-display text-xl mb-1">
            {status === "notfound" ? "Overlay not found" : "Subscription required"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {status === "notfound"
              ? "This overlay link is invalid or has been regenerated."
              : "The streamer's trial or subscription has expired."}
          </p>
        </div>
      </div>
    );

  return (
    <div
      className="fixed inset-0 flex items-center justify-center overflow-hidden"
      style={{ background: editable ? "hsl(220 10% 18%)" : "#000" }}
    >
      <ScaledStage zoom={zoom}>
        {/* Arena canvas — draggable/scalable/resizable like HUD panels */}
        {engine && (
          <DraggablePanel
            id="arena"
            box={arenaBox}
            defaults={DEFAULT_LAYOUT.arena}
            editable={effectiveEditable}
            resizable
            scalable
            onChange={updateArenaBox}
          >
            <ArenaCanvas engine={engine} />
          </DraggablePanel>
        )}
        {engine && (
          <ArenaHud
            engine={engine}
            settings={settings}
            editable={effectiveEditable}
            onLayoutChange={handleLayoutChange}
            chatLive={chatLive}
          />
        )}
      </ScaledStage>

      {editable && (
        <>
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-50 panel-glass rounded-full px-4 py-1.5 text-xs font-display uppercase tracking-widest text-glow-cyan pointer-events-none">
  {locked && "🔒 Layout Locked"}
</div>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 panel-glass rounded-full px-2 py-1.5">
            <button
              onClick={() => setZoom((z) => Math.max(0.25, z - 0.1))}
              className="p-1.5 rounded-full hover:bg-primary/20 text-foreground"
              title="Zoom out"
            >
              <ZoomOut size={14} />
            </button>
            <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground min-w-[3ch] text-center">
              {Math.round(zoom * 100)}%
            </div>
            <button
              onClick={() => setZoom((z) => Math.min(3, z + 0.1))}
              className="p-1.5 rounded-full hover:bg-primary/20 text-foreground"
              title="Zoom in"
            >
              <ZoomIn size={14} />
            </button>
            <button
              onClick={() => setZoom(1)}
              className="p-1.5 rounded-full hover:bg-primary/20 text-foreground"
              title="Fit"
            >
              <Maximize2 size={14} />
            </button>
            <div className="w-px h-5 bg-border mx-1" />
            <button
              onClick={() => setLocked((l) => !l)}
              className={`p-1.5 rounded-full ${locked ? "bg-primary/30 text-primary" : "hover:bg-primary/20 text-foreground"}`}
              title={locked ? "Unlock layout" : "Lock layout"}
            >
              {locked ? <Lock size={14} /> : <Unlock size={14} />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Renders children in a fixed 1080x1920 (9:16) coordinate space and uniformly
 * scales it to fit the parent. This guarantees HUD text/sizes stay proportional
 * whether the overlay is shown in OBS at 1080x1920, in a small preview iframe,
 * or anywhere in between.
 */
function ScaledStage({ children, zoom = 1 }: { children: React.ReactNode; zoom?: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const compute = () => {
      const { width, height } = el.getBoundingClientRect();
      const s = Math.min(width / 1080, height / 1920);
      setScale(s > 0 ? s : 1);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-auto">
      <div
        className="absolute left-1/2 top-1/2"
        style={{
          width: 1080,
          height: 1920,
          transform: `translate(-50%, -50%) scale(${scale * zoom})`,
          transformOrigin: "center center",
        }}
      >
        {children}
      </div>
    </div>
  );
}
