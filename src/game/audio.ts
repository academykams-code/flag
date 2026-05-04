// Tiny synth audio engine — Web Audio API, no assets.
let ctx: AudioContext | null = null;
let muted = false;
let hitSound: "classic" | "soft" | "arcade" | "heavy" = "classic";
let winSound: "victory" | "fanfare" | "arcade" | "soft" = "victory";
let hitBuffer: AudioBuffer | null = null;
let hitLoading = false;
const DEFAULT_HIT_URL = "/sounds/hit.mp3";
let hitUrl: string = DEFAULT_HIT_URL;

let winBuffer: AudioBuffer | null = null;
let winLoading = false;
let winUrl: string = "";

let ringBuffer: AudioBuffer | null = null;
let ringLoading = false;
let ringUrl: string = "";

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch {
      return null;
    }
  }
  return ctx;
}

async function loadHitBuffer() {
  if (hitBuffer || hitLoading) return;
  const c = getCtx();
  if (!c) return;
  hitLoading = true;
  const url = hitUrl || DEFAULT_HIT_URL;
  try {
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    hitBuffer = await c.decodeAudioData(arr);
  } catch {
    hitBuffer = null;
  } finally {
    hitLoading = false;
  }
}

async function loadWinBuffer() {
  if (winBuffer || winLoading || !winUrl) return;
  const c = getCtx();
  if (!c) return;
  winLoading = true;
  try {
    const res = await fetch(winUrl);
    const arr = await res.arrayBuffer();
    winBuffer = await c.decodeAudioData(arr);
  } catch {
    winBuffer = null;
  } finally {
    winLoading = false;
  }
}

async function loadRingBuffer() {
  if (ringBuffer || ringLoading || !ringUrl) return;
  const c = getCtx();
  if (!c) return;
  ringLoading = true;
  try {
    const res = await fetch(ringUrl);
    const arr = await res.arrayBuffer();
    ringBuffer = await c.decodeAudioData(arr);
  } catch {
    ringBuffer = null;
  } finally {
    ringLoading = false;
  }
}

function playRingSample(volume = 1): boolean {
  if (muted) return false;
  const c = getCtx();
  if (!c) return false;
  if (!ringUrl) return false;
  if (!ringBuffer) {
    loadRingBuffer();
    return false;
  }
  const src = c.createBufferSource();
  src.buffer = ringBuffer;
  src.playbackRate.value = 0.9 + Math.random() * 0.25;
  const g = c.createGain();
  g.gain.value = Math.min(1, Math.max(0, volume)) * 0.7;
  src.connect(g);
  g.connect(c.destination);
  src.start();
  return true;
}

function playHitSample(volume = 1) {
  if (muted) return;
  const c = getCtx();
  if (!c) return;
  if (!hitBuffer) {
    loadHitBuffer();
    return;
  }
  const src = c.createBufferSource();
  src.buffer = hitBuffer;
  // Tiny pitch variation so repeated hits feel natural
  src.playbackRate.value = 0.9 + Math.random() * 0.25;
  const g = c.createGain();
  g.gain.value = Math.min(1, Math.max(0, volume)) * 0.7;
  src.connect(g);
  g.connect(c.destination);
  src.start();
}

function playWinSample(volume = 1): boolean {
  if (muted) return false;
  const c = getCtx();
  if (!c) return false;
  if (!winUrl) return false;
  if (!winBuffer) {
    loadWinBuffer();
    return false;
  }
  const src = c.createBufferSource();
  src.buffer = winBuffer;
  const g = c.createGain();
  g.gain.value = Math.min(1, Math.max(0, volume)) * 0.8;
  src.connect(g);
  g.connect(c.destination);
  src.start();
  return true;
}

export function setMuted(m: boolean) {
  muted = m;
  if (!m) loadHitBuffer();
}

export function setSoundPreset(kind: "hit" | "win", value: string) {
  if (kind === "hit" && ["classic", "soft", "arcade", "heavy"].includes(value)) hitSound = value as typeof hitSound;
  if (kind === "win" && ["victory", "fanfare", "arcade", "soft"].includes(value)) winSound = value as typeof winSound;
}

export function setSoundUrl(kind: "hit" | "win" | "ring", url: string) {
  const trimmed = (url || "").trim();
  if (kind === "hit") {
    const next = trimmed || DEFAULT_HIT_URL;
    if (next !== hitUrl) {
      hitUrl = next;
      hitBuffer = null;
      if (!muted) loadHitBuffer();
    }
  } else if (kind === "win") {
    if (trimmed !== winUrl) {
      winUrl = trimmed;
      winBuffer = null;
      if (!muted && winUrl) loadWinBuffer();
    }
  } else {
    if (trimmed !== ringUrl) {
      ringUrl = trimmed;
      ringBuffer = null;
      if (!muted && ringUrl) loadRingBuffer();
    }
  }
}

export function speakWinner(username: string) {
  if (muted) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const utter = new SpeechSynthesisUtterance(`Winner is ${username}`);
    utter.rate = 1;
    utter.pitch = 1.1;
    utter.volume = 1;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore
  }
}

