import {
  useEffect,
  useMemo,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  Check,
  Copy,
  Download,
  MessageSquarePlus,
  MoreHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  Conversation as AIConversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputHeader,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CHAT_SUGGESTIONS,
  CHAT_TEXT_SIZE_LABELS,
  CHAT_TEXT_SIZE_PX,
  conversationToText,
  enterKeyAction,
} from "@/lib/stella/chat";
import type { Attachment } from "@/lib/stella/attachments";
import type { ChatMessage, Settings } from "@/lib/stella/settings";
import { cn } from "@/lib/utils";

import { AttachButton, AttachmentTray, MessageAttachments } from "./Attachments";
import { MessageSources } from "./Sources";
import { TaskReply } from "./TaskReply";

type Props = {
  threadId: string;
  onMessageChange: (index: number, content: string) => void;
  active: boolean;
  title: string;
  messages: ChatMessage[];
  thinking: boolean;
  notice: string | null;
  input: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onInputChange: (value: string) => void;
  attachments: Attachment[];
  attachBusy: boolean;
  onAttach: (files: File[]) => void;
  onRemoveAttachment: (index: number) => void;
  onPasteFiles: (event: ClipboardEvent<HTMLElement>) => void;
  onSend: (value: string) => void;
  onInterrupt: () => void;
  onNewChat: () => void;
  onClear: () => void;
  onExport: () => void;
};

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
    return true;
  } catch {
    toast.error("Copying isn't available in this browser.");
    return false;
  }
}

