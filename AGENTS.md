<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Stella

- All Stella logic lives in `src/lib/stella/` (settings, API client, speech helpers) and `src/components/stella/`; the page is client-only (`<ClientOnly>` in `src/routes/index.tsx`) because it reads localStorage and browser speech APIs on first render.
- Replies come only from `askStella` in `src/lib/stella/api.ts`: it calls the server function `generateReply` (`reply.functions.ts` -> `reply.server.ts`, Gemini with the `GEMINI_API_KEY` secret and the system prompt built from the profile), or POSTs the same JSON to `VITE_STELLA_API_URL` when that is set. Never add an API key or a model call to browser code. Why: the user chose their own Gemini key, kept server-side.
- The orb is animated by one requestAnimationFrame loop in `Orb.tsx` that writes `--o-*` CSS variables and blends states by weight; add new motion there, not as separate CSS animations, so state changes stay smooth and reduced-motion stays honoured. On phones and touch screens the surface is drawn by `orb-warp.ts` (WebGL) in place of the SVG filter, and star layers move by `translate`, never `background-position`. Why: the filter is blurry and slow there, and repainting stutters.
- The orb/accent color is the registered CSS property `--orb-c` (Tailwind `orb`); style accents with it rather than fixed colors.
- Settings controls use native range/select/color inputs with real labels for accessibility; keep new controls labelled the same way.
- Lovable Cloud owns accounts, profiles, preferences, threads, and messages; all private reads/writes go through `history.functions.ts` with `requireSupabaseAuth`, never route loaders or browser-only checks. Why: each user must see only their own synced data.
- The public `/dashboard` opens Stella in memory-only visitor mode; existing signed-in users continue to private threads, and `/auth` redirects to the dashboard. Never remove the private server checks to serve visitors. Why: direct access must not expose anyone else's saved conversations.
- Chat threads use dedicated `/chat/$threadId` routes under the managed `_authenticated` gate, and the visible transcript/composer use AI Elements primitives. Why: reloadable history and consistent chat behavior without custom routing or duplicate UI foundations.
- `reply.server.ts` asks the fastest Gemini model first and starts the next one alongside it when the current one fails or stays silent for `HEDGE_MS`; the first reply wins. Keep slower or thinking models as backups only. Why: the larger models can take 15s+ and replies must feel instant.
- Attachment rules (types, limits, shrinking images) live in `src/lib/stella/attachments.ts`; the UI is `components/stella/Attachments.tsx`, shared by both composers, with pending files held in `Stella.tsx`. File contents (base64) stay in memory and go only to `generateReply`; `appendMessage` and localStorage get `toAttachmentInfo` output. Why: the user chose not to store files, and the request must stay under `REQUEST_DATA_BUDGET`.
- Vision mode: `components/stella/Vision.tsx` owns the camera (`useCamera`, view, controls) and `lib/stella/vision.ts` the prompts and frame capture. `send` in `Stella.tsx` attaches one fresh frame per Vision message, passes `vision: true` to `generateReply`, and strips the frame's data once the reply arrives; keep-watching looks (`auto`) are never shown or saved as user messages. Why: only the newest frame is meaningful, and frames must not pile up in requests or storage.
- Settings sections are tabs in `SettingsPanel.tsx` (`TABS` + `TAB_TITLES`), built from the local `Group`/`Toggle`/`Range`/`Segmented`/`Field` rows; add a new option as a row in the matching tab and a key in `DEFAULT_SETTINGS` (old accounts get the default through `mergeSettings`). Why: one consistent look, and saved preferences must keep loading.
- The "Calmer screen" setting sets `data-motion="reduced"` on `<html>`; one global rule in `src/styles.css` stills every CSS animation and `Orb.tsx` checks it too. New JS-driven motion must check it as well; never reset `transform` on the sliding markers, they are positioned with it. Why: panels and dialogs render outside the Stella root.
- A new option that changes how Stella answers needs four places: `Settings` + `DEFAULT_SETTINGS`, `Profile`/`toProfile`, the zod profile in `reply.functions.ts` (with `.default()`), and `buildSystemPrompt` in `reply.server.ts`. Why: the profile is validated on the server, and callers of `VITE_STELLA_API_URL` may send the older shape.
- Phone layout is one `@media (max-width: 640px)` section at the end of `src/styles.css` (`--stella-tabs` = room for the bottom tab bar; bottom controls carry `stella-dock`). Change phones there, never by editing the shared rules above it. Why: the user wants phone and laptop layouts kept separate.
- Rules for headings, the history list and web use: `src/lib/stella/AGENTS.md`.
- Cloudflare deploys outside Lovable use `bun run cf:deploy` (`wrangler.jsonc` + `scripts/cloudflare-prepare.ts`, images copied from `cloudflare/assets/`); keep heavy browser-only libraries out of the server build (`import.meta.env.SSR` guard, as in `ai-elements/message.tsx`). Why: the free Worker upload limit is 3 MiB compressed.
- The Stella mark is the real image `src/assets/stella-logo.png`, imported directly (`import stellaLogo from "@/assets/stella-logo.png"`), not a `.asset.json` pointer. Why: the user asked for the image file itself. The other images still use CDN pointers, which `scripts/cloudflare-prepare.ts` copies from `cloudflare/assets/`.
