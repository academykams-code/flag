-- Consolidated security hardening (idempotent re-assertion of prior migrations)

-- 1. has_role: null-safe
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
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

-- 2. Public-safe app_settings accessor
CREATE OR REPLACE FUNCTION public.get_public_app_settings()
RETURNS TABLE (
  id integer,
  site_name text,
  hero_copy text,
  price_cents integer,
  currency text,
  google_oauth_enabled boolean,
  paypal_enabled boolean,
  paypal_mode text,
  trial_days integer,
  trial_minutes integer,
  default_command_cooldown_seconds integer,
  default_spam_filter_enabled boolean,
  default_spam_duplicate_window_seconds integer,
  default_spam_min_message_interval_seconds numeric,
  default_hit_sound text,
  default_win_sound text,
  installed_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    app_settings.id,
    app_settings.site_name,
    app_settings.hero_copy,
    app_settings.price_cents,
    app_settings.currency,
    app_settings.google_oauth_enabled,
    app_settings.paypal_enabled,
    app_settings.paypal_mode,
    app_settings.trial_days,
    app_settings.trial_minutes,
    app_settings.default_command_cooldown_seconds,
    app_settings.default_spam_filter_enabled,
    app_settings.default_spam_duplicate_window_seconds,
    app_settings.default_spam_min_message_interval_seconds,
    app_settings.default_hit_sound,
    app_settings.default_win_sound,
    app_settings.installed_at
  FROM public.app_settings
  WHERE app_settings.id = 1;
$$;

-- 3. Admin-only user listing
CREATE OR REPLACE FUNCTION public.get_admin_user_list()
RETURNS TABLE (
  id uuid,
  email text,
  display_name text,
  status public.sub_status,
  trial_ends_at timestamp with time zone,
  is_admin boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.email,
    p.display_name,
    COALESCE(s.status, 'inactive'::public.sub_status) AS status,
    t.ends_at AS trial_ends_at,
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = p.id
        AND ur.role = 'admin'::public.app_role
    ) AS is_admin
  FROM public.profiles p
  LEFT JOIN public.subscriptions s ON s.user_id = p.id
  LEFT JOIN public.trials t ON t.user_id = p.id
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role)
  ORDER BY p.created_at DESC;
$$;

-- 4. app_settings: admin-only direct read
DROP POLICY IF EXISTS "settings public read" ON public.app_settings;
DROP POLICY IF EXISTS "settings admin read"  ON public.app_settings;
CREATE POLICY "settings admin read"
ON public.app_settings
FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 5. user_roles: admin-managed, self-readable
DROP POLICY IF EXISTS "roles admin all"    ON public.user_roles;
DROP POLICY IF EXISTS "roles admin read"   ON public.user_roles;
DROP POLICY IF EXISTS "roles admin insert" ON public.user_roles;
DROP POLICY IF EXISTS "roles admin update" ON public.user_roles;
DROP POLICY IF EXISTS "roles admin delete" ON public.user_roles;

CREATE POLICY "roles admin read"
ON public.user_roles
FOR SELECT
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "roles admin insert"
ON public.user_roles
FOR INSERT
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "roles admin update"
ON public.user_roles
FOR UPDATE
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "roles admin delete"
ON public.user_roles
FOR DELETE
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 6. profiles: drop broad admin read (overlay_token protection)
DROP POLICY IF EXISTS "profiles admin read" ON public.profiles;
