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
      className="relative w-full h-full overflow-hidden vignette scanlines"
      style={{ background: "var(--gradient-stage)" }}
    >
      <canvas ref={setCanvas} className="absolute inset-0 w-full h-full block" />
    </div>
  );
}
