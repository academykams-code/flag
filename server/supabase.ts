import { createClient } from "@supabase/supabase-js";

export function getRequiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function createUserClient(authHeader: string) {
  return createClient(getRequiredEnv("SUPABASE_URL"), getRequiredEnv("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: authHeader } },
  });
}

export function createAdminClient() {
  return createClient(getRequiredEnv("SUPABASE_URL"), getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY"));
}

export async function requireUser(authHeader?: string) {
  if (!authHeader) return { error: "Not authenticated" as const, status: 401 as const };

  const supabase = createUserClient(authHeader);
  const { data } = await supabase.auth.getUser();
  if (!data?.user) return { error: "Not authenticated" as const, status: 401 as const };

  return { supabase, user: data.user };
}