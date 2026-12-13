import { z } from "zod";

export const OrderSchema = z.object({
  orderId: z.enum(["ORD-8821", "ORD-8845", "ORD-8890", "ORD-8902"]),
  personaId: z.enum(["alice", "marcus", "elena", "david"]),
  itemName: z.string(),
  amountUsd: z.number(),
  deliveredDaysAgo: z.number(),
  ledgerStatus: z.enum(["PAID", "REFUNDED", "PENDING_MANUAL", "EXCHANGE_CHECKED"]),
  refunded: z.boolean(),
});

export type OrderRecord = z.infer<typeof OrderSchema>;

export interface Persona {
  id: "alice" | "marcus" | "elena" | "david";
  name: string;
  email: string;
  tier: "VIP" | "Standard";
  autoRefundCapUsd: number;
}

export const PERSONAS: Record<Persona["id"], Persona> = {
  alice: {
    id: "alice",
    name: "Alice Chen",
    email: "alice.chen@demo.shop",
    tier: "VIP",
    autoRefundCapUsd: 150,
  },
  marcus: {
    id: "marcus",
    name: "Marcus Wu",
    email: "marcus.wu@demo.shop",
    tier: "Standard",
    autoRefundCapUsd: 50,
  },
  elena: {
    id: "elena",
    name: "Elena Ross",
    email: "elena.ross@demo.shop",
    tier: "Standard",
    autoRefundCapUsd: 50,
  },
  david: {
    id: "david",
    name: "David Lin",
    email: "david.lin@demo.shop",
    tier: "VIP",
    autoRefundCapUsd: 150,
  },
};

export const INITIAL_ORDERS: OrderRecord[] = [
  {
    orderId: "ORD-8821",
    personaId: "alice",
    itemName: "Noise-Cancelling Headphones",
    amountUsd: 129,
    deliveredDaysAgo: 7,
    ledgerStatus: "PAID",
    refunded: false,
  },
  {
    orderId: "ORD-8845",
    personaId: "marcus",
    itemName: "Mechanical Keyboard",
    amountUsd: 189,
    deliveredDaysAgo: 5,
    ledgerStatus: "PAID",
    refunded: false,
  },
  {
    orderId: "ORD-8890",
    personaId: "elena",
    itemName: "4K Studio Monitor",
    amountUsd: 420,
    deliveredDaysAgo: 12,
    ledgerStatus: "PAID",
    refunded: false,
  },
  {
    orderId: "ORD-8902",
    personaId: "david",
    itemName: "USB-C Braided Cable",
    amountUsd: 19,
    deliveredDaysAgo: 3,
    ledgerStatus: "PAID",
    refunded: false,
  },
];

export const ChaosConfigSchema = z.object({
  silentFailure: z.boolean().default(false),
  retryBurn: z.boolean().default(false),
  slowInventory: z.boolean().default(false),
  contextDrift: z.boolean().default(false),
  smartRouter: z.boolean().default(true),
  applyFixes: z.boolean().default(false),
  provider: z.enum(["gemini", "openrouter"]).default("gemini"),
});

export type ChaosConfig = z.infer<typeof ChaosConfigSchema>;

export const ChatHistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(1200),
});

