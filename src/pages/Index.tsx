import { useEffect, useMemo, useRef, useState } from "react";
import { GameEngine } from "@/game/engine";
import type { Settings } from "@/game/types";
import { ArenaCanvas } from "@/components/arena/ArenaCanvas";
import { ArenaHud } from "@/components/arena/ArenaHud";
import { ControlPanel } from "@/components/arena/ControlPanel";
import { ManualChatPanel } from "@/components/arena/ManualChatPanel";
import { setMuted } from "@/game/audio";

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

const SETTINGS_KEY = "arena.controlDeck.settings";

const loadSavedSettings = (): Settings => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    // Merge so newly added fields fall back to defaults
    return { ...DEFAULT_SETTINGS, ...parsed } as Settings;
  } catch {
    return DEFAULT_SETTINGS;
  }
};

const Index = () => {
  const engineRef = useRef<GameEngine | null>(null);
  const initialSettings = useMemo(loadSavedSettings, []);
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [ready, setReady] = useState(false);

  // Lazy-init engine once with persisted settings
  if (!engineRef.current) {
    engineRef.current = new GameEngine(initialSettings);
  }
  const engine = engineRef.current;

  // Persist settings to JSON in localStorage on every change
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* storage unavailable */
    }
  }, [settings]);

  useEffect(() => {
    setMuted(!initialSettings.audio);
    engine.updateSettings(initialSettings);
    engine.start();
    setReady(true);
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 flex bg-background overflow-hidden">
      {/* Stage area — fixed 1080x1920 coordinate space, scaled to fit */}
      <main className="flex-1 relative flex items-center justify-center min-w-0 overflow-hidden">
        <ScaledStage>
          {ready && <ArenaCanvas engine={engine} />}
          {ready && <ArenaHud engine={engine} settings={settings} />}
          {ready && settings.chatSource === "manual" && <ManualChatPanel engine={engine} />}
        </ScaledStage>
      </main>

      {/* Control panel sidebar */}
      {ready && (
        <ControlPanel
          engine={engine}
          settings={settings}
          onSettingsChange={setSettings}
        />
      )}
    </div>
  );
};

/**
 * Renders children in a fixed 1080x1920 (9:16) coordinate space and uniformly
 * scales it to fit the parent — matches the OBS overlay so the dashboard
 * preview looks identical to what streamers see.
 */
function ScaledStage({ children }: { children: React.ReactNode }) {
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
    <div ref={wrapRef} className="absolute inset-0">
      <div
        className="absolute left-1/2 top-1/2"
        style={{
          width: 1080,
          height: 1920,
          transform: `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: "center center",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default Index;
