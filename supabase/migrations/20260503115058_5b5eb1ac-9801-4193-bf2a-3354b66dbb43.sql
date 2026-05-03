ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS stripe_secret_key text,
  ADD COLUMN IF NOT EXISTS paypal_client_id text,
  ADD COLUMN IF NOT EXISTS paypal_client_secret text;