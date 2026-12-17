import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

export type ProviderChoice = "gemini" | "openrouter";
export type ModelTier = "fast" | "flagship";

export interface ResolvedModel {
  model: LanguageModel;
  modelId: string;
  providerName: string;
  inputRatePer1M: number;
  outputRatePer1M: number;
}

const MODEL_PRICING_PER_1M: Record<string, { in: number; out: number }> = {
  "gemini-3.5-flash-lite": { in: 0.1, out: 0.4 },
  "gemini-3.5-flash": { in: 0.35, out: 1.5 },
  "gemini-2.5-pro": { in: 1.25, out: 10.0 },
  "meta-llama/llama-3.3-70b-instruct:free": { in: 0.12, out: 0.3 },
  "mistralai/mistral-small-3.1-24b-instruct:free": { in: 0.08, out: 0.2 },
};

export function estimateCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rate = MODEL_PRICING_PER_1M[modelId] ?? { in: 0.25, out: 1.0 };
  const cost = (inputTokens / 1_000_000) * rate.in + (outputTokens / 1_000_000) * rate.out;
  return Number(cost.toFixed(6));
}

export function resolveModel(
  providerChoice: ProviderChoice,
  tier: ModelTier
): ResolvedModel {
  if (providerChoice === "openrouter") {
    const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
    if (!openRouterKey) {
      throw new Error("OPENROUTER_API_KEY is not configured in environment variables.");
    }
    const openrouter = createOpenAICompatible({
      name: "openrouter",
      apiKey: openRouterKey,
      baseURL: "https://openrouter.ai/api/v1",
      headers: {
        "HTTP-Referer": "https://agentops-chaos-lab.vercel.app",
        "X-Title": "AgentOps Chaos Lab (Sentry Challenge)",
      },
    });
    const modelId =
      tier === "flagship"
        ? (process.env.OPENROUTER_MODEL_FLAGSHIP ||
            process.env.OPENROUTER_MODEL_OPEN_WEIGHT ||
            "meta-llama/llama-3.3-70b-instruct:free").trim()
        : (process.env.OPENROUTER_MODEL_FAST ||
            "mistralai/mistral-small-3.1-24b-instruct:free").trim();
    const rate = MODEL_PRICING_PER_1M[modelId] ?? { in: 0.12, out: 0.3 };
    return {
      model: openrouter.chatModel(modelId),
      modelId,
      providerName: "openrouter",
      inputRatePer1M: rate.in,
      outputRatePer1M: rate.out,
    };
  }

  const googleApiKey = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
  if (!googleApiKey) {
    throw new Error(
      "GOOGLE_GENERATIVE_AI_API_KEY (or GEMINI_API_KEY) is not configured in environment variables."
    );
  }

  const google = createGoogleGenerativeAI({ apiKey: googleApiKey });
  const fastModelId = (process.env.LLM_MODEL_FAST || "gemini-3.5-flash-lite").trim();
  const flagshipModelId = (
    process.env.LLM_MODEL_FLAGSHIP || "gemini-3.5-flash"
  ).trim();
  const modelId = tier === "flagship" ? flagshipModelId : fastModelId;
  const rate = MODEL_PRICING_PER_1M[modelId] ?? { in: 0.15, out: 0.6 };

  return {
    model: google(modelId),
    modelId,
    providerName: "google",
    inputRatePer1M: rate.in,
    outputRatePer1M: rate.out,
  };
}
