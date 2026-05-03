CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TABLE public.user_chat_connections (
  user_id uuid NOT NULL PRIMARY KEY,
  yt_video_id text NOT NULL DEFAULT '',
  yt_api_key text NOT NULL DEFAULT '',
  se_channel_id text NOT NULL DEFAULT '',
  se_token text NOT NULL DEFAULT '',
  twitch_channel text NOT NULL DEFAULT '',
  chat_fallback boolean NOT NULL DEFAULT true,
  youtube_active boolean NOT NULL DEFAULT false,
  twitch_active boolean NOT NULL DEFAULT false,
  streamelements_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_chat_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ucc self read" ON public.user_chat_connections
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "ucc self write" ON public.user_chat_connections
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER update_user_chat_connections_updated_at
  BEFORE UPDATE ON public.user_chat_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();