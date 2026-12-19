import * as Sentry from "@sentry/nextjs";
import type { StreamedSpanJSON } from "@sentry/core";
import type { z } from "zod";

/**
 * Drop-in Sentry v11 `beforeSendSpan` hook for production Vercel AI SDK + MCP apps.
 *
 * 1. Fixes `(no value)` agent grouping in Sentry Explore -> Agents by backfilling
 *    `gen_ai.agent.name` from `gen_ai.function_id` / `ai.telemetry.functionId` / span name.
 * 2. Redacts common API key patterns from span attributes before telemetry leaves the server.
 */
export function sentryAgentGuardBeforeSendSpan(
  span: StreamedSpanJSON
): StreamedSpanJSON {
  const attrs = span.attributes;
  if (!attrs) return span;

  const op = typeof attrs["sentry.op"] === "string" ? attrs["sentry.op"] : "";
  if (op.startsWith("gen_ai.") && !attrs["gen_ai.agent.name"]) {
    const fnId =
      (typeof attrs["gen_ai.function_id"] === "string" &&
        attrs["gen_ai.function_id"]) ||
      (typeof attrs["ai.telemetry.functionId"] === "string" &&
        attrs["ai.telemetry.functionId"]) ||
      (span.name.startsWith("invoke_agent ")
        ? span.name.slice("invoke_agent ".length).trim()
        : "");

    if (fnId) {
      attrs["gen_ai.agent.name"] = fnId;
    }
  }

  for (const [k, v] of Object.entries(attrs)) {
    if (
      typeof v === "string" &&
      /(AIza[0-9A-Za-z_-]{20,}|sk-or-v1-[0-9a-f]{20,}|ghp_[0-9A-Za-z]{20,})/.test(
        v
      )
    ) {
      attrs[k] = "[REDACTED_SECRET]";
    }
  }

  return span;
}

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  const slice =
    first >= 0 && last > first ? trimmed.slice(first, last + 1) : trimmed;
  return JSON.parse(slice);
}

/**
 * Provider-aware structured output helper.
 *
 * When `skipStrictSchema` is true (e.g. open-weight endpoints such as OpenRouter
 * `google/gemma-4-26b-a4b-it:free` that report `structured_outputs: false`), we skip
 * the doomed `Output.object` round-trip and go straight to single-shot JSON mode + Zod
 * validation. This eliminates `AI_NoObjectGeneratedError` and cuts open-weight latency
 * roughly in half by avoiding a wasted failed LLM round-trip.
 */
export async function generateStructuredSafe<T>(params: {
  schema: z.ZodType<T>;
  skipStrictSchema?: boolean;
  primary: () => Promise<{
    output: T;
    usage: { inputTokens?: number; outputTokens?: number };
  }>;
  jsonFallback: () => Promise<{
    text: string;
    usage: { inputTokens?: number; outputTokens?: number };
  }>;
  defaultValue: T;
}): Promise<{ output: T; inputTokens: number; outputTokens: number }> {
  if (!params.skipStrictSchema) {
    try {
      const res = await params.primary();
      return {
        output: res.output,
        inputTokens: res.usage.inputTokens ?? 0,
        outputTokens: res.usage.outputTokens ?? 0,
      };
    } catch (err) {
      Sentry.captureException(err, { tags: { recovery: "json_text_fallback" } });
    }
  }

  try {
    const fb = await params.jsonFallback();
    const parsed = params.schema.parse(extractJsonObject(fb.text));
    return {
      output: parsed,
      inputTokens: fb.usage.inputTokens ?? 0,
      outputTokens: fb.usage.outputTokens ?? 0,
    };
  } catch (err) {
    Sentry.captureException(err, { tags: { recovery: "deterministic_default" } });
    return { output: params.defaultValue, inputTokens: 0, outputTokens: 0 };
  }
}
