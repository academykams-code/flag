ALTER TABLE public.user_game_settings
  ADD COLUMN IF NOT EXISTS hit_sound_url text,
  ADD COLUMN IF NOT EXISTS win_sound_url text;