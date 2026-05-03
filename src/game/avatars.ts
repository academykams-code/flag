// Generate a deterministic colored avatar SVG data URL for usernames without real avatars.
const PALETTES = [
  ["#ff2d95", "#7b2dff"],
  ["#00e5ff", "#2d7bff"],
  ["#39ff14", "#00ffaa"],
  ["#ffd400", "#ff7a00"],
  ["#ff5e7a", "#ff2d95"],
  ["#a855f7", "#ec4899"],
  ["#06b6d4", "#3b82f6"],
  ["#f59e0b", "#ef4444"],
];

function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function generateAvatar(username: string): string {
  const h = hash(username);
  const palette = PALETTES[h % PALETTES.length];
  const initials = username
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 2)
    .toUpperCase() || "??";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette[0]}"/>
        <stop offset="100%" stop-color="${palette[1]}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#g)"/>
    <text x="60" y="78" font-family="Orbitron, sans-serif" font-weight="900" font-size="52" fill="white" text-anchor="middle">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Cache loaded HTMLImageElements by URL.
const imgCache = new Map<string, HTMLImageElement>();

export function getAvatarImage(url: string): HTMLImageElement {
  let img = imgCache.get(url);
  if (img) return img;
  img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  imgCache.set(url, img);
  return img;
}
