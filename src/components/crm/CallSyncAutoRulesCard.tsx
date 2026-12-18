"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CallSyncAutoDispositionRule,
  Disposition,
  SubDisposition,
} from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Zap,
} from "lucide-react";

interface RuleDraft {
  id: string;
  name: string;
  enabled: boolean;
  direction: CallSyncAutoDispositionRule["direction"];
  duration_op: CallSyncAutoDispositionRule["duration_op"];
  duration_min_sec: number;
  duration_max_sec: number;
  ring_min_sec: string;
  ring_max_sec: string;
  disposition_id: string;
  sub_disposition_id: string;
  mark_unreachable: boolean;
}

const DIRECTION_LABELS: Record<CallSyncAutoDispositionRule["direction"], string> = {
  outbound: "Outbound",
  inbound: "Inbound",
  any: "Any",
};

function formatConditionSummary(rule: CallSyncAutoDispositionRule): string {
  const dir = DIRECTION_LABELS[rule.direction] || "Any";
  let dur = "0s";
  if (rule.duration_op === "eq_zero") {
    dur = "0s";
  } else if (rule.duration_op === "lt") {
    const bound = rule.duration_max_sec > 0 ? rule.duration_max_sec : rule.duration_min_sec;
    dur = `< ${bound}s`;
  } else if (rule.duration_op === "gte") {
    dur = `≥ ${rule.duration_min_sec}s`;
  } else if (rule.duration_op === "between") {
    dur = `${rule.duration_min_sec}–${rule.duration_max_sec}s`;
  }

  const hasRingMin = rule.ring_min_sec !== null && rule.ring_min_sec !== undefined;
  const hasRingMax = rule.ring_max_sec !== null && rule.ring_max_sec !== undefined;
  if (hasRingMin || hasRingMax) {
    const rMin = hasRingMin ? `${rule.ring_min_sec}s` : "0s";
    const rMax = hasRingMax ? `${rule.ring_max_sec}s` : "∞";
    return `${dir} · ${dur} · Ring ${rMin}–${rMax}`;
  }

  return `${dir} · ${dur}`;
}

