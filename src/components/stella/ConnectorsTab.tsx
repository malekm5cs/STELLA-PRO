import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Circle,
  ExternalLink,
  FolderOpen,
  ListTodo,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Unplug,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useFirebaseAuth } from "@/lib/firebase/auth-context";
import {
  WorkspaceAuthError,
  createCalendarEvent,
  createGoogleTask,
  deleteCalendarEvent,
  deleteGoogleTask,
  driveTypeLabel,
  formatWorkspaceDate,
  listCalendarEvents,
  listDriveFiles,
  listGmailMessages,
  listGoogleTasks,
  readDriveFilePreview,
  sendGmailMessage,
  toggleGoogleTask,
  type CalendarEventSummary,
  type ConnectorId,
  type DriveFileSummary,
  type EnabledConnectors,
  type GmailMessageSummary,
  type TaskSummary,
} from "@/lib/stella/workspace";
import { cn } from "@/lib/utils";
import { EASE_HEAVY, SPRING_TACTILE } from "./SignInGate";

const fieldClass =
  "stella-field w-full rounded-xl border border-input bg-background/40 px-3 py-2 text-base text-foreground placeholder:text-muted-foreground sm:text-sm";

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-4 shrink-0" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const APP_META: readonly {
  id: ConnectorId;
  label: string;
  description: string;
  icon: typeof Mail;
}[] = [
  { id: "gmail", label: "Gmail", description: "Read recent emails & send with confirmation", icon: Mail },
  {
    id: "calendar",
    label: "Calendar",
    description: "View upcoming events, add or remove",
    icon: Calendar,
  },
  { id: "drive", label: "Drive", description: "Search files & ask Stella about docs", icon: FolderOpen },
  { id: "tasks", label: "Tasks", description: "Check, add, complete & delete tasks", icon: ListTodo },
];

type PendingConfirm =
  | { kind: "sendEmail"; to: string; subject: string; body: string }
  | { kind: "createEvent"; summary: string; startIso: string; endIso: string; location: string }
  | { kind: "deleteEvent"; event: CalendarEventSummary }
  | { kind: "createTask"; title: string; notes: string; dueIso: string }
  | { kind: "toggleTask"; task: TaskSummary; completed: boolean }
  | { kind: "deleteTask"; task: TaskSummary };

function LoadingRows() {
  return (
    <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-14 animate-pulse rounded-xl bg-foreground/5" />
      ))}
    </div>
  );
}

function defaultEventRange() {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const toLocal = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return { start: toLocal(start), end: toLocal(end) };
}

function authNoticeMessage(error: unknown): string {
  const code =
    error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Connection cancelled. Click Sign in with Google whenever you're ready.";
  }
  if (code === "auth/popup-blocked") {
    return "Your browser blocked the sign-in popup. Please allow popups and try again.";
  }
  if (code === "auth/unauthorized-domain") {
    const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
    return `Domain "${host}" isn't authorized for Google sign-in yet.`;
  }
  return error instanceof Error
    ? error.message
    : "Could not connect Google Workspace. Please try again.";
}

type Props = {
  enabled: EnabledConnectors;
  onToggleConnector: (id: ConnectorId, next: boolean) => void;
  onAskAboutContent?: (prompt: string) => void;
};

