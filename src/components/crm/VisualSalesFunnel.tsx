"use client";

import React, { useState } from "react";
import { Disposition, DispositionCategory, DispositionCategoryBehavior } from "@/types/crm";
import {
  FUNNEL_COLOR_OPTIONS,
  FUNNEL_ICON_OPTIONS,
  getFunnelColorClasses,
  getFunnelIcon,
} from "@/lib/utils/funnelTheme";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import {
  Plus,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Check,
  X,
  TrendingDown,
  Sparkles,
  Filter,
} from "lucide-react";

interface VisualSalesFunnelProps {
  categories: DispositionCategory[];
  dispositions: Disposition[];
  totalLeads?: number;
  unloggedLeads?: number;
  editable?: boolean;
  embedded?: boolean;
  onCategoriesChanged?: () => void;
  onEditRecipe?: (disp: Disposition) => void;
  onCreateRecipeForCategory?: (categoryId: string) => void;
}

const BEHAVIOR_LABELS: Record<DispositionCategoryBehavior, string> = {
  positive: "Progressing (Positive)",
  neutral: "Follow-up (Neutral)",
  unreachable: "Unreachable (Auto-Retry)",
  negative: "Closed (Negative / Lost)",
};

export function VisualSalesFunnel({
  categories,
  dispositions,
  totalLeads = 0,
  unloggedLeads = 0,
  editable = false,
  embedded = false,
  onCategoriesChanged,
  onEditRecipe,
  onCreateRecipeForCategory,
}: VisualSalesFunnelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state for add / edit
  const [formLabel, setFormLabel] = useState("");
  const [formSubtitle, setFormSubtitle] = useState("");
  const [formBehavior, setFormBehavior] = useState<DispositionCategoryBehavior>("positive");
  const [formColor, setFormColor] = useState("emerald");
  const [formIcon, setFormIcon] = useState("flame");
  const [formIsFunnel, setFormIsFunnel] = useState(true);

  const funnelStages = categories.filter((c) => c.is_funnel_stage === 1);
  const exitBuckets = categories.filter((c) => c.is_funnel_stage !== 1);

  const maxFunnelCount = Math.max(
    1,
    totalLeads,
    ...funnelStages.map((s) => s.lead_count || 0)
  );

  const startAdd = () => {
    setEditingId(null);
    setFormLabel("");
    setFormSubtitle("");
    setFormBehavior("positive");
    setFormColor("purple");
    setFormIcon("target");
    setFormIsFunnel(true);
    setShowAddForm(true);
  };

  const startEdit = (cat: DispositionCategory) => {
    setShowAddForm(false);
    setEditingId(cat.id);
    setFormLabel(cat.label);
    setFormSubtitle(cat.subtitle || "");
    setFormBehavior(cat.behavior || "neutral");
    setFormColor(cat.color || "emerald");
    setFormIcon(cat.icon || "flame");
    setFormIsFunnel(cat.is_funnel_stage === 1);
  };

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formLabel.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/dispositions/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: formLabel.trim(),
          subtitle: formSubtitle.trim(),
          behavior: formBehavior,
          color: formColor,
          icon: formIcon,
          is_funnel_stage: formIsFunnel ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add stage");
      appToast.success(`Stage "${formLabel.trim()}" added`);
      setShowAddForm(false);
      onCategoriesChanged?.();
    } catch (err: any) {
      appToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !formLabel.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/dispositions/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          label: formLabel.trim(),
          subtitle: formSubtitle.trim(),
          behavior: formBehavior,
          color: formColor,
          icon: formIcon,
          is_funnel_stage: formIsFunnel ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update stage");
      appToast.success("Funnel stage updated");
      setEditingId(null);
      onCategoriesChanged?.();
    } catch (err: any) {
      appToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (catId: string, direction: -1 | 1) => {
    const idx = categories.findIndex((c) => c.id === catId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    try {
      const res = await fetch("/api/dispositions/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: reordered.map((c) => c.id) }),
      });
      if (!res.ok) throw new Error("Failed to reorder stages");
      onCategoriesChanged?.();
    } catch (err: any) {
      appToast.error(err.message);
    }
  };

  const handleDelete = async (cat: DispositionCategory) => {
    const confirmed = await appConfirm({
      title: `Delete "${cat.label}"?`,
      description: "This removes the funnel stage. Only empty stages with no recipes can be deleted.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/dispositions/categories?id=${encodeURIComponent(cat.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete stage");
      appToast.success(`Deleted "${cat.label}"`);
      onCategoriesChanged?.();
    } catch (err: any) {
      appToast.error(err.message);
    }
  };

  const renderStageForm = (onSubmit: (e: React.FormEvent) => void, onCancel: () => void, submitLabel: string) => (
    <form onSubmit={onSubmit} className="p-3 rounded-xl border border-primary/30 bg-muted/30 space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="text-[10px] font-semibold text-muted-foreground uppercase">Stage Name *</label>
          <Input
            value={formLabel}
            onChange={(e) => setFormLabel(e.target.value)}
            placeholder="e.g., Campus Visit Scheduled"
            className="h-8 text-xs mt-0.5 bg-card"
            required
          />
        </div>
        <div>
          <label className="text-[10px] font-semibold text-muted-foreground uppercase">Short Description</label>
          <Input
            value={formSubtitle}
            onChange={(e) => setFormSubtitle(e.target.value)}
            placeholder="e.g., Warm campus tour booked"
            className="h-8 text-xs mt-0.5 bg-card"
          />
        </div>
        <div>
          <label className="text-[10px] font-semibold text-muted-foreground uppercase">CRM Behavior</label>
          <select
            value={formBehavior}
            onChange={(e) => setFormBehavior(e.target.value as DispositionCategoryBehavior)}
            className="w-full h-8 rounded-md border border-input bg-card px-2 text-xs mt-0.5"
          >
            {(Object.keys(BEHAVIOR_LABELS) as DispositionCategoryBehavior[]).map((b) => (
              <option key={b} value={b}>{BEHAVIOR_LABELS[b]}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-semibold text-muted-foreground mr-1">Color:</span>
            {FUNNEL_COLOR_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFormColor(c.id)}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  formColor === c.id ? "ring-2 ring-offset-1 ring-foreground scale-110" : "opacity-75 hover:opacity-100"
                }`}
                style={{ backgroundColor: c.hex }}
                title={c.label}
                aria-label={c.label}
              />
            ))}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[10px] font-semibold text-muted-foreground mr-1">Icon:</span>
            {FUNNEL_ICON_OPTIONS.map((ic) => {
              const IconComp = getFunnelIcon(ic.id);
              return (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => setFormIcon(ic.id)}
                  className={`w-6 h-6 rounded inline-flex items-center justify-center cursor-pointer border ${
                    formIcon === ic.id
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card border-border/70 text-muted-foreground hover:text-foreground"
                  }`}
                  title={ic.label}
                  aria-label={ic.label}
                >
                  <IconComp className="w-3 h-3" />
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={formIsFunnel}
              onChange={(e) => setFormIsFunnel(e.target.checked)}
              className="rounded border-border"
            />
            <span>Show in main funnel flow</span>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" variant="ghost" onClick={onCancel} className="h-7 px-2.5 text-xs">
            <X className="w-3.5 h-3.5 mr-1" /> Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving} className="h-7 px-3 text-xs font-semibold">
            <Check className="w-3.5 h-3.5 mr-1" /> {saving ? "Saving..." : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );

  return (
    <div
      className={
        embedded
          ? "space-y-4"
          : "bg-card border border-border/80 rounded-xl p-4 shadow-2xs space-y-4"
      }
    >
      {/* Header */}
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-muted-foreground shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <span>Visual Sales Funnel</span>
                <Badge variant="outline" className="text-[10px] font-mono h-5 px-1.5">
                  {totalLeads.toLocaleString()} Total Leads
                </Badge>
                {unloggedLeads > 0 && (
                  <span className="text-[11px] font-normal text-muted-foreground">
                    ({unloggedLeads.toLocaleString()} unlogged / new)
                  </span>
                )}
              </h2>
            </div>
          </div>

          {editable && (
            <Button
              size="sm"
              variant="outline"
              onClick={startAdd}
              className="h-7 px-2.5 text-xs font-semibold gap-1 border-border/80 text-foreground hover:bg-accent cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Funnel Stage</span>
            </Button>
          )}
        </div>
      )}

      {showAddForm && renderStageForm(handleSaveNew, () => setShowAddForm(false), "Create Stage")}

      {/* Tapered Visual Funnel Stages */}
      <div className="space-y-2">
        {funnelStages.map((stage, idx) => {
          const Icon = getFunnelIcon(stage.icon);
          const styles = getFunnelColorClasses(stage.color);
          const stageRecipes = dispositions.filter((d) => d.category === stage.id);
          const leadCount = stage.lead_count || 0;
          const pctOfTotal = totalLeads > 0 ? ((leadCount / totalLeads) * 100).toFixed(1) : "0.0";

          // Visual funnel width tapers smoothly, or scales proportionally to lead count (min 28%, max 100%)
          const countRatio = totalLeads > 0 && leadCount > 0 ? Math.max(28, Math.round((leadCount / maxFunnelCount) * 100)) : Math.max(36, 100 - idx * 14);
          const prevCount = idx > 0 ? (funnelStages[idx - 1].lead_count || 0) : totalLeads;
          const stepRate = prevCount > 0 ? Math.round((leadCount / prevCount) * 100) : null;

          return (
            <div key={stage.id} className="space-y-1.5">
              {editingId === stage.id ? (
                renderStageForm(handleSaveEdit, () => setEditingId(null), "Save Stage")
              ) : (
                <div className="flex flex-col md:flex-row md:items-center gap-2.5 p-2.5 rounded-lg border border-border/70 bg-card hover:bg-muted/20 transition-colors">
                  {/* Left: Stage Identity */}
                  <div className="md:w-64 shrink-0 flex items-center gap-2.5">
                    <span className="text-[11px] font-mono font-bold text-muted-foreground w-4 text-center">
                      {idx + 1}
                    </span>
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${styles.iconBg}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground truncate">{stage.label}</div>
                      <div className="text-[10px] text-muted-foreground truncate">
                        {stage.subtitle || BEHAVIOR_LABELS[stage.behavior]}
                      </div>
                    </div>
                  </div>

                  {/* Center: Visual Tapered Funnel Bar + Attached Recipes */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-7 rounded-md bg-muted/60 overflow-hidden relative flex items-center">
                        <div
                          className={`h-full ${styles.barFill} opacity-85 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out rounded-md flex items-center px-2.5`}
                          style={{ width: `${Math.min(100, countRatio)}%` }}
                        >
                          <span className="text-[11px] font-bold text-white font-mono tabular-nums whitespace-nowrap drop-shadow-2xs">
                            {leadCount.toLocaleString()} leads ({pctOfTotal}%)
                          </span>
                        </div>
                      </div>
                      {stepRate !== null && idx > 0 && (
                        <span
                          className="text-[10px] font-mono font-semibold text-muted-foreground shrink-0 inline-flex items-center gap-0.5 w-16 justify-end"
                          title="Conversion vs previous stage"
                        >
                          <TrendingDown className="w-3 h-3 opacity-60" />
                          {stepRate}%
                        </span>
                      )}
                    </div>

                    {/* Recipes mapped to this stage */}
                    <div className="flex flex-wrap items-center gap-1">
                      {stageRecipes.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onEditRecipe?.(r)}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-card border border-border/70 hover:border-primary/50 text-foreground font-medium cursor-pointer transition-colors"
                          title={`Score ${r.score > 0 ? `+${r.score}` : r.score} · Click to edit`}
                        >
                          {r.name}
                        </button>
                      ))}
                      {editable && (
                        <button
                          type="button"
                          onClick={() => onCreateRecipeForCategory?.(stage.id)}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-dashed border-border text-muted-foreground hover:text-primary hover:border-primary/50 cursor-pointer inline-flex items-center gap-0.5"
                        >
                          <Plus className="w-2.5 h-2.5" /> Recipe
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Reorder / Edit / Delete Controls */}
                  {editable && (
                    <div className="flex items-center gap-0.5 shrink-0 self-end md:self-center">
                      <button
                        type="button"
                        onClick={() => handleMove(stage.id, -1)}
                        disabled={categories.findIndex((c) => c.id === stage.id) === 0}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                        title="Move up"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(stage.id, 1)}
                        disabled={categories.findIndex((c) => c.id === stage.id) === categories.length - 1}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                        title="Move down"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(stage)}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        title="Customize stage"
                        aria-label="Customize stage"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(stage)}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                        title="Delete stage"
                        aria-label="Delete stage"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Exit / Non-Funnel Buckets */}
      {exitBuckets.length > 0 && (
        <div className="pt-2 border-t border-border/60 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="w-3 h-3" />
            <span>Exit / Off-Funnel Outcome Buckets</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {exitBuckets.map((bucket) => {
              const Icon = getFunnelIcon(bucket.icon);
              const styles = getFunnelColorClasses(bucket.color);
              const bucketRecipes = dispositions.filter((d) => d.category === bucket.id);
              const leadCount = bucket.lead_count || 0;

              return editingId === bucket.id ? (
                <div key={bucket.id} className="md:col-span-2">
                  {renderStageForm(handleSaveEdit, () => setEditingId(null), "Save Stage")}
                </div>
              ) : (
                <div
                  key={bucket.id}
                  className={`p-2.5 rounded-lg border border-border/70 border-l-2 ${styles.borderLeft} bg-muted/15 flex items-start justify-between gap-2`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`w-5 h-5 rounded flex items-center justify-center ${styles.iconBg}`}>
                        <Icon className="w-3 h-3" />
                      </span>
                      <span className="text-xs font-bold text-foreground">{bucket.label}</span>
                      <Badge variant="outline" className="text-[10px] font-mono h-4 px-1.5">
                        {leadCount.toLocaleString()} leads
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {bucketRecipes.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onEditRecipe?.(r)}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-card border border-border/70 hover:border-primary/50 text-foreground cursor-pointer"
                        >
                          {r.name}
                        </button>
                      ))}
                      {editable && (
                        <button
                          type="button"
                          onClick={() => onCreateRecipeForCategory?.(bucket.id)}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-dashed border-border text-muted-foreground hover:text-primary cursor-pointer"
                        >
                          + Recipe
                        </button>
                      )}
                    </div>
                  </div>
                  {editable && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(bucket)}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        title="Customize stage"
                        aria-label="Customize stage"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(bucket)}
                        className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                        title="Delete stage"
                        aria-label="Delete stage"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
