ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS paypal_plan_id text,
  ADD COLUMN IF NOT EXISTS paypal_mode text NOT NULL DEFAULT 'sandbox';

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS paypal_sub_id text,
  ADD COLUMN IF NOT EXISTS provider text;