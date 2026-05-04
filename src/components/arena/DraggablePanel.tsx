import { useEffect, useRef, useState } from "react";
import type { LayoutBox } from "@/game/types";

interface Props {
  id: string;
  box: LayoutBox;
  defaults: LayoutBox;
  editable: boolean;
  resizable?: boolean;
  scalable?: boolean;
  onChange: (box: LayoutBox) => void;
  children: React.ReactNode;
  className?: string;
}

// Stage coordinate space (matches ScaledStage in Overlay.tsx / Index.tsx)
const STAGE_W = 1080;
const STAGE_H = 1920;

/**
 * Wraps HUD elements in an absolutely-positioned, drag/resize/scale-aware box.
 * Coordinates are stored as % of the 1080x1920 stage so they translate to OBS.
 *
 * In edit mode, shows handles. Pointer events are normalized against the stage
 * scale so dragging in the small dashboard preview feels 1:1.
 */
export function DraggablePanel({
  id,
  box,
  defaults,
  editable,
  resizable = false,
  scalable = true,
  onChange,
  children,
  className,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);

  const b = { ...defaults, ...box };

  const findStageScale = () => {
    // Walk up to find a transformed stage parent
    let el: HTMLElement | null = ref.current;
    while (el) {
      const t = el.style.transform;
      const m = t && t.match(/scale\(([\d.]+)\)/);
      if (m) return parseFloat(m[1]);
      el = el.parentElement;
    }
    return 1;
  };

  const startDrag = (e: React.PointerEvent) => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    const scale = findStageScale();
    const startX = e.clientX;
    const startY = e.clientY;
    const startBox = { ...b };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

    const move = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / scale / STAGE_W) * 100;
      const dy = ((ev.clientY - startY) / scale / STAGE_H) * 100;
      onChange({
        ...startBox,
        x: Math.max(0, Math.min(100, (startBox.x ?? 0) + dx)),
        y: Math.max(0, Math.min(100, (startBox.y ?? 0) + dy)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startResize = (e: React.PointerEvent) => {
    if (!editable || !resizable) return;
    e.stopPropagation();
    e.preventDefault();
    const scale = findStageScale();
    const startX = e.clientX;
    const startY = e.clientY;
    const startBox = { ...b };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

    const move = (ev: PointerEvent) => {
      const dw = ((ev.clientX - startX) / scale / STAGE_W) * 100;
      const dh = ((ev.clientY - startY) / scale / STAGE_H) * 100;
      onChange({
        ...startBox,
        w: Math.max(5, Math.min(100, (startBox.w ?? 20) + dw)),
        h: Math.max(5, Math.min(100, (startBox.h ?? 20) + dh)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startScale = (e: React.PointerEvent) => {
    if (!editable || !scalable) return;
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startScale = b.scale ?? 1;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);

    const move = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      const next = Math.max(0.5, Math.min(2.5, startScale + dy * 0.005));
      onChange({ ...b, scale: next });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Wheel scale when hovered in edit mode
  useEffect(() => {
    if (!editable || !scalable) return;
    const el = ref.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      if (!hover) return;
      ev.preventDefault();
      const next = Math.max(0.5, Math.min(2.5, (b.scale ?? 1) + (ev.deltaY < 0 ? 0.05 : -0.05)));
      onChange({ ...b, scale: next });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [editable, scalable, hover, b, onChange]);

  const style: React.CSSProperties = {
    position: "absolute",
    left: `${b.x}%`,
    top: `${b.y}%`,
    width: b.w !== undefined ? `${b.w}%` : undefined,
    height: b.h !== undefined ? `${b.h}%` : undefined,
    transform: `scale(${b.scale ?? 1})`,
    transformOrigin: "top left",
    pointerEvents: editable ? "auto" : "none",
    cursor: editable ? "move" : undefined,
    outline: editable ? (hover ? "2px solid hsl(var(--neon-cyan))" : "1px dashed hsl(var(--neon-cyan) / 0.5)") : undefined,
    outlineOffset: 2,
    borderRadius: 8,
    touchAction: editable ? "none" : undefined,
  };

  return (
    <div
      ref={ref}
      data-layout-id={id}
      className={className}
      style={style}
      onPointerDown={startDrag}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      {children}
      {editable && (
        <>
          {resizable && (
            <div
              onPointerDown={startResize}
              title="Resize"
              style={{
                position: "absolute",
                bottom: -10,
                left: -10,
                width: 20,
                height: 20,
                borderRadius: 4,
                background: "hsl(var(--neon-cyan))",
                cursor: "nesw-resize",
                boxShadow: "0 0 10px hsl(var(--neon-cyan))",
                touchAction: "none",
              }}
            />
          )}
          {scalable && (
            <div
              onPointerDown={startScale}
              title="Drag up/down to scale (or wheel)"
              style={{
                position: "absolute",
                bottom: -10,
                right: -10,
                width: 20,
                height: 20,
                borderRadius: 999,
                background: "hsl(var(--neon-magenta))",
                cursor: "ns-resize",
                boxShadow: "0 0 10px hsl(var(--neon-magenta))",
                touchAction: "none",
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

export const DEFAULT_LAYOUT = {
  players: { x: 1.5, y: 1.5, scale: 1.8 },
  mode: { x: 32, y: 1.5, scale: 1.8 },
  leaderboard: { x: 70, y: 1.5, scale: 1.8 },
  champions: { x: 72, y: 22, scale: 1.6 },
  commands: { x: 1.5, y: 22, scale: 1.6 },
  toasts: { x: 1.5, y: 78, scale: 1.6 },
  live: { x: 1.5, y: 95, scale: 1.4 },
  arena: { x: 0, y: 0, w: 100, h: 100, scale: 1 },
};
