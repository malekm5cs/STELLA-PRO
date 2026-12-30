import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { MAX_ATTACHMENTS, REQUEST_DATA_BUDGET, SENT_MIME_TYPES } from "./attachments";
import { getServerEnv } from "./env.server";
import { generateStellaReply } from "./reply.server";

// Limits keep a public, sign-in-free endpoint from being used for oversized requests.
const requestSchema = z.object({
  messages: z
    .array(
      z
        .object({
          role: z.enum(["user", "assistant"]),
          content: z.string().max(8000),
          attachments: z
            .array(
              z.object({
                name: z.string().max(200),
                mimeType: z.enum(SENT_MIME_TYPES),
                data: z.string().min(1).max(REQUEST_DATA_BUDGET),
              }),
            )
            .max(MAX_ATTACHMENTS)
            .optional(),
        })
        .refine((m) => m.content.trim().length > 0 || (m.attachments?.length ?? 0) > 0, {
          message: "A message needs text or a file.",
        }),
    )
    .refine(
      (messages) =>
        messages.reduce(
          (total, m) => total + (m.attachments ?? []).reduce((n, a) => n + a.data.length, 0),
          0,
        ) <= REQUEST_DATA_BUDGET,
      { message: "The attached files are too large together." },
    )
    .min(1)
    .max(20),
  profile: z.object({
    name: z.string().max(60),
    personality: z.enum(["Precise", "Friendly", "Direct", "Calm", "Playful"]),
    length: z.enum(["Short", "Balanced", "Detailed"]),
    language: z.string().min(1).max(40),
    customInstructions: z.string().max(2000),
    proactive: z.boolean(),
    // Newer options fall back to Stella's usual behaviour when a caller omits them.
    aboutYou: z.string().max(1000).default(""),
    role: z.enum(["Assistant", "Tutor", "Coach", "Brainstormer", "Critic"]).default("Assistant"),
    formality: z.enum(["Casual", "Neutral", "Formal"]).default("Neutral"),
    explainLevel: z.enum(["Simple", "Standard", "Expert"]).default("Standard"),
    creativity: z.number().int().min(0).max(2).default(1),
    emoji: z.boolean().default(false),
    pushback: z.boolean().default(true),
    webSearch: z.boolean().default(false),
  }),
  vision: z.literal(true).optional(),
  workspaceContext: z.string().max(12_000).optional(),
});

/** Stella's built-in AI service: the Gemini key stays on the server. */
export const generateReply = createServerFn({ method: "POST" })
  .inputValidator((d) => requestSchema.parse(d))
  .handler(async ({ data }) =>
    generateStellaReply(
      data.messages,
      data.profile,
      getServerEnv("GEMINI_API_KEY"),
      data.vision === true,
      data.workspaceContext,
    ),
  );
