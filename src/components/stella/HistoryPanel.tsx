import { useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  History,
  Link2,
  LogOut,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  SearchX,
  Settings,
  Trash2,
  X,
} from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  groupThreads,
  messageCountLabel,
  relativeTime,
  TITLE_MAX_LENGTH,
} from "@/lib/stella/history";
import type { AccountProfile, ThreadSummary } from "@/lib/stella/history.types";
import { cn } from "@/lib/utils";

const EASE_HEAVY = [0.16, 1, 0.3, 1] as const;
const SPRING_TACTILE = {
  type: "spring" as const,
  stiffness: 320,
  damping: 24,
  mass: 1.0,
};

type FilterTab = "all" | "pinned" | "today";
type SortMode = "recent" | "messages" | "alpha";

const historyBtnVariants = {
  rest: { y: 0, scale: 1 },
  hover: { y: -2, scale: 1.06, transition: SPRING_TACTILE },
  tap: { y: 1, scale: 0.91, transition: { type: "spring" as const, stiffness: 520, damping: 24 } },
};

const historyIconVariants = {
  rest: { rotate: 0, scale: 1, transition: { duration: 0.45, ease: EASE_HEAVY } },
  hover: { rotate: -360, scale: 1.12, transition: { duration: 0.65, ease: EASE_HEAVY } },
  tap: {
    rotate: -52,
    scale: 0.86,
    transition: { type: "spring" as const, stiffness: 480, damping: 20 },
  },
};

const historyGlowVariants = {
  rest: { opacity: 0, scale: 0.96, transition: { duration: 0.28 } },
  hover: { opacity: 0.85, scale: 1.02, transition: { duration: 0.25 } },
  tap: { opacity: 1, scale: 0.96, transition: { duration: 0.12 } },
};

const historySheenVariants = {
  rest: { x: "-160%", transition: { duration: 0 } },
  hover: { x: "360%", transition: { duration: 0.68, ease: EASE_HEAVY } },
  tap: { x: "360%", transition: { duration: 0.2 } },
};

