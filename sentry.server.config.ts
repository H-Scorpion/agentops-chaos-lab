import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 1.0,
  // Sentry v11 defaults enable vercelAIIntegration, MCP auto-instrumentation,
  // traceLifecycle: "stream", and dataCollection.genAI/mcp/userInfo.
  beforeSendSpan(span) {
    const attrs = span.attributes;
    if (!attrs) return span;

    // Sentry Agents dashboard groups runs by `gen_ai.agent.name`, while Vercel AI SDK's
    // experimental_telemetry sets `gen_ai.function_id`. Backfill missing agent names so
    // all 4 stages (triage_router, policy_checker, refund_executor, hallucination_guard)
    // show up cleanly instead of "(no value)".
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

    return span;
  },
});
