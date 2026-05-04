-- =====================================================
-- EXTENSIONS
-- =====================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================
-- ENUMS
-- =====================================================
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'user', 'reseller');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.sub_status AS ENUM ('inactive', 'trialing', 'active', 'past_due', 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.key_status AS ENUM ('unused', 'active', 'redeemed', 'revoked', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.batch_status AS ENUM ('pending', 'paid', 'failed', 'gifted', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =====================================================
-- TABLES
-- =====================================================

-- app_settings
CREATE TABLE IF NOT EXISTS public.app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  site_name TEXT NOT NULL DEFAULT 'FlagsBattle',
  hero_copy TEXT NOT NULL DEFAULT 'Subscribe to FlagsBattle Pro — Start Earning Today',
  price_cents INTEGER NOT NULL DEFAULT 3000,
  currency TEXT NOT NULL DEFAULT 'usd',
  google_oauth_enabled BOOLEAN NOT NULL DEFAULT false,
  paypal_enabled BOOLEAN NOT NULL DEFAULT false,
  paypal_mode TEXT NOT NULL DEFAULT 'sandbox',
  paypal_client_id TEXT,
  paypal_client_secret TEXT,
  paypal_plan_id TEXT,
  stripe_enabled BOOLEAN NOT NULL DEFAULT true,
  stripe_secret_key TEXT,
  stripe_price_id TEXT,
  razorpay_enabled BOOLEAN NOT NULL DEFAULT false,
  razorpay_key_id TEXT,
  razorpay_key_secret TEXT,
  razorpay_plan_id TEXT,
  trial_days INTEGER NOT NULL DEFAULT 1,
  trial_minutes INTEGER NOT NULL DEFAULT 30,
  default_command_cooldown_seconds INTEGER NOT NULL DEFAULT 8,
  default_spam_filter_enabled BOOLEAN NOT NULL DEFAULT true,
  default_spam_duplicate_window_seconds INTEGER NOT NULL DEFAULT 10,
  default_spam_min_message_interval_seconds NUMERIC NOT NULL DEFAULT 1.5,
  default_hit_sound TEXT NOT NULL DEFAULT 'classic',
  default_win_sound TEXT NOT NULL DEFAULT 'victory',
  installed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT app_settings_singleton CHECK (id = 1)
);

-- profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT,
  overlay_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- user_roles
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

-- subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status public.sub_status NOT NULL DEFAULT 'inactive',
  plan TEXT,
  provider TEXT,
  current_period_end TIMESTAMPTZ,
  paypal_sub_id TEXT,
  stripe_sub_id TEXT,
  stripe_customer_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- trials
CREATE TABLE IF NOT EXISTS public.trials (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL
);

-- audit_log
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  action TEXT NOT NULL,
  target TEXT,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- key_pricing
CREATE TABLE IF NOT EXISTS public.key_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  duration_days INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- key_batches
CREATE TABLE IF NOT EXISTS public.key_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  pricing_id UUID REFERENCES public.key_pricing(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL,
  duration_days INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'usd',
  status public.batch_status NOT NULL DEFAULT 'pending',
  provider TEXT,
  provider_ref TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- license_keys
CREATE TABLE IF NOT EXISTS public.license_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  duration_days INTEGER NOT NULL,
  status public.key_status NOT NULL DEFAULT 'unused',
  batch_id UUID REFERENCES public.key_batches(id) ON DELETE SET NULL,
  reseller_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- reseller_transactions
CREATE TABLE IF NOT EXISTS public.reseller_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.key_batches(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'usd',
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- user_chat_connections
CREATE TABLE IF NOT EXISTS public.user_chat_connections (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  twitch_active BOOLEAN NOT NULL DEFAULT false,
  youtube_active BOOLEAN NOT NULL DEFAULT false,
  streamelements_active BOOLEAN NOT NULL DEFAULT false,
  chat_fallback BOOLEAN NOT NULL DEFAULT true,
  twitch_channel TEXT NOT NULL DEFAULT '',
  yt_api_key TEXT NOT NULL DEFAULT '',
  yt_video_id TEXT NOT NULL DEFAULT '',
  se_token TEXT NOT NULL DEFAULT '',
  se_channel_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- user_game_settings
CREATE TABLE IF NOT EXISTS public.user_game_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hit_sound TEXT NOT NULL DEFAULT 'classic',
  win_sound TEXT NOT NULL DEFAULT 'victory',
  hit_sound_url TEXT,
  win_sound_url TEXT,
  ring_bounce_sound_url TEXT,
  command_cooldown_seconds INTEGER NOT NULL DEFAULT 8,
  spam_filter_enabled BOOLEAN NOT NULL DEFAULT true,
  spam_duplicate_window_seconds INTEGER NOT NULL DEFAULT 10,
  spam_min_message_interval_seconds NUMERIC NOT NULL DEFAULT 1.5,
  blocked_commands TEXT[] NOT NULL DEFAULT '{}',
  blocked_words TEXT[] NOT NULL DEFAULT '{}',
  layout JSONB NOT NULL DEFAULT '{}'::jsonb,
  theme TEXT NOT NULL DEFAULT 'neon',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================
-- INDEXES
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_license_keys_status ON public.license_keys(status);
CREATE INDEX IF NOT EXISTS idx_license_keys_reseller ON public.license_keys(reseller_id);
CREATE INDEX IF NOT EXISTS idx_license_keys_redeemed_by ON public.license_keys(redeemed_by);
CREATE INDEX IF NOT EXISTS idx_key_batches_reseller ON public.key_batches(reseller_id);
CREATE INDEX IF NOT EXISTS idx_reseller_tx_reseller ON public.reseller_transactions(reseller_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor ON public.audit_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_profiles_overlay_token ON public.profiles(overlay_token);

-- =====================================================
-- FUNCTIONS
-- =====================================================

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id AND role = _role
    )
  END
$$;

CREATE OR REPLACE FUNCTION public.is_installed()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT installed_at IS NOT NULL FROM public.app_settings WHERE id = 1), false);
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_active_key_pricing()
RETURNS SETOF public.key_pricing
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.key_pricing WHERE active = true ORDER BY sort_order, duration_days;
$$;

CREATE OR REPLACE FUNCTION public.get_public_app_settings()
RETURNS TABLE (
  id INTEGER, site_name TEXT, hero_copy TEXT, price_cents INTEGER, currency TEXT,
  google_oauth_enabled BOOLEAN, paypal_enabled BOOLEAN, paypal_mode TEXT,
  stripe_enabled BOOLEAN, razorpay_enabled BOOLEAN, razorpay_key_id TEXT,
  trial_days INTEGER, trial_minutes INTEGER,
  default_command_cooldown_seconds INTEGER, default_spam_filter_enabled BOOLEAN,
  default_spam_duplicate_window_seconds INTEGER, default_spam_min_message_interval_seconds NUMERIC,
  default_hit_sound TEXT, default_win_sound TEXT, installed_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, site_name, hero_copy, price_cents, currency, google_oauth_enabled, paypal_enabled,
    paypal_mode, stripe_enabled, razorpay_enabled, razorpay_key_id,
    trial_days, trial_minutes, default_command_cooldown_seconds,
    default_spam_filter_enabled, default_spam_duplicate_window_seconds,
    default_spam_min_message_interval_seconds, default_hit_sound, default_win_sound, installed_at
  FROM public.app_settings WHERE id = 1;
$$;

CREATE OR REPLACE FUNCTION public.get_admin_user_list()
RETURNS TABLE (
  id UUID, email TEXT, display_name TEXT, status public.sub_status,
  trial_ends_at TIMESTAMPTZ, is_admin BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.email, p.display_name,
    COALESCE(s.status, 'inactive'::public.sub_status), t.ends_at,
    EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role = 'admin'::public.app_role)
  FROM public.profiles p
  LEFT JOIN public.subscriptions s ON s.user_id = p.id
  LEFT JOIN public.trials t ON t.user_id = p.id
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role)
  ORDER BY p.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_reseller_summary(_reseller UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := COALESCE(_reseller, auth.uid());
  is_self BOOLEAN := (_reseller IS NULL OR _reseller = auth.uid());
BEGIN
  IF NOT is_self AND NOT public.has_role(auth.uid(), 'admin') THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'total_keys', COUNT(*),
      'unused', COUNT(*) FILTER (WHERE status = 'unused'),
      'redeemed', COUNT(*) FILTER (WHERE status = 'redeemed'),
      'revoked', COUNT(*) FILTER (WHERE status = 'revoked')
    ) FROM public.license_keys WHERE reseller_id = uid
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_license_key(_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  k public.license_keys%ROWTYPE;
  new_end TIMESTAMPTZ;
  current_end TIMESTAMPTZ;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO k FROM public.license_keys
    WHERE code = upper(trim(_code))
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_key');
  END IF;

  IF k.status <> 'unused' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'key_already_used', 'status', k.status);
  END IF;

  SELECT current_period_end INTO current_end
    FROM public.subscriptions WHERE user_id = uid;

  IF current_end IS NOT NULL AND current_end > now() THEN
    new_end := current_end + make_interval(days => k.duration_days);
  ELSE
    new_end := now() + make_interval(days => k.duration_days);
  END IF;

  UPDATE public.license_keys
    SET status = 'redeemed',
        redeemed_by = uid,
        redeemed_at = now(),
        expires_at = new_end
    WHERE id = k.id;

  INSERT INTO public.subscriptions (user_id, status, provider, current_period_end, plan, updated_at)
    VALUES (uid, 'active', 'key', new_end, 'key:'||k.duration_days||'d', now())
  ON CONFLICT (user_id) DO UPDATE
    SET status = 'active',
        provider = 'key',
        current_period_end = EXCLUDED.current_period_end,
        plan = EXCLUDED.plan,
        updated_at = now();

  INSERT INTO public.audit_log (actor_id, action, target, meta)
    VALUES (uid, 'key.redeem', k.id::text,
            jsonb_build_object('duration_days', k.duration_days, 'expires_at', new_end));

  RETURN jsonb_build_object('ok', true, 'expires_at', new_end, 'duration_days', k.duration_days);
END;
$$;

-- =====================================================
-- TRIGGERS
-- =====================================================

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS update_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER update_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER update_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_key_pricing_updated_at ON public.key_pricing;
CREATE TRIGGER update_key_pricing_updated_at
  BEFORE UPDATE ON public.key_pricing
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_key_batches_updated_at ON public.key_batches;
CREATE TRIGGER update_key_batches_updated_at
  BEFORE UPDATE ON public.key_batches
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_chat_connections_updated_at ON public.user_chat_connections;
CREATE TRIGGER update_user_chat_connections_updated_at
  BEFORE UPDATE ON public.user_chat_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_game_settings_updated_at ON public.user_game_settings;
CREATE TRIGGER update_user_game_settings_updated_at
  BEFORE UPDATE ON public.user_game_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================
-- ROW LEVEL SECURITY
-- =====================================================
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.key_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.key_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.license_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reseller_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_chat_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_game_settings ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- POLICIES
-- =====================================================

-- app_settings
DROP POLICY IF EXISTS "settings admin read" ON public.app_settings;
CREATE POLICY "settings admin read" ON public.app_settings
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "settings admin write" ON public.app_settings;
CREATE POLICY "settings admin write" ON public.app_settings
  FOR UPDATE USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- profiles
DROP POLICY IF EXISTS "profiles self read" ON public.profiles;
CREATE POLICY "profiles self read" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles self update" ON public.profiles;
CREATE POLICY "profiles self update" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- user_roles
DROP POLICY IF EXISTS "roles self read" ON public.user_roles;
CREATE POLICY "roles self read" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "roles admin read" ON public.user_roles;
CREATE POLICY "roles admin read" ON public.user_roles
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "roles admin insert" ON public.user_roles;
CREATE POLICY "roles admin insert" ON public.user_roles
  FOR INSERT WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "roles admin update" ON public.user_roles;
CREATE POLICY "roles admin update" ON public.user_roles
  FOR UPDATE USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "roles admin delete" ON public.user_roles;
CREATE POLICY "roles admin delete" ON public.user_roles
  FOR DELETE USING (public.has_role(auth.uid(), 'admin'));

-- subscriptions
DROP POLICY IF EXISTS "subs self read" ON public.subscriptions;
CREATE POLICY "subs self read" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "subs admin read" ON public.subscriptions;
CREATE POLICY "subs admin read" ON public.subscriptions
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "subs admin write" ON public.subscriptions;
CREATE POLICY "subs admin write" ON public.subscriptions
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- trials
DROP POLICY IF EXISTS "trials self read" ON public.trials;
CREATE POLICY "trials self read" ON public.trials
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "trials admin read" ON public.trials;
CREATE POLICY "trials admin read" ON public.trials
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

-- audit_log
DROP POLICY IF EXISTS "audit admin read" ON public.audit_log;
CREATE POLICY "audit admin read" ON public.audit_log
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

-- key_pricing
DROP POLICY IF EXISTS "key_pricing public read active" ON public.key_pricing;
CREATE POLICY "key_pricing public read active" ON public.key_pricing
  FOR SELECT USING (active = true OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "key_pricing admin write" ON public.key_pricing;
CREATE POLICY "key_pricing admin write" ON public.key_pricing
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- key_batches
DROP POLICY IF EXISTS "key_batches admin all" ON public.key_batches;
CREATE POLICY "key_batches admin all" ON public.key_batches
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "key_batches reseller read own" ON public.key_batches;
CREATE POLICY "key_batches reseller read own" ON public.key_batches
  FOR SELECT USING (auth.uid() = reseller_id);

-- license_keys
DROP POLICY IF EXISTS "keys admin all" ON public.license_keys;
CREATE POLICY "keys admin all" ON public.license_keys
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "keys reseller read own" ON public.license_keys;
CREATE POLICY "keys reseller read own" ON public.license_keys
  FOR SELECT USING (auth.uid() = reseller_id);

DROP POLICY IF EXISTS "keys redeemer read own" ON public.license_keys;
CREATE POLICY "keys redeemer read own" ON public.license_keys
  FOR SELECT USING (auth.uid() = redeemed_by);

-- reseller_transactions
DROP POLICY IF EXISTS "rtx admin all" ON public.reseller_transactions;
CREATE POLICY "rtx admin all" ON public.reseller_transactions
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "rtx reseller read own" ON public.reseller_transactions;
CREATE POLICY "rtx reseller read own" ON public.reseller_transactions
  FOR SELECT USING (auth.uid() = reseller_id);

-- user_chat_connections
DROP POLICY IF EXISTS "ucc self read" ON public.user_chat_connections;
CREATE POLICY "ucc self read" ON public.user_chat_connections
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "ucc self write" ON public.user_chat_connections;
CREATE POLICY "ucc self write" ON public.user_chat_connections
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- user_game_settings
DROP POLICY IF EXISTS "ugs self read" ON public.user_game_settings;
CREATE POLICY "ugs self read" ON public.user_game_settings
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "ugs self write" ON public.user_game_settings;
CREATE POLICY "ugs self write" ON public.user_game_settings
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- =====================================================
-- GRANTS
-- =====================================================
GRANT EXECUTE ON FUNCTION public.is_installed() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(UUID, public.app_role) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_key_pricing() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_app_settings() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_user_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_reseller_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_license_key(TEXT) TO authenticated;

-- =====================================================
-- SEED DATA
-- =====================================================
INSERT INTO public.app_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;