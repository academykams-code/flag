// Theme definitions — each theme overrides CSS variables on :root via data-theme attribute

export type ThemeId = "neon" | "synthwave" | "matrix" | "inferno" | "ocean" | "monochrome";

export interface ThemeDef {
  id: ThemeId;
  name: string;
  description: string;
  swatch: [string, string, string]; // 3 HSL preview colors
}

export const THEMES: ThemeDef[] = [
  { id: "neon",       name: "Neon Arcade",  description: "Magenta + cyan",   swatch: ["315 100% 60%", "190 100% 55%", "280 100% 65%"] },
  { id: "synthwave",  name: "Synthwave",    description: "Sunset purples",   swatch: ["330 100% 65%", "260 90% 65%", "30 100% 60%"] },
  { id: "matrix",     name: "Matrix",       description: "Green terminal",   swatch: ["140 100% 50%", "120 80% 40%", "90 100% 55%"] },
  { id: "inferno",    name: "Inferno",      description: "Fire & ember",     swatch: ["10 100% 55%", "40 100% 55%", "0 90% 50%"] },
  { id: "ocean",      name: "Deep Ocean",   description: "Blue abyss",       swatch: ["200 100% 55%", "180 90% 50%", "220 100% 65%"] },
  { id: "monochrome", name: "Monochrome",   description: "Stark white",      swatch: ["0 0% 95%", "0 0% 70%", "0 0% 45%"] },
];

const THEME_KEY = "arena.theme";

export function applyTheme(id: ThemeId) {
  document.documentElement.setAttribute("data-theme", id);
  try { localStorage.setItem(THEME_KEY, id); } catch {}
}

export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_KEY) as ThemeId | null;
    if (saved && THEMES.some((t) => t.id === saved)) return saved;
  } catch {}
  return "neon";
}
