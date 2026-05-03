import { useEffect, useRef, useState } from "react";
import { useArenaRenderer } from "@/game/renderer";
import type { GameEngine } from "@/game/engine";

interface ArenaCanvasProps {
  engine: GameEngine;
}

export function ArenaCanvas({ engine }: ArenaCanvasProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useArenaRenderer({ engine, canvas });

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{
        background: `linear-gradient(160deg, hsl(var(--neon-purple) / 0.35), hsl(var(--background)) 60%, hsl(var(--neon-magenta) / 0.25))`,
      }}
    >
      <canvas ref={setCanvas} className="absolute inset-0 w-full h-full block" />
    </div>
  );
}
