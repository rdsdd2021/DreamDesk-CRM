"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Campaign, Disposition } from "@/types/crm";
import {
  BEHAVIOR_META,
  FlowBlueprint,
  FlowOutcome,
  FlowStage,
  FlowSummary,
  FlowTemperatureThresholds,
} from "@/types/flow";
import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScoringEnginePanel } from "@/components/crm/ScoringEnginePanel";
import { DispositionSopRulesPanel } from "@/components/crm/DispositionSopRulesPanel";
import { CreateFlowModal } from "./CreateFlowModal";
import { FlowPipelineBoard } from "./FlowPipelineBoard";
import { FlowMapView } from "./FlowMapView";
import { CallerSimulatorView } from "./CallerSimulatorView";
import { FlowEditorDrawer, type EditorSelection } from "./FlowEditorDrawer";
import {
  LayoutGrid,
  GitBranch,
  Smartphone,
  Plus,
  Copy,
  Star,
  Trash2,
  Check,
  Loader2,
  CloudOff,
  Megaphone,
  ChevronDown,
  SlidersHorizontal,
  Sparkles,
  Flame,
  Sun,
  Wind,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useRealtime, useRealtimeEvent } from "@/hooks/useRealtimeEvent";

type StudioView = "board" | "map" | "simulator";
type SaveStatus = "idle" | "saving" | "saved" | "error";

interface FlowStudioWorkspaceProps {
  onFilterByDisposition?: (dispositionName: string) => void;
}

