# Stella Orbit Chat

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/e1574ba0-ed90-4ecf-814b-c3e9f722d78f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Deploy to Cloudflare Workers

Everything needed is in the project: [Bun](https://bun.sh) runs the commands and Wrangler (Cloudflare's tool) is installed with the other packages.

```sh
bun install          # once, installs Wrangler too
bun run cf:login     # once, opens Cloudflare in the browser
bun run cf:secret    # once, paste the Gemini key when asked (stored as GEMINI_API_KEY)
bun run cf:deploy    # build and upload; prints the site address
```

Other commands:

- `bun run cf:check` builds and shows what would be uploaded, without uploading.
- `bun run cf:preview` runs the Cloudflare build on your computer. Copy `.dev.vars.example` to `.dev.vars` and add the Gemini key first.
- `bun run cf:logs` shows live logs from the deployed Worker.

Notes:

- The Worker is named `stella` (`wrangler.jsonc`). Change the name there and in the `cf:secret` and `cf:logs` commands in `package.json` together.
- The backend address and public key are read from `.env` at build time; only the Gemini key is a secret.
- Sign-in with Google only works on addresses the backend allows: add the Cloudflare address to the allowed sign-in addresses before using it.
- Images that Lovable hosts (orb, logos, share picture) are kept in `cloudflare/assets/` and copied into the build. When one is replaced in the app, replace its copy there too.
- The upload is about 1 MiB compressed, inside Cloudflare's free limit of 3 MiB.

