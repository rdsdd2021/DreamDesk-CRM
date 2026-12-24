"use client";

import React, { useState, useMemo, useRef } from "react";
import {
  BEHAVIOR_META,
  FOLLOW_UP_PRESET_OPTIONS,
  FlowBlueprint,
  FlowOutcome,
  LeadTemperature,
  computeTemperature,
  evaluateCallLogRule,
  resolveEffectiveOutcomeAction,
  type CallLogDirectionOption,
} from "@/types/flow";
import {
  getFunnelColorClasses,
  getFunnelIcon,
} from "@/lib/utils/funnelTheme";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  PhoneCall,
  Undo2,
  RotateCcw,
  Flame,
  Sun,
  Wind,
  Snowflake,
  Clock,
  ArrowRight,
  MessageSquare,
  FileText,
  ShieldBan,
  CheckCircle2,
  Trophy,
  History,
  Wifi,
  BatteryCharging,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface SimSnapshot {
  stageId: string | null;
  score: number;
  followUpLabel: string | null;
  suppressed: boolean;
  lastActions: string[];
}

interface SimLogEntry {
  id: number;
  timestamp: string;
  outcomeName: string;
  subChip: string | null;
  fromStage: string;
  toStage: string;
  scoreDelta: number;
  scoreAfter: number;
  followUp: string | null;
  actions: string[];
}

interface CallerSimulatorViewProps {
  flow: FlowBlueprint;
}

const TEMP_META: Record<
  LeadTemperature,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    className: string;
    barClass: string;
  }
> = {
  hot: {
    label: "Hot",
    icon: Flame,
    className:
      "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    barClass: "bg-gradient-to-r from-amber-500 to-rose-500",
  },
  warm: {
    label: "Warm",
    icon: Sun,
    className:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    barClass: "bg-amber-500",
  },
  cool: {
    label: "Cool",
    icon: Wind,
    className:
      "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    barClass: "bg-sky-500",
  },
  cold: {
    label: "Cold",
    icon: Snowflake,
    className:
      "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30",
    barClass: "bg-slate-400",
  },
};