/** Tactile animated History trigger pill: rewind-spins icon, lifts & glows on hover, compresses on press. */
export function AnimatedHistoryButton({
  count,
  active = false,
  reduceMotion = false,
  onClick,
  className,
}: {
  count: number;
  active?: boolean;
  reduceMotion?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <motion.button
      type="button"
      aria-label="Open chat history"
      aria-expanded={active}
      data-tour="history"
      onClick={onClick}
      initial={reduceMotion ? false : "rest"}
      animate="rest"
      {...(!reduceMotion ? { whileHover: "hover", whileTap: "tap", variants: historyBtnVariants } : {})}
      className={cn(
        "stella-history-btn group relative flex h-9 cursor-pointer items-center gap-2 overflow-hidden rounded-full border border-white/[0.16] bg-gradient-to-b from-[#1a1a20]/92 to-[#09090c]/94 px-3.5 text-xs font-medium text-white/85 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl transition-[border-color,color,box-shadow] duration-200 hover:border-white/[0.38] hover:text-white hover:shadow-[0_12px_30px_-6px_rgba(0,0,0,0.85),0_0_22px_-6px_color-mix(in_oklab,var(--orb-c)_55%,transparent),inset_0_1px_0_rgba(255,255,255,0.34)] active:border-white/[0.5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        active && "border-white/[0.4] text-white",
        className,
      )}
    >
      {/* Top specular highlight */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent opacity-65 transition-opacity duration-300 group-hover:opacity-100"
      />

      {/* Ambient glow bloom on hover/press */}
      <motion.span
        aria-hidden
        {...(!reduceMotion ? { variants: historyGlowVariants } : {})}
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background:
            "radial-gradient(circle at 50% 0%, color-mix(in oklab, var(--orb-c) 48%, rgba(255,255,255,0.28)), transparent 74%)",
        }}
      />

      {/* Liquid sheen sweep on hover */}
      {!reduceMotion ? (
        <motion.span
          aria-hidden
          variants={historySheenVariants}
          className="pointer-events-none absolute inset-y-[-25%] w-10 -skew-x-20 bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      ) : null}

      {/* Rewind-spinning History icon */}
      <motion.span
        aria-hidden
        {...(!reduceMotion ? { variants: historyIconVariants } : {})}
        className="relative inline-flex"
      >
        <History className="size-4" />
      </motion.span>

      <span className="stella-history-label relative tracking-[0.01em]">History</span>

      <AnimatePresence mode="wait">
        {count > 0 ? (
          <motion.span
            key={count}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.25, ease: EASE_HEAVY }}
            className="stella-history-label relative grid h-[18px] min-w-[18px] place-items-center rounded-full border border-white/[0.16] bg-white/[0.1] px-1 text-[10px] font-semibold tabular-nums text-white/90 transition-colors group-hover:border-white/[0.3] group-hover:bg-white/[0.16]"
          >
            {count > 99 ? "99+" : count}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.button>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  threads: ThreadSummary[];
  activeThreadId: string;
  account: AccountProfile;
  reduceMotion?: boolean;
  hasActiveMessages?: boolean;
  onNewChat: () => void;
  onDeleteThread: (threadId: string) => void;
  onRenameThread: (threadId: string, title: string) => void;
  onPinThread: (threadId: string, pinned: boolean) => void;
  onSignOut: () => void;
  onOpenSettings?: () => void;
  onExportActive?: () => void;
  onClearActive?: () => void;
};

const iconButton =
  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-white/55 transition-all hover:bg-white/[0.08] hover:text-white active:scale-92 focus-visible:outline-2 focus-visible:outline-ring";

function isSameDay(iso: string, ref: Date): boolean {
  const date = new Date(iso);
  return (
    date.getFullYear() === ref.getFullYear() &&
    date.getMonth() === ref.getMonth() &&
    date.getDate() === ref.getDate()
  );
}

function sortLabel(mode: SortMode): string {
  switch (mode) {
    case "messages":
      return "Longest";
    case "alpha":
      return "A–Z";
    default:
      return "Recent";
  }
}

export function HistoryPanel({
  open,
  onOpenChange,
  threads,
  activeThreadId,
  account,
  reduceMotion = false,
  hasActiveMessages = false,
  onNewChat,
  onDeleteThread,
  onRenameThread,
  onPinThread,
  onSignOut,
  onOpenSettings,
  onExportActive,
  onClearActive,
}: Props) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [sort, setSort] = useState<SortMode>("recent");
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<ThreadSummary | null>(null);
  const [clearingActive, setClearingActive] = useState(false);
  const keepFocusRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const now = new Date();
  const todayKey = now.toDateString();
  const pinnedCount = useMemo(() => threads.filter((t) => t.pinned).length, [threads]);
  const todayCount = useMemo(
    () => threads.filter((t) => isSameDay(t.updatedAt, new Date(todayKey))).length,
    [threads, todayKey],
  );

  const filteredThreads = useMemo(() => {
    let list = threads;
    if (filter === "pinned") list = list.filter((t) => t.pinned);
    else if (filter === "today") list = list.filter((t) => isSameDay(t.updatedAt, new Date()));

    if (sort === "recent") return list;
    const copy = [...list];
    if (sort === "messages") {
      copy.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.messageCount - a.messageCount);
    } else if (sort === "alpha") {
      copy.sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || a.title.localeCompare(b.title),
      );
    }
    return copy;
  }, [threads, filter, sort]);

  const groups = useMemo(() => {
    if (sort === "recent") return groupThreads(filteredThreads, search, new Date());
    const needle = search.trim().toLowerCase();
    const matched = needle
      ? filteredThreads.filter(
          (t) =>
            t.title.toLowerCase().includes(needle) || t.preview.toLowerCase().includes(needle),
        )
      : filteredThreads;
    if (matched.length === 0) return [];
    const pinned = matched.filter((t) => t.pinned);
    const rest = matched.filter((t) => !t.pinned);
    const out = [];
    if (pinned.length > 0) out.push({ label: "Pinned", threads: pinned });
    if (rest.length > 0) {
      out.push({
        label: sort === "messages" ? "Most messages" : "Alphabetical",
        threads: rest,
      });
    }
    return out;
  }, [filteredThreads, search, sort]);

  const shown = groups.reduce((total, group) => total + group.threads.length, 0);

  const saveRename = (event: FormEvent) => {
    event.preventDefault();
    if (!renaming) return;
    const title = renaming.title.trim();
    const current = threads.find((thread) => thread.id === renaming.id);
    if (title && current && title !== current.title) onRenameThread(renaming.id, title);
    setRenaming(null);
  };

  const copyThreadLink = async (thread: ThreadSummary) => {
    try {
      const url = `${window.location.origin}/chat/${thread.id}`;
      await navigator.clipboard.writeText(url);
      toast.success("Conversation link copied");
    } catch {
      toast.error("Couldn't copy link");
    }
  };

  const copyThreadTitle = async (thread: ThreadSummary) => {
    try {
      await navigator.clipboard.writeText(thread.title);
      toast.success("Title copied");
    } catch {
      toast.error("Couldn't copy title");
    }
  };

  let rowIndex = 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="stella-history-panel w-full gap-0 border-r border-white/[0.1] bg-[#08080a]/94 p-0 text-white shadow-[24px_0_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:max-w-[26rem]"
      >
        {/* Top anodized accent hairline */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
        />

        {/* Header */}
        <SheetHeader className="stella-settings-header space-y-0 px-5 pb-3.5 pt-6 text-left">
          <div className="flex items-start justify-between gap-3 pr-7">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-white/45">
                Workspace
              </p>
              <div className="mt-1 flex items-center gap-2.5">
                <SheetTitle className="text-[1.45rem] font-semibold tracking-[-0.03em] text-white">
                  Conversations
                </SheetTitle>
                {threads.length > 0 ? (
                  <span
                    className="rounded-full border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium tabular-nums text-white/75"
                    aria-label={`${threads.length} saved`}
                  >
                    {threads.length}
                  </span>
                ) : null}
              </div>
              <SheetDescription className="mt-1 text-xs text-white/48">
                Synced privately across all your devices
                {pinnedCount > 0 ? ` · ${pinnedCount} pinned` : ""}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        {/* Search + New CTA */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-4 pb-3">
          <div className="relative min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40"
              aria-hidden
            />
            <input
              ref={searchInputRef}
              type="text"
              role="searchbox"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && search) {
                  e.stopPropagation();
                  setSearch("");
                }
              }}
              placeholder="Search chats…"
              aria-label="Search conversations"
              className="h-10 w-full rounded-xl border border-white/[0.12] bg-white/[0.04] pl-9 pr-9 text-sm text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] outline-hidden transition-all placeholder:text-white/35 focus:border-white/40 focus:bg-white/[0.065] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.06)]"
            />
            {search ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className={cn(iconButton, "absolute right-1 top-1/2 size-7 -translate-y-1/2")}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
          <motion.button
            type="button"
            onClick={onNewChat}
            aria-label="New conversation"
            {...(!reduceMotion
              ? { whileHover: { scale: 1.03, y: -0.5 }, whileTap: { scale: 0.95 } }
              : {})}
            transition={SPRING_TACTILE}
            className="group flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-b from-white via-[#f3f3f5] to-[#e0e0e6] px-3.5 text-xs font-semibold text-[#09090b] shadow-[0_8px_24px_-8px_rgba(255,255,255,0.45),inset_0_1px_0_rgba(255,255,255,1)] transition-shadow hover:shadow-[0_10px_30px_-6px_rgba(255,255,255,0.62),inset_0_1px_0_rgba(255,255,255,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Plus
              className="size-4 transition-transform duration-300 ease-out group-hover:rotate-90"
              aria-hidden
            />
            <span>New</span>
          </motion.button>
        </div>

        {/* Filter Tabs + Sort Dropdown */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 pb-3">
          <div
            role="tablist"
            aria-label="Filter conversations"
            className="inline-flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-0.5"
          >
            {(
              [
                { id: "all", label: "All", count: threads.length },
                { id: "pinned", label: "Pinned", count: pinnedCount },
                { id: "today", label: "Today", count: todayCount },
              ] as const
            ).map((item) => {
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    "relative z-10 flex h-7 cursor-pointer items-center gap-1 rounded-[9px] px-2.5 text-[11px] font-medium transition-colors",
                    active ? "text-[#09090b]" : "text-white/55 hover:text-white/85",
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="history-filter-pill"
                      transition={SPRING_TACTILE}
                      className="absolute inset-0 -z-10 rounded-[9px] bg-white shadow-[0_2px_10px_rgba(255,255,255,0.2)]"
                    />
                  ) : null}
                  <span>{item.label}</span>
                  {item.count > 0 ? (
                    <span
                      className={cn(
                        "tabular-nums text-[10px]",
                        active ? "text-black/55" : "text-white/38",
                      )}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Sort conversations"
                className="flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[11px] font-medium text-white/62 transition-colors hover:border-white/[0.2] hover:bg-white/[0.07] hover:text-white"
              >
                <ArrowUpDown className="size-3" aria-hidden />
                <span>{sortLabel(sort)}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-44 border-white/[0.12] bg-[#111115]/96 text-white backdrop-blur-xl"
            >
              <DropdownMenuLabel className="text-[10px] uppercase tracking-[0.14em] text-white/45">
                Sort by
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={sort}
                onValueChange={(value) => setSort(value as SortMode)}
              >
                <DropdownMenuRadioItem value="recent" className="text-xs focus:bg-white/10">
                  Most recent
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="messages" className="text-xs focus:bg-white/10">
                  Most messages
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="alpha" className="text-xs focus:bg-white/10">
                  Alphabetical (A–Z)
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Thread list */}
        <nav
          aria-label="Chat history"
          className="stella-history-list min-h-0 flex-1 overflow-y-auto px-3 py-2"
        >
          {threads.length === 0 ? (
            <div className="grid h-full min-h-44 place-content-center px-6 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-white/[0.1] bg-white/[0.04] text-white/70">
                <MessageSquareText className="size-5" aria-hidden />
              </span>
              <p className="mt-4 text-sm font-medium text-white">No conversations yet</p>
              <p className="mt-1 text-xs leading-relaxed text-white/48">
                Start a new chat and it will stay synced here.
              </p>
            </div>
          ) : shown === 0 ? (
            <div className="grid h-full min-h-44 place-content-center px-6 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-white/[0.1] bg-white/[0.04] text-white/70">
                <SearchX className="size-5" aria-hidden />
              </span>
              <p className="mt-4 text-sm font-medium text-white">
                {search.trim()
                  ? `Nothing matches “${search.trim()}”`
                  : filter === "pinned"
                    ? "No pinned conversations"
                    : "No conversations today"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/48">
                {search.trim()
                  ? "Try a different keyword or clear the filter."
                  : filter === "pinned"
                    ? "Pin any conversation to keep it at the top."
                    : "Switch back to All to browse earlier chats."}
              </p>
              {(filter !== "all" || search) ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    setSearch("");
                  }}
                  className="mx-auto mt-3 cursor-pointer rounded-full border border-white/[0.14] bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/[0.1] hover:text-white"
                >
                  Reset filters
                </button>
              ) : null}
            </div>
          ) : (
            groups.map((group) => (
              <section key={group.label} aria-label={group.label} className="mb-3">
                <h3 className="flex items-center gap-1.5 px-2.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/42">
                  {group.label === "Pinned" ? <Pin className="size-3" aria-hidden /> : null}
                  <span>{group.label}</span>
                  <span className="tabular-nums text-white/28">{group.threads.length}</span>
                </h3>
                <div className="space-y-1">
                  {group.threads.map((thread) => {
                    const active = thread.id === activeThreadId;
                    const index = rowIndex++;
                    const editing = renaming?.id === thread.id;
                    return (
                      <div
                        key={thread.id}
                        style={{ "--i": index } as CSSProperties}
                        data-active={active}
                        className={cn(
                          "stella-history-row group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-2xl border transition-all duration-200",
                          active
                            ? "border-white/[0.2] bg-gradient-to-r from-white/[0.1] via-white/[0.06] to-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                            : "border-transparent bg-transparent hover:border-white/[0.08] hover:bg-white/[0.04]",
                        )}
                      >
                        {/* Active left glow accent bar */}
                        {active ? (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute left-0 top-3 bottom-3 w-[2.5px] rounded-full"
                            style={{
                              background: "var(--orb-c)",
                              boxShadow: "0 0 12px var(--orb-c)",
                            }}
                          />
                        ) : null}

                        {editing ? (
                          <form
                            onSubmit={saveRename}
                            className="col-span-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1 p-1.5"
                          >
                            <input
                              autoFocus
                              value={renaming.title}
                              maxLength={TITLE_MAX_LENGTH}
                              aria-label="Conversation name"
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) =>
                                setRenaming({ id: thread.id, title: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  e.stopPropagation();
                                  setRenaming(null);
                                }
                              }}
                              className="h-9 min-w-0 rounded-xl border border-white/25 bg-white/[0.06] px-3 text-sm text-white outline-hidden focus:border-white/50"
                            />
                            <button type="submit" aria-label="Save name" className={iconButton}>
                              <Check className="size-4" aria-hidden />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel renaming"
                              onClick={() => setRenaming(null)}
                              className={iconButton}
                            >
                              <X className="size-4" aria-hidden />
                            </button>
                          </form>
                        ) : (
                          <>
                            <Link
                              to="/chat/$threadId"
                              params={{ threadId: thread.id }}
                              onClick={() => onOpenChange(false)}
                              className="min-w-0 rounded-2xl py-2.5 pl-3.5 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-current={active ? "page" : undefined}
                            >
                              <span className="flex items-center gap-1.5">
                                {thread.pinned ? (
                                  <Pin
                                    className="size-3 shrink-0 text-white/55"
                                    aria-hidden
                                  />
                                ) : null}
                                <span
                                  className={cn(
                                    "truncate text-sm font-medium",
                                    active ? "text-white" : "text-white/90 group-hover:text-white",
                                  )}
                                >
                                  {thread.title}
                                </span>
                              </span>
                              <span className="mt-0.5 block truncate text-xs text-white/46">
                                {thread.preview || "No messages yet"}
                              </span>
                              <span className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-white/38">
                                <span>{relativeTime(thread.updatedAt, now)}</span>
                                <span aria-hidden>·</span>
                                <span className="tabular-nums">
                                  {messageCountLabel(thread.messageCount)}
                                </span>
                              </span>
                            </Link>

                            <div className="mr-1.5 flex items-center gap-0.5">
                              {/* Quick Pin toggle on hover */}
                              <button
                                type="button"
                                aria-label={thread.pinned ? "Unpin conversation" : "Pin conversation"}
                                title={thread.pinned ? "Unpin" : "Pin to top"}
                                onClick={() => onPinThread(thread.id, !thread.pinned)}
                                className={cn(
                                  iconButton,
                                  "size-7 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100",
                                  thread.pinned && "opacity-75",
                                )}
                              >
                                {thread.pinned ? (
                                  <PinOff className="size-3.5" aria-hidden />
                                ) : (
                                  <Pin className="size-3.5" aria-hidden />
                                )}
                              </button>

                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  aria-label={`Options for ${thread.title}`}
                                  className={cn(iconButton, "size-7")}
                                >
                                  <MoreHorizontal className="size-4" aria-hidden />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-48 border-white/[0.12] bg-[#111115]/96 text-white shadow-[0_18px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl"
                                  onCloseAutoFocus={(e) => {
                                    if (!keepFocusRef.current) return;
                                    keepFocusRef.current = false;
                                    e.preventDefault();
                                  }}
                                >
                                  {!active ? (
                                    <DropdownMenuItem
                                      className="text-xs focus:bg-white/10"
                                      onSelect={() => {
                                        onOpenChange(false);
                                        void navigate({
                                          to: "/chat/$threadId",
                                          params: { threadId: thread.id },
                                        });
                                      }}
                                    >
                                      <ExternalLink className="size-3.5" aria-hidden />
                                      Open conversation
                                    </DropdownMenuItem>
                                  ) : null}
                                  <DropdownMenuItem
                                    className="text-xs focus:bg-white/10"
                                    onSelect={() => {
                                      keepFocusRef.current = true;
                                      setRenaming({ id: thread.id, title: thread.title });
                                    }}
                                  >
                                    <Pencil className="size-3.5" aria-hidden />
                                    Rename
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-xs focus:bg-white/10"
                                    onSelect={() => onPinThread(thread.id, !thread.pinned)}
                                  >
                                    {thread.pinned ? (
                                      <PinOff className="size-3.5" aria-hidden />
                                    ) : (
                                      <Pin className="size-3.5" aria-hidden />
                                    )}
                                    {thread.pinned ? "Unpin" : "Pin to top"}
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator className="bg-white/[0.08]" />
                                  <DropdownMenuItem
                                    className="text-xs focus:bg-white/10"
                                    onSelect={() => void copyThreadLink(thread)}
                                  >
                                    <Link2 className="size-3.5" aria-hidden />
                                    Copy link
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-xs focus:bg-white/10"
                                    onSelect={() => void copyThreadTitle(thread)}
                                  >
                                    <Copy className="size-3.5" aria-hidden />
                                    Copy title
                                  </DropdownMenuItem>
                                  {active && onExportActive && hasActiveMessages ? (
                                    <DropdownMenuItem
                                      className="text-xs focus:bg-white/10"
                                      onSelect={onExportActive}
                                    >
                                      <Download className="size-3.5" aria-hidden />
                                      Export as .txt
                                    </DropdownMenuItem>
                                  ) : null}
                                  {active && onClearActive && hasActiveMessages ? (
                                    <DropdownMenuItem
                                      className="text-xs focus:bg-white/10"
                                      onSelect={() => {
                                        keepFocusRef.current = true;
                                        setClearingActive(true);
                                      }}
                                    >
                                      <Eraser className="size-3.5" aria-hidden />
                                      Clear messages
                                    </DropdownMenuItem>
                                  ) : null}
                                  <DropdownMenuSeparator className="bg-white/[0.08]" />
                                  <DropdownMenuItem
                                    className="text-xs text-destructive focus:bg-destructive/15 focus:text-destructive [&_svg]:text-destructive"
                                    onSelect={() => {
                                      keepFocusRef.current = true;
                                      setDeleting(thread);
                                    }}
                                  >
                                    <Trash2 className="size-3.5" aria-hidden />
                                    Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </nav>

        {/* Quick utilities + Account Footer */}
        <footer className="border-t border-white/[0.08] bg-white/[0.015] p-3.5">
          {onExportActive || onOpenSettings || onClearActive ? (
            <div className="mb-2.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!hasActiveMessages || !onExportActive}
                onClick={onExportActive}
                className="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 text-[11px] font-medium text-white/70 transition-all hover:border-white/[0.2] hover:bg-white/[0.07] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Download className="size-3" aria-hidden />
                <span>Export</span>
              </button>
              <button
                type="button"
                disabled={!hasActiveMessages || !onClearActive}
                onClick={() => setClearingActive(true)}
                className="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 text-[11px] font-medium text-white/70 transition-all hover:border-white/[0.2] hover:bg-white/[0.07] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Eraser className="size-3" aria-hidden />
                <span>Clear</span>
              </button>
              <button
                type="button"
                disabled={!onOpenSettings}
                onClick={() => {
                  onOpenChange(false);
                  onOpenSettings?.();
                }}
                className="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 text-[11px] font-medium text-white/70 transition-all hover:border-white/[0.2] hover:bg-white/[0.07] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Settings className="size-3" aria-hidden />
                <span>Settings</span>
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
            <div className="relative">
              {account.avatarUrl ? (
                <img
                  src={account.avatarUrl}
                  alt=""
                  className="size-9 rounded-full border border-white/15 object-cover"
                />
              ) : (
                <div className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-sm font-semibold text-black">
                  {(account.displayName || account.email || "S").charAt(0).toUpperCase()}
                </div>
              )}
              <span
                aria-hidden
                className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-[#0c0c0f] bg-emerald-400"
                title="Synced"
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {account.displayName || "Your account"}
              </p>
              <p className="truncate text-[11px] text-white/48">{account.email}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="group grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl border border-transparent text-white/55 transition-all hover:border-white/[0.14] hover:bg-white/[0.07] hover:text-white active:scale-92 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <LogOut
                className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          </div>
        </footer>

        <AlertDialog open={deleting !== null} onOpenChange={(next) => !next && setDeleting(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
              <AlertDialogDescription>
                “{deleting?.title}” and all its messages will be permanently removed from your
                account.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep conversation</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (deleting) onDeleteThread(deleting.id);
                  setDeleting(null);
                }}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={clearingActive} onOpenChange={setClearingActive}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Clear all messages?</AlertDialogTitle>
              <AlertDialogDescription>
                Every message in this conversation will be removed, while the conversation itself
                stays open.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  onClearActive?.();
                  setClearingActive(false);
                }}
              >
                Clear messages
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
