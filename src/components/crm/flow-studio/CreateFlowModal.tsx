"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { FLOW_STARTER_TEMPLATES } from "@/lib/flowTemplates";
import { getFunnelColorClasses } from "@/lib/utils/funnelTheme";
import {
  GraduationCap,
  Briefcase,
  CalendarClock,
  Building2,
  Sparkles,
  ArrowRight,
  Layers,
  Zap,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface CreateFlowModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: {
    name: string;
    description: string;
    template_id: string | null;
  }) => Promise<void>;
}

const TEMPLATE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  education_admissions: GraduationCap,
  b2b_sales: Briefcase,
  webinar_event: CalendarClock,
  real_estate_high_ticket: Building2,
};

export function CreateFlowModal({
  open,
  onOpenChange,
  onCreate,
}: CreateFlowModalProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    FLOW_STARTER_TEMPLATES[0].id
  );
  const [customName, setCustomName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const selectedTemplate = selectedTemplateId
    ? FLOW_STARTER_TEMPLATES.find((t) => t.id === selectedTemplateId) || null
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name =
      customName.trim() || selectedTemplate?.name || "New Calling Flow";
    const description = selectedTemplate?.description || "";
    setSubmitting(true);
    try {
      await onCreate({
        name,
        description,
        template_id: selectedTemplateId,
      });
      setCustomName("");
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl p-0 overflow-hidden gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/70 bg-muted/20">
          <DialogTitle className="text-lg font-bold flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
            Create a Flow Blueprint
          </DialogTitle>
          <DialogDescription className="text-xs">
            Start from a 1-click industry template with pre-built stages, 1-tap outcomes, and smart automations — or start blank.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-foreground">
              Flow Name
            </label>
            <Input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={
                selectedTemplate
                  ? `e.g. ${selectedTemplate.name}`
                  : "e.g. Outbound Follow-up Flow"
              }
              className="rounded-xl"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                Starter Templates
              </span>
              <button
                type="button"
                onClick={() => setSelectedTemplateId(null)}
                className={cn(
                  "text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer",
                  selectedTemplateId === null
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/60"
                )}
              >
                Blank Flow
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FLOW_STARTER_TEMPLATES.map((tpl) => {
                const Icon = TEMPLATE_ICONS[tpl.id] || Layers;
                const colors = getFunnelColorClasses(tpl.accent);
                const isSelected = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={cn(
                      "text-left p-4 rounded-2xl border transition-all cursor-pointer group",
                      isSelected
                        ? "border-[var(--brand-orange)] bg-[var(--brand-orange-soft)]/35 ring-1 ring-[var(--brand-orange)]/30 shadow-xs"
                        : "border-border/80 bg-card hover:border-border hover:bg-muted/30"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={cn(
                          "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
                          colors.iconBg
                        )}
                      >
                        <Icon className="w-4.5 h-4.5" />
                      </div>
                      <Badge
                        variant="outline"
                        className="text-[10px] font-medium px-2 py-0.5"
                      >
                        {tpl.industry}
                      </Badge>
                    </div>
                    <h4 className="text-sm font-bold text-foreground mt-3">
                      {tpl.name}
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                      {tpl.description}
                    </p>
                    <div className="flex items-center gap-3 mt-3 text-[11px] font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        {tpl.stages.length} stages
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Zap className="w-3 h-3" />
                        {tpl.outcomes.length} outcomes
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="brand"
              size="sm"
              className="rounded-xl gap-1.5"
              disabled={submitting}
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
              <span>
                {selectedTemplate ? "Create from Template" : "Create Blank Flow"}
              </span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
