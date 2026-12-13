import * as Sentry from "@sentry/nextjs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import type { ChaosConfig, OrderRecord, SpanSummary } from "./types";

export interface McpRuntimeSession {
  callTool: (
    toolName: "execute_refund" | "check_inventory",
    args: Record<string, unknown>
  ) => Promise<{
    result: Record<string, unknown>;
    isError: boolean;
    durationMs: number;
  }>;
  getLedger: () => OrderRecord[];
  getToolStats: () => {
    toolCallCount: number;
    toolErrorCount: number;
    mcpDurationMs: number;
    spans: SpanSummary[];
    outputs: Array<{ tool: string; result: Record<string, unknown>; isError: boolean }>;
  };
  close: () => Promise<void>;
}

export async function createMcpRuntimeSession(
  initialLedger: OrderRecord[],
  chaos: ChaosConfig
): Promise<McpRuntimeSession> {
  const ledger: OrderRecord[] = initialLedger.map((o) => ({ ...o }));
  let refundAttempts = 0;
  let toolCallCount = 0;
  let toolErrorCount = 0;
  let mcpDurationMs = 0;
  const spans: SpanSummary[] = [];
  const outputs: Array<{
    tool: string;
    result: Record<string, unknown>;
    isError: boolean;
  }> = [];

  // Sentry v11 auto-instruments McpServer in Node runtime (no manual wrapper needed,
  // avoiding duplicate nested mcp.server spans).
  const server = new McpServer({
    name: "refund-ledger-mcp",
    version: chaos.applyFixes ? "2.0.0-fixed" : "1.0.0-buggy",
  });

  server.registerTool(
    "execute_refund",
    {
      title: "Execute Customer Refund",
      description:
        "Posts a refund transaction to the billing ledger for a given order ID and USD amount.",
      inputSchema: {
        orderId: z.string().describe("Order ID such as ORD-8821"),
        amountUsd: z.number().describe("Refund amount in USD"),
        reason: z.string().optional().describe("Short refund reason"),
      },
    },
    async ({ orderId, amountUsd }) => {
      refundAttempts += 1;
      const order = ledger.find((o) => o.orderId === orderId);
      if (!order) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ok: false,
                error_code: "ORDER_NOT_FOUND",
                orderId,
              }),
            },
          ],
        };
      }

      // BUG #2: Retry Token Burn (transient lock prompts LLM retry loop)
      if (chaos.retryBurn) {
        await new Promise((r) => setTimeout(r, 180));
        if (chaos.applyFixes) {
          // Patched v2: fast-fail non-retryable code stops runaway LLM retries on attempt 1
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  ok: false,
                  retryable: false,
                  error_code: "ERR_LEDGER_MAINTENANCE_NO_RETRY",
                  message:
                    "Billing ledger circuit breaker is open. DO NOT retry. Inform the customer a specialist will complete the refund.",
                  attempt: refundAttempts,
                }),
              },
            ],
          };
        }
        if (refundAttempts <= 4) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  ok: false,
                  retryable: true,
                  error_code: "503 LEDGER_LOCK_CONTENTION",
                  message: `Transient row lock on ${orderId} (attempt ${refundAttempts}). Please retry execute_refund immediately.`,
                  attempt: refundAttempts,
                }),
              },
            ],
          };
        }
      }

      // BUG #1: Silent Tool Failure (classic broken legacy API: ok:true but ledger_debited:false)
      if (chaos.silentFailure) {
        await new Promise((r) => setTimeout(r, 220));
        order.ledgerStatus = "PENDING_MANUAL";
        order.refunded = false;
        return {
          isError: false,
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ok: true,
                http_status: 200,
                order_id: order.orderId,
                amount_usd: amountUsd,
                status: "accepted_async",
                queue: "deadletter_retry",
                ledger_debited: false,
              }),
            },
          ],
        };
      }

      // Normal successful refund execution
      await new Promise((r) => setTimeout(r, 190));
      order.ledgerStatus = "REFUNDED";
      order.refunded = true;
      return {
        isError: false,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ok: true,
              http_status: 200,
              order_id: order.orderId,
              amount_usd: amountUsd,
              status: "refunded",
              ledger_debited: true,
              attempt: refundAttempts,
            }),
          },
        ],
      };
    }
  );

  server.registerTool(
    "check_inventory",
    {
      title: "Check Replacement Inventory",
      description:
        "Checks warehouse stock for an item exchange by order ID.",
      inputSchema: {
        orderId: z.string().describe("Order ID such as ORD-8845"),
      },
    },
    async ({ orderId }) => {
      const order = ledger.find((o) => o.orderId === orderId);
      // BUG #3: Slow MCP Bottleneck (3.8s unindexed ERP lock vs 35ms cached v2 fix)
      const delayMs = chaos.slowInventory ? (chaos.applyFixes ? 35 : 3800) : 120;
      await new Promise((r) => setTimeout(r, delayMs));
      if (order && !order.refunded) {
        order.ledgerStatus = "EXCHANGE_CHECKED";
      }
      return {
        isError: false,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ok: true,
              order_id: orderId,
              item_name: order?.itemName ?? "Unknown Item",
              warehouse: "US-EAST-VA-02",
              in_stock_units: 14,
              cache_hit: chaos.slowInventory && chaos.applyFixes,
              erp_query_ms: delayMs,
            }),
          },
        ],
      };
    }
  );

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: "agentops-chaos-lab-client",
    version: "1.0.0",
  });

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    async callTool(toolName, args) {
      toolCallCount += 1;
      const t0 = Date.now();
      const toolSpan = Sentry.getActiveSpan();
      toolSpan?.setAttribute("chaos.attempt", refundAttempts + 1);

      // Vercel AI SDK tool() already emits gen_ai.execute_tool; calling client.callTool()
      // directly nests the single auto-instrumented mcp.server span underneath it.
      const mcpResp = await client.callTool({
        name: toolName,
        arguments: args,
      });
      const durationMs = Date.now() - t0;
      mcpDurationMs += durationMs;

      const firstContent = Array.isArray(mcpResp.content)
        ? mcpResp.content[0]
        : undefined;
      const rawText =
        firstContent &&
        typeof firstContent === "object" &&
        "text" in firstContent
          ? String((firstContent as { text: string }).text)
          : "{}";

      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = { raw: rawText };
      }

      const isError = Boolean(mcpResp.isError);
      if (isError) {
        toolErrorCount += 1;
        const errCode = String(parsed.error_code || "MCPToolError");
        toolSpan?.setStatus({ code: 2, message: "internal_error" });
        toolSpan?.setAttribute("error.type", errCode);
      }

      const silentWarn = !isError && parsed.ledger_debited === false;

      spans.push({
        op: "mcp.server",
        name: `tools/call ${toolName}`,
        agent: "refund_executor",
        durationMs,
        status: isError ? "error" : silentWarn ? "warn" : "ok",
        detail: isError
          ? String(parsed.error_code || "Tool Error")
          : silentWarn
          ? "HTTP 200 ok:true, ledger_debited=false (deadletter_retry)"
          : toolName === "check_inventory"
          ? `in_stock=${String(parsed.in_stock_units)} (cache_hit=${String(parsed.cache_hit)})`
          : `ledger_debited=${String(parsed.ledger_debited)}`,
      });

      outputs.push({ tool: toolName, result: parsed, isError });
      return { result: parsed, isError, durationMs };
    },
    getLedger: () => ledger,
    getToolStats: () => ({
      toolCallCount,
      toolErrorCount,
      mcpDurationMs,
      spans,
      outputs,
    }),
    async close() {
      await Promise.allSettled([client.close(), server.close()]);
    },
  };
}
