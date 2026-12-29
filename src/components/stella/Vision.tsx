import { Camera, Eye, Mic, ScanEye, SwitchCamera, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { captureFrame } from "@/lib/stella/vision";
import { cn } from "@/lib/utils";

import type { OrbState } from "./Orb";

type Facing = "environment" | "user";
export type CameraState = "off" | "starting" | "on";

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera access is off. Allow the camera for this site, then try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "I couldn't find a camera on this device.";
  }
  return "The camera couldn't start. Close other apps using it and try again.";
}

/** Owns the camera stream for Vision mode; the stream stops whenever `active` is false. */
export function useCamera(active: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef(0);
  const [state, setState] = useState<CameraState>("off");
  const [error, setError] = useState<string | null>(null);
  const [mirrored, setMirrored] = useState(false);
  const [canFlip, setCanFlip] = useState(false);
  const facingRef = useRef<Facing>("environment");

  const stop = useCallback(() => {
    requestRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState("off");
  }, []);

  const start = useCallback(async (facing: Facing = facingRef.current) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser can't share the camera here.");
      return;
    }
    requestRef.current += 1;
    const request = requestRef.current;
    setError(null);
    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (requestRef.current !== request) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      facingRef.current = facing;
      const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
      // Front cameras and webcams read naturally as a mirror; rear cameras don't.
      setMirrored(actual !== "environment");
      setState("on");
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      if (requestRef.current === request) {
        setCanFlip(devices.filter((device) => device.kind === "videoinput").length > 1);
      }
    } catch (problem) {
      if (requestRef.current !== request) return;
      setState("off");
      setError(cameraProblem(problem));
    }
  }, []);

  const flip = useCallback(() => {
    void start(facingRef.current === "environment" ? "user" : "environment");
  }, [start]);

  // The <video> only exists once Vision is showing, so attach after each start.
  useEffect(() => {
    const video = videoRef.current;
    if (state !== "on" || !video || !streamRef.current) return;
    video.srcObject = streamRef.current;
    void video.play().catch(() => undefined);
  }, [state]);

  useEffect(() => {
    if (!active) stop();
  }, [active, stop]);
  useEffect(() => stop, [stop]);

  const capture = useCallback(() => captureFrame(videoRef.current), []);

  return { videoRef, state, error, mirrored, canFlip, start, stop, flip, capture };
}

type ViewProps = {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: CameraState;
  mirrored: boolean;
  orbState: OrbState;
  watching: boolean;
};

/** The live camera picture with its viewfinder marks, behind Stella. */
export function VisionView({ videoRef, state, mirrored, orbState, watching }: ViewProps) {
  return (
    <div className="stella-vision" data-camera={state} data-looking={orbState === "thinking"}>
      <video
        ref={videoRef}
        className="stella-vision-video"
        data-mirrored={mirrored}
        playsInline
        muted
        autoPlay
        aria-label="Live camera view"
      />
      <div className="stella-vision-scrim" aria-hidden />
      <div className="stella-vision-frame" aria-hidden>
        <span />
        <span />
        <span />
        <span />
      </div>
      <div className="stella-vision-sweep" aria-hidden />
      {state === "on" ? (
        <p className="stella-vision-badge" role="status">
          <span className="stella-vision-dot" aria-hidden />
          {orbState === "thinking" ? "Looking" : watching ? "Watching" : "Live"}
        </p>
      ) : null}
    </div>
  );
}

type ControlsProps = {
  state: CameraState;
  error: string | null;
  canFlip: boolean;
  orbState: OrbState;
  watching: boolean;
  onStart: () => void;
  onStop: () => void;
  onFlip: () => void;
  onLook: () => void;
  onTalk: () => void;
  onToggleWatching: () => void;
};

const pill =
  "stella-press flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium backdrop-blur-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-40";
const quiet = "border-hairline bg-background/60 text-foreground hover:border-orb/60";
const lit = "border-orb bg-orb text-background";

export function VisionControls({
  state,
  error,
  canFlip,
  orbState,
  watching,
  onStart,
  onStop,
  onFlip,
  onLook,
  onTalk,
  onToggleWatching,
}: ControlsProps) {
  if (state !== "on") {
    return (
      <div className="stella-vision-intro stella-dock stella-enter-up absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-3 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground" aria-live="polite">
          {error ?? "Stella looks through your camera and tells you what she sees."}
        </p>
        <button
          type="button"
          onClick={onStart}
          disabled={state === "starting"}
          className={cn(pill, lit, "h-12 px-6")}
        >
          <Camera className="size-4" aria-hidden />
          {state === "starting" ? "Starting camera…" : error ? "Try again" : "Turn on camera"}
        </button>
      </div>
    );
  }

  const listening = orbState === "listening";
  const working = orbState === "thinking" || orbState === "speaking";
  return (
    <div
      className="stella-vision-controls stella-dock stella-enter-up absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-2 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      role="group"
      aria-label="Vision controls"
    >
      {canFlip ? (
        <button
          type="button"
          onClick={onFlip}
          aria-label="Switch camera"
          title="Switch camera"
          className={cn(pill, quiet, "w-11 px-0")}
        >
          <SwitchCamera className="size-4" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onToggleWatching}
        aria-pressed={watching}
        title="Stella comments on her own every few seconds"
        className={cn(pill, watching ? "stella-pulse border-orb bg-orb/20 text-foreground" : quiet)}
      >
        <ScanEye className="size-4" aria-hidden />
        <span className="stella-vision-label">Keep watching</span>
      </button>
      <button type="button" onClick={onLook} className={cn(pill, lit, "stella-vision-look px-5")}>
        <Eye className="size-4" aria-hidden />
        {working ? "Stop" : "What do you see?"}
      </button>
      <button
        type="button"
        onClick={onTalk}
        aria-pressed={listening}
        title="Ask Stella about what she sees"
        className={cn(pill, listening ? cn("stella-pulse", lit) : quiet)}
      >
        <Mic className="size-4" aria-hidden />
        <span className="stella-vision-label">{listening ? "Listening" : "Ask"}</span>
      </button>
      <button
        type="button"
        onClick={onStop}
        aria-label="Turn off camera"
        title="Turn off camera"
        className={cn(pill, quiet, "w-11 px-0")}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
