// Persistent chat poller manager.
//
// Owns the lifecycle of YouTube / Twitch / StreamElements pollers so they
// keep streaming chat to the overlay across:
//   - route changes (ChatConnectPage unmount)
//   - sign-out (the user logs out, but overlay keeps receiving)
//   - full page refresh (config + active flags are restored from localStorage)
//
// Storage is intentionally NOT keyed by user id. Once a streamer connects a
// chat source, that source stays connected until they explicitly disconnect.

import { startYouTubePoller, stopYouTubePoller } from "@/game/youtube";
import { startStreamElementsPoller, stopStreamElementsPoller } from "@/game/streamelements";
import { startTwitchPoller, stopTwitchPoller } from "@/game/twitch";
import { createOverlayBus, type OverlayBus } from "@/lib/overlayBus";
import { supabase } from "@/integrations/supabase/client";

export type ChatSourceId = "youtube" | "twitch" | "streamelements";
export type ChatStatus = "idle" | "connecting" | "live" | "error" | "stopped";

export interface ChatConfig {
  ytVideoId: string;
  ytApiKey: string;
  seChannelId: string;
  seToken: string;
  twitchChannel: string;
  chatFallback: boolean;
}

export const DEFAULT_CFG: ChatConfig = {
  ytVideoId: "",
  ytApiKey: "",
  seChannelId: "",
  seToken: "",
  twitchChannel: "",
  chatFallback: true,
};

const CFG_KEY = "arena.chat.cfg";
const ACTIVE_KEY = "arena.chat.active";
const TOKEN_KEY = "arena.chat.overlayToken";
const BUS_KEY_PREFIX = "flagsbattle.chat.";

type ActiveMap = Record<ChatSourceId, boolean>;
type StatusMap = Record<ChatSourceId, ChatStatus>;
type ErrorMap = Record<ChatSourceId, string>;

const status: StatusMap = { youtube: "idle", twitch: "idle", streamelements: "idle" };
const errors: ErrorMap = { youtube: "", twitch: "", streamelements: "" };
const listeners = new Set<() => void>();

let overlayToken: string | null = null;
let bus: OverlayBus | null = null;
let channel: BroadcastChannel | null = null;
let bootstrapped = false;

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { }
}

export function loadConfig(): ChatConfig {
  const raw = safeGet(CFG_KEY);
  if (!raw) return { ...DEFAULT_CFG };
  try { return { ...DEFAULT_CFG, ...JSON.parse(raw) }; } catch { return { ...DEFAULT_CFG }; }
}

export function saveConfig(cfg: ChatConfig) {
  safeSet(CFG_KEY, JSON.stringify(cfg));
}

function loadActive(): ActiveMap {
  const raw = safeGet(ACTIVE_KEY);
  const base: ActiveMap = { youtube: false, twitch: false, streamelements: false };
  if (!raw) return base;
  try { return { ...base, ...JSON.parse(raw) }; } catch { return base; }
}

function saveActive(map: ActiveMap) {
  safeSet(ACTIVE_KEY, JSON.stringify(map));
}

function setActive(source: ChatSourceId, value: boolean) {
  const map = loadActive();
  map[source] = value;
  saveActive(map);
}

export function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

function notify() { listeners.forEach((l) => l()); }

export function getStatus(source: ChatSourceId): ChatStatus { return status[source]; }
export function getError(source: ChatSourceId): string { return errors[source]; }

function setStatus(source: ChatSourceId, s: ChatStatus) {
  status[source] = s;
  notify();
}
function setError(source: ChatSourceId, e: string) {
  errors[source] = e;
  notify();
}

// ---- Overlay bridge ----

function ensureChannel() {
  if (channel) return;
  // Use a stable bus key tied to the overlay token (or "_local" before token
  // is known) so the BroadcastChannel name doesn't depend on user id.
  const key = overlayToken || "_local";
  try { channel = new BroadcastChannel(`${BUS_KEY_PREFIX}${key}`); } catch { }
}

