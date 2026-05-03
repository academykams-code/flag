ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS trial_minutes integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS default_command_cooldown_seconds integer NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS default_spam_filter_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_spam_duplicate_window_seconds integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS default_spam_min_message_interval_seconds numeric NOT NULL DEFAULT 1.5,
  ADD COLUMN IF NOT EXISTS default_hit_sound text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS default_win_sound text NOT NULL DEFAULT 'victory';

ALTER TABLE public.user_game_settings
  ADD COLUMN IF NOT EXISTS command_cooldown_seconds integer NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS win_sound text NOT NULL DEFAULT 'victory',
  ADD COLUMN IF NOT EXISTS hit_sound text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS spam_filter_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS spam_duplicate_window_seconds integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS spam_min_message_interval_seconds numeric NOT NULL DEFAULT 1.5,
  ADD COLUMN IF NOT EXISTS blocked_words text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS blocked_commands text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tm integer;
  cooldown integer;
  spam_enabled boolean;
  duplicate_window integer;
  min_interval numeric;
  hit text;
  win text;
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user')
  ON CONFLICT DO NOTHING;

  SELECT
    COALESCE(trial_minutes, 30),
    COALESCE(default_command_cooldown_seconds, 8),
    COALESCE(default_spam_filter_enabled, true),
    COALESCE(default_spam_duplicate_window_seconds, 10),
    COALESCE(default_spam_min_message_interval_seconds, 1.5),
    COALESCE(default_hit_sound, 'classic'),
    COALESCE(default_win_sound, 'victory')
  INTO tm, cooldown, spam_enabled, duplicate_window, min_interval, hit, win
  FROM public.app_settings
  WHERE id = 1;

  INSERT INTO public.trials (user_id, ends_at)
  VALUES (NEW.id, now() + make_interval(mins => COALESCE(tm, 30)))
  ON CONFLICT DO NOTHING;

  INSERT INTO public.subscriptions (user_id, status)
  VALUES (NEW.id, 'trialing')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.user_game_settings (
    user_id,
    command_cooldown_seconds,
    spam_filter_enabled,
    spam_duplicate_window_seconds,
    spam_min_message_interval_seconds,
    hit_sound,
    win_sound
  )
  VALUES (
    NEW.id,
    COALESCE(cooldown, 8),
    COALESCE(spam_enabled, true),
    COALESCE(duplicate_window, 10),
    COALESCE(min_interval, 1.5),
    COALESCE(hit, 'classic'),
    COALESCE(win, 'victory')
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();