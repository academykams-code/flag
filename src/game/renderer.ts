import { useEffect, useRef } from "react";
import type { GameEngine } from "./engine";
import { ARENA_DIMENSIONS } from "./engine";
import { getAvatarImage } from "./avatars";
import { getFlagImage } from "./flags";

interface RendererProps {
  engine: GameEngine;
  width: number;
  height: number;
}

// Read a CSS variable as a HSL triplet string (e.g. "315 100% 60%").
// Per-name memoization with a coarse refresh window. getComputedStyle is one
// of the most expensive DOM calls — calling it for every shadow/fill on every
// frame tanks the framerate. We refresh at most every 500ms (themes don't
// change faster than that in practice).
const _varCache = new Map<string, string>();
let _varCacheStamp = 0;
let _styleCache: CSSStyleDeclaration | null = null;
function cssVar(name: string, fallback: string): string {
  const now = performance.now();
  if (now - _varCacheStamp > 500 || !_styleCache) {
    _styleCache = getComputedStyle(document.documentElement);
    _varCache.clear();
    _varCacheStamp = now;
  }
  let v = _varCache.get(name);
  if (v === undefined) {
    v = _styleCache.getPropertyValue(name).trim();
    _varCache.set(name, v);
  }
  return v || fallback;
}
// Allow external code (theme switcher) to invalidate the cache immediately.
export function invalidateCssVarCache() { _varCacheStamp = 0; _styleCache = null; _varCache.clear(); }
function hsl(name: string, fallback: string, alpha?: number): string {
  const triplet = cssVar(name, fallback);
  return alpha !== undefined ? `hsl(${triplet} / ${alpha})` : `hsl(${triplet})`;
}
// Per-username text-width cache so we skip ctx.measureText each frame.
const _nameWidthCache = new Map<string, number>();

