import { queryOptions } from "@tanstack/react-query";

import { waitForAuthUser } from "@/lib/firebase/client";
import { getOrCreateUserProfile, getThreadWithMessages, listThreads } from "@/lib/firebase/storage";

export const THREADS_QUERY_KEY = ["stella", "threads"] as const;
export const ACCOUNT_QUERY_KEY = ["stella", "account"] as const;

export const threadsQueryOptions = () =>
  queryOptions({
    queryKey: THREADS_QUERY_KEY,
    queryFn: async () => {
      const user = await waitForAuthUser();
      if (!user) return [];
      return listThreads(user.uid);
    },
  });

export const accountQueryOptions = () =>
  queryOptions({
    queryKey: ACCOUNT_QUERY_KEY,
    queryFn: async () => {
      const user = await waitForAuthUser();
      if (!user) {
        throw new Error("Please sign in to access your synced conversations.");
      }
      return getOrCreateUserProfile(user);
    },
  });

export const threadQueryOptions = (threadId: string) =>
  queryOptions({
    queryKey: ["stella", "thread", threadId],
    queryFn: async () => {
      const user = await waitForAuthUser();
      if (!user) return null;
      return getThreadWithMessages(user.uid, threadId);
    },
  });