export function CallerSimulatorView({ flow }: CallerSimulatorViewProps) {
  const firstStageId = flow.stages[0]?.id || null;

  const nextLogIdRef = useRef(1);
  const [history, setHistory] = useState<SimSnapshot[]>([]);
  const [logs, setLogs] = useState<SimLogEntry[]>([]);
  const [current, setCurrent] = useState<SimSnapshot>({
    stageId: firstStageId,
    score: 25,
    followUpLabel: null,
    suppressed: false,
    lastActions: [],
  });
  const [selectedSubChip, setSelectedSubChip] = useState<Record<string, string>>(
    {}
  );
  const [simCallDir, setSimCallDir] = useState<"none" | CallLogDirectionOption>("outbound");
  const [simCallDur, setSimCallDur] = useState<number>(45);
  const [simCallRing, setSimCallRing] = useState<string>("");

  // Keep current stage valid if stages were edited/deleted
  const currentStage = useMemo(() => {
    if (!current.stageId) return flow.stages[0] || null;
    return (
      flow.stages.find((s) => s.id === current.stageId) ||
      flow.stages[0] ||
      null
    );
  }, [flow.stages, current.stageId]);

  const currentStageIdx = currentStage
    ? flow.stages.findIndex((s) => s.id === currentStage.id)
    : -1;

  const stageOutcomes = useMemo(() => {
    if (!currentStage) return [];
    return flow.outcomes.filter((o) => o.stage_id === currentStage.id);
  }, [flow.outcomes, currentStage]);

  const globalOutcomes = useMemo(
    () => flow.outcomes.filter((o) => !o.stage_id),
    [flow.outcomes]
  );

  const clampedScore = Math.max(0, Math.min(100, current.score));
  const temperature = computeTemperature(
    clampedScore,
    flow.temperature_thresholds
  );
  const tempInfo = TEMP_META[temperature];
  const TempIcon = tempInfo.icon;

  const getFollowUpText = (preset: FlowOutcome["follow_up_preset"]) => {
    if (preset === "none") return null;
    return (
      FOLLOW_UP_PRESET_OPTIONS.find((p) => p.value === preset)?.label || null
    );
  };

  const handleTapOutcome = (oc: FlowOutcome) => {
    const chosenSub = selectedSubChip[oc.id] || null;
    const effective = resolveEffectiveOutcomeAction(oc, chosenSub);
    const simCallLog =
      simCallDir === "none"
        ? null
        : {
            call_type: simCallDir,
            duration_sec: simCallDur,
            ring_sec: simCallRing === "" ? null : Number(simCallRing),
          };
    const ruleCheck = evaluateCallLogRule(effective.call_log_rule, simCallLog, {
      userRole: "telecaller",
      callSource: "callsync",
    });
    if (!ruleCheck.allowed) {
      return;
    }

    const nextScore = Math.max(0, Math.min(100, current.score + effective.score_delta));
    const nextStageObj = effective.next_stage_id
      ? flow.stages.find((s) => s.id === effective.next_stage_id)
      : currentStage;
    const followUp = getFollowUpText(effective.follow_up_preset);

    const actions: string[] = [];
    if (effective.hasOverrides && chosenSub) actions.push(`Sub override: ${chosenSub}`);
    if (effective.require_note) actions.push("Prompt for note");
    if (effective.suppress_acquisition) actions.push("Suppressed from queue");
    if (effective.actions.change_campaign_id) {
      actions.push("Move campaign");
    }
    if (effective.actions.assign_to_user_id) {
      actions.push("Reassign owner");
    }
    if (effective.actions.whatsapp_template_name) {
      actions.push(`WA template: ${effective.actions.whatsapp_template_name}`);
    } else if (effective.whatsapp_intent) {
      actions.push("WhatsApp follow-up");
    }
    if (effective.actions.add_tags && effective.actions.add_tags.length > 0) {
      actions.push(`+Tag: ${effective.actions.add_tags.join(", ")}`);
    }
    for (const inp of effective.inputs) {
      actions.push(
        `${inp.type === "file" ? "Upload" : "Input"}: ${inp.label}${inp.required ? " *" : ""}`
      );
    }

    const snapshot: SimSnapshot = {
      stageId: nextStageObj?.id || currentStage?.id || null,
      score: nextScore,
      followUpLabel: followUp,
      suppressed: current.suppressed || effective.suppress_acquisition,
      lastActions: actions,
    };

    const logId = nextLogIdRef.current++;
    const entry: SimLogEntry = {
      id: logId,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      outcomeName: oc.name,
      subChip: chosenSub,
      fromStage: currentStage?.name || "—",
      toStage: nextStageObj?.name || currentStage?.name || "—",
      scoreDelta: effective.score_delta,
      scoreAfter: nextScore,
      followUp,
      actions,
    };

    setHistory((prev) => [...prev, current]);
    setCurrent(snapshot);
    setLogs((prev) => [entry, ...prev]);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prevSnap = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setCurrent(prevSnap);
    setLogs((prev) => prev.slice(1));
  };

  const handleReset = () => {
    setHistory([]);
    setLogs([]);
    setSelectedSubChip({});
    setCurrent({
      stageId: flow.stages[0]?.id || null,
      score: 25,
      followUpLabel: null,
      suppressed: false,
      lastActions: [],
    });
  };

  const stageColors = currentStage
    ? getFunnelColorClasses(currentStage.color)
    : getFunnelColorClasses("slate");
  const currentStageIconName = currentStage?.icon || null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[400px_1fr] gap-6 items-start">
      {/* Left: Interactive Phone Frame */}
      <div className="flex justify-center">
        <div className="w-full max-w-[360px] rounded-[40px] border-[8px] border-slate-900 dark:border-slate-800 bg-card shadow-2xl overflow-hidden flex flex-col">
          {/* Phone notch + status bar */}
          <div className="bg-slate-900 text-white px-5 pt-2.5 pb-2 flex items-center justify-between text-[10px] font-medium">
            <span>9:41</span>
            <span className="w-16 h-4 rounded-full bg-black" />
            <span className="flex items-center gap-1.5">
              <Wifi className="w-3 h-3" />
              <BatteryCharging className="w-3.5 h-3.5" />
            </span>
          </div>

          {/* App Top Bar */}
          <div className="px-4 py-3 border-b border-border/80 bg-muted/30 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center">
                <PhoneCall className="w-3.5 h-3.5" />
              </span>
              <div>
                <div className="text-xs font-bold text-foreground leading-tight">
                  Aarav Sharma
                </div>
                <div className="text-[10px] text-muted-foreground">
                  Simulated Lead • +91 98765 43210
                </div>
              </div>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] font-bold px-2 py-0.5 gap-1",
                tempInfo.className
              )}
            >
              <TempIcon className="w-3 h-3" />
              {tempInfo.label}
            </Badge>
          </div>

          {/* Live Lead State Card */}
          <div className="p-4 space-y-3 border-b border-border/70 bg-card">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "w-7 h-7 rounded-lg flex items-center justify-center shrink-0",
                    stageColors.iconBg
                  )}
                >
                  {currentStageIconName
                    ? React.createElement(getFunnelIcon(currentStageIconName), {
                        className: "w-3.5 h-3.5",
                      })
                    : <PhoneCall className="w-3.5 h-3.5" />}
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                    Current Stage
                  </div>
                  <div className="text-xs font-bold text-foreground truncate flex items-center gap-1.5">
                    {currentStageIdx >= 0 && (
                      <span className="font-mono text-[10px] text-[var(--brand-orange)]">
                        S{currentStageIdx}
                      </span>
                    )}
                    <span>{currentStage?.name || "Unset"}</span>
                    {currentStage?.is_won && (
                      <Trophy className="w-3 h-3 text-emerald-500" />
                    )}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                  Score
                </div>
                <div className="text-sm font-black font-mono text-foreground">
                  {clampedScore}
                </div>
              </div>
            </div>

            {/* Score Bar */}
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    tempInfo.barClass
                  )}
                  style={{ width: `${clampedScore}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[9px] text-muted-foreground font-mono">
                <span>Cold</span>
                <span>Cool {flow.temperature_thresholds.cool}</span>
                <span>Warm {flow.temperature_thresholds.warm}</span>
                <span>Hot {flow.temperature_thresholds.hot}</span>
              </div>
            </div>

            {/* Live Follow-up & Actions */}
            {(current.followUpLabel ||
              current.suppressed ||
              current.lastActions.length > 0) && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {current.followUpLabel && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-semibold border border-amber-500/20">
                    <Clock className="w-2.5 h-2.5" />
                    {current.followUpLabel}
                  </span>
                )}
                {current.suppressed && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 text-[10px] font-semibold border border-rose-500/20">
                    <ShieldBan className="w-2.5 h-2.5" />
                    Suppressed
                  </span>
                )}
                {current.lastActions
                  .filter((a) => a !== "Suppressed from queue")
                  .map((act) => (
                    <span
                      key={act}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold border border-emerald-500/20"
                    >
                      {act.includes("WhatsApp") ? (
                        <MessageSquare className="w-2.5 h-2.5" />
                      ) : (
                        <FileText className="w-2.5 h-2.5" />
                      )}
                      {act}
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* Simulated Call Log Tester */}
          <div className="px-3.5 py-2.5 border-b border-border/60 bg-muted/30 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Simulated Call Log
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={simCallDir}
                onChange={(e) => setSimCallDir(e.target.value as "none" | CallLogDirectionOption)}
                className="h-7 rounded-md border border-border bg-card px-1.5 text-[11px]"
              >
                <option value="none">No log</option>
                <option value="outbound">Outbound</option>
                <option value="inbound">Inbound</option>
                <option value="missed">Missed</option>
                <option value="rejected">Rejected</option>
              </select>
              <input
                type="number"
                min={0}
                disabled={simCallDir === "none"}
                value={simCallDur}
                onChange={(e) => setSimCallDur(Math.max(0, Number(e.target.value) || 0))}
                placeholder="Dur (s)"
                title="Duration in seconds"
                className="h-7 rounded-md border border-border bg-card px-2 text-[11px] font-mono disabled:opacity-40"
              />
              <input
                type="number"
                min={0}
                disabled={simCallDir === "none"}
                value={simCallRing}
                onChange={(e) => setSimCallRing(e.target.value)}
                placeholder="Ring (s)"
                title="Ring seconds (optional)"
                className="h-7 rounded-md border border-border bg-card px-2 text-[11px] font-mono disabled:opacity-40"
              />
            </div>
          </div>

          {/* 1-Tap Outcome Buttons */}
          <div className="p-4 space-y-3 max-h-[380px] overflow-y-auto bg-muted/15 flex-1">
            {stageOutcomes.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Stage Outcomes ({currentStage?.name})
                </div>
                {stageOutcomes.map((oc) => {
                  const beh = BEHAVIOR_META[oc.behavior];
                  const targetIdx = oc.next_stage_id
                    ? flow.stages.findIndex((s) => s.id === oc.next_stage_id)
                    : -1;
                  const chosenSub = selectedSubChip[oc.id] || null;
                  const eff = resolveEffectiveOutcomeAction(oc, chosenSub);
                  const gateRes = evaluateCallLogRule(
                    eff.call_log_rule,
                    simCallDir === "none"
                      ? null
                      : {
                          call_type: simCallDir,
                          duration_sec: simCallDur,
                          ring_sec: simCallRing === "" ? null : Number(simCallRing),
                        },
                    { userRole: "telecaller", callSource: "callsync" }
                  );
                  return (
                    <div
                      key={oc.id}
                      className={cn(
                        "rounded-xl border bg-card p-2.5 space-y-1.5 shadow-2xs transition-opacity",
                        gateRes.mode === "block"
                          ? "border-rose-500/40 opacity-65"
                          : gateRes.mode === "warn"
                          ? "border-amber-500/40"
                          : "border-border/80"
                      )}
                    >
                      <button
                        type="button"
                        disabled={gateRes.mode === "block"}
                        onClick={() => handleTapOutcome(oc)}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed group"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              "w-2.5 h-2.5 rounded-full shrink-0",
                              beh.dotClass
                            )}
                          />
                          <span className="text-xs font-bold text-foreground truncate group-hover:text-[var(--brand-orange)] transition-colors">
                            {oc.name}
                          </span>
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          {gateRes.mode === "block" && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600">
                              Blocked
                            </span>
                          )}
                          {gateRes.mode === "warn" && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700">
                              Warn
                            </span>
                          )}
                          <span
                            className={cn(
                              "text-[10px] font-mono font-bold",
                              oc.score_delta > 0
                                ? "text-emerald-600"
                                : oc.score_delta < 0
                                  ? "text-rose-600"
                                  : "text-muted-foreground"
                            )}
                          >
                            {oc.score_delta > 0
                              ? `+${oc.score_delta}`
                              : oc.score_delta}
                          </span>
                          {targetIdx >= 0 && (
                            <span className="inline-flex items-center text-[10px] font-mono font-semibold text-indigo-600 bg-indigo-500/10 px-1 rounded">
                              <ArrowRight className="w-2.5 h-2.5" />S{targetIdx}
                            </span>
                          )}
                        </span>
                      </button>

                      {oc.sub_dispositions.length > 0 && (
                        <div className="flex flex-wrap gap-1 pl-4">
                          {oc.sub_dispositions.map((chip) => {
                            const active = selectedSubChip[oc.id] === chip;
                            return (
                              <button
                                key={chip}
                                type="button"
                                onClick={() =>
                                  setSelectedSubChip((prev) => ({
                                    ...prev,
                                    [oc.id]: active ? "" : chip,
                                  }))
                                }
                                className={cn(
                                  "px-2 py-0.5 rounded-full text-[10px] border cursor-pointer transition-colors",
                                  active
                                    ? "bg-foreground text-background border-foreground"
                                    : "bg-muted/60 text-muted-foreground border-border/60 hover:text-foreground"
                                )}
                              >
                                {chip}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {globalOutcomes.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Global Outcomes
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {globalOutcomes.map((oc) => {
                    const beh = BEHAVIOR_META[oc.behavior];
                    return (
                      <button
                        key={oc.id}
                        type="button"
                        onClick={() => handleTapOutcome(oc)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-border bg-card hover:border-[var(--brand-orange)]/50 transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              "w-2 h-2 rounded-full shrink-0",
                              beh.dotClass
                            )}
                          />
                          <span className="text-xs font-semibold text-foreground truncate">
                            {oc.name}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {oc.score_delta > 0
                            ? `+${oc.score_delta}`
                            : oc.score_delta}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {stageOutcomes.length === 0 && globalOutcomes.length === 0 && (
              <div className="py-8 text-center text-xs text-muted-foreground">
                Add outcomes in the Pipeline Board to simulate live calls.
              </div>
            )}
          </div>

          {/* Phone Bottom Bar */}
          <div className="px-4 py-2.5 border-t border-border/80 bg-card flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl text-xs gap-1 flex-1"
              onClick={handleUndo}
              disabled={history.length === 0}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded-xl text-xs gap-1 flex-1"
              onClick={handleReset}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Right: Simulated Call History Log */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-muted flex items-center justify-center text-muted-foreground">
              <History className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Simulated Call History Log
              </h3>
              <p className="text-xs text-muted-foreground">
                Tap any outcome in the phone preview to verify auto-advances, score deltas, and follow-up timers.
              </p>
            </div>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {logs.length} {logs.length === 1 ? "call" : "calls"}
          </Badge>
        </div>

        {logs.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
              <PhoneCall className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Ready to test-drive this flow
            </p>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto">
              Tap an outcome inside the phone frame on the left to watch the lead move through stages in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
            {logs.map((entry, i) => (
              <div
                key={entry.id}
                className={cn(
                  "rounded-xl border p-3.5 transition-all",
                  i === 0
                    ? "border-[var(--brand-orange)]/40 bg-[var(--brand-orange-soft)]/20"
                    : "border-border/70 bg-muted/20"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-xs font-bold text-foreground truncate">
                      {entry.outcomeName}
                    </span>
                    {entry.subChip && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0"
                      >
                        {entry.subChip}
                      </Badge>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                    {entry.timestamp}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 pl-6 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    {entry.fromStage}
                    <ArrowRight className="w-3 h-3 text-muted-foreground" />
                    {entry.toStage}
                  </span>
                  <span className="font-mono">
                    Score:{" "}
                    <strong className="text-foreground">
                      {entry.scoreAfter}
                    </strong>{" "}
                    ({entry.scoreDelta > 0 ? `+${entry.scoreDelta}` : entry.scoreDelta})
                  </span>
                  {entry.followUp && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                      <Clock className="w-3 h-3" />
                      {entry.followUp}
                    </span>
                  )}
                </div>

                {entry.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2 pl-6">
                    {entry.actions.map((a) => (
                      <span
                        key={a}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-card border border-border text-foreground"
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
