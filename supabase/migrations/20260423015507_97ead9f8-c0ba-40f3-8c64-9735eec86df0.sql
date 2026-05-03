-- Create the missing trigger on auth.users so handle_new_user actually fires
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles, roles, trials, subscriptions for any existing users that are missing them
INSERT INTO public.profiles (id, email, display_name)
SELECT u.id, u.email, COALESCE(u.raw_user_meta_data->>'display_name', split_part(u.email,'@',1))
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL;

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'user'::app_role
FROM auth.users u
LEFT JOIN public.user_roles r ON r.user_id = u.id
WHERE r.user_id IS NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.trials (user_id, ends_at)
SELECT u.id, now() + make_interval(days => COALESCE((SELECT trial_days FROM public.app_settings WHERE id = 1), 1))
FROM auth.users u
LEFT JOIN public.trials t ON t.user_id = u.id
WHERE t.user_id IS NULL;

INSERT INTO public.subscriptions (user_id, status)
SELECT u.id, 'trialing'::sub_status
FROM auth.users u
LEFT JOIN public.subscriptions s ON s.user_id = u.id
WHERE s.user_id IS NULL;