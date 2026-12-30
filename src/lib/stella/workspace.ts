// Client-side Google Workspace REST client (Gmail, Calendar, Drive, Tasks).
// Access tokens stay strictly in memory (passed in per call from FirebaseAuthContext).

export type ConnectorId = "gmail" | "calendar" | "drive" | "tasks";

export type EnabledConnectors = Record<ConnectorId, boolean>;

export const DEFAULT_ENABLED_CONNECTORS: EnabledConnectors = {
  gmail: true,
  calendar: true,
  drive: true,
  tasks: true,
};

const ENABLED_STORAGE_KEY = "stella-workspace-enabled";

export function loadEnabledConnectors(): EnabledConnectors {
  if (typeof window === "undefined") return { ...DEFAULT_ENABLED_CONNECTORS };
  try {
    const raw = window.localStorage.getItem(ENABLED_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ENABLED_CONNECTORS };
    const parsed = JSON.parse(raw) as Partial<Record<ConnectorId, unknown>>;
    return {
      gmail: typeof parsed.gmail === "boolean" ? parsed.gmail : true,
      calendar: typeof parsed.calendar === "boolean" ? parsed.calendar : true,
      drive: typeof parsed.drive === "boolean" ? parsed.drive : true,
      tasks: typeof parsed.tasks === "boolean" ? parsed.tasks : true,
    };
  } catch {
    return { ...DEFAULT_ENABLED_CONNECTORS };
  }
}

export function saveEnabledConnectors(next: EnabledConnectors): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ENABLED_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage errors */
  }
}

export class WorkspaceAuthError extends Error {
  constructor(message = "Your Google Workspace session expired. Please reconnect.") {
    super(message);
    this.name = "WorkspaceAuthError";
  }
}

async function googleFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    throw new WorkspaceAuthError();
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 240);
    throw new Error(detail || `Google API returned ${response.status}`);
  }
  return response;
}

// ------------------------------------------------------------------ Gmail
export interface GmailMessageSummary {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export async function listGmailMessages(
  token: string,
  query = "",
  maxResults = 8,
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (query.trim()) params.set("q", query.trim());
  const listRes = await googleFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    token,
  );
  const listData = (await listRes.json()) as { messages?: { id?: string }[] };
  const ids = (listData.messages ?? [])
    .map((m) => m.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (id) => {
      try {
        const res = await googleFetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
          token,
        );
        const msg = (await res.json()) as {
          id?: string;
          snippet?: string;
          payload?: { headers?: { name?: string; value?: string }[] };
        };
        const headers = msg.payload?.headers ?? [];
        const header = (name: string) =>
          headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
        return {
          id: msg.id ?? id,
          subject: header("Subject") || "(No subject)",
          from: header("From") || "Unknown sender",
          date: header("Date"),
          snippet: msg.snippet ?? "",
        };
      } catch (err) {
        if (err instanceof WorkspaceAuthError) throw err;
        return null;
      }
    }),
  );
  return details.filter((item): item is GmailMessageSummary => item !== null);
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function sendGmailMessage(
  token: string,
  payload: { to: string; subject: string; body: string },
): Promise<void> {
  const cleanTo = payload.to.trim();
  const cleanSubject = payload.subject.trim().replace(/[\r\n]+/g, " ");
  const mime = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    payload.body,
  ].join("\r\n");
  await googleFetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", token, {
    method: "POST",
    body: JSON.stringify({ raw: encodeBase64Url(mime) }),
  });
}

// --------------------------------------------------------------- Calendar
export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  htmlLink: string;
}

export async function listCalendarEvents(
  token: string,
  maxResults = 10,
): Promise<CalendarEventSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
    singleEvents: "true",
    orderBy: "startTime",
    timeMin: new Date().toISOString(),
  });
  const res = await googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    token,
  );
  const data = (await res.json()) as {
    items?: {
      id?: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }[];
  };
  return (data.items ?? [])
    .filter((item): item is NonNullable<typeof item> & { id: string } => typeof item.id === "string")
    .map((item) => {
      const start = item.start?.dateTime ?? item.start?.date ?? "";
      const end = item.end?.dateTime ?? item.end?.date ?? "";
      return {
        id: item.id,
        summary: item.summary?.trim() || "(Untitled event)",
        start,
        end,
        allDay: !item.start?.dateTime && Boolean(item.start?.date),
        location: item.location ?? "",
        htmlLink: item.htmlLink ?? "",
      };
    });
}

