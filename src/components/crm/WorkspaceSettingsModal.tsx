"use client";

import React, { useState, useEffect } from "react";
import { WorkspaceConfig } from "@/types/crm";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import { Building2, Sparkles, Check, Save, Loader2 } from "lucide-react";

interface WorkspaceTemplateItem {
  id: string;
  name: string;
  description: string;
  config: Partial<WorkspaceConfig>;
}

interface WorkspaceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentConfig: WorkspaceConfig;
  onSaved: (updated: WorkspaceConfig) => void;
}

export function WorkspaceSettingsModal({
  isOpen,
  onClose,
  currentConfig,
  onSaved,
}: WorkspaceSettingsModalProps) {
  const [form, setForm] = useState<WorkspaceConfig>(currentConfig);
  const [templates, setTemplates] = useState<WorkspaceTemplateItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  useEffect(() => {
    setForm(currentConfig);
  }, [currentConfig, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/workspace/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) setForm(d.config);
        if (Array.isArray(d?.templates)) setTemplates(d.templates);
      })
      .catch(() => {});
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/workspace/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save workspace settings");
      appToast.success("Workspace terminology & settings saved");
      onSaved(data.config);
      onClose();
    } catch (err: any) {
      appToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleApplyTemplate = async (tpl: WorkspaceTemplateItem) => {
    const confirmed = await appConfirm({
      title: `Apply "${tpl.name}" Starter Pack?`,
      description:
        "This updates your workspace terminology, core funnel stage labels, and adds recommended Schema Studio fields without deleting existing leads or custom stages.",
      confirmLabel: "Apply Template",
    });
    if (!confirmed) return;

    setApplyingId(tpl.id);
    try {
      const res = await fetch("/api/workspace/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applyTemplateId: tpl.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to apply template");
      setForm(data.config);
      appToast.success(`Applied "${tpl.name}" template`);
      onSaved(data.config);
    } catch (err: any) {
      appToast.error(err.message);
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl p-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 border-b border-border bg-muted/20">
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <span>Workspace Domain &amp; Terminology</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Tailor record names, team labels, and funnel presets for any business domain.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-5 max-h-[75dvh] overflow-y-auto">
          {/* 1-Click Industry Templates */}
          {templates.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>1-Click Industry Starter Packs</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {templates.map((tpl) => {
                  const isActive = form.domain_preset === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={Boolean(applyingId)}
                      onClick={() => handleApplyTemplate(tpl)}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                        isActive
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <span>{tpl.name}</span>
                          {isActive && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-primary/40 text-primary">
                              Active
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">{tpl.description}</p>
                        <div className="text-[10px] font-mono text-muted-foreground mt-1">
                          {tpl.config.entity_plural} · {tpl.config.agent_plural} · {tpl.config.won_label}
                        </div>
                      </div>
                      {applyingId === tpl.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 mt-0.5 text-primary" />
                      ) : isActive ? (
                        <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Terminology Form */}
          <form onSubmit={handleSave} className="space-y-3 pt-3 border-t border-border">
            <div className="text-xs font-semibold text-foreground">Custom Business Labels</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Workspace Name</label>
                <Input
                  value={form.workspace_name}
                  onChange={(e) => setForm({ ...form, workspace_name: e.target.value })}
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Won / Conversion Label</label>
                <Input
                  value={form.won_label}
                  onChange={(e) => setForm({ ...form, won_label: e.target.value })}
                  placeholder="e.g. Won, Booked, Admitted"
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Record Label (Singular)</label>
                <Input
                  value={form.entity_singular}
                  onChange={(e) => setForm({ ...form, entity_singular: e.target.value })}
                  placeholder="e.g. Lead, Deal, Patient"
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Record Label (Plural)</label>
                <Input
                  value={form.entity_plural}
                  onChange={(e) => setForm({ ...form, entity_plural: e.target.value })}
                  placeholder="e.g. Leads, Deals, Patients"
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Team Member (Singular)</label>
                <Input
                  value={form.agent_singular}
                  onChange={(e) => setForm({ ...form, agent_singular: e.target.value })}
                  placeholder="e.g. Rep, Agent, Counselor"
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">Team Member (Plural)</label>
                <Input
                  value={form.agent_plural}
                  onChange={(e) => setForm({ ...form, agent_plural: e.target.value })}
                  placeholder="e.g. Reps, Agents, Counselors"
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving} className="h-8 text-xs gap-1.5">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Terminology</span>
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
