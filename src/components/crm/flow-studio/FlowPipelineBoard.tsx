"use client";

import React, { useState } from "react";
import {
  BEHAVIOR_META,
  FOLLOW_UP_PRESET_OPTIONS,
  FlowOutcome,
  FlowStage,
  formatCallLogRuleSummary,
} from "@/types/flow";
import {
  getFunnelColorClasses,
  getFunnelIcon,
} from "@/lib/utils/funnelTheme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  GripVertical,
  Plus,
  ArrowRight,
  Clock,
  MessageSquare,
  FileText,
  Paperclip,
  ShieldBan,
  ShieldAlert,
  Megaphone,
  UserCheck,
  Tag,
  Trophy,
  CircleSlash,
  Globe2,
  Check,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { EditorSelection } from "./FlowEditorDrawer";

interface FlowPipelineBoardProps {
  stages: FlowStage[];
  outcomes: FlowOutcome[];
  selection: EditorSelection;
  onSelect: (sel: EditorSelection) => void;
  onAddStage: (name: string) => void;
  onAddOutcome: (stageId: string | null, name: string) => void;
  onReorderStages: (sourceId: string, targetId: string) => void;
  onMoveOutcome: (
    outcomeId: string,
    targetStageId: string | null,
    targetOutcomeId?: string | null
  ) => void;
}

type DragPayload =
  | { kind: "stage"; id: string }
  | { kind: "outcome"; id: string };