export async function createCalendarEvent(
  token: string,
  payload: { summary: string; startIso: string; endIso: string; description?: string; location?: string },
): Promise<void> {
  await googleFetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", token, {
    method: "POST",
    body: JSON.stringify({
      summary: payload.summary.trim(),
      ...(payload.description?.trim() ? { description: payload.description.trim() } : {}),
      ...(payload.location?.trim() ? { location: payload.location.trim() } : {}),
      start: { dateTime: payload.startIso },
      end: { dateTime: payload.endIso },
    }),
  });
}

export async function deleteCalendarEvent(token: string, eventId: string): Promise<void> {
  await googleFetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    token,
    { method: "DELETE" },
  );
}

// ------------------------------------------------------------------ Drive
export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  webViewLink: string;
  size: string;
}

export async function listDriveFiles(
  token: string,
  query = "",
  maxResults = 10,
): Promise<DriveFileSummary[]> {
  const escaped = query.trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const q = escaped ? `trashed = false and name contains '${escaped}'` : "trashed = false";
  const params = new URLSearchParams({
    pageSize: String(maxResults),
    orderBy: "modifiedTime desc",
    fields: "files(id,name,mimeType,modifiedTime,webViewLink,size)",
    q,
  });
  const res = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token,
  );
  const data = (await res.json()) as { files?: Partial<DriveFileSummary>[] };
  return (data.files ?? [])
    .filter((f): f is Partial<DriveFileSummary> & { id: string } => typeof f.id === "string")
    .map((f) => ({
      id: f.id,
      name: f.name ?? "Untitled file",
      mimeType: f.mimeType ?? "",
      modifiedTime: f.modifiedTime ?? "",
      webViewLink: f.webViewLink ?? "",
      size: f.size ?? "",
    }));
}

export async function readDriveFilePreview(token: string, file: DriveFileSummary): Promise<string> {
  let url = "";
  if (file.mimeType === "application/vnd.google-apps.document") {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fplain`;
  } else if (file.mimeType === "application/vnd.google-apps.spreadsheet") {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fcsv`;
  } else if (file.mimeType.startsWith("text/") || file.mimeType === "application/json") {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  } else {
    return `Drive file "${file.name}" (${file.mimeType || "binary file"})\nLink: ${file.webViewLink}`;
  }
  const res = await googleFetch(url, token);
  const text = (await res.text()).slice(0, 4000).trim();
  return text || `(No readable text inside "${file.name}".)`;
}

// ------------------------------------------------------------------ Tasks
export interface TaskSummary {
  id: string;
  listId: string;
  title: string;
  notes: string;
  due: string;
  completed: boolean;
}

export async function listGoogleTasks(token: string, maxResults = 15): Promise<TaskSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
    showCompleted: "true",
    showHidden: "false",
  });
  const res = await googleFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?${params.toString()}`,
    token,
  );
  const data = (await res.json()) as {
    items?: {
      id?: string;
      title?: string;
      notes?: string;
      due?: string;
      status?: string;
    }[];
  };
  return (data.items ?? [])
    .filter((t): t is NonNullable<typeof t> & { id: string } => typeof t.id === "string")
    .map((t) => ({
      id: t.id,
      listId: "@default",
      title: t.title?.trim() || "(Untitled task)",
      notes: t.notes ?? "",
      due: t.due ?? "",
      completed: t.status === "completed",
    }));
}

export async function createGoogleTask(
  token: string,
  payload: { title: string; notes?: string; dueIso?: string },
): Promise<void> {
  await googleFetch("https://tasks.googleapis.com/tasks/v1/lists/@default/tasks", token, {
    method: "POST",
    body: JSON.stringify({
      title: payload.title.trim(),
      ...(payload.notes?.trim() ? { notes: payload.notes.trim() } : {}),
      ...(payload.dueIso ? { due: payload.dueIso } : {}),
    }),
  });
}

export async function toggleGoogleTask(
  token: string,
  payload: { listId: string; taskId: string; completed: boolean },
): Promise<void> {
  await googleFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(payload.listId)}/tasks/${encodeURIComponent(payload.taskId)}`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify({ status: payload.completed ? "completed" : "needsAction" }),
    },
  );
}

export async function deleteGoogleTask(
  token: string,
  listId: string,
  taskId: string,
): Promise<void> {
  await googleFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
    token,
    { method: "DELETE" },
  );
}

