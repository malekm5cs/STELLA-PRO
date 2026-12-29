/** Reads a server-only secret from Node process.env or Cloudflare Workers' globalThis.__env__ binding. */
export function getServerEnv(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env[name] : undefined;
  if (fromProcess && fromProcess.length > 0) return fromProcess;

  const cfEnv = (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const fromCf = cfEnv?.[name];
  if (typeof fromCf === "string" && fromCf.length > 0) return fromCf;

  return undefined;
}
