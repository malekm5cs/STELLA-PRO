import { ArrowUp, Mic, Plug, Settings as SettingsIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ClipboardEvent,
  type FormEvent,
} from "react";

import stellaLogo from "@/assets/stella-logo.png";
import orbImage from "@/assets/stella-orb.jpg";
import { askStella, StellaError } from "@/lib/stella/api";
import {
  REQUEST_DATA_BUDGET,
  attachmentProblem,
  readAttachment,
  toAttachmentInfo,
  type Attachment,
} from "@/lib/stella/attachments";
import { conversationToText } from "@/lib/stella/chat";
import {
  VISION_ASK,
  VISION_WATCH_LIMIT_MS,
  watchIntervalMs,
  VISION_WATCH_FIRST_PROMPT,
  VISION_WATCH_PROMPT,
  isSkipReply,
} from "@/lib/stella/vision";
import { useFirebaseAuth } from "@/lib/firebase/auth-context";
import {
  appendThreadMessage,
  clearExistingThreadMessages,
  createNewThread,
  deleteExistingThread,
  refreshFirestoreThreadTitles,
  renameExistingThread,
  saveUserPreferences,
  setThreadPinnedState,
  subscribeThreads,
} from "@/lib/firebase/storage";
import { generateTitle } from "@/lib/stella/title.functions";
import { ACCOUNT_QUERY_KEY, THREADS_QUERY_KEY } from "@/lib/stella/history.queries";
import type { AccountProfile, ThreadData, ThreadSummary } from "@/lib/stella/history.types";
import { shouldSpeakReplies, type InteractionMode } from "@/lib/stella/modes";
import { voiceGreeting } from "@/lib/stella/greeting";
import {
  DEFAULT_SETTINGS,
  INTENSITY_SCALE,
  SIZE_SCALE,
  STATE_TINTS,
  loadSettings,
  mergeSettings,
  saveConversation,
  saveSettings,
  shouldShowOnboarding,
  toProfile,
  type ChatMessage,
  type Settings,
} from "@/lib/stella/settings";
import {
  chunkReply,
  createRecognition,
  pickVoice,
  synthSupported,
  type Recognition,
} from "@/lib/stella/speech";
import { cn } from "@/lib/utils";

import { AttachButton, AttachmentTray, DropOverlay } from "./Attachments";
import { Conversation } from "./Conversation";
import { AnimatedHistoryButton, HistoryPanel } from "./HistoryPanel";
import { ModeSwitcher } from "./ModeSwitcher";
import { OnboardingTutorial } from "./OnboardingTutorial";
import { Orb, type OrbState } from "./Orb";
import {
  AnimatedSignInButton,
  GUEST_CHAT_LIMIT,
  ModeLockOverlay,
  SignInGate,
  loadGuestChatCount,
  saveGuestChatCount,
} from "./SignInGate";
import {
  DEFAULT_ENABLED_CONNECTORS,
  gatherWorkspaceContext,
  loadEnabledConnectors,
  saveEnabledConnectors,
  type ConnectorId,
  type EnabledConnectors,
} from "@/lib/stella/workspace";
import { playCue } from "@/lib/stella/sounds";
import { SettingsPanel, type SettingsTabId } from "./SettingsPanel";
import { VisionControls, VisionView, useCamera } from "./Vision";

type Display = {
  id: number;
  kind: "reply" | "notice";
  text: string;
  /** Delay between words, in ms. */
  wordMs: number;
};

type ListenSession = {
  rec: Recognition;
  finalText: string;
  interim: string;
  error: string | null;
  cancelled: boolean;
  /** Send automatically once the user stops talking. */
  silence: boolean;
  timer: number | null;
};

type Analyser = {
  stream: MediaStream;
  ctx: AudioContext;
  node: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
};

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!synthSupported()) return;
    const read = () => setVoices(window.speechSynthesis.getVoices());
    read();
    window.speechSynthesis.addEventListener("voiceschanged", read);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", read);
  }, []);
  return voices;
}

function Starfield() {
  const shadow = useMemo(() => {
    // Seeded so the sky is the same on every visit.
    let seed = 20240612;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    return Array.from({ length: 110 }, () => {
      const x = (next() * 100).toFixed(2);
      const y = (next() * 100).toFixed(2);
      const size = next() > 0.85 ? 1 : 0;
      const alpha = Math.round(12 + next() * 38);
      return `${x}vw ${y}vh 0 ${size}px color-mix(in oklab, var(--foreground) ${alpha}%, transparent)`;
    }).join(", ");
  }, []);
  return (
    <div
      aria-hidden
      className="stella-twinkle pointer-events-none absolute left-0 top-0 size-px rounded-full"
      style={{ boxShadow: shadow }}
    />
  );
}

type StellaProps = {
  thread: ThreadData;
  threads: ThreadSummary[];
  account: AccountProfile;
  guest?: boolean;
};

/** Conversations already checked for a heading since the page loaded. */
const titledOnOpen = new Set<string>();

