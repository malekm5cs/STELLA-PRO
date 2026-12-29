import { Outlet, createFileRoute, redirect, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { useFirebaseAuth } from "@/lib/firebase/auth-context";
import { waitForAuthUser } from "@/lib/firebase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const user = await waitForAuthUser();
    if (!user) {
      throw redirect({ to: "/auth", search: { redirect: location.href }, replace: true });
    }
  },
  component: AuthenticatedGate,
});

function AuthenticatedGate() {
  const { user, authReady } = useFirebaseAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (authReady && !user) {
      void navigate({ to: "/auth", search: { redirect: location.href }, replace: true });
    }
  }, [authReady, user, location.href, navigate]);

  if (!authReady) {
    return (
      <main className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
        Loading your account…
      </main>
    );
  }

  if (!user) return null;

  return <Outlet />;
}