export function useArenaRenderer({ engine, canvas }: { engine: GameEngine; canvas: HTMLCanvasElement | null }) {
  const rafRef = useRef<number | null>(null);
  useEffect(() => {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let alive = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let canvasWidth = 0;
    let canvasHeight = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvasWidth = Math.max(1, Math.round(rect.width * dpr));
      canvasHeight = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const draw = () => {
      if (!alive) return;
      // Skip rendering entirely when the tab is hidden — saves CPU/battery.
      // The browser already throttles rAF in background tabs, but explicitly
      // bailing avoids the work for the few frames that do fire.
      if (typeof document !== "undefined" && document.hidden) {
        rafRef.current = requestAnimationFrame(draw);
        return;
      }
      try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const stage = engine.getStageInfo();
      // Compute scale to fit arena into canvas
      const scale = Math.min(canvas.width / ARENA_DIMENSIONS.width, canvas.height / ARENA_DIMENSIONS.height);
      const offsetX = (canvas.width - ARENA_DIMENSIONS.width * scale) / 2;
      const offsetY = (canvas.height - ARENA_DIMENSIONS.height * scale) / 2;

      // Screen shake
      let shakeX = 0;
      let shakeY = 0;
      if (stage.shake) {
        shakeX = (Math.random() - 0.5) * 10;
        shakeY = (Math.random() - 0.5) * 10;
      }

      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scale, scale);

      // Stage background gradient (theme-aware)
      const grad = ctx.createRadialGradient(
        ARENA_DIMENSIONS.width / 2,
        ARENA_DIMENSIONS.height / 2,
        100,
        ARENA_DIMENSIONS.width / 2,
        ARENA_DIMENSIONS.height / 2,
        700,
      );
      grad.addColorStop(0, hsl("--accent", "280 60% 12%", 0.25));
      grad.addColorStop(0.6, hsl("--background", "240 40% 5%"));
      grad.addColorStop(1, hsl("--background", "240 50% 2%"));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, ARENA_DIMENSIONS.width, ARENA_DIMENSIONS.height);

      // Perspective grid floor (disabled — plain gradient background)
      // drawGrid(ctx);

      // Mode-specific stage elements (also visible while paused so the arena
      // outline doesn't disappear behind the pause overlay).
      const showRing = stage.state === "active" || stage.state === "countdown" || stage.state === "paused";
      if (stage.mode === "normal" && showRing) {
        drawRing(ctx, stage.ringAngle, stage.ringRadius);
      }
      if (stage.mode === "lightning" && showRing) {
        drawLightningArena(ctx, stage.ringRadius);
      }
      if (stage.mode === "chaos" && showRing) {
        drawChaosRing(ctx, stage.chaosRadius);
      }

      // Effects under fighters
      const now = performance.now();
      const effects = engine.getEffects();
      for (let i = 0; i < effects.length; i++) {
        const e = effects[i];
        const t = Math.max(0, Math.min(1, (now - e.startedAt) / e.duration));
        if (e.kind === "spawn") drawSpawn(ctx, e.x, e.y, t, e.color || "white");
        else if (e.kind === "lightning") drawLightning(ctx, e.x, e.y, e.toX || e.x, e.toY || e.y, t, e.color || "white");
        else if (e.kind === "impact") drawImpact(ctx, e.x, e.y, t, e.color || "white");
      }

      // Fighters — iterate the engine's Map directly to avoid allocating
      // a new array every frame.
      engine.forEachFighter((f) => {
        if (!f.alive) return;
        const pos = engine.getBodyPosition(f.id);
        if (!pos) return;
        drawFighter(ctx, f, pos.x, pos.y, pos.angle, now);
      });

      // Effects above fighters
      for (let i = 0; i < effects.length; i++) {
        const e = effects[i];
        const t = Math.max(0, Math.min(1, (now - e.startedAt) / e.duration));
        if (e.kind === "boost" && e.fighterId) {
          const pos = engine.getBodyPosition(e.fighterId);
          if (pos) drawBoostTrail(ctx, pos.x, pos.y, e.color || "cyan");
        } else if (e.kind === "shield" && e.fighterId) {
          const pos = engine.getBodyPosition(e.fighterId);
          if (pos) drawShieldBubble(ctx, pos.x, pos.y, t);
        } else if (e.kind === "sparkle" && e.fighterId) {
          const pos = engine.getBodyPosition(e.fighterId);
          if (pos) drawSparkles(ctx, pos.x, pos.y, t);
        } else if (e.kind === "flagPop" && e.fighterId) {
          const pos = engine.getBodyPosition(e.fighterId);
          if (pos) drawFlagPop(ctx, pos.x, pos.y, t);
        }
      }

      // Flash overlay
      if (stage.flash > 0) {
        ctx.fillStyle = `hsl(0 0% 100% / ${stage.flash * 0.4})`;
        ctx.fillRect(0, 0, ARENA_DIMENSIONS.width, ARENA_DIMENSIONS.height);
      }

      } catch (err) {
        console.error("Renderer frame error:", err);
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      alive = false;
      observer.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [engine, canvas]);
}