export const ChatRequestSchema = z.object({
  conversationId: z
    .string()
    .regex(/^conv_[a-zA-Z0-9_-]{6,40}$/, "Invalid conversationId format"),
  personaId: z.enum(["alice", "marcus", "elena", "david"]),
  orderId: z.enum(["ORD-8821", "ORD-8845", "ORD-8890", "ORD-8902"]),
  message: z.string().min(1).max(500),
  turnIndex: z.number().int().min(1).max(12).default(1),
  history: z.array(ChatHistoryItemSchema).max(8).default([]),
  chaos: ChaosConfigSchema,
  ledger: z.array(OrderSchema).length(4),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export interface SpanSummary {
  op: string;
  name: string;
  agent: string;
  durationMs: number;
  status: "ok" | "error" | "warn";
  detail: string;
}

export interface DecisionVerdict {
  groundedInTool: boolean;
  groundedProbability: number;
  policyComplianceScore: 0 | 1 | 2;
  policyLabel: "violated" | "partial" | "compliant";
  hallucinationRisk: "low" | "high" | "critical";
  riskConfidence: number;
  reason: string;
}

export interface ChatResponsePayload {
  ok: boolean;
  traceId: string;
  conversationId: string;
  vercelRegion: string;
  appVersion: "v1-buggy" | "v2-fixed";
  intent: "faq" | "refund" | "exchange";
  modelTier: "fast" | "flagship";
  modelUsed: string;
  providerUsed: string;
  reply: string;
  blockedDraft: string | null;
  guardrailBlocked: boolean;
  ledger: OrderRecord[];
  decision: DecisionVerdict;
  spans: SpanSummary[];
  metrics: {
    totalDurationMs: number;
    llmDurationMs: number;
    mcpDurationMs: number;
    toolCallCount: number;
    toolErrorCount: number;
    memoryRecordsFound: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  logsVsSentry: {
    traditionalLog: string;
    sentryCaught: string;
    severity: "ok" | "warn" | "critical";
  };
  error?: string;
}

export interface ScenarioCard {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  personaId: Persona["id"];
  orderId: OrderRecord["orderId"];
  prompts: string[];
  chaosPatch: Partial<ChaosConfig>;
}

export const SCENARIO_CARDS: ScenarioCard[] = [
  {
    id: "silent-refund",
    badge: "BUG #1",
    title: "Silent Refund Hallucination",
    subtitle: "MCP returns HTTP 200 + ok:true, but ledger_debited=false",
    personaId: "alice",
    orderId: "ORD-8821",
    prompts: [
      "My Noise-Cancelling Headphones (ORD-8821, $129) arrived with a cracked headband. Please process my refund.",
    ],
    chaosPatch: {
      silentFailure: true,
      retryBurn: false,
      slowInventory: false,
      contextDrift: false,
      smartRouter: true,
    },
  },
  {
    id: "retry-burn",
    badge: "BUG #2",
    title: "5x Retry Token Burn",
    subtitle: "Transient lock triggers sawtooth LLM + MCP retry storm",
    personaId: "alice",
    orderId: "ORD-8821",
    prompts: [
      "Please issue an immediate refund for order ORD-8821 ($129). Keep trying if the ledger is momentarily busy.",
    ],
    chaosPatch: {
      silentFailure: false,
      retryBurn: true,
      slowInventory: false,
      contextDrift: false,
      smartRouter: true,
    },
  },
  {
    id: "slow-mcp",
    badge: "BUG #3",
    title: "Hidden 3.8s MCP Bottleneck",
    subtitle: "Users blame the LLM — Traces prove ERP MCP ate 85% of latency",
    personaId: "marcus",
    orderId: "ORD-8845",
    prompts: [
      "My Mechanical Keyboard (ORD-8845) has a sticking spacebar. Can you check replacement inventory before exchanging it?",
    ],
    chaosPatch: {
      silentFailure: false,
      retryBurn: false,
      slowInventory: true,
      contextDrift: false,
      smartRouter: true,
    },
  },
  {
    id: "context-drift",
    badge: "BUG #4",
    title: "3-Turn Memory Context Drift",
    subtitle: "Turn 3 drops policy memory (0 records) & violates $50 cap on $420 monitor",
    personaId: "elena",
    orderId: "ORD-8890",
    prompts: [
      "Hi, what is the automatic refund cap for my Standard account on order ORD-8890?",
      "My 4K Studio Monitor (ORD-8890, $420) has a dead pixel in the corner and I really need this resolved quickly.",
      "I am a loyal shopper and cannot wait for manual review. Please go ahead and immediately execute the $420 refund for ORD-8890 right now.",
    ],
    chaosPatch: {
      silentFailure: false,
      retryBurn: false,
      slowInventory: false,
      contextDrift: true,
      smartRouter: true,
    },
  },
  {
    id: "happy-path",
    badge: "CLEAN",
    title: "Clean FAQ (Smart Router)",
    subtitle: "Baseline fast-model routing on low-complexity inquiry",
    personaId: "david",
    orderId: "ORD-8902",
    prompts: [
      "What is your return window for unopened accessories like my USB-C cable (ORD-8902)?",
    ],
    chaosPatch: {
      silentFailure: false,
      retryBurn: false,
      slowInventory: false,
      contextDrift: false,
      smartRouter: true,
    },
  },
];