// Per-channel rate limiter to prevent audio stacking during rapid impacts.
// Allows quick successive plays but caps how many fire within a short window,
// and enforces a tiny cooldown so two events in the same frame don't double up.
const playHistory: Record<string, number[]> = {};
const lastPlay: Record<string, number> = {};
const LIMITER_WINDOW_MS = 120;
const LIMITER_MAX_IN_WINDOW = 3;
const LIMITER_MIN_GAP_MS = 18;
function canPlay(channel: string, intensity = 1): boolean {
  const now = (typeof performance !== "undefined" ? performance.now() : Date.now());
  const last = lastPlay[channel] ?? 0;
  // Strong impacts can bypass the min-gap to stay responsive.
  const minGap = intensity > 1.2 ? LIMITER_MIN_GAP_MS * 0.5 : LIMITER_MIN_GAP_MS;
  if (now - last < minGap) return false;
  const hist = (playHistory[channel] ||= []);
  while (hist.length && now - hist[0] > LIMITER_WINDOW_MS) hist.shift();
  if (hist.length >= LIMITER_MAX_IN_WINDOW) return false;
  hist.push(now);
  lastPlay[channel] = now;
  return true;
}

function blip(freq: number, duration = 0.08, type: OscillatorType = "square", gain = 0.05) {
  if (muted) return;
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, c.currentTime);
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
  osc.connect(g);
  g.connect(c.destination);
  osc.start();
  osc.stop(c.currentTime + duration);
}

export const sfx = {
  join() {
    blip(660, 0.06, "triangle", 0.04);
    setTimeout(() => blip(880, 0.08, "triangle", 0.04), 50);
  },
  hit() {
    if (hitSound === "soft") blip(260, 0.05, "sine", 0.025);
    else if (hitSound === "arcade") {
      blip(520, 0.04, "square", 0.035);
      setTimeout(() => blip(320, 0.04, "square", 0.03), 35);
    } else if (hitSound === "heavy") {
      blip(120, 0.1, "sawtooth", 0.065);
      playHitSample(0.8);
    } else playHitSample(1);
  },
  wallHit(intensity = 1) {
    if (playRingSample(Math.min(1, 0.5 + intensity * 0.5))) return;
    // Fallback synth bounce when no custom ring URL is set
    blip(190 + intensity * 120, 0.06, "sine", 0.025 + intensity * 0.025);
  },
  boost() {
    blip(440, 0.05, "square", 0.04);
    setTimeout(() => blip(660, 0.05, "square", 0.04), 40);
    setTimeout(() => blip(880, 0.08, "square", 0.04), 80);
  },
  shield() {
    blip(520, 0.12, "sine", 0.05);
  },
  heal() {
    blip(740, 0.06, "sine", 0.04);
    setTimeout(() => blip(990, 0.1, "sine", 0.04), 50);
  },
  attack() {
    blip(220, 0.04, "sawtooth", 0.05);
    setTimeout(() => blip(140, 0.08, "sawtooth", 0.05), 30);
  },
  lightning() {
    if (muted) return;
    const c = getCtx();
    if (!c) return;
    const noise = c.createBufferSource();
    const buf = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    noise.buffer = buf;
    const g = c.createGain();
    g.gain.setValueAtTime(0.08, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.3);
    noise.connect(g);
    g.connect(c.destination);
    noise.start();
  },
  eliminate() {
    blip(330, 0.1, "sawtooth", 0.05);
    setTimeout(() => blip(165, 0.2, "sawtooth", 0.05), 80);
  },
  victory() {
    if (playWinSample(1)) return;
    const notes =
      winSound === "fanfare" ? [392, 523, 659, 784, 1047] :
      winSound === "arcade" ? [660, 880, 660, 1047] :
      winSound === "soft" ? [392, 494, 587] :
      [523, 659, 784, 1047];
    const type: OscillatorType = winSound === "arcade" ? "square" : "triangle";
    const gain = winSound === "soft" ? 0.035 : 0.05;
    notes.forEach((n, i) => setTimeout(() => blip(n, 0.15, type, gain), i * 90));
  },
  champion() {
    if (playWinSample(1)) return;
    const notes = [523, 659, 784, 1047, 1319, 1568];
    notes.forEach((n, i) => setTimeout(() => blip(n, 0.18, "triangle", 0.06), i * 110));
  },
  modeRoulette() {
    for (let i = 0; i < 6; i++) setTimeout(() => blip(400 + i * 80, 0.05, "square", 0.03), i * 80);
  },
  /**
   * Bounce off a static surface (wall/floor). Sine wave with a quick pitch
   * ramp-down for a "rubbery boing" feel. Pass impact intensity 0..1+.
   */
  bounce(intensity = 1) {
    if (muted) return;
    const c = getCtx();
    if (!c) return;
    if (!canPlay("bounce", intensity)) return;
    const i = Math.max(0.1, Math.min(2, intensity));
    const osc = c.createOscillator();
    const g = c.createGain();
    const baseFreq = 150 + i * 50;
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq * 1.5, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, c.currentTime + 0.1);
    g.gain.setValueAtTime(0.06 * i, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.15);
    osc.connect(g);
    g.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.15);
  },
  /**
   * Two active objects colliding. Low square "thud" body plus a sharp
   * high-frequency click for the point of impact.
   */
  collide(intensity = 1) {
    if (muted) return;
    const c = getCtx();
    if (!c) return;
    if (!canPlay("collide", intensity)) return;
    const i = Math.max(0.1, Math.min(2, intensity));
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(100 + i * 20, c.currentTime);
    g.gain.setValueAtTime(0.04 * i, c.currentTime);
    g.gain.linearRampToValueAtTime(0, c.currentTime + 0.08);
    osc.connect(g);
    g.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.08);
    blip(1200 * i, 0.02, "sine", 0.03);
  },
};
