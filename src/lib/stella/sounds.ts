// Soft interface tones, made in the browser so there are no audio files to load.
export type Cue = "send" | "reply";

const NOTES: Record<Cue, readonly number[]> = {
  send: [520, 780],
  reply: [660, 990, 880],
};

let context: AudioContext | null = null;

/** Plays a short, quiet tone. Silently does nothing where audio is unavailable. */
export function playCue(cue: Cue) {
  if (typeof window === "undefined") return;
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    context ??= new Ctor();
    const ctx = context;
    if (ctx.state === "suspended") void ctx.resume();
    const start = ctx.currentTime + 0.01;
    NOTES[cue].forEach((frequency, index) => {
      const at = start + index * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.05, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.25);
    });
  } catch {
    /* audio unavailable */
  }
}