function CopyMessage({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <MessageAction
      tooltip={copied ? "Copied" : "Copy reply"}
      className="size-7 text-muted-foreground hover:text-foreground"
      onClick={() => void copyText(text, "Reply copied").then(setCopied)}
    >
      {copied ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
    </MessageAction>
  );
}

export function Conversation({
  threadId,
  onMessageChange,
  active,
  title,
  messages,
  thinking,
  notice,
  input,
  inputRef,
  settings,
  onUpdateSettings,
  onInputChange,
  attachments,
  attachBusy,
  onAttach,
  onRemoveAttachment,
  onPasteFiles,
  onSend,
  onInterrupt,
  onNewChat,
  onClear,
  onExport,
}: Props) {
  useEffect(() => {
    if (active && !thinking) inputRef.current?.focus();
  }, [active, thinking, inputRef]);

  const uiMessages = useMemo(
    () =>
      messages.map((message, index) => ({
        id: `message-${index}`,
        savedId: message.id,
        index,
        role: message.role,
        parts: message.content ? [{ type: "text" as const, text: message.content }] : [],
        attachments: message.attachments ?? [],
        sources: message.sources ?? [],
      })),
    [messages],
  );

  const compact = settings.chatSpacing === "Compact";
  const empty = uiMessages.length === 0 && !thinking;
  const fontSize = CHAT_TEXT_SIZE_PX[settings.chatTextSize] ?? 15;
  const count = uiMessages.length;

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    const action = enterKeyAction(settings.enterToSend, {
      shift: event.shiftKey,
      mod: event.ctrlKey || event.metaKey,
    });
    if (action === "send") return; // the message box submits itself
    event.preventDefault();
    const el = event.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    onInputChange(`${input.slice(0, start)}\n${input.slice(end)}`);
    requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1));
  };

  return (
    <section
      className="stella-chat-panel"
      aria-label="Written conversation with Stella"
      aria-hidden={!active}
      inert={!active}
      data-spacing={compact ? "compact" : "comfortable"}
      style={{ "--chat-fs": `${fontSize}px` } as React.CSSProperties}
    >
      {settings.chatStars ? <div className="stella-chat-stars" aria-hidden /> : null}

      <header className="stella-chat-header relative grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-hairline px-4 py-3 sm:px-5">
        <span className="stella-chat-avatar" aria-hidden>
          <span />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-foreground">
            {title.trim() || "New conversation"}
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <span className="size-1.5 shrink-0 rounded-full bg-orb" aria-hidden />
            <span className="truncate">
              {thinking
                ? "Stella is writing…"
                : threadId === "guest"
                  ? "This visit only · not saved"
                : count === 0
                  ? "Private and synced to your account"
                  : `${count} ${count === 1 ? "message" : "messages"} · Synced`}
            </span>
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Chat options"
            className="stella-chat-menu grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-hairline text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onSelect={onNewChat}>
              <MessageSquarePlus className="size-4" aria-hidden />
              New conversation
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={count === 0}
              onSelect={() =>
                void copyText(conversationToText(messages, settings.name), "Conversation copied")
              }
            >
              <Copy className="size-4" aria-hidden />
              Copy conversation
            </DropdownMenuItem>
            <DropdownMenuItem disabled={count === 0} onSelect={onExport}>
              <Download className="size-4" aria-hidden />
              Export as .txt
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Text size
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={String(settings.chatTextSize)}
              onValueChange={(v) => onUpdateSettings({ chatTextSize: Number(v) })}
            >
              {CHAT_TEXT_SIZE_LABELS.map((label, index) => (
                <DropdownMenuRadioItem
                  key={label}
                  value={String(index)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={settings.webSearch}
              onCheckedChange={(v) => onUpdateSettings({ webSearch: v })}
              onSelect={(e) => e.preventDefault()}
            >
              Use the web
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={settings.chatStars}
              onCheckedChange={(v) => onUpdateSettings({ chatStars: v })}
              onSelect={(e) => e.preventDefault()}
            >
              Star dots background
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={compact}
              onCheckedChange={(v) =>
                onUpdateSettings({ chatSpacing: v ? "Compact" : "Comfortable" })
              }
              onSelect={(e) => e.preventDefault()}
            >
              Compact spacing
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={settings.enterToSend}
              onCheckedChange={(v) => onUpdateSettings({ enterToSend: v })}
              onSelect={(e) => e.preventDefault()}
            >
              Press Enter to send
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={count === 0}
              onSelect={onClear}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="size-4" aria-hidden />
              Clear conversation
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <AIConversation className="stella-messages min-h-0" aria-live="polite">
        <ConversationContent
          className={cn("px-4 py-5 sm:px-6", compact ? "gap-3" : "gap-6", empty && "min-h-full")}
        >
          {empty ? (
            <div className="stella-chat-empty stella-chat-message m-auto flex max-w-sm flex-col items-center gap-3 py-6 text-center">
              <span className="grid size-10 place-items-center rounded-full border border-hairline bg-secondary/40 text-orb">
                <Sparkles className="size-4" aria-hidden />
              </span>
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">
                What's on your mind?
              </h3>
              <p className="text-sm text-muted-foreground">
                Write below and Stella will answer here.
              </p>
              {settings.chatSuggestions ? (
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {CHAT_SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => onSend(suggestion)}
                      className="stella-chat-chip cursor-pointer rounded-full border border-hairline bg-background/50 px-3.5 py-2 text-xs text-muted-foreground transition-colors hover:border-orb/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {uiMessages.map((message) => {
            const text = message.parts.map((part) => part.text).join("\n");
            return (
              <div key={message.id} className="stella-chat-message flex flex-col">
                <div
                  className={cn(
                    "mb-1.5 flex items-center gap-2 px-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground",
                    message.role === "user" && "justify-end",
                  )}
                >
                  {message.role === "assistant" ? (
                    <span className="size-1.5 rounded-full bg-orb" aria-hidden />
                  ) : null}
                  <span>{message.role === "assistant" ? "Stella" : "You"}</span>
                </div>
                <MessageAttachments
                  items={message.attachments}
                  align={message.role === "user" ? "end" : "start"}
                />
                <Message
                  from={message.role}
                  className={cn("max-w-full gap-1", message.parts.length === 0 && "hidden")}
                >
                  <MessageContent
                    className={cn(
                      "max-w-[92%] text-[length:var(--chat-fs)] leading-relaxed",
                      message.role === "user"
                        ? "stella-chat-bubble rounded-[18px_4px_18px_18px] bg-foreground text-background group-[.is-user]:bg-foreground group-[.is-user]:text-background"
                        : "group-[.is-assistant]:bg-transparent group-[.is-assistant]:px-0 group-[.is-assistant]:py-0",
                      message.role === "user" &&
                        (compact
                          ? "group-[.is-user]:px-3.5 group-[.is-user]:py-2"
                          : "group-[.is-user]:px-4 group-[.is-user]:py-3"),
                    )}
                  >
                    {message.role === "assistant" ? (
                      <TaskReply text={text} threadId={threadId} messageId={message.savedId}
                        onChange={(content) => onMessageChange(message.index, content)} />
                    ) : message.parts.map((part, index) => (
                      <MessageResponse key={index} className="stella-message-response">{part.text}</MessageResponse>
                    ))}
                  </MessageContent>
                  <MessageSources items={message.sources} />
                  {message.role === "assistant" ? (
                    <MessageActions className="-ml-1.5">
                      <CopyMessage text={text} />
                    </MessageActions>
                  ) : null}
                </Message>
              </div>
            );
          })}

          {thinking ? (
            <div className="stella-chat-message flex items-center gap-3 px-1" role="status">
              <span className="size-1.5 rounded-full bg-orb" aria-hidden />
              <Shimmer className="text-xs font-medium uppercase tracking-[0.14em]">
                Stella is thinking
              </Shimmer>
            </div>
          ) : null}

          {notice ? (
            <p
              className="stella-chat-message rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm leading-relaxed text-foreground"
              role="alert"
            >
              {notice}
            </p>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton
          className="border-hairline bg-background text-foreground"
          aria-label="Scroll to latest message"
        />
      </AIConversation>

      <PromptInput
        onSubmit={(message, event) => {
          event.preventDefault();
          if (!message.text.trim() && attachments.length === 0) return;
          onInputChange("");
          onSend(message.text);
          inputRef.current?.focus();
        }}
        data-tour="composer"
        className="stella-chat-composer relative mx-3 mb-3 w-auto shrink-0 rounded-2xl border-hairline"
      >
        {attachments.length > 0 ? (
          <PromptInputHeader className="px-2.5 pb-0 pt-2.5">
            <AttachmentTray items={attachments} onRemove={onRemoveAttachment} />
          </PromptInputHeader>
        ) : null}
        <PromptInputTextarea
          ref={inputRef}
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPasteFiles}
          placeholder={attachments.length > 0 ? "Ask about your files…" : "Write to Stella…"}
          aria-label="Write to Stella"
          className="min-h-12 text-base text-foreground placeholder:text-muted-foreground"
        />
        <PromptInputFooter className="items-center justify-between gap-2.5 p-2">
          <AttachButton
            onFiles={onAttach}
            busy={attachBusy}
            count={attachments.length}
            className="rounded-xl"
          />
          <p className="stella-chat-hint min-w-0 truncate text-[11px] text-muted-foreground">
            {settings.enterToSend
              ? "Enter to send · Shift + Enter for a new line"
              : "Ctrl + Enter to send · Enter for a new line"}
          </p>
          <PromptInputSubmit
            status={thinking ? "submitted" : "ready"}
            onStop={onInterrupt}
            disabled={!thinking && !input.trim() && attachments.length === 0}
            className="ml-auto size-9 shrink-0 rounded-xl bg-orb text-background hover:bg-orb/90"
            aria-label={thinking ? "Stop Stella's reply" : "Send written message"}
          />
        </PromptInputFooter>
      </PromptInput>
    </section>
  );
}
