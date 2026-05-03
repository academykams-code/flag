// Country flag helpers — uses local SVGs from /public/flags/{code}.svg

import React from "react";

// ISO 3166-1 alpha-2 country codes. Files expected at /flags/{code}.svg
export const COUNTRY_CODES = [
  "ad","ae","af","ag","al","am","ao","ar","at","au","aw","az","ba","bb","bd","be","bf","bg","bh","bi","bj","bn","bo","br","bs","bt","bw","by","bz","ca","cd","cf","cg","ch","ci","cl","cm","cn","co","cr","cu","cv","cy","cz","de","dj","dk","dm","do","dz","ec","ee","eg","er","es","et","fi","fj","fm","fr","ga","gb","gd","ge","gh","gm","gn","gq","gr","gt","gw","gy","hn","hr","ht","hu","id","ie","il","in","iq","ir","is","it","jm","jo","jp","ke","kg","kh","ki","km","kn","kp","kr","kw","kz","la","lb","lc","li","lk","lr","ls","lt","lu","lv","ly","ma","mc","md","me","mg","mh","mk","ml","mm","mn","mr","mt","mu","mv","mw","mx","my","mz","na","ne","ng","ni","nl","no","np","nr","nz","om","pa","pe","pg","ph","pk","pl","pt","pw","py","qa","ro","rs","ru","rw","sa","sb","sc","sd","se","sg","si","sk","sl","sm","sn","so","sr","ss","st","sv","sy","sz","td","tg","th","tj","tl","tm","tn","to","tr","tt","tv","tw","tz","ua","ug","us","uy","uz","va","vc","ve","vn","vu","ws","ye","za","zm","zw"
];

// Map emoji flag → ISO code (for backward compat with existing chat commands)
export const EMOJI_TO_CODE: Record<string, string> = {
  "🇺🇸":"us","🇬🇧":"gb","🇮🇳":"in","🇧🇷":"br","🇩🇪":"de","🇫🇷":"fr","🇯🇵":"jp","🇰🇷":"kr","🇨🇦":"ca","🇲🇽":"mx",
  "🇪🇸":"es","🇮🇹":"it","🇦🇺":"au","🇳🇱":"nl","🇸🇪":"se","🇳🇴":"no","🇫🇮":"fi","🇩🇰":"dk","🇵🇱":"pl","🇹🇷":"tr",
  "🇦🇷":"ar","🇨🇱":"cl","🇨🇴":"co","🇵🇪":"pe","🇿🇦":"za","🇪🇬":"eg","🇳🇬":"ng","🇰🇪":"ke","🇸🇦":"sa","🇦🇪":"ae",
  "🇨🇳":"cn","🇹🇭":"th","🇻🇳":"vn","🇮🇩":"id","🇵🇭":"ph","🇲🇾":"my","🇸🇬":"sg","🇳🇿":"nz","🇮🇪":"ie","🇵🇹":"pt",
};

const FLAG_EMOJI_REGEX = /(?:\uD83C[\uDDE6-\uDDFF]){2}/u;

// ------------------ PUBLIC HELPERS ------------------

/** Resolve a raw input (emoji or code) to a clean ISO alpha-2 code. */
function resolveCode(code: string): string {
  if (!code) return "us";
  if (EMOJI_TO_CODE[code]) return EMOJI_TO_CODE[code];
  return code.toLowerCase().replace(/^:+|:+$/g, "");
}

/** Remote CDN flag URL (preferred). */
export function flagSrc(code: string): string {
  return `https://flagcdn.com/w80/${resolveCode(code)}.png`;
}

/** Local fallback flag URL when CDN is unreachable. */
export function flagSrcLocal(code: string): string {
  return `/flags/${resolveCode(code)}.svg`;
}

/** Extract an ISO code from text — accepts an emoji flag OR a bare code like "us" / ":us". */
export function extractFlag(text: string): string | null {
  const emoji = text.match(FLAG_EMOJI_REGEX);
  if (emoji && EMOJI_TO_CODE[emoji[0]]) return EMOJI_TO_CODE[emoji[0]];

  const token = text.trim().toLowerCase().replace(/^:+|:+$/g, "");
  if (/^[a-z]{2}$/.test(token) && COUNTRY_CODES.includes(token)) return token;

  return null;
}

const regionNames =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames !== "undefined"
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function getCountryName(code: string): string {
  const cleanCode = code.trim().toUpperCase().replace(/^:+|:+$/g, "");
  if (!/^[A-Z]{2}$/.test(cleanCode)) return code;
  return regionNames?.of(cleanCode) ?? cleanCode;
}

export function randomFlag(): string {
  return COUNTRY_CODES[Math.floor(Math.random() * COUNTRY_CODES.length)];
}

// ------------------ CANVAS IMAGE CACHE (for renderer) ------------------

const flagImgCache = new Map<string, HTMLImageElement>();

export function getFlagImage(code: string): HTMLImageElement | null {
  if (!code) return null;
  const key = code.toLowerCase();
  const cached = flagImgCache.get(key);
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = flagSrc(key);
  img.onerror = () => {
    // Fallback to local SVG if CDN fails
    if (!img.src.startsWith(window.location.origin)) {
      img.src = flagSrcLocal(key);
    }
  };
  flagImgCache.set(key, img);
  return null;
}

// ------------------ REACT COMPONENT (for HUD) ------------------

type FlagImgProps = {
  code: string;
  className?: string;
  size?: number;
  alt?: string;
};

export function FlagImg({ code, className, size = 16, alt }: FlagImgProps) {
  if (!code) return null;
  return React.createElement("img", {
    src: flagSrc(code),
    alt: alt ?? code.toUpperCase(),
    width: size,
    height: size,
    className,
    style: { display: "inline-block", objectFit: "cover", borderRadius: 2 },
    loading: "lazy",
    onError: (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      const local = flagSrcLocal(code);
      if (img.src !== window.location.origin + local && !img.src.endsWith(local)) {
        img.src = local;
      }
    },
  });
}