function drawGrid(ctx: CanvasRenderingContext2D) {
  const w = ARENA_DIMENSIONS.width;
  const h = ARENA_DIMENSIONS.height;
  ctx.save();
  ctx.strokeStyle = hsl("--grid-line", "315 100% 60%", 0.18);
  ctx.lineWidth = 1;
  // Vertical lines
  for (let x = 0; x <= w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.strokeStyle = hsl("--grid-line-alt", "190 100% 55%", 0.14);
  for (let y = 0; y <= h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRing(ctx: CanvasRenderingContext2D, ringAngle: number, ringRadius: number) {
  const cx = ARENA_DIMENSIONS.width / 2;
  const cy = ARENA_DIMENSIONS.height / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ringAngle);
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  // Glow
  ctx.shadowColor = hsl("--neon-magenta", "315 100% 60%");
  ctx.shadowBlur = 25;
  // Single gap centered at angle 0
  const gapHalf = 0.45;
  const grad = ctx.createLinearGradient(-ringRadius, 0, ringRadius, 0);
  grad.addColorStop(0, hsl("--neon-magenta", "315 100% 60%"));
  grad.addColorStop(1, hsl("--neon-cyan", "190 100% 55%"));
  ctx.strokeStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, ringRadius, gapHalf, Math.PI * 2 - gapHalf);
  ctx.stroke();
  ctx.restore();
}

function drawLightningArena(ctx: CanvasRenderingContext2D, r: number) {
  const cx = ARENA_DIMENSIONS.width / 2;
  const cy = ARENA_DIMENSIONS.height / 2;
  ctx.save();
  ctx.strokeStyle = hsl("--neon-cyan", "190 100% 60%", 0.8);
  ctx.lineWidth = 6;
  ctx.shadowColor = hsl("--neon-cyan", "190 100% 60%");
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawChaosRing(ctx: CanvasRenderingContext2D, r: number) {
  const cx = ARENA_DIMENSIONS.width / 2;
  const cy = ARENA_DIMENSIONS.height / 2;
  ctx.save();
  ctx.strokeStyle = hsl("--destructive", "0 90% 60%", 0.7);
  ctx.lineWidth = 4;
  ctx.shadowColor = hsl("--destructive", "0 90% 60%");
  ctx.shadowBlur = 20;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawFighter(
  ctx: CanvasRenderingContext2D,
  f: ReturnType<import("./engine").GameEngine["getFighters"]>[number],
  x: number,
  y: number,
  angle: number,
  now: number,
) {
  const r = ARENA_DIMENSIONS.fighterRadius;
  ctx.save();
  ctx.translate(x, y);
  // Don't rotate avatar — keep upright

  // Glow trail circle
  ctx.shadowColor = f.color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = "hsl(240 30% 8%)";
  ctx.beginPath();
  ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Body content — bots show only their flag (no avatar, no initials, no name).
  // Real players keep full avatar + username treatment below.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
  ctx.clip();
  if (f.isBot) {
    // Fill with tinted body color, then draw the flag large inside the circle.
    ctx.fillStyle = f.color;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    const flagImg = getFlagImage(f.flag);
    if (flagImg && flagImg.complete && flagImg.naturalWidth > 0) {
      const fw = (r - 4) * 2;
      const fh = fw * 0.66;
      ctx.drawImage(flagImg, -fw / 2, -fh / 2, fw, fh);
    }
  } else {
    const img = getAvatarImage(f.avatarUrl);
    if (img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -(r - 4), -(r - 4), (r - 4) * 2, (r - 4) * 2);
    } else {
      ctx.fillStyle = f.color;
      ctx.fillRect(-r, -r, r * 2, r * 2);
    }
  }
  // Red hit flash overlay
  if (f.hitFlashUntil > now) {
    const k = Math.max(0, Math.min(1, (f.hitFlashUntil - now) / 220));
    ctx.fillStyle = `hsl(0 95% 55% / ${0.55 * k})`;
    ctx.fillRect(-r, -r, r * 2, r * 2);
  }
  ctx.restore();

  // Outer red ring on hit
  if (f.hitFlashUntil > now) {
    const k = Math.max(0, Math.min(1, (f.hitFlashUntil - now) / 220));
    ctx.save();
    ctx.strokeStyle = `hsl(0 95% 60% / ${0.9 * k})`;
    ctx.shadowColor = "hsl(0 95% 60%)";
    ctx.shadowBlur = 18 * k;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // HP ring
  const hpPct = Math.max(0, f.hp / f.maxHp);
  const hpColor =
    hpPct > 0.6 ? "hsl(140 100% 55%)" : hpPct > 0.3 ? "hsl(50 100% 60%)" : "hsl(0 90% 60%)";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "hsl(240 30% 18%)";
  ctx.beginPath();
  ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = hpColor;
  ctx.shadowColor = hpColor;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(0, 0, r + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpPct);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Real players get a username label, flag badge, and wins stars.
  // Bots are intentionally stripped of all text/badges — just the flag inside.
  if (!f.isBot) {
    // Username label
    const name = f.username;

    // Cache box width per username to avoid measureText every frame
    let boxWidth = _nameWidthCache.get(name);
    if (boxWidth === undefined) {
      ctx.font = "bold 11px Rajdhani, sans-serif";
      const textWidth = ctx.measureText(name).width;
      boxWidth = Math.max(60, textWidth + 10);
      _nameWidthCache.set(name, boxWidth);
    } else {
      ctx.font = "bold 11px Rajdhani, sans-serif";
    }

    // Background
    ctx.fillStyle = "hsl(240 30% 4%)";
    ctx.fillRect(-boxWidth / 2, r + 4, boxWidth, 14);

    // Border
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 1;
    ctx.strokeRect(-boxWidth / 2, r + 4, boxWidth, 14);

    // Text
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    ctx.fillText(name, 0, r + 14);

    // Flag badge bottom-right (local SVG)
    const flagImg = getFlagImage(f.flag);
    if (flagImg) {
      ctx.drawImage(flagImg, r - 30, r - 15, 20, 14);
    }

    // Wins indicator (top-right)
    if (f.wins > 0) {
      ctx.font = "bold 10px Rajdhani";
      ctx.fillStyle = "hsl(50 100% 60%)";
      ctx.textAlign = "center";
      ctx.fillText("⭐".repeat(Math.min(3, f.wins)), 0, -r - 4);
    }
  }

  ctx.restore();
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function drawSpawn(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 20;
  ctx.lineWidth = 3 * (1 - t);
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  ctx.arc(x, y, 20 + t * 60, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawImpact(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 15;
  ctx.lineWidth = 4 * (1 - t);
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  ctx.arc(x, y, 10 + t * 40, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBoostTrail(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.globalAlpha = 0.5 + Math.random() * 0.3;
  ctx.beginPath();
  ctx.arc(x + (Math.random() - 0.5) * 10, y + (Math.random() - 0.5) * 10, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShieldBubble(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  // Inner soft blue glow fill
  const grad = ctx.createRadialGradient(x, y, ARENA_DIMENSIONS.fighterRadius * 0.4, x, y, ARENA_DIMENSIONS.fighterRadius + 12);
  grad.addColorStop(0, "hsl(200 100% 65% / 0.05)");
  grad.addColorStop(0.7, "hsl(200 100% 60% / 0.25)");
  grad.addColorStop(1, "hsl(200 100% 55% / 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, ARENA_DIMENSIONS.fighterRadius + 12, 0, Math.PI * 2);
  ctx.fill();
  // Bright blue ring
  ctx.strokeStyle = "hsl(200 100% 65%)";
  ctx.shadowColor = "hsl(200 100% 65%)";
  ctx.shadowBlur = 28;
  ctx.lineWidth = 3.5;
  ctx.globalAlpha = 0.7 + Math.sin(performance.now() / 100) * 0.25;
  ctx.beginPath();
  ctx.arc(x, y, ARENA_DIMENSIONS.fighterRadius + 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSparkles(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  ctx.fillStyle = "hsl(140 100% 65%)";
  ctx.shadowColor = "hsl(140 100% 65%)";
  ctx.shadowBlur = 12;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 4;
    const rr = 20 + t * 30;
    const dotR = Math.max(0.1, 3 * (1 - t));
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFlagPop(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  ctx.save();
  ctx.strokeStyle = "hsl(50 100% 60%)";
  ctx.shadowColor = "hsl(50 100% 60%)";
  ctx.shadowBlur = 20;
  ctx.lineWidth = 2 * (1 - t);
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  ctx.arc(x, y, 20 + t * 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLightning(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  t: number,
  color: string,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 25;
  ctx.lineWidth = 4 * (1 - t);
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  let x = fromX;
  let y = fromY;
  ctx.moveTo(x, y);
  const segs = 8;
  for (let i = 1; i <= segs; i++) {
    const nx = fromX + (toX - fromX) * (i / segs) + (Math.random() - 0.5) * 30;
    const ny = fromY + (toY - fromY) * (i / segs);
    ctx.lineTo(nx, ny);
  }
  ctx.stroke();
  ctx.restore();
}