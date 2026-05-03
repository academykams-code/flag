
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS razorpay_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS razorpay_key_id text,
  ADD COLUMN IF NOT EXISTS razorpay_key_secret text,
  ADD COLUMN IF NOT EXISTS razorpay_plan_id text,
  ADD COLUMN IF NOT EXISTS stripe_enabled boolean NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS public.get_public_app_settings();
CREATE FUNCTION public.get_public_app_settings()
 RETURNS TABLE(id integer, site_name text, hero_copy text, price_cents integer, currency text,
   google_oauth_enabled boolean, paypal_enabled boolean, paypal_mode text,
   stripe_enabled boolean, razorpay_enabled boolean, razorpay_key_id text,
   trial_days integer, trial_minutes integer,
   default_command_cooldown_seconds integer, default_spam_filter_enabled boolean,
   default_spam_duplicate_window_seconds integer,
   default_spam_min_message_interval_seconds numeric,
   default_hit_sound text, default_win_sound text, installed_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT id, site_name, hero_copy, price_cents, currency, google_oauth_enabled, paypal_enabled,
    paypal_mode, stripe_enabled, razorpay_enabled, razorpay_key_id,
    trial_days, trial_minutes, default_command_cooldown_seconds,
    default_spam_filter_enabled, default_spam_duplicate_window_seconds,
    default_spam_min_message_interval_seconds, default_hit_sound, default_win_sound, installed_at
  FROM public.app_settings WHERE id = 1;
$function$;
