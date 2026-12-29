import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const root = process.cwd();
const assetsDir = join(root, "src/assets");
const clientDir = join(root, "dist/client");
const config = join(root, "dist/server/wrangler.json");

if (!existsSync(config)) {
  console.error("Missing dist/server/wrangler.json. Run `vite build` with a Cloudflare preset first.");
  process.exit(1);
}

for (const file of readdirSync(assetsDir)) {
  if (!file.endsWith(".asset.json")) continue;
  const meta = JSON.parse(readFileSync(join(assetsDir, file), "utf8")) as { url?: string };
  const url = meta.url;
  if (!url) continue;

  const source = join(root, "cloudflare/assets", basename(url));
  if (!existsSync(source)) {
    console.error(`Missing cloudflare/assets/${basename(url)} (needed by src/assets/${file}).`);
    process.exit(1);
  }

  const target = join(clientDir, url.replace(/^\/+/, ""));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}

const wrangler = JSON.parse(readFileSync(config, "utf8")) as {
  compatibility_flags?: string[];
  vars?: Record<string, string>;
};

wrangler.compatibility_flags = [
  ...new Set([...(wrangler.compatibility_flags ?? []), "nodejs_compat"]),
];

const vars = { ...wrangler.vars };
// Public values only. GEMINI_API_KEY is a secret: `npm run cf:secret`.
delete vars["GEMINI_API_KEY"];
wrangler.vars = vars;

writeFileSync(config, JSON.stringify(wrangler, null, 2));
