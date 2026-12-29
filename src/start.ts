import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly while allowing AI Studio preview proxy origins.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
  secFetchSite: (value) => value === "same-origin" || value === "same-site" || value === "none",
  origin: (origin, ctx) => {
    const reqOrigin = new URL(ctx.request.url).origin;
    if (origin === reqOrigin) return true;
    const forwardedHost = ctx.request.headers.get("x-forwarded-host");
    if (forwardedHost && origin === `https://${forwardedHost}`) return true;
    try {
      const host = new URL(origin).hostname;
      return (
        host.endsWith(".run.app") ||
        host.endsWith(".workers.dev") ||
        host.endsWith(".pages.dev") ||
        host === "localhost" ||
        host === "127.0.0.1"
      );
    } catch {
      return false;
    }
  },
});

export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
