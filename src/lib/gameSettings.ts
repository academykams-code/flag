import { supabase } from "@/integrations/supabase/client";
import type { Settings, UserGameSettings } from "@/game/types";
import { DEFAULT_USER_GAME_SETTINGS, fromUserGameSettingsRow } from "@/game/userSettings";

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
