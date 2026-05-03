
-- 1. Extend role enum
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'reseller';

-- 2. Key status enum
DO $$ BEGIN
  CREATE TYPE public.key_status AS ENUM ('unused','active','redeemed','revoked','expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.batch_status AS ENUM ('pending','paid','failed','gifted','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Pricing tiers
CREATE TABLE IF NOT EXISTS public.key_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  duration_days integer NOT NULL CHECK (duration_days > 0),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'usd',
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.key_pricing ENABLE ROW LEVEL SECURITY;

CREATE POLICY "key_pricing public read active"
  ON public.key_pricing FOR SELECT
  USING (active = true OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "key_pricing admin write"
  ON public.key_pricing FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 4. Key batches
CREATE TABLE IF NOT EXISTS public.key_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id uuid,                 -- null = admin-issued
  pricing_id uuid REFERENCES public.key_pricing(id),
  duration_days integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_cents integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'usd',
  provider text,                    -- 'stripe' | 'paypal' | 'admin'
  provider_ref text,
  status public.batch_status NOT NULL DEFAULT 'pending',
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.key_batches ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_key_batches_reseller ON public.key_batches(reseller_id);

CREATE POLICY "key_batches admin all"
  ON public.key_batches FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "key_batches reseller read own"
  ON public.key_batches FOR SELECT
  USING (auth.uid() = reseller_id);

-- 5. License keys
CREATE TABLE IF NOT EXISTS public.license_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  duration_days integer NOT NULL CHECK (duration_days > 0),
  status public.key_status NOT NULL DEFAULT 'unused',
  batch_id uuid REFERENCES public.key_batches(id) ON DELETE SET NULL,
  reseller_id uuid,
  redeemed_by uuid,
  redeemed_at timestamptz,
  expires_at timestamptz,           -- set on redemption
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.license_keys ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_keys_batch ON public.license_keys(batch_id);
CREATE INDEX IF NOT EXISTS idx_keys_reseller ON public.license_keys(reseller_id);
CREATE INDEX IF NOT EXISTS idx_keys_redeemed_by ON public.license_keys(redeemed_by);

CREATE POLICY "keys admin all"
  ON public.license_keys FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "keys reseller read own"
  ON public.license_keys FOR SELECT
  USING (auth.uid() = reseller_id);

CREATE POLICY "keys redeemer read own"
  ON public.license_keys FOR SELECT
  USING (auth.uid() = redeemed_by);

-- 6. Reseller transactions (audit)
CREATE TABLE IF NOT EXISTS public.reseller_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id uuid NOT NULL,
  batch_id uuid REFERENCES public.key_batches(id) ON DELETE SET NULL,
  kind text NOT NULL,               -- 'purchase','refund','gift','adjust'
  amount_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'usd',
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reseller_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rtx admin all"
  ON public.reseller_transactions FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "rtx reseller read own"
  ON public.reseller_transactions FOR SELECT
  USING (auth.uid() = reseller_id);

-- 7. Redemption RPC
CREATE OR REPLACE FUNCTION public.redeem_license_key(_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  k public.license_keys%ROWTYPE;
  new_end timestamptz;
  current_end timestamptz;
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

  -- Extend existing active subscription if any, else start from now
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

REVOKE ALL ON FUNCTION public.redeem_license_key(text) FROM public;
GRANT EXECUTE ON FUNCTION public.redeem_license_key(text) TO authenticated;

-- 8. Public pricing read
CREATE OR REPLACE FUNCTION public.get_active_key_pricing()
RETURNS SETOF public.key_pricing
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.key_pricing WHERE active = true ORDER BY sort_order, duration_days;
$$;
GRANT EXECUTE ON FUNCTION public.get_active_key_pricing() TO anon, authenticated;

-- 9. Reseller dashboard summary
CREATE OR REPLACE FUNCTION public.get_reseller_summary(_reseller uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := COALESCE(_reseller, auth.uid());
  is_self boolean := (_reseller IS NULL OR _reseller = auth.uid());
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
END; $$;
GRANT EXECUTE ON FUNCTION public.get_reseller_summary(uuid) TO authenticated;

-- 10. Seed default pricing
INSERT INTO public.key_pricing (label, duration_days, price_cents, sort_order)
VALUES
  ('7 days', 7, 500, 1),
  ('30 days', 30, 1500, 2),
  ('90 days', 90, 4000, 3),
  ('365 days', 365, 12000, 4)
ON CONFLICT DO NOTHING;