export function FlowPipelineBoard({
  stages,
  outcomes,
  selection,
  onSelect,
  onAddStage,
  onAddOutcome,
  onReorderStages,
  onMoveOutcome,
}: FlowPipelineBoardProps) {
  const [addingStage, setAddingStage] = useState(false);
  const [newStageName, setNewStageName] = useState("");

  const [addingOutcomeFor, setAddingOutcomeFor] = useState<string | null>(null);
  const [newOutcomeName, setNewOutcomeName] = useState("");

  const [dragItem, setDragItem] = useState<DragPayload | null>(null);
  const [dropStageTarget, setDropStageTarget] = useState<string | null>(null);
  const [dropOutcomeTarget, setDropOutcomeTarget] = useState<string | null>(
    null
  );

  const stageIndexMap = new Map<string, number>();
  const stageNameMap = new Map<string, string>();
  stages.forEach((s, idx) => {
    stageIndexMap.set(s.id, idx);
    stageNameMap.set(s.id, s.name);
  });

  const globalOutcomes = outcomes.filter((o) => !o.stage_id);

  const submitNewStage = () => {
    const trimmed = newStageName.trim();
    if (!trimmed) return;
    onAddStage(trimmed);
    setNewStageName("");
    setAddingStage(false);
  };

  const submitNewOutcome = (stageId: string | null) => {
    const trimmed = newOutcomeName.trim();
    if (!trimmed) return;
    onAddOutcome(stageId, trimmed);
    setNewOutcomeName("");
    setAddingOutcomeFor(null);
  };

  const getFollowUpShort = (preset: FlowOutcome["follow_up_preset"]) => {
    if (preset === "none") return null;
    return (
      FOLLOW_UP_PRESET_OPTIONS.find((p) => p.value === preset)?.shortLabel ||
      null
    );
  };

  const clearDragState = () => {
    setDragItem(null);
    setDropStageTarget(null);
    setDropOutcomeTarget(null);
  };

  const renderOutcomeCard = (oc: FlowOutcome) => {
    const beh = BEHAVIOR_META[oc.behavior];
    const isSelected =
      selection?.type === "outcome" && selection.id === oc.id;
    const isBeingDragged =
      dragItem?.kind === "outcome" && dragItem.id === oc.id;
    const isDropTarget =
      dragItem?.kind === "outcome" &&
      dragItem.id !== oc.id &&
      dropOutcomeTarget === oc.id;

    const nextStageIdx = oc.next_stage_id
      ? stageIndexMap.get(oc.next_stage_id)
      : undefined;
    const followUpShort = getFollowUpShort(oc.follow_up_preset);

    return (
      <div
        key={oc.id}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          setDragItem({ kind: "outcome", id: oc.id });
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", `outcome:${oc.id}`);
        }}
        onDragOver={(e) => {
          if (dragItem?.kind !== "outcome") return;
          e.preventDefault();
          e.stopPropagation();
          setDropOutcomeTarget(oc.id);
          setDropStageTarget(oc.stage_id || "__global__");
        }}
        onDragLeave={() => {
          if (dropOutcomeTarget === oc.id) setDropOutcomeTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (dragItem?.kind === "outcome" && dragItem.id !== oc.id) {
            onMoveOutcome(dragItem.id, oc.stage_id || null, oc.id);
          }
          clearDragState();
        }}
        onDragEnd={clearDragState}
        onClick={() => onSelect({ type: "outcome", id: oc.id })}
        className={cn(
          "group rounded-xl border bg-card p-3 cursor-pointer transition-all select-none",
          isSelected
            ? "border-[var(--brand-orange)] ring-1 ring-[var(--brand-orange)]/30 shadow-sm"
            : "border-border/80 hover:border-border hover:shadow-xs",
          isBeingDragged && "opacity-40 scale-[0.98]",
          isDropTarget && "border-t-2 border-t-[var(--brand-orange)]"
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <GripVertical className="w-3.5 h-3.5 mt-0.5 text-muted-foreground/40 group-hover:text-muted-foreground shrink-0 cursor-grab" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn("w-2 h-2 rounded-full shrink-0", beh.dotClass)}
                />
                <span className="text-xs font-semibold text-foreground truncate">
                  {oc.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1 mt-2">
                {/* Score badge */}
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold border",
                    oc.score_delta > 0
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                      : oc.score_delta < 0
                        ? "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20"
                        : "bg-muted text-muted-foreground border-border/60"
                  )}
                >
                  {oc.score_delta > 0 ? `+${oc.score_delta}` : oc.score_delta}
                </span>

                {/* Transition badge */}
                {nextStageIdx !== undefined ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                    <ArrowRight className="w-2.5 h-2.5" />
                    S{nextStageIdx}
                  </span>
                ) : null}

                {/* Follow-up timer */}
                {followUpShort && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                    <Clock className="w-2.5 h-2.5" />
                    {followUpShort}
                  </span>
                )}

                {/* Linked Action micro-badges */}
                {oc.call_log_rule?.enabled && (
                  <span
                    title={`Call-Log Gate: ${formatCallLogRuleSummary(oc.call_log_rule)}`}
                    className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-semibold"
                  >
                    <ShieldAlert className="w-2.5 h-2.5" />
                    {oc.call_log_rule.enforcement === "block" ? "Gate" : "Warn"}
                  </span>
                )}
                {oc.actions?.change_campaign_id && (
                  <span
                    title="Moves lead to another campaign"
                    className="p-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                  >
                    <Megaphone className="w-2.5 h-2.5" />
                  </span>
                )}
                {oc.actions?.assign_to_user_id && (
                  <span
                    title="Reassigns lead owner"
                    className="p-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400"
                  >
                    <UserCheck className="w-2.5 h-2.5" />
                  </span>
                )}
                {(oc.actions?.add_tags?.length || 0) > 0 && (
                  <span
                    title={`Auto-tags: ${oc.actions?.add_tags?.join(", ")}`}
                    className="p-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  >
                    <Tag className="w-2.5 h-2.5" />
                  </span>
                )}

                {/* Action icons */}
                {oc.require_note && (
                  <span
                    title="Note required"
                    className="p-0.5 rounded bg-muted text-muted-foreground"
                  >
                    <FileText className="w-2.5 h-2.5" />
                  </span>
                )}
                {oc.suppress_acquisition && (
                  <span
                    title="Suppresses from acquisition queue"
                    className="p-0.5 rounded bg-rose-500/10 text-rose-600"
                  >
                    <ShieldBan className="w-2.5 h-2.5" />
                  </span>
                )}
                {oc.whatsapp_intent && (
                  <span
                    title="WhatsApp follow-up intent"
                    className="p-0.5 rounded bg-emerald-500/10 text-emerald-600"
                  >
                    <MessageSquare className="w-2.5 h-2.5" />
                  </span>
                )}
                {(() => {
                  const allInputs = [
                    ...(oc.inputs || []),
                    ...((oc.sub_disposition_configs || []).flatMap((c) => c.inputs || [])),
                  ];
                  const fileCount = allInputs.filter((i) => i.type === "file").length;
                  const fieldCount = allInputs.filter((i) => i.type !== "file").length;
                  return (
                    <>
                      {fileCount > 0 && (
                        <span
                          title={`${fileCount} file upload${fileCount > 1 ? "s" : ""} configured`}
                          className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 text-[9px] font-semibold"
                        >
                          <Paperclip className="w-2.5 h-2.5" />
                          {fileCount}
                        </span>
                      )}
                      {fieldCount > 0 && (
                        <span
                          title={`${fieldCount} structured field${fieldCount > 1 ? "s" : ""} configured`}
                          className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-violet-500/10 text-violet-700 dark:text-violet-300 text-[9px] font-semibold"
                        >
                          <FileText className="w-2.5 h-2.5" />
                          {fieldCount}
                        </span>
                      )}
                    </>
                  );
                })()}
              </div>

              {oc.sub_dispositions.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {oc.sub_dispositions.slice(0, 3).map((chip) => (
                    <span
                      key={chip}
                      className="text-[10px] text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded-full"
                    >
                      {chip}
                    </span>
                  ))}
                  {oc.sub_dispositions.length > 3 && (
                    <span className="text-[10px] text-muted-foreground px-1 py-0.5">
                      +{oc.sub_dispositions.length - 3}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Horizontal Kanban Stage Board */}
      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div className="flex items-start gap-3.5 min-w-max">
          {stages.map((stage, idx) => {
            const colors = getFunnelColorClasses(stage.color);
            const StageIcon = getFunnelIcon(stage.icon);
            const stageOutcomes = outcomes.filter((o) => o.stage_id === stage.id);
            const isStageSelected =
              selection?.type === "stage" && selection.id === stage.id;
            const isStageDragTarget = dropStageTarget === stage.id;
            const isStageBeingDragged =
              dragItem?.kind === "stage" && dragItem.id === stage.id;

            return (
              <div
                key={stage.id}
                draggable
                onDragStart={(e) => {
                  setDragItem({ kind: "stage", id: stage.id });
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", `stage:${stage.id}`);
                }}
                onDragOver={(e) => {
                  if (!dragItem) return;
                  e.preventDefault();
                  setDropStageTarget(stage.id);
                }}
                onDragLeave={() => {
                  if (dropStageTarget === stage.id) setDropStageTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragItem?.kind === "stage" && dragItem.id !== stage.id) {
                    onReorderStages(dragItem.id, stage.id);
                  } else if (dragItem?.kind === "outcome") {
                    onMoveOutcome(dragItem.id, stage.id, null);
                  }
                  clearDragState();
                }}
                onDragEnd={clearDragState}
                className={cn(
                  "w-[272px] shrink-0 rounded-2xl border bg-muted/25 flex flex-col transition-all",
                  isStageSelected
                    ? "border-[var(--brand-orange)] ring-1 ring-[var(--brand-orange)]/25"
                    : isStageDragTarget
                      ? "border-[var(--brand-orange)] bg-[var(--brand-orange-soft)]/20"
                      : "border-border/80",
                  isStageBeingDragged && "opacity-45"
                )}
              >
                {/* Color top accent bar */}
                <div
                  className={cn("h-1.5 rounded-t-2xl", colors.barFill)}
                />

                {/* Stage Column Header */}
                <div
                  onClick={() => onSelect({ type: "stage", id: stage.id })}
                  className="p-3 pb-2.5 cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-muted-foreground shrink-0 cursor-grab" />
                      <span
                        className={cn(
                          "px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0",
                          colors.iconBg
                        )}
                      >
                        S{idx}
                      </span>
                      <StageIcon
                        className={cn("w-3.5 h-3.5 shrink-0", colors.iconText)}
                      />
                      <h3 className="text-xs font-bold text-foreground truncate">
                        {stage.name}
                      </h3>
                    </div>
                    <Badge
                      variant="outline"
                      className="text-[10px] font-mono px-1.5 py-0 h-5 shrink-0 bg-card"
                    >
                      {stageOutcomes.length}
                    </Badge>
                  </div>

                  {stage.subtitle && (
                    <p className="text-[11px] text-muted-foreground mt-1.5 line-clamp-1 pl-5">
                      {stage.subtitle}
                    </p>
                  )}

                  {(stage.is_won || stage.is_terminal) && (
                    <div className="flex items-center gap-1.5 mt-2 pl-5">
                      {stage.is_won && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                          <Trophy className="w-2.5 h-2.5" />
                          Won
                        </span>
                      )}
                      {stage.is_terminal && !stage.is_won && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">
                          <CircleSlash className="w-2.5 h-2.5" />
                          Terminal
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Outcomes List */}
                <div className="px-2.5 pb-2.5 space-y-2 flex-1 min-h-[76px]">
                  {stageOutcomes.map((oc) => renderOutcomeCard(oc))}

                  {stageOutcomes.length === 0 && (
                    <div className="rounded-xl border border-dashed border-border/80 px-3 py-5 text-center text-[11px] text-muted-foreground">
                      Drag an outcome here or add one below
                    </div>
                  )}

                  {/* Inline quick-add outcome */}
                  {addingOutcomeFor === stage.id ? (
                    <div className="rounded-xl border border-border bg-card p-2 space-y-2">
                      <Input
                        autoFocus
                        value={newOutcomeName}
                        onChange={(e) => setNewOutcomeName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            submitNewOutcome(stage.id);
                          } else if (e.key === "Escape") {
                            setAddingOutcomeFor(null);
                            setNewOutcomeName("");
                          }
                        }}
                        placeholder="Outcome name..."
                        className="h-8 text-xs rounded-lg"
                      />
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 rounded-md"
                          onClick={() => {
                            setAddingOutcomeFor(null);
                            setNewOutcomeName("");
                          }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="brand"
                          size="icon"
                          className="h-6 w-6 rounded-md"
                          onClick={() => submitNewOutcome(stage.id)}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingOutcomeFor(stage.id);
                        setNewOutcomeName("");
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-dashed border-border/70 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:border-border hover:bg-card/80 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add outcome</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Inline Add Stage Column */}
          <div className="w-[240px] shrink-0">
            {addingStage ? (
              <div className="rounded-2xl border border-border bg-card p-3 space-y-2.5 shadow-xs">
                <div className="text-xs font-bold text-foreground">
                  New Pipeline Stage
                </div>
                <Input
                  autoFocus
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      submitNewStage();
                    } else if (e.key === "Escape") {
                      setAddingStage(false);
                      setNewStageName("");
                    }
                  }}
                  placeholder="e.g. Proposal Sent"
                  className="h-8 text-xs rounded-xl"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-lg text-xs"
                    onClick={() => {
                      setAddingStage(false);
                      setNewStageName("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="brand"
                    size="sm"
                    className="h-7 rounded-lg text-xs"
                    onClick={submitNewStage}
                  >
                    Add Stage
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAddingStage(true)}
                className="w-full h-[116px] rounded-2xl border-2 border-dashed border-border/80 bg-muted/15 hover:bg-muted/35 hover:border-[var(--brand-orange)]/50 text-muted-foreground hover:text-foreground transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-xl bg-card border border-border flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold">Add Stage</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Framed Global Outcomes Dock */}
      <section
        onDragOver={(e) => {
          if (dragItem?.kind !== "outcome") return;
          e.preventDefault();
          setDropStageTarget("__global__");
        }}
        onDragLeave={() => {
          if (dropStageTarget === "__global__") setDropStageTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragItem?.kind === "outcome") {
            onMoveOutcome(dragItem.id, null, null);
          }
          clearDragState();
        }}
        className={cn(
          "rounded-2xl border-2 border-dashed p-4 transition-all",
          dropStageTarget === "__global__"
            ? "border-[var(--brand-orange)] bg-[var(--brand-orange-soft)]/25"
            : "border-border bg-card/70"
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Globe2 className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-foreground flex items-center gap-2">
                Global Outcomes
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono px-1.5 py-0 h-4.5"
                >
                  {globalOutcomes.length}
                </Badge>
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Available in every stage — typically stay in the current stage (e.g. No Answer, Busy, Callback).
              </p>
            </div>
          </div>

          {addingOutcomeFor === "__global__" ? (
            <div className="flex items-center gap-1.5">
              <Input
                autoFocus
                value={newOutcomeName}
                onChange={(e) => setNewOutcomeName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitNewOutcome(null);
                  } else if (e.key === "Escape") {
                    setAddingOutcomeFor(null);
                    setNewOutcomeName("");
                  }
                }}
                placeholder="Global outcome name..."
                className="h-8 text-xs rounded-xl w-48"
              />
              <Button
                type="button"
                variant="brand"
                size="sm"
                className="h-8 rounded-xl text-xs"
                onClick={() => submitNewOutcome(null)}
              >
                Add
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-xl"
                onClick={() => {
                  setAddingOutcomeFor(null);
                  setNewOutcomeName("");
                }}
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl text-xs gap-1.5 self-start sm:self-auto"
              onClick={() => {
                setAddingOutcomeFor("__global__");
                setNewOutcomeName("");
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Global Outcome</span>
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {globalOutcomes.map((oc) => renderOutcomeCard(oc))}
          {globalOutcomes.length === 0 && (
            <div className="col-span-full py-4 text-center text-xs text-muted-foreground">
              No global outcomes yet. Drag any outcome here to make it available at every stage.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
