// Runs after `vite build` for a Cloudflare deploy (see README).
// 1. Copies the images Lovable normally hosts into the build, at the same
//    addresses the app asks for, so the orb and logos load on Cloudflare too.
// 2. Passes the public backend address and key from .env to the Worker.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const root = join(import.meta.dirname, "..");
const client = join(root, "dist/client");
const config = join(root, "dist/server/wrangler.json");

if (!existsSync(client) || !existsSync(config)) {
  console.error("No build found in dist/. Run `bun run build` first.");
  process.exit(1);
}

const pointers = join(root, "src/assets");
let copied = 0;
for (const file of readdirSync(pointers).filter((name) => name.endsWith(".asset.json"))) {
  const { url } = JSON.parse(readFileSync(join(pointers, file), "utf8")) as { url: string };
  const source = join(root, "cloudflare/assets", basename(url));
  if (!existsSync(source)) {
    console.error(`Missing cloudflare/assets/${basename(url)} (needed by src/assets/${file}).`);
    process.exit(1);
  }
  const target = join(client, url);
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target);
  copied += 1;
}

const env: Record<string, string> = {};
const envFile = join(root, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line);
    if (match?.[1] && match[2]) env[match[1]] = match[2];
  }
}

const wrangler = JSON.parse(readFileSync(config, "utf8")) as {
  vars?: Record<string, string>;
  compatibility_flags?: string[];
};
// Server code reads secrets from process.env and uses Node built-ins.
wrangler.compatibility_flags = [
  ...new Set([...(wrangler.compatibility_flags ?? []), "nodejs_compat"]),
];
const vars = { ...wrangler.vars };
// Public values only. GEMINI_API_KEY is a secret: `bun run cf:secret`.
for (const name of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]) {
  const value = env[name] ?? env[`VITE_${name}`];
  if (!vars[name] && value) vars[name] = value;
  if (!vars[name]) console.warn(`Warning: ${name} is not set; sign-in and history will fail.`);
}
wrangler.vars = vars;
writeFileSync(config, JSON.stringify(wrangler, null, 2));

console.log(`Cloudflare build ready: ${copied} images copied, backend settings added.`);