export function CallSyncAutoRulesCard() {
  const [rules, setRules] = useState<CallSyncAutoDispositionRule[]>([]);
  const [dispositions, setDispositions] = useState<Disposition[]>([]);
  const [subDispositions, setSubDispositions] = useState<SubDisposition[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RuleDraft>({
    id: "",
    name: "",
    enabled: true,
    direction: "outbound",
    duration_op: "eq_zero",
    duration_min_sec: 0,
    duration_max_sec: 0,
    ring_min_sec: "",
    ring_max_sec: "",
    disposition_id: "",
    sub_disposition_id: "",
    mark_unreachable: false,
  });

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/callsync/auto-rules", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load automation rules");
      const data = await res.json();
      setRules(Array.isArray(data.rules) ? data.rules : []);
      setDispositions(Array.isArray(data.dispositions) ? data.dispositions : []);
      setSubDispositions(Array.isArray(data.subDispositions) ? data.subDispositions : []);
    } catch (err: any) {
      appToast.error(err?.message || "Failed to load CallSync automation rules");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const dispositionMap = useMemo(() => {
    const map = new Map<string, Disposition>();
    for (const d of dispositions) {
      map.set(d.id, d);
    }
    return map;
  }, [dispositions]);

  const subDispositionMap = useMemo(() => {
    const map = new Map<string, SubDisposition>();
    for (const s of subDispositions) {
      map.set(s.id, s);
    }
    return map;
  }, [subDispositions]);

  const availableSubsForDraft = useMemo(() => {
    if (!draft.disposition_id) return [];
    const fromFlat = subDispositions.filter((s) => s.disposition_id === draft.disposition_id);
    if (fromFlat.length > 0) return fromFlat;
    return dispositionMap.get(draft.disposition_id)?.sub_dispositions || [];
  }, [draft.disposition_id, subDispositions, dispositionMap]);

  const persistRules = async (nextRules: CallSyncAutoDispositionRule[], successMessage?: string) => {
    setSaving(true);
    try {
      const normalized = nextRules.map((r, idx) => ({ ...r, priority: idx + 1 }));
      const res = await fetch("/api/callsync/auto-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save automation rules");
      setRules(Array.isArray(data.rules) ? data.rules : normalized);
      if (successMessage) appToast.success(successMessage);
    } catch (err: any) {
      appToast.error(err?.message || "Failed to save automation rules");
    } finally {
      setSaving(false);
    }
  };

  const openAddModal = () => {
    const firstDispId = dispositions[0]?.id || "";
    setEditingRuleId(null);
    setDraft({
      id: `rule_${Date.now()}`,
      name: "",
      enabled: Boolean(firstDispId),
      direction: "outbound",
      duration_op: "eq_zero",
      duration_min_sec: 0,
      duration_max_sec: 0,
      ring_min_sec: "",
      ring_max_sec: "",
      disposition_id: firstDispId,
      sub_disposition_id: "",
      mark_unreachable: false,
    });
    setEditorOpen(true);
  };

  const openEditModal = (rule: CallSyncAutoDispositionRule) => {
    setEditingRuleId(rule.id);
    setDraft({
      id: rule.id,
      name: rule.name,
      enabled: rule.enabled,
      direction: rule.direction,
      duration_op: rule.duration_op,
      duration_min_sec: rule.duration_min_sec ?? 0,
      duration_max_sec: rule.duration_max_sec ?? 0,
      ring_min_sec:
        rule.ring_min_sec !== null && rule.ring_min_sec !== undefined ? String(rule.ring_min_sec) : "",
      ring_max_sec:
        rule.ring_max_sec !== null && rule.ring_max_sec !== undefined ? String(rule.ring_max_sec) : "",
      disposition_id: rule.disposition_id || "",
      sub_disposition_id: rule.sub_disposition_id || "",
      mark_unreachable: Boolean(rule.mark_unreachable),
    });
    setEditorOpen(true);
  };

  const handleToggleRule = async (rule: CallSyncAutoDispositionRule) => {
    const hasValidDisp = Boolean(rule.disposition_id && dispositionMap.has(rule.disposition_id));
    if (!rule.enabled && !hasValidDisp) {
      appToast.error("Linked disposition deleted — pick a new one to re-enable");
      openEditModal(rule);
      return;
    }
    const nextRules = rules.map((r) =>
      r.id === rule.id ? { ...r, enabled: !r.enabled } : r
    );
    await persistRules(nextRules);
  };

  const handleMoveRule = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= rules.length) return;
    const nextRules = [...rules];
    const [moved] = nextRules.splice(index, 1);
    nextRules.splice(target, 0, moved);
    await persistRules(nextRules);
  };

  const handleDeleteRule = async (rule: CallSyncAutoDispositionRule) => {
    const confirmed = await appConfirm({
      title: `Delete rule "${rule.name}"?`,
      description: "CallSync will no longer automatically apply this disposition rule.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;
    const nextRules = rules.filter((r) => r.id !== rule.id);
    await persistRules(nextRules, `Deleted rule "${rule.name}".`);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      appToast.error("Rule name is required.");
      return;
    }
    if (!draft.disposition_id || !dispositionMap.has(draft.disposition_id)) {
      appToast.error("Please select an active target disposition.");
      return;
    }

    const parsedRingMin = draft.ring_min_sec.trim() === "" ? null : Math.max(0, Number(draft.ring_min_sec));
    const parsedRingMax = draft.ring_max_sec.trim() === "" ? null : Math.max(0, Number(draft.ring_max_sec));
    if (
      (parsedRingMin !== null && Number.isNaN(parsedRingMin)) ||
      (parsedRingMax !== null && Number.isNaN(parsedRingMax))
    ) {
      appToast.error("Ring duration bounds must be valid numbers.");
      return;
    }

    let minSec = Math.max(0, Number(draft.duration_min_sec) || 0);
    let maxSec = Math.max(0, Number(draft.duration_max_sec) || 0);
    if (draft.duration_op === "eq_zero") {
      minSec = 0;
      maxSec = 0;
    } else if (draft.duration_op === "lt") {
      minSec = 0;
      if (maxSec <= 0) {
        appToast.error("Max duration must be greater than 0 for '<' condition.");
        return;
      }
    } else if (draft.duration_op === "gte") {
      maxSec = 0;
    } else if (draft.duration_op === "between" && maxSec < minSec) {
      appToast.error("Max duration must be greater than or equal to min duration.");
      return;
    }

    const builtRule: CallSyncAutoDispositionRule = {
      id: draft.id || `rule_${Date.now()}`,
      name: draft.name.trim(),
      enabled: draft.enabled,
      direction: draft.direction,
      duration_op: draft.duration_op,
      duration_min_sec: minSec,
      duration_max_sec: maxSec,
      ring_min_sec: parsedRingMin,
      ring_max_sec: parsedRingMax,
      disposition_id: draft.disposition_id,
      sub_disposition_id: draft.sub_disposition_id || null,
      mark_unreachable: draft.mark_unreachable,
      priority: editingRuleId
        ? rules.find((r) => r.id === editingRuleId)?.priority || rules.length + 1
        : rules.length + 1,
    };

    const nextRules = editingRuleId
      ? rules.map((r) => (r.id === editingRuleId ? builtRule : r))
      : [...rules, builtRule];

    await persistRules(
      nextRules,
      editingRuleId ? `Updated rule "${builtRule.name}".` : `Added rule "${builtRule.name}".`
    );
    setEditorOpen(false);
  };

  return (
    <div className="space-y-2 pt-2 border-t border-border/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-amber-500" />
          <span className="font-semibold text-foreground">
            Call-Log → Disposition Automation Rules
          </span>
          <Badge variant="outline" className="text-[10px] font-mono h-5 px-1.5">
            {rules.filter((r) => r.enabled).length}/{rules.length} active
          </Badge>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={openAddModal}
          disabled={loading || saving}
          className="h-7 text-[11px] gap-1"
        >
          <Plus className="w-3 h-3" />
          <span>Add Rule</span>
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground py-2 px-3 rounded-md border border-dashed border-border">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Loading automation rules...</span>
        </div>
      ) : rules.length === 0 ? (
        <div className="text-[11px] text-muted-foreground py-2.5 px-3 rounded-md border border-dashed border-border">
          No Call-Log → Disposition automation rules configured. Click &quot;+ Add Rule&quot; to create one.
        </div>
      ) : (
        <div className="space-y-1.5">
          {rules.map((rule, idx) => {
            const disp = rule.disposition_id ? dispositionMap.get(rule.disposition_id) : undefined;
            const subDisp = rule.sub_disposition_id
              ? subDispositionMap.get(rule.sub_disposition_id)
              : undefined;
            const isBroken = !rule.disposition_id || !disp;

            return (
              <div
                key={rule.id}
                className={`flex flex-col gap-1.5 bg-background border rounded-lg px-2.5 py-2 ${
                  isBroken
                    ? "border-amber-500/60 bg-amber-500/5"
                    : "border-border/60"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={rule.enabled && !isBroken}
                      disabled={saving}
                      onChange={() => handleToggleRule(rule)}
                      aria-label={`Toggle ${rule.name}`}
                      className="h-3.5 w-3.5 rounded border-border cursor-pointer"
                    />
                    <span
                      className={`font-semibold text-xs truncate ${
                        rule.enabled && !isBroken ? "text-foreground" : "text-muted-foreground line-through"
                      }`}
                    >
                      {rule.name}
                    </span>
                    <Badge variant="secondary" className="text-[10px] font-mono h-5 px-1.5">
                      {formatConditionSummary(rule)}
                    </Badge>
                    {disp ? (
                      <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-1">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: disp.color || "#3b82f6" }}
                        />
                        <span>
                          {disp.name}
                          {subDisp ? ` / ${subDisp.name}` : ""}
                        </span>
                      </Badge>
                    ) : null}
                    <Badge
                      variant="outline"
                      className={`text-[10px] h-5 px-1.5 ${
                        rule.mark_unreachable
                          ? "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10"
                          : "text-muted-foreground"
                      }`}
                    >
                      {rule.mark_unreachable ? "Unreachable + Cooldown" : "Standard"}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={saving || idx === 0}
                      onClick={() => handleMoveRule(idx, -1)}
                      aria-label={`Move ${rule.name} up`}
                      title="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={saving || idx === rules.length - 1}
                      onClick={() => handleMoveRule(idx, 1)}
                      aria-label={`Move ${rule.name} down`}
                      title="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={saving}
                      onClick={() => openEditModal(rule)}
                      aria-label={`Edit ${rule.name}`}
                      title="Edit rule"
                    >
                      <Pencil className="w-3 h-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6 text-destructive hover:text-destructive"
                      disabled={saving}
                      onClick={() => handleDeleteRule(rule)}
                      aria-label={`Delete ${rule.name}`}
                      title="Delete rule"
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>

                {isBroken && (
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 font-medium pl-5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Linked disposition deleted — pick a new one to re-enable</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg p-0 overflow-hidden gap-0">
          <DialogHeader className="px-5 py-3.5 border-b border-border/70 bg-muted/30 space-y-0.5">
            <DialogTitle className="text-sm font-bold text-foreground">
              {editingRuleId ? "Edit CallSync Automation Rule" : "Add CallSync Automation Rule"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Automatically tag unlogged synced calls that match direction and duration criteria.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDraft} className="px-5 py-4 space-y-3.5 text-xs">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">Rule Name</label>
              <Input
                value={draft.name}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., Auto-RNR on Unanswered Outbound (0s)"
                className="h-8 text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Call Direction</label>
                <select
                  value={draft.direction}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      direction: e.target.value as CallSyncAutoDispositionRule["direction"],
                    }))
                  }
                  className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs"
                >
                  <option value="outbound">Outbound</option>
                  <option value="inbound">Inbound</option>
                  <option value="any">Any Direction</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Talk Duration Condition</label>
                <select
                  value={draft.duration_op}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      duration_op: e.target.value as CallSyncAutoDispositionRule["duration_op"],
                    }))
                  }
                  className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs"
                >
                  <option value="eq_zero">Equals 0s (Unanswered)</option>
                  <option value="lt">Less than (&lt; Xs)</option>
                  <option value="gte">At least (≥ Xs)</option>
                  <option value="between">Between (Min–Max s)</option>
                </select>
              </div>
            </div>

            {draft.duration_op !== "eq_zero" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(draft.duration_op === "gte" || draft.duration_op === "between") && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Min Duration (sec)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.duration_min_sec}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, duration_min_sec: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                )}
                {(draft.duration_op === "lt" || draft.duration_op === "between") && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Max Duration (sec)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      value={draft.duration_max_sec}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, duration_max_sec: Number(e.target.value) || 0 }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Ring Min (sec, optional)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={draft.ring_min_sec}
                  onChange={(e) => setDraft((p) => ({ ...p, ring_min_sec: e.target.value }))}
                  placeholder="Any"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Ring Max (sec, optional)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={draft.ring_max_sec}
                  onChange={(e) => setDraft((p) => ({ ...p, ring_max_sec: e.target.value }))}
                  placeholder="Any"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Target Disposition
                </label>
                <select
                  value={draft.disposition_id}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      disposition_id: e.target.value,
                      sub_disposition_id: "",
                    }))
                  }
                  className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs"
                  required
                >
                  <option value="">Select disposition...</option>
                  {dispositions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Sub-Disposition (optional)
                </label>
                <select
                  value={draft.sub_disposition_id}
                  onChange={(e) => setDraft((p) => ({ ...p, sub_disposition_id: e.target.value }))}
                  disabled={!draft.disposition_id || availableSubsForDraft.length === 0}
                  className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs disabled:opacity-50"
                >
                  <option value="">None</option>
                  {availableSubsForDraft.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <Checkbox
                  checked={draft.mark_unreachable}
                  onCheckedChange={(c) => setDraft((p) => ({ ...p, mark_unreachable: Boolean(c) }))}
                />
                <span>
                  <span className="font-semibold text-foreground">Unreachable + Cooldown</span>{" "}
                  <span className="text-muted-foreground">
                    (applies unreachable outcome &amp; burst coalescing)
                  </span>
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <Checkbox
                  checked={draft.enabled}
                  onCheckedChange={(c) => setDraft((p) => ({ ...p, enabled: Boolean(c) }))}
                />
                <span className="font-semibold text-foreground">Rule enabled</span>
              </label>
            </div>

            <div className="-mx-5 -mb-4 px-5 py-3 bg-muted/25 border-t border-border/60 flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving} className="h-8 text-xs gap-1">
                {saving && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{editingRuleId ? "Save Rule" : "Create Rule"}</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
