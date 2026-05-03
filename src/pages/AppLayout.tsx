import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarProvider, SidebarTrigger, SidebarFooter, SidebarHeader,
} from "@/components/ui/sidebar";
import { Trophy, Gamepad2, Plug, CreditCard, User, LogOut, Shield, Loader2, Settings, AlertTriangle, Clock3, Ticket } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getAccessForUser, type AccessState } from "@/lib/access";
import { toast } from "sonner";

const navItems = [
  { to: "/app/arena", label: "Arena", icon: Gamepad2 },
  { to: "/app/chat-connect", label: "Chat Connect", icon: Plug },
  { to: "/app/subscription", label: "Subscription", icon: CreditCard },
  { to: "/app/settings", label: "Settings", icon: Settings },
  { to: "/app/account", label: "Account", icon: User },
];

export default function AppLayout() {
  const { session, user, loading, isAdmin, isReseller, signOut } = useAuth();
  const nav = useNavigate();
  const [access, setAccess] = useState<AccessState | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!user) return;
    getAccessForUser(user.id).then(setAccess);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(() => getAccessForUser(user.id).then(setAccess), 30_000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!access?.trialEndsAt || access.active || access.isAdmin) return;
    const remaining = new Date(access.trialEndsAt).getTime() - now;
    if (remaining <= 0 && access.trialing) {
      toast.error("Trial expired", { description: "Subscribe now to restore arena and overlay access." });
      if (user) getAccessForUser(user.id).then(setAccess);
    }
  }, [access, now, user]);

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  if (!session) return <Navigate to="/auth" replace />;

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <NavLink to="/" className="flex items-center gap-2 px-2 py-1 text-primary font-display">
              <Trophy className="h-5 w-5" />
              <span className="group-data-[collapsible=icon]:hidden">FlagsBattle</span>
            </NavLink>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Dashboard</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navItems.map((item) => (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild tooltip={item.label}>
                        <NavLink
                          to={item.to}
                          className={({ isActive }) =>
                            isActive ? "bg-sidebar-accent text-sidebar-accent-foreground" : ""
                          }
                        >
                          <item.icon />
                          <span>{item.label}</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            {isReseller && (
              <SidebarGroup>
                <SidebarGroupLabel>Reseller</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild tooltip="Reseller">
                        <NavLink to="/app/reseller">
                          <Ticket />
                          <span>Keys & Sales</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
            {isAdmin && (
              <SidebarGroup>
                <SidebarGroupLabel>Admin</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton asChild tooltip="Admin">
                        <NavLink to="/admin">
                          <Shield />
                          <span>Admin Panel</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
          </SidebarContent>
          <SidebarFooter>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await signOut();
                nav("/");
              }}
              className="justify-start"
            >
              <LogOut className="h-4 w-4 mr-2" />
              <span className="group-data-[collapsible=icon]:hidden">Sign out</span>
            </Button>
          </SidebarFooter>
        </Sidebar>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 border-b border-border flex items-center px-3 gap-2">
            <SidebarTrigger />
            <span className="font-display text-sm text-muted-foreground">Dashboard</span>
          </header>
          <main className="flex-1 overflow-y-auto p-6">
            <TrialNotice access={access} now={now} />
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}


function TrialNotice({ access, now }: { access: AccessState | null; now: number }) {
  if (!access || access.active || access.isAdmin) return null;
  const end = access.trialEndsAt ? new Date(access.trialEndsAt).getTime() : 0;
  const remaining = Math.max(0, end - now);
  const expired = !access.trialing || remaining <= 0;
  const totalSeconds = Math.ceil(remaining / 1000);
  const mm = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const ss = (totalSeconds % 60).toString().padStart(2, "0");

  if (expired) {
    return (
      <Card className="mb-6 border-destructive/50 bg-destructive/10 p-6 text-destructive-foreground">
        <div className="flex gap-4">
          <div className="h-9 w-9 rounded-full border border-destructive/40 flex items-center justify-center text-destructive shrink-0">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="space-y-3">
            <div className="font-display font-bold text-foreground">Subscription expired</div>
            <p className="text-sm text-foreground max-w-3xl">
              There is no active subscription and your arena/overlay access is currently paused.
              To resume streaming, please reactivate your subscription and restart your streams.
            </p>
            <Link to="/app/subscription" className="inline-flex text-sm font-semibold text-primary hover:underline">
              Reactivate subscription
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Link to="/app/subscription" className="mb-4 inline-flex items-center gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm hover:bg-destructive/15">
      <span className="h-8 w-8 rounded-md border border-destructive/40 flex items-center justify-center text-destructive">
        <Clock3 className="h-4 w-4" />
      </span>
      <span>
        <span className="block font-display font-bold text-destructive">Your trial ends in {mm}:{ss}</span>
        <span className="block text-xs text-destructive/80">Subscribe now to restore access</span>
      </span>
    </Link>
  );
}
