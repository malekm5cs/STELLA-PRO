import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

import { MAX_ATTACHMENTS, parseAttachmentInfo, type AttachmentInfo } from "./attachments";
import { cleanSources, type Source } from "./sources";
import { previewOf, TITLE_MAX_LENGTH } from "./history";
import type { AccountProfile, ThreadData, ThreadSummary } from "./history.types";
import { mergeSettings } from "./settings";
import { needsTitle, TITLE_REFRESH_AT, TITLE_SAMPLE, type TitleMessage } from "./title";
import { generateThreadTitle } from "./title.server";
import { setTaskChecked } from "./tasks";

const threadIdSchema = z.string().uuid();

// Only names, types and sizes are saved; file contents never reach the database.
const attachmentInfoSchema = z
  .array(
    z.object({
      name: z.string().min(1).max(200),
      mimeType: z.string().min(1).max(100),
      size: z.number().int().min(0),
    }),
  )
  .max(MAX_ATTACHMENTS);

const THREAD_COLUMNS = "id, title, created_at, updated_at, pinned, preview, message_count";

function summary(row: {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  pinned: boolean;
  preview: string;
  message_count: number;
}): ThreadSummary {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pinned: row.pinned,
    preview: row.preview,
    messageCount: row.message_count,
  };
}

export const getThreads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ThreadSummary[]> => {
    const { data, error } = await context.supabase
      .from("threads")
      .select(THREAD_COLUMNS)
      .order("updated_at", { ascending: false });
    if (error) {
      console.error("Could not list conversation threads", error.message);
      throw new Error("Your conversation history couldn't be loaded.");
    }
    return data.map(summary);
  });

export const getThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { threadId: string }) => ({
    threadId: threadIdSchema.parse(data.threadId),
  }))
  .handler(async ({ context, data }): Promise<ThreadData | null> => {
    const { data: thread, error: threadError } = await context.supabase
      .from("threads")
      .select(THREAD_COLUMNS)
      .eq("id", data.threadId)
      .maybeSingle();
    if (threadError) {
      console.error("Could not load conversation thread", threadError.message);
      throw new Error("This conversation couldn't be loaded.");
    }
    if (!thread) return null;

    const { data: messages, error: messagesError } = await context.supabase
      .from("messages")
      .select("id, role, content, attachments, sources")
      .eq("thread_id", data.threadId)
      .order("created_at", { ascending: true });
    if (messagesError) {
      console.error("Could not load conversation messages", messagesError.message);
      throw new Error("This conversation's messages couldn't be loaded.");
    }

    return {
      ...summary(thread),
      messages: messages.map((message) => {
        const attachments = parseAttachmentInfo(message.attachments);
        const sources = cleanSources(message.sources);
        return {
          id: message.id,
          role: message.role === "user" ? ("user" as const) : ("assistant" as const),
          content: message.content,
          ...(attachments.length > 0 ? { attachments } : {}),
          ...(sources.length > 0 ? { sources } : {}),
        };
      }),
    };
  });

export const createThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { title?: string } | undefined) => ({
    title: data?.title?.trim().slice(0, 80) || "New conversation",
  }))
  .handler(async ({ context, data }): Promise<ThreadSummary> => {
    const { data: thread, error } = await context.supabase
      .from("threads")
      .insert({ user_id: context.userId, title: data.title })
      .select(THREAD_COLUMNS)
      .single();
    if (error) {
      console.error("Could not create conversation thread", error.message);
      throw new Error("A new conversation couldn't be created.");
    }
    return summary(thread);
  });

export const deleteThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { threadId: string }) => ({
    threadId: threadIdSchema.parse(data.threadId),
  }))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("threads").delete().eq("id", data.threadId);
    if (error) {
      console.error("Could not delete conversation thread", error.message);
      throw new Error("This conversation couldn't be deleted.");
    }
    return { ok: true };
  });

