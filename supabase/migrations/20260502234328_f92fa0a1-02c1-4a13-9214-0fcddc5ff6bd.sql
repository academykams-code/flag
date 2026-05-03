-- Auto-grant reseller role when user signs up with signup_role='reseller' in metadata.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  tm integer; cooldown integer; spam_enabled boolean; duplicate_window integer;
  min_interval numeric; hit text; win text;
  signup_role text;
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT DO NOTHING;

  signup_role := NEW.raw_user_meta_data->>'signup_role';
  IF signup_role = 'reseller' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'reseller')
      ON CONFLICT DO NOTHING;
  END IF;

  SELECT COALESCE(trial_minutes, 30), COALESCE(default_command_cooldown_seconds, 8),
    COALESCE(default_spam_filter_enabled, true), COALESCE(default_spam_duplicate_window_seconds, 10),
    COALESCE(default_spam_min_message_interval_seconds, 1.5),
    COALESCE(default_hit_sound, 'classic'), COALESCE(default_win_sound, 'victory')
  INTO tm, cooldown, spam_enabled, duplicate_window, min_interval, hit, win
  FROM public.app_settings WHERE id = 1;

  INSERT INTO public.trials (user_id, ends_at)
  VALUES (NEW.id, now() + make_interval(mins => COALESCE(tm, 30))) ON CONFLICT DO NOTHING;

  INSERT INTO public.subscriptions (user_id, status) VALUES (NEW.id, 'trialing') ON CONFLICT DO NOTHING;

  INSERT INTO public.user_game_settings (user_id, command_cooldown_seconds, spam_filter_enabled,
    spam_duplicate_window_seconds, spam_min_message_interval_seconds, hit_sound, win_sound)
  VALUES (NEW.id, COALESCE(cooldown, 8), COALESCE(spam_enabled, true),
    COALESCE(duplicate_window, 10), COALESCE(min_interval, 1.5),
    COALESCE(hit, 'classic'), COALESCE(win, 'victory'))
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;
