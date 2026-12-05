// ============================================================================
// MatchPoint AI — Claude client + JSON schema guard (server only)
// src/lib/ai/claude.ts
//
// Every model response is untrusted: it is parsed and validated against a Zod
// schema before anything is persisted. One retry on invalid output.
// ============================================================================

import Anthropic from '@anthropic-ai/sdk';
import type { z } from 'zod';

export const CLAUDE_MODEL = 'claude-sonnet-4-6';
const MAX_ATTEMPTS = 2;

let client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  if (client) return client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Missing ANTHROPIC_API_KEY');
  client = new Anthropic({ apiKey: key });
  return client;
}

/** Extracts the first JSON object from a model reply (tolerates code fences). */
export function extractJsonObject(text: string): unknown {
  const stripped = text.replace(/```(?:json)?/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) throw new SyntaxError('No JSON object in model reply');
  return JSON.parse(stripped.slice(start, end + 1));
}

export interface JsonRequest<T> {
  content: Anthropic.MessageParam['content'];
  maxTokens: number;
  schema: z.ZodType<T>;
  label: string;
}

/**
 * Calls Claude and returns the schema-validated result.
 * Throws after MAX_ATTEMPTS invalid responses.
 */
export async function requestJson<T>(req: JsonRequest<T>): Promise<T> {
  const anthropic = getAnthropic();
  let lastReason = 'unknown';

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: req.maxTokens,
      messages: [{ role: 'user', content: req.content }],
    });

    const block = res.content.find((b) => b.type === 'text');
    if (!block || block.type !== 'text') {
      lastReason = 'no text block';
      continue;
    }

    try {
      const parsed = extractJsonObject(block.text);
      const result = req.schema.safeParse(parsed);
      if (result.success) return result.data;
      lastReason = `schema: ${result.error.issues[0]?.message ?? 'invalid'}`;
    } catch (err) {
      lastReason = err instanceof Error ? err.message : 'parse error';
    }
  }

  throw new Error(`[${req.label}] invalid model output after ${MAX_ATTEMPTS} attempts (${lastReason})`);
}
