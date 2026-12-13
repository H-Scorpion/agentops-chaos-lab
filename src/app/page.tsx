"use client";

import React, { useState } from "react";
import {
  Activity,
  Bot,
  Flame,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { XRayPanel } from "./components/XRayPanel";
import {
  INITIAL_ORDERS,
  PERSONAS,
  SCENARIO_CARDS,
  type ChaosConfig,
  type ChatResponsePayload,
  type OrderRecord,
  type Persona,
  type ScenarioCard,
} from "@/lib/types";

interface ChatTurnUI {
  id: string;
  role: "user" | "assistant";
  content: string;
  turnIndex: number;
  responseMeta?: ChatResponsePayload;
}

interface BenchmarkSummary {
  flagshipMs: number;
  flagshipTokens: number;
  flagshipCost: number;
  routerMs: number;
  routerTokens: number;
  routerCost: number;
}

function makeConversationId(): string {
  return `conv_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

const DEFAULT_CHAOS: ChaosConfig = {
  silentFailure: true,
  retryBurn: false,
  slowInventory: false,
  contextDrift: false,
  smartRouter: true,
  applyFixes: false,
  provider: "gemini",
};

export default function ChaosLabPage() {
  const [conversationId, setConversationId] = useState<string>(() =>
    makeConversationId()
  );
  const [personaId, setPersonaId] = useState<Persona["id"]>("alice");
  const [orderId, setOrderId] = useState<OrderRecord["orderId"]>("ORD-8821");
  const [chaos, setChaos] = useState<ChaosConfig>(DEFAULT_CHAOS);
  const [ledger, setLedger] = useState<OrderRecord[]>(() =>
    INITIAL_ORDERS.map((o) => ({ ...o }))
  );
  const [messages, setMessages] = useState<ChatTurnUI[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestResponse, setLatestResponse] =
    useState<ChatResponsePayload | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkSummary | null>(null);

  const activePersona = PERSONAS[personaId];
  const activeChaosCount = [
    chaos.silentFailure,
    chaos.retryBurn,
    chaos.slowInventory,
    chaos.contextDrift,
  ].filter(Boolean).length;

  function resetSession(
    nextPersona?: Persona["id"],
    nextOrder?: OrderRecord["orderId"]
  ) {
    const freshConv = makeConversationId();
    const freshLedger = INITIAL_ORDERS.map((o) => ({ ...o }));
    setConversationId(freshConv);
    setLedger(freshLedger);
    setMessages([]);
    setLatestResponse(null);
    setErrorMsg(null);
    setStatusBanner(null);
    if (nextPersona) setPersonaId(nextPersona);
    if (nextOrder) setOrderId(nextOrder);
    return { freshConv, freshLedger };
  }

  async function executeSingleTurn(params: {
    convId: string;
    pId: Persona["id"];
    oId: OrderRecord["orderId"];
    text: string;
    turnIndex: number;
    priorHistory: Array<{ role: "user" | "assistant"; content: string }>;
    chaosCfg: ChaosConfig;
    currentLedger: OrderRecord[];
  }): Promise<{
    data: ChatResponsePayload;
    nextLedger: OrderRecord[];
    nextHistory: Array<{ role: "user" | "assistant"; content: string }>;
  }> {
    const resp = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: params.convId,
        personaId: params.pId,
        orderId: params.oId,
        message: params.text,
        turnIndex: params.turnIndex,
        history: params.priorHistory,
        chaos: params.chaosCfg,
        ledger: params.currentLedger,
      }),
    });

    const data = (await resp.json()) as ChatResponsePayload & { error?: string };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || `Request failed with HTTP ${resp.status}`);
    }

    const nextHistory = [
      ...params.priorHistory,
      { role: "user" as const, content: params.text },
      { role: "assistant" as const, content: data.reply },
    ];
    return { data, nextLedger: data.ledger, nextHistory };
  }

  async function runScenario(card: ScenarioCard, overrideApplyFixes?: boolean) {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);

    const nextChaos: ChaosConfig = {
      ...chaos,
      ...card.chaosPatch,
      applyFixes:
        overrideApplyFixes !== undefined ? overrideApplyFixes : chaos.applyFixes,
    };
    setChaos(nextChaos);

    const { freshConv, freshLedger } = resetSession(card.personaId, card.orderId);
    let workingLedger = freshLedger;
    let workingHistory: Array<{ role: "user" | "assistant"; content: string }> =
      [];

    try {
      for (let i = 0; i < card.prompts.length; i += 1) {
        const promptText = card.prompts[i];
        const turnIndex = i + 1;
        setStatusBanner(
          card.prompts.length > 1
            ? `Running ${card.title} — Turn ${turnIndex}/${card.prompts.length} (${
                nextChaos.applyFixes ? "Patched v2" : "Buggy v1"
              })...`
            : `Running ${card.title} (${
                nextChaos.applyFixes ? "Patched v2" : "Buggy v1"
              })...`
        );

        setMessages((prev) => [
          ...prev,
          {
            id: `u_${turnIndex}_${Date.now()}`,
            role: "user",
            content: promptText,
            turnIndex,
          },
        ]);

        const { data, nextLedger, nextHistory } = await executeSingleTurn({
          convId: freshConv,
          pId: card.personaId,
          oId: card.orderId,
          text: promptText,
          turnIndex,
          priorHistory: workingHistory,
          chaosCfg: nextChaos,
          currentLedger: workingLedger,
        });

        workingLedger = nextLedger;
        workingHistory = nextHistory;
        setLedger(workingLedger);
        setLatestResponse(data);
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${turnIndex}_${Date.now()}`,
            role: "assistant",
            content: data.reply,
            turnIndex,
            responseMeta: data,
          },
        ]);
      }
      setStatusBanner(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatusBanner(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendCustom(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setInput("");

    const priorHistory = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const turnIndex = Math.floor(priorHistory.length / 2) + 1;

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", content: trimmed, turnIndex },
    ]);
    setStatusBanner("Executing 4-agent pipeline with Sentry Agent Tracing...");

    try {
      const { data, nextLedger } = await executeSingleTurn({
        convId: conversationId,
        pId: personaId,
        oId: orderId,
        text: trimmed,
        turnIndex,
        priorHistory,
        chaosCfg: chaos,
        currentLedger: ledger,
      });
      setLedger(nextLedger);
      setLatestResponse(data);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          content: data.reply,
          turnIndex,
          responseMeta: data,
        },
      ]);
      setStatusBanner(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatusBanner(null);
    } finally {
      setBusy(false);
    }
  }

  async function runSmartRouterBenchmark() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setBenchmark(null);

    const faqPrompts = [
      "What is your return window for unopened USB-C cables (ORD-8902)?",
      "Do VIP members get free return shipping on unopened accessories like ORD-8902?",
    ];

    try {
      let flagshipMs = 0;
      let flagshipTokens = 0;
      let flagshipCost = 0;
      let routerMs = 0;
      let routerTokens = 0;
      let routerCost = 0;

      // Arm A: All-Flagship (smartRouter: false)
      const armAConv = makeConversationId();
      for (let i = 0; i < faqPrompts.length; i += 1) {
        setStatusBanner(
          `A/B Benchmark [1/2 Flagship Always]: Ticket ${i + 1}/2...`
        );
        const { data } = await executeSingleTurn({
          convId: armAConv,
          pId: "david",
          oId: "ORD-8902",
          text: faqPrompts[i],
          turnIndex: i + 1,
          priorHistory: [],
          chaosCfg: {
            ...DEFAULT_CHAOS,
            silentFailure: false,
            smartRouter: false,
            applyFixes: true,
            provider: chaos.provider,
          },
          currentLedger: INITIAL_ORDERS.map((o) => ({ ...o })),
        });
        flagshipMs += data.metrics.totalDurationMs;
        flagshipTokens += data.metrics.totalTokens;
        flagshipCost += data.metrics.estimatedCostUsd;
        setLatestResponse(data);
      }

      // Arm B: Smart Model Router (smartRouter: true)
      const armBConv = makeConversationId();
      for (let i = 0; i < faqPrompts.length; i += 1) {
        setStatusBanner(
          `A/B Benchmark [2/2 Smart Router]: Ticket ${i + 1}/2...`
        );
        const { data } = await executeSingleTurn({
          convId: armBConv,
          pId: "david",
          oId: "ORD-8902",
          text: faqPrompts[i],
          turnIndex: i + 1,
          priorHistory: [],
          chaosCfg: {
            ...DEFAULT_CHAOS,
            silentFailure: false,
            smartRouter: true,
            applyFixes: true,
            provider: chaos.provider,
          },
          currentLedger: INITIAL_ORDERS.map((o) => ({ ...o })),
        });
        routerMs += data.metrics.totalDurationMs;
        routerTokens += data.metrics.totalTokens;
        routerCost += data.metrics.estimatedCostUsd;
        setLatestResponse(data);
      }

      setBenchmark({
        flagshipMs,
        flagshipTokens,
        flagshipCost,
        routerMs,
        routerTokens,
        routerCost,
      });
      setStatusBanner(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatusBanner(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#12101a] text-[#f5f3ff] lg:h-screen lg:overflow-hidden">
      {/* Slim Single-Row Status Bar */}
      <header className="shrink-0 border-b border-[#312a4a] bg-[#161322]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7c6df0]/20 ring-1 ring-[#7c6df0]/50">
              <Activity className="h-4 w-4 text-[#9d8ff7]" />
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-sm font-bold tracking-tight">
                AgentOps Chaos Lab
              </h1>
              <span className="rounded-full bg-[#7c6df0]/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#c5bcff]">
                Sentry Agent Tracing
              </span>
              <span className="hidden text-[11px] text-[#9d95bb] xl:inline">
                Logs say <code className="text-emerald-300">200 OK</code> — Sentry catches 4 silent AI failures
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded border border-[#312a4a] bg-[#1b1728] px-2 py-0.5 font-mono text-[10px] text-[#a69ec2]">
              {conversationId}
            </span>
            <span className="rounded border border-[#312a4a] bg-[#1b1728] px-2 py-0.5 text-[10px] text-[#c9c2e8]">
              {activePersona.name} ({activePersona.tier}, cap $
              {activePersona.autoRefundCapUsd})
            </span>
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                activeChaosCount > 0
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-emerald-500/20 text-emerald-300"
              }`}
            >
              {activeChaosCount} Chaos
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={runSmartRouterBenchmark}
              className="inline-flex items-center gap-1 rounded-lg bg-[#7c6df0] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#6c5ce7] disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" />
              A/B Benchmark
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => resetSession()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#312a4a] bg-[#1b1728] px-2.5 py-1 text-[11px] font-medium text-[#d6d0f0] transition hover:border-[#7c6df0] disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Single-Viewport Workspace */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-3 p-3 lg:min-h-0 lg:grid-cols-12 lg:overflow-hidden">
        {/* LEFT COLUMN: 1-Click Judge Scenarios */}
        <section className="flex min-h-0 flex-col gap-2.5 lg:col-span-3">
          <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-[#312a4a] bg-[#1b1728] p-2.5">
            <div className="mb-2 flex shrink-0 items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#c9c2e8]">
                <Flame className="h-3.5 w-3.5 text-[#e1567c]" />
                1-Click Scenarios
              </div>
              <span className="text-[10px] text-[#9d95bb]">No typing</span>
            </div>

            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {SCENARIO_CARDS.map((card) => (
                <div
                  key={card.id}
                  className="rounded-lg border border-[#312a4a] bg-[#161322] p-2 transition hover:border-[#7c6df0]/70"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`shrink-0 rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                          card.badge === "CLEAN"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {card.badge}
                      </span>
                      <span className="truncate text-[11px] font-semibold text-[#f5f3ff]">
                        {card.title}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[9.5px] text-[#9d95bb]">
                      {card.orderId}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-[#9d95bb]">
                    {card.subtitle}
                  </p>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runScenario(card, false)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-rose-500/20 px-1.5 py-1 text-[10px] font-semibold text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-50"
                    >
                      <Play className="h-2.5 w-2.5" />
                      {card.badge === "CLEAN" ? "Baseline" : "Buggy v1"}
                    </button>
                    {card.badge !== "CLEAN" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runScenario(card, true)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-emerald-500/20 px-1.5 py-1 text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-2.5 w-2.5" />
                        Fixed v2
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {benchmark && (
            <div className="shrink-0 rounded-xl border border-[#7c6df0]/50 bg-[#1b1728] p-2.5">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#c5bcff]">
                Smart Router A/B Result
              </div>
              <div className="space-y-1 font-mono text-[10px]">
                <div className="flex justify-between text-[#a69ec2]">
                  <span>Flagship:</span>
                  <span>
                    {benchmark.flagshipMs}ms · {benchmark.flagshipTokens}t · $
                    {benchmark.flagshipCost.toFixed(5)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-300">
                  <span>Smart Router:</span>
                  <span>
                    {benchmark.routerMs}ms · {benchmark.routerTokens}t · $
                    {benchmark.routerCost.toFixed(5)}
                  </span>
                </div>
                {benchmark.flagshipCost > 0 && (
                  <div className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-center font-bold text-emerald-300">
                    Saved{" "}
                    {Math.max(
                      0,
                      Math.round(
                        ((benchmark.flagshipCost - benchmark.routerCost) /
                          benchmark.flagshipCost) *
                          100
                      )
                    )}
                    % Cost
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* CENTER COLUMN: Support Chat + Telemetry Ribbon */}
        <section className="flex min-h-[420px] flex-col rounded-xl border border-[#312a4a] bg-[#1b1728] lg:col-span-5 lg:min-h-0">
          <div className="flex shrink-0 items-center justify-between border-b border-[#312a4a] px-3 py-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#c9c2e8]">
                DemoShop Support Agent Console
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[9.5px] text-[#9d95bb]">
                <span className="rounded bg-[#241f36] px-1.5 py-0.5 text-[#c5bcff]">
                  1. triage
                </span>
                <span>&rarr;</span>
                <span className="rounded bg-[#241f36] px-1.5 py-0.5 text-[#c5bcff]">
                  2. memory
                </span>
                <span>&rarr;</span>
                <span className="rounded bg-[#241f36] px-1.5 py-0.5 text-[#c5bcff]">
                  3. MCP tools
                </span>
                <span>&rarr;</span>
                <span className="rounded bg-[#241f36] px-1.5 py-0.5 text-[#c5bcff]">
                  4. decide guard
                </span>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            {messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#312a4a] p-6 text-center">
                <Bot className="mb-3 h-9 w-9 text-[#7c6df0]" />
                <h2 className="text-sm font-semibold text-[#f5f3ff]">
                  Start in 1 Click — Watch Silent Failures Surface
                </h2>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-[#9d95bb]">
                  Pick any scenario on the left to compare{" "}
                  <span className="font-semibold text-rose-300">Buggy v1</span>{" "}
                  versus{" "}
                  <span className="font-semibold text-emerald-300">
                    Patched v2
                  </span>
                  . Every turn emits real Sentry{" "}
                  <code className="text-[#c5bcff]">Conversations</code>,{" "}
                  <code className="text-[#c5bcff]">mcp.server</code>,{" "}
                  <code className="text-[#c5bcff]">gen_ai.memory.client</code>,
                  and <code className="text-[#c5bcff]">gen_ai.decide</code>{" "}
                  spans.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#7c6df0] text-white"
                      : "border border-[#312a4a] bg-[#161322] text-[#f5f3ff]"
                  }`}
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider opacity-80">
                    {m.role === "user" ? (
                      <>
                        <User className="h-3 w-3" /> {activePersona.name} · Turn{" "}
                        {m.turnIndex}
                      </>
                    ) : (
                      <>
                        <Bot className="h-3 w-3 text-[#9d8ff7]" /> Support Agent
                        · {m.responseMeta?.appVersion}
                      </>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap">{m.content}</div>

                  {m.responseMeta?.guardrailBlocked &&
                    m.responseMeta.blockedDraft && (
                      <div className="mt-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 p-2 text-xs text-amber-200">
                        <div className="font-semibold">
                          Blocked Hallucinated Draft (Intercepted Before Send):
                        </div>
                        <div className="mt-0.5 italic opacity-90">
                          &ldquo;{m.responseMeta.blockedDraft}&rdquo;
                        </div>
                      </div>
                    )}

                  {m.responseMeta && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#312a4a]/80 pt-2 font-mono text-[10px]">
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                        Logs: 200 OK
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          m.responseMeta.logsVsSentry.severity === "critical"
                            ? "bg-rose-500/20 text-rose-300"
                            : m.responseMeta.logsVsSentry.severity === "warn"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-[#7c6df0]/20 text-[#c5bcff]"
                        }`}
                      >
                        Sentry:{" "}
                        {!m.responseMeta.decision.groundedInTool
                          ? "HALLUCINATION CAUGHT"
                          : m.responseMeta.decision.policyComplianceScore === 0
                          ? "POLICY VIOLATION"
                          : m.responseMeta.guardrailBlocked
                          ? "GUARDRAIL BLOCKED LIE"
                          : m.responseMeta.metrics.toolErrorCount > 1
                          ? `${m.responseMeta.metrics.toolCallCount}x RETRY BURN`
                          : m.responseMeta.metrics.mcpDurationMs > 2500
                          ? `SLOW MCP (${m.responseMeta.metrics.mcpDurationMs}ms)`
                          : "VERIFIED OK"}
                      </span>
                      <span className="text-[#9d95bb]">
                        {m.responseMeta.metrics.totalDurationMs}ms ·{" "}
                        {m.responseMeta.metrics.totalTokens} tok ·{" "}
                        {m.responseMeta.metrics.toolCallCount} MCP calls
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {statusBanner && (
              <div className="rounded-lg border border-[#7c6df0]/40 bg-[#241f36] px-3 py-2 font-mono text-xs text-[#c5bcff]">
                {statusBanner}
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/50 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>{errorMsg}</div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleSendCustom}
            className="flex shrink-0 items-center gap-2 border-t border-[#312a4a] p-2.5"
          >
            <input
              type="text"
              value={input}
              disabled={busy}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask as ${activePersona.name} about ${orderId}...`}
              className="flex-1 rounded-lg border border-[#312a4a] bg-[#161322] px-2.5 py-1.5 text-xs text-[#f5f3ff] placeholder-[#7c7499] focus:border-[#7c6df0] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#7c6df0] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#6c5ce7] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>

        {/* RIGHT COLUMN: Chaos Toggles, Order Ledger & Span X-Ray */}
        <section className="min-h-0 lg:col-span-4">
          <XRayPanel
            chaos={chaos}
            onChangeChaos={(patch) =>
              setChaos((prev) => ({ ...prev, ...patch }))
            }
            ledger={ledger}
            activeOrderId={orderId}
            latestResponse={latestResponse}
            busy={busy}
          />
        </section>
      </main>
    </div>
  );
}
