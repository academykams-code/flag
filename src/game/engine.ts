import Matter from "matter-js";
import type { CommandType, Fighter, GameMode, ModeEvent, Settings, Toast, Champion } from "./types";
import { extractFlag, randomFlag, COUNTRY_CODES, getCountryName } from "./flags";
import { generateAvatar, getAvatarImage } from "./avatars";
import { setSoundPreset, setSoundUrl, sfx, speakWinner } from "./audio";
import { DEFAULT_USER_GAME_SETTINGS, normalizeCommands, normalizeWords } from "./userSettings";

const FIGHTER_RADIUS = 26;
const HP_MAX_DEFAULT = 100;
const ARENA_W = 540; // logical 9:16
const ARENA_H = 960;
const ARENA_MAX = 40; // max fighters with bodies inside the arena at once
const FIXED_PHYSICS_STEP = 1000 / 60;
const MAX_PHYSICS_STEPS = 4;
const COLLISION_COOLDOWN_MS = 140;

const MODE_COLORS: Record<GameMode, string> = {
  normal: "hsl(var(--neon-magenta))",
  lightning: "hsl(var(--neon-yellow))",
  chaos: "hsl(var(--neon-purple))",
};

export type EngineEvent =
  | { type: "join"; fighter: Fighter }
  | { type: "command"; fighter: Fighter; cmd: CommandType }
  | { type: "modeChange"; mode: GameMode }
  | { type: "matchStart"; mode: GameMode }
  | { type: "matchEnd"; winner: Fighter | null }
  | { type: "champion"; fighter: Fighter }
  | { type: "fightersChanged" }
  | { type: "stateChanged" };

export type EngineState =
  | "idle"
  | "countdown"
  | "active"
  | "spotlight"
  | "roulette"
  | "paused";

interface VisualEffect {
  kind: "impact" | "lightning" | "spawn" | "sparkle" | "boost" | "shield" | "flagPop";
  x: number;
  y: number;
  fighterId?: string;
  startedAt: number;
  duration: number;
  color?: string;
  // For lightning bolts
  toX?: number;
  toY?: number;
}


export class GameEngine {
  private engine: Matter.Engine;
  private world: Matter.World;
  private fighters = new Map<string, Fighter>();
  private bodies = new Map<string, Matter.Body>();
  // Fighters waiting to enter the arena (arena cap = ARENA_MAX).
  // They have no physics body until promoted in.
  private queue: Fighter[] = [];
  private listeners = new Set<(e: EngineEvent) => void>();
  private effects: VisualEffect[] = [];
  private toasts: Toast[] = [];
  private champions: Champion[] = [];
  private lastDamageBy = new Map<string, string>();
  private state: EngineState = "idle";
  private mode: GameMode = "normal";
  private settings: Settings;
  private rafId: number | null = null;
  private lastTick = 0;
  private physicsAccumulator = 0;
  private matchStartedAt = 0;
  private screenShakeUntil = 0;
  private flashUntil = 0;
  // Mode specific
  private ringAngle = 0;
  private ringRadius = 280;
  private chaosRadius = 280;
  private gravityFlipUntil = 0;
  private windX = 0;
  private nextChaosEventAt = 0;
  private nextLightningAt = 0;
  // Spotlight / roulette timers
  private stateUntil = 0;
  private spotlightWinner: Fighter | null = null;
  private rouletteFinalMode: GameMode = "normal";
  // Mid-match mode switching
  private nextModeSwitchAt = 0;
  private modeEvents: ModeEvent[] = [];
  private readonly MODE_SWITCH_INTERVAL = 120_000;
  // Anti-freeze tracking (per fighter id -> ms since last "moving")
  private lowVelSince = new Map<string, number>();
  private botNextImpulseAt = new Map<string, number>();
  private botNextCommandAt = new Map<string, number>();
  private collisionCooldowns = new Map<string, number>();
  private recentLightningTargets: string[] = [];
  private recentChatByUser = new Map<string, { text: string; ts: number }>();
  // Scratch arrays reused each frame to avoid GC pressure
  private aliveScratch: Fighter[] = [];
  // Page visibility — pause loop entirely when tab is hidden
  private hidden = false;
  private onVisibilityChange = () => {
    this.hidden = typeof document !== "undefined" && document.hidden;
    if (!this.hidden) {
      // Reset timing so we don't simulate a giant dt after returning
      this.lastTick = performance.now();
      this.physicsAccumulator = 0;
    }
  };

