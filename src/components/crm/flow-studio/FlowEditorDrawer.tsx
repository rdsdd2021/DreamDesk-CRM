"use client";

import React, { useState, useEffect } from "react";
import {
  BEHAVIOR_META,
  FOLLOW_UP_PRESET_OPTIONS,
  FlowBehaviorCategory,
  FlowOutcome,
  FlowStage,
  FlowSubDispositionConfig,
  FollowUpPreset,
} from "@/types/flow";
import { InputsBuilderList } from "./InputsBuilderList";
import {
  LinkedActionsFields,
  type SimpleCampaignOpt,
  type SimpleTemplateOpt,
  type SimpleUserOpt,
} from "./LinkedActionsFields";
import { CallLogRuleEditor } from "./CallLogRuleEditor";
import { formatCallLogRuleSummary } from "@/types/flow";
import {
  FUNNEL_COLOR_OPTIONS,
  FUNNEL_ICON_OPTIONS,
  getFunnelColorClasses,
  getFunnelIcon,
} from "@/lib/utils/funnelTheme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  X,
  Trash2,
  Plus,
  ArrowRight,
  Clock,
  MessageSquare,
  FileText,
  ShieldBan,
  Trophy,
  CircleSlash,
  Globe2,
  Zap,
  Layers,
  Paperclip,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type EditorSelection =
  | { type: "stage"; id: string }
  | { type: "outcome"; id: string }
  | null;

interface FlowEditorDrawerProps {
  selection: EditorSelection;
  stages: FlowStage[];
  outcomes: FlowOutcome[];
  campaigns?: SimpleCampaignOpt[];
  users?: SimpleUserOpt[];
  templates?: SimpleTemplateOpt[];
  onClose: () => void;
  onUpdateStage: (stageId: string, patch: Partial<FlowStage>) => void;
  onDeleteStage: (stageId: string) => void;
  onUpdateOutcome: (outcomeId: string, patch: Partial<FlowOutcome>) => void;
  onDeleteOutcome: (outcomeId: string) => void;
}

const SCORE_PRESETS = [75, 50, 25, 10, 0, -15, -25, -50];