/** The user's own heading. Stella leaves a renamed conversation's heading alone. */
export const renameThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { threadId: string; title: string }) => ({
    threadId: threadIdSchema.parse(data.threadId),
    title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).parse(data.title),
  }))
  .handler(async ({ context, data }) => {
    // updated_at is left alone so renaming does not reorder the list.
    const { error } = await context.supabase
      .from("threads")
      .update({ title: data.title, title_basis: TITLE_REFRESH_AT })
      .eq("id", data.threadId);
    if (error) {
      console.error("Could not rename conversation thread", error.message);
      throw new Error("This conversation couldn't be renamed.");
    }
    return { ok: true };
  });

export const setThreadPinned = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { threadId: string; pinned: boolean }) => ({
    threadId: threadIdSchema.parse(data.threadId),
    pinned: z.boolean().parse(data.pinned),
  }))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("threads")
      .update({ pinned: data.pinned })
      .eq("id", data.threadId);
    if (error) {
      console.error("Could not pin conversation thread", error.message);
      throw new Error("This conversation couldn't be pinned.");
    }
    return { ok: true };
  });

export const appendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      threadId: string;
      role: "user" | "assistant";
      content: string;
      attachments?: AttachmentInfo[];
      sources?: Source[];
    }) => {
      const attachments = attachmentInfoSchema.parse(data.attachments ?? []);
      return {
        threadId: threadIdSchema.parse(data.threadId),
        role: z.enum(["user", "assistant"]).parse(data.role),
        // A message may be only files, but never nothing at all.
        content: z
          .string()
          .trim()
          .min(attachments.length > 0 ? 0 : 1)
          .max(20_000)
          .parse(data.content),
        attachments,
        // Only Stella's replies carry sources, and only real web links are kept.
        sources: data.role === "assistant" ? cleanSources(data.sources) : [],
      };
    },
  )
  .handler(async ({ context, data }) => {
    const { data: thread, error: threadError } = await context.supabase
      .from("threads")
      .select("title, message_count")
      .eq("id", data.threadId)
      .single();
    if (threadError) {
      console.error("Could not verify conversation thread", threadError.message);
      throw new Error("This conversation is no longer available.");
    }

    const { data: savedMessage, error: messageError } = await context.supabase.from("messages").insert({
      thread_id: data.threadId,
      role: data.role,
      content: data.content,
      attachments: data.attachments,
      sources: data.sources,
    }).select("id").single();
    if (messageError) {
      console.error("Could not save conversation message", messageError.message);
      throw new Error("The message couldn't be saved to your account.");
    }

    const title =
      data.role === "user" && thread.title === "New conversation"
        ? (data.content || data.attachments[0]?.name || thread.title).slice(0, 60)
        : thread.title;
    const { error: updateError } = await context.supabase
      .from("threads")
      .update({
        title,
        preview: previewOf(data.content, data.attachments[0]?.name),
        message_count: thread.message_count + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.threadId);
    if (updateError) {
      console.error("Could not update conversation activity", updateError.message);
      throw new Error("The message was saved, but the conversation activity couldn't be updated.");
    }
    return { ok: true, id: savedMessage.id };
  });

/** Changes only a checkbox in the caller's saved assistant reply. */
export const checkTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    threadId: threadIdSchema,
    messageId: z.string().uuid(),
    line: z.number().int().min(0).max(20_000),
    checked: z.boolean(),
  }))
  .handler(async ({ context, data }) => {
    const { data: message, error } = await context.supabase.from("messages")
      .select("content").eq("id", data.messageId).eq("thread_id", data.threadId)
      .eq("role", "assistant").single();
    if (error || !message) throw new Error("This checklist couldn't be loaded.");
    const content = setTaskChecked(message.content, data.line, data.checked);
    const { data: saved, error: saveError } = await context.supabase.from("messages")
      .update({ content }).eq("id", data.messageId).eq("thread_id", data.threadId)
      .eq("role", "assistant").eq("content", message.content).select("id").maybeSingle();
    if (saveError || !saved) throw new Error("This task couldn't be saved. Try again.");
    return { content };
  });

export const clearThreadMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { threadId: string }) => ({
    threadId: threadIdSchema.parse(data.threadId),
  }))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("messages")
      .delete()
      .eq("thread_id", data.threadId);
    if (error) {
      console.error("Could not clear conversation", error.message);
      throw new Error("This conversation couldn't be cleared.");
    }
    // An emptied conversation gets a fresh heading from whatever is said next.
    const { error: resetError } = await context.supabase
      .from("threads")
      .update({ title: "New conversation", title_basis: 0, preview: "", message_count: 0 })
      .eq("id", data.threadId);
    if (resetError) console.error("Could not reset conversation heading", resetError.message);
    return { ok: true };
  });

