import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import type { User } from "firebase/auth";

import { MAX_ATTACHMENTS, parseAttachmentInfo, type AttachmentInfo } from "@/lib/stella/attachments";
import { previewOf, TITLE_MAX_LENGTH } from "@/lib/stella/history";
import type { AccountProfile, ThreadData, ThreadSummary } from "@/lib/stella/history.types";
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from "@/lib/stella/settings";
import { cleanSources, MAX_SOURCES, type Source } from "@/lib/stella/sources";
import { setTaskChecked } from "@/lib/stella/tasks";
import { needsTitle, TITLE_REFRESH_AT, TITLE_SAMPLE, type TitleMessage } from "@/lib/stella/title";

import { getFirebaseAuth, getFirebaseDb, handleFirestoreError, OperationType } from "./client";

const THREADS_LIMIT = 100;
const MESSAGES_LIMIT = 200;
const TITLE_BATCH = 3;

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function cleanAttachments(raw: unknown): AttachmentInfo[] {
  return parseAttachmentInfo(raw).slice(0, MAX_ATTACHMENTS).map(({ name, mimeType, size }) => ({
    name: name.slice(0, 200),
    mimeType: mimeType.slice(0, 100),
    size: Math.max(0, Math.floor(size)),
  }));
}

function sanitizePreferences(settings: Settings): Record<string, string | number | boolean> {
  const merged = mergeSettings(settings);
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      out[key] = value;
    }
  }
  return out;
}

function mapThreadSummary(id: string, data: Record<string, unknown>): ThreadSummary {
  return {
    id,
    title: typeof data["title"] === "string" ? data["title"] : "New conversation",
    createdAt: toIsoString(data["createdAt"]),
    updatedAt: toIsoString(data["updatedAt"]),
    pinned: Boolean(data["pinned"]),
    preview: typeof data["preview"] === "string" ? data["preview"] : "",
    messageCount: typeof data["messageCount"] === "number" ? data["messageCount"] : 0,
  };
}

function requireCurrentUser(): User {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Please sign in to access your synced conversations.");
  return user;
}

