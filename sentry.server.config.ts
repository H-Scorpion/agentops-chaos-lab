import * as Sentry from "@sentry/nextjs";
import { sentryAgentGuardBeforeSendSpan } from "./src/lib/sentry-agent-guard";

Sentry.init({
  dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 1.0,
  // Sentry v11 defaults enable vercelAIIntegration, MCP auto-instrumentation,
  // traceLifecycle: "stream", and dataCollection.genAI/mcp/userInfo.
  beforeSendSpan: sentryAgentGuardBeforeSendSpan,
});