  constructor(settings: Settings) {
    this.settings = settings;
    this.engine = Matter.Engine.create();
    this.engine.gravity.x = 0;
    this.engine.gravity.y = 0;
    this.world = this.engine.world;
    this.applyAudioSettings();
    this.seedBots();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibilityChange);
      this.hidden = document.hidden;
    }
  }

  // ---- Public API ----
  on(fn: (e: EngineEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getFighters(): Fighter[] {
    return Array.from(this.fighters.values());
  }

  /**
   * Iterate fighters without allocating an array. Use this in hot paths
   * (renderer / per-frame work) instead of getFighters().
   */
  forEachFighter(fn: (f: Fighter) => void) {
    this.fighters.forEach(fn);
  }

  private getAliveFighters(): Fighter[] {
    // Reuse a single scratch array to avoid per-frame allocations
    const out = this.aliveScratch;
    out.length = 0;
    this.fighters.forEach((f) => {
      if (f.alive) out.push(f);
    });
    return out;
  }

  getQueueCount(): number {
    return this.queue.length;
  }

  getArenaCount(): number {
    return this.bodies.size;
  }

  getEffects(): VisualEffect[] {
    return this.effects;
  }

  getToasts(): Toast[] {
    return this.toasts;
  }

  getChampions(): Champion[] {
    return this.champions;
  }

  getState(): EngineState {
    return this.state;
  }

  getMode(): GameMode {
    return this.mode;
  }

  getRouletteFinalMode(): GameMode {
    return this.rouletteFinalMode;
  }

  getNextModeSwitchAt(): number {
    return this.nextModeSwitchAt;
  }

  getModeEvents(): ModeEvent[] {
    return this.modeEvents;
  }

  forceModeShift() {
    if (this.state !== "active") return;
    const others = (["normal", "lightning", "chaos"] as GameMode[]).filter((m) => m !== this.mode);
    const next = others[Math.floor(Math.random() * others.length)];
    this.switchMode(next);
    this.nextModeSwitchAt = performance.now() + this.MODE_SWITCH_INTERVAL;
  }

  getStageInfo() {
    return {
      width: ARENA_W,
      height: ARENA_H,
      ringAngle: this.ringAngle,
      ringRadius: this.ringRadius,
      chaosRadius: this.chaosRadius,
      shake: this.screenShakeUntil > performance.now(),
      flash: Math.max(0, (this.flashUntil - performance.now()) / 200),
      mode: this.mode,
      state: this.state,
      stateUntil: this.stateUntil,
      spotlightWinner: this.spotlightWinner,
    };
  }

  getBodyPosition(id: string): { x: number; y: number; angle: number } | null {
    const b = this.bodies.get(id);
    if (!b) return null;
    return { x: b.position.x, y: b.position.y, angle: b.angle };
  }

  updateSettings(s: Settings) {
    const prevForced = this.settings.forcedMode;
    this.settings = s;
    this.applyAudioSettings();
    // If the streamer manually picked a mode mid-match, apply it immediately
    // so the arena doesn't appear "stuck" in the previous mode.
    if (
      s.forcedMode !== "auto" &&
      s.forcedMode !== prevForced &&
      this.state === "active" &&
      s.forcedMode !== this.mode
    ) {
      this.switchMode(s.forcedMode);
    }
    // When switching back to auto mid-match, re-arm the rotation timer.
    if (s.forcedMode === "auto" && prevForced !== "auto" && this.state === "active") {
      this.nextModeSwitchAt = performance.now() + this.MODE_SWITCH_INTERVAL;
    }
  }

  start() {
    if (this.rafId) return;
    this.lastTick = performance.now();
    this.startCountdown();
    this.loop();
  }

  pause() {
    if (this.state !== "paused") {
      this.state = "paused";
      this.emit({ type: "stateChanged" });
    } else {
      this.state = "active";
      this.emit({ type: "stateChanged" });
    }
  }

  skipMatch() {
    this.endMatch(this.pickRandomAlive());
  }

  resetSession() {
    this.fighters.clear();
    this.bodies.forEach((b) => Matter.World.remove(this.world, b));
    this.bodies.clear();
    this.queue = [];
    this.champions = [];
    this.effects = [];
    this.toasts = [];
    this.lastDamageBy.clear();
    this.recentChatByUser.clear();
    this.seedBots();
    this.startCountdown();
    this.emit({ type: "fightersChanged" });
  }

  resetChampions() {
    this.champions = [];
    this.fighters.forEach((f) => (f.wins = 0));
    this.emit({ type: "fightersChanged" });
  }

  kickFighter(id: string) {
    const f = this.fighters.get(id);
    if (!f) return;
    this.removeFighterBody(id);
    this.fighters.delete(id);
    // Also drop from queue if they were waiting
    this.queue = this.queue.filter((q) => q.id !== id);
    this.emit({ type: "fightersChanged" });
    this.promoteFromQueue();
  }

  // Handle a chat message: join + command parsing happens here
  handleChat(username: string, avatarUrl: string | null, text: string) {
    const filtered = this.filterChat(username, text);
    if (!filtered.allowed) {
      if (filtered.reason) this.pushToast(filtered.reason, "command");
      return;
    }
    const id = `u:${username.toLowerCase()}`;
    let fighter = this.fighters.get(id);
    const isJoin = !fighter;
    if (!fighter) {
      fighter = this.createFighter(id, username, avatarUrl ?? generateAvatar(username), randomFlag(), false);
      this.fighters.set(id, fighter);
      if (this.bodies.size < ARENA_MAX) {
        this.spawnBody(fighter);
        this.pushToast(`🎉 ${username} joined!`, "join");
        sfx.join();
      } else {
        this.queue.push(fighter);
        this.pushToast(`⏳ ${username} queued (#${this.queue.length})`, "join");
      }
      this.emit({ type: "join", fighter });
      this.emit({ type: "fightersChanged" });
    }

    // Parse command
    const trimmed = text.trim();
    if (!trimmed.startsWith("!")) return;
    const lower = trimmed.toLowerCase();
    let cmd: CommandType | null = null;
    let arg: string | undefined;
    if (lower.startsWith("!boost")) cmd = "boost";
    else if (lower.startsWith("!shield")) cmd = "shield";
    else if (lower.startsWith("!heal")) cmd = "heal";
    else if (lower.startsWith("!flag")) {
      cmd = "flag";
      arg = trimmed.slice(5).trim();
    }
    if (!cmd) return;
    this.applyCommand(fighter, cmd, arg, isJoin);
  }

  // ---- Internal ----
  private getUserGameSettings() {
    return this.settings.userGameSettings ?? DEFAULT_USER_GAME_SETTINGS;
  }

  private applyAudioSettings() {
    const userSettings = this.getUserGameSettings();
    setSoundPreset("hit", userSettings.hitSound);
    setSoundPreset("win", userSettings.winSound);
    setSoundUrl("hit", userSettings.hitSoundUrl ?? "");
    setSoundUrl("win", userSettings.winSoundUrl ?? "");
    setSoundUrl("ring", userSettings.ringBounceSoundUrl ?? "");
  }

  private filterChat(username: string, text: string): { allowed: boolean; reason?: string } {
    const cfg = this.getUserGameSettings();
    if (!cfg.spamFilterEnabled) return { allowed: true };
    const now = performance.now();
    const userKey = username.trim().toLowerCase();
    const normalizedText = text.trim().toLowerCase();
    const commandName = normalizedText.startsWith("!") ? normalizedText.slice(1).split(/\s+/)[0] : "";
    if (commandName && normalizeCommands(cfg.blockedCommands).includes(commandName as CommandType)) {
      return { allowed: false, reason: `Blocked command: !${commandName}` };
    }
    const blockedWord = normalizeWords(cfg.blockedWords).find((word) => normalizedText.includes(word));
    if (blockedWord) return { allowed: false, reason: `Blocked message from ${username}` };
    const last = this.recentChatByUser.get(userKey);
    if (last) {
      const elapsed = (now - last.ts) / 1000;
      if (cfg.spamMinMessageIntervalSeconds > 0 && elapsed < cfg.spamMinMessageIntervalSeconds) {
        return { allowed: false };
      }
      if (
        cfg.spamDuplicateWindowSeconds > 0 &&
        normalizedText === last.text &&
        elapsed < cfg.spamDuplicateWindowSeconds
      ) {
        return { allowed: false };
      }
    }
    this.recentChatByUser.set(userKey, { text: normalizedText, ts: now });
    return { allowed: true };
  }

  private emit(e: EngineEvent) {
    this.listeners.forEach((l) => l(e));
  }

  private pushToast(text: string, kind: Toast["kind"]) {
    const t: Toast = { id: `t${Math.random()}`, text, kind, createdAt: performance.now() };
    this.toasts.push(t);
    if (this.toasts.length > 6) this.toasts.shift();
  }

  private pushModeEvent(kind: ModeEvent["kind"], label: string, color: string) {
    this.modeEvents.push({
      id: `me${Math.random()}`,
      kind,
      label,
      color,
      createdAt: performance.now(),
    });
    if (this.modeEvents.length > 8) this.modeEvents.shift();
  }

  private seedBots() {
    const requested = Math.max(0, Math.min(500, this.settings.botCount ?? 8));
    // Exclude flags already used by existing fighters (e.g. chat viewers)
    // so each match has at most one fighter per flag.
    const usedFlags = new Set<string>();
    for (const f of this.fighters.values()) usedFlags.add(f.flag);
    // Build pool from all available country flags, shuffled
    const pool = COUNTRY_CODES
      .filter((code) => !usedFlags.has(code))
      .sort(() => Math.random() - 0.5);
    const count = Math.min(requested, pool.length);
    for (let i = 0; i < count; i++) {
      const flag = pool[i];
      const name = getCountryName(flag);
      usedFlags.add(flag);
      const id = `bot:${flag}:${i}`;
      const f = this.createFighter(id, name, generateAvatar(name + i), flag, true);
      this.fighters.set(id, f);
    }
  }

  // Reseed bots between rounds: removes old bots, adds fresh ones based on current settings.
  private reseedBots() {
    const botIds = Array.from(this.fighters.values()).filter((f) => f.isBot).map((f) => f.id);
    botIds.forEach((id) => {
      this.removeFighterBody(id);
      this.fighters.delete(id);
    });
    // Also drop any bots currently sitting in the queue
    this.queue = this.queue.filter((f) => !f.isBot);
    this.seedBots();
  }

  private createFighter(id: string, username: string, avatarUrl: string, flag: string, isBot: boolean): Fighter {
    const colors = [
      "hsl(315 100% 60%)",
      "hsl(190 100% 55%)",
      "hsl(280 100% 65%)",
      "hsl(140 100% 55%)",
      "hsl(50 100% 60%)",
    ];
    const hpMax = Math.max(25, Math.min(400, this.settings.startingHp ?? HP_MAX_DEFAULT));
    return {
      id,
      username,
      avatarUrl,
      flag,
      hp: hpMax,
      maxHp: hpMax,
      alive: true,
      isBot,
      boostUntil: 0,
      shieldUntil: 0,
      hitFlashUntil: 0,
      cooldowns: {},
      wins: 0,
      color: colors[Math.abs(hashStr(id)) % colors.length],
    };
  }

  private spawnBody(f: Fighter) {
    if (this.bodies.has(f.id)) return;
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    // Spawn within ring
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * 120;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    const body = Matter.Bodies.circle(x, y, FIGHTER_RADIUS, {
      restitution: 1.05,
      friction: 0.005,
      frictionAir: 0.008,
      density: 0.002,
      label: f.id,
    });
    Matter.Body.setVelocity(body, {
      x: (Math.random() - 0.5) * 4,
      y: (Math.random() - 0.5) * 4,
    });
    Matter.World.add(this.world, body);
    this.bodies.set(f.id, body);
    // Preload avatar
    getAvatarImage(f.avatarUrl);
    this.effects.push({
      kind: "spawn",
      x,
      y,
      fighterId: f.id,
      startedAt: performance.now(),
      duration: 600,
      color: f.color,
    });
  }

  private removeFighterBody(id: string) {
    const b = this.bodies.get(id);
    if (b) {
      Matter.World.remove(this.world, b);
      this.bodies.delete(id);
    }
  }

  private applyCommand(f: Fighter, cmd: CommandType, arg: string | undefined, _isJoin: boolean) {
    const now = performance.now();
    const last = f.cooldowns[cmd] ?? 0;
    const cooldownMs = Math.max(0, Math.min(120, this.getUserGameSettings().commandCooldownSeconds)) * 1000;
    if (now - last < cooldownMs) return;
    f.cooldowns[cmd] = now;

    const body = this.bodies.get(f.id);

    switch (cmd) {
      case "boost":
        f.boostUntil = now + 5000;
        sfx.boost();
        if (body) {
          this.effects.push({ kind: "boost", x: body.position.x, y: body.position.y, fighterId: f.id, startedAt: now, duration: 5000, color: "hsl(190 100% 55%)" });
        }
        break;
      case "shield":
        f.shieldUntil = now + 4000;
        sfx.shield();
        if (body) {
          this.effects.push({ kind: "shield", x: body.position.x, y: body.position.y, fighterId: f.id, startedAt: now, duration: 4000, color: "hsl(315 100% 60%)" });
        }
        break;
      case "heal":
        f.hp = Math.min(f.maxHp, f.hp + 30);
        sfx.heal();
        if (body) {
          this.effects.push({ kind: "sparkle", x: body.position.x, y: body.position.y, fighterId: f.id, startedAt: now, duration: 800, color: "hsl(140 100% 55%)" });
        }
        break;
      case "flag": {
        const flag = arg ? extractFlag(arg) : null;
        if (flag) {
          f.flag = flag;
          if (body) {
            this.effects.push({ kind: "flagPop", x: body.position.x, y: body.position.y, fighterId: f.id, startedAt: now, duration: 500 });
          }
        }
        break;
      }
    }
    this.pushToast(`${f.username}: !${cmd}`, "command");
    this.emit({ type: "command", fighter: f, cmd });
  }

  private findNearestEnemy(self: Fighter): Fighter | null {
    const sb = this.bodies.get(self.id);
    if (!sb) return null;
    let best: Fighter | null = null;
    let bestD = Infinity;
    this.fighters.forEach((f) => {
      if (f.id === self.id || !f.alive) return;
      const b = this.bodies.get(f.id);
      if (!b) return;
      const d = Math.hypot(b.position.x - sb.position.x, b.position.y - sb.position.y);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    });
    return best;
  }

  private pickRandomAlive(): Fighter | null {
    const alive = this.getAliveFighters();
    if (!alive.length) return null;
    return alive[Math.floor(Math.random() * alive.length)];
  }

  // ---- Match flow ----
  private startCountdown() {
    // Reseed bots fresh each round (count from settings).
    this.reseedBots();
    // Eliminated chat-joined viewers do NOT auto-respawn — only chat decides who plays.
    // Drop dead non-bot fighters from the roster entirely.
    Array.from(this.fighters.values()).forEach((f) => {
      if (!f.isBot && !f.alive) {
        this.removeFighterBody(f.id);
        this.fighters.delete(f.id);
      }
    });
    // Reset surviving fighters. Only the first ARENA_MAX get physics bodies —
    // the rest wait in the queue and get promoted in as others are eliminated.
    const hpMax = Math.max(25, Math.min(400, this.settings.startingHp ?? HP_MAX_DEFAULT));
    // Clear all existing bodies so we can re-assign within the cap.
    this.bodies.forEach((b) => Matter.World.remove(this.world, b));
    this.bodies.clear();
    // Pull any queued fighters back into the roster order (queue first, then existing).
    const queued = this.queue.splice(0);
    const roster: Fighter[] = [];
    queued.forEach((f) => roster.push(f));
    this.fighters.forEach((f) => {
      if (!roster.includes(f)) roster.push(f);
    });
    roster.forEach((f, idx) => {
      f.maxHp = hpMax;
      f.hp = hpMax;
      f.alive = true;
      f.boostUntil = 0;
      f.shieldUntil = 0;
      f.hitFlashUntil = 0;
      if (idx < ARENA_MAX) {
        this.spawnBody(f);
      } else {
        this.queue.push(f);
      }
    });
    this.emit({ type: "fightersChanged" });
    // Determine mode
    if (this.settings.forcedMode !== "auto") {
      this.mode = this.settings.forcedMode;
    } else {
      const modes: GameMode[] = ["normal", "lightning", "chaos"];
      this.mode = modes[Math.floor(Math.random() * modes.length)];
    }
    this.ringAngle = 0;
    this.ringRadius = 280 * this.settings.arenaSize;
    this.chaosRadius = 300 * this.settings.arenaSize;
    this.windX = 0;
    this.gravityFlipUntil = 0;
    this.nextChaosEventAt = performance.now() + 3000;
    this.nextLightningAt = performance.now() + 1500;
    this.state = "countdown";
    this.stateUntil = performance.now() + 5000;
    this.matchStartedAt = performance.now() + 5000;
    this.emit({ type: "modeChange", mode: this.mode });
    this.emit({ type: "stateChanged" });
  }

  private startMatch() {
    this.state = "active";
    this.nextModeSwitchAt = performance.now() + this.MODE_SWITCH_INTERVAL;
    this.lowVelSince.clear();
    this.lastDamageBy.clear();
    this.collisionCooldowns.clear();
    this.recentLightningTargets = [];
    this.pushModeEvent("switch", `MODE: ${this.mode.toUpperCase()}`, MODE_COLORS[this.mode]);
    this.emit({ type: "matchStart", mode: this.mode });
    this.emit({ type: "stateChanged" });
  }

  private switchMode(next: GameMode) {
    if (next === this.mode) return;
    this.mode = next;
    // Reset mode-specific state (do NOT touch fighter velocities — smooth transition)
    this.windX = 0;
    this.engine.gravity.y = 0;
    this.gravityFlipUntil = 0;
    this.ringAngle = 0;
    this.ringRadius = 280 * this.settings.arenaSize;
    this.chaosRadius = 300 * this.settings.arenaSize;
    this.nextLightningAt = performance.now() + 1500;
    this.nextChaosEventAt = performance.now() + 3000;
    // Re-anchor matchStartedAt for chaos shrink so it restarts gently
    this.matchStartedAt = performance.now();
    this.pushModeEvent("switch", `⚡ MODE SWITCH → ${next.toUpperCase()}`, MODE_COLORS[next]);
    sfx.modeRoulette();
    this.screenShakeUntil = performance.now() + 350;
    this.flashUntil = performance.now() + 250;
    this.emit({ type: "modeChange", mode: next });
  }

  private endMatch(winner: Fighter | null) {
    if (this.state !== "active") return;
    if (winner) {
      winner.wins += 1;
      this.pushToast(`🏆 ${winner.username} wins!`, "winner");
      sfx.victory();
      if (this.getUserGameSettings().winnerTtsEnabled !== false) {
        speakWinner(winner.username);
      }
      if (winner.wins >= 3 && !this.champions.find((c) => c.username === winner.username)) {
        this.champions.push({
          username: winner.username,
          avatarUrl: winner.avatarUrl,
          flag: winner.flag,
          wonAt: Date.now(),
        });
        sfx.champion();
        this.emit({ type: "champion", fighter: winner });
      }
    }
    this.spotlightWinner = winner;
    this.state = "spotlight";
    this.stateUntil = performance.now() + 5000;
    this.emit({ type: "matchEnd", winner });
    this.emit({ type: "stateChanged" });
  }

  private startRoulette() {
    this.state = "roulette";
    this.stateUntil = performance.now() + 3500;
    if (this.settings.forcedMode !== "auto") {
      this.rouletteFinalMode = this.settings.forcedMode;
    } else {
      const modes: GameMode[] = ["normal", "lightning", "chaos"];
      this.rouletteFinalMode = modes[Math.floor(Math.random() * modes.length)];
    }
    sfx.modeRoulette();
    this.emit({ type: "stateChanged" });
  }

  // ---- Loop ----
  private loop = () => {
    // Pause everything when the tab is hidden — saves CPU/battery and
    // avoids huge accumulated dt when the user comes back.
    if (this.hidden) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    const now = performance.now();
    const dt = Math.min(50, now - this.lastTick);
    this.lastTick = now;
    this.physicsAccumulator += dt * this.settings.matchSpeed;

    if (this.state !== "paused") {
      this.tick(now, dt);
    } else {
      this.physicsAccumulator = 0;
    }
    // Cleanup expired effects/toasts/mode events — in-place compaction to
    // avoid allocating three new arrays every frame.
    compactInPlace(this.effects, (e) => now - e.startedAt < e.duration);
    compactInPlace(this.toasts, (t) => now - t.createdAt < 3500);
    compactInPlace(this.modeEvents, (m) => now - m.createdAt < 2500);

    this.rafId = requestAnimationFrame(this.loop);
  };

  private tick(now: number, dt: number) {
    // State machine
    if (this.state === "countdown" && now >= this.stateUntil) {
      this.startMatch();
    } else if (this.state === "spotlight" && now >= this.stateUntil) {
      this.startRoulette();
    } else if (this.state === "roulette" && now >= this.stateUntil) {
      this.mode = this.rouletteFinalMode;
      this.startCountdown();
      return;
    }

    if (this.state === "active") {
      // Mid-match mode rotation timer — runs in both auto and manual mode.
      if (now >= this.nextModeSwitchAt) {
        this.forceModeShift();
      }
      // ✅ Keep players inside the ring & run mode events ONLY during active match.
      // Running this during spotlight/roulette caused lightning/wind to keep firing
      // after the winner was decided and bounced the survivor around the walls.
      this.applyModeForces(now, dt);
    } else if (this.state === "countdown") {
      // Gentle damping during countdown so spawn drift settles down.
      this.fighters.forEach((f) => {
        const b = this.bodies.get(f.id);
        if (!b) return;
        Matter.Body.setVelocity(b, { x: b.velocity.x * 0.96, y: b.velocity.y * 0.96 });
      });
    } else if (this.state === "paused") {
      // Hard freeze while paused.
      this.fighters.forEach((f) => {
        const b = this.bodies.get(f.id);
        if (!b) return;
        Matter.Body.setVelocity(b, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(b, 0);
      });
    } else {
      // spotlight / roulette — keep losers gently drifting inside the ring so
      // the stage doesn't look frozen during mode selection. Winner stays put.
      const cx = ARENA_W / 2;
      const cy = ARENA_H / 2;
      const radius = this.ringRadius;
      const wall = radius - FIGHTER_RADIUS;
      this.fighters.forEach((f) => {
        const b = this.bodies.get(f.id);
        if (!b) return;
        if (this.spotlightWinner && f.id === this.spotlightWinner.id) {
          Matter.Body.setVelocity(b, { x: 0, y: 0 });
          Matter.Body.setAngularVelocity(b, 0);
          return;
        }
        Matter.Body.setVelocity(b, { x: b.velocity.x * 0.99, y: b.velocity.y * 0.99 });
        const dx = b.position.x - cx;
        const dy = b.position.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        if (d > wall) {
          Matter.Body.setPosition(b, { x: cx + (dx / d) * wall, y: cy + (dy / d) * wall });
          Matter.Body.setVelocity(b, { x: -b.velocity.x * 0.5, y: -b.velocity.y * 0.5 });
        }
      });
    }

    // Merged per-fighter pass: bot AI + speed clamp + anti-freeze.
    // Iterating the Map once instead of three times saves significant
    // overhead with large rosters.
    if (this.state === "active") {
      this.fighters.forEach((f) => {
        if (!f.alive) return;
        const body = this.bodies.get(f.id);
        if (!body) return;

        if (f.isBot) {
          const nextImpulse = this.botNextImpulseAt.get(f.id) ?? 0;
          if (now >= nextImpulse) {
            Matter.Body.applyForce(body, body.position, {
              x: (Math.random() - 0.5) * 0.012,
              y: (Math.random() - 0.5) * 0.012,
            });
            this.botNextImpulseAt.set(f.id, now + 450 + Math.random() * 900);
          }
          const nextCommand = this.botNextCommandAt.get(f.id) ?? 0;
          if (now >= nextCommand) {
            const cmds: CommandType[] = ["boost", "shield", "heal"];
            const c = cmds[Math.floor(Math.random() * cmds.length)];
            this.applyCommand(f, c, undefined, false);
            this.botNextCommandAt.set(f.id, now + 9000 + Math.random() * 8000);
          }
        }

        // Speed clamp + boost min-velocity
        const v = body.velocity;
        const sp = Math.hypot(v.x, v.y);
        const boosted = now < f.boostUntil;
        if (boosted && sp < 4) {
          const a = Math.atan2(v.y || 0.01, v.x || 0.01);
          Matter.Body.setVelocity(body, { x: Math.cos(a) * 4, y: Math.sin(a) * 4 });
        } else {
          const maxSp = boosted ? 12 : 8;
          if (sp > maxSp) {
            Matter.Body.setVelocity(body, { x: (v.x / sp) * maxSp, y: (v.y / sp) * maxSp });
          }
        }

        // Anti-freeze
        if (sp < 0.5) {
          const since = this.lowVelSince.get(f.id);
          if (!since) {
            this.lowVelSince.set(f.id, now);
          } else if (now - since > 2000) {
            Matter.Body.applyForce(body, body.position, {
              x: (Math.random() - 0.5) * 0.02,
              y: (Math.random() - 0.5) * 0.02,
            });
            this.lowVelSince.set(f.id, now);
          }
        } else if (this.lowVelSince.has(f.id)) {
          this.lowVelSince.delete(f.id);
        }
      });
    }

    // Fixed-step physics keeps movement consistent during FPS dips.
    // Step physics in every state except paused, so the winner sits still
    // (handled above by zeroing velocity) but losers can drift during the
    // mode-selection roulette without the simulation looking frozen.
    if (this.state !== "paused") {
      let steps = 0;
      while (this.physicsAccumulator >= FIXED_PHYSICS_STEP && steps < MAX_PHYSICS_STEPS) {
        Matter.Engine.update(this.engine, FIXED_PHYSICS_STEP);
        this.physicsAccumulator -= FIXED_PHYSICS_STEP;
        steps++;
      }
      if (steps === MAX_PHYSICS_STEPS) this.physicsAccumulator = 0;
    }

    // Eliminations + collision damage
    if (this.state === "active") {
      this.checkEliminations(now);
      this.handleCollisions(now);

      // Sudden-death: if a match drags on, ramp damage to force a winner and prevent freezes
      const elapsed = now - this.matchStartedAt;
        const aliveList = this.getAliveFighters();

      if (aliveList.length <= 4 && elapsed > 25000) {
        // Drain HP from every alive fighter; ignore shields so stalemates resolve
        const drain = 0.04 * (dt / 16.667) * (1 + (elapsed - 25000) / 15000);
        aliveList.forEach((f) => {
          f.hp -= drain;
          if (f.hp < 0) f.hp = 0;
        });
      }

      // Infinite match: hard 60s cap removed. Sudden-death drain above prevents true stalemates.

      // Win check
      const stillAlive = this.getAliveFighters();
      if (stillAlive.length <= 1) {
        this.endMatch(stillAlive[0] ?? null);
      }
    }
  }

  /**
   * Unified ring physics — applied to ALL modes for consistent wall behavior.
   * - Reflects velocity at the wall (elastic bounce).
   * - Clamps position so bodies never escape (except through the gap when `hasGap`).
   * - Adds a slight outward nudge to keep fights moving toward the edge.
   */
  private applyRingPhysics(
    b: Matter.Body,
    cx: number,
    cy: number,
    radius: number,
    hasGap: boolean,
    now: number,
  ) {
    const dx = b.position.x - cx;
    const dy = b.position.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    const inGap = hasGap ? this.isInRingGap(angle) : false;
    const wallRadius = radius - FIGHTER_RADIUS;

    // Elastic wall bounce
    if (d >= wallRadius && !inGap) {
      const nx = dx / d;
      const ny = dy / d;
      const v = b.velocity;
      const dot = v.x * nx + v.y * ny;
      if (dot > 0) {
        const bounce = Math.max(1, Math.min(3, this.settings.wallBounce ?? 1.1));
        Matter.Body.setVelocity(b, {
          x: v.x - 2 * dot * nx * bounce,
          y: v.y - 2 * dot * ny * bounce,
        });
        const impactStrength = Math.abs(dot);
        if (impactStrength > 1.5) {
          const intensity = Math.min(1, impactStrength / 8);
          // Custom hit sample for wall bounces (with synth bounce overlay)
          sfx.wallHit(intensity);
          sfx.bounce(intensity);
        }
        if (impactStrength > 3 && Math.random() < 0.4) {
          this.effects.push({
            kind: "impact",
            x: cx + nx * radius,
            y: cy + ny * radius,
            startedAt: now,
            duration: 280,
            color: "hsl(315 100% 65%)",
          });
        }
      }
      Matter.Body.setPosition(b, { x: cx + nx * wallRadius, y: cy + ny * wallRadius });
    }

    // Slight outward push so fighters drift toward the wall (better eliminations / no center-orbit)
    if (!inGap) {
      Matter.Body.applyForce(b, b.position, {
        x: dx * 0.00001,
        y: dy * 0.00001,
      });
    }
  }

  private applyModeForces(now: number, dt: number) {
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;

    // Per-mode arena radius + whether the wall has a rotating gap.
    let radius = this.ringRadius;
    let hasGap = false;
    if (this.mode === "normal") {
      this.ringAngle += dt * 0.0008;
      radius = this.ringRadius;
      hasGap = true;
    } else if (this.mode === "lightning") {
      radius = 280 * this.settings.arenaSize;
    } else if (this.mode === "chaos") {
      const elapsed = now - this.matchStartedAt;
      this.chaosRadius = Math.max(120, 300 * this.settings.arenaSize - elapsed * 0.012);
      radius = this.chaosRadius;
    }

    // Apply unified ring physics to every alive fighter, then layer mode-specific forces on top.
    this.fighters.forEach((f) => {
      if (!f.alive) return;
      const b = this.bodies.get(f.id);
      if (!b) return;

      // ✅ SAME physics everywhere
      this.applyRingPhysics(b, cx, cy, radius, hasGap, now);

      // Mode-specific extra forces
      if (this.mode === "lightning") {
        const dx = b.position.x - cx;
        const dy = b.position.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        const inward = 0.00012 * d;
        Matter.Body.applyForce(b, b.position, { x: (-dx / d) * inward, y: (-dy / d) * inward });
      } else if (this.mode === "chaos") {
        if (this.windX !== 0) {
          Matter.Body.applyForce(b, b.position, { x: this.windX, y: 0 });
        }
      }
    });

    // Mode-specific timed events
    if (this.mode === "lightning") {
      if (now >= this.nextLightningAt) {
        this.strikeLightning(now);
        this.nextLightningAt = now + 1200 + Math.random() * 1500;
      }
    } else if (this.mode === "chaos") {
      if (now >= this.nextChaosEventAt) {
        this.triggerChaosEvent(now);
        this.nextChaosEventAt = now + 3500 + Math.random() * 2000;
      }
      if (now > this.gravityFlipUntil) this.engine.gravity.y = 0;
    }
  }

  private strikeLightning(now: number) {
    const targets = this.getAliveFighters();
    if (!targets.length) return;
    const fairTargets = targets.filter((f) => !this.recentLightningTargets.includes(f.id));
    const pool = fairTargets.length > 0 ? fairTargets : targets;
    const target = pool[Math.floor(Math.random() * pool.length)];
    this.recentLightningTargets = [target.id, ...this.recentLightningTargets].slice(0, Math.min(2, Math.max(1, targets.length - 1)));
    const b = this.bodies.get(target.id);
    if (!b) return;
    if (now < target.shieldUntil) {
      this.effects.push({
        kind: "lightning",
        x: b.position.x + (Math.random() - 0.5) * 50,
        y: 0,
        toX: b.position.x,
        toY: b.position.y,
        startedAt: now,
        duration: 350,
        color: "hsl(190 100% 80%)",
      });
      sfx.lightning();
      return;
    }
    target.hp -= 35;
    this.lastDamageBy.set(target.id, "lightning");
    target.hitFlashUntil = now + 280;
    Matter.Body.applyForce(b, b.position, {
      x: (Math.random() - 0.5) * 0.05,
      y: 0.05,
    });
    this.effects.push({
      kind: "lightning",
      x: b.position.x + (Math.random() - 0.5) * 50,
      y: 0,
      toX: b.position.x,
      toY: b.position.y,
      startedAt: now,
      duration: 350,
      color: "hsl(60 100% 90%)",
    });
    this.screenShakeUntil = now + 250;
    this.flashUntil = now + 200;
    this.pushModeEvent("lightning", `⚡ LIGHTNING → ${target.username}`, MODE_COLORS.lightning);
    sfx.lightning();
  }

  private triggerChaosEvent(now: number) {
    const events = ["vortex", "wind", "burst", "gravity", "spin"] as const;
    const ev = events[Math.floor(Math.random() * events.length)];
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    switch (ev) {
      case "vortex":
        this.fighters.forEach((f) => {
          if (!f.alive) return;
          const b = this.bodies.get(f.id);
          if (!b) return;
          const dx = cx - b.position.x;
          const dy = cy - b.position.y;
          const d = Math.hypot(dx, dy) || 1;
          // perpendicular pull
          Matter.Body.applyForce(b, b.position, {
            x: (-dy / d) * 0.02 + (dx / d) * 0.005,
            y: (dx / d) * 0.02 + (dy / d) * 0.005,
          });
        });
        this.pushModeEvent("vortex", "🌊 VORTEX", MODE_COLORS.chaos);
        break;
      case "wind":
        this.windX = (Math.random() < 0.5 ? -1 : 1) * 0.001;
        setTimeout(() => (this.windX = 0), 2500);
        this.pushModeEvent("wind", "💨 WIND GUST", "hsl(190 100% 70%)");
        break;
      case "burst":
        this.fighters.forEach((f) => {
          if (!f.alive) return;
          const b = this.bodies.get(f.id);
          if (!b) return;
          Matter.Body.applyForce(b, b.position, {
            x: (Math.random() - 0.5) * 0.05,
            y: (Math.random() - 0.5) * 0.05,
          });
        });
        this.pushModeEvent("burst", "💥 SPEED BURST", "hsl(0 90% 65%)");
        break;
      case "gravity":
        this.engine.gravity.y = Math.random() < 0.5 ? -0.6 : 0.6;
        this.gravityFlipUntil = now + 2500;
        this.pushModeEvent("gravity", "🌀 GRAVITY FLIP", "hsl(280 100% 70%)");
        break;
      case "spin":
        this.fighters.forEach((f) => {
          if (!f.alive) return;
          const b = this.bodies.get(f.id);
          if (!b) return;
          Matter.Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.6);
        });
        this.pushModeEvent("spin", "🌪️ SPIN ZONE", "hsl(50 100% 60%)");
        break;
    }
  }

  private checkEliminations(now: number) {
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    this.fighters.forEach((f) => {
      if (!f.alive) return;
      const b = this.bodies.get(f.id);
      if (!b) return;

      // HP check
      if (f.hp <= 0) {
        this.eliminate(f);
        return;
      }

      // Mode-specific elimination
      if (this.mode === "normal") {
        const dx = b.position.x - cx;
        const dy = b.position.y - cy;
        const d = Math.hypot(dx, dy);
        // Wall bounce is handled centrally in applyRingPhysics.
        // Only the gap allows a body to fly well past the ring → eliminate.
        if (d > this.ringRadius + 60) {
          this.eliminate(f);
          return;
        }
      } else {
        // Off-screen safety net (should never trigger thanks to applyRingPhysics)
        if (
          b.position.x < -50 ||
          b.position.x > ARENA_W + 50 ||
          b.position.y < -50 ||
          b.position.y > ARENA_H + 50
        ) {
          this.eliminate(f);
        }
      }
    });
  }

  private isInRingGap(angle: number): boolean {
    // Single gap, rotating with ringAngle.
    const a = ((angle - this.ringAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const gapHalf = 0.45;
    const g1 = 0;
    const dist1 = Math.min(Math.abs(a - g1), Math.PI * 2 - Math.abs(a - g1));
    return dist1 < gapHalf;
  }

  private handleCollisions(now: number) {
    const pairs = this.engine.pairs.list;
    for (const pair of pairs) {
      if (!pair.isActive) continue;
      const aId = (pair.bodyA as any).label as string;
      const bId = (pair.bodyB as any).label as string;
      const fa = this.fighters.get(aId);
      const fb = this.fighters.get(bId);
      if (!fa || !fb) continue;
      const cooldownKey = aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`;
      const lastHit = this.collisionCooldowns.get(cooldownKey) ?? 0;
      if (now - lastHit < COLLISION_COOLDOWN_MS) continue;

      const va = pair.bodyA.velocity;
      const vb = pair.bodyB.velocity;
      const relSp = Math.hypot(va.x - vb.x, va.y - vb.y);
      if (relSp < 2) continue;
      this.collisionCooldowns.set(cooldownKey, now);

      // Strong knockback impulse along the contact normal — makes collisions feel punchy
      const dx = pair.bodyB.position.x - pair.bodyA.position.x;
      const dy = pair.bodyB.position.y - pair.bodyA.position.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      const aBoosted = now < fa.boostUntil;
      const bBoosted = now < fb.boostUntil;
      const kick = Math.min(0.06, 0.012 + relSp * 0.004) * (aBoosted || bBoosted ? 1.6 : 1);
      Matter.Body.applyForce(pair.bodyA, pair.bodyA.position, { x: -nx * kick, y: -ny * kick });
      Matter.Body.applyForce(pair.bodyB, pair.bodyB.position, { x: nx * kick, y: ny * kick });

      const dmg = Math.min(15, relSp * 1.2);
      const aShield = now < fa.shieldUntil;
      const bShield = now < fb.shieldUntil;

      if (!aShield) {
        fa.hp -= dmg * (bBoosted ? 1.5 : 1);
        this.lastDamageBy.set(fa.id, fb.username);
        fa.hitFlashUntil = now + 220;
      }
      if (!bShield) {
        fb.hp -= dmg * (aBoosted ? 1.5 : 1);
        this.lastDamageBy.set(fb.id, fa.username);
        fb.hitFlashUntil = now + 220;
      }

      // Spawn impact effect at midpoint
      if (relSp > 4) {
        const mx = (pair.bodyA.position.x + pair.bodyB.position.x) / 2;
        const my = (pair.bodyA.position.y + pair.bodyB.position.y) / 2;
        this.effects.push({ kind: "impact", x: mx, y: my, startedAt: now, duration: 300, color: "hsl(0 90% 65%)" });
        if (Math.random() < 0.5) sfx.hit();
        sfx.collide(Math.min(1.5, relSp / 8));
      }
    }
  }

  private eliminate(f: Fighter) {
    f.alive = false;
    this.removeFighterBody(f.id);
    this.botNextImpulseAt.delete(f.id);
    this.botNextCommandAt.delete(f.id);
    const eliminatedBy = this.lastDamageBy.get(f.id) ?? (this.mode === "normal" ? "the gap" : this.mode);
    this.pushToast(`💀 ${f.username} eliminated by ${eliminatedBy}`, "command");
    this.lastDamageBy.delete(f.id);
    this.promoteFromQueue();
  }

  // Move a queued fighter into the arena when a slot opens up. Only runs during
  // an active match so the countdown/spotlight/roulette transitions can reset cleanly.
  private promoteFromQueue() {
    if (this.state !== "active") return;
    while (this.bodies.size < ARENA_MAX && this.queue.length > 0) {
      const next = this.queue.shift()!;
      // Refresh HP in case settings changed
      const hpMax = Math.max(25, Math.min(400, this.settings.startingHp ?? HP_MAX_DEFAULT));
      next.maxHp = hpMax;
      next.hp = hpMax;
      next.alive = true;
      next.boostUntil = 0;
      next.shieldUntil = 0;
      next.hitFlashUntil = 0;
      this.spawnBody(next);
      this.pushToast(`➡️ ${next.username} enters the arena!`, "join");
      sfx.join();
      this.emit({ type: "fightersChanged" });
    }
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    Matter.World.clear(this.world, false);
    Matter.Engine.clear(this.engine);
  }
}

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return h;
}

/**
 * Remove items from `arr` in-place where `keep` returns false. Avoids the
 * per-frame allocation cost of Array.prototype.filter in the hot loop.
 */
function compactInPlace<T>(arr: T[], keep: (item: T) => boolean) {
  let write = 0;
  for (let read = 0; read < arr.length; read++) {
    const item = arr[read];
    if (keep(item)) {
      if (write !== read) arr[write] = item;
      write++;
    }
  }
  if (write !== arr.length) arr.length = write;
}

export const ARENA_DIMENSIONS = { width: ARENA_W, height: ARENA_H, fighterRadius: FIGHTER_RADIUS };