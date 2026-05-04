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
        <div className="panel-glass rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-display">
            Players
          </div>
          <div className="font-display text-2xl font-bold text-glow-cyan leading-none">
            {aliveCount}
            <span className="text-muted-foreground text-base">/{totalCount}</span>
          </div>
          {queueCount > 0 && (
            <div className="text-[10px] text-glow-yellow font-display uppercase tracking-wider mt-1">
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
          className="panel-glass rounded-lg px-3 py-2 flex items-center gap-2"
          style={{ boxShadow: `0 0 20px ${MODE_LABELS[mode].color}40` }}
        >
          <ModeIcon size={18} style={{ color: MODE_LABELS[mode].color }} />
          <div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-display">Mode</div>
            <div className="font-display font-bold text-sm" style={{ color: MODE_LABELS[mode].color }}>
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
        <div className="panel-glass rounded-lg px-3 py-2 min-w-[120px]">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-display flex items-center gap-1">
            <Trophy size={10} /> First to 3
          </div>
          <div className="space-y-0.5 mt-1">
            {top.length === 0 && <div className="text-xs text-muted-foreground">—</div>}
            {top.map((f) => (
              <div key={f.id} className="flex items-center gap-1.5 text-xs">
                <FlagImg code={f.flag} size={16} />
                <span className="truncate flex-1 max-w-[80px]">{f.username}</span>
                <span className="font-display font-bold text-glow-yellow">{f.wins}</span>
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
        <div className="text-[9px] leading-snug text-muted-foreground font-mono panel-glass rounded-lg px-3 py-2">
          <div className="uppercase tracking-[0.2em] text-[10px] mb-1 font-display">Commands</div>
          <div><span className="text-cyan-400">boost</span>: +50% speed & damage 5s</div>
          <div><span className="text-purple-400">shield</span>: immune 4s</div>
          <div><span className="text-green-400">heal</span>: +30 HP</div>
          <div><span className="text-yellow-400">flag us</span>: change country flag</div>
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
          <div className="panel-glass rounded-lg p-2 max-w-[120px]">
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-display flex items-center gap-1 mb-1">
              <Crown size={10} className="text-glow-yellow" /> Hall
            </div>
            <div className="space-y-1">
              {champions.map((c) => (
                <div key={c.username} className="flex items-center gap-1.5 text-xs">
                  <Crown size={10} className="text-yellow-400 flex-shrink-0" />
                  {c.avatarUrl ? (
                    <img
                      src={c.avatarUrl}
                      alt={c.username}
                      className="h-4 w-4 rounded-full object-cover flex-shrink-0"
                    />
                  ) : (
                    <div className="h-4 w-4 rounded-full bg-muted flex-shrink-0" />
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
        <div className="flex flex-col gap-1.5 max-w-[260px]">
          {engine.getToasts().slice(-4).map((t) => (
            <div
              key={t.id}
              className="panel-glass rounded-md px-2.5 py-1.5 text-xs animate-slide-in font-medium"
              style={{
                borderLeft: `3px solid ${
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
  const mode = engine.getMode();

  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none bg-background/30 backdrop-blur-sm">
      
      {/* Label */}
      <div className="text-lg font-display uppercase tracking-[0.5em] text-muted-foreground mb-6 animate-pulse">
        Next Match
      </div>

      {/* BIG Number / GO */}
      <div
        className="font-display font-black text-[10rem] leading-none transition-all duration-300"
        style={{
          color: secs > 0 ? "hsl(var(--neon-magenta))" : "hsl(var(--neon-green))",
          textShadow: secs > 0
            ? "0 0 40px hsl(var(--neon-magenta)), 0 0 80px hsl(var(--neon-magenta))"
            : "0 0 60px hsl(var(--neon-green)), 0 0 120px hsl(var(--neon-green))",
          transform: `scale(${secs > 0 ? 1 + Math.sin(performance.now() * 0.01) * 0.05 : 1.2})`,
        }}
      >
        {secs > 0 ? secs : "GO"}
      </div>

      {/* Mode */}
      <div
        className="mt-6 font-display text-2xl font-black uppercase tracking-[0.3em]"
        style={{
          color: MODE_LABELS[mode].color,
          textShadow: `0 0 20px ${MODE_LABELS[mode].color}`,
        }}
      >
        {MODE_LABELS[mode].label}
      </div>

      {/* Progress bar */}
      <div className="mt-10 w-[420px] h-2 bg-muted/30 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-100"
          style={{
            width: `${Math.min(100, (1 - remaining / 3000) * 100)}%`,
            background: MODE_LABELS[mode].color,
            boxShadow: `0 0 20px ${MODE_LABELS[mode].color}`,
          }}
        />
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
      {/* Card */}
      <div
        className="relative animate-in zoom-in-95 fade-in duration-500 ease-out scale-110"
        style={{
          filter: "drop-shadow(0 0 80px hsl(var(--neon-yellow) / 0.7))",
        }}
      >
        {/* Glow ring */}
        <div
          className="absolute -inset-2 rounded-3xl opacity-80 blur-2xl animate-pulse"
          style={{
            background: isChampion
              ? "linear-gradient(135deg, hsl(var(--neon-yellow)), hsl(var(--neon-pink)), hsl(var(--neon-cyan)))"
              : "linear-gradient(135deg, hsl(var(--neon-yellow)), hsl(var(--neon-cyan)))",
          }}
        />

        <div
          className="relative rounded-3xl border-2 px-16 py-14 min-w-[520px] text-center overflow-hidden"
          style={{
            borderColor: "hsl(var(--neon-yellow))",
            background: "linear-gradient(135deg, hsl(var(--card) / 0.96), hsl(var(--background) / 0.99))",
            boxShadow:
              "inset 0 1px 0 hsl(var(--neon-yellow) / 0.4), 0 40px 120px hsl(0 0% 0% / 0.7)",
          }}
        >
          {/* Confetti shimmer */}
          <div
            className="absolute inset-0 opacity-25 pointer-events-none"
            style={{
              background:
                "radial-gradient(circle at 20% 20%, hsl(var(--neon-yellow) / 0.7), transparent 40%), radial-gradient(circle at 80% 80%, hsl(var(--neon-pink) / 0.6), transparent 40%)",
            }}
          />

          {/* Trophy badge */}
          <div className="relative mb-6">
            <div className="font-display text-sm uppercase tracking-[0.5em] text-glow-yellow">
              {isChampion ? "👑 Champion" : "🏆 Winner"}
            </div>
          </div>

          {/* Avatar */}
          <div className="relative mx-auto mb-8 flex justify-center">
            <div
              className="relative rounded-full p-2"
              style={{
                background:
                  "conic-gradient(from 0deg, hsl(var(--neon-yellow)), hsl(var(--neon-cyan)), hsl(var(--neon-pink)), hsl(var(--neon-yellow)))",
                animation: "spin 4s linear infinite",
              }}
            >
              {winner.avatarUrl ? (
                <img
                  src={winner.avatarUrl}
                  alt={winner.username}
                  className="h-36 w-36 rounded-full object-cover border-4 border-background"
                />
              ) : (
                <div className="h-36 w-36 rounded-full bg-muted border-4 border-background flex items-center justify-center font-display text-5xl font-black">
                  {winner.username.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            {/* Flag */}
            <div className="absolute -bottom-2 -right-2 rounded-full border-2 border-background overflow-hidden shadow-xl">
              <FlagImg code={winner.flag} size={44} />
            </div>
          </div>

          {/* Username */}
          <div className="relative font-display text-5xl font-black text-glow-yellow leading-tight break-words max-w-[420px] mx-auto">
            {winner.username}
          </div>

          {/* Wins */}
          <div
            className="relative mt-6 inline-flex items-center gap-3 rounded-full px-10 py-4 border-2"
            style={{
              borderColor: "hsl(var(--neon-yellow) / 0.7)",
              background: "hsl(var(--neon-yellow) / 0.15)",
              boxShadow: "0 0 30px hsl(var(--neon-yellow) / 0.4)",
            }}
          >
            <span className="font-display text-3xl font-black text-glow-yellow tracking-wide">
              {winner.wins} {winner.wins === 1 ? "WIN" : "WINS"}
            </span>
          </div>

          {/* Countdown */}
          <div className="relative mt-10 pt-6 border-t border-border/50">
            <div className="font-display text-sm uppercase tracking-[0.4em] text-muted-foreground">
              Next match in
            </div>
            <div className="font-display text-6xl font-black text-glow-cyan mt-3 animate-pulse">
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
  const lockPulse = isLocked ? 1 + Math.sin(elapsed * 0.04) * 0.08 : 1;

  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none bg-background/40 backdrop-blur-md">
      
      {/* Title */}
      <div className="font-display text-lg uppercase tracking-[0.5em] text-muted-foreground mb-8 animate-pulse">
        {isLocked ? "✦ MODE LOCKED ✦" : "SELECTING MODE"}
      </div>

      {/* Mode options */}
      <div className="relative flex items-center gap-8 mb-12">
        {allModes.map((m) => {
          const isActive = m === display;
          const Icon = MODE_LABELS[m].icon;

          return (
            <div
              key={m}
              className="panel-glass rounded-2xl px-6 py-5 flex flex-col items-center gap-2 transition-all duration-150"
              style={{
                color: MODE_LABELS[m].color,
                borderColor: isActive ? MODE_LABELS[m].color : "transparent",
                borderWidth: 3,
                borderStyle: "solid",
                boxShadow: isActive
                  ? `0 0 40px ${MODE_LABELS[m].color}`
                  : "none",
                opacity: isActive ? 1 : 0.25,
                transform: `scale(${isActive ? 1.35 : 0.85}) translateY(${isActive ? -10 : 0}px)`,
              }}
            >
              <Icon size={36} />
              <div className="font-display text-sm font-bold uppercase tracking-wider">
                {m}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected mode (MAIN BIG BOX) */}
      <div
        className="panel-glass px-14 py-10 rounded-3xl font-display text-5xl font-black flex items-center gap-6 transition-transform"
        style={{
          color: MODE_LABELS[display].color,
          boxShadow: `
            0 0 80px ${MODE_LABELS[display].color},
            inset 0 0 40px ${MODE_LABELS[display].color}40
          `,
          border: `3px solid ${MODE_LABELS[display].color}`,
          textShadow: `0 0 30px ${MODE_LABELS[display].color}`,
          transform: `scale(${lockPulse})`,
        }}
      >
        <DisplayIcon size={48} />
        {MODE_LABELS[display].label}
      </div>

      {/* Progress bar */}
      <div className="mt-10 w-[420px] h-2 bg-muted/30 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-100"
          style={{
            width: `${progress * 100}%`,
            background: MODE_LABELS[display].color,
            boxShadow: `0 0 20px ${MODE_LABELS[display].color}`,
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
      <Timer size={15} />
      <span>Switch in</span>
      <span className="font-bold tabular-nums">
        {mm}:{ss.toString().padStart(2, "0")}
      </span>
    </div>
  );
}