/** How many conversations get a heading written in one call. */
const TITLE_BATCH = 3;

/**
 * Lets Stella write (or, once a conversation has grown, rewrite) the heading
 * of the given conversation and of a few recent ones that still lack one.
 * Failures are quiet: the first-message heading simply stays.
 */
export const refreshThreadTitles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { threadId?: string } | undefined) => ({
    threadId: data?.threadId === undefined ? undefined : threadIdSchema.parse(data.threadId),
  }))
  .handler(async ({ context, data }): Promise<{ updated: number }> => {
    const { data: rows, error } = await context.supabase
      .from("threads")
      .select("id, title_basis")
      .lt("title_basis", TITLE_REFRESH_AT)
      .order("updated_at", { ascending: false })
      .limit(TITLE_BATCH * 3);
    if (error) {
      console.error("Could not look up conversation headings", error.message);
      return { updated: 0 };
    }
    // The open conversation goes first; the rest catch up a few at a time.
    const candidates = [
      ...rows.filter((row) => row.id === data.threadId),
      ...rows.filter((row) => row.id !== data.threadId),
    ];

    const apiKey = process.env["GEMINI_API_KEY"];
    let started = 0;
    const results = await Promise.all(
      candidates.map(async (row): Promise<boolean> => {
        const { data: messages, error: messagesError } = await context.supabase
          .from("messages")
          .select("role, content, attachments")
          .eq("thread_id", row.id)
          .order("created_at", { ascending: true })
          .limit(TITLE_SAMPLE);
        if (messagesError || !needsTitle(row.title_basis, messages.length)) return false;
        if (started >= TITLE_BATCH) return false;
        started += 1;

        const sample: TitleMessage[] = messages.map((message) => {
          const files = parseAttachmentInfo(message.attachments).map((file) => file.name);
          return {
            role: message.role === "user" ? ("user" as const) : ("assistant" as const),
            content: message.content,
            ...(files.length > 0 ? { files } : {}),
          };
        });
        const title = await generateThreadTitle(sample, apiKey);
        if (!title) return false;
        // updated_at is left alone so a new heading does not reorder the list.
        const { error: updateError } = await context.supabase
          .from("threads")
          .update({ title, title_basis: messages.length })
          .eq("id", row.id);
        if (updateError) {
          console.error("Could not save conversation heading", updateError.message);
          return false;
        }
        return true;
      }),
    );
    return { updated: results.filter(Boolean).length };
  });

export const getAccountProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AccountProfile> => {
    const { data: initialProfile, error } = await context.supabase
      .from("profiles")
      .select("id, display_name, avatar_url, preferences")
      .eq("id", context.userId)
      .maybeSingle();
    let profile = initialProfile;
    if (error) {
      console.error("Could not load account profile", error.message);
      throw new Error("Your account profile couldn't be loaded.");
    }
    if (!profile) {
      const inserted = await context.supabase
        .from("profiles")
        .insert({ id: context.userId })
        .select("id, display_name, avatar_url, preferences")
        .single();
      if (inserted.error) {
        console.error("Could not initialize account profile", inserted.error.message);
        throw new Error("Your account profile couldn't be initialized.");
      }
      profile = inserted.data;
    }
    return {
      id: profile.id,
      email: typeof context.claims["email"] === "string" ? context.claims["email"] : "",
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
      preferences: profile.preferences,
    };
  });

export const saveAccountPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { displayName: string; preferences: unknown }) => ({
    displayName: z.string().trim().max(60).parse(data.displayName),
    preferences: mergeSettings(data.preferences),
  }))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({
        display_name: data.displayName,
        preferences: data.preferences as NonNullable<Json>,
        updated_at: new Date().toISOString(),
      })
      .eq("id", context.userId);
    if (error) {
      console.error("Could not sync account preferences", error.message);
      throw new Error("Your preferences couldn't be synced.");
    }
    return { ok: true };
  });
