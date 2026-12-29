import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getServerEnv } from "./env.server";
import { generateThreadTitle } from "./title.server";

const titleRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
        files: z.array(z.string().max(200)).max(6).optional(),
      }),
    )
    .min(1)
    .max(12),
});

export const generateTitle = createServerFn({ method: "POST" })
  .inputValidator((d) => titleRequestSchema.parse(d))
  .handler(async ({ data }): Promise<{ title: string | null }> => {
    const messages = data.messages.map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.files !== undefined ? { files: m.files } : {}),
    }));
    const title = await generateThreadTitle(messages, getServerEnv("GEMINI_API_KEY"));
    return { title };
  });
