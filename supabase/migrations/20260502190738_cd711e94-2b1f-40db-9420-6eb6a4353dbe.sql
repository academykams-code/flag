
-- Enums
DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('admin', 'user'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.sub_status AS ENUM ('inactive','trialing','active','past_due','canceled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT,
  overlay_token TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text,'-',''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- user_roles
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status public.sub_status NOT NULL DEFAULT 'inactive',
  plan TEXT,
  current_period_end TIMESTAMPTZ,
  stripe_customer_id TEXT,
  stripe_sub_id TEXT,
  paypal_sub_id TEXT,
  provider TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- trials
CREATE TABLE IF NOT EXISTS public.trials (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.trials ENABLE ROW LEVEL SECURITY;

-- app_settings
CREATE TABLE IF NOT EXISTS public.app_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name TEXT NOT NULL DEFAULT 'FlagsBattle',
  hero_copy TEXT NOT NULL DEFAULT 'Subscribe to FlagsBattle Pro — Start Earning Today',
  price_cents INT NOT NULL DEFAULT 3000,
  currency TEXT NOT NULL DEFAULT 'usd',
  trial_days INT NOT NULL DEFAULT 1,
  google_oauth_enabled BOOLEAN NOT NULL DEFAULT false,
  paypal_enabled BOOLEAN NOT NULL DEFAULT false,
  stripe_price_id TEXT,
  paypal_plan_id TEXT,
  paypal_mode TEXT NOT NULL DEFAULT 'sandbox',
  trial_minutes INTEGER NOT NULL DEFAULT 30,
  default_command_cooldown_seconds INTEGER NOT NULL DEFAULT 8,
  default_spam_filter_enabled BOOLEAN NOT NULL DEFAULT true,
  default_spam_duplicate_window_seconds INTEGER NOT NULL DEFAULT 10,
  default_spam_min_message_interval_seconds NUMERIC NOT NULL DEFAULT 1.5,
  default_hit_sound TEXT NOT NULL DEFAULT 'classic',
  default_win_sound TEXT NOT NULL DEFAULT 'victory',
  installed_at TIMESTAMPTZ
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- audit_log
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  action TEXT NOT NULL,
  target TEXT,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- user_game_settings
CREATE TABLE IF NOT EXISTS public.user_game_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  command_cooldown_seconds INTEGER NOT NULL DEFAULT 8,
  win_sound TEXT NOT NULL DEFAULT 'victory',
  hit_sound TEXT NOT NULL DEFAULT 'classic',
  spam_filter_enabled BOOLEAN NOT NULL DEFAULT true,
  spam_duplicate_window_seconds INTEGER NOT NULL DEFAULT 10,
  spam_min_message_interval_seconds NUMERIC NOT NULL DEFAULT 1.5,
  blocked_words TEXT[] NOT NULL DEFAULT '{}',
  blocked_commands TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  hit_sound_url TEXT,
  win_sound_url TEXT
);
ALTER TABLE public.user_game_settings ENABLE ROW LEVEL SECURITY;

-- Functions
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _user_id IS NULL THEN false
  ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) END
$$;

CREATE OR REPLACE FUNCTION public.is_installed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT installed_at IS NOT NULL FROM public.app_settings WHERE id = 1
$$;

CREATE OR REPLACE FUNCTION public.get_public_app_settings()
RETURNS TABLE (
  id integer, site_name text, hero_copy text, price_cents integer, currency text,
  google_oauth_enabled boolean, paypal_enabled boolean, paypal_mode text,
  trial_days integer, trial_minutes integer,
  default_command_cooldown_seconds integer, default_spam_filter_enabled boolean,
  default_spam_duplicate_window_seconds integer, default_spam_min_message_interval_seconds numeric,
  default_hit_sound text, default_win_sound text, installed_at timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id, site_name, hero_copy, price_cents, currency, google_oauth_enabled, paypal_enabled,
    paypal_mode, trial_days, trial_minutes, default_command_cooldown_seconds,
    default_spam_filter_enabled, default_spam_duplicate_window_seconds,
    default_spam_min_message_interval_seconds, default_hit_sound, default_win_sound, installed_at
  FROM public.app_settings WHERE id = 1;
$$;

CREATE OR REPLACE FUNCTION public.get_admin_user_list()
RETURNS TABLE (id uuid, email text, display_name text, status public.sub_status,
  trial_ends_at timestamptz, is_admin boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.email, p.display_name,
    COALESCE(s.status, 'inactive'::public.sub_status), t.ends_at,
    EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role = 'admin'::public.app_role)
  FROM public.profiles p
  LEFT JOIN public.subscriptions s ON s.user_id = p.id
  LEFT JOIN public.trials t ON t.user_id = p.id
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role)
  ORDER BY p.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tm integer; cooldown integer; spam_enabled boolean; duplicate_window integer;
  min_interval numeric; hit text; win text;
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT DO NOTHING;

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
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- RLS policies
DROP POLICY IF EXISTS "profiles self read" ON public.profiles;
DROP POLICY IF EXISTS "profiles self update" ON public.profiles;
CREATE POLICY "profiles self read" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles self update" ON public.profiles FOR UPDATE USING (auth.uid() = id);

DROP POLICY IF EXISTS "roles self read" ON public.user_roles;
DROP POLICY IF EXISTS "roles admin read" ON public.user_roles;
DROP POLICY IF EXISTS "roles admin insert" ON public.user_roles;
DROP POLICY IF EXISTS "roles admin update" ON public.user_roles;
DROP POLICY IF EXISTS "roles admin delete" ON public.user_roles;
CREATE POLICY "roles self read" ON public.user_roles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "roles admin read" ON public.user_roles FOR SELECT USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "roles admin insert" ON public.user_roles FOR INSERT WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "roles admin update" ON public.user_roles FOR UPDATE USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "roles admin delete" ON public.user_roles FOR DELETE USING (public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "subs self read" ON public.subscriptions;
DROP POLICY IF EXISTS "subs admin read" ON public.subscriptions;
DROP POLICY IF EXISTS "subs admin write" ON public.subscriptions;
CREATE POLICY "subs self read" ON public.subscriptions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "subs admin read" ON public.subscriptions FOR SELECT USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "subs admin write" ON public.subscriptions FOR ALL USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "trials self read" ON public.trials;
DROP POLICY IF EXISTS "trials admin read" ON public.trials;
CREATE POLICY "trials self read" ON public.trials FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "trials admin read" ON public.trials FOR SELECT USING (public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "settings admin read" ON public.app_settings;
DROP POLICY IF EXISTS "settings admin write" ON public.app_settings;
CREATE POLICY "settings admin read" ON public.app_settings FOR SELECT USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "settings admin write" ON public.app_settings FOR UPDATE USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "audit admin read" ON public.audit_log;
CREATE POLICY "audit admin read" ON public.audit_log FOR SELECT USING (public.has_role(auth.uid(),'admin'));

DROP POLICY IF EXISTS "ugs self read" ON public.user_game_settings;
DROP POLICY IF EXISTS "ugs self write" ON public.user_game_settings;
CREATE POLICY "ugs self read" ON public.user_game_settings FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "ugs self write" ON public.user_game_settings FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
