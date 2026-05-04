import { supabase } from "@/integrations/supabase/client";
import type { GameMode, LayoutMap, Settings, UserGameSettings } from "@/game/types";
import { DEFAULT_USER_GAME_SETTINGS, fromUserGameSettingsRow } from "@/game/userSettings";
import type { ThemeId } from "@/lib/themes";

export type ForcedMode = GameMode | "auto";
const VALID_MODES: ForcedMode[] = ["auto", "normal", "lightning", "chaos"];
function normalizeMode(v: unknown): ForcedMode | null {
  return VALID_MODES.includes(v as ForcedMode) ? (v as ForcedMode) : null;
}

export async function loadUserGameSettings(userId: string): Promise<UserGameSettings> {
  const { data } = await supabase
    .from("user_game_settings")
    .select("command_cooldown_seconds,spam_filter_enabled,spam_duplicate_window_seconds,spam_min_message_interval_seconds,blocked_words,blocked_commands,hit_sound,win_sound,hit_sound_url,win_sound_url")
    .eq("user_id", userId)
    .maybeSingle();
  return fromUserGameSettingsRow(data);
}

export async function hydrateSettingsForUser(userId: string, settings: Settings): Promise<Settings> {
  const userGameSettings = await loadUserGameSettings(userId).catch(() => DEFAULT_USER_GAME_SETTINGS);
  return { ...settings, userGameSettings };
}

export async function loadLayoutAndTheme(
  userId: string,
): Promise<{ layout: LayoutMap | null; theme: ThemeId | null; forcedMode: ForcedMode | null }> {
  const { data } = await supabase
    .from("user_game_settings")
    .select("layout,theme,forced_mode")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    layout: (data?.layout as LayoutMap | undefined) ?? null,
    theme: (data?.theme as ThemeId | undefined) ?? null,
    forcedMode: normalizeMode((data as any)?.forced_mode),
  };
}

export async function saveLayout(userId: string, layout: LayoutMap) {
  await supabase
    .from("user_game_settings")
    .upsert({ user_id: userId, layout: layout as any }, { onConflict: "user_id" });
}

export async function saveTheme(userId: string, theme: ThemeId) {
  await supabase
    .from("user_game_settings")
    .upsert({ user_id: userId, theme }, { onConflict: "user_id" });
}

export async function saveForcedMode(userId: string, forcedMode: ForcedMode) {
  await supabase
    .from("user_game_settings")
    .upsert({ user_id: userId, forced_mode: forcedMode } as any, { onConflict: "user_id" });
}