export function Stella({ thread, threads, account, guest = false }: StellaProps) {
  const [settings, setSettings] = useState<Settings>(() => {
    const local = guest ? DEFAULT_SETTINGS : loadSettings();
    const hasSyncedPreferences =
      !!account.preferences &&
      typeof account.preferences === "object" &&
      Object.keys(account.preferences).length > 0;
    const merged = hasSyncedPreferences ? mergeSettings(account.preferences) : local;
    return { ...merged, name: merged.name || account.displayName };
  });
  const [tutorialOpen, setTutorialOpen] = useState(() => shouldShowOnboarding(account.preferences));
  const [messages, setMessages] = useState<ChatMessage[]>(thread.messages);
  const [orbState, setOrbStateRaw] = useState<OrbState>("idle");
  const [display, setDisplay] = useState<Display | null>(null);
  const [visible, setVisible] = useState(false);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Attachment[]>([]);
  const pendingRef = useRef<Attachment[]>([]);
  const [attachBusy, setAttachBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId | undefined>(undefined);
  const [enabledConnectors, setEnabledConnectors] = useState<EnabledConnectors>(() =>
    guest ? DEFAULT_ENABLED_CONNECTORS : loadEnabledConnectors(),
  );
  const enabledConnectorsRef = useRef(enabledConnectors);
  enabledConnectorsRef.current = enabledConnectors;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [guestChats, setGuestChats] = useState(() => (guest ? loadGuestChatCount() : 0));
  const guestChatsRef = useRef(guestChats);
  guestChatsRef.current = guestChats;
  const [signInGateOpen, setSignInGateOpen] = useState(
    () => guest && loadGuestChatCount() >= GUEST_CHAT_LIMIT,
  );
  const gateTimerRef = useRef<number | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const {
    user: firebaseUser,
    workspaceToken,
    clearWorkspaceToken,
    signOut: firebaseSignOut,
  } = useFirebaseAuth();
  const workspaceTokenRef = useRef(workspaceToken);
  workspaceTokenRef.current = workspaceToken;
  const generateTitleFn = useServerFn(generateTitle);
  const voices = useVoices();
  const mode = settings.interactionMode;
  const modeLocked = guest && (mode === "vision" || mode === "text-to-voice");
  const camera = useCamera(!guest && mode === "vision");
  const captureRef = useRef(camera.capture);
  captureRef.current = camera.capture;
  // Vision: Stella comments on her own every few seconds while this is on.
  const [watching, setWatching] = useState(false);
  const watchStartRef = useRef(0);
  const watchFirstRef = useRef(true);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const voicesRef = useRef(voices);
  voicesRef.current = voices;
  const orbStateRef = useRef<OrbState>("idle");
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const runRef = useRef(0); // bumps whenever the current reply is superseded
  const abortRef = useRef<AbortController | null>(null);
  const displayId = useRef(0);
  const fadeTimer = useRef<number | null>(null);
  const sessionRef = useRef<ListenSession | null>(null);
  const analyserRef = useRef<Analyser | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const suppressClickUntil = useRef(0);
  // True while a hands-free conversation is running.
  const voiceLoopRef = useRef(false);
  const startListeningRef = useRef<(auto?: boolean) => void>(() => undefined);

  const setOrb = useCallback((s: OrbState) => {
    orbStateRef.current = s;
    setOrbStateRaw(s);
  }, []);

  // --------------------------------------------------------------- headings
  // Stella writes a short heading for the open conversation, and catches up a
  // few older ones that still carry their first message as a heading.
  const refreshTitles = useCallback(() => {
    if (guest || !firebaseUser?.uid) return;
    void refreshFirestoreThreadTitles(firebaseUser.uid, thread.id, async (sample) => {
      const result = await generateTitleFn({ data: { messages: sample } });
      return result.title;
    })
      .then((updated) => {
        if (updated === 0) return;
        void queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
        void queryClient.invalidateQueries({ queryKey: ["stella", "thread", thread.id] });
      })
      .catch(() => {
        // The first-message heading stays; nothing for the user to act on.
      });
  }, [firebaseUser?.uid, generateTitleFn, guest, queryClient, thread.id]);
  useEffect(() => {
    if (titledOnOpen.has(thread.id)) return;
    titledOnOpen.add(thread.id);
    refreshTitles();
  }, [refreshTitles, thread.id]);

  // Real-time cross-device thread list sync.
  useEffect(() => {
    if (guest || !firebaseUser?.uid) return;
    const unsubscribe = subscribeThreads(firebaseUser.uid, (nextThreads) => {
      queryClient.setQueryData<ThreadSummary[]>(THREADS_QUERY_KEY, nextThreads);
    });
    return unsubscribe;
  }, [firebaseUser?.uid, guest, queryClient]);

  // ------------------------------------------------------------ persistence
  useEffect(() => { if (!guest) saveSettings(settings); }, [guest, settings]);
  useEffect(() => {
    if (!guest) saveConversation(settings.rememberConversation ? messages : null);
  }, [guest, messages, settings.rememberConversation]);
  useEffect(() => {
    if (guest || !firebaseUser?.uid) return;
    const uid = firebaseUser.uid;
    const timer = window.setTimeout(() => {
      void saveUserPreferences(uid, settings.name, settings)
        .then(() => {
          queryClient.setQueryData<AccountProfile>(ACCOUNT_QUERY_KEY, (current) =>
            current ? { ...current, displayName: settings.name, preferences: settings } : current,
          );
        })
        .catch(() =>
          toast.error("Your preferences couldn't sync. They are still saved on this device."),
        );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [firebaseUser?.uid, guest, queryClient, settings]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // "Calmer screen" reaches panels and dialogs too, which render outside this screen.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.reduceMotion) root.dataset["motion"] = "reduced";
    else delete root.dataset["motion"];
    return () => {
      delete root.dataset["motion"];
    };
  }, [settings.reduceMotion]);

  const completeTutorial = useCallback(
    (patch?: Partial<Settings>) => {
      setTutorialOpen(false);
      update({ ...patch, tutorialCompleted: true });
    },
    [update],
  );

  // ------------------------------------------------------------ live captions
  const clearFadeTimer = () => {
    if (fadeTimer.current !== null) window.clearTimeout(fadeTimer.current);
    fadeTimer.current = null;
  };

  const showText = useCallback((kind: Display["kind"], text: string, wordMs = 55) => {
    clearFadeTimer();
    displayId.current += 1;
    setDisplay({ id: displayId.current, kind, text, wordMs });
    setVisible(true);
  }, []);

  const fadeText = useCallback((afterMs: number) => {
    clearFadeTimer();
    fadeTimer.current = window.setTimeout(() => setVisible(false), afterMs);
  }, []);

  // ------------------------------------------------------------ speaking
  const stopSpeech = useCallback(() => {
    utteranceRef.current = null;
    if (synthSupported()) window.speechSynthesis.cancel();
  }, []);

  const speak = useCallback((text: string) => {
    return new Promise<void>((resolve) => {
      if (!synthSupported()) return resolve();
      const s = settingsRef.current;
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(voicesRef.current, s.language, s.voiceURI);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? s.language;
      u.rate = s.rate;
      u.pitch = s.pitch;
      u.volume = Math.min(1, Math.max(0.2, s.volume));
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(guard);
        resolve();
      };
      // Some browsers never fire "end"; don't let the orb speak forever.
      const guard = window.setTimeout(finish, 4000 + (text.length * 130) / s.rate);
      u.onend = finish;
      u.onerror = finish;
      utteranceRef.current = u; // keep a reference so it isn't collected mid-speech
      window.speechSynthesis.speak(u);
    });
  }, []);

  const presentReply = useCallback(
    async (reply: string, run: number) => {
      const presentationMode = modeRef.current;
      if (presentationMode === "chat") {
        setOrb("idle");
        return;
      }
      const narrow = window.innerWidth < 640;
      const chunks = chunkReply(reply, narrow ? 150 : 230);
      const s = settingsRef.current;
      const voiced = shouldSpeakReplies(presentationMode, s.voiceEnabled, synthSupported());
      setOrb(voiced ? "speaking" : "idle");
      for (const chunk of chunks) {
        if (runRef.current !== run) return;
        const words = chunk.split(" ").length;
        showText("reply", chunk, voiced ? Math.round(300 / s.rate) : 60);
        if (voiced) await speak(chunk);
        else await wait(1400 + words * 320);
      }
      if (runRef.current !== run) return;
      setOrb("idle");
      fadeText(4500);
      // A hands-free exchange began by voice, so listen for the next thing.
      if (voiceLoopRef.current) startListeningRef.current(true);
    },
    [fadeText, setOrb, showText, speak],
  );

  /** Stops whatever Stella is saying, hearing or working on. */
  const interrupt = useCallback(() => {
    runRef.current += 1;
    voiceLoopRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    stopSpeech();
    const session = sessionRef.current;
    if (session) {
      session.cancelled = true;
      if (session.timer !== null) window.clearTimeout(session.timer);
      try {
        session.rec.abort();
      } catch {
        /* already stopped */
      }
    }
    if (orbStateRef.current !== "listening") setOrb("idle");
    fadeText(0);
  }, [fadeText, setOrb, stopSpeech]);

  /** Says hello when Voice mode opens; her words show even when her voice is off. */
  const greet = useCallback(async () => {
    const s = settingsRef.current;
    if (!s.voiceGreeting) return;
    const run = runRef.current;
    const text = voiceGreeting(new Date().getHours(), s.useName ? s.name : "", s.language);
    const voiced = shouldSpeakReplies("voice", s.voiceEnabled, synthSupported());
    showText("reply", text, voiced ? Math.round(300 / s.rate) : 60);
    if (voiced) {
      setOrb("speaking");
      await speak(text);
      // The user started talking or left Voice mode meanwhile.
      if (runRef.current !== run) return;
      setOrb("idle");
    }
    fadeText(voiced ? 2500 : 4500);
  }, [fadeText, setOrb, showText, speak]);

  const changeMode = useCallback(
    (next: InteractionMode) => {
      if (modeRef.current === next) return;
      interrupt();
      setOrb("idle");
      setDisplay(null);
      setVisible(false);
      update({ interactionMode: next });
      // Spoken from the tap itself: phones only allow speech that a tap starts.
      if (next === "voice") void greet();
    },
    [greet, interrupt, setOrb, update],
  );

  // Opening the app straight into Voice mode greets too.
  const greetedOnOpen = useRef(false);
  useEffect(() => {
    if (greetedOnOpen.current) return;
    greetedOnOpen.current = true;
    if (modeRef.current === "voice") void greet();
  }, [greet]);

  // ------------------------------------------------------------ microphone level
  const stopAnalyser = useCallback(() => {
    const a = analyserRef.current;
    analyserRef.current = null;
    if (!a) return;
    a.stream.getTracks().forEach((t) => t.stop());
    void a.ctx.close().catch(() => undefined);
  }, []);

  const startAnalyser = useCallback(async (session: ListenSession) => {
    // Phones can't share the microphone between speech recognition and an
    // analyser, so there the orb uses a gentle stand-in level instead.
    if (window.matchMedia("(pointer: coarse)").matches) return;
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sessionRef.current !== session) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new AudioContext();
      const node = ctx.createAnalyser();
      node.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(node);
      analyserRef.current = { stream, ctx, node, data: new Uint8Array(node.fftSize) };
    } catch {
      /* no analyser: the orb falls back to its own motion */
    }
  }, []);

  const getLevel = useCallback(() => {
    const a = analyserRef.current;
    if (!a) return null;
    a.node.getByteTimeDomainData(a.data);
    let sum = 0;
    for (const v of a.data) {
      const d = (v - 128) / 128;
      sum += d * d;
    }
    return Math.min(1, Math.sqrt(sum / a.data.length) * 5);
  }, []);

  // ------------------------------------------------------------ sending
  const send = useCallback(
    async (raw: string, fromVoice = false, auto = false) => {
      let text = raw.trim();
      const sentMode = modeRef.current;
      if (guest && (sentMode === "vision" || sentMode === "text-to-voice")) return;
      if (sentMode === "chat" && fromVoice) return;
      const vision = sentMode === "vision";
      // Files ride along with typed messages only, never with spoken ones.
      let files = fromVoice || vision ? [] : pendingRef.current;
      if (vision) {
        // Every Vision message carries what the camera shows at this moment.
        const frame = captureRef.current();
        if (!frame) {
          if (!auto) {
            showText("notice", "Turn on the camera first so I can see.");
            fadeText(6000);
          }
          return;
        }
        files = [frame];
        if (!text && !auto) text = VISION_ASK;
      }
      if (!text && files.length === 0) return;
      if (guest && !auto && guestChatsRef.current >= GUEST_CHAT_LIMIT) {
        interrupt();
        setSignInGateOpen(true);
        return;
      }
      if (guest && !auto) {
        const nextCount = guestChatsRef.current + 1;
        guestChatsRef.current = nextCount;
        setGuestChats(nextCount);
        saveGuestChatCount(nextCount);
      }
      if (!vision && files.length > 0) {
        pendingRef.current = [];
        setPending([]);
      }
      voiceLoopRef.current = sentMode !== "chat" && fromVoice && settingsRef.current.voiceMode;
      if (!fromVoice && !auto && !vision && settingsRef.current.uiSounds) playCue("send");

      // A new interaction replaces anything in progress.
      runRef.current += 1;
      const run = runRef.current;
      abortRef.current?.abort();
      stopSpeech();
      const session = sessionRef.current;
      if (session) {
        session.cancelled = true;
        if (session.timer !== null) window.clearTimeout(session.timer);
        try {
          session.rec.abort();
        } catch {
          /* already stopped */
        }
      }

      // Speaking has to be unlocked from a tap or key press on some phones.
      if (shouldSpeakReplies(sentMode, settingsRef.current.voiceEnabled, synthSupported())) {
        const primer = new SpeechSynthesisUtterance("");
        primer.volume = 0;
        window.speechSynthesis.speak(primer);
      }

      const userMessage: ChatMessage =
        files.length > 0
          ? { role: "user", content: text, attachments: files }
          : { role: "user", content: text };
      // A look Stella takes on her own is sent but never shown or saved as yours.
      const history = [
        ...messagesRef.current,
        auto
          ? {
              ...userMessage,
              content: watchFirstRef.current ? VISION_WATCH_FIRST_PROMPT : VISION_WATCH_PROMPT,
            }
          : userMessage,
      ];
      if (!auto) {
        messagesRef.current = history;
        setMessages(history);
      }
      setOrb("thinking");
      fadeText(0);

      const controller = new AbortController();
      abortRef.current = controller;
      try {
        try {
          if (!auto && !guest && firebaseUser?.uid) {
            await appendThreadMessage(firebaseUser.uid, thread.id, {
              role: "user",
              content: text,
              ...(files.length > 0 ? { attachments: toAttachmentInfo(files) } : {}),
            });
            void queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
          }
        } catch {
          throw new StellaError(
            "Your message couldn't be saved. Check your connection and try again.",
          );
        }

        let workspaceContext = "";
        if (!auto && !vision && workspaceTokenRef.current) {
          const gathered = await gatherWorkspaceContext(
            workspaceTokenRef.current,
            enabledConnectorsRef.current,
            text,
          );
          if (gathered.expired) {
            clearWorkspaceToken();
            toast.info("Google Workspace session expired. Reconnect in Settings > Apps.");
          } else {
            workspaceContext = gathered.context;
          }
        }

        const { reply, sources } = await askStella(
          history,
          toProfile(settingsRef.current),
          controller.signal,
          vision,
          workspaceContext,
        );
        if (runRef.current !== run) return;
        if (vision && !auto) {
          // A camera view is only current once: keep its label, drop the picture.
          messagesRef.current = messagesRef.current.map((m) =>
            m === userMessage ? { ...m, attachments: toAttachmentInfo(files) } : m,
          );
        }
        if (auto && isSkipReply(reply)) {
          setOrb("idle");
          return;
        }
        if (auto) watchFirstRef.current = false;
        if (sentMode === "chat" && settingsRef.current.uiSounds) playCue("reply");
        const next = [
          ...messagesRef.current,
          {
            role: "assistant" as const,
            content: reply,
            ...(sources.length > 0 ? { sources } : {}),
          },
        ];
        messagesRef.current = next;
        setMessages(next);
        try {
          if (!guest && firebaseUser?.uid) {
            const savedReply = await appendThreadMessage(firebaseUser.uid, thread.id, {
              role: "assistant",
              content: reply,
              ...(sources.length > 0 ? { sources } : {}),
            });
            messagesRef.current = messagesRef.current.map((message, index) =>
              index === next.length - 1 ? { ...message, id: savedReply.id } : message,
            );
            setMessages(messagesRef.current);
            void queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: ["stella", "thread", thread.id] });
            refreshTitles();
          }
        } catch {
          toast.error("Stella's reply is visible, but it couldn't be saved to your account.");
        }
        if (guest && !auto && guestChatsRef.current >= GUEST_CHAT_LIMIT) {
          if (gateTimerRef.current !== null) window.clearTimeout(gateTimerRef.current);
          gateTimerRef.current = window.setTimeout(() => {
            setSignInGateOpen(true);
          }, 950);
        }
        if (sentMode === "chat") {
          setOrb("idle");
          return;
        }
        await presentReply(reply, run);
      } catch (error) {
        if (runRef.current !== run) return;
        voiceLoopRef.current = false;
        if (auto) setWatching(false);
        setOrb("idle");
        showText(
          "notice",
          error instanceof StellaError ? error.message : "Something went wrong. Please try again.",
        );
        fadeText(7000);
      }
    },
    [
      clearWorkspaceToken,
      firebaseUser?.uid,
      guest,
      fadeText,
      presentReply,
      queryClient,
      refreshTitles,
      setOrb,
      showText,
      stopSpeech,
      thread.id,
    ],
  );

  // ------------------------------------------------------------ listening
  const finishListening = useCallback((sendIt: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    session.cancelled = !sendIt;
    if (session.timer !== null) window.clearTimeout(session.timer);
    session.timer = null;
    try {
      if (sendIt) session.rec.stop();
      else session.rec.abort();
    } catch {
      /* already stopped */
    }
  }, []);

  /**
   * `auto` is true when hands-free mode starts listening again by itself;
   * `handsFree` when the voice button started it (always sends on silence).
   */
  const startListening = useCallback(
    (auto = false, handsFree = false) => {
      if (modeRef.current === "chat" || sessionRef.current) return;
      if (guest && (modeRef.current === "vision" || modeRef.current === "text-to-voice")) return;
      if (!auto) interrupt();

      const rec = createRecognition();
      if (!rec) {
        if (auto) return;
        showText(
          "notice",
          "Voice input isn't supported in this browser. Switch to Chat to type instead.",
        );
        fadeText(7000);
        return;
      }

      const s = settingsRef.current;
      rec.lang = s.language;
      rec.continuous = true;
      rec.interimResults = true;
      const session: ListenSession = {
        rec,
        finalText: "",
        interim: "",
        error: null,
        cancelled: false,
        silence: auto || handsFree || s.micMode === "toggle",
        timer: null,
      };

      rec.onresult = (e) => {
        let fin = "";
        let interim = "";
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (!r) continue;
          if (r.isFinal) fin += r[0].transcript;
          else interim += r[0].transcript;
        }
        session.finalText = fin;
        session.interim = interim;
        // Automatic silence detection: send once the user has stopped talking.
        if (session.silence) {
          if (session.timer !== null) window.clearTimeout(session.timer);
          session.timer = window.setTimeout(
            () => finishListening(true),
            settingsRef.current.silenceMs,
          );
        }
      };
      rec.onerror = (e) => {
        session.error = e.error;
      };
      rec.onend = () => {
        if (session.timer !== null) window.clearTimeout(session.timer);
        if (sessionRef.current === session) {
          sessionRef.current = null;
          stopAnalyser();
        }
        if (session.cancelled) {
          if (orbStateRef.current === "listening") setOrb("idle");
          return;
        }
        const heard = `${session.finalText} ${session.interim}`.trim();
        if (session.error === "not-allowed" || session.error === "service-not-allowed") {
          setOrb("idle");
          showText("notice", "Microphone access is off. Switch to Chat to type instead.");
          fadeText(7000);
        } else if (heard) {
          void send(heard, session.silence);
        } else {
          setOrb("idle");
          if (session.error && !["no-speech", "aborted"].includes(session.error)) {
            showText("notice", "I couldn't hear that. Please try again.");
            fadeText(6000);
          }
        }
      };

      try {
        rec.start();
      } catch {
        if (auto) return;
        showText(
          "notice",
          "The microphone isn't available right now. Switch to Chat to type instead.",
        );
        fadeText(7000);
        return;
      }
      sessionRef.current = session;
      setOrb("listening");
      void startAnalyser(session);
    },
    [
      fadeText,
      finishListening,
      guest,
      interrupt,
      send,
      setOrb,
      showText,
      startAnalyser,
      stopAnalyser,
    ],
  );

  startListeningRef.current = startListening;

  // ------------------------------------------------------------ orb input
  const busy = () => orbStateRef.current === "speaking" || orbStateRef.current === "thinking";

  const onOrbClick = () => {
    if (modeRef.current === "chat") {
      inputRef.current?.focus();
      return;
    }
    if (guest && (modeRef.current === "vision" || modeRef.current === "text-to-voice")) return;
    if (settingsRef.current.micMode === "push") return;
    if (performance.now() < suppressClickUntil.current) return;
    if (busy()) {
      // In a hands-free conversation, cutting Stella off means "my turn".
      const takeOver = voiceLoopRef.current && orbStateRef.current === "speaking";
      interrupt();
      if (takeOver) startListening();
    } else if (sessionRef.current) finishListening(true);
    else startListening();
  };

  /** Starts or ends a hands-free conversation. */
  const onVoiceButton = () => {
    if (modeRef.current === "chat") return;
    if (guest && (modeRef.current === "vision" || modeRef.current === "text-to-voice")) return;
    if (sessionRef.current) finishListening(true);
    else if (busy()) interrupt();
    else startListening(false, true);
  };

  const pressStart = () => {
    if (modeRef.current === "chat" || settingsRef.current.micMode !== "push") return;
    if (guest && (modeRef.current === "vision" || modeRef.current === "text-to-voice")) return;
    if (busy()) interrupt();
    else startListening();
  };
  const pressEnd = () => {
    if (modeRef.current === "chat" || settingsRef.current.micMode !== "push") return;
    finishListening(true);
  };

  // Space interrupts Stella while she is speaking.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if (orbStateRef.current !== "speaking") return;
      if (settingsOpenRef.current || isEditable(e.target)) return;
      e.preventDefault();
      suppressClickUntil.current = performance.now() + 600;
      interrupt();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interrupt]);

  // Stop everything when the page goes away.
  useEffect(() => {
    return () => {
      runRef.current += 1;
      abortRef.current?.abort();
      if (synthSupported()) window.speechSynthesis.cancel();
      const session = sessionRef.current;
      if (session) {
        session.cancelled = true;
        try {
          session.rec.abort();
        } catch {
          /* already stopped */
        }
      }
      stopAnalyser();
      clearFadeTimer();
    };
  }, [stopAnalyser]);

  // ------------------------------------------------------------ vision
  const cameraOn = camera.state === "on";
  useEffect(() => {
    if (!cameraOn) setWatching(false);
  }, [cameraOn]);

  // Keep watching: while idle, look again every few seconds. Stops by itself
  // after a while, since every look is a request to the AI service.
  useEffect(() => {
    if (guest || mode !== "vision" || !cameraOn || !watching || orbState !== "idle") return;
    const timer = window.setInterval(() => {
      if (document.hidden || sessionRef.current) return;
      if (Date.now() - watchStartRef.current > VISION_WATCH_LIMIT_MS) {
        setWatching(false);
        toast.info("Stella stopped watching after 5 minutes. Turn it back on any time.");
        return;
      }
      void send("", false, true);
    }, watchIntervalMs(settings.visionInterval));
    return () => window.clearInterval(timer);
  }, [cameraOn, guest, mode, orbState, send, settings.visionInterval, watching]);

  const toggleWatching = () => {
    if (guest) return;
    watchStartRef.current = Date.now();
    watchFirstRef.current = true;
    setWatching((on) => !on);
  };

  const onVisionLook = () => {
    if (guest) return;
    if (busy()) interrupt();
    else void send("");
  };

  // ------------------------------------------------------------ attachments
  const addFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setAttachBusy(true);
    try {
      for (const file of files) {
        const problem = attachmentProblem(file, pendingRef.current.length);
        if (problem) {
          toast.error(problem);
          continue;
        }
        let item: Attachment;
        try {
          item = await readAttachment(file);
        } catch {
          toast.error(`${file.name} couldn't be read. Try a different file.`);
          continue;
        }
        const used = pendingRef.current.reduce((n, a) => n + (a.data?.length ?? 0), 0);
        if (used + (item.data?.length ?? 0) > REQUEST_DATA_BUDGET) {
          toast.error(`${file.name} would make this message too large to send.`);
          continue;
        }
        pendingRef.current = [...pendingRef.current, item];
        setPending(pendingRef.current);
      }
    } finally {
      setAttachBusy(false);
    }
  }, []);

  const removePending = useCallback((index: number) => {
    pendingRef.current = pendingRef.current.filter((_, i) => i !== index);
    setPending(pendingRef.current);
  }, []);

  const onPasteFiles = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const files = Array.from(event.clipboardData.items)
        .filter((item) => item.kind === "file")
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (files.length === 0) return;
      event.preventDefault();
      void addFiles(files);
    },
    [addFiles],
  );

  // Dropping files anywhere on the window attaches them (not in Voice mode).
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const accepts = () =>
      modeRef.current === "chat" || (!guest && modeRef.current === "text-to-voice");
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event) || !accepts()) return;
      depth += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      depth = 0;
      setDragging(false);
      if (accepts()) void addFiles(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragenter", onEnter, true);
    window.addEventListener("dragover", onOver, true);
    window.addEventListener("dragleave", onLeave, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("dragenter", onEnter, true);
      window.removeEventListener("dragover", onOver, true);
      window.removeEventListener("dragleave", onLeave, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, [addFiles, guest]);

  // ------------------------------------------------------------ settings actions
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = input;
    setInput("");
    void send(text);
  };

  const testVoice = () => {
    stopSpeech();
    const name = settingsRef.current.name.trim();
    void speak(name ? `Hello ${name}. I'm Stella.` : "Hello. I'm Stella.");
  };

  const clearConversation = async () => {
    interrupt();
    try {
      if (!guest && firebaseUser?.uid) await clearExistingThreadMessages(firebaseUser.uid, thread.id);
      messagesRef.current = [];
      setMessages([]);
      if (!guest) await queryClient.invalidateQueries({ queryKey: ["stella", "thread", thread.id] });
      toast.success("Conversation cleared");
    } catch {
      toast.error("This conversation couldn't be cleared. Please try again.");
    }
  };

  const exportConversation = () => {
    const body = conversationToText(messagesRef.current, settingsRef.current.name);
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `stella-conversation-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const newConversation = async () => {
    if (guest || !firebaseUser?.uid) {
      await clearConversation();
      return;
    }
    try {
      const created = await createNewThread(firebaseUser.uid);
      await queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
      setHistoryOpen(false);
      await navigate({ to: "/chat/$threadId", params: { threadId: created.id } });
    } catch {
      toast.error("A new conversation couldn't be created. Please try again.");
    }
  };

  const removeConversation = async (threadId: string) => {
    if (!firebaseUser?.uid) return;
    try {
      await deleteExistingThread(firebaseUser.uid, threadId);
      await queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
      toast.success("Conversation deleted");
      // Leave the page first, so it never asks for a conversation that is gone.
      if (threadId === thread.id) await navigate({ to: "/chat" });
      queryClient.removeQueries({ queryKey: ["stella", "thread", threadId] });
    } catch {
      toast.error("This conversation couldn't be deleted. Please try again.");
    }
  };

  const renameConversation = async (threadId: string, title: string) => {
    if (!firebaseUser?.uid) return;
    try {
      await renameExistingThread(firebaseUser.uid, threadId, title);
      await queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["stella", "thread", threadId] });
    } catch {
      toast.error("This conversation couldn't be renamed. Please try again.");
    }
  };

  const pinConversation = async (threadId: string, pinned: boolean) => {
    if (!firebaseUser?.uid) return;
    try {
      await setThreadPinnedState(firebaseUser.uid, threadId, pinned);
      await queryClient.invalidateQueries({ queryKey: THREADS_QUERY_KEY });
    } catch {
      toast.error("This conversation couldn't be pinned. Please try again.");
    }
  };

  const signOut = async () => {
    interrupt();
    await queryClient.cancelQueries();
    queryClient.clear();
    await firebaseSignOut();
    await navigate({ to: "/auth", search: { redirect: "/chat" }, replace: true });
  };

  // ------------------------------------------------------------ render
  const tint = settings.colorReactsToState ? STATE_TINTS[orbState] : null;
  const orbColor = tint
    ? `color-mix(in oklab, ${settings.orbColor} 62%, ${tint})`
    : settings.orbColor;
  const rootStyle = {
    "--orb-c": orbColor,
    "--orb-mult": SIZE_SCALE[settings.orbSize] ?? 1,
  } as CSSProperties;

  const orbLabel =
    mode === "chat"
      ? "Focus the written message input"
      : orbState === "listening"
        ? "Stop listening"
        : orbState === "speaking"
          ? "Interrupt Stella"
          : orbState === "thinking"
            ? "Stella is thinking. Tap to cancel"
            : settings.micMode === "push"
              ? "Hold to talk to Stella"
              : "Talk to Stella";

  const voiceActionLabel =
    orbState === "listening"
      ? "Stop listening"
      : orbState === "thinking"
        ? "Cancel reply"
        : orbState === "speaking"
          ? "Interrupt Stella"
          : "Talk to Stella";

  // Text to voice: Stella steps aside while she answers so her words get the room.
  const replying =
    !guest &&
    mode === "text-to-voice" &&
    (orbState === "thinking" || (visible && display?.kind === "reply"));

  return (
    <div
      className="stella-root fixed inset-0 overflow-hidden bg-background text-foreground"
      style={rootStyle}
      data-mode={mode}
    >
      {settings.starfield ? <Starfield /> : null}
      {settings.vignette ? (
        <div aria-hidden className="stella-vignette pointer-events-none absolute inset-0" />
      ) : null}

      <img
        src={stellaLogo}
        alt="Stella"
        width={32}
        height={32}
        draggable={false}
        className="stella-logo-breathe stella-brand pointer-events-none absolute left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-30 size-8 select-none"
      />

      {guest ? (
        <AnimatedSignInButton
          remaining={Math.max(0, GUEST_CHAT_LIMIT - guestChats)}
          reduceMotion={settings.reduceMotion}
          className="stella-history-btn absolute left-[max(3.75rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-30"
        />
      ) : (
        <AnimatedHistoryButton
          count={threads.length}
          active={historyOpen}
          reduceMotion={settings.reduceMotion}
          onClick={() => setHistoryOpen(true)}
          className="absolute left-[max(3.75rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-30"
        />
      )}

      <ModeSwitcher value={mode} onChange={changeMode} />

      <main
        className={cn(
          "stella-stage absolute inset-0",
          settingsOpen && "scale-90 opacity-60 md:-translate-x-[14%]",
        )}
        data-mode={mode}
        data-replying={replying}
        data-tray={!guest && mode === "text-to-voice" && pending.length > 0}
        data-camera={!guest && mode === "vision" ? camera.state : undefined}
      >
        <h1 className="sr-only">Stella</h1>
        {!guest && mode === "vision" ? (
          <VisionView
            videoRef={camera.videoRef}
            state={camera.state}
            mirrored={camera.mirrored}
            orbState={orbState}
            watching={watching}
          />
        ) : null}
        {settings.stageStars ? <div className="stella-stage-stars" aria-hidden /> : null}
        <Conversation
          threadId={thread.id}
          onMessageChange={(index, content) => {
            messagesRef.current = messagesRef.current.map((message, i) => i === index ? { ...message, content } : message);
            setMessages(messagesRef.current);
          }}
          active={mode === "chat"}
          title={thread.title}
          settings={settings}
          onUpdateSettings={update}
          onNewChat={() => void newConversation()}
          onClear={() => void clearConversation()}
          onExport={exportConversation}
          messages={messages}
          thinking={mode === "chat" && orbState === "thinking"}
          notice={mode === "chat" && visible && display?.kind === "notice" ? display.text : null}
          input={input}
          inputRef={inputRef}
          onInputChange={setInput}
          attachments={pending}
          attachBusy={attachBusy}
          onAttach={(files) => void addFiles(files)}
          onRemoveAttachment={removePending}
          onPasteFiles={onPasteFiles}
          onSend={(text) => void send(text)}
          onInterrupt={interrupt}
        />

        <div className="stella-orb-zone">
          <div className="stella-presence relative flex flex-col items-center">
            <Orb
              state={orbState}
              intensity={INTENSITY_SCALE[settings.intensity] ?? 1}
              getLevel={getLevel}
              imageUrl={orbImage}
              aria-label={orbLabel}
              onClick={onOrbClick}
              onPointerDown={pressStart}
              onPointerUp={pressEnd}
              onPointerLeave={pressEnd}
              onPointerCancel={pressEnd}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if ((e.key === " " || e.key === "Enter") && !e.repeat) pressStart();
              }}
              onKeyUp={(e) => {
                if (e.key === " " || e.key === "Enter") pressEnd();
              }}
            />
          </div>
        </div>
        {mode !== "chat" && !modeLocked ? (
          <div
            className={cn(
              "stella-live-display absolute w-[min(88vw,560px)] text-center transition-opacity duration-700",
              visible ? "opacity-100" : "opacity-0",
            )}
            data-mode={mode}
            data-kind={display?.kind}
            onTransitionEnd={() => {
              if (!visible) setDisplay(null);
            }}
          >
            <p className="sr-only" role="status" aria-live="polite">
              {display?.text ?? ""}
            </p>
            {display ? (
              <p
                key={display.id}
                aria-hidden
                className={cn(
                  "text-balance",
                  display.kind === "reply"
                    ? "text-lg leading-relaxed text-foreground/90 sm:text-xl"
                    : "text-sm leading-relaxed text-muted-foreground",
                )}
              >
                {display.text.split(" ").map((word, i) => (
                  <span key={i}>
                    <span
                      className="stella-word"
                      style={{ animationDelay: `${i * display.wordMs}ms` }}
                    >
                      {word}
                    </span>{" "}
                  </span>
                ))}
              </p>
            ) : null}
          </div>
        ) : null}
      </main>

      <AnimatePresence>
        {modeLocked ? (
          <ModeLockOverlay
            mode={mode}
            reduceMotion={settings.reduceMotion}
            onBackToChat={() => changeMode("chat")}
          />
        ) : null}
      </AnimatePresence>

      {!guest && mode === "text-to-voice" ? (
        <div className="stella-dock stella-enter-up absolute inset-x-0 bottom-0 z-20 flex flex-col items-center justify-center gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
          <AttachmentTray
            items={pending}
            onRemove={removePending}
            className="stella-attach-tray-floating w-full max-w-[640px]"
          />
          <form
            data-tour="voice-bar"
            onSubmit={onSubmit}
            className="stella-bar flex h-12 w-full max-w-[640px] items-center gap-2 rounded-full border border-hairline bg-background/60 pl-1.5 pr-1.5 backdrop-blur-md focus-within:border-orb/60"
          >
            <AttachButton
              onFiles={(files) => void addFiles(files)}
              busy={attachBusy}
              count={pending.length}
              className="rounded-full"
            />
            <label htmlFor="stella-message" className="sr-only">
              Message Stella
            </label>
            <input
              id="stella-message"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={onPasteFiles}
              placeholder={pending.length > 0 ? "Ask about your files" : "Message Stella"}
              autoComplete="off"
              enterKeyHint="send"
              className="min-w-0 flex-1 bg-transparent text-base text-foreground caret-orb outline-hidden placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={onVoiceButton}
              aria-pressed={orbState === "listening"}
              aria-label={orbState === "listening" ? "End voice input" : "Start voice input"}
              title="Talk with Stella hands-free"
              className={cn(
                "stella-bar-voice stella-press flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                orbState === "listening"
                  ? "stella-pulse border-orb bg-orb text-background"
                  : "border-hairline text-foreground hover:border-orb/60",
              )}
            >
              <Mic className="size-4" aria-hidden />
              <span className="stella-bar-voice-label">
                {orbState === "listening" ? "Listening" : "Voice"}
              </span>
            </button>
            <button
              type="submit"
              aria-label="Send message"
              disabled={!input.trim() && pending.length === 0}
              className="stella-press grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-orb text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:scale-75 disabled:cursor-default disabled:opacity-25"
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      ) : null}

      {!guest && mode === "vision" ? (
        <VisionControls
          state={camera.state}
          error={camera.error}
          canFlip={camera.canFlip}
          orbState={orbState}
          watching={watching}
          onStart={() => void camera.start()}
          onStop={() => {
            interrupt();
            camera.stop();
          }}
          onFlip={camera.flip}
          onLook={onVisionLook}
          onTalk={onVoiceButton}
          onToggleWatching={toggleWatching}
        />
      ) : null}

      {mode === "voice" ? (
        <div className="stella-dock stella-enter-up absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            data-tour="voice-button"
            onClick={onVoiceButton}
            aria-pressed={orbState === "listening"}
            className={cn(
              "stella-voice-btn stella-press flex h-12 cursor-pointer items-center gap-2 rounded-full border px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              orbState === "listening"
                ? "stella-pulse border-orb bg-orb text-background"
                : "border-hairline bg-background/60 text-foreground backdrop-blur-md hover:border-orb/60",
            )}
          >
            <Mic className="size-4" aria-hidden />
            <span className="stella-voice-label">{voiceActionLabel}</span>
          </button>
          <p className="text-center text-xs text-muted-foreground" aria-live="polite">
            {orbState === "listening"
              ? "Speak naturally. Stella answers when you pause."
              : orbState === "thinking"
                ? "Stella is thinking…"
                : orbState === "speaking"
                  ? "Her words appear here as she speaks."
                  : "Tap Stella or the button, then start talking."}
          </p>
        </div>
      ) : null}

      {!guest ? (
        <motion.button
          type="button"
          data-tour="connectors"
          aria-label="Open app connectors"
          title="Google Workspace connectors"
          {...(!settings.reduceMotion
            ? {
                whileHover: { scale: 1.09, y: -1 },
                whileTap: { scale: 0.92 },
                transition: { type: "spring", stiffness: 360, damping: 22 },
              }
            : {})}
          onClick={() => {
            setSettingsTab("apps");
            setSettingsOpen(true);
          }}
          className="stella-enter-up absolute right-[max(3.5rem,calc(env(safe-area-inset-right)+2.75rem))] top-[max(1rem,env(safe-area-inset-top))] z-30 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Plug className="size-[17px]" aria-hidden />
          {workspaceToken ? (
            <span aria-hidden className="absolute right-1.5 top-1.5 flex size-2 items-center justify-center">
              {!settings.reduceMotion ? (
                <motion.span
                  animate={{ scale: [1, 2.2], opacity: [0.65, 0] }}
                  transition={{ duration: 2, repeat: Number.POSITIVE_INFINITY, ease: "easeOut" }}
                  className="absolute inset-0 rounded-full bg-orb"
                />
              ) : null}
              <span className="relative size-2 rounded-full bg-orb ring-2 ring-background" />
            </span>
          ) : null}
        </motion.button>
      ) : null}

      <button
        type="button"
        aria-label="Open settings"
        data-tour="settings"
        onClick={() => {
          setSettingsTab(undefined);
          setSettingsOpen(true);
        }}
        data-open={settingsOpen}
        className="stella-gear stella-enter-up absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] z-30 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <SettingsIcon className="size-[18px]" aria-hidden />
      </button>

      <HistoryPanel
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        threads={threads}
        activeThreadId={thread.id}
        account={account}
        reduceMotion={settings.reduceMotion}
        hasActiveMessages={messages.length > 0}
        onNewChat={() => void newConversation()}
        onDeleteThread={(threadId) => void removeConversation(threadId)}
        onRenameThread={(threadId, title) => void renameConversation(threadId, title)}
        onPinThread={(threadId, pinned) => void pinConversation(threadId, pinned)}
        onSignOut={() => void signOut()}
        onOpenSettings={() => setSettingsOpen(true)}
        onExportActive={exportConversation}
        onClearActive={() => void clearConversation()}
      />

      <SettingsPanel
        open={settingsOpen}
        onOpenChange={(nextOpen) => {
          setSettingsOpen(nextOpen);
          if (!nextOpen) setSettingsTab(undefined);
        }}
        initialTab={settingsTab}
        enabledConnectors={enabledConnectors}
        onToggleConnector={(id: ConnectorId, next: boolean) => {
          setEnabledConnectors((prev) => {
            const updated = { ...prev, [id]: next };
            saveEnabledConnectors(updated);
            return updated;
          });
        }}
        onAskAboutContent={(prompt) => {
          setSettingsOpen(false);
          setSettingsTab(undefined);
          changeMode("chat");
          setInput(prompt.slice(0, 6000));
          window.setTimeout(() => inputRef.current?.focus(), 120);
        }}
        settings={settings}
        update={update}
        voices={voices}
        voiceSupported={synthSupported()}
        hasConversation={messages.length > 0}
        account={account}
        onReplayTour={() => {
          setSettingsOpen(false);
          setTutorialOpen(true);
        }}
        onSignOut={() => void signOut()}
        onTestVoice={testVoice}
        onClearConversation={() => void clearConversation()}
        onExportConversation={exportConversation}
        onResetSettings={() => {
          interrupt();
          setOrb("idle");
          setSettings({
            ...DEFAULT_SETTINGS,
            tutorialCompleted: settingsRef.current.tutorialCompleted,
          });
        }}
      />
      <DropOverlay active={dragging} />
      <OnboardingTutorial
        open={tutorialOpen}
        initialSettings={settings}
        reduceMotion={settings.reduceMotion}
        onSaveProfile={update}
        onComplete={completeTutorial}
      />
      {guest ? (
        <SignInGate
          open={signInGateOpen}
          chatsUsed={guestChats}
          reduceMotion={settings.reduceMotion}
        />
      ) : null}
    </div>
  );
}
