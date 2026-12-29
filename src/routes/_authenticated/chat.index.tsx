import { createFileRoute, redirect } from "@tanstack/react-router";

import { waitForAuthUser } from "@/lib/firebase/client";
import { createNewThread, listThreads } from "@/lib/firebase/storage";

export const Route = createFileRoute("/_authenticated/chat/")({
  loader: async () => {
    const user = await waitForAuthUser();
    if (!user) throw redirect({ to: "/auth", search: { redirect: "/chat" }, replace: true });
    const threads = await listThreads(user.uid);
    const latest = threads[0] ?? (await createNewThread(user.uid));
    throw redirect({ to: "/chat/$threadId", params: { threadId: latest.id }, replace: true });
  },
  component: () => null,
  errorComponent: ({ error }) => (
    <main className="grid min-h-screen place-items-center bg-background px-6 text-foreground">
      <p role="alert">
        {error instanceof Error ? error.message : "Unable to open your conversations."}
      </p>
    </main>
  ),
  notFoundComponent: () => null,
});