// --------------------------------------------------- Smart Chat Context
const GMAIL_RE = /\b(email|emails|gmail|inbox|mail|message|messages|sent me|unread|newsletter)\b/i;
const CALENDAR_RE =
  /\b(calendar|schedule|meeting|meetings|event|events|appointment|agenda|busy|free today|tomorrow|this week)\b/i;
const DRIVE_RE = /\b(drive|file|files|doc|docs|document|sheet|sheets|spreadsheet|folder|google doc)\b/i;
const TASKS_RE = /\b(task|tasks|google task|todo|to-do|to do|checklist|pending|due)\b/i;

/**
 * Fetches live ephemeral context from any enabled Google Workspace connectors
 * that match the user's question. Nothing returned here is persisted.
 */
export async function gatherWorkspaceContext(
  token: string | null,
  enabled: EnabledConnectors,
  userMessage: string,
): Promise<{ context: string; expired: boolean }> {
  if (!token || !userMessage.trim()) return { context: "", expired: false };

  const jobs: Promise<string>[] = [];
  let expired = false;

  const safe = (label: string, fn: () => Promise<string>) =>
    fn().catch((err: unknown) => {
      if (err instanceof WorkspaceAuthError) expired = true;
      return `(${label} could not be fetched right now.)`;
    });

  if (enabled.gmail && GMAIL_RE.test(userMessage)) {
    jobs.push(
      safe("Gmail", async () => {
        const items = await listGmailMessages(token, "", 6);
        if (items.length === 0) return "Gmail inbox: no recent messages found.";
        return [
          "Recent Gmail messages:",
          ...items.map(
            (m, i) =>
              `${i + 1}. From: ${m.from} | Subject: ${m.subject}${m.date ? ` | Date: ${m.date}` : ""}\n   Snippet: ${m.snippet}`,
          ),
        ].join("\n");
      }),
    );
  }

  if (enabled.calendar && CALENDAR_RE.test(userMessage)) {
    jobs.push(
      safe("Google Calendar", async () => {
        const events = await listCalendarEvents(token, 8);
        if (events.length === 0) return "Google Calendar: no upcoming events found.";
        return [
          "Upcoming Google Calendar events:",
          ...events.map(
            (ev, i) =>
              `${i + 1}. ${ev.summary} | Start: ${ev.start}${ev.end ? ` | End: ${ev.end}` : ""}${ev.location ? ` | Location: ${ev.location}` : ""}`,
          ),
        ].join("\n");
      }),
    );
  }

  if (enabled.drive && DRIVE_RE.test(userMessage)) {
    jobs.push(
      safe("Google Drive", async () => {
        const files = await listDriveFiles(token, "", 8);
        if (files.length === 0) return "Google Drive: no files found.";
        return [
          "Recent Google Drive files:",
          ...files.map(
            (f, i) =>
              `${i + 1}. ${f.name} (${f.mimeType || "file"})${f.modifiedTime ? ` | Updated: ${f.modifiedTime}` : ""}`,
          ),
        ].join("\n");
      }),
    );
  }

  if (enabled.tasks && TASKS_RE.test(userMessage)) {
    jobs.push(
      safe("Google Tasks", async () => {
        const tasks = await listGoogleTasks(token, 12);
        if (tasks.length === 0) return "Google Tasks: no tasks found.";
        return [
          "Google Tasks:",
          ...tasks.map(
            (t, i) =>
              `${i + 1}. [${t.completed ? "x" : " "}] ${t.title}${t.due ? ` (due ${t.due.slice(0, 10)})` : ""}${t.notes ? ` — ${t.notes.slice(0, 120)}` : ""}`,
          ),
        ].join("\n");
      }),
    );
  }

  if (jobs.length === 0) return { context: "", expired: false };
  const parts = await Promise.all(jobs);
  if (expired) return { context: "", expired: true };
  return { context: parts.join("\n\n").slice(0, 11_000), expired: false };
}

export function formatWorkspaceDate(iso: string, allDay = false): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (allDay) {
    return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function driveTypeLabel(mimeType: string): string {
  if (mimeType === "application/vnd.google-apps.document") return "Doc";
  if (mimeType === "application/vnd.google-apps.spreadsheet") return "Sheet";
  if (mimeType === "application/vnd.google-apps.presentation") return "Slides";
  if (mimeType === "application/vnd.google-apps.folder") return "Folder";
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType.startsWith("image/")) return "Image";
  if (mimeType.startsWith("text/")) return "Text";
  return "File";
}
