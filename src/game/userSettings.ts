import type { CommandType, HitSoundId, UserGameSettings, WinSoundId } from "./types";

export const COMMANDS: CommandType[] = ["boost", "shield", "heal", "flag"];
export const HIT_SOUNDS: { id: HitSoundId; label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "soft", label: "Soft" },
  { id: "arcade", label: "Arcade" },
  { id: "heavy", label: "Heavy" },
];
export const WIN_SOUNDS: { id: WinSoundId; label: string }[] = [
  { id: "victory", label: "Victory" },
  { id: "fanfare", label: "Fanfare" },
  { id: "arcade", label: "Arcade" },
  { id: "soft", label: "Soft" },
];

export const DEFAULT_USER_GAME_SETTINGS: UserGameSettings = {
  commandCooldownSeconds: 8,
  spamFilterEnabled: true,
  spamDuplicateWindowSeconds: 10,
  spamMinMessageIntervalSeconds: 1.5,
  blockedWords: [],
  blockedCommands: [],
  hitSound: "classic",
  winSound: "victory",
  hitSoundUrl: "",
  winSoundUrl: "",
  ringBounceSoundUrl: "",
  winnerTtsEnabled: true,
};

export function normalizeCommands(values: unknown): CommandType[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => String(v).replace(/^!/, "").trim().toLowerCase())
    .filter((v): v is CommandType => COMMANDS.includes(v as CommandType));
}

export function normalizeWords(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values.map((v) => String(v).trim().toLowerCase()).filter(Boolean).slice(0, 200);
}

export function fromUserGameSettingsRow(row: any | null | undefined): UserGameSettings {
  if (!row) return DEFAULT_USER_GAME_SETTINGS;
  return {
    commandCooldownSeconds: clampInt(row.command_cooldown_seconds, 0, 120, DEFAULT_USER_GAME_SETTINGS.commandCooldownSeconds),
    spamFilterEnabled: row.spam_filter_enabled ?? DEFAULT_USER_GAME_SETTINGS.spamFilterEnabled,
    spamDuplicateWindowSeconds: clampInt(row.spam_duplicate_window_seconds, 0, 120, DEFAULT_USER_GAME_SETTINGS.spamDuplicateWindowSeconds),
    spamMinMessageIntervalSeconds: clampNumber(row.spam_min_message_interval_seconds, 0, 30, DEFAULT_USER_GAME_SETTINGS.spamMinMessageIntervalSeconds),
    blockedWords: normalizeWords(row.blocked_words),
    blockedCommands: normalizeCommands(row.blocked_commands),
    hitSound: HIT_SOUNDS.some((s) => s.id === row.hit_sound) ? row.hit_sound : DEFAULT_USER_GAME_SETTINGS.hitSound,
    winSound: WIN_SOUNDS.some((s) => s.id === row.win_sound) ? row.win_sound : DEFAULT_USER_GAME_SETTINGS.winSound,
    hitSoundUrl: typeof row.hit_sound_url === "string" ? row.hit_sound_url : "",
    winSoundUrl: typeof row.win_sound_url === "string" ? row.win_sound_url : "",
    ringBounceSoundUrl: typeof row.ring_bounce_sound_url === "string" ? row.ring_bounce_sound_url : "",
    winnerTtsEnabled: DEFAULT_USER_GAME_SETTINGS.winnerTtsEnabled,
  };
}

export function toUserGameSettingsRow(settings: UserGameSettings, userId: string) {
  return {
    user_id: userId,
    command_cooldown_seconds: clampInt(settings.commandCooldownSeconds, 0, 120, 8),
    spam_filter_enabled: settings.spamFilterEnabled,
    spam_duplicate_window_seconds: clampInt(settings.spamDuplicateWindowSeconds, 0, 120, 10),
    spam_min_message_interval_seconds: clampNumber(settings.spamMinMessageIntervalSeconds, 0, 30, 1.5),
    blocked_words: normalizeWords(settings.blockedWords),
    blocked_commands: normalizeCommands(settings.blockedCommands),
    hit_sound: settings.hitSound,
    win_sound: settings.winSound,
    hit_sound_url: (settings.hitSoundUrl ?? "").trim() || null,
    win_sound_url: (settings.winSoundUrl ?? "").trim() || null,
    ring_bounce_sound_url: (settings.ringBounceSoundUrl ?? "").trim() || null,
  };
}

export function mergeUserGameSettings(base: UserGameSettings | undefined, patch: Partial<UserGameSettings>): UserGameSettings {
  return {
    ...(base ?? DEFAULT_USER_GAME_SETTINGS),
    ...patch,
    blockedWords: patch.blockedWords ? normalizeWords(patch.blockedWords) : base?.blockedWords ?? [],
    blockedCommands: patch.blockedCommands ? normalizeCommands(patch.blockedCommands) : base?.blockedCommands ?? [],
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
