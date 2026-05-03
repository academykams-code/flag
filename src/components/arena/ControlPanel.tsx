import { useEffect, useState } from "react";
import type { GameEngine } from "@/game/engine";
import type { Settings, GameMode } from "@/game/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { FlagImg } from "@/game/flags";
import { THEMES, applyTheme, loadTheme, type ThemeId } from "@/lib/themes";
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Volume2,
  VolumeX,
  Crown,
  ChevronRight,
  Settings as SettingsIcon,
  Shuffle,
  Check,
} from "lucide-react";
import { setMuted } from "@/game/audio";

interface ControlPanelProps {
  engine: GameEngine;
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  onCommand?: (cmd: "pause" | "skip" | "reset" | "shift" | "resetChampions") => void;
  onThemeChange?: (id: ThemeId) => void;
  theme?: ThemeId;
}

export function ControlPanel({ engine, settings, onSettingsChange, onCommand, onThemeChange, theme: themeProp }: ControlPanelProps) {
  const [open, setOpen] = useState(true);
  const [, force] = useState(0);
  const [theme, setTheme] = useState<ThemeId>(() => themeProp ?? loadTheme());

  useEffect(() => {
    if (themeProp && themeProp !== theme) {
      setTheme(themeProp);
      applyTheme(themeProp);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeProp]);

  const changeTheme = (id: ThemeId) => {
    setTheme(id);
    applyTheme(id);
    onThemeChange?.(id);
  };

  useEffect(() => {
    const off = engine.on(() => force((n) => n + 1));
    const interval = window.setInterval(() => force((n) => n + 1), 500);
    return () => {
      off();
      window.clearInterval(interval);
    };
  }, [engine]);

  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    onSettingsChange(next);
    engine.updateSettings(next);
    if (patch.audio !== undefined) setMuted(!patch.audio);
  };

  const runCommand = (cmd: "pause" | "skip" | "reset" | "shift" | "resetChampions") => {
    if (cmd === "pause") engine.pause();
    else if (cmd === "skip") engine.skipMatch();
    else if (cmd === "reset") engine.resetSession();
    else if (cmd === "shift") engine.forceModeShift();
    else if (cmd === "resetChampions") engine.resetChampions();
    onCommand?.(cmd);
  };

  const fighters = engine.getFighters();
  const state = engine.getState();

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="absolute top-3 right-3 z-30 panel-glass rounded-lg p-2 hover:scale-105 transition-transform"
        aria-label="Open control panel"
      >
        <SettingsIcon size={18} />
      </button>
    );
  }

  return (
    <aside className="w-[300px] h-full panel-glass border-l flex flex-col z-30 overflow-hidden">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div>
          <div className="font-display font-bold text-sm text-glow-magenta">CONTROL DECK</div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-widest">Streamer Panel</div>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="text-muted-foreground hover:text-foreground"
          aria-label="Collapse"
        >
          <ChevronRight size={18} />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Match Controls */}
        <Section title="Match">
          <div className="grid grid-cols-3 gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runCommand("pause")}
              className="flex-col h-auto py-2"
            >
              {state === "paused" ? <Play size={14} /> : <Pause size={14} />}
              <span className="text-[10px] mt-1">{state === "paused" ? "Resume" : "Pause"}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => runCommand("skip")} className="flex-col h-auto py-2">
              <SkipForward size={14} />
              <span className="text-[10px] mt-1">Skip</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runCommand("reset")}
              className="flex-col h-auto py-2"
            >
              <RotateCcw size={14} />
              <span className="text-[10px] mt-1">Reset</span>
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => runCommand("shift")}
            disabled={state !== "active" || settings.forcedMode !== "auto"}
            className="w-full mt-2 h-8 text-[10px] font-display uppercase tracking-wider gap-1.5"
          >
            <Shuffle size={12} />
            Shift Mode Now
          </Button>
        </Section>

        {/* Mode override */}
        <Section title="Mode">
          <div className="grid grid-cols-4 gap-1.5">
            {(["auto", "normal", "lightning", "chaos"] as const).map((m) => (
              <button
                key={m}
                onClick={() => update({ forcedMode: m })}
                className={`text-[10px] uppercase font-display py-1.5 rounded border transition-all ${
                  settings.forcedMode === m
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-muted/30 border-border text-muted-foreground hover:border-primary/40"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </Section>

        {/* Sliders */}
        <Section title="Tuning">
          <div className="space-y-3">
            <div>
              <Label className="text-[10px] uppercase text-muted-foreground flex justify-between">
                <span>Arena size</span>
                <span>{Math.round(settings.arenaSize * 100)}%</span>
              </Label>
              <Slider
                min={70}
                max={100}
                step={5}
                value={[settings.arenaSize * 100]}
                onValueChange={(v) => update({ arenaSize: v[0] / 100 })}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label className="text-[10px] uppercase text-muted-foreground flex justify-between">
                <span>Match speed</span>
                <span>{settings.matchSpeed.toFixed(1)}×</span>
              </Label>
              <Slider
                min={50}
                max={200}
                step={10}
                value={[settings.matchSpeed * 100]}
                onValueChange={(v) => update({ matchSpeed: v[0] / 100 })}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label className="text-[10px] uppercase text-muted-foreground flex justify-between">
                <span>Bot flags per round</span>
                <span>{settings.botCount}</span>
              </Label>
              <Slider
                min={0}
                max={200}
                step={1}
                value={[settings.botCount]}
                onValueChange={(v) => update({ botCount: v[0] })}
                className="mt-1.5"
              />
              <div className="text-[9px] text-muted-foreground mt-1 leading-tight">
                Random country flag bots seeded each new round. Chat viewers join only by typing.
              </div>
            </div>
            <div>
              <Label className="text-[10px] uppercase text-muted-foreground flex justify-between">
                <span>Wall bounce force</span>
                <span>{settings.wallBounce.toFixed(2)}×</span>
              </Label>
              <Slider
                min={100}
                max={300}
                step={5}
                value={[settings.wallBounce * 100]}
                onValueChange={(v) => update({ wallBounce: v[0] / 100 })}
                className="mt-1.5"
              />
              <div className="text-[9px] text-muted-foreground mt-1 leading-tight">
                Higher = punchier elastic ricochets off the arena wall.
              </div>
            </div>
            <div>
              <Label className="text-[10px] uppercase text-muted-foreground flex justify-between">
                <span>Starting HP</span>
                <span>{settings.startingHp}</span>
              </Label>
              <Slider
                min={25}
                max={400}
                step={5}
                value={[settings.startingHp]}
                onValueChange={(v) => update({ startingHp: v[0] })}
                className="mt-1.5"
              />
              <div className="text-[9px] text-muted-foreground mt-1 leading-tight">
                Applied next round. Higher HP = longer matches.
              </div>
            </div>
          </div>
        </Section>

        {/* Audio */}
        <Section title="Audio">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              {settings.audio ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>SFX</span>
            </div>
            <Switch checked={settings.audio} onCheckedChange={(v) => update({ audio: v })} />
          </div>
        </Section>

        {/* Theme */}
        <Section title="Theme">
          <div className="grid grid-cols-2 gap-1.5">
            {THEMES.map((t) => {
              const active = theme === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => changeTheme(t.id)}
                  className={`group relative text-left rounded-md border px-2 py-2 transition-all ${
                    active
                      ? "border-primary bg-primary/10 shadow-[0_0_12px_hsl(var(--primary)/0.4)]"
                      : "border-border bg-muted/20 hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex gap-1">
                      {t.swatch.map((c, i) => (
                        <span
                          key={i}
                          className="w-3 h-3 rounded-full ring-1 ring-border"
                          style={{ background: `hsl(${c})` }}
                        />
                      ))}
                    </div>
                    {active && <Check size={12} className="text-primary" />}
                  </div>
                  <div className="text-[11px] font-display uppercase tracking-wider leading-tight">
                    {t.name}
                  </div>
                  <div className="text-[9px] text-muted-foreground leading-tight">
                    {t.description}
                  </div>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Chat source moved to its own page (/app/chat-connect) */}

        {/* Champions */}
        <Section title="Champions">
          <div className="space-y-1">
            {engine.getChampions().length === 0 ? (
              <div className="text-xs text-muted-foreground">No champions yet — first to 3 wins.</div>
            ) : (
              engine.getChampions().map((c) => (
                <div key={c.username} className="flex items-center gap-2 text-xs">
                  <Crown size={12} className="text-yellow-400" />
                  <FlagImg code={c.flag} size={16} />
                  <span className="flex-1 truncate">{c.username}</span>
                </div>
              ))
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => runCommand("resetChampions")}
              className="w-full mt-2 text-[10px] h-7"
            >
              Reset champion scores
            </Button>
          </div>
        </Section>

      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-display mb-1.5">
        {title}
      </div>
      {children}
    </div>
  );
}