function genSubId(): string {
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

export function FlowEditorDrawer({
  selection,
  stages,
  outcomes,
  campaigns = [],
  users = [],
  templates = [],
  onClose,
  onUpdateStage,
  onDeleteStage,
  onUpdateOutcome,
  onDeleteOutcome,
}: FlowEditorDrawerProps) {
  const selectionKey = selection ? `${selection.type}:${selection.id}` : "";
  const [chipState, setChipState] = useState<{ key: string; text: string }>({
    key: "",
    text: "",
  });
  const chipDraft = chipState.key === selectionKey ? chipState.text : "";
  const setChipDraft = (text: string) =>
    setChipState({ key: selectionKey, text });
  const [outcomeTab, setOutcomeTab] = useState<"behavior" | "subs" | "inputs">("behavior");
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);

  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, onClose]);

  if (!selection) return null;

  const selectedStage =
    selection.type === "stage"
      ? stages.find((s) => s.id === selection.id) || null
      : null;
  const selectedOutcome =
    selection.type === "outcome"
      ? outcomes.find((o) => o.id === selection.id) || null
      : null;

  if (!selectedStage && !selectedOutcome) return null;

  const getSubConfigs = (oc: FlowOutcome): FlowSubDispositionConfig[] => {
    const existing = oc.sub_disposition_configs || [];
    const byName = new Map(existing.map((c) => [c.name.toLowerCase(), c]));
    return oc.sub_dispositions.map((name, idx) => {
      const found = byName.get(name.toLowerCase());
      return (
        found || {
          id: `sub_${oc.id}_${idx}`,
          name,
        }
      );
    });
  };

  const handleAddSubChip = () => {
    if (!selectedOutcome) return;
    const trimmed = chipDraft.trim();
    if (!trimmed) return;
    if (
      selectedOutcome.sub_dispositions.some(
        (c) => c.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setChipDraft("");
      return;
    }
    const nextSubs = [...selectedOutcome.sub_dispositions, trimmed];
    const nextId = genSubId();
    const nextConfigs = [
      ...getSubConfigs(selectedOutcome),
      { id: nextId, name: trimmed },
    ];
    onUpdateOutcome(selectedOutcome.id, {
      sub_dispositions: nextSubs,
      sub_disposition_configs: nextConfigs,
    });
    setChipDraft("");
  };

  const handleRemoveSubChip = (chip: string) => {
    if (!selectedOutcome) return;
    const nextSubs = selectedOutcome.sub_dispositions.filter((c) => c !== chip);
    const nextConfigs = getSubConfigs(selectedOutcome).filter(
      (c) => c.name !== chip
    );
    onUpdateOutcome(selectedOutcome.id, {
      sub_dispositions: nextSubs,
      sub_disposition_configs: nextConfigs,
    });
  };

  const handleUpdateSubConfig = (
    subName: string,
    patch: Partial<FlowSubDispositionConfig>
  ) => {
    if (!selectedOutcome) return;
    const nextConfigs = getSubConfigs(selectedOutcome).map((c) =>
      c.name === subName ? { ...c, ...patch } : c
    );
    onUpdateOutcome(selectedOutcome.id, {
      sub_disposition_configs: nextConfigs,
    });
  };

  const handleResetSubConfig = (subName: string) => {
    if (!selectedOutcome) return;
    const nextConfigs = getSubConfigs(selectedOutcome).map((c) =>
      c.name === subName ? { id: c.id, name: c.name } : c
    );
    onUpdateOutcome(selectedOutcome.id, {
      sub_disposition_configs: nextConfigs,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Semi-transparent click-away backdrop */}
      <div
        className="absolute inset-0 bg-black/25 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      {/* Floating slide-over panel (never shrinks/reflows board) */}
      <aside
        className="relative z-10 w-full max-w-md h-full bg-card border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right-4 duration-200"
        role="dialog"
        aria-label={selectedStage ? "Edit Stage" : "Edit Call Outcome"}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border/80 flex items-center justify-between gap-3 bg-muted/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={cn(
                "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                selectedStage
                  ? getFunnelColorClasses(selectedStage.color).iconBg
                  : BEHAVIOR_META[selectedOutcome!.behavior].bgClass
              )}
            >
              {selectedStage ? (
                <Layers className="w-4 h-4" />
              ) : (
                <Zap
                  className={cn(
                    "w-4 h-4",
                    BEHAVIOR_META[selectedOutcome!.behavior].textClass
                  )}
                />
              )}
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {selectedStage ? "Stage Editor" : "1-Tap Outcome Automation"}
              </div>
              <div className="text-sm font-bold text-foreground truncate">
                {selectedStage ? selectedStage.name : selectedOutcome!.name}
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {selectedStage && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Stage Name
                </label>
                <Input
                  value={selectedStage.name}
                  onChange={(e) =>
                    onUpdateStage(selectedStage.id, { name: e.target.value })
                  }
                  placeholder="e.g. Qualified"
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Subtitle / Goal
                </label>
                <Input
                  value={selectedStage.subtitle}
                  onChange={(e) =>
                    onUpdateStage(selectedStage.id, {
                      subtitle: e.target.value,
                    })
                  }
                  placeholder="What happens at this stage?"
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">
                  Color Accent
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {FUNNEL_COLOR_OPTIONS.map((opt) => {
                    const active = selectedStage.color === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateStage(selectedStage.id, { color: opt.id })
                        }
                        className={cn(
                          "flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all",
                          active
                            ? "border-foreground bg-muted/60 shadow-xs"
                            : "border-border hover:bg-muted/30"
                        )}
                      >
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: opt.hex }}
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">
                  Stage Icon
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {FUNNEL_ICON_OPTIONS.map((opt) => {
                    const Icon = getFunnelIcon(opt.id);
                    const active = selectedStage.icon === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateStage(selectedStage.id, { icon: opt.id })
                        }
                        title={opt.label}
                        className={cn(
                          "flex items-center justify-center h-10 rounded-xl border cursor-pointer transition-all",
                          active
                            ? "border-[var(--brand-orange)] bg-[var(--brand-orange-soft)] text-[var(--brand-orange)]"
                            : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        )}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-border/60">
                <label className="text-xs font-semibold text-foreground">
                  Stage Status Flags
                </label>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateStage(selectedStage.id, {
                      is_won: !selectedStage.is_won,
                      is_terminal: !selectedStage.is_won
                        ? true
                        : selectedStage.is_terminal,
                    })
                  }
                  className={cn(
                    "w-full flex items-center justify-between p-3 rounded-xl border text-left cursor-pointer transition-all",
                    selectedStage.is_won
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-border hover:bg-muted/30"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Trophy
                      className={cn(
                        "w-4 h-4",
                        selectedStage.is_won
                          ? "text-emerald-600"
                          : "text-muted-foreground"
                      )}
                    />
                    <span>
                      <span className="block text-xs font-semibold text-foreground">
                        Won Stage
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
                        Counts leads here as converted wins
                      </span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "w-9 h-5 rounded-full p-0.5 transition-colors flex items-center",
                      selectedStage.is_won
                        ? "bg-emerald-500 justify-end"
                        : "bg-muted justify-start"
                    )}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateStage(selectedStage.id, {
                      is_terminal: !selectedStage.is_terminal,
                      is_won: selectedStage.is_terminal
                        ? false
                        : selectedStage.is_won,
                    })
                  }
                  className={cn(
                    "w-full flex items-center justify-between p-3 rounded-xl border text-left cursor-pointer transition-all",
                    selectedStage.is_terminal
                      ? "border-rose-500/40 bg-rose-500/10"
                      : "border-border hover:bg-muted/30"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <CircleSlash
                      className={cn(
                        "w-4 h-4",
                        selectedStage.is_terminal
                          ? "text-rose-600"
                          : "text-muted-foreground"
                      )}
                    />
                    <span>
                      <span className="block text-xs font-semibold text-foreground">
                        Terminal / Closed Stage
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
                        Marks the end of the calling journey
                      </span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "w-9 h-5 rounded-full p-0.5 transition-colors flex items-center",
                      selectedStage.is_terminal
                        ? "bg-rose-500 justify-end"
                        : "bg-muted justify-start"
                    )}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              </div>
            </>
          )}

          {selectedOutcome && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Outcome Label
                </label>
                <Input
                  value={selectedOutcome.name}
                  onChange={(e) =>
                    onUpdateOutcome(selectedOutcome.id, {
                      name: e.target.value,
                    })
                  }
                  placeholder="e.g. Demo Booked"
                  className="rounded-xl"
                />
              </div>

              {/* Clean 3-Tab Switcher */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-muted/60 border border-border/60">
                {(
                  [
                    { id: "behavior", label: "Behavior" },
                    {
                      id: "subs",
                      label: `Sub-Outcomes${selectedOutcome.sub_dispositions.length > 0 ? ` (${selectedOutcome.sub_dispositions.length})` : ""}`,
                    },
                    {
                      id: "inputs",
                      label: `Inputs${(selectedOutcome.inputs?.length || 0) > 0 ? ` (${selectedOutcome.inputs?.length})` : ""}`,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOutcomeTab(t.id)}
                    className={cn(
                      "py-1.5 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer truncate",
                      outcomeTab === t.id
                        ? "bg-card text-foreground shadow-xs border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {outcomeTab === "behavior" && (
              <>
              {/* Behavior Category */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">
                  Behavior Category
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(BEHAVIOR_META) as FlowBehaviorCategory[]).map(
                    (beh) => {
                      const meta = BEHAVIOR_META[beh];
                      const active = selectedOutcome.behavior === beh;
                      return (
                        <button
                          key={beh}
                          type="button"
                          onClick={() =>
                            onUpdateOutcome(selectedOutcome.id, {
                              behavior: beh,
                              color: meta.color,
                            })
                          }
                          className={cn(
                            "flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-all",
                            active
                              ? cn(meta.bgClass, meta.textClass, meta.borderClass, "ring-1 ring-current/20")
                              : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/30"
                          )}
                        >
                          <span
                            className={cn("w-2 h-2 rounded-full", meta.dotClass)}
                          />
                          <span className="truncate">{meta.label}</span>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Placement: Stage vs Global */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Globe2 className="w-3.5 h-3.5 text-muted-foreground" />
                  Shown In Stage
                </label>
                <select
                  value={selectedOutcome.stage_id || "__global__"}
                  onChange={(e) =>
                    onUpdateOutcome(selectedOutcome.id, {
                      stage_id:
                        e.target.value === "__global__" ? null : e.target.value,
                    })
                  }
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="__global__">
                    Global Outcomes (All Stages)
                  </option>
                  {stages.map((st, idx) => (
                    <option key={st.id} value={st.id}>
                      S{idx} — {st.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Auto-Advance Stage Transition */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                  Auto-Advance Transition
                </label>
                <select
                  value={selectedOutcome.next_stage_id || "__stay__"}
                  onChange={(e) =>
                    onUpdateOutcome(selectedOutcome.id, {
                      next_stage_id:
                        e.target.value === "__stay__" ? null : e.target.value,
                    })
                  }
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="__stay__">Stay in current stage</option>
                  {stages.map((st, idx) => (
                    <option key={st.id} value={st.id}>
                      Move to S{idx} — {st.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Score Delta */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground">
                    Lead Score Impact
                  </label>
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-mono text-xs",
                      selectedOutcome.score_delta > 0
                        ? "text-emerald-600 border-emerald-500/30 bg-emerald-500/5"
                        : selectedOutcome.score_delta < 0
                          ? "text-rose-600 border-rose-500/30 bg-rose-500/5"
                          : "text-muted-foreground"
                    )}
                  >
                    {selectedOutcome.score_delta > 0 ? "+" : ""}
                    {selectedOutcome.score_delta} pts
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={Math.max(-100, Math.min(100, selectedOutcome.score_delta))}
                    onChange={(e) =>
                      onUpdateOutcome(selectedOutcome.id, {
                        score_delta: Number(e.target.value),
                      })
                    }
                    className="flex-1 accent-[var(--brand-orange)]"
                  />
                  <Input
                    type="number"
                    value={selectedOutcome.score_delta}
                    onChange={(e) =>
                      onUpdateOutcome(selectedOutcome.id, {
                        score_delta: Number(e.target.value || 0),
                      })
                    }
                    className="w-20 h-8 rounded-lg font-mono text-xs text-center"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SCORE_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        onUpdateOutcome(selectedOutcome.id, { score_delta: p })
                      }
                      className={cn(
                        "px-2 py-0.5 rounded-lg text-[11px] font-mono border cursor-pointer transition-colors",
                        selectedOutcome.score_delta === p
                          ? "bg-foreground text-background border-foreground"
                          : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      )}
                    >
                      {p > 0 ? `+${p}` : p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Auto Follow-up Timer */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                  Auto Follow-up Timer
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {FOLLOW_UP_PRESET_OPTIONS.map((opt) => {
                    const active =
                      selectedOutcome.follow_up_preset === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onUpdateOutcome(selectedOutcome.id, {
                            follow_up_preset: opt.value as FollowUpPreset,
                          })
                        }
                        className={cn(
                          "px-2.5 py-2 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all",
                          active
                            ? "bg-[var(--brand-orange-soft)] border-[var(--brand-orange)] text-[var(--brand-orange)]"
                            : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/40"
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Actions */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <label className="text-xs font-semibold text-foreground">
                  Optional 1-Tap Actions
                </label>
                {[
                  {
                    key: "require_note" as const,
                    label: "Require caller note",
                    desc: "Prompt for context before completing call",
                    icon: FileText,
                    active: selectedOutcome.require_note,
                  },
                  {
                    key: "suppress_acquisition" as const,
                    label: "Suppress from acquisition queue",
                    desc: "Remove lead from active dialing rotation",
                    icon: ShieldBan,
                    active: selectedOutcome.suppress_acquisition,
                  },
                  {
                    key: "whatsapp_intent" as const,
                    label: "WhatsApp / follow-up task intent",
                    desc: "Suggest immediate WhatsApp follow-up action",
                    icon: MessageSquare,
                    active: selectedOutcome.whatsapp_intent,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        onUpdateOutcome(selectedOutcome.id, {
                          [item.key]: !item.active,
                        })
                      }
                      className={cn(
                        "w-full flex items-center justify-between p-3 rounded-xl border text-left cursor-pointer transition-all",
                        item.active
                          ? "border-[var(--brand-orange)]/40 bg-[var(--brand-orange-soft)]/40"
                          : "border-border hover:bg-muted/30"
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={cn(
                            "w-4 h-4",
                            item.active
                              ? "text-[var(--brand-orange)]"
                              : "text-muted-foreground"
                          )}
                        />
                        <span>
                          <span className="block text-xs font-semibold text-foreground">
                            {item.label}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {item.desc}
                          </span>
                        </span>
                      </span>
                      <span
                        className={cn(
                          "w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0",
                          item.active
                            ? "bg-[var(--brand-orange)] justify-end"
                            : "bg-muted justify-start"
                        )}
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Call-Log Eligibility Gate (Direction, Duration, Ring, Enforcement) */}
              <div className="pt-3 border-t border-border/70">
                <CallLogRuleEditor
                  rule={selectedOutcome.call_log_rule}
                  onChange={(nextRule) =>
                    onUpdateOutcome(selectedOutcome.id, { call_log_rule: nextRule })
                  }
                />
              </div>

              {/* Linked Actions (Campaign, Assign User, WhatsApp, Tags) */}
              <div className="pt-3 border-t border-border/70 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Zap className="w-3 h-3 text-primary" />
                  <span>Linked Actions</span>
                </div>
                <div className="rounded-xl border border-border/80 bg-muted/15 p-3">
                  <LinkedActionsFields
                    actions={selectedOutcome.actions || {}}
                    onChange={(nextActions) =>
                      onUpdateOutcome(selectedOutcome.id, { actions: nextActions })
                    }
                    campaigns={campaigns}
                    users={users}
                    templates={templates}
                  />
                </div>
              </div>
              </>
              )}

              {/* TAB 2: Sub-Outcomes with Action Overrides */}
              {outcomeTab === "subs" && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <Input
                      value={chipDraft}
                      onChange={(e) => setChipDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddSubChip();
                        }
                      }}
                      placeholder="Add sub-outcome & press Enter"
                      className="rounded-xl h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddSubChip}
                      className="rounded-xl h-8 px-3 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  {selectedOutcome.sub_dispositions.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6 rounded-xl border border-dashed border-border bg-muted/20">
                      Add sub-outcomes (e.g. <em>Fee Issue</em>, <em>Needs Parent Approval</em>) to track reasons and trigger custom actions.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {getSubConfigs(selectedOutcome).map((sub) => {
                        const isExpanded = expandedSubId === sub.id;
                        const subInputs = sub.inputs || [];
                        const overrideTags: string[] = [];
                        if (sub.next_stage_id !== undefined && sub.next_stage_id !== null) {
                          const st = stages.find((s) => s.id === sub.next_stage_id);
                          overrideTags.push(sub.next_stage_id === "__stay__" ? "Stay" : `→ ${st?.name || "Stage"}`);
                        }
                        if (sub.score_delta !== undefined && sub.score_delta !== null) {
                          overrideTags.push(sub.score_delta > 0 ? `+${sub.score_delta}` : String(sub.score_delta));
                        }
                        if (sub.follow_up_preset !== undefined && sub.follow_up_preset !== null) {
                          const opt = FOLLOW_UP_PRESET_OPTIONS.find((f) => f.value === sub.follow_up_preset);
                          overrideTags.push(opt?.shortLabel || sub.follow_up_preset);
                        }
                        if (sub.require_note) overrideTags.push("Note");
                        if (sub.whatsapp_intent) overrideTags.push("WA");
                        if (sub.suppress_acquisition) overrideTags.push("Suppress");
                        if (sub.call_log_rule?.enabled) {
                          overrideTags.push(
                            formatCallLogRuleSummary(sub.call_log_rule) || "Call Gate"
                          );
                        }
                        if (subInputs.length > 0) overrideTags.push(`${subInputs.length} input${subInputs.length > 1 ? "s" : ""}`);

                        return (
                          <div
                            key={sub.id}
                            className="rounded-xl border border-border bg-background overflow-hidden"
                          >
                            <div
                              onClick={() => setExpandedSubId(isExpanded ? null : sub.id)}
                              className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-muted/40 transition-colors"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-foreground truncate">
                                  {sub.name}
                                </div>
                                <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                                  {overrideTags.length > 0 ? (
                                    <span className="text-primary font-medium">
                                      Overrides: {overrideTags.join(" · ")}
                                    </span>
                                  ) : (
                                    "Inherits parent rules"
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {overrideTags.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleResetSubConfig(sub.name);
                                    }}
                                    className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                                    title="Reset to inherit parent"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveSubChip(sub.name);
                                  }}
                                  className="p-1 rounded hover:bg-rose-500/10 text-muted-foreground hover:text-rose-600 cursor-pointer"
                                  title={`Remove ${sub.name}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                                )}
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="p-3 pt-2.5 border-t border-border/70 bg-muted/20 space-y-2.5">
                                <div className="grid grid-cols-2 gap-2">
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-semibold text-muted-foreground">
                                      Stage Move
                                    </label>
                                    <select
                                      value={sub.next_stage_id ?? ""}
                                      onChange={(e) =>
                                        handleUpdateSubConfig(sub.name, {
                                          next_stage_id: e.target.value || null,
                                        })
                                      }
                                      className="w-full h-7 rounded-md border border-border bg-card px-1.5 text-[11px]"
                                    >
                                      <option value="">Inherit parent</option>
                                      <option value="__stay__">Stay in current stage</option>
                                      {stages.map((st) => (
                                        <option key={st.id} value={st.id}>
                                          → {st.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="space-y-1">
                                    <label className="text-[10px] font-semibold text-muted-foreground">
                                      Score Delta
                                    </label>
                                    <Input
                                      type="number"
                                      value={sub.score_delta ?? ""}
                                      placeholder={`Inherit (${selectedOutcome.score_delta})`}
                                      onChange={(e) =>
                                        handleUpdateSubConfig(sub.name, {
                                          score_delta:
                                            e.target.value === ""
                                              ? null
                                              : Number(e.target.value),
                                        })
                                      }
                                      className="h-7 text-[11px] font-mono bg-card"
                                    />
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[10px] font-semibold text-muted-foreground">
                                    Follow-up Timer
                                  </label>
                                  <select
                                    value={sub.follow_up_preset ?? ""}
                                    onChange={(e) =>
                                      handleUpdateSubConfig(sub.name, {
                                        follow_up_preset:
                                          e.target.value === ""
                                            ? null
                                            : (e.target.value as FollowUpPreset),
                                      })
                                    }
                                    className="w-full h-7 rounded-md border border-border bg-card px-2 text-[11px]"
                                  >
                                    <option value="">Inherit parent</option>
                                    {FOLLOW_UP_PRESET_OPTIONS.map((f) => (
                                      <option key={f.value} value={f.value}>
                                        {f.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                  {(
                                    [
                                      { key: "require_note", label: "Require Note" },
                                      { key: "whatsapp_intent", label: "WhatsApp" },
                                      { key: "suppress_acquisition", label: "Suppress Queue" },
                                    ] as const
                                  ).map((flag) => {
                                    const active = Boolean(sub[flag.key]);
                                    return (
                                      <button
                                        key={flag.key}
                                        type="button"
                                        onClick={() =>
                                          handleUpdateSubConfig(sub.name, {
                                            [flag.key]: active ? null : true,
                                          })
                                        }
                                        className={cn(
                                          "px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors",
                                          active
                                            ? "bg-primary text-primary-foreground border-primary"
                                            : "bg-card text-muted-foreground border-border"
                                        )}
                                      >
                                        {flag.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="pt-2 border-t border-border/60">
                                  <CallLogRuleEditor
                                    isSubOverride
                                    parentRule={selectedOutcome.call_log_rule}
                                    rule={sub.call_log_rule}
                                    onChange={(nextRule) =>
                                      handleUpdateSubConfig(sub.name, { call_log_rule: nextRule })
                                    }
                                  />
                                </div>

                                <div className="pt-2 border-t border-border/60 space-y-1.5">
                                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    <Zap className="w-3 h-3 text-primary" />
                                    <span>Linked Actions for {sub.name}</span>
                                  </div>
                                  <LinkedActionsFields
                                    isSubOverride
                                    parentActions={selectedOutcome.actions}
                                    actions={sub.actions || {}}
                                    onChange={(nextActions) =>
                                      handleUpdateSubConfig(sub.name, { actions: nextActions })
                                    }
                                    campaigns={campaigns}
                                    users={users}
                                    templates={templates}
                                  />
                                </div>

                                <div className="pt-2 border-t border-border/60 space-y-1.5">
                                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    <Paperclip className="w-3 h-3" />
                                    <span>Extra Files &amp; Fields for {sub.name}</span>
                                  </div>
                                  <InputsBuilderList
                                    compact
                                    inputs={subInputs}
                                    onChange={(nextInputs) =>
                                      handleUpdateSubConfig(sub.name, { inputs: nextInputs })
                                    }
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Inputs & File Uploads */}
              {outcomeTab === "inputs" && (
                <InputsBuilderList
                  inputs={selectedOutcome.inputs || []}
                  onChange={(nextInputs) =>
                    onUpdateOutcome(selectedOutcome.id, { inputs: nextInputs })
                  }
                />
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-border/80 bg-muted/20 flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-xl text-rose-600 hover:text-rose-700 hover:bg-rose-500/10 gap-1.5 text-xs"
            onClick={() => {
              if (selectedStage) {
                onDeleteStage(selectedStage.id);
              } else if (selectedOutcome) {
                onDeleteOutcome(selectedOutcome.id);
              }
              onClose();
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete {selectedStage ? "Stage" : "Outcome"}</span>
          </Button>
          <Button
            type="button"
            variant="brand"
            size="sm"
            className="rounded-xl text-xs"
            onClick={onClose}
          >
            Done
          </Button>
        </div>
      </aside>
    </div>
  );
}
