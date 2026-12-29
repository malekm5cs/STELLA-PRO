import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { Stella } from "@/components/stella/Stella";
import { useFirebaseAuth } from "@/lib/firebase/auth-context";

const description = "Talk to Stella in Chat, Voice, Text to voice or Vision. No sign-in needed.";

export const Route = createFileRoute("/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard · Stella" },
      { name: "description", content: description },
      { property: "og:title", content: "Dashboard · Stella" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { user, authReady } = useFirebaseAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authReady && user) {
      void navigate({ to: "/chat", replace: true });
    }
  }, [authReady, user, navigate]);

  return (
    <Stella
      guest
      thread={{
        id: "guest",
        title: "New conversation",
        createdAt: "",
        updatedAt: "",
        pinned: false,
        preview: "",
        messageCount: 0,
        messages: [],
      }}
      threads={[]}
      account={{
        id: "",
        email: "Not saved · this visit only",
        displayName: "Visitor",
        avatarUrl: null,
        preferences: { tutorialCompleted: true },
      }}
    />
  );
}