function ensureBus() {
  if (bus || !overlayToken) return;
  try { bus = createOverlayBus(overlayToken); } catch { }
}

export function setOverlayToken(token: string | null | undefined) {
  const next = token || null;
  if (next === overlayToken) {
    if (next && !bus) ensureBus();
    return;
  }
  // Token changed — tear down old bridges and rebuild.
  if (bus) { try { bus.close(); } catch { } bus = null; }
  if (channel) { try { channel.close(); } catch { } channel = null; }
  overlayToken = next;
  if (next) safeSet(TOKEN_KEY, next);
  ensureChannel();
  ensureBus();
}

function post(username: string, text: string, avatarUrl?: string) {
  ensureChannel();
  ensureBus();
  const payload: { username: string; text: string; avatarUrl?: string } = { username, text };
  if (avatarUrl) payload.avatarUrl = avatarUrl;
  try { channel?.postMessage(payload); } catch { }
  bus?.send("chat", payload);
}

// ---- Per-source connect / disconnect ----

export function connectYouTube(cfg: ChatConfig) {
  saveConfig(cfg);
  if (!cfg.ytVideoId || !cfg.ytApiKey) {
    setError("youtube", "Enter both video ID and API key");
    setStatus("youtube", "error");
    return;
  }
  setError("youtube", "");
  setActive("youtube", true);
  startYouTubePoller({
    videoId: cfg.ytVideoId,
    apiKey: cfg.ytApiKey,
    onMessage: (m) => post(m.username, m.text, m.avatarUrl),
    onError: (err) => { setError("youtube", err); },
    onStatus: (s) => setStatus("youtube", s),
  });
}

export function connectStreamElements(cfg: ChatConfig) {
  saveConfig(cfg);
  if (!cfg.seChannelId || !cfg.seToken) {
    setError("streamelements", "Enter channel ID and JWT token");
    setStatus("streamelements", "error");
    return;
  }
  setError("streamelements", "");
  setActive("streamelements", true);
  startStreamElementsPoller({
    channelId: cfg.seChannelId,
    token: cfg.seToken,
    tokenType: "jwt",
    onMessage: (m) => post(m.username, m.text, m.avatarUrl),
    onError: (err) => { setError("streamelements", err); },
    onStatus: (s) => setStatus("streamelements", s),
  });
}

export function connectTwitch(cfg: ChatConfig) {
  saveConfig(cfg);
  if (!cfg.twitchChannel) {
    setError("twitch", "Enter a Twitch channel name");
    setStatus("twitch", "error");
    return;
  }
  setError("twitch", "");
  setActive("twitch", true);
  startTwitchPoller({
    channel: cfg.twitchChannel,
    onMessage: (m) => post(m.username, m.text, (m as any).avatarUrl),
    onError: (err) => { setError("twitch", err); },
    onStatus: (s) => setStatus("twitch", s),
  });
}

export function disconnect(source: ChatSourceId) {
  setActive(source, false);
  if (source === "youtube") stopYouTubePoller();
  if (source === "twitch") stopTwitchPoller();
  if (source === "streamelements") stopStreamElementsPoller();
  setStatus(source, "stopped");
  setError(source, "");
}

// ---- Bootstrap on app load ----

export function bootstrapFromStorage() {
  if (bootstrapped) return;
  bootstrapped = true;
  // Restore overlay token (if known from a previous session) so chat keeps
  // bridging to the overlay even if the user is signed out.
  const cachedToken = safeGet(TOKEN_KEY);
  if (cachedToken) setOverlayToken(cachedToken);

  const cfg = loadConfig();
  const active = loadActive();
  if (active.youtube) connectYouTube(cfg);
  if (active.twitch) connectTwitch(cfg);
  if (active.streamelements) connectStreamElements(cfg);
}
