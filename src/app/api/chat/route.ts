import * as Sentry from "@sentry/nextjs";
import { after, NextResponse } from "next/server";
import { runChaosAgentPipeline } from "@/lib/agents";
import { ChatRequestSchema, PERSONAS } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// Lightweight per-IP sliding window rate limiter (30 requests / 10 min)
const ipBuckets = new Map<string, number[]>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQ_PER_WINDOW = 30;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = (ipBuckets.get(ip) ?? []).filter((ts) => now - ts < WINDOW_MS);
  if (prev.length >= MAX_REQ_PER_WINDOW) {
    ipBuckets.set(ip, prev);
    return false;
  }
  prev.push(now);
  ipBuckets.set(ip, prev);
  return true;
}

export async function POST(request: Request) {
  const vercelRegion = process.env.VERCEL_REGION || "local";
  const forwarded = request.headers.get("x-forwarded-for") || "127.0.0.1";
  const clientIp = forwarded.split(",")[0].trim();

  if (!checkRateLimit(clientIp)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Rate limit exceeded (30 requests per 10 minutes). Please wait briefly and try again.",
      },
      { status: 429 }
    );
  }

  let parsedBody;
  try {
    const raw = await request.json();
    parsedBody = ChatRequestSchema.parse(raw);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? `Invalid request payload: ${err.message}`
            : "Invalid request payload",
      },
      { status: 400 }
    );
  }

  const persona = PERSONAS[parsedBody.personaId];

  // Start a clean standalone trace per scenario turn so multiple clicks on one page
  // don't merge into the initial browser pageload trace.
  return Sentry.startNewTrace(async () => {
    return Sentry.startSpan(
      {
        name: `POST /api/chat (${parsedBody.chaos.applyFixes ? "v2-fixed" : "v1-buggy"})`,
        op: "http.server",
        attributes: {
          "app.version": parsedBody.chaos.applyFixes ? "v2-fixed" : "v1-buggy",
          "chaos.silent_failure": parsedBody.chaos.silentFailure,
          "chaos.retry_burn": parsedBody.chaos.retryBurn,
          "chaos.slow_inventory": parsedBody.chaos.slowInventory,
          "chaos.context_drift": parsedBody.chaos.contextDrift,
          "chaos.smart_router": parsedBody.chaos.smartRouter,
          "chaos.provider": parsedBody.chaos.provider,
        },
      },
      async () => {
        Sentry.setConversationId(parsedBody.conversationId);
        Sentry.setUser({
          id: persona.id,
          email: persona.email,
          username: persona.name,
        });

        try {
          const payload = await runChaosAgentPipeline(parsedBody, vercelRegion);

          after(async () => {
            await Sentry.flush(2000);
          });

          return NextResponse.json(payload, { status: 200 });
        } catch (err) {
          Sentry.captureException(err);
          after(async () => {
            await Sentry.flush(2000);
          });

          const msg =
            err instanceof Error ? err.message : "Unexpected agent pipeline error";
          const isUpstreamBusy =
            msg.includes("503") || msg.includes("429") || msg.includes("UNAVAILABLE");

          return NextResponse.json(
            {
              ok: false,
              vercelRegion,
              error: isUpstreamBusy
                ? `Upstream LLM temporarily busy (${msg.slice(0, 140)}). This exception has been captured as a linked Sentry Issue — try clicking again or switch Provider to OpenRouter.`
                : msg.slice(0, 240),
            },
            { status: isUpstreamBusy ? 503 : 500 }
          );
        }
      }
    );
  });
}