export function ConnectorsTab({ enabled, onToggleConnector, onAskAboutContent }: Props) {
  const { workspaceToken, workspaceEmail, connectWorkspace, disconnectWorkspace, clearWorkspaceToken } =
    useFirebaseAuth();
  const prefersReduced = useReducedMotion() ?? false;
  const reduceMotion =
    prefersReduced ||
    (typeof document !== "undefined" && document.documentElement.dataset["motion"] === "reduced");

  const [connecting, setConnecting] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [activeApp, setActiveApp] = useState<ConnectorId>("gmail");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [emails, setEmails] = useState<GmailMessageSummary[]>([]);
  const [emailQuery, setEmailQuery] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");

  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [eventOpen, setEventOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [eventStart, setEventStart] = useState(() => defaultEventRange().start);
  const [eventEnd, setEventEnd] = useState(() => defaultEventRange().end);

  const [files, setFiles] = useState<DriveFileSummary[]>([]);
  const [driveQuery, setDriveQuery] = useState("");
  const [readingFileId, setReadingFileId] = useState<string | null>(null);

  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskNotes, setTaskNotes] = useState("");
  const [taskDue, setTaskDue] = useState("");

  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [executing, setExecuting] = useState(false);

  const loadApp = useCallback(
    async (app: ConnectorId, tokenOverride?: string) => {
      const token = tokenOverride ?? workspaceToken;
      if (!token) return;
      setLoading(true);
      setLoadError(null);
      setSessionExpired(false);
      try {
        if (app === "gmail") {
          setEmails(await listGmailMessages(token, emailQuery, 8));
        } else if (app === "calendar") {
          setEvents(await listCalendarEvents(token, 10));
        } else if (app === "drive") {
          setFiles(await listDriveFiles(token, driveQuery, 10));
        } else if (app === "tasks") {
          setTasks(await listGoogleTasks(token, 15));
        }
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          setSessionExpired(true);
          clearWorkspaceToken();
          setAuthNotice(err.message);
        } else {
          setLoadError(err instanceof Error ? err.message : "Could not load data from Google.");
        }
      } finally {
        setLoading(false);
      }
    },
    [workspaceToken, emailQuery, driveQuery, clearWorkspaceToken],
  );

  useEffect(() => {
    if (!workspaceToken) return;
    void loadApp(activeApp);
    // Only refetch automatically when switching tabs or freshly connecting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeApp, workspaceToken]);

  const handleConnect = async () => {
    setConnecting(true);
    setAuthNotice(null);
    setSessionExpired(false);
    try {
      const { accessToken } = await connectWorkspace();
      toast.success("Google Workspace connected");
      await loadApp(activeApp, accessToken);
    } catch (err) {
      setAuthNotice(authNoticeMessage(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectWorkspace();
    setEmails([]);
    setEvents([]);
    setFiles([]);
    setTasks([]);
    setLoadError(null);
    setAuthNotice(null);
    toast.success("Google Workspace disconnected");
  };

  const handleConfirmAction = async () => {
    if (!pending || !workspaceToken) return;
    setExecuting(true);
    try {
      if (pending.kind === "sendEmail") {
        await sendGmailMessage(workspaceToken, {
          to: pending.to,
          subject: pending.subject,
          body: pending.body,
        });
        toast.success(`Email sent to ${pending.to}`);
        setEmailTo("");
        setEmailSubject("");
        setEmailBody("");
        setComposeOpen(false);
        await loadApp("gmail");
      } else if (pending.kind === "createEvent") {
        await createCalendarEvent(workspaceToken, {
          summary: pending.summary,
          startIso: pending.startIso,
          endIso: pending.endIso,
          ...(pending.location ? { location: pending.location } : {}),
        });
        toast.success("Calendar event created");
        const nextRange = defaultEventRange();
        setEventTitle("");
        setEventLocation("");
        setEventStart(nextRange.start);
        setEventEnd(nextRange.end);
        setEventOpen(false);
        await loadApp("calendar");
      } else if (pending.kind === "deleteEvent") {
        await deleteCalendarEvent(workspaceToken, pending.event.id);
        toast.success("Calendar event deleted");
        await loadApp("calendar");
      } else if (pending.kind === "createTask") {
        await createGoogleTask(workspaceToken, {
          title: pending.title,
          ...(pending.notes ? { notes: pending.notes } : {}),
          ...(pending.dueIso ? { dueIso: pending.dueIso } : {}),
        });
        toast.success("Task added to Google Tasks");
        setTaskTitle("");
        setTaskNotes("");
        setTaskDue("");
        setTaskOpen(false);
        await loadApp("tasks");
      } else if (pending.kind === "toggleTask") {
        await toggleGoogleTask(workspaceToken, {
          listId: pending.task.listId,
          taskId: pending.task.id,
          completed: pending.completed,
        });
        toast.success(pending.completed ? "Task marked complete" : "Task reopened");
        await loadApp("tasks");
      } else if (pending.kind === "deleteTask") {
        await deleteGoogleTask(workspaceToken, pending.task.listId, pending.task.id);
        toast.success("Task deleted");
        await loadApp("tasks");
      }
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setSessionExpired(true);
        clearWorkspaceToken();
        setAuthNotice(err.message);
      } else {
        toast.error(err instanceof Error ? err.message : "Action failed. Please try again.");
      }
    } finally {
      setExecuting(false);
      setPending(null);
    }
  };

  const handleAskAboutFile = async (file: DriveFileSummary) => {
    if (!workspaceToken || !onAskAboutContent) return;
    setReadingFileId(file.id);
    try {
      const content = await readDriveFilePreview(workspaceToken, file);
      onAskAboutContent(
        `Please summarize and help me with this Google Drive file "${file.name}":\n\n${content}`,
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setSessionExpired(true);
        clearWorkspaceToken();
        setAuthNotice(err.message);
      } else {
        toast.error("Could not read this Drive file.");
      }
    } finally {
      setReadingFileId(null);
    }
  };

  if (!workspaceToken) {
    return (
      <motion.section
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: EASE_HEAVY }}
        className="space-y-4"
      >
        <div className="stella-settings-group space-y-4 p-5">
          <div className="space-y-1.5">
            <h4 className="text-sm font-medium text-foreground">Connect Google Workspace</h4>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Connect with your Google account so Stella can read recent emails, check your
              calendar, search Drive files, and manage Google Tasks. Stella always asks for
              confirmation before sending emails or modifying any data.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {APP_META.map((app, i) => {
              const Icon = app.icon;
              return (
                <motion.div
                  key={app.id}
                  initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{
                    duration: 0.38,
                    delay: reduceMotion ? 0 : 0.06 + i * 0.055,
                    ease: EASE_HEAVY,
                  }}
                  {...(!reduceMotion ? { whileHover: { y: -2 } } : {})}
                  className="flex items-start gap-3 rounded-xl border border-hairline bg-background/30 p-3 transition-colors hover:border-orb/35"
                >
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-foreground/5 text-orb">
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground">{app.label}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                      {app.description}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>

          <AnimatePresence initial={false}>
            {authNotice ? (
              <motion.p
                key="auth-notice"
                initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.24, ease: EASE_HEAVY }}
                className={cn(
                  "rounded-xl border px-3 py-2 text-xs",
                  sessionExpired
                    ? "border-orb/40 bg-orb/10 text-foreground"
                    : "border-hairline bg-background/40 text-muted-foreground",
                )}
              >
                {authNotice}
              </motion.p>
            ) : null}
          </AnimatePresence>

          <motion.button
            type="button"
            onClick={() => void handleConnect()}
            disabled={connecting}
            {...(!reduceMotion ? { whileHover: { scale: 1.02 }, whileTap: { scale: 0.97 } } : {})}
            transition={SPRING_TACTILE}
            className="flex h-10 w-full cursor-pointer items-center justify-center gap-2.5 rounded-full border border-input bg-white px-4 text-sm font-medium text-[#1f1f1f] transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 sm:w-auto"
          >
            <GoogleMark />
            <span>{connecting ? "Connecting…" : "Sign in with Google"}</span>
          </motion.button>

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Your access token stays only in memory while this tab is open and clears automatically
            when you sign out or refresh.
          </p>
        </div>
      </motion.section>
    );
  }

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: EASE_HEAVY }}
      className="space-y-4"
    >
      <section className="space-y-2">
        <div className="stella-settings-group space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <GoogleMark />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {workspaceEmail ?? "Google Workspace connected"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Connected in memory · asks before making changes
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="stella-btn"
                onClick={() => void handleConnect()}
                disabled={connecting}
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Reconnect
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="stella-btn"
                onClick={handleDisconnect}
              >
                <Unplug className="size-3.5" aria-hidden />
                Disconnect
              </Button>
            </div>
          </div>

          <div className="grid gap-2 border-t border-hairline pt-3 sm:grid-cols-2">
            {APP_META.map((app) => {
              const Icon = app.icon;
              return (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-background/25 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon className="size-3.5 shrink-0 text-orb" aria-hidden />
                    <span className="truncate text-xs font-medium text-foreground">
                      {app.label} in chat
                    </span>
                  </div>
                  <Switch
                    checked={enabled[app.id]}
                    onCheckedChange={(v) => onToggleConnector(app.id, v)}
                    aria-label={`Allow Stella to read ${app.label} in chat`}
                    className="stella-switch shrink-0 [&>span]:bg-foreground data-[state=checked]:[&>span]:bg-background"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Workspace apps">
            {APP_META.map((app) => {
              const Icon = app.icon;
              const selected = activeApp === app.id;
              return (
                <motion.button
                  key={app.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  {...(!reduceMotion ? { whileTap: { scale: 0.94 } } : {})}
                  onClick={() => setActiveApp(app.id)}
                  className={cn(
                    "relative z-10 flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                    selected
                      ? "border-orb/60 text-foreground"
                      : "border-hairline text-muted-foreground hover:text-foreground",
                  )}
                >
                  {selected ? (
                    <motion.span
                      layoutId="connector-subtab-pill"
                      transition={SPRING_TACTILE}
                      aria-hidden
                      className="absolute inset-0 -z-10 rounded-full bg-orb/15"
                    />
                  ) : null}
                  <Icon className="size-3.5" aria-hidden />
                  {app.label}
                </motion.button>
              );
            })}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="stella-btn"
            onClick={() => void loadApp(activeApp)}
            disabled={loading}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden />
            Refresh
          </Button>
        </div>

        <div className="stella-settings-group space-y-3 p-4">
          {loadError ? (
            <div className="rounded-xl border border-hairline bg-background/40 px-3 py-2.5 text-xs text-muted-foreground">
              {loadError}
            </div>
          ) : null}

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeApp}
              initial={reduceMotion ? false : { opacity: 0, y: 8, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -5, filter: "blur(3px)" }}
              transition={{ duration: reduceMotion ? 0.1 : 0.24, ease: EASE_HEAVY }}
            >
          {activeApp === "gmail" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <form
                  className="flex min-w-0 flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadApp("gmail");
                  }}
                >
                  <input
                    type="search"
                    value={emailQuery}
                    onChange={(e) => setEmailQuery(e.target.value)}
                    placeholder="Search Gmail…"
                    className={fieldClass}
                  />
                  <Button type="submit" variant="outline" size="sm" className="stella-btn shrink-0">
                    <Search className="size-3.5" aria-hidden />
                  </Button>
                </form>
                <Button
                  variant="outline"
                  size="sm"
                  className="stella-btn shrink-0"
                  onClick={() => setComposeOpen((v) => !v)}
                >
                  <Send className="size-3.5" aria-hidden />
                  Compose
                </Button>
              </div>

              <AnimatePresence initial={false}>
                {composeOpen ? (
                  <motion.form
                    key="compose-form"
                    initial={reduceMotion ? false : { opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: reduceMotion ? 0.1 : 0.24, ease: EASE_HEAVY }}
                    className="space-y-2 rounded-xl border border-hairline bg-background/35 p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!emailTo.trim() || !emailSubject.trim()) return;
                      setPending({
                        kind: "sendEmail",
                        to: emailTo.trim(),
                        subject: emailSubject.trim(),
                        body: emailBody,
                      });
                    }}
                  >
                    <input
                      type="email"
                      required
                      value={emailTo}
                      onChange={(e) => setEmailTo(e.target.value)}
                      placeholder="Recipient email"
                      className={fieldClass}
                    />
                    <input
                      type="text"
                      required
                      value={emailSubject}
                      onChange={(e) => setEmailSubject(e.target.value)}
                      placeholder="Subject"
                      className={fieldClass}
                    />
                    <textarea
                      rows={3}
                      value={emailBody}
                      onChange={(e) => setEmailBody(e.target.value)}
                      placeholder="Write your email…"
                      className={fieldClass}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="stella-btn"
                        onClick={() => setComposeOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" className="stella-btn">
                        Review & send
                      </Button>
                    </div>
                  </motion.form>
                ) : null}
              </AnimatePresence>

              {loading ? (
                <LoadingRows />
              ) : emails.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No emails match your inbox view.
                </p>
              ) : (
                <ul className="space-y-2">
                  {emails.map((msg, idx) => (
                    <motion.li
                      key={msg.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: reduceMotion ? 0 : idx * 0.03,
                        ease: EASE_HEAVY,
                      }}
                      className="rounded-xl border border-hairline bg-background/25 p-3 transition-colors hover:border-orb/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-medium text-foreground">{msg.subject}</p>
                        {onAskAboutContent ? (
                          <motion.button
                            type="button"
                            {...(!reduceMotion ? { whileHover: { x: 1 }, whileTap: { scale: 0.94 } } : {})}
                            onClick={() =>
                              onAskAboutContent(
                                `Summarize this email from ${msg.from} with subject "${msg.subject}": ${msg.snippet}`,
                              )
                            }
                            className="shrink-0 cursor-pointer text-[11px] text-orb hover:underline"
                          >
                            Ask Stella
                          </motion.button>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{msg.from}</p>
                      {msg.snippet ? (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground/90">
                          {msg.snippet}
                        </p>
                      ) : null}
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {activeApp === "calendar" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Upcoming events on your primary calendar</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="stella-btn shrink-0"
                  onClick={() => setEventOpen((v) => !v)}
                >
                  <Plus className="size-3.5" aria-hidden />
                  New event
                </Button>
              </div>

              <AnimatePresence initial={false}>
                {eventOpen ? (
                  <motion.form
                    key="event-form"
                    initial={reduceMotion ? false : { opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: reduceMotion ? 0.1 : 0.24, ease: EASE_HEAVY }}
                    className="space-y-2 rounded-xl border border-hairline bg-background/35 p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const s = new Date(eventStart);
                      const en = new Date(eventEnd);
                      if (!eventTitle.trim() || Number.isNaN(s.getTime()) || Number.isNaN(en.getTime())) {
                        return;
                      }
                      if (en <= s) {
                        toast.error("End time must be after the start time.");
                        return;
                      }
                      setPending({
                        kind: "createEvent",
                        summary: eventTitle.trim(),
                        startIso: s.toISOString(),
                        endIso: en.toISOString(),
                        location: eventLocation.trim(),
                      });
                    }}
                  >
                    <input
                      type="text"
                      required
                      value={eventTitle}
                      onChange={(e) => setEventTitle(e.target.value)}
                      placeholder="Event title"
                      className={fieldClass}
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="space-y-1 text-[11px] text-muted-foreground">
                        <span>Start</span>
                        <input
                          type="datetime-local"
                          required
                          value={eventStart}
                          onChange={(e) => setEventStart(e.target.value)}
                          className={fieldClass}
                        />
                      </label>
                      <label className="space-y-1 text-[11px] text-muted-foreground">
                        <span>End</span>
                        <input
                          type="datetime-local"
                          required
                          value={eventEnd}
                          onChange={(e) => setEventEnd(e.target.value)}
                          className={fieldClass}
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      value={eventLocation}
                      onChange={(e) => setEventLocation(e.target.value)}
                      placeholder="Location (optional)"
                      className={fieldClass}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="stella-btn"
                        onClick={() => setEventOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" className="stella-btn">
                        Review & create
                      </Button>
                    </div>
                  </motion.form>
                ) : null}
              </AnimatePresence>

              {loading ? (
                <LoadingRows />
              ) : events.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No upcoming events on your calendar.
                </p>
              ) : (
                <ul className="space-y-2">
                  {events.map((ev, idx) => (
                    <motion.li
                      key={ev.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: reduceMotion ? 0 : idx * 0.03,
                        ease: EASE_HEAVY,
                      }}
                      className="flex items-start justify-between gap-3 rounded-xl border border-hairline bg-background/25 p-3 transition-colors hover:border-orb/30"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{ev.summary}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatWorkspaceDate(ev.start, ev.allDay)}
                          {ev.location ? ` · ${ev.location}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {ev.htmlLink ? (
                          <motion.a
                            {...(!reduceMotion ? { whileHover: { scale: 1.1 }, whileTap: { scale: 0.9 } } : {})}
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${ev.summary} in Google Calendar`}
                            className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                          >
                            <ExternalLink className="size-3.5" aria-hidden />
                          </motion.a>
                        ) : null}
                        <motion.button
                          type="button"
                          {...(!reduceMotion ? { whileHover: { scale: 1.1 }, whileTap: { scale: 0.88 } } : {})}
                          onClick={() => setPending({ kind: "deleteEvent", event: ev })}
                          aria-label={`Delete ${ev.summary}`}
                          className="grid size-7 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </motion.button>
                      </div>
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {activeApp === "drive" ? (
            <div className="space-y-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadApp("drive");
                }}
              >
                <input
                  type="search"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder="Search Drive files…"
                  className={fieldClass}
                />
                <Button type="submit" variant="outline" size="sm" className="stella-btn shrink-0">
                  <Search className="size-3.5" aria-hidden />
                </Button>
              </form>

              {loading ? (
                <LoadingRows />
              ) : files.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No Google Drive files matched.
                </p>
              ) : (
                <ul className="space-y-2">
                  {files.map((file, idx) => (
                    <motion.li
                      key={file.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: reduceMotion ? 0 : idx * 0.03,
                        ease: EASE_HEAVY,
                      }}
                      className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-background/25 p-3 transition-colors hover:border-orb/30"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {driveTypeLabel(file.mimeType)}
                          {file.modifiedTime ? ` · Updated ${formatWorkspaceDate(file.modifiedTime, true)}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {onAskAboutContent ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="stella-btn h-7 px-2.5 text-[11px]"
                            disabled={readingFileId === file.id}
                            onClick={() => void handleAskAboutFile(file)}
                          >
                            <Sparkles className="size-3" aria-hidden />
                            {readingFileId === file.id ? "Reading…" : "Ask"}
                          </Button>
                        ) : null}
                        {file.webViewLink ? (
                          <motion.a
                            {...(!reduceMotion ? { whileHover: { scale: 1.1 }, whileTap: { scale: 0.9 } } : {})}
                            href={file.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${file.name} in Google Drive`}
                            className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                          >
                            <ExternalLink className="size-3.5" aria-hidden />
                          </motion.a>
                        ) : null}
                      </div>
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {activeApp === "tasks" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Your default Google Tasks list</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="stella-btn shrink-0"
                  onClick={() => setTaskOpen((v) => !v)}
                >
                  <Plus className="size-3.5" aria-hidden />
                  New task
                </Button>
              </div>

              <AnimatePresence initial={false}>
                {taskOpen ? (
                  <motion.form
                    key="task-form"
                    initial={reduceMotion ? false : { opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: reduceMotion ? 0.1 : 0.24, ease: EASE_HEAVY }}
                    className="space-y-2 rounded-xl border border-hairline bg-background/35 p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!taskTitle.trim()) return;
                      const dueIso = taskDue ? new Date(`${taskDue}T00:00:00.000Z`).toISOString() : "";
                      setPending({
                        kind: "createTask",
                        title: taskTitle.trim(),
                        notes: taskNotes.trim(),
                        dueIso,
                      });
                    }}
                  >
                    <input
                      type="text"
                      required
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Task title"
                      className={fieldClass}
                    />
                    <input
                      type="text"
                      value={taskNotes}
                      onChange={(e) => setTaskNotes(e.target.value)}
                      placeholder="Notes (optional)"
                      className={fieldClass}
                    />
                    <input
                      type="date"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                      className={fieldClass}
                      aria-label="Due date"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="stella-btn"
                        onClick={() => setTaskOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" className="stella-btn">
                        Review & add
                      </Button>
                    </div>
                  </motion.form>
                ) : null}
              </AnimatePresence>

              {loading ? (
                <LoadingRows />
              ) : tasks.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No tasks in your list yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {tasks.map((task, idx) => (
                    <motion.li
                      key={task.id}
                      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: reduceMotion ? 0 : idx * 0.03,
                        ease: EASE_HEAVY,
                      }}
                      className="flex items-start justify-between gap-2.5 rounded-xl border border-hairline bg-background/25 p-3 transition-colors hover:border-orb/30"
                    >
                      <motion.button
                        type="button"
                        {...(!reduceMotion ? { whileTap: { scale: 0.82 } } : {})}
                        onClick={() =>
                          setPending({ kind: "toggleTask", task, completed: !task.completed })
                        }
                        aria-label={
                          task.completed
                            ? `Reopen task ${task.title}`
                            : `Complete task ${task.title}`
                        }
                        className="mt-0.5 shrink-0 cursor-pointer text-muted-foreground hover:text-orb"
                      >
                        {task.completed ? (
                          <CheckCircle2 className="size-4 text-orb" aria-hidden />
                        ) : (
                          <Circle className="size-4" aria-hidden />
                        )}
                      </motion.button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-sm",
                            task.completed
                              ? "text-muted-foreground line-through"
                              : "text-foreground",
                          )}
                        >
                          {task.title}
                        </p>
                        {task.due || task.notes ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {task.due ? `Due ${task.due.slice(0, 10)}` : ""}
                            {task.due && task.notes ? " · " : ""}
                            {task.notes}
                          </p>
                        ) : null}
                      </div>
                      <motion.button
                        type="button"
                        {...(!reduceMotion ? { whileHover: { scale: 1.1 }, whileTap: { scale: 0.88 } } : {})}
                        onClick={() => setPending({ kind: "deleteTask", task })}
                        aria-label={`Delete task ${task.title}`}
                        className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </motion.button>
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "sendEmail"
                ? "Send this email?"
                : pending?.kind === "createEvent"
                  ? "Create this calendar event?"
                  : pending?.kind === "deleteEvent"
                    ? "Delete this calendar event?"
                    : pending?.kind === "createTask"
                      ? "Add this Google Task?"
                      : pending?.kind === "toggleTask"
                        ? pending.completed
                          ? "Mark task complete?"
                          : "Reopen this task?"
                        : pending?.kind === "deleteTask"
                          ? "Delete this task?"
                          : "Confirm action"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "sendEmail"
                ? `To: ${pending.to}\nSubject: ${pending.subject}${pending.body ? `\n\n${pending.body.slice(0, 220)}` : ""}`
                : pending?.kind === "createEvent"
                  ? `"${pending.summary}" from ${formatWorkspaceDate(pending.startIso)} to ${formatWorkspaceDate(pending.endIso)}${pending.location ? ` at ${pending.location}` : ""}.`
                  : pending?.kind === "deleteEvent"
                    ? `"${pending.event.summary}" (${formatWorkspaceDate(pending.event.start, pending.event.allDay)}) will be removed from your primary calendar.`
                    : pending?.kind === "createTask"
                      ? `"${pending.title}" will be added to your default Google Tasks list${pending.dueIso ? ` (due ${pending.dueIso.slice(0, 10)})` : ""}.`
                      : pending?.kind === "toggleTask"
                        ? `"${pending.task.title}" will be marked as ${pending.completed ? "completed" : "not completed"}.`
                        : pending?.kind === "deleteTask"
                          ? `"${pending.task.title}" will be permanently deleted from Google Tasks.`
                          : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={executing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleConfirmAction()} disabled={executing}>
              {executing ? "Working…" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </motion.div>
  );
}
