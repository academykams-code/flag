import { supabase } from "@/integrations/supabase/client";

export interface AccessState {
  active: boolean;
  trialing: boolean;
  trialEndsAt: string | null;
  periodEnd: string | null;
  subStatus: string;
  effectiveStatus: "active" | "trialing" | "expired" | "inactive" | "admin";
  hasAccess: boolean; // active OR trialing OR admin
  isAdmin: boolean;
}

export async function getAccessForUser(userId: string): Promise<AccessState> {
  const [{ data: sub }, { data: trial }, { data: roles }] = await Promise.all([
    supabase.from("subscriptions").select("status,current_period_end").eq("user_id", userId).maybeSingle(),
    supabase.from("trials").select("ends_at").eq("user_id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  const isAdmin = !!roles?.some((r) => r.role === "admin");
  const status = (sub?.status as string) ?? "inactive";
  const periodEnd = (sub?.current_period_end as string | null) ?? null;
  const periodValid = !periodEnd || new Date(periodEnd).getTime() > Date.now();
  const active = status === "active" && periodValid;
  const trialEndsAt = trial?.ends_at ?? null;
  const trialing = !!trialEndsAt && new Date(trialEndsAt).getTime() > Date.now() && status !== "active";
  if (status === "trialing" && !trialing && !active) {
    supabase.from("subscriptions").update({ status: "inactive" }).eq("user_id", userId).then(() => undefined);
  }
  if (status === "active" && !periodValid) {
    supabase
      .from("subscriptions")
      .update({ status: "inactive" })
      .eq("user_id", userId)
      .then(() => undefined);
  }
  let effectiveStatus: AccessState["effectiveStatus"] = "inactive";
  if (isAdmin) effectiveStatus = "admin";
  else if (active) effectiveStatus = "active";
  else if (trialing) effectiveStatus = "trialing";
  else if (
    (status === "active" && !periodValid) ||
    (trialEndsAt && new Date(trialEndsAt).getTime() <= Date.now() && status !== "active")
  )
    effectiveStatus = "expired";
  else effectiveStatus = "inactive";
  return {
    active,
    trialing,
    trialEndsAt,
    periodEnd,
    subStatus: status,
    effectiveStatus,
    isAdmin,
    hasAccess: isAdmin || active || trialing,
  };
}
