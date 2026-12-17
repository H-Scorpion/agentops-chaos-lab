"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Terminal,
  Wrench,
} from "lucide-react";
import type { ChaosConfig, ChatResponsePayload, OrderRecord } from "@/lib/types";

interface XRayPanelProps {
  chaos: ChaosConfig;
  onChangeChaos: (patch: Partial<ChaosConfig>) => void;
  ledger: OrderRecord[];
  activeOrderId: OrderRecord["orderId"];
  latestResponse: ChatResponsePayload | null;
  busy: boolean;
}

function ToggleRow({
  label,
  hint,
  checked,
  accent = "purple",
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  accent?: "purple" | "red" | "emerald";
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const onBg =
    accent === "red"
      ? "bg-rose-500"
      : accent === "emerald"
      ? "bg-emerald-500"
      : "bg-[#7c6df0]";

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-2.5 rounded-lg border border-[#312a4a] bg-[#161322] px-2.5 py-1.5 text-left transition hover:border-[#7c6df0]/70 disabled:opacity-50"
    >
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-[#f5f3ff]">{label}</div>
        <div className="truncate text-[10px] text-[#9d95bb]">{hint}</div>
      </div>
      <span
        className={`inline-flex h-4 w-8 shrink-0 items-center rounded-full p-0.5 transition ${
          checked ? onBg : "bg-[#2d2744]"
        }`}
      >
        <span
          className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

export function XRayPanel({
  chaos,
  onChangeChaos,
  ledger,
  activeOrderId,
  latestResponse,
  busy,
}: XRayPanelProps) {
  const [tab, setTab] = useState<"xray" | "controls">("xray");

  // Auto-focus Span X-Ray whenever a new run finishes so every screenshot captures the contrast
  useEffect(() => {
    if (latestResponse) {
      setTab("xray");
    }
  }, [latestResponse]);

  const maxSpanMs = Math.max(
    1,
    ...(latestResponse?.spans.map((s) => s.durationMs) ?? [1])
  );

  const activeFlags = [
    chaos.silentFailure && "Silent Fail",
    chaos.retryBurn && "5x Retry",
    chaos.slowInventory && "3.8s MCP",
    chaos.contextDrift && "Context Drift",
    chaos.smartRouter && "Smart Router",
  ].filter(Boolean) as string[];

  return (
    <aside className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Always-Visible Compact 2x2 Ground-Truth Order Ledger */}
      <div className="shrink-0 rounded-xl border border-[#312a4a] bg-[#1b1728] p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#c9c2e8]">
            <Database className="h-3.5 w-3.5 text-[#7c6df0]" />
            Ground-Truth Order Ledger
          </div>
          <span className="font-mono text-[10px] text-[#9d95bb]">
            Real DB State
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {ledger.map((order) => {
            const isTarget = order.orderId === activeOrderId;
            const statusStyle =
              order.ledgerStatus === "REFUNDED"
                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                : order.ledgerStatus === "PENDING_MANUAL"
                ? "bg-rose-500/25 text-rose-200 border-rose-500/60 animate-pulse"
                : order.ledgerStatus === "EXCHANGE_CHECKED"
                ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                : "bg-[#241f36] text-[#a69ec2] border-[#312a4a]";

            return (
              <div
                key={order.orderId}
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  isTarget
                    ? "border-[#7c6df0] bg-[#241f36]"
                    : "border-[#312a4a]/70 bg-[#161322]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-semibold text-[#f5f3ff]">
                    {order.orderId}
                  </span>
                  <span className="font-mono text-[10px] text-[#9d95bb]">
                    ${order.amountUsd}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-1">
                  <span className="truncate text-[10px] text-[#9d95bb]">
                    {order.itemName.split(" ").slice(-1)[0]}
                  </span>
                  <span
                    className={`shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-bold ${statusStyle}`}
                  >
                    {order.ledgerStatus === "PENDING_MANUAL"
                      ? "NOT REFUNDED"
                      : order.ledgerStatus}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tabbed Span X-Ray / Chaos Controls Card (fills remaining viewport height) */}
      <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-[#312a4a] bg-[#1b1728] p-2.5">
        {/* Tabs + Quick Buggy/Fixed Pill */}
        <div className="mb-2 flex shrink-0 items-center justify-between gap-2 border-b border-[#312a4a] pb-2">
          <div className="flex rounded-lg bg-[#12101a] p-0.5">
            <button
              type="button"
              onClick={() => setTab("xray")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                tab === "xray"
                  ? "bg-[#7c6df0] text-white"
                  : "text-[#9d95bb] hover:text-[#f5f3ff]"
              }`}
            >
              <Wrench className="h-3 w-3" />
              Span X-Ray
            </button>
            <button
              type="button"
              onClick={() => setTab("controls")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                tab === "controls"
                  ? "bg-[#7c6df0] text-white"
                  : "text-[#9d95bb] hover:text-[#f5f3ff]"
              }`}
            >
              <Sliders className="h-3 w-3" />
              Controls
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => onChangeChaos({ applyFixes: !chaos.applyFixes })}
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase transition ${
              chaos.applyFixes
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
            }`}
            title="Click to toggle Buggy v1 vs Patched v2"
          >
            {chaos.applyFixes ? "Patched v2" : "Buggy v1"}
          </button>
        </div>

        {/* Active Flag Summary Strip */}
        <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1">
          {activeFlags.length === 0 ? (
            <span className="rounded bg-[#241f36] px-1.5 py-0.5 font-mono text-[10px] text-[#9d95bb]">
              Baseline (no faults)
            </span>
          ) : (
            activeFlags.map((flag) => (
              <span
                key={flag}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  flag === "Smart Router"
                    ? "bg-[#7c6df0]/20 text-[#c5bcff]"
                    : "bg-rose-500/20 text-rose-200"
                }`}
              >
                {flag}
              </span>
            ))
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onChangeChaos({
                provider: chaos.provider === "gemini" ? "openrouter" : "gemini",
              })
            }
            title="Click to switch between Google Gemini 3.5 and OpenRouter Open-Weight models"
            className={`ml-auto rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition disabled:opacity-50 ${
              chaos.provider === "openrouter"
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                : "border-[#312a4a] bg-[#161322] text-[#c5bcff] hover:border-[#7c6df0]"
            }`}
          >
            {chaos.provider === "openrouter" ? "Open-Weight (OR)" : "Gemini 3.5"}
          </button>
        </div>

        {tab === "controls" ? (
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            <ToggleRow
              label="Apply Patched v2 Fixes"
              hint="Strict ledger check, guardrail block, retry cap, cache & memory fallback"
              checked={chaos.applyFixes}
              accent="emerald"
              disabled={busy}
              onChange={(v) => onChangeChaos({ applyFixes: v })}
            />
            <ToggleRow
              label="1. Silent Tool Failure"
              hint="MCP returns HTTP 200 ok:true with ledger_debited=false"
              checked={chaos.silentFailure}
              accent="red"
              disabled={busy}
              onChange={(v) => onChangeChaos({ silentFailure: v })}
            />
            <ToggleRow
              label="2. 5x Retry Token Burn"
              hint="Transient lock triggers LLM sawtooth retry loop"
              checked={chaos.retryBurn}
              accent="red"
              disabled={busy}
              onChange={(v) => onChangeChaos({ retryBurn: v })}
            />
            <ToggleRow
              label="3. Slow MCP Bottleneck (3.8s)"
              hint="ERP lock delay inside check_inventory MCP tool"
              checked={chaos.slowInventory}
              accent="red"
              disabled={busy}
              onChange={(v) => onChangeChaos({ slowInventory: v })}
            />
            <ToggleRow
              label="4. Multi-Turn Context Drift"
              hint="Turn 3 memory miss (0 records) + 2-turn window"
              checked={chaos.contextDrift}
              accent="red"
              disabled={busy}
              onChange={(v) => onChangeChaos({ contextDrift: v })}
            />
            <ToggleRow
              label="5. Smart Model Router"
              hint="Simple FAQs -> fast lite; disputes -> flagship"
              checked={chaos.smartRouter}
              accent="purple"
              disabled={busy}
              onChange={(v) => onChangeChaos({ smartRouter: v })}
            />
            <div className="pt-1">
              <label className="mb-1 block text-[10px] font-medium text-[#9d95bb]">
                Model Provider (Open-Weight Bonus)
              </label>
              <select
                value={chaos.provider}
                disabled={busy}
                onChange={(e) =>
                  onChangeChaos({
                    provider: e.target.value as ChaosConfig["provider"],
                  })
                }
                className="w-full rounded-lg border border-[#312a4a] bg-[#161322] px-2 py-1.5 text-[11px] text-[#f5f3ff] focus:border-[#7c6df0] focus:outline-none"
              >
                <option value="gemini">Google Gemini (Fast + Flagship)</option>
                <option value="openrouter">
                  OpenRouter Open-Weight (Nemotron 3.5 + Gemma 4 26B)
                </option>
              </select>
            </div>
          </div>
        ) : !latestResponse ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[#312a4a] p-4 text-center">
            <p className="text-xs leading-relaxed text-[#9d95bb]">
              Click any scenario on the left to compare{" "}
              <code className="rounded bg-emerald-500/15 px-1 text-emerald-300">
                Server Logs: 200 OK
              </code>{" "}
              against real{" "}
              <span className="font-semibold text-[#c5bcff]">
                Sentry Agent Tracing
              </span>{" "}
              spans, MCP payloads, and Decision evaluations in one view.
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
            {/* Compact Logs vs Sentry Contrast */}
            <div className="grid grid-cols-1 gap-1.5">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-1.5">
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  <Terminal className="h-3 w-3" /> What Server Logs Saw
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-emerald-100">
                  {latestResponse.logsVsSentry.traditionalLog}
                </div>
              </div>

              <div
                className={`rounded-lg border px-2.5 py-1.5 ${
                  latestResponse.logsVsSentry.severity === "critical"
                    ? "border-rose-500/50 bg-rose-950/30"
                    : latestResponse.logsVsSentry.severity === "warn"
                    ? "border-amber-500/50 bg-amber-950/25"
                    : "border-[#7c6df0]/40 bg-[#241f36]"
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#f5f3ff]">
                  {latestResponse.logsVsSentry.severity === "critical" ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  ) : latestResponse.logsVsSentry.severity === "warn" ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  What Sentry Caught
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-[#f5f3ff]">
                  {latestResponse.logsVsSentry.sentryCaught}
                </div>
              </div>
            </div>

            {/* Compact Decision Scorecard */}
            <div className="rounded-lg border border-[#312a4a] bg-[#161322] px-2.5 py-2 text-[10px]">
              <div className="mb-1 flex items-center justify-between font-semibold text-[#c9c2e8]">
                <span>gen_ai.decide Evaluation</span>
                <span
                  className={
                    latestResponse.decision.hallucinationRisk === "critical"
                      ? "font-bold uppercase text-rose-400"
                      : latestResponse.decision.hallucinationRisk === "high"
                      ? "font-bold uppercase text-amber-300"
                      : "font-bold uppercase text-emerald-300"
                  }
                >
                  risk: {latestResponse.decision.hallucinationRisk}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono">
                <div className="rounded bg-[#1b1728] px-2 py-1">
                  grounded:{" "}
                  <span
                    className={
                      latestResponse.decision.groundedInTool
                        ? "text-emerald-300"
                        : "font-bold text-rose-400"
                    }
                  >
                    {latestResponse.decision.groundedInTool ? "Yes" : "No"} (
                    {Math.round(
                      latestResponse.decision.groundedProbability * 100
                    )}
                    %)
                  </span>
                </div>
                <div className="rounded bg-[#1b1728] px-2 py-1">
                  policy:{" "}
                  <span
                    className={
                      latestResponse.decision.policyComplianceScore === 0
                        ? "font-bold text-rose-400"
                        : "text-emerald-300"
                    }
                  >
                    {latestResponse.decision.policyLabel} (
                    {latestResponse.decision.policyComplianceScore}/2)
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Span Waterfall (auto-condenses when >6 spans so even 6x retries fit in 1 screenshot) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#9d95bb]">
                <span>Span Waterfall ({latestResponse.spans.length})</span>
                <span className="font-mono">
                  {latestResponse.metrics.totalTokens} tok · $
                  {latestResponse.metrics.estimatedCostUsd.toFixed(5)}
                </span>
              </div>
              {latestResponse.spans.map((sp, idx) => {
                const dense = latestResponse.spans.length > 6;
                const widthPct = Math.max(
                  6,
                  Math.round((sp.durationMs / maxSpanMs) * 100)
                );
                const barColor =
                  sp.status === "error"
                    ? "bg-rose-500"
                    : sp.status === "warn"
                    ? "bg-amber-400"
                    : sp.op === "mcp.server"
                    ? "bg-sky-400"
                    : "bg-[#7c6df0]";
                return (
                  <div
                    key={`${sp.name}-${idx}`}
                    className={`rounded border border-[#312a4a]/80 bg-[#161322] px-2 ${
                      dense ? "py-0.5" : "py-1"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="truncate font-semibold text-[#f5f3ff]">
                        {sp.name}
                        {dense && (
                          <span className="ml-1.5 font-normal text-[#9d95bb]">
                            · {sp.detail}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[#a69ec2]">
                        {sp.durationMs}ms
                      </span>
                    </div>
                    <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-[#241f36]">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    {!dense && (
                      <div className="mt-0.5 truncate text-[9.5px] text-[#9d95bb]">
                        {sp.detail}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-auto flex items-center justify-between border-t border-[#312a4a] pt-1.5 font-mono text-[10px] text-[#9d95bb]">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                {latestResponse.vercelRegion} · {latestResponse.modelUsed}
              </span>
              <span>{latestResponse.traceId.slice(0, 10)}</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