export async function getOrCreateUserProfile(user?: User): Promise<AccountProfile> {
  const current = user ?? requireCurrentUser();
  const path = `users/${current.uid}`;
  const ref = doc(getFirebaseDb(), "users", current.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const displayName = (current.displayName ?? "").trim().slice(0, 60);
      const avatarUrl = current.photoURL ? current.photoURL.slice(0, 500) : null;
      const preferences = sanitizePreferences(DEFAULT_SETTINGS);
      await setDoc(ref, {
        userId: current.uid,
        displayName,
        avatarUrl,
        preferences,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        id: current.uid,
        email: current.email ?? "",
        displayName,
        avatarUrl,
        preferences,
      };
    }
    const data = snap.data();
    return {
      id: current.uid,
      email: current.email ?? "",
      displayName: typeof data["displayName"] === "string" ? data["displayName"] : "",
      avatarUrl: typeof data["avatarUrl"] === "string" ? data["avatarUrl"] : current.photoURL,
      preferences: data["preferences"] ?? {},
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  userId: string,
  displayName: string,
  settings: Settings,
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(getFirebaseDb(), "users", userId), {
      displayName: displayName.trim().slice(0, 60),
      preferences: sanitizePreferences(settings),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listThreads(userId: string): Promise<ThreadSummary[]> {
  const path = `users/${userId}/threads`;
  try {
    const q = query(
      collection(getFirebaseDb(), "users", userId, "threads"),
      where("userId", "==", userId),
      orderBy("updatedAt", "desc"),
      limit(THREADS_LIMIT),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapThreadSummary(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeThreads(
  userId: string,
  onUpdate: (threads: ThreadSummary[]) => void,
): Unsubscribe {
  const path = `users/${userId}/threads`;
  const q = query(
    collection(getFirebaseDb(), "users", userId, "threads"),
    where("userId", "==", userId),
    orderBy("updatedAt", "desc"),
    limit(THREADS_LIMIT),
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => mapThreadSummary(d.id, d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function getThreadWithMessages(
  userId: string,
  threadId: string,
): Promise<ThreadData | null> {
  const threadPath = `users/${userId}/threads/${threadId}`;
  try {
    const threadSnap = await getDoc(doc(getFirebaseDb(), "users", userId, "threads", threadId));
    if (!threadSnap.exists()) return null;

    const messagesPath = `${threadPath}/messages`;
    const mq = query(
      collection(getFirebaseDb(), "users", userId, "threads", threadId, "messages"),
      where("userId", "==", userId),
      where("threadId", "==", threadId),
      orderBy("createdAt", "asc"),
      limit(MESSAGES_LIMIT),
    );
    const msgSnap = await getDocs(mq).catch((error: unknown) =>
      handleFirestoreError(error, OperationType.LIST, messagesPath),
    );

    const messages = msgSnap.docs.map((d) => {
      const m = d.data();
      const attachments = cleanAttachments(m["attachments"]);
      const sources = cleanSources(m["sources"]).slice(0, MAX_SOURCES);
      return {
        id: d.id,
        role: m["role"] === "user" ? ("user" as const) : ("assistant" as const),
        content: typeof m["content"] === "string" ? m["content"] : "",
        ...(attachments.length > 0 ? { attachments } : {}),
        ...(sources.length > 0 ? { sources } : {}),
      };
    });

    return {
      ...mapThreadSummary(threadSnap.id, threadSnap.data()),
      messages,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, threadPath);
  }
}

export async function createNewThread(userId: string, title?: string): Promise<ThreadSummary> {
  const threadId = makeId();
  const path = `users/${userId}/threads/${threadId}`;
  const cleanTitle = (title?.trim() || "New conversation").slice(0, 80);
  try {
    await setDoc(doc(getFirebaseDb(), "users", userId, "threads", threadId), {
      userId,
      title: cleanTitle,
      preview: "",
      pinned: false,
      messageCount: 0,
      titleBasis: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return {
      id: threadId,
      title: cleanTitle,
      createdAt: now,
      updatedAt: now,
      pinned: false,
      preview: "",
      messageCount: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameExistingThread(
  userId: string,
  threadId: string,
  title: string,
): Promise<void> {
  const path = `users/${userId}/threads/${threadId}`;
  const clean = title.trim().slice(0, TITLE_MAX_LENGTH);
  if (!clean) throw new Error("Title cannot be empty.");
  try {
    await updateDoc(doc(getFirebaseDb(), "users", userId, "threads", threadId), {
      title: clean,
      titleBasis: TITLE_REFRESH_AT,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setThreadPinnedState(
  userId: string,
  threadId: string,
  pinned: boolean,
): Promise<void> {
  const path = `users/${userId}/threads/${threadId}`;
  try {
    await updateDoc(doc(getFirebaseDb(), "users", userId, "threads", threadId), { pinned });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendThreadMessage(
  userId: string,
  threadId: string,
  input: {
    role: "user" | "assistant";
    content: string;
    attachments?: AttachmentInfo[] | undefined;
    sources?: Source[] | undefined;
  },
): Promise<{ id: string }> {
  const db = getFirebaseDb();
  const threadRef = doc(db, "users", userId, "threads", threadId);
  const messageId = makeId();
  const messageRef = doc(db, "users", userId, "threads", threadId, "messages", messageId);
  const path = `users/${userId}/threads/${threadId}/messages/${messageId}`;
  const attachments = cleanAttachments(input.attachments ?? []);
  const sources =
    input.role === "assistant"
      ? cleanSources(input.sources ?? []).slice(0, MAX_SOURCES).map(({ title, url }) => ({
          title: title.slice(0, 200),
          url: url.slice(0, 500),
        }))
      : [];
  const content = input.content.trim().slice(0, 20_000);

  try {
    const threadSnap = await getDoc(threadRef);
    if (!threadSnap.exists()) {
      throw new Error("This conversation is no longer available.");
    }
    const threadData = threadSnap.data();
    const currentTitle =
      typeof threadData["title"] === "string" ? threadData["title"] : "New conversation";
    const currentCount =
      typeof threadData["messageCount"] === "number" ? threadData["messageCount"] : 0;

    const nextTitle =
      input.role === "user" && currentTitle === "New conversation"
        ? (content || attachments[0]?.name || currentTitle).slice(0, 60)
        : currentTitle;

    const batch = writeBatch(db);
    batch.set(messageRef, {
      userId,
      threadId,
      role: input.role,
      content,
      attachments,
      sources,
      createdAt: serverTimestamp(),
    });
    batch.update(threadRef, {
      title: nextTitle,
      preview: previewOf(content, attachments[0]?.name).slice(0, 200),
      messageCount: currentCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id: messageId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateTaskCheckbox(
  userId: string,
  threadId: string,
  messageId: string,
  line: number,
  checked: boolean,
): Promise<{ content: string }> {
  const path = `users/${userId}/threads/${threadId}/messages/${messageId}`;
  const ref = doc(getFirebaseDb(), "users", userId, "threads", threadId, "messages", messageId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("This checklist couldn't be loaded.");
    const data = snap.data();
    if (data["role"] !== "assistant") throw new Error("Only assistant checklists can be updated.");
    const current = typeof data["content"] === "string" ? data["content"] : "";
    const content = setTaskChecked(current, line, checked).slice(0, 20_000);
    await updateDoc(ref, { content });
    return { content };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearExistingThreadMessages(userId: string, threadId: string): Promise<void> {
  const db = getFirebaseDb();
  const threadPath = `users/${userId}/threads/${threadId}`;
  try {
    const mq = query(
      collection(db, "users", userId, "threads", threadId, "messages"),
      where("userId", "==", userId),
      where("threadId", "==", threadId),
      limit(MESSAGES_LIMIT),
    );
    const snap = await getDocs(mq);
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.update(doc(db, "users", userId, "threads", threadId), {
      title: "New conversation",
      titleBasis: 0,
      preview: "",
      messageCount: 0,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, threadPath);
  }
}

export async function deleteExistingThread(userId: string, threadId: string): Promise<void> {
  const db = getFirebaseDb();
  const threadPath = `users/${userId}/threads/${threadId}`;
  try {
    const mq = query(
      collection(db, "users", userId, "threads", threadId, "messages"),
      where("userId", "==", userId),
      where("threadId", "==", threadId),
      limit(MESSAGES_LIMIT),
    );
    const snap = await getDocs(mq);
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, "users", userId, "threads", threadId));
    await batch.commit();
  } catch (error) {
    // Fallback delete if batch encounters an issue
    try {
      await deleteDoc(doc(db, "users", userId, "threads", threadId));
    } catch (inner) {
      handleFirestoreError(inner, OperationType.DELETE, threadPath);
    }
    handleFirestoreError(error, OperationType.DELETE, threadPath);
  }
}

export async function refreshFirestoreThreadTitles(
  userId: string,
  activeThreadId: string | undefined,
  generateTitleFn: (messages: TitleMessage[]) => Promise<string | null>,
): Promise<number> {
  const db = getFirebaseDb();
  const path = `users/${userId}/threads`;
  try {
    const q = query(
      collection(db, "users", userId, "threads"),
      where("userId", "==", userId),
      orderBy("updatedAt", "desc"),
      limit(TITLE_BATCH * 4),
    );
    const snap = await getDocs(q);
    const rows = snap.docs
      .map((d) => ({
        id: d.id,
        titleBasis: typeof d.data()["titleBasis"] === "number" ? d.data()["titleBasis"] : 0,
      }))
      .filter((r) => r.titleBasis < TITLE_REFRESH_AT);

    const candidates = [
      ...rows.filter((r) => r.id === activeThreadId),
      ...rows.filter((r) => r.id !== activeThreadId),
    ];

    let started = 0;
    let updated = 0;
    for (const row of candidates) {
      if (started >= TITLE_BATCH) break;
      const mq = query(
        collection(db, "users", userId, "threads", row.id, "messages"),
        where("userId", "==", userId),
        where("threadId", "==", row.id),
        orderBy("createdAt", "asc"),
        limit(TITLE_SAMPLE),
      );
      const msgSnap = await getDocs(mq);
      if (!needsTitle(row.titleBasis, msgSnap.size)) continue;
      started += 1;

      const sample: TitleMessage[] = msgSnap.docs.map((d) => {
        const m = d.data();
        const files = cleanAttachments(m["attachments"]).map((f) => f.name);
        return {
          role: m["role"] === "user" ? ("user" as const) : ("assistant" as const),
          content: typeof m["content"] === "string" ? m["content"] : "",
          ...(files.length > 0 ? { files } : {}),
        };
      });
      const title = await generateTitleFn(sample);
      if (!title) continue;
      const clean = title.trim().slice(0, TITLE_MAX_LENGTH);
      if (!clean) continue;
      await updateDoc(doc(db, "users", userId, "threads", row.id), {
        title: clean,
        titleBasis: msgSnap.size,
      });
      updated += 1;
    }
    return updated;
  } catch (error) {
    console.warn("Could not refresh thread headings:", error);
    return 0;
  }
}
