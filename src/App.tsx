import { lazy, Suspense, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import { bootstrapFromStorage as bootstrapChatPollers } from "@/game/chatPollers";

import Landing from "./pages/Landing";
import NotFound from "./pages/NotFound.tsx";

const Install = lazy(() => import("./pages/Install"));
const AuthPage = lazy(() => import("./pages/Auth"));
const Overlay = lazy(() => import("./pages/Overlay"));
const Docs = lazy(() => import("./pages/Docs"));
const AppLayout = lazy(() => import("./pages/AppLayout"));
const ArenaPage = lazy(() => import("./pages/app/ArenaPage"));
const ChatConnectPage = lazy(() => import("./pages/app/ChatConnectPage"));
const SubscriptionPage = lazy(() => import("./pages/app/SubscriptionPage"));
const AccountPage = lazy(() => import("./pages/app/AccountPage"));
const SettingsPage = lazy(() => import("./pages/app/SettingsPage"));
const AdminLayout = lazy(() => import("./pages/AdminLayout"));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminOAuth = lazy(() => import("./pages/admin/AdminOAuth"));
const AdminBranding = lazy(() => import("./pages/admin/AdminBranding"));
const AdminKeys = lazy(() => import("./pages/admin/AdminKeys"));
const ResellerPage = lazy(() => import("./pages/app/ResellerPage"));

const queryClient = new QueryClient();

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Loader2 className="animate-spin text-primary" />
    </div>
  );
}

function InstallGuard() {
  const nav = useNavigate();
  const loc = useLocation();
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (loc.pathname === "/install") {
      setChecked(true);
      return;
    }
    supabase.rpc("is_installed").then(({ data }) => {
      if (data === false && loc.pathname !== "/install") {
        nav("/install", { replace: true });
      }
      setChecked(true);
    });
  }, [loc.pathname, nav]);
  if (!checked) return <PageLoader />;
  return null;
}

const App = () => {
  useEffect(() => {
    // Restore any chat sources the user previously connected so they keep
    // streaming across refresh and sign-out.
    bootstrapChatPollers();
  }, []);
  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <InstallGuard />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/install" element={<Install />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/overlay/:token" element={<Overlay />} />
              <Route path="/docs" element={<Docs />} />

              <Route path="/app" element={<AppLayout />}>
                <Route index element={<Navigate to="/app/arena" replace />} />
                <Route path="arena" element={<ArenaPage />} />
                <Route path="chat-connect" element={<ChatConnectPage />} />
                {/* Legacy redirects */}
                <Route path="overlay" element={<Navigate to="/app/arena" replace />} />
                <Route path="game" element={<Navigate to="/app/arena" replace />} />
                <Route path="chat-source" element={<Navigate to="/app/chat-connect" replace />} />
                <Route path="manual-chat" element={<Navigate to="/app/arena" replace />} />
                <Route path="subscription" element={<SubscriptionPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="account" element={<AccountPage />} />
                <Route path="reseller" element={<ResellerPage />} />
              </Route>

              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminOverview />} />
                <Route path="users" element={<AdminUsers />} />
                <Route path="payments" element={<AdminPayments />} />
                <Route path="oauth" element={<AdminOAuth />} />
                <Route path="branding" element={<AdminBranding />} />
                <Route path="keys" element={<AdminKeys />} />
              </Route>

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  );
};

export default App;