function genClientId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function FlowStudioWorkspace(props: FlowStudioWorkspaceProps) {
  void props;
  const { emitLocal, tabId } = useRealtime();
  const [flows, setFlows] = useState<FlowSummary[]>([]);
  const [activeFlow, setActiveFlow] = useState<FlowBlueprint | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; name: string; role?: string }>>([]);
  const [waTemplates, setWaTemplates] = useState<Array<{ name: string; label?: string }>>([]);
  const [legacyDispositions, setLegacyDispositions] = useState<Disposition[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<StudioView>("board");
  const [selection, setSelection] = useState<EditorSelection>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");

  // Popovers / Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [flowMenuOpen, setFlowMenuOpen] = useState(false);
  const [campMenuOpen, setCampMenuOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rulesTab, setRulesTab] = useState<"thresholds" | "scoring" | "sop">(
    "thresholds"
  );

  const flowMenuRef = useRef<HTMLDivElement>(null);
  const campMenuRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestFlowRef = useRef<FlowBlueprint | null>(null);
  const lastPersistAtRef = useRef<number>(0);
  const saveStatusRef = useRef<SaveStatus>(saveStatus);

  useEffect(() => {
    saveStatusRef.current = saveStatus;
  }, [saveStatus]);

  useEffect(() => {
    latestFlowRef.current = activeFlow;
  }, [activeFlow]);

  // Close popovers on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        flowMenuRef.current &&
        !flowMenuRef.current.contains(e.target as Node)
      ) {
        setFlowMenuOpen(false);
      }
      if (
        campMenuRef.current &&
        !campMenuRef.current.contains(e.target as Node)
      ) {
        setCampMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const loadFlowDetail = useCallback(
    async (id: string, opts?: { preserveSelection?: boolean }) => {
      const res = await fetch(`/api/flows/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load flow blueprint");
      const data = (await res.json()) as FlowBlueprint;
      setActiveFlow(data);
      if (opts?.preserveSelection) {
        setSelection((prev) => {
          if (!prev) return null;
          if (prev.type === "stage") {
            return data.stages.some((s) => s.id === prev.id) ? prev : null;
          }
          return data.outcomes.some((o) => o.id === prev.id) ? prev : null;
        });
      } else {
        setSelection(null);
      }
      setSaveStatus("saved");
      return data;
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [flowsRes, campRes, dispRes] = await Promise.all([
          fetch("/api/flows", { cache: "no-store" }),
          fetch("/api/campaigns", { cache: "no-store" }),
          fetch("/api/dispositions", { cache: "no-store" }),
        ]);
        const flowsData = flowsRes.ok ? await flowsRes.json() : { flows: [] };
        const campData = campRes.ok ? await campRes.json() : [];
        const dispData = dispRes.ok ? await dispRes.json() : [];

        const list: FlowSummary[] = Array.isArray(flowsData?.flows)
          ? flowsData.flows
          : [];
        if (cancelled) return;
        setFlows(list);
        setCampaigns(Array.isArray(campData) ? campData : []);
        setLegacyDispositions(Array.isArray(dispData) ? dispData : []);

        if (list.length > 0) {
          const defaultFlow = list.find((f) => f.is_default) || list[0];
          await loadFlowDetail(defaultFlow.id);
        }
      } catch (err) {
        console.error("Failed to initialize Flow Studio:", err);
        if (!cancelled) appToast.error("Could not load Flow Studio data");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        const pending = latestFlowRef.current;
        if (pending) {
          void fetch(`/api/flows/${encodeURIComponent(pending.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            keepalive: true,
            body: JSON.stringify({
              name: pending.name,
              description: pending.description,
              temperature_thresholds: pending.temperature_thresholds,
              campaign_ids: pending.campaign_ids,
              stages: pending.stages.map((s, idx) => ({
                ...s,
                display_order: idx,
              })),
              outcomes: pending.outcomes.map((o, idx) => ({
                ...o,
                display_order: idx,
              })),
            }),
          });
        }
      }
    };
  }, [loadFlowDetail]);

  const refreshFlowList = useCallback(async (): Promise<FlowSummary[]> => {
    const res = await fetch("/api/flows", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.flows)) {
        setFlows(data.flows);
        return data.flows;
      }
    }
    return [];
  }, []);

  const refreshCampaigns = useCallback(async () => {
    const res = await fetch("/api/campaigns", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) setCampaigns(data);
    }
  }, []);

  const persistFlow = useCallback(
    async (flowToSave: FlowBlueprint) => {
      setSaveStatus("saving");
      try {
        const res = await fetch(
          `/api/flows/${encodeURIComponent(flowToSave.id)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: flowToSave.name,
              description: flowToSave.description,
              temperature_thresholds: flowToSave.temperature_thresholds,
              campaign_ids: flowToSave.campaign_ids,
              stages: flowToSave.stages.map((s, idx) => ({
                ...s,
                display_order: idx,
              })),
              outcomes: flowToSave.outcomes.map((o, idx) => ({
                ...o,
                display_order: idx,
              })),
            }),
          }
        );
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody?.error || `Save failed (HTTP ${res.status})`);
        }
        const saved = (await res.json()) as FlowBlueprint;
        // Only overwrite legacy ids if user hasn't made newer local edits
        setFlows((prev) =>
          prev.map((f) =>
            f.id === saved.id
              ? {
                  ...f,
                  name: saved.name,
                  description: saved.description,
                  stage_count: saved.stages.length,
                  outcome_count: saved.outcomes.length,
                  campaign_ids: saved.campaign_ids,
                  updated_at: saved.updated_at,
                }
              : f
          )
        );
        setSaveStatus("saved");
        lastPersistAtRef.current = Date.now();
        emitLocal("flow_updated", "updated", {
          entityId: saved.id,
          data: { name: saved.name },
        });
      } catch (err) {
        console.error("Auto-save failed:", err);
        setSaveStatus("error");
        appToast.error(
          err instanceof Error ? err.message : "Failed to save Flow changes"
        );
      }
    },
    [emitLocal]
  );

  // Load users & WhatsApp templates for Linked Actions selectors
  useEffect(() => {
    let active = true;
    fetch("/api/users", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data)) return;
        setUsers(
          data
            .filter((u: { status?: string }) => !u.status || u.status === "active")
            .map((u: { id: string; name: string; role?: string }) => ({
              id: u.id,
              name: u.name,
              role: u.role,
            }))
        );
      })
      .catch(() => {});
    fetch("/api/whatsapp/templates", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.templates)
          ? data.templates
          : Array.isArray(data)
          ? data
          : [];
        setWaTemplates(
          list
            .filter((t: { name?: string }) => Boolean(t?.name))
            .map((t: { name: string; display_name?: string }) => ({
              name: t.name,
              label: t.display_name || t.name,
            }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const scheduleSave = useCallback(
    (nextFlow: FlowBlueprint) => {
      latestFlowRef.current = nextFlow;
      setActiveFlow(nextFlow);
      setSaveStatus("saving");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        if (latestFlowRef.current) {
          persistFlow(latestFlowRef.current);
        }
      }, 450);
    },
    [persistFlow]
  );

  useRealtimeEvent(
    ["flow_updated", "campaign_updated"],
    (evt) => {
      if (evt.sourceTabId && evt.sourceTabId === tabId) return;

      if (evt.type === "campaign_updated") {
        void refreshCampaigns();
        return;
      }

      void (async () => {
        const nextList = await refreshFlowList();
        const currentActive = latestFlowRef.current;
        if (!currentActive) return;

        if (evt.action === "deleted" && evt.entityId === currentActive.id) {
          if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
          }
          const fallbackFlow =
            nextList.find((f) => f.is_default) || nextList[0];
          if (fallbackFlow) {
            try {
              await loadFlowDetail(fallbackFlow.id);
            } catch {
              // ignore reload error
            }
          }
          return;
        }

        if (saveTimerRef.current !== null || saveStatusRef.current === "saving") {
          return;
        }

        if (
          evt.sourceTabId === undefined &&
          evt.entityId === currentActive.id &&
          Date.now() - lastPersistAtRef.current < 2000
        ) {
          return;
        }

        if (
          evt.entityId === undefined ||
          evt.entityId === currentActive.id ||
          evt.action === "set_default"
        ) {
          try {
            await loadFlowDetail(currentActive.id, { preserveSelection: true });
          } catch {
            // ignore transient reload error
          }
        }
      })();
    },
    { debounceMs: 250 }
  );

  const handleSelectFlow = async (flowId: string) => {
    setFlowMenuOpen(false);
    if (flowId === activeFlow?.id) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (latestFlowRef.current) await persistFlow(latestFlowRef.current);
    }
    try {
      await loadFlowDetail(flowId);
    } catch {
      appToast.error("Failed to switch flow");
    }
  };

  const handleCreateFlow = async (input: {
    name: string;
    description: string;
    template_id: string | null;
  }) => {
    try {
      const res = await fetch("/api/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Failed to create flow");
      const created = (await res.json()) as FlowBlueprint;
      await refreshFlowList();
      setActiveFlow(created);
      setSelection(null);
      setSaveStatus("saved");
      emitLocal("flow_updated", "created", {
        entityId: created.id,
        data: { name: created.name },
      });
      appToast.success(`Created "${created.name}"`);
    } catch {
      appToast.error("Could not create flow");
    }
  };

  const handleDuplicateFlow = async () => {
    if (!activeFlow) return;
    try {
      const res = await fetch(
        `/api/flows/${encodeURIComponent(activeFlow.id)}/duplicate`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Duplicate failed");
      const dup = (await res.json()) as FlowBlueprint;
      await refreshFlowList();
      setActiveFlow(dup);
      setSelection(null);
      setSaveStatus("saved");
      emitLocal("flow_updated", "created", {
        entityId: dup.id,
        data: { name: dup.name, duplicated_from: activeFlow.id },
      });
      appToast.success(`Duplicated as "${dup.name}"`);
    } catch {
      appToast.error("Could not duplicate flow");
    }
  };

  const handleSetDefault = async () => {
    if (!activeFlow || activeFlow.is_default) return;
    try {
      const res = await fetch(
        `/api/flows/${encodeURIComponent(activeFlow.id)}/set-default`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Failed to set default");
      const updated = (await res.json()) as FlowBlueprint;
      await refreshFlowList();
      setActiveFlow(updated);
      emitLocal("flow_updated", "set_default", {
        entityId: updated.id,
        data: { name: updated.name },
      });
      appToast.success(`"${updated.name}" is now the Default Flow`);
    } catch {
      appToast.error("Could not update default flow");
    }
  };

  const handleDeleteFlow = async () => {
    if (!activeFlow || activeFlow.is_default) return;
    const confirmed = await appConfirm({
      title: `Delete "${activeFlow.name}"?`,
      description:
        "This removes the blueprint and its campaign links. Existing leads and call history are preserved.",
      confirmLabel: "Delete Flow",
      destructive: true,
    });
    if (!confirmed) return;
    const deletedId = activeFlow.id;
    try {
      const res = await fetch(
        `/api/flows/${encodeURIComponent(deletedId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Delete failed");
      }
      const nextList = await refreshFlowList();
      const nextFlow = nextList.find((f) => f.is_default) || nextList[0];
      if (nextFlow) await loadFlowDetail(nextFlow.id);
      emitLocal("flow_updated", "deleted", { entityId: deletedId });
      appToast.success("Flow deleted");
    } catch (err: unknown) {
      appToast.error(
        err instanceof Error ? err.message : "Could not delete flow"
      );
    }
  };

  // --- Stage & Outcome Mutators (all trigger debounced background save) ---

  const handleAddStage = (name: string) => {
    if (!activeFlow) return;
    const palette = ["blue", "cyan", "amber", "purple", "orange", "emerald", "rose"];
    const nextStage: FlowStage = {
      id: genClientId("stg"),
      flow_id: activeFlow.id,
      name,
      subtitle: "",
      color: palette[activeFlow.stages.length % palette.length],
      icon: "sparkles",
      is_won: false,
      is_terminal: false,
      display_order: activeFlow.stages.length,
    };
    scheduleSave({
      ...activeFlow,
      stages: [...activeFlow.stages, nextStage],
    });
    setSelection({ type: "stage", id: nextStage.id });
  };

  const handleUpdateStage = (stageId: string, patch: Partial<FlowStage>) => {
    if (!activeFlow) return;
    scheduleSave({
      ...activeFlow,
      stages: activeFlow.stages.map((s) =>
        s.id === stageId ? { ...s, ...patch } : s
      ),
    });
  };

  const handleDeleteStage = (stageId: string) => {
    if (!activeFlow) return;
    if (activeFlow.stages.length <= 1) {
      appToast.error("A flow must have at least one stage.");
      return;
    }
    const remainingStages = activeFlow.stages
      .filter((s) => s.id !== stageId)
      .map((s, idx) => ({ ...s, display_order: idx }));
    // Move outcomes belonging to deleted stage to Global and clear dangling transitions
    const nextOutcomes = activeFlow.outcomes.map((o) => ({
      ...o,
      stage_id: o.stage_id === stageId ? null : o.stage_id,
      next_stage_id: o.next_stage_id === stageId ? null : o.next_stage_id,
    }));
    scheduleSave({
      ...activeFlow,
      stages: remainingStages,
      outcomes: nextOutcomes,
    });
  };

  const handleReorderStages = (sourceId: string, targetId: string) => {
    if (!activeFlow) return;
    const list = [...activeFlow.stages];
    const fromIdx = list.findIndex((s) => s.id === sourceId);
    const toIdx = list.findIndex((s) => s.id === targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    scheduleSave({
      ...activeFlow,
      stages: list.map((s, idx) => ({ ...s, display_order: idx })),
    });
  };

  const handleAddOutcome = (stageId: string | null, name: string) => {
    if (!activeFlow) return;
    const nextOutcome: FlowOutcome = {
      id: genClientId("out"),
      flow_id: activeFlow.id,
      stage_id: stageId,
      name,
      behavior: stageId ? "positive" : "follow_up",
      color: stageId
        ? BEHAVIOR_META.positive.color
        : BEHAVIOR_META.follow_up.color,
      next_stage_id: null,
      score_delta: stageId ? 25 : 0,
      follow_up_preset: stageId ? "tomorrow_10am" : "2h",
      require_note: false,
      suppress_acquisition: false,
      whatsapp_intent: false,
      sub_dispositions: [],
      display_order: activeFlow.outcomes.length,
    };
    scheduleSave({
      ...activeFlow,
      outcomes: [...activeFlow.outcomes, nextOutcome],
    });
    setSelection({ type: "outcome", id: nextOutcome.id });
  };

  const handleUpdateOutcome = useCallback(
    (outcomeId: string, patch: Partial<FlowOutcome>) => {
      const current = latestFlowRef.current;
      if (!current) return;
      scheduleSave({
        ...current,
        outcomes: current.outcomes.map((o) =>
          o.id === outcomeId ? { ...o, ...patch } : o
        ),
      });
    },
    [scheduleSave]
  );

  const handleDeleteOutcome = (outcomeId: string) => {
    if (!activeFlow) return;
    scheduleSave({
      ...activeFlow,
      outcomes: activeFlow.outcomes
        .filter((o) => o.id !== outcomeId)
        .map((o, idx) => ({ ...o, display_order: idx })),
    });
  };

  const handleMoveOutcome = (
    outcomeId: string,
    targetStageId: string | null,
    targetOutcomeId?: string | null
  ) => {
    if (!activeFlow) return;
    const list = [...activeFlow.outcomes];
    const fromIdx = list.findIndex((o) => o.id === outcomeId);
    if (fromIdx === -1) return;
    const [moved] = list.splice(fromIdx, 1);
    const updatedMoved = { ...moved, stage_id: targetStageId };

    if (targetOutcomeId) {
      const toIdx = list.findIndex((o) => o.id === targetOutcomeId);
      if (toIdx >= 0) {
        list.splice(toIdx, 0, updatedMoved);
      } else {
        list.push(updatedMoved);
      }
    } else {
      list.push(updatedMoved);
    }

    scheduleSave({
      ...activeFlow,
      outcomes: list.map((o, idx) => ({ ...o, display_order: idx })),
    });
  };

  const handleToggleCampaign = (campaignId: string) => {
    if (!activeFlow) return;
    const has = activeFlow.campaign_ids.includes(campaignId);
    scheduleSave({
      ...activeFlow,
      campaign_ids: has
        ? activeFlow.campaign_ids.filter((id) => id !== campaignId)
        : [...activeFlow.campaign_ids, campaignId],
    });
  };

  const handleUpdateThreshold = (
    key: keyof FlowTemperatureThresholds,
    value: number
  ) => {
    if (!activeFlow) return;
    scheduleSave({
      ...activeFlow,
      temperature_thresholds: {
        ...activeFlow.temperature_thresholds,
        [key]: value,
      },
    });
  };

  if (loading || !activeFlow) {
    return (
      <div className="bento-card p-10 flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--brand-orange)]" />
        <span className="text-xs font-medium">Loading Flow Studio...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Blueprint Toolbar */}
      <div className="rounded-2xl border border-border/80 bg-card p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Blueprint Selector */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="relative" ref={flowMenuRef}>
              <button
                type="button"
                onClick={() => setFlowMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border bg-muted/30 hover:bg-muted/60 transition-colors cursor-pointer max-w-[300px]"
              >
                <span className="w-7 h-7 rounded-lg bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </span>
                <div className="text-left min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-foreground truncate">
                      {activeFlow.name}
                    </span>
                    {activeFlow.is_default && (
                      <Badge
                        variant="outline"
                        className="text-[9px] px-1.5 py-0 h-4 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 shrink-0"
                      >
                        Default
                      </Badge>
                    )}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {activeFlow.stages.length} stages •{" "}
                    {activeFlow.outcomes.length} outcomes
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </button>

              {flowMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-72 rounded-2xl border border-border bg-popover shadow-xl z-40 p-2 space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Flow Blueprints
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {flows.map((f) => {
                      const isActive = f.id === activeFlow.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleSelectFlow(f.id)}
                          className={cn(
                            "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left cursor-pointer transition-colors",
                            isActive
                              ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)]"
                              : "hover:bg-muted/60 text-foreground"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                              {f.name}
                              {f.is_default && (
                                <Star className="w-3 h-3 fill-amber-500 text-amber-500 shrink-0" />
                              )}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {f.stage_count} stages • {f.outcome_count} outcomes
                            </div>
                          </div>
                          {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="pt-1 border-t border-border/70">
                    <button
                      type="button"
                      onClick={() => {
                        setFlowMenuOpen(false);
                        setCreateOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-[var(--brand-orange)] hover:bg-[var(--brand-orange-soft)]/60 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Flow from Template</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Assign Campaigns Popover */}
            <div className="relative" ref={campMenuRef}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCampMenuOpen((v) => !v)}
                className="rounded-xl text-xs gap-1.5 h-9"
              >
                <Megaphone className="w-3.5 h-3.5 text-muted-foreground" />
                <span>
                  {activeFlow.campaign_ids.length > 0
                    ? `${activeFlow.campaign_ids.length} Campaign${activeFlow.campaign_ids.length > 1 ? "s" : ""}`
                    : "Assign Campaigns"}
                </span>
              </Button>
              {campMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-64 rounded-2xl border border-border bg-popover shadow-xl z-40 p-2 space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Linked Campaigns
                  </div>
                  {campaigns.length === 0 ? (
                    <div className="px-2.5 py-3 text-xs text-muted-foreground">
                      No campaigns created yet.
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto space-y-0.5">
                      {campaigns.map((camp) => {
                        const checked = activeFlow.campaign_ids.includes(
                          camp.id
                        );
                        return (
                          <button
                            key={camp.id}
                            type="button"
                            onClick={() => handleToggleCampaign(camp.id)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs hover:bg-muted/60 cursor-pointer text-left"
                          >
                            <span className="truncate font-medium text-foreground">
                              {camp.name}
                            </span>
                            <span
                              className={cn(
                                "w-4 h-4 rounded flex items-center justify-center border shrink-0",
                                checked
                                  ? "bg-[var(--brand-orange)] border-[var(--brand-orange)] text-white"
                                  : "border-border"
                              )}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Save Indicator */}
            <div
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border",
                saveStatus === "saving"
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
                  : saveStatus === "error"
                    ? "bg-rose-500/10 text-rose-600 border-rose-500/20"
                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
              )}
            >
              {saveStatus === "saving" ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Saving</span>
                </>
              ) : saveStatus === "error" ? (
                <>
                  <CloudOff className="w-3 h-3" />
                  <span>Save error</span>
                </>
              ) : (
                <>
                  <Check className="w-3 h-3" />
                  <span>Saved</span>
                </>
              )}
            </div>
          </div>

          {/* Right: Flow Actions */}
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl text-xs gap-1 h-8"
              onClick={() => setRulesOpen(true)}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rules &amp; Temp</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rounded-xl h-8 w-8"
              title="Duplicate Flow"
              onClick={handleDuplicateFlow}
            >
              <Copy className="w-3.5 h-3.5" />
            </Button>
            {!activeFlow.is_default && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-xs gap-1 h-8"
                  onClick={handleSetDefault}
                >
                  <Star className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Set Default</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="rounded-xl h-8 w-8 text-rose-600 hover:bg-rose-500/10"
                  title="Delete Flow"
                  onClick={handleDeleteFlow}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="brand"
              size="sm"
              className="rounded-xl text-xs gap-1 h-8"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Flow</span>
            </Button>
          </div>
        </div>

        {/* View Switcher Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-border/60">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
            {[
              { id: "board" as const, label: "Pipeline Board", icon: LayoutGrid },
              { id: "map" as const, label: "Flow Map", icon: GitBranch },
              {
                id: "simulator" as const,
                label: "Caller Simulator",
                icon: Smartphone,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                    active
                      ? "bg-card text-[var(--brand-orange)] shadow-xs border border-border/70"
                      : "text-muted-foreground hover:text-foreground border border-transparent"
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="text-[11px] text-muted-foreground">
            {activeFlow.is_default
              ? "Changes sync live to CRM drawer & mobile calling flows."
              : "Blueprint mode — set as Default to power the global CRM drawer."}
          </div>
        </div>
      </div>

      {/* Synchronized Views */}
      {view === "board" && (
        <FlowPipelineBoard
          key={activeFlow.id}
          stages={activeFlow.stages}
          outcomes={activeFlow.outcomes}
          selection={selection}
          onSelect={setSelection}
          onAddStage={handleAddStage}
          onAddOutcome={handleAddOutcome}
          onReorderStages={handleReorderStages}
          onMoveOutcome={handleMoveOutcome}
        />
      )}

      {view === "map" && (
        <FlowMapView
          key={activeFlow.id}
          flow={activeFlow}
          campaigns={campaigns}
          onSelect={setSelection}
        />
      )}

      {view === "simulator" && (
        <CallerSimulatorView key={activeFlow.id} flow={activeFlow} />
      )}

      {/* Floating Slide-Over Editor Drawer (no reflow!) */}
      <FlowEditorDrawer
        selection={selection}
        stages={activeFlow.stages}
        outcomes={activeFlow.outcomes}
        campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))}
        users={users}
        templates={waTemplates}
        onClose={() => setSelection(null)}
        onUpdateStage={handleUpdateStage}
        onDeleteStage={handleDeleteStage}
        onUpdateOutcome={handleUpdateOutcome}
        onDeleteOutcome={handleDeleteOutcome}
      />

      {/* Create Flow Modal */}
      <CreateFlowModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreate={handleCreateFlow}
      />

      {/* Thresholds, Scoring Engine & SOP Rules Dialog */}
      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className="sm:max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Temperature Thresholds &amp; Automation Rules
            </DialogTitle>
            <DialogDescription className="text-xs">
              Tune Hot/Warm/Cool/Cold thresholds for &ldquo;{activeFlow.name}&rdquo; or manage workspace scoring weights and SOP task triggers.
            </DialogDescription>
          </DialogHeader>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/70 self-start">
            {[
              { id: "thresholds" as const, label: "Temp Thresholds" },
              { id: "scoring" as const, label: "Scoring Engine" },
              { id: "sop" as const, label: "SOP Rules" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRulesTab(t.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all",
                  rulesTab === t.id
                    ? "bg-card text-foreground shadow-xs border border-border/70"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {rulesTab === "thresholds" && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    key: "hot" as const,
                    label: "Hot Threshold",
                    icon: Flame,
                    color: "text-rose-500",
                    desc: "Score ≥ value is Hot",
                  },
                  {
                    key: "warm" as const,
                    label: "Warm Threshold",
                    icon: Sun,
                    color: "text-amber-500",
                    desc: "Score ≥ value is Warm",
                  },
                  {
                    key: "cool" as const,
                    label: "Cool Threshold",
                    icon: Wind,
                    color: "text-sky-500",
                    desc: "Below this is Cold",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.key}
                      className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                        <Icon className={cn("w-4 h-4", item.color)} />
                        <span>{item.label}</span>
                      </div>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={activeFlow.temperature_thresholds[item.key]}
                        onChange={(e) =>
                          handleUpdateThreshold(
                            item.key,
                            Math.max(0, Math.min(100, Number(e.target.value || 0)))
                          )
                        }
                        className="rounded-xl font-mono text-sm"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-border/60">
                <label className="text-xs font-semibold text-foreground">
                  Flow Name &amp; Description
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    value={activeFlow.name}
                    onChange={(e) =>
                      scheduleSave({ ...activeFlow, name: e.target.value })
                    }
                    className="rounded-xl text-xs"
                    placeholder="Flow name"
                  />
                  <Input
                    value={activeFlow.description}
                    onChange={(e) =>
                      scheduleSave({
                        ...activeFlow,
                        description: e.target.value,
                      })
                    }
                    className="rounded-xl text-xs"
                    placeholder="Short description"
                  />
                </div>
              </div>
            </div>
          )}

          {rulesTab === "scoring" && <ScoringEnginePanel />}
          {rulesTab === "sop" && (
            <DispositionSopRulesPanel dispositions={legacyDispositions} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
