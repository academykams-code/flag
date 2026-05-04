import { useEffect, useRef, useState } from "react";
import type { GameEngine, EngineState } from "@/game/engine";
import type { Fighter, GameMode, LayoutBox, LayoutId, LayoutMap, Settings } from "@/game/types";
import { Trophy, Crown, Zap, Sparkles, Timer, Radio } from "lucide-react";
import { ModeEventOverlay } from "./ModeEventOverlay";
import { FlagImg } from "@/game/flags";
import { DraggablePanel, DEFAULT_LAYOUT } from "./DraggablePanel";

interface HudProps {
  engine: GameEngine;
  settings: Settings;
  editable?: boolean;
  onLayoutChange?: (layout: LayoutMap) => void;
  chatLive?: boolean;
}

const MODE_LABELS: Record<GameMode, { label: string; color: string; icon: any }> = {
  normal: { label: "RING ARENA", color: "hsl(var(--neon-magenta))", icon: Zap },
  lightning: { label: "LIGHTNING STORM", color: "hsl(var(--neon-yellow))", icon: Zap },
  chaos: { label: "CHAOS", color: "hsl(var(--neon-purple))", icon: Sparkles },
};

export function ArenaHud({ engine, settings, editable = false, onLayoutChange, chatLive = false }: HudProps) {
  const [, force] = useState(0);
  const [state, setState] = useState<EngineState>(engine.getState());
  const [mode, setMode] = useState<GameMode>(engine.getMode());

  useEffect(() => {
    // Coalesce engine events + the periodic ticker into at most one render
    // per ~150ms so the HUD doesn't re-render dozens of times per second
    // (toasts/effects fire constantly during a match).
    let pending = false;
    let lastRender = 0;
    let timer: number | null = null;
    const schedule = () => {
      if (pending) return;
      const now = performance.now();
      const wait = Math.max(0, 150 - (now - lastRender));
      pending = true;
      timer = window.setTimeout(() => {
        pending = false;
        lastRender = performance.now();
        force((n) => (n + 1) % 1_000_000);
      }, wait);
    };
    const off = engine.on((e) => {
      if (
        e.type === "fightersChanged" ||
        e.type === "stateChanged" ||
        e.type === "modeChange" ||
        e.type === "matchEnd"
      ) {
        setState(engine.getState());
        setMode(engine.getMode());
      }
      schedule();
    });
    const interval = window.setInterval(schedule, 400);
    return () => {
      off();
      window.clearInterval(interval);
      if (timer) window.clearTimeout(timer);
    };
  }, [engine]);


  const fighters = engine.getFighters();
  const aliveCount = fighters.filter((f) => f.alive).length;
  const totalCount = fighters.length;
  const queueCount = engine.getQueueCount();
  const champions = engine.getChampions();

  const top = [...fighters].sort((a, b) => b.wins - a.wins).slice(0, 3);
  const ModeIcon = MODE_LABELS[mode].icon;

  const layout: LayoutMap = settings.layout ?? {};
  const updateBox = (id: LayoutId, box: LayoutBox) => {
    onLayoutChange?.({ ...layout, [id]: box });
  };

  return (
    <>
      {/* Players */}
      <DraggablePanel
        id="players"
        box={layout.players ?? {} as LayoutBox}
        defaults={DEFAULT_LAYOUT.players}
        editable={editable}
        onChange={(b) => updateBox("players", b)}
      >
        <div className="panel-glass rounded-lg px-4 py-3">
          <div className="text-sm uppercase tracking-widest text-muted-foreground font-display">
            Players
          </div>
          <div className="font-display text-4xl font-bold text-glow-cyan leading-none mt-1">
            {aliveCount}
            <span className="text-muted-foreground text-2xl">/{totalCount}</span>
          </div>
          {queueCount > 0 && (
            <div className="text-sm text-glow-yellow font-display uppercase tracking-wider mt-1">
              queue +{queueCount}
            </div>
          )}
        </div>
      </DraggablePanel>

      {/* Mode badge */}
      <DraggablePanel
        id="mode"
        box={layout.mode ?? {} as LayoutBox}
        defaults={DEFAULT_LAYOUT.mode}
        editable={editable}
        onChange={(b) => updateBox("mode", b)}
      >
        <div
          className="panel-glass rounded-lg px-4 py-3 flex items-center gap-3"
          style={{ boxShadow: `0 0 20px ${MODE_LABELS[mode].color}40` }}
        >
          <ModeIcon size={26} style={{ color: MODE_LABELS[mode].color }} />
          <div>
            <div className="text-sm uppercase tracking-widest text-muted-foreground font-display">Mode</div>
            <div className="font-display font-bold text-lg" style={{ color: MODE_LABELS[mode].color }}>
              {MODE_LABELS[mode].label}
            </div>
            <ModeSwitchCountdown engine={engine} settings={settings} />
          </div>
        </div>
      </DraggablePanel>

      {/* Leaderboard (First to 3) */}
      <DraggablePanel
        id="leaderboard"
        box={layout.leaderboard ?? {} as LayoutBox}
        defaults={DEFAULT_LAYOUT.leaderboard}
        editable={editable}
        onChange={(b) => updateBox("leaderboard", b)}
      >
        <div className="panel-glass rounded-lg px-4 py-3 min-w-[180px]">
          <div className="text-sm uppercase tracking-widest text-muted-foreground font-display flex items-center gap-1">
            <Trophy size={14} /> First to 3
          </div>
          <div className="space-y-1 mt-2">
            {top.length === 0 && <div className="text-base text-muted-foreground">—</div>}
            {top.map((f) => (
              <div key={f.id} className="flex items-center gap-2 text-base">
                <FlagImg code={f.flag} size={22} />
                <span className="truncate flex-1 max-w-[120px]">{f.username}</span>
                <span className="font-display font-bold text-glow-yellow text-lg">{f.wins}</span>
              </div>
            ))}
          </div>
        </div>
      </DraggablePanel>

      {/* Commands */}
      <DraggablePanel
        id="commands"
        box={layout.commands ?? {} as LayoutBox}
        defaults={DEFAULT_LAYOUT.commands}
        editable={editable}
        onChange={(b) => updateBox("commands", b)}
      >
        <div className="text-xs leading-snug text-muted-foreground font-mono opacity-90 px-3 py-2 panel-glass rounded-lg">
          <div className="uppercase tracking-[0.2em] text-sm mb-1.5 font-display text-foreground">Commands</div>
          <div><span className="text-cyan-400">!boost</span>: +50% speed & damage 5s</div>
          <div><span className="text-purple-400">!shield</span>: immune 4s</div>
          <div><span className="text-green-400">!heal</span>: +30 HP</div>
          <div><span className="text-yellow-400">!flag us</span>: change country flag</div>
        </div>
      </DraggablePanel>

      {/* Champions */}
      {champions.length > 0 && (
        <DraggablePanel
          id="champions"
          box={layout.champions ?? {} as LayoutBox}
          defaults={DEFAULT_LAYOUT.champions}
          editable={editable}
          onChange={(b) => updateBox("champions", b)}
        >
          <div className="panel-glass rounded-lg p-3 max-w-[180px]">
            <div className="text-sm uppercase tracking-widest text-muted-foreground font-display flex items-center gap-1 mb-1.5">
              <Crown size={14} className="text-glow-yellow" /> Hall
            </div>
            <div className="space-y-1.5">
              {champions.map((c) => (
                <div key={c.username} className="flex items-center gap-2 text-base">
                  <Crown size={14} className="text-yellow-400 flex-shrink-0" />
                  {c.avatarUrl ? (
                    <img
                      src={c.avatarUrl}
                      alt={c.username}
                      className="h-6 w-6 rounded-full object-cover flex-shrink-0"
                    />
                  ) : (
                    <div className="h-6 w-6 rounded-full bg-muted flex-shrink-0" />
                  )}
                  <span className="truncate">{c.username}</span>
                </div>
              ))}
            </div>
          </div>
        </DraggablePanel>
      )}

      {/* Toasts */}
      <DraggablePanel
        id="toasts"
        box={layout.toasts ?? {} as LayoutBox}
        defaults={DEFAULT_LAYOUT.toasts}
        editable={editable}
        onChange={(b) => updateBox("toasts", b)}
      >
        <div className="flex flex-col gap-2 max-w-[340px]">
          {engine.getToasts().slice(-4).map((t) => (
            <div
              key={t.id}
              className="panel-glass rounded-md px-3 py-2 text-sm animate-slide-in font-medium"
              style={{
                borderLeft: `4px solid ${
                  t.kind === "join" ? "hsl(var(--neon-cyan))" :
                  t.kind === "winner" ? "hsl(var(--neon-yellow))" :
                  t.kind === "mode" ? "hsl(var(--neon-magenta))" :
                  "hsl(var(--neon-purple))"
                }`,
              }}
            >
              {t.text}
            </div>
          ))}
        </div>
      </DraggablePanel>

      {/* LIVE indicator — appears when at least one chat source is connected */}
      {chatLive && (
        <DraggablePanel
          id="live"
          box={layout.live ?? {} as LayoutBox}
          defaults={DEFAULT_LAYOUT.live}
          editable={editable}
          onChange={(b) => updateBox("live", b)}
        >
          <div
            className="panel-glass rounded-full px-4 py-2 flex items-center gap-2"
            style={{
              boxShadow: "0 0 24px hsl(0 90% 55% / 0.55)",
              border: "1px solid hsl(0 90% 55% / 0.6)",
            }}
          >
            <span
              className="inline-block h-3 w-3 rounded-full animate-pulse"
              style={{ background: "hsl(0 90% 55%)", boxShadow: "0 0 10px hsl(0 90% 55%)" }}
            />
            <Radio size={16} style={{ color: "hsl(0 90% 65%)" }} />
            <span
              className="font-display font-black text-base uppercase tracking-[0.25em]"
              style={{ color: "hsl(0 90% 65%)" }}
            >
              Live
            </span>
          </div>
        </DraggablePanel>
      )}

      {/* Center overlays + mode events (not draggable - state-driven) */}
      <CenterOverlay engine={engine} state={state} />
      <ModeEventOverlay engine={engine} />
    </>
  );
}

