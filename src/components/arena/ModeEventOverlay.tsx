import { useEffect, useState } from "react";
import type { GameEngine } from "@/game/engine";
import type { ModeEvent } from "@/game/types";

interface Props {
  engine: GameEngine;
}

/**
 * Shows mode-driven live events (lightning, wind, vortex, gravity, spin, burst)
 * as floating chips at top-center, plus a big banner when a `switch` event fires.
 * Visually distinct from the chat toasts in the bottom-left corner.
 */
export function ModeEventOverlay({ engine }: Props) {
  const [, force] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => force((n) => (n + 1) % 1_000_000), 125);
    return () => window.clearInterval(id);
  }, [engine]);

  const events = engine.getModeEvents();
  const now = performance.now();
  const engineState = engine.getState();

  // Hide switch banner during countdown/roulette (the roulette overlay already shows mode info).
  // Only flash the banner for mid-match mode switches while the match is active.
  const SWITCH_BANNER_MS = 1200;
  const switchEvent =
    engineState === "active"
      ? [...events].reverse().find((e) => e.kind === "switch" && now - e.createdAt < SWITCH_BANNER_MS)
      : undefined;
  const liveChips = events.filter((e) => e.kind !== "switch").slice(-4);

  return (
    <>
      {/* Compact mode-switch banner — pinned to top so it never blocks the arena */}
      {switchEvent && (() => {
        const age = now - switchEvent.createdAt;
        const opacity = Math.max(0, 1 - age / SWITCH_BANNER_MS);
        return (
          <div className="absolute top-4 left-0 right-0 z-30 flex justify-center pointer-events-none">
            <div
              className="panel-glass px-5 py-2 rounded-xl font-display text-base font-black animate-slide-in"
              style={{
                color: switchEvent.color,
                boxShadow: `0 0 24px ${switchEvent.color}80`,
                border: `1px solid ${switchEvent.color}`,
                textShadow: `0 0 12px ${switchEvent.color}`,
                opacity,
              }}
            >
              {switchEvent.label}
            </div>
          </div>
        );
      })()}

      {/* Live event chip stack — top center */}
      <div className="absolute top-24 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
        {liveChips.map((e) => {
          const age = now - e.createdAt;
          const opacity = Math.max(0, 1 - age / 2500);
          return (
            <div
              key={e.id}
              className="panel-glass rounded-full px-3 py-1 font-display text-xs font-bold animate-slide-in"
              style={{
                color: e.color,
                borderColor: e.color,
                borderWidth: 1,
                borderStyle: "solid",
                boxShadow: `0 0 16px ${e.color}80`,
                opacity,
                transform: `translateY(${-Math.min(20, age / 80)}px)`,
              }}
            >
              {e.label}
            </div>
          );
        })}
      </div>
    </>
  );
}

export type { ModeEvent };
