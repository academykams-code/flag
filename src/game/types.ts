export type GameMode = "normal" | "lightning" | "chaos";

export type CommandType = "boost" | "shield" | "heal" | "flag";

export interface Fighter {
  id: string;
  username: string;
  avatarUrl: string;
  flag: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  isBot: boolean;
  // Effects
  boostUntil: number;
  shieldUntil: number;
  hitFlashUntil: number;
  // Cooldowns per command
  cooldowns: Partial<Record<CommandType, number>>;
  // Score
  wins: number;
  // Visual
  color: string;
}

export interface ChatMessage {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  ts: number;
}

export interface Toast {
  id: string;
  text: string;
  kind: "join" | "command" | "mode" | "winner";
  createdAt: number;
}

export interface ModeEvent {
  id: string;
  kind: "lightning" | "wind" | "vortex" | "gravity" | "spin" | "burst" | "switch";
  label: string;
  color: string;
  createdAt: number;
}

export interface Champion {
  username: string;
  avatarUrl: string;
  flag: string;
  wonAt: number;
}

export interface LayoutBox {
  // Percentages of the 1080x1920 stage (0-100). Width/height optional for non-resizable items.
  x: number;
  y: number;
  w?: number;
  h?: number;
  scale?: number; // independent visual scale, 0.5-2
}

export type LayoutId =
  | "players"
  | "mode"
  | "leaderboard"
  | "champions"
  | "commands"
  | "toasts"
  | "live"
  | "arena";

export type LayoutMap = Partial<Record<LayoutId, LayoutBox>>;

export type HitSoundId = "classic" | "soft" | "arcade" | "heavy";
export type WinSoundId = "victory" | "fanfare" | "arcade" | "soft";

export interface UserGameSettings {
  commandCooldownSeconds: number;
  spamFilterEnabled: boolean;
  spamDuplicateWindowSeconds: number;
  spamMinMessageIntervalSeconds: number;
  blockedWords: string[];
  blockedCommands: CommandType[];
  hitSound: HitSoundId;
  winSound: WinSoundId;
  hitSoundUrl?: string;
  winSoundUrl?: string;
  ringBounceSoundUrl?: string;
  winnerTtsEnabled?: boolean;
}

export interface Settings {
  audio: boolean;
  arenaSize: number; // 0.7 - 1
  matchSpeed: number; // 0.5 - 2
  layout?: LayoutMap;
  forcedMode: GameMode | "auto";
  chatSource: "manual" | "youtube" | "streamelements" | "twitch";
  ytVideoId: string;
  ytApiKey: string;
  seChannelId: string; // StreamElements channel ID (room)
  seToken: string; // StreamElements JWT or Overlay/API token
  twitchChannel: string; // Twitch channel login (anonymous IRC)
  chatFallback: boolean; // auto-fallback if the active source errors
  botCount: number; // 0 - 20 random country flag bots seeded each round
  wallBounce: number; // 1.0 - 3.0 multiplier on elastic wall reflection
  startingHp: number; // 25 - 400 starting / max HP per fighter
  userGameSettings?: UserGameSettings;
}
