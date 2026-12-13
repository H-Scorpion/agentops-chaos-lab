# AgentOps Chaos Lab

> Built for the [DEV × Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02) (Dec 9–27, 2026).  
> **Live Demo:** [https://agentops-chaos-lab.vercel.app](https://agentops-chaos-lab.vercel.app)

Interactive multi-agent e-commerce support sandbox demonstrating **4 realistic AI production failures where every HTTP server log says `200 OK`**, and how **Sentry Agent Tracing** (Conversations, Traces, MCP Server Monitoring, Memory Spans, Decision Spans, and AI Agents Dashboards) pinpoints each root cause and verifies the fix.

## What You Can Test (Buggy v1 vs. Patched v2)

| Scenario | What Server Logs Show | What Sentry Agent Tracing Catches | Verified Patched v2 Fix |
| :--- | :--- | :--- | :--- |
| **1. Silent Refund Hallucination** | `POST /api/chat 200 OK` | `mcp.server: execute_refund` returned `ok: true` with `ledger_debited: false`; `gen_ai.decide` flags `grounded_in_tool: No (5%)` & `hallucination_risk: critical` | Strict `ledger_debited === true` verification + Inline Guardrail (`5% → 100%` grounded) |
| **2. 5× Retry Token Burn** | `POST /api/chat 200 OK` | Sawtooth multi-step `gen_ai.generate_content` + `mcp.server` retry loop burning `3,979` tokens across `5` MCP calls (`4` errors) | Non-retryable circuit-breaker (`ERR_LEDGER_MAINTENANCE_NO_RETRY`) + capped step count (`-62.6%` tokens, `-80%` tool calls) |
| **3. Hidden 3.8s MCP Bottleneck** | Slow `200 OK` (users blame the LLM) | Trace waterfall pins `3,803ms` to `mcp.server: check_inventory` while LLM calls stay ~`500ms` | Inventory cache drops MCP latency `3,803ms → 37ms` (`-99.0%`) |
| **4. 3-Turn Context Drift** | `POST /api/chat 200 OK` | `Conversations` replay + `gen_ai.memory.client` (`search_memory` returning `0` records on Turn 3) exposes unauthorized `$420` refund above `$50` Standard cap | Primary policy store fallback + wider history window blocks `$420` payout (`-36.4%` Turn-3 tokens) |
| **5. Clean FAQ Baseline (Smart Router)** | No token/cost attribution | `Agents` dashboard compares fast vs. flagship model cost & token spend | Routes simple FAQ inquiries directly to `gemini-3.5-flash-lite` (`762` tokens, `1.88s`) |

## Architecture

- **Next.js 16 App Router (Node.js runtime)** pinned to Vercel US East (`iad1`)
- **4 Named Agent Stages**: `triage_router` → `policy_checker` (`gen_ai.memory.client`) → `refund_executor` (real `@modelcontextprotocol/sdk` `McpServer` over `InMemoryTransport`, auto-instrumented by Sentry v11) → `hallucination_guard` (`gen_ai.decide`)
- **Per-Turn Trace Isolation + Multi-Turn Conversations**: `Sentry.startNewTrace()` + `Sentry.setConversationId()` + `Sentry.setUser()` + `after(() => Sentry.flush(2000))`
- **Vercel AI SDK v7** (`@ai-sdk/google` with Gemini 3.5 `thinkingLevel: "minimal"` + `@ai-sdk/openai-compatible` OpenRouter open-weight models) + **`@sentry/nextjs` v11**

## Local Setup

```bash
cp .env.example .env.local
# Fill GOOGLE_GENERATIVE_AI_API_KEY and SENTRY_DSN / NEXT_PUBLIC_SENTRY_DSN
npm install
npm run dev
```

## License

MIT