function CenterOverlay({ engine, state }: { engine: GameEngine; state: EngineState }) {
  const stage = engine.getStageInfo();
  const now = performance.now();
  const remaining = Math.max(0, stage.stateUntil - now);

  if (state === "countdown") {
    const secs = Math.ceil(remaining / 1000);
    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none">
        <div className="text-xs font-display uppercase tracking-[0.3em] text-muted-foreground mb-2">
          Next match
        </div>
        <div className="font-display text-8xl font-black text-glow-magenta animate-pulse-glow">
          {secs > 0 ? secs : "GO"}
        </div>
        <div className="mt-2 font-display text-sm uppercase tracking-widest" style={{ color: MODE_LABELS[engine.getMode()].color }}>
          {MODE_LABELS[engine.getMode()].label}
        </div>
      </div>
    );
  }

  if (state === "spotlight") {
    const winner = stage.spotlightWinner;
    if (!winner) return null;
    const isChampion = winner.wins >= 3;
    return (
      <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
        {/* Backdrop blur */}
        <div className="absolute inset-0 bg-background/40 backdrop-blur-sm animate-in fade-in duration-300" />

        {/* Card */}
        <div
          className="relative animate-in zoom-in-95 fade-in duration-500 ease-out"
          style={{
            filter: "drop-shadow(0 0 40px hsl(var(--neon-yellow) / 0.5))",
          }}
        >
          {/* Glow ring */}
          <div
            className="absolute -inset-1 rounded-2xl opacity-75 blur-xl animate-pulse"
            style={{
              background: isChampion
                ? "linear-gradient(135deg, hsl(var(--neon-yellow)), hsl(var(--neon-pink)), hsl(var(--neon-cyan)))"
                : "linear-gradient(135deg, hsl(var(--neon-yellow)), hsl(var(--neon-cyan)))",
            }}
          />

          <div
            className="relative rounded-2xl border-2 px-10 py-8 min-w-[320px] text-center overflow-hidden"
            style={{
              borderColor: "hsl(var(--neon-yellow))",
              background: "linear-gradient(135deg, hsl(var(--card) / 0.95), hsl(var(--background) / 0.98))",
              boxShadow: "inset 0 1px 0 hsl(var(--neon-yellow) / 0.3), 0 20px 60px hsl(0 0% 0% / 0.5)",
            }}
          >
            {/* Confetti shimmer */}
            <div
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 20% 20%, hsl(var(--neon-yellow) / 0.6), transparent 40%), radial-gradient(circle at 80% 80%, hsl(var(--neon-pink) / 0.5), transparent 40%)",
              }}
            />

            {/* Trophy badge */}
            <div className="relative mb-3">
              <div className="font-display text-[10px] uppercase tracking-[0.4em] text-glow-yellow">
                {isChampion ? "👑 Champion" : "🏆 Winner"}
              </div>
            </div>

            {/* Avatar with ring */}
            <div className="relative mx-auto mb-4 flex justify-center">
              <div
                className="relative rounded-full p-1"
                style={{
                  background: "conic-gradient(from 0deg, hsl(var(--neon-yellow)), hsl(var(--neon-cyan)), hsl(var(--neon-pink)), hsl(var(--neon-yellow)))",
                  animation: "spin 4s linear infinite",
                }}
              >
                {winner.avatarUrl ? (
                  <img
                    src={winner.avatarUrl}
                    alt={winner.username}
                    className="h-24 w-24 rounded-full object-cover border-2 border-background"
                  />
                ) : (
                  <div className="h-24 w-24 rounded-full bg-muted border-2 border-background flex items-center justify-center font-display text-3xl font-black">
                    {winner.username.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              {/* Flag badge */}
              <div className="absolute -bottom-1 -right-1 rounded-full border-2 border-background overflow-hidden shadow-lg">
                <FlagImg code={winner.flag} size={32} />
              </div>
            </div>

            {/* Username */}
            <div className="relative font-display text-3xl font-black text-glow-yellow leading-tight break-words max-w-[280px] mx-auto">
              {winner.username}
            </div>

            {/* Wins pill */}
            <div className="relative mt-3 inline-flex items-center gap-2 rounded-full px-4 py-1 border"
              style={{
                borderColor: "hsl(var(--neon-yellow) / 0.5)",
                background: "hsl(var(--neon-yellow) / 0.1)",
              }}
            >
              <span className="font-display text-sm font-bold text-glow-yellow">
                {winner.wins} {winner.wins === 1 ? "WIN" : "WINS"}
              </span>
            </div>

            {/* Countdown */}
            <div className="relative mt-5 pt-4 border-t border-border/50">
              <div className="font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                Next match in
              </div>
              <div className="font-display text-xl font-black text-glow-cyan mt-1">
                {Math.ceil(remaining / 1000)}s
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (state === "roulette") {
    const TOTAL = 3500;
    const final = engine.getRouletteFinalMode();
    const elapsed = TOTAL - remaining;
    const allModes: GameMode[] = ["normal", "lightning", "chaos"];
    const progress = Math.min(1, elapsed / TOTAL);
    const eased = 1 - Math.pow(1 - progress, 3);
    const stepMs = 80 + eased * 340;
    const cycleIdx = Math.floor(elapsed / stepMs);
    const isLocked = remaining < 500;
    const display = isLocked ? final : allModes[cycleIdx % 3];
    const DisplayIcon = MODE_LABELS[display].icon;
    const lockPulse = isLocked ? 1 + Math.sin(elapsed * 0.04) * 0.06 : 1;

    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none bg-background/30 backdrop-blur-[2px]">
        <div className="font-display text-xs uppercase tracking-[0.4em] text-muted-foreground mb-4 animate-pulse">
          {isLocked ? "✦ Mode Locked ✦" : "Selecting mode..."}
        </div>
        <div className="relative flex items-center gap-3 mb-6">
          {allModes.map((m) => {
            const isActive = m === display;
            const Icon = MODE_LABELS[m].icon;
            return (
              <div
                key={m}
                className="panel-glass rounded-lg px-3 py-2 flex flex-col items-center gap-1 transition-all duration-150"
                style={{
                  color: MODE_LABELS[m].color,
                  borderColor: isActive ? MODE_LABELS[m].color : "transparent",
                  borderWidth: 2,
                  borderStyle: "solid",
                  boxShadow: isActive ? `0 0 24px ${MODE_LABELS[m].color}` : "none",
                  opacity: isActive ? 1 : 0.35,
                  transform: `scale(${isActive ? 1.15 : 0.9}) translateY(${isActive ? -4 : 0}px)`,
                }}
              >
                <Icon size={20} />
                <div className="font-display text-[10px] font-bold uppercase tracking-wider">
                  {m}
                </div>
              </div>
            );
          })}
        </div>
        <div
          className="panel-glass px-8 py-5 rounded-2xl font-display text-3xl font-black flex items-center gap-3 transition-transform"
          style={{
            color: MODE_LABELS[display].color,
            boxShadow: `0 0 40px ${MODE_LABELS[display].color}, inset 0 0 20px ${MODE_LABELS[display].color}40`,
            border: `2px solid ${MODE_LABELS[display].color}`,
            textShadow: `0 0 20px ${MODE_LABELS[display].color}`,
            transform: `scale(${lockPulse})`,
          }}
        >
          <DisplayIcon size={28} />
          {MODE_LABELS[display].label}
        </div>
        <div className="mt-6 w-64 h-1 bg-muted/30 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-100"
            style={{
              width: `${progress * 100}%`,
              background: MODE_LABELS[display].color,
              boxShadow: `0 0 10px ${MODE_LABELS[display].color}`,
            }}
          />
        </div>
      </div>
    );
  }

  if (state === "paused") {
    return (
      <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none bg-black/40">
        <div className="font-display text-5xl font-black text-glow-cyan">PAUSED</div>
      </div>
    );
  }

  return null;
}

function ModeSwitchCountdown({ engine, settings }: { engine: GameEngine; settings: Settings }) {
  const [, force] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => force((n) => (n + 1) % 1_000_000), 250);
    return () => window.clearInterval(id);
  }, [engine]);

  if (engine.getState() !== "active") return null;
  const remaining = Math.max(0, engine.getNextModeSwitchAt() - performance.now());
  if (remaining <= 0) return null;
  const totalSec = Math.ceil(remaining / 1000);
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  const isUrgent = remaining < 10_000;
  return (
    <div
      className="flex items-center gap-1 mt-0.5 text-[10px] font-display uppercase tracking-wider"
      style={{ color: isUrgent ? "hsl(var(--destructive))" : "hsl(var(--muted-foreground))" }}
    >
      <Timer size={10} />
      <span>Switch in</span>
      <span className="font-bold tabular-nums">
        {mm}:{ss.toString().padStart(2, "0")}
      </span>
    </div>
